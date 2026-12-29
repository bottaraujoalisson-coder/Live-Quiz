import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import type { LiveEventItem, SessionSnapshot } from '../types/tiktok';
import type {
  BattleTikTokDailyState,
  BattleTikTokWeeklyTopState,
} from '../game/battleTikTok/weeklyRecords';
import {
  TIKTOK_LIVE_CAPTURE_GAMES,
  type ParsedLiveCaptureRoute,
  type TikTokLiveCaptureConfig,
  type TikTokLiveCaptureGameId,
  createDefaultLiveCaptureConfig,
  getCaptureGameMeta,
} from '../utils/liveCaptureHelpers';
import { createDefaultGlobalGiftConfigs } from '../utils/globalGiftConfig';
import { DEFAULT_GAME_TITLE } from '../utils/quizHelpers';
import { useLiveMirrorReceiver } from '../hooks/useLiveMirrorSync';
import { applyNoIndexSeo } from '../seo/applySeoHead';
import { BattleTikTokGameView } from './BattleTikTokGameView';
import { CommunityTowerGameView } from './CommunityTowerGameView';
import { ErrorBoundary } from './ErrorBoundary';

const SpiralTowerGameView = lazy(() =>
  import('./SpiralTowerGameView').then((m) => ({ default: m.SpiralTowerGameView })),
);

const FarmFuryGameView = lazy(() =>
  import('./FarmFuryGameView').then((m) => ({ default: m.FarmFuryGameView })),
);

const RankingArenaGameView = lazy(() =>
  import('./RankingArenaGameView').then((m) => ({
    default: m.RankingArenaGameView,
  })),
);

const RankingBroadcastCanvas = lazy(() =>
  import('./RankingBroadcastCanvas').then((m) => ({
    default: m.RankingBroadcastCanvas,
  })),
);

function createEmptyServerSnapshot(username = 'tiktok'): SessionSnapshot {
  return {
    status: 'disconnected',
    username,
    roomId: null,
    connectedAt: null,
    lastError: null,
    options: {
      processInitialData: true,
      enableExtendedGiftInfo: true,
    },
    roomMetadata: null,
    stats: {
      viewerCount: 0,
      chatCount: 0,
      likeCount: 0,
      totalLikeCount: 0,
      giftCount: 0,
      diamondCount: 0,
      memberCount: 0,
      followCount: 0,
      shareCount: 0,
      totalEvents: 0,
    },
    events: [],
    topGifters: [],
    recentGifts: [],
    recentFollowers: [],
    recentMembers: [],
    maxLoveCombo: null,
    likeRankings: [],
    shareRankings: [],
    coinRankings: [],
    quiz: {
      serverNow: Date.now(),
      phase: 'idle',
      autoLoop: false,
      paused: false,
      pausedRemainingSec: null,
      waitingForViewers: true,
      poolSize: 0,
      roundId: 1,
      roundDurationSec: 300,
      roundStartedAt: null,
      roundEndsAt: null,
      roundActive: false,
      revealDurationSec: 10,
      revealEndsAt: null,
      batteryNumber: 1,
      batteryIndex: 0,
      batterySize: 10,
      intermissionDurationSec: 15,
      intermissionEndsAt: null,
      rankingAnnouncement: null,
      activeQuestion: {
        id: 'placeholder',
        category: 'Geral',
        question: '',
        options: ['', '', ''],
        correctOption: 0,
      },
      upcomingQuestionText: null,
      votes: [0, 0, 0],
      totalVotes: 0,
      revealed: false,
      heroesScore: 0,
      villainScore: 0,
      heroesBatteriesWon: 0,
      villainBatteriesWon: 0,
      heroesTotalRounds: 0,
      villainTotalRounds: 0,
      lastBatteryWinner: null,
      lastOutcome: null,
      villainReaction: null,
      scorerRankings: [],
      giftMatchers: ['Rosa', 'Coracao', 'Leao'],
      giftOrder: [0, 1, 2],
      lastVoter: null,
    },
  };
}

export interface TikTokLiveCaptureViewProps {
  parsedRoute: ParsedLiveCaptureRoute;
}

/**
 * TikTok Live Capture — Public, clean 9:16 (1080x1920) Browser Source View
 * Designed specifically for direct HTTPS loading inside TikTok LIVE Studio Browser Source
 * without OBS, screen capture, login prompts, headers, footers, or scrollbars.
 */
const LOGICAL_STAGE_WIDTH = 450;
const LOGICAL_STAGE_HEIGHT = 800;

export function TikTokLiveCaptureView({ parsedRoute }: TikTokLiveCaptureViewProps) {
  const [captureConfig, setCaptureConfig] = useState<TikTokLiveCaptureConfig>(() =>
    createDefaultLiveCaptureConfig(parsedRoute.channelUsername),
  );
  const [snapshot, setSnapshot] = useState<SessionSnapshot>(() =>
    createEmptyServerSnapshot(parsedRoute.channelUsername || 'tiktok'),
  );
  const [captureAccountId, setCaptureAccountId] = useState<string | null>(
    parsedRoute.accountId || null,
  );
  const [weeklyTop, setWeeklyTop] = useState<BattleTikTokWeeklyTopState | null>(null);
  const [dailyState, setDailyState] = useState<BattleTikTokDailyState | null>(null);
  const [initialLoaded, setInitialLoaded] = useState(false);
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>(() => ({
    width: typeof window !== 'undefined' ? Math.max(1, window.innerWidth) : LOGICAL_STAGE_WIDTH,
    height: typeof window !== 'undefined' ? Math.max(1, window.innerHeight) : LOGICAL_STAGE_HEIGHT,
  }));

  const stageOuterRef = useRef<HTMLDivElement | null>(null);
  const listenersRef = useRef<Set<(event: LiveEventItem) => void>>(new Set());
  const seenEventIdsRef = useRef<Set<string>>(new Set());
  const hasHydratedRef = useRef<boolean>(false);
  const sseConnectedRef = useRef<boolean>(false);
  const mountedAtRef = useRef<number>(Date.now());
  const lastConfigSigRef = useRef<string>('');
  const lastWeeklyTopSigRef = useRef<string>('');
  const lastDailyStateSigRef = useRef<string>('');
  const lastPollSnapshotSigRef = useRef<string>('');

  const activeGameId: TikTokLiveCaptureGameId =
    parsedRoute.mode === 'direct' && parsedRoute.explicitGameId
      ? parsedRoute.explicitGameId
      : captureConfig.activeGameId;

  const effectiveUsername =
    parsedRoute.channelUsername ||
    captureConfig.tiktokUsername ||
    snapshot.username ||
    'tiktok';

  const { mirrorState, mirrorServerVersion, ingestServerMirror } = useLiveMirrorReceiver({
    gameId: activeGameId,
    accountId: captureAccountId,
    username: effectiveUsername,
  });
  const mirrorServerVersionRef = useRef(0);
  mirrorServerVersionRef.current = mirrorServerVersion;

  const subscribeLiveEvents = useCallback((listener: (event: LiveEventItem) => void) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  const dispatchEventToSubscribers = useCallback((ev: LiveEventItem) => {
    if (!ev || !ev.id) return;
    if (seenEventIdsRef.current.has(ev.id)) return;
    seenEventIdsRef.current.add(ev.id);
    if (seenEventIdsRef.current.size > 1500) {
      const keep = Array.from(seenEventIdsRef.current).slice(-900);
      seenEventIdsRef.current = new Set(keep);
    }
    for (const listener of listenersRef.current) {
      try {
        listener(ev);
      } catch {
        // listener error must not break loop
      }
    }
  }, []);

  const ingestSnapshotEvents = useCallback(
    (incomingEvents: LiveEventItem[] | undefined) => {
      const events = Array.isArray(incomingEvents) ? incomingEvents : [];
      if (!hasHydratedRef.current) {
        for (const ev of events) {
          if (ev && ev.id) seenEventIdsRef.current.add(ev.id);
        }
        hasHydratedRef.current = true;
        return;
      }
      const freshnessFloorMs = mountedAtRef.current - 1_500;
      for (let i = events.length - 1; i >= 0; i--) {
        const ev = events[i];
        if (!ev || !ev.id || seenEventIdsRef.current.has(ev.id)) continue;
        if (typeof ev.timestamp === 'number' && ev.timestamp > 0 && ev.timestamp < freshnessFloorMs) {
          seenEventIdsRef.current.add(ev.id);
          continue;
        }
        dispatchEventToSubscribers(ev);
      }
    },
    [dispatchEventToSubscribers],
  );

  // Real-time SSE stream (/api/live-capture/stream) for instant likes & gifts (<50ms)
  useEffect(() => {
    if (typeof EventSource === 'undefined') return;
    let disposed = false;
    const qs = new URLSearchParams();
    if (parsedRoute.channelUsername) qs.set('user', parsedRoute.channelUsername);
    if (parsedRoute.accountId) qs.set('accountId', parsedRoute.accountId);
    qs.set('game', activeGameId);
    const query = qs.toString() ? `?${qs.toString()}` : '';
    const es = new EventSource(`/api/live-capture/stream${query}`);

    es.onopen = () => {
      if (!disposed) {
        sseConnectedRef.current = true;
      }
    };

    es.onmessage = (msg) => {
      if (disposed) return;
      try {
        const data = JSON.parse(msg.data) as {
          type?: string;
          payload?: Record<string, unknown>;
        };
        if (data.type === 'event' && data.payload) {
          const ev = data.payload.event as LiveEventItem | undefined;
          if (ev) {
            dispatchEventToSubscribers(ev);
          }
          setSnapshot((prev) => ({
            ...prev,
            stats: (data.payload?.stats as SessionSnapshot['stats']) ?? prev.stats,
            topGifters: (data.payload?.topGifters as SessionSnapshot['topGifters']) ?? prev.topGifters,
            likeRankings:
              (data.payload?.likeRankings as SessionSnapshot['likeRankings']) ?? prev.likeRankings,
            shareRankings:
              (data.payload?.shareRankings as SessionSnapshot['shareRankings']) ??
              prev.shareRankings ??
              [],
            coinRankings:
              (data.payload?.coinRankings as SessionSnapshot['coinRankings']) ?? prev.coinRankings,
            maxLoveCombo:
              data.payload?.maxLoveCombo !== undefined
                ? (data.payload.maxLoveCombo as SessionSnapshot['maxLoveCombo'])
                : prev.maxLoveCombo,
            recentGifts:
              (data.payload?.recentGifts as SessionSnapshot['recentGifts']) ?? prev.recentGifts,
            recentFollowers:
              (data.payload?.recentFollowers as SessionSnapshot['recentFollowers']) ??
              prev.recentFollowers,
            recentMembers:
              (data.payload?.recentMembers as SessionSnapshot['recentMembers']) ??
              prev.recentMembers,
            events: ev
              ? [ev, ...prev.events.filter((item) => item.id !== ev.id)].slice(0, 150)
              : prev.events,
          }));
        } else if (data.type === 'snapshot' && data.payload) {
          const snap = data.payload as unknown as SessionSnapshot;
          setSnapshot(snap);
          ingestSnapshotEvents(snap.events);
          setInitialLoaded(true);
        } else if (data.type === 'status' && data.payload) {
          setSnapshot((prev) => ({
            ...prev,
            ...(data.payload as Partial<SessionSnapshot>),
          }));
        } else if (data.type === 'room' && data.payload) {
          const incomingRoom = data.payload as unknown as SessionSnapshot['roomMetadata'];
          setSnapshot((prev) => ({
            ...prev,
            roomMetadata: incomingRoom
              ? {
                  ...incomingRoom,
                  availableGifts:
                    incomingRoom.availableGifts && incomingRoom.availableGifts.length > 0
                      ? incomingRoom.availableGifts
                      : prev.roomMetadata?.availableGifts ?? [],
                }
              : null,
          }));
        } else if (data.type === 'stats_delta' && data.payload) {
          const deltaStats = data.payload.stats as SessionSnapshot['stats'] | undefined;
          const deltaLikes = data.payload.likeRankings as SessionSnapshot['likeRankings'] | undefined;
          const roomPatch = data.payload.roomMetadataPatch as
            | Partial<NonNullable<SessionSnapshot['roomMetadata']>>
            | undefined;
          setSnapshot((prev) => ({
            ...prev,
            stats: deltaStats ?? prev.stats,
            likeRankings: deltaLikes ?? prev.likeRankings,
            roomMetadata:
              roomPatch && prev.roomMetadata
                ? { ...prev.roomMetadata, ...roomPatch }
                : prev.roomMetadata,
          }));
        } else if (data.type === 'cleared' && data.payload) {
          seenEventIdsRef.current.clear();
          setSnapshot((prev) => ({
            ...prev,
            events: [],
            stats: (data.payload?.stats as SessionSnapshot['stats']) ?? prev.stats,
            likeRankings:
              (data.payload?.likeRankings as SessionSnapshot['likeRankings']) ?? [],
            shareRankings:
              (data.payload?.shareRankings as SessionSnapshot['shareRankings']) ?? [],
            coinRankings:
              (data.payload?.coinRankings as SessionSnapshot['coinRankings']) ?? [],
            maxLoveCombo: null,
            recentGifts: [],
            recentFollowers: [],
            recentMembers: [],
          }));
        } else if (data.type === 'mirror' && data.payload) {
          ingestServerMirror(data.payload, 'server-sse');
          setInitialLoaded(true);
        } else if (data.type === 'mvp-update' && data.payload) {
          if (data.payload.weeklyTop !== undefined) {
            const nextWeekly = data.payload.weeklyTop as BattleTikTokWeeklyTopState | null;
            const sig = JSON.stringify(nextWeekly);
            if (sig !== lastWeeklyTopSigRef.current) {
              lastWeeklyTopSigRef.current = sig;
              setWeeklyTop(nextWeekly);
            }
          }
          if (data.payload.dailyState !== undefined) {
            const nextDaily = data.payload.dailyState as BattleTikTokDailyState | null;
            const sig = JSON.stringify(nextDaily);
            if (sig !== lastDailyStateSigRef.current) {
              lastDailyStateSigRef.current = sig;
              setDailyState(nextDaily);
            }
          }
        }
      } catch {
        // Ignore malformed SSE frame
      }
    };

    es.onerror = () => {
      sseConnectedRef.current = false;
    };

    return () => {
      disposed = true;
      sseConnectedRef.current = false;
      es.close();
    };
  }, [
    activeGameId,
    parsedRoute.channelUsername,
    parsedRoute.accountId,
    dispatchEventToSubscribers,
    ingestSnapshotEvents,
    ingestServerMirror,
  ]);

  // Adaptive safety-net poll: hydrates immediately on mount, then polls only every 90s with ETag/304 when SSE is healthy (or 4s when reconnecting)
  useEffect(() => {
    let active = true;
    let inFlight = false;
    let timerId: number | null = null;
    let isFirstPoll = true;

    const scheduleNext = () => {
      if (!active) return;
      const delayMs = sseConnectedRef.current ? 90_000 : 4_000;
      timerId = window.setTimeout(() => {
        timerId = null;
        void pollState();
      }, delayMs);
    };

    const pollState = async () => {
      if (!active || inFlight) return;
      inFlight = true;
      const useLite = !isFirstPoll && sseConnectedRef.current;
      isFirstPoll = false;
      try {
        const qs = new URLSearchParams();
        if (parsedRoute.channelUsername) qs.set('user', parsedRoute.channelUsername);
        if (parsedRoute.accountId) qs.set('accountId', parsedRoute.accountId);
        qs.set('game', activeGameId);
        if (useLite) {
          qs.set('lite', '1');
        }
        if (mirrorServerVersionRef.current > 0) {
          qs.set('sinceVersion', String(mirrorServerVersionRef.current));
        }
        const query = qs.toString() ? `?${qs.toString()}` : '';
        const res = await fetch(`/api/live-capture/state${query}`, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          cache: useLite ? 'no-cache' : 'no-store',
        });
        if (!res.ok || !active) return;
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          accountId?: string | null;
          config?: TikTokLiveCaptureConfig;
          snapshot?: SessionSnapshot;
          weeklyTop?: BattleTikTokWeeklyTopState | null;
          dailyState?: BattleTikTokDailyState | null;
          mirrorUnchanged?: boolean;
          mirror?: Record<string, unknown> | null;
        } | null;

        if (!active || !data?.ok) return;

        if (typeof data.accountId === 'string' && data.accountId.trim()) {
          const nextAccId = data.accountId.trim();
          setCaptureAccountId((prev) => (prev === nextAccId ? prev : nextAccId));
        }
        if (data.config) {
          const sig = JSON.stringify(data.config);
          if (sig !== lastConfigSigRef.current) {
            lastConfigSigRef.current = sig;
            setCaptureConfig(data.config);
          }
        }
        if (data.weeklyTop !== undefined) {
          const sig = JSON.stringify(data.weeklyTop);
          if (sig !== lastWeeklyTopSigRef.current) {
            lastWeeklyTopSigRef.current = sig;
            setWeeklyTop(data.weeklyTop);
          }
        }
        if (data.dailyState !== undefined) {
          const sig = JSON.stringify(data.dailyState);
          if (sig !== lastDailyStateSigRef.current) {
            lastDailyStateSigRef.current = sig;
            setDailyState(data.dailyState);
          }
        }
        if (data.snapshot) {
          const incomingSnap = data.snapshot;
          const snapSig = JSON.stringify({
            status: incomingSnap.status,
            username: incomingSnap.username,
            totalEvents: incomingSnap.stats?.totalEvents ?? 0,
            likeCount: incomingSnap.stats?.likeCount ?? 0,
            diamondCount: incomingSnap.stats?.diamondCount ?? 0,
            coinsTop: incomingSnap.coinRankings?.slice(0, 5),
            likesTop: incomingSnap.likeRankings?.slice(0, 5),
            quizRound: incomingSnap.quiz?.roundId ?? 0,
            quizVotes: incomingSnap.quiz?.totalVotes ?? 0,
          });
          if (snapSig !== lastPollSnapshotSigRef.current || !useLite) {
            lastPollSnapshotSigRef.current = snapSig;
            setSnapshot((prev) => {
              const mergedRoomMeta =
                incomingSnap.roomMetadata &&
                (!incomingSnap.roomMetadata.availableGifts ||
                  incomingSnap.roomMetadata.availableGifts.length === 0) &&
                prev.roomMetadata?.availableGifts?.length
                  ? {
                      ...incomingSnap.roomMetadata,
                      availableGifts: prev.roomMetadata.availableGifts,
                    }
                  : incomingSnap.roomMetadata;
              return useLite && prev.events.length > 0 && incomingSnap.events.length === 0
                ? { ...incomingSnap, roomMetadata: mergedRoomMeta, events: prev.events }
                : { ...incomingSnap, roomMetadata: mergedRoomMeta };
            });
          }
          if (!useLite) {
            ingestSnapshotEvents(incomingSnap.events);
          }
        }
        if (!data.mirrorUnchanged && data.mirror) {
          ingestServerMirror(data.mirror, 'server-poll');
        }
      } catch {
        // Silent auto-recovery on transient network hiccups during live broadcast
      } finally {
        inFlight = false;
        if (active) {
          setInitialLoaded(true);
          scheduleNext();
        }
      }
    };

    void pollState();

    return () => {
      active = false;
      if (timerId !== null) {
        window.clearTimeout(timerId);
        timerId = null;
      }
    };
  }, [
    activeGameId,
    parsedRoute.channelUsername,
    parsedRoute.accountId,
    ingestSnapshotEvents,
    ingestServerMirror,
  ]);

  const isFarmFuryStandaloneSim =
    activeGameId === 'farm-fury' &&
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('sim') === '1';

  // Lock body & html scrollbars for clean 1080x1920 Browser Source embedding (except standalone ?sim=1 showcase)
  useEffect(() => {
    if (isFarmFuryStandaloneSim) return;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    const prevBodyMargin = document.body.style.margin;
    const prevBodyBg = document.body.style.backgroundColor;

    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    document.body.style.margin = '0';
    document.body.style.backgroundColor = '#040712';

    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
      document.body.style.margin = prevBodyMargin;
      document.body.style.backgroundColor = prevBodyBg;
    };
  }, [isFarmFuryStandaloneSim]);

  // Keep viewport measurements synced for pixel-accurate 9:16 scaling (1080x1920, preview iframe, desktop, mobile)
  useEffect(() => {
    const syncViewport = () => {
      const el = stageOuterRef.current;
      const w = el && el.clientWidth > 0 ? el.clientWidth : window.innerWidth;
      const h = el && el.clientHeight > 0 ? el.clientHeight : window.innerHeight;
      if (w > 0 && h > 0) {
        setViewportSize((prev) =>
          prev.width === w && prev.height === h ? prev : { width: w, height: h },
        );
      }
    };

    syncViewport();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncViewport) : null;
    if (ro && stageOuterRef.current) {
      ro.observe(stageOuterRef.current);
    }
    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', syncViewport);
    window.visualViewport?.addEventListener('resize', syncViewport);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', syncViewport);
      window.visualViewport?.removeEventListener('resize', syncViewport);
    };
  }, []);

  const stageScale = Math.max(
    0.1,
    Math.min(
      viewportSize.width / LOGICAL_STAGE_WIDTH,
      viewportSize.height / LOGICAL_STAGE_HEIGHT,
    ),
  );
  const scaledStageWidth = Math.round(LOGICAL_STAGE_WIDTH * stageScale);
  const scaledStageHeight = Math.round(LOGICAL_STAGE_HEIGHT * stageScale);

  const activeGameMeta = getCaptureGameMeta(activeGameId);
  const mirroredRankingTitle =
    typeof mirrorState?.broadcastTitle === 'string' && mirrorState.broadcastTitle.trim()
      ? mirrorState.broadcastTitle
      : DEFAULT_GAME_TITLE;
  const mirroredRankingTheme =
    mirrorState?.broadcastTheme === 'chroma' ||
    mirrorState?.broadcastTheme === 'light' ||
    mirrorState?.broadcastTheme === 'dark'
      ? mirrorState.broadcastTheme
      : 'dark';
  const mirroredRankingPosition =
    mirrorState?.broadcastPosition === 'top' ||
    mirrorState?.broadcastPosition === 'bottom' ||
    mirrorState?.broadcastPosition === 'center'
      ? mirrorState.broadcastPosition
      : 'center';
  const mirroredRankingAntiIdle =
    typeof mirrorState?.antiIdleEnabled === 'boolean' ? mirrorState.antiIdleEnabled : true;

  useEffect(() => {
    const prevTitle = document.title;
    const captureTitle = parsedRoute.isUnknownGame
      ? 'Jogo não encontrado — TikTok LIVE Capture'
      : `${activeGameMeta.title} — TikTok LIVE 9:16`;
    applyNoIndexSeo({
      title: captureTitle,
      description: 'Fonte de navegador 9:16 para transmissão ao vivo no TikTok LIVE Studio.',
    });
    return () => {
      document.title = prevTitle;
    };
  }, [activeGameMeta.title, parsedRoute.isUnknownGame]);

  if (parsedRoute.isUnknownGame) {
    return (
      <main
        data-testid="tiktok-live-capture-unknown-game"
        aria-label="Jogo não encontrado para transmissão"
        className="fixed inset-0 w-full h-[100dvh] bg-[#040712] text-white overflow-y-auto flex items-center justify-center p-4 sm:p-6"
        style={{
          paddingTop: 'max(1rem, env(safe-area-inset-top, 0px))',
          paddingBottom: 'max(1rem, env(safe-area-inset-bottom, 0px))',
        }}
      >
        <div className="max-w-md w-full my-auto rounded-2xl border border-white/15 bg-[#161D31] p-5 sm:p-6 text-center space-y-4 shadow-2xl">
          <div className="inline-flex items-center justify-center px-3 py-1 rounded-lg border border-rose-500/35 bg-rose-500/15 text-xs font-extrabold uppercase tracking-wider text-rose-200">
            TikTok LIVE Capture · 9:16
          </div>
          <h1 className="font-display text-xl font-black text-white">
            Jogo não encontrado para transmissão
          </h1>
          <p className="text-xs text-slate-300 leading-relaxed">
            O endereço{' '}
            <code className="font-mono text-cyan-300 break-all">
              /live/{parsedRoute.requestedSlug || 'desconhecido'}
            </code>{' '}
            não corresponde a nenhum jogo disponível. Abra um dos links exclusivos abaixo ou copie o link diretamente dentro do jogo.
          </p>
          <div className="grid grid-cols-1 gap-2 text-left pt-1">
            {TIKTOK_LIVE_CAPTURE_GAMES.map((game) => (
              <a
                key={game.id}
                href={`/live/${game.slug}`}
                className="flex items-center justify-between gap-2 min-h-[44px] rounded-xl border border-white/10 bg-[#090C15] hover:border-cyan-400/50 px-3.5 py-2.5 text-xs transition-colors"
              >
                <span className="font-bold text-white truncate">{game.title}</span>
                <span className="font-mono text-[11px] text-cyan-300 truncate shrink-0">
                  /live/{game.slug}
                </span>
              </a>
            ))}
          </div>
        </div>
      </main>
    );
  }

  if (isFarmFuryStandaloneSim) {
    return (
      <ErrorBoundary>
        <Suspense
          fallback={
            <div className="min-h-[100dvh] w-full bg-[#070B14] flex flex-col items-center justify-center gap-2">
              <div className="w-9 h-9 rounded-full border-2 border-amber-400 border-t-transparent animate-spin" />
              <span className="font-display text-xs font-bold uppercase tracking-widest text-amber-200">
                Carregando Fúria na Granja...
              </span>
            </div>
          }
        >
          <FarmFuryGameView
            accountId={captureAccountId}
            status={snapshot.status}
            activeUsername={effectiveUsername}
            likeRankings={snapshot.likeRankings}
            coinRankings={snapshot.coinRankings}
            maxLoveCombo={snapshot.maxLoveCombo}
            availableGifts={snapshot.roomMetadata?.availableGifts}
            subscribeLiveEvents={subscribeLiveEvents}
            isFullscreen={false}
            captureMode={false}
            standaloneSimMode={true}
            globalGiftConfigs={createDefaultGlobalGiftConfigs()}
            mirrorState={mirrorState}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  return (
    <main
      data-testid="tiktok-live-capture-stage"
      data-capture-game={activeGameId}
      data-capture-mode={parsedRoute.mode}
      data-capture-resolution="1080x1920"
      aria-label={`TikTok Live Capture 9:16 — ${activeGameMeta.title}`}
      className="fixed inset-0 w-full h-[100dvh] bg-[#040712] text-white overflow-hidden select-none flex items-center justify-center"
    >
      <div
        ref={stageOuterRef}
        data-testid="tiktok-live-capture-viewport-9x16"
        className="relative w-full h-full flex items-center justify-center overflow-hidden"
      >
        <div
          style={{
            width: `${scaledStageWidth}px`,
            height: `${scaledStageHeight}px`,
          }}
          className="relative shrink-0 overflow-hidden bg-[#040712]"
        >
          <div
            data-testid="tiktok-live-capture-logical-stage"
            style={{
              width: `${LOGICAL_STAGE_WIDTH}px`,
              height: `${LOGICAL_STAGE_HEIGHT}px`,
              transform: `scale(${stageScale})`,
              transformOrigin: 'top left',
              willChange: 'transform',
            }}
            className="relative overflow-hidden bg-[#040712]"
          >
            <ErrorBoundary>
              {!initialLoaded ? (
                <div
                  data-testid="tiktok-live-capture-loading"
                  className="w-full h-full flex flex-col items-center justify-center gap-3 text-center px-6"
                >
                  <div className="w-10 h-10 rounded-full border-2 border-[#FF2A54] border-t-transparent animate-spin" />
                  <p className="font-display text-xs font-black uppercase tracking-[0.18em] text-slate-300">
                    Iniciando {activeGameMeta.title} (9:16)...
                  </p>
                </div>
              ) : activeGameId === 'battle-tiktok' ? (
                <div className="w-full h-full overflow-hidden">
                  <BattleTikTokGameView
                    accountId={captureAccountId}
                    boundTikTokUsername={effectiveUsername}
                    initialWeeklyTop={weeklyTop}
                    initialDailyState={dailyState}
                    status={snapshot.status}
                    activeUsername={effectiveUsername}
                    likeRankings={snapshot.likeRankings}
                    coinRankings={snapshot.coinRankings}
                    stats={snapshot.stats}
                    recentGifts={snapshot.recentGifts}
                    maxLoveCombo={snapshot.maxLoveCombo}
                    subscribeLiveEvents={subscribeLiveEvents}
                    isFullscreen={true}
                    captureMode={true}
                    mirrorState={mirrorState}
                  />
                </div>
              ) : activeGameId === 'community-tower' ? (
                <div className="w-full h-full overflow-hidden">
                  <CommunityTowerGameView
                    accountId={captureAccountId}
                    status={snapshot.status}
                    activeUsername={effectiveUsername}
                    likeRankings={snapshot.likeRankings}
                    coinRankings={snapshot.coinRankings}
                    maxLoveCombo={snapshot.maxLoveCombo}
                    availableGifts={snapshot.roomMetadata?.availableGifts}
                    subscribeLiveEvents={subscribeLiveEvents}
                    isFullscreen={true}
                    captureMode={true}
                    preferredAspect="9:16"
                    globalGiftConfigs={createDefaultGlobalGiftConfigs()}
                    mirrorState={mirrorState}
                  />
                </div>
              ) : activeGameId === 'farm-fury' ? (
                <div className="w-full h-full overflow-hidden">
                  <Suspense
                    fallback={
                      <div className="w-full h-full flex flex-col items-center justify-center gap-2">
                        <div className="w-9 h-9 rounded-full border-2 border-amber-400 border-t-transparent animate-spin" />
                        <span className="font-display text-xs font-bold uppercase tracking-widest text-amber-200">
                          Carregando Fúria na Granja (9:16)...
                        </span>
                      </div>
                    }
                  >
                    <FarmFuryGameView
                      accountId={captureAccountId}
                      status={snapshot.status}
                      activeUsername={effectiveUsername}
                      likeRankings={snapshot.likeRankings}
                      coinRankings={snapshot.coinRankings}
                      maxLoveCombo={snapshot.maxLoveCombo}
                      availableGifts={snapshot.roomMetadata?.availableGifts}
                      subscribeLiveEvents={subscribeLiveEvents}
                      isFullscreen={true}
                      captureMode={true}
                      globalGiftConfigs={createDefaultGlobalGiftConfigs()}
                      mirrorState={mirrorState}
                    />
                  </Suspense>
                </div>
              ) : activeGameId === 'ranking-arena' ? (
                <div className="w-full h-full overflow-hidden">
                  <Suspense
                    fallback={
                      <div className="w-full h-full flex flex-col items-center justify-center gap-2">
                        <div className="w-9 h-9 rounded-full border-2 border-cyan-400 border-t-transparent animate-spin" />
                        <span className="font-display text-xs font-bold uppercase tracking-widest text-cyan-200">
                          Carregando Arena dos Rankings (9:16)...
                        </span>
                      </div>
                    }
                  >
                    <RankingArenaGameView
                      accountId={captureAccountId}
                      status={snapshot.status}
                      activeUsername={effectiveUsername}
                      stats={snapshot.stats}
                      likeRankings={snapshot.likeRankings}
                      shareRankings={snapshot.shareRankings}
                      coinRankings={snapshot.coinRankings}
                      availableGifts={snapshot.roomMetadata?.availableGifts}
                      subscribeLiveEvents={subscribeLiveEvents}
                      isFullscreen={true}
                      captureMode={true}
                      preferredAspect="9:16"
                      mirrorState={mirrorState}
                    />
                  </Suspense>
                </div>
              ) : activeGameId === 'ranking' ? (
                <div className="w-full h-full overflow-hidden">
                  <Suspense
                    fallback={
                      <div className="w-full h-full flex flex-col items-center justify-center gap-2">
                        <div className="w-9 h-9 rounded-full border-2 border-[#FF2A54] border-t-transparent animate-spin" />
                        <span className="font-display text-xs font-bold uppercase tracking-widest text-slate-200">
                          Carregando Quiz & Ranking (9:16)...
                        </span>
                      </div>
                    }
                  >
                    <RankingBroadcastCanvas
                      username={effectiveUsername}
                      title={mirroredRankingTitle}
                      status={(mirrorState?.status as SessionSnapshot['status']) || snapshot.status}
                      stats={(mirrorState?.stats as SessionSnapshot['stats']) || snapshot.stats}
                      roomMetadata={
                        (mirrorState?.roomMetadata as SessionSnapshot['roomMetadata']) ??
                        snapshot.roomMetadata
                      }
                      likeRankings={
                        (mirrorState?.likeRankings as SessionSnapshot['likeRankings']) ||
                        snapshot.likeRankings
                      }
                      coinRankings={
                        (mirrorState?.coinRankings as SessionSnapshot['coinRankings']) ||
                        snapshot.coinRankings
                      }
                      recentGifts={
                        (mirrorState?.recentGifts as SessionSnapshot['recentGifts']) ||
                        snapshot.recentGifts
                      }
                      recentFollowers={
                        (mirrorState?.recentFollowers as SessionSnapshot['recentFollowers']) ||
                        snapshot.recentFollowers
                      }
                      recentMembers={
                        (mirrorState?.recentMembers as SessionSnapshot['recentMembers']) ||
                        snapshot.recentMembers
                      }
                      quiz={(mirrorState?.quiz as SessionSnapshot['quiz']) || snapshot.quiz}
                      theme={mirroredRankingTheme}
                      position={mirroredRankingPosition}
                      fillViewport={true}
                      antiIdleEnabled={mirroredRankingAntiIdle}
                    />
                  </Suspense>
                </div>
              ) : (
                <div className="w-full h-full overflow-hidden">
                  <Suspense
                    fallback={
                      <div className="w-full h-full flex flex-col items-center justify-center gap-2">
                        <div className="w-9 h-9 rounded-full border-2 border-amber-400 border-t-transparent animate-spin" />
                        <span className="font-display text-xs font-bold uppercase tracking-widest text-amber-200">
                          Carregando Torre Espiral 3D (9:16)...
                        </span>
                      </div>
                    }
                  >
                    <SpiralTowerGameView
                      accountId={captureAccountId}
                      status={snapshot.status}
                      stats={snapshot.stats}
                      activeUsername={effectiveUsername}
                      events={snapshot.events}
                      recentGifts={snapshot.recentGifts}
                      likeRankings={snapshot.likeRankings}
                      coinRankings={snapshot.coinRankings}
                      maxLoveCombo={snapshot.maxLoveCombo}
                      availableGifts={snapshot.roomMetadata?.availableGifts}
                      isFullscreen={true}
                      captureMode={true}
                      subscribeLiveEvents={subscribeLiveEvents}
                      preferredAspect="9:16"
                      towerAutoPlay={true}
                      mirrorState={mirrorState}
                    />
                  </Suspense>
                </div>
              )}
            </ErrorBoundary>
          </div>
        </div>
      </div>
    </main>
  );
}
