import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Flag,
  Gift,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Settings2,
  Share2,
  Snowflake,
  Sparkles,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  hydrateCommunityGiftRulesFromCatalog,
  mapGlobalGiftConfigsToTowerRules,
  validateAndApplyGiftSwapToCommunityRule,
} from '../game/communityTower/eventManager';
import {
  applySimulatedRankingIncrement,
  type SimulatedRankingEntry,
} from '../game/communityTower/hudTransitionHelpers';
import {
  LIVE_SLOT_COLLAPSE_MS,
  createBoundedEventDeduper,
  createEmptyLiveSlotsMap,
  createInitialExpandedSlotIds,
  upsertLiveInteractionSlot,
  type CommunityLiveSlotItem,
  type CommunityLiveSlotsMap,
  type LiveInteractionCategory,
} from '../game/communityTower/liveInteractionSlots';
import type { CommunityTowerGiftRule } from '../game/communityTower/types';
import { farmFuryAudio } from '../game/farmFury/audioSystem';
import {
  applyFarmGift,
  applyFarmLikes,
  applyFarmShares,
  buildFarmHudSnapshot,
  createFarmFuryWorld,
  finishFarmRoundEarly,
  matchRegisteredFarmGiftRule,
  resetFarmFuryWorld,
  resetFarmScoreboard,
  triggerBarnAmbientCelebration,
} from '../game/farmFury/engine';
import {
  HERO_GIFT_TIERS,
  SIMULATED_FARM_VIEWERS,
  VILLAIN_GIFT_TIERS,
  createDefaultFarmSocialRules,
  type FarmCameraMode,
  type FarmFuryWorldState,
  type FarmGiftInput,
  type FarmGiftTier,
  type FarmHudSnapshot,
  type FarmSocialRules,
  type FarmTeam,
  type FarmWinner,
} from '../game/farmFury/types';
import type { LiveCameraController } from '../hooks/useLiveCamera';
import { useLiveMirrorPublisher } from '../hooks/useLiveMirrorSync';
import type { LiveControlButtonsSettings } from '../types/account';
import type { LivePixUserSettings } from '../types/livepix';
import type {
  AvailableGiftItem,
  CoinRankingEntry,
  HighestLoveComboRecord,
  LikeRankingEntry,
  LiveConnectionStatus,
  LiveEventItem,
} from '../types/tiktok';
import { resolveGameCameraLayout } from '../utils/gameCameraPresets';
import {
  buildGiftImageProxyUrl,
  mergeGiftCatalogWithOfficialFallback,
  normalizeAvailableGiftsResponse,
  type NormalizedTikTokGift,
} from '../utils/giftCatalogHelpers';
import {
  createDefaultGlobalGiftConfigs,
  getDefaultGiftConfigsForGame,
  type GlobalGiftConfigItem,
} from '../utils/globalGiftConfig';
import {
  buildGameLiveBroadcastUrl,
  copyLiveUrlToClipboard,
} from '../utils/liveCaptureHelpers';
import { formatLivePixDisplayAddress } from '../utils/livepixHelpers';
import { FarmFuryCanvas3D } from './farmFury/FarmFuryCanvas3D';
import { FarmFuryHud } from './farmFury/FarmFuryHud';
import { FarmFurySimPanel, type FarmFuryAudioTestKind } from './farmFury/FarmFurySimPanel';
import { GameStudioInfoCard } from './GameStudioInfoCard';
import { GameTabHeader } from './GameTabHeader';
import { GameTikTokLiveCaptureSection } from './GameTikTokLiveCaptureSection';
import { LiveCameraStage } from './LiveCameraStage';
import { LivePixWidgetOverlay } from './LivePixWidgetOverlay';
import { TowerGiftPickerModal } from './TowerGiftPickerModal';
import type { StudioGameLayoutSettings } from '../utils/gameLayoutHelpers';
import { StudioFloatingCameraOverlay } from './game/StudioFreeElementSlot';
import { Button } from './ui/primitives';

export interface FarmFuryGameViewProps {
  authToken?: string | null;
  accountId?: string | null;
  status?: LiveConnectionStatus;
  activeUsername?: string;
  likeRankings?: LikeRankingEntry[];
  coinRankings?: CoinRankingEntry[];
  maxLoveCombo?: HighestLoveComboRecord | null;
  availableGifts?: AvailableGiftItem[];
  subscribeLiveEvents?: (listener: (event: LiveEventItem) => void) => () => void;
  isFullscreen?: boolean;
  captureMode?: boolean;
  standaloneSimMode?: boolean;
  onEnterFullscreen?: () => void;
  onExitFullscreen?: () => void;
  onBackToGames?: () => void;
  onOpenLiveConfig?: () => void;
  camera?: LiveCameraController;
  preferredAspect?: '16:9' | '9:16';
  onAspectChange?: (aspect: '16:9' | '9:16') => void;
  livepixSettings?: LivePixUserSettings;
  livepixReloadNonce?: number;
  liveControlButtons?: LiveControlButtonsSettings;
  globalGiftConfigs?: GlobalGiftConfigItem[];
  studioGameLayout?: StudioGameLayoutSettings;
  isAdmin?: boolean;
  mirrorState?: Record<string, unknown> | null;
}

declare global {
  interface Window {
    FarmFuryBridge?: {
      sendGift: (input: FarmGiftInput) => void;
      sendLikes: (count: number) => void;
      sendShares: (count: number) => void;
      resetRound: () => void;
      getSnapshot: () => FarmHudSnapshot;
    };
  }
}

const LOCAL_OVERRIDES_KEY = 'tiktok_live_farm_fury_local_overrides_v1';
const LOCAL_SOCIAL_KEY = 'tiktok_live_farm_fury_social_v1';
const EMPTY_LIKE_RANKINGS: LikeRankingEntry[] = [];
const EMPTY_COIN_RANKINGS: CoinRankingEntry[] = [];

function shouldAutoStart(captureMode: boolean): boolean {
  if (captureMode) return true;
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  return params.get('autostart') === '1';
}

function loadLocalOverrides(): Record<string, Partial<CommunityTowerGiftRule>> {
  try {
    const raw = window.localStorage.getItem(LOCAL_OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function loadFarmSocialRules(): FarmSocialRules {
  const defaults = createDefaultFarmSocialRules();
  try {
    const raw = window.localStorage.getItem(LOCAL_SOCIAL_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<FarmSocialRules>;
    return {
      likesThreshold:
        typeof parsed.likesThreshold === 'number' &&
        Number.isFinite(parsed.likesThreshold) &&
        parsed.likesThreshold >= 10
          ? Math.min(500, Math.round(parsed.likesThreshold))
          : defaults.likesThreshold,
      likesEggs:
        typeof parsed.likesEggs === 'number' &&
        Number.isFinite(parsed.likesEggs) &&
        parsed.likesEggs >= 0
          ? Math.min(500, Math.round(parsed.likesEggs))
          : defaults.likesEggs,
      likesSlowDurationSec: defaults.likesSlowDurationSec,
      shareThreshold:
        typeof parsed.shareThreshold === 'number' &&
        Number.isFinite(parsed.shareThreshold) &&
        parsed.shareThreshold >= 1
          ? Math.min(50, Math.round(parsed.shareThreshold))
          : defaults.shareThreshold,
      shareEggs:
        typeof parsed.shareEggs === 'number' &&
        Number.isFinite(parsed.shareEggs) &&
        parsed.shareEggs >= 0
          ? Math.min(500, Math.round(parsed.shareEggs))
          : defaults.shareEggs,
      shareBoostDurationSec: defaults.shareBoostDurationSec,
    };
  } catch {
    return defaults;
  }
}

function FarmRuleGiftThumb({
  imageUrl,
  alt,
  tone,
}: {
  imageUrl?: string | null;
  alt: string;
  tone: 'rose' | 'emerald';
}) {
  const [stage, setStage] = useState<'direct' | 'proxy' | 'fallback'>('direct');
  const trimmed = typeof imageUrl === 'string' ? imageUrl.trim() : '';
  const directUrl = useMemo(() => (trimmed.startsWith('https://') ? trimmed : null), [trimmed]);
  const proxyUrl = useMemo(() => buildGiftImageProxyUrl(trimmed), [trimmed]);

  useEffect(() => {
    setStage(directUrl ? 'direct' : proxyUrl ? 'proxy' : 'fallback');
  }, [directUrl, proxyUrl]);

  const src =
    stage === 'direct' && directUrl
      ? directUrl
      : stage === 'proxy' && proxyUrl
        ? proxyUrl
        : null;

  if (!src || stage === 'fallback') {
    return (
      <span
        aria-hidden="true"
        className={`w-9 h-9 rounded-lg border shrink-0 inline-flex items-center justify-center ${
          tone === 'emerald'
            ? 'border-emerald-500/40 bg-emerald-950/60 text-emerald-300'
            : 'border-rose-500/40 bg-rose-950/60 text-rose-300'
        }`}
      >
        <Gift className="w-4 h-4" />
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => {
        if (stage === 'direct' && proxyUrl) {
          setStage('proxy');
        } else {
          setStage('fallback');
        }
      }}
      className="w-9 h-9 object-contain shrink-0 rounded-lg bg-white/[0.04] p-0.5 select-none"
    />
  );
}

export function FarmFuryGameView({
  authToken = null,
  accountId = null,
  status = 'disconnected',
  activeUsername = 'tiktok',
  likeRankings = EMPTY_LIKE_RANKINGS,
  coinRankings = EMPTY_COIN_RANKINGS,
  maxLoveCombo = null,
  availableGifts,
  subscribeLiveEvents,
  isFullscreen = false,
  captureMode = false,
  standaloneSimMode = false,
  onEnterFullscreen,
  onExitFullscreen,
  onBackToGames,
  onOpenLiveConfig,
  camera,
  livepixSettings,
  livepixReloadNonce = 0,
  liveControlButtons,
  globalGiftConfigs,
  studioGameLayout,
  isAdmin = false,
  mirrorState = null,
}: FarmFuryGameViewProps) {
  const initialAutoStart = useMemo(() => shouldAutoStart(captureMode), [captureMode]);
  const worldRef = useRef<FarmFuryWorldState>(
    createFarmFuryWorld({
      initialPhase: initialAutoStart ? 'playing' : 'title',
    }),
  );
  const [hud, setHud] = useState<FarmHudSnapshot>(() => buildFarmHudSnapshot(worldRef.current));
  const [muted, setMuted] = useState<boolean>(() => farmFuryAudio.isMuted());
  const [copiedLiveLink, setCopiedLiveLink] = useState(false);
  const [recenterNonce, setRecenterNonce] = useState(0);
  const [pointerLockNonce, setPointerLockNonce] = useState(0);
  const [pointerLocked, setPointerLocked] = useState(false);
  const [localFullscreen, setLocalFullscreen] = useState(false);
  const [showRulesDrawer, setShowRulesDrawer] = useState(false);
  const [showAdminSimDrawer, setShowAdminSimDrawer] = useState(false);

  const [socialRules, setSocialRules] = useState<FarmSocialRules>(() => loadFarmSocialRules());
  const [localOverrides, setLocalOverrides] = useState<
    Record<string, Partial<CommunityTowerGiftRule>>
  >(() => loadLocalOverrides());
  const [catalogGifts, setCatalogGifts] = useState<NormalizedTikTokGift[]>(() =>
    mergeGiftCatalogWithOfficialFallback(normalizeAvailableGiftsResponse(availableGifts ?? [])),
  );
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [pickerRuleId, setPickerRuleId] = useState<string | null>(null);

  // 5-slot live interaction strip (matching Torre da Comunidade Área 3 Row 1)
  const [liveInteractionSlots, setLiveInteractionSlots] = useState<CommunityLiveSlotsMap>(() =>
    createEmptyLiveSlotsMap(),
  );
  const [expandedSlotIds, setExpandedSlotIds] = useState<
    Record<LiveInteractionCategory, string | null>
  >(() => createInitialExpandedSlotIds());
  const slotCollapseTimersRef = useRef<Record<LiveInteractionCategory, number | null>>({
    follower: null,
    like: null,
    gift: null,
    share: null,
    member: null,
  });

  // Visual HUD highlight pulse for the exact gift row / social rule that just fired
  const [highlightedRuleId, setHighlightedRuleId] = useState<string | null>(null);
  const [highlightedSocialKind, setHighlightedSocialKind] = useState<'likes' | 'shares' | null>(
    null,
  );
  const highlightRuleTimerRef = useRef<number | null>(null);
  const highlightSocialTimerRef = useRef<number | null>(null);

  // Mirror replay sequence so Studio-triggered/mirrored gifts animate in 3D on `/live/furia-na-granja`
  const mirrorEventSeqRef = useRef(0);
  const lastMirroredActionRef = useRef<Record<string, unknown> | null>(null);
  const lastAppliedMirrorSeqRef = useRef(0);

  // Simulated fallback rankings for Studio / Admin / Standalone Sim mode
  const [simCoinRankings, setSimCoinRankings] = useState<SimulatedRankingEntry[]>([]);
  const [simLikeRankings, setSimLikeRankings] = useState<SimulatedRankingEntry[]>([]);
  const simCursorRef = useRef(0);

  const effectiveFullscreen = isFullscreen || localFullscreen;
  const comboBurstTimersRef = useRef<number[]>([]);
  const eventDeduperRef = useRef(createBoundedEventDeduper(600));
  const socialRulesRef = useRef(socialRules);
  socialRulesRef.current = socialRules;

  // Hydrate catalog when availableGifts changes from live room metadata
  useEffect(() => {
    if (availableGifts && availableGifts.length > 0) {
      setCatalogGifts(
        mergeGiftCatalogWithOfficialFallback(normalizeAvailableGiftsResponse(availableGifts)),
      );
    }
  }, [availableGifts]);

  const handleRefreshCatalog = useCallback(async (forceRefresh = true) => {
    setCatalogLoading(true);
    setCatalogError(null);
    try {
      const headers: Record<string, string> = {
        'X-Requested-With': 'XMLHttpRequest',
      };
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }
      const res = await fetch(forceRefresh ? '/api/gifts?refresh=true' : '/api/gifts', {
        method: 'GET',
        credentials: 'include',
        headers,
      });
      if (!res.ok) {
        throw new Error(`Falha ao atualizar catálogo (HTTP ${res.status})`);
      }
      const data = (await res.json()) as { gifts?: AvailableGiftItem[] };
      const list = Array.isArray(data?.gifts) ? data.gifts : [];
      setCatalogGifts(
        mergeGiftCatalogWithOfficialFallback(normalizeAvailableGiftsResponse(list)),
      );
    } catch (err) {
      setCatalogError(
        err instanceof Error ? err.message : 'Não foi possível atualizar o catálogo de presentes.',
      );
    } finally {
      setCatalogLoading(false);
    }
  }, [authToken]);

  // Auto-hydrate official live TikTok gift catalog on mount (works even while offline via unsigned gift/list/)
  useEffect(() => {
    if (captureMode) return;
    void handleRefreshCatalog(false);
  }, [captureMode, handleRefreshCatalog]);

  // Persist local gift overrides & social rules
  useEffect(() => {
    try {
      window.localStorage.setItem(LOCAL_OVERRIDES_KEY, JSON.stringify(localOverrides));
    } catch {
      // Ignore storage quota errors
    }
  }, [localOverrides]);

  useEffect(() => {
    try {
      window.localStorage.setItem(LOCAL_SOCIAL_KEY, JSON.stringify(socialRules));
    } catch {
      // Ignore storage quota errors
    }
  }, [socialRules]);

  // 6-tier Fúria na Granja gift rules: 5 standard Torre tiers + exclusive Tier 6 (500 moedas -> ±10.000 ovos)
  const giftRules = useMemo<CommunityTowerGiftRule[]>(() => {
    const sourceGlobal =
      globalGiftConfigs && globalGiftConfigs.length > 0
        ? globalGiftConfigs
        : getDefaultGiftConfigsForGame('community-tower') ?? createDefaultGlobalGiftConfigs();
    const mapped = mapGlobalGiftConfigsToTowerRules(sourceGlobal, localOverrides);

    const buildFarmTier6Rule = (
      side: 'destroyers' | 'builders',
      id: string,
      defaultGiftId: number,
      defaultGiftName: string,
      defaultMatcher: string,
    ): CommunityTowerGiftRule => {
      const defaultCatalogGift = catalogGifts.find(
        (g) => g.id === defaultGiftId && Math.round(g.diamond_count) === 500,
      );
      const rawOverride = localOverrides[id] ?? {};
      const overrideId =
        typeof rawOverride.selectedGiftId === 'number' && Number.isFinite(rawOverride.selectedGiftId)
          ? Math.trunc(rawOverride.selectedGiftId)
          : null;
      const overrideName =
        typeof rawOverride.selectedGiftName === 'string' && rawOverride.selectedGiftName.trim()
          ? rawOverride.selectedGiftName.trim()
          : '';
      const overrideImage =
        typeof rawOverride.selectedGiftImageUrl === 'string'
          ? rawOverride.selectedGiftImageUrl.trim()
          : '';

      // Reject any stale/non-500-coin override (e.g. legacy 1000-coin Galaxy / 29999-coin Lion icons or wrong IDs)
      const isStaleWrongAsset =
        overrideId === 5779 ||
        overrideId === 5897 ||
        overrideImage.includes('79a02148079526539f7599150da9fd28') ||
        overrideImage.includes('4fb89af2082a290b37d704e20f4fe729');
      const catalogMatchById =
        overrideId !== null ? catalogGifts.find((g) => g.id === overrideId) : undefined;
      const catalogMatchByName =
        !catalogMatchById && overrideName
          ? catalogGifts.find((g) => g.name.toLowerCase() === overrideName.toLowerCase())
          : undefined;
      const knownOverrideGift = catalogMatchById ?? catalogMatchByName;
      const overrideIsValid500 =
        !isStaleWrongAsset &&
        Object.keys(rawOverride).length > 0 &&
        (knownOverrideGift
          ? Math.round(knownOverrideGift.diamond_count) === 500
          : rawOverride.minDiamonds === undefined || Math.round(Number(rawOverride.minDiamonds)) === 500);

      const selectedGiftName = overrideIsValid500
        ? knownOverrideGift?.name || overrideName || defaultGiftName
        : defaultCatalogGift?.name || defaultGiftName;
      const selectedGiftId = overrideIsValid500
        ? (knownOverrideGift?.id ?? overrideId ?? defaultGiftId)
        : defaultGiftId;
      const selectedGiftImageUrl = overrideIsValid500
        ? knownOverrideGift?.imageUrl || overrideImage || defaultCatalogGift?.imageUrl || null
        : defaultCatalogGift?.imageUrl || null;
      const giftNameMatcher = overrideIsValid500
        ? (typeof rawOverride.giftNameMatcher === 'string' && rawOverride.giftNameMatcher.trim()
            ? rawOverride.giftNameMatcher.trim()
            : selectedGiftName.toLowerCase())
        : defaultMatcher;

      return {
        id,
        categoryIndex: 6,
        categoryLabel: 'Presente 6',
        side,
        label: selectedGiftName,
        giftNameMatcher,
        selectedGiftId,
        selectedGiftName,
        selectedGiftImageUrl,
        minDiamonds: 500,
        requiredQuantity: 1,
        blockAmount: 10000,
        brickCount: 10000,
        effectType: side === 'destroyers' ? 'meteor' : 'turbo_bricks',
        droneSpeed: 1.0,
        entryAnimation: 'portal',
        executionDurationSec: 4.0,
        actionIntensity: 10,
        active: true,
        isLocalOverride: overrideIsValid500,
      };
    };

    const extraTier6: CommunityTowerGiftRule[] = [
      buildFarmTier6Rule(
        'destroyers',
        'farm-destroyer-6',
        7168,
        'Money Gun',
        'money gun',
      ),
      buildFarmTier6Rule(
        'builders',
        'farm-builder-6',
        9948,
        "You're Amazing",
        "you're amazing,you’re amazing",
      ),
    ];

    return hydrateCommunityGiftRulesFromCatalog([...mapped, ...extraTier6], catalogGifts);
  }, [globalGiftConfigs, localOverrides, catalogGifts]);

  const villainGiftRules = useMemo(
    () => giftRules.filter((r) => r.side === 'destroyers').slice(0, 6),
    [giftRules],
  );
  const heroGiftRules = useMemo(
    () => giftRules.filter((r) => r.side === 'builders').slice(0, 6),
    [giftRules],
  );

  const giftRulesRef = useRef(giftRules);
  giftRulesRef.current = giftRules;
  const villainGiftRulesRef = useRef(villainGiftRules);
  villainGiftRulesRef.current = villainGiftRules;
  const heroGiftRulesRef = useRef(heroGiftRules);
  heroGiftRulesRef.current = heroGiftRules;

  const effectiveCoinRankings = useMemo<CoinRankingEntry[]>(() => {
    if (coinRankings.length > 0) return coinRankings;
    return simCoinRankings.map((entry, idx) => ({
      rank: idx + 1,
      userKey: entry.uniqueId,
      uniqueId: entry.uniqueId,
      nickname: entry.nickname,
      avatarUrl: entry.avatarUrl ?? null,
      coins: entry.score,
      officialCoins: entry.score,
      sessionCoins: entry.score,
      giftCount: 1,
      lastUpdatedAt: entry.updatedAt,
    }));
  }, [coinRankings, simCoinRankings]);

  const effectiveLikeRankings = useMemo<LikeRankingEntry[]>(() => {
    if (likeRankings.length > 0) return likeRankings;
    return simLikeRankings.map((entry, idx) => ({
      rank: idx + 1,
      userKey: entry.uniqueId,
      uniqueId: entry.uniqueId,
      nickname: entry.nickname,
      avatarUrl: entry.avatarUrl ?? null,
      likeCount: entry.score,
      eventsCount: 1,
      lastUpdatedAt: entry.updatedAt,
    }));
  }, [likeRankings, simLikeRankings]);

  const livepixPublicAddress = useMemo(
    () =>
      formatLivePixDisplayAddress(
        livepixSettings?.showPublicAddress === false ? '' : livepixSettings?.publicUrl,
      ),
    [livepixSettings],
  );

  const syncHudNow = useCallback(() => {
    const next = buildFarmHudSnapshot(worldRef.current, Date.now());
    setHud(next);
  }, []);

  const pushLiveInteractionSlot = useCallback(
    (category: LiveInteractionCategory, item: CommunityLiveSlotItem) => {
      setLiveInteractionSlots((prev) => upsertLiveInteractionSlot(prev, category, item, Date.now()));
      setExpandedSlotIds((prev) => ({ ...prev, [category]: item.queueId }));

      const prevTimer = slotCollapseTimersRef.current[category];
      if (prevTimer !== null) {
        window.clearTimeout(prevTimer);
      }
      slotCollapseTimersRef.current[category] = window.setTimeout(() => {
        setExpandedSlotIds((prev) =>
          prev[category] === item.queueId ? { ...prev, [category]: null } : prev,
        );
        slotCollapseTimersRef.current[category] = null;
      }, LIVE_SLOT_COLLAPSE_MS);
    },
    [],
  );

  // Expose live game state on document.body.dataset.state for predictable QA & broadcast automation
  useEffect(() => {
    const mappedState = hud.phase === 'victory' ? 'gameover' : hud.phase;
    document.body.dataset.state = mappedState;
    return () => {
      if (document.body.dataset.state === mappedState) {
        delete document.body.dataset.state;
      }
    };
  }, [hud.phase]);

  const pulseGiftRuleHighlight = useCallback((ruleId: string | null) => {
    if (!ruleId) return;
    setHighlightedRuleId(ruleId);
    if (highlightRuleTimerRef.current !== null) {
      window.clearTimeout(highlightRuleTimerRef.current);
    }
    highlightRuleTimerRef.current = window.setTimeout(() => {
      setHighlightedRuleId(null);
      highlightRuleTimerRef.current = null;
    }, 1500);
  }, []);

  const pulseSocialHighlight = useCallback((kind: 'likes' | 'shares') => {
    setHighlightedSocialKind(kind);
    if (highlightSocialTimerRef.current !== null) {
      window.clearTimeout(highlightSocialTimerRef.current);
    }
    highlightSocialTimerRef.current = window.setTimeout(() => {
      setHighlightedSocialKind(null);
      highlightSocialTimerRef.current = null;
    }, 1500);
  }, []);

  const triggerMobileHaptic = useCallback((pattern: number | number[]) => {
    try {
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate(pattern);
      }
    } catch {
      // Ignore when vibration API is unavailable
    }
  }, []);

  const handleApplyGift = useCallback(
    (input: FarmGiftInput, matchedRule?: CommunityTowerGiftRule) => {
      farmFuryAudio.unlock();
      const nowMs = Date.now();
      const result = applyFarmGift(worldRef.current, input, nowMs);

      // Guard: never play SFX, push "+0 ovos" cards, or mutate rankings when paused/victory ignored the gift
      if (result.appliedEggs <= 0) {
        return;
      }

      const sideList =
        result.team === 'villain' ? villainGiftRulesRef.current : heroGiftRulesRef.current;
      const effectiveRule = matchedRule ?? sideList[result.tier - 1] ?? null;
      pulseGiftRuleHighlight(effectiveRule?.id ?? null);

      if (result.tier >= 4 || result.isComboBoosted) {
        triggerMobileHaptic([14, 24, 18]);
      } else if (result.tier >= 2) {
        triggerMobileHaptic(12);
      }

      if (result.team === 'villain') {
        farmFuryAudio.playVillainAction(
          result.tier,
          result.comboMultiplier,
          result.dispatchedChickenCount,
        );
      } else {
        farmFuryAudio.playHeroAction(result.tier, result.comboMultiplier);
      }

      if (result.isComboBoosted || result.isMajorDonation) {
        farmFuryAudio.playComboFanfare(result.comboMultiplier, result.tier);
      }
      if (result.newTopOne) {
        farmFuryAudio.playNewTopOneAlert();
      }
      if (result.winnerTriggered) {
        farmFuryAudio.playVictoryFanfare(result.winnerTriggered);
      }

      // Push live interaction slot card
      const sign = result.team === 'villain' ? '+' : '-';
      pushLiveInteractionSlot('gift', {
        queueId: `gift-${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
        senderNickname: input.displayName || input.username,
        senderAvatarUrl: input.avatarUrl ?? null,
        giftName: input.giftName || effectiveRule?.selectedGiftName || 'Presente',
        giftImageUrl: effectiveRule?.selectedGiftImageUrl ?? null,
        repeatCount: Math.max(1, input.repeatCount ?? 1),
        effectLabel: `${sign}${result.appliedEggs.toLocaleString('pt-BR')} ovos`,
        polarity: result.team === 'villain' ? 'negative' : 'positive',
      });

      // Record lightweight visual action event for OBS/TikTok LIVE Studio mirror replay
      if (!captureMode) {
        mirrorEventSeqRef.current += 1;
        lastMirroredActionRef.current = {
          seq: mirrorEventSeqRef.current,
          kind: 'gift',
          team: result.team,
          tier: result.tier,
          viewerId: input.viewerId,
          username: input.username,
          displayName: input.displayName || input.username,
          avatarUrl: input.avatarUrl ?? null,
          giftName: input.giftName || effectiveRule?.selectedGiftName || 'Presente',
          repeatCount: Math.max(1, input.repeatCount ?? 1),
          eggDeltaOverride: input.eggDeltaOverride,
          coins: input.coins ?? effectiveRule?.minDiamonds ?? 1,
        };
      }

      // Update simulated coin rankings when not receiving live server coin rankings
      const coinsEarned = Math.max(
        1,
        Math.round((input.coins ?? effectiveRule?.minDiamonds ?? 1) * Math.max(1, input.repeatCount ?? 1)),
      );
      setSimCoinRankings((prev) =>
        applySimulatedRankingIncrement(
          prev,
          {
            uniqueId: input.viewerId,
            nickname: input.displayName || input.username,
            avatarUrl: input.avatarUrl ?? null,
          },
          coinsEarned,
          nowMs,
        ),
      );

      syncHudNow();
    },
    [captureMode, pulseGiftRuleHighlight, pushLiveInteractionSlot, syncHudNow, triggerMobileHaptic],
  );

  const handleApplyLikes = useCallback(
    (
      likeDelta: number,
      sender?: { uniqueId: string; nickname: string; avatarUrl?: string | null },
    ) => {
      if (!Number.isFinite(likeDelta) || likeDelta <= 0) return;
      const safeDelta = Math.max(1, Math.min(10_000, Math.round(likeDelta)));
      farmFuryAudio.unlock();
      const nowMs = Date.now();
      const rules = socialRulesRef.current;

      const actor = sender ?? {
        uniqueId: SIMULATED_FARM_VIEWERS[simCursorRef.current % SIMULATED_FARM_VIEWERS.length].viewerId,
        nickname:
          SIMULATED_FARM_VIEWERS[simCursorRef.current % SIMULATED_FARM_VIEWERS.length].displayName,
        avatarUrl:
          SIMULATED_FARM_VIEWERS[simCursorRef.current % SIMULATED_FARM_VIEWERS.length].avatarUrl,
      };
      if (!sender) simCursorRef.current += 1;

      const res = applyFarmLikes(
        worldRef.current,
        safeDelta,
        {
          viewerId: actor.uniqueId,
          username: actor.uniqueId,
          displayName: actor.nickname,
          avatarUrl: actor.avatarUrl ?? null,
        },
        nowMs,
        rules,
      );

      if (res.triggeredCount > 0) {
        pulseSocialHighlight('likes');
        triggerMobileHaptic([12, 20, 12]);
        farmFuryAudio.playSpeedEffect('slow');
        if (res.winnerTriggered) {
          farmFuryAudio.playVictoryFanfare(res.winnerTriggered);
        }
        if (!captureMode) {
          mirrorEventSeqRef.current += 1;
          lastMirroredActionRef.current = {
            seq: mirrorEventSeqRef.current,
            kind: 'likes',
            count: safeDelta,
            username: actor.uniqueId,
            displayName: actor.nickname,
            avatarUrl: actor.avatarUrl ?? null,
          };
        }
      }

      pushLiveInteractionSlot('like', {
        queueId: `like-${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
        senderNickname: actor.nickname,
        senderAvatarUrl: actor.avatarUrl ?? null,
        repeatCount: safeDelta,
        effectLabel:
          res.triggeredCount > 0
            ? `Lentidão -50% · +${res.appliedEggs} ovos`
            : `+${safeDelta} curtidas`,
        polarity: 'negative',
      });

      setSimLikeRankings((prev) =>
        applySimulatedRankingIncrement(
          prev,
          {
            uniqueId: actor.uniqueId,
            nickname: actor.nickname,
            avatarUrl: actor.avatarUrl ?? null,
          },
          safeDelta,
          nowMs,
        ),
      );

      syncHudNow();
    },
    [pushLiveInteractionSlot, syncHudNow],
  );

  const handleApplyShares = useCallback(
    (
      shareCount: number,
      sender?: { uniqueId: string; nickname: string; avatarUrl?: string | null },
    ) => {
      if (!Number.isFinite(shareCount) || shareCount <= 0) return;
      const safeCount = Math.max(1, Math.min(1_000, Math.round(shareCount)));
      farmFuryAudio.unlock();
      const nowMs = Date.now();
      const rules = socialRulesRef.current;

      const actor = sender ?? {
        uniqueId:
          SIMULATED_FARM_VIEWERS[(simCursorRef.current + 4) % SIMULATED_FARM_VIEWERS.length]
            .viewerId,
        nickname:
          SIMULATED_FARM_VIEWERS[(simCursorRef.current + 4) % SIMULATED_FARM_VIEWERS.length]
            .displayName,
        avatarUrl:
          SIMULATED_FARM_VIEWERS[(simCursorRef.current + 4) % SIMULATED_FARM_VIEWERS.length]
            .avatarUrl,
      };
      if (!sender) simCursorRef.current += 1;

      const res = applyFarmShares(
        worldRef.current,
        safeCount,
        {
          viewerId: actor.uniqueId,
          username: actor.uniqueId,
          displayName: actor.nickname,
          avatarUrl: actor.avatarUrl ?? null,
        },
        nowMs,
        rules,
      );

      if (res.triggeredCount > 0) {
        pulseSocialHighlight('shares');
        triggerMobileHaptic([10, 16, 16]);
        farmFuryAudio.playSpeedEffect('boost');
        if (res.winnerTriggered) {
          farmFuryAudio.playVictoryFanfare(res.winnerTriggered);
        }
        if (!captureMode) {
          mirrorEventSeqRef.current += 1;
          lastMirroredActionRef.current = {
            seq: mirrorEventSeqRef.current,
            kind: 'shares',
            count: safeCount,
            username: actor.uniqueId,
            displayName: actor.nickname,
            avatarUrl: actor.avatarUrl ?? null,
          };
        }
      }

      pushLiveInteractionSlot('share', {
        queueId: `share-${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
        senderNickname: actor.nickname,
        senderAvatarUrl: actor.avatarUrl ?? null,
        repeatCount: safeCount,
        effectLabel:
          res.triggeredCount > 0
            ? `Vel +50% · -${res.appliedEggs} ovos`
            : `Compartilhou (${res.remainingAccumulator}/${rules.shareThreshold})`,
        polarity: 'positive',
      });

      syncHudNow();
    },
    [pushLiveInteractionSlot, syncHudNow],
  );

  const handleSimulateFollow = useCallback(() => {
    const viewer = SIMULATED_FARM_VIEWERS[simCursorRef.current % SIMULATED_FARM_VIEWERS.length];
    simCursorRef.current += 1;
    triggerBarnAmbientCelebration(worldRef.current, 'follower');
    pushLiveInteractionSlot('follower', {
      queueId: `follow-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      senderNickname: viewer.displayName,
      senderAvatarUrl: viewer.avatarUrl,
      repeatCount: 1,
      effectLabel: 'Novo seguidor!',
      polarity: 'neutral',
    });
  }, [pushLiveInteractionSlot]);

  const handleSimulateMember = useCallback(() => {
    const viewer = SIMULATED_FARM_VIEWERS[simCursorRef.current % SIMULATED_FARM_VIEWERS.length];
    simCursorRef.current += 1;
    triggerBarnAmbientCelebration(worldRef.current, 'member');
    pushLiveInteractionSlot('member', {
      queueId: `member-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      senderNickname: viewer.displayName,
      senderAvatarUrl: viewer.avatarUrl,
      repeatCount: 1,
      effectLabel: 'Entrou na live',
      polarity: 'neutral',
    });
  }, [pushLiveInteractionSlot]);

  const handleStartMatch = useCallback(() => {
    farmFuryAudio.unlock();
    farmFuryAudio.startBarnAmbience();
    const w = worldRef.current;
    if (w.phase === 'title' || w.phase === 'paused') {
      w.phase = w.heroVictoryCountdownSec > 0 && w.eggCount <= w.minEggs ? 'hero_countdown' : 'playing';
      syncHudNow();
    }
  }, [syncHudNow]);

  const handleTogglePause = useCallback(() => {
    const w = worldRef.current;
    const phase = w.phase;
    if (phase === 'playing' || phase === 'hero_countdown') {
      w.phase = 'paused';
      if (document.pointerLockElement) {
        document.exitPointerLock?.();
      }
    } else if (phase === 'paused' || phase === 'title') {
      farmFuryAudio.unlock();
      w.phase = w.heroVictoryCountdownSec > 0 && w.eggCount <= w.minEggs ? 'hero_countdown' : 'playing';
    }
    syncHudNow();
  }, [syncHudNow]);

  const handleResetRound = useCallback(() => {
    farmFuryAudio.unlock();
    comboBurstTimersRef.current.forEach((id) => window.clearTimeout(id));
    comboBurstTimersRef.current = [];
    resetFarmFuryWorld(worldRef.current, {
      keepScoreboard: true,
      nextPhase: 'playing',
    });
    syncHudNow();
  }, [syncHudNow]);

  const handleFinishRound = useCallback(() => {
    farmFuryAudio.unlock();
    const winner = finishFarmRoundEarly(worldRef.current);
    farmFuryAudio.playVictoryFanfare(winner);
    syncHudNow();
  }, [syncHudNow]);

  const handleResetScoreboard = useCallback(() => {
    resetFarmScoreboard(worldRef.current);
    setSimCoinRankings([]);
    setSimLikeRankings([]);
    toast.success('Placar e rankings da partida zerados!');
    syncHudNow();
  }, [syncHudNow]);

  const handleToggleMute = useCallback(() => {
    const nextMuted = !farmFuryAudio.isMuted();
    farmFuryAudio.setMuted(nextMuted);
    setMuted(nextMuted);
  }, []);

  const handleChangeCameraMode = useCallback(
    (mode: FarmCameraMode) => {
      worldRef.current.cameraMode = mode;
      syncHudNow();
    },
    [syncHudNow],
  );

  const handleTogglePointerLock = useCallback(() => {
    setPointerLockNonce((n) => n + 1);
  }, []);

  const handleRecenterCamera = useCallback(() => {
    setRecenterNonce((n) => n + 1);
  }, []);

  const handleTestAudioSfx = useCallback((kind: FarmFuryAudioTestKind) => {
    farmFuryAudio.unlock();
    farmFuryAudio.startBarnAmbience();
    if (kind === 'chicken') {
      farmFuryAudio.playVillainAction(3, 1.5, 4);
    } else if (kind === 'footstep') {
      farmFuryAudio.playFootstep();
    } else if (kind === 'basket') {
      farmFuryAudio.playBasketCollect(1);
    } else if (kind === 'wheelbarrow') {
      farmFuryAudio.playHeroAction(1, 1);
    } else if (kind === 'broom') {
      farmFuryAudio.playHeroAction(2, 1);
    } else {
      farmFuryAudio.playRoosterCrow();
    }
  }, []);

  const handleSimulateComboBurst = useCallback(
    (team: FarmTeam) => {
      farmFuryAudio.unlock();
      const teamViewers = SIMULATED_FARM_VIEWERS.filter((v) => v.preferredTeam === team);
      const rules = team === 'villain' ? villainGiftRulesRef.current : heroGiftRulesRef.current;
      const sequence: Array<{ tier: FarmGiftTier; delayMs: number }> = [
        { tier: 1, delayMs: 0 },
        { tier: 1, delayMs: 240 },
        { tier: 2, delayMs: 480 },
        { tier: 2, delayMs: 720 },
        { tier: 3, delayMs: 960 },
      ];
      sequence.forEach((step, idx) => {
        const viewer = teamViewers[idx % teamViewers.length] ?? SIMULATED_FARM_VIEWERS[0];
        const rule = rules[step.tier - 1];
        const timerId = window.setTimeout(() => {
          handleApplyGift(
            {
              team,
              tier: step.tier,
              viewerId: viewer.viewerId,
              username: viewer.username,
              displayName: viewer.displayName,
              avatarUrl: viewer.avatarUrl,
              giftName: rule?.selectedGiftName || rule?.label,
              eggDeltaOverride: rule?.blockAmount,
              coins: rule?.minDiamonds,
            },
            rule,
          );
        }, step.delayMs);
        comboBurstTimersRef.current.push(timerId);
      });
    },
    [handleApplyGift],
  );

  useEffect(() => {
    return () => {
      farmFuryAudio.stopBarnAmbience();
      comboBurstTimersRef.current.forEach((id) => window.clearTimeout(id));
      comboBurstTimersRef.current = [];
      (Object.keys(slotCollapseTimersRef.current) as LiveInteractionCategory[]).forEach((cat) => {
        const timerId = slotCollapseTimersRef.current[cat];
        if (timerId !== null) window.clearTimeout(timerId);
      });
      if (highlightRuleTimerRef.current !== null) {
        window.clearTimeout(highlightRuleTimerRef.current);
      }
      if (highlightSocialTimerRef.current !== null) {
        window.clearTimeout(highlightSocialTimerRef.current);
      }
    };
  }, []);

  // Subscribe to real-time TikTok Live events (gifts, likes, shares, follows, member joins)
  useEffect(() => {
    if (!subscribeLiveEvents) return;
    const unsubscribe = subscribeLiveEvents((event) => {
      if (!eventDeduperRef.current.markIfNew(event.id)) return;

      const username =
        event.user?.uniqueId?.trim() || event.user?.nickname?.trim() || 'espectador';
      const displayName = event.user?.nickname?.trim() || username;
      const avatarUrl = event.user?.avatarUrl ?? null;

      if (event.type === 'gift') {
        const giftId =
          typeof event.meta?.giftId === 'number' && Number.isFinite(event.meta.giftId)
            ? event.meta.giftId
            : null;
        const giftName = event.meta?.giftName?.trim() || '';
        const unitCoins = Math.max(
          0,
          Number(event.meta?.unitDiamonds ?? event.meta?.diamondCount ?? 0),
        );
        const repeatCount = Math.max(
          1,
          Number(event.meta?.deltaCount ?? event.meta?.repeatCount ?? 1),
        );

        // STRICT RULE: Only gifts explicitly registered in Fúria na Granja's cards may trigger interactions!
        // Any unregistered gift (e.g. 1000-coin Galaxy, 5-coin Panda, etc.) is completely ignored.
        const matchedRule = matchRegisteredFarmGiftRule(giftRulesRef.current, {
          giftId,
          giftName,
          diamondCount: unitCoins > 0 ? unitCoins : null,
        });

        if (!matchedRule) {
          return;
        }

        const team: FarmTeam = matchedRule.side === 'destroyers' ? 'villain' : 'hero';
        const sideList =
          team === 'villain' ? villainGiftRulesRef.current : heroGiftRulesRef.current;
        const idx = sideList.findIndex((r) => r.id === matchedRule.id);
        const tier = (Math.min(6, Math.max(1, (idx >= 0 ? idx : 0) + 1)) as FarmGiftTier);
        handleApplyGift(
          {
            team,
            tier,
            viewerId: username.toLowerCase(),
            username,
            displayName,
            avatarUrl,
            giftName: matchedRule.selectedGiftName || giftName || matchedRule.label,
            repeatCount,
            eggDeltaOverride: matchedRule.blockAmount,
            coins: matchedRule.minDiamonds,
          },
          matchedRule,
        );
        return;
      }

      if (event.type === 'like') {
        const likeDelta = Math.max(1, Number(event.meta?.likeCount ?? 1));
        handleApplyLikes(likeDelta, {
          uniqueId: username.toLowerCase(),
          nickname: displayName,
          avatarUrl,
        });
        return;
      }

      if (event.type === 'social') {
        const displayType = String(event.meta?.socialAction ?? event.message ?? '').toLowerCase();
        if (displayType.includes('share') || displayType.includes('compartilh')) {
          handleApplyShares(1, {
            uniqueId: username.toLowerCase(),
            nickname: displayName,
            avatarUrl,
          });
        } else {
          triggerBarnAmbientCelebration(worldRef.current, 'follower');
          pushLiveInteractionSlot('follower', {
            queueId: `follow-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            senderNickname: displayName,
            senderAvatarUrl: avatarUrl,
            repeatCount: 1,
            effectLabel: 'Novo seguidor!',
            polarity: 'neutral',
          });
        }
        return;
      }

      if (event.type === 'member') {
        triggerBarnAmbientCelebration(worldRef.current, 'member');
        pushLiveInteractionSlot('member', {
          queueId: `member-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          senderNickname: displayName,
          senderAvatarUrl: avatarUrl,
          repeatCount: 1,
          effectLabel: 'Entrou na live',
          polarity: 'neutral',
        });
      }
    });
    return unsubscribe;
  }, [subscribeLiveEvents, handleApplyGift, handleApplyLikes, handleApplyShares, pushLiveInteractionSlot]);

  // Expose window.FarmFuryBridge STRICTLY ONLY for verified Admins (never normal users!)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!isAdmin) {
      delete window.FarmFuryBridge;
      return;
    }
    window.FarmFuryBridge = {
      sendGift: (rawInput: FarmGiftInput) => {
        if (!rawInput || typeof rawInput !== 'object') return;
        const raw = rawInput as unknown as Record<string, unknown>;
        const team: FarmTeam =
          raw.team === 'villain' || raw.team === 'hero'
            ? raw.team
            : raw.side === 'villain' || raw.side === 'destroyers'
              ? 'villain'
              : 'hero';
        const tierNum = Number(raw.tier ?? 1);
        const tier = (Math.min(6, Math.max(1, Number.isFinite(tierNum) ? Math.round(tierNum) : 1))) as FarmGiftTier;
        const rawName = String(
          raw.username ?? raw.displayName ?? raw.senderName ?? raw.viewerId ?? 'espectador',
        ).trim();
        const username = rawName.replace(/^@+/, '').slice(0, 64) || 'espectador';
        const rawRepeat = typeof raw.repeatCount === 'number' && Number.isFinite(raw.repeatCount)
          ? Math.max(1, Math.min(50, Math.round(raw.repeatCount)))
          : 1;
        const rawEggOverride =
          typeof raw.eggDeltaOverride === 'number' &&
          Number.isFinite(raw.eggDeltaOverride) &&
          raw.eggDeltaOverride > 0
            ? Math.min(20_000, Math.round(raw.eggDeltaOverride))
            : undefined;
        const rawCoins =
          typeof raw.coins === 'number' && Number.isFinite(raw.coins) && raw.coins >= 0
            ? Math.min(100_000, Math.round(raw.coins))
            : typeof raw.coinValue === 'number' && Number.isFinite(raw.coinValue) && raw.coinValue >= 0
              ? Math.min(100_000, Math.round(raw.coinValue))
              : undefined;
        handleApplyGift({
          team,
          tier,
          viewerId: String(raw.viewerId ?? username.toLowerCase()).slice(0, 64),
          username,
          displayName: String(raw.displayName ?? raw.senderName ?? username).slice(0, 64),
          avatarUrl: typeof raw.avatarUrl === 'string' ? raw.avatarUrl.slice(0, 512) : null,
          giftName: typeof raw.giftName === 'string' ? raw.giftName.slice(0, 64) : undefined,
          repeatCount: rawRepeat,
          eggDeltaOverride: rawEggOverride,
          coins: rawCoins,
        });
      },
      sendLikes: (count: number) => handleApplyLikes(count),
      sendShares: (count: number) => handleApplyShares(count),
      resetRound: () => handleResetRound(),
      getSnapshot: () => buildFarmHudSnapshot(worldRef.current, Date.now()),
    };
    return () => {
      delete window.FarmFuryBridge;
    };
  }, [isAdmin, handleApplyGift, handleApplyLikes, handleApplyShares, handleResetRound]);

  // Keyboard shortcuts (Enter/Space start/restart, P/Escape pause, M mute)
  useEffect(() => {
    if (captureMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        handleToggleMute();
      } else if (e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        handleTogglePause();
      } else if (
        e.key === 'Escape' &&
        (worldRef.current.phase === 'playing' || worldRef.current.phase === 'hero_countdown')
      ) {
        if (!document.pointerLockElement) {
          e.preventDefault();
          handleTogglePause();
        }
      } else if (e.key === 'Enter' || e.key === ' ') {
        if (worldRef.current.phase === 'title') {
          e.preventDefault();
          handleStartMatch();
        } else if (worldRef.current.phase === 'victory') {
          e.preventDefault();
          handleResetRound();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [captureMode, handleToggleMute, handleTogglePause, handleStartMatch, handleResetRound]);

  // Publish compact live state to `/live/furia-na-granja` Browser Source mirror
  useLiveMirrorPublisher({
    gameId: 'farm-fury',
    enabled: !captureMode && !standaloneSimMode,
    authToken,
    accountId,
    username: activeUsername,
    getState: () => {
      const w = worldRef.current;
      return {
        phase: w.phase,
        winner: w.winner,
        winReason: w.winReason,
        victoryCountdownSec: w.victoryCountdownSec,
        heroVictoryCountdownSec: w.heroVictoryCountdownSec,
        eggCount: w.eggCount,
        roundNumber: w.roundNumber,
        victoryCount: w.victoryCount,
        villainRoundWins: w.villainRoundWins,
        heroRoundWins: w.heroRoundWins,
        totalVillainEggs: w.totalVillainEggs,
        totalHeroEggs: w.totalHeroEggs,
        slowEffectTimerSec: w.slowEffectTimerSec,
        speedBoostTimerSec: w.speedBoostTimerSec,
        maxSessionCombo: w.maxSessionCombo,
        topVillains: w.topVillains.slice(0, 5),
        topHeroes: w.topHeroes.slice(0, 5),
        lastActionEvent: lastMirroredActionRef.current,
      };
    },
    deps: [
      hud.eggCount,
      hud.phase,
      hud.winner,
      hud.victoryCountdownSec,
      hud.heroVictoryCountdownSec,
      hud.roundNumber,
      hud.victoryCount,
      hud.villainRoundWins,
      hud.heroRoundWins,
      hud.totalVillainEggs,
      hud.totalHeroEggs,
      hud.slowRemainingSec,
      hud.speedBoostRemainingSec,
    ],
    intervalMs: 750,
  });

  // Apply mirrored Studio state when running inside clean `/live/furia-na-granja` capture mode
  useEffect(() => {
    if (!captureMode || !mirrorState) return;
    const w = worldRef.current;
    if (typeof mirrorState.eggCount === 'number' && Number.isFinite(mirrorState.eggCount)) {
      w.eggCount = Math.max(w.minEggs, Math.min(w.maxEggs, Math.round(mirrorState.eggCount)));
    }
    if (
      mirrorState.phase === 'title' ||
      mirrorState.phase === 'playing' ||
      mirrorState.phase === 'hero_countdown' ||
      mirrorState.phase === 'paused' ||
      mirrorState.phase === 'victory'
    ) {
      w.phase = mirrorState.phase;
    }
    if (mirrorState.winner === 'villain' || mirrorState.winner === 'hero' || mirrorState.winner === null) {
      w.winner = mirrorState.winner;
    }
    if (typeof mirrorState.winReason === 'string' || mirrorState.winReason === null) {
      w.winReason = mirrorState.winReason;
    }
    if (
      typeof mirrorState.victoryCountdownSec === 'number' &&
      Number.isFinite(mirrorState.victoryCountdownSec)
    ) {
      w.victoryCountdownSec = Math.max(0, Math.min(10, mirrorState.victoryCountdownSec));
    }
    if (
      typeof mirrorState.heroVictoryCountdownSec === 'number' &&
      Number.isFinite(mirrorState.heroVictoryCountdownSec)
    ) {
      w.heroVictoryCountdownSec = Math.max(0, Math.min(10, mirrorState.heroVictoryCountdownSec));
    }
    if (typeof mirrorState.roundNumber === 'number' && Number.isFinite(mirrorState.roundNumber)) {
      w.roundNumber = Math.max(1, Math.round(mirrorState.roundNumber));
    }
    if (typeof mirrorState.victoryCount === 'number' && Number.isFinite(mirrorState.victoryCount)) {
      w.victoryCount = Math.max(0, Math.round(mirrorState.victoryCount));
    }
    if (
      typeof mirrorState.villainRoundWins === 'number' &&
      Number.isFinite(mirrorState.villainRoundWins)
    ) {
      w.villainRoundWins = Math.max(0, Math.round(mirrorState.villainRoundWins));
    }
    if (
      typeof mirrorState.heroRoundWins === 'number' &&
      Number.isFinite(mirrorState.heroRoundWins)
    ) {
      w.heroRoundWins = Math.max(0, Math.round(mirrorState.heroRoundWins));
    }
    if (
      typeof mirrorState.totalVillainEggs === 'number' &&
      Number.isFinite(mirrorState.totalVillainEggs)
    ) {
      w.totalVillainEggs = Math.max(0, Math.round(mirrorState.totalVillainEggs));
    }
    if (
      typeof mirrorState.totalHeroEggs === 'number' &&
      Number.isFinite(mirrorState.totalHeroEggs)
    ) {
      w.totalHeroEggs = Math.max(0, Math.round(mirrorState.totalHeroEggs));
    }
    if (
      typeof mirrorState.slowEffectTimerSec === 'number' &&
      Number.isFinite(mirrorState.slowEffectTimerSec)
    ) {
      w.slowEffectTimerSec = Math.max(0, Math.min(60, mirrorState.slowEffectTimerSec));
    }
    if (
      typeof mirrorState.speedBoostTimerSec === 'number' &&
      Number.isFinite(mirrorState.speedBoostTimerSec)
    ) {
      w.speedBoostTimerSec = Math.max(0, Math.min(60, mirrorState.speedBoostTimerSec));
    }
    if (mirrorState.maxSessionCombo && typeof mirrorState.maxSessionCombo === 'object') {
      w.maxSessionCombo = mirrorState.maxSessionCombo as FarmFuryWorldState['maxSessionCombo'];
    }
    if (Array.isArray(mirrorState.topVillains)) {
      w.topVillains = mirrorState.topVillains as FarmFuryWorldState['topVillains'];
    }
    if (Array.isArray(mirrorState.topHeroes)) {
      w.topHeroes = mirrorState.topHeroes as FarmFuryWorldState['topHeroes'];
    }

    // Replay visual 3D action (chickens, farmers, shockwaves, HUD highlight) when driven by Studio mirror
    const mirroredAction = mirrorState.lastActionEvent as Record<string, unknown> | null | undefined;
    if (
      mirroredAction &&
      typeof mirroredAction === 'object' &&
      typeof mirroredAction.seq === 'number' &&
      Number.isFinite(mirroredAction.seq) &&
      mirroredAction.seq > lastAppliedMirrorSeqRef.current
    ) {
      lastAppliedMirrorSeqRef.current = mirroredAction.seq;
      const savedEggCount = w.eggCount;
      const savedVillainTotal = w.totalVillainEggs;
      const savedHeroTotal = w.totalHeroEggs;
      if (mirroredAction.kind === 'gift') {
        const mTeam: FarmTeam = mirroredAction.team === 'villain' ? 'villain' : 'hero';
        const mTier = Math.min(6, Math.max(1, Math.round(Number(mirroredAction.tier ?? 1)))) as FarmGiftTier;
        const sideList =
          mTeam === 'villain' ? villainGiftRulesRef.current : heroGiftRulesRef.current;
        const matchedRule = sideList[mTier - 1];
        handleApplyGift(
          {
            team: mTeam,
            tier: mTier,
            viewerId: String(mirroredAction.viewerId ?? 'espectador'),
            username: String(mirroredAction.username ?? 'espectador'),
            displayName: String(mirroredAction.displayName ?? mirroredAction.username ?? 'espectador'),
            avatarUrl: typeof mirroredAction.avatarUrl === 'string' ? mirroredAction.avatarUrl : null,
            giftName: typeof mirroredAction.giftName === 'string' ? mirroredAction.giftName : undefined,
            repeatCount: Math.max(1, Math.round(Number(mirroredAction.repeatCount ?? 1))),
            eggDeltaOverride:
              typeof mirroredAction.eggDeltaOverride === 'number'
                ? mirroredAction.eggDeltaOverride
                : undefined,
            coins: typeof mirroredAction.coins === 'number' ? mirroredAction.coins : undefined,
          },
          matchedRule,
        );
      } else if (mirroredAction.kind === 'likes') {
        handleApplyLikes(Math.max(1, Math.round(Number(mirroredAction.count ?? 100))), {
          uniqueId: String(mirroredAction.username ?? 'comunidade'),
          nickname: String(mirroredAction.displayName ?? 'Comunidade'),
          avatarUrl: typeof mirroredAction.avatarUrl === 'string' ? mirroredAction.avatarUrl : null,
        });
      } else if (mirroredAction.kind === 'shares') {
        handleApplyShares(Math.max(1, Math.round(Number(mirroredAction.count ?? 3))), {
          uniqueId: String(mirroredAction.username ?? 'comunidade'),
          nickname: String(mirroredAction.displayName ?? 'Comunidade'),
          avatarUrl: typeof mirroredAction.avatarUrl === 'string' ? mirroredAction.avatarUrl : null,
        });
      }
      // Reconcile authoritative numeric totals from Studio mirror after spawning 3D visual action
      if (typeof mirrorState.eggCount === 'number' && Number.isFinite(mirrorState.eggCount)) {
        w.eggCount = savedEggCount;
      }
      if (typeof mirrorState.totalVillainEggs === 'number' && Number.isFinite(mirrorState.totalVillainEggs)) {
        w.totalVillainEggs = savedVillainTotal;
      }
      if (typeof mirrorState.totalHeroEggs === 'number' && Number.isFinite(mirrorState.totalHeroEggs)) {
        w.totalHeroEggs = savedHeroTotal;
      }
    }

    syncHudNow();
  }, [captureMode, handleApplyGift, handleApplyLikes, handleApplyShares, mirrorState, syncHudNow]);

  const handleCopyTikTokLink = useCallback(async () => {
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://leveluplive.com.br';
    const url = buildGameLiveBroadcastUrl({
      origin,
      gameId: 'farm-fury',
      tiktokUsername: activeUsername,
      accountId,
    });
    const ok = await copyLiveUrlToClipboard(url);
    if (ok) {
      setCopiedLiveLink(true);
      toast.success('Link exclusivo 9:16 do Fúria na Granja 3D copiado!');
      window.setTimeout(() => setCopiedLiveLink(false), 3000);
    } else {
      toast.error('Não foi possível copiar automaticamente.');
    }
  }, [activeUsername, accountId]);

  const handleToggleCameraMode = useCallback(() => {
    const nextMode: FarmCameraMode = worldRef.current.cameraMode === 'auto' ? 'free' : 'auto';
    handleChangeCameraMode(nextMode);
  }, [handleChangeCameraMode]);

  const handleBasketCollected = useCallback(
    (collectedCount: number, winnerTriggered: FarmWinner | null) => {
      farmFuryAudio.unlock();
      farmFuryAudio.playBasketCollect(collectedCount);
      if (winnerTriggered) {
        farmFuryAudio.playVictoryFanfare(winnerTriggered);
        syncHudNow();
      }
    },
    [syncHudNow],
  );

  const handlePlayerFootstep = useCallback(() => {
    farmFuryAudio.playFootstep();
  }, []);

  const handleVictoryTriggered = useCallback(
    (winner: FarmWinner) => {
      farmFuryAudio.playVictoryFanfare(winner);
      syncHudNow();
    },
    [syncHudNow],
  );

  const handleToggleFullscreen = useCallback(() => {
    if (isFullscreen && onExitFullscreen) {
      onExitFullscreen();
    } else if (!isFullscreen && onEnterFullscreen) {
      onEnterFullscreen();
    } else {
      setLocalFullscreen((prev) => !prev);
    }
  }, [isFullscreen, onEnterFullscreen, onExitFullscreen]);

  const pickerRule = useMemo(
    () => giftRules.find((r) => r.id === pickerRuleId) ?? null,
    [giftRules, pickerRuleId],
  );

  const handlePickGiftForRule = useCallback(
    (gift: NormalizedTikTokGift) => {
      if (!pickerRule) return;
      const validation = validateAndApplyGiftSwapToCommunityRule(pickerRule, gift);
      if (!validation.ok) {
        toast.error(validation.error);
        return;
      }
      setLocalOverrides((prev) => ({
        ...prev,
        [pickerRule.id]: validation.overridePatch,
      }));
      setPickerRuleId(null);
      toast.success(`Presente "${gift.name}" aplicado em Fúria na Granja!`);
    },
    [pickerRule],
  );

  const cameraLayout = resolveGameCameraLayout(
    'farm-fury',
    Boolean(camera?.enabled && !captureMode),
  );
  const showSplitCameraTop = cameraLayout.isSplitTop && !studioGameLayout?.enabled;

  const renderGiftPickerModal = () =>
    pickerRule ? (
      <TowerGiftPickerModal
        open={Boolean(pickerRule)}
        onOpenChange={(open) => {
          if (!open) setPickerRuleId(null);
        }}
        sideLabel={pickerRule.side === 'destroyers' ? 'Vilões (+ Ovos)' : 'Heróis (- Ovos)'}
        sidePolarity={pickerRule.side === 'destroyers' ? 'negative' : 'positive'}
        slotLabel={pickerRule.label}
        currentSelectedId={pickerRule.selectedGiftId}
        lockedDiamondCount={pickerRule.minDiamonds}
        fixedPoints={pickerRule.blockAmount}
        categoryLabel={`${pickerRule.minDiamonds} ${pickerRule.minDiamonds === 1 ? 'moeda' : 'moedas'}`}
        catalog={catalogGifts}
        loading={catalogLoading}
        error={catalogError}
        onRefreshCatalog={() => {
          void handleRefreshCatalog();
        }}
        onPickGift={handlePickGiftForRule}
      />
    ) : null;

  const renderStageViewport = () => (
    <div
      data-testid="farm-fury-stage-9x16"
      className={`relative overflow-hidden bg-[#0B1224] flex flex-col ${
        captureMode || effectiveFullscreen
          ? 'w-full h-full'
          : 'w-[min(100%,432px,calc(78dvh*9/16))] sm:w-[min(100%,432px,calc(820px*9/16))] aspect-[9/16] rounded-3xl border-[3px] border-amber-500/50 shadow-[0_24px_60px_rgba(0,0,0,0.65)]'
      }`}
    >
      {showSplitCameraTop && camera && (
        <div
          style={{ height: `${cameraLayout.splitHeightPct}%` }}
          className="relative w-full shrink-0 border-b-2 border-amber-400/50"
        >
          <LiveCameraStage
            camera={camera}
            username={activeUsername}
            liveStatus={status}
            compact
            onExitFullscreen={effectiveFullscreen ? handleToggleFullscreen : undefined}
          />
        </div>
      )}

      <div
        style={showSplitCameraTop ? { height: `${cameraLayout.gameHeightPct}%` } : undefined}
        className="relative w-full flex-1 min-h-0 overflow-hidden"
      >
        <FarmFuryCanvas3D
          worldRef={worldRef}
          captureMode={captureMode}
          isPlaying={hud.phase === 'playing' || hud.phase === 'hero_countdown'}
          cameraMode={hud.cameraMode}
          muted={muted}
          recenterNonce={recenterNonce}
          pointerLockNonce={pointerLockNonce}
          onHudTick={syncHudNow}
          onPointerLockChange={setPointerLocked}
          onBasketCollected={handleBasketCollected}
          onPlayerFootstep={handlePlayerFootstep}
          onVictoryTriggered={handleVictoryTriggered}
          onToggleCameraMode={handleToggleCameraMode}
          onRecenterCamera={handleRecenterCamera}
          onToggleMute={handleToggleMute}
        />

        <FarmFuryHud
          hud={hud}
          isFullscreen={effectiveFullscreen}
          isCameraSplitActive={showSplitCameraTop}
          captureMode={captureMode}
          livepixPublicAddress={livepixPublicAddress}
          liveControlButtons={liveControlButtons}
          studioGameLayout={studioGameLayout}
          onQuickSwapGiftRule={(ruleId) => setPickerRuleId(ruleId)}
          liveLikeRankings={effectiveLikeRankings}
          liveCoinRankings={effectiveCoinRankings}
          liveMaxLoveCombo={maxLoveCombo}
          villainGiftRules={villainGiftRules}
          heroGiftRules={heroGiftRules}
          socialRules={socialRules}
          liveInteractionSlots={liveInteractionSlots}
          expandedSlotIds={expandedSlotIds}
          highlightedRuleId={highlightedRuleId}
          highlightedSocialKind={highlightedSocialKind}
          onStartMatch={handleStartMatch}
          onTogglePause={handleTogglePause}
          onResetRound={handleResetRound}
          onToggleFullscreen={!captureMode ? handleToggleFullscreen : undefined}
          onBackToGames={onBackToGames}
        />

        {!captureMode && (
          <StudioFloatingCameraOverlay
            layout={studioGameLayout}
            gameId="farm-fury"
            camera={camera}
            username={activeUsername}
            liveStatus={status}
          />
        )}

        {livepixSettings && !captureMode && (
          <LivePixWidgetOverlay
            settings={livepixSettings}
            reloadNonce={livepixReloadNonce}
            studioGameLayout={studioGameLayout}
            gameId="farm-fury"
            screenAspect="9:16"
            compact
          />
        )}
      </div>
    </div>
  );

  // Pure 9:16 Capture Mode for TikTok LIVE Studio Browser Source
  if (captureMode) {
    return <div className="w-full h-full overflow-hidden">{renderStageViewport()}</div>;
  }

  // Fullscreen Studio Mode (mobile-first 100dvh + safe-area insets + active gift picker)
  if (effectiveFullscreen) {
    return (
      <div className="fixed inset-0 z-50 h-[100dvh] bg-[#090C15] flex items-center justify-center p-0 sm:p-2 pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)]">
        <div className="h-full w-full sm:w-auto sm:aspect-[9/16] max-w-full overflow-hidden">
          {renderStageViewport()}
        </div>
        {renderGiftPickerModal()}
      </div>
    );
  }

  // Standalone Simulator Showcase is strictly gated to verified Admins only
  if (standaloneSimMode && isAdmin) {
    return (
      <div className="min-h-screen w-full bg-[#090C15] text-slate-100 py-4 px-3 sm:px-6 overflow-y-auto">
        <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-[432px_minmax(0,1fr)] gap-6 items-start justify-items-center">
          {renderStageViewport()}
          <div className="w-full max-w-[520px] space-y-4">
            <div className="rounded-2xl border border-amber-500/30 bg-[#161D31] px-4 py-3">
              <p className="text-[11px] font-black uppercase tracking-[0.2em] text-[#FFC83D]">
                GALINHEIRO 3D · PADRÃO TORRE DA COMUNIDADE · 9:16
              </p>
              <h1 className="font-display text-2xl font-black text-white mt-0.5">
                Fúria na Granja: Heróis vs. Vilões
              </h1>
              <p className="text-xs text-slate-300 mt-1">
                10.000 ovos espalhados por todo o celeiro · 100 curtidas (-50% vel / +5 ovos) · 3
                compartilhamentos (+50% vel / -5 ovos) · Disputa 0 ou 20.000 ovos.
              </p>
            </div>

            <FarmFurySimPanel
              hud={hud}
              muted={muted}
              pointerLocked={pointerLocked}
              liveConnected={status === 'connected'}
              liveUsername={activeUsername}
              villainGiftRules={villainGiftRules}
              heroGiftRules={heroGiftRules}
              socialRules={socialRules}
              onSimulateGift={handleApplyGift}
              onSimulateComboBurst={handleSimulateComboBurst}
              onSimulateLikes={(n) => handleApplyLikes(n)}
              onSimulateShares={(n) => handleApplyShares(n)}
              onSimulateFollow={handleSimulateFollow}
              onSimulateMember={handleSimulateMember}
              onChangeCameraMode={handleChangeCameraMode}
              onTogglePointerLock={handleTogglePointerLock}
              onRecenterCamera={handleRecenterCamera}
              onTestAudioSfx={handleTestAudioSfx}
              onTogglePause={handleTogglePause}
              onResetRound={handleResetRound}
              onToggleMute={handleToggleMute}
            />
          </div>
        </div>
      </div>
    );
  }

  // Full Studio View (100% standardized with CommunityTowerGameView)
  return (
    <section
      data-testid="farm-fury-game-view"
      aria-label="Fúria na Granja: Heróis vs. Vilões 3D"
      className="space-y-4 pb-6"
    >
      <GameTabHeader
        title="Fúria na Granja: Heróis vs. Vilões (3D)"
        subtitle="Disputa 3D no Galinheiro · 10.000/10.000 ovos · Aspirador de Ovos em Tempo Real"
        status={status}
        activeUsername={activeUsername}
        onBackToGames={onBackToGames}
        backButtonTestId="farm-fury-back-btn"
        statusTestId="farm-fury-live-status"
        onCopyTikTokLiveLink={() => void handleCopyTikTokLink()}
        copiedLiveLink={copiedLiveLink}
        copyLinkTestId="farm-fury-copy-live-link-btn"
        onEnterFullscreen={onEnterFullscreen}
        fullscreenTestId="farm-fury-fullscreen-btn"
        camera={camera}
        cameraPresetSpec={cameraLayout.preset.shortSpec}
        cameraToggleTestId="farm-fury-camera-toggle-btn"
        controls={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label={hud.phase === 'paused' ? 'Retomar jogo' : 'Pausar jogo'}
              onClick={handleTogglePause}
            >
              {hud.phase === 'paused' ? (
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Pause className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label={muted ? 'Ativar som' : 'Desativar som'}
              onClick={handleToggleMute}
            >
              {muted ? (
                <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="farm-finish-round-btn"
              onClick={handleFinishRound}
            >
              <Flag className="w-3.5 h-3.5 mr-1 text-amber-300" aria-hidden="true" />
              Encerrar Rodada
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="farm-reset-scoreboard-btn"
              onClick={handleResetScoreboard}
            >
              Zerar Placar
            </Button>
          </>
        }
        controlsRight={
          <Button
            type="button"
            variant={showRulesDrawer ? 'primary' : 'outline'}
            size="sm"
            data-testid="farm-open-rules-btn"
            onClick={() => setShowRulesDrawer((v) => !v)}
          >
            <Settings2 className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
            Configurações e Presentes
          </Button>
        }
        isAdmin={isAdmin}
        adminTestBarTestId="farm-admin-sim-toolbar"
        adminTestBar={
          <>
            <Button
              type="button"
              variant={showAdminSimDrawer ? 'primary' : 'outline'}
              size="sm"
              data-testid="farm-admin-toggle-sim-drawer"
              onClick={() => setShowAdminSimDrawer((v) => !v)}
            >
              <Sparkles className="w-3.5 h-3.5 mr-1 text-amber-300" aria-hidden="true" />
              {showAdminSimDrawer ? 'Fechar Simulador ADM' : 'Abrir Simulador ADM'}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="farm-admin-sim-likes"
              onClick={() => handleApplyLikes(socialRules.likesThreshold)}
            >
              <Snowflake className="w-3.5 h-3.5 mr-1 text-sky-300" aria-hidden="true" />
              +{socialRules.likesThreshold} Curtidas
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="farm-admin-sim-shares"
              onClick={() => handleApplyShares(socialRules.shareThreshold)}
            >
              <Zap className="w-3.5 h-3.5 mr-1 text-emerald-300" aria-hidden="true" />
              +{socialRules.shareThreshold} Compartilh.
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleSimulateFollow}
            >
              <UserPlus className="w-3.5 h-3.5 mr-1 text-slate-300" aria-hidden="true" />
              Novo Seguidor
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleSimulateMember}
            >
              <Users className="w-3.5 h-3.5 mr-1 text-sky-300" aria-hidden="true" />
              Entrou na Live
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleResetRound}
            >
              <RotateCcw className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
              Reiniciar
            </Button>
          </>
        }
        headerTestId="farm-fury-header"
      />

      {/* Rules & Isolated Per-Game Gift Overrides Drawer (Torre da Comunidade standard) */}
      {showRulesDrawer && (
        <section
          data-testid="farm-rules-panel"
          className="rounded-2xl border border-white/10 bg-[#161D31] p-4 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-black text-white">Configurações e Presentes</h2>
              <p className="text-xs text-slate-400">
                Personalize os presentes dos Vilões (+ ovos) e Heróis (- ovos) seguindo o padrão da
                plataforma.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={catalogLoading}
                onClick={() => void handleRefreshCatalog(true)}
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 mr-1 ${catalogLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                Atualizar Catálogo
              </Button>
              {onOpenLiveConfig && (
                <Button type="button" variant="primary" size="sm" onClick={onOpenLiveConfig}>
                  <Sparkles className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
                  Editar Globais no Studio
                </Button>
              )}
              {Object.keys(localOverrides).length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setLocalOverrides({})}
                >
                  Restaurar Padrão Global
                </Button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="rounded-xl border border-rose-500/30 bg-rose-950/25 p-3 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-black text-rose-200 flex items-center gap-1">
                  <Snowflake className="w-3.5 h-3.5" aria-hidden="true" />
                  Vilões • Velocidade -50% (5s) e +{socialRules.likesEggs} ovos
                </p>
                <p className="text-[11px] text-slate-300">
                  A cada {socialRules.likesThreshold} curtidas o boneco fica 50% mais lento e
                  adiciona {socialRules.likesEggs} ovos
                </p>
              </div>
              <input
                type="number"
                min={10}
                max={500}
                aria-label="Curtidas necessárias"
                value={socialRules.likesThreshold}
                onChange={(e) => {
                  const rawVal = Number(e.target.value);
                  const nextVal = Number.isFinite(rawVal)
                    ? Math.min(500, Math.max(10, Math.round(rawVal)))
                    : 100;
                  setSocialRules((prev) => ({
                    ...prev,
                    likesThreshold: nextVal,
                  }));
                }}
                className="w-20 min-h-[44px] sm:min-h-[34px] rounded-lg border border-rose-400/40 bg-[#090C15] px-2 py-1 text-base sm:text-xs font-bold text-rose-200 text-center shrink-0"
              />
            </div>

            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/25 p-3 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-black text-emerald-200 flex items-center gap-1">
                  <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Heróis • Velocidade +50% (5s) e -{socialRules.shareEggs} ovos
                </p>
                <p className="text-[11px] text-slate-300">
                  A cada {socialRules.shareThreshold}{' '}
                  {socialRules.shareThreshold === 1 ? 'compartilhamento' : 'compartilhamentos'} o
                  boneco fica 50% mais rápido e retira {socialRules.shareEggs} ovos
                </p>
              </div>
              <input
                type="number"
                min={1}
                max={50}
                aria-label="Compartilhamentos necessários"
                value={socialRules.shareThreshold}
                onChange={(e) => {
                  const rawVal = Number(e.target.value);
                  const nextVal = Number.isFinite(rawVal)
                    ? Math.min(50, Math.max(1, Math.round(rawVal)))
                    : 3;
                  setSocialRules((prev) => ({
                    ...prev,
                    shareThreshold: nextVal,
                  }));
                }}
                className="w-20 min-h-[44px] sm:min-h-[34px] rounded-lg border border-emerald-400/40 bg-[#090C15] px-2 py-1 text-base sm:text-xs font-bold text-emerald-200 text-center shrink-0"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <p className="text-xs font-black uppercase text-[#FF8FA3]">Vilões (+ Ovos)</p>
              {villainGiftRules.map((rule, idx) => (
                <div
                  key={rule.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/25 bg-[#090C15] px-3 py-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FarmRuleGiftThumb
                      imageUrl={rule.selectedGiftImageUrl}
                      alt={rule.selectedGiftName || VILLAIN_GIFT_TIERS[idx]?.name || 'Presente Vilão'}
                      tone="rose"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">
                        {rule.selectedGiftName || VILLAIN_GIFT_TIERS[idx]?.name}
                      </p>
                      <p className="text-[10px] font-mono text-slate-400">
                        {rule.minDiamonds} {rule.minDiamonds === 1 ? 'moeda' : 'moedas'} · +
                        {rule.blockAmount.toLocaleString('pt-BR')} ovos
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setPickerRuleId(rule.id)}
                  >
                    Trocar
                  </Button>
                </div>
              ))}
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-black uppercase text-[#7CF3B8]">Heróis (- Ovos)</p>
              {heroGiftRules.map((rule, idx) => (
                <div
                  key={rule.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/25 bg-[#090C15] px-3 py-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FarmRuleGiftThumb
                      imageUrl={rule.selectedGiftImageUrl}
                      alt={rule.selectedGiftName || HERO_GIFT_TIERS[idx]?.name || 'Presente Herói'}
                      tone="emerald"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">
                        {rule.selectedGiftName || HERO_GIFT_TIERS[idx]?.name}
                      </p>
                      <p className="text-[10px] font-mono text-slate-400">
                        {rule.minDiamonds} {rule.minDiamonds === 1 ? 'moeda' : 'moedas'} · -
                        {rule.blockAmount.toLocaleString('pt-BR')} ovos
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setPickerRuleId(rule.id)}
                  >
                    Trocar
                  </Button>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Strictly Admin-Only Collapsible Simulator Panel (ZERO access for regular users!) */}
      {isAdmin && showAdminSimDrawer && (
        <FarmFurySimPanel
          hud={hud}
          muted={muted}
          pointerLocked={pointerLocked}
          liveConnected={status === 'connected'}
          liveUsername={activeUsername}
          villainGiftRules={villainGiftRules}
          heroGiftRules={heroGiftRules}
          socialRules={socialRules}
          onSimulateGift={handleApplyGift}
          onSimulateComboBurst={handleSimulateComboBurst}
          onSimulateLikes={(n) => handleApplyLikes(n)}
          onSimulateShares={(n) => handleApplyShares(n)}
          onSimulateFollow={handleSimulateFollow}
          onSimulateMember={handleSimulateMember}
          onChangeCameraMode={handleChangeCameraMode}
          onTogglePointerLock={handleTogglePointerLock}
          onRecenterCamera={handleRecenterCamera}
          onTestAudioSfx={handleTestAudioSfx}
          onTogglePause={handleTogglePause}
          onResetRound={handleResetRound}
          onToggleMute={handleToggleMute}
        />
      )}

      {/* Standardized Centered 9:16 3D Stage (matches Batle Tik Tok, Torre da Comunidade & Torre Espiral) */}
      <div className="w-full flex justify-center">{renderStageViewport()}</div>

      {/* Standardized Game Info & Quick Rules Card */}
      <GameStudioInfoCard
        gameTitle="Fúria na Granja: Heróis vs. Vilões (3D)"
        aspectBadge="9:16 Vertical · 3D"
        objective="A partida começa com 10.000/10.000 ovos espalhados pelo celeiro. Use o Aspirador de Ovos para zerar o placar pelos Heróis — se passar de 10.000, o placar fica em vermelho negativo até a vitória dos Vilões!"
        interactions={`Presentes dos Vilões soltam galinhas dos ninhos e somam ovos (+12 a +10.000); presentes dos Heróis fazem um aspirador descer do teto para sugar os ovos (-12 a -10.000). ${socialRules.likesThreshold} curtidas aplicam lentidão (-50% vel / +${socialRules.likesEggs} ovos) e ${socialRules.shareThreshold} compartilhamentos dão turbo (+50% vel / -${socialRules.shareEggs} ovos).`}
        controlsTip="Celular: use o joystick na tela para andar na velocidade máxima e arraste para olhar. PC: WASD/Setas para andar, mouse para olhar, P pausar, M mudo e R centralizar câmera."
        highlights={[
          'Aspirador de Ovos (Jogador + Heróis)',
          'Placar 10.000/10.000 (Vermelho Negativo > 10k)',
          'Barras movidas apenas por interações',
          'Ranking de Moedas TOP 3',
        ]}
        onOpenSettings={() => setShowRulesDrawer((v) => !v)}
        settingsOpen={showRulesDrawer}
        settingsLabel="Configurações e Presentes"
        testId="farm-fury-info-card"
      />

      {/* Permanent TikTok LIVE Browser Source Link Section */}
      <GameTikTokLiveCaptureSection
        gameId="farm-fury"
        activeUsername={activeUsername}
        accountId={accountId}
        status={status}
      />

      {/* Per-Game Isolated TikTok Gift Picker Modal */}
      {renderGiftPickerModal()}
    </section>
  );
}
