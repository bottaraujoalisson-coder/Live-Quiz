import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Coins,
  Crown,
  Gift,
  Heart,
  Megaphone,
  Shield,
  Skull,
  Timer,
  Trophy,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import '../styles/quiz-animations.css';
import type {
  CoinRankingEntry,
  LikeRankingEntry,
  LiveConnectionStatus,
  LiveQuizState,
  RecentFollowerRecord,
  RecentGiftRecord,
  RecentMemberRecord,
  RoomMetadata,
  SessionStats,
} from '../types/tiktok';
import {
  DEFAULT_GAME_TITLE,
  LIVE_TICKER_FOLLOW_MS,
  LIVE_TICKER_GIFT_MS,
  LIVE_TICKER_MEMBER_MS,
  QUIZ_OPTION_LETTERS,
  computeOptionPercentages,
  computeServerClockOffsetMs,
  computeTugOfWarShares,
} from '../utils/quizHelpers';
import {
  CONFETTI_BURST_PIECES,
  computeScoreDeltas,
  computeVoteDeltas,
  getLeadingOptionIndex,
} from '../utils/quizMotion';
import { useRankingDeltas, type ActiveRankPulse } from '../hooks/useRankingDeltas';
import {
  formatCompactScore,
  formatNumberPtBr,
  isSafeImageUrl,
} from '../utils/tiktokHelpers';
import {
  formatUptimeClock,
  getAntiIdleCallout,
} from '../utils/authHelpers';
import type { LiveCameraController } from '../hooks/useLiveCamera';
import type { LiveControlButtonsSettings } from '../types/account';
import type { LivePixUserSettings } from '../types/livepix';
import {
  getCameraPipCornerClass,
  getCameraSplitPercentages,
  isCameraPipPosition,
} from '../utils/cameraHelpers';
import { formatLivePixDisplayAddress } from '../utils/livepixHelpers';
import { GameFooterWatermark } from './BrandMark';
import { LiveCameraStage } from './LiveCameraStage';
import {
  LiveGameHeaderControls,
  hasEnabledLiveControlButtons,
} from './LiveGameHeaderControls';
import { LivePixWidgetOverlay } from './LivePixWidgetOverlay';

export type BroadcastTheme = 'dark' | 'light' | 'chroma';
export type BroadcastPosition = 'top' | 'center' | 'bottom';

interface RankingBroadcastCanvasProps {
  username: string;
  title: string;
  status: LiveConnectionStatus;
  stats: SessionStats;
  roomMetadata: RoomMetadata | null;
  likeRankings: LikeRankingEntry[];
  coinRankings: CoinRankingEntry[];
  recentGifts: RecentGiftRecord[];
  recentFollowers: RecentFollowerRecord[];
  recentMembers?: RecentMemberRecord[];
  quiz: LiveQuizState;
  theme: BroadcastTheme;
  position: BroadcastPosition;
  fillViewport?: boolean;
  antiIdleEnabled?: boolean;
  camera?: LiveCameraController;
  livepixSettings?: LivePixUserSettings;
  livepixReloadNonce?: number;
  onReloadLivePixWidget?: () => void;
  liveControlButtons?: LiveControlButtonsSettings;
  onPauseQuizBattery?: () => void;
  onResumeQuizBattery?: () => void;
  onBack?: () => void;
}

interface Top3RowEntry {
  rank: 1 | 2 | 3;
  nickname: string;
  uniqueId: string;
  avatarUrl: string | null;
  scoreLabel: string;
  rankDirection?: 'up' | 'down' | 'same' | 'new';
}

interface FooterAlertItem {
  id: string;
  kind: 'gift' | 'follower' | 'member';
  durationMs: number;
  nickname: string;
  uniqueId: string;
  avatarUrl: string | null;
  giftImageUrl?: string | null;
  detail: string;
}

interface VoteBurstPulse {
  delta: number;
  pulseId: number;
}

interface ScoreBurstPulse {
  delta: number;
  pulseId: number;
}

function BroadcastAvatar({
  avatarUrl,
  nickname,
  uniqueId,
  sizeClass,
  ringClass,
  isDarkCard,
}: {
  avatarUrl: string | null | undefined;
  nickname: string;
  uniqueId: string;
  sizeClass: string;
  ringClass?: string;
  isDarkCard: boolean;
}) {
  const safeSrc = isSafeImageUrl(avatarUrl);
  const initial = (nickname || uniqueId || '?').charAt(0).toUpperCase();

  if (safeSrc) {
    return (
      <img
        src={safeSrc}
        alt={`Avatar de ${nickname || uniqueId}`}
        referrerPolicy="no-referrer"
        className={`${sizeClass} rounded-full object-cover shrink-0 ${ringClass ?? ''} ${
          isDarkCard ? 'bg-slate-800' : 'bg-slate-200'
        }`}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`${sizeClass} rounded-full font-bold flex items-center justify-center shrink-0 ${ringClass ?? ''} ${
        isDarkCard ? 'bg-slate-800 text-slate-200' : 'bg-slate-200 text-slate-700'
      }`}
    >
      {initial}
    </div>
  );
}

function Top3RankingColumn({
  testId,
  ariaLabel,
  title,
  accent,
  entries,
  pulses,
  isDarkCard,
  compact = false,
}: {
  testId: string;
  ariaLabel: string;
  title: string;
  accent: 'amber' | 'rose';
  entries: Array<Top3RowEntry | null>;
  pulses: Record<string, ActiveRankPulse>;
  isDarkCard: boolean;
  compact?: boolean;
}) {
  const cardSurface = isDarkCard
    ? 'bg-[#101726]/95 border-slate-700/80 text-slate-50'
    : 'bg-white/95 border-slate-200 text-slate-900';
  const headerBorder = isDarkCard ? 'border-slate-800/90' : 'border-slate-200/90';
  const mutedText = isDarkCard ? 'text-slate-400' : 'text-slate-500';
  const isAmber = accent === 'amber';

  const accentColor = isAmber
    ? isDarkCard
      ? 'text-amber-300'
      : 'text-amber-700'
    : isDarkCard
      ? 'text-rose-300'
      : 'text-rose-600';

  const pulseRingClass = isAmber
    ? 'ring-1 ring-amber-400/80'
    : 'ring-1 ring-rose-400/80';

  const sheenGradient = isAmber
    ? 'from-transparent via-amber-300/25 to-transparent'
    : 'from-transparent via-rose-300/25 to-transparent';

  return (
    <section
      data-testid={testId}
      aria-label={ariaLabel}
      className={`rounded-2xl border overflow-hidden flex flex-col ${cardSurface}`}
    >
      <div className={`${compact ? 'px-2 py-0.5' : 'px-2.5 py-1.5'} border-b flex items-center gap-1.5 ${headerBorder}`}>
        {isAmber ? (
          <Coins className={`${compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} shrink-0 ${accentColor}`} aria-hidden="true" />
        ) : (
          <Heart className={`${compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} shrink-0 ${accentColor}`} aria-hidden="true" />
        )}
        <h3 className={`${compact ? 'text-[9.5px]' : 'text-[11px]'} font-extrabold tracking-tight truncate`}>{title}</h3>
      </div>

      <ol className={`${compact ? 'p-1 gap-0.5' : 'p-1.5 gap-1'} flex flex-col`}>
        {([0, 1, 2] as const).map((idx) => {
          const place = (idx + 1) as 1 | 2 | 3;
          const entry = entries[idx];
          const isFirst = place === 1;
          const isSecond = place === 2;
          const pulse = entry ? pulses[entry.uniqueId] : undefined;

          const rowBg = isFirst
            ? isAmber
              ? isDarkCard
                ? 'bg-amber-500/18 border-amber-400/55'
                : 'bg-amber-50 border-amber-300'
              : isDarkCard
                ? 'bg-rose-500/18 border-rose-400/55'
                : 'bg-rose-50 border-rose-300'
            : isSecond
              ? isDarkCard
                ? 'bg-slate-800/80 border-slate-700/75'
                : 'bg-slate-50 border-slate-200'
              : isDarkCard
                ? 'bg-slate-900/65 border-slate-800/80'
                : 'bg-slate-50/70 border-slate-200/80';

          const placeColor = isFirst
            ? accentColor
            : isSecond
              ? isDarkCard
                ? 'text-slate-200'
                : 'text-slate-700'
              : mutedText;

          return (
            <li
              key={pulse ? `${place}-${entry?.uniqueId}-${pulse.pulseId}` : `${place}-${entry?.uniqueId ?? 'empty'}`}
              className={`relative overflow-hidden rounded-lg border ${compact ? 'px-1.5 py-0.5' : 'px-2 py-1'} flex items-center gap-1.5 min-w-0 transition-colors duration-200 ${rowBg} ${
                pulse ? `${pulseRingClass} quiz-rank-pop` : ''
              }`}
            >
              {pulse && (
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r ${sheenGradient} quiz-sheen`}
                />
              )}

              <span
                className={`font-mono text-[11px] font-black tabular-nums w-4 text-center shrink-0 flex items-center justify-center ${placeColor} ${
                  pulse?.tookCrown ? 'quiz-crown-pop' : ''
                }`}
              >
                {isFirst ? <Crown className="w-3.5 h-3.5" aria-label="1º lugar" /> : `${place}º`}
              </span>

              {entry ? (
                <BroadcastAvatar
                  avatarUrl={entry.avatarUrl}
                  nickname={entry.nickname}
                  uniqueId={entry.uniqueId}
                  sizeClass={isFirst ? 'w-5 h-5 text-[9px]' : 'w-4 h-4 text-[8px]'}
                  isDarkCard={isDarkCard}
                />
              ) : (
                <div
                  aria-hidden="true"
                  className={`${
                    isFirst ? 'w-5 h-5' : 'w-4 h-4'
                  } rounded-full border border-dashed shrink-0 ${
                    isDarkCard ? 'border-slate-700' : 'border-slate-300'
                  }`}
                />
              )}

              <p
                title={entry ? entry.nickname : `Vaga ${place}º`}
                className={`flex-1 min-w-0 truncate leading-tight flex items-center gap-1 ${
                  isFirst ? 'text-[11.5px] font-extrabold' : 'text-[11px] font-semibold'
                } ${entry ? '' : mutedText}`}
              >
                <span className="truncate">{entry ? entry.nickname : '—'}</span>
              </p>

              <div className="relative shrink-0 flex items-center">
                <span
                  className={`font-mono text-[11px] font-extrabold tabular-nums ${
                    pulse ? 'quiz-metric-pop' : ''
                  } ${isFirst || pulse ? accentColor : mutedText}`}
                >
                  {entry ? entry.scoreLabel : '0'}
                </span>
                {pulse && pulse.scoreDelta > 0 && (
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute right-0 top-0 font-mono text-[9.5px] font-black tabular-nums whitespace-nowrap quiz-float-delta ${accentColor}`}
                  >
                    +{formatCompactScore(pulse.scoreDelta)}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function FullWidthScorersPodium({
  entries,
  pulses,
  isDarkCard,
  compact = false,
}: {
  entries: Array<Top3RowEntry | null>;
  pulses: Record<string, ActiveRankPulse>;
  isDarkCard: boolean;
  compact?: boolean;
}) {
  const cardSurface = isDarkCard
    ? 'bg-[#101726]/95 border-slate-700/80 text-slate-50'
    : 'bg-white/95 border-slate-200 text-slate-900';
  const headerBorder = isDarkCard ? 'border-slate-800/90' : 'border-slate-200/90';
  const mutedText = isDarkCard ? 'text-slate-400' : 'text-slate-500';
  const emeraldAccent = isDarkCard ? 'text-emerald-300' : 'text-emerald-700';

  // Classic podium order across the full row: 2º (left) | 1º (center elevated) | 3º (right)
  const slots: Array<{ place: 1 | 2 | 3; entry: Top3RowEntry | null }> = [
    { place: 2, entry: entries[1] },
    { place: 1, entry: entries[0] },
    { place: 3, entry: entries[2] },
  ];

  return (
    <section
      data-testid="quiz-scorers-podium"
      aria-label="Ranking Top 3 Acertadores do Quiz"
      className={`w-full rounded-2xl border overflow-hidden flex flex-col shrink-0 ${cardSurface}`}
    >
      <div className={`${compact ? 'px-2 py-0.5' : 'px-2.5 py-1'} border-b flex items-center gap-1.5 ${headerBorder}`}>
        <Trophy className={`${compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} shrink-0 ${emeraldAccent}`} aria-hidden="true" />
        <h3 className={`${compact ? 'text-[9.5px]' : 'text-[11px]'} font-extrabold tracking-tight truncate`}>
          Top 3 Acertadores do Quiz
        </h3>
      </div>

      <ol className={`${compact ? 'p-1 gap-1' : 'p-1.5 gap-1.5'} grid grid-cols-3 items-end`}>
        {slots.map(({ place, entry }) => {
          const isFirst = place === 1;
          const isSecond = place === 2;
          const pulse = entry ? pulses[entry.uniqueId] : undefined;

          const slotStyle = isFirst
            ? isDarkCard
              ? `bg-emerald-500/20 border-emerald-400/65 ${compact ? 'py-0.5' : 'py-1.5'}`
              : `bg-emerald-50 border-emerald-400 ${compact ? 'py-0.5' : 'py-1.5'}`
            : isSecond
              ? isDarkCard
                ? `bg-slate-800/80 border-slate-700/80 ${compact ? 'py-0.5' : 'py-1'}`
                : `bg-slate-50 border-slate-200 ${compact ? 'py-0.5' : 'py-1'}`
              : isDarkCard
                ? `bg-slate-900/70 border-slate-800/85 ${compact ? 'py-0.5' : 'py-1'}`
                : `bg-slate-50/75 border-slate-200/80 ${compact ? 'py-0.5' : 'py-1'}`;

          const placeColor = isFirst
            ? emeraldAccent
            : isSecond
              ? isDarkCard
                ? 'text-slate-200'
                : 'text-slate-700'
              : mutedText;

          return (
            <li
              key={pulse ? `scorer-${place}-${entry?.uniqueId}-${pulse.pulseId}` : `scorer-${place}-${entry?.uniqueId ?? 'empty'}`}
              className={`relative overflow-hidden rounded-xl border ${compact ? 'px-1.5 gap-0.5' : 'px-2 gap-1'} flex flex-col min-w-0 transition-colors duration-200 ${slotStyle} ${
                pulse ? 'ring-1 ring-emerald-400/85 quiz-rank-pop' : ''
              }`}
            >
              {pulse && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-emerald-300/28 to-transparent quiz-sheen"
                />
              )}

              <div className="flex items-center justify-between gap-1">
                <div className="flex items-center gap-1 min-w-0">
                  <span
                    className={`font-mono text-[11px] font-black tabular-nums shrink-0 flex items-center ${placeColor} ${
                      pulse?.tookCrown ? 'quiz-crown-pop' : ''
                    }`}
                  >
                    {isFirst ? <Crown className="w-3.5 h-3.5" aria-label="1º lugar" /> : `${place}º`}
                  </span>
                  {entry ? (
                    <BroadcastAvatar
                      avatarUrl={entry.avatarUrl}
                      nickname={entry.nickname}
                      uniqueId={entry.uniqueId}
                      sizeClass={isFirst ? 'w-5 h-5 text-[9px]' : 'w-4 h-4 text-[8px]'}
                      ringClass={isFirst ? 'ring-1 ring-emerald-400/70' : undefined}
                      isDarkCard={isDarkCard}
                    />
                  ) : (
                    <div
                      aria-hidden="true"
                      className={`${
                        isFirst ? 'w-5 h-5' : 'w-4 h-4'
                      } rounded-full border border-dashed shrink-0 ${
                        isDarkCard ? 'border-slate-700' : 'border-slate-300'
                      }`}
                    />
                  )}
                </div>

                <div className="relative shrink-0 flex items-center">
                  <span
                    className={`font-mono text-[11px] font-extrabold tabular-nums ${
                      pulse ? 'quiz-metric-pop' : ''
                    } ${isFirst || pulse ? emeraldAccent : mutedText}`}
                  >
                    {entry ? entry.scoreLabel : '0pt'}
                  </span>
                  {pulse && pulse.scoreDelta > 0 && (
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute right-0 top-0 font-mono text-[9.5px] font-black whitespace-nowrap quiz-float-delta ${emeraldAccent}`}
                    >
                      +{pulse.scoreDelta}
                    </span>
                  )}
                </div>
              </div>

              <p
                title={entry ? entry.nickname : `Vaga ${place}º`}
                className={`w-full truncate leading-tight ${
                  isFirst ? 'text-[11.5px] font-extrabold' : 'text-[11px] font-semibold'
                } ${entry ? '' : mutedText}`}
              >
                {entry ? entry.nickname : '—'}
              </p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

const OPTION_BAR_COLORS = ['bg-rose-500', 'bg-amber-400', 'bg-sky-500'] as const;
const OPTION_PULSE_RING = [
  'ring-2 ring-rose-400/85 border-rose-400/80',
  'ring-2 ring-amber-400/85 border-amber-400/80',
  'ring-2 ring-sky-400/85 border-sky-400/80',
] as const;
const OPTION_LEADER_BORDER_DARK = [
  'border-rose-400/60 bg-rose-500/10',
  'border-amber-400/60 bg-amber-500/10',
  'border-sky-400/60 bg-sky-500/10',
] as const;
const OPTION_LEADER_BORDER_LIGHT = [
  'border-rose-300 bg-rose-50/70',
  'border-amber-300 bg-amber-50/70',
  'border-sky-300 bg-sky-50/70',
] as const;
const OPTION_DELTA_TEXT = [
  'text-rose-300',
  'text-amber-300',
  'text-sky-300',
] as const;
const OPTION_DELTA_TEXT_LIGHT = [
  'text-rose-600',
  'text-amber-700',
  'text-sky-700',
] as const;
const OPTION_ACTION_BADGE_DARK = [
  'bg-rose-500/20 text-rose-200 border-rose-400/45',
  'bg-amber-500/20 text-amber-200 border-amber-400/45',
  'bg-sky-500/20 text-sky-200 border-sky-400/45',
] as const;
const OPTION_ACTION_BADGE_LIGHT = [
  'bg-rose-100 text-rose-800 border-rose-200',
  'bg-amber-100 text-amber-900 border-amber-200',
  'bg-sky-100 text-sky-800 border-sky-200',
] as const;

export function RankingBroadcastCanvas({
  username,
  title,
  status,
  stats,
  roomMetadata,
  likeRankings,
  coinRankings,
  recentGifts,
  recentFollowers,
  recentMembers = [],
  quiz,
  theme,
  position,
  fillViewport = false,
  antiIdleEnabled = true,
  camera,
  livepixSettings,
  livepixReloadNonce = 0,
  liveControlButtons,
  onPauseQuizBattery,
  onResumeQuizBattery,
  onBack,
}: RankingBroadcastCanvasProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const clockOffsetRef = useRef(0);
  const [activeFooterAlert, setActiveFooterAlert] = useState<FooterAlertItem | null>(null);
  const [idleElapsedSec, setIdleElapsedSec] = useState(0);

  useEffect(() => {
    clockOffsetRef.current = computeServerClockOffsetMs(quiz.serverNow, Date.now());
  }, [quiz.serverNow]);

  // Keep uptime clock ticking continuously so the fixed kinetic activity bar stays alive whenever idle
  useEffect(() => {
    if (!antiIdleEnabled) {
      setIdleElapsedSec(0);
      return;
    }
    const id = window.setInterval(() => {
      setIdleElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [antiIdleEnabled]);

  // Per-option real-time vote impact animations
  const [voteBursts, setVoteBursts] = useState<Record<number, VoteBurstPulse | null>>({});
  const prevVotesRef = useRef<{
    questionId: string;
    votes: [number, number, number];
  }>({
    questionId: quiz.activeQuestion.id,
    votes: [...quiz.votes] as [number, number, number],
  });
  const votePulseSeqRef = useRef(0);
  const voteTimersRef = useRef<Map<number, number>>(new Map());

  // Scoreboard Heróis vs Vilão impact flashes & floating +1 badges
  const [heroesBurst, setHeroesBurst] = useState<ScoreBurstPulse | null>(null);
  const [villainBurst, setVillainBurst] = useState<ScoreBurstPulse | null>(null);
  const [outcomeFlash, setOutcomeFlash] = useState<'heroes' | 'villain' | null>(null);
  const prevScoresRef = useRef({
    heroes: quiz.heroesScore,
    villain: quiz.villainScore,
  });
  const scorePulseSeqRef = useRef(0);
  const scoreTimersRef = useRef<number[]>([]);

  // Footer alert queue refs (strictly bounded for 12+ hour lives)
  const seenAlertIdsRef = useRef<Set<string>>(new Set());
  const alertQueueRef = useRef<FooterAlertItem[]>([]);
  const alertTimerRef = useRef<number | null>(null);
  const initializedAlertsRef = useRef(false);

  // Detect live vote increments per option to drive gift recoil, card pop & floating +N
  useEffect(() => {
    const prev = prevVotesRef.current;
    const { deltas, questionChanged } = computeVoteDeltas(
      prev.votes,
      quiz.votes,
      prev.questionId,
      quiz.activeQuestion.id
    );
    prevVotesRef.current = {
      questionId: quiz.activeQuestion.id,
      votes: [...quiz.votes] as [number, number, number],
    };

    if (questionChanged) {
      for (const timerId of voteTimersRef.current.values()) {
        window.clearTimeout(timerId);
      }
      voteTimersRef.current.clear();
      setVoteBursts({});
      return;
    }

    ([0, 1, 2] as const).forEach((idx) => {
      const delta = deltas[idx];
      if (delta <= 0) return;

      votePulseSeqRef.current += 1;
      const pulseId = votePulseSeqRef.current;

      setVoteBursts((current) => ({
        ...current,
        [idx]: { delta, pulseId },
      }));

      const existing = voteTimersRef.current.get(idx);
      if (existing !== undefined) {
        window.clearTimeout(existing);
      }

      const timerId = window.setTimeout(() => {
        voteTimersRef.current.delete(idx);
        setVoteBursts((current) => {
          if (current[idx]?.pulseId !== pulseId) return current;
          return { ...current, [idx]: null };
        });
      }, 860);
      voteTimersRef.current.set(idx, timerId);
    });
  }, [quiz.activeQuestion.id, quiz.votes]);

  // Detect Heróis & Vilão score updates to trigger shield/skull victory burst & clash glow
  useEffect(() => {
    const prev = prevScoresRef.current;
    const { heroesDelta, villainDelta } = computeScoreDeltas(
      prev.heroes,
      prev.villain,
      quiz.heroesScore,
      quiz.villainScore
    );
    prevScoresRef.current = {
      heroes: quiz.heroesScore,
      villain: quiz.villainScore,
    };

    if (heroesDelta > 0) {
      scorePulseSeqRef.current += 1;
      const pid = scorePulseSeqRef.current;
      setHeroesBurst({ delta: heroesDelta, pulseId: pid });
      setOutcomeFlash('heroes');
      const t = window.setTimeout(() => {
        setHeroesBurst((curr) => (curr?.pulseId === pid ? null : curr));
        setOutcomeFlash((curr) => (curr === 'heroes' ? null : curr));
      }, 1350);
      scoreTimersRef.current.push(t);
    } else if (villainDelta > 0) {
      scorePulseSeqRef.current += 1;
      const pid = scorePulseSeqRef.current;
      setVillainBurst({ delta: villainDelta, pulseId: pid });
      setOutcomeFlash('villain');
      const t = window.setTimeout(() => {
        setVillainBurst((curr) => (curr?.pulseId === pid ? null : curr));
        setOutcomeFlash((curr) => (curr === 'villain' ? null : curr));
      }, 1350);
      scoreTimersRef.current.push(t);
    }
  }, [quiz.heroesScore, quiz.villainScore]);

  // Cleanup all animation timers cleanly on unmount
  useEffect(() => {
    return () => {
      for (const timerId of voteTimersRef.current.values()) {
        window.clearTimeout(timerId);
      }
      voteTimersRef.current.clear();
      for (const timerId of scoreTimersRef.current) {
        window.clearTimeout(timerId);
      }
      scoreTimersRef.current = [];
    };
  }, []);

  const pumpAlertQueue = useCallback(() => {
    if (alertTimerRef.current !== null) return;
    const next = alertQueueRef.current.shift() ?? null;
    if (!next) {
      setActiveFooterAlert(null);
      return;
    }
    setActiveFooterAlert(next);
    alertTimerRef.current = window.setTimeout(() => {
      alertTimerRef.current = null;
      if (alertQueueRef.current.length > 0) {
        pumpAlertQueue();
      } else {
        setActiveFooterAlert(null);
      }
    }, next.durationMs);
  }, []);

  const handleSkipCurrentAlert = useCallback(() => {
    if (alertTimerRef.current !== null) {
      window.clearTimeout(alertTimerRef.current);
      alertTimerRef.current = null;
    }
    pumpAlertQueue();
  }, [pumpAlertQueue]);

  const isQuizPaused = Boolean(
    quiz.paused || (!quiz.autoLoop && !quiz.roundActive && quiz.phase !== 'intermission'),
  );

  const handleToggleQuizPause = useCallback(() => {
    if (isQuizPaused) {
      onResumeQuizBattery?.();
    } else {
      onPauseQuizBattery?.();
    }
  }, [isQuizPaused, onPauseQuizBattery, onResumeQuizBattery]);

  const livePixDisplayAddress =
    (livepixSettings?.enabled || livepixSettings?.goalEnabled) &&
    livepixSettings?.showPublicAddress !== false
      ? formatLivePixDisplayAddress(livepixSettings.publicUrl, {
          hideCurrencySymbol: Boolean(livepixSettings.hideCurrencySymbol),
        })
      : '';
  const showHeaderLiveControls = hasEnabledLiveControlButtons(liveControlButtons);

  // Enqueue real gifts & followers so each appears in the bottom footer for exactly 2 seconds
  useEffect(() => {
    const now = Date.now();
    const incoming: Array<{ ts: number; item: FooterAlertItem }> = [];

    for (const g of recentGifts) {
      const key = `gift:${g.id}`;
      if (seenAlertIdsRef.current.has(key)) continue;
      seenAlertIdsRef.current.add(key);
      if (!initializedAlertsRef.current && now - g.timestamp > 4000) continue;
      incoming.push({
        ts: g.timestamp,
        item: {
          id: key,
          kind: 'gift',
          durationMs: LIVE_TICKER_GIFT_MS,
          nickname: g.nickname,
          uniqueId: g.uniqueId,
          avatarUrl: g.avatarUrl,
          giftImageUrl: g.giftImageUrl,
          detail: `enviou ${g.repeatCount}× ${g.giftName}`,
        },
      });
    }

    for (const f of recentFollowers) {
      const key = `follow:${f.id}`;
      if (seenAlertIdsRef.current.has(key)) continue;
      seenAlertIdsRef.current.add(key);
      if (!initializedAlertsRef.current && now - f.timestamp > 4000) continue;
      incoming.push({
        ts: f.timestamp,
        item: {
          id: key,
          kind: 'follower',
          durationMs: LIVE_TICKER_FOLLOW_MS,
          nickname: f.nickname,
          uniqueId: f.uniqueId,
          avatarUrl: f.avatarUrl,
          detail: 'começou a seguir',
        },
      });
    }

    for (const m of recentMembers) {
      const key = `member:${m.id}`;
      if (seenAlertIdsRef.current.has(key)) continue;
      seenAlertIdsRef.current.add(key);
      if (!initializedAlertsRef.current && now - m.timestamp > 4000) continue;
      incoming.push({
        ts: m.timestamp,
        item: {
          id: key,
          kind: 'member',
          durationMs: LIVE_TICKER_MEMBER_MS,
          nickname: m.nickname,
          uniqueId: m.uniqueId,
          avatarUrl: m.avatarUrl,
          detail: 'entrou na live',
        },
      });
    }

    initializedAlertsRef.current = true;

    // Keep seen-ID set bounded for 12+ hour continuous live streams
    if (seenAlertIdsRef.current.size > 240) {
      const keep = Array.from(seenAlertIdsRef.current).slice(-140);
      seenAlertIdsRef.current = new Set(keep);
    }

    if (incoming.length === 0) return;

    // Sort newest first so the most recent event ALWAYS comes first immediately, regardless of time or quantity
    incoming.sort((a, b) => b.ts - a.ts);
    alertQueueRef.current = [
      ...incoming.map((entry) => entry.item),
      ...alertQueueRef.current,
    ].slice(0, 8);

    if (alertTimerRef.current !== null) {
      window.clearTimeout(alertTimerRef.current);
      alertTimerRef.current = null;
    }

    pumpAlertQueue();
  }, [recentGifts, recentFollowers, recentMembers, pumpAlertQueue]);

  useEffect(() => {
    return () => {
      if (alertTimerRef.current !== null) {
        window.clearTimeout(alertTimerRef.current);
        alertTimerRef.current = null;
      }
    };
  }, []);

  // Reactive Top 3 delta tracking for all 3 leaderboards
  const scorerComparable = useMemo(
    () =>
      quiz.scorerRankings.slice(0, 3).map((item) => ({
        uniqueId: item.uniqueId,
        score: item.correctCount,
      })),
    [quiz.scorerRankings]
  );
  const gifterComparable = useMemo(
    () =>
      coinRankings.slice(0, 3).map((item) => ({
        uniqueId: item.uniqueId,
        score: item.coins,
      })),
    [coinRankings]
  );
  const likerComparable = useMemo(
    () =>
      likeRankings.slice(0, 3).map((item) => ({
        uniqueId: item.uniqueId,
        score: item.likeCount,
      })),
    [likeRankings]
  );

  const scorerPulses = useRankingDeltas(scorerComparable);
  const gifterPulses = useRankingDeltas(gifterComparable);
  const likerPulses = useRankingDeltas(likerComparable);

  const isIntermission = quiz.phase === 'intermission';
  const isRevealHold = quiz.phase === 'reveal' && Boolean(quiz.revealEndsAt);
  const activeEndsAt = isIntermission
    ? quiz.intermissionEndsAt
    : isRevealHold
      ? quiz.revealEndsAt
      : quiz.roundActive
        ? quiz.roundEndsAt
        : null;

  useEffect(() => {
    if (!activeEndsAt) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 150);
    return () => window.clearInterval(id);
  }, [activeEndsAt]);

  const totalDurationMs = isIntermission
    ? Math.max(1, quiz.intermissionDurationSec) * 1000
    : isRevealHold
      ? Math.max(1, quiz.revealDurationSec) * 1000
      : Math.max(1, quiz.roundDurationSec) * 1000;

  const syncedNowMs = nowMs + clockOffsetRef.current;
  const remainingMs = activeEndsAt
    ? Math.max(0, activeEndsAt - syncedNowMs)
    : quiz.revealed
      ? 0
      : totalDurationMs;
  const remainingSec = Math.ceil(remainingMs / 1000);
  const timerPct = Math.min(100, Math.max(0, Math.round((remainingMs / totalDurationMs) * 100)));
  const isUrgentTimer =
    !isIntermission && !isRevealHold && quiz.roundActive && remainingSec <= 5 && remainingSec > 0;
  const isCriticalTimer = isUrgentTimer && remainingSec <= 3;
  const timerLabel = isIntermission
    ? `${Math.floor(remainingSec / 60)}:${String(remainingSec % 60).padStart(2, '0')}`
    : `${remainingSec}s`;

  const isChroma = theme === 'chroma';
  const isDarkCard = theme === 'dark' || isChroma;
  const isConnected = status === 'connected';

  const ownerAvatar = roomMetadata?.owner?.avatarUrl ?? null;
  const ownerName = roomMetadata?.owner?.nickname || username;

  const top3Gifters: Array<Top3RowEntry | null> = [0, 1, 2].map((idx) => {
    const item = coinRankings[idx];
    if (!item) return null;
    return {
      rank: (idx + 1) as 1 | 2 | 3,
      nickname: item.nickname,
      uniqueId: item.uniqueId,
      avatarUrl: item.avatarUrl,
      scoreLabel: formatCompactScore(item.coins),
      rankDirection: item.rankDirection,
    };
  });

  const top3Scorers: Array<Top3RowEntry | null> = [0, 1, 2].map((idx) => {
    const item = quiz.scorerRankings[idx];
    if (!item) return null;
    return {
      rank: (idx + 1) as 1 | 2 | 3,
      nickname: item.nickname,
      uniqueId: item.uniqueId,
      avatarUrl: item.avatarUrl,
      scoreLabel: `${item.correctCount}pt`,
    };
  });

  const top3Likers: Array<Top3RowEntry | null> = [0, 1, 2].map((idx) => {
    const item = likeRankings[idx];
    if (!item) return null;
    return {
      rank: (idx + 1) as 1 | 2 | 3,
      nickname: item.nickname,
      uniqueId: item.uniqueId,
      avatarUrl: item.avatarUrl,
      scoreLabel: formatCompactScore(item.likeCount),
      rankDirection: item.rankDirection,
    };
  });

  const percentages = computeOptionPercentages(quiz.votes);
  const leadingOption =
    quiz.roundActive && !quiz.revealed ? getLeadingOptionIndex(quiz.votes) : null;
  const hasActiveBatteryPoints = quiz.heroesScore + quiz.villainScore > 0;
  const tugHeroesValue = hasActiveBatteryPoints
    ? quiz.heroesScore
    : (quiz.heroesBatteriesWon ?? 0);
  const tugVillainValue = hasActiveBatteryPoints
    ? quiz.villainScore
    : (quiz.villainBatteriesWon ?? 0);
  const tugOfWar = computeTugOfWarShares(tugHeroesValue, tugVillainValue);

  // Live status indicator: green (connected), yellow (reconnecting/connecting), red (disconnected/idle/error)
  const liveStatusBadge =
    status === 'connected'
      ? {
          label: 'Conectado',
          dotClass: 'bg-emerald-500',
          pillClass: isDarkCard
            ? 'bg-emerald-500/18 border-emerald-400/50 text-emerald-300'
            : 'bg-emerald-50 border-emerald-300 text-emerald-700',
        }
      : status === 'connecting' || status === 'reconnecting'
        ? {
            label: 'Reconectando',
            dotClass: 'bg-amber-400',
            pillClass: isDarkCard
              ? 'bg-amber-500/18 border-amber-400/50 text-amber-300'
              : 'bg-amber-50 border-amber-300 text-amber-700',
          }
        : {
            label: 'Desconectado',
            dotClass: 'bg-rose-500',
            pillClass: isDarkCard
              ? 'bg-rose-500/18 border-rose-400/50 text-rose-300'
              : 'bg-rose-50 border-rose-300 text-rose-700',
          };

  const cameraPosition = camera?.position ?? 'top';
  const isCameraPipActive = Boolean(camera?.enabled) && isCameraPipPosition(cameraPosition);
  const isCameraSplitActive = Boolean(camera?.enabled) && !isCameraPipActive;
  const splitPercents = getCameraSplitPercentages(
    camera?.splitPreset ?? 'standard',
    'quiz',
    camera?.splitHeightPct,
  );

  const frameClass = fillViewport
    ? 'h-full w-auto max-w-full min-w-0 aspect-[9/16] rounded-none border-0 [@media(min-aspect-ratio:1/1)]:rounded-2xl [@media(min-aspect-ratio:1/1)]:border'
    : isCameraSplitActive
      ? 'w-full max-w-[420px] min-w-0 h-[780px] sm:h-[810px] rounded-2xl border shadow-sm'
      : 'w-full max-w-[420px] min-w-0 aspect-[9/16] rounded-2xl border shadow-sm';

  const canvasBg = isChroma
    ? 'bg-[#00FF00] border-emerald-500'
    : theme === 'dark'
      ? 'bg-[#080C15] border-slate-800'
      : 'bg-slate-100 border-slate-200';

  const cardBg = isDarkCard
    ? 'bg-[#101726]/95 border-slate-700/80 text-slate-50'
    : 'bg-white/95 border-slate-200 text-slate-900';

  const optionIdleBg = isDarkCard
    ? 'bg-[#162035]/95 border-slate-700/80'
    : 'bg-slate-50 border-slate-200';

  const trackBg = isDarkCard ? 'bg-slate-800/90' : 'bg-slate-200';
  const mutedText = isDarkCard ? 'text-slate-400' : 'text-slate-500';
  const dividerBorder = isDarkCard ? 'border-slate-800/90' : 'border-slate-200/90';

  const justifyClass =
    position === 'bottom'
      ? 'justify-end'
      : position === 'center'
        ? 'justify-center'
        : 'justify-start';

  const safeToastGiftImg = activeFooterAlert?.giftImageUrl
    ? isSafeImageUrl(activeFooterAlert.giftImageUrl)
    : null;

  const scoreboardStateClass = isUrgentTimer
    ? 'quiz-urgent-glow border-rose-500/75'
    : outcomeFlash === 'heroes'
      ? 'ring-2 ring-emerald-400/70 border-emerald-400/70'
      : outcomeFlash === 'villain'
        ? 'ring-2 ring-fuchsia-500/75 border-fuchsia-400/75 quiz-villain-shake'
        : '';

  const displayGameTitle =
    title.trim() && title.trim() !== 'Ranking ao Vivo' ? title.trim() : DEFAULT_GAME_TITLE;

  const renderQuizCameraSplitPane = (isBottom: boolean) => {
    if (!isCameraSplitActive || !camera) return null;
    return (
      <div
        data-testid="live-camera-top-pane"
        className={`relative w-full shrink-0 overflow-hidden bg-black ${
          isBottom ? 'border-t border-white/15' : 'border-b border-white/15'
        }`}
        style={{ height: `${splitPercents.topPct}%` }}
      >
        <LiveCameraStage
          camera={camera}
          username={username}
          liveStatus={status}
          viewerCount={stats.viewerCount}
          compact
          onExitFullscreen={onBack}
          headerControls={
            showHeaderLiveControls ? (
              <LiveGameHeaderControls
                controls={liveControlButtons}
                isPaused={isQuizPaused}
                onTogglePause={handleToggleQuizPause}
                onSkipAlert={handleSkipCurrentAlert}
                compact
              />
            ) : undefined
          }
        />
      </div>
    );
  };

  return (
    <div
      data-testid="ranking-916-canvas"
      data-camera-active={isCameraSplitActive || isCameraPipActive ? 'true' : 'false'}
      data-camera-position={cameraPosition}
      className={`${frameClass} relative flex flex-col justify-between overflow-hidden select-none ${canvasBg}`}
    >
      {/* TOP SPLIT CAMERA */}
      {cameraPosition !== 'bottom' && renderQuizCameraSplitPane(false)}

      {/* QUIZ GAME PANE */}
      <div
        data-testid="quiz-game-bottom-pane"
        className={`relative w-full min-w-0 flex-1 min-h-0 flex flex-col justify-between overflow-hidden ${
          isCameraSplitActive
            ? 'px-2 pt-1.5 pb-1 gap-1'
            : fillViewport
              ? 'px-2.5 pt-[68px] pb-1.5 gap-1'
              : 'px-2.5 pt-1.5 pb-1.5 gap-1'
        }`}
      >
      {isCameraPipActive && camera && (
        <div
          data-testid="live-camera-pip-pane"
          style={{
            width: `${camera.pipSizePct}%`,
            ...(camera.pipHeightPct !== null
              ? { height: `${camera.pipHeightPct}%` }
              : { aspectRatio: '16 / 9' }),
            ...(camera.posXPct !== null && camera.posYPct !== null
              ? {
                  left: `${camera.posXPct}%`,
                  top: `${camera.posYPct}%`,
                  transform: `translate(-${camera.posXPct}%, -${camera.posYPct}%)`,
                }
              : {}),
          }}
          className={`absolute z-40 ${
            camera.posXPct !== null && camera.posYPct !== null
              ? ''
              : getCameraPipCornerClass(cameraPosition)
          } rounded-xl overflow-hidden border-2 border-amber-400/70 bg-black shadow-2xl`}
        >
          <LiveCameraStage
            camera={camera}
            username={username}
            liveStatus={status}
            viewerCount={stats.viewerCount}
            compact
          />
        </div>
      )}

      {/* Quiz Game Header Row: Voltar + Configured Live Control Buttons (when camera split is off) */}
      {!isCameraSplitActive && (onBack || showHeaderLiveControls) && (
        <div
          data-testid="quiz-header-controls-row"
          className="relative z-20 flex flex-wrap items-center justify-start gap-1.5 shrink-0"
        >
          {onBack && (
            <button
              type="button"
              data-testid="quiz-back-btn"
              aria-label="Voltar"
              onClick={onBack}
              className="pointer-events-auto shrink-0 inline-flex items-center gap-1 min-h-[34px] bg-slate-950/84 border border-white/25 rounded-xl px-2.5 py-1 text-[11px] sm:text-xs font-bold text-white shadow-lg opacity-75 hover:opacity-95 focus-visible:opacity-95 transition-opacity cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Voltar</span>
            </button>
          )}
          <LiveGameHeaderControls
            controls={liveControlButtons}
            isPaused={isQuizPaused}
            onTogglePause={handleToggleQuizPause}
            onSkipAlert={handleSkipCurrentAlert}
            compact
          />
        </div>
      )}
      {/* Main Active Stack */}
      <div
        data-testid="ranking-podium-band"
        className={`w-full min-w-0 flex-1 flex flex-col ${justifyClass} ${
          isCameraSplitActive ? 'gap-1 overflow-y-auto' : 'gap-1.5 overflow-y-auto'
        } min-h-0`}
      >
        {/* 1. Game Title + Colored Live Status + Dual Scoreboard */}
        <section
          data-testid="quiz-scoreboard"
          aria-label="Placar Heróis contra Vilão e cronômetro"
          className={`relative min-w-0 overflow-hidden rounded-2xl border ${
            isCameraSplitActive ? 'px-2 py-1.5 gap-1' : 'px-3 py-1.5 gap-1.5'
          } flex flex-col shrink-0 transition-shadow duration-300 ${cardBg} ${scoreboardStateClass}`}
        >
          <div className={`${isCameraSplitActive ? 'pb-1' : 'pb-1.5'} border-b flex items-center justify-between gap-2 ${dividerBorder}`}>
            <div className="flex items-center gap-1.5 min-w-0">
              <BroadcastAvatar
                avatarUrl={ownerAvatar}
                nickname={ownerName}
                uniqueId={username}
                sizeClass={isCameraSplitActive ? 'w-4 h-4 text-[8px]' : 'w-5 h-5 text-[9px]'}
                isDarkCard={isDarkCard}
              />
              <span
                data-testid="game-header-title"
                className={`${isCameraSplitActive ? 'text-[10.5px]' : 'text-[11.5px]'} font-extrabold tracking-tight truncate`}
              >
                {displayGameTitle}
              </span>
              <span className={`font-mono text-[9.5px] truncate ${mutedText}`}>@{username}</span>
            </div>
            <span
              data-testid="live-connection-status"
              data-status={status}
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[10px] font-bold leading-none shrink-0 ${liveStatusBadge.pillClass}`}
            >
              <span
                aria-hidden="true"
                className={`w-2 h-2 rounded-full shrink-0 ${liveStatusBadge.dotClass}`}
              />
              {liveStatusBadge.label}
            </span>
          </div>

          {/* Dual Scoreboard: Primary (Baterias Finalizadas) + Secondary (Durante a Bateria) + Centered Timer */}
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5">
            {/* Heróis Side */}
            <div className="relative flex items-center gap-1.5 min-w-0">
              <div
                key={heroesBurst ? `shield-${heroesBurst.pulseId}` : 'shield-idle'}
                className={`${isCameraSplitActive ? 'w-6 h-6 rounded-lg' : 'w-8 h-8 rounded-xl'} flex items-center justify-center shrink-0 ${
                  heroesBurst ? 'quiz-hero-icon-pop' : ''
                } ${
                  isDarkCard
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/35'
                    : 'bg-emerald-100 text-emerald-700 border border-emerald-200'
                }`}
              >
                <Shield className={isCameraSplitActive ? 'w-3.5 h-3.5' : 'w-4 h-4'} aria-hidden="true" />
              </div>
              <div className="min-w-0 relative">
                <p
                  className={`${isCameraSplitActive ? 'text-[9px]' : 'text-[10px]'} font-bold leading-none whitespace-nowrap ${
                    isDarkCard ? 'text-emerald-300/95' : 'text-emerald-700'
                  }`}
                >
                  Heróis (Chat)
                </p>
                <div className="flex items-baseline gap-1 mt-0.5">
                  <p
                    data-testid="heroes-batteries-score"
                    title="Baterias finalizadas vencidas pelos Heróis"
                    className={`font-mono ${isCameraSplitActive ? 'text-lg' : 'text-2xl'} font-black tabular-nums leading-none origin-left ${
                      isDarkCard ? 'text-emerald-300' : 'text-emerald-700'
                    }`}
                  >
                    {quiz.heroesBatteriesWon ?? 0}
                  </p>
                  <span
                    key={heroesBurst ? `heroes-pop-${heroesBurst.pulseId}` : `heroes-val-${quiz.heroesScore}`}
                    data-testid="heroes-score"
                    title="Pontos dos Heróis durante a bateria atual"
                    className={`font-mono text-[10px] font-bold tabular-nums leading-none px-1 py-0.5 rounded border ${
                      heroesBurst ? 'quiz-score-pop' : ''
                    } ${
                      isDarkCard
                        ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    }`}
                  >
                    B:{quiz.heroesScore}
                  </span>
                </div>
                {heroesBurst && (
                  <span
                    key={`heroes-delta-${heroesBurst.pulseId}`}
                    data-testid="heroes-score-delta"
                    className="pointer-events-none absolute -top-1 right-0 font-mono text-xs font-black text-emerald-300 drop-shadow quiz-float-delta"
                  >
                    +{heroesBurst.delta}
                  </span>
                )}
              </div>
            </div>

            {/* Centered Timer */}
            <div className="flex flex-col items-center justify-center px-1">
              <div
                key={isUrgentTimer ? `tick-${remainingSec}` : isRevealHold ? 'reveal-timer' : 'normal-timer'}
                data-testid="quiz-timer"
                className={`inline-flex items-center gap-1 font-mono ${isCameraSplitActive ? 'text-lg' : 'text-2xl'} font-black tabular-nums leading-none ${
                  isUrgentTimer ? 'quiz-timer-tick' : ''
                } ${
                  isIntermission
                    ? isDarkCard
                      ? 'text-sky-300'
                      : 'text-sky-700'
                    : isRevealHold
                      ? isDarkCard
                        ? 'text-emerald-300'
                        : 'text-emerald-700'
                      : isUrgentTimer
                        ? 'text-rose-500'
                        : quiz.roundActive
                          ? isDarkCard
                            ? 'text-amber-300'
                            : 'text-amber-600'
                          : isDarkCard
                            ? 'text-slate-200'
                            : 'text-slate-700'
                }`}
              >
                <Timer
                  className={`${isCameraSplitActive ? 'w-3.5 h-3.5' : 'w-4 h-4'} shrink-0 ${isCriticalTimer ? 'quiz-bell-shake' : ''}`}
                  aria-hidden="true"
                />
                {timerLabel}
              </div>
              <span
                data-testid="battery-progress"
                className={`mt-0.5 font-mono text-[9px] font-bold tracking-tight leading-none whitespace-nowrap ${mutedText}`}
              >
                {isIntermission
                  ? `B${quiz.batteryNumber} · Intervalo`
                  : isRevealHold
                    ? 'Resultado'
                    : isConnected && quiz.waitingForViewers
                      ? 'Aguardando público'
                      : `B${quiz.batteryNumber} · ${quiz.batteryIndex}/${quiz.batterySize}`}
              </span>
            </div>

            {/* Vilão Side */}
            <div className="relative flex items-center justify-end gap-1.5 min-w-0">
              <div className="min-w-0 text-right relative">
                <p
                  className={`${isCameraSplitActive ? 'text-[9px]' : 'text-[10px]'} font-bold leading-none whitespace-nowrap ${
                    isDarkCard ? 'text-fuchsia-300/95' : 'text-purple-700'
                  }`}
                >
                  Vilão
                </p>
                <div className="flex items-baseline justify-end gap-1 mt-0.5">
                  <span
                    key={villainBurst ? `villain-pop-${villainBurst.pulseId}` : `villain-val-${quiz.villainScore}`}
                    data-testid="villain-score"
                    title="Pontos do Vilão durante a bateria atual"
                    className={`font-mono text-[10px] font-bold tabular-nums leading-none px-1 py-0.5 rounded border ${
                      villainBurst ? 'quiz-score-pop' : ''
                    } ${
                      isDarkCard
                        ? 'bg-fuchsia-500/15 border-fuchsia-400/35 text-fuchsia-200'
                        : 'bg-purple-50 border-purple-200 text-purple-800'
                    }`}
                  >
                    B:{quiz.villainScore}
                  </span>
                  <p
                    data-testid="villain-batteries-score"
                    title="Baterias finalizadas vencidas pelo Vilão"
                    className={`font-mono ${isCameraSplitActive ? 'text-lg' : 'text-2xl'} font-black tabular-nums leading-none origin-right ${
                      isDarkCard ? 'text-fuchsia-300' : 'text-purple-700'
                    }`}
                  >
                    {quiz.villainBatteriesWon ?? 0}
                  </p>
                </div>
                {villainBurst && (
                  <span
                    key={`villain-delta-${villainBurst.pulseId}`}
                    data-testid="villain-score-delta"
                    className="pointer-events-none absolute -top-1 left-0 font-mono text-xs font-black text-fuchsia-300 drop-shadow quiz-float-delta"
                  >
                    +{villainBurst.delta}
                  </span>
                )}
              </div>
              <div
                key={villainBurst ? `skull-${villainBurst.pulseId}` : 'skull-idle'}
                className={`${isCameraSplitActive ? 'w-6 h-6 rounded-lg' : 'w-8 h-8 rounded-xl'} flex items-center justify-center shrink-0 ${
                  villainBurst ? 'quiz-hero-icon-pop' : ''
                } ${
                  isDarkCard
                    ? 'bg-fuchsia-500/20 text-fuchsia-300 border border-fuchsia-400/35'
                    : 'bg-purple-100 text-purple-700 border border-purple-200'
                }`}
              >
                <Skull className={isCameraSplitActive ? 'w-3.5 h-3.5' : 'w-4 h-4'} aria-hidden="true" />
              </div>
            </div>
          </div>

          {/* Kinetic Tug-of-War Strength Bar (Exact True Percentages) + Countdown Hairline */}
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-[10px] font-mono font-extrabold tabular-nums leading-none px-0.5">
              <span
                data-testid="tug-of-war-heroes-pct"
                className={isDarkCard ? 'text-emerald-300' : 'text-emerald-700'}
              >
                Heróis {tugOfWar.heroesPct}%
              </span>
              <span
                data-testid="tug-of-war-villain-pct"
                className={isDarkCard ? 'text-fuchsia-300' : 'text-purple-700'}
              >
                {tugOfWar.villainPct}% Vilão
              </span>
            </div>

            <div
              data-testid="tug-of-war-bar"
              role="img"
              aria-label={`Força: Heróis ${tugOfWar.heroesPct}% contra Vilão ${tugOfWar.villainPct}%`}
              className={`relative h-3 w-full rounded-full overflow-hidden flex ${trackBg}`}
            >
              <div
                data-testid="tug-of-war-heroes"
                className="relative h-full overflow-hidden bg-gradient-to-r from-emerald-600 via-emerald-500 to-emerald-400 transition-[width] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
                style={{ width: `${tugOfWar.heroesPct}%` }}
              >
                {tugOfWar.heroesPct > 0 && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/30 to-transparent quiz-power-flow"
                  />
                )}
              </div>
              <div
                data-testid="tug-of-war-villain"
                className="relative h-full overflow-hidden bg-gradient-to-r from-purple-600 via-fuchsia-600 to-rose-500 transition-[width] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
                style={{ width: `${tugOfWar.villainPct}%` }}
              >
                {tugOfWar.villainPct > 0 && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/25 to-transparent quiz-power-flow"
                  />
                )}
              </div>
              {tugOfWar.heroesPct > 0 && tugOfWar.heroesPct < 100 && (
                <div
                  aria-hidden="true"
                  style={{ left: `${tugOfWar.heroesPct}%` }}
                  className={`pointer-events-none absolute top-0 bottom-0 -translate-x-1/2 w-[3px] bg-white shadow-[0_0_10px_rgba(255,255,255,0.95)] z-10 transition-[left] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    outcomeFlash ? 'quiz-tug-spark' : ''
                  }`}
                />
              )}
            </div>

            <div aria-hidden="true" className={`h-1 w-full rounded-full overflow-hidden ${trackBg}`}>
              <div
                className={`h-full rounded-full transition-[width] duration-150 ease-linear ${
                  isIntermission
                    ? 'bg-sky-400'
                    : isRevealHold
                      ? 'bg-emerald-400'
                      : isUrgentTimer
                        ? 'bg-rose-500'
                        : quiz.roundActive
                          ? 'bg-amber-400'
                          : 'bg-slate-600'
                }`}
                style={{ width: `${timerPct}%` }}
              />
            </div>
          </div>
        </section>

        {/* 2. Reactive Animated Quiz Card (Zero Written Voice Speeches) */}
        <section
          data-testid="ranking-quiz-card"
          aria-label="Quiz ao vivo pelo chat"
          className={`min-w-0 rounded-2xl border ${
            isCameraSplitActive ? 'p-2 gap-1' : 'p-3 gap-2'
          } flex flex-col shrink-0 overflow-hidden ${cardBg}`}
        >
          {isIntermission ? (
            <div
              key={`intermission-${quiz.batteryNumber}`}
              data-testid="intermission-card"
              className={`min-w-0 flex flex-col items-center text-center ${
                isCameraSplitActive ? 'gap-1.5 py-2.5 px-2' : 'gap-2.5 py-6 px-2'
              } quiz-question-enter`}
            >
              <div className="relative flex items-center justify-center">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-full border-2 border-sky-400/50 quiz-sound-ring"
                />
                <div
                  className={`relative ${isCameraSplitActive ? 'w-9 h-9' : 'w-12 h-12'} rounded-full flex items-center justify-center ${
                    isDarkCard
                      ? 'bg-sky-500/20 text-sky-300 border border-sky-400/40'
                      : 'bg-sky-100 text-sky-700 border border-sky-200'
                  }`}
                >
                  <Megaphone className={isCameraSplitActive ? 'w-4 h-4' : 'w-6 h-6'} aria-hidden="true" />
                </div>
              </div>
              <p
                className={`text-[11px] font-extrabold uppercase tracking-wider ${
                  isDarkCard ? 'text-sky-300' : 'text-sky-700'
                }`}
              >
                Intervalo · Bateria #{quiz.batteryNumber} ({quiz.batterySize}/{quiz.batterySize})
              </p>
              <h3 className={`${isCameraSplitActive ? 'text-sm' : 'text-lg'} font-black leading-tight tracking-tight`}>
                Sigam os Top 3 Presenteadores e Líderes!
              </h3>
              <p className={`${isCameraSplitActive ? 'text-xs' : 'text-sm'} font-semibold ${mutedText}`}>
                Próxima bateria em{' '}
                <strong className={`font-mono ${isDarkCard ? 'text-sky-300' : 'text-sky-700'}`}>
                  {timerLabel}
                </strong>
              </p>
            </div>
          ) : (
            <div
              key={`question-${quiz.roundId}-${quiz.activeQuestion.id}`}
              className={`min-w-0 flex flex-col ${isCameraSplitActive ? 'gap-1' : 'gap-2'} quiz-question-enter`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`${isCameraSplitActive ? 'text-[10px]' : 'text-[11px]'} font-extrabold uppercase tracking-wider truncate ${
                    isDarkCard ? 'text-rose-400' : 'text-rose-600'
                  }`}
                >
                  {quiz.activeQuestion.category}
                  {isCameraSplitActive ? ' · Chat: A, B ou C' : ''}
                </span>
                <span
                  key={`votes-total-${quiz.totalVotes}`}
                  className={`font-mono ${isCameraSplitActive ? 'text-[10px]' : 'text-[11px]'} font-semibold tabular-nums shrink-0 ${
                    quiz.totalVotes > 0 ? 'quiz-metric-pop' : ''
                  } ${mutedText}`}
                >
                  {formatNumberPtBr(quiz.totalVotes)}{' '}
                  {quiz.totalVotes === 1 ? 'voto' : 'votos'}
                </span>
              </div>

              <h3 className={`${isCameraSplitActive ? 'text-[13px] leading-tight' : 'text-[16px] leading-snug'} font-black tracking-tight line-clamp-2`}>
                {quiz.activeQuestion.question}
              </h3>

              {/* Friendly First-Vote-Only Chat Voting Rule Notice (Accepts A/a, B/b, C/c) */}
              {!isCameraSplitActive && (
                <div
                  data-testid="first-vote-rule-notice"
                  className={`rounded-lg border px-2.5 py-1 text-[10.5px] font-semibold leading-tight text-center ${
                    isDarkCard
                      ? 'bg-sky-500/12 border-sky-400/35 text-sky-200'
                      : 'bg-sky-50 border-sky-200 text-sky-900'
                  }`}
                >
                  Participe pelo chat! Envie A, B ou C (vale o seu 1º voto)
                </div>
              )}

              <ul data-testid="ranking-quiz-options" className={`flex flex-col ${isCameraSplitActive ? 'gap-1' : 'gap-1.5'}`}>
                {([0, 1, 2] as const).map((idx) => {
                  const letter = QUIZ_OPTION_LETTERS[idx];
                  const optionText =
                    quiz.activeQuestion.options[idx] || `Opção ${letter}`;
                  const voteCount = quiz.votes[idx] ?? 0;
                  const pct = percentages[idx] ?? 0;
                  const burst = voteBursts[idx] ?? null;
                  const isLeading = leadingOption === idx;
                  const isCorrect =
                    quiz.revealed && quiz.activeQuestion.correctOption === idx;
                  const isDimmed =
                    quiz.revealed && quiz.activeQuestion.correctOption !== idx;

                  const rowStyle = isCorrect
                    ? isDarkCard
                      ? 'bg-emerald-500/22 border-emerald-400/90 shadow-[0_0_20px_rgba(16,185,129,0.24)] quiz-correct-pop'
                      : 'bg-emerald-50 border-emerald-500 shadow-sm quiz-correct-pop'
                    : burst
                      ? `${optionIdleBg} ${OPTION_PULSE_RING[idx]} quiz-option-pop`
                      : isLeading
                        ? `${
                            isDarkCard
                              ? OPTION_LEADER_BORDER_DARK[idx]
                              : OPTION_LEADER_BORDER_LIGHT[idx]
                          } quiz-leader-glow`
                        : optionIdleBg;

                  const letterBadgeStyle = isCorrect
                    ? isDarkCard
                      ? 'bg-emerald-500/25 text-emerald-200 border-emerald-400/60'
                      : 'bg-emerald-600 text-white border-emerald-600'
                    : isDarkCard
                      ? OPTION_ACTION_BADGE_DARK[idx]
                      : OPTION_ACTION_BADGE_LIGHT[idx];

                  const enterDelayStyle = {
                    '--opt-delay': `${idx * 55}ms`,
                  } as CSSProperties;

                  return (
                    <li
                      key={burst ? `slot-${idx}-b${burst.pulseId}` : `slot-${idx}-${isCorrect ? 'win' : 'std'}`}
                      data-option-letter={letter}
                      style={burst || quiz.revealed ? undefined : enterDelayStyle}
                      className={`relative overflow-hidden rounded-xl border ${
                        isCameraSplitActive ? 'px-2 py-1 gap-2' : 'px-2.5 py-1.5 gap-2.5'
                      } flex items-center transition-[opacity,transform,border-color,background-color] duration-300 ${
                        !burst && !quiz.revealed ? 'quiz-option-enter' : ''
                      } ${rowStyle} ${isDimmed ? 'opacity-42 scale-[0.985]' : ''}`}
                    >
                      {(burst || isCorrect) && (
                        <span
                          aria-hidden="true"
                          className={`pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r ${
                            isCorrect
                              ? 'from-transparent via-emerald-300/32 to-transparent'
                              : 'from-transparent via-white/22 to-transparent'
                          } quiz-sheen`}
                        />
                      )}

                      {isCorrect && (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
                        >
                          {CONFETTI_BURST_PIECES.map((piece) => {
                            const pieceStyle = {
                              '--cx': `${piece.x}px`,
                              '--cy': `${piece.y}px`,
                              '--cr': `${piece.rotate}deg`,
                              '--cd': `${piece.delay}s`,
                            } as CSSProperties;

                            return (
                              <span
                                key={piece.id}
                                style={pieceStyle}
                                className={`absolute w-1.5 h-1.5 rounded-[2px] quiz-confetti-piece ${piece.colorClass}`}
                              />
                            );
                          })}
                        </span>
                      )}

                      {/* Bold High-Contrast Chat Letter Badge (A / B / C) */}
                      <div
                        className={`${
                          isCameraSplitActive ? 'w-7 h-7 rounded-lg text-sm' : 'w-10 h-10 rounded-xl text-lg'
                        } border flex items-center justify-center shrink-0 font-mono font-black ${
                          burst ? 'quiz-gift-recoil' : ''
                        } ${letterBadgeStyle}`}
                      >
                        {letter}
                      </div>

                      <div className="min-w-0 flex-1 flex flex-col justify-center gap-0.5">
                        <div className="flex items-center gap-1 min-w-0">
                          <p className={`${isCameraSplitActive ? 'text-[12.5px]' : 'text-[15px]'} font-extrabold leading-tight truncate`}>
                            {optionText}
                          </p>
                          {isCorrect && (
                            <CheckCircle2
                              className={`w-4 h-4 shrink-0 quiz-check-pop ${
                                isDarkCard ? 'text-emerald-300' : 'text-emerald-600'
                              }`}
                              aria-label="Resposta correta"
                            />
                          )}
                        </div>
                        {!isCameraSplitActive && (
                          <p className={`text-[10px] font-semibold leading-tight ${mutedText}`}>
                            Digite <strong className="font-mono">{letter}</strong> no chat
                          </p>
                        )}
                      </div>

                      <div className={`relative shrink-0 ${isCameraSplitActive ? 'w-16' : 'w-20'} flex flex-col items-end gap-1`}>
                        {burst && (
                          <span
                            data-testid={`option-vote-delta-${idx}`}
                            className={`pointer-events-none absolute -top-1 right-0 font-mono text-xs font-black tabular-nums quiz-float-delta ${
                              isDarkCard
                                ? OPTION_DELTA_TEXT[idx]
                                : OPTION_DELTA_TEXT_LIGHT[idx]
                            }`}
                          >
                            +{burst.delta}
                          </span>
                        )}

                        <div className="w-full flex items-baseline justify-between gap-1">
                          <span
                            className={`font-mono text-[11px] font-bold tabular-nums leading-none ${
                              burst ? 'quiz-metric-pop' : ''
                            } ${mutedText}`}
                          >
                            {formatCompactScore(voteCount)}
                          </span>
                          <span
                            className={`font-mono text-sm font-black tabular-nums leading-none ${
                              burst ? 'quiz-metric-pop' : ''
                            } ${
                              isCorrect
                                ? isDarkCard
                                  ? 'text-emerald-300'
                                  : 'text-emerald-700'
                                : ''
                            }`}
                          >
                            {pct}%
                          </span>
                        </div>
                        <div
                          aria-hidden="true"
                          className={`h-2 w-full rounded-full overflow-hidden ${trackBg}`}
                        >
                          <div
                            className={`h-full rounded-full transition-[width] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                              isCorrect ? 'bg-emerald-400' : OPTION_BAR_COLORS[idx]
                            }`}
                            style={{ width: `${voteCount > 0 ? Math.max(8, pct) : 0}%` }}
                          />
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>

        {/* 3. Full-Width Top 3 Acertadores Right Below the Quiz */}
        <FullWidthScorersPodium
          entries={top3Scorers}
          pulses={scorerPulses}
          isDarkCard={isDarkCard}
          compact={isCameraSplitActive}
        />

        {/* 4. Two-Column Rankings Below Acertadores: Ranking Moedas | Ranking Curtidas */}
        <div
          data-testid="ranking-podium-grid"
          className={`grid grid-cols-2 ${isCameraSplitActive ? 'gap-1.5' : 'gap-2'} items-stretch shrink-0`}
        >
          <Top3RankingColumn
            testId="top3-gifters-card"
            ariaLabel="Ranking Moedas da live"
            title="Ranking Moedas"
            accent="amber"
            entries={top3Gifters}
            pulses={gifterPulses}
            isDarkCard={isDarkCard}
            compact={isCameraSplitActive}
          />
          <Top3RankingColumn
            testId="top3-likes-card"
            ariaLabel="Ranking Curtidas da live"
            title="Ranking Curtidas"
            accent="rose"
            entries={top3Likers}
            pulses={likerPulses}
            isDarkCard={isDarkCard}
            compact={isCameraSplitActive}
          />
        </div>

        {/* 5. Fixed Kinetic Activity Bar */}
        <footer
          data-testid="live-kinetic-activity-bar"
          aria-live="polite"
          className="w-full shrink-0"
        >
          {activeFooterAlert ? (
            <div
              key={activeFooterAlert.id}
              data-testid="live-footer-toast-active"
              data-alert-kind={activeFooterAlert.kind}
              className={`relative overflow-hidden w-full ${isCameraSplitActive ? 'h-7 px-2' : 'h-9 px-2.5'} rounded-xl border flex items-center justify-between gap-2 shadow-sm ${
                activeFooterAlert.kind === 'gift'
                  ? isDarkCard
                    ? 'bg-amber-500/20 border-amber-400/65 text-amber-50 quiz-toast-gift-in'
                    : 'bg-amber-50 border-amber-400 text-amber-950 quiz-toast-gift-in'
                  : activeFooterAlert.kind === 'follower'
                    ? isDarkCard
                      ? 'bg-sky-500/20 border-sky-400/60 text-sky-50 quiz-toast-follow-in'
                      : 'bg-sky-50 border-sky-400 text-sky-950 quiz-toast-follow-in'
                    : isDarkCard
                      ? 'bg-emerald-500/18 border-emerald-400/55 text-emerald-50 quiz-toast-follow-in'
                      : 'bg-emerald-50 border-emerald-400 text-emerald-950 quiz-toast-follow-in'
              }`}
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/20 to-transparent quiz-ambient-scan"
              />
              <div className="relative flex items-center gap-2 min-w-0">
                <div
                  aria-hidden="true"
                  className="flex items-end gap-[2px] h-3.5 shrink-0"
                >
                  <span className="w-[2.5px] h-full rounded-full bg-rose-500 origin-bottom quiz-eq-bar-1" />
                  <span className="w-[2.5px] h-full rounded-full bg-amber-400 origin-bottom quiz-eq-bar-2" />
                  <span className="w-[2.5px] h-full rounded-full bg-emerald-400 origin-bottom quiz-eq-bar-3" />
                  <span className="w-[2.5px] h-full rounded-full bg-sky-400 origin-bottom quiz-eq-bar-4" />
                  <span className="w-[2.5px] h-full rounded-full bg-rose-400 origin-bottom quiz-eq-bar-5" />
                </div>
                <BroadcastAvatar
                  avatarUrl={activeFooterAlert.avatarUrl}
                  nickname={activeFooterAlert.nickname}
                  uniqueId={activeFooterAlert.uniqueId}
                  sizeClass="w-5 h-5 text-[9px]"
                  isDarkCard={isDarkCard}
                />
                <p className="text-[11px] leading-none truncate">
                  <strong className="font-extrabold">{activeFooterAlert.nickname}</strong>{' '}
                  <span className="font-medium opacity-90">{activeFooterAlert.detail}</span>
                </p>
              </div>

              <div className="relative shrink-0 flex items-center">
                {activeFooterAlert.kind === 'gift' ? (
                  safeToastGiftImg ? (
                    <img
                      src={safeToastGiftImg}
                      alt="Presente"
                      referrerPolicy="no-referrer"
                      className="w-5 h-5 object-contain shrink-0"
                    />
                  ) : (
                    <Gift
                      className={`w-4 h-4 shrink-0 ${
                        isDarkCard ? 'text-amber-300' : 'text-amber-600'
                      }`}
                      aria-hidden="true"
                    />
                  )
                ) : activeFooterAlert.kind === 'follower' ? (
                  <UserPlus
                    className={`w-4 h-4 shrink-0 ${
                      isDarkCard ? 'text-sky-300' : 'text-sky-600'
                    }`}
                    aria-hidden="true"
                  />
                ) : (
                  <UserCheck
                    className={`w-4 h-4 shrink-0 ${
                      isDarkCard ? 'text-emerald-300' : 'text-emerald-600'
                    }`}
                    aria-hidden="true"
                  />
                )}
              </div>
            </div>
          ) : (
            <div
              data-testid="anti-idle-presence-strip"
              className={`relative overflow-hidden w-full ${isCameraSplitActive ? 'h-7 px-2' : 'h-9 px-2.5'} rounded-xl border flex items-center justify-between gap-2 ${
                isDarkCard
                  ? 'bg-[#101726]/95 border-rose-400/35 text-slate-100'
                  : 'bg-white/95 border-rose-200 text-slate-900'
              }`}
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-rose-400/20 to-transparent quiz-ambient-scan"
              />
              <div className="relative flex items-center gap-2 min-w-0">
                <div
                  aria-hidden="true"
                  className="flex items-end gap-[2px] h-3.5 shrink-0"
                >
                  <span className="w-[2.5px] h-full rounded-full bg-rose-500 origin-bottom quiz-eq-bar-1" />
                  <span className="w-[2.5px] h-full rounded-full bg-amber-400 origin-bottom quiz-eq-bar-2" />
                  <span className="w-[2.5px] h-full rounded-full bg-emerald-400 origin-bottom quiz-eq-bar-3" />
                  <span className="w-[2.5px] h-full rounded-full bg-sky-400 origin-bottom quiz-eq-bar-4" />
                  <span className="w-[2.5px] h-full rounded-full bg-rose-400 origin-bottom quiz-eq-bar-5" />
                </div>
                {(() => {
                  const callout = getAntiIdleCallout(Math.floor(idleElapsedSec / 6));
                  return (
                    <span
                      key={`callout-${Math.floor(idleElapsedSec / 6)}`}
                      data-testid="anti-idle-callout"
                      className="text-[10.5px] font-bold leading-tight truncate"
                    >
                      {callout.title} · <span className="font-medium opacity-85">{callout.cta}</span>
                    </span>
                  );
                })()}
              </div>
              <span
                data-testid="anti-idle-clock"
                className={`relative font-mono text-[10.5px] font-extrabold tabular-nums shrink-0 ${
                  isDarkCard ? 'text-rose-300' : 'text-rose-700'
                }`}
              >
                {formatUptimeClock(idleElapsedSec)}
              </span>
            </div>
          )}
        </footer>
      </div>

      {/* Site Footer Watermark */}
      <div className="relative z-20 w-full flex justify-center shrink-0 pt-0.5">
        <GameFooterWatermark
          tone={theme === 'light' ? 'light' : 'dark'}
          testId="quiz-site-watermark"
          livePixAddress={livePixDisplayAddress || null}
        />
      </div>
      </div>
      {/* BOTTOM SPLIT CAMERA */}
      {cameraPosition === 'bottom' && renderQuizCameraSplitPane(true)}

      <LivePixWidgetOverlay
        settings={livepixSettings}
        reloadNonce={livepixReloadNonce}
        screenAspect="9:16"
        compact={isCameraSplitActive}
      />
    </div>
  );
}
