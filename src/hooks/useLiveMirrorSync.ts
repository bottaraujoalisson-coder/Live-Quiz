import { useCallback, useEffect, useRef, useState } from 'react';
import type { TikTokLiveCaptureGameId } from '../utils/liveCaptureHelpers';

export const LIVE_MIRROR_CHANNEL_NAME = 'levelup_tiktok_live_mirror_v1';

export interface LiveMirrorEnvelope<T extends Record<string, unknown> = Record<string, unknown>> {
  gameId: TikTokLiveCaptureGameId;
  accountId?: string | null;
  username?: string | null;
  sessionId?: string | null;
  sessionEpoch?: number;
  seq?: number;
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

function createPublisherSessionId(): string {
  return `pub_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Pure last-write-wins & identity filter for Live Mirror envelopes.
 * Prevents stale frames from overwriting newer Studio state and guarantees
 * messages from a different game or different streamer account are ignored.
 * Uses per-mount sessionId + sessionEpoch + monotonic seq to remain immune
 * to PC-vs-server clock skew and Studio page reloads (F5).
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

  const incVer = typeof incoming.version === 'number' ? incoming.version : 0;
  const curVer = typeof current.version === 'number' ? current.version : 0;

  if (incoming.sessionId && current.sessionId) {
    if (incoming.sessionId === current.sessionId) {
      const incSeq = typeof incoming.seq === 'number' ? incoming.seq : incVer;
      const curSeq = typeof current.seq === 'number' ? current.seq : curVer;
      if (incSeq > curSeq) return true;
      if (incSeq < curSeq) return false;
      if (incoming.source === 'broadcast-channel' && current.source !== 'broadcast-channel') {
        return true;
      }
      return incVer >= curVer;
    }

    // Different sessionId (e.g., Studio page reloaded with F5)
    const hasIncEpoch =
      typeof incoming.sessionEpoch === 'number' && Number.isFinite(incoming.sessionEpoch);
    const hasCurEpoch =
      typeof current.sessionEpoch === 'number' && Number.isFinite(current.sessionEpoch);
    if (hasIncEpoch && hasCurEpoch) {
      if (incoming.sessionEpoch! > current.sessionEpoch! + 25) return true;
      if (incoming.sessionEpoch! < current.sessionEpoch! - 25) return false;
    }

    if (incoming.source !== 'broadcast-channel' && current.source !== 'broadcast-channel') {
      if (incVer !== curVer) return incVer > curVer;
    }
    if (incoming.source === 'broadcast-channel' && current.source !== 'broadcast-channel') {
      return true;
    }
  }

  const incTime = typeof incoming.updatedAt === 'number' ? incoming.updatedAt : 0;
  const curTime = typeof current.updatedAt === 'number' ? current.updatedAt : 0;

  if (incTime > curTime) return true;
  if (incTime < curTime - 50) return false;

  if (incoming.source === 'broadcast-channel' && current.source !== 'broadcast-channel') {
    return true;
  }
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
  /** Optional external store subscription helper for instant push on imperative/Zustand updates */
  subscribeTrigger?: (notify: () => void) => (() => void) | void;
  /** Periodic push interval in ms to keep timers / animations / physics continuously mirrored (default 900ms) */
  intervalMs?: number;
  /** Minimum delay between HTTP POST relays to server (default 240ms) */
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
  subscribeTrigger,
  intervalMs = 900,
  httpThrottleMs = 240,
}: UseLiveMirrorPublisherOptions<T>): void {
  const getStateRef = useRef(getState);
  getStateRef.current = getState;

  const authTokenRef = useRef(authToken);
  authTokenRef.current = authToken;

  const accountIdRef = useRef(accountId);
  accountIdRef.current = accountId;

  const usernameRef = useRef(username);
  usernameRef.current = username;

  const subscribeTriggerRef = useRef(subscribeTrigger);
  subscribeTriggerRef.current = subscribeTrigger;

  const channelRef = useRef<BroadcastChannel | null>(null);
  const sessionIdRef = useRef<string>(createPublisherSessionId());
  const sessionEpochRef = useRef<number>(Date.now());
  const localSeqRef = useRef(0);
  const lastHttpSentAtRef = useRef(0);
  const httpInFlightRef = useRef(false);
  const pendingHttpFlushRef = useRef(false);
  const httpTimerRef = useRef<number | null>(null);
  const triggerDebounceRef = useRef<number | null>(null);
  const lastPayloadHashRef = useRef<string>('');
  // null = unknown (first push checks), 0 = no OBS/SSE capture connected (idle 20s HTTP cadence, instant BroadcastChannel), >0 = real-time HTTP mirror
  const activeCaptureListenersRef = useRef<number | null>(null);

  const pushToServer = useCallback(
    async (serializedState: string, seq: number, force = false) => {
      if (!enabled) return;
      const now = Date.now();
      const elapsed = now - lastHttpSentAtRef.current;
      const effectiveThrottleMs =
        activeCaptureListenersRef.current === 0 ? 20_000 : httpThrottleMs;

      if (httpInFlightRef.current || (!force && elapsed < effectiveThrottleMs)) {
        pendingHttpFlushRef.current = true;
        if (httpTimerRef.current === null) {
          const waitMs = Math.max(45, effectiveThrottleMs - elapsed);
          httpTimerRef.current = window.setTimeout(() => {
            httpTimerRef.current = null;
            if (pendingHttpFlushRef.current) {
              pendingHttpFlushRef.current = false;
              const latest = getStateRef.current();
              if (latest) {
                try {
                  const latestSerialized = JSON.stringify(latest);
                  lastPayloadHashRef.current = latestSerialized;
                  localSeqRef.current += 1;
                  void pushToServer(latestSerialized, localSeqRef.current, true);
                } catch {
                  // ignore serialization error
                }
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
          Accept: 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        };
        if (authTokenRef.current) {
          headers.Authorization = `Bearer ${authTokenRef.current}`;
        }
        const usernamePart = usernameRef.current
          ? `"username":${JSON.stringify(usernameRef.current)},`
          : '';
        const body = `{"gameId":${JSON.stringify(gameId)},${usernamePart}"sessionId":${JSON.stringify(
          sessionIdRef.current,
        )},"sessionEpoch":${sessionEpochRef.current},"seq":${seq},"state":${serializedState}}`;
        const res = await fetch('/api/live-capture/mirror', {
          method: 'POST',
          headers,
          credentials: 'include',
          body,
        });
        if (!res.ok) {
          lastPayloadHashRef.current = '';
        } else {
          const payload = (await res.json().catch(() => null)) as {
            activeListeners?: number;
          } | null;
          if (typeof payload?.activeListeners === 'number') {
            activeCaptureListenersRef.current = payload.activeListeners;
          }
        }
      } catch {
        // Clear last hash so transient failures automatically retry on next tick
        lastPayloadHashRef.current = '';
      } finally {
        httpInFlightRef.current = false;
        if (pendingHttpFlushRef.current) {
          pendingHttpFlushRef.current = false;
          const latest = getStateRef.current();
          if (latest) {
            try {
              const latestSerialized = JSON.stringify(latest);
              lastPayloadHashRef.current = latestSerialized;
              localSeqRef.current += 1;
              void pushToServer(latestSerialized, localSeqRef.current, false);
            } catch {
              // ignore serialization error
            }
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

      localSeqRef.current += 1;
      const seq = localSeqRef.current;
      const envelope: LiveMirrorEnvelope<T> = {
        gameId,
        accountId: accountIdRef.current || null,
        username: normalizeHandle(usernameRef.current) || null,
        sessionId: sessionIdRef.current,
        sessionEpoch: sessionEpochRef.current,
        seq,
        version: seq,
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

      void pushToServer(serialized, seq, force);
    },
    [enabled, gameId, pushToServer],
  );

  // Set up BroadcastChannel listener for instant hydration requests from /live/[id] preview
  useEffect(() => {
    if (!enabled) return;
    sessionIdRef.current = createPublisherSessionId();
    sessionEpochRef.current = Date.now();
    localSeqRef.current = 0;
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

    const handleCaptureListeners = (event: Event) => {
      const detail = (event as CustomEvent<{ activeListeners?: number }>).detail;
      if (typeof detail?.activeListeners !== 'number') return;
      const prev = activeCaptureListenersRef.current;
      activeCaptureListenersRef.current = detail.activeListeners;
      // Wake immediately when an OBS / LIVE Studio SSE listener connects!
      if (detail.activeListeners > 0 && (prev === 0 || prev === null)) {
        if (httpTimerRef.current !== null) {
          window.clearTimeout(httpTimerRef.current);
          httpTimerRef.current = null;
        }
        publishNow(true);
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('levelup:capture-listeners', handleCaptureListeners);
    }

    // Immediately publish initial state on mount so external browser sources hydrate right away
    publishNow(true);

    const scheduleTriggerPublish = () => {
      if (triggerDebounceRef.current !== null) return;
      triggerDebounceRef.current = window.setTimeout(() => {
        triggerDebounceRef.current = null;
        publishNow(false);
      }, 50);
    };

    const unsubExternal = subscribeTriggerRef.current?.(scheduleTriggerPublish);

    const intervalId =
      intervalMs > 0
        ? window.setInterval(() => {
            publishNow(false);
          }, intervalMs)
        : null;

    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('levelup:capture-listeners', handleCaptureListeners);
      }
      if (typeof unsubExternal === 'function') {
        unsubExternal();
      }
      if (intervalId !== null) window.clearInterval(intervalId);
      if (httpTimerRef.current !== null) {
        window.clearTimeout(httpTimerRef.current);
        httpTimerRef.current = null;
      }
      if (triggerDebounceRef.current !== null) {
        window.clearTimeout(triggerDebounceRef.current);
        triggerDebounceRef.current = null;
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
    }, 50);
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
        sessionId: typeof payload.sessionId === 'string' ? payload.sessionId : null,
        sessionEpoch: typeof payload.sessionEpoch === 'number' ? payload.sessionEpoch : undefined,
        seq: typeof payload.seq === 'number' ? payload.seq : undefined,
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
    mirrorServerVersion:
      mirrorEnvelope && mirrorEnvelope.source !== 'broadcast-channel'
        ? mirrorEnvelope.version
        : 0,
    ingestServerMirror,
  };
}
