import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import type { LiveEventItem, SessionSnapshot } from '../types/tiktok';
import type {
  BattleTikTokDailyState,
  BattleTikTokWeeklyTopState,
} from '../game/battleTikTok/weeklyRecords';
import {
  type ParsedLiveCaptureRoute,
  type TikTokLiveCaptureConfig,
  type TikTokLiveCaptureGameId,
  createDefaultLiveCaptureConfig,
  getCaptureGameMeta,
} from '../utils/liveCaptureHelpers';
import { createDefaultGlobalGiftConfigs } from '../utils/globalGiftConfig';
import { BattleTikTokGameView } from './BattleTikTokGameView';
import { CommunityTowerGameView } from './CommunityTowerGameView';

const SpiralTowerGameView = lazy(() =>
  import('./SpiralTowerGameView').then((m) => ({ default: m.SpiralTowerGameView })),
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
export function TikTokLiveCaptureView({ parsedRoute }: TikTokLiveCaptureViewProps) {
  const [captureConfig, setCaptureConfig] = useState<TikTokLiveCaptureConfig>(() =>
    createDefaultLiveCaptureConfig(parsedRoute.channelUsername),
  );
  const [snapshot, setSnapshot] = useState<SessionSnapshot>(() =>
    createEmptyServerSnapshot(parsedRoute.channelUsername || 'tiktok'),
  );
  const [weeklyTop, setWeeklyTop] = useState<BattleTikTokWeeklyTopState | null>(null);
  const [dailyState, setDailyState] = useState<BattleTikTokDailyState | null>(null);
  const [initialLoaded, setInitialLoaded] = useState(false);

  const listenersRef = useRef<Set<(event: LiveEventItem) => void>>(new Set());
  const seenEventIdsRef = useRef<Set<string>>(new Set());

  const subscribeLiveEvents = useCallback((listener: (event: LiveEventItem) => void) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  // Poll /api/live-capture/state every 1.8s for real-time game switching and live TikTok events
  useEffect(() => {
    let active = true;

    const pollState = async () => {
      try {
        const query = parsedRoute.channelUsername
          ? `?user=${encodeURIComponent(parsedRoute.channelUsername)}`
          : '';
        const res = await fetch(`/api/live-capture/state${query}`, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          cache: 'no-store',
        });
        if (!res.ok || !active) return;
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          config?: TikTokLiveCaptureConfig;
          snapshot?: SessionSnapshot;
          weeklyTop?: BattleTikTokWeeklyTopState | null;
          dailyState?: BattleTikTokDailyState | null;
        } | null;

        if (!active || !data?.ok) return;

        if (data.config) {
          setCaptureConfig(data.config);
        }
        if (data.weeklyTop !== undefined) {
          setWeeklyTop(data.weeklyTop);
        }
        if (data.dailyState !== undefined) {
          setDailyState(data.dailyState);
        }
        if (data.snapshot) {
          setSnapshot(data.snapshot);
          // Dispatch any newly arrived live events to subscribers in chronological order
          const events = Array.isArray(data.snapshot.events) ? data.snapshot.events : [];
          const unseen: LiveEventItem[] = [];
          for (let i = events.length - 1; i >= 0; i--) {
            const ev = events[i];
            if (ev && ev.id && !seenEventIdsRef.current.has(ev.id)) {
              seenEventIdsRef.current.add(ev.id);
              unseen.push(ev);
            }
          }
          if (seenEventIdsRef.current.size > 400) {
            const keep = Array.from(seenEventIdsRef.current).slice(-250);
            seenEventIdsRef.current = new Set(keep);
          }
          for (const ev of unseen) {
            for (const listener of listenersRef.current) {
              try {
                listener(ev);
              } catch {
                // listener error must not break loop
              }
            }
          }
        }
      } catch {
        // Silent auto-recovery on transient network hiccups during live broadcast
      } finally {
        if (active) {
          setInitialLoaded(true);
        }
      }
    };

    void pollState();
    const intervalId = window.setInterval(() => {
      void pollState();
    }, 1800);

    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [parsedRoute.channelUsername]);

  // Lock body & html scrollbars for clean 1080x1920 Browser Source embedding
  useEffect(() => {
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
  }, []);

  const activeGameId: TikTokLiveCaptureGameId =
    parsedRoute.mode === 'direct' && parsedRoute.explicitGameId
      ? parsedRoute.explicitGameId
      : captureConfig.activeGameId;

  const activeGameMeta = getCaptureGameMeta(activeGameId);
  const effectiveUsername =
    parsedRoute.channelUsername ||
    captureConfig.tiktokUsername ||
    snapshot.username ||
    'tiktok';

  return (
    <main
      data-testid="tiktok-live-capture-stage"
      data-capture-game={activeGameId}
      data-capture-mode={parsedRoute.mode}
      data-capture-resolution="1080x1920"
      aria-label={`TikTok Live Capture 9:16 — ${activeGameMeta.title}`}
      className="fixed inset-0 w-screen h-screen bg-[#040712] text-white overflow-hidden select-none flex items-center justify-center"
    >
      <div
        data-testid="tiktok-live-capture-viewport-9x16"
        className="relative w-full h-full flex items-center justify-center overflow-hidden"
      >
        {!initialLoaded ? (
          <div
            data-testid="tiktok-live-capture-loading"
            className="flex flex-col items-center justify-center gap-3 text-center px-6"
          >
            <div className="w-10 h-10 rounded-full border-2 border-[#FF2A54] border-t-transparent animate-spin" />
            <p className="font-display text-xs font-black uppercase tracking-[0.18em] text-slate-300">
              Iniciando TikTok Live Capture 9:16...
            </p>
          </div>
        ) : activeGameId === 'battle-tiktok' ? (
          <div className="w-full h-full overflow-hidden flex items-center justify-center">
            <BattleTikTokGameView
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
            />
          </div>
        ) : activeGameId === 'community-tower' ? (
          <div className="w-full h-full overflow-hidden flex items-center justify-center">
            <CommunityTowerGameView
              status={snapshot.status}
              activeUsername={effectiveUsername}
              likeRankings={snapshot.likeRankings}
              coinRankings={snapshot.coinRankings}
              maxLoveCombo={snapshot.maxLoveCombo}
              availableGifts={snapshot.roomMetadata?.availableGifts}
              subscribeLiveEvents={subscribeLiveEvents}
              isFullscreen={true}
              preferredAspect="9:16"
              globalGiftConfigs={createDefaultGlobalGiftConfigs()}
            />
          </div>
        ) : (
          <div className="w-full h-full overflow-hidden flex items-center justify-center">
            <Suspense
              fallback={
                <div className="flex flex-col items-center justify-center gap-2">
                  <div className="w-9 h-9 rounded-full border-2 border-amber-400 border-t-transparent animate-spin" />
                  <span className="font-display text-xs font-bold uppercase tracking-widest text-amber-200">
                    Carregando Torre Espiral 3D (9:16)...
                  </span>
                </div>
              }
            >
              <SpiralTowerGameView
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
                subscribeLiveEvents={subscribeLiveEvents}
                preferredAspect="9:16"
                towerAutoPlay={true}
              />
            </Suspense>
          </div>
        )}
      </div>
    </main>
  );
}
