import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  CheckStatusResult,
  ClientWsMessage,
  LiveEventItem,
  QuizQuestion,
  RoomMetadata,
  ServerWsMessage,
  SessionSnapshot,
} from '../types/tiktok';
import { createInitialQuizState } from '../utils/quizHelpers';
import {
  DEFAULT_TIKTOK_USERNAME,
  createInitialStats,
  getCurrentDailyDateKey,
  mergePolledSessionSnapshot,
  prependBoundedEvent,
  sanitizeUsername,
} from '../utils/tiktokHelpers';

export interface VerifiedTikTokSync {
  username: string;
  syncToken: string;
  expiresAt: number;
  roomId: string | null;
  roomMetadata: RoomMetadata | null;
  checkedAt: number;
}

export type TikTokSyncState =
  | 'idle'
  | 'validating'
  | 'verified_live'
  | 'offline_or_failed';

export interface UseTikTokLiveOptions {
  enabled?: boolean;
  authToken?: string | null;
  onTimeStatus?: (payload: {
    userId: string;
    exhausted?: boolean;
    paused?: boolean;
    message?: string;
  }) => void;
}

const PROGRESSIVE_BACKOFF_MS = [1000, 2000, 4000, 8000, 15000, 25000];
const VOLATILE_CLIENT_EVENT_BUFFER = 150;

function buildInitialSnapshot(): SessionSnapshot {
  const baseQuiz = createInitialQuizState();
  return {
    status: 'idle',
    username: DEFAULT_TIKTOK_USERNAME,
    roomId: null,
    connectedAt: null,
    dailyDateKey: getCurrentDailyDateKey(),
    options: {
      processInitialData: true,
      enableExtendedGiftInfo: false,
    },
    roomMetadata: null,
    stats: createInitialStats(),
    topGifters: [],
    likeRankings: [],
    shareRankings: [],
    coinRankings: [],
    maxLoveCombo: null,
    recentGifts: [],
    recentFollowers: [],
    recentMembers: [],
    quiz: baseQuiz,
    events: [],
    lastError: null,
  };
}

const INITIAL_SNAPSHOT: SessionSnapshot = buildInitialSnapshot();

export function useTikTokLive(options: UseTikTokLiveOptions = {}) {
  const enabled = options.enabled ?? true;
  const authToken = options.authToken ?? null;

  const [snapshot, setSnapshot] = useState<SessionSnapshot>(() => buildInitialSnapshot());
  const [wsReady, setWsReady] = useState(false);
  const [browserOnline, setBrowserOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [verifiedSync, setVerifiedSync] = useState<VerifiedTikTokSync | null>(null);
  const [syncState, setSyncState] = useState<TikTokSyncState>('idle');
  const [checkResult, setCheckResult] = useState<CheckStatusResult | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [quizNotice, setQuizNotice] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const lastWsFrameAtRef = useRef<number>(Date.now());
  const onTimeStatusRef = useRef(options.onTimeStatus);
  const authTokenRef = useRef<string | null>(authToken);
  const liveEventListenersRef = useRef<Set<(event: LiveEventItem) => void>>(new Set());
  const deliveredEventIdsRef = useRef<Set<string>>(new Set());
  const hasHydratedSnapshotRef = useRef<boolean>(false);
  const hookMountedAtRef = useRef<number>(Date.now());
  const latestEventIdRef = useRef<string | undefined>(undefined);
  const totalEventsRef = useRef<number>(0);

  const markEventsAsDelivered = useCallback((events?: LiveEventItem[] | null) => {
    if (!Array.isArray(events) || events.length === 0) return;
    const seen = deliveredEventIdsRef.current;
    for (const ev of events) {
      if (ev && ev.id) {
        seen.add(ev.id);
      }
    }
    while (seen.size > 4000) {
      const oldest = seen.values().next().value;
      if (!oldest) break;
      seen.delete(oldest);
    }
  }, []);

  const dispatchRealTimeEvent = useCallback((evt: LiveEventItem) => {
    if (!evt || !evt.id) return;
    const seen = deliveredEventIdsRef.current;
    if (seen.has(evt.id)) return;
    seen.add(evt.id);
    if (seen.size > 4000) {
      const oldest = seen.values().next().value;
      if (oldest) seen.delete(oldest);
    }
    for (const listener of liveEventListenersRef.current) {
      try {
        listener(evt);
      } catch {
        // Ignore subscriber error
      }
    }
  }, []);

  const subscribeLiveEvents = useCallback((listener: (event: LiveEventItem) => void) => {
    liveEventListenersRef.current.add(listener);
    return () => {
      liveEventListenersRef.current.delete(listener);
    };
  }, []);

  useEffect(() => {
    onTimeStatusRef.current = options.onTimeStatus;
  }, [options.onTimeStatus]);

  useEffect(() => {
    authTokenRef.current = authToken;
  }, [authToken]);

  useEffect(() => {
    latestEventIdRef.current = snapshot.events[0]?.id;
    totalEventsRef.current = snapshot.stats.totalEvents;
  }, [snapshot.events, snapshot.stats.totalEvents]);

  // Enforce midnight daily turnover strictly in memory (no browser storage)
  useEffect(() => {
    const todayKey = getCurrentDailyDateKey();
    if (snapshot.dailyDateKey && snapshot.dailyDateKey !== todayKey) {
      setSnapshot((prev) => ({
        ...prev,
        dailyDateKey: todayKey,
        likeRankings: [],
        shareRankings: [],
        coinRankings: [],
        maxLoveCombo: null,
        quiz: {
          ...prev.quiz,
          scorerRankings: [],
        },
      }));
    }
  }, [snapshot.dailyDateKey]);

  const buildAuthHeaders = useCallback((json = false): Record<string, string> => {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    };
    if (json) {
      headers['Content-Type'] = 'application/json';
    }
    const tok = authTokenRef.current;
    if (tok) {
      headers.Authorization = `Bearer ${tok}`;
    }
    return headers;
  }, []);

  useEffect(() => {
    const handleOnline = () => setBrowserOnline(true);
    const handleOffline = () => setBrowserOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!enabled) {
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setWsReady(false);
      deliveredEventIdsRef.current.clear();
      hasHydratedSnapshotRef.current = false;
      setSnapshot(INITIAL_SNAPSHOT);
      setVerifiedSync(null);
      setSyncState('idle');
      setCheckResult(null);
      setValidationError(null);
      return;
    }

    let disposed = false;
    let everOpenedWs = false;
    let consecutiveFailCount = 0;

    const connectSocket = () => {
      if (disposed) return;
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const tokenQuery = authToken ? `?token=${encodeURIComponent(authToken)}` : '';
      let socket: WebSocket;
      try {
        socket = new WebSocket(`${protocol}//${window.location.host}/ws${tokenQuery}`);
      } catch {
        return;
      }
      wsRef.current = socket;

      socket.onopen = () => {
        if (disposed) {
          socket.close();
          return;
        }
        lastWsFrameAtRef.current = Date.now();
        const wasReconnect = everOpenedWs;
        everOpenedWs = true;
        consecutiveFailCount = 0;
        setWsReady(true);
        if (wasReconnect) {
          try {
            socket.send(
              JSON.stringify({
                type: 'sync',
                lastEventId: latestEventIdRef.current,
                totalEvents: totalEventsRef.current,
              }),
            );
          } catch {
            // Ignore transient frame error on open
          }
        }
      };

      socket.onclose = () => {
        if (disposed) return;
        setWsReady(false);
        wsRef.current = null;
        consecutiveFailCount += 1;
        const delayMs =
          PROGRESSIVE_BACKOFF_MS[
            Math.min(consecutiveFailCount - 1, PROGRESSIVE_BACKOFF_MS.length - 1)
          ];
        if (reconnectTimerRef.current !== null) {
          window.clearTimeout(reconnectTimerRef.current);
        }
        reconnectTimerRef.current = window.setTimeout(connectSocket, delayMs);
      };

      socket.onmessage = (msg) => {
        if (disposed) return;
        lastWsFrameAtRef.current = Date.now();
        try {
          const data = JSON.parse(msg.data) as ServerWsMessage;
          if (data.type === 'snapshot') {
            const incomingEvents = Array.isArray(data.payload?.events) ? data.payload.events : [];
            if (!hasHydratedSnapshotRef.current) {
              markEventsAsDelivered(incomingEvents);
              hasHydratedSnapshotRef.current = true;
            } else if (incomingEvents.length > 0) {
              // Dispatch any unseen fresh events carried by reconnect/sync/flush snapshots
              // instead of silently marking them as delivered and dropping likes/gifts.
              const freshnessFloorMs = hookMountedAtRef.current - 1_500;
              const unseen = [...incomingEvents]
                .filter((ev) => ev && ev.id && !deliveredEventIdsRef.current.has(ev.id))
                .sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
              for (const ev of unseen) {
                if (typeof ev.timestamp === 'number' && ev.timestamp > 0 && ev.timestamp < freshnessFloorMs) {
                  deliveredEventIdsRef.current.add(ev.id);
                  continue;
                }
                dispatchRealTimeEvent(ev);
              }
            }
            setSnapshot((prev) => {
              const todayKey = getCurrentDailyDateKey();
              const incoming = data.payload;
              const sameDay = (incoming.dailyDateKey || todayKey) === (prev.dailyDateKey || todayKey);
              if (!sameDay) return incoming;
              return {
                ...incoming,
                likeRankings:
                  incoming.likeRankings.length > 0 ? incoming.likeRankings : prev.likeRankings,
                shareRankings:
                  (incoming.shareRankings?.length ?? 0) > 0
                    ? incoming.shareRankings
                    : prev.shareRankings ?? [],
                coinRankings:
                  incoming.coinRankings.length > 0 ? incoming.coinRankings : prev.coinRankings,
                maxLoveCombo: incoming.maxLoveCombo ?? prev.maxLoveCombo ?? null,
              };
            });
          } else if (data.type === 'status') {
            setSnapshot((prev) => ({
              ...prev,
              ...data.payload,
            }));
          } else if (data.type === 'room') {
            setSnapshot((prev) => ({
              ...prev,
              roomMetadata: data.payload
                ? {
                    ...data.payload,
                    availableGifts:
                      data.payload.availableGifts && data.payload.availableGifts.length > 0
                        ? data.payload.availableGifts
                        : prev.roomMetadata?.availableGifts ?? [],
                  }
                : null,
            }));
          } else if (data.type === 'stats_delta') {
            setSnapshot((prev) => ({
              ...prev,
              stats: data.payload.stats,
              likeRankings: data.payload.likeRankings ?? prev.likeRankings,
              roomMetadata:
                data.payload.roomMetadataPatch && prev.roomMetadata
                  ? {
                      ...prev.roomMetadata,
                      ...data.payload.roomMetadataPatch,
                    }
                  : prev.roomMetadata,
            }));
          } else if (data.type === 'captureListeners') {
            if (typeof window !== 'undefined') {
              window.dispatchEvent(
                new CustomEvent('levelup:capture-listeners', {
                  detail: data.payload,
                }),
              );
            }
          } else if (data.type === 'quiz') {
            if (data.payload.roundActive) {
              setQuizNotice(null);
            }
            setSnapshot((prev) => ({
              ...prev,
              quiz: data.payload,
            }));
          } else if (data.type === 'quizNotice') {
            setQuizNotice(data.payload.message);
          } else if (data.type === 'timeStatus') {
            onTimeStatusRef.current?.(data.payload);
            if (data.payload.message) {
              setQuizNotice(data.payload.message);
            }
          } else if (data.type === 'event') {
            dispatchRealTimeEvent(data.payload.event);
            setSnapshot((prev) => ({
              ...prev,
              stats: data.payload.stats,
              topGifters: data.payload.topGifters ?? prev.topGifters,
              likeRankings: data.payload.likeRankings ?? prev.likeRankings,
              shareRankings: data.payload.shareRankings ?? prev.shareRankings ?? [],
              coinRankings: data.payload.coinRankings ?? prev.coinRankings,
              maxLoveCombo:
                data.payload.maxLoveCombo !== undefined
                  ? data.payload.maxLoveCombo
                  : prev.maxLoveCombo,
              recentGifts: data.payload.recentGifts ?? prev.recentGifts,
              recentFollowers: data.payload.recentFollowers ?? prev.recentFollowers,
              recentMembers: data.payload.recentMembers ?? prev.recentMembers,
              quiz: data.payload.quiz ?? prev.quiz,
              events: prependBoundedEvent(
                prev.events,
                data.payload.event,
                VOLATILE_CLIENT_EVENT_BUFFER,
              ),
            }));
          } else if (data.type === 'cleared') {
            deliveredEventIdsRef.current.clear();
            setSnapshot((prev) => ({
              ...prev,
              events: [],
              stats: data.payload.stats,
              likeRankings: data.payload.likeRankings,
              shareRankings: data.payload.shareRankings ?? [],
              coinRankings: data.payload.coinRankings,
              maxLoveCombo: data.payload.maxLoveCombo ?? null,
              recentGifts: data.payload.recentGifts,
              recentFollowers: data.payload.recentFollowers,
              recentMembers: data.payload.recentMembers ?? [],
            }));
          }
        } catch {
          // Ignore malformed frame
        }
      };
    };

    const handleWindowOnline = () => {
      if (!disposed && (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN)) {
        consecutiveFailCount = 0;
        connectSocket();
      }
    };

    const handleVisibilityOrFocus = () => {
      if (disposed) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const socket = wsRef.current;
      if (!socket || socket.readyState === WebSocket.CLOSED || socket.readyState === WebSocket.CLOSING) {
        consecutiveFailCount = 0;
        connectSocket();
      } else if (socket.readyState === WebSocket.OPEN) {
        try {
          socket.send(JSON.stringify({ type: 'sync' }));
        } catch {
          // Ignore send error
        }
      }
    };

    window.addEventListener('online', handleWindowOnline);
    window.addEventListener('pageshow', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    connectSocket();

    fetch('/api/tiktok/status', {
      credentials: 'include',
      headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: SessionSnapshot | null) => {
        if (!disposed && data) {
          markEventsAsDelivered(data.events);
          hasHydratedSnapshotRef.current = true;
          setSnapshot((prev) => {
            const todayKey = getCurrentDailyDateKey();
            const sameDay = (data.dailyDateKey || todayKey) === (prev.dailyDateKey || todayKey);
            if (!sameDay) return data;
            return {
              ...data,
              likeRankings:
                data.likeRankings.length > 0 ? data.likeRankings : prev.likeRankings,
              shareRankings:
                (data.shareRankings?.length ?? 0) > 0
                  ? data.shareRankings
                  : prev.shareRankings ?? [],
              coinRankings:
                data.coinRankings.length > 0 ? data.coinRankings : prev.coinRankings,
              maxLoveCombo: data.maxLoveCombo ?? prev.maxLoveCombo ?? null,
            };
          });
        }
      })
      .catch(() => {
        // WS will synchronize state once ready
      });

    return () => {
      disposed = true;
      window.removeEventListener('online', handleWindowOnline);
      window.removeEventListener('pageshow', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [enabled, authToken, dispatchRealTimeEvent, markEventsAsDelivered]);

  // Continuous Hybrid Synchronization & Anti-Stall Watchdog:
  // - When /ws is unavailable (!wsReady), polls every 1.8s.
  // - When /ws IS active (wsReady), runs an 8s heartbeat that checks for midnight daily turnover,
  //   pings the WebSocket on silence, and reconciles via HTTP /api/tiktok/status with strict
  //   deduplication (`mergePolledSessionSnapshot`) so events never stop arriving mid-stream.
  useEffect(() => {
    if (!enabled) return;
    if (
      snapshot.status !== 'connected' &&
      snapshot.status !== 'connecting' &&
      snapshot.status !== 'reconnecting'
    ) {
      return;
    }
    const activeUsername = snapshot.username;
    if (!activeUsername) return;

    let cancelled = false;
    let inFlight = false;

    const pollStatus = async () => {
      if (cancelled || inFlight) return;
      const now = Date.now();
      const wsSilenceMs = now - lastWsFrameAtRef.current;

      if (wsReady) {
        if (wsSilenceMs >= 10_000 && wsRef.current?.readyState === WebSocket.OPEN) {
          try {
            wsRef.current.send(
              JSON.stringify({
                type: 'sync',
                lastEventId: latestEventIdRef.current,
                totalEvents: totalEventsRef.current,
              }),
            );
          } catch {
            // Fall through to HTTP reconciliation
          }
        }
        // While WebSocket is open and responsive (< 18s silence), do NOT duplicate traffic with HTTP /api/tiktok/status polling
        if (wsSilenceMs < 18_000 && wsRef.current?.readyState === WebSocket.OPEN) {
          return;
        }
        // If WebSocket has been silent for > 28s despite sending sync, force reconnect socket
        if (wsSilenceMs > 28_000 && wsRef.current) {
          try {
            wsRef.current.close();
          } catch {
            // Ignore close error
          }
        }
      }

      inFlight = true;
      try {
        const res = await fetch(
          `/api/tiktok/status?username=${encodeURIComponent(activeUsername)}&connected=1`,
          {
            credentials: 'include',
            headers: {
              Accept: 'application/json',
              ...buildAuthHeaders(false),
            },
          },
        );
        if (!cancelled && res.ok) {
          const incoming = (await res.json()) as SessionSnapshot;
          if (incoming && typeof incoming.status === 'string') {
            if (Array.isArray(incoming.events) && incoming.events.length > 0) {
              if (!hasHydratedSnapshotRef.current) {
                markEventsAsDelivered(incoming.events);
                hasHydratedSnapshotRef.current = true;
              } else {
                const freshnessFloorMs = hookMountedAtRef.current - 1_500;
                const unseen = [...incoming.events]
                  .filter((ev) => ev && ev.id && !deliveredEventIdsRef.current.has(ev.id))
                  .sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
                for (const ev of unseen) {
                  if (typeof ev.timestamp === 'number' && ev.timestamp > 0 && ev.timestamp < freshnessFloorMs) {
                    deliveredEventIdsRef.current.add(ev.id);
                    continue;
                  }
                  dispatchRealTimeEvent(ev);
                }
              }
            } else if (!hasHydratedSnapshotRef.current) {
              hasHydratedSnapshotRef.current = true;
            }
            setSnapshot((prev) => {
              if (prev.status === 'disconnected' || prev.status === 'idle') {
                return prev;
              }
              const merged = mergePolledSessionSnapshot(prev, incoming);
              return {
                ...merged,
                events: merged.events.slice(0, VOLATILE_CLIENT_EVENT_BUFFER),
              };
            });
          }
        }
      } catch {
        // Ignore transient network hiccup during polling
      } finally {
        inFlight = false;
      }
    };

    const intervalMs = wsReady ? 5000 : 1000;
    if (!wsReady) {
      void pollStatus();
    }
    const intervalId = window.setInterval(() => {
      void pollStatus();
    }, intervalMs);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [
    enabled,
    wsReady,
    snapshot.status,
    snapshot.username,
    buildAuthHeaders,
    dispatchRealTimeEvent,
    markEventsAsDelivered,
  ]);

  // Keep host awake & verify daily midnight turnover every 60s
  useEffect(() => {
    if (!enabled) return;
    const keepaliveId = window.setInterval(() => {
      const todayKey = getCurrentDailyDateKey();
      setSnapshot((prev) => {
        if (prev.dailyDateKey && prev.dailyDateKey !== todayKey) {
          return {
            ...prev,
            dailyDateKey: todayKey,
            likeRankings: [],
            shareRankings: [],
            coinRankings: [],
            maxLoveCombo: null,
            quiz: {
              ...prev.quiz,
              scorerRankings: [],
            },
          };
        }
        return prev;
      });
      // Only fetch /api/health if WebSocket is not already maintaining a 30s ping/pong connection
      if (snapshot.status === 'connected' && !wsReady) {
        fetch('/api/health', { cache: 'no-store' }).catch(() => {
          // Ignore transient keepalive error
        });
      }
    }, 60_000);
    return () => {
      window.clearInterval(keepaliveId);
    };
  }, [enabled, snapshot.status, wsReady]);

  const sendWs = useCallback((payload: ClientWsMessage): boolean => {
    const socket = wsRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }, []);

  const clearSyncVerification = useCallback(() => {
    setVerifiedSync(null);
    setSyncState('idle');
    setCheckResult(null);
  }, []);

  const refreshSyncVerification = useCallback(
    (syncToken: string, expiresAt: number, username?: string | null, roomId?: string | null) => {
      if (!syncToken || !Number.isFinite(expiresAt)) return;
      setVerifiedSync((prev) => {
        const resolvedUsername = username || prev?.username || snapshot.username;
        if (!resolvedUsername) return prev;
        return {
          username: resolvedUsername,
          syncToken,
          expiresAt,
          roomId: roomId ?? prev?.roomId ?? snapshot.roomId ?? null,
          roomMetadata: prev?.roomMetadata ?? snapshot.roomMetadata ?? null,
          checkedAt: Date.now(),
        };
      });
      setSyncState('verified_live');
    },
    [snapshot.username, snapshot.roomId, snapshot.roomMetadata],
  );

  const syncTikTokValidate = useCallback(
    async (rawUsername: string): Promise<CheckStatusResult | null> => {
      const check = sanitizeUsername(rawUsername);
      if (!check.ok) {
        setValidationError(check.error);
        setVerifiedSync(null);
        setSyncState('offline_or_failed');
        return null;
      }
      setValidationError(null);
      setCheckingStatus(true);
      setSyncState('validating');
      setVerifiedSync(null);

      const attemptSyncRequest = async () => {
        const controller = new AbortController();
        const abortTimer = window.setTimeout(() => controller.abort(), 16_000);
        try {
          const res = await fetch('/api/tiktok/sync-validate', {
            method: 'POST',
            credentials: 'include',
            signal: controller.signal,
            headers: buildAuthHeaders(true),
            body: JSON.stringify({ username: check.username }),
          });
          const data = (await res.json().catch(() => null)) as CheckStatusResult | null;
          return { res, data };
        } finally {
          window.clearTimeout(abortTimer);
        }
      };

      try {
        let attemptResult: { res: Response; data: CheckStatusResult | null };
        try {
          attemptResult = await attemptSyncRequest();
        } catch (firstErr) {
          const isTransientNetworkError =
            firstErr instanceof Error &&
            (firstErr.name === 'AbortError' || firstErr.name === 'TypeError');
          if (!isTransientNetworkError) {
            throw firstErr;
          }
          await new Promise((resolve) => window.setTimeout(resolve, 500));
          attemptResult = await attemptSyncRequest();
        }

        const { res, data } = attemptResult;
        const rawPayload = data as (CheckStatusResult & { error?: CheckStatusResult['error'] | string }) | null;
        if (!rawPayload || typeof rawPayload !== 'object') {
          const fallbackErr: CheckStatusResult = {
            username: check.username,
            checkedAt: Date.now(),
            isLive: false,
            roomId: null,
            roomMetadata: null,
            error: {
              code: 'NETWORK_ERROR',
              title: 'Não foi possível verificar o TikTok',
              detail: 'Resposta inválida do servidor durante a sincronização.',
            },
          };
          setCheckResult(fallbackErr);
          setSyncState('offline_or_failed');
          return fallbackErr;
        }

        const normalizedError =
          typeof rawPayload.error === 'string'
            ? {
                code: (res.status === 401 ? 'UNKNOWN' : 'NETWORK_ERROR') as NonNullable<
                  CheckStatusResult['error']
                >['code'],
                title:
                  res.status === 401
                    ? 'Sessão expirada — faça login novamente'
                    : 'Não foi possível sincronizar o TikTok',
                detail: rawPayload.error,
              }
            : rawPayload.error ?? null;

        const normalizedData: CheckStatusResult = {
          ...rawPayload,
          username: rawPayload.username || check.username,
          checkedAt: rawPayload.checkedAt || Date.now(),
          isLive: Boolean(rawPayload.isLive),
          roomId: rawPayload.roomId ?? null,
          roomMetadata: rawPayload.roomMetadata ?? null,
          error: normalizedError,
        };

        setCheckResult(normalizedData);
        if (normalizedData.roomMetadata) {
          setSnapshot((prev) => ({
            ...prev,
            roomMetadata: normalizedData.roomMetadata,
            roomId: normalizedData.roomId ?? prev.roomId,
          }));
        }

        if (res.ok && normalizedData.isLive && normalizedData.syncToken) {
          const nextSync: VerifiedTikTokSync = {
            username: normalizedData.username,
            syncToken: normalizedData.syncToken,
            expiresAt: normalizedData.syncExpiresAt ?? Date.now() + 15 * 60 * 1000,
            roomId: normalizedData.roomId ?? null,
            roomMetadata: normalizedData.roomMetadata ?? null,
            checkedAt: normalizedData.checkedAt,
          };
          setVerifiedSync(nextSync);
          setSyncState('verified_live');
        } else {
          setVerifiedSync(null);
          setSyncState('offline_or_failed');
        }
        return normalizedData;
      } catch {
        const errResult: CheckStatusResult = {
          username: check.username,
          checkedAt: Date.now(),
          isLive: false,
          roomId: null,
          roomMetadata: null,
          error: {
            code: 'NETWORK_ERROR',
            title: 'Falha de comunicação ao sincronizar TikTok',
            detail: 'Verifique sua internet e tente clicar em SINCRONIZAR TIKTOK novamente.',
          },
        };
        setCheckResult(errResult);
        setVerifiedSync(null);
        setSyncState('offline_or_failed');
        return errResult;
      } finally {
        setCheckingStatus(false);
      }
    },
    [buildAuthHeaders],
  );

  const checkStatus = useCallback(
    async (rawUsername: string): Promise<CheckStatusResult | null> => {
      return syncTikTokValidate(rawUsername);
    },
    [syncTikTokValidate],
  );

  const connect = useCallback(
    async (
      rawUsername: string,
      opts?: {
        processInitialData?: boolean;
        enableExtendedGiftInfo?: boolean;
        authToken?: string | null;
        liveSyncToken?: string | null;
      },
    ) => {
      const check = sanitizeUsername(rawUsername);
      if (!check.ok) {
        setValidationError(check.error);
        return;
      }
      setValidationError(null);

      const resolvedToken = opts?.authToken ?? authTokenRef.current ?? undefined;
      const matchingSyncToken =
        opts?.liveSyncToken ??
        (verifiedSync &&
        verifiedSync.username.toLowerCase() === check.username.toLowerCase() &&
        verifiedSync.expiresAt > Date.now()
          ? verifiedSync.syncToken
          : undefined);

      const connOpts = {
        processInitialData: opts?.processInitialData ?? true,
        enableExtendedGiftInfo: opts?.enableExtendedGiftInfo ?? false,
      };

      setSnapshot((prev) => ({
        ...prev,
        status: 'connecting',
        username: check.username,
        lastError: null,
      }));
      try {
        const headers = buildAuthHeaders(true);
        if (resolvedToken) {
          headers.Authorization = `Bearer ${resolvedToken}`;
        }
        const res = await fetch('/api/tiktok/connect', {
          method: 'POST',
          credentials: 'include',
          headers,
          body: JSON.stringify({
            username: check.username,
            processInitialData: connOpts.processInitialData,
            enableExtendedGiftInfo: connOpts.enableExtendedGiftInfo,
            ...(matchingSyncToken ? { liveSyncToken: matchingSyncToken } : {}),
          }),
        });
        if (res.ok) {
          const next = (await res.json()) as SessionSnapshot;
          markEventsAsDelivered(next.events);
          hasHydratedSnapshotRef.current = true;
          hookMountedAtRef.current = Date.now();
          setSnapshot(next);
        } else {
          const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
          if (errBody?.error) {
            setValidationError(errBody.error);
          }
          setSnapshot((prev) => ({
            ...prev,
            status: 'idle',
          }));
        }
      } catch {
        const sentViaWs = sendWs({
          type: 'connect',
          username: check.username,
          ...(resolvedToken ? { authToken: resolvedToken } : {}),
          ...(matchingSyncToken ? { liveSyncToken: matchingSyncToken } : {}),
          options: connOpts,
        });
        if (!sentViaWs) {
          setSnapshot((prev) => ({
            ...prev,
            status: 'error',
            lastError: {
              code: 'NETWORK_ERROR',
              title: 'Não foi possível iniciar a conexão',
              detail: 'Verifique sua conexão e tente novamente em alguns instantes.',
            },
          }));
        }
      }
    },
    [sendWs, verifiedSync, buildAuthHeaders, markEventsAsDelivered],
  );

  const disconnect = useCallback(async () => {
    setValidationError(null);
    deliveredEventIdsRef.current.clear();
    hasHydratedSnapshotRef.current = false;
    setVerifiedSync(null);
    setSyncState('idle');
    setSnapshot((prev) => ({
      ...prev,
      status: 'disconnected',
      connectedAt: null,
      events: [],
    }));
    const sentViaWs = sendWs({ type: 'disconnect' });
    try {
      const res = await fetch('/api/tiktok/disconnect', {
        method: 'POST',
        credentials: 'include',
        headers: buildAuthHeaders(false),
      });
      if (res.ok) {
        const next = (await res.json()) as SessionSnapshot;
        setSnapshot({ ...next, events: [] });
      }
    } catch {
      if (!sentViaWs) {
        // Optimistic local state already transitioned to disconnected
      }
    }
  }, [sendWs, buildAuthHeaders]);

  const clearEvents = useCallback(async () => {
    const sentViaWs = sendWs({ type: 'clear' });
    if (!sentViaWs) {
      const res = await fetch('/api/tiktok/clear', {
        method: 'POST',
        credentials: 'include',
        headers: buildAuthHeaders(false),
      });
      if (res.ok) {
        const next = (await res.json()) as SessionSnapshot;
        setSnapshot(next);
      }
    }
  }, [sendWs, buildAuthHeaders]);

  const setQuizQuestion = useCallback(
    async (question: QuizQuestion, startTimer = true) => {
      const sentViaWs = sendWs({ type: 'quiz:setQuestion', question, startTimer });
      if (!sentViaWs) {
        try {
          const res = await fetch('/api/quiz/question', {
            method: 'POST',
            credentials: 'include',
            headers: buildAuthHeaders(true),
            body: JSON.stringify({ question, startTimer }),
          });
          if (res.ok) {
            const quiz = await res.json();
            setQuizNotice(null);
            setSnapshot((prev) => ({ ...prev, quiz }));
          } else if (res.status === 409) {
            const data = (await res.json().catch(() => null)) as { error?: string } | null;
            if (data?.error) setQuizNotice(data.error);
          }
        } catch {
          // Ignore network error
        }
      }
    },
    [sendWs, buildAuthHeaders],
  );

  const startQuizRound = useCallback(async () => {
    const sentViaWs = sendWs({ type: 'quiz:startRound' });
    if (!sentViaWs) {
      try {
        const res = await fetch('/api/quiz/start-round', {
          method: 'POST',
          credentials: 'include',
          headers: buildAuthHeaders(false),
        });
        if (res.ok) {
          const quiz = await res.json();
          setQuizNotice(null);
          setSnapshot((prev) => ({ ...prev, quiz }));
        } else if (res.status === 409) {
          const data = (await res.json().catch(() => null)) as { error?: string } | null;
          if (data?.error) setQuizNotice(data.error);
        }
      } catch {
        // Ignore network error
      }
    }
  }, [sendWs, buildAuthHeaders]);

  const stopQuizRound = useCallback(async () => {
    const sentViaWs = sendWs({ type: 'quiz:stopRound' });
    if (!sentViaWs) {
      try {
        const res = await fetch('/api/quiz/stop-round', {
          method: 'POST',
          credentials: 'include',
          headers: buildAuthHeaders(false),
        });
        if (res.ok) {
          const quiz = await res.json();
          setSnapshot((prev) => ({ ...prev, quiz }));
        }
      } catch {
        // Ignore network error
      }
    }
  }, [sendWs, buildAuthHeaders]);

  const setQuizRevealed = useCallback(
    async (revealed: boolean) => {
      const sentViaWs = sendWs({ type: 'quiz:setRevealed', revealed });
      if (!sentViaWs) {
        try {
          const res = await fetch('/api/quiz/reveal', {
            method: 'POST',
            credentials: 'include',
            headers: buildAuthHeaders(true),
            body: JSON.stringify({ revealed }),
          });
          if (res.ok) {
            const quiz = await res.json();
            setSnapshot((prev) => ({ ...prev, quiz }));
          }
        } catch {
          // Ignore network error
        }
      }
    },
    [sendWs, buildAuthHeaders],
  );

  const resetQuizVotes = useCallback(async () => {
    const sentViaWs = sendWs({ type: 'quiz:resetVotes' });
    if (!sentViaWs) {
      try {
        const res = await fetch('/api/quiz/reset-votes', {
          method: 'POST',
          credentials: 'include',
          headers: buildAuthHeaders(false),
        });
        if (res.ok) {
          const quiz = await res.json();
          setSnapshot((prev) => ({ ...prev, quiz }));
        }
      } catch {
        // Ignore network error
      }
    }
  }, [sendWs, buildAuthHeaders]);

  const resetQuizScoreboard = useCallback(async () => {
    const sentViaWs = sendWs({ type: 'quiz:resetScoreboard' });
    if (!sentViaWs) {
      try {
        const res = await fetch('/api/quiz/reset-scoreboard', {
          method: 'POST',
          credentials: 'include',
          headers: buildAuthHeaders(false),
        });
        if (res.ok) {
          const quiz = await res.json();
          setSnapshot((prev) => ({ ...prev, quiz }));
        }
      } catch {
        // Ignore network error
      }
    }
  }, [sendWs, buildAuthHeaders]);

  const setQuizMatchers = useCallback(
    async (giftMatchers: [string, string, string]) => {
      setSnapshot((prev) => ({
        ...prev,
        quiz: { ...prev.quiz, giftMatchers },
      }));
      const sentViaWs = sendWs({ type: 'quiz:setMatchers', giftMatchers });
      if (!sentViaWs) {
        try {
          const res = await fetch('/api/quiz/matchers', {
            method: 'POST',
            credentials: 'include',
            headers: buildAuthHeaders(true),
            body: JSON.stringify({ giftMatchers }),
          });
          if (res.ok) {
            const quiz = await res.json();
            setSnapshot((prev) => ({ ...prev, quiz }));
          }
        } catch {
          // Ignore network error
        }
      }
    },
    [sendWs, buildAuthHeaders],
  );

  const setQuizPool = useCallback(
    async (questions: QuizQuestion[]) => {
      if (!questions.length) return;
      const sentViaWs = sendWs({ type: 'quiz:setPool', questions });
      if (!sentViaWs) {
        try {
          await fetch('/api/quiz/pool', {
            method: 'POST',
            credentials: 'include',
            headers: buildAuthHeaders(true),
            body: JSON.stringify({ questions }),
          });
        } catch {
          // Ignore network error
        }
      }
    },
    [sendWs, buildAuthHeaders],
  );

  const startQuizBattery = useCallback(async () => {
    const sentViaWs = sendWs({ type: 'quiz:startBattery' });
    if (!sentViaWs) {
      try {
        const res = await fetch('/api/quiz/start-battery', {
          method: 'POST',
          credentials: 'include',
          headers: buildAuthHeaders(false),
        });
        if (res.ok) {
          const quiz = await res.json();
          setQuizNotice(null);
          setSnapshot((prev) => ({ ...prev, quiz }));
        } else if (res.status === 409) {
          const data = (await res.json().catch(() => null)) as { error?: string } | null;
          if (data?.error) setQuizNotice(data.error);
        }
      } catch {
        // Ignore network error
      }
    }
  }, [sendWs, buildAuthHeaders]);

  const pauseQuizBattery = useCallback(async () => {
    const sentViaWs = sendWs({ type: 'quiz:pauseBattery' });
    if (!sentViaWs) {
      try {
        const res = await fetch('/api/quiz/pause-battery', {
          method: 'POST',
          credentials: 'include',
          headers: buildAuthHeaders(false),
        });
        if (res.ok) {
          const quiz = await res.json();
          setSnapshot((prev) => ({ ...prev, quiz }));
        }
      } catch {
        // Ignore network error
      }
    }
  }, [sendWs, buildAuthHeaders]);

  const resumeQuizBattery = useCallback(async () => {
    const sentViaWs = sendWs({ type: 'quiz:resumeBattery' });
    if (!sentViaWs) {
      try {
        const res = await fetch('/api/quiz/resume-battery', {
          method: 'POST',
          credentials: 'include',
          headers: buildAuthHeaders(false),
        });
        if (res.ok) {
          const quiz = await res.json();
          setQuizNotice(null);
          setSnapshot((prev) => ({ ...prev, quiz }));
        } else if (res.status === 409) {
          const data = (await res.json().catch(() => null)) as { error?: string } | null;
          if (data?.error) setQuizNotice(data.error);
        }
      } catch {
        // Ignore network error
      }
    }
  }, [sendWs, buildAuthHeaders]);

  const triggerQuizIntermission = useCallback(async () => {
    const sentViaWs = sendWs({ type: 'quiz:triggerIntermission' });
    if (!sentViaWs) {
      try {
        const res = await fetch('/api/quiz/trigger-intermission', {
          method: 'POST',
          credentials: 'include',
          headers: buildAuthHeaders(false),
        });
        if (res.ok) {
          const quiz = await res.json();
          setSnapshot((prev) => ({ ...prev, quiz }));
        }
      } catch {
        // Ignore network error
      }
    }
  }, [sendWs, buildAuthHeaders]);

  return {
    snapshot,
    wsReady,
    browserOnline,
    checkingStatus,
    syncState,
    verifiedSync,
    checkResult,
    validationError,
    setValidationError,
    quizNotice,
    clearQuizNotice: () => setQuizNotice(null),
    clearCheckResult: () => setCheckResult(null),
    clearSyncVerification,
    refreshSyncVerification,
    syncTikTokValidate,
    subscribeLiveEvents,
    connect,
    disconnect,
    clearEvents,
    checkStatus,
    setQuizQuestion,
    setQuizPool,
    startQuizRound,
    stopQuizRound,
    startQuizBattery,
    pauseQuizBattery,
    resumeQuizBattery,
    triggerQuizIntermission,
    setQuizRevealed,
    resetQuizVotes,
    resetQuizScoreboard,
    setQuizMatchers,
  };
}
