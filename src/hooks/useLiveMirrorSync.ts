import { useCallback, useEffect, useRef, useState } from 'react';
import type { TikTokLiveCaptureGameId } from '../utils/liveCaptureHelpers';

export const LIVE_MIRROR_CHANNEL_NAME = 'levelup_tiktok_live_mirror_v1';

export interface LiveMirrorEnvelope<T extends Record<string, unknown> = Record<string, unknown>> {
  gameId: TikTokLiveCaptureGameId;
  accountId?: string | null;
  username?: string | null;
  version: number;
  updatedAt: number;
  source?: 'broadcast-channel' | 'server-sse' | 'server-poll';
  state: T;
}

interface BroadcastMirrorMessage {
  type: 'mirror-update' | 'mirror-request';
  gameId: TikTokLiveCaptureGameId;
  envelope?: LiveMirrorEnvelope;
}

function normalizeHandle(raw: string | null | undefined): string {
  return (raw || '').trim().replace(/^@+/, '').toLowerCase();
}

/**
 * Pure last-write-wins & identity filter for Live Mirror envelopes.
 * Prevents stale frames from overwriting newer Studio state and guarantees
 * messages from a different game or different streamer account are ignored.
 */
export function shouldAcceptMirrorEnvelope(
  current: LiveMirrorEnvelope | null,
  incoming: LiveMirrorEnvelope | null | undefined,
  expected: {
    gameId: TikTokLiveCaptureGameId;
    accountId?: string | null;
    username?: string | null;
  },
): boolean {
  if (!incoming || typeof incoming !== 'object') return false;
  if (incoming.gameId !== expected.gameId) return false;
  if (!incoming.state || typeof incoming.state !== 'object' || Array.isArray(incoming.state)) {
    return false;
  }

  const expectedAcc = (expected.accountId || '').trim();
  const incomingAcc = (incoming.accountId || '').trim();
  if (expectedAcc && incomingAcc && expectedAcc !== incomingAcc) {
    return false;
  }

  const expectedUser = normalizeHandle(expected.username);
  const incomingUser = normalizeHandle(incoming.username);
  if (!expectedAcc && expectedUser && incomingUser && expectedUser !== incomingUser) {
    return false;
  }

  if (!current) return true;

  // Same source or monotonic server version: prefer newer timestamp, then higher version
  const incTime = typeof incoming.updatedAt === 'number' ? incoming.updatedAt : 0;
  const curTime = typeof current.updatedAt === 'number' ? current.updatedAt : 0;

  if (incTime > curTime) return true;
  if (incTime < curTime - 50) return false;

  // Within 50ms clock tolerance, prefer broadcast-channel over poll or higher version
  if (incoming.source === 'broadcast-channel' && current.source !== 'broadcast-channel') {
    return true;
  }
  const incVer = typeof incoming.version === 'number' ? incoming.version : 0;
  const curVer = typeof current.version === 'number' ? current.version : 0;
  return incVer >= curVer;
}

export interface UseLiveMirrorPublisherOptions<T extends Record<string, unknown>> {
  gameId: TikTokLiveCaptureGameId;
  enabled: boolean;
  authToken?: string | null;
  accountId?: string | null;
  username?: string | null;
  /** Function that returns the current serializable snapshot of the Studio game */
  getState: () => T | null;
  /** Optional dependency list to trigger an immediate debounced push when key React states change */
  deps?: ReadonlyArray<unknown>;
  /** Periodic push interval in ms to keep timers / animations / physics continuously mirrored (default 350ms) */
  intervalMs?: number;
  /** Minimum delay between HTTP POST relays to server (default 180ms) */
  httpThrottleMs?: number;
}

/**
 * Studio-side producer hook.
 * Strictly disabled in captureMode so `/live/[id]` NEVER echoes state back (zero infinite loops).
 * Broadcasts every state change over:
 *  1) BroadcastChannel (< 2ms instant same-browser preview & tab mirroring)
 *  2) Authenticated POST /api/live-capture/mirror (< 30ms SSE push to external TikTok LIVE Studio Browser Source)
 */
export function useLiveMirrorPublisher<T extends Record<string, unknown>>({
  gameId,
  enabled,
  authToken,
  accountId,
  username,
  getState,
  deps = [],
  intervalMs = 350,
  httpThrottleMs = 180,
}: UseLiveMirrorPublisherOptions<T>): void {
  const getStateRef = useRef(getState);
  getStateRef.current = getState;

  const authTokenRef = useRef(authToken);
  authTokenRef.current = authToken;

  const accountIdRef = useRef(accountId);
  accountIdRef.current = accountId;

  const usernameRef = useRef(username);
  usernameRef.current = username;

  const channelRef = useRef<BroadcastChannel | null>(null);
  const localVersionRef = useRef(0);
  const lastHttpSentAtRef = useRef(0);
  const httpInFlightRef = useRef(false);
  const pendingHttpFlushRef = useRef(false);
  const httpTimerRef = useRef<number | null>(null);
  const lastPayloadHashRef = useRef<string>('');

  const pushToServer = useCallback(
    async (state: T, force = false) => {
      if (!enabled) return;
      const now = Date.now();
      const elapsed = now - lastHttpSentAtRef.current;

      if (httpInFlightRef.current || (!force && elapsed < httpThrottleMs)) {
        pendingHttpFlushRef.current = true;
        if (httpTimerRef.current === null) {
          const waitMs = Math.max(40, httpThrottleMs - elapsed);
          httpTimerRef.current = window.setTimeout(() => {
            httpTimerRef.current = null;
            if (pendingHttpFlushRef.current) {
              pendingHttpFlushRef.current = false;
              const latest = getStateRef.current();
              if (latest) {
                void pushToServer(latest, true);
              }
            }
          }, waitMs);
        }
        return;
      }

      httpInFlightRef.current = true;
      lastHttpSentAtRef.current = now;
      pendingHttpFlushRef.current = false;

      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
        };
        if (authTokenRef.current) {
          headers.Authorization = `Bearer ${authTokenRef.current}`;
        }
        await fetch('/api/live-capture/mirror', {
          method: 'POST',
          headers,
          credentials: 'include',
          body: JSON.stringify({
            gameId,
            username: usernameRef.current || undefined,
            state,
          }),
        });
      } catch {
        // Silent retry on next tick — never interrupt gameplay
      } finally {
        httpInFlightRef.current = false;
        if (pendingHttpFlushRef.current) {
          pendingHttpFlushRef.current = false;
          const latest = getStateRef.current();
          if (latest) {
            void pushToServer(latest, false);
          }
        }
      }
    },
    [enabled, gameId, httpThrottleMs],
  );

  const publishNow = useCallback(
    (force = false) => {
      if (!enabled) return;
      const state = getStateRef.current();
      if (!state) return;

      let serialized = '';
      try {
        serialized = JSON.stringify(state);
      } catch {
        return;
      }

      if (!force && serialized === lastPayloadHashRef.current) {
        return;
      }
      lastPayloadHashRef.current = serialized;

      localVersionRef.current += 1;
      const envelope: LiveMirrorEnvelope<T> = {
        gameId,
        accountId: accountIdRef.current || null,
        username: normalizeHandle(usernameRef.current) || null,
        version: localVersionRef.current,
        updatedAt: Date.now(),
        source: 'broadcast-channel',
        state,
      };

      try {
        channelRef.current?.postMessage({
          type: 'mirror-update',
          gameId,
          envelope,
        } satisfies BroadcastMirrorMessage);
      } catch {
        // Ignore BroadcastChannel serialization/quota errors
      }

      void pushToServer(state, force);
    },
    [enabled, gameId, pushToServer],
  );

  // Set up BroadcastChannel listener for instant hydration requests from /live/[id] preview
  useEffect(() => {
    if (!enabled) return;
    lastPayloadHashRef.current = '';

    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        bc = new BroadcastChannel(LIVE_MIRROR_CHANNEL_NAME);
        channelRef.current = bc;
        bc.onmessage = (event: MessageEvent<BroadcastMirrorMessage>) => {
          const msg = event.data;
          if (msg?.type === 'mirror-request' && msg.gameId === gameId) {
            publishNow(true);
          }
        };
      } catch {
        bc = null;
      }
    }

    // Immediately publish initial state on mount so external browser sources hydrate right away
    publishNow(true);

    const intervalId =
      intervalMs > 0
        ? window.setInterval(() => {
            publishNow(false);
          }, intervalMs)
        : null;

    return () => {
      if (intervalId !== null) window.clearInterval(intervalId);
      if (httpTimerRef.current !== null) {
        window.clearTimeout(httpTimerRef.current);
        httpTimerRef.current = null;
      }
      channelRef.current = null;
      try {
        bc?.close();
      } catch {
        // ignore
      }
    };
  }, [enabled, gameId, intervalMs, publishNow]);

  // Trigger rapid debounced publish whenever watched React dependencies change
  useEffect(() => {
    if (!enabled) return;
    const timer = window.setTimeout(() => {
      publishNow(false);
    }, 35);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, publishNow, ...deps]);
}

export interface UseLiveMirrorReceiverOptions {
  gameId: TikTokLiveCaptureGameId;
  accountId?: string | null;
  username?: string | null;
}

/**
 * `/live/[id]` consumer hook.
 * Merges instant BroadcastChannel updates (same-browser preview) and Server SSE/HTTP mirror records
 * (external TikTok LIVE Studio Browser Source) into a single deduplicated live state envelope.
 */
export function useLiveMirrorReceiver({
  gameId,
  accountId,
  username,
}: UseLiveMirrorReceiverOptions) {
  const [mirrorEnvelope, setMirrorEnvelope] = useState<LiveMirrorEnvelope | null>(null);
  const currentRef = useRef<LiveMirrorEnvelope | null>(null);
  const expectedRef = useRef({ gameId, accountId, username });
  expectedRef.current = { gameId, accountId, username };

  // Reset when switching games
  useEffect(() => {
    currentRef.current = null;
    setMirrorEnvelope(null);
  }, [gameId]);

  const ingestEnvelope = useCallback((incoming: LiveMirrorEnvelope | null | undefined) => {
    if (!incoming) return;
    if (!shouldAcceptMirrorEnvelope(currentRef.current, incoming, expectedRef.current)) {
      return;
    }
    currentRef.current = incoming;
    setMirrorEnvelope(incoming);
  }, []);

  const ingestServerMirror = useCallback(
    (
      payload: Record<string, unknown> | null | undefined,
      source: 'server-sse' | 'server-poll' = 'server-sse',
    ) => {
      if (!payload || typeof payload !== 'object') return;
      const incoming: LiveMirrorEnvelope = {
        gameId: payload.gameId as TikTokLiveCaptureGameId,
        accountId: typeof payload.accountId === 'string' ? payload.accountId : null,
        username: typeof payload.username === 'string' ? payload.username : null,
        version: typeof payload.version === 'number' ? payload.version : 0,
        updatedAt: typeof payload.updatedAt === 'number' ? payload.updatedAt : Date.now(),
        source,
        state: payload.state as Record<string, unknown>,
      };
      ingestEnvelope(incoming);
    },
    [ingestEnvelope],
  );

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel(LIVE_MIRROR_CHANNEL_NAME);
      bc.onmessage = (event: MessageEvent<BroadcastMirrorMessage>) => {
        const msg = event.data;
        if (msg?.type === 'mirror-update' && msg.gameId === gameId && msg.envelope) {
          ingestEnvelope({
            ...msg.envelope,
            source: 'broadcast-channel',
          });
        }
      };
      // Request immediate snapshot from any open Studio tab in the same browser
      bc.postMessage({
        type: 'mirror-request',
        gameId,
      } satisfies BroadcastMirrorMessage);
    } catch {
      bc = null;
    }

    // Retry request shortly after mount in case the studio tab was still hydrating
    const retryTimer = window.setTimeout(() => {
      try {
        bc?.postMessage({
          type: 'mirror-request',
          gameId,
        } satisfies BroadcastMirrorMessage);
      } catch {
        // ignore
      }
    }, 350);

    return () => {
      window.clearTimeout(retryTimer);
      try {
        bc?.close();
      } catch {
        // ignore
      }
    };
  }, [gameId, ingestEnvelope]);

  return {
    mirrorEnvelope,
    mirrorState: mirrorEnvelope?.state ?? null,
    ingestServerMirror,
  };
}
