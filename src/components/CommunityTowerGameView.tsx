import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Flag,
  Gamepad2,
  Lock,
  Monitor,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Settings2,
  Share2,
  Smartphone,
  Snowflake,
  Sparkles,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  buildGameLiveBroadcastUrl,
  copyLiveUrlToClipboard,
} from '../utils/liveCaptureHelpers';
import { GameStudioInfoCard } from './GameStudioInfoCard';
import { GameTabHeader } from './GameTabHeader';
import { GameTikTokLiveCaptureSection } from './GameTikTokLiveCaptureSection';
import { useLiveMirrorPublisher } from '../hooks/useLiveMirrorSync';
import { toast } from 'sonner';
import { communityTowerAudio } from '../game/communityTower/audioSystem';
import {
  createDefaultCommunityTowerSettings,
  createDefaultSocialRules,
  getInteractionLabelForRule,
  hydrateCommunityGiftRulesFromCatalog,
  mapGlobalGiftConfigsToTowerRules,
  matchGiftRuleForLiveEvent,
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
import {
  buildHudSnapshotFromWorld,
  createTower2DWorld,
  enqueueSplitGiftOrders,
  processLikesBatchForTower,
  processMemberJoinForTower,
  processShareForTower,
  resetCommunityTowerScoreboard,
  resetTower2DWorld,
  resolveCommunityTowerRound,
  setBuilderControlMode,
  setBuilderManualInput,
  setTowerCameraViewport,
  triggerBuilderManualAction,
  type StepTowerWorldCallbacks,
  type Tower2DWorldState,
} from '../game/communityTower/physicsEngine';
import {
  PROGRESSIVE_BOMB_TIERS,
  PROGRESSIVE_VEHICLE_TIERS,
  getStageForRow,
  type BrickCellStatus,
  type BuilderControlMode,
  type CommunityTowerGiftRule,
  type CommunityTowerHudSnapshot,
  type CommunityTowerSettings,
  type CommunityTowerSocialRules,
} from '../game/communityTower/types';
import type { LiveCameraController } from '../hooks/useLiveCamera';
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
  mergeGiftCatalogWithOfficialFallback,
  normalizeAvailableGiftsResponse,
  type NormalizedTikTokGift,
} from '../utils/giftCatalogHelpers';
import {
  REMOVED_GIFT_COIN_TIERS,
  createDefaultGlobalGiftConfigs,
  getDefaultGiftConfigsForGame,
  type GlobalGiftConfigItem,
} from '../utils/globalGiftConfig';
import { formatLivePixDisplayAddress } from '../utils/livepixHelpers';
import type { StudioGameLayoutSettings } from '../utils/gameLayoutHelpers';
import { LiveCameraStage } from './LiveCameraStage';
import { LivePixWidgetOverlay } from './LivePixWidgetOverlay';
import { TowerGiftPickerModal } from './TowerGiftPickerModal';
import { CommunityTowerBroadcastHud } from './communityTower/CommunityTowerBroadcastHud';
import { CommunityTowerCanvas2D } from './communityTower/CommunityTowerCanvas2D';
import { Button } from './ui/primitives';

export interface CommunityTowerGameViewProps {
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

const CELL_STATUS_TO_CHAR: Record<BrickCellStatus, string> = {
  empty: '0',
  intact: '1',
  destroyed: '2',
  queued_repair: '3',
  rebuilding: '4',
};

const CHAR_TO_CELL_STATUS: Record<string, BrickCellStatus> = {
  '0': 'empty',
  '1': 'intact',
  '2': 'destroyed',
  '3': 'queued_repair',
  '4': 'rebuilding',
};

function serializeCompactTowerWorld(world: Tower2DWorldState): Record<string, unknown> {
  const chars = new Array<string>(world.cells.length);
  const rebuildingProgress: Array<[number, number]> = [];
  for (let i = 0; i < world.cells.length; i += 1) {
    const cell = world.cells[i];
    chars[i] = CELL_STATUS_TO_CHAR[cell.status] ?? '0';
    if (cell.status === 'rebuilding' && cell.rebuildProgress > 0) {
      rebuildingProgress.push([i, Number(cell.rebuildProgress.toFixed(2))]);
    }
  }
  return {
    cellStatuses: chars.join(''),
    rebuildingProgress,
    gridVersion: world.gridVersion,
    builder: world.builder,
    camera: world.camera,
    activeDrones: world.activeDrones.slice(0, 48),
    activeBombSalvos: world.activeBombSalvos.slice(0, 48),
    droppedBricks: world.droppedBricks.slice(0, 80),
    explosions: world.explosions.slice(0, 40),
    craters: world.craters.slice(0, 40),
    buildSparks: world.buildSparks.slice(0, 40),
    fallingDebris: world.fallingDebris.slice(0, 40),
    floatingCallouts: world.floatingCallouts.slice(0, 20),
    socialFeedCards: world.socialFeedCards.slice(0, 12),
    pendingBuildCredits: world.pendingBuildCredits,
    activeBlocksCount: world.activeBlocksCount,
    damagedBricksCount: world.damagedBricksCount,
    queuedRepairCount: world.queuedRepairCount,
    completedRows: world.completedRows,
    highestRowBuilt: world.highestRowBuilt,
    currentStageIndex: world.currentStageIndex,
    matchPhase: world.matchPhase,
    topCountdownRemainingMs: world.topCountdownRemainingMs,
    victoryCelebrationRemainingMs: world.victoryCelebrationRemainingMs,
    victoryCount: world.victoryCount,
    roundNumber: world.roundNumber,
    buildersRoundWins: world.buildersRoundWins,
    destroyersRoundWins: world.destroyersRoundWins,
    lastRoundWinner: world.lastRoundWinner,
    energyBoostTimer: world.energyBoostTimer,
    energyBoostDurationSec: world.energyBoostDurationSec,
    iceSlowTimer: world.iceSlowTimer,
    iceSlowDurationSec: world.iceSlowDurationSec,
    buildersPower: world.buildersPower,
    destroyersPower: world.destroyersPower,
    totalBuiltBricks: world.totalBuiltBricks,
    totalDestroyedBricks: world.totalDestroyedBricks,
    likesAccumulator: world.likesAccumulator,
    shareAccumulator: world.shareAccumulator,
    followAccumulator: world.followAccumulator,
    cameraShakeTrauma: world.cameraShakeTrauma,
    skyFlashAlpha: world.skyFlashAlpha,
    skyFlashColor: world.skyFlashColor,
    worldTime: world.worldTime,
  };
}

function hydrateCompactTowerWorld(
  world: Tower2DWorldState,
  payload: Record<string, unknown>,
): void {
  const cellStatuses = typeof payload.cellStatuses === 'string' ? payload.cellStatuses : '';
  if (cellStatuses.length === world.cells.length) {
    for (let i = 0; i < world.cells.length; i += 1) {
      const nextStatus = CHAR_TO_CELL_STATUS[cellStatuses[i]] ?? 'empty';
      world.cells[i].status = nextStatus;
      world.cells[i].rebuildProgress = nextStatus === 'intact' ? 1 : 0;
    }
  }
  if (Array.isArray(payload.rebuildingProgress)) {
    for (const entry of payload.rebuildingProgress) {
      if (Array.isArray(entry) && typeof entry[0] === 'number' && typeof entry[1] === 'number') {
        const cell = world.cells[entry[0]];
        if (cell) cell.rebuildProgress = entry[1];
      }
    }
  }
  const localViewportW = world.camera.viewportWidth;
  const localViewportH = world.camera.viewportHeight;
  if (payload.builder && typeof payload.builder === 'object') {
    world.builder = { ...world.builder, ...(payload.builder as Tower2DWorldState['builder']) };
  }
  if (Array.isArray(payload.activeDrones)) {
    world.activeDrones = payload.activeDrones as Tower2DWorldState['activeDrones'];
  }
  if (Array.isArray(payload.activeBombSalvos)) {
    world.activeBombSalvos = payload.activeBombSalvos as Tower2DWorldState['activeBombSalvos'];
  }
  if (Array.isArray(payload.droppedBricks)) {
    world.droppedBricks = payload.droppedBricks as Tower2DWorldState['droppedBricks'];
  }
  if (Array.isArray(payload.explosions)) {
    world.explosions = payload.explosions as Tower2DWorldState['explosions'];
  }
  if (Array.isArray(payload.craters)) {
    world.craters = payload.craters as Tower2DWorldState['craters'];
  }
  if (Array.isArray(payload.buildSparks)) {
    world.buildSparks = payload.buildSparks as Tower2DWorldState['buildSparks'];
  }
  if (Array.isArray(payload.fallingDebris)) {
    world.fallingDebris = payload.fallingDebris as Tower2DWorldState['fallingDebris'];
  }
  if (Array.isArray(payload.floatingCallouts)) {
    world.floatingCallouts = payload.floatingCallouts as Tower2DWorldState['floatingCallouts'];
  }
  if (Array.isArray(payload.socialFeedCards)) {
    world.socialFeedCards = payload.socialFeedCards as Tower2DWorldState['socialFeedCards'];
  }

  const scalarKeys: Array<keyof Tower2DWorldState> = [
    'pendingBuildCredits',
    'activeBlocksCount',
    'damagedBricksCount',
    'queuedRepairCount',
    'completedRows',
    'highestRowBuilt',
    'currentStageIndex',
    'matchPhase',
    'topCountdownRemainingMs',
    'victoryCelebrationRemainingMs',
    'victoryCount',
    'roundNumber',
    'buildersRoundWins',
    'destroyersRoundWins',
    'lastRoundWinner',
    'energyBoostTimer',
    'energyBoostDurationSec',
    'iceSlowTimer',
    'iceSlowDurationSec',
    'buildersPower',
    'destroyersPower',
    'totalBuiltBricks',
    'totalDestroyedBricks',
    'likesAccumulator',
    'shareAccumulator',
    'followAccumulator',
    'cameraShakeTrauma',
    'skyFlashAlpha',
    'skyFlashColor',
    'worldTime',
  ];
  for (const key of scalarKeys) {
    if (payload[key] !== undefined) {
      (world as unknown as Record<string, unknown>)[key] = payload[key];
    }
  }
  setTowerCameraViewport(world, localViewportW, localViewportH);
  world.gridVersion += 1;
}

const LOCAL_OVERRIDES_KEY = 'tiktok_live_community_tower_2d_local_overrides_v3';
const LOCAL_SOCIAL_KEY = 'tiktok_live_community_tower_2d_social_v9';

const SIM_BUILDER_NAMES = [
  'Lucas Silva',
  'Ana Clara',
  'Rafael Costa',
  'Mariana Lima',
  'Thiago Rocha',
  'Camila Souza',
];

const SIM_DESTROYER_NAMES = [
  'Pedro Dark',
  'Bruna Storm',
  'Gabriel Nox',
  'Larissa Boom',
  'Matheus Rex',
  'Juliana Flux',
];

const SIM_LIKER_PROFILES = [
  { uniqueId: 'sim-liker-1', nickname: 'Ana Curtidas' },
  { uniqueId: 'sim-liker-2', nickname: 'Bruno Likes' },
  { uniqueId: 'sim-liker-3', nickname: 'Gabi Top' },
  { uniqueId: 'sim-liker-4', nickname: 'Diego Fã' },
];

const EMPTY_LIKE_RANKINGS: LikeRankingEntry[] = [];
const EMPTY_COIN_RANKINGS: CoinRankingEntry[] = [];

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

function loadSocialRules(): CommunityTowerSocialRules {
  const defaults = createDefaultSocialRules();
  try {
    const raw = window.localStorage.getItem(LOCAL_SOCIAL_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<CommunityTowerSocialRules>;
    const likesBlocks =
      typeof parsed.likesBlocks === 'number' && parsed.likesBlocks >= 0
        ? Math.round(parsed.likesBlocks)
        : defaults.likesBlocks;
    const shareBlocks =
      typeof parsed.shareBlocks === 'number' && parsed.shareBlocks >= 0
        ? Math.round(parsed.shareBlocks)
        : defaults.shareBlocks;
    return {
      likesThreshold:
        typeof parsed.likesThreshold === 'number' && parsed.likesThreshold >= 10
          ? Math.round(parsed.likesThreshold)
          : defaults.likesThreshold,
      likesBlocks,
      likesBoostDurationSec: defaults.likesBoostDurationSec,
      shareThreshold:
        typeof parsed.shareThreshold === 'number' && parsed.shareThreshold >= 1
          ? Math.round(parsed.shareThreshold)
          : defaults.shareThreshold,
      shareSlowDurationSec: defaults.shareSlowDurationSec,
      shareBlocks,
      followThreshold: defaults.followThreshold,
      followSlowDurationSec: defaults.followSlowDurationSec,
      followBlocks: shareBlocks,
    };
  } catch {
    return defaults;
  }
}

export function CommunityTowerGameView({
  authToken,
  accountId = null,
  status = 'idle',
  activeUsername = '',
  likeRankings = EMPTY_LIKE_RANKINGS,
  coinRankings = EMPTY_COIN_RANKINGS,
  maxLoveCombo = null,
  availableGifts,
  subscribeLiveEvents,
  isFullscreen = false,
  captureMode = false,
  onEnterFullscreen,
  onExitFullscreen,
  onBackToGames,
  onOpenLiveConfig,
  camera,
  preferredAspect = '16:9',
  onAspectChange,
  livepixSettings,
  livepixReloadNonce = 0,
  liveControlButtons,
  globalGiftConfigs,
  studioGameLayout,
  isAdmin = false,
  mirrorState = null,
}: CommunityTowerGameViewProps) {
  const worldRef = useRef<Tower2DWorldState>(createTower2DWorld(0, 2));
  const hasMirrorSync = Boolean(captureMode && mirrorState);
  const hasMirrorSyncRef = useRef<boolean>(hasMirrorSync);
  hasMirrorSyncRef.current = hasMirrorSync;

  const [settings, setSettings] = useState<CommunityTowerSettings>(() => ({
    ...createDefaultCommunityTowerSettings(),
    aspectMode: preferredAspect,
  }));
  const [isPaused, setIsPaused] = useState(false);
  const [showRulesDrawer, setShowRulesDrawer] = useState(false);
  const [copiedLiveLink, setCopiedLiveLink] = useState(false);

  const handleCopyTikTokLiveLink = useCallback(() => {
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://leveluplive.com.br';
    const url = buildGameLiveBroadcastUrl({
      origin,
      gameId: 'community-tower',
      tiktokUsername: activeUsername,
      accountId,
    });
    void copyLiveUrlToClipboard(url);
    setCopiedLiveLink(true);
    toast.success('Link 9:16 copiado para o TikTok LIVE Studio!');
    window.setTimeout(() => setCopiedLiveLink(false), 2400);
  }, [activeUsername, accountId]);
  const [socialRules, setSocialRules] = useState<CommunityTowerSocialRules>(() => loadSocialRules());
  const [localOverrides, setLocalOverrides] = useState<
    Record<string, Partial<CommunityTowerGiftRule>>
  >(() => loadLocalOverrides());
  const [catalogGifts, setCatalogGifts] = useState<NormalizedTikTokGift[]>(() =>
    mergeGiftCatalogWithOfficialFallback(normalizeAvailableGiftsResponse(availableGifts ?? [])),
  );
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [pickerRuleId, setPickerRuleId] = useState<string | null>(null);

  const [hud, setHud] = useState<CommunityTowerHudSnapshot>(() =>
    buildHudSnapshotFromWorld(
      worldRef.current,
      false,
      socialRules.likesThreshold,
      socialRules.shareThreshold,
    ),
  );

  const lastHudSyncRef = useRef(0);
  const giftQtyAccumulatorRef = useRef<Record<string, number>>({});
  const isPausedRef = useRef(isPaused);
  const socialRulesRef = useRef(socialRules);
  isPausedRef.current = isPaused;
  socialRulesRef.current = socialRules;

  // 5-slot center interaction state matching Torre Espiral 3D (3s independent auto-collapse)
  const [liveInteractionSlots, setLiveInteractionSlots] = useState<CommunityLiveSlotsMap>(() =>
    createEmptyLiveSlotsMap(),
  );
  const [expandedSlotIds, setExpandedSlotIds] = useState<
    Record<LiveInteractionCategory, string | null>
  >(() => createInitialExpandedSlotIds());
  const lastSeenSlotIdsRef = useRef<Partial<Record<LiveInteractionCategory, string>>>({});
  const slotTimersRef = useRef<Partial<Record<LiveInteractionCategory, number>>>({});
  const eventDeduperRef = useRef(createBoundedEventDeduper(500));
  const [simCoinRankEntries, setSimCoinRankEntries] = useState<SimulatedRankingEntry[]>([]);
  const [simLikeRankEntries, setSimLikeRankEntries] = useState<SimulatedRankingEntry[]>([]);
  const simLikeTurnRef = useRef(0);

  const effectiveCoinRankings = useMemo<CoinRankingEntry[]>(() => {
    if (coinRankings.length > 0) return coinRankings;
    if ((!isAdmin && !hasMirrorSync) || simCoinRankEntries.length === 0) return coinRankings;
    return simCoinRankEntries.map((entry) => ({
      rank: entry.rank,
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
  }, [coinRankings, isAdmin, hasMirrorSync, simCoinRankEntries]);

  const effectiveLikeRankings = useMemo<LikeRankingEntry[]>(() => {
    if (likeRankings.length > 0) return likeRankings;
    if ((!isAdmin && !hasMirrorSync) || simLikeRankEntries.length === 0) return likeRankings;
    return simLikeRankEntries.map((entry) => ({
      rank: entry.rank,
      userKey: entry.uniqueId,
      uniqueId: entry.uniqueId,
      nickname: entry.nickname,
      avatarUrl: entry.avatarUrl ?? null,
      likeCount: entry.score,
      eventsCount: 1,
      lastUpdatedAt: entry.updatedAt,
    }));
  }, [likeRankings, isAdmin, hasMirrorSync, simLikeRankEntries]);

  const hudRef = useRef(hud);
  hudRef.current = hud;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const liveInteractionSlotsRef = useRef(liveInteractionSlots);
  liveInteractionSlotsRef.current = liveInteractionSlots;
  const expandedSlotIdsRef = useRef(expandedSlotIds);
  expandedSlotIdsRef.current = expandedSlotIds;
  const simCoinRankEntriesRef = useRef(simCoinRankEntries);
  simCoinRankEntriesRef.current = simCoinRankEntries;
  const simLikeRankEntriesRef = useRef(simLikeRankEntries);
  simLikeRankEntriesRef.current = simLikeRankEntries;

  // Studio -> TikTok LIVE real-time mirror publisher
  useLiveMirrorPublisher({
    gameId: 'community-tower',
    enabled: !captureMode,
    authToken,
    accountId,
    username: activeUsername,
    getState: () => ({
      world: serializeCompactTowerWorld(worldRef.current),
      hud: hudRef.current,
      settings: settingsRef.current,
      isPaused: isPausedRef.current,
      socialRules: socialRulesRef.current,
      liveInteractionSlots: liveInteractionSlotsRef.current,
      expandedSlotIds: expandedSlotIdsRef.current,
      simCoinRankEntries: simCoinRankEntriesRef.current,
      simLikeRankEntries: simLikeRankEntriesRef.current,
    }),
    deps: [
      hud,
      settings,
      isPaused,
      socialRules,
      liveInteractionSlots,
      expandedSlotIds,
      simCoinRankEntries,
      simLikeRankEntries,
    ],
    intervalMs: 280,
    httpThrottleMs: 180,
  });

  // Capture mode consumer: apply exact Studio world & HUD 100% live
  useEffect(() => {
    if (!captureMode || !mirrorState) return;
    if (mirrorState.world && typeof mirrorState.world === 'object') {
      hydrateCompactTowerWorld(worldRef.current, mirrorState.world as Record<string, unknown>);
    }
    if (mirrorState.hud && typeof mirrorState.hud === 'object') {
      setHud(mirrorState.hud as CommunityTowerHudSnapshot);
    }
    if (mirrorState.settings && typeof mirrorState.settings === 'object') {
      setSettings((prev) => ({
        ...prev,
        ...(mirrorState.settings as Partial<CommunityTowerSettings>),
        aspectMode: '9:16',
      }));
    }
    if (typeof mirrorState.isPaused === 'boolean') {
      setIsPaused(mirrorState.isPaused);
    }
    if (mirrorState.socialRules && typeof mirrorState.socialRules === 'object') {
      setSocialRules(mirrorState.socialRules as CommunityTowerSocialRules);
    }
    if (mirrorState.liveInteractionSlots && typeof mirrorState.liveInteractionSlots === 'object') {
      setLiveInteractionSlots(mirrorState.liveInteractionSlots as CommunityLiveSlotsMap);
    }
    if (mirrorState.expandedSlotIds && typeof mirrorState.expandedSlotIds === 'object') {
      setExpandedSlotIds(
        mirrorState.expandedSlotIds as Record<LiveInteractionCategory, string | null>,
      );
    }
    if (Array.isArray(mirrorState.simCoinRankEntries)) {
      setSimCoinRankEntries(mirrorState.simCoinRankEntries as SimulatedRankingEntry[]);
    }
    if (Array.isArray(mirrorState.simLikeRankEntries)) {
      setSimLikeRankEntries(mirrorState.simLikeRankEntries as SimulatedRankingEntry[]);
    }
  }, [captureMode, mirrorState]);

  const pushLiveSlot = useCallback(
    (category: LiveInteractionCategory, item: CommunityLiveSlotItem) => {
      setLiveInteractionSlots((prev) => upsertLiveInteractionSlot(prev, category, item, Date.now()));
    },
    [],
  );

  useEffect(() => {
    const categories: LiveInteractionCategory[] = ['follower', 'like', 'gift', 'share', 'member'];
    for (const cat of categories) {
      const slotEntry = liveInteractionSlots[cat];
      if (!slotEntry) continue;
      const nextQueueId = slotEntry.item.queueId;
      if (lastSeenSlotIdsRef.current[cat] === nextQueueId) continue;

      lastSeenSlotIdsRef.current[cat] = nextQueueId;
      const prevTimer = slotTimersRef.current[cat];
      if (typeof prevTimer === 'number') {
        window.clearTimeout(prevTimer);
      }

      setExpandedSlotIds((prev) =>
        prev[cat] === nextQueueId ? prev : { ...prev, [cat]: nextQueueId },
      );

      slotTimersRef.current[cat] = window.setTimeout(() => {
        setExpandedSlotIds((cur) => (cur[cat] === nextQueueId ? { ...cur, [cat]: null } : cur));
        delete slotTimersRef.current[cat];
      }, LIVE_SLOT_COLLAPSE_MS);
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

  // Sync preferred aspect from studio parent
  useEffect(() => {
    setSettings((prev) =>
      prev.aspectMode === preferredAspect ? prev : { ...prev, aspectMode: preferredAspect },
    );
  }, [preferredAspect]);

  // Sync sound setting
  useEffect(() => {
    communityTowerAudio.setEnabled(settings.soundEnabled);
  }, [settings.soundEnabled]);

  // Persist local overrides & social rules
  useEffect(() => {
    try {
      window.localStorage.setItem(LOCAL_OVERRIDES_KEY, JSON.stringify(localOverrides));
    } catch {
      // Ignore storage quota issues
    }
  }, [localOverrides]);

  useEffect(() => {
    try {
      window.localStorage.setItem(LOCAL_SOCIAL_KEY, JSON.stringify(socialRules));
    } catch {
      // Ignore storage quota issues
    }
  }, [socialRules]);

  const fetchCatalogGifts = useCallback(async () => {
    setCatalogLoading(true);
    try {
      const res = await fetch('/api/tiktok/gifts', {
        credentials: 'include',
        headers: {
          Accept: 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
      });
      if (!res.ok) return;
      const raw = await res.json().catch(() => null);
      const normalized = normalizeAvailableGiftsResponse(raw);
      if (normalized.length > 0) {
        setCatalogGifts(mergeGiftCatalogWithOfficialFallback(normalized));
      }
    } catch {
      // Fallback catalog already loaded
    } finally {
      setCatalogLoading(false);
    }
  }, [authToken]);

  // Hydrate TikTok gift catalog images
  useEffect(() => {
    const baseMerged = mergeGiftCatalogWithOfficialFallback(
      normalizeAvailableGiftsResponse(availableGifts ?? []),
    );
    setCatalogGifts(baseMerged);
    void fetchCatalogGifts();
  }, [availableGifts, fetchCatalogGifts]);

  // Compute effective rules: automatic propagation from Global Gifts or Admin-configured Community Tower Defaults + optional isolated local overrides
  const effectiveGiftRules = useMemo(() => {
    const adminDefaultCommunity = getDefaultGiftConfigsForGame('community-tower');
    const defaultBaseline = createDefaultGlobalGiftConfigs();
    const isUsingUnmodifiedGlobalDefaults =
      !globalGiftConfigs ||
      globalGiftConfigs.length === 0 ||
      globalGiftConfigs.every((item, idx) => {
        const base = defaultBaseline[idx];
        return (
          base &&
          item.giftId === base.giftId &&
          item.name === base.name &&
          item.requiredQuantity === base.requiredQuantity
        );
      });
    const sourceGlobal = isUsingUnmodifiedGlobalDefaults
      ? adminDefaultCommunity
      : globalGiftConfigs!;
    const mapped = mapGlobalGiftConfigsToTowerRules(sourceGlobal, localOverrides);
    return hydrateCommunityGiftRulesFromCatalog(mapped, catalogGifts);
  }, [globalGiftConfigs, localOverrides, catalogGifts]);

  const effectiveGiftRulesRef = useRef(effectiveGiftRules);
  effectiveGiftRulesRef.current = effectiveGiftRules;

  const builderGiftRules = useMemo(
    () => effectiveGiftRules.filter((r) => r.side === 'builders'),
    [effectiveGiftRules],
  );
  const destroyerGiftRules = useMemo(
    () => effectiveGiftRules.filter((r) => r.side === 'destroyers'),
    [effectiveGiftRules],
  );

  // Admin-only free play bypasses TikTok Live Gate
  const isLiveConnected = status === 'connected';
  const liveGateBlocked = !captureMode && !isAdmin && !isLiveConnected;

  const syncHudNow = useCallback(() => {
    if (hasMirrorSyncRef.current) return;
    setHud(
      buildHudSnapshotFromWorld(
        worldRef.current,
        isPausedRef.current,
        socialRulesRef.current.likesThreshold,
        socialRulesRef.current.shareThreshold,
      ),
    );
  }, []);

  const callbacksRef = useRef<StepTowerWorldCallbacks>({
    onBrickBuilt: (row, _col, isRepair) => {
      const stage = getStageForRow(row);
      communityTowerAudio.playBlockPlace(stage.blockType, isRepair);
    },
    onDroneExecuted: (drone) => {
      if (drone.kind === 'ice_bomb') {
        communityTowerAudio.playPowerup('ice');
      } else if (drone.kind === 'energy_capsule') {
        communityTowerAudio.playPowerup('boost');
      } else if (drone.team === 'builders') {
        communityTowerAudio.playDroneDelivery('builders');
      } else {
        const intensity =
          drone.effectType === 'meteor' || drone.effectType === 'mega_tnt'
            ? 'mega'
            : drone.effectType === 'lightning'
              ? 'lightning'
              : 'normal';
        communityTowerAudio.playExplosion(intensity);
      }
    },
    onPowerupActivated: (kind) => {
      communityTowerAudio.playPowerup(kind === 'ice' ? 'ice' : 'boost');
    },
    onVictoryTriggered: () => {
      communityTowerAudio.playPowerup('record');
    },
  });

  const handleFrameTick = useCallback(() => {
    if (hasMirrorSyncRef.current) return;
    const now = performance.now();
    if (now - lastHudSyncRef.current >= 100) {
      lastHudSyncRef.current = now;
      setHud(
        buildHudSnapshotFromWorld(
          worldRef.current,
          isPausedRef.current,
          socialRulesRef.current.likesThreshold,
          socialRulesRef.current.shareThreshold,
        ),
      );
    }
  }, []);

  // Subscribe to real TikTok Live events (Gifts, Likes, New Follower -> Lentidão 5s, Share, Member Join)
  useEffect(() => {
    if (!subscribeLiveEvents) return;
    return subscribeLiveEvents((event) => {
      if (isPausedRef.current || hasMirrorSyncRef.current) return;
      if (!event || !eventDeduperRef.current.markIfNew(event.id)) return;
      const world = worldRef.current;
      const viewerName = event.user?.nickname || event.user?.uniqueId || 'Espectador';
      const viewerId = event.user?.userId || event.user?.uniqueId || viewerName || 'viewer';
      const viewerAvatar = event.user?.avatarUrl || '';
      const eventSlotId = event.id || `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      if (event.type === 'gift') {
        const incomingDiamonds = event.meta?.diamondCount ?? event.meta?.unitDiamonds;
        if (
          typeof incomingDiamonds === 'number' &&
          Number.isFinite(incomingDiamonds) &&
          REMOVED_GIFT_COIN_TIERS.includes(Math.round(incomingDiamonds))
        ) {
          // Presentes removidos (valores 63 e 270 / 5 e 20 moedas) não são processados nem contabilizados
          return;
        }
        const matched = matchGiftRuleForLiveEvent(effectiveGiftRulesRef.current, {
          giftId: event.meta?.giftId,
          giftName: event.meta?.giftName,
          diamondCount: incomingDiamonds,
        });
        const incomingCount = Math.max(
          1,
          Math.min(50, Math.round(event.meta?.deltaCount ?? event.meta?.repeatCount ?? 1)),
        );
        const giftImageUrl = matched?.selectedGiftImageUrl || event.meta?.giftImageUrl || null;
        const resolvedGiftName = matched?.selectedGiftName || event.meta?.giftName || matched?.label || 'Presente';

        if (!matched) {
          pushLiveSlot('gift', {
            queueId: `slot-gift-${eventSlotId}`,
            senderNickname: viewerName,
            senderAvatarUrl: viewerAvatar,
            giftName: resolvedGiftName,
            giftImageUrl,
            repeatCount: incomingCount,
            effectLabel: `Enviou ${resolvedGiftName}`,
            polarity: 'neutral',
          });
          return;
        }

        const reqQty = Math.max(1, Math.round(matched.requiredQuantity || 1));

        let triggersToSpawn = 0;
        let remainderAfter = 0;
        if (reqQty > 1) {
          const prevAcc = giftQtyAccumulatorRef.current[matched.id] ?? 0;
          const nextAcc = prevAcc + incomingCount;
          triggersToSpawn = Math.floor(nextAcc / reqQty);
          remainderAfter = nextAcc % reqQty;
          giftQtyAccumulatorRef.current[matched.id] = remainderAfter;
        } else {
          triggersToSpawn = incomingCount;
        }

        if (triggersToSpawn <= 0) {
          pushLiveSlot('gift', {
            queueId: `slot-gift-part-${eventSlotId}`,
            senderNickname: viewerName,
            senderAvatarUrl: viewerAvatar,
            giftName: resolvedGiftName,
            giftImageUrl,
            repeatCount: incomingCount,
            effectLabel: `${resolvedGiftName} (${remainderAfter}/${reqQty})`,
            polarity: 'neutral',
          });
          return;
        }

        const cappedTriggers = Math.min(24, triggersToSpawn);
        const totalDeltaPoints = matched.blockAmount * cappedTriggers;
        const interactionLabel = getInteractionLabelForRule(matched);
        for (let t = 0; t < cappedTriggers; t += 1) {
          enqueueSplitGiftOrders(world, {
            team: matched.side,
            viewerId,
            viewerName,
            viewerAvatar,
            giftName: resolvedGiftName,
            interactionLabel,
            giftImageUrl,
            brickCount: Math.max(1, matched.blockAmount),
            effectType: matched.effectType,
            droneSpeed: matched.droneSpeed,
            entryAnimation: matched.entryAnimation,
            executionDurationSec: matched.executionDurationSec,
            actionIntensity: matched.actionIntensity,
            sourceKind: 'gift',
          });
        }
        const sign = matched.side === 'builders' ? '+' : '-';
        pushLiveSlot('gift', {
          queueId: `slot-gift-${eventSlotId}`,
          senderNickname: viewerName,
          senderAvatarUrl: viewerAvatar,
          giftName: resolvedGiftName,
          giftImageUrl,
          repeatCount: reqQty > 1 ? cappedTriggers * reqQty : incomingCount,
          effectLabel: `${resolvedGiftName} · ${sign}${totalDeltaPoints.toLocaleString('pt-BR')}`,
          polarity: matched.side === 'builders' ? 'positive' : 'negative',
        });
        return;
      }

      if (event.type === 'member') {
        const memberName = event.user?.nickname || event.user?.uniqueId || 'Visitante';
        processMemberJoinForTower(world, {
          id: viewerId || 'member',
          name: memberName,
          avatar: viewerAvatar,
        });
        pushLiveSlot('member', {
          queueId: `slot-member-${eventSlotId}`,
          senderNickname: memberName,
          senderAvatarUrl: viewerAvatar,
          repeatCount: 1,
          effectLabel: 'Entrou na live',
          polarity: 'neutral',
        });
        return;
      }

      if (event.type === 'like') {
        const likeName = event.user?.nickname || event.user?.uniqueId || 'Comunidade';
        const delta = Math.max(1, Math.round(event.meta?.likeCount || 1));
        const triggered = processLikesBatchForTower(
          world,
          delta,
          {
            id: viewerId || likeName || 'liker',
            name: likeName,
            avatar: viewerAvatar,
          },
          socialRulesRef.current,
        );
        if (triggered > 0) {
          communityTowerAudio.playPowerup('ice');
        }
        pushLiveSlot('like', {
          queueId: `slot-like-${eventSlotId}`,
          senderNickname: likeName,
          senderAvatarUrl: viewerAvatar,
          repeatCount: delta,
          effectLabel:
            triggered > 0
              ? `Velocidade -50% · -${socialRulesRef.current.likesBlocks} blocos`
              : `Enviou ${delta.toLocaleString('pt-BR')} curtida${delta === 1 ? '' : 's'}`,
          polarity: 'negative',
        });
        return;
      }

      if (event.type === 'social') {
        const action = `${event.eventName} ${event.meta?.socialAction || ''}`.toLowerCase();
        if (action.includes('share') || action.includes('compartilh')) {
          const shareDelta = Math.max(
            1,
            Math.round(event.meta?.deltaCount ?? event.meta?.repeatCount ?? 1),
          );
          const triggered = processShareForTower(
            world,
            {
              id: viewerId || viewerName || 'sharer',
              name: viewerName,
              avatar: viewerAvatar,
            },
            socialRulesRef.current,
            shareDelta,
          );
          if (triggered > 0) {
            communityTowerAudio.playPowerup('boost');
          }
          pushLiveSlot('share', {
            queueId: `slot-share-${eventSlotId}`,
            senderNickname: viewerName,
            senderAvatarUrl: viewerAvatar,
            repeatCount: shareDelta,
            effectLabel:
              triggered > 0
                ? `Velocidade +50% · +${socialRulesRef.current.shareBlocks} blocos`
                : 'Compartilhou a live',
            polarity: 'positive',
          });
        } else if (action.includes('follow') || action.includes('seguir')) {
          const followerName = event.user?.nickname || event.user?.uniqueId || 'Novo Seguidor';
          pushLiveSlot('follower', {
            queueId: `slot-follow-${eventSlotId}`,
            senderNickname: followerName,
            senderAvatarUrl: viewerAvatar,
            repeatCount: 1,
            effectLabel: 'Seguiu o canal',
            polarity: 'neutral',
          });
        }
      }
    });
  }, [subscribeLiveEvents, pushLiveSlot]);

  // Keyboard Direction Controls on window (Left/Right: A/D or Arrows, optional Jump: W/Up/Space, P: Pause)
  // No build button needed — bricks are automatically placed wherever the character passes!
  useEffect(() => {
    const heldKeys = new Set<string>();

    const updateManualAxes = () => {
      const world = worldRef.current;
      if (world.builder.controlMode !== 'manual') return;
      let dx = 0;
      if (heldKeys.has('ArrowLeft') || heldKeys.has('KeyA')) dx -= 1;
      if (heldKeys.has('ArrowRight') || heldKeys.has('KeyD')) dx += 1;
      setBuilderManualInput(world, dx, 0);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.code === 'KeyP') {
        e.preventDefault();
        setIsPaused((prev) => !prev);
        return;
      }

      if (worldRef.current.builder.controlMode !== 'manual') return;

      if (
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight' ||
        e.code === 'KeyA' ||
        e.code === 'KeyD'
      ) {
        e.preventDefault();
        heldKeys.add(e.code);
        updateManualAxes();
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'Space') {
        e.preventDefault();
        triggerBuilderManualAction(worldRef.current);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (heldKeys.delete(e.code)) {
        updateManualAxes();
      }
    };

    const onBlur = () => {
      heldKeys.clear();
      setBuilderManualInput(worldRef.current, 0, 0);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      setBuilderManualInput(worldRef.current, 0, 0);
    };
  }, []);

  const handleToggleControlMode = useCallback(
    (nextMode: BuilderControlMode) => {
      setBuilderControlMode(worldRef.current, nextMode);
      setSettings((prev) => ({ ...prev, builderControlMode: nextMode }));
      syncHudNow();
    },
    [syncHudNow],
  );

  const activeManualPointerIdRef = useRef<number | null>(null);

  const steerFromPointerClientX = useCallback((clientX: number, rect: DOMRect) => {
    const world = worldRef.current;
    if (world.builder.controlMode !== 'manual') return;
    const midX = rect.left + rect.width / 2;
    const dir = clientX < midX ? -1 : 1;
    setBuilderManualInput(world, dir, 0);
  }, []);

  const handleInvisibleControlPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (worldRef.current.builder.controlMode !== 'manual') return;
      activeManualPointerIdRef.current = e.pointerId;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Pointer capture may not be available in synthetic tests
      }
      steerFromPointerClientX(e.clientX, e.currentTarget.getBoundingClientRect());
    },
    [steerFromPointerClientX],
  );

  const handleInvisibleControlPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (activeManualPointerIdRef.current !== e.pointerId) return;
      if (worldRef.current.builder.controlMode !== 'manual') return;
      steerFromPointerClientX(e.clientX, e.currentTarget.getBoundingClientRect());
    },
    [steerFromPointerClientX],
  );

  const handleInvisibleControlPointerEnd = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (
        activeManualPointerIdRef.current !== null &&
        activeManualPointerIdRef.current !== e.pointerId
      ) {
        return;
      }
      activeManualPointerIdRef.current = null;
      setBuilderManualInput(worldRef.current, 0, 0);
    },
    [],
  );

  const handleToggleAspect = useCallback(
    (next: '16:9' | '9:16') => {
      setSettings((prev) => ({ ...prev, aspectMode: next }));
      onAspectChange?.(next);
    },
    [onAspectChange],
  );

  const handleResetTower = useCallback(() => {
    giftQtyAccumulatorRef.current = {};
    eventDeduperRef.current.clear();
    lastSeenSlotIdsRef.current = {};
    for (const timerId of Object.values(slotTimersRef.current)) {
      if (typeof timerId === 'number') window.clearTimeout(timerId);
    }
    slotTimersRef.current = {};
    setLiveInteractionSlots(createEmptyLiveSlotsMap());
    setExpandedSlotIds(createInitialExpandedSlotIds());
    setSimCoinRankEntries([]);
    setSimLikeRankEntries([]);
    simLikeTurnRef.current = 0;
    resetTower2DWorld(worldRef.current, true);
    syncHudNow();
  }, [syncHudNow]);

  const handleFinishRound = useCallback(() => {
    giftQtyAccumulatorRef.current = {};
    eventDeduperRef.current.clear();
    lastSeenSlotIdsRef.current = {};
    for (const timerId of Object.values(slotTimersRef.current)) {
      if (typeof timerId === 'number') window.clearTimeout(timerId);
    }
    slotTimersRef.current = {};
    setLiveInteractionSlots(createEmptyLiveSlotsMap());
    setExpandedSlotIds(createInitialExpandedSlotIds());
    const winner = resolveCommunityTowerRound(worldRef.current);
    if (winner) {
      communityTowerAudio.playPowerup('record');
    }
    syncHudNow();
  }, [syncHudNow]);

  const handleResetScoreboard = useCallback(() => {
    resetCommunityTowerScoreboard(worldRef.current);
    syncHudNow();
  }, [syncHudNow]);

  const handleSkipAlert = useCallback(() => {
    worldRef.current.socialFeedCards = [];
    for (const timerId of Object.values(slotTimersRef.current)) {
      if (typeof timerId === 'number') window.clearTimeout(timerId);
    }
    slotTimersRef.current = {};
    setExpandedSlotIds(createInitialExpandedSlotIds());
    syncHudNow();
  }, [syncHudNow]);

  // Admin-only simulation actions (strictly gated by isAdmin)
  const handleAdminSpawnVehicleTier = useCallback(
    (tierIdx: number) => {
      if (!isAdmin) return;
      const tier = PROGRESSIVE_VEHICLE_TIERS[tierIdx] ?? PROGRESSIVE_VEHICLE_TIERS[0];
      const rule = builderGiftRules[tierIdx] ?? builderGiftRules[0];
      const giftName = rule?.selectedGiftName || tier.label;
      const viewerName = SIM_BUILDER_NAMES[tierIdx % SIM_BUILDER_NAMES.length];
      const points = rule?.blockAmount ?? tier.blockCount;
      const stamp = Date.now();
      enqueueSplitGiftOrders(worldRef.current, {
        team: 'builders',
        viewerId: `admin-v-${tierIdx}-${stamp}`,
        viewerName,
        giftName,
        interactionLabel: 'Drone',
        giftImageUrl: rule?.selectedGiftImageUrl ?? null,
        brickCount: points,
        effectType: rule?.effectType ?? 'bricks_delivery',
        droneSpeed: rule?.droneSpeed ?? 1.0,
        entryAnimation: rule?.entryAnimation ?? 'swoop',
        executionDurationSec: rule?.executionDurationSec ?? 2.2,
        actionIntensity: tier.intensity,
        sourceKind: 'manual_test',
      });
      pushLiveSlot('gift', {
        queueId: `sim-v-${tierIdx}-${stamp}`,
        senderNickname: viewerName,
        giftName,
        giftImageUrl: rule?.selectedGiftImageUrl ?? null,
        repeatCount: 1,
        effectLabel: `${giftName} · +${points.toLocaleString('pt-BR')}`,
        polarity: 'positive',
      });
      setSimCoinRankEntries((prev) =>
        applySimulatedRankingIncrement(
          prev,
          { uniqueId: `sim-builder-${tierIdx}`, nickname: viewerName },
          Math.max(1, tier.coins),
          stamp,
        ),
      );
      syncHudNow();
    },
    [isAdmin, builderGiftRules, pushLiveSlot, syncHudNow],
  );

  const handleAdminSpawnBombTier = useCallback(
    (tierIdx: number) => {
      if (!isAdmin) return;
      const tier = PROGRESSIVE_BOMB_TIERS[tierIdx] ?? PROGRESSIVE_BOMB_TIERS[0];
      const rule = destroyerGiftRules[tierIdx] ?? destroyerGiftRules[0];
      const giftName = rule?.selectedGiftName || tier.label;
      const viewerName = SIM_DESTROYER_NAMES[tierIdx % SIM_DESTROYER_NAMES.length];
      const points = rule?.blockAmount ?? tier.blockCount;
      const stamp = Date.now();
      enqueueSplitGiftOrders(worldRef.current, {
        team: 'destroyers',
        viewerId: `admin-b-${tierIdx}-${stamp}`,
        viewerName,
        giftName,
        interactionLabel: 'Bomba',
        giftImageUrl: rule?.selectedGiftImageUrl ?? null,
        brickCount: points,
        effectType: rule?.effectType ?? 'bomb',
        droneSpeed: rule?.droneSpeed ?? 1.0,
        entryAnimation: rule?.entryAnimation ?? 'dive',
        executionDurationSec: rule?.executionDurationSec ?? 1.4,
        actionIntensity: tier.intensity,
        sourceKind: 'manual_test',
      });
      pushLiveSlot('gift', {
        queueId: `sim-b-${tierIdx}-${stamp}`,
        senderNickname: viewerName,
        giftName,
        giftImageUrl: rule?.selectedGiftImageUrl ?? null,
        repeatCount: 1,
        effectLabel: `${giftName} · -${points.toLocaleString('pt-BR')}`,
        polarity: 'negative',
      });
      setSimCoinRankEntries((prev) =>
        applySimulatedRankingIncrement(
          prev,
          { uniqueId: `sim-destroyer-${tierIdx}`, nickname: viewerName },
          Math.max(1, tier.coins),
          stamp,
        ),
      );
      syncHudNow();
    },
    [isAdmin, destroyerGiftRules, pushLiveSlot, syncHudNow],
  );

  const handleAdminSimulateLikes = useCallback(() => {
    if (!isAdmin) return;
    const stamp = Date.now();
    const turn = simLikeTurnRef.current;
    simLikeTurnRef.current += 1;
    const liker = SIM_LIKER_PROFILES[turn % SIM_LIKER_PROFILES.length];
    const likeBonusBatch = socialRulesRef.current.likesThreshold * (1 + (turn % 3));
    const triggered = processLikesBatchForTower(
      worldRef.current,
      socialRulesRef.current.likesThreshold,
      { id: liker.uniqueId, name: liker.nickname },
      socialRulesRef.current,
    );
    if (triggered > 0) {
      communityTowerAudio.playPowerup('ice');
    }
    pushLiveSlot('like', {
      queueId: `sim-likes-${stamp}`,
      senderNickname: liker.nickname,
      repeatCount: socialRulesRef.current.likesThreshold,
      effectLabel:
        triggered > 0
          ? `Velocidade -50% · -${socialRulesRef.current.likesBlocks} blocos`
          : 'Curtidas recebidas',
      polarity: 'negative',
    });
    setSimLikeRankEntries((prev) =>
      applySimulatedRankingIncrement(prev, liker, likeBonusBatch, stamp),
    );
    syncHudNow();
  }, [isAdmin, pushLiveSlot, syncHudNow]);

  const handleAdminSimulateFollow = useCallback(() => {
    if (!isAdmin) return;
    const stamp = Date.now();
    pushLiveSlot('follower', {
      queueId: `sim-follow-${stamp}`,
      senderNickname: 'Marcos Seguidor',
      repeatCount: 1,
      effectLabel: 'Seguiu o canal',
      polarity: 'neutral',
    });
    syncHudNow();
  }, [isAdmin, pushLiveSlot, syncHudNow]);

  const handleAdminSimulateShare = useCallback(() => {
    if (!isAdmin) return;
    const stamp = Date.now();
    const world = worldRef.current;
    const triggered = processShareForTower(
      world,
      { id: 'admin-share-tester', name: 'Carla Live' },
      socialRulesRef.current,
    );
    if (triggered > 0) {
      communityTowerAudio.playPowerup('boost');
    }
    const individualShares = world.viewerSharesAccumulator['admin-share-tester'] ?? 0;
    pushLiveSlot('share', {
      queueId: `sim-share-${stamp}`,
      senderNickname: 'Carla Live',
      repeatCount: 1,
      effectLabel:
        triggered > 0
          ? `Velocidade +50% · +${socialRulesRef.current.shareBlocks} blocos`
          : `Compartilhou (${individualShares}/${socialRulesRef.current.shareThreshold})`,
      polarity: 'positive',
    });
    syncHudNow();
  }, [isAdmin, pushLiveSlot, syncHudNow]);

  const handleAdminSimulateMember = useCallback(() => {
    if (!isAdmin) return;
    const stamp = Date.now();
    processMemberJoinForTower(worldRef.current, {
      id: `admin-member-${stamp}`,
      name: 'Sofia Mendes',
    });
    pushLiveSlot('member', {
      queueId: `sim-member-${stamp}`,
      senderNickname: 'Sofia Mendes',
      repeatCount: 1,
      effectLabel: 'Entrou na live',
      polarity: 'neutral',
    });
    syncHudNow();
  }, [isAdmin, pushLiveSlot, syncHudNow]);

  const handleAdminSimulateBurst20 = useCallback(() => {
    if (!isAdmin) return;
    const world = worldRef.current;
    const stamp = Date.now();
    for (let i = 0; i < 20; i += 1) {
      const isBuilder = i % 2 === 0;
      const tierIdx = Math.floor(i / 2) % 3; // Use 5 / 30 / 70 tiers for balanced readable burst
      if (isBuilder) {
        const tier = PROGRESSIVE_VEHICLE_TIERS[tierIdx];
        const rule = builderGiftRules[tierIdx] ?? builderGiftRules[0];
        enqueueSplitGiftOrders(world, {
          team: 'builders',
          viewerId: `burst-b-${i}-${stamp}`,
          viewerName: SIM_BUILDER_NAMES[Math.floor(i / 2) % SIM_BUILDER_NAMES.length],
          giftName: rule?.selectedGiftName || tier.label,
          interactionLabel: 'Drone',
          giftImageUrl: rule?.selectedGiftImageUrl ?? null,
          brickCount: rule?.blockAmount ?? tier.blockCount,
          effectType: rule?.effectType ?? 'bricks_delivery',
          actionIntensity: tier.intensity,
          sourceKind: 'manual_test',
        });
      } else {
        const tier = PROGRESSIVE_BOMB_TIERS[tierIdx];
        const rule = destroyerGiftRules[tierIdx] ?? destroyerGiftRules[0];
        enqueueSplitGiftOrders(world, {
          team: 'destroyers',
          viewerId: `burst-d-${i}-${stamp}`,
          viewerName: SIM_DESTROYER_NAMES[Math.floor(i / 2) % SIM_DESTROYER_NAMES.length],
          giftName: rule?.selectedGiftName || tier.label,
          interactionLabel: 'Bomba',
          giftImageUrl: rule?.selectedGiftImageUrl ?? null,
          brickCount: rule?.blockAmount ?? tier.blockCount,
          effectType: rule?.effectType ?? 'bomb',
          actionIntensity: tier.intensity,
          sourceKind: 'manual_test',
        });
      }
    }
    pushLiveSlot('gift', {
      queueId: `sim-burst-${stamp}`,
      senderNickname: 'Rajada 20x',
      repeatCount: 20,
      effectLabel: '20 interações enviadas',
      polarity: 'neutral',
    });
    syncHudNow();
  }, [isAdmin, builderGiftRules, destroyerGiftRules, pushLiveSlot, syncHudNow]);

  const [isMobileViewportPortrait, setIsMobileViewportPortrait] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.innerWidth < 768 && window.innerHeight >= window.innerWidth;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncViewport = () => {
      setIsMobileViewportPortrait(
        window.innerWidth < 768 && window.innerHeight >= window.innerWidth,
      );
    };
    syncViewport();
    window.addEventListener('resize', syncViewport);
    return () => window.removeEventListener('resize', syncViewport);
  }, []);

  const isPortrait = settings.aspectMode === '9:16';
  const useVerticalThirds = isPortrait || isMobileViewportPortrait;
  const livepixPublicAddress = formatLivePixDisplayAddress(livepixSettings?.publicUrl || '');

  const cameraLayout = resolveGameCameraLayout('community-tower', Boolean(camera?.enabled));
  const isCustomStudioLayout = Boolean(studioGameLayout?.enabled);
  const isCameraSplitTop = cameraLayout.isSplitTop && !isCustomStudioLayout;
  const isCameraSplitActive = isCameraSplitTop;

  const pickerRule = useMemo(
    () => effectiveGiftRules.find((r) => r.id === pickerRuleId) ?? null,
    [effectiveGiftRules, pickerRuleId],
  );

  // Single preserved game canvas layer (rendered inside the 2nd third in vertical mode, or full stage in 16:9 desktop)
  const gameStageLayer = (
    <>
      <CommunityTowerCanvas2D
        worldRef={worldRef}
        isPaused={isPaused || hasMirrorSync}
        liveGateBlocked={liveGateBlocked}
        isPortrait={useVerticalThirds}
        buildSpeedMultiplier={settings.buildSpeedMultiplier}
        callbacksRef={callbacksRef}
        onFrameTick={handleFrameTick}
      />

      {/* Completely Invisible Directional Manual Steering Overlay (Left half = Left, Right half = Right; auto-builds on pass!) */}
      {settings.builderControlMode === 'manual' && !liveGateBlocked && (
        <div
          data-testid="ct-invisible-manual-controls"
          aria-label="Controle direcional invisível do construtor"
          onPointerDown={handleInvisibleControlPointerDown}
          onPointerMove={handleInvisibleControlPointerMove}
          onPointerUp={handleInvisibleControlPointerEnd}
          onPointerCancel={handleInvisibleControlPointerEnd}
          onPointerLeave={handleInvisibleControlPointerEnd}
          className="absolute inset-0 z-[5] grid grid-cols-2 bg-transparent opacity-0 select-none touch-none cursor-pointer"
        >
          <div data-testid="ct-manual-zone-left" className="w-full h-full" />
          <div data-testid="ct-manual-zone-right" className="w-full h-full" />
        </div>
      )}

      {/* LivePix Floating Widget Overlay */}
      {livepixSettings && (
        <LivePixWidgetOverlay
          settings={livepixSettings}
          reloadNonce={livepixReloadNonce}
          studioGameLayout={studioGameLayout}
          gameId="community"
        />
      )}



      {/* TikTok Live Gate (bypassed automatically for Admin free play; keeps HUD gift swaps clickable) */}
      {liveGateBlocked && (
        <div
          data-testid="ct-live-gate-overlay"
          className={`pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[#040814]/72 text-center ${
            useVerticalThirds ? 'p-2' : 'p-4'
          }`}
        >
          <div
            className={`pointer-events-auto max-w-sm rounded-2xl border border-white/15 bg-[#161D31]/95 shadow-2xl ${
              useVerticalThirds ? 'p-3' : 'p-5'
            }`}
          >
            <div
              className={`mx-auto flex items-center justify-center rounded-2xl bg-rose-500/15 border border-rose-500/35 text-rose-300 ${
                useVerticalThirds ? 'mb-1.5 h-8 w-8' : 'mb-3 h-12 w-12'
              }`}
            >
              <Lock className={useVerticalThirds ? 'w-4 h-4' : 'w-6 h-6'} aria-hidden="true" />
            </div>
            <h3 className={useVerticalThirds ? 'text-xs font-black text-white' : 'text-base font-black text-white'}>
              Conecte sua Live do TikTok
            </h3>
            <p className={`mt-1 text-slate-300 leading-relaxed ${useVerticalThirds ? 'text-[10px]' : 'text-xs'}`}>
              A Torre da Comunidade 2D inicia automaticamente assim que sua transmissão ao vivo
              estiver conectada para receber presentes, curtidas e novos seguidores.
            </p>
            {activeUsername && (
              <p className="mt-1.5 text-[10px] font-bold text-amber-300">
                Perfil configurado: @{activeUsername}
              </p>
            )}
          </div>
        </div>
      )}
    </>
  );

  const arenaStage = (
    <div
      data-testid="ct-arena-canvas"
      data-state={isPaused ? 'paused' : liveGateBlocked ? 'locked' : 'playing'}
      data-camera-x={hud.cameraX}
      data-camera-y={hud.cameraY}
      data-blocks-count={hud.activeBlocksCount}
      data-round={hud.roundNumber}
      data-destroyers-wins={hud.destroyersRoundWins}
      data-builders-wins={hud.buildersRoundWins}
      data-ice-timer={hud.iceSlowDisplay}
      data-energy-timer={hud.energyBoostDisplay}
      className={
        captureMode
          ? 'relative w-full h-full bg-slate-950 overflow-hidden flex flex-col'
          : isFullscreen
            ? useVerticalThirds
              ? 'relative w-full h-full max-w-[480px] bg-slate-950 overflow-hidden shadow-2xl mx-auto flex flex-col'
              : 'relative w-full h-full bg-slate-950 overflow-hidden flex flex-col'
          : `relative rounded-2xl border-2 border-slate-800 bg-slate-950 overflow-hidden shadow-2xl transition-all duration-200 flex flex-col ${
              useVerticalThirds
                ? isCameraSplitActive
                  ? 'w-full max-w-[440px] h-[min(760px,calc(100dvh-130px))] min-h-[520px] sm:h-[820px] sm:max-h-[860px] mx-auto'
                  : 'w-full max-w-[440px] h-[calc(100dvh-130px)] min-h-[520px] sm:h-[810px] max-h-[860px] mx-auto'
                : isCameraSplitActive
                  ? 'w-full h-[660px] sm:h-[720px] max-h-[84dvh]'
                  : 'w-full aspect-video min-h-[420px] sm:min-h-[580px] max-h-[760px]'
            }`
      }
    >
      {/* Split Camera Top (Predefined Community Tower preset: 28%) */}
      {isCameraSplitTop && camera && (
        <div
          data-testid="ct-camera-split-top"
          className="w-full relative z-20 border-b border-white/15 shrink-0"
          style={{ height: `${cameraLayout.splitHeightPct}%` }}
        >
          <LiveCameraStage
            camera={camera}
            username={activeUsername}
            liveStatus={status}
            compact
            onExitFullscreen={isFullscreen ? onExitFullscreen : undefined}
          />
        </div>
      )}

      {/* Main Stage Container: Full-bleed animated game canvas continuously visible behind all HUD divisions */}
      <div
        className="relative w-full flex-1 min-h-0 overflow-hidden"
        style={
          isCameraSplitActive
            ? { height: `${cameraLayout.gameHeightPct}%` }
            : undefined
        }
      >
        {gameStageLayer}
        <CommunityTowerBroadcastHud
          hud={hud}
          isPortrait={useVerticalThirds}
          isFullscreen={isFullscreen}
          isCameraSplitActive={isCameraSplitActive}
          livepixPublicAddress={livepixPublicAddress}
          liveControlButtons={liveControlButtons}
          studioGameLayout={studioGameLayout}
          camera={camera}
          activeUsername={activeUsername}
          liveStatus={status}
          onQuickSwapGiftRule={(ruleId) => setPickerRuleId(ruleId)}
          isPaused={isPaused}
          onTogglePause={() => setIsPaused((p) => !p)}
          onSkipAlert={handleSkipAlert}
          onExitFullscreen={onExitFullscreen}
          liveLikeRankings={effectiveLikeRankings}
          liveCoinRankings={effectiveCoinRankings}
          liveMaxLoveCombo={maxLoveCombo}
          builderGiftRules={builderGiftRules}
          destroyerGiftRules={destroyerGiftRules}
          socialRules={socialRules}
          liveInteractionSlots={liveInteractionSlots}
          expandedSlotIds={expandedSlotIds}
        />
      </div>
    </div>
  );

  const giftPickerModal = (
    <TowerGiftPickerModal
      open={Boolean(pickerRule)}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) setPickerRuleId(null);
      }}
      sideLabel={pickerRule?.side === 'builders' ? 'Construtores' : 'Destruidores'}
      sidePolarity={pickerRule?.side === 'builders' ? 'positive' : 'negative'}
      slotLabel={pickerRule?.selectedGiftName || pickerRule?.label || 'Presente local'}
      currentSelectedId={pickerRule?.selectedGiftId ?? null}
      lockedDiamondCount={pickerRule?.minDiamonds ?? null}
      fixedPoints={pickerRule?.blockAmount ?? null}
      categoryLabel={pickerRule?.categoryLabel ?? null}
      catalog={catalogGifts}
      loading={catalogLoading}
      error={null}
      onRefreshCatalog={() => {
        void fetchCatalogGifts();
      }}
      onPickGift={(gift) => {
        if (!pickerRule) return;
        const validation = validateAndApplyGiftSwapToCommunityRule(pickerRule, gift);
        if (!validation.ok) {
          toast.error(validation.error);
          return;
        }
        setLocalOverrides((prev) => ({
          ...prev,
          [pickerRule.id]: {
            ...(prev[pickerRule.id] ?? {}),
            selectedGiftId: validation.nextRule.selectedGiftId,
            selectedGiftName: validation.nextRule.selectedGiftName,
            selectedGiftImageUrl: validation.nextRule.selectedGiftImageUrl,
            minDiamonds: pickerRule.minDiamonds,
            blockAmount: pickerRule.blockAmount,
            brickCount: pickerRule.brickCount,
          },
        }));
        setPickerRuleId(null);
        toast.success(
          `Presente "${gift.name}" (${gift.diamond_count} moedas) aplicado na Torre da Comunidade.`,
        );
      }}
    />
  );

  if (captureMode) {
    return (
      <div className="relative w-full h-full bg-[#040814] flex flex-col overflow-hidden">
        <div className="flex-1 min-h-0 flex flex-col">{arenaStage}</div>
      </div>
    );
  }

  if (isFullscreen) {
    return (
      <div className="fixed inset-0 z-50 h-dvh w-full bg-[#040814] pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)] flex flex-col overflow-hidden">
        <div className="flex-1 min-h-0 flex flex-col">{arenaStage}</div>
        {giftPickerModal}
      </div>
    );
  }

  return (
    <div className="w-full max-w-6xl mx-auto space-y-3 pb-6">
      {/* Standardized Game Header & Controls */}
      <GameTabHeader
        headerTestId="ct-game-header"
        title="Torre da Comunidade"
        subtitle="Sua audiência constrói a torre enquanto rivais tentam derrubá-la."
        status={status}
        activeUsername={activeUsername}
        onBackToGames={onBackToGames}
        backButtonTestId="ct-back-to-games-btn"
        statusTestId="ct-live-sync-status"
        onCopyTikTokLiveLink={handleCopyTikTokLiveLink}
        copiedLiveLink={copiedLiveLink}
        copyLinkTestId="ct-copy-tiktok-live-link-btn"
        onEnterFullscreen={onEnterFullscreen}
        fullscreenTestId="ct-fullscreen-btn"
        camera={camera}
        cameraPresetSpec={cameraLayout.preset.shortSpec}
        cameraToggleTestId="ct-camera-toggle-btn"
        controls={
          <>
            <div
              role="group"
              aria-label="Modo do Construtor"
              className="inline-flex rounded-xl border border-white/10 bg-[#090C15] p-0.5"
            >
              <button
                type="button"
                data-testid="ct-mode-auto-btn"
                onClick={() => handleToggleControlMode('auto')}
                className={`inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  settings.builderControlMode === 'auto'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Bot className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                Automático
              </button>
              <button
                type="button"
                data-testid="ct-mode-manual-btn"
                onClick={() => handleToggleControlMode('manual')}
                className={`inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  settings.builderControlMode === 'manual'
                    ? 'bg-amber-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Gamepad2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                Manual
              </button>
            </div>

            <div className="inline-flex rounded-xl border border-white/10 bg-[#090C15] p-0.5">
              <button
                type="button"
                data-testid="ct-aspect-16-9-btn"
                aria-label="Formato 16:9 horizontal"
                onClick={() => handleToggleAspect('16:9')}
                className={`inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                  !isPortrait ? 'bg-rose-600 text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                <Monitor className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                16:9
              </button>
              <button
                type="button"
                data-testid="ct-aspect-9-16-btn"
                aria-label="Formato 9:16 vertical"
                onClick={() => handleToggleAspect('9:16')}
                className={`inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                  isPortrait ? 'bg-rose-600 text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                9:16
              </button>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label={isPaused ? 'Retomar jogo' : 'Pausar jogo'}
              onClick={() => setIsPaused((p) => !p)}
              className="min-h-[44px] min-w-[44px] sm:min-h-[34px] sm:min-w-[34px]"
            >
              {isPaused ? (
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Pause className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label={settings.soundEnabled ? 'Desativar som' : 'Ativar som'}
              onClick={() =>
                setSettings((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }))
              }
              className="min-h-[44px] min-w-[44px] sm:min-h-[34px] sm:min-w-[34px]"
            >
              {settings.soundEnabled ? (
                <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="ct-finish-round-btn"
              disabled={liveGateBlocked}
              onClick={handleFinishRound}
              className="min-h-[44px] sm:min-h-[34px]"
            >
              <Flag className="w-3.5 h-3.5 mr-1 text-amber-300" aria-hidden="true" />
              Encerrar Rodada
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="ct-reset-scoreboard-btn"
              disabled={liveGateBlocked}
              onClick={handleResetScoreboard}
              className="min-h-[44px] sm:min-h-[34px]"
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
            data-testid="ct-open-rules-btn"
            onClick={() => setShowRulesDrawer((v) => !v)}
            className="w-full sm:w-auto min-h-[44px] sm:min-h-[34px]"
          >
            <Settings2 className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
            Presentes e Regras
          </Button>
        }
        isAdmin={isAdmin}
        adminTestBarTestId="ct-admin-sim-toolbar"
        adminTestBar={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="ct-sim-likes-btn"
              onClick={handleAdminSimulateLikes}
              className="min-h-[40px] sm:min-h-[32px]"
            >
              <Snowflake className="w-3.5 h-3.5 mr-1 text-sky-300" aria-hidden="true" />
              +{socialRules.likesThreshold} Curtidas
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="ct-sim-share-btn"
              onClick={handleAdminSimulateShare}
              className="min-h-[40px] sm:min-h-[32px]"
            >
              <Zap className="w-3.5 h-3.5 mr-1 text-emerald-300" aria-hidden="true" />
              +1 Compartilhar
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="ct-sim-follow-btn"
              onClick={handleAdminSimulateFollow}
              className="min-h-[40px] sm:min-h-[32px]"
            >
              <UserPlus className="w-3.5 h-3.5 mr-1 text-slate-300" aria-hidden="true" />
              Novo Seguidor
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="ct-sim-member-btn"
              onClick={handleAdminSimulateMember}
              className="min-h-[40px] sm:min-h-[32px]"
            >
              <Users className="w-3.5 h-3.5 mr-1 text-sky-300" aria-hidden="true" />
              Entrou na Live
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="ct-sim-burst-btn"
              onClick={handleAdminSimulateBurst20}
              className="min-h-[40px] sm:min-h-[32px]"
            >
              <Radio className="w-3.5 h-3.5 mr-1 text-cyan-300" aria-hidden="true" />
              Rajada 20
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="ct-sim-reset-btn"
              onClick={handleResetTower}
              className="min-h-[40px] sm:min-h-[32px]"
            >
              <RotateCcw className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
              Reiniciar
            </Button>
            <div className="w-full grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-2 border-t border-white/10">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-black uppercase tracking-wider text-emerald-300 mr-1">
                  Construtores:
                </span>
                {PROGRESSIVE_VEHICLE_TIERS.map((v, idx) => {
                  const points = builderGiftRules[idx]?.blockAmount ?? v.blockCount;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      data-testid={`ct-sim-vehicle-${idx}`}
                      onClick={() => handleAdminSpawnVehicleTier(idx)}
                      className="min-h-[36px] sm:min-h-[28px] px-2.5 py-1 rounded-lg border border-emerald-500/35 bg-emerald-950/60 hover:bg-emerald-900/70 text-[11px] sm:text-[10px] font-bold text-emerald-100 cursor-pointer"
                    >
                      Drone (+{points.toLocaleString('pt-BR')})
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-black uppercase tracking-wider text-rose-300 mr-1">
                  Destruidores:
                </span>
                {PROGRESSIVE_BOMB_TIERS.map((b, idx) => {
                  const points = destroyerGiftRules[idx]?.blockAmount ?? b.blockCount;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      data-testid={`ct-sim-bomb-${idx}`}
                      onClick={() => handleAdminSpawnBombTier(idx)}
                      className="min-h-[36px] sm:min-h-[28px] px-2.5 py-1 rounded-lg border border-rose-500/35 bg-rose-950/60 hover:bg-rose-900/70 text-[11px] sm:text-[10px] font-bold text-rose-100 cursor-pointer"
                    >
                      Bomba (-{points.toLocaleString('pt-BR')})
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        }
      />

      {/* Arena Stage */}
      {arenaStage}

      {/* RULES & ISOLATED PER-GAME OVERRIDES DRAWER */}
      {showRulesDrawer && (
        <section
          data-testid="ct-rules-panel"
          className="rounded-2xl border border-white/10 bg-[#161D31] p-3.5 sm:p-4 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5">
            <div>
              <h2 className="text-sm font-black text-white">
                Configurações e Presentes
              </h2>
              <p className="text-xs text-slate-400">
                Personalize quais presentes ajudam ou atrapalham a torre durante sua live.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              {onOpenLiveConfig && (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={onOpenLiveConfig}
                  className="flex-1 sm:flex-none min-h-[44px] sm:min-h-[34px]"
                >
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
                  className="flex-1 sm:flex-none min-h-[44px] sm:min-h-[34px]"
                >
                  Restaurar Padrão Global
                </Button>
              )}
            </div>
          </div>

          {/* Special Social Triggers (Destruidores 100 Curtidas Individuais / Construtores 5 Compartilhamentos Individuais) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="rounded-xl border border-rose-500/30 bg-rose-950/25 p-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-black text-rose-200 flex items-center gap-1">
                  <Snowflake className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Destruidores • Velocidade -50% e -{socialRules.likesBlocks} blocos</span>
                </p>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  {socialRules.likesThreshold} curtidas individuais → velocidade -50% e -
                  {socialRules.likesBlocks} blocos
                </p>
              </div>
              <input
                type="number"
                inputMode="numeric"
                min={10}
                max={500}
                aria-label="Curtidas necessárias"
                value={socialRules.likesThreshold}
                onChange={(e) =>
                  setSocialRules((prev) => ({
                    ...prev,
                    likesThreshold: Math.max(10, Number(e.target.value) || 100),
                  }))
                }
                className="w-20 min-h-[44px] sm:min-h-[36px] shrink-0 rounded-lg border border-rose-400/40 bg-[#090C15] px-2 py-1 text-base sm:text-xs font-bold text-rose-200 text-center"
              />
            </div>

            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/25 p-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-black text-emerald-200 flex items-center gap-1">
                  <Share2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Construtores • Velocidade +50% e +{socialRules.shareBlocks} blocos</span>
                </p>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  {socialRules.shareThreshold}{' '}
                  {socialRules.shareThreshold === 1
                    ? 'compartilhamento individual'
                    : 'compartilhamentos individuais'}{' '}
                  → velocidade +50% e +{socialRules.shareBlocks} blocos
                </p>
              </div>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={100}
                aria-label="Compartilhamentos para Velocidade"
                value={socialRules.shareThreshold}
                onChange={(e) =>
                  setSocialRules((prev) => ({
                    ...prev,
                    shareThreshold: Math.max(1, Number(e.target.value) || 5),
                  }))
                }
                className="w-20 min-h-[44px] sm:min-h-[36px] shrink-0 rounded-lg border border-emerald-400/40 bg-[#090C15] px-2 py-1 text-base sm:text-xs font-bold text-emerald-200 text-center"
              />
            </div>
          </div>

          {/* 5x5 Fixed Gift Categories with Same-Coin-Tier Local Gift Override */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {([
              {
                title: 'Construtores — 5 Categorias Fixas (+ 1 Compartilhamentos = 6 Opções)',
                list: builderGiftRules,
                tone: 'emerald' as const,
              },
              {
                title: 'Destruidores — 5 Categorias Fixas (+ 1 Curtidas = 6 Opções)',
                list: destroyerGiftRules,
                tone: 'rose' as const,
              },
            ]).map((group) => (
              <div
                key={group.title}
                className="rounded-xl border border-white/10 bg-[#090C15]/70 p-3 space-y-2"
              >
                <h3
                  className={`text-xs font-black uppercase tracking-wider ${
                    group.tone === 'emerald' ? 'text-emerald-300' : 'text-rose-300'
                  }`}
                >
                  {group.title}
                </h3>
                {group.list.map((rule) => (
                  <div
                    key={rule.id}
                    data-testid={`ct-rule-row-${rule.id}`}
                    className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#161D31] px-2.5 py-2"
                  >
                    <button
                      type="button"
                      data-testid={`ct-rule-swap-btn-${rule.id}`}
                      onClick={() => setPickerRuleId(rule.id)}
                      className="text-left min-w-0 min-h-[44px] sm:min-h-0 flex-1 flex flex-col justify-center cursor-pointer hover:underline"
                    >
                      <p className="text-xs font-bold text-white truncate">
                        <span className="text-[10px] font-black text-slate-400 mr-1">
                          {rule.categoryLabel || `Presente ${rule.categoryIndex || 1}`}:
                        </span>
                        {rule.selectedGiftName || rule.label}
                        {rule.isLocalOverride && (
                          <span className="ml-1.5 text-[10px] text-amber-300">(Local)</span>
                        )}
                      </p>
                      <p className="text-[10px] text-slate-400">
                        {rule.minDiamonds} {rule.minDiamonds === 1 ? 'moeda' : 'moedas'} (fixo) •
                        Toque para trocar presente de mesma faixa
                      </p>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        data-testid={`ct-rule-fixed-points-${rule.id}`}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-mono font-black ${
                          group.tone === 'emerald'
                            ? 'border-emerald-500/35 bg-emerald-950/40 text-emerald-200'
                            : 'border-rose-500/35 bg-rose-950/40 text-rose-200'
                        }`}
                      >
                        <Lock className="w-3 h-3 opacity-80" aria-hidden="true" />
                        {group.tone === 'emerald' ? '+' : '-'}
                        {rule.blockAmount.toLocaleString('pt-BR')} pts
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </section>
      )}

      <GameStudioInfoCard
        gameTitle="Torre da Comunidade"
        aspectBadge="9:16 Vertical · Live"
        objective="A comunidade disputa ao vivo construindo ou demolindo a torre em tempo real. Construtores sobem blocos até o topo enquanto Destruidores lançam bombas para derrubar a estrutura."
        interactions="Os 5 presentes dos Construtores enviam drones construtores (+12 a +3.000 pontos) e os 5 dos Destruidores lançam explosivos (-12 a -3.000 pontos). Curtidas reduzem a velocidade (-50%) e compartilhamentos ativam turbo (+50%)."
        controlsTip="Personalize os presentes no botão Configurações e Presentes ou use os Presentes Globais do Studio. Clique em Tela Cheia para transmitir no celular ou copie o link 9:16 para o TikTok LIVE Studio."
        highlights={[
          'Construtores vs. Destruidores',
          '5 presentes por lado (padrão global)',
          'Efeitos de curtidas e compartilhamentos',
        ]}
        onOpenSettings={() => setShowRulesDrawer((v) => !v)}
        settingsOpen={showRulesDrawer}
        settingsLabel="Configurações e Presentes"
        testId="ct-info-card"
      />

      <GameTikTokLiveCaptureSection
        gameId="community-tower"
        activeUsername={activeUsername}
        accountId={accountId}
        status={status}
      />

      {/* TikTok Gift Picker for Isolated Per-Game Override (Locked to exact coin tier) */}
      {giftPickerModal}
    </div>
  );
}
