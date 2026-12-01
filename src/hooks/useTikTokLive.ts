import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  CheckStatusResult,
  ClientWsMessage,
  QuizQuestion,
  RoomMetadata,
  ServerWsMessage,
  SessionSnapshot,
} from '../types/tiktok';
import { createInitialQuizState } from '../utils/quizHelpers';
import {
  DEFAULT_TIKTOK_USERNAME,
  MAX_STORED_EVENTS,
  createInitialStats,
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
const VERIFIED_SYNC_STORAGE_KEY = 'tlq_verified_sync_v1';

function readStoredVerifiedSync(): VerifiedTikTokSync | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(VERIFIED_SYNC_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<VerifiedTikTokSync>;
    if (
      typeof parsed?.username !== 'string' ||
      typeof parsed?.syncToken !== 'string' ||
      typeof parsed?.expiresAt !== 'number' ||
      parsed.expiresAt <= Date.now()
    ) {
      window.sessionStorage.removeItem(VERIFIED_SYNC_STORAGE_KEY);
      return null;
    }
    return {
      username: parsed.username,
      syncToken: parsed.syncToken,
      expiresAt: parsed.expiresAt,
      roomId: typeof parsed.roomId === 'string' ? parsed.roomId : null,
      roomMetadata: parsed.roomMetadata ?? null,
      checkedAt: typeof parsed.checkedAt === 'number' ? parsed.checkedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

function writeStoredVerifiedSync(sync: VerifiedTikTokSync | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!sync) {
      window.sessionStorage.removeItem(VERIFIED_SYNC_STORAGE_KEY);
    } else {
      window.sessionStorage.setItem(VERIFIED_SYNC_STORAGE_KEY, JSON.stringify(sync));
    }
  } catch {
    // Ignore storage quota errors
  }
}

const INITIAL_SNAPSHOT: SessionSnapshot = {
  status: 'idle',
  username: DEFAULT_TIKTOK_USERNAME,
  roomId: null,
  connectedAt: null,
  options: {
    processInitialData: true,
    enableExtendedGiftInfo: false,
  },
  roomMetadata: null,
  stats: createInitialStats(),
  topGifters: [],
  likeRankings: [],
  coinRankings: [],
  recentGifts: [],
  recentFollowers: [],
  recentMembers: [],
  quiz: createInitialQuizState(),
  events: [],
  lastError: null,
};

export function useTikTokLive(options: UseTikTokLiveOptions = {}) {
  const enabled = options.enabled ?? true;
  const authToken = options.authToken ?? null;

  const [snapshot, setSnapshot] = useState<SessionSnapshot>(INITIAL_SNAPSHOT);
  const [wsReady, setWsReady] = useState(false);
  const [browserOnline, setBrowserOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [verifiedSync, setVerifiedSync] = useState<VerifiedTikTokSync | null>(() =>
    readStoredVerifiedSync(),
  );
  const [syncState, setSyncState] = useState<TikTokSyncState>(() =>
    readStoredVerifiedSync() ? 'verified_live' : 'idle',
  );
  const [checkResult, setCheckResult] = useState<CheckStatusResult | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [quizNotice, setQuizNotice] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const onTimeStatusRef = useRef(options.onTimeStatus);
  const authTokenRef = useRef<string | null>(authToken);

  useEffect(() => {
    onTimeStatusRef.current = options.onTimeStatus;
  }, [options.onTimeStatus]);

  useEffect(() => {
    authTokenRef.current = authToken;
  }, [authToken]);

  const buildAuthHeaders = useCallback((json = false): Record<string, string> => {
    const headers: Record<string, string> = {};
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
      setSnapshot(INITIAL_SNAPSHOT);
      writeStoredVerifiedSync(null);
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
        const wasReconnect = everOpenedWs;
        everOpenedWs = true;
        consecutiveFailCount = 0;
        setWsReady(true);
        if (wasReconnect) {
          try {
            socket.send(JSON.stringify({ type: 'sync' }));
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
        // On serverless hosts where /ws does not exist, stop retrying /ws after 2 initial failures
        if (!everOpenedWs && consecutiveFailCount >= 2) {
          return;
        }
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
        try {
          const data = JSON.parse(msg.data) as ServerWsMessage;
          if (data.type === 'snapshot') {
            setSnapshot(data.payload);
          } else if (data.type === 'status') {
            setSnapshot((prev) => ({
              ...prev,
              ...data.payload,
            }));
          } else if (data.type === 'room') {
            setSnapshot((prev) => ({
              ...prev,
              roomMetadata: data.payload,
            }));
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
            setSnapshot((prev) => ({
              ...prev,
              stats: data.payload.stats,
              topGifters: data.payload.topGifters ?? prev.topGifters,
              likeRankings: data.payload.likeRankings ?? prev.likeRankings,
              coinRankings: data.payload.coinRankings ?? prev.coinRankings,
              recentGifts: data.payload.recentGifts ?? prev.recentGifts,
              recentFollowers: data.payload.recentFollowers ?? prev.recentFollowers,
              recentMembers: data.payload.recentMembers ?? prev.recentMembers,
              quiz: data.payload.quiz ?? prev.quiz,
              events: prependBoundedEvent(prev.events, data.payload.event, MAX_STORED_EVENTS),
            }));
          } else if (data.type === 'cleared') {
            setSnapshot((prev) => ({
              ...prev,
              events: [],
              stats: data.payload.stats,
              likeRankings: data.payload.likeRankings,
              coinRankings: data.payload.coinRankings,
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
          setSnapshot(data);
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
  }, [enabled, authToken]);

  // Serverless / fallback polling loop when persistent /ws is unavailable
  useEffect(() => {
    if (!enabled || wsReady) return;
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
            setSnapshot((prev) => {
              if (prev.status === 'disconnected' || prev.status === 'idle') {
                return prev;
              }
              return mergePolledSessionSnapshot(prev, incoming);
            });
          }
        }
      } catch {
        // Ignore transient network hiccup during polling
      } finally {
        inFlight = false;
      }
    };

    const intervalId = window.setInterval(pollStatus, 1800);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [enabled, wsReady, snapshot.status, snapshot.username, buildAuthHeaders]);

  // Keep host awake during active live WebSocket broadcasts
  useEffect(() => {
    if (!enabled || !wsReady || snapshot.status !== 'connected') return;
    const keepaliveId = window.setInterval(() => {
      fetch('/api/health', { cache: 'no-store' }).catch(() => {
        // Ignore transient keepalive error
      });
    }, 8 * 60 * 1000);
    return () => {
      window.clearInterval(keepaliveId);
    };
  }, [enabled, wsReady, snapshot.status]);

  const sendWs = useCallback((payload: ClientWsMessage): boolean => {
    const socket = wsRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }, []);

  const clearSyncVerification = useCallback(() => {
    writeStoredVerifiedSync(null);
    setVerifiedSync(null);
    setSyncState('idle');
    setCheckResult(null);
  }, []);

  const syncTikTokValidate = useCallback(
    async (rawUsername: string): Promise<CheckStatusResult | null> => {
      const check = sanitizeUsername(rawUsername);
      if (!check.ok) {
        setValidationError(check.error);
        writeStoredVerifiedSync(null);
        setVerifiedSync(null);
        setSyncState('offline_or_failed');
        return null;
      }
      setValidationError(null);
      setCheckingStatus(true);
      setSyncState('validating');
      writeStoredVerifiedSync(null);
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
        if (!data) {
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

        setCheckResult(data);
        if (data.roomMetadata) {
          setSnapshot((prev) => ({
            ...prev,
            roomMetadata: data.roomMetadata,
            roomId: data.roomId ?? prev.roomId,
          }));
        }

        if (res.ok && data.isLive && data.syncToken) {
          const nextSync: VerifiedTikTokSync = {
            username: data.username,
            syncToken: data.syncToken,
            expiresAt: data.syncExpiresAt ?? Date.now() + 15 * 60 * 1000,
            roomId: data.roomId ?? null,
            roomMetadata: data.roomMetadata ?? null,
            checkedAt: data.checkedAt,
          };
          writeStoredVerifiedSync(nextSync);
          setVerifiedSync(nextSync);
          setSyncState('verified_live');
        } else {
          writeStoredVerifiedSync(null);
          setVerifiedSync(null);
          setSyncState('offline_or_failed');
        }
        return data;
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
        writeStoredVerifiedSync(null);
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
    [sendWs, verifiedSync, buildAuthHeaders],
  );

  const disconnect = useCallback(async () => {
    setValidationError(null);
    writeStoredVerifiedSync(null);
    setVerifiedSync(null);
    setSyncState('idle');
    const sentViaWs = sendWs({ type: 'disconnect' });
    if (!sentViaWs) {
      const res = await fetch('/api/tiktok/disconnect', {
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
    syncTikTokValidate,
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
    triggerQuizIntermission,
    setQuizRevealed,
    resetQuizVotes,
    resetQuizScoreboard,
    setQuizMatchers,
  };
}
