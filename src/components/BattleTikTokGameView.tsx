import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Camera,
  CameraOff,
  ChevronLeft,
  Coins,
  FlipHorizontal2,
  Heart,
  Maximize2,
  Minimize2,
  Pause,
  Pencil,
  Play,
  RefreshCw,
  RotateCcw,
  Settings,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  X,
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
import {
  DEFAULT_BATTLE_TIKTOK_DURATION_SEC,
  createEmptyBattleTikTokState,
  createShowcaseBattleTikTokState,
  formatBattleTikTokClock,
  processBattleTikTokCoinEvent,
  processBattleTikTokLikeEvent,
  processBattleTikTokSocialOrMemberEvent,
  resetDailyBattleTikTokTitles,
  resolveBattleTikTokRound,
  resolveDailyChampionsForDisplay,
  resolveParticipantChampionFrame,
  startNextBattleTikTokRound,
  syncBattleTikTokLiveMetrics,
  syncBattleTikTokServerRankings,
  stepBattleTikTokTimer,
} from '../game/battleTikTok/engine';
import {
  type ArenaLeaderSide,
  type DeltaImpactTier,
  type GiftFeedbackTier,
  RANK_MOVEMENT_TTL_MS,
  type RankMovementEntry,
  detectScoreDelta,
  didArenaChallengerChange,
  getArenaLeader,
  getDeltaImpactTier,
  getGiftFeedbackTier,
  getTimerTensionTier,
  isCloseTopRace,
  updateRankMovementTracker,
} from '../game/battleTikTok/reactiveHud';
import {
  MAX_CONCURRENT_FIREWORKS,
  createGiftFireworkInstance,
  shouldTriggerGiftFireworkForLiveEvent,
  type GiftFireworkInstance,
  type GiftFireworkPayload,
} from '../game/battleTikTok/giftFireworks';
import {
  type BattleTikTokAdminMvpPatch,
  type BattleTikTokDailyState,
  type BattleTikTokRankingResetScope,
  type BattleTikTokWeeklyTopState,
  type WeeklySessionTotalsEntry,
  applyDailyStateToMatch,
  buildCompactMirrorWeeklyTop,
  clearDailyStateFromStorage,
  clearWeeklySessionFloor,
  clearWeeklyTopFromStorage,
  computeWeeklySessionDeltas,
  createEmptyDailyState,
  createEmptyWeeklyTopState,
  createShowcaseWeeklyTopState,
  ensureCurrentWeek,
  extractDailyStateFromMatch,
  getBrazilDayKey,
  hasDailyStateData,
  hasWeeklyTopData,
  loadDailyStateFromStorage,
  loadWeeklySessionFloor,
  loadWeeklyTopFromStorage,
  mergeDailyStates,
  mergeWeeklyTopStates,
  normalizeBoundTikTokHandle,
  normalizeRankingAccountId,
  recordWeeklyAccumulatedDelta,
  recordWeeklyRoundVictory,
  saveDailyStateToStorage,
  saveWeeklySessionFloor,
  saveWeeklyTopToStorage,
  syncWeeklyRecordsFromMatch,
} from '../game/battleTikTok/weeklyRecords';
import {
  BattleTikTokWeeklyRankingOverlay,
  type WeeklyRankingOverlayTab,
} from './battleTikTok/BattleTikTokWeeklyRankingOverlay';
import {
  adminUpdateBattleTikTokMvp,
  fetchBattleTikTokWeeklyTop,
  resetBattleTikTokRankings,
  syncBattleTikTokWeeklyTop,
} from '../utils/accountApi';
import type { UserAccountPublic } from '../types/account';
import {
  playCoinSound,
  playFinalTickSound,
  playFireworkExplosionSound,
  playFireworkLaunchSound,
  playLikeSound,
  playNewRecordSound,
  playTensionZoneSound,
  playTop5NewLeaderSound,
  playViradaSound,
  unlockBattleAudio,
} from '../game/battleTikTok/soundEffects';
import type {
  BattleTikTokInteractionCategory,
  BattleTikTokInteractionSlotItem,
  BattleTikTokMatchState,
  BattleTikTokRoundDurationSec,
} from '../game/battleTikTok/types';
import type { LiveCameraController } from '../hooks/useLiveCamera';
import type { LivePixUserSettings } from '../types/livepix';
import type {
  CoinRankingEntry,
  HighestLoveComboRecord,
  LikeRankingEntry,
  LiveConnectionStatus,
  LiveEventItem,
  RecentGiftRecord,
  SessionStats,
} from '../types/tiktok';
import {
  getBattleArenaGridTemplateRows,
  getGameCameraPreset,
} from '../utils/gameCameraPresets';
import { LivePixWidgetOverlay } from './LivePixWidgetOverlay';
import {
  BattleTikTokArenaPanel,
  type FloatingDeltaItem,
} from './battleTikTok/BattleTikTokArenaPanel';
import { formatScorePtBr } from './battleTikTok/BattleTikTokHudIcons';
import { BattleTikTokAdminMvpModal } from './battleTikTok/BattleTikTokAdminMvpModal';
import { BattleTikTokResetRankingModal } from './battleTikTok/BattleTikTokResetRankingModal';
import { BattleTikTokRoundSummaryModal } from './battleTikTok/BattleTikTokRoundSummaryModal';
import { BattleTikTokTop10Table } from './battleTikTok/BattleTikTokTop10Table';
import {
  BattleTikTokArea1Row2,
  BattleTikTokCameraEmblemsBand,
  BattleTikTokGrandChampionsRow,
  BattleTikTokScoreboardBand,
} from './battleTikTok/BattleTikTokTopPanels';
import { GiftFireworksOverlay } from './battleTikTok/GiftFireworksOverlay';
import { BRAND_LOGO_SRC } from './BrandMark';
import {
  FIXED_FOOTER_HEIGHT_PCT,
  FIXED_HEADER_HEIGHT_PCT,
  type StudioGameLayoutSettings,
} from '../utils/gameLayoutHelpers';
import { StudioFreeElementSlot } from './game/StudioFreeElementSlot';

export interface BattleTikTokGameViewProps {
  authToken?: string | null;
  accountId?: string | null;
  boundTikTokUsername?: string | null;
  initialWeeklyTop?: BattleTikTokWeeklyTopState | null;
  initialDailyState?: BattleTikTokDailyState | null;
  status?: LiveConnectionStatus;
  activeUsername?: string;
  likeRankings?: LikeRankingEntry[];
  coinRankings?: CoinRankingEntry[];
  stats?: SessionStats | null;
  recentGifts?: RecentGiftRecord[];
  maxLoveCombo?: HighestLoveComboRecord | null;
  subscribeLiveEvents?: (listener: (event: LiveEventItem) => void) => () => void;
  onResetServerRankings?: () => void;
  onAccountUpdated?: (account: UserAccountPublic) => void;
  isFullscreen?: boolean;
  captureMode?: boolean;
  onEnterFullscreen?: () => void;
  onExitFullscreen?: () => void;
  onBackToGames?: () => void;
  camera?: LiveCameraController;
  livepixSettings?: LivePixUserSettings;
  livepixReloadNonce?: number;
  studioGameLayout?: StudioGameLayoutSettings;
  isAdmin?: boolean;
  adminMvpEditorEnabled?: boolean;
  mirrorState?: Record<string, unknown> | null;
}

const DURATION_OPTIONS: Array<{ value: BattleTikTokRoundDurationSec; label: string }> = [
  { value: 60, label: '01:00' },
  { value: 180, label: '03:00' },
  { value: 300, label: '05:00' },
  { value: 600, label: '10:00' },
];

const EMPTY_LIKE_RANKINGS: LikeRankingEntry[] = [];
const EMPTY_COIN_RANKINGS: CoinRankingEntry[] = [];
const EMPTY_RECENT_GIFTS: RecentGiftRecord[] = [];

function rankDeltaMapsEqual(a: Map<string, number>, b: Map<string, number>): boolean {
  if (a.size !== b.size) return false;
  for (const [k, v] of a.entries()) {
    if (b.get(k) !== v) return false;
  }
  return true;
}

function buildCompactMirrorMatchState(state: BattleTikTokMatchState): BattleTikTokMatchState {
  const keepKeys = new Set<string>();
  for (const r of state.coinsRankings) {
    if (r.userKey && !r.userKey.startsWith('empty_')) keepKeys.add(r.userKey);
  }
  for (const r of state.likesRankings) {
    if (r.userKey && !r.userKey.startsWith('empty_')) keepKeys.add(r.userKey);
  }
  const optionalKeys = [
    state.arenaCoins.fighterLeft.userKey,
    state.arenaCoins.fighterRight.userKey,
    state.arenaLikes.fighterLeft.userKey,
    state.arenaLikes.fighterRight.userKey,
    state.topCoinsWinner?.userKey,
    state.topLikesWinner?.userKey,
    state.roundCoinsChampion?.userKey,
    state.roundLikesChampion?.userKey,
    state.roundCoinsChampionUserKey,
    state.roundLikesChampionUserKey,
    state.roundSummary?.coinsWinner?.userKey,
    state.roundSummary?.likesWinner?.userKey,
    state.liveMetrics.biggestGift?.userKey,
    state.liveMetrics.biggestCombo?.userKey,
  ];
  for (const key of optionalKeys) {
    if (key && !key.startsWith('slot_') && !key.startsWith('empty_')) {
      keepKeys.add(key);
    }
  }
  const compactParticipants: BattleTikTokMatchState['participants'] = {};
  for (const key of keepKeys) {
    const p = state.participants[key];
    if (p) compactParticipants[key] = p;
  }
  return {
    ...state,
    remainingMs: Math.ceil(Math.max(0, state.remainingMs) / 500) * 500,
    celebrationRemainingMs: Math.ceil(Math.max(0, state.celebrationRemainingMs) / 500) * 500,
    participants: compactParticipants,
  };
}

const RAJDHANI_FONT_STYLESHEET =
  'https://fonts.googleapis.com/css2?family=Rajdhani:wght@600;700&display=swap';

function ensureRajdhaniFontLoaded(): void {
  if (typeof document === 'undefined' || !document.head) return;
  if (document.querySelector(`link[href="${RAJDHANI_FONT_STYLESHEET}"]`)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = RAJDHANI_FONT_STYLESHEET;
  document.head.appendChild(link);
}

export function BattleTikTokGameView({
  authToken = null,
  accountId = null,
  boundTikTokUsername = null,
  initialWeeklyTop = null,
  initialDailyState = null,
  status = 'idle',
  activeUsername = 'leveluplive',
  likeRankings = EMPTY_LIKE_RANKINGS,
  coinRankings = EMPTY_COIN_RANKINGS,
  stats = null,
  recentGifts = EMPTY_RECENT_GIFTS,
  maxLoveCombo = null,
  subscribeLiveEvents,
  onResetServerRankings,
  onAccountUpdated,
  isFullscreen = false,
  captureMode = false,
  onEnterFullscreen,
  onExitFullscreen,
  onBackToGames,
  camera,
  livepixSettings,
  livepixReloadNonce = 0,
  studioGameLayout,
  isAdmin = false,
  adminMvpEditorEnabled = false,
  mirrorState = null,
}: BattleTikTokGameViewProps) {
  const normalizedAccountId = normalizeRankingAccountId(accountId);
  const normalizedBoundHandle = normalizeBoundTikTokHandle(boundTikTokUsername);
  const canEditAdminMvps = Boolean(isAdmin && adminMvpEditorEnabled && !captureMode);
  const hasMirrorSync = Boolean(captureMode && mirrorState);
  const hasMirrorSyncRef = useRef<boolean>(hasMirrorSync);
  hasMirrorSyncRef.current = hasMirrorSync;

  useEffect(() => {
    ensureRajdhaniFontLoaded();
  }, []);

  const [copiedLiveLink, setCopiedLiveLink] = useState(false);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetSubmitting, setResetSubmitting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetFeedback, setResetFeedback] = useState<string | null>(null);
  const [adminMvpModalOpen, setAdminMvpModalOpen] = useState(false);
  const [adminMvpSaving, setAdminMvpSaving] = useState(false);
  const [adminMvpError, setAdminMvpError] = useState<string | null>(null);
  const [showcaseWeeklyCleared, setShowcaseWeeklyCleared] = useState(false);
  const [stageSettingsOpen, setStageSettingsOpen] = useState(false);
  const [testMatchState, setTestMatchState] = useState<BattleTikTokMatchState | null>(null);
  const [testWeeklyTop, setTestWeeklyTop] = useState<BattleTikTokWeeklyTopState | null>(null);
  const [testInteractions, setTestInteractions] = useState<
    Partial<Record<BattleTikTokInteractionCategory, BattleTikTokInteractionSlotItem>> | null
  >(null);
  const testInteractionAutoClearRef = useRef<number | null>(null);
  const resetFeedbackTimerRef = useRef<number | null>(null);
  const suppressedWeeklyGiftSigRef = useRef<string | null>(null);
  const suppressedWeeklyComboSigRef = useRef<string | null>(null);

  const handleCopyTikTokLiveLink = useCallback(() => {
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://leveluplive.com.br';
    const url = buildGameLiveBroadcastUrl({
      origin,
      gameId: 'battle-tiktok',
      tiktokUsername: normalizedBoundHandle || activeUsername,
      accountId: normalizedAccountId,
    });
    void copyLiveUrlToClipboard(url);
    setCopiedLiveLink(true);
    window.setTimeout(() => setCopiedLiveLink(false), 2400);
  }, [activeUsername, normalizedBoundHandle, normalizedAccountId]);

  const [roundDurationSec, setRoundDurationSec] = useState<BattleTikTokRoundDurationSec>(
    DEFAULT_BATTLE_TIKTOK_DURATION_SEC,
  );
  const [timerPaused, setTimerPaused] = useState<boolean>(() => status !== 'connected');
  const [matchState, setMatchState] = useState<BattleTikTokMatchState>(() => {
    const nowMs = Date.now();
    const localDaily = loadDailyStateFromStorage(normalizedAccountId, nowMs);
    const savedDaily =
      initialDailyState && hasDailyStateData(initialDailyState)
        ? mergeDailyStates(initialDailyState, localDaily, normalizedAccountId, nowMs)
        : localDaily;
    const hasInitialLiveRankings = coinRankings.length > 0 || likeRankings.length > 0;
    const baseState =
      hasInitialLiveRankings || status === 'connected'
        ? syncBattleTikTokServerRankings(
            createEmptyBattleTikTokState(DEFAULT_BATTLE_TIKTOK_DURATION_SEC),
            {
              coinRankings,
              likeRankings,
              isLiveConnected: status === 'connected',
              nowMs,
            },
          )
        : createEmptyBattleTikTokState(DEFAULT_BATTLE_TIKTOK_DURATION_SEC);

    return hasDailyStateData(savedDaily)
      ? applyDailyStateToMatch(baseState, savedDaily, nowMs)
      : baseState;
  });
  const [weeklyTop, setWeeklyTop] = useState<BattleTikTokWeeklyTopState>(() => {
    if (!normalizedAccountId) {
      if (initialWeeklyTop && hasWeeklyTopData(initialWeeklyTop)) {
        return initialWeeklyTop;
      }
      return createEmptyWeeklyTopState(Date.now(), null);
    }
    const localCached = loadWeeklyTopFromStorage(normalizedAccountId);
    if (initialWeeklyTop && hasWeeklyTopData(initialWeeklyTop)) {
      return mergeWeeklyTopStates(initialWeeklyTop, localCached, normalizedAccountId);
    }
    return localCached;
  });

  const matchStateRef = useRef<BattleTikTokMatchState>(matchState);
  matchStateRef.current = matchState;
  const weeklyTopRef = useRef<BattleTikTokWeeklyTopState>(weeklyTop);
  weeklyTopRef.current = weeklyTop;
  const accountIdRef = useRef<string | null>(normalizedAccountId);
  accountIdRef.current = normalizedAccountId;
  const weeklyDirtyRef = useRef(false);
  const weeklySyncTimerRef = useRef<number | null>(null);
  const weeklySyncInFlightRef = useRef(false);
  const weeklySyncSeqRef = useRef(0);
  const weeklySyncQueuedAccountRef = useRef<string | null>(null);

  const flushWeeklyTopToServer = useCallback(
    async (
      stateToSync: BattleTikTokWeeklyTopState,
      targetAccountId: string,
      options?: { keepalive?: boolean; dailyState?: BattleTikTokDailyState | null },
    ) => {
      if (!targetAccountId || !authToken) return;
      if (weeklySyncInFlightRef.current && !options?.keepalive) {
        weeklySyncQueuedAccountRef.current = targetAccountId;
        return;
      }
      const syncSeqAtStart = weeklySyncSeqRef.current;
      weeklySyncInFlightRef.current = true;
      try {
        const currentDaily =
          options?.dailyState ??
          (matchStateRef.current.isShowcaseDemo
            ? loadDailyStateFromStorage(targetAccountId)
            : extractDailyStateFromMatch(matchStateRef.current, targetAccountId));
        const res = await syncBattleTikTokWeeklyTop(authToken, stateToSync, targetAccountId, {
          ...options,
          dailyState: currentDaily,
        });
        if (res?.ok && res.accountId === targetAccountId) {
          if (weeklySyncSeqRef.current === syncSeqAtStart) {
            weeklyDirtyRef.current = false;
          }
          if (res.weeklyTop) {
            setWeeklyTop((curr) => {
              if (accountIdRef.current !== targetAccountId) return curr;
              const merged = mergeWeeklyTopStates(res.weeklyTop, curr, targetAccountId);
              saveWeeklyTopToStorage(targetAccountId, merged);
              return merged;
            });
          }
          if (res.dailyState && hasDailyStateData(res.dailyState)) {
            saveDailyStateToStorage(targetAccountId, res.dailyState);
          }
        }
      } finally {
        weeklySyncInFlightRef.current = false;
        const queuedAccount = weeklySyncQueuedAccountRef.current;
        const hasNewerMutations = weeklySyncSeqRef.current > syncSeqAtStart;
        if (
          !options?.keepalive &&
          (queuedAccount === targetAccountId || hasNewerMutations) &&
          accountIdRef.current === targetAccountId &&
          weeklyDirtyRef.current
        ) {
          weeklySyncQueuedAccountRef.current = null;
          void flushWeeklyTopToServer(weeklyTopRef.current, targetAccountId);
        } else if (queuedAccount === targetAccountId) {
          weeklySyncQueuedAccountRef.current = null;
        }
      }
    },
    [authToken],
  );

  const scheduleWeeklyTopSync = useCallback(
    (nextState: BattleTikTokWeeklyTopState, targetAccountId: string, immediate = false) => {
      weeklySyncSeqRef.current += 1;
      weeklyDirtyRef.current = true;
      saveWeeklyTopToStorage(targetAccountId, nextState);
      if (weeklySyncTimerRef.current !== null) {
        window.clearTimeout(weeklySyncTimerRef.current);
        weeklySyncTimerRef.current = null;
      }
      if (immediate) {
        void flushWeeklyTopToServer(nextState, targetAccountId);
        return;
      }
      weeklySyncTimerRef.current = window.setTimeout(() => {
        weeklySyncTimerRef.current = null;
        if (accountIdRef.current === targetAccountId) {
          void flushWeeklyTopToServer(weeklyTopRef.current, targetAccountId);
        }
      }, 750);
    },
    [flushWeeklyTopToServer],
  );

  const initialWeeklyTopRef = useRef(initialWeeklyTop);
  initialWeeklyTopRef.current = initialWeeklyTop;
  const initialDailyStateRef = useRef(initialDailyState);
  initialDailyStateRef.current = initialDailyState;

  // Monotonically merge incoming account prop updates without cancelling pending syncs or clearing local progress
  useEffect(() => {
    const nowMs = Date.now();
    if (!normalizedAccountId) {
      if (initialWeeklyTop && hasWeeklyTopData(initialWeeklyTop)) {
        setWeeklyTop(initialWeeklyTop);
      }
      if (initialDailyState && hasDailyStateData(initialDailyState)) {
        setMatchState((curr) => applyDailyStateToMatch(curr, initialDailyState, nowMs));
      }
      return;
    }
    if (initialWeeklyTop && hasWeeklyTopData(initialWeeklyTop)) {
      setWeeklyTop((curr) => {
        const merged = mergeWeeklyTopStates(initialWeeklyTop, curr, normalizedAccountId, nowMs);
        saveWeeklyTopToStorage(normalizedAccountId, merged);
        return merged;
      });
    }
    if (initialDailyState && hasDailyStateData(initialDailyState)) {
      const mergedDaily = mergeDailyStates(
        initialDailyState,
        loadDailyStateFromStorage(normalizedAccountId, nowMs),
        normalizedAccountId,
        nowMs,
      );
      saveDailyStateToStorage(normalizedAccountId, mergedDaily);
      setMatchState((curr) => applyDailyStateToMatch(curr, mergedDaily, nowMs));
    }
  }, [normalizedAccountId, initialWeeklyTop, initialDailyState]);

  // Hydrate weekly ranking & daily state from authoritative server record whenever the account ID or authToken changes
  useEffect(() => {
    if (weeklySyncTimerRef.current !== null) {
      window.clearTimeout(weeklySyncTimerRef.current);
      weeklySyncTimerRef.current = null;
    }
    weeklyDirtyRef.current = false;

    if (!normalizedAccountId) {
      setWeeklyTop(createEmptyWeeklyTopState(Date.now(), null));
      return;
    }

    const nowMs = Date.now();
    const localState = loadWeeklyTopFromStorage(normalizedAccountId, nowMs);
    const seedWeeklyProp = initialWeeklyTopRef.current;
    const seedState =
      seedWeeklyProp && hasWeeklyTopData(seedWeeklyProp)
        ? mergeWeeklyTopStates(seedWeeklyProp, localState, normalizedAccountId, nowMs)
        : localState;
    setWeeklyTop(seedState);

    const localDaily = loadDailyStateFromStorage(normalizedAccountId, nowMs);
    const seedDailyProp = initialDailyStateRef.current;
    const seedDaily =
      seedDailyProp && hasDailyStateData(seedDailyProp)
        ? mergeDailyStates(seedDailyProp, localDaily, normalizedAccountId, nowMs)
        : localDaily;
    if (hasDailyStateData(seedDaily)) {
      setMatchState((curr) => applyDailyStateToMatch(curr, seedDaily, nowMs));
    }

    if (!authToken) {
      return;
    }

    let cancelled = false;
    void fetchBattleTikTokWeeklyTop(authToken).then((res) => {
      if (cancelled || !res?.ok) return;
      if (res.accountId && res.accountId !== normalizedAccountId) {
        return;
      }

      if (res.dailyState && hasDailyStateData(res.dailyState)) {
        const mergedDaily = mergeDailyStates(
          res.dailyState,
          loadDailyStateFromStorage(normalizedAccountId),
          normalizedAccountId,
        );
        saveDailyStateToStorage(normalizedAccountId, mergedDaily);
        setMatchState((curr) => applyDailyStateToMatch(curr, mergedDaily));
      }

      if (res.weeklyTop && hasWeeklyTopData(res.weeklyTop)) {
        setWeeklyTop((curr) => {
          const base = weeklyDirtyRef.current || hasWeeklyTopData(curr) ? curr : res.weeklyTop;
          const merged = mergeWeeklyTopStates(res.weeklyTop, base, normalizedAccountId);
          saveWeeklyTopToStorage(normalizedAccountId, merged);
          if (weeklyDirtyRef.current) {
            void flushWeeklyTopToServer(merged, normalizedAccountId);
          }
          return merged;
        });
      } else if (hasWeeklyTopData(weeklyTopRef.current)) {
        // Local storage/memory still holds valid current-week progress for the exact same account ID — push to server instead of discarding
        void flushWeeklyTopToServer(weeklyTopRef.current, normalizedAccountId);
      } else {
        setWeeklyTop(createEmptyWeeklyTopState(Date.now(), normalizedAccountId));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [normalizedAccountId, authToken, flushWeeklyTopToServer]);

  // Persist daily progress (vitórias do dia, rodadas do dia, maior presente, maior combo, Lenda e Destaque) vinculado ao ID da conta
  useEffect(() => {
    if (captureMode || hasMirrorSync || matchState.isShowcaseDemo || !normalizedAccountId) return;
    const nowMs = Date.now();
    const extractedDaily = extractDailyStateFromMatch(matchState, normalizedAccountId, nowMs);
    const existingDaily = loadDailyStateFromStorage(normalizedAccountId, nowMs);
    const mergedDaily = mergeDailyStates(existingDaily, extractedDaily, normalizedAccountId, nowMs);
    saveDailyStateToStorage(normalizedAccountId, mergedDaily);
    if (hasDailyStateData(mergedDaily)) {
      scheduleWeeklyTopSync(weeklyTopRef.current, normalizedAccountId, false);
    }
  }, [
    normalizedAccountId,
    matchState.isShowcaseDemo,
    matchState.roundNumber,
    matchState.topCoinsWinner,
    matchState.topLikesWinner,
    matchState.roundCoinsChampionUserKey,
    matchState.roundLikesChampionUserKey,
    matchState.roundCoinsChampion,
    matchState.roundLikesChampion,
    matchState.liveMetrics.biggestGift,
    matchState.liveMetrics.biggestCombo,
    scheduleWeeklyTopSync,
  ]);

  // Retry pending weekly/daily sync on reconnect / flush with keepalive before page closes
  useEffect(() => {
    const handleOnline = () => {
      const targetAccountId = accountIdRef.current;
      if (targetAccountId && weeklyDirtyRef.current) {
        void flushWeeklyTopToServer(weeklyTopRef.current, targetAccountId);
      }
    };
    const handlePageHide = () => {
      const targetAccountId = accountIdRef.current;
      if (targetAccountId && weeklyDirtyRef.current) {
        void flushWeeklyTopToServer(weeklyTopRef.current, targetAccountId, { keepalive: true });
      }
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('pagehide', handlePageHide);
      if (weeklySyncTimerRef.current !== null) {
        window.clearTimeout(weeklySyncTimerRef.current);
        weeklySyncTimerRef.current = null;
      }
      if (resetFeedbackTimerRef.current !== null) {
        window.clearTimeout(resetFeedbackTimerRef.current);
        resetFeedbackTimerRef.current = null;
      }
    };
  }, [flushWeeklyTopToServer]);

  // Virada diária (00:00 BRT) e semanal (00:00 de domingo BRT):
  // - Reseta títulos e estatísticas diárias (Lenda, Destaque, vitórias do dia, rodadas do dia, maior presente/combo do dia) à meia-noite.
  // - Reseta o Ranking Semanal (campeões, Top Presente, Top Combo e Top 10 semanal acumulado) automaticamente às 00:00 de domingo.
  const currentBrazilDayRef = useRef<string>(getBrazilDayKey(Date.now()));
  const prevAccountedSessionTotalsRef = useRef<Map<string, WeeklySessionTotalsEntry>>(
    new Map(),
  );
  const weeklySessionFloorRef = useRef<Map<string, WeeklySessionTotalsEntry>>(
    loadWeeklySessionFloor(normalizedAccountId),
  );
  const weeklyHydrationPendingRef = useRef<boolean>(true);
  const lastFloorAccountIdRef = useRef<string | null>(normalizedAccountId);

  useEffect(() => {
    if (lastFloorAccountIdRef.current !== normalizedAccountId) {
      lastFloorAccountIdRef.current = normalizedAccountId;
      prevAccountedSessionTotalsRef.current = new Map();
      weeklySessionFloorRef.current = loadWeeklySessionFloor(normalizedAccountId);
      weeklyHydrationPendingRef.current = true;
    }
  }, [normalizedAccountId]);

  useEffect(() => {
    const checkRollover = () => {
      const nowMs = Date.now();
      const nextDayKey = getBrazilDayKey(nowMs);
      if (nextDayKey !== currentBrazilDayRef.current) {
        currentBrazilDayRef.current = nextDayKey;
        if (normalizedAccountId) {
          clearDailyStateFromStorage(normalizedAccountId);
          clearWeeklySessionFloor(normalizedAccountId);
        }
        prevAccountedSessionTotalsRef.current.clear();
        weeklySessionFloorRef.current.clear();
        setMatchState((prev) => resetDailyBattleTikTokTitles(prev));
      }
      setWeeklyTop((prev) => {
        const nextWeek = ensureCurrentWeek(prev, nowMs);
        if (nextWeek !== prev) {
          weeklyTopRef.current = nextWeek;
          if (normalizedAccountId) {
            saveWeeklyTopToStorage(normalizedAccountId, nextWeek);
            // Re-seed floor to current session totals so pre-rollover coins aren't re-added into the new week
            const rolloverFloor = new Map<string, WeeklySessionTotalsEntry>();
            for (const [k, p] of Object.entries(matchStateRef.current.participants)) {
              rolloverFloor.set(k, {
                coins: Math.max(0, Math.trunc(p.totalCoins || 0)),
                likes: Math.max(0, Math.trunc(p.totalLikes || 0)),
              });
            }
            prevAccountedSessionTotalsRef.current = rolloverFloor;
            weeklySessionFloorRef.current = new Map(rolloverFloor);
            saveWeeklySessionFloor(normalizedAccountId, rolloverFloor, nowMs);
          }
        }
        return nextWeek;
      });
    };
    const intervalId = window.setInterval(checkRollover, 30_000);
    return () => window.clearInterval(intervalId);
  }, [normalizedAccountId]);

  // Acumula moedas e curtidas reais enviadas por cada participante no Ranking Semanal (Top 10)
  // usando delta monotônico protegido contra F5/recarregamento (100% isolado de testes/demonstrações).
  useEffect(() => {
    if (captureMode || hasMirrorSync || matchState.isShowcaseDemo || !normalizedAccountId) {
      return;
    }
    const accounted = prevAccountedSessionTotalsRef.current;
    const participantCount = Object.keys(matchState.participants).length;
    const deltas = computeWeeklySessionDeltas({
      participants: matchState.participants,
      accounted,
      existingWeeklyTop: weeklyTopRef.current,
      sessionFloor: weeklySessionFloorRef.current,
      isInitialSnapshotHydration: weeklyHydrationPendingRef.current,
    });
    if (participantCount > 0 && weeklyHydrationPendingRef.current) {
      weeklyHydrationPendingRef.current = false;
    }
    if (accounted.size > 0) {
      saveWeeklySessionFloor(normalizedAccountId, accounted);
    }

    if (deltas.length === 0) return;

    const nowMs = Date.now();
    setWeeklyTop((prev) => {
      let next = prev;
      for (const item of deltas) {
        next = recordWeeklyAccumulatedDelta(next, {
          userKey: item.userKey,
          nickname: item.nickname,
          avatarUrl: item.avatarUrl,
          coinsDelta: item.coinsDelta,
          likesDelta: item.likesDelta,
          nowMs,
        });
      }
      if (next !== prev) {
        const boundNext: BattleTikTokWeeklyTopState = {
          ...next,
          accountId: normalizedAccountId,
          updatedAt: nowMs,
        };
        scheduleWeeklyTopSync(boundNext, normalizedAccountId, false);
        return boundNext;
      }
      return prev;
    });
  }, [
    captureMode,
    hasMirrorSync,
    normalizedAccountId,
    matchState.isShowcaseDemo,
    matchState.participants,
    scheduleWeeklyTopSync,
  ]);

  // Atualiza MVPs da Semana em tempo real (maior presente único e top combo da semana) vinculado ao ID da conta
  useEffect(() => {
    if (captureMode || hasMirrorSync || matchState.isShowcaseDemo || !normalizedAccountId) return;
    const rawGift = matchState.liveMetrics.biggestGift;
    const rawGiftSig = rawGift
      ? `${rawGift.userKey ?? rawGift.nickname}|${rawGift.giftName}|${rawGift.coins}`
      : null;
    const effectiveGift =
      suppressedWeeklyGiftSigRef.current && rawGiftSig === suppressedWeeklyGiftSigRef.current
        ? null
        : rawGift;
    if (suppressedWeeklyGiftSigRef.current && rawGiftSig !== suppressedWeeklyGiftSigRef.current) {
      suppressedWeeklyGiftSigRef.current = null;
    }

    const rawCombo = matchState.liveMetrics.biggestCombo;
    const rawComboSig = rawCombo
      ? `${rawCombo.userKey ?? rawCombo.nickname}|${rawCombo.giftName}|${rawCombo.comboCount}`
      : null;
    const effectiveCombo =
      suppressedWeeklyComboSigRef.current && rawComboSig === suppressedWeeklyComboSigRef.current
        ? null
        : rawCombo;
    if (suppressedWeeklyComboSigRef.current && rawComboSig !== suppressedWeeklyComboSigRef.current) {
      suppressedWeeklyComboSigRef.current = null;
    }

    setWeeklyTop((prev) => {
      const next = syncWeeklyRecordsFromMatch(
        prev,
        {
          isShowcaseDemo: matchState.isShowcaseDemo,
          participants: matchState.participants,
          liveMetrics: {
            ...matchState.liveMetrics,
            biggestGift: effectiveGift,
            biggestCombo: effectiveCombo,
          },
        },
        Date.now(),
      );
      if (next !== prev) {
        const boundNext: BattleTikTokWeeklyTopState = {
          ...next,
          accountId: normalizedAccountId,
          updatedAt: Date.now(),
        };
        scheduleWeeklyTopSync(boundNext, normalizedAccountId, false);
        return boundNext;
      }
      return prev;
    });
  }, [
    captureMode,
    hasMirrorSync,
    normalizedAccountId,
    matchState.isShowcaseDemo,
    matchState.liveMetrics.biggestGift,
    matchState.liveMetrics.biggestCombo,
    matchState.participants,
    scheduleWeeklyTopSync,
  ]);

  // Registra vitórias semanais (Campeão Moedas e Campeão Curtidas nos MVPs da Semana) ao finalizar cada rodada real,
  // aplicando a regra de high-water-mark diário (nos dias seguintes a pessoa precisa superar suas vitórias do semanal no diário)
  useEffect(() => {
    if (
      captureMode ||
      hasMirrorSync ||
      matchState.isShowcaseDemo ||
      !normalizedAccountId ||
      matchState.phase !== 'celebration' ||
      !matchState.roundSummary
    ) {
      return;
    }
    const summary = matchState.roundSummary;
    if (!summary.coinsWinner && !summary.likesWinner) return;
    const roundCreditKey = `${getBrazilDayKey(Date.now())}-r${summary.roundNumber}-${summary.coinsWinner?.userKey ?? 'none'}:${summary.coinsWinner?.score ?? 0}-${summary.likesWinner?.userKey ?? 'none'}:${summary.likesWinner?.score ?? 0}`;
    const coinsWinnerDailyWins = summary.coinsWinner
      ? Math.max(1, matchState.participants[summary.coinsWinner.userKey]?.coinsArenaWins ?? 1)
      : 0;
    const likesWinnerDailyWins = summary.likesWinner
      ? Math.max(1, matchState.participants[summary.likesWinner.userKey]?.likesArenaWins ?? 1)
      : 0;

    setWeeklyTop((prev) => {
      const next = recordWeeklyRoundVictory(prev, {
        roundCreditKey,
        coinsWinner: summary.coinsWinner
          ? {
              userKey: summary.coinsWinner.userKey,
              nickname: summary.coinsWinner.nickname,
              avatarUrl: summary.coinsWinner.avatarUrl,
              dailyWins: coinsWinnerDailyWins,
            }
          : null,
        likesWinner: summary.likesWinner
          ? {
              userKey: summary.likesWinner.userKey,
              nickname: summary.likesWinner.nickname,
              avatarUrl: summary.likesWinner.avatarUrl,
              dailyWins: likesWinnerDailyWins,
            }
          : null,
        nowMs: Date.now(),
      });
      if (next !== prev) {
        const boundNext: BattleTikTokWeeklyTopState = {
          ...next,
          accountId: normalizedAccountId,
          updatedAt: Date.now(),
        };
        scheduleWeeklyTopSync(boundNext, normalizedAccountId, true);
        return boundNext;
      }
      return prev;
    });
  }, [
    captureMode,
    hasMirrorSync,
    normalizedAccountId,
    matchState.isShowcaseDemo,
    matchState.phase,
    matchState.roundSummary,
    matchState.participants,
    scheduleWeeklyTopSync,
  ]);

  const isTestSandboxActive =
    testMatchState !== null || testWeeklyTop !== null || testInteractions !== null;
  const displayedMatchState = testMatchState ?? matchState;
  const displayedWeeklyTop = testWeeklyTop
    ? showcaseWeeklyCleared
      ? createEmptyWeeklyTopState(Date.now(), normalizedAccountId)
      : testWeeklyTop
    : matchState.isShowcaseDemo
      ? showcaseWeeklyCleared
        ? createEmptyWeeklyTopState(Date.now(), normalizedAccountId)
        : createShowcaseWeeklyTopState()
      : weeklyTop;

  const lastTickRef = useRef<number>(Date.now());

  // Estados visuais puramente reativos (observam mudanças do matchState sem alterar lógica)
  const animIdRef = useRef<number>(1);
  const cleanupTimersRef = useRef<number[]>([]);
  const prevSnapshotRef = useRef<{
    coinsLeft: { userKey: string; score: number };
    coinsRight: { userKey: string; score: number };
    likesLeft: { userKey: string; score: number };
    likesRight: { userKey: string; score: number };
    coinsLeader: ArenaLeaderSide;
    likesLeader: ArenaLeaderSide;
    coinsRanks: Map<string, number>;
    likesRanks: Map<string, number>;
    coinsMovements: Map<string, RankMovementEntry>;
    likesMovements: Map<string, RankMovementEntry>;
    coinsInClashZone: boolean;
    likesInClashZone: boolean;
    top1CoinsUserKey: string | null;
    top1LikesUserKey: string | null;
    biggestGiftCoins: number;
    biggestComboCount: number;
  } | null>(null);

  const [scorePopPulse, setScorePopPulse] = useState({
    coinsLeft: 0,
    coinsRight: 0,
    likesLeft: 0,
    likesRight: 0,
  });
  const [floatingDeltas, setFloatingDeltas] = useState<{
    coinsLeft: FloatingDeltaItem[];
    coinsRight: FloatingDeltaItem[];
    likesLeft: FloatingDeltaItem[];
    likesRight: FloatingDeltaItem[];
  }>({
    coinsLeft: [],
    coinsRight: [],
    likesLeft: [],
    likesRight: [],
  });
  const [coinsImpact, setCoinsImpact] = useState<{ key: number; tier: DeltaImpactTier }>({
    key: 0,
    tier: 'small',
  });
  const [likesImpact, setLikesImpact] = useState<{ key: number; tier: DeltaImpactTier }>({
    key: 0,
    tier: 'small',
  });
  const [coinsClashFlashKey, setCoinsClashFlashKey] = useState(0);
  const [likesClashFlashKey, setLikesClashFlashKey] = useState(0);
  const [coinsViradaKey, setCoinsViradaKey] = useState(0);
  const [likesViradaKey, setLikesViradaKey] = useState(0);
  const [newLeaderKeys, setNewLeaderKeys] = useState({
    coinsLeft: 0,
    coinsRight: 0,
    likesLeft: 0,
    likesRight: 0,
  });
  const [challengerEntryKeys, setChallengerEntryKeys] = useState({
    coinsLeft: 0,
    coinsRight: 0,
    likesLeft: 0,
    likesRight: 0,
  });
  const [flashingCoinsUsers, setFlashingCoinsUsers] = useState<Set<string>>(() => new Set());
  const [flashingLikesUsers, setFlashingLikesUsers] = useState<Set<string>>(() => new Set());
  const [coinsRankDeltas, setCoinsRankDeltas] = useState<Map<string, number>>(() => new Map());
  const [likesRankDeltas, setLikesRankDeltas] = useState<Map<string, number>>(() => new Map());
  const [giftFeedback, setGiftFeedback] = useState<{
    key: number;
    tier: GiftFeedbackTier;
    senderName: string;
    senderAvatar: string | null;
    giftName: string;
    coins: number;
    comboCount: number;
  } | null>(null);

  const [soundMuted, setSoundMuted] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('btt_sound_muted') === '1';
    } catch {
      return false;
    }
  });
  const soundMutedRef = useRef<boolean>(soundMuted);
  soundMutedRef.current = soundMuted;
  const prevTimerSecRef = useRef<number | null>(null);

  const handleToggleSound = useCallback(() => {
    unlockBattleAudio();
    setSoundMuted((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('btt_sound_muted', next ? '1' : '0');
      } catch {
        // ignore storage restrictions
      }
      return next;
    });
  }, []);

  const scheduleCleanup = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      cleanupTimersRef.current = cleanupTimersRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    cleanupTimersRef.current.push(id);
  }, []);

  useEffect(() => {
    return () => {
      for (const id of cleanupTimersRef.current) {
        window.clearTimeout(id);
      }
      cleanupTimersRef.current = [];
      if (testInteractionAutoClearRef.current !== null) {
        window.clearTimeout(testInteractionAutoClearRef.current);
        testInteractionAutoClearRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const nowMs = Date.now();
    const currCoinsLeft = {
      userKey: displayedMatchState.arenaCoins.fighterLeft.userKey,
      score: displayedMatchState.arenaCoins.fighterLeft.score,
    };
    const currCoinsRight = {
      userKey: displayedMatchState.arenaCoins.fighterRight.userKey,
      score: displayedMatchState.arenaCoins.fighterRight.score,
    };
    const currLikesLeft = {
      userKey: displayedMatchState.arenaLikes.fighterLeft.userKey,
      score: displayedMatchState.arenaLikes.fighterLeft.score,
    };
    const currLikesRight = {
      userKey: displayedMatchState.arenaLikes.fighterRight.userKey,
      score: displayedMatchState.arenaLikes.fighterRight.score,
    };
    const currCoinsLeader = getArenaLeader(
      currCoinsLeft.score,
      currCoinsRight.score,
      displayedMatchState.arenaCoins.fighterLeft,
      displayedMatchState.arenaCoins.fighterRight,
    );
    const currLikesLeader = getArenaLeader(
      currLikesLeft.score,
      currLikesRight.score,
      displayedMatchState.arenaLikes.fighterLeft,
      displayedMatchState.arenaLikes.fighterRight,
    );

    const currCoinsInClashZone =
      currCoinsLeft.score + currCoinsRight.score > 0 &&
      Math.abs(displayedMatchState.arenaCoins.leftPct - displayedMatchState.arenaCoins.rightPct) <= 5;
    const currLikesInClashZone =
      currLikesLeft.score + currLikesRight.score > 0 &&
      Math.abs(displayedMatchState.arenaLikes.leftPct - displayedMatchState.arenaLikes.rightPct) <= 5;

    const top1CoinsRow = displayedMatchState.coinsRankings[0];
    const currTop1CoinsUserKey =
      top1CoinsRow && top1CoinsRow.score > 0 && !top1CoinsRow.userKey.startsWith('empty_')
        ? top1CoinsRow.userKey
        : null;
    const top1LikesRow = displayedMatchState.likesRankings[0];
    const currTop1LikesUserKey =
      top1LikesRow && top1LikesRow.score > 0 && !top1LikesRow.userKey.startsWith('empty_')
        ? top1LikesRow.userKey
        : null;

    const currBiggestGiftCoins = displayedMatchState.liveMetrics.biggestGift?.coins ?? 0;
    const currBiggestComboCount = displayedMatchState.liveMetrics.biggestCombo?.comboCount ?? 0;

    const prev = prevSnapshotRef.current;

    const coinsTracked = updateRankMovementTracker(
      prev ? prev.coinsRanks : new Map(),
      prev ? prev.coinsMovements : new Map(),
      displayedMatchState.coinsRankings,
      nowMs,
    );
    const likesTracked = updateRankMovementTracker(
      prev ? prev.likesRanks : new Map(),
      prev ? prev.likesMovements : new Map(),
      displayedMatchState.likesRankings,
      nowMs,
    );

    prevSnapshotRef.current = {
      coinsLeft: currCoinsLeft,
      coinsRight: currCoinsRight,
      likesLeft: currLikesLeft,
      likesRight: currLikesRight,
      coinsLeader: currCoinsLeader,
      likesLeader: currLikesLeader,
      coinsRanks: coinsTracked.nextRanks,
      likesRanks: likesTracked.nextRanks,
      coinsMovements: coinsTracked.nextMovements,
      likesMovements: likesTracked.nextMovements,
      coinsInClashZone: currCoinsInClashZone,
      likesInClashZone: currLikesInClashZone,
      top1CoinsUserKey: currTop1CoinsUserKey,
      top1LikesUserKey: currTop1LikesUserKey,
      biggestGiftCoins: currBiggestGiftCoins,
      biggestComboCount: currBiggestComboCount,
    };

    if (!prev) return;

    const nextCoinsDisplayDeltas = new Map<string, number>();
    for (const [key, entry] of coinsTracked.nextMovements.entries()) {
      nextCoinsDisplayDeltas.set(key, entry.delta);
    }
    setCoinsRankDeltas((prevMap) =>
      rankDeltaMapsEqual(prevMap, nextCoinsDisplayDeltas) ? prevMap : nextCoinsDisplayDeltas,
    );

    const nextLikesDisplayDeltas = new Map<string, number>();
    for (const [key, entry] of likesTracked.nextMovements.entries()) {
      nextLikesDisplayDeltas.set(key, entry.delta);
    }
    setLikesRankDeltas((prevMap) =>
      rankDeltaMapsEqual(prevMap, nextLikesDisplayDeltas) ? prevMap : nextLikesDisplayDeltas,
    );

    if (coinsTracked.nextMovements.size > 0) {
      scheduleCleanup(() => {
        const snap = prevSnapshotRef.current;
        if (!snap) return;
        const checkNow = Date.now();
        const pruned = new Map<string, RankMovementEntry>();
        const display = new Map<string, number>();
        for (const [k, v] of snap.coinsMovements.entries()) {
          if (v.expiresAt > checkNow) {
            pruned.set(k, v);
            display.set(k, v.delta);
          }
        }
        snap.coinsMovements = pruned;
        setCoinsRankDeltas((prevMap) => (rankDeltaMapsEqual(prevMap, display) ? prevMap : display));
      }, RANK_MOVEMENT_TTL_MS + 60);
    }

    if (likesTracked.nextMovements.size > 0) {
      scheduleCleanup(() => {
        const snap = prevSnapshotRef.current;
        if (!snap) return;
        const checkNow = Date.now();
        const pruned = new Map<string, RankMovementEntry>();
        const display = new Map<string, number>();
        for (const [k, v] of snap.likesMovements.entries()) {
          if (v.expiresAt > checkNow) {
            pruned.set(k, v);
            display.set(k, v.delta);
          }
        }
        snap.likesMovements = pruned;
        setLikesRankDeltas((prevMap) => (rankDeltaMapsEqual(prevMap, display) ? prevMap : display));
      }, RANK_MOVEMENT_TTL_MS + 60);
    }

    const coinsChallengerChanged = didArenaChallengerChange(prev.coinsLeft.userKey, currCoinsLeft.userKey);
    const coinsRightChallengerChanged = didArenaChallengerChange(prev.coinsRight.userKey, currCoinsRight.userKey);
    const likesChallengerChanged = didArenaChallengerChange(prev.likesLeft.userKey, currLikesLeft.userKey);
    const likesRightChallengerChanged = didArenaChallengerChange(prev.likesRight.userKey, currLikesRight.userKey);

    if (
      coinsChallengerChanged ||
      coinsRightChallengerChanged ||
      likesChallengerChanged ||
      likesRightChallengerChanged
    ) {
      setChallengerEntryKeys((curr) => ({
        coinsLeft: coinsChallengerChanged ? curr.coinsLeft + 1 : curr.coinsLeft,
        coinsRight: coinsRightChallengerChanged ? curr.coinsRight + 1 : curr.coinsRight,
        likesLeft: likesChallengerChanged ? curr.likesLeft + 1 : curr.likesLeft,
        likesRight: likesRightChallengerChanged ? curr.likesRight + 1 : curr.likesRight,
      }));
    }

    const dCoinsL = detectScoreDelta(prev.coinsLeft, currCoinsLeft);
    const dCoinsR = detectScoreDelta(prev.coinsRight, currCoinsRight);
    const dLikesL = detectScoreDelta(prev.likesLeft, currLikesLeft);
    const dLikesR = detectScoreDelta(prev.likesRight, currLikesRight);

    if (dCoinsL > 0 || dCoinsR > 0 || dLikesL > 0 || dLikesR > 0) {
      setScorePopPulse((p) => ({
        coinsLeft: dCoinsL > 0 ? p.coinsLeft + 1 : p.coinsLeft,
        coinsRight: dCoinsR > 0 ? p.coinsRight + 1 : p.coinsRight,
        likesLeft: dLikesL > 0 ? p.likesLeft + 1 : p.likesLeft,
        likesRight: dLikesR > 0 ? p.likesRight + 1 : p.likesRight,
      }));

      const pushFloat = (
        slot: 'coinsLeft' | 'coinsRight' | 'likesLeft' | 'likesRight',
        amount: number,
        arena: 'coins' | 'likes',
      ) => {
        if (amount <= 0) return;
        const id = animIdRef.current++;
        const tier = getDeltaImpactTier(amount, arena);
        setFloatingDeltas((curr) => ({
          ...curr,
          [slot]: [...curr[slot].slice(-3), { id, amount, tier }],
        }));
        scheduleCleanup(() => {
          setFloatingDeltas((curr) => ({
            ...curr,
            [slot]: curr[slot].filter((item) => item.id !== id),
          }));
        }, tier === 'mega' ? 1120 : 980);
      };

      pushFloat('coinsLeft', dCoinsL, 'coins');
      pushFloat('coinsRight', dCoinsR, 'coins');
      pushFloat('likesLeft', dLikesL, 'likes');
      pushFloat('likesRight', dLikesR, 'likes');
    }

    // Impacto visual + som metálico pesado na arena MOEDAS ao receber novas moedas
    if (dCoinsL > 0 || dCoinsR > 0) {
      const maxCoinGain = Math.max(dCoinsL, dCoinsR);
      const impactTier = getDeltaImpactTier(maxCoinGain, 'coins');
      setCoinsImpact((prevImpact) => ({ key: prevImpact.key + 1, tier: impactTier }));
      playCoinSound(maxCoinGain, soundMutedRef.current);
    }

    // Impacto visual + clique tátil filtrado na arena CURTIDAS
    if (dLikesL > 0 || dLikesR > 0) {
      const maxLikeGain = Math.max(dLikesL, dLikesR);
      const impactTier = getDeltaImpactTier(maxLikeGain, 'likes');
      if (impactTier !== 'small') {
        setLikesImpact((prevImpact) => ({ key: prevImpact.key + 1, tier: impactTier }));
      }
      playLikeSound(soundMutedRef.current);
    }

    // Zona de Clímax / Empate (diferença <= 5%): pulso grave discreto com cooldown de 4s
    const enteredCoinsClash = !prev.coinsInClashZone && currCoinsInClashZone;
    const enteredLikesClash = !prev.likesInClashZone && currLikesInClashZone;
    if (enteredCoinsClash || enteredLikesClash) {
      playTensionZoneSound(soundMutedRef.current);
    }

    // Novo líder do TOP 5 (1º lugar trocou de participante)
    const top1CoinsChanged =
      prev.top1CoinsUserKey !== null &&
      currTop1CoinsUserKey !== null &&
      prev.top1CoinsUserKey !== currTop1CoinsUserKey;
    const top1LikesChanged =
      prev.top1LikesUserKey !== null &&
      currTop1LikesUserKey !== null &&
      prev.top1LikesUserKey !== currTop1LikesUserKey;
    if (top1CoinsChanged || top1LikesChanged) {
      playTop5NewLeaderSound(soundMutedRef.current);
    }

    // Novo recorde de MAIOR PRESENTE ou MAIOR COMBO
    const giftRecordBroken =
      prev.biggestGiftCoins > 0 && currBiggestGiftCoins > prev.biggestGiftCoins;
    const comboRecordBroken =
      prev.biggestComboCount > 0 && currBiggestComboCount > prev.biggestComboCount;
    if (giftRecordBroken || comboRecordBroken) {
      playNewRecordSound(soundMutedRef.current);
    }

    // Detecção de virada de liderança + alerta VIRADA! + som sutil
    const coinsLeadFlipped =
      currCoinsLeader !== 'tie' &&
      prev.coinsLeader !== currCoinsLeader &&
      (prev.coinsLeader !== 'tie' || prev.coinsLeft.score > 0 || prev.coinsRight.score > 0);
    if (coinsLeadFlipped) {
      const viradaId = animIdRef.current++;
      setCoinsClashFlashKey((k) => k + 1);
      setCoinsViradaKey(viradaId);
      setNewLeaderKeys((k) => ({
        ...k,
        coinsLeft: currCoinsLeader === 'left' ? k.coinsLeft + 1 : k.coinsLeft,
        coinsRight: currCoinsLeader === 'right' ? k.coinsRight + 1 : k.coinsRight,
      }));
      playViradaSound(soundMutedRef.current);
      scheduleCleanup(() => {
        setCoinsViradaKey((curr) => (curr === viradaId ? 0 : curr));
      }, 1080);
    }

    const likesLeadFlipped =
      currLikesLeader !== 'tie' &&
      prev.likesLeader !== currLikesLeader &&
      (prev.likesLeader !== 'tie' || prev.likesLeft.score > 0 || prev.likesRight.score > 0);
    if (likesLeadFlipped) {
      const viradaId = animIdRef.current++;
      setLikesClashFlashKey((k) => k + 1);
      setLikesViradaKey(viradaId);
      setNewLeaderKeys((k) => ({
        ...k,
        likesLeft: currLikesLeader === 'left' ? k.likesLeft + 1 : k.likesLeft,
        likesRight: currLikesLeader === 'right' ? k.likesRight + 1 : k.likesRight,
      }));
      if (!coinsLeadFlipped) {
        playViradaSound(soundMutedRef.current);
      }
      scheduleCleanup(() => {
        setLikesViradaKey((curr) => (curr === viradaId ? 0 : curr));
      }, 1080);
    }

    // Flash de subida no Top 10 (~1s)
    const coinsClimbers = coinsTracked.climbers;
    if (coinsClimbers.length > 0) {
      setFlashingCoinsUsers((curr) => {
        const next = new Set(curr);
        coinsClimbers.forEach((key) => next.add(key));
        return next;
      });
      scheduleCleanup(() => {
        setFlashingCoinsUsers((curr) => {
          const next = new Set(curr);
          coinsClimbers.forEach((key) => next.delete(key));
          return next;
        });
      }, 1050);
    }

    const likesClimbers = likesTracked.climbers;
    if (likesClimbers.length > 0) {
      setFlashingLikesUsers((curr) => {
        const next = new Set(curr);
        likesClimbers.forEach((key) => next.add(key));
        return next;
      });
      scheduleCleanup(() => {
        setFlashingLikesUsers((curr) => {
          const next = new Set(curr);
          likesClimbers.forEach((key) => next.delete(key));
          return next;
        });
      }, 1050);
    }
  }, [displayedMatchState, scheduleCleanup]);

  // Inicia o temporizador automaticamente assim que a Live do TikTok conectar
  // (executa no Studio e também no Browser Source autônomo quando não houver espelhamento ativo do Studio)
  useEffect(() => {
    if (hasMirrorSync) return;
    if (status === 'connected') {
      setTimerPaused(false);
    }
  }, [hasMirrorSync, status]);

  // Sincroniza continuamente os rankings do servidor TikTok Live (no Studio ou Browser Source sem espelhamento)
  useEffect(() => {
    if (hasMirrorSync) return;
    setMatchState((prev) =>
      syncBattleTikTokServerRankings(prev, {
        coinRankings,
        likeRankings,
        isLiveConnected: status === 'connected',
        nowMs: Date.now(),
      }),
    );
  }, [hasMirrorSync, coinRankings, likeRankings, status]);

  // Sincroniza as métricas ao vivo (no Studio ou Browser Source sem espelhamento)
  useEffect(() => {
    if (hasMirrorSync) return;
    setMatchState((prev) =>
      syncBattleTikTokLiveMetrics(prev, {
        stats,
        recentGifts,
        maxLoveCombo,
        isLiveConnected: status === 'connected',
      }),
    );
  }, [hasMirrorSync, stats, recentGifts, maxLoveCombo, status]);

  // Temporizador regressivo em tempo real (executa na rodada ativa ou na contagem automática de 15s entre rodadas)
  const hasTestMatchState = testMatchState !== null;
  const testMatchPhase = testMatchState?.phase ?? null;
  useEffect(() => {
    const activePhase = hasTestMatchState ? testMatchPhase : matchState.phase;
    const shouldPauseLoop =
      hasMirrorSync || (timerPaused && activePhase !== 'celebration');
    if (shouldPauseLoop) {
      prevTimerSecRef.current = null;
      return;
    }
    lastTickRef.current = Date.now();
    const interval = window.setInterval(() => {
      const now = Date.now();
      const delta = Math.min(Math.max(0, now - lastTickRef.current), 60_000);
      lastTickRef.current = now;
      if (hasTestMatchState) {
        setTestMatchState((prev) =>
          prev ? { ...stepBattleTikTokTimer(prev, delta, now), isShowcaseDemo: true } : prev,
        );
      } else {
        setMatchState((prev) => stepBattleTikTokTimer(prev, delta, now));
      }
    }, 250);
    return () => window.clearInterval(interval);
  }, [hasMirrorSync, timerPaused, matchState.phase, hasTestMatchState, testMatchPhase]);

  // Tick sonoro sutil nos últimos 10 segundos ativos do cronômetro
  useEffect(() => {
    if (timerPaused || displayedMatchState.phase !== 'active') return;
    const sec = Math.ceil(displayedMatchState.remainingMs / 1000);
    const prevSec = prevTimerSecRef.current;
    prevTimerSecRef.current = sec;
    if (prevSec !== null && sec < prevSec && sec >= 1 && sec <= 10) {
      playFinalTickSound(soundMutedRef.current, sec);
    }
  }, [displayedMatchState.remainingMs, displayedMatchState.phase, timerPaused]);

  const [activeInteractions, setActiveInteractions] = useState<
    Partial<Record<BattleTikTokInteractionCategory, BattleTikTokInteractionSlotItem>>
  >({});
  const displayedInteractions = testInteractions ?? activeInteractions;

  const [activeFireworks, setActiveFireworks] = useState<GiftFireworkInstance[]>([]);
  const [weeklyRankingOverlayTab, setWeeklyRankingOverlayTab] =
    useState<WeeklyRankingOverlayTab | null>(null);

  const roundDurationSecRef = useRef(roundDurationSec);
  roundDurationSecRef.current = roundDurationSec;
  const timerPausedRef = useRef(timerPaused);
  timerPausedRef.current = timerPaused;
  const activeInteractionsRef = useRef(activeInteractions);
  activeInteractionsRef.current = activeInteractions;
  const activeFireworksRef = useRef(activeFireworks);
  activeFireworksRef.current = activeFireworks;
  const showcaseWeeklyClearedRef = useRef(showcaseWeeklyCleared);
  showcaseWeeklyClearedRef.current = showcaseWeeklyCleared;
  const weeklyRankingOverlayTabRef = useRef(weeklyRankingOverlayTab);
  weeklyRankingOverlayTabRef.current = weeklyRankingOverlayTab;
  const prevMirroredRoundRef = useRef<number | null>(null);
  const lastMirrorWeeklySigRef = useRef<string>('');
  const lastMirrorInteractionsSigRef = useRef<string>('');
  const lastMirrorFireworksSigRef = useRef<string>('');

  // Studio -> TikTok LIVE real-time mirror publisher (compact payload & throttled ticks for 60 FPS live sync)
  useLiveMirrorPublisher({
    gameId: 'battle-tiktok',
    enabled: !captureMode,
    authToken,
    accountId: normalizedAccountId,
    username: normalizedBoundHandle || activeUsername,
    getState: () => ({
      matchState: buildCompactMirrorMatchState(matchStateRef.current),
      weeklyTop: buildCompactMirrorWeeklyTop(weeklyTopRef.current),
      showcaseWeeklyCleared: showcaseWeeklyClearedRef.current,
      roundDurationSec: roundDurationSecRef.current,
      timerPaused: timerPausedRef.current,
      activeInteractions: activeInteractionsRef.current,
      activeFireworks: activeFireworksRef.current,
      weeklyRankingOverlayTab: weeklyRankingOverlayTabRef.current,
    }),
    deps: [
      matchState,
      weeklyTop,
      showcaseWeeklyCleared,
      roundDurationSec,
      timerPaused,
      activeInteractions,
      activeFireworks,
      weeklyRankingOverlayTab,
    ],
    intervalMs: 900,
    httpThrottleMs: 250,
  });

  // Capture mode consumer: hydrate exact Studio state 100% live without redundant re-renders
  useEffect(() => {
    if (!captureMode || !mirrorState) return;
    if (mirrorState.matchState && typeof mirrorState.matchState === 'object') {
      const nextMatch = mirrorState.matchState as BattleTikTokMatchState;
      if (
        prevMirroredRoundRef.current !== null &&
        nextMatch.roundNumber !== prevMirroredRoundRef.current
      ) {
        prevSnapshotRef.current = null;
        setFloatingDeltas({
          coinsLeft: [],
          coinsRight: [],
          likesLeft: [],
          likesRight: [],
        });
        setCoinsViradaKey(0);
        setLikesViradaKey(0);
        setFlashingCoinsUsers(new Set());
        setFlashingLikesUsers(new Set());
        setCoinsRankDeltas(new Map());
        setLikesRankDeltas(new Map());
      }
      prevMirroredRoundRef.current = nextMatch.roundNumber;
      setMatchState(nextMatch);
    }
    if (mirrorState.weeklyTop && typeof mirrorState.weeklyTop === 'object') {
      const sig = JSON.stringify(mirrorState.weeklyTop);
      if (sig !== lastMirrorWeeklySigRef.current) {
        lastMirrorWeeklySigRef.current = sig;
        setWeeklyTop(mirrorState.weeklyTop as BattleTikTokWeeklyTopState);
      }
    }
    if (typeof mirrorState.showcaseWeeklyCleared === 'boolean') {
      setShowcaseWeeklyCleared((prev) =>
        prev === mirrorState.showcaseWeeklyCleared ? prev : Boolean(mirrorState.showcaseWeeklyCleared),
      );
    }
    if (typeof mirrorState.roundDurationSec === 'number') {
      setRoundDurationSec((prev) =>
        prev === mirrorState.roundDurationSec
          ? prev
          : (mirrorState.roundDurationSec as BattleTikTokRoundDurationSec),
      );
    }
    if (typeof mirrorState.timerPaused === 'boolean') {
      setTimerPaused((prev) =>
        prev === mirrorState.timerPaused ? prev : Boolean(mirrorState.timerPaused),
      );
    }
    if (mirrorState.activeInteractions && typeof mirrorState.activeInteractions === 'object') {
      const sig = JSON.stringify(mirrorState.activeInteractions);
      if (sig !== lastMirrorInteractionsSigRef.current) {
        lastMirrorInteractionsSigRef.current = sig;
        setActiveInteractions(
          mirrorState.activeInteractions as Partial<
            Record<BattleTikTokInteractionCategory, BattleTikTokInteractionSlotItem>
          >,
        );
      }
    }
    if (Array.isArray(mirrorState.activeFireworks)) {
      const sig = JSON.stringify(mirrorState.activeFireworks);
      if (sig !== lastMirrorFireworksSigRef.current) {
        lastMirrorFireworksSigRef.current = sig;
        setActiveFireworks(mirrorState.activeFireworks as GiftFireworkInstance[]);
      }
    }
    if (
      mirrorState.weeklyRankingOverlayTab === 'coins' ||
      mirrorState.weeklyRankingOverlayTab === 'likes' ||
      mirrorState.weeklyRankingOverlayTab === null
    ) {
      setWeeklyRankingOverlayTab((prev) =>
        prev === mirrorState.weeklyRankingOverlayTab
          ? prev
          : (mirrorState.weeklyRankingOverlayTab as WeeklyRankingOverlayTab | null),
      );
    }
  }, [captureMode, mirrorState]);

  const triggerGiftFeedbackTier = useCallback(
    (payload: {
      senderName: string;
      senderAvatar: string | null;
      giftName: string;
      coins: number;
      comboCount: number;
    }) => {
      const tier = getGiftFeedbackTier(payload.coins, payload.comboCount);
      const feedbackKey = animIdRef.current++;
      setGiftFeedback({
        key: feedbackKey,
        tier,
        senderName: payload.senderName,
        senderAvatar: payload.senderAvatar,
        giftName: payload.giftName,
        coins: payload.coins,
        comboCount: payload.comboCount,
      });
      const durationMs = tier === 3 ? 2100 : tier === 2 ? 1050 : 650;
      scheduleCleanup(() => {
        setGiftFeedback((curr) => (curr && curr.key === feedbackKey ? null : curr));
      }, durationMs);
    },
    [scheduleCleanup],
  );

  const triggerGiftFirework = useCallback(
    (payload: GiftFireworkPayload) => {
      const instance = createGiftFireworkInstance(payload, Date.now());
      setActiveFireworks((prev) => [...prev.slice(-(MAX_CONCURRENT_FIREWORKS - 1)), instance]);
      playFireworkLaunchSound(soundMutedRef.current);
      scheduleCleanup(() => {
        playFireworkExplosionSound(soundMutedRef.current, instance.coins);
      }, instance.ascentDurationMs);
      scheduleCleanup(() => {
        setActiveFireworks((prev) => prev.filter((item) => item.id !== instance.id));
      }, instance.totalDurationMs + 80);
    },
    [scheduleCleanup],
  );

  // Mantém o último card de cada interação fixo na tela e atualiza somente quando chegar uma interação mais recente
  const pushUserInteraction = useCallback(
    (
      category: BattleTikTokInteractionCategory,
      payload: {
        userKey?: string;
        nickname: string;
        avatarUrl?: string | null;
        giftImageUrl?: string | null;
        label: string;
      },
    ) => {
      const id = `${category}-${Date.now()}-${animIdRef.current++}`;
      const nextItem: BattleTikTokInteractionSlotItem = {
        id,
        category,
        userKey: payload.userKey,
        nickname: payload.nickname.trim() || 'Espectador',
        avatarUrl: payload.avatarUrl ?? null,
        giftImageUrl: payload.giftImageUrl ?? null,
        label: payload.label,
        timestamp: Date.now(),
      };
      setActiveInteractions((prev) => ({
        ...prev,
        [category]: nextItem,
      }));
    },
    [],
  );

  // Assinatura de eventos em tempo real do TikTok Live (Presentes/Moedas, Curtidas, Seguidores e Entradas)
  useEffect(() => {
    if (!subscribeLiveEvents) return;
    const subscribedAtMs = Date.now();
    const unsubscribe = subscribeLiveEvents((event: LiveEventItem) => {
      if (hasMirrorSyncRef.current) return;
      // Qualquer evento real da live sai imediatamente do modo de teste isolado
      if (
        event.type === 'gift' ||
        event.type === 'like' ||
        event.type === 'member' ||
        event.type === 'social'
      ) {
        if (testInteractionAutoClearRef.current !== null) {
          window.clearTimeout(testInteractionAutoClearRef.current);
          testInteractionAutoClearRef.current = null;
        }
        setTestMatchState((curr) => (curr === null ? curr : null));
        setTestWeeklyTop((curr) => (curr === null ? curr : null));
        setTestInteractions((curr) => (curr === null ? curr : null));
      }
      const senderName =
        event.user?.nickname?.trim() || event.user?.uniqueId?.trim() || 'Espectador';
      const senderAvatar = event.user?.avatarUrl ?? null;
      const resolvedSenderKey =
        event.user?.uniqueId?.trim().replace(/^@+/, '').toLowerCase() ||
        (event.user?.userId ? `id:${event.user.userId}` : undefined);

      if (event.type === 'gift') {
        weeklyHydrationPendingRef.current = false;
        const rawDeltaCount = event.meta?.deltaCount;
        if (rawDeltaCount !== undefined && Number(rawDeltaCount) <= 0) {
          return;
        }
        const rawUnitDiamonds = event.meta?.unitDiamonds ?? event.meta?.diamondCount;
        const unitDiamonds =
          rawUnitDiamonds !== undefined && Number.isFinite(Number(rawUnitDiamonds))
            ? Math.max(0, Math.round(Number(rawUnitDiamonds)))
            : 1;
        const count = Math.max(
          1,
          Math.round(Number(event.meta?.deltaCount ?? event.meta?.repeatCount ?? 1) || 1),
        );
        const rawDeltaDiamonds = event.meta?.deltaDiamonds;
        const coins =
          rawDeltaDiamonds !== undefined && Number.isFinite(Number(rawDeltaDiamonds))
            ? Math.max(0, Math.round(Number(rawDeltaDiamonds)))
            : unitDiamonds * count;
        const comboCount = Math.max(
          1,
          Math.round(Number(event.meta?.repeatCount ?? event.meta?.groupCount ?? count) || 1),
        );
        const giftName = event.meta?.giftName?.trim() || 'Presente';
        const giftImageUrl = event.meta?.giftImageUrl ?? null;
        const senderKey = resolvedSenderKey;

        if (coins <= 0) {
          // Presente promocional gratuito (0 moedas): exibe apenas o card de interação, sem pontuar moedas
          pushUserInteraction('gift', {
            userKey: senderKey,
            nickname: senderName,
            avatarUrl: senderAvatar,
            giftImageUrl,
            label: comboCount > 1 ? `${giftName} ×${comboCount}` : giftName,
          });
          return;
        }

        if (shouldTriggerGiftFireworkForLiveEvent(event.timestamp, subscribedAtMs)) {
          triggerGiftFirework({
            userKey: senderKey,
            nickname: senderName,
            avatarUrl: senderAvatar,
            giftName,
            giftImageUrl,
            coins,
            comboCount,
          });
        }

        pushUserInteraction('gift', {
          userKey: senderKey,
          nickname: senderName,
          avatarUrl: senderAvatar,
          giftImageUrl,
          label: comboCount > 1 ? `${giftName} ×${comboCount}` : giftName,
        });

        triggerGiftFeedbackTier({
          senderName,
          senderAvatar,
          giftName,
          coins,
          comboCount,
        });

        setMatchState((prev) =>
          processBattleTikTokCoinEvent(prev, {
            uniqueId: event.user?.uniqueId,
            nickname: event.user?.nickname,
            userId: event.user?.userId,
            avatarUrl: senderAvatar,
            coins,
            unitCoins: unitDiamonds,
            giftName,
            giftImageUrl,
            comboCount,
            giftCountDelta: count,
            isRealLiveEvent: true,
            nowMs: Date.now(),
          }),
        );
      } else if (event.type === 'like') {
        weeklyHydrationPendingRef.current = false;
        const metaObj = event.meta as (typeof event.meta & { count?: number }) | undefined;
        const rawLikes = Number(metaObj?.likeCount ?? metaObj?.count ?? 1);
        const likes = Number.isFinite(rawLikes) && rawLikes > 0 ? Math.round(rawLikes) : 0;
        if (likes <= 0) return;
        pushUserInteraction('like', {
          userKey: resolvedSenderKey,
          nickname: senderName,
          avatarUrl: senderAvatar,
          label: `+${formatScorePtBr(likes)} curtidas`,
        });
        setMatchState((prev) =>
          processBattleTikTokLikeEvent(prev, {
            uniqueId: event.user?.uniqueId,
            nickname: event.user?.nickname,
            userId: event.user?.userId,
            avatarUrl: senderAvatar,
            likes,
            isRealLiveEvent: true,
            nowMs: Date.now(),
          }),
        );
      } else if (event.type === 'member') {
        pushUserInteraction('member', {
          userKey: resolvedSenderKey,
          nickname: senderName,
          avatarUrl: senderAvatar,
          label: 'Entrou na live',
        });
        setMatchState((prev) =>
          processBattleTikTokSocialOrMemberEvent(prev, {
            kind: 'member',
            delta: 1,
            isRealLiveEvent: true,
          }),
        );
      } else if (event.type === 'social') {
        const action = (event.meta?.socialAction || event.eventName || '').toLowerCase();
        if (action.includes('share')) {
          pushUserInteraction('share', {
            userKey: resolvedSenderKey,
            nickname: senderName,
            avatarUrl: senderAvatar,
            label: 'Compartilhou a live',
          });
          setMatchState((prev) =>
            processBattleTikTokSocialOrMemberEvent(prev, {
              kind: 'share',
              delta: 1,
              isRealLiveEvent: true,
            }),
          );
        } else if (action.includes('follow')) {
          pushUserInteraction('follower', {
            userKey: resolvedSenderKey,
            nickname: senderName,
            avatarUrl: senderAvatar,
            label: 'Seguiu a live',
          });
          setMatchState((prev) =>
            processBattleTikTokSocialOrMemberEvent(prev, {
              kind: 'follow',
              delta: 1,
              isRealLiveEvent: true,
            }),
          );
        }
      }
    });
    return unsubscribe;
  }, [subscribeLiveEvents, pushUserInteraction, triggerGiftFirework, triggerGiftFeedbackTier]);

  const handleDurationChange = useCallback((nextSec: BattleTikTokRoundDurationSec) => {
    unlockBattleAudio();
    setRoundDurationSec(nextSec);
    setMatchState((prev) => ({
      ...prev,
      roundDurationMs: nextSec * 1000,
      remainingMs: nextSec * 1000,
    }));
  }, []);

  const pushTestInteraction = useCallback(
    (
      category: BattleTikTokInteractionCategory,
      payload: {
        userKey?: string;
        nickname: string;
        avatarUrl?: string | null;
        giftImageUrl?: string | null;
        label: string;
      },
    ) => {
      const id = `test-${category}-${Date.now()}-${animIdRef.current++}`;
      const nextItem: BattleTikTokInteractionSlotItem = {
        id,
        category,
        userKey: payload.userKey,
        nickname: payload.nickname.trim() || 'Espectador',
        avatarUrl: payload.avatarUrl ?? null,
        giftImageUrl: payload.giftImageUrl ?? null,
        label: payload.label,
        timestamp: Date.now(),
      };
      setTestInteractions((prev) => ({
        ...(prev ?? activeInteractionsRef.current),
        [category]: nextItem,
      }));
    },
    [],
  );

  const handleExitTestSandbox = useCallback(() => {
    unlockBattleAudio();
    if (testInteractionAutoClearRef.current !== null) {
      window.clearTimeout(testInteractionAutoClearRef.current);
      testInteractionAutoClearRef.current = null;
    }
    setTestMatchState(null);
    setTestWeeklyTop(null);
    setTestInteractions(null);
    setShowcaseWeeklyCleared(false);
    setGiftFeedback(null);
    setActiveFireworks([]);
    prevSnapshotRef.current = null;
  }, []);

  const handleSimulateCoins = useCallback(
    (side: 'left' | 'right', amount: number) => {
      if (!isAdmin) return;
      unlockBattleAudio();
      if (testInteractionAutoClearRef.current !== null) {
        window.clearTimeout(testInteractionAutoClearRef.current);
        testInteractionAutoClearRef.current = null;
      }
      const fallbackId = side === 'left' ? 'jogador_1' : 'jogador_2';
      const fallbackName = side === 'left' ? 'JOGADOR A' : 'JOGADOR B';

      setTestMatchState((prev) => {
        const sandboxBase: BattleTikTokMatchState = prev ?? {
          ...createEmptyBattleTikTokState(roundDurationSec),
          isShowcaseDemo: true,
        };
        const next = processBattleTikTokCoinEvent(sandboxBase, {
          uniqueId: fallbackId,
          nickname: fallbackName,
          avatarUrl: null,
          coins: amount,
          unitCoins: amount,
          giftName: 'Presente',
          comboCount: 1,
          giftCountDelta: 1,
          targetSide: side,
          nowMs: Date.now(),
        });
        return {
          ...next,
          isShowcaseDemo: true,
        };
      });

      triggerGiftFirework({
        userKey: fallbackId,
        nickname: fallbackName,
        avatarUrl: null,
        giftName: 'Presente',
        giftImageUrl: null,
        coins: amount,
        comboCount: 1,
      });
      pushTestInteraction('gift', {
        userKey: fallbackId,
        nickname: fallbackName,
        avatarUrl: null,
        label: `+${formatScorePtBr(amount)} moedas (Teste)`,
      });
      triggerGiftFeedbackTier({
        senderName: fallbackName,
        senderAvatar: null,
        giftName: 'Presente',
        coins: amount,
        comboCount: 1,
      });
    },
    [
      isAdmin,
      roundDurationSec,
      pushTestInteraction,
      triggerGiftFirework,
      triggerGiftFeedbackTier,
    ],
  );

  const handleSimulateLikes = useCallback(
    (side: 'left' | 'right', amount: number) => {
      if (!isAdmin) return;
      unlockBattleAudio();
      if (testInteractionAutoClearRef.current !== null) {
        window.clearTimeout(testInteractionAutoClearRef.current);
        testInteractionAutoClearRef.current = null;
      }
      const fallbackId = side === 'left' ? 'jogador_3' : 'jogador_4';
      const fallbackName = side === 'left' ? 'JOGADOR C' : 'JOGADOR D';

      setTestMatchState((prev) => {
        const sandboxBase: BattleTikTokMatchState = prev ?? {
          ...createEmptyBattleTikTokState(roundDurationSec),
          isShowcaseDemo: true,
        };
        const next = processBattleTikTokLikeEvent(sandboxBase, {
          uniqueId: fallbackId,
          nickname: fallbackName,
          avatarUrl: null,
          likes: amount,
          targetSide: side,
          nowMs: Date.now(),
        });
        return {
          ...next,
          isShowcaseDemo: true,
        };
      });

      pushTestInteraction('like', {
        userKey: fallbackId,
        nickname: fallbackName,
        avatarUrl: null,
        label: `+${formatScorePtBr(amount)} curtidas (Teste)`,
      });
    },
    [isAdmin, roundDurationSec, pushTestInteraction],
  );

  const resetReactiveHudStates = useCallback(() => {
    prevSnapshotRef.current = null;
    setFloatingDeltas({
      coinsLeft: [],
      coinsRight: [],
      likesLeft: [],
      likesRight: [],
    });
    setCoinsViradaKey(0);
    setLikesViradaKey(0);
    setFlashingCoinsUsers(new Set());
    setFlashingLikesUsers(new Set());
    setCoinsRankDeltas(new Map());
    setLikesRankDeltas(new Map());
  }, []);

  const prevStudioRoundNumberRef = useRef<number>(matchState.roundNumber);
  useEffect(() => {
    if (captureMode || hasMirrorSync) {
      prevStudioRoundNumberRef.current = matchState.roundNumber;
      return;
    }
    if (matchState.roundNumber > prevStudioRoundNumberRef.current) {
      resetReactiveHudStates();
    }
    prevStudioRoundNumberRef.current = matchState.roundNumber;
  }, [captureMode, hasMirrorSync, matchState.roundNumber, resetReactiveHudStates]);

  const handleFinishRoundNow = useCallback(() => {
    unlockBattleAudio();
    if (testMatchState) {
      setTestMatchState((prev) =>
        prev ? { ...resolveBattleTikTokRound(prev, Date.now()), isShowcaseDemo: true } : prev,
      );
      return;
    }
    setMatchState((prev) => resolveBattleTikTokRound(prev, Date.now()));
  }, [testMatchState]);

  const handleStartNextRound = useCallback(() => {
    unlockBattleAudio();
    resetReactiveHudStates();
    if (testMatchState) {
      setTestMatchState((prev) =>
        prev ? { ...startNextBattleTikTokRound(prev), isShowcaseDemo: true } : prev,
      );
      setTimerPaused(false);
      return;
    }
    setMatchState((prev) => startNextBattleTikTokRound(prev));
    setTimerPaused(false);
  }, [resetReactiveHudStates, testMatchState]);

  const handleTriggerDemoInteractions = useCallback(() => {
    if (!isAdmin) return;
    unlockBattleAudio();
    if (testInteractionAutoClearRef.current !== null) {
      window.clearTimeout(testInteractionAutoClearRef.current);
      testInteractionAutoClearRef.current = null;
    }
    const leftKey = 'jogador_1';
    const rightKey = 'jogador_2';

    pushTestInteraction('like', { nickname: 'JOGADOR C', label: 'Curtiu a live (Teste)' });
    pushTestInteraction('gift', {
      userKey: leftKey,
      nickname: 'JOGADOR A',
      avatarUrl: null,
      label: 'Leão ×1 (Teste)',
    });
    pushTestInteraction('member', { nickname: 'Visitante Teste', label: 'Entrou na live' });
    pushTestInteraction('follower', { nickname: 'Seguidor Teste', label: 'Seguiu a live' });
    pushTestInteraction('share', { nickname: 'Apoiador Teste', label: 'Compartilhou a live' });

    triggerGiftFirework({
      userKey: leftKey,
      nickname: 'JOGADOR A',
      avatarUrl: null,
      giftName: 'Leão',
      coins: 1200,
      comboCount: 1,
    });
    triggerGiftFeedbackTier({
      senderName: 'JOGADOR A',
      senderAvatar: null,
      giftName: 'Leão',
      coins: 1200,
      comboCount: 1,
    });
    scheduleCleanup(() => {
      triggerGiftFirework({
        userKey: rightKey,
        nickname: 'JOGADOR B',
        avatarUrl: null,
        giftName: 'Rosa',
        coins: 30,
        comboCount: 5,
      });
    }, 180);

    // Se for apenas teste visual de animações (sem arena de demonstração ativa), volta automaticamente ao real após 7s
    if (!testMatchState) {
      testInteractionAutoClearRef.current = window.setTimeout(() => {
        testInteractionAutoClearRef.current = null;
        setTestInteractions(null);
      }, 7000);
    }
  }, [
    isAdmin,
    testMatchState,
    pushTestInteraction,
    scheduleCleanup,
    triggerGiftFirework,
    triggerGiftFeedbackTier,
  ]);

  const handleLoadShowcaseDemo = useCallback(() => {
    if (!isAdmin) return;
    unlockBattleAudio();
    if (testInteractionAutoClearRef.current !== null) {
      window.clearTimeout(testInteractionAutoClearRef.current);
      testInteractionAutoClearRef.current = null;
    }
    setShowcaseWeeklyCleared(false);
    const showcase = createShowcaseBattleTikTokState(roundDurationSec);
    setTestMatchState(showcase);
    setTestWeeklyTop(createShowcaseWeeklyTopState());
    pushTestInteraction('like', {
      userKey: showcase.arenaLikes.fighterLeft.userKey,
      nickname: showcase.arenaLikes.fighterLeft.nickname,
      avatarUrl: showcase.arenaLikes.fighterLeft.avatarUrl,
      label: 'Curtiu a live',
    });
    pushTestInteraction('gift', {
      userKey: showcase.arenaCoins.fighterLeft.userKey,
      nickname: showcase.arenaCoins.fighterLeft.nickname,
      avatarUrl: showcase.arenaCoins.fighterLeft.avatarUrl,
      label: 'Enviou Presente',
    });
    pushTestInteraction('member', { nickname: 'Visitante Teste', label: 'Entrou na live' });
    pushTestInteraction('follower', { nickname: 'Seguidor Teste', label: 'Seguiu a live' });
    pushTestInteraction('share', { nickname: 'Apoiador Teste', label: 'Compartilhou a live' });
  }, [isAdmin, roundDurationSec, pushTestInteraction]);

  const handleZeroScores = useCallback(() => {
    unlockBattleAudio();
    if (testInteractionAutoClearRef.current !== null) {
      window.clearTimeout(testInteractionAutoClearRef.current);
      testInteractionAutoClearRef.current = null;
    }
    setTestMatchState(null);
    setTestWeeklyTop(null);
    setTestInteractions(null);
    setShowcaseWeeklyCleared(false);
    prevAccountedSessionTotalsRef.current.clear();
    weeklySessionFloorRef.current.clear();
    clearWeeklySessionFloor(normalizedAccountId);
    onResetServerRankings?.();
    resetReactiveHudStates();
    setActiveInteractions({});
    setActiveFireworks([]);
    const nowMs = Date.now();
    const savedDaily = loadDailyStateFromStorage(normalizedAccountId, nowMs);
    const empty = createEmptyBattleTikTokState(roundDurationSec);
    setMatchState(
      hasDailyStateData(savedDaily) ? applyDailyStateToMatch(empty, savedDaily, nowMs) : empty,
    );
  }, [roundDurationSec, normalizedAccountId, onResetServerRankings, resetReactiveHudStates]);

  const handleConfirmResetRanking = useCallback(
    async (scope: BattleTikTokRankingResetScope) => {
      unlockBattleAudio();
      setResetSubmitting(true);
      setResetError(null);

      if (weeklySyncTimerRef.current !== null) {
        window.clearTimeout(weeklySyncTimerRef.current);
        weeklySyncTimerRef.current = null;
      }
      weeklyDirtyRef.current = false;

      try {
        if (authToken) {
          const result = await resetBattleTikTokRankings(authToken, {
            scope,
            confirmed: true,
          });
          if (!result.ok) {
            setResetError(result.error || 'Não foi possível zerar o ranking no servidor.');
            setResetSubmitting(false);
            return;
          }
          if (result.account) {
            onAccountUpdated?.(result.account);
          }
        }

        const nowMs = Date.now();
        if (testInteractionAutoClearRef.current !== null) {
          window.clearTimeout(testInteractionAutoClearRef.current);
          testInteractionAutoClearRef.current = null;
        }
        setTestMatchState(null);
        setTestWeeklyTop(null);
        setTestInteractions(null);
        if (scope === 'daily' || scope === 'both') {
          if (normalizedAccountId) {
            clearDailyStateFromStorage(normalizedAccountId);
            clearWeeklySessionFloor(normalizedAccountId);
          }
          prevAccountedSessionTotalsRef.current.clear();
          weeklySessionFloorRef.current.clear();
          onResetServerRankings?.();
          resetReactiveHudStates();
          setActiveInteractions({});
          setActiveFireworks([]);
          suppressedWeeklyGiftSigRef.current = null;
          suppressedWeeklyComboSigRef.current = null;
          setMatchState(createEmptyBattleTikTokState(roundDurationSec));
        }

        if (scope === 'weekly' || scope === 'both') {
          if (normalizedAccountId) {
            clearWeeklyTopFromStorage(normalizedAccountId);
          }
          if (scope === 'weekly') {
            // Re-seed baseline so session coins/likes already sent before reset are not re-added (even across F5)
            const baseline = new Map<string, WeeklySessionTotalsEntry>();
            for (const [k, p] of Object.entries(matchStateRef.current.participants)) {
              baseline.set(k, {
                coins: Math.max(0, Math.trunc(p.totalCoins || 0)),
                likes: Math.max(0, Math.trunc(p.totalLikes || 0)),
              });
            }
            prevAccountedSessionTotalsRef.current = baseline;
            weeklySessionFloorRef.current = new Map(baseline);
            saveWeeklySessionFloor(normalizedAccountId, baseline, nowMs);
            const currentGift = matchStateRef.current.liveMetrics.biggestGift;
            const currentCombo = matchStateRef.current.liveMetrics.biggestCombo;
            suppressedWeeklyGiftSigRef.current = currentGift
              ? `${currentGift.userKey ?? currentGift.nickname}|${currentGift.giftName}|${currentGift.coins}`
              : null;
            suppressedWeeklyComboSigRef.current = currentCombo
              ? `${currentCombo.userKey ?? currentCombo.nickname}|${currentCombo.giftName}|${currentCombo.comboCount}`
              : null;
            if (matchStateRef.current.isShowcaseDemo) {
              setShowcaseWeeklyCleared(true);
            }
          } else {
            setShowcaseWeeklyCleared(false);
          }

          const emptyWeekly = createEmptyWeeklyTopState(nowMs, normalizedAccountId);
          weeklyTopRef.current = emptyWeekly;
          setWeeklyTop(emptyWeekly);
        }

        setResetModalOpen(false);
        setResetSubmitting(false);

        const feedbackMessage =
          scope === 'daily'
            ? 'Ranking Diário zerado com sucesso.'
            : scope === 'weekly'
              ? 'Ranking Semanal zerado com sucesso.'
              : 'Ranking Diário e Ranking Semanal zerados com sucesso.';
        setResetFeedback(feedbackMessage);
        if (resetFeedbackTimerRef.current !== null) {
          window.clearTimeout(resetFeedbackTimerRef.current);
        }
        resetFeedbackTimerRef.current = window.setTimeout(() => {
          setResetFeedback(null);
          resetFeedbackTimerRef.current = null;
        }, 5000);
      } catch {
        setResetError('Falha inesperada ao zerar o ranking. Tente novamente.');
        setResetSubmitting(false);
      }
    },
    [
      authToken,
      normalizedAccountId,
      onAccountUpdated,
      onResetServerRankings,
      resetReactiveHudStates,
      roundDurationSec,
    ],
  );

  const handleSaveAdminMvp = useCallback(
    async (patch: BattleTikTokAdminMvpPatch) => {
      if (!canEditAdminMvps || !authToken) return;
      unlockBattleAudio();
      setAdminMvpSaving(true);
      setAdminMvpError(null);

      if (weeklySyncTimerRef.current !== null) {
        window.clearTimeout(weeklySyncTimerRef.current);
        weeklySyncTimerRef.current = null;
      }
      weeklyDirtyRef.current = false;

      try {
        const res = await adminUpdateBattleTikTokMvp(
          authToken,
          patch,
          normalizedAccountId || undefined,
        );
        if (!res.ok || !res.weeklyTop) {
          setAdminMvpError(res.error || 'Não foi possível atualizar o Ranking Semanal.');
          setAdminMvpSaving(false);
          return;
        }

        // Prevent current session liveMetrics from immediately overriding an Admin's lowered/cleared Top Presente or Top Combo
        if (patch.biggestGift !== undefined) {
          const currentGift = matchStateRef.current.liveMetrics.biggestGift;
          suppressedWeeklyGiftSigRef.current = currentGift
            ? `${currentGift.userKey ?? currentGift.nickname}|${currentGift.giftName}|${currentGift.coins}`
            : null;
        }
        if (patch.biggestCombo !== undefined) {
          const currentCombo = matchStateRef.current.liveMetrics.biggestCombo;
          suppressedWeeklyComboSigRef.current = currentCombo
            ? `${currentCombo.userKey ?? currentCombo.nickname}|${currentCombo.giftName}|${currentCombo.comboCount}`
            : null;
        }

        setShowcaseWeeklyCleared(false);
        weeklyTopRef.current = res.weeklyTop;
        setWeeklyTop(res.weeklyTop);
        if (normalizedAccountId) {
          saveWeeklyTopToStorage(normalizedAccountId, res.weeklyTop);
        }
        if (res.account) {
          onAccountUpdated?.(res.account);
        }

        setAdminMvpSaving(false);
        setAdminMvpModalOpen(false);
        setResetFeedback('Ranking Semanal atualizado pelo Administrador!');
        if (resetFeedbackTimerRef.current !== null) {
          window.clearTimeout(resetFeedbackTimerRef.current);
        }
        resetFeedbackTimerRef.current = window.setTimeout(() => {
          setResetFeedback(null);
          resetFeedbackTimerRef.current = null;
        }, 5000);
      } catch {
        setAdminMvpError('Falha inesperada ao salvar o Ranking Semanal. Tente novamente.');
        setAdminMvpSaving(false);
      }
    },
    [authToken, canEditAdminMvps, normalizedAccountId, onAccountUpdated],
  );

  const isLive = status === 'connected';
  const isConnecting = status === 'connecting' || status === 'reconnecting';
  const formattedClock = formatBattleTikTokClock(displayedMatchState.remainingMs);
  const timerTension = getTimerTensionTier(displayedMatchState.remainingMs);
  const coinsLeader = getArenaLeader(
    displayedMatchState.arenaCoins.fighterLeft.score,
    displayedMatchState.arenaCoins.fighterRight.score,
    displayedMatchState.arenaCoins.fighterLeft,
    displayedMatchState.arenaCoins.fighterRight,
  );
  const likesLeader = getArenaLeader(
    displayedMatchState.arenaLikes.fighterLeft.score,
    displayedMatchState.arenaLikes.fighterRight.score,
    displayedMatchState.arenaLikes.fighterLeft,
    displayedMatchState.arenaLikes.fighterRight,
  );
  const coinsCloseRace = isCloseTopRace(displayedMatchState.coinsRankings);
  const likesCloseRace = isCloseTopRace(displayedMatchState.likesRankings);

  const displayedDailyChampions = resolveDailyChampionsForDisplay(
    displayedMatchState,
    displayedWeeklyTop,
  );

  const effectiveFrameState = {
    participants: displayedMatchState.participants,
    topCoinsWinner: displayedDailyChampions.grandCoins,
    topLikesWinner: displayedDailyChampions.grandLikes,
    roundCoinsChampionUserKey: displayedDailyChampions.runnerUpCoins?.userKey ?? null,
    roundLikesChampionUserKey: displayedDailyChampions.runnerUpLikes?.userKey ?? null,
    roundCoinsChampion: displayedDailyChampions.runnerUpCoins,
    roundLikesChampion: displayedDailyChampions.runnerUpLikes,
  };

  const resolveCoinsContextFrame = useCallback(
    (userKey: string) =>
      resolveParticipantChampionFrame(effectiveFrameState, userKey, 'coins', displayedWeeklyTop),
    [
      displayedMatchState.participants,
      displayedDailyChampions.grandCoins,
      displayedDailyChampions.grandLikes,
      displayedDailyChampions.runnerUpCoins,
      displayedDailyChampions.runnerUpLikes,
      displayedWeeklyTop,
    ],
  );
  const resolveLikesContextFrame = useCallback(
    (userKey: string) =>
      resolveParticipantChampionFrame(effectiveFrameState, userKey, 'likes', displayedWeeklyTop),
    [
      displayedMatchState.participants,
      displayedDailyChampions.grandCoins,
      displayedDailyChampions.grandLikes,
      displayedDailyChampions.runnerUpCoins,
      displayedDailyChampions.runnerUpLikes,
      displayedWeeklyTop,
    ],
  );
  const resolveSummaryFrame = useCallback(
    (
      userKey: string | null | undefined,
      preferredContext: 'coins' | 'likes' = 'coins',
    ) =>
      resolveParticipantChampionFrame(
        effectiveFrameState,
        userKey,
        preferredContext,
        displayedWeeklyTop,
      ),
    [
      displayedMatchState.participants,
      displayedDailyChampions.grandCoins,
      displayedDailyChampions.grandLikes,
      displayedDailyChampions.runnerUpCoins,
      displayedDailyChampions.runnerUpLikes,
      displayedWeeklyTop,
    ],
  );

  const battleCameraPreset = getGameCameraPreset('battle-tiktok');
  const handleStageBackAction = useCallback(() => {
    if (isFullscreen && onExitFullscreen) {
      onExitFullscreen();
      return;
    }
    onBackToGames?.();
  }, [isFullscreen, onExitFullscreen, onBackToGames]);

  return (
    <section
      aria-label="Battle Arena — Arena eSports de Moedas, Curtidas e Rankings Top 5"
      data-testid="battle-tiktok-game-view"
      className={captureMode ? 'w-full h-full overflow-hidden' : 'space-y-3'}
    >
      {/* Barra Padronizada do Jogo (oculta em Tela Cheia) */}
      {!isFullscreen && (
        <GameTabHeader
          headerTestId="btt-game-header"
          title="Batle Tik Tok"
          subtitle="Disputas ao vivo de moedas e curtidas entre seus espectadores."
          status={status}
          activeUsername={activeUsername}
          onBackToGames={onBackToGames}
          backButtonTestId="btt-back-to-games-btn"
          statusTestId="btt-live-sync-status"
          onCopyTikTokLiveLink={handleCopyTikTokLiveLink}
          copiedLiveLink={copiedLiveLink}
          copyLinkTestId="btt-copy-tiktok-live-link-btn"
          camera={camera}
          cameraPresetSpec={battleCameraPreset.shortSpec}
          cameraToggleTestId="btt-camera-toggle-btn"
          onEnterFullscreen={
            onEnterFullscreen
              ? () => {
                  unlockBattleAudio();
                  onEnterFullscreen();
                }
              : undefined
          }
          fullscreenTestId="btt-enter-fullscreen-btn"
          controls={
            <>
              <div
                role="group"
                aria-label="Duração da rodada"
                className="inline-flex items-center rounded-xl border border-white/10 bg-[#060A16] p-0.5"
              >
                {DURATION_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleDurationChange(opt.value)}
                    className={`min-h-[44px] sm:min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                      roundDurationSec === opt.value
                        ? 'bg-emerald-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                data-testid="btt-toggle-timer-btn"
                onClick={() => {
                  unlockBattleAudio();
                  setTimerPaused((p) => !p);
                }}
                className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3 rounded-xl border border-emerald-400/40 bg-emerald-500/15 hover:bg-emerald-500/25 text-xs font-bold text-emerald-300 cursor-pointer transition-colors whitespace-nowrap"
              >
                {timerPaused ? (
                  <>
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    Iniciar Timer
                  </>
                ) : (
                  <>
                    <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                    Pausar Timer
                  </>
                )}
              </button>

              <button
                type="button"
                data-testid="btt-sim-resolve-round"
                disabled={!isLive && !isAdmin}
                onClick={handleFinishRoundNow}
                className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3 rounded-xl border border-white/15 bg-white/[0.04] hover:bg-white/[0.09] disabled:opacity-45 disabled:cursor-not-allowed text-xs font-bold text-slate-200 cursor-pointer transition-colors whitespace-nowrap"
              >
                <Zap className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                Encerrar Rodada
              </button>

              <button
                type="button"
                data-testid="btt-zero-scores"
                disabled={!isLive && !isAdmin}
                onClick={handleZeroScores}
                className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3 rounded-xl border border-white/15 bg-white/[0.04] hover:bg-white/[0.09] disabled:opacity-45 disabled:cursor-not-allowed text-xs font-bold text-slate-300 cursor-pointer transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Zerar Rodada
              </button>
            </>
          }
          controlsRight={
            <div className="flex flex-wrap items-center gap-2">
              {canEditAdminMvps && (
                <button
                  type="button"
                  data-testid="btt-open-admin-mvp-btn"
                  onClick={() => {
                    setAdminMvpError(null);
                    setAdminMvpModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3 rounded-xl border border-amber-400/50 bg-amber-500/15 hover:bg-amber-500/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 text-xs font-bold text-amber-200 cursor-pointer transition-colors whitespace-nowrap"
                >
                  <Pencil className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                  Editar Semanal (ADM)
                </button>
              )}
              <button
                type="button"
                data-testid="btt-open-reset-ranking-btn"
                onClick={() => {
                  setResetError(null);
                  setResetModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3 rounded-xl border border-rose-500/40 bg-rose-500/12 hover:bg-rose-500/22 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-400 text-xs font-bold text-rose-200 cursor-pointer transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5 text-rose-300" aria-hidden="true" />
                Zerar Ranking
              </button>
            </div>
          }
          isAdmin={isAdmin}
          adminTestBarTestId="btt-admin-sim-toolbar"
          adminTestBar={
            <>
              <button
                type="button"
                data-testid="btt-sim-coins-a"
                onClick={() => handleSimulateCoins('left', 250)}
                className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[36px] px-2.5 rounded-lg border border-amber-400/40 bg-amber-500/15 hover:bg-amber-500/25 text-xs text-amber-200 font-bold cursor-pointer whitespace-nowrap"
              >
                <Coins className="w-3.5 h-3.5" aria-hidden="true" />
                +250 Jogador A
              </button>
              <button
                type="button"
                data-testid="btt-sim-coins-b"
                onClick={() => handleSimulateCoins('right', 250)}
                className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[36px] px-2.5 rounded-lg border border-amber-400/40 bg-amber-500/15 hover:bg-amber-500/25 text-xs text-amber-200 font-bold cursor-pointer whitespace-nowrap"
              >
                <Coins className="w-3.5 h-3.5" aria-hidden="true" />
                +250 Jogador B
              </button>
              <button
                type="button"
                data-testid="btt-sim-likes-c"
                onClick={() => handleSimulateLikes('left', 500)}
                className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[36px] px-2.5 rounded-lg border border-rose-500/45 bg-rose-500/15 hover:bg-rose-500/25 text-xs text-rose-200 font-bold cursor-pointer whitespace-nowrap"
              >
                <Heart className="w-3.5 h-3.5" aria-hidden="true" />
                +500 Jogador C
              </button>
              <button
                type="button"
                data-testid="btt-sim-likes-d"
                onClick={() => handleSimulateLikes('right', 500)}
                className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[36px] px-2.5 rounded-lg border border-purple-500/45 bg-purple-500/15 hover:bg-purple-500/25 text-xs text-purple-200 font-bold cursor-pointer whitespace-nowrap"
              >
                <Heart className="w-3.5 h-3.5" aria-hidden="true" />
                +500 Jogador D
              </button>
              <button
                type="button"
                data-testid="btt-restore-showcase"
                onClick={handleLoadShowcaseDemo}
                className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[36px] px-2.5 rounded-lg border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] text-xs text-slate-200 font-semibold cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                Carregar Exemplo
              </button>
              <button
                type="button"
                data-testid="btt-demo-interactions-btn"
                onClick={handleTriggerDemoInteractions}
                className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[36px] px-2.5 rounded-lg border border-purple-400/45 bg-purple-500/15 hover:bg-purple-500/25 text-xs text-purple-200 font-bold cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                Testar Interações
              </button>
              {isTestSandboxActive && (
                <button
                  type="button"
                  data-testid="btt-exit-test-sandbox-btn"
                  onClick={handleExitTestSandbox}
                  className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[36px] px-2.5 rounded-lg border border-emerald-400/60 bg-emerald-500/20 hover:bg-emerald-500/30 text-xs text-emerald-200 font-bold cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  Sair do Teste (Voltar ao Real)
                </button>
              )}
            </>
          }
        />
      )}

      {!isFullscreen && resetFeedback && (
        <div
          role="status"
          aria-live="polite"
          data-testid="btt-reset-feedback"
          className="rounded-xl border border-emerald-400/35 bg-emerald-500/12 px-4 py-2 text-xs font-bold text-emerald-200 flex items-center justify-between gap-3"
        >
          <span>{resetFeedback}</span>
          <button
            type="button"
            onClick={() => setResetFeedback(null)}
            className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[36px] px-3 rounded-lg hover:bg-emerald-500/20 text-emerald-300/80 hover:text-white text-xs font-bold cursor-pointer shrink-0 transition-colors"
          >
            Fechar
          </button>
        </div>
      )}

      {/* PALCO VERTICAL 9:16 — ARQUITETURA EXATA DE 9 FAIXAS (100% DA ALTURA) */}
      <div
        data-testid="btt-stage-wrapper"
        className={
          captureMode
            ? 'relative w-full h-full bg-[#060913] flex items-center justify-center overflow-hidden'
            : isFullscreen
              ? 'fixed inset-0 z-50 h-[100dvh] bg-[#060913] flex items-center justify-center overflow-hidden pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)]'
              : 'w-full flex justify-center'
        }
      >
        <div
          data-testid="btt-broadcast-stage"
          data-layout={studioGameLayout?.enabled ? 'studio-free-5pct-safe' : 'default-grid'}
          style={
            studioGameLayout?.enabled
              ? undefined
              : { gridTemplateRows: getBattleArenaGridTemplateRows() }
          }
          className={
            captureMode
              ? `relative w-full h-full [container-type:size] btt-stage-obsidian text-white ${studioGameLayout?.enabled ? 'block' : 'grid'} overflow-hidden select-none`
              : isFullscreen
                ? `relative h-full w-auto aspect-[9/16] max-w-full [container-type:size] btt-stage-obsidian text-white ${studioGameLayout?.enabled ? 'block' : 'grid'} overflow-hidden select-none shadow-[0_0_60px_rgba(0,0,0,0.95)]`
                : `relative w-[min(100%,430px,calc(78dvh*9/16))] sm:w-[min(100%,430px,calc(860px*9/16))] aspect-[9/16] [container-type:size] rounded-2xl border border-white/[0.12] btt-stage-obsidian text-white ${studioGameLayout?.enabled ? 'block' : 'grid'} overflow-hidden select-none shadow-[0_24px_64px_rgba(0,0,0,0.88)]`
          }
        >
          {/* Iluminação ambiental sutil e textura técnica muito discreta */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 btt-cyber-grid opacity-[0.09]" />

          {/* LivePix Floating Widget Overlay */}
          {livepixSettings && (
            <LivePixWidgetOverlay
              settings={livepixSettings}
              reloadNonce={livepixReloadNonce}
              studioGameLayout={studioGameLayout}
              gameId="battle-tiktok"
            />
          )}

          {/* 1. ÁREA DE CONTROLES SUPERIORES — 5% FIXO (Faixa 0% – 5%) */}
          <div
            data-testid="btt-margin-top"
            data-area-pct="5"
            data-fixed-zone="header-5pct"
            style={studioGameLayout?.enabled ? { height: `${FIXED_HEADER_HEIGHT_PCT}%` } : undefined}
            className={`${
              studioGameLayout?.enabled ? 'absolute inset-x-0 top-0' : 'relative h-full'
            } z-30 w-full min-h-0 px-2 flex items-center justify-between`}
          >
            {/* Controles à esquerda: < VOLTAR e botão circular de Áudio/Som com acabamento metálico dourado fosco */}
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                data-testid={isFullscreen ? 'btt-exit-fullscreen-btn' : 'btt-stage-back-btn'}
                onClick={handleStageBackAction}
                aria-label="Voltar"
                className="relative after:content-[''] after:absolute after:-inset-1 h-[clamp(22px,3.1cqh,28px)] px-2.5 rounded-full border border-[#D4AF37]/65 bg-gradient-to-b from-[#2A2212]/90 via-[#17130C]/92 to-[#0C0B0E]/95 backdrop-blur-md hover:brightness-110 text-[#F8E7B4] inline-flex items-center gap-1 text-[clamp(8.5px,1.15cqh,10.5px)] btt-font-rajdhani font-bold uppercase tracking-[0.08em] shadow-[inset_0_1px_0_rgba(254,240,138,0.22),0_2px_10px_rgba(0,0,0,0.55)] cursor-pointer transition-all active:scale-95 touch-manipulation"
              >
                <ChevronLeft strokeWidth={2} className="w-3 h-3 text-[#E5C158] shrink-0" aria-hidden="true" />
                VOLTAR
              </button>

              <button
                type="button"
                data-testid="btt-sound-toggle-btn"
                onClick={handleToggleSound}
                aria-pressed={soundMuted}
                aria-label={soundMuted ? 'Ativar som' : 'Silenciar som'}
                title={soundMuted ? 'Ativar som' : 'Silenciar som'}
                className={`relative after:content-[''] after:absolute after:-inset-1 w-[clamp(22px,3.1cqh,28px)] h-[clamp(22px,3.1cqh,28px)] rounded-full border backdrop-blur-md flex items-center justify-center cursor-pointer transition-all active:scale-95 touch-manipulation ${
                  soundMuted
                    ? 'border-white/[0.16] bg-slate-900/65 text-slate-400 hover:text-slate-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.09)]'
                    : 'border-[#D4AF37]/65 bg-gradient-to-b from-[#2A2212]/90 via-[#17130C]/92 to-[#0C0B0E]/95 text-[#E5C158] shadow-[inset_0_1px_0_rgba(254,240,138,0.22),0_2px_10px_rgba(0,0,0,0.55)] hover:brightness-110'
                }`}
              >
                {soundMuted ? (
                  <VolumeX strokeWidth={2} className="w-3 h-3" aria-hidden="true" />
                ) : (
                  <Volume2 strokeWidth={2} className="w-3 h-3" aria-hidden="true" />
                )}
              </button>
            </div>

            {/* Indicadores e ações à direita: badge LIVE carmesim vibrante + botões utilitários dark-glass padronizados */}
            <div className="flex items-center gap-2 shrink-0">
              <span
                data-testid="btt-stage-live-badge"
                className={`h-[clamp(18px,2.5cqh,22px)] px-2 rounded-md border inline-flex items-center justify-center gap-1 btt-font-rajdhani text-[clamp(8px,1.05cqh,9.5px)] font-bold uppercase tracking-[0.1em] ${
                  isConnecting
                    ? 'border-amber-300/55 bg-amber-600/90 text-white shadow-[0_0_12px_rgba(245,158,11,0.5)]'
                    : 'border-rose-300/45 bg-[#E11D48] text-white shadow-[0_0_14px_rgba(225,29,72,0.62),inset_0_1px_0_rgba(255,255,255,0.22)]'
                }`}
              >
                <motion.span
                  aria-hidden="true"
                  animate={{ opacity: [1, 0.35, 1], scale: [1, 0.84, 1] }}
                  transition={{ duration: 1.25, repeat: Infinity, ease: 'easeInOut' }}
                  className="w-1.5 h-1.5 rounded-full bg-white shrink-0"
                />
                LIVE
              </span>

              <button
                type="button"
                data-testid="btt-stage-settings-btn"
                onClick={() => setStageSettingsOpen((prev) => !prev)}
                aria-expanded={stageSettingsOpen}
                aria-label="Configurações do Battle Arena"
                title="Configurações"
                className={`relative after:content-[''] after:absolute after:-inset-1 w-[clamp(22px,3.1cqh,28px)] h-[clamp(22px,3.1cqh,28px)] rounded-full border backdrop-blur-md flex items-center justify-center cursor-pointer transition-all active:scale-95 touch-manipulation shadow-[inset_0_1px_0_rgba(255,255,255,0.09),0_2px_8px_rgba(0,0,0,0.45)] ${
                  stageSettingsOpen
                    ? 'border-white/35 bg-slate-800/85 text-white'
                    : 'border-white/[0.16] bg-slate-900/60 hover:bg-slate-800/80 text-slate-200'
                }`}
              >
                <Settings strokeWidth={2} className="w-3 h-3" aria-hidden="true" />
              </button>

              <button
                type="button"
                data-testid="btt-stage-fullscreen-btn"
                onClick={() => {
                  unlockBattleAudio();
                  if (isFullscreen) {
                    onExitFullscreen?.();
                  } else {
                    onEnterFullscreen?.();
                  }
                }}
                aria-label={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
                title={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
                className="relative after:content-[''] after:absolute after:-inset-1 w-[clamp(22px,3.1cqh,28px)] h-[clamp(22px,3.1cqh,28px)] rounded-full border border-white/[0.16] bg-slate-900/60 hover:bg-slate-800/80 backdrop-blur-md text-slate-200 flex items-center justify-center cursor-pointer transition-all active:scale-95 touch-manipulation shadow-[inset_0_1px_0_rgba(255,255,255,0.09),0_2px_8px_rgba(0,0,0,0.45)]"
              >
                {isFullscreen ? (
                  <Minimize2 strokeWidth={2} className="w-3 h-3" aria-hidden="true" />
                ) : (
                  <Maximize2 strokeWidth={2} className="w-3 h-3" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                data-testid="btt-stage-close-btn"
                onClick={handleStageBackAction}
                aria-label="Fechar Battle Arena"
                title="Fechar"
                className="relative after:content-[''] after:absolute after:-inset-1 w-[clamp(22px,3.1cqh,28px)] h-[clamp(22px,3.1cqh,28px)] rounded-full border border-white/[0.16] bg-slate-900/60 hover:bg-slate-800/80 backdrop-blur-md text-slate-200 flex items-center justify-center cursor-pointer transition-all active:scale-95 touch-manipulation shadow-[inset_0_1px_0_rgba(255,255,255,0.09),0_2px_8px_rgba(0,0,0,0.45)]"
              >
                <X strokeWidth={2} className="w-3 h-3" aria-hidden="true" />
              </button>
            </div>

            {/* Popover rápido de configurações internas do jogo (Câmera do Jogo + Timer) */}
            {stageSettingsOpen && !captureMode && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setStageSettingsOpen(false)}
                  aria-hidden="true"
                />
                <div
                  role="dialog"
                  aria-label="Controles rápidos do jogo"
                  data-testid="btt-stage-settings-popover"
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setStageSettingsOpen(false);
                  }}
                  className="absolute right-2 top-[calc(100%+4px)] z-50 w-[min(290px,calc(100%-16px))] rounded-xl border border-slate-400/30 bg-[#090F1E]/98 p-3 shadow-[0_16px_40px_rgba(0,0,0,0.92)] backdrop-blur-md space-y-2.5 text-left ui-fade-up"
                >
                  <div className="flex items-center justify-between border-b border-white/10 pb-1.5 gap-2">
                    <span className="font-display text-[11px] font-black uppercase tracking-wider text-amber-300">
                      Controles do Jogo
                    </span>
                    <button
                      type="button"
                      onClick={() => setStageSettingsOpen(false)}
                      aria-label="Fechar menu de configurações"
                      className="w-11 h-11 lg:w-8 lg:h-8 -mr-1.5 -my-1.5 lg:m-0 rounded-lg hover:bg-white/10 flex items-center justify-center text-slate-400 hover:text-white cursor-pointer shrink-0 transition-colors touch-manipulation"
                    >
                      <X className="w-4 h-4 lg:w-3.5 lg:h-3.5" aria-hidden="true" />
                    </button>
                  </div>

                {camera && (
                  <div className="space-y-1.5">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Câmera ({battleCameraPreset.shortSpec})
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        data-testid="btt-popover-camera-toggle"
                        onClick={() => void camera.toggleCamera()}
                        className={`flex-1 min-h-[44px] sm:min-h-[34px] inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs sm:text-[11px] font-extrabold cursor-pointer transition-colors ${
                          camera.enabled
                            ? 'border-rose-400/60 bg-rose-500/20 text-rose-200 hover:bg-rose-500/30'
                            : 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200 hover:bg-cyan-500/30'
                        }`}
                      >
                        {camera.enabled ? (
                          <>
                            <CameraOff className="w-3.5 h-3.5" aria-hidden="true" />
                            Desativar
                          </>
                        ) : (
                          <>
                            <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                            Ativar Câmera
                          </>
                        )}
                      </button>
                      {camera.enabled && (
                        <>
                          <button
                            type="button"
                            onClick={camera.toggleMirror}
                            title="Espelhar câmera"
                            aria-label="Espelhar câmera"
                            className="min-w-[44px] min-h-[44px] sm:min-w-[34px] sm:min-h-[34px] rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-200 cursor-pointer shrink-0"
                          >
                            <FlipHorizontal2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                          </button>
                          {camera.canSwitchCamera && (
                            <button
                              type="button"
                              onClick={() => void camera.switchCamera()}
                              title="Alternar lente"
                              aria-label="Alternar lente"
                              className="min-w-[44px] min-h-[44px] sm:min-w-[34px] sm:min-h-[34px] rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-200 cursor-pointer shrink-0"
                            >
                              <RefreshCw className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                )}

                <div className="space-y-1.5 pt-1.5 border-t border-white/10">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Cronômetro
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        unlockBattleAudio();
                        setTimerPaused((p) => !p);
                      }}
                      className="flex-1 min-h-[44px] sm:min-h-[34px] inline-flex items-center justify-center gap-1 rounded-lg border border-emerald-400/50 bg-emerald-500/15 hover:bg-emerald-500/25 px-2.5 py-1 text-xs sm:text-[11px] font-bold text-emerald-200 cursor-pointer"
                    >
                      {timerPaused ? (
                        <>
                          <Play className="w-3 h-3" aria-hidden="true" />
                          Iniciar
                        </>
                      ) : (
                        <>
                          <Pause className="w-3 h-3" aria-hidden="true" />
                          Pausar
                        </>
                      )}
                    </button>
                    {DURATION_OPTIONS.slice(0, 3).map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => handleDurationChange(opt.value)}
                        className={`min-h-[44px] sm:min-h-[34px] px-2 py-1 rounded-lg text-[11px] sm:text-[10px] font-bold cursor-pointer ${
                          roundDurationSec === opt.value
                            ? 'bg-emerald-500 text-slate-950'
                            : 'bg-white/5 text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {canEditAdminMvps && (
                  <button
                    type="button"
                    onClick={() => {
                      setStageSettingsOpen(false);
                      setAdminMvpError(null);
                      setAdminMvpModalOpen(true);
                    }}
                    className="w-full min-h-[44px] sm:min-h-[34px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-400/45 bg-amber-500/15 hover:bg-amber-500/25 px-2.5 py-1.5 text-xs sm:text-[11px] font-bold text-amber-200 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    Editar Semanal (ADM)
                  </button>
                )}
                </div>
              </>
            )}
          </div>

          {/* 2. ÁREA DA CÂMERA E EMBLEMAS DE DESTAQUE */}
          <StudioFreeElementSlot layout={studioGameLayout} gameId="battle-tiktok" elementId="camera">
            <BattleTikTokCameraEmblemsBand
              weeklyTop={displayedWeeklyTop}
              liveMetrics={testWeeklyTop ? displayedMatchState.liveMetrics : matchState.liveMetrics}
              camera={camera}
              isLive={isLive}
              isConnecting={isConnecting}
              captureMode={captureMode}
              canEditMvps={canEditAdminMvps}
              onOpenAdminMvpEditor={() => {
                setAdminMvpError(null);
                setAdminMvpModalOpen(true);
              }}
              resolveFrame={resolveSummaryFrame}
            />
          </StudioFreeElementSlot>

          {/* 3. ÁREA DE CRONÔMETRO E INTERAÇÕES */}
          <StudioFreeElementSlot layout={studioGameLayout} gameId="battle-tiktok" elementId="timer">
            <BattleTikTokScoreboardBand
              roundNumber={displayedMatchState.roundNumber}
              formattedClock={formattedClock}
              timerTension={timerTension}
              remainingMs={displayedMatchState.remainingMs}
              activeInteractions={displayedInteractions}
              giftFeedback={
                giftFeedback
                  ? {
                      key: giftFeedback.key,
                      tier: giftFeedback.tier,
                      comboCount: giftFeedback.comboCount,
                    }
                  : null
              }
              resolveFrame={resolveSummaryFrame}
            />
          </StudioFreeElementSlot>

          {/* 4–6. ARENAS & PLACAR */}
          {studioGameLayout?.enabled ? (
            <StudioFreeElementSlot layout={studioGameLayout} gameId="battle-tiktok" elementId="scoreboard">
              <div className="w-full h-full grid grid-rows-[42%_32%_26%] min-h-0 overflow-hidden">
                <BattleTikTokArenaPanel
                  kind="coins"
                  arena={displayedMatchState.arenaCoins}
                  leader={coinsLeader}
                  phase={displayedMatchState.phase}
                  scorePopLeft={scorePopPulse.coinsLeft}
                  scorePopRight={scorePopPulse.coinsRight}
                  newLeaderLeftKey={newLeaderKeys.coinsLeft}
                  newLeaderRightKey={newLeaderKeys.coinsRight}
                  challengerEntryLeftKey={challengerEntryKeys.coinsLeft}
                  challengerEntryRightKey={challengerEntryKeys.coinsRight}
                  floatingDeltasLeft={floatingDeltas.coinsLeft}
                  floatingDeltasRight={floatingDeltas.coinsRight}
                  impactState={coinsImpact}
                  clashFlashKey={coinsClashFlashKey}
                  viradaKey={coinsViradaKey}
                  timerTension={timerTension}
                  isCloseRace={coinsCloseRace}
                  giftFeedback={
                    giftFeedback ? { key: giftFeedback.key, tier: giftFeedback.tier } : null
                  }
                  resolveFrame={resolveCoinsContextFrame}
                />
                <BattleTikTokArenaPanel
                  kind="likes"
                  arena={displayedMatchState.arenaLikes}
                  leader={likesLeader}
                  phase={displayedMatchState.phase}
                  scorePopLeft={scorePopPulse.likesLeft}
                  scorePopRight={scorePopPulse.likesRight}
                  newLeaderLeftKey={newLeaderKeys.likesLeft}
                  newLeaderRightKey={newLeaderKeys.likesRight}
                  challengerEntryLeftKey={challengerEntryKeys.likesLeft}
                  challengerEntryRightKey={challengerEntryKeys.likesRight}
                  floatingDeltasLeft={floatingDeltas.likesLeft}
                  floatingDeltasRight={floatingDeltas.likesRight}
                  impactState={likesImpact}
                  clashFlashKey={likesClashFlashKey}
                  viradaKey={likesViradaKey}
                  timerTension={timerTension}
                  isCloseRace={likesCloseRace}
                  resolveFrame={resolveLikesContextFrame}
                />
                <BattleTikTokGrandChampionsRow
                  topCoinsWinner={displayedDailyChampions.grandCoins}
                  roundCoinsChampion={displayedDailyChampions.runnerUpCoins}
                  topLikesWinner={displayedDailyChampions.grandLikes}
                  roundLikesChampion={displayedDailyChampions.runnerUpLikes}
                />
              </div>
            </StudioFreeElementSlot>
          ) : (
            <>
              {/* 4. ARENA MOEDAS — 13% */}
              <BattleTikTokArenaPanel
                kind="coins"
                arena={displayedMatchState.arenaCoins}
                leader={coinsLeader}
                phase={displayedMatchState.phase}
                scorePopLeft={scorePopPulse.coinsLeft}
                scorePopRight={scorePopPulse.coinsRight}
                newLeaderLeftKey={newLeaderKeys.coinsLeft}
                newLeaderRightKey={newLeaderKeys.coinsRight}
                challengerEntryLeftKey={challengerEntryKeys.coinsLeft}
                challengerEntryRightKey={challengerEntryKeys.coinsRight}
                floatingDeltasLeft={floatingDeltas.coinsLeft}
                floatingDeltasRight={floatingDeltas.coinsRight}
                impactState={coinsImpact}
                clashFlashKey={coinsClashFlashKey}
                viradaKey={coinsViradaKey}
                timerTension={timerTension}
                isCloseRace={coinsCloseRace}
                giftFeedback={
                  giftFeedback ? { key: giftFeedback.key, tier: giftFeedback.tier } : null
                }
                resolveFrame={resolveCoinsContextFrame}
              />

              {/* 5. ARENA CURTIDAS — 10% */}
              <BattleTikTokArenaPanel
                kind="likes"
                arena={displayedMatchState.arenaLikes}
                leader={likesLeader}
                phase={displayedMatchState.phase}
                scorePopLeft={scorePopPulse.likesLeft}
                scorePopRight={scorePopPulse.likesRight}
                newLeaderLeftKey={newLeaderKeys.likesLeft}
                newLeaderRightKey={newLeaderKeys.likesRight}
                challengerEntryLeftKey={challengerEntryKeys.likesLeft}
                challengerEntryRightKey={challengerEntryKeys.likesRight}
                floatingDeltasLeft={floatingDeltas.likesLeft}
                floatingDeltasRight={floatingDeltas.likesRight}
                impactState={likesImpact}
                clashFlashKey={likesClashFlashKey}
                viradaKey={likesViradaKey}
                timerTension={timerTension}
                isCloseRace={likesCloseRace}
                resolveFrame={resolveLikesContextFrame}
              />

              {/* 6. TOP DIÁRIO — 12% */}
              <BattleTikTokGrandChampionsRow
                topCoinsWinner={displayedDailyChampions.grandCoins}
                roundCoinsChampion={displayedDailyChampions.runnerUpCoins}
                topLikesWinner={displayedDailyChampions.grandLikes}
                roundLikesChampion={displayedDailyChampions.runnerUpLikes}
              />
            </>
          )}

          {/* 7. RANKINGS TOP 5 */}
          <StudioFreeElementSlot layout={studioGameLayout} gameId="battle-tiktok" elementId="ranking">
            <div
              data-testid="btt-rankings-45"
              data-area-pct="25"
              className="relative z-10 h-full w-full min-h-0 px-1.5 py-0.5 flex flex-col"
            >
              <div className="flex-1 min-h-0 w-full grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-1.5">
                <BattleTikTokTop10Table
                  title="TOP 5 MOEDAS"
                  rows={displayedMatchState.coinsRankings}
                  theme="gold"
                  testId="btt-table-top10-coins"
                  flashingUserKeys={flashingCoinsUsers}
                  rankDeltas={coinsRankDeltas}
                  resolveFrame={resolveCoinsContextFrame}
                  limit={5}
                />
                <BattleTikTokTop10Table
                  title="TOP 5 CURTIDAS"
                  rows={displayedMatchState.likesRankings}
                  theme="crimson"
                  testId="btt-table-top10-likes"
                  flashingUserKeys={flashingLikesUsers}
                  rankDeltas={likesRankDeltas}
                  resolveFrame={resolveLikesContextFrame}
                  limit={5}
                />
              </div>
            </div>
          </StudioFreeElementSlot>

          {/* 8. CARDS DE INTERAÇÕES AO VIVO */}
          {studioGameLayout?.enabled ? (
            <StudioFreeElementSlot layout={studioGameLayout} gameId="battle-tiktok" elementId="gifts">
              <BattleTikTokArea1Row2
                activeInteractions={displayedInteractions}
                resolveFrame={resolveSummaryFrame}
              />
            </StudioFreeElementSlot>
          ) : (
            <BattleTikTokArea1Row2
              activeInteractions={displayedInteractions}
              resolveFrame={resolveSummaryFrame}
            />
          )}

          {/* 9. RODAPÉ FIXO 5% (Faixa 95% – 100% | Logo oficial Level Up Live sempre fixo) */}
          <div
            data-testid="btt-margin-bottom"
            data-area-pct="5"
            data-fixed-zone="footer-5pct"
            style={studioGameLayout?.enabled ? { height: `${FIXED_FOOTER_HEIGHT_PCT}%` } : undefined}
            className={`${
              studioGameLayout?.enabled ? 'absolute inset-x-0 bottom-0' : 'relative h-full'
            } z-30 w-full min-h-0 grid grid-cols-[1fr_auto_1fr] items-center gap-1.5 px-2`}
          >
            <div className="min-w-0 flex items-center justify-start">
              <button
                type="button"
                data-testid="btt-open-weekly-coins-btn"
                onClick={() =>
                  setWeeklyRankingOverlayTab((prev) => (prev === 'coins' ? null : 'coins'))
                }
                title="Ranking Semanal de Moedas (Top 10 acumulado)"
                className={`relative after:content-[''] after:absolute after:-inset-2 h-[clamp(22px,3.2cqh,28px)] max-w-full px-2 rounded-lg border backdrop-blur-md inline-flex items-center justify-center gap-1 btt-font-rajdhani text-[clamp(8.5px,1.15cqh,10.5px)] font-bold uppercase tracking-[0.06em] transition-all cursor-pointer whitespace-nowrap ${
                  weeklyRankingOverlayTab === 'coins'
                    ? 'border-[#FFE27A]/80 bg-gradient-to-r from-[#FFE27A]/26 to-[#C98A1A]/26 text-[#FFF4B8] shadow-[0_0_12px_rgba(250,204,21,0.34)]'
                    : 'border-[#FFE27A]/35 bg-[#0A1020]/82 hover:border-[#FFE27A]/70 hover:bg-[#FFE27A]/12 text-[#FFE27A] shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]'
                }`}
              >
                <Coins strokeWidth={2} className="w-3 h-3 text-[#FFE27A] shrink-0" aria-hidden="true" />
                <span className="truncate">SEM. MOEDAS</span>
              </button>
            </div>

            <span
              data-testid="btt-site-watermark"
              className="inline-flex items-center justify-center gap-1.5 btt-font-rajdhani text-[clamp(11px,1.75cqh,15px)] font-bold tracking-[0.06em] text-slate-200/85 leading-none select-none whitespace-nowrap text-center"
            >
              <img
                src={BRAND_LOGO_SRC}
                alt=""
                aria-hidden="true"
                width={16}
                height={16}
                className="w-4 h-4 rounded-[3px] object-contain shrink-0"
              />
              <span>leveluplive.com.br</span>
            </span>

            <div className="min-w-0 flex items-center justify-end">
              <button
                type="button"
                data-testid="btt-open-weekly-likes-btn"
                onClick={() =>
                  setWeeklyRankingOverlayTab((prev) => (prev === 'likes' ? null : 'likes'))
                }
                title="Ranking Semanal de Curtidas (Top 10 acumulado)"
                className={`relative after:content-[''] after:absolute after:-inset-2 h-[clamp(22px,3.2cqh,28px)] max-w-full px-2 rounded-lg border backdrop-blur-md inline-flex items-center justify-center gap-1 btt-font-rajdhani text-[clamp(8.5px,1.15cqh,10.5px)] font-bold uppercase tracking-[0.06em] transition-all cursor-pointer whitespace-nowrap ${
                  weeklyRankingOverlayTab === 'likes'
                    ? 'border-[#FF2E93]/80 bg-gradient-to-r from-[#FF2E93]/28 to-[#7B2CBF]/28 text-[#FFD6EB] shadow-[0_0_12px_rgba(255,46,147,0.36)]'
                    : 'border-[#FF2E93]/38 bg-[#0A1020]/82 hover:border-[#FF2E93]/75 hover:bg-[#FF2E93]/14 text-[#FF88C4] shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]'
                }`}
              >
                <Heart strokeWidth={2} className="w-3 h-3 text-[#FF2E93] shrink-0" aria-hidden="true" />
                <span className="truncate">SEM. CURTIDAS</span>
              </button>
            </div>
          </div>

          {/* RECOMPENSA VARIÁVEL NÍVEL 3 (PRESENTE RARO/ALTO): glow temporário nas bordas da tela sem deslocar layout */}
          {giftFeedback && giftFeedback.tier === 3 && (
            <div
              key={`tier3-edge-glow-${giftFeedback.key}`}
              data-testid="btt-gift-tier3-stage-glow"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-40 rounded-[inherit] border-2 border-[#FFE27A]/80 shadow-[inset_0_0_36px_rgba(255,226,122,0.55),inset_0_0_72px_rgba(201,138,26,0.34)] btt-gift-tier3-stage-glow"
            />
          )}

          {/* ANIMAÇÃO DE PRESENTES COMO FOGOS DE ARTIFÍCIO */}
          <GiftFireworksOverlay fireworks={activeFireworks} resolveFrame={resolveSummaryFrame} />

          {/* OVERLAY DE RANKING SEMANAL ACUMULADO (TOP 10 MOEDAS / CURTIDAS) SOBREPOSTO À TELA DO JOGO */}
          <BattleTikTokWeeklyRankingOverlay
            openTab={weeklyRankingOverlayTab}
            weeklyTop={displayedWeeklyTop}
            isShowcaseDemo={displayedMatchState.isShowcaseDemo || Boolean(testWeeklyTop)}
            onSwitchTab={(tab) => setWeeklyRankingOverlayTab(tab)}
            onClose={() => setWeeklyRankingOverlayTab(null)}
            resolveFrame={resolveSummaryFrame}
          />

          {/* TELA DE RESUMO DA RODADA + TIMER AUTOMÁTICO 15S + BOTÃO INICIAR PRÓXIMA PARTIDA */}
          {displayedMatchState.phase === 'celebration' && displayedMatchState.roundSummary && (
            <BattleTikTokRoundSummaryModal
              roundSummary={displayedMatchState.roundSummary}
              celebrationRemainingMs={displayedMatchState.celebrationRemainingMs}
              resolveFrame={resolveSummaryFrame}
              onStartNextRound={handleStartNextRound}
            />
          )}
        </div>
      </div>

      {!isFullscreen && (
        <>
          <GameStudioInfoCard
            gameTitle="Batle Tik Tok"
            aspectBadge="9:16 Vertical · Arena"
            objective="Duelo contínuo em rodadas simultâneas de Moedas e Curtidas. O Top 1 enfrenta o Top 2 em duas arenas separadas e acumula vitórias diárias e semanais."
            interactions="Presentes enviados na live alimentam automaticamente a Arena de Moedas com fogos de artifício e placar ao vivo; curtidas disputam a Arena de Curtidas com ultrapassagens em tempo real."
            controlsTip="Defina a duração da rodada nos botões superiores, ative a câmera dividida se desejar e clique em Tela Cheia para transmitir direto do celular ou pelo link 9:16."
            highlights={[
              'Duelo 1v1 Moedas + Curtidas',
              'Top 10 ao vivo + Ranking Semanal',
              'Fogos de artifício em presentes',
            ]}
            testId="btt-info-card"
          />

          <GameTikTokLiveCaptureSection
            gameId="battle-tiktok"
            activeUsername={normalizedBoundHandle || activeUsername}
            accountId={normalizedAccountId}
            status={status}
          />
        </>
      )}

      {/* Modal de Confirmação para Reset Manual do Ranking Diário e MVPs do Jogo */}
      <BattleTikTokResetRankingModal
        open={resetModalOpen}
        submitting={resetSubmitting}
        errorMessage={resetError}
        accountId={normalizedAccountId}
        boundHandle={normalizedBoundHandle}
        onClose={() => {
          if (!resetSubmitting) {
            setResetModalOpen(false);
            setResetError(null);
          }
        }}
        onConfirm={handleConfirmResetRanking}
      />

      {/* Modal Exclusivo do Administrador para Editar os MVPs do Jogo */}
      {canEditAdminMvps && (
        <BattleTikTokAdminMvpModal
          open={adminMvpModalOpen}
          weeklyTop={weeklyTop}
          saving={adminMvpSaving}
          error={adminMvpError}
          onClose={() => {
            if (!adminMvpSaving) {
              setAdminMvpModalOpen(false);
              setAdminMvpError(null);
            }
          }}
          onSave={handleSaveAdminMvp}
        />
      )}
    </section>
  );
}
