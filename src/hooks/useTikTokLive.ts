import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  CheckStatusResult,
  ClientWsMessage,
  QuizQuestion,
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

export function useTikTokLive() {
  const [snapshot, setSnapshot] = useState<SessionSnapshot>(INITIAL_SNAPSHOT);
  const [wsReady, setWsReady] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [checkResult, setCheckResult] = useState<CheckStatusResult | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [quizNotice, setQuizNotice] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let disposed = false;
    let everOpenedWs = false;
    let consecutiveFailCount = 0;

    const connectSocket = () => {
      if (disposed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      let socket: WebSocket;
      try {
        socket = new WebSocket(`${protocol}//${window.location.host}/ws`);
      } catch {
        return;
      }
      wsRef.current = socket;

      socket.onopen = () => {
        if (disposed) {
          socket.close();
          return;
        }
        everOpenedWs = true;
        consecutiveFailCount = 0;
        setWsReady(true);
      };

      socket.onclose = () => {
        if (disposed) return;
        setWsReady(false);
        wsRef.current = null;
        consecutiveFailCount += 1;
        // On serverless hosts (e.g., Netlify) where /ws does not exist, stop retrying /ws
        // after 2 failed handshakes and rely cleanly on serverless HTTP polling.
        if (!everOpenedWs && consecutiveFailCount >= 2) {
          return;
        }
        reconnectTimerRef.current = window.setTimeout(connectSocket, 2500);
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

    connectSocket();

    // Hydrate via REST on initial mount in case WS handshake takes a moment
    fetch('/api/tiktok/status')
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
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, []);

  // Serverless / Netlify live polling loop when persistent /ws is unavailable
  useEffect(() => {
    if (wsReady) return;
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
            headers: { Accept: 'application/json' },
          },
        );
        if (!cancelled && res.ok) {
          const incoming = (await res.json()) as SessionSnapshot;
          if (incoming && typeof incoming.status === 'string') {
            setSnapshot((prev) => {
              // Do not overwrite if user manually disconnected while poll was in flight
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

    const intervalId = window.setInterval(pollStatus, 1500);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [wsReady, snapshot.status, snapshot.username]);

  // Keep Render/Node persistent host awake during active live WebSocket broadcasts
  useEffect(() => {
    if (!wsReady || snapshot.status !== 'connected') return;
    const keepaliveId = window.setInterval(() => {
      fetch('/api/health', { cache: 'no-store' }).catch(() => {
        // Ignore transient keepalive network error
      });
    }, 9 * 60 * 1000);
    return () => {
      window.clearInterval(keepaliveId);
    };
  }, [wsReady, snapshot.status]);

  const sendWs = useCallback((payload: ClientWsMessage): boolean => {
    const socket = wsRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }, []);

  const connect = useCallback(
    async (
      rawUsername: string,
      options?: {
        processInitialData?: boolean;
        enableExtendedGiftInfo?: boolean;
        authToken?: string | null;
      },
    ) => {
      const check = sanitizeUsername(rawUsername);
      if (!check.ok) {
        setValidationError(check.error);
        return;
      }
      setValidationError(null);
      setCheckResult(null);

      const authToken = options?.authToken ?? undefined;
      const connOpts = {
        processInitialData: options?.processInitialData ?? true,
        enableExtendedGiftInfo: options?.enableExtendedGiftInfo ?? false,
      };

      const sentViaWs = sendWs({
        type: 'connect',
        username: check.username,
        ...(authToken ? { authToken } : {}),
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
          const headers: Record<string, string> = { 'Content-Type': 'application/json' };
          if (authToken) {
            headers.Authorization = `Bearer ${authToken}`;
          }
          const res = await fetch('/api/tiktok/connect', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              username: check.username,
              processInitialData: connOpts.processInitialData,
              enableExtendedGiftInfo: connOpts.enableExtendedGiftInfo,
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
    [sendWs],
  );

  const disconnect = useCallback(async () => {
    setValidationError(null);
    const sentViaWs = sendWs({ type: 'disconnect' });
    if (!sentViaWs) {
      const res = await fetch('/api/tiktok/disconnect', { method: 'POST' });
      if (res.ok) {
        const next = (await res.json()) as SessionSnapshot;
        setSnapshot(next);
      }
    }
  }, [sendWs]);

  const clearEvents = useCallback(async () => {
    const sentViaWs = sendWs({ type: 'clear' });
    if (!sentViaWs) {
      const res = await fetch('/api/tiktok/clear', { method: 'POST' });
      if (res.ok) {
        const next = (await res.json()) as SessionSnapshot;
        setSnapshot(next);
      }
    }
  }, [sendWs]);

  const checkStatus = useCallback(async (rawUsername: string): Promise<CheckStatusResult | null> => {
    const check = sanitizeUsername(rawUsername);
    if (!check.ok) {
      setValidationError(check.error);
      return null;
    }
    setValidationError(null);
    setCheckingStatus(true);
    try {
      const res = await fetch('/api/tiktok/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: check.username }),
      });
      const data = (await res.json()) as CheckStatusResult;
      setCheckResult(data);
      if (data.roomMetadata) {
        setSnapshot((prev) => ({
          ...prev,
          roomMetadata: data.roomMetadata,
          roomId: data.roomId ?? prev.roomId,
        }));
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
          title: 'Não foi possível verificar o status da live',
          detail: 'Tente novamente em alguns instantes.',
        },
      };
      setCheckResult(errResult);
      return errResult;
    } finally {
      setCheckingStatus(false);
    }
  }, []);

  const setQuizQuestion = useCallback(
    async (question: QuizQuestion, startTimer = true) => {
      const sentViaWs = sendWs({ type: 'quiz:setQuestion', question, startTimer });
      if (!sentViaWs) {
        try {
          const res = await fetch('/api/quiz/question', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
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
    [sendWs],
  );

  const startQuizRound = useCallback(async () => {
    const sentViaWs = sendWs({ type: 'quiz:startRound' });
    if (!sentViaWs) {
      try {
        const res = await fetch('/api/quiz/start-round', { method: 'POST' });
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
  }, [sendWs]);

  const stopQuizRound = useCallback(async () => {
    const sentViaWs = sendWs({ type: 'quiz:stopRound' });
    if (!sentViaWs) {
      try {
        const res = await fetch('/api/quiz/stop-round', { method: 'POST' });
        if (res.ok) {
          const quiz = await res.json();
          setSnapshot((prev) => ({ ...prev, quiz }));
        }
      } catch {
        // Ignore network error
      }
    }
  }, [sendWs]);

  const setQuizRevealed = useCallback(
    async (revealed: boolean) => {
      const sentViaWs = sendWs({ type: 'quiz:setRevealed', revealed });
      if (!sentViaWs) {
        try {
          const res = await fetch('/api/quiz/reveal', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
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
    [sendWs],
  );

  const resetQuizVotes = useCallback(async () => {
    const sentViaWs = sendWs({ type: 'quiz:resetVotes' });
    if (!sentViaWs) {
      try {
        const res = await fetch('/api/quiz/reset-votes', { method: 'POST' });
        if (res.ok) {
          const quiz = await res.json();
          setSnapshot((prev) => ({ ...prev, quiz }));
        }
      } catch {
        // Ignore network error
      }
    }
  }, [sendWs]);

  const resetQuizScoreboard = useCallback(async () => {
    const sentViaWs = sendWs({ type: 'quiz:resetScoreboard' });
    if (!sentViaWs) {
      try {
        const res = await fetch('/api/quiz/reset-scoreboard', { method: 'POST' });
        if (res.ok) {
          const quiz = await res.json();
          setSnapshot((prev) => ({ ...prev, quiz }));
        }
      } catch {
        // Ignore network error
      }
    }
  }, [sendWs]);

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
            headers: { 'Content-Type': 'application/json' },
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
    [sendWs],
  );

  const setQuizPool = useCallback(
    async (questions: QuizQuestion[]) => {
      if (!questions.length) return;
      const sentViaWs = sendWs({ type: 'quiz:setPool', questions });
      if (!sentViaWs) {
        try {
          await fetch('/api/quiz/pool', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ questions }),
          });
        } catch {
          // Ignore network error
        }
      }
    },
    [sendWs],
  );

  const startQuizBattery = useCallback(async () => {
    const sentViaWs = sendWs({ type: 'quiz:startBattery' });
    if (!sentViaWs) {
      try {
        const res = await fetch('/api/quiz/start-battery', { method: 'POST' });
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
  }, [sendWs]);

  const pauseQuizBattery = useCallback(async () => {
    const sentViaWs = sendWs({ type: 'quiz:pauseBattery' });
    if (!sentViaWs) {
      try {
        const res = await fetch('/api/quiz/pause-battery', { method: 'POST' });
        if (res.ok) {
          const quiz = await res.json();
          setSnapshot((prev) => ({ ...prev, quiz }));
        }
      } catch {
        // Ignore network error
      }
    }
  }, [sendWs]);

  const triggerQuizIntermission = useCallback(async () => {
    const sentViaWs = sendWs({ type: 'quiz:triggerIntermission' });
    if (!sentViaWs) {
      try {
        const res = await fetch('/api/quiz/trigger-intermission', { method: 'POST' });
        if (res.ok) {
          const quiz = await res.json();
          setSnapshot((prev) => ({ ...prev, quiz }));
        }
      } catch {
        // Ignore network error
      }
    }
  }, [sendWs]);

  return {
    snapshot,
    wsReady,
    checkingStatus,
    checkResult,
    validationError,
    setValidationError,
    quizNotice,
    clearQuizNotice: () => setQuizNotice(null),
    clearCheckResult: () => setCheckResult(null),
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
