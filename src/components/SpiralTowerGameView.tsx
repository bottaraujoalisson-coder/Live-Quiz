import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Award,
  Check,
  Coins,
  Copy,
  Flag,
  Flame,
  Gamepad2,
  Gift,
  Heart,
  Lock,
  Maximize2,
  Monitor,
  Music,
  Pause,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  Settings2,
  Share2,
  Smartphone,
  Trophy,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { LiveCameraController } from '../hooks/useLiveCamera';
import type { LiveControlButtonsSettings } from '../types/account';
import type { LivePixUserSettings } from '../types/livepix';
import { resolveGameCameraLayout } from '../utils/gameCameraPresets';
import { formatLivePixDisplayAddress } from '../utils/livepixHelpers';
import {
  buildGameLiveBroadcastUrl,
  copyLiveUrlToClipboard,
} from '../utils/liveCaptureHelpers';
import { GameStudioInfoCard } from './GameStudioInfoCard';
import { GameTabHeader } from './GameTabHeader';
import { GameTikTokLiveCaptureSection } from './GameTikTokLiveCaptureSection';
import { useLiveMirrorPublisher } from '../hooks/useLiveMirrorSync';
import { LiveCameraStage } from './LiveCameraStage';
import {
  LiveGameHeaderControls,
  hasEnabledLiveControlButtons,
} from './LiveGameHeaderControls';
import { LivePixWidgetOverlay } from './LivePixWidgetOverlay';
import { SpiralTowerCanvas3D } from './SpiralTowerCanvas3D';
import { TowerGiftPickerModal } from './TowerGiftPickerModal';
import { GameFooterWatermark } from './BrandMark';
import type { StudioGameLayoutSettings } from '../utils/gameLayoutHelpers';
import {
  StudioFixedFooterBar,
  StudioFixedHeaderBar,
  StudioFloatingCameraOverlay,
  StudioFreeElementSlot,
} from './game/StudioFreeElementSlot';
import { Button, Input } from './ui/primitives';
import {
  LIKE_SPEED_THRESHOLD,
  LIKE_STEP_DELTA,
  MAX_TOWER_GIFTS_PER_SIDE,
  SHARE_SPEED_THRESHOLD,
  SHARE_STEP_DELTA,
  computeInvisibleTouchpadMoveVector,
  computeTowerPowerBar,
  shouldEnableInvisibleMobileTouchpad,
  type GiftEffectRule,
} from '../game/spiralTowerEngine';
import { towerAudio } from '../game/spiralTowerAudio';
import {
  useSpiralTowerStore,
  type LiveInteractionCategory,
} from '../game/useSpiralTowerStore';
import {
  OFFICIAL_TIKTOK_GIFTS_FALLBACK,
  buildGiftImageProxyUrl,
  mergeGiftCatalogWithOfficialFallback,
  type GiftCatalogApiResponse,
  type NormalizedTikTokGift,
} from '../utils/giftCatalogHelpers';
import {
  evaluateHighestLoveComboRecord,
  sanitizeHighestLoveComboRecord,
} from '../utils/tiktokHelpers';
import type {
  AvailableGiftItem,
  CoinRankingEntry,
  HighestLoveComboRecord,
  LikeRankingEntry,
  LiveConnectionStatus,
  LiveEventItem,
  RankMovementDirection,
  RecentGiftRecord,
  SessionStats,
} from '../types/tiktok';

/**
 * Controlled integer input that keeps local string draft while typing so clearing/backspacing
 * never snaps back to "1" mid-edit, and commits clamped valid integers immediately & on blur.
 */
function NumericDraftInput({
  value,
  min,
  max,
  onCommit,
  ariaLabel,
  testId,
  className = '',
}: {
  value: number;
  min: number;
  max: number;
  onCommit: (nextValue: number) => void;
  ariaLabel: string;
  testId?: string;
  className?: string;
}) {
  const [draft, setDraft] = useState(String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(String(value));
    }
  }, [value, focused]);

  const commitDraft = (raw: string) => {
    const parsed = Number.parseInt(raw.replace(/[^\d]/g, ''), 10);
    const clamped = Number.isFinite(parsed)
      ? Math.max(min, Math.min(max, parsed))
      : value;
    setDraft(String(clamped));
    if (clamped !== value) {
      onCommit(clamped);
    }
  };

  return (
    <Input
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      value={draft}
      aria-label={ariaLabel}
      data-testid={testId}
      onFocus={(e) => {
        setFocused(true);
        e.currentTarget.select();
      }}
      onChange={(e) => {
        const digitsOnly = e.target.value.replace(/[^\d]/g, '').slice(0, 4);
        setDraft(digitsOnly);
        if (digitsOnly !== '') {
          const parsed = Number.parseInt(digitsOnly, 10);
          if (Number.isFinite(parsed) && parsed >= min && parsed <= max) {
            onCommit(parsed);
          }
        }
      }}
      onBlur={() => {
        setFocused(false);
        commitDraft(draft);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          commitDraft(draft);
          e.currentTarget.blur();
        }
      }}
      className={className}
    />
  );
}

const TowerGiftIconImage = memo(function TowerGiftIconImage({
  imageUrl,
  alt,
  className = 'w-7 h-7',
  fallbackTone = 'emerald',
}: {
  imageUrl?: string | null;
  alt: string;
  className?: string;
  fallbackTone?: 'emerald' | 'rose';
}) {
  const [stage, setStage] = useState<'direct' | 'proxy' | 'fallback'>('direct');
  const trimmedUrl = typeof imageUrl === 'string' ? imageUrl.trim() : '';
  const proxyUrl = useMemo(() => buildGiftImageProxyUrl(trimmedUrl), [trimmedUrl]);
  const directSafeUrl = useMemo(
    () => (trimmedUrl.startsWith('https://') ? trimmedUrl : null),
    [trimmedUrl],
  );

  useEffect(() => {
    setStage(directSafeUrl ? 'direct' : proxyUrl ? 'proxy' : 'fallback');
  }, [proxyUrl, directSafeUrl]);

  const activeSrc =
    stage === 'direct' && directSafeUrl
      ? directSafeUrl
      : stage === 'proxy' && proxyUrl
        ? proxyUrl
        : null;

  if (!activeSrc || stage === 'fallback') {
    return (
      <div
        aria-hidden="true"
        className={`${className} rounded-md flex items-center justify-center shrink-0 ${
          fallbackTone === 'emerald'
            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
            : 'bg-rose-500/20 text-rose-300 border border-rose-400/40'
        }`}
      >
        <Gift className="w-3.5 h-3.5" />
      </div>
    );
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      loading="eager"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => {
        if (stage === 'direct' && proxyUrl) {
          setStage('proxy');
        } else {
          setStage('fallback');
        }
      }}
      className={`${className} object-contain shrink-0 select-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)]`}
    />
  );
});

const TowerUserAvatar = memo(function TowerUserAvatar({
  avatarUrl,
  nickname,
  sizeClass = 'w-7 h-7',
  tone = 'sky',
  testId,
}: {
  avatarUrl?: string | null;
  nickname: string;
  sizeClass?: string;
  tone?: 'sky' | 'emerald' | 'rose' | 'amber';
  testId?: string;
}) {
  const [stage, setStage] = useState<'direct' | 'proxy' | 'fallback'>('direct');
  const trimmedUrl = typeof avatarUrl === 'string' ? avatarUrl.trim() : '';
  const proxyUrl = useMemo(
    () => (trimmedUrl ? buildGiftImageProxyUrl(trimmedUrl) : null),
    [trimmedUrl],
  );
  const directSafeUrl = useMemo(() => {
    if (!trimmedUrl) return null;
    if (
      trimmedUrl.startsWith('https://') ||
      trimmedUrl.startsWith('http://') ||
      trimmedUrl.startsWith('/') ||
      trimmedUrl.startsWith('data:image/')
    ) {
      return trimmedUrl;
    }
    return null;
  }, [trimmedUrl]);

  useEffect(() => {
    setStage(directSafeUrl ? 'direct' : proxyUrl ? 'proxy' : 'fallback');
  }, [proxyUrl, directSafeUrl]);

  const activeSrc =
    stage === 'direct' && directSafeUrl
      ? directSafeUrl
      : stage === 'proxy' && proxyUrl
        ? proxyUrl
        : null;

  const cleanInitial =
    nickname
      .replace(/^@+/, '')
      .trim()
      .charAt(0)
      .toUpperCase() || 'U';

  const borderTone =
    tone === 'emerald'
      ? 'border-emerald-400 bg-gradient-to-br from-emerald-500 to-teal-700 text-white'
      : tone === 'rose'
        ? 'border-rose-400 bg-gradient-to-br from-rose-500 to-pink-700 text-white'
        : tone === 'amber'
          ? 'border-amber-400 bg-gradient-to-br from-amber-500 to-orange-700 text-white'
          : 'border-sky-300 bg-gradient-to-br from-sky-500 to-blue-700 text-white';

  if (!activeSrc || stage === 'fallback') {
    return (
      <div
        data-testid={testId}
        data-avatar-mode="fallback"
        aria-label={`Foto de ${nickname}`}
        className={`${sizeClass} rounded-full border ${borderTone} flex items-center justify-center font-black text-[9.5px] uppercase shrink-0 shadow-sm select-none`}
      >
        {cleanInitial}
      </div>
    );
  }

  return (
    <img
      data-testid={testId}
      data-avatar-mode="photo"
      src={activeSrc}
      alt={`Foto de ${nickname}`}
      loading="eager"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => {
        if (stage === 'direct' && proxyUrl && proxyUrl !== directSafeUrl) {
          setStage('proxy');
        } else {
          setStage('fallback');
        }
      }}
      className={`${sizeClass} rounded-full border ${
        tone === 'emerald'
          ? 'border-emerald-400'
          : tone === 'rose'
            ? 'border-rose-400'
            : tone === 'amber'
              ? 'border-amber-400'
              : 'border-sky-300'
      } object-cover shrink-0 shadow-sm select-none bg-slate-800`}
    />
  );
});

interface SpiralTowerGameViewProps {
  authToken?: string | null;
  accountId?: string | null;
  status: LiveConnectionStatus;
  stats?: SessionStats;
  activeUsername: string;
  events: LiveEventItem[];
  recentGifts: RecentGiftRecord[];
  likeRankings?: LikeRankingEntry[];
  coinRankings?: CoinRankingEntry[];
  maxLoveCombo?: HighestLoveComboRecord | null;
  availableGifts?: AvailableGiftItem[];
  isFullscreen?: boolean;
  captureMode?: boolean;
  onEnterFullscreen?: () => void;
  onExitFullscreen?: () => void;
  onBackToGames?: () => void;
  subscribeLiveEvents?: (listener: (event: LiveEventItem) => void) => () => void;
  onOpenLiveConfig?: () => void;
  camera?: LiveCameraController;
  preferredAspect?: '16:9' | '9:16';
  onScreenAspectChange?: (aspect: '16:9' | '9:16') => void;
  livepixSettings?: LivePixUserSettings;
  livepixReloadNonce?: number;
  onReloadLivePixWidget?: () => void;
  liveControlButtons?: LiveControlButtonsSettings;
  studioGameLayout?: StudioGameLayoutSettings;
  towerAutoPlay?: boolean;
  onTowerAutoPlayChange?: (enabled: boolean) => void;
  isAdmin?: boolean;
  mirrorState?: Record<string, unknown> | null;
}

const MATCH_STATE_BADGES: Record<
  string,
  { label: string; bg: string; text: string; border: string }
> = {
  SUBINDO: {
    label: 'EM JOGO',
    bg: 'bg-emerald-950/90',
    text: 'text-emerald-300',
    border: 'border-emerald-700/70',
  },
  SALTANDO: {
    label: 'SALTANDO',
    bg: 'bg-sky-950/90',
    text: 'text-sky-300',
    border: 'border-sky-700/70',
  },
  CAINDO: {
    label: 'CAINDO',
    bg: 'bg-rose-950/90',
    text: 'text-rose-300',
    border: 'border-rose-700/70',
  },
  NO_TOPO: {
    label: 'NO TOPO (#2.000)',
    bg: 'bg-amber-950/90',
    text: 'text-amber-300',
    border: 'border-amber-600/80',
  },
  CONTAGEM_REGRESSIVA: {
    label: 'CONTAGEM REGRESSIVA',
    bg: 'bg-amber-900/95',
    text: 'text-amber-200',
    border: 'border-amber-500',
  },
  VITORIA: {
    label: 'VITÓRIA!',
    bg: 'bg-amber-500',
    text: 'text-slate-950',
    border: 'border-amber-300',
  },
  REINICIANDO: {
    label: 'REINICIANDO',
    bg: 'bg-slate-900/90',
    text: 'text-slate-300',
    border: 'border-slate-700',
  },
};

export function SpiralTowerGameView({
  authToken,
  accountId = null,
  status,
  stats,
  activeUsername,
  events,
  likeRankings = [],
  coinRankings = [],
  maxLoveCombo: externalMaxLoveCombo = null,
  availableGifts = [],
  isFullscreen = false,
  captureMode = false,
  onEnterFullscreen,
  onExitFullscreen,
  onBackToGames,
  subscribeLiveEvents,
  onOpenLiveConfig,
  camera,
  preferredAspect,
  onScreenAspectChange,
  livepixSettings,
  livepixReloadNonce = 0,
  liveControlButtons,
  studioGameLayout,
  towerAutoPlay,
  onTowerAutoPlayChange,
  isAdmin = false,
  mirrorState = null,
}: SpiralTowerGameViewProps) {
  const [copiedLiveLink, setCopiedLiveLink] = useState(false);
  const hasMirrorSync = Boolean(captureMode && mirrorState);
  const hasMirrorSyncRef = useRef<boolean>(hasMirrorSync);
  hasMirrorSyncRef.current = hasMirrorSync;

  // Studio -> TikTok LIVE real-time mirror publisher (excludes static 2,000-step geometry array)
  useLiveMirrorPublisher({
    gameId: 'tower',
    enabled: !captureMode,
    authToken,
    accountId,
    username: activeUsername,
    getState: () => {
      const s = useSpiralTowerStore.getState();
      return {
        sim: s.sim,
        matchState: s.matchState,
        character: s.character,
        visitedSteps: s.visitedSteps,
        currentStep: s.currentStep,
        totalSteps: s.totalSteps,
        progressPct: s.progressPct,
        climbSpeedStepsPerSec: s.climbSpeedStepsPerSec,
        victories: s.victories,
        roundNumber: s.roundNumber,
        roundHeroPower: s.roundHeroPower,
        roundVillainPower: s.roundVillainPower,
        heroRoundWins: s.heroRoundWins,
        villainRoundWins: s.villainRoundWins,
        lastRoundWinner: s.lastRoundWinner,
        countdownDisplaySec: s.countdownDisplaySec,
        countdownRemainingMs: s.countdownRemainingMs,
        autoPlayEnabled: s.autoPlayEnabled,
        victoryCelebrationDisplaySec: s.victoryCelebrationDisplaySec,
        victoryCelebrationRemainingMs: s.victoryCelebrationRemainingMs,
        followerShield: s.followerShield,
        speedModifier: s.speedModifier,
        maxLoveCombo: s.maxLoveCombo,
        lastBlockedVillain: s.lastBlockedVillain,
        activeEffects: s.activeEffects,
        giftQueue: s.giftQueue,
        lastBannerGift: s.lastBannerGift,
        recentProcessedGifts: s.recentProcessedGifts,
        liveInteractionSlots: s.liveInteractionSlots,
        giftRules: s.giftRules,
        isPaused: s.isPaused,
        cameraMode: s.cameraMode,
      };
    },
    subscribeTrigger: (notify) => useSpiralTowerStore.subscribe(notify),
    intervalMs: 220,
    httpThrottleMs: 140,
  });

  // Capture mode consumer: hydrate exact Studio 3D simulation & HUD state 100% live
  useEffect(() => {
    if (!captureMode) {
      useSpiralTowerStore.setState({ captureMirrored: false });
      return;
    }
    if (!mirrorState) return;
    const patch: Record<string, unknown> = {
      liveGateBlocked: false,
      captureMirrored: true,
      screenAspect: '9:16',
    };
    const keys = [
      'sim',
      'matchState',
      'character',
      'visitedSteps',
      'currentStep',
      'totalSteps',
      'progressPct',
      'climbSpeedStepsPerSec',
      'victories',
      'roundNumber',
      'roundHeroPower',
      'roundVillainPower',
      'heroRoundWins',
      'villainRoundWins',
      'lastRoundWinner',
      'countdownDisplaySec',
      'countdownRemainingMs',
      'autoPlayEnabled',
      'victoryCelebrationDisplaySec',
      'victoryCelebrationRemainingMs',
      'followerShield',
      'speedModifier',
      'maxLoveCombo',
      'lastBlockedVillain',
      'activeEffects',
      'giftQueue',
      'lastBannerGift',
      'recentProcessedGifts',
      'liveInteractionSlots',
      'giftRules',
      'isPaused',
      'cameraMode',
    ];
    for (const k of keys) {
      if (mirrorState[k] !== undefined) {
        patch[k] = mirrorState[k];
      }
    }
    useSpiralTowerStore.setState(patch);
  }, [captureMode, mirrorState]);

  const handleCopyTikTokLiveLink = useCallback(() => {
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://leveluplive.com.br';
    const url = buildGameLiveBroadcastUrl({
      origin,
      gameId: 'tower',
      tiktokUsername: activeUsername,
      accountId,
    });
    void copyLiveUrlToClipboard(url);
    setCopiedLiveLink(true);
    window.setTimeout(() => setCopiedLiveLink(false), 2400);
  }, [activeUsername, accountId]);

  // Granular Zustand selectors so React ONLY re-renders when visible HUD values actually change
  const validationValid = useSpiralTowerStore((s) => s.validation.valid);
  const matchState = useSpiralTowerStore((s) => s.matchState);
  const currentStep = useSpiralTowerStore((s) => s.currentStep);
  const totalSteps = useSpiralTowerStore((s) => s.totalSteps);
  const progressPct = useSpiralTowerStore((s) => s.progressPct);
  const victories = useSpiralTowerStore((s) => s.victories);
  const roundNumber = useSpiralTowerStore((s) => s.roundNumber);
  const roundHeroPower = useSpiralTowerStore((s) => s.roundHeroPower);
  const roundVillainPower = useSpiralTowerStore((s) => s.roundVillainPower);
  const heroRoundWins = useSpiralTowerStore((s) => s.heroRoundWins);
  const villainRoundWins = useSpiralTowerStore((s) => s.villainRoundWins);
  const countdownDisplaySec = useSpiralTowerStore((s) => s.countdownDisplaySec);
  const countdownRemainingMs = useSpiralTowerStore((s) => s.countdownRemainingMs);
  const victoryCelebrationDisplaySec = useSpiralTowerStore((s) => s.victoryCelebrationDisplaySec);
  const victoryCelebrationRemainingMs = useSpiralTowerStore((s) => s.victoryCelebrationRemainingMs);
  const autoPlayEnabled = useSpiralTowerStore((s) => s.autoPlayEnabled);
  const storeMaxLoveCombo = useSpiralTowerStore((s) => s.maxLoveCombo);
  const recentProcessedGifts = useSpiralTowerStore((s) => s.recentProcessedGifts);
  const liveInteractionSlots = useSpiralTowerStore((s) => s.liveInteractionSlots);
  const giftRules = useSpiralTowerStore((s) => s.giftRules);
  const isPaused = useSpiralTowerStore((s) => s.isPaused);
  const screenAspect = useSpiralTowerStore((s) => s.screenAspect);
  const controlDevice = useSpiralTowerStore((s) => s.controlDevice);

  const ingestTikTokGiftEvent = useSpiralTowerStore((s) => s.ingestTikTokGiftEvent);
  const ingestTikTokMemberEvent = useSpiralTowerStore((s) => s.ingestTikTokMemberEvent);
  const ingestTikTokFollowerEvent = useSpiralTowerStore((s) => s.ingestTikTokFollowerEvent);
  const ingestTikTokShareEvent = useSpiralTowerStore((s) => s.ingestTikTokShareEvent);
  const ingestTikTokLikeEvent = useSpiralTowerStore((s) => s.ingestTikTokLikeEvent);
  const restartMatch = useSpiralTowerStore((s) => s.restartMatch);
  const finishCurrentRound = useSpiralTowerStore((s) => s.finishCurrentRound);
  const resetRoundScoreboard = useSpiralTowerStore((s) => s.resetRoundScoreboard);
  const setPaused = useSpiralTowerStore((s) => s.setPaused);
  const setLiveGateBlocked = useSpiralTowerStore((s) => s.setLiveGateBlocked);
  const setAutoPlayEnabled = useSpiralTowerStore((s) => s.setAutoPlayEnabled);
  const setScreenAspect = useSpiralTowerStore((s) => s.setScreenAspect);
  const setControlDevice = useSpiralTowerStore((s) => s.setControlDevice);
  const setManualMoveVector = useSpiralTowerStore((s) => s.setManualMoveVector);
  const triggerManualJump = useSpiralTowerStore((s) => s.triggerManualJump);
  const updateGiftRule = useSpiralTowerStore((s) => s.updateGiftRule);
  const assignCatalogGiftToRule = useSpiralTowerStore((s) => s.assignCatalogGiftToRule);
  const hydrateGiftRuleIconsFromCatalog = useSpiralTowerStore(
    (s) => s.hydrateGiftRuleIconsFromCatalog,
  );
  const resetGiftRulesToDefault = useSpiralTowerStore((s) => s.resetGiftRulesToDefault);

  const [hasStartedLiveMatch, setHasStartedLiveMatch] = useState(() => Boolean(isAdmin));
  const [adminOpen, setAdminOpen] = useState(false);
  const [localFullscreen, setLocalFullscreen] = useState(false);
  const [soundMuted, setSoundMuted] = useState<boolean>(() => towerAudio.isMuted());
  const [bgmMuted, setBgmMuted] = useState<boolean>(() => towerAudio.isBgmMuted());
  const [pickerTargetRuleId, setPickerTargetRuleId] = useState<string | null>(null);
  const [pickerTargetSlotIndex, setPickerTargetSlotIndex] = useState<1 | 2>(1);
  const [catalogGifts, setCatalogGifts] = useState<NormalizedTikTokGift[]>(() =>
    mergeGiftCatalogWithOfficialFallback([]),
  );
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [expandedSlotIds, setExpandedSlotIds] = useState<
    Record<LiveInteractionCategory, string | null>
  >({
    follower: null,
    like: null,
    gift: null,
    share: null,
    member: null,
  });
  const lastSeenSlotIdsRef = useRef<Record<LiveInteractionCategory, string | null>>({
    follower: null,
    like: null,
    gift: null,
    share: null,
    member: null,
  });
  const slotTimersRef = useRef<Partial<Record<LiveInteractionCategory, number>>>({});
  // Record already-seen event IDs at mount so late initial snapshots never replay pre-existing gifts
  const preExistingEventIdsRef = useRef<Set<string>>(new Set(events.map((evt) => evt.id)));

  useEffect(() => {
    if (isAdmin || captureMode) {
      setHasStartedLiveMatch(true);
      setPaused(false);
      return;
    }
    if (status !== 'connected') {
      setHasStartedLiveMatch(false);
    }
  }, [status, isAdmin, captureMode, setPaused]);

  const liveGateBlocked =
    !captureMode && ((!isAdmin && status !== 'connected') || !hasStartedLiveMatch);

  useEffect(() => {
    if (captureMode) {
      setLiveGateBlocked(false);
      return;
    }
    setLiveGateBlocked(liveGateBlocked);
    return () => {
      setLiveGateBlocked(true);
    };
  }, [captureMode, liveGateBlocked, setLiveGateBlocked]);

  useEffect(() => {
    if (typeof towerAutoPlay === 'boolean') {
      setAutoPlayEnabled(towerAutoPlay);
    }
  }, [towerAutoPlay, setAutoPlayEnabled]);

  const handleSetAutoPlayMode = useCallback(
    (next: boolean) => {
      setAutoPlayEnabled(next);
      onTowerAutoPlayChange?.(next);
    },
    [setAutoPlayEnabled, onTowerAutoPlayChange],
  );

  const handleStartLiveMatch = () => {
    if (status !== 'connected' && !isAdmin) return;
    towerAudio.unlock();
    setHasStartedLiveMatch(true);
    setLiveGateBlocked(false);
    restartMatch();
    setPaused(false);
  };

  const handleTogglePauseLive = useCallback(() => {
    setPaused(!isPaused);
  }, [isPaused, setPaused]);

  const handleSkipCurrentAlert = useCallback(() => {
    const categories: LiveInteractionCategory[] = ['gift', 'follower', 'like', 'share', 'member'];
    setExpandedSlotIds((prev) => {
      const targetCat = categories.find((cat) => prev[cat] !== null);
      if (!targetCat) return prev;
      const timerId = slotTimersRef.current[targetCat];
      if (typeof timerId === 'number') {
        window.clearTimeout(timerId);
        delete slotTimersRef.current[targetCat];
      }
      return { ...prev, [targetCat]: null };
    });
  }, []);

  const livePixDisplayAddress =
    (livepixSettings?.enabled || livepixSettings?.goalEnabled) &&
    livepixSettings?.showPublicAddress !== false
      ? formatLivePixDisplayAddress(livepixSettings.publicUrl, {
          hideCurrencySymbol: Boolean(livepixSettings.hideCurrencySymbol),
        })
      : '';
  const showHeaderLiveControls = hasEnabledLiveControlButtons(liveControlButtons);

  const handleToggleSound = () => {
    towerAudio.unlock();
    const nextMuted = towerAudio.toggleMute();
    setSoundMuted(nextMuted);
    if (!nextMuted && !isPaused && !towerAudio.isBgmMuted()) {
      towerAudio.startBgm();
    }
  };

  const handleToggleBgm = () => {
    towerAudio.unlock();
    const nextBgmMuted = towerAudio.toggleBgmMute();
    setBgmMuted(nextBgmMuted);
    if (!nextBgmMuted && !isPaused && !towerAudio.isMuted()) {
      towerAudio.startBgm();
    }
  };

  // Play fun, catchy background soundtrack throughout the entire live match (pauses cleanly when gated/paused)
  useEffect(() => {
    if (isPaused || liveGateBlocked) {
      towerAudio.stopBgm();
      return;
    }
    towerAudio.startBgm();

    const unlockOnGesture = () => {
      towerAudio.unlock();
    };
    window.addEventListener('pointerdown', unlockOnGesture, { passive: true });
    window.addEventListener('keydown', unlockOnGesture, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockOnGesture);
      window.removeEventListener('keydown', unlockOnGesture);
      towerAudio.stopBgm();
    };
  }, [isPaused, liveGateBlocked]);

  const effectiveFullscreen = isFullscreen || localFullscreen;
  const showExitFullscreenButton =
    effectiveFullscreen && !captureMode && Boolean(onExitFullscreen || localFullscreen);
  const handleEnterFullscreen = () => {
    if (onEnterFullscreen) {
      onEnterFullscreen();
    } else {
      setLocalFullscreen(true);
    }
  };
  const handleExitFullscreen = () => {
    if (onExitFullscreen) {
      onExitFullscreen();
    } else {
      setLocalFullscreen(false);
    }
  };

  useEffect(() => {
    if (!localFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLocalFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [localFullscreen]);

  // Load real official TikTok LIVE gifts catalog from /api/gifts to populate icons & picker
  const loadGiftCatalog = useCallback(
    async (refresh = false) => {
      setCatalogLoading(true);
      setCatalogError(null);
      try {
        const params = new URLSearchParams();
        if (refresh) params.set('refresh', 'true');
        const cleanUser = activeUsername.replace(/^@+/, '').trim();
        if (cleanUser) params.set('username', cleanUser);
        const query = params.toString();
        const headers: Record<string, string> = { Accept: 'application/json' };
        if (authToken) {
          headers.Authorization = `Bearer ${authToken}`;
        }
        const resp = await fetch(query ? `/api/gifts?${query}` : '/api/gifts', {
          credentials: 'include',
          headers,
        });
        const data = (await resp.json()) as Partial<GiftCatalogApiResponse>;
        if (!resp.ok || !data.ok || !Array.isArray(data.gifts)) {
          const fallbackMerged = mergeGiftCatalogWithOfficialFallback(OFFICIAL_TIKTOK_GIFTS_FALLBACK);
          setCatalogGifts(fallbackMerged);
          hydrateGiftRuleIconsFromCatalog(fallbackMerged);
          return;
        }
        const merged = mergeGiftCatalogWithOfficialFallback(data.gifts);
        setCatalogGifts(merged);
        hydrateGiftRuleIconsFromCatalog(merged);
      } catch {
        const fallbackMerged = mergeGiftCatalogWithOfficialFallback(OFFICIAL_TIKTOK_GIFTS_FALLBACK);
        setCatalogGifts(fallbackMerged);
        hydrateGiftRuleIconsFromCatalog(fallbackMerged);
      } finally {
        setCatalogLoading(false);
      }
    },
    [activeUsername, authToken, hydrateGiftRuleIconsFromCatalog],
  );

  useEffect(() => {
    if (status === 'connected') {
      void loadGiftCatalog(false);
    } else {
      const fallbackMerged = mergeGiftCatalogWithOfficialFallback(OFFICIAL_TIKTOK_GIFTS_FALLBACK);
      setCatalogGifts(fallbackMerged);
      hydrateGiftRuleIconsFromCatalog(fallbackMerged);
    }
  }, [loadGiftCatalog, status, hydrateGiftRuleIconsFromCatalog]);

  // Also hydrate icons from roomMetadata.availableGifts if already synced via WebSocket
  useEffect(() => {
    if (availableGifts.length > 0) {
      const normalizedFromRoom: NormalizedTikTokGift[] = availableGifts.map((g) => ({
        id: g.id,
        name: g.name,
        diamond_count: g.diamondCount,
        imageUrl: g.imageUrl,
      }));
      const merged = mergeGiftCatalogWithOfficialFallback(normalizedFromRoom);
      setCatalogGifts(merged);
      hydrateGiftRuleIconsFromCatalog(merged);
    }
  }, [availableGifts, hydrateGiftRuleIconsFromCatalog]);

  // Invisible Floating Touchpad refs for Mobile control mode (zero 60Hz React re-renders & 100% invisible on live)
  const touchpadMoveZoneRef = useRef<HTMLDivElement | null>(null);
  const activeJoystickPointerIdRef = useRef<number | null>(null);
  const touchpadOriginRef = useRef<{ x: number; y: number } | null>(null);

  // Auto-detect mobile screen on first mount if narrow viewport
  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setControlDevice('mobile');
      setScreenAspect('9:16');
    }
  }, [setControlDevice, setScreenAspect]);

  const ingestLiveEventItem = useCallback(
    (evt: LiveEventItem) => {
      if (!evt || !evt.id) return;
      const seenIds = preExistingEventIdsRef.current;
      if (seenIds.has(evt.id)) return;
      seenIds.add(evt.id);

      if (seenIds.size > 3000) {
        const trimmed = Array.from(seenIds).slice(-1500);
        preExistingEventIdsRef.current = new Set(trimmed);
      }

      if (evt.type === 'gift' && evt.eventName === 'gift') {
        ingestTikTokGiftEvent({
          eventId: evt.id,
          senderUniqueId: evt.user?.uniqueId || evt.user?.nickname || 'espectador',
          senderNickname: evt.user?.nickname || evt.user?.uniqueId || 'Espectador',
          senderAvatarUrl: evt.user?.avatarUrl ?? null,
          giftId: evt.meta?.giftId,
          giftName: evt.meta?.giftName || 'Presente',
          giftImageUrl: evt.meta?.giftImageUrl ?? null,
          giftType: evt.meta?.giftType,
          groupId: evt.meta?.groupId,
          groupCount: evt.meta?.groupCount,
          repeatCount: Math.max(1, Number(evt.meta?.repeatCount) || 1),
          repeatEnd: evt.meta?.repeatEnd,
          diamondCount: Math.max(0, Number(evt.meta?.diamondCount) || 0),
          unitDiamonds: evt.meta?.unitDiamonds,
          serverDeltaCount: evt.meta?.deltaCount,
          serverDeltaDiamonds: evt.meta?.deltaDiamonds,
          timestamp: evt.timestamp,
        });
      } else if (
        evt.type === 'social' &&
        (evt.eventName === 'share' || evt.meta?.socialAction === 'share')
      ) {
        ingestTikTokShareEvent({
          eventId: evt.id,
          uniqueId: evt.user?.uniqueId || evt.user?.nickname || 'espectador',
          nickname: evt.user?.nickname || evt.user?.uniqueId || 'Espectador',
          avatarUrl: evt.user?.avatarUrl ?? null,
          timestamp: evt.timestamp,
        });
      } else if (
        evt.type === 'social' &&
        (evt.eventName === 'follow' || evt.meta?.socialAction === 'follow')
      ) {
        ingestTikTokFollowerEvent({
          eventId: evt.id,
          uniqueId: evt.user?.uniqueId || evt.user?.nickname || 'seguidor',
          nickname: evt.user?.nickname || evt.user?.uniqueId || 'Novo seguidor',
          avatarUrl: evt.user?.avatarUrl ?? null,
          timestamp: evt.timestamp,
        });
      } else if (evt.type === 'like') {
        const likeCount = Math.max(1, Number(evt.meta?.likeCount) || 1);
        ingestTikTokLikeEvent({
          eventId: evt.id,
          uniqueId: evt.user?.uniqueId || evt.user?.nickname || 'espectador',
          nickname: evt.user?.nickname || evt.user?.uniqueId || 'Espectador',
          avatarUrl: evt.user?.avatarUrl ?? null,
          likeCount,
          timestamp: evt.timestamp,
        });
      } else if (evt.type === 'member') {
        ingestTikTokMemberEvent({
          eventId: evt.id,
          uniqueId: evt.user?.uniqueId || evt.user?.nickname || 'espectador',
          nickname: evt.user?.nickname || evt.user?.uniqueId || 'Espectador',
          avatarUrl: evt.user?.avatarUrl ?? null,
          timestamp: evt.timestamp,
        });
      }
    },
    [
      ingestTikTokGiftEvent,
      ingestTikTokMemberEvent,
      ingestTikTokFollowerEvent,
      ingestTikTokShareEvent,
      ingestTikTokLikeEvent,
    ],
  );

  // Real-time stream subscription guarantees ZERO dropped events during high-throughput lives
  useEffect(() => {
    if (!subscribeLiveEvents) return;
    return subscribeLiveEvents((evt) => {
      if (hasMirrorSyncRef.current) return;
      ingestLiveEventItem(evt);
    });
  }, [subscribeLiveEvents, ingestLiveEventItem]);

  // Fallback snapshot sync for any batched events not yet processed
  useEffect(() => {
    if (hasMirrorSync) return;
    const seenIds = preExistingEventIdsRef.current;
    const unseenBatch: LiveEventItem[] = [];
    for (let i = 0; i < events.length; i++) {
      const evt = events[i];
      if (!evt || !evt.id || seenIds.has(evt.id)) continue;
      unseenBatch.push(evt);
    }
    if (unseenBatch.length === 0) return;

    unseenBatch.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
    for (const evt of unseenBatch) {
      ingestLiveEventItem(evt);
    }
  }, [events, hasMirrorSync, ingestLiveEventItem]);

  // Independent 3-second auto-expand rule for each dedicated center interaction slot
  // (Seguidores, Curtidas, Presentes, Compartilhamentos, Entrou na Live) — newest ALWAYS replaces immediately!
  useEffect(() => {
    const categories: LiveInteractionCategory[] = ['follower', 'like', 'gift', 'share', 'member'];
    for (const cat of categories) {
      const slotEntry = liveInteractionSlots[cat];
      if (!slotEntry) continue;
      const nextQueueId = slotEntry.item.queueId;
      if (lastSeenSlotIdsRef.current[cat] === nextQueueId) continue;

      lastSeenSlotIdsRef.current[cat] = nextQueueId;
      const prevTimer = slotTimersRef.current[cat];
      if (prevTimer) {
        window.clearTimeout(prevTimer);
      }

      setExpandedSlotIds((prev) =>
        prev[cat] === nextQueueId ? prev : { ...prev, [cat]: nextQueueId },
      );

      slotTimersRef.current[cat] = window.setTimeout(() => {
        setExpandedSlotIds((cur) => (cur[cat] === nextQueueId ? { ...cur, [cat]: null } : cur));
        delete slotTimersRef.current[cat];
      }, 3000);
    }
  }, [liveInteractionSlots]);

  useEffect(() => {
    const timersMap = slotTimersRef.current;
    return () => {
      for (const timerId of Object.values(timersMap)) {
        if (typeof timerId === 'number') {
          window.clearTimeout(timerId);
        }
      }
    };
  }, []);

  const lastSyncedPreferredAspectRef = useRef<'16:9' | '9:16' | undefined>(undefined);
  useEffect(() => {
    if (!preferredAspect || lastSyncedPreferredAspectRef.current === preferredAspect) return;
    lastSyncedPreferredAspectRef.current = preferredAspect;
    if (preferredAspect !== screenAspect) {
      setScreenAspect(preferredAspect);
    }
  }, [preferredAspect, screenAspect, setScreenAspect]);

  // Mirror game state to document.body.dataset for accessibility & automated verification
  useEffect(() => {
    document.body.dataset.towerState = matchState;
    document.body.dataset.towerStep = String(currentStep);
    document.body.dataset.towerVictories = String(victories);
    document.body.dataset.towerHeroWins = String(heroRoundWins);
    document.body.dataset.towerVillainWins = String(villainRoundWins);
    document.body.dataset.towerHeroPower = String(roundHeroPower);
    document.body.dataset.towerVillainPower = String(roundVillainPower);
    document.body.dataset.towerAspect = screenAspect;
    document.body.dataset.towerControl = controlDevice;
    document.body.dataset.towerFullscreen = effectiveFullscreen ? 'true' : 'false';
    document.body.dataset.towerAutoplay = autoPlayEnabled ? 'true' : 'false';
  }, [
    matchState,
    currentStep,
    victories,
    heroRoundWins,
    villainRoundWins,
    roundHeroPower,
    roundVillainPower,
    screenAspect,
    controlDevice,
    effectiveFullscreen,
    autoPlayEnabled,
  ]);

  const badge = MATCH_STATE_BADGES[matchState] ?? MATCH_STATE_BADGES.SUBINDO;

  const powerBar = useMemo(
    () => computeTowerPowerBar(roundHeroPower, roundVillainPower),
    [roundHeroPower, roundVillainPower],
  );

  // Combine external server maxLoveCombo and local store maxLoveCombo so highest record is always shown
  const effectiveMaxLoveCombo = useMemo(() => {
    const cleanExternal = sanitizeHighestLoveComboRecord(externalMaxLoveCombo);
    const cleanStore = sanitizeHighestLoveComboRecord(storeMaxLoveCombo);
    if (!cleanExternal) return cleanStore;
    if (!cleanStore) return cleanExternal;
    return evaluateHighestLoveComboRecord(cleanStore, {
      user: {
        uniqueId: cleanExternal.uniqueId,
        nickname: cleanExternal.nickname,
        avatarUrl: cleanExternal.avatarUrl,
      },
      giftName: cleanExternal.giftName,
      giftImageUrl: cleanExternal.giftImageUrl,
      comboCount: cleanExternal.comboCount,
      diamondCount: cleanExternal.diamondCount,
      timestamp: cleanExternal.updatedAt,
    }).record;
  }, [externalMaxLoveCombo, storeMaxLoveCombo]);

  // Build strictly REAL live Top 3 Likes & Top 3 Coins rankings with User Photos & Rank Movement Direction
  const displayLikeRankings = useMemo(() => {
    return likeRankings.slice(0, 3).map((entry, idx) => ({
      uniqueId: entry.uniqueId || entry.nickname || `like-${idx}`,
      rank: idx + 1,
      nickname: entry.nickname || entry.uniqueId,
      avatarUrl: entry.avatarUrl ?? null,
      count: entry.likeCount,
      rankDirection: entry.rankDirection,
      previousRank: entry.previousRank,
    }));
  }, [likeRankings]);

  const displayGiftRankings = useMemo(() => {
    const avatarByName = new Map<string, string>();
    for (const g of recentProcessedGifts) {
      if (g.senderAvatarUrl && !avatarByName.has(g.senderNickname)) {
        avatarByName.set(g.senderNickname, g.senderAvatarUrl);
      }
    }

    if (coinRankings.length > 0) {
      return [...coinRankings]
        .filter((entry) => entry.coins > 0)
        .sort((a, b) => b.coins - a.coins)
        .slice(0, 3)
        .map((entry, idx) => {
          const nickname = entry.nickname || entry.uniqueId;
          return {
            uniqueId: entry.uniqueId || nickname || `coin-${idx}`,
            rank: idx + 1,
            nickname,
            avatarUrl: entry.avatarUrl ?? avatarByName.get(nickname) ?? null,
            coins: entry.coins,
            rankDirection: entry.rankDirection,
            previousRank: entry.previousRank,
          };
        });
    }

    const totals = new Map<string, { coins: number; avatarUrl: string | null }>();
    for (const g of recentProcessedGifts) {
      if (
        g.effectType === 'novo_seguidor' ||
        g.effectType === 'compartilhar_live' ||
        g.effectType === 'curtir_live' ||
        g.effectType === 'entrar_live'
      ) {
        continue;
      }
      const valueCoins = g.diamondCount > 0 ? g.diamondCount : 0;
      if (valueCoins <= 0) continue;
      const cur = totals.get(g.senderNickname);
      totals.set(g.senderNickname, {
        coins: (cur?.coins ?? 0) + valueCoins,
        avatarUrl: cur?.avatarUrl || g.senderAvatarUrl || null,
      });
    }
    return Array.from(totals.entries())
      .sort((a, b) => b[1].coins - a[1].coins)
      .slice(0, 3)
      .map(([nickname, info], idx) => ({
        uniqueId: nickname || `coin-${idx}`,
        rank: idx + 1,
        nickname,
        avatarUrl: info.avatarUrl,
        coins: info.coins,
        rankDirection: 'same' as RankMovementDirection,
        previousRank: idx + 1,
      }));
  }, [coinRankings, recentProcessedGifts]);

  // Dedicated vertical interaction slots in exact requested order:
  // 1. Seguidores, 2. Curtidas, 3. Presentes, 4. Compartilhamentos, 5. Entrou na Live
  const dedicatedInteractionSlots = useMemo(
    () => [
      {
        category: 'follower' as LiveInteractionCategory,
        title: 'Seguidores',
        borderIdle: 'border-amber-400/55 text-amber-300',
        borderActive: 'border-amber-400/90 bg-slate-950/94 text-white',
        labelColor: 'text-amber-300',
        avatarTone: 'amber' as const,
      },
      {
        category: 'like' as LiveInteractionCategory,
        title: 'Curtidas',
        borderIdle: 'border-rose-400/55 text-rose-300',
        borderActive: 'border-rose-400/90 bg-slate-950/94 text-white',
        labelColor: 'text-rose-300',
        avatarTone: 'rose' as const,
      },
      {
        category: 'gift' as LiveInteractionCategory,
        title: 'Presentes',
        borderIdle: 'border-emerald-400/55 text-emerald-300',
        borderActive: 'border-emerald-400/90 bg-slate-950/94 text-white',
        labelColor: 'text-emerald-300',
        avatarTone: 'emerald' as const,
      },
      {
        category: 'share' as LiveInteractionCategory,
        title: 'Compartilhamentos',
        borderIdle: 'border-teal-400/55 text-teal-300',
        borderActive: 'border-teal-400/90 bg-slate-950/94 text-white',
        labelColor: 'text-teal-300',
        avatarTone: 'emerald' as const,
      },
      {
        category: 'member' as LiveInteractionCategory,
        title: 'Entrou na live',
        borderIdle: 'border-sky-400/55 text-sky-300',
        borderActive: 'border-sky-400/90 bg-slate-950/94 text-white',
        labelColor: 'text-sky-300',
        avatarTone: 'sky' as const,
      },
    ],
    [],
  );

  // Fixed 6 Villain slots (Descer) and 6 Hero slots (Subir) — always active
  const fixedHeroRules = useMemo(
    () => giftRules.filter((r) => r.polarity === 'positive').slice(0, MAX_TOWER_GIFTS_PER_SIDE),
    [giftRules],
  );
  const fixedVillainRules = useMemo(
    () => giftRules.filter((r) => r.polarity === 'negative').slice(0, MAX_TOWER_GIFTS_PER_SIDE),
    [giftRules],
  );

  const pickerTargetRule: GiftEffectRule | null = useMemo(
    () => giftRules.find((r) => r.id === pickerTargetRuleId) ?? null,
    [giftRules, pickerTargetRuleId],
  );

  // Invisible Floating-Origin Touchpad pointer handlers (zero React re-renders during drag)
  const updateTouchpadFromClientPoint = (clientX: number, clientY: number) => {
    const origin = touchpadOriginRef.current;
    if (!origin) return;
    const zoneRect = touchpadMoveZoneRef.current?.getBoundingClientRect();
    const minZoneDim = zoneRect ? Math.min(zoneRect.width, zoneRect.height) : 200;
    const maxRadiusPx = Math.max(36, Math.min(60, minZoneDim * 0.24));

    const result = computeInvisibleTouchpadMoveVector({
      originX: origin.x,
      originY: origin.y,
      clientX,
      clientY,
      maxRadiusPx,
      deadzonePx: 5,
    });
    touchpadOriginRef.current = { x: result.originX, y: result.originY };
    setManualMoveVector(result.moveX, result.moveZ);
  };

  const resetTouchpad = useCallback(() => {
    activeJoystickPointerIdRef.current = null;
    touchpadOriginRef.current = null;
    setManualMoveVector(0, 0);
  }, [setManualMoveVector]);

  const showInvisibleMobileTouchpad = shouldEnableInvisibleMobileTouchpad({
    controlDevice,
    autoPlayEnabled,
    liveGateBlocked,
    matchState,
  });

  useEffect(() => {
    if (!showInvisibleMobileTouchpad) {
      resetTouchpad();
    }
  }, [showInvisibleMobileTouchpad, resetTouchpad]);

  const handleRestartMatch = useCallback(() => {
    if (liveGateBlocked) return;
    towerAudio.unlock();
    resetTouchpad();
    restartMatch();
  }, [liveGateBlocked, resetTouchpad, restartMatch]);

  // Allow pressing Enter on the Victory Summary dialog to start the next match immediately
  useEffect(() => {
    if (matchState !== 'VITORIA' || liveGateBlocked) return;
    const onVictoryKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Enter') return;
      const el = document.activeElement;
      const tag = el ? el.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || tag === 'button') {
        return;
      }
      e.preventDefault();
      handleRestartMatch();
    };
    window.addEventListener('keydown', onVictoryKeyDown);
    return () => window.removeEventListener('keydown', onVictoryKeyDown);
  }, [matchState, liveGateBlocked, handleRestartMatch]);

  const isPortrait916 = screenAspect === '9:16';
  const cameraLayout = resolveGameCameraLayout('tower', Boolean(camera?.enabled));
  const isCameraSplitActive = cameraLayout.isSplitTop && !studioGameLayout?.enabled;
  const splitTopPct = cameraLayout.splitHeightPct;

  const renderInGameRankings = (compact: boolean, ultraCompact = false) => (
    <div
      data-testid="tower-ingame-rankings"
      className={`pointer-events-auto grid grid-cols-2 ${ultraCompact ? 'gap-1' : 'gap-1.5 sm:gap-2'} ${
        compact ? 'w-full' : 'w-[340px] xl:w-[380px]'
      }`}
    >
      {/* Ranking Moedas (Always displays 3 participants) */}
      <div
        data-testid="tower-ingame-gift-ranking"
        className={`bg-gradient-to-b from-slate-950/92 to-slate-900/90 border border-amber-400/35 rounded-xl text-white shadow-[0_0_16px_rgba(245,158,11,0.16)] min-w-0 ${
          ultraCompact ? 'px-1.5 py-0.5' : compact ? 'px-2 py-1' : 'px-2.5 py-1.5'
        }`}
      >
        <div className="flex items-center justify-between gap-1 pb-0.5 mb-0.5 border-b border-amber-400/25">
          <div className="flex items-center gap-1 min-w-0">
            <Coins className={`${ultraCompact ? 'w-3 h-3' : 'w-3.5 h-3.5'} text-amber-400 shrink-0`} aria-hidden="true" />
            <span className={`${ultraCompact ? 'text-[8.5px]' : 'text-[10px] sm:text-[11px]'} font-black uppercase tracking-wider text-amber-300 truncate`}>
              Ranking Moedas
            </span>
          </div>
          <span className="text-[8px] font-mono font-bold text-amber-400/80 uppercase shrink-0">TOP 3</span>
        </div>
        {displayGiftRankings.length === 0 ? (
          <p className={`${ultraCompact ? 'text-[8.5px]' : 'text-[10px] sm:text-[11px]'} text-slate-300 py-0.5 truncate`}>Aguardando moedas</p>
        ) : (
          <div className={ultraCompact || compact ? 'space-y-0.5' : 'space-y-1'}>
            {displayGiftRankings.slice(0, 3).map((row) => (
              <motion.div
                layout
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                key={`hud-gift-${row.uniqueId}`}
                data-testid={`tower-coin-rank-row-${row.rank}`}
                className={`flex items-center justify-between gap-1 rounded-md px-1 py-0.5 ${
                  row.rank === 1
                    ? 'bg-white/10 border border-white/15'
                    : 'border border-transparent'
                } ${ultraCompact ? 'text-[9px]' : 'text-[10px] sm:text-xs'} leading-tight min-w-0`}
              >
                <div className="flex items-center gap-1 min-w-0 flex-1">
                  <strong className="font-mono text-amber-400 shrink-0">{row.rank}.</strong>
                  <TowerUserAvatar
                    avatarUrl={row.avatarUrl}
                    nickname={row.nickname}
                    sizeClass={ultraCompact ? 'w-3.5 h-3.5' : compact ? 'w-4 h-4' : 'w-4.5 h-4.5'}
                    tone="amber"
                    testId={`tower-ranking-gift-avatar-${row.rank}`}
                  />
                  <span className="truncate text-slate-100 font-semibold">{row.nickname}</span>
                </div>
                <span className="font-mono font-bold tabular-nums text-amber-300 shrink-0">
                  {row.coins.toLocaleString('pt-BR')}
                </span>
              </motion.div>
            ))}
          </div>
        )}
      </div>

      {/* Ranking Curtidas (Always displays 3 participants) */}
      <div
        data-testid="tower-ingame-like-ranking"
        className={`bg-gradient-to-b from-slate-950/92 to-slate-900/90 border border-rose-400/35 rounded-xl text-white shadow-[0_0_16px_rgba(244,63,94,0.16)] min-w-0 ${
          ultraCompact ? 'px-1.5 py-0.5' : compact ? 'px-2 py-1' : 'px-2.5 py-1.5'
        }`}
      >
        <div className="flex items-center justify-between gap-1 pb-0.5 mb-0.5 border-b border-rose-400/25">
          <div className="flex items-center gap-1 min-w-0">
            <Heart className={`${ultraCompact ? 'w-3 h-3' : 'w-3.5 h-3.5'} text-rose-400 shrink-0`} aria-hidden="true" />
            <span className={`${ultraCompact ? 'text-[8.5px]' : 'text-[10px] sm:text-[11px]'} font-black uppercase tracking-wider text-rose-300 truncate`}>
              Ranking Curtidas
            </span>
          </div>
          <span className="text-[8px] font-mono font-bold text-rose-400/80 uppercase shrink-0">TOP 3</span>
        </div>
        {displayLikeRankings.length === 0 ? (
          <p className={`${ultraCompact ? 'text-[8.5px]' : 'text-[10px] sm:text-[11px]'} text-slate-300 py-0.5 truncate`}>Aguardando curtidas</p>
        ) : (
          <div className={ultraCompact || compact ? 'space-y-0.5' : 'space-y-1'}>
            {displayLikeRankings.slice(0, 3).map((row) => (
              <motion.div
                layout
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                key={`hud-like-${row.uniqueId}`}
                data-testid={`tower-like-rank-row-${row.rank}`}
                className={`flex items-center justify-between gap-1 rounded-md px-1 py-0.5 ${
                  row.rank === 1
                    ? 'bg-white/10 border border-white/15'
                    : 'border border-transparent'
                } ${ultraCompact ? 'text-[9px]' : 'text-[10px] sm:text-xs'} leading-tight min-w-0`}
              >
                <div className="flex items-center gap-1 min-w-0 flex-1">
                  <strong className="font-mono text-rose-400 shrink-0">{row.rank}.</strong>
                  <TowerUserAvatar
                    avatarUrl={row.avatarUrl}
                    nickname={row.nickname}
                    sizeClass={ultraCompact ? 'w-3.5 h-3.5' : compact ? 'w-4 h-4' : 'w-4.5 h-4.5'}
                    tone="rose"
                    testId={`tower-ranking-like-avatar-${row.rank}`}
                  />
                  <span className="truncate text-slate-100 font-semibold">{row.nickname}</span>
                </div>
                <span className="font-mono font-bold tabular-nums text-rose-300 shrink-0">
                  {row.count.toLocaleString('pt-BR')}
                </span>
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  const renderHighestLoveComboWidget = (compact: boolean) => (
    <motion.div
      layout
      data-testid="highest-love-combo-card"
      className={`pointer-events-auto relative overflow-hidden rounded-xl border bg-slate-950/92 border-amber-400/55 text-white shadow-[0_0_16px_rgba(245,158,11,0.2)] ${
        compact ? 'px-2 py-1' : 'px-3 py-1.5'
      }`}
    >
      <div className="flex items-center gap-1 border-b border-white/15 pb-0.5 mb-1">
        <Flame className={`${compact ? 'w-2.5 h-2.5' : 'w-3.5 h-3.5'} text-amber-400 shrink-0`} aria-hidden="true" />
        <span className={`${compact ? 'text-[8px]' : 'text-[9.5px]'} font-black uppercase tracking-wider text-amber-300 truncate`}>
          MAIOR COMBO
        </span>
      </div>

      {effectiveMaxLoveCombo ? (
        <div className="flex items-center justify-between gap-1.5 min-w-0">
          <div className="flex items-center gap-1 min-w-0 flex-1">
            <TowerUserAvatar
              avatarUrl={effectiveMaxLoveCombo.avatarUrl}
              nickname={effectiveMaxLoveCombo.nickname}
              sizeClass={compact ? 'w-4.5 h-4.5' : 'w-6 h-6'}
              tone="amber"
              testId="highest-love-combo-avatar"
            />
            <p
              data-testid="highest-love-combo-name"
              className={`${compact ? 'text-[9.5px]' : 'text-xs'} font-bold text-white truncate leading-tight`}
            >
              {effectiveMaxLoveCombo.nickname}
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <TowerGiftIconImage
              imageUrl={effectiveMaxLoveCombo.giftImageUrl}
              alt={effectiveMaxLoveCombo.giftName || 'Presente'}
              fallbackTone="emerald"
              className={compact ? 'w-4 h-4' : 'w-5 h-5'}
            />
            <span
              data-testid="highest-love-combo-count"
              className={`shrink-0 rounded-md bg-amber-400 ${
                compact ? 'px-1 py-0.5 text-[9.5px]' : 'px-1.5 py-0.5 text-xs'
              } font-mono font-black tabular-nums text-slate-950 shadow-sm`}
            >
              ×{(Number(effectiveMaxLoveCombo.comboCount) || 0).toLocaleString('pt-BR')}
            </span>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-1.5">
          <span
            data-testid="highest-love-combo-empty"
            className={`${compact ? 'text-[8.5px]' : 'text-[10px]'} font-semibold text-slate-300 truncate`}
          >
            Aguardando combo
          </span>
          <span className="font-mono text-[9.5px] font-black text-amber-300 shrink-0">×0</span>
        </div>
      )}
    </motion.div>
  );

  const renderRoundPowerBar = (compact: boolean, ultraCompact = false) => (
    <div
      data-testid="tower-round-power-bar"
      className={`pointer-events-auto bg-gradient-to-b from-slate-950/92 to-slate-900/90 border border-white/25 rounded-xl text-white shadow-[0_0_22px_rgba(15,23,42,0.85)] ${
        ultraCompact ? 'w-full px-1.5 py-1' : compact ? 'w-full px-2 py-1.5' : 'w-full max-w-[460px] mx-auto px-2.5 py-2'
      }`}
    >
      <div className="flex items-center gap-2">
        {/* Villain Round Score */}
        <div
          data-testid="tower-round-scoreboard-villain-wrap"
          title={`Placar do Vilão: ${villainRoundWins}`}
          className={`shrink-0 ${ultraCompact ? 'min-w-[28px] h-6 px-1.5' : 'min-w-[34px] sm:min-w-[38px] h-8 sm:h-9 px-2'} rounded-lg bg-rose-500/25 border border-rose-400/65 shadow-[0_0_12px_rgba(244,63,94,0.3)] flex items-center justify-center`}
        >
          <span
            data-testid="tower-scoreboard-villain"
            className={`font-mono ${ultraCompact ? 'text-xs' : 'text-sm sm:text-base'} font-black tabular-nums text-rose-100 leading-none`}
          >
            {villainRoundWins}
          </span>
        </div>

        {/* Center Labels + Tug-of-War Force Bar (no diamond icons, zero overlap at all widths) */}
        <div className="flex-1 min-w-0">
          <div
            className={`flex items-center justify-between gap-1 font-black uppercase tracking-wide mb-1.5 whitespace-nowrap ${
              compact ? 'text-[10px] sm:text-[11px]' : 'text-[9.5px] xl:text-xs'
            }`}
          >
            <span className="inline-flex items-center gap-0.5 text-rose-300 min-w-0 truncate">
              <ArrowDown className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-rose-400 stroke-[3] shrink-0" aria-hidden="true" />
              <span>VILÃO</span>
              <span
                data-testid="tower-villain-power-pct"
                className="font-mono tabular-nums text-rose-100"
              >
                {powerBar.villainPct}%
              </span>
              <span
                data-testid="tower-villain-power-val"
                className="font-mono tabular-nums text-rose-300/90 font-bold"
              >
                ({powerBar.villainPower.toLocaleString('pt-BR')})
              </span>
            </span>

            <span
              data-testid="tower-round-scoreboard"
              className="text-[9.5px] xl:text-[11px] font-extrabold uppercase tracking-wider text-amber-300 shrink-0 px-0.5"
            >
              Rodada {roundNumber}
            </span>

            <span className="inline-flex items-center gap-0.5 text-emerald-300 min-w-0 truncate">
              <span
                data-testid="tower-hero-power-val"
                className="font-mono tabular-nums text-emerald-300/90 font-bold"
              >
                ({powerBar.heroPower.toLocaleString('pt-BR')})
              </span>
              <span
                data-testid="tower-hero-power-pct"
                className="font-mono tabular-nums text-emerald-100"
              >
                {powerBar.heroPct}%
              </span>
              <span>HERÓI</span>
              <ArrowUp className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-400 stroke-[3] shrink-0" aria-hidden="true" />
            </span>
          </div>

          <div className="relative h-3.5 sm:h-4 w-full rounded-full overflow-hidden bg-slate-800 border border-white/25 flex shadow-inner">
            <div
              data-testid="tower-power-fill-villain"
              className="h-full bg-gradient-to-r from-rose-600 via-rose-500 to-rose-400 transition-all duration-300 shadow-[0_0_12px_rgba(244,63,94,0.5)]"
              style={{ width: `${powerBar.villainPct}%` }}
            />
            <div
              data-testid="tower-power-fill-hero"
              className="h-full bg-gradient-to-r from-emerald-400 via-emerald-500 to-emerald-600 transition-all duration-300 shadow-[0_0_12px_rgba(16,185,129,0.5)]"
              style={{ width: `${powerBar.heroPct}%` }}
            />
            <div
              aria-hidden="true"
              className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-0.5 bg-white/85 pointer-events-none"
            />
          </div>
        </div>

        {/* Hero Round Score anchored right at the start (right edge) of the Power Bar */}
        <div
          data-testid="tower-round-scoreboard-hero-wrap"
          title={`Placar do Herói: ${heroRoundWins}`}
          className={`shrink-0 ${ultraCompact ? 'min-w-[28px] h-6 px-1.5' : 'min-w-[34px] sm:min-w-[38px] h-8 sm:h-9 px-2'} rounded-lg bg-emerald-500/25 border border-emerald-400/65 shadow-[0_0_12px_rgba(16,185,129,0.3)] flex items-center justify-center`}
        >
          <span
            data-testid="tower-scoreboard-hero"
            className={`font-mono ${ultraCompact ? 'text-xs' : 'text-sm sm:text-base'} font-black tabular-nums text-emerald-100 leading-none`}
          >
            {heroRoundWins}
          </span>
        </div>
      </div>
    </div>
  );

  const stageOuterClass = captureMode
    ? 'relative w-full h-full bg-slate-950 overflow-hidden flex flex-col'
    : effectiveFullscreen
      ? isPortrait916
        ? 'relative w-full h-full max-w-[480px] bg-slate-950 overflow-hidden shadow-2xl mx-auto flex flex-col'
        : 'relative w-full h-full bg-slate-950 overflow-hidden flex flex-col'
    : `relative rounded-2xl border-2 border-slate-800 bg-slate-950 overflow-hidden shadow-2xl transition-all duration-200 flex flex-col ${
        isPortrait916
          ? isCameraSplitActive
            ? 'w-full max-w-[440px] h-[720px] sm:h-[800px] max-h-[86dvh] sm:max-h-[840px] mx-auto'
            : 'w-[min(100%,440px,calc(78dvh*9/16))] sm:w-[min(100%,440px,calc(820px*9/16))] aspect-[9/16] mx-auto'
          : isCameraSplitActive
            ? 'w-full h-[660px] sm:h-[720px] max-h-[84dvh]'
            : 'w-full aspect-video min-h-[420px] sm:min-h-[580px] max-h-[760px]'
      }`;

  const renderCameraSplitPane = (isBottom: boolean) => {
    if (!isCameraSplitActive || !camera) return null;
    return (
      <div
        key={isBottom ? 'live-camera-bottom-pane' : 'live-camera-top-pane'}
        data-testid="live-camera-top-pane"
        className={`relative w-full shrink-0 overflow-hidden bg-black shadow-[0_4px_24px_rgba(0,0,0,0.7)] ${
          isBottom ? 'border-t-2 border-amber-400/50' : 'border-b-2 border-amber-400/50'
        }`}
        style={{ height: `${splitTopPct}%` }}
      >
        <LiveCameraStage
          camera={camera}
          username={activeUsername}
          liveStatus={status}
          viewerCount={stats?.viewerCount ?? 0}
          compact={isPortrait916}
          onExitFullscreen={showExitFullscreenButton ? handleExitFullscreen : undefined}
          headerControls={
            showHeaderLiveControls ? (
              <LiveGameHeaderControls
                controls={liveControlButtons}
                isPaused={isPaused}
                onTogglePause={handleTogglePauseLive}
                onSkipAlert={handleSkipCurrentAlert}
                compact
              />
            ) : undefined
          }
        />
      </div>
    );
  };

  const viewportElement = (
    <div
      data-testid="tower-stage-frame"
      data-camera-active={isCameraSplitActive ? 'true' : 'false'}
      data-camera-position="top"
      className={stageOuterClass}
    >
      {/* TOP SPLIT CAMERA (Predefined Spiral Tower preset: 32%) */}
      {renderCameraSplitPane(false)}

      {/* GAME VIEWPORT: 3D Spiral Tower Game */}
      <div
        key="tower-viewport-shell"
        data-testid="tower-viewport-shell"
        data-aspect={screenAspect}
        data-fullscreen={effectiveFullscreen ? 'true' : 'false'}
        className="relative w-full flex-1 min-h-0 bg-slate-950 overflow-hidden"
      >
      {/* Isolated Sibling WebGL Canvas Mount */}
      <SpiralTowerCanvas3D />

      {/* Literally Invisible Bottom-Half Touchpad Controls (Left 50% = Walk Analog Pad, Right 50% = Jump Pad) — auto-disabled during VITORIA / REINICIANDO modals */}
      {showInvisibleMobileTouchpad && (
        <div
          data-testid="tower-mobile-controls-overlay"
          data-visibility="invisible"
          className="pointer-events-none absolute inset-x-0 top-1/2 bottom-0 z-30 grid grid-cols-2"
        >
          <div
            ref={touchpadMoveZoneRef}
            data-testid="tower-virtual-joystick"
            data-visibility="invisible"
            role="application"
            aria-label="Touchpad invisível para andar (metade inferior esquerda)"
            onPointerDown={(e) => {
              if (activeJoystickPointerIdRef.current !== null) return;
              activeJoystickPointerIdRef.current = e.pointerId;
              touchpadOriginRef.current = { x: e.clientX, y: e.clientY };
              towerAudio.unlock();
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // Ignore synthetic events without active pointerId
              }
            }}
            onPointerMove={(e) => {
              if (activeJoystickPointerIdRef.current !== e.pointerId) return;
              updateTouchpadFromClientPoint(e.clientX, e.clientY);
            }}
            onPointerUp={(e) => {
              if (
                activeJoystickPointerIdRef.current !== null &&
                activeJoystickPointerIdRef.current !== e.pointerId
              ) {
                return;
              }
              resetTouchpad();
            }}
            onPointerCancel={(e) => {
              if (
                activeJoystickPointerIdRef.current !== null &&
                activeJoystickPointerIdRef.current !== e.pointerId
              ) {
                return;
              }
              resetTouchpad();
            }}
            onLostPointerCapture={() => {
              resetTouchpad();
            }}
            className="pointer-events-auto w-full h-full bg-transparent border-0 outline-none select-none touch-none"
          />

          <button
            type="button"
            aria-label="Touchpad invisível para pular (metade inferior direita)"
            data-testid="tower-jump-button"
            data-visibility="invisible"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              towerAudio.unlock();
              triggerManualJump();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                towerAudio.unlock();
                triggerManualJump();
              }
            }}
            className="pointer-events-auto w-full h-full bg-transparent border-0 shadow-none outline-none focus:outline-none select-none touch-none cursor-default"
          />
        </div>
      )}

      {/* FULL-VIEWPORT VICTORY SUMMARY PODIUM MODAL (z-40 — always above HUD & touchpad, scrollable on compact/split screens) */}
      {matchState === 'VITORIA' && !liveGateBlocked && (
        <div
          data-testid="tower-victory-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Resumo da partida e vitória no topo"
          className="pointer-events-auto absolute inset-0 z-40 flex flex-col items-center overflow-y-auto overscroll-contain p-2.5 sm:p-4 gap-2 bg-slate-950/60 backdrop-blur-[2px]"
        >
          {showExitFullscreenButton && (
            <div className="w-full flex justify-start shrink-0">
              <button
                type="button"
                data-testid="tower-victory-exit-fullscreen-btn"
                onClick={handleExitFullscreen}
                className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-[34px] bg-slate-950/90 border border-white/20 rounded-xl px-3.5 py-2 lg:py-1.5 text-xs font-bold text-white hover:bg-slate-900 cursor-pointer active:scale-[0.98] touch-manipulation"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                Voltar
              </button>
            </div>
          )}

          <motion.div
            data-testid="tower-victory-banner"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className={`my-auto flex flex-col items-center text-center bg-slate-950/96 border-2 border-amber-400 rounded-2xl text-white shadow-2xl w-full ${
              isCameraSplitActive
                ? 'max-w-[310px] px-3 py-2.5'
                : 'max-w-[340px] sm:max-w-[388px] px-4 py-3.5'
            }`}
          >
            <div className={`flex items-center gap-2 ${isCameraSplitActive ? 'mb-1' : 'mb-1.5'}`}>
              <div
                className={`${
                  isCameraSplitActive ? 'w-7 h-7' : 'w-8 h-8'
                } rounded-xl bg-amber-400/20 border border-amber-400 flex items-center justify-center text-amber-300 shrink-0`}
              >
                <Award className={isCameraSplitActive ? 'w-4 h-4' : 'w-5 h-5'} aria-hidden="true" />
              </div>
              <div className="text-left">
                <span className="block text-[9px] font-black uppercase tracking-widest text-amber-300 leading-none">
                  RESUMO DA PARTIDA · RODADA {roundNumber}
                </span>
                <h2
                  className={`${
                    isCameraSplitActive ? 'text-lg' : 'text-xl sm:text-2xl'
                  } font-black tracking-tight text-amber-400 leading-tight`}
                >
                  VITÓRIA NO TOPO!
                </h2>
              </div>
            </div>

            {/* 1. PÓDIO DE QUEM VENCEU (HERÓI vs VILÃO) */}
            <div
              data-testid="tower-victory-winner-podium"
              data-winner={roundVillainPower > roundHeroPower ? 'villain' : 'hero'}
              className={`w-full rounded-xl border ${
                isCameraSplitActive ? 'px-2.5 py-1.5 my-1' : 'px-3 py-2 my-1.5'
              } ${
                roundVillainPower > roundHeroPower
                  ? 'bg-rose-950/80 border-rose-400/75'
                  : 'bg-emerald-950/80 border-emerald-400/75'
              }`}
            >
              <p className="text-[9px] font-black uppercase tracking-wider text-slate-300">
                PÓDIO DA DISPUTA (HERÓI vs VILÃO)
              </p>
              <p
                data-testid="tower-victory-winner-label"
                className={`${
                  isCameraSplitActive ? 'text-xs' : 'text-sm sm:text-base'
                } font-black uppercase tracking-wide mt-0.5 ${
                  roundVillainPower > roundHeroPower ? 'text-rose-300' : 'text-emerald-300'
                }`}
              >
                {roundVillainPower > roundHeroPower
                  ? '🏆 VILÃO VENCEU A DISPUTA DE FORÇA!'
                  : '🏆 HERÓI VENCEU A PARTIDA!'}
              </p>
              <div className="grid grid-cols-2 gap-1.5 mt-1.5 text-[10px]">
                <div className="bg-slate-950/75 border border-rose-500/40 rounded-lg px-2 py-1 flex items-center justify-between gap-1 whitespace-nowrap">
                  <span className="font-black text-rose-300">↓ VILÃO</span>
                  <span className="font-mono font-bold text-rose-100">
                    {roundVillainPower.toLocaleString('pt-BR')} pts · {villainRoundWins}v
                  </span>
                </div>
                <div className="bg-slate-950/75 border border-emerald-500/40 rounded-lg px-2 py-1 flex items-center justify-between gap-1 whitespace-nowrap">
                  <span className="font-black text-emerald-300">↑ HERÓI</span>
                  <span className="font-mono font-bold text-emerald-100">
                    {roundHeroPower.toLocaleString('pt-BR')} pts · {heroRoundWins}v
                  </span>
                </div>
              </div>
            </div>

            {/* 2. RANKING MOEDAS & RANKING CURTIDAS */}
            <div className="grid grid-cols-2 gap-2 w-full my-1">
              {/* Ranking Moedas */}
              <div
                data-testid="tower-victory-gift-podium"
                className="bg-slate-900/90 border border-amber-500/35 rounded-xl p-2 text-left"
              >
                <div className="flex items-center gap-1 pb-1 mb-1 border-b border-white/10">
                  <Coins className="w-3 h-3 text-amber-400 shrink-0" aria-hidden="true" />
                  <span className="text-[9px] font-black uppercase tracking-wider text-amber-300 truncate">
                    Ranking Moedas
                  </span>
                </div>
                {displayGiftRankings.length === 0 ? (
                  <p className="text-[9.5px] text-slate-400 py-1">Sem moedas</p>
                ) : (
                  <div className="space-y-1">
                    {displayGiftRankings.slice(0, 3).map((row) => (
                      <div
                        key={`victory-gift-${row.uniqueId}`}
                        className="flex items-center justify-between gap-1 text-[10px] leading-tight"
                      >
                        <div className="flex items-center gap-1 min-w-0 flex-1">
                          <strong className="font-mono text-amber-400 shrink-0">
                            {row.rank}º
                          </strong>
                          <TowerUserAvatar
                            avatarUrl={row.avatarUrl}
                            nickname={row.nickname}
                            sizeClass="w-3.5 h-3.5"
                            tone="amber"
                          />
                          <span className="truncate text-slate-100 font-semibold">
                            {row.nickname}
                          </span>
                        </div>
                        <span className="font-mono font-bold tabular-nums text-amber-300 shrink-0">
                          {row.coins.toLocaleString('pt-BR')}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Ranking Curtidas */}
              <div
                data-testid="tower-victory-like-podium"
                className="bg-slate-900/90 border border-rose-500/35 rounded-xl p-2 text-left"
              >
                <div className="flex items-center gap-1 pb-1 mb-1 border-b border-white/10">
                  <Heart className="w-3 h-3 text-rose-400 shrink-0" aria-hidden="true" />
                  <span className="text-[9px] font-black uppercase tracking-wider text-rose-300 truncate">
                    Ranking Curtidas
                  </span>
                </div>
                {displayLikeRankings.length === 0 ? (
                  <p className="text-[9.5px] text-slate-400 py-1">Sem curtidas</p>
                ) : (
                  <div className="space-y-1">
                    {displayLikeRankings.slice(0, 3).map((row) => (
                      <div
                        key={`victory-like-${row.uniqueId}`}
                        className="flex items-center justify-between gap-1 text-[10px] leading-tight"
                      >
                        <div className="flex items-center gap-1 min-w-0 flex-1">
                          <strong className="font-mono text-rose-400 shrink-0">
                            {row.rank}º
                          </strong>
                          <TowerUserAvatar
                            avatarUrl={row.avatarUrl}
                            nickname={row.nickname}
                            sizeClass="w-3.5 h-3.5"
                            tone="rose"
                          />
                          <span className="truncate text-slate-100 font-semibold">
                            {row.nickname}
                          </span>
                        </div>
                        <span className="font-mono font-bold tabular-nums text-rose-300 shrink-0">
                          {row.count.toLocaleString('pt-BR')}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* 3. DEGRAU CONQUISTADO & TOTAL DE VITÓRIAS */}
            <div className="grid grid-cols-2 gap-2 w-full my-1.5">
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-1.5">
                <p className="text-[8.5px] font-bold uppercase tracking-wider text-slate-400">
                  DEGRAU FINAL
                </p>
                <p className="text-sm font-bold font-mono tabular-nums text-white">
                  {totalSteps.toLocaleString('pt-BR')} / {totalSteps.toLocaleString('pt-BR')}
                </p>
              </div>
              <div className="bg-amber-950/60 border border-amber-500/40 rounded-xl p-1.5">
                <p className="text-[8.5px] font-bold uppercase tracking-wider text-amber-300">
                  TOTAL DE VITÓRIAS
                </p>
                <p
                  data-testid="tower-modal-victories"
                  className="text-sm font-bold font-mono tabular-nums text-amber-300"
                >
                  {victories}
                </p>
              </div>
            </div>

            {/* 4. CONDITIONAL NEXT MATCH FLOW: Automatic (10s countdown) vs Manual (user clicks to start) */}
            {autoPlayEnabled ? (
              <div
                data-testid="tower-victory-auto-restart-box"
                className="w-full bg-slate-900/90 border border-amber-400/35 rounded-xl px-3 py-1.5 mb-2"
              >
                <p
                  data-testid="tower-victory-auto-restart-countdown"
                  className="text-[11px] font-bold text-amber-200"
                >
                  Próxima partida automática em{' '}
                  <span className="font-mono font-black text-amber-400">
                    {victoryCelebrationDisplaySec}s
                  </span>
                </p>
                <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden mt-1">
                  <div
                    className="h-full bg-amber-400 transition-all duration-100"
                    style={{
                      width: `${Math.min(100, Math.max(0, (victoryCelebrationRemainingMs / 10000) * 100))}%`,
                    }}
                  />
                </div>
              </div>
            ) : (
              <div
                data-testid="tower-victory-manual-restart-box"
                className="w-full bg-slate-900/90 border border-slate-700 rounded-xl px-3 py-1.5 mb-2"
              >
                <p className="text-[10.5px] font-bold text-slate-200">
                  Modo Manual ativo · Inicie quando estiver pronto
                </p>
              </div>
            )}

            <Button
              type="button"
              variant="amber"
              size="md"
              data-start="true"
              data-testid="tower-play-again-btn"
              onClick={handleRestartMatch}
              className="w-full font-bold text-xs sm:text-sm cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              {autoPlayEnabled ? 'JOGAR NOVAMENTE AGORA' : 'INICIAR PRÓXIMA PARTIDA'}
            </Button>
          </motion.div>
        </div>
      )}

      {liveGateBlocked && (
        <div
          data-testid="tower-live-gate-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Verificação obrigatória de transmissão ao vivo"
          className="pointer-events-auto absolute inset-0 z-50 flex items-center justify-center p-4 bg-[#090C15]/80 backdrop-blur-md"
        >
          {showExitFullscreenButton && (
            <button
              type="button"
              data-testid="tower-gate-exit-fullscreen-btn"
              onClick={handleExitFullscreen}
              className="absolute top-3 left-3 inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 bg-slate-950/90 border border-white/20 rounded-xl px-3.5 py-2 sm:py-1.5 text-xs font-bold text-white hover:bg-slate-900 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Voltar
            </button>
          )}

          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#121726]/95 p-5 sm:p-6 shadow-2xl text-white space-y-4">
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                  status === 'connected'
                    ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-300'
                    : 'bg-rose-500/20 border-rose-400/40 text-rose-300'
                }`}
              >
                {status === 'connected' ? (
                  <Radio className="w-5 h-5 animate-pulse" aria-hidden="true" />
                ) : (
                  <Lock className="w-5 h-5" aria-hidden="true" />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wider text-rose-300">
                  Controle Obrigatório de Transmissão
                </p>
                <h3 className="font-display text-base sm:text-lg font-black text-white leading-snug mt-0.5">
                  {status === 'connected'
                    ? `Live ativa em @${activeUsername}`
                    : 'Aguardando transmissão ao vivo no TikTok'}
                </h3>
              </div>
            </div>

            <ol className="space-y-2 text-xs text-slate-300 rounded-xl border border-white/10 bg-[#090C15]/75 p-3">
              <li className="flex items-center justify-between gap-2">
                <span>1. Jogo Torre Espiral 3D aberto</span>
                <span className="font-mono font-bold text-emerald-400">OK</span>
              </li>
              <li className="flex items-center justify-between gap-2">
                <span>2. Conexão ativa com TikTok LIVE</span>
                <span
                  className={`font-mono font-bold ${
                    status === 'connected' ? 'text-emerald-400' : 'text-amber-300'
                  }`}
                >
                  {status === 'connected' ? 'AO VIVO' : 'OFFLINE'}
                </span>
              </li>
              <li className="flex items-center justify-between gap-2">
                <span>3. Iniciar partida ao vivo</span>
                <span className="font-mono font-bold text-slate-400">
                  {status === 'connected' ? 'LIBERADO' : 'BLOQUEADO'}
                </span>
              </li>
            </ol>

            <p className="text-xs text-slate-300 leading-relaxed">
              {status === 'connected'
                ? 'Transmissão confirmada. Clique no botão abaixo para liberar os controles e iniciar a partida sincronizada com sua live.'
                : 'O jogo só pode começar quando a transmissão no TikTok LIVE estiver conectada e ativa.'}
            </p>

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              {status === 'connected' ? (
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  data-testid="tower-start-live-match-btn"
                  onClick={handleStartLiveMatch}
                  className="w-full"
                >
                  <Play className="w-4 h-4" aria-hidden="true" />
                  Iniciar Partida ao Vivo
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  data-testid="tower-gate-focus-toolbar-btn"
                  onClick={() => {
                    if (effectiveFullscreen) {
                      handleExitFullscreen();
                    }
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                    const inputEl = document.getElementById('tiktok-username');
                    inputEl?.focus();
                  }}
                  className="w-full"
                >
                  <Radio className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                  Sincronizar e Conectar Live Nesta Aba
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Standardized Full-Viewport HUD Overlay — Controls & Footer Logo anchored at top/bottom 5% */}
      {studioGameLayout?.enabled ? (
        <div
          data-testid="tower-studio-free-hud"
          className="pointer-events-none absolute inset-0 z-20 overflow-hidden select-none"
        >
          {/* TOPO FIXO 5% — Botões de controle */}
          <StudioFixedHeaderBar testId="tower-fixed-header-5pct">
            <div className="flex items-center gap-1.5 min-w-0">
              {showExitFullscreenButton && (
                <button
                  type="button"
                  data-testid="tower-exit-fullscreen-btn"
                  aria-label="Voltar"
                  onClick={handleExitFullscreen}
                  className="pointer-events-auto shrink-0 inline-flex items-center gap-1.5 min-h-[38px] sm:min-h-[26px] bg-slate-950/88 border border-white/25 rounded-lg px-3 sm:px-2.5 text-xs sm:text-[11px] font-bold text-white cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Voltar</span>
                </button>
              )}
              {showHeaderLiveControls && (
                <LiveGameHeaderControls
                  controls={liveControlButtons}
                  isPaused={isPaused}
                  onTogglePause={handleTogglePauseLive}
                  onSkipAlert={handleSkipCurrentAlert}
                  compact
                />
              )}
            </div>
          </StudioFixedHeaderBar>

          {/* PLACAR LIVRE (5%–95%) */}
          <StudioFreeElementSlot layout={studioGameLayout} gameId="spiral" elementId="scoreboard">
            <div className="w-full h-full rounded-xl bg-slate-950/90 border border-sky-400/40 px-2.5 py-1.5 text-white flex flex-col justify-center gap-1">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-sky-300">
                <span>Degrau Atual</span>
                <span className="font-mono text-white">
                  {Math.round(currentStep).toLocaleString('pt-BR')} / {(2000).toLocaleString('pt-BR')}
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-900 border border-sky-400/30 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all duration-200"
                  style={{ width: `${Math.min(100, Math.max(2, (currentStep / 2000) * 100))}%` }}
                />
              </div>
            </div>
          </StudioFreeElementSlot>

          {/* RANKINGS LIVRE (5%–95%) */}
          <StudioFreeElementSlot layout={studioGameLayout} gameId="spiral" elementId="ranking">
            <div className="w-full h-full overflow-hidden">{renderInGameRankings(true, true)}</div>
          </StudioFreeElementSlot>

          {/* VITÓRIAS / COMBO LIVRE (5%–95%) */}
          <StudioFreeElementSlot layout={studioGameLayout} gameId="spiral" elementId="timer">
            <div className="w-full h-full grid grid-cols-2 gap-1.5">
              <div className="rounded-xl bg-slate-950/90 border border-amber-400/40 px-2 py-1 text-center flex flex-col justify-center">
                <span className="text-[9px] font-bold uppercase text-amber-300">Vitórias</span>
                <span className="font-mono text-base font-black text-white tabular-nums">{victories}</span>
              </div>
              <div className="rounded-xl bg-slate-950/90 border border-amber-400/40 px-2 py-1 text-center flex flex-col justify-center min-w-0">
                <span className="text-[9px] font-bold uppercase text-amber-300">Estado</span>
                <span className="text-[10px] font-black text-white truncate">{badge.label}</span>
              </div>
            </div>
          </StudioFreeElementSlot>

          {/* PRESENTES LIVRE (5%–95%) — Clique para trocar no jogo */}
          <StudioFreeElementSlot layout={studioGameLayout} gameId="spiral" elementId="gifts">
            <div className="w-full h-full grid grid-cols-2 gap-1.5 min-h-0">
              <div className="rounded-xl bg-rose-950/85 border border-rose-500/45 flex flex-col overflow-hidden">
                <div className="px-2 py-1 bg-rose-600/80 text-[9px] font-black uppercase text-center text-white">
                  VILÃO
                </div>
                <div className="flex-1 min-h-0 divide-y divide-rose-500/20 overflow-y-auto">
                  {fixedVillainRules.map((rule) => {
                    const displayGiftName = rule.selectedGiftName || rule.giftNameMatcher.split(',')[0]?.trim() || rule.label;
                    return (
                      <button
                        key={rule.id}
                        type="button"
                        data-testid={`villain-hud-gift-${rule.effectType}`}
                        onClick={() => {
                          setPickerTargetSlotIndex(1);
                          setPickerTargetRuleId(rule.id);
                        }}
                        title={`Vilão: ${displayGiftName} · Clique para trocar presente`}
                        className="w-full text-left flex items-center justify-between gap-1 px-1.5 py-1 hover:bg-rose-500/20 cursor-pointer"
                      >
                        <TowerGiftIconImage imageUrl={rule.selectedGiftImageUrl} alt={displayGiftName} fallbackTone="rose" className="w-4 h-4" />
                        <span className="font-mono text-[10px] font-black text-rose-100">-{Math.max(1, Math.round(rule.stepDelta))}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="rounded-xl bg-emerald-950/85 border border-emerald-500/45 flex flex-col overflow-hidden">
                <div className="px-2 py-1 bg-emerald-600/80 text-[9px] font-black uppercase text-center text-white">
                  HERÓI
                </div>
                <div className="flex-1 min-h-0 divide-y divide-emerald-500/20 overflow-y-auto">
                  {fixedHeroRules.map((rule) => {
                    const displayGiftName = rule.selectedGiftName || rule.giftNameMatcher.split(',')[0]?.trim() || rule.label;
                    return (
                      <button
                        key={rule.id}
                        type="button"
                        data-testid={`hero-hud-gift-${rule.effectType}`}
                        onClick={() => {
                          setPickerTargetSlotIndex(1);
                          setPickerTargetRuleId(rule.id);
                        }}
                        title={`Herói: ${displayGiftName} · Clique para trocar presente`}
                        className="w-full text-left flex items-center justify-between gap-1 px-1.5 py-1 hover:bg-emerald-500/20 cursor-pointer"
                      >
                        <TowerGiftIconImage imageUrl={rule.selectedGiftImageUrl} alt={displayGiftName} fallbackTone="emerald" className="w-4 h-4" />
                        <span className="font-mono text-[10px] font-black text-emerald-100">+{Math.max(1, Math.round(rule.stepDelta))}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </StudioFreeElementSlot>

          {/* CÂMERA FLUTUANTE LIVRE (5%–95%) */}
          <StudioFloatingCameraOverlay
            layout={studioGameLayout}
            gameId="spiral"
            camera={camera}
            username={activeUsername}
            liveStatus={status}
          />

          {/* RODAPÉ FIXO 5% — Logo oficial da marca */}
          <StudioFixedFooterBar
            testId="tower-footer-bar"
            watermarkTestId="tower-site-watermark"
            livePixAddress={livePixDisplayAddress || null}
            compact={isPortrait916}
          />
        </div>
      ) : (
      <div
        className={`pointer-events-none absolute inset-0 flex flex-col justify-between ${
          isCameraSplitActive
            ? 'px-1.5 pt-1 pb-1'
            : isPortrait916
              ? effectiveFullscreen
                ? 'px-1.5 pt-6 pb-1.5'
                : 'px-2 pt-3 pb-2'
              : effectiveFullscreen
                ? 'px-3 sm:px-5 pt-5 pb-2.5 md:pt-5 md:pb-3'
                : 'p-2.5 sm:p-3'
        }`}
      >
        {/* TOP HEADER REGION */}
        <div className={isCameraSplitActive || isPortrait916 ? 'space-y-1' : 'space-y-1.5'}>
          {isPortrait916 || isCameraSplitActive ? (
            <>
              {/* 9:16 Header Controls: Voltar (fullscreen) + Configured Live Control Buttons */}
              {!isCameraSplitActive && (showExitFullscreenButton || showHeaderLiveControls) && (
                <div className="flex flex-wrap items-center justify-start gap-1.5">
                  {showExitFullscreenButton && (
                    <button
                      type="button"
                      data-testid="tower-exit-fullscreen-btn"
                      aria-label="Voltar"
                      onClick={handleExitFullscreen}
                      className="pointer-events-auto shrink-0 inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[34px] bg-slate-950/88 border border-white/25 rounded-xl px-3 py-1.5 text-xs font-bold text-white shadow-lg opacity-95 sm:opacity-75 hover:opacity-95 focus-visible:opacity-95 transition-opacity cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Voltar</span>
                    </button>
                  )}
                  <LiveGameHeaderControls
                    controls={liveControlButtons}
                    isPaused={isPaused}
                    onTogglePause={handleTogglePauseLive}
                    onSkipAlert={handleSkipCurrentAlert}
                    compact
                  />
                </div>
              )}

              {/* Row 1: Vitórias + Step Card + Compact Maior Combo (never overlapping on 9:16) */}
              <div className="grid grid-cols-[auto_auto_minmax(0,1fr)] items-center gap-1">
                <div
                  className={`pointer-events-auto bg-slate-950/88 border border-amber-400/45 rounded-xl ${
                    isCameraSplitActive ? 'px-1.5 py-1' : 'px-2 py-1.5'
                  } text-white shadow-lg flex items-center gap-1 shrink-0`}
                >
                  <Trophy className="w-3 h-3 text-amber-400 shrink-0" aria-hidden="true" />
                  <div className="flex items-baseline gap-1">
                    <span className="text-[8.5px] font-black uppercase tracking-wider text-amber-300">
                      VITÓRIAS
                    </span>
                    <span
                      data-testid="tower-victories-count"
                      className={`${isCameraSplitActive ? 'text-xs' : 'text-xs sm:text-sm'} font-black font-mono tabular-nums text-white leading-none`}
                    >
                      {victories}
                    </span>
                  </div>
                </div>

                <div
                  data-testid="tower-progress-card"
                  title={`Degrau ${currentStep} de ${totalSteps.toLocaleString('pt-BR')}`}
                  aria-label={`Degrau ${currentStep} de ${totalSteps.toLocaleString('pt-BR')}`}
                  className={`pointer-events-auto bg-slate-950/88 border border-sky-400/45 rounded-xl ${
                    isCameraSplitActive ? 'px-2 py-1' : 'px-2 py-1.5'
                  } text-white shadow-[0_0_14px_rgba(56,189,248,0.22)] flex items-center justify-center shrink-0`}
                >
                  <p
                    data-testid="tower-current-step"
                    className={`${isCameraSplitActive ? 'text-xs' : 'text-sm sm:text-base'} font-black font-mono tabular-nums text-white leading-none whitespace-nowrap`}
                  >
                    {currentStep}
                    <span className={`${isCameraSplitActive ? 'text-[9.5px]' : 'text-[10.5px]'} font-bold text-slate-300`}>
                      /{totalSteps.toLocaleString('pt-BR')}
                    </span>
                  </p>
                </div>

                <div className="min-w-0">
                  {renderHighestLoveComboWidget(true)}
                </div>
              </div>

              {/* Row 2: Full-Width Power Bar */}
              {renderRoundPowerBar(true, isCameraSplitActive)}

              {/* Row 3: Symmetric Ranking Moedas & Ranking Curtidas (3 participants each) */}
              {renderInGameRankings(true, isCameraSplitActive)}
            </>
          ) : (
            <>
              {/* Mobile/Compact (< md) stacked header: Vitórias + Step Card + Maior Combo */}
              <div className="md:hidden space-y-1.5">
                {(showExitFullscreenButton || showHeaderLiveControls) && (
                  <div className="flex flex-wrap items-center justify-start gap-1.5">
                    {showExitFullscreenButton && (
                      <button
                        type="button"
                        data-testid="tower-exit-fullscreen-btn"
                        aria-label="Voltar"
                        onClick={handleExitFullscreen}
                        className="pointer-events-auto shrink-0 inline-flex items-center gap-1.5 min-h-[36px] sm:min-h-[34px] bg-slate-950/84 border border-white/25 rounded-xl px-3 py-1.5 text-xs font-bold text-white shadow-lg opacity-75 hover:opacity-95 focus-visible:opacity-95 transition-opacity cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Voltar</span>
                      </button>
                    )}
                    <LiveGameHeaderControls
                      controls={liveControlButtons}
                      isPaused={isPaused}
                      onTogglePause={handleTogglePauseLive}
                      onSkipAlert={handleSkipCurrentAlert}
                      compact
                    />
                  </div>
                )}

                <div className="grid grid-cols-[auto_auto_minmax(0,1fr)] items-center gap-1">
                  <div className="pointer-events-auto bg-slate-950/88 border border-amber-400/45 rounded-xl px-2 py-1.5 text-white shadow-lg flex items-center gap-1 shrink-0">
                    <Trophy className="w-3 h-3 text-amber-400 shrink-0" aria-hidden="true" />
                    <div className="flex items-baseline gap-1">
                      <span className="text-[8.5px] font-black uppercase tracking-wider text-amber-300">
                        VITÓRIAS
                      </span>
                      <span
                        data-testid="tower-victories-count"
                        className="text-xs sm:text-sm font-black font-mono tabular-nums text-white leading-none"
                      >
                        {victories}
                      </span>
                    </div>
                  </div>

                  <div
                    data-testid="tower-progress-card"
                    title={`Degrau ${currentStep} de ${totalSteps.toLocaleString('pt-BR')}`}
                    aria-label={`Degrau ${currentStep} de ${totalSteps.toLocaleString('pt-BR')}`}
                    className="pointer-events-auto bg-slate-950/88 border border-sky-400/45 rounded-xl px-2 py-1.5 text-white shadow-lg flex items-center justify-center shrink-0"
                  >
                    <p
                      data-testid="tower-current-step"
                      className="text-sm sm:text-base font-black font-mono tabular-nums text-white leading-none whitespace-nowrap"
                    >
                      {currentStep}
                      <span className="text-[10.5px] font-bold text-slate-300">
                        /{totalSteps.toLocaleString('pt-BR')}
                      </span>
                    </p>
                  </div>

                  <div className="min-w-0">
                    {renderHighestLoveComboWidget(true)}
                  </div>
                </div>

                {renderRoundPowerBar(true)}
                {renderInGameRankings(true)}
              </div>

              {/* Desktop (>= md) Standardized 3-Column Header */}
              <div className="hidden md:grid md:grid-cols-[minmax(250px,315px)_minmax(310px,1fr)_minmax(185px,220px)] items-start gap-2.5 xl:gap-3">
                {/* Left Column: Top-left translucent Voltar (when fullscreen) + Configured Live Controls + Rankings */}
                <div className="flex flex-col items-start gap-1.5">
                  {(showExitFullscreenButton || showHeaderLiveControls) && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {showExitFullscreenButton && (
                        <button
                          type="button"
                          data-testid="tower-exit-fullscreen-btn"
                          aria-label="Voltar"
                          onClick={handleExitFullscreen}
                          className="pointer-events-auto inline-flex items-center gap-1.5 bg-slate-950/84 border border-white/25 rounded-xl px-3 py-1.5 text-xs font-bold text-white shadow-lg opacity-75 hover:opacity-95 focus-visible:opacity-95 transition-opacity cursor-pointer"
                        >
                          <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>Voltar</span>
                        </button>
                      )}
                      <LiveGameHeaderControls
                        controls={liveControlButtons}
                        isPaused={isPaused}
                        onTogglePause={handleTogglePauseLive}
                        onSkipAlert={handleSkipCurrentAlert}
                      />
                    </div>
                  )}
                  {renderInGameRankings(false)}
                </div>

                {/* Center Column: Step Badge + Power Bar with Anchored Villain & Hero Scores */}
                <div className="flex flex-col items-center gap-1.5 min-w-0">
                  <div
                    data-testid="tower-progress-card"
                    title={`Degrau ${currentStep} de ${totalSteps.toLocaleString('pt-BR')}`}
                    aria-label={`Degrau ${currentStep} de ${totalSteps.toLocaleString('pt-BR')}`}
                    className="pointer-events-auto bg-slate-950/88 border border-sky-400/50 rounded-xl px-4 py-1.5 text-white shadow-[0_0_16px_rgba(56,189,248,0.25)] flex items-center justify-center"
                  >
                    <p
                      data-testid="tower-current-step"
                      className="text-lg xl:text-xl font-black font-mono tabular-nums text-white leading-none whitespace-nowrap"
                    >
                      {currentStep}
                      <span className="text-xs xl:text-sm font-bold text-slate-300">
                        /{totalSteps.toLocaleString('pt-BR')}
                      </span>
                    </p>
                  </div>

                  {renderRoundPowerBar(false)}
                </div>

                {/* Right Column: Uniform Vitórias Card + Fixed Maior Combo de Amor Card */}
                <div className="flex flex-col items-end gap-1.5 justify-self-end w-full max-w-[235px]">
                  <div className="pointer-events-auto w-full flex items-center justify-between gap-2.5 bg-slate-950/88 border border-amber-400/45 rounded-xl px-3 py-1.5 text-white shadow-[0_0_16px_rgba(245,158,11,0.2)]">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-lg bg-amber-500/20 border border-amber-400/45 flex items-center justify-center text-amber-400 shrink-0">
                        <Trophy className="w-4 h-4" aria-hidden="true" />
                      </div>
                      <p className="text-[10px] font-black uppercase tracking-wider text-amber-300 leading-none">
                        VITÓRIAS
                      </p>
                    </div>
                    <p
                      data-testid="tower-victories-count"
                      className="text-lg xl:text-xl font-black font-mono tabular-nums text-white leading-tight"
                    >
                      {victories}
                    </p>
                  </div>

                  <div className="w-full">
                    {renderHighestLoveComboWidget(false)}
                  </div>
                </div>
              </div>
            </>
          )}

          <span data-testid="tower-match-state" className="sr-only">
            {badge.label}
          </span>
          <span data-testid="tower-validation-badge" className="sr-only">
            {validationValid ? `${totalSteps.toLocaleString('pt-BR')} Plataformas` : 'Erro'}
          </span>
          <span data-testid="tower-progress-pct" className="sr-only">
            {progressPct}%
          </span>
        </div>

          {/* MIDDLE REGION: LEFT (↓ VILÃO: 100 Curtidas -10 casas + 6 presentes), CENTER (Simultaneous Battle Clash + Dedicated 3s Auto-Expanding Interaction Icons), RIGHT (↑ HERÓI: 5× Compartilhar +10 casas + 6 presentes) */}
          <div className="relative flex-1 flex items-start justify-between gap-1 pt-0.5 my-0.5 min-h-0">
            {/* LEFT SIDE PANEL: ↓ VILÃO */}
            <aside
              data-testid="tower-villain-gifts-panel"
              aria-label="Ações e presentes do Vilão para descer plataformas"
              className={`pointer-events-auto shrink-0 flex flex-col bg-slate-950/78 backdrop-blur-xs border border-rose-500/40 rounded-xl text-white shadow-[0_0_16px_rgba(244,63,94,0.14)] ${
                isCameraSplitActive
                  ? 'w-[114px] sm:w-[122px] p-1 gap-0.5'
                  : isPortrait916
                    ? 'w-[126px] sm:w-[138px] p-1 gap-1'
                    : 'w-[168px] p-1.5 gap-1'
              }`}
            >
              <div className="flex items-center justify-center gap-0.5 pb-0.5 border-b border-rose-500/35">
                <ArrowDown
                  data-testid="villain-down-arrow"
                  className={`${isCameraSplitActive || isPortrait916 ? 'w-2.5 h-2.5' : 'w-3 h-3 sm:w-3.5 sm:h-3.5'} text-rose-400 stroke-[3] shrink-0`}
                  aria-hidden="true"
                />
                <span className={`${isCameraSplitActive ? 'text-[8.5px]' : isPortrait916 ? 'text-[9.5px]' : 'text-[11px]'} font-black uppercase tracking-wider text-rose-300 leading-none`}>
                  VILÃO
                </span>
              </div>

              <div className="flex flex-col gap-1">
                {/* Compact Informative Social Row: Curtidas */}
                <div
                  data-testid="villain-hud-social-like"
                  title={`Vilão: ${LIKE_SPEED_THRESHOLD} curtidas individuais por perfil, volta ${LIKE_STEP_DELTA} casas`}
                  aria-label={`Vilão: ${LIKE_SPEED_THRESHOLD} curtidas por perfil volta ${LIKE_STEP_DELTA} casas`}
                  className="flex flex-col gap-0.5 px-1.5 py-1 bg-rose-950/75 border border-rose-400/55 rounded-lg"
                >
                  <div className="flex items-center justify-center gap-1 min-w-0">
                    <Heart
                      className={`${isCameraSplitActive || isPortrait916 ? 'w-3 h-3' : 'w-3.5 h-3.5'} text-rose-300 fill-rose-400/35 shrink-0`}
                      aria-hidden="true"
                    />
                    <span className={`font-extrabold text-white leading-none ${isCameraSplitActive ? 'text-[7.5px]' : isPortrait916 ? 'text-[8.5px]' : 'text-[10.5px]'} whitespace-nowrap`}>
                      {LIKE_SPEED_THRESHOLD} Curtidas
                    </span>
                  </div>
                  <div className="flex items-center justify-center border-t border-rose-400/25 pt-0.5">
                    <span
                      data-testid="villain-hud-steps-like"
                      className={`font-mono font-black tabular-nums text-rose-100 leading-none ${isCameraSplitActive ? 'text-[8px]' : isPortrait916 ? 'text-[9px]' : 'text-[10.5px]'} whitespace-nowrap`}
                    >
                      -{LIKE_STEP_DELTA} casas
                    </span>
                  </div>
                </div>

                <div className="flex flex-col rounded-lg bg-rose-950/60 border border-rose-500/35 divide-y divide-rose-500/20 overflow-hidden">
                  {fixedVillainRules.map((rule) => {
                    const displayGiftName =
                      rule.selectedGiftName ||
                      rule.giftNameMatcher.split(',')[0]?.trim() ||
                      rule.label;
                    const stepsNum = Math.max(1, Math.round(rule.stepDelta));
                    const stepsText = `-${stepsNum.toLocaleString('pt-BR')}`;
                    const qtyPrefix = rule.requiredQuantity > 1 ? `${rule.requiredQuantity}× ` : '';
                    return (
                      <button
                        key={rule.id}
                        type="button"
                        data-testid={`villain-hud-gift-${rule.effectType}`}
                        onClick={() => {
                          if (captureMode) return;
                          setPickerTargetSlotIndex(1);
                          setPickerTargetRuleId(rule.id);
                        }}
                        title={`Vilão: ${qtyPrefix}${displayGiftName} (${stepsText} plataformas)${!captureMode ? ' · Clique para trocar presente' : ''}`}
                        aria-label={`Vilão: ${qtyPrefix}${displayGiftName} desce ${stepsNum.toLocaleString('pt-BR')} plataformas`}
                        className={`w-full text-left flex items-center justify-between gap-1 transition-colors ${
                          !captureMode ? 'cursor-pointer hover:bg-rose-500/25' : 'cursor-default'
                        } ${
                          isCameraSplitActive
                            ? 'px-1.5 py-[2px]'
                            : isPortrait916
                              ? 'px-1.5 py-[3px]'
                              : 'px-2 py-1'
                        }`}
                      >
                        <div className="flex items-center gap-1 shrink-0">
                          <TowerGiftIconImage
                            imageUrl={rule.selectedGiftImageUrl}
                            alt={displayGiftName}
                            fallbackTone="rose"
                            className={isCameraSplitActive ? 'w-4 h-4' : isPortrait916 ? 'w-5 h-5' : 'w-5.5 h-5.5'}
                          />
                          {rule.requiredQuantity > 1 && (
                            <span
                              data-testid={`villain-hud-qty-${rule.effectType}`}
                              className={`font-mono font-black leading-none text-rose-200 ${
                                isCameraSplitActive || isPortrait916 ? 'text-[7.5px]' : 'text-[9px]'
                              }`}
                            >
                              {rule.requiredQuantity}×
                            </span>
                          )}
                        </div>
                        <span
                          data-testid={`villain-hud-steps-${rule.effectType}`}
                          className={`font-mono font-black tabular-nums text-rose-100 leading-none whitespace-nowrap ${
                            isCameraSplitActive
                              ? 'text-[9px]'
                              : isPortrait916
                                ? 'text-[10.5px]'
                                : 'text-xs sm:text-[13px]'
                          }`}
                        >
                          {stepsText}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </aside>

            {/* CENTER LIVE INTERACTION RAIL */}
            <div
              data-testid="tower-live-interaction-rail"
              aria-label="Interações ao vivo da transmissão"
              className="pointer-events-none flex-1 min-w-0 self-stretch flex flex-col items-center justify-start pt-0.5 gap-1.5 px-0.5"
            >
              {dedicatedInteractionSlots
                .filter((slotMeta) => {
                  const slotEntry = liveInteractionSlots[slotMeta.category];
                  return (
                    Boolean(slotEntry) && expandedSlotIds[slotMeta.category] === slotEntry!.item.queueId
                  );
                })
                .map((slotMeta) => {
                  const slotEntry = liveInteractionSlots[slotMeta.category]!;
                  const item = slotEntry.item;
                  const activeBorderClass =
                    slotMeta.category === 'gift'
                      ? item.polarity === 'negative'
                        ? 'border-rose-400/90 bg-slate-950/94 text-white'
                        : item.polarity === 'positive'
                          ? 'border-emerald-400/90 bg-slate-950/94 text-white'
                          : 'border-amber-400/90 bg-slate-950/94 text-white'
                      : slotMeta.borderActive;
                  const activeLabelColor =
                    slotMeta.category === 'gift'
                      ? item.polarity === 'negative'
                        ? 'text-rose-300'
                        : item.polarity === 'positive'
                          ? 'text-emerald-300'
                          : 'text-amber-300'
                      : slotMeta.labelColor;
                  const showRepeatBadge = slotMeta.category === 'gift' && item.repeatCount > 1;

                  const renderSlotSymbol = (sizeClass: string) => {
                    switch (slotMeta.category) {
                      case 'follower':
                        return <UserPlus className={sizeClass} aria-hidden="true" />;
                      case 'like':
                        return <Heart className={sizeClass} aria-hidden="true" />;
                      case 'gift':
                        return <Gift className={sizeClass} aria-hidden="true" />;
                      case 'share':
                        return <Share2 className={sizeClass} aria-hidden="true" />;
                      case 'member':
                        return <Users className={sizeClass} aria-hidden="true" />;
                    }
                  };

                  return (
                    <motion.div
                      key={slotMeta.category}
                      layout
                      initial={{ opacity: 0, scale: 0.92 }}
                      animate={{ opacity: 1, scale: 1 }}
                      data-testid={`tower-interaction-slot-${slotMeta.category}`}
                      data-expanded="true"
                      title={slotMeta.title}
                      transition={{ duration: 0.18, ease: 'easeOut' }}
                      className={`pointer-events-auto rounded-xl border shadow-lg backdrop-blur-sm overflow-hidden w-full max-w-[148px] sm:max-w-[260px] ${
                        isPortrait916 ? 'px-1.5 py-1' : 'px-2.5 py-1.5'
                      } ${activeBorderClass}`}
                    >
                      {isPortrait916 ? (
                        <div className="flex flex-col gap-0.5 min-w-0">
                          <div className="flex items-center gap-1 min-w-0">
                            <TowerUserAvatar
                              avatarUrl={item.senderAvatarUrl}
                              nickname={item.senderNickname}
                              sizeClass="w-4 h-4"
                              tone={
                                slotMeta.category === 'gift'
                                  ? item.polarity === 'negative'
                                    ? 'rose'
                                    : item.polarity === 'positive'
                                      ? 'emerald'
                                      : 'amber'
                                  : slotMeta.avatarTone
                              }
                            />
                            <span className="text-[9.5px] font-bold text-white truncate leading-tight">
                              {item.senderNickname}
                              {showRepeatBadge ? ` ×${item.repeatCount}` : ''}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 min-w-0">
                            {slotMeta.category === 'gift' && item.giftImageUrl ? (
                              <TowerGiftIconImage
                                imageUrl={item.giftImageUrl}
                                alt={item.giftName}
                                fallbackTone={item.polarity === 'negative' ? 'rose' : 'emerald'}
                                className="w-5 h-5"
                              />
                            ) : (
                              <span className={`shrink-0 ${activeLabelColor}`}>
                                {renderSlotSymbol('w-3 h-3')}
                              </span>
                            )}
                            <span
                              className={`text-[8.5px] font-black leading-tight break-words min-w-0 ${activeLabelColor}`}
                            >
                              {item.effectLabel}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 min-w-0">
                          <TowerUserAvatar
                            avatarUrl={item.senderAvatarUrl}
                            nickname={item.senderNickname}
                            sizeClass="w-7 h-7"
                            tone={
                              slotMeta.category === 'gift'
                                ? item.polarity === 'negative'
                                  ? 'rose'
                                  : item.polarity === 'positive'
                                    ? 'emerald'
                                    : 'amber'
                                : slotMeta.avatarTone
                            }
                          />
                          {slotMeta.category === 'gift' && item.giftImageUrl ? (
                            <TowerGiftIconImage
                              imageUrl={item.giftImageUrl}
                              alt={item.giftName}
                              fallbackTone={item.polarity === 'negative' ? 'rose' : 'emerald'}
                              className="w-8 h-8"
                            />
                          ) : (
                            <span className={`shrink-0 ${activeLabelColor}`}>
                              {renderSlotSymbol('w-4 h-4')}
                            </span>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-white truncate leading-tight">
                              {item.senderNickname}
                              {showRepeatBadge ? ` · ×${item.repeatCount}` : ''}
                            </p>
                            <p className={`text-[11px] font-black leading-tight break-words ${activeLabelColor}`}>
                              {item.effectLabel}
                            </p>
                          </div>
                        </div>
                      )}
                    </motion.div>
                  );
                })}
            </div>

            {/* SUMMIT 10-SECOND COUNTDOWN OVERLAY (NO_TOPO / CONTAGEM_REGRESSIVA) */}
            {(matchState === 'NO_TOPO' || matchState === 'CONTAGEM_REGRESSIVA') && (
              <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-col items-center justify-start px-2">
                <motion.div
                  data-testid="tower-summit-countdown"
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="pointer-events-auto flex flex-col items-center text-center bg-slate-950/95 border-2 border-amber-400 rounded-2xl px-5 py-3 text-white shadow-2xl max-w-xs"
                >
                  <span className="text-[10px] font-bold uppercase tracking-widest text-amber-300">
                    PLATAFORMA FINAL · DEGRAU {totalSteps.toLocaleString('pt-BR')}
                  </span>
                  <p className="text-[11px] text-slate-300 mt-0.5">
                    Permaneça no topo durante a contagem para vencer!
                  </p>
                  <div
                    data-testid="tower-countdown-number"
                    className="my-1 text-4xl sm:text-5xl font-black font-mono tabular-nums text-amber-400 leading-none"
                  >
                    {countdownDisplaySec}
                  </div>
                  <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden mt-1">
                    <div
                      className="h-full bg-amber-400 transition-all duration-100"
                      style={{
                        width: `${Math.min(100, Math.max(0, (countdownRemainingMs / 10000) * 100))}%`,
                      }}
                    />
                  </div>
                </motion.div>
              </div>
            )}

            {/* RIGHT SIDE PANEL: ↑ HERÓI */}
            <aside
              data-testid="tower-hero-gifts-panel"
              aria-label="Ações e presentes do Herói para subir plataformas"
              className={`pointer-events-auto shrink-0 flex flex-col bg-slate-950/78 backdrop-blur-xs border border-emerald-500/40 rounded-xl text-white shadow-[0_0_16px_rgba(16,185,129,0.14)] ${
                isCameraSplitActive
                  ? 'w-[114px] sm:w-[122px] p-1 gap-0.5'
                  : isPortrait916
                    ? 'w-[126px] sm:w-[138px] p-1 gap-1'
                    : 'w-[168px] p-1.5 gap-1'
              }`}
            >
              <div className="flex items-center justify-center gap-0.5 pb-0.5 border-b border-emerald-500/35">
                <ArrowUp
                  data-testid="hero-up-arrow"
                  className={`${isCameraSplitActive || isPortrait916 ? 'w-2.5 h-2.5' : 'w-3 h-3 sm:w-3.5 sm:h-3.5'} text-emerald-400 stroke-[3] shrink-0`}
                  aria-hidden="true"
                />
                <span className={`${isCameraSplitActive ? 'text-[8.5px]' : isPortrait916 ? 'text-[9.5px]' : 'text-[11px]'} font-black uppercase tracking-wider text-emerald-300 leading-none`}>
                  HERÓI
                </span>
              </div>

              <div className="flex flex-col gap-1">
                {/* Compact Informative Social Row: Compartilhamentos */}
                <div
                  data-testid="hero-hud-social-share"
                  title={`Herói: ${SHARE_SPEED_THRESHOLD} compartilhamentos da live por perfil, avança ${SHARE_STEP_DELTA} casas`}
                  aria-label={`Herói: ${SHARE_SPEED_THRESHOLD} compartilhamentos por perfil avança ${SHARE_STEP_DELTA} casas`}
                  className="flex flex-col gap-0.5 px-1 py-1 bg-emerald-950/75 border border-emerald-400/55 rounded-lg"
                >
                  <div className="flex items-center justify-center gap-1 min-w-0">
                    <Share2
                      className={`${isCameraSplitActive || isPortrait916 ? 'w-3 h-3' : 'w-3.5 h-3.5'} text-emerald-300 shrink-0`}
                      aria-hidden="true"
                    />
                    <span className={`font-extrabold text-white leading-none ${isCameraSplitActive ? 'text-[7px]' : isPortrait916 ? 'text-[8px] sm:text-[8.5px]' : 'text-[10px]'} whitespace-nowrap`}>
                      {SHARE_SPEED_THRESHOLD} Compartilhamentos
                    </span>
                  </div>
                  <div className="flex items-center justify-center border-t border-emerald-400/25 pt-0.5">
                    <span
                      data-testid="hero-hud-steps-share"
                      className={`font-mono font-black tabular-nums text-emerald-100 leading-none ${isCameraSplitActive ? 'text-[8px]' : isPortrait916 ? 'text-[9px]' : 'text-[10.5px]'} whitespace-nowrap`}
                    >
                      +{SHARE_STEP_DELTA} casas
                    </span>
                  </div>
                </div>

                <div className="flex flex-col rounded-lg bg-emerald-950/60 border border-emerald-500/35 divide-y divide-emerald-500/20 overflow-hidden">
                  {fixedHeroRules.map((rule) => {
                    const displayGiftName =
                      rule.selectedGiftName ||
                      rule.giftNameMatcher.split(',')[0]?.trim() ||
                      rule.label;
                    const stepsNum = Math.max(1, Math.round(rule.stepDelta));
                    const stepsText = `+${stepsNum.toLocaleString('pt-BR')}`;
                    const qtyPrefix = rule.requiredQuantity > 1 ? `${rule.requiredQuantity}× ` : '';
                    return (
                      <button
                        key={rule.id}
                        type="button"
                        data-testid={`hero-hud-gift-${rule.effectType}`}
                        onClick={() => {
                          if (captureMode) return;
                          setPickerTargetSlotIndex(1);
                          setPickerTargetRuleId(rule.id);
                        }}
                        title={`Herói: ${qtyPrefix}${displayGiftName} (${stepsText} plataformas)${!captureMode ? ' · Clique para trocar presente' : ''}`}
                        aria-label={`Herói: ${qtyPrefix}${displayGiftName} sobe ${stepsNum.toLocaleString('pt-BR')} plataformas`}
                        className={`w-full text-left flex items-center justify-between gap-1 transition-colors ${
                          !captureMode ? 'cursor-pointer hover:bg-emerald-500/25' : 'cursor-default'
                        } ${
                          isCameraSplitActive
                            ? 'px-1.5 py-[2px]'
                            : isPortrait916
                              ? 'px-1.5 py-[3px]'
                              : 'px-2 py-1'
                        }`}
                      >
                        <div className="flex items-center gap-1 shrink-0">
                          <TowerGiftIconImage
                            imageUrl={rule.selectedGiftImageUrl}
                            alt={displayGiftName}
                            fallbackTone="emerald"
                            className={isCameraSplitActive ? 'w-4 h-4' : isPortrait916 ? 'w-5 h-5' : 'w-5.5 h-5.5'}
                          />
                          {rule.requiredQuantity > 1 && (
                            <span
                              data-testid={`hero-hud-qty-${rule.effectType}`}
                              className={`font-mono font-black leading-none text-emerald-200 ${
                                isCameraSplitActive || isPortrait916 ? 'text-[7.5px]' : 'text-[9px]'
                              }`}
                            >
                              {rule.requiredQuantity}×
                            </span>
                          )}
                        </div>
                        <span
                          data-testid={`hero-hud-steps-${rule.effectType}`}
                          className={`font-mono font-black tabular-nums text-emerald-100 leading-none whitespace-nowrap ${
                            isCameraSplitActive
                              ? 'text-[9px]'
                              : isPortrait916
                                ? 'text-[10.5px]'
                                : 'text-xs sm:text-[13px]'
                          }`}
                        >
                          {stepsText}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </aside>
          </div>

          {/* BOTTOM REGION: Persistent Footer Logo Watermark (5% fixed height) */}
          <div
            data-testid="tower-footer-region"
            className="pointer-events-none relative z-30 w-full flex flex-col justify-end pt-1"
          >
            {/* Official Footer Bar — Anchors the leveluplive.com.br logo watermark lower in the footer */}
            <footer
              data-testid="tower-footer-bar"
              className={`pointer-events-none relative z-30 w-full flex items-center justify-center ${
                isCameraSplitActive
                  ? 'pb-0.5'
                  : isPortrait916
                    ? effectiveFullscreen
                      ? 'pb-2.5'
                      : 'pb-1'
                    : 'pb-1'
              }`}
            >
              <GameFooterWatermark
                tone="dark"
                testId="tower-site-watermark"
                livePixAddress={livePixDisplayAddress || null}
              />
            </footer>
          </div>
        </div>
      )}
      </div>
      <LivePixWidgetOverlay
        settings={livepixSettings}
        reloadNonce={livepixReloadNonce}
        studioGameLayout={studioGameLayout}
        gameId="spiral"
        screenAspect={screenAspect}
        compact={isPortrait916 || isCameraSplitActive}
      />
    </div>
  );

  return (
    <section
      aria-label={effectiveFullscreen ? 'Torre Espiral em Tela Cheia' : 'Torre Espiral'}
      data-testid={effectiveFullscreen ? 'tower-fullscreen-container' : 'tower-game-section'}
      className={
        captureMode
          ? 'relative w-full h-full flex items-center justify-center bg-slate-950 overflow-hidden'
          : effectiveFullscreen
            ? 'fixed inset-0 z-50 w-full h-[100dvh] pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)] flex items-center justify-center bg-slate-950 overflow-hidden'
            : 'space-y-3'
      }
    >
      {/* Standardized Game Header & Controls (hidden in Fullscreen) */}
      {!effectiveFullscreen && (
        <GameTabHeader
          headerTestId="tower-game-header"
          title="Torre Espiral"
          subtitle="Ajude o herói a escalar até o topo com a força da sua live."
          status={status}
          activeUsername={activeUsername}
          onBackToGames={onBackToGames}
          backButtonTestId="tower-back-to-games-btn"
          statusTestId="tower-live-sync-status"
          onCopyTikTokLiveLink={handleCopyTikTokLiveLink}
          copiedLiveLink={copiedLiveLink}
          copyLinkTestId="tower-copy-tiktok-live-link-btn"
          onEnterFullscreen={handleEnterFullscreen}
          fullscreenTestId="tower-fullscreen-btn"
          camera={camera}
          cameraPresetSpec={cameraLayout.preset.shortSpec}
          cameraToggleTestId="tower-camera-toggle-btn"
          controls={
            <>
              <div className="inline-flex items-center rounded-xl bg-[#090C15] p-0.5 border border-white/10">
                <button
                  type="button"
                  data-testid="tower-aspect-16-9"
                  onClick={() => {
                    setScreenAspect('16:9');
                    onScreenAspectChange?.('16:9');
                  }}
                  className={`inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                    screenAspect === '16:9'
                      ? 'bg-rose-600 text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  16:9
                </button>
                <button
                  type="button"
                  data-testid="tower-aspect-9-16"
                  onClick={() => {
                    setScreenAspect('9:16');
                    onScreenAspectChange?.('9:16');
                  }}
                  className={`inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                    screenAspect === '9:16'
                      ? 'bg-rose-600 text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  9:16
                </button>
              </div>

              <div className="inline-flex items-center rounded-xl bg-[#090C15] p-0.5 border border-white/10">
                <button
                  type="button"
                  data-testid="tower-control-desktop"
                  onClick={() => setControlDevice('desktop')}
                  className={`inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                    controlDevice === 'desktop'
                      ? 'bg-slate-700 text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  PC
                </button>
                <button
                  type="button"
                  data-testid="tower-control-mobile"
                  onClick={() => setControlDevice('mobile')}
                  className={`inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                    controlDevice === 'mobile'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Gamepad2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  Celular
                </button>
              </div>

              <Button
                type="button"
                variant={isPaused ? 'emerald' : 'outline'}
                size="sm"
                disabled={liveGateBlocked}
                onClick={() => setPaused(!isPaused)}
                data-testid="tower-pause-btn"
                className="min-h-[44px] sm:min-h-[34px]"
              >
                {isPaused ? (
                  <>
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    Continuar
                  </>
                ) : (
                  <>
                    <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                    Pausar
                  </>
                )}
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={liveGateBlocked}
                onClick={handleRestartMatch}
                data-testid="tower-restart-btn"
                className="min-h-[44px] sm:min-h-[34px]"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Reiniciar
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={liveGateBlocked}
                onClick={() => finishCurrentRound()}
                data-testid="tower-finish-round-btn"
                className="min-h-[44px] sm:min-h-[34px]"
              >
                <Flag className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                Encerrar Rodada
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={liveGateBlocked}
                onClick={resetRoundScoreboard}
                data-testid="tower-reset-scoreboard-btn"
                className="min-h-[44px] sm:min-h-[34px]"
              >
                Zerar Placar
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleToggleSound}
                data-testid="tower-audio-toggle-btn"
                aria-label={soundMuted ? 'Ativar som do jogo' : 'Silenciar som do jogo'}
                className="min-h-[44px] min-w-[44px] sm:min-h-[34px] sm:min-w-[34px]"
              >
                {soundMuted ? (
                  <VolumeX className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                )}
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleToggleBgm}
                data-testid="tower-bgm-toggle-btn"
                aria-label={bgmMuted ? 'Ativar música de fundo' : 'Silenciar música de fundo'}
                className="min-h-[44px] min-w-[44px] sm:min-h-[34px] sm:min-w-[34px]"
              >
                <Music
                  className={`w-3.5 h-3.5 ${bgmMuted || soundMuted ? 'text-slate-500' : 'text-sky-400'}`}
                  aria-hidden="true"
                />
              </Button>
            </>
          }
          controlsRight={
            <Button
              type="button"
              variant={adminOpen ? 'primary' : 'outline'}
              size="sm"
              data-testid="tower-toggle-admin-btn"
              onClick={() => setAdminOpen((prev) => !prev)}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-[34px]"
            >
              <Settings2 className="w-3.5 h-3.5" aria-hidden="true" />
              Presentes e Regras
            </Button>
          }
          isAdmin={isAdmin}
          adminTestBarTestId="tower-admin-test-toolbar"
          adminTestBar={
            <>
              <Button
                type="button"
                variant="emerald"
                size="sm"
                data-testid="tower-admin-sim-hero-btn"
                onClick={() => {
                  const heroRule = giftRules.find((r) => r.polarity === 'positive') ?? giftRules[0];
                  ingestTikTokGiftEvent({
                    eventId: `adm_hero_${Date.now()}_${Math.random()}`,
                    senderUniqueId: 'admin_heroi',
                    senderNickname: 'Admin Herói',
                    senderAvatarUrl: null,
                    giftId: heroRule?.selectedGiftId ?? 5655,
                    giftName: heroRule?.selectedGiftName || 'Rosa',
                    giftImageUrl: null,
                    repeatCount: 1,
                    diamondCount: Math.max(10, heroRule?.minDiamonds ?? 10),
                    timestamp: Date.now(),
                  });
                }}
                className="min-h-[40px] sm:min-h-[32px]"
              >
                +Impulso Herói
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                data-testid="tower-admin-sim-villain-btn"
                onClick={() => {
                  const villainRule =
                    giftRules.find((r) => r.polarity === 'negative') ?? giftRules[0];
                  ingestTikTokGiftEvent({
                    eventId: `adm_vil_${Date.now()}_${Math.random()}`,
                    senderUniqueId: 'admin_vilao',
                    senderNickname: 'Admin Vilão',
                    senderAvatarUrl: null,
                    giftId: villainRule?.selectedGiftId ?? 5879,
                    giftName: villainRule?.selectedGiftName || 'Rosquinha',
                    giftImageUrl: null,
                    repeatCount: 1,
                    diamondCount: Math.max(10, villainRule?.minDiamonds ?? 10),
                    timestamp: Date.now(),
                  });
                }}
                className="min-h-[40px] sm:min-h-[32px]"
              >
                -Ataque Vilão
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="tower-admin-sim-likes-btn"
                onClick={() => {
                  ingestTikTokLikeEvent({
                    eventId: `adm_like_${Date.now()}_${Math.random()}`,
                    uniqueId: 'admin_tester',
                    nickname: 'Admin Tester',
                    avatarUrl: null,
                    likeCount: 150,
                    timestamp: Date.now(),
                  });
                }}
                className="min-h-[40px] sm:min-h-[32px]"
              >
                +150 Curtidas
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="tower-admin-sim-share-btn"
                onClick={() => {
                  ingestTikTokShareEvent({
                    eventId: `adm_share_${Date.now()}_${Math.random()}`,
                    uniqueId: 'admin_tester',
                    nickname: 'Admin Tester',
                    avatarUrl: null,
                    timestamp: Date.now(),
                  });
                }}
                className="min-h-[40px] sm:min-h-[32px]"
              >
                +Compartilhar
              </Button>
            </>
          }
        />
      )}

      {/* 1. Primary 3D Game Viewport Shell (always at same React slot so WebGL never remounts on Fullscreen toggle) */}
      {viewportElement}

      {/* External Settings Drawer (hidden in Fullscreen) */}
      {!effectiveFullscreen && (
        <>

      {/* 2. External Game Mode Settings (Automático vs. Manual) + Fixed 6 Vilão & 6 Herói Gift Configuration Panel */}
      {adminOpen && (
        <div
          data-testid="tower-gift-admin-panel"
          className="bg-[#121726]/95 border border-white/10 rounded-2xl p-3.5 sm:p-6 shadow-xl space-y-5"
        >
          {/* Modo de Controle do Jogo: Manual vs. Automático (configurado nas Configurações) */}
          <div
            data-testid="tower-settings-control-mode-card"
            className="rounded-2xl border border-white/10 bg-[#090C15]/75 p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-4"
          >
            <div className="space-y-0.5 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2">
                <Gamepad2 className="w-4 h-4 text-rose-400 shrink-0" aria-hidden="true" />
                <h4 className="text-sm font-bold text-white">
                  Modo de Controle do Personagem
                </h4>
                <span
                  data-testid="tower-settings-active-mode-badge"
                  className={`text-[11px] font-extrabold uppercase px-2 py-0.5 rounded-md ${
                    autoPlayEnabled
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
                      : 'bg-slate-800 text-slate-200 border border-white/15'
                  }`}
                >
                  {autoPlayEnabled ? 'Jogo Automático Ativo' : 'Modo Manual Ativo'}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                No <strong className="text-slate-200">Jogo Automático</strong>, o personagem anda e salta os degraus sozinho enquanto reage normalmente aos presentes, compartilhamentos e curtidas da live. Ao vencer, comemora por 10 segundos e inicia a próxima partida automaticamente.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:inline-flex items-center rounded-xl bg-[#090C15] p-1 border border-white/10 w-full sm:w-auto">
              <button
                type="button"
                data-testid="tower-mode-manual-btn"
                onClick={() => handleSetAutoPlayMode(false)}
                className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-0 px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                  !autoPlayEnabled
                    ? 'bg-slate-800 text-white shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Modo Manual
              </button>
              <button
                type="button"
                data-testid="tower-mode-auto-btn"
                onClick={() => handleSetAutoPlayMode(true)}
                className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-0 px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                  autoPlayEnabled
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Jogo Automático
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4 border-b border-white/10 pb-4">
            <div>
              <h3 className="text-base sm:text-lg font-bold text-white">
                Lista de Presentes e Interações — Vilão e Herói
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                <strong className="text-slate-200">{LIKE_SPEED_THRESHOLD} curtidas/perfil:</strong> -{LIKE_STEP_DELTA} casas (Vilão) ·{' '}
                <strong className="text-slate-200">{SHARE_SPEED_THRESHOLD}× compartilhar/perfil:</strong> +{SHARE_STEP_DELTA} casas (Herói).
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void loadGiftCatalog(true)}
                disabled={catalogLoading}
                className="flex-1 sm:flex-none min-h-[44px] sm:min-h-[34px]"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${catalogLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                Atualizar catálogo ({catalogGifts.length})
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  resetGiftRulesToDefault();
                  if (catalogGifts.length > 0) {
                    hydrateGiftRuleIconsFromCatalog(catalogGifts);
                  }
                }}
                data-testid="tower-reset-rules-btn"
                className="flex-1 sm:flex-none min-h-[44px] sm:min-h-[34px]"
              >
                Restaurar Padrão
              </Button>
            </div>
          </div>

          {catalogError && catalogGifts.length === 0 && (
            <div className="rounded-xl bg-rose-950/35 border border-rose-500/30 px-4 py-3 text-xs text-rose-200">
              {catalogError}
            </div>
          )}

          {/* Single-Column Option List: ↓ VILÃO followed by ↑ HERÓI (1 option per row) */}
          <div className="grid grid-cols-1 gap-6">
            {/* VILÃO (Descer e Desacelerar) */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-rose-500/25">
                <div className="flex items-center gap-1.5">
                  <ArrowDown className="w-4 h-4 text-rose-400 stroke-[2.75]" aria-hidden="true" />
                  <h4 className="text-sm font-bold text-white">
                    Vilão — Descer e Desacelerar
                  </h4>
                </div>
                <span className="font-mono text-xs font-bold tabular-nums text-rose-300">
                  1 ação + {MAX_TOWER_GIFTS_PER_SIDE} presentes
                </span>
              </div>

              <div className="space-y-2.5">
                {/* 1º Slot Fixo do Vilão: 100 Curtidas por perfil (volta 10 casas) */}
                <div
                  data-testid="admin-social-card-like"
                  className="rounded-xl border border-rose-500/35 bg-rose-950/30 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <span className="font-mono text-[11px] font-bold text-rose-300 w-4 shrink-0">
                        1.
                      </span>
                      <div className="w-10 h-10 rounded-lg bg-[#090C15] border border-rose-500/40 flex items-center justify-center text-rose-300 shrink-0">
                        <Heart className="w-5 h-5" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-white truncate">
                          {LIKE_SPEED_THRESHOLD} Curtidas por Perfil (-{LIKE_STEP_DELTA} casas)
                        </p>
                        <p className="text-[11px] font-semibold text-rose-300">
                          Faz o boneco voltar {LIKE_STEP_DELTA} plataformas na torre
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-xs font-black tabular-nums text-rose-200 bg-rose-500/20 border border-rose-500/35 rounded-lg px-2.5 py-1 shrink-0">
                      -{LIKE_STEP_DELTA} CASAS
                    </span>
                  </div>
                </div>

                {fixedVillainRules.map((rule, idx) => {
                  const displayGiftName =
                    rule.selectedGiftName ||
                    rule.giftNameMatcher.split(',')[0]?.trim() ||
                    `Presente Vilão ${idx + 1}`;
                  return (
                    <div
                      key={rule.id}
                      data-testid={`gift-rule-card-${rule.effectType}`}
                      className="rounded-xl border border-rose-500/20 bg-[#090C15]/70 p-3.5"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <span className="font-mono text-[11px] font-bold text-rose-400 w-4 shrink-0">
                            {idx + 2}.
                          </span>
                          <div className="flex items-center justify-center bg-[#090C15] border border-rose-500/30 rounded-lg p-1.5 shrink-0">
                            <TowerGiftIconImage
                              imageUrl={rule.selectedGiftImageUrl}
                              alt={displayGiftName}
                              fallbackTone="rose"
                              className="w-9 h-9"
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-white truncate">
                              {displayGiftName}
                            </p>
                            <p className="text-[11px] font-medium text-rose-300">
                              {rule.requiredQuantity > 1 ? `${rule.requiredQuantity}× · ` : ''}
                              Descer -{rule.stepDelta.toLocaleString('pt-BR')}{' '}
                              {rule.stepDelta === 1 ? 'degrau' : 'degraus'} ({rule.minDiamonds}{' '}
                              {rule.minDiamonds === 1 ? 'moeda' : 'moedas'})
                            </p>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto">
                          <label className="flex items-center justify-between sm:justify-start gap-1.5 text-xs font-semibold text-slate-300">
                            <span>Qtd</span>
                            <NumericDraftInput
                              value={rule.requiredQuantity}
                              min={1}
                              max={999}
                              onCommit={(nextQty) =>
                                updateGiftRule(rule.id, { requiredQuantity: nextQty })
                              }
                              ariaLabel={`Quantidade do presente ${displayGiftName}`}
                              testId={`qty-input-${rule.effectType}`}
                              className="w-20 sm:w-16 h-11 sm:h-8 px-2 text-center font-mono text-base sm:text-xs font-bold"
                            />
                          </label>

                          <label className="flex items-center justify-between sm:justify-start gap-1.5 text-xs font-semibold text-rose-300">
                            <span>Descer</span>
                            <NumericDraftInput
                              value={rule.stepDelta}
                              min={1}
                              max={totalSteps}
                              onCommit={(nextSteps) =>
                                updateGiftRule(rule.id, { stepDelta: nextSteps })
                              }
                              ariaLabel={`Quantidade de degraus para descer com ${displayGiftName}`}
                              testId={`steps-input-${rule.effectType}`}
                              className="w-20 sm:w-16 h-11 sm:h-8 px-2 text-center font-mono text-base sm:text-xs font-bold"
                            />
                          </label>

                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setPickerTargetSlotIndex(1);
                              setPickerTargetRuleId(rule.id);
                            }}
                            data-testid={`pick-gift-btn-${rule.effectType}`}
                            className="col-span-2 sm:col-span-1 min-h-[44px] sm:min-h-[34px] w-full sm:w-auto"
                          >
                            Trocar presente
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* HERÓI (Subir e Acelerar) */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-emerald-500/25">
                <div className="flex items-center gap-1.5">
                  <ArrowUp className="w-4 h-4 text-emerald-400 stroke-[2.75]" aria-hidden="true" />
                  <h4 className="text-sm font-bold text-white">
                    Herói — Subir e Acelerar
                  </h4>
                </div>
                <span className="font-mono text-xs font-bold tabular-nums text-emerald-300">
                  1 ação + {MAX_TOWER_GIFTS_PER_SIDE} presentes
                </span>
              </div>

              <div className="space-y-2.5">
                {/* 1º Slot Fixo: 5× Compartilhar a Live -> avança 10 casas */}
                <div
                  data-testid="admin-social-card-share"
                  className="rounded-xl border border-emerald-500/35 bg-emerald-950/30 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <span className="font-mono text-[11px] font-bold text-emerald-300 w-4 shrink-0">
                        1.
                      </span>
                      <div className="w-10 h-10 rounded-lg bg-[#090C15] border border-emerald-500/40 flex items-center justify-center text-emerald-300 shrink-0">
                        <Share2 className="w-5 h-5" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-white truncate">
                          Compartilhar {SHARE_SPEED_THRESHOLD}× a Live por Perfil (+{SHARE_STEP_DELTA} casas)
                        </p>
                        <p className="text-[11px] font-semibold text-emerald-300">
                          Faz o boneco avançar {SHARE_STEP_DELTA} plataformas na torre
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-xs font-black tabular-nums text-emerald-200 bg-emerald-500/20 border border-emerald-500/35 rounded-lg px-2.5 py-1 shrink-0">
                      +{SHARE_STEP_DELTA} CASAS
                    </span>
                  </div>
                </div>

                {fixedHeroRules.map((rule, idx) => {
                  const displayGiftName =
                    rule.selectedGiftName ||
                    rule.giftNameMatcher.split(',')[0]?.trim() ||
                    `Presente Herói ${idx + 1}`;
                  return (
                    <div
                      key={rule.id}
                      data-testid={`gift-rule-card-${rule.effectType}`}
                      className="rounded-xl border border-emerald-500/20 bg-[#090C15]/70 p-3.5"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <span className="font-mono text-[11px] font-bold text-emerald-400 w-4 shrink-0">
                            {idx + 2}.
                          </span>
                          <div className="flex items-center justify-center bg-[#090C15] border border-emerald-500/30 rounded-lg p-1.5 shrink-0">
                            <TowerGiftIconImage
                              imageUrl={rule.selectedGiftImageUrl}
                              alt={displayGiftName}
                              fallbackTone="emerald"
                              className="w-9 h-9"
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-white truncate">
                              {displayGiftName}
                            </p>
                            <p className="text-[11px] font-medium text-emerald-300">
                              {rule.requiredQuantity > 1 ? `${rule.requiredQuantity}× · ` : ''}
                              Subir +{rule.stepDelta.toLocaleString('pt-BR')}{' '}
                              {rule.stepDelta === 1 ? 'degrau' : 'degraus'} ({rule.minDiamonds}{' '}
                              {rule.minDiamonds === 1 ? 'moeda' : 'moedas'})
                            </p>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto">
                          <label className="flex items-center justify-between sm:justify-start gap-1.5 text-xs font-semibold text-slate-300">
                            <span>Qtd</span>
                            <NumericDraftInput
                              value={rule.requiredQuantity}
                              min={1}
                              max={999}
                              onCommit={(nextQty) =>
                                updateGiftRule(rule.id, { requiredQuantity: nextQty })
                              }
                              ariaLabel={`Quantidade do presente ${displayGiftName}`}
                              testId={`qty-input-${rule.effectType}`}
                              className="w-20 sm:w-16 h-11 sm:h-8 px-2 text-center font-mono text-base sm:text-xs font-bold"
                            />
                          </label>

                          <label className="flex items-center justify-between sm:justify-start gap-1.5 text-xs font-semibold text-emerald-300">
                            <span>Subir</span>
                            <NumericDraftInput
                              value={rule.stepDelta}
                              min={1}
                              max={totalSteps}
                              onCommit={(nextSteps) =>
                                updateGiftRule(rule.id, { stepDelta: nextSteps })
                              }
                              ariaLabel={`Quantidade de degraus para subir com ${displayGiftName}`}
                              testId={`steps-input-${rule.effectType}`}
                              className="w-20 sm:w-16 h-11 sm:h-8 px-2 text-center font-mono text-base sm:text-xs font-bold"
                            />
                          </label>

                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setPickerTargetSlotIndex(1);
                              setPickerTargetRuleId(rule.id);
                            }}
                            data-testid={`pick-gift-btn-${rule.effectType}`}
                            className="col-span-2 sm:col-span-1 min-h-[44px] sm:min-h-[34px] w-full sm:w-auto"
                          >
                            Trocar presente
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      <GameStudioInfoCard
        gameTitle="Torre Espiral 3D"
        aspectBadge="9:16 / 16:9 · 3D"
        objective="Leve o personagem até o topo da Torre Espiral 3D em disputas emocionantes entre Heróis (subir degraus) e Vilões (fazer o boneco descer plataformas)."
        interactions="Presentes de Heróis avançam a subida e aceleram o personagem; presentes de Vilões derrubam degraus e atrasam a escalada. Curtidas e compartilhamentos também influenciam o avanço por perfil."
        controlsTip="Alterne entre controle PC ou Celular na barra superior, personalize a quantidade de degraus por presente em Configurações e Presentes e use Tela Cheia para melhor imersão."
        highlights={[
          'Escalada 3D em tempo real',
          'Herói (Subir) vs. Vilão (Descer)',
          'Regras personalizáveis por presente',
        ]}
        onOpenSettings={() => setAdminOpen((v) => !v)}
        settingsOpen={adminOpen}
        settingsLabel="Configurações e Presentes"
        testId="tower-info-card"
      />

      <GameTikTokLiveCaptureSection
        gameId="tower"
        activeUsername={activeUsername}
        accountId={accountId}
        status={status}
      />
        </>
      )}

      {/* Official TikTok Gift Picker Dialog — works in both normal and fullscreen studio modes */}
      {!captureMode && (
        <TowerGiftPickerModal
          open={Boolean(pickerTargetRule)}
          onOpenChange={(open) => {
            if (!open) setPickerTargetRuleId(null);
          }}
          sideLabel={
            pickerTargetRule?.polarity === 'negative' ? 'VILÃO (Descer)' : 'HERÓI (Subir)'
          }
          sidePolarity={pickerTargetRule?.polarity === 'negative' ? 'negative' : 'positive'}
          slotLabel={
            pickerTargetRule
              ? `${pickerTargetRule.polarity === 'negative' ? 'Descer' : 'Subir'} (${pickerTargetRule.stepDeltaLabel})`
              : ''
          }
          currentSelectedId={pickerTargetRule?.selectedGiftId ?? null}
          catalog={catalogGifts}
          loading={catalogLoading}
          error={catalogError}
          onRefreshCatalog={() => void loadGiftCatalog(true)}
          onPickGift={(gift) => {
            if (pickerTargetRule) {
              assignCatalogGiftToRule(pickerTargetRule.id, gift, pickerTargetSlotIndex);
            }
          }}
        />
      )}
    </section>
  );
}
