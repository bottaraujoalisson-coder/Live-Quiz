import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Award,
  Coins,
  Flag,
  Gamepad2,
  Gift,
  Heart,
  Maximize2,
  Monitor,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Settings2,
  Share2,
  Smartphone,
  Square,
  Trophy,
  UserPlus,
  Volume2,
  VolumeX,
  Wind,
  Zap,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { SpiralTowerCanvas3D } from './SpiralTowerCanvas3D';
import { TowerGiftPickerModal } from './TowerGiftPickerModal';
import { GameFooterWatermark } from './BrandMark';
import { Button, Input } from './ui/primitives';
import {
  MAX_TOWER_GIFTS_PER_SIDE,
  NEW_FOLLOWER_STEP_DELTA,
  SHARE_LIVE_STEP_DELTA,
  computeTowerPowerBar,
  type GiftEffectRule,
} from '../game/spiralTowerEngine';
import { towerAudio } from '../game/spiralTowerAudio';
import { useSpiralTowerStore } from '../game/useSpiralTowerStore';
import {
  OFFICIAL_TIKTOK_GIFTS_FALLBACK,
  buildGiftImageProxyUrl,
  mergeGiftCatalogWithOfficialFallback,
  type GiftCatalogApiResponse,
  type NormalizedTikTokGift,
} from '../utils/giftCatalogHelpers';
import type {
  AvailableGiftItem,
  CoinRankingEntry,
  LikeRankingEntry,
  LiveConnectionStatus,
  LiveEventItem,
  RecentGiftRecord,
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
  const [stage, setStage] = useState<'proxy' | 'direct' | 'fallback'>('proxy');
  const trimmedUrl = typeof imageUrl === 'string' ? imageUrl.trim() : '';
  const proxyUrl = useMemo(() => buildGiftImageProxyUrl(trimmedUrl), [trimmedUrl]);
  const directSafeUrl = useMemo(
    () => (trimmedUrl.startsWith('https://') ? trimmedUrl : null),
    [trimmedUrl],
  );

  useEffect(() => {
    setStage(proxyUrl ? 'proxy' : directSafeUrl ? 'direct' : 'fallback');
  }, [proxyUrl, directSafeUrl]);

  const activeSrc =
    stage === 'proxy' && proxyUrl
      ? proxyUrl
      : stage === 'direct' && directSafeUrl
        ? directSafeUrl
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
        if (stage === 'proxy' && directSafeUrl) {
          setStage('direct');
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
  const [stage, setStage] = useState<'proxy' | 'direct' | 'fallback'>('proxy');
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
    setStage(proxyUrl ? 'proxy' : directSafeUrl ? 'direct' : 'fallback');
  }, [proxyUrl, directSafeUrl]);

  const activeSrc =
    stage === 'proxy' && proxyUrl
      ? proxyUrl
      : stage === 'direct' && directSafeUrl
        ? directSafeUrl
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
        if (stage === 'proxy' && directSafeUrl && directSafeUrl !== proxyUrl) {
          setStage('direct');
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
  status: LiveConnectionStatus;
  activeUsername: string;
  events: LiveEventItem[];
  recentGifts: RecentGiftRecord[];
  likeRankings?: LikeRankingEntry[];
  coinRankings?: CoinRankingEntry[];
  availableGifts?: AvailableGiftItem[];
  accountVictories?: number;
  isFullscreen?: boolean;
  onEnterFullscreen?: () => void;
  onExitFullscreen?: () => void;
  onPersistVictory?: (newVictoryTotal: number) => void;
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
  status,
  activeUsername,
  events,
  likeRankings = [],
  coinRankings = [],
  availableGifts = [],
  accountVictories,
  isFullscreen = false,
  onEnterFullscreen,
  onExitFullscreen,
  onPersistVictory,
}: SpiralTowerGameViewProps) {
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
  const lastBannerGift = useSpiralTowerStore((s) => s.lastBannerGift);
  const recentProcessedGifts = useSpiralTowerStore((s) => s.recentProcessedGifts);
  const giftRules = useSpiralTowerStore((s) => s.giftRules);
  const isPaused = useSpiralTowerStore((s) => s.isPaused);
  const screenAspect = useSpiralTowerStore((s) => s.screenAspect);
  const controlDevice = useSpiralTowerStore((s) => s.controlDevice);

  const ingestTikTokGiftEvent = useSpiralTowerStore((s) => s.ingestTikTokGiftEvent);
  const ingestTikTokFollowerEvent = useSpiralTowerStore((s) => s.ingestTikTokFollowerEvent);
  const ingestTikTokShareEvent = useSpiralTowerStore((s) => s.ingestTikTokShareEvent);
  const restartMatch = useSpiralTowerStore((s) => s.restartMatch);
  const finishCurrentRound = useSpiralTowerStore((s) => s.finishCurrentRound);
  const resetRoundScoreboard = useSpiralTowerStore((s) => s.resetRoundScoreboard);
  const setPaused = useSpiralTowerStore((s) => s.setPaused);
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
  const hydrateVictories = useSpiralTowerStore((s) => s.hydrateVictories);

  const [adminOpen, setAdminOpen] = useState(false);
  const [localFullscreen, setLocalFullscreen] = useState(false);
  const [soundMuted, setSoundMuted] = useState<boolean>(() => towerAudio.isMuted());
  const [pickerTargetRuleId, setPickerTargetRuleId] = useState<string | null>(null);
  const [catalogGifts, setCatalogGifts] = useState<NormalizedTikTokGift[]>(() =>
    mergeGiftCatalogWithOfficialFallback([]),
  );
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [visibleBannerId, setVisibleBannerId] = useState<string | null>(null);
  // Record mount timestamp & already-seen event IDs so late initial snapshots never replay old gifts
  const mountedAtRef = useRef<number>(Date.now());
  const preExistingEventIdsRef = useRef<Set<string> | null>(null);

  const handleToggleSound = () => {
    towerAudio.unlock();
    const nextMuted = towerAudio.toggleMute();
    setSoundMuted(nextMuted);
    if (!nextMuted && !isPaused) {
      towerAudio.startBgm();
    }
  };

  // Play fun, catchy background soundtrack throughout the entire game (pauses cleanly when paused or unmounted)
  useEffect(() => {
    if (isPaused) {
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
  }, [isPaused]);

  const effectiveFullscreen = isFullscreen || localFullscreen;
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
        const resp = await fetch(query ? `/api/gifts?${query}` : '/api/gifts', {
          headers: { Accept: 'application/json' },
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
    [activeUsername, hydrateGiftRuleIconsFromCatalog],
  );

  useEffect(() => {
    void loadGiftCatalog(false);
  }, [loadGiftCatalog, status === 'connected']);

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

  // Virtual Joystick state for Mobile control mode (direct DOM transform for knob -> zero 60Hz React re-renders!)
  const joystickBaseRef = useRef<HTMLDivElement | null>(null);
  const joystickKnobElRef = useRef<HTMLDivElement | null>(null);
  const activeJoystickPointerIdRef = useRef<number | null>(null);
  const [joystickUi, setJoystickUi] = useState<{
    active: boolean;
    locked: boolean;
    dir: 'none' | 'up' | 'down' | 'left' | 'right';
  }>({
    active: false,
    locked: false,
    dir: 'none',
  });

  // Auto-detect mobile screen on first mount if narrow viewport
  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setControlDevice('mobile');
      setScreenAspect('9:16');
    }
  }, [setControlDevice, setScreenAspect]);

  // Hydrate persistent victories from authenticated user account when available
  useEffect(() => {
    if (typeof accountVictories === 'number' && accountVictories > 0) {
      hydrateVictories(accountVictories);
    }
  }, [accountVictories, hydrateVictories]);

  // Persist victory to backend account metrics whenever victories increments
  const lastSyncedVictoriesRef = useRef<number>(victories);
  useEffect(() => {
    if (victories > lastSyncedVictoriesRef.current) {
      lastSyncedVictoriesRef.current = victories;
      onPersistVictory?.(victories);
    }
  }, [victories, onPersistVictory]);

  // Bridge real TikTok LIVE gift & new-follower events strictly ONCE without replaying
  // historical pre-mount snapshot events or misclassifying treasure envelopes as gifts
  useEffect(() => {
    if (preExistingEventIdsRef.current === null) {
      preExistingEventIdsRef.current = new Set(events.map((evt) => evt.id));
      return;
    }

    const preExisting = preExistingEventIdsRef.current;
    const mountCutoff = mountedAtRef.current - 2_000;
    for (let i = events.length - 1; i >= 0; i--) {
      const evt = events[i];
      if (!evt || !evt.id || preExisting.has(evt.id)) continue;
      preExisting.add(evt.id);

      // Ignore historical events arriving in an initial WS/REST snapshot after mount
      if (Number.isFinite(evt.timestamp) && evt.timestamp < mountCutoff) {
        continue;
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
        (evt.eventName === 'follow' || evt.meta?.socialAction === 'follow')
      ) {
        ingestTikTokFollowerEvent({
          eventId: evt.id,
          uniqueId: evt.user?.uniqueId || evt.user?.nickname || 'seguidor',
          nickname: evt.user?.nickname || evt.user?.uniqueId || 'Novo seguidor',
          avatarUrl: evt.user?.avatarUrl ?? null,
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
      }
    }

    if (preExisting.size > 3000) {
      const trimmed = Array.from(preExisting).slice(-1500);
      preExistingEventIdsRef.current = new Set(trimmed);
    }
  }, [events, ingestTikTokGiftEvent, ingestTikTokFollowerEvent, ingestTikTokShareEvent]);

  // Show action/gift animation banner for 3.6s whenever a real gift or social action is popped from the queue
  useEffect(() => {
    if (!lastBannerGift) return;
    setVisibleBannerId(lastBannerGift.queueId);
    const timer = window.setTimeout(() => {
      setVisibleBannerId((cur) => (cur === lastBannerGift.queueId ? null : cur));
    }, 3600);
    return () => window.clearTimeout(timer);
  }, [lastBannerGift]);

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
  ]);

  const badge = MATCH_STATE_BADGES[matchState] ?? MATCH_STATE_BADGES.SUBINDO;

  const powerBar = useMemo(
    () => computeTowerPowerBar(roundHeroPower, roundVillainPower),
    [roundHeroPower, roundVillainPower],
  );

  // Build strictly REAL live Top Likes & Top Gifts rankings with User Photos (ZERO fictional data, Gifts ranked strictly by VALUE)
  const displayLikeRankings = useMemo(() => {
    return likeRankings.slice(0, 3).map((entry, idx) => ({
      rank: idx + 1,
      nickname: entry.nickname || entry.uniqueId,
      avatarUrl: entry.avatarUrl ?? null,
      count: entry.likeCount,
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
            rank: idx + 1,
            nickname,
            avatarUrl: entry.avatarUrl ?? avatarByName.get(nickname) ?? null,
            coins: entry.coins,
          };
        });
    }
    const totals = new Map<string, { coins: number; avatarUrl: string | null }>();
    for (const g of recentProcessedGifts) {
      let valueCoins = g.diamondCount > 0 ? g.diamondCount : 0;
      if (valueCoins <= 0 && catalogGifts.length > 0) {
        const lower = g.giftName.trim().toLowerCase();
        const found = catalogGifts.find((cg) => cg.name.trim().toLowerCase() === lower);
        if (found && found.diamond_count > 0) {
          valueCoins = found.diamond_count * Math.max(1, g.repeatCount);
        }
      }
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
        rank: idx + 1,
        nickname,
        avatarUrl: info.avatarUrl,
        coins: info.coins,
      }));
  }, [coinRankings, recentProcessedGifts, catalogGifts]);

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

  // Virtual Joystick Touch / Pointer handlers (direct DOM transform avoids 60-120Hz React re-renders)
  const applyKnobTransform = (knobX: number, knobY: number) => {
    if (joystickKnobElRef.current) {
      joystickKnobElRef.current.style.transform = `translate3d(${knobX.toFixed(1)}px, ${knobY.toFixed(1)}px, 0)`;
    }
  };

  const updateJoystickFromClientPoint = (clientX: number, clientY: number, locked = false) => {
    const base = joystickBaseRef.current;
    if (!base) return;
    const rect = base.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const maxRadius = rect.width * 0.36;

    const dx = clientX - centerX;
    const dy = clientY - centerY;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(maxRadius, dist);
    const angle = Math.atan2(dy, dx);

    const knobX = dist > 0.5 ? Math.cos(angle) * clampedDist : 0;
    const knobY = dist > 0.5 ? Math.sin(angle) * clampedDist : 0;

    applyKnobTransform(knobX, knobY);

    const nextDir: 'none' | 'up' | 'down' | 'left' | 'right' =
      Math.abs(knobY) >= Math.abs(knobX)
        ? knobY < -10
          ? 'up'
          : knobY > 10
            ? 'down'
            : 'none'
        : knobX < -10
          ? 'left'
          : knobX > 10
            ? 'right'
            : 'none';

    setJoystickUi((prev) =>
      prev.active === true && prev.locked === locked && prev.dir === nextDir
        ? prev
        : { active: true, locked, dir: nextDir },
    );

    const normX = maxRadius > 0 ? knobX / maxRadius : 0;
    const normZ = maxRadius > 0 ? -knobY / maxRadius : 0;
    setManualMoveVector(normX, normZ);
  };

  const resetJoystick = () => {
    activeJoystickPointerIdRef.current = null;
    applyKnobTransform(0, 0);
    setJoystickUi((prev) =>
      !prev.active && !prev.locked && prev.dir === 'none'
        ? prev
        : { active: false, locked: false, dir: 'none' },
    );
    setManualMoveVector(0, 0);
  };

  const setDirectionalJoystickVector = (
    knobX: number,
    knobY: number,
    normX: number,
    normZ: number,
    lockDirection: boolean,
    dir: 'up' | 'down' | 'left' | 'right',
  ) => {
    applyKnobTransform(knobX, knobY);
    setJoystickUi({ active: true, locked: lockDirection, dir });
    setManualMoveVector(normX, normZ);
  };

  const isPortrait916 = screenAspect === '9:16';

  const renderInGameRankings = (compact: boolean) => (
    <div
      data-testid="tower-ingame-rankings"
      className={`pointer-events-auto grid grid-cols-2 gap-1.5 sm:gap-2 ${
        compact ? 'w-full' : 'w-[320px] xl:w-[360px]'
      }`}
    >
      {/* Top Presentes (Ranking ordenado por valor com foto do usuário — sem símbolo de diamante) */}
      <div
        data-testid="tower-ingame-gift-ranking"
        className={`bg-slate-950/84 border border-white/20 rounded-xl text-white shadow-lg min-w-0 ${
          compact ? 'px-2.5 py-1.5' : 'px-3 py-2'
        }`}
      >
        <div className="flex items-center gap-1.5 pb-1 mb-1 border-b border-white/15">
          <Coins className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
          <span className="text-[10.5px] sm:text-[11px] font-black uppercase tracking-wider text-amber-300 truncate">
            Top Presentes
          </span>
        </div>
        {displayGiftRankings.length === 0 ? (
          <p className="text-[10.5px] sm:text-[11px] text-slate-300 py-0.5 truncate">Aguardando presentes</p>
        ) : (
          <div className="space-y-1">
            {displayGiftRankings.map((row) => (
              <div
                key={`hud-gift-${row.rank}-${row.nickname}`}
                className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs leading-tight min-w-0"
              >
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                  <strong className="font-mono text-amber-400 shrink-0">{row.rank}.</strong>
                  <TowerUserAvatar
                    avatarUrl={row.avatarUrl}
                    nickname={row.nickname}
                    sizeClass="w-5 h-5"
                    tone="amber"
                    testId={`tower-ranking-gift-avatar-${row.rank}`}
                  />
                  <span className="truncate text-slate-100 font-semibold">{row.nickname}</span>
                </div>
                <span className="font-mono font-bold tabular-nums text-amber-300 shrink-0">
                  {row.coins.toLocaleString('pt-BR')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Top Curtidas com foto do usuário */}
      <div
        data-testid="tower-ingame-like-ranking"
        className={`bg-slate-950/84 border border-white/20 rounded-xl text-white shadow-lg min-w-0 ${
          compact ? 'px-2.5 py-1.5' : 'px-3 py-2'
        }`}
      >
        <div className="flex items-center gap-1.5 pb-1 mb-1 border-b border-white/15">
          <Heart className="w-3.5 h-3.5 text-rose-400 shrink-0" aria-hidden="true" />
          <span className="text-[10.5px] sm:text-[11px] font-black uppercase tracking-wider text-rose-300 truncate">
            Top Curtidas
          </span>
        </div>
        {displayLikeRankings.length === 0 ? (
          <p className="text-[10.5px] sm:text-[11px] text-slate-300 py-0.5 truncate">Aguardando curtidas</p>
        ) : (
          <div className="space-y-1">
            {displayLikeRankings.map((row) => (
              <div
                key={`hud-like-${row.rank}-${row.nickname}`}
                className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs leading-tight min-w-0"
              >
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                  <strong className="font-mono text-rose-400 shrink-0">{row.rank}.</strong>
                  <TowerUserAvatar
                    avatarUrl={row.avatarUrl}
                    nickname={row.nickname}
                    sizeClass="w-5 h-5"
                    tone="rose"
                    testId={`tower-ranking-like-avatar-${row.rank}`}
                  />
                  <span className="truncate text-slate-100 font-semibold">{row.nickname}</span>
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
  );

  const renderRoundPowerBar = (compact: boolean) => (
    <div
      data-testid="tower-round-power-bar"
      className={`pointer-events-auto bg-slate-950/84 border border-white/20 rounded-xl px-2.5 py-2 text-white shadow-lg ${
        compact ? 'w-full' : 'w-full max-w-[460px] mx-auto'
      }`}
    >
      <div className="flex items-center gap-2">
        {/* Villain Round Score anchored right at the start (left edge) of the Power Bar */}
        <div
          data-testid="tower-round-scoreboard-villain-wrap"
          title={`Placar do Vilão: ${villainRoundWins}`}
          className="shrink-0 min-w-[34px] sm:min-w-[38px] h-8 sm:h-9 px-2 rounded-lg bg-rose-500/25 border border-rose-400/55 flex items-center justify-center"
        >
          <span
            data-testid="tower-scoreboard-villain"
            className="font-mono text-sm sm:text-base font-black tabular-nums text-rose-100 leading-none"
          >
            {villainRoundWins}
          </span>
        </div>

        {/* Center Labels + Tug-of-War Force Bar (no diamond icons, zero overlap at all widths) */}
        <div className="flex-1 min-w-0">
          <div
            className={`flex items-center justify-between gap-1 font-black uppercase tracking-wide mb-1.5 whitespace-nowrap ${
              compact ? 'text-[10px] sm:text-[11px]' : 'text-[11px] sm:text-xs'
            }`}
          >
            <span className="inline-flex items-center gap-0.5 sm:gap-1 text-rose-300 min-w-0 truncate">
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
              className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-slate-200 shrink-0 px-0.5"
            >
              Rodada {roundNumber}
            </span>

            <span className="inline-flex items-center gap-0.5 sm:gap-1 text-emerald-300 min-w-0 truncate">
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

          <div className="relative h-3.5 sm:h-4 w-full rounded-full overflow-hidden bg-slate-800 border border-white/20 flex">
            <div
              data-testid="tower-power-fill-villain"
              className="h-full bg-gradient-to-r from-rose-600 to-rose-400 transition-all duration-300"
              style={{ width: `${powerBar.villainPct}%` }}
            />
            <div
              data-testid="tower-power-fill-hero"
              className="h-full bg-gradient-to-r from-emerald-400 to-emerald-600 transition-all duration-300"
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
          className="shrink-0 min-w-[34px] sm:min-w-[38px] h-8 sm:h-9 px-2 rounded-lg bg-emerald-500/25 border border-emerald-400/55 flex items-center justify-center"
        >
          <span
            data-testid="tower-scoreboard-hero"
            className="font-mono text-sm sm:text-base font-black tabular-nums text-emerald-100 leading-none"
          >
            {heroRoundWins}
          </span>
        </div>
      </div>
    </div>
  );

  const viewportElement = (
    <div
      data-testid="tower-viewport-shell"
      data-aspect={screenAspect}
      data-fullscreen={effectiveFullscreen ? 'true' : 'false'}
      className={
        effectiveFullscreen
          ? isPortrait916
            ? 'relative h-full aspect-[9/16] max-w-full bg-slate-950 overflow-hidden shadow-2xl mx-auto'
            : 'relative w-full h-full bg-slate-950 overflow-hidden'
          : `relative rounded-2xl border-2 border-slate-800 bg-slate-950 overflow-hidden shadow-2xl transition-all duration-200 ${
              isPortrait916
                ? 'w-full max-w-[440px] aspect-[9/16] min-h-[720px] max-h-[840px] mx-auto'
                : 'w-full aspect-video min-h-[580px] max-h-[760px]'
            }`
      }
    >
      {/* Isolated Sibling WebGL Canvas Mount */}
      <SpiralTowerCanvas3D />

      {/* Standardized Full-Viewport HUD Overlay — TikTok Live 9:16 Safe-Zone Aware */}
      <div
        className={`pointer-events-none absolute inset-0 flex flex-col justify-between ${
          isPortrait916
            ? effectiveFullscreen
              ? 'px-2.5 pt-[88px] pb-[108px]'
              : 'px-2.5 pt-3 pb-3'
            : effectiveFullscreen
              ? 'px-3 sm:px-5 pt-[88px] pb-[108px] md:pt-10 md:pb-12'
              : 'p-2.5 sm:p-3'
        }`}
      >
        {/* TOP HEADER REGION — Uniform, balanced layout for both 16:9 and 9:16 TikTok Live */}
        <div className="space-y-1.5">
          {isPortrait916 ? (
            <>
              {/* 9:16 Fullscreen Voltar button tucked cleanly above Row 1 */}
              {effectiveFullscreen && (
                <div className="flex items-center justify-start">
                  <button
                    type="button"
                    data-testid="tower-exit-fullscreen-btn"
                    aria-label="Voltar"
                    onClick={handleExitFullscreen}
                    className="pointer-events-auto shrink-0 inline-flex items-center gap-1.5 bg-slate-950/84 border border-white/25 rounded-xl px-3 py-1 text-xs font-bold text-white shadow-lg opacity-60 hover:opacity-95 focus-visible:opacity-95 transition-opacity cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Voltar</span>
                  </button>
                </div>
              )}

              {/* 9:16 Row 1: Centered Step Card + Top-right Vitórias */}
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5">
                <div aria-hidden="true" />

                <div
                  data-testid="tower-progress-card"
                  title={`Degrau ${currentStep} de ${totalSteps.toLocaleString('pt-BR')}`}
                  aria-label={`Degrau ${currentStep} de ${totalSteps.toLocaleString('pt-BR')}`}
                  className="pointer-events-auto justify-self-center bg-slate-950/84 border border-white/25 rounded-xl px-3 py-1.5 text-white shadow-lg flex items-center justify-center"
                >
                  <p
                    data-testid="tower-current-step"
                    className="text-base sm:text-lg font-black font-mono tabular-nums text-white leading-none whitespace-nowrap"
                  >
                    {currentStep}
                    <span className="text-xs font-bold text-slate-300">
                      /{totalSteps.toLocaleString('pt-BR')}
                    </span>
                  </p>
                </div>

                <div className="pointer-events-auto justify-self-end bg-slate-950/84 border border-white/25 rounded-xl px-2.5 py-1.5 text-white shadow-lg flex items-center gap-1.5 shrink-0">
                  <Trophy className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                  <div className="flex items-baseline gap-1">
                    <span className="text-[9.5px] font-black uppercase tracking-wider text-amber-300">
                      VITÓRIAS
                    </span>
                    <span
                      data-testid="tower-victories-count"
                      className="text-sm sm:text-base font-black font-mono tabular-nums text-white leading-none"
                    >
                      {victories}
                    </span>
                  </div>
                </div>
              </div>

              {/* 9:16 Row 2: Full-Width Power Bar with Villain & Hero Scores at each start */}
              {renderRoundPowerBar(true)}

              {/* 9:16 Row 3: Symmetric Top Presentes & Top Curtidas */}
              {renderInGameRankings(true)}
            </>
          ) : (
            <>
              {/* Mobile/Compact (< md) stacked header: Checkpoint left + Centered Step Card + Vitórias right */}
              <div className="md:hidden space-y-1.5">
                {effectiveFullscreen && (
                  <div className="flex items-center justify-start">
                    <button
                      type="button"
                      data-testid="tower-exit-fullscreen-btn"
                      aria-label="Voltar"
                      onClick={handleExitFullscreen}
                      className="pointer-events-auto shrink-0 inline-flex items-center gap-1.5 bg-slate-950/84 border border-white/25 rounded-xl px-3 py-1 text-xs font-bold text-white shadow-lg opacity-60 hover:opacity-95 focus-visible:opacity-95 transition-opacity cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Voltar</span>
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5">
                  <div aria-hidden="true" />

                  <div
                    data-testid="tower-progress-card"
                    title={`Degrau ${currentStep} de ${totalSteps.toLocaleString('pt-BR')}`}
                    aria-label={`Degrau ${currentStep} de ${totalSteps.toLocaleString('pt-BR')}`}
                    className="pointer-events-auto justify-self-center bg-slate-950/84 border border-white/25 rounded-xl px-3 py-1.5 text-white shadow-lg flex items-center justify-center"
                  >
                    <p
                      data-testid="tower-current-step"
                      className="text-base sm:text-lg font-black font-mono tabular-nums text-white leading-none whitespace-nowrap"
                    >
                      {currentStep}
                      <span className="text-xs font-bold text-slate-300">
                        /{totalSteps.toLocaleString('pt-BR')}
                      </span>
                    </p>
                  </div>

                  <div className="pointer-events-auto justify-self-end bg-slate-950/84 border border-white/25 rounded-xl px-2.5 py-1.5 text-white shadow-lg flex items-center gap-1.5 shrink-0">
                    <Trophy className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                    <div className="flex items-baseline gap-1">
                      <span className="text-[9.5px] font-black uppercase tracking-wider text-amber-300">
                        VITÓRIAS
                      </span>
                      <span
                        data-testid="tower-victories-count"
                        className="text-sm sm:text-base font-black font-mono tabular-nums text-white leading-none"
                      >
                        {victories}
                      </span>
                    </div>
                  </div>
                </div>

                {renderRoundPowerBar(true)}
                {renderInGameRankings(true)}
              </div>

              {/* Desktop (>= md) Standardized 3-Column Header */}
              <div className="hidden md:grid md:grid-cols-[minmax(320px,360px)_1fr_minmax(140px,auto)] items-start gap-3">
                {/* Left Column: Top-left translucent Voltar (when fullscreen) + Top Presentes & Top Curtidas */}
                <div className="flex flex-col items-start gap-1.5">
                  {effectiveFullscreen && (
                    <button
                      type="button"
                      data-testid="tower-exit-fullscreen-btn"
                      aria-label="Voltar"
                      onClick={handleExitFullscreen}
                      className="pointer-events-auto inline-flex items-center gap-1.5 bg-slate-950/84 border border-white/25 rounded-xl px-3 py-1.5 text-xs font-bold text-white shadow-lg opacity-55 hover:opacity-95 focus-visible:opacity-95 transition-opacity cursor-pointer"
                    >
                      <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Voltar</span>
                    </button>
                  )}
                  {renderInGameRankings(false)}
                </div>

                {/* Center Column: Step Badge + Power Bar with Anchored Villain & Hero Scores */}
                <div className="flex flex-col items-center gap-1.5 min-w-0">
                  <div
                    data-testid="tower-progress-card"
                    title={`Degrau ${currentStep} de ${totalSteps.toLocaleString('pt-BR')}`}
                    aria-label={`Degrau ${currentStep} de ${totalSteps.toLocaleString('pt-BR')}`}
                    className="pointer-events-auto bg-slate-950/84 border border-white/25 rounded-xl px-4 py-1.5 text-white shadow-lg flex items-center justify-center"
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

                {/* Right Column: Uniform Vitórias Card */}
                <div className="pointer-events-auto justify-self-end flex items-center gap-2.5 bg-slate-950/84 border border-white/25 rounded-xl px-3.5 py-2 text-white shadow-lg">
                  <div className="w-8 h-8 rounded-lg bg-amber-500/20 border border-amber-400/45 flex items-center justify-center text-amber-400 shrink-0">
                    <Trophy className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-wider text-amber-300 leading-none">
                      VITÓRIAS
                    </p>
                    <p
                      data-testid="tower-victories-count"
                      className="text-lg xl:text-xl font-black font-mono tabular-nums text-white leading-tight"
                    >
                      {victories}
                    </p>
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

          {/* MIDDLE REGION: LEFT (↓ VILÃO: Seguir -15 + 6 presentes), CENTER (Live Notifications), RIGHT (↑ HERÓI: Compartilhar +15 + 6 presentes) */}
          <div className="relative flex-1 flex items-start justify-between gap-1 pt-2 my-0.5 min-h-0">
            {/* LEFT SIDE PANEL: ↓ VILÃO (1º Seguir -15 + 6 gifts) */}
            <aside
              data-testid="tower-villain-gifts-panel"
              aria-label="Ações e presentes do Vilão para descer"
              className={`pointer-events-auto shrink-0 flex flex-col bg-slate-950/84 border border-white/20 rounded-xl text-white shadow-lg ${
                isPortrait916 ? 'w-[92px] p-1.5 gap-1' : 'w-[114px] p-2 gap-1.5'
              }`}
            >
              <div className="flex items-center justify-center gap-1 pb-1 border-b border-rose-500/40">
                <ArrowDown
                  data-testid="villain-down-arrow"
                  className="w-3.5 h-3.5 text-rose-400 stroke-[3] shrink-0"
                  aria-hidden="true"
                />
                <span className="text-[10.5px] sm:text-xs font-black uppercase tracking-wider text-rose-300 leading-none">
                  VILÃO
                </span>
              </div>

              <div className={`flex flex-col ${isPortrait916 ? 'gap-1' : 'gap-1.5'}`}>
                {/* 1º Slot Fixo: Novo Seguidor (-15 plataformas) */}
                <div
                  data-testid="villain-hud-social-follow"
                  title={`Vilão: Novo Seguidor (-${NEW_FOLLOWER_STEP_DELTA} plataformas)`}
                  aria-label={`Vilão: Seguir a live desce ${NEW_FOLLOWER_STEP_DELTA} plataformas`}
                  className="flex flex-col gap-0.5 bg-rose-900/85 border border-rose-400/75 rounded-lg px-1.5 py-1 shadow-sm"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`rounded-md bg-rose-500/25 border border-rose-400/50 text-rose-200 flex items-center justify-center shrink-0 ${
                        isPortrait916 ? 'w-5 h-5' : 'w-6 h-6'
                      }`}
                    >
                      <UserPlus
                        className={isPortrait916 ? 'w-3 h-3' : 'w-3.5 h-3.5'}
                        aria-hidden="true"
                      />
                    </span>
                    <span
                      data-testid="villain-hud-steps-follow"
                      className={`font-mono font-black tabular-nums text-rose-100 leading-none whitespace-nowrap ${
                        isPortrait916 ? 'text-xs' : 'text-sm'
                      }`}
                    >
                      -{NEW_FOLLOWER_STEP_DELTA}
                    </span>
                  </div>
                  <span
                    className={`text-center font-extrabold uppercase text-rose-200 leading-none truncate ${
                      isPortrait916 ? 'text-[8px] tracking-normal' : 'text-[9px] tracking-wider'
                    }`}
                  >
                    SEGUIR
                  </span>
                </div>

                {fixedVillainRules.map((rule) => {
                  const displayGiftName =
                    rule.selectedGiftName ||
                    rule.giftNameMatcher.split(',')[0]?.trim() ||
                    rule.label;
                  const stepsNum = Math.max(1, Math.round(rule.stepDelta));
                  const stepsText = `-${stepsNum.toLocaleString('pt-BR')}`;
                  const qtyPrefix = rule.requiredQuantity > 1 ? `${rule.requiredQuantity}× ` : '';
                  const isLargeSteps = stepsNum >= 1000;
                  return (
                    <div
                      key={rule.id}
                      data-testid={`villain-hud-gift-${rule.effectType}`}
                      title={`Vilão: ${qtyPrefix}${displayGiftName} (${stepsText} plataformas)`}
                      aria-label={`Vilão: ${qtyPrefix}${displayGiftName} desce ${stepsNum.toLocaleString('pt-BR')} plataformas`}
                      className="flex items-center justify-between gap-1 bg-rose-950/70 border border-rose-500/40 rounded-lg px-1.5 py-1"
                    >
                      <div className="flex items-center gap-0.5 shrink-0">
                        <TowerGiftIconImage
                          imageUrl={rule.selectedGiftImageUrl}
                          alt={displayGiftName}
                          fallbackTone="rose"
                          className={isPortrait916 ? 'w-5 h-5' : 'w-6 h-6'}
                        />
                        {rule.requiredQuantity > 1 && (
                          <span
                            data-testid={`villain-hud-qty-${rule.effectType}`}
                            className={`font-mono font-black leading-none text-rose-200 ${
                              isPortrait916 ? 'text-[9.5px]' : 'text-[10.5px]'
                            }`}
                          >
                            {rule.requiredQuantity}×
                          </span>
                        )}
                      </div>
                      <span
                        data-testid={`villain-hud-steps-${rule.effectType}`}
                        className={`font-mono font-black tabular-nums text-rose-100 leading-none whitespace-nowrap ${
                          isLargeSteps
                            ? isPortrait916
                              ? 'text-[10.5px] tracking-tight'
                              : 'text-xs'
                            : isPortrait916
                              ? 'text-xs'
                              : 'text-sm'
                        }`}
                      >
                        {stepsText}
                      </span>
                    </div>
                  );
                })}
              </div>
            </aside>

            {/* CENTER FLEX COLUMN: Strictly between ↓ VILÃO and ↑ HERÓI so notifications NEVER overlap the gift columns */}
            <div className="pointer-events-none flex-1 min-w-0 self-stretch flex flex-col items-center justify-start pt-0.5 gap-1.5 px-0.5 overflow-hidden">
              {/* Incoming Real Gift or Social Action Banner (Hero, Villain, New Follower -15, Share +15, or Neutral gift) */}
              <AnimatePresence>
                {lastBannerGift && visibleBannerId === lastBannerGift.queueId && (
                  <motion.div
                    key={lastBannerGift.queueId}
                    data-testid="tower-gift-banner"
                    data-polarity={lastBannerGift.polarity}
                    initial={{ opacity: 0, y: -10, scale: 0.92 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -8, scale: 0.95 }}
                    transition={{ duration: 0.16 }}
                    className={`pointer-events-auto w-full max-w-[186px] sm:max-w-[280px] flex items-center gap-2 px-2.5 py-2 rounded-xl border shadow-xl ${
                      lastBannerGift.polarity === 'positive'
                        ? 'bg-slate-950/94 border-emerald-500/85 text-white'
                        : lastBannerGift.polarity === 'negative'
                          ? 'bg-slate-950/94 border-rose-500/85 text-white'
                          : 'bg-slate-950/94 border-amber-400/85 text-white'
                    }`}
                  >
                    <TowerUserAvatar
                      avatarUrl={lastBannerGift.senderAvatarUrl}
                      nickname={lastBannerGift.senderNickname}
                      sizeClass={isPortrait916 ? 'w-6 h-6' : 'w-7 h-7'}
                      tone={
                        lastBannerGift.polarity === 'positive'
                          ? 'emerald'
                          : lastBannerGift.polarity === 'negative'
                            ? 'rose'
                            : 'amber'
                      }
                      testId="tower-gift-banner-avatar"
                    />
                    {lastBannerGift.giftImageUrl ? (
                      <TowerGiftIconImage
                        imageUrl={lastBannerGift.giftImageUrl}
                        alt={lastBannerGift.giftName}
                        fallbackTone={lastBannerGift.polarity === 'negative' ? 'rose' : 'emerald'}
                        className={isPortrait916 ? 'w-6 h-6' : 'w-7 h-7'}
                      />
                    ) : (
                      <div
                        className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 ${
                          lastBannerGift.polarity === 'positive'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                            : lastBannerGift.polarity === 'negative'
                              ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                              : 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                        }`}
                      >
                        {lastBannerGift.effectType === 'novo_seguidor' ? (
                          <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : lastBannerGift.effectType === 'compartilhar_live' ? (
                          <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : lastBannerGift.polarity === 'positive' ? (
                          <Zap className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : lastBannerGift.polarity === 'negative' ? (
                          <Wind className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <Gift className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] sm:text-xs font-bold text-white truncate leading-tight">
                        {lastBannerGift.senderNickname}
                        {lastBannerGift.repeatCount > 1 ? ` · ×${lastBannerGift.repeatCount}` : ''}
                      </p>
                      <p className="text-[10.5px] sm:text-[11px] font-black line-clamp-2 leading-tight">
                        <span
                          className={
                            lastBannerGift.polarity === 'positive'
                              ? 'text-emerald-400'
                              : lastBannerGift.polarity === 'negative'
                                ? 'text-rose-400'
                                : 'text-amber-300'
                          }
                        >
                          {lastBannerGift.effectLabel}
                        </span>
                      </p>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* FULL-WIDTH MODAL OVERLAY FOR SUMMIT COUNTDOWN & VICTORY MODAL */}
            {(matchState === 'NO_TOPO' ||
              matchState === 'CONTAGEM_REGRESSIVA' ||
              matchState === 'VITORIA') && (
              <div className="pointer-events-none absolute inset-x-0 top-1 z-20 flex flex-col items-center justify-start px-2">
                {/* 10-Second Summit Countdown Overlay (10 -> 9 -> 8 -> ... -> 0) */}
                {(matchState === 'NO_TOPO' || matchState === 'CONTAGEM_REGRESSIVA') && (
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
                )}

                {/* VICTORY Celebration Modal ("VITÓRIA!" + "JOGAR NOVAMENTE") */}
                {matchState === 'VITORIA' && (
                  <motion.div
                    data-testid="tower-victory-banner"
                    initial={{ opacity: 0, scale: 0.88 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="pointer-events-auto flex flex-col items-center text-center bg-slate-950/95 border-2 border-amber-400 rounded-2xl px-6 py-5 text-white shadow-2xl max-w-xs sm:max-w-sm"
                  >
                    <div className="w-12 h-12 rounded-2xl bg-amber-400/20 border border-amber-400 flex items-center justify-center text-amber-300 mb-2">
                      <Award className="w-7 h-7" aria-hidden="true" />
                    </div>
                    <h2 className="text-3xl sm:text-4xl font-black tracking-tight text-amber-400">
                      VITÓRIA!
                    </h2>
                    <p className="text-xs text-slate-300 mt-1">
                      Você conquistou o degrau {totalSteps.toLocaleString('pt-BR')} e completou a contagem de 10 segundos!
                    </p>

                    <div className="grid grid-cols-2 gap-2 w-full my-3.5">
                      <div className="bg-slate-900 border border-slate-800 rounded-xl p-2">
                        <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                          DEGRAU
                        </p>
                        <p className="text-base font-bold font-mono tabular-nums text-white">
                          {totalSteps.toLocaleString('pt-BR')} / {totalSteps.toLocaleString('pt-BR')}
                        </p>
                      </div>
                      <div className="bg-amber-950/60 border border-amber-500/40 rounded-xl p-2">
                        <p className="text-[9px] font-bold uppercase tracking-wider text-amber-300">
                          TOTAL DE VITÓRIAS
                        </p>
                        <p
                          data-testid="tower-modal-victories"
                          className="text-base font-bold font-mono tabular-nums text-amber-300"
                        >
                          {victories}
                        </p>
                      </div>
                    </div>

                    <Button
                      type="button"
                      variant="amber"
                      size="md"
                      data-start="true"
                      data-testid="tower-play-again-btn"
                      onClick={restartMatch}
                      className="w-full font-bold text-sm cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" aria-hidden="true" />
                      JOGAR NOVAMENTE
                    </Button>
                  </motion.div>
                )}
              </div>
            )}

            {/* RIGHT SIDE PANEL: ↑ HERÓI (1º Compartilhar +15 + 6 gifts) */}
            <aside
              data-testid="tower-hero-gifts-panel"
              aria-label="Ações e presentes do Herói para subir"
              className={`pointer-events-auto shrink-0 flex flex-col bg-slate-950/84 border border-white/20 rounded-xl text-white shadow-lg ${
                isPortrait916 ? 'w-[92px] p-1.5 gap-1' : 'w-[114px] p-2 gap-1.5'
              }`}
            >
              <div className="flex items-center justify-center gap-1 pb-1 border-b border-emerald-500/40">
                <ArrowUp
                  data-testid="hero-up-arrow"
                  className="w-3.5 h-3.5 text-emerald-400 stroke-[3] shrink-0"
                  aria-hidden="true"
                />
                <span className="text-[10.5px] sm:text-xs font-black uppercase tracking-wider text-emerald-300 leading-none">
                  HERÓI
                </span>
              </div>

              <div className={`flex flex-col ${isPortrait916 ? 'gap-1' : 'gap-1.5'}`}>
                {/* 1º Slot Fixo: Compartilhar a Live (+15 plataformas) */}
                <div
                  data-testid="hero-hud-social-share"
                  title={`Herói: Compartilhar a Live (+${SHARE_LIVE_STEP_DELTA} plataformas)`}
                  aria-label={`Herói: Compartilhar a live sobe ${SHARE_LIVE_STEP_DELTA} plataformas`}
                  className="flex flex-col gap-0.5 bg-emerald-900/85 border border-emerald-400/75 rounded-lg px-1.5 py-1 shadow-sm"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`rounded-md bg-emerald-500/25 border border-emerald-400/50 text-emerald-200 flex items-center justify-center shrink-0 ${
                        isPortrait916 ? 'w-5 h-5' : 'w-6 h-6'
                      }`}
                    >
                      <Share2
                        className={isPortrait916 ? 'w-3 h-3' : 'w-3.5 h-3.5'}
                        aria-hidden="true"
                      />
                    </span>
                    <span
                      data-testid="hero-hud-steps-share"
                      className={`font-mono font-black tabular-nums text-emerald-100 leading-none whitespace-nowrap ${
                        isPortrait916 ? 'text-xs' : 'text-sm'
                      }`}
                    >
                      +{SHARE_LIVE_STEP_DELTA}
                    </span>
                  </div>
                  <span
                    className={`text-center font-extrabold uppercase text-emerald-200 leading-none truncate ${
                      isPortrait916 ? 'text-[7.5px] tracking-tight' : 'text-[8.5px] tracking-wide'
                    }`}
                  >
                    COMPARTILHAR
                  </span>
                </div>

                {fixedHeroRules.map((rule) => {
                  const displayGiftName =
                    rule.selectedGiftName ||
                    rule.giftNameMatcher.split(',')[0]?.trim() ||
                    rule.label;
                  const stepsNum = Math.max(1, Math.round(rule.stepDelta));
                  const stepsText = `+${stepsNum.toLocaleString('pt-BR')}`;
                  const qtyPrefix = rule.requiredQuantity > 1 ? `${rule.requiredQuantity}× ` : '';
                  const isLargeSteps = stepsNum >= 1000;
                  return (
                    <div
                      key={rule.id}
                      data-testid={`hero-hud-gift-${rule.effectType}`}
                      title={`Herói: ${qtyPrefix}${displayGiftName} (${stepsText} plataformas)`}
                      aria-label={`Herói: ${qtyPrefix}${displayGiftName} sobe ${stepsNum.toLocaleString('pt-BR')} plataformas`}
                      className="flex items-center justify-between gap-1 bg-emerald-950/70 border border-emerald-500/40 rounded-lg px-1.5 py-1"
                    >
                      <div className="flex items-center gap-0.5 shrink-0">
                        <TowerGiftIconImage
                          imageUrl={rule.selectedGiftImageUrl}
                          alt={displayGiftName}
                          fallbackTone="emerald"
                          className={isPortrait916 ? 'w-5 h-5' : 'w-6 h-6'}
                        />
                        {rule.requiredQuantity > 1 && (
                          <span
                            data-testid={`hero-hud-qty-${rule.effectType}`}
                            className={`font-mono font-black leading-none text-emerald-200 ${
                              isPortrait916 ? 'text-[9.5px]' : 'text-[10.5px]'
                            }`}
                          >
                            {rule.requiredQuantity}×
                          </span>
                        )}
                      </div>
                      <span
                        data-testid={`hero-hud-steps-${rule.effectType}`}
                        className={`font-mono font-black tabular-nums text-emerald-100 leading-none whitespace-nowrap ${
                          isLargeSteps
                            ? isPortrait916
                              ? 'text-[10.5px] tracking-tight'
                              : 'text-xs'
                            : isPortrait916
                              ? 'text-xs'
                              : 'text-sm'
                        }`}
                      >
                        {stepsText}
                      </span>
                    </div>
                  );
                })}
              </div>
            </aside>
          </div>

          {/* Mobile Controls Layer: Enlarged Low-Opacity Virtual Analog Joystick (Bottom-Left) + Enlarged Low-Opacity Botão PULAR (Bottom-Right) */}
          {controlDevice === 'mobile' && (
            <div
              data-testid="tower-mobile-controls-overlay"
              className={`pointer-events-none flex items-end justify-between px-1.5 sm:px-3 ${
                isPortrait916 ? 'pb-1' : 'pb-2'
              }`}
            >
              {/* Enlarged Virtual Analog Joystick + Directional Tap Pads */}
              <div className="pointer-events-auto flex flex-col items-center gap-1 opacity-55 hover:opacity-85 active:opacity-95 transition-opacity">
                <div
                  ref={joystickBaseRef}
                  data-testid="tower-virtual-joystick"
                  data-opacity="low"
                  data-active={joystickUi.active ? 'true' : 'false'}
                  data-locked={joystickUi.locked ? 'true' : 'false'}
                  role="group"
                  aria-label="Joystick Virtual para mover o personagem"
                  onPointerDown={(e) => {
                    activeJoystickPointerIdRef.current = e.pointerId;
                    try {
                      e.currentTarget.setPointerCapture(e.pointerId);
                    } catch {
                      // Ignore synthetic events without active pointerId
                    }
                    updateJoystickFromClientPoint(e.clientX, e.clientY, false);
                  }}
                  onPointerMove={(e) => {
                    if (activeJoystickPointerIdRef.current !== e.pointerId) return;
                    updateJoystickFromClientPoint(e.clientX, e.clientY, false);
                  }}
                  onPointerUp={(e) => {
                    if (
                      activeJoystickPointerIdRef.current !== null &&
                      activeJoystickPointerIdRef.current !== e.pointerId
                    ) {
                      return;
                    }
                    resetJoystick();
                  }}
                  onPointerCancel={(e) => {
                    if (
                      activeJoystickPointerIdRef.current !== null &&
                      activeJoystickPointerIdRef.current !== e.pointerId
                    ) {
                      return;
                    }
                    resetJoystick();
                  }}
                  className={`relative rounded-full bg-slate-950/50 border-2 border-slate-400/45 shadow-xl flex items-center justify-center touch-none select-none cursor-pointer ${
                    isPortrait916 ? 'w-28 h-28' : 'w-32 h-32 sm:w-36 sm:h-36'
                  }`}
                >
                  <button
                    type="button"
                    aria-label="Mover para frente"
                    data-testid="joystick-dir-up"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      const isLockedSameDir = joystickUi.locked && joystickUi.dir === 'up';
                      if (isLockedSameDir) {
                        resetJoystick();
                      } else {
                        activeJoystickPointerIdRef.current = e.pointerId;
                        setDirectionalJoystickVector(0, -32, 0, 1, e.pointerType === 'mouse', 'up');
                      }
                    }}
                    onPointerUp={(e) => {
                      e.stopPropagation();
                      if (e.pointerType !== 'mouse') {
                        resetJoystick();
                      }
                    }}
                    onPointerCancel={(e) => {
                      e.stopPropagation();
                      resetJoystick();
                    }}
                    className={`absolute top-1.5 left-1/2 -translate-x-1/2 w-9 h-8 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
                      joystickUi.active && joystickUi.dir === 'up'
                        ? 'bg-emerald-500/85 text-white'
                        : 'bg-slate-800/50 hover:bg-slate-700/75 text-slate-100'
                    }`}
                  >
                    <ArrowUp className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    aria-label="Mover para trás"
                    data-testid="joystick-dir-down"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      const isLockedSameDir = joystickUi.locked && joystickUi.dir === 'down';
                      if (isLockedSameDir) {
                        resetJoystick();
                      } else {
                        activeJoystickPointerIdRef.current = e.pointerId;
                        setDirectionalJoystickVector(0, 32, 0, -1, e.pointerType === 'mouse', 'down');
                      }
                    }}
                    onPointerUp={(e) => {
                      e.stopPropagation();
                      if (e.pointerType !== 'mouse') {
                        resetJoystick();
                      }
                    }}
                    onPointerCancel={(e) => {
                      e.stopPropagation();
                      resetJoystick();
                    }}
                    className={`absolute bottom-1.5 left-1/2 -translate-x-1/2 w-9 h-8 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
                      joystickUi.active && joystickUi.dir === 'down'
                        ? 'bg-emerald-500/85 text-white'
                        : 'bg-slate-800/50 hover:bg-slate-700/75 text-slate-100'
                    }`}
                  >
                    <ArrowDown className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    aria-label="Mover para esquerda"
                    data-testid="joystick-dir-left"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      const isLockedSameDir = joystickUi.locked && joystickUi.dir === 'left';
                      if (isLockedSameDir) {
                        resetJoystick();
                      } else {
                        activeJoystickPointerIdRef.current = e.pointerId;
                        setDirectionalJoystickVector(-32, 0, -1, 0, e.pointerType === 'mouse', 'left');
                      }
                    }}
                    onPointerUp={(e) => {
                      e.stopPropagation();
                      if (e.pointerType !== 'mouse') {
                        resetJoystick();
                      }
                    }}
                    onPointerCancel={(e) => {
                      e.stopPropagation();
                      resetJoystick();
                    }}
                    className={`absolute left-1.5 top-1/2 -translate-y-1/2 w-8 h-9 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
                      joystickUi.active && joystickUi.dir === 'left'
                        ? 'bg-emerald-500/85 text-white'
                        : 'bg-slate-800/50 hover:bg-slate-700/75 text-slate-100'
                    }`}
                  >
                    <ArrowLeft className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    aria-label="Mover para direita"
                    data-testid="joystick-dir-right"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      const isLockedSameDir = joystickUi.locked && joystickUi.dir === 'right';
                      if (isLockedSameDir) {
                        resetJoystick();
                      } else {
                        activeJoystickPointerIdRef.current = e.pointerId;
                        setDirectionalJoystickVector(32, 0, 1, 0, e.pointerType === 'mouse', 'right');
                      }
                    }}
                    onPointerUp={(e) => {
                      e.stopPropagation();
                      if (e.pointerType !== 'mouse') {
                        resetJoystick();
                      }
                    }}
                    onPointerCancel={(e) => {
                      e.stopPropagation();
                      resetJoystick();
                    }}
                    className={`absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-9 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
                      joystickUi.active && joystickUi.dir === 'right'
                        ? 'bg-emerald-500/85 text-white'
                        : 'bg-slate-800/50 hover:bg-slate-700/75 text-slate-100'
                    }`}
                  >
                    <ArrowRight className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
                  </button>

                  {joystickUi.locked && (
                    <button
                      type="button"
                      aria-label="Parar movimento"
                      data-testid="joystick-dir-stop"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        resetJoystick();
                      }}
                      className="z-10 w-8 h-8 rounded-full bg-rose-600/85 text-white border border-rose-200/80 shadow flex items-center justify-center cursor-pointer"
                    >
                      <Square className="w-3 h-3 fill-current" aria-hidden="true" />
                    </button>
                  )}

                  <div
                    ref={joystickKnobElRef}
                    className={`w-11 h-11 rounded-full border-2 shadow-md pointer-events-none ${
                      joystickUi.active
                        ? 'bg-emerald-500/75 border-emerald-200/85'
                        : 'bg-slate-700/55 border-slate-300/55'
                    }`}
                  />
                </div>
              </div>

              {/* Site Footer Watermark centered safely between mobile joystick and jump button */}
              <div className="pointer-events-none flex-1 min-w-0 flex justify-center items-end pb-1 px-1">
                <GameFooterWatermark tone="dark" testId="tower-site-watermark" />
              </div>

              {/* Enlarged Mobile Jump Action Button (Icon-only — zero text) */}
              <div className="pointer-events-auto flex items-center justify-center opacity-55 hover:opacity-85 active:opacity-95 transition-opacity">
                <button
                  type="button"
                  aria-label="Pular"
                  data-testid="tower-jump-button"
                  data-opacity="low"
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
                  className={`rounded-full bg-rose-600/50 hover:bg-rose-500/75 active:scale-95 border-2 border-rose-300/60 text-white shadow-xl flex items-center justify-center cursor-pointer touch-none select-none transition-transform ${
                    isPortrait916 ? 'w-24 h-24' : 'w-24 h-24 sm:w-28 sm:h-28'
                  }`}
                >
                  <ArrowUp className="w-9 h-9 sm:w-10 sm:h-10 stroke-[3]" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {/* Desktop Footer Watermark centered at bottom safe zone */}
          {controlDevice !== 'mobile' && (
            <div className="pointer-events-none w-full flex justify-center pt-1">
              <GameFooterWatermark tone="dark" testId="tower-site-watermark" />
            </div>
          )}
        </div>
      </div>
  );

  return (
    <section
      aria-label={
        effectiveFullscreen
          ? 'Torre Espiral 3D em Tela Cheia'
          : 'Jogo 3D da Torre Espiral com 2.000 Degraus'
      }
      data-testid={effectiveFullscreen ? 'tower-fullscreen-container' : 'tower-game-section'}
      className={
        effectiveFullscreen
          ? 'fixed inset-0 z-50 w-screen h-screen flex items-center justify-center bg-slate-950 overflow-hidden'
          : 'space-y-5'
      }
    >
      {/* Top Toolbar: Aspect Ratio (16:9 vs 9:16), Control Device & Tela Cheia (hidden in Fullscreen) */}
      {!effectiveFullscreen && (
        <div className="bg-white border border-slate-200/90 rounded-2xl p-3.5 sm:p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500 mr-1">
            Dimensão:
          </span>
          <div className="inline-flex items-center rounded-xl bg-slate-100 p-1 border border-slate-200">
            <button
              type="button"
              data-testid="tower-aspect-16-9"
              onClick={() => setScreenAspect('16:9')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                screenAspect === '16:9'
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
              Horizontal (16:9)
            </button>
            <button
              type="button"
              data-testid="tower-aspect-9-16"
              onClick={() => setScreenAspect('9:16')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                screenAspect === '9:16'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
              Vertical (9:16)
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-xl bg-slate-100 p-1 border border-slate-200">
            <button
              type="button"
              data-testid="tower-control-desktop"
              onClick={() => setControlDevice('desktop')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                controlDevice === 'desktop'
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
              Computador
            </button>
            <button
              type="button"
              data-testid="tower-control-mobile"
              onClick={() => setControlDevice('mobile')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                controlDevice === 'mobile'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Gamepad2 className="w-3.5 h-3.5" aria-hidden="true" />
              Celular
            </button>
          </div>

          <Button
            type="button"
            variant="primary"
            size="sm"
            data-testid="tower-fullscreen-btn"
            onClick={handleEnterFullscreen}
          >
            <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
            Tela Cheia
          </Button>
        </div>
      </div>
      )}

      {/* 1. Primary 3D Game Viewport Shell (always at same React slot so WebGL never remounts on Fullscreen toggle) */}
      {viewportElement}

      {/* External Game Controls & Configuration Bar (strictly OUTSIDE the 3D game viewport — hidden in Fullscreen) */}
      {!effectiveFullscreen && (
        <>
        <div
          data-testid="tower-external-config-bar"
          className="bg-white border border-slate-200/90 rounded-2xl p-3.5 sm:p-4 shadow-sm flex flex-wrap items-center justify-between gap-2.5"
        >
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={isPaused ? 'emerald' : 'secondary'}
            size="sm"
            onClick={() => setPaused(!isPaused)}
            data-testid="tower-pause-btn"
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
            variant="secondary"
            size="sm"
            onClick={restartMatch}
            data-testid="tower-restart-btn"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Reiniciar Partida
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => finishCurrentRound()}
            data-testid="tower-finish-round-btn"
            title="Pontua a rodada atual para quem tiver mais força (Herói ou Vilão) e inicia a próxima rodada"
          >
            <Flag className="w-3.5 h-3.5" aria-hidden="true" />
            Encerrar Rodada
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={resetRoundScoreboard}
            data-testid="tower-reset-scoreboard-btn"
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
          >
            {soundMuted ? (
              <>
                <VolumeX className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                Som Mudo
              </>
            ) : (
              <>
                <Volume2 className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                Som Ativo
              </>
            )}
          </Button>

          <span
            data-testid="tower-desktop-controls-hint"
            className="text-xs font-medium text-slate-600 px-1.5 hidden xl:inline"
          >
            <strong className="text-slate-900">Setas ou W, A, S, D:</strong> Mover ·{' '}
            <strong className="text-slate-900">Espaço:</strong> Pular ·{' '}
            <strong className="text-slate-900">Câmera:</strong> Ângulo Fixo
          </span>
        </div>

        <Button
          type="button"
          variant={adminOpen ? 'primary' : 'outline'}
          size="sm"
          data-testid="tower-toggle-admin-btn"
          onClick={() => setAdminOpen((prev) => !prev)}
        >
          <Settings2 className="w-3.5 h-3.5" aria-hidden="true" />
          Configurar Presentes (6 Vilão · 6 Herói)
        </Button>
      </div>

      {/* 2. External Fixed 6 Vilão (Descer) & Fixed 6 Herói (Subir) Official Gift Configuration Panel */}
      {adminOpen && (
        <div
          data-testid="tower-gift-admin-panel"
          className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 shadow-sm space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
            <div>
              <h3 className="text-lg font-bold text-slate-950">
                Configuração de Presentes — Vilão (Descer) e Herói (Subir)
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                <strong>Novo Seguidor (-{NEW_FOLLOWER_STEP_DELTA} degraus)</strong> + 6 presentes para o <strong>Vilão</strong> (descer) e <strong>Compartilhar a Live (+{SHARE_LIVE_STEP_DELTA} degraus)</strong> + 6 presentes para o <strong>Herói</strong> (subir). Personalize o presente oficial do TikTok, a quantidade necessária e quantos degraus o personagem sobe ou desce.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void loadGiftCatalog(true)}
                disabled={catalogLoading}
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
              >
                Restaurar Padrão
              </Button>
            </div>
          </div>

          {catalogError && catalogGifts.length === 0 && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs text-rose-800">
              {catalogError}
            </div>
          )}

          {/* Split 2 Columns: LEFT = ↓ VILÃO (Seguir -15 + 6 presentes) | RIGHT = ↑ HERÓI (Compartilhar +15 + 6 presentes) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* LEFT COLUMN: ↓ VILÃO (Descer) */}
            <div className="space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-rose-200">
                <div className="flex items-center gap-1.5">
                  <ArrowDown className="w-4 h-4 text-rose-600 stroke-[2.75]" aria-hidden="true" />
                  <h4 className="text-sm font-bold text-slate-950">
                    Vilão — Descer (Esquerda)
                  </h4>
                </div>
                <span className="font-mono text-xs font-bold tabular-nums text-rose-700">
                  1 ação + {MAX_TOWER_GIFTS_PER_SIDE} presentes
                </span>
              </div>

              <div className="space-y-2.5">
                {/* 1º Slot Fixo: Novo Seguidor (-15 degraus) */}
                <div
                  data-testid="admin-social-card-follow"
                  className="rounded-xl border border-rose-300 bg-rose-50/70 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <span className="font-mono text-[11px] font-bold text-rose-700 w-4 shrink-0">
                        1.
                      </span>
                      <div className="w-10 h-10 rounded-lg bg-slate-900/90 border border-rose-500/40 flex items-center justify-center text-rose-300 shrink-0">
                        <UserPlus className="w-5 h-5" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-950 truncate">
                          Novo Seguidor
                        </p>
                        <p className="text-[11px] font-semibold text-rose-700">
                          Descer -{NEW_FOLLOWER_STEP_DELTA} degraus · Ação automática ao seguir a live
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-xs font-black tabular-nums text-rose-800 bg-rose-100 border border-rose-200 rounded-lg px-2.5 py-1 shrink-0">
                      -{NEW_FOLLOWER_STEP_DELTA} degraus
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
                      className="rounded-xl border border-rose-200 bg-rose-50/25 p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <span className="font-mono text-[11px] font-bold text-rose-700 w-4 shrink-0">
                            {idx + 2}.
                          </span>
                          <div className="w-10 h-10 rounded-lg bg-slate-900/90 border border-rose-500/30 flex items-center justify-center p-1 shrink-0">
                            <TowerGiftIconImage
                              imageUrl={rule.selectedGiftImageUrl}
                              alt={displayGiftName}
                              fallbackTone="rose"
                              className="w-8 h-8"
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-950 truncate">
                              {displayGiftName}
                            </p>
                            <p className="text-[11px] font-medium text-rose-700">
                              {rule.requiredQuantity > 1 ? `${rule.requiredQuantity}× · ` : ''}
                              Descer -{rule.stepDelta.toLocaleString('pt-BR')}{' '}
                              {rule.stepDelta === 1 ? 'degrau' : 'degraus'}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                            <span>Quantidade</span>
                            <NumericDraftInput
                              value={rule.requiredQuantity}
                              min={1}
                              max={999}
                              onCommit={(nextQty) =>
                                updateGiftRule(rule.id, { requiredQuantity: nextQty })
                              }
                              ariaLabel={`Quantidade do presente ${displayGiftName}`}
                              testId={`qty-input-${rule.effectType}`}
                              className="w-14 h-8 px-2 text-center font-mono text-xs font-bold"
                            />
                          </label>

                          <label className="flex items-center gap-1 text-[11px] font-semibold text-rose-700">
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
                              className="w-16 h-8 px-2 text-center font-mono text-xs font-bold"
                            />
                          </label>

                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setPickerTargetRuleId(rule.id)}
                            data-testid={`pick-gift-btn-${rule.effectType}`}
                          >
                            Trocar
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* RIGHT COLUMN: ↑ HERÓI (Subir) */}
            <div className="space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-emerald-200">
                <div className="flex items-center gap-1.5">
                  <ArrowUp className="w-4 h-4 text-emerald-600 stroke-[2.75]" aria-hidden="true" />
                  <h4 className="text-sm font-bold text-slate-950">
                    Herói — Subir (Direita)
                  </h4>
                </div>
                <span className="font-mono text-xs font-bold tabular-nums text-emerald-700">
                  1 ação + {MAX_TOWER_GIFTS_PER_SIDE} presentes
                </span>
              </div>

              <div className="space-y-2.5">
                {/* 1º Slot Fixo: Compartilhar a Live (+15 degraus) */}
                <div
                  data-testid="admin-social-card-share"
                  className="rounded-xl border border-emerald-300 bg-emerald-50/70 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <span className="font-mono text-[11px] font-bold text-emerald-700 w-4 shrink-0">
                        1.
                      </span>
                      <div className="w-10 h-10 rounded-lg bg-slate-900/90 border border-emerald-500/40 flex items-center justify-center text-emerald-300 shrink-0">
                        <Share2 className="w-5 h-5" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-950 truncate">
                          Compartilhar a Live
                        </p>
                        <p className="text-[11px] font-semibold text-emerald-700">
                          Subir +{SHARE_LIVE_STEP_DELTA} degraus · Ação automática ao compartilhar a live
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-xs font-black tabular-nums text-emerald-800 bg-emerald-100 border border-emerald-200 rounded-lg px-2.5 py-1 shrink-0">
                      +{SHARE_LIVE_STEP_DELTA} degraus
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
                      className="rounded-xl border border-emerald-200 bg-emerald-50/25 p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <span className="font-mono text-[11px] font-bold text-emerald-700 w-4 shrink-0">
                            {idx + 2}.
                          </span>
                          <div className="w-10 h-10 rounded-lg bg-slate-900/90 border border-emerald-500/30 flex items-center justify-center p-1 shrink-0">
                            <TowerGiftIconImage
                              imageUrl={rule.selectedGiftImageUrl}
                              alt={displayGiftName}
                              fallbackTone="emerald"
                              className="w-8 h-8"
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-950 truncate">
                              {displayGiftName}
                            </p>
                            <p className="text-[11px] font-medium text-emerald-700">
                              {rule.requiredQuantity > 1 ? `${rule.requiredQuantity}× · ` : ''}
                              Subir +{rule.stepDelta.toLocaleString('pt-BR')}{' '}
                              {rule.stepDelta === 1 ? 'degrau' : 'degraus'}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                            <span>Quantidade</span>
                            <NumericDraftInput
                              value={rule.requiredQuantity}
                              min={1}
                              max={999}
                              onCommit={(nextQty) =>
                                updateGiftRule(rule.id, { requiredQuantity: nextQty })
                              }
                              ariaLabel={`Quantidade do presente ${displayGiftName}`}
                              testId={`qty-input-${rule.effectType}`}
                              className="w-14 h-8 px-2 text-center font-mono text-xs font-bold"
                            />
                          </label>

                          <label className="flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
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
                              className="w-16 h-8 px-2 text-center font-mono text-xs font-bold"
                            />
                          </label>

                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setPickerTargetRuleId(rule.id)}
                            data-testid={`pick-gift-btn-${rule.effectType}`}
                          >
                            Trocar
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

      {/* Official TikTok Gift Picker Dialog */}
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
            assignCatalogGiftToRule(pickerTargetRule.id, gift);
          }
        }}
      />
        </>
      )}
    </section>
  );
}
