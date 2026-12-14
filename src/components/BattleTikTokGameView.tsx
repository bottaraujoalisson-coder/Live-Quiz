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
  RANK_MOVEMENT_TTL_MS,
  type RankMovementEntry,
  detectScoreDelta,
  didArenaChallengerChange,
  getArenaLeader,
  getDeltaImpactTier,
  getTimerTensionTier,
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
  applyDailyStateToMatch,
  clearDailyStateFromStorage,
  clearWeeklyTopFromStorage,
  createEmptyDailyState,
  createEmptyWeeklyTopState,
  createShowcaseWeeklyTopState,
  ensureCurrentWeek,
  extractDailyStateFromMatch,
  getBrazilDayKey,
  hasDailyStateData,
  hasWeeklyTopData,
  loadDailyStateFromStorage,
  loadWeeklyTopFromStorage,
  mergeDailyStates,
  mergeWeeklyTopStates,
  normalizeBoundTikTokHandle,
  normalizeRankingAccountId,
  recordWeeklyRoundVictory,
  saveDailyStateToStorage,
  saveWeeklyTopToStorage,
  syncWeeklyRecordsFromMatch,
} from '../game/battleTikTok/weeklyRecords';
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

  const flushWeeklyTopToServer = useCallback(
    async (
      stateToSync: BattleTikTokWeeklyTopState,
      targetAccountId: string,
      options?: { keepalive?: boolean; dailyState?: BattleTikTokDailyState | null },
    ) => {
      if (!targetAccountId || !authToken) return;
      if (weeklySyncInFlightRef.current && !options?.keepalive) return;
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
          weeklyDirtyRef.current = false;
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
      }
    },
    [authToken],
  );

  const scheduleWeeklyTopSync = useCallback(
    (nextState: BattleTikTokWeeklyTopState, targetAccountId: string, immediate = false) => {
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
  // - Reseta os MVPs da Semana somente às 00:00 de domingo.
  const currentBrazilDayRef = useRef<string>(getBrazilDayKey(Date.now()));
  useEffect(() => {
    const checkDayRollover = () => {
      const nowMs = Date.now();
      const nextDayKey = getBrazilDayKey(nowMs);
      if (nextDayKey !== currentBrazilDayRef.current) {
        currentBrazilDayRef.current = nextDayKey;
        if (normalizedAccountId) {
          clearDailyStateFromStorage(normalizedAccountId);
        }
        setMatchState((prev) => resetDailyBattleTikTokTitles(prev));
        setWeeklyTop((prev) => {
          const nextWeek = ensureCurrentWeek(prev, nowMs);
          if (normalizedAccountId && nextWeek !== prev) {
            saveWeeklyTopToStorage(normalizedAccountId, nextWeek);
          }
          return nextWeek;
        });
      }
    };
    const intervalId = window.setInterval(checkDayRollover, 30_000);
    return () => window.clearInterval(intervalId);
  }, [normalizedAccountId]);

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
    normalizedAccountId,
    matchState.isShowcaseDemo,
    matchState.phase,
    matchState.roundSummary,
    matchState.participants,
    scheduleWeeklyTopSync,
  ]);

  const displayedWeeklyTop = matchState.isShowcaseDemo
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
    };
  }, []);

  useEffect(() => {
    const nowMs = Date.now();
    const currCoinsLeft = {
      userKey: matchState.arenaCoins.fighterLeft.userKey,
      score: matchState.arenaCoins.fighterLeft.score,
    };
    const currCoinsRight = {
      userKey: matchState.arenaCoins.fighterRight.userKey,
      score: matchState.arenaCoins.fighterRight.score,
    };
    const currLikesLeft = {
      userKey: matchState.arenaLikes.fighterLeft.userKey,
      score: matchState.arenaLikes.fighterLeft.score,
    };
    const currLikesRight = {
      userKey: matchState.arenaLikes.fighterRight.userKey,
      score: matchState.arenaLikes.fighterRight.score,
    };
    const currCoinsLeader = getArenaLeader(
      currCoinsLeft.score,
      currCoinsRight.score,
      matchState.arenaCoins.fighterLeft,
      matchState.arenaCoins.fighterRight,
    );
    const currLikesLeader = getArenaLeader(
      currLikesLeft.score,
      currLikesRight.score,
      matchState.arenaLikes.fighterLeft,
      matchState.arenaLikes.fighterRight,
    );

    const currCoinsInClashZone =
      currCoinsLeft.score + currCoinsRight.score > 0 &&
      Math.abs(matchState.arenaCoins.leftPct - matchState.arenaCoins.rightPct) <= 5;
    const currLikesInClashZone =
      currLikesLeft.score + currLikesRight.score > 0 &&
      Math.abs(matchState.arenaLikes.leftPct - matchState.arenaLikes.rightPct) <= 5;

    const top1CoinsRow = matchState.coinsRankings[0];
    const currTop1CoinsUserKey =
      top1CoinsRow && top1CoinsRow.score > 0 && !top1CoinsRow.userKey.startsWith('empty_')
        ? top1CoinsRow.userKey
        : null;
    const top1LikesRow = matchState.likesRankings[0];
    const currTop1LikesUserKey =
      top1LikesRow && top1LikesRow.score > 0 && !top1LikesRow.userKey.startsWith('empty_')
        ? top1LikesRow.userKey
        : null;

    const currBiggestGiftCoins = matchState.liveMetrics.biggestGift?.coins ?? 0;
    const currBiggestComboCount = matchState.liveMetrics.biggestCombo?.comboCount ?? 0;

    const prev = prevSnapshotRef.current;

    const coinsTracked = updateRankMovementTracker(
      prev ? prev.coinsRanks : new Map(),
      prev ? prev.coinsMovements : new Map(),
      matchState.coinsRankings,
      nowMs,
    );
    const likesTracked = updateRankMovementTracker(
      prev ? prev.likesRanks : new Map(),
      prev ? prev.likesMovements : new Map(),
      matchState.likesRankings,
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
  }, [matchState, scheduleCleanup]);

  // Inicia o temporizador automaticamente assim que a Live do TikTok conectar (somente no Studio)
  useEffect(() => {
    if (captureMode || hasMirrorSync) return;
    if (status === 'connected') {
      setTimerPaused(false);
    }
  }, [captureMode, hasMirrorSync, status]);

  // Sincroniza continuamente os rankings do servidor TikTok Live (somente no Studio ou quando sem espelhamento)
  useEffect(() => {
    if (captureMode || hasMirrorSync) return;
    setMatchState((prev) =>
      syncBattleTikTokServerRankings(prev, {
        coinRankings,
        likeRankings,
        isLiveConnected: status === 'connected',
        nowMs: Date.now(),
      }),
    );
  }, [captureMode, hasMirrorSync, coinRankings, likeRankings, status]);

  // Sincroniza as métricas ao vivo (somente no Studio ou quando sem espelhamento)
  useEffect(() => {
    if (captureMode || hasMirrorSync) return;
    setMatchState((prev) =>
      syncBattleTikTokLiveMetrics(prev, {
        stats,
        recentGifts,
        maxLoveCombo,
        isLiveConnected: status === 'connected',
      }),
    );
  }, [captureMode, hasMirrorSync, stats, recentGifts, maxLoveCombo, status]);

  // Temporizador regressivo em tempo real (executa na rodada ativa ou na contagem automática de 15s entre rodadas)
  useEffect(() => {
    const shouldPauseLoop =
      captureMode || hasMirrorSync || (timerPaused && matchState.phase !== 'celebration');
    if (shouldPauseLoop) {
      prevTimerSecRef.current = null;
      return;
    }
    lastTickRef.current = Date.now();
    const interval = window.setInterval(() => {
      const now = Date.now();
      const delta = Math.max(0, now - lastTickRef.current);
      lastTickRef.current = now;
      setMatchState((prev) => stepBattleTikTokTimer(prev, delta, now));
    }, 250);
    return () => window.clearInterval(interval);
  }, [captureMode, hasMirrorSync, timerPaused, matchState.phase]);

  // Tick sonoro sutil nos últimos 10 segundos ativos do cronômetro
  useEffect(() => {
    if (timerPaused || matchState.phase !== 'active') return;
    const sec = Math.ceil(matchState.remainingMs / 1000);
    const prevSec = prevTimerSecRef.current;
    prevTimerSecRef.current = sec;
    if (prevSec !== null && sec < prevSec && sec >= 1 && sec <= 10) {
      playFinalTickSound(soundMutedRef.current, sec);
    }
  }, [matchState.remainingMs, matchState.phase, timerPaused]);

  const [activeInteractions, setActiveInteractions] = useState<
    Partial<Record<BattleTikTokInteractionCategory, BattleTikTokInteractionSlotItem>>
  >({});

  const [activeFireworks, setActiveFireworks] = useState<GiftFireworkInstance[]>([]);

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
      weeklyTop: weeklyTopRef.current,
      showcaseWeeklyCleared: showcaseWeeklyClearedRef.current,
      roundDurationSec: roundDurationSecRef.current,
      timerPaused: timerPausedRef.current,
      activeInteractions: activeInteractionsRef.current,
      activeFireworks: activeFireworksRef.current,
    }),
    deps: [
      matchState,
      weeklyTop,
      showcaseWeeklyCleared,
      roundDurationSec,
      timerPaused,
      activeInteractions,
      activeFireworks,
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
  }, [captureMode, mirrorState]);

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
      const senderName =
        event.user?.nickname?.trim() || event.user?.uniqueId?.trim() || 'Espectador';
      const senderAvatar = event.user?.avatarUrl ?? null;
      const resolvedSenderKey =
        event.user?.uniqueId?.trim().replace(/^@+/, '').toLowerCase() ||
        (event.user?.userId ? `id:${event.user.userId}` : undefined);

      if (event.type === 'gift') {
        const unitDiamonds = Math.max(
          1,
          Number(event.meta?.unitDiamonds ?? event.meta?.diamondCount ?? 1),
        );
        const count = Math.max(
          1,
          Number(event.meta?.deltaCount ?? event.meta?.repeatCount ?? 1),
        );
        const coins = Math.max(
          1,
          Number(event.meta?.deltaDiamonds ?? unitDiamonds * count),
        );
        const comboCount = Math.max(
          1,
          Number(event.meta?.repeatCount ?? event.meta?.groupCount ?? count),
        );
        const giftName = event.meta?.giftName?.trim() || 'Presente';
        const giftImageUrl = event.meta?.giftImageUrl ?? null;
        const senderKey = resolvedSenderKey;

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
  }, [subscribeLiveEvents, pushUserInteraction, triggerGiftFirework]);

  const handleDurationChange = useCallback((nextSec: BattleTikTokRoundDurationSec) => {
    unlockBattleAudio();
    setRoundDurationSec(nextSec);
    setMatchState((prev) => ({
      ...prev,
      roundDurationMs: nextSec * 1000,
      remainingMs: nextSec * 1000,
    }));
  }, []);

  const handleSimulateCoins = useCallback(
    (side: 'left' | 'right', amount: number) => {
      if (!isAdmin) return;
      unlockBattleAudio();
      const fighter =
        side === 'left'
          ? matchState.arenaCoins.fighterLeft
          : matchState.arenaCoins.fighterRight;
      const fallbackId = side === 'left' ? 'jogador_1' : 'jogador_2';
      const fallbackName = side === 'left' ? 'JOGADOR A' : 'JOGADOR B';
      const isPlaceholder = fighter.userKey.startsWith('slot_');
      const interactedKey = isPlaceholder ? fallbackId : fighter.userKey;
      const existingParticipant = matchState.participants[interactedKey];
      const interactedName = isPlaceholder
        ? existingParticipant?.nickname || fallbackName
        : fighter.nickname;
      const interactedAvatar = isPlaceholder
        ? existingParticipant?.avatarUrl ?? null
        : fighter.avatarUrl;

      setMatchState((prev) =>
        processBattleTikTokCoinEvent(prev, {
          uniqueId: interactedKey,
          nickname: interactedName,
          avatarUrl: interactedAvatar,
          coins: amount,
          unitCoins: amount,
          giftName: 'Presente',
          comboCount: 1,
          giftCountDelta: 1,
          targetSide: side,
          nowMs: Date.now(),
        }),
      );
      triggerGiftFirework({
        userKey: interactedKey,
        nickname: interactedName,
        avatarUrl: interactedAvatar,
        giftName: 'Presente',
        giftImageUrl: null,
        coins: amount,
        comboCount: 1,
      });
      pushUserInteraction('gift', {
        userKey: interactedKey,
        nickname: interactedName,
        avatarUrl: interactedAvatar,
        label: `+${formatScorePtBr(amount)} moedas`,
      });
    },
    [isAdmin, matchState.arenaCoins, matchState.participants, pushUserInteraction, triggerGiftFirework],
  );

  const handleSimulateLikes = useCallback(
    (side: 'left' | 'right', amount: number) => {
      if (!isAdmin) return;
      unlockBattleAudio();
      const fighter =
        side === 'left'
          ? matchState.arenaLikes.fighterLeft
          : matchState.arenaLikes.fighterRight;
      const fallbackId = side === 'left' ? 'jogador_3' : 'jogador_4';
      const fallbackName = side === 'left' ? 'JOGADOR C' : 'JOGADOR D';
      const isPlaceholder = fighter.userKey.startsWith('slot_');
      const interactedKey = isPlaceholder ? fallbackId : fighter.userKey;
      const existingParticipant = matchState.participants[interactedKey];
      const interactedName = isPlaceholder
        ? existingParticipant?.nickname || fallbackName
        : fighter.nickname;
      const interactedAvatar = isPlaceholder
        ? existingParticipant?.avatarUrl ?? null
        : fighter.avatarUrl;

      setMatchState((prev) =>
        processBattleTikTokLikeEvent(prev, {
          uniqueId: interactedKey,
          nickname: interactedName,
          avatarUrl: interactedAvatar,
          likes: amount,
          targetSide: side,
          nowMs: Date.now(),
        }),
      );
      pushUserInteraction('like', {
        userKey: interactedKey,
        nickname: interactedName,
        avatarUrl: interactedAvatar,
        label: `+${formatScorePtBr(amount)} curtidas`,
      });
    },
    [isAdmin, matchState.arenaLikes, matchState.participants, pushUserInteraction],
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
    setMatchState((prev) => resolveBattleTikTokRound(prev, Date.now()));
  }, []);

  const handleStartNextRound = useCallback(() => {
    unlockBattleAudio();
    resetReactiveHudStates();
    setMatchState((prev) => startNextBattleTikTokRound(prev));
    setTimerPaused(false);
  }, [resetReactiveHudStates]);

  const handleTriggerDemoInteractions = useCallback(() => {
    if (!isAdmin) return;
    unlockBattleAudio();
    const leftFighter = matchState.arenaCoins.fighterLeft;
    const rightFighter = matchState.arenaCoins.fighterRight;
    const leftKey = leftFighter.userKey.startsWith('slot_') ? 'jogador_1' : leftFighter.userKey;
    const rightKey = rightFighter.userKey.startsWith('slot_') ? 'jogador_2' : rightFighter.userKey;

    pushUserInteraction('like', { nickname: 'pedrinho2444', label: 'Curtiu a live' });
    pushUserInteraction('gift', {
      userKey: leftKey,
      nickname: leftFighter.nickname.startsWith('JOGADOR') ? 'Breno_01' : leftFighter.nickname,
      avatarUrl: leftFighter.avatarUrl,
      label: 'Enviou Presente',
    });
    pushUserInteraction('member', { nickname: 'Carlos_CR', label: 'Entrou na live' });
    pushUserInteraction('follower', { nickname: 'Mari_Live', label: 'Seguiu a live' });
    pushUserInteraction('share', { nickname: 'Pedro_Live', label: 'Compartilhou a live' });

    triggerGiftFirework({
      userKey: leftKey,
      nickname: leftFighter.nickname,
      avatarUrl: leftFighter.avatarUrl,
      giftName: 'Leão',
      coins: 1200,
      comboCount: 1,
    });
    scheduleCleanup(() => {
      triggerGiftFirework({
        userKey: rightKey,
        nickname: rightFighter.nickname,
        avatarUrl: rightFighter.avatarUrl,
        giftName: 'Rosa',
        coins: 30,
        comboCount: 5,
      });
    }, 180);
  }, [isAdmin, matchState.arenaCoins, pushUserInteraction, scheduleCleanup, triggerGiftFirework]);

  const handleLoadShowcaseDemo = useCallback(() => {
    if (!isAdmin) return;
    unlockBattleAudio();
    setShowcaseWeeklyCleared(false);
    const showcase = createShowcaseBattleTikTokState(roundDurationSec);
    setMatchState(showcase);
    pushUserInteraction('like', {
      userKey: showcase.arenaLikes.fighterLeft.userKey,
      nickname: showcase.arenaLikes.fighterLeft.nickname,
      avatarUrl: showcase.arenaLikes.fighterLeft.avatarUrl,
      label: 'Curtiu a live',
    });
    pushUserInteraction('gift', {
      userKey: showcase.arenaCoins.fighterLeft.userKey,
      nickname: showcase.arenaCoins.fighterLeft.nickname,
      avatarUrl: showcase.arenaCoins.fighterLeft.avatarUrl,
      label: 'Enviou Presente',
    });
    pushUserInteraction('member', { nickname: 'Carlos_CR', label: 'Entrou na live' });
    pushUserInteraction('follower', { nickname: 'Mari_Live', label: 'Seguiu a live' });
    pushUserInteraction('share', { nickname: 'Pedro_Live', label: 'Compartilhou a live' });
  }, [isAdmin, roundDurationSec, pushUserInteraction]);

  const handleZeroScores = useCallback(() => {
    unlockBattleAudio();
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
        if (scope === 'daily' || scope === 'both') {
          if (normalizedAccountId) {
            clearDailyStateFromStorage(normalizedAccountId);
          }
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
              ? 'MVPs do Jogo zerados com sucesso.'
              : 'Ranking Diário e MVPs do Jogo zerados com sucesso.';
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
          setAdminMvpError(res.error || 'Não foi possível atualizar os MVPs do Jogo.');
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
        setResetFeedback('MVPs do Jogo atualizados pelo Administrador!');
        if (resetFeedbackTimerRef.current !== null) {
          window.clearTimeout(resetFeedbackTimerRef.current);
        }
        resetFeedbackTimerRef.current = window.setTimeout(() => {
          setResetFeedback(null);
          resetFeedbackTimerRef.current = null;
        }, 5000);
      } catch {
        setAdminMvpError('Falha inesperada ao salvar os MVPs. Tente novamente.');
        setAdminMvpSaving(false);
      }
    },
    [authToken, canEditAdminMvps, normalizedAccountId, onAccountUpdated],
  );

  const isLive = status === 'connected';
  const isConnecting = status === 'connecting' || status === 'reconnecting';
  const formattedClock = formatBattleTikTokClock(matchState.remainingMs);
  const timerTension = getTimerTensionTier(matchState.remainingMs);
  const coinsLeader = getArenaLeader(
    matchState.arenaCoins.fighterLeft.score,
    matchState.arenaCoins.fighterRight.score,
    matchState.arenaCoins.fighterLeft,
    matchState.arenaCoins.fighterRight,
  );
  const likesLeader = getArenaLeader(
    matchState.arenaLikes.fighterLeft.score,
    matchState.arenaLikes.fighterRight.score,
    matchState.arenaLikes.fighterLeft,
    matchState.arenaLikes.fighterRight,
  );

  const displayedDailyChampions = resolveDailyChampionsForDisplay(matchState, displayedWeeklyTop);

  const effectiveFrameState = {
    participants: matchState.participants,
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
      matchState.participants,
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
      matchState.participants,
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
      matchState.participants,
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
                    className={`min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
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
                className="inline-flex items-center gap-1.5 min-h-[36px] h-9 px-3 rounded-xl border border-emerald-400/40 bg-emerald-500/15 hover:bg-emerald-500/25 text-xs font-bold text-emerald-300 cursor-pointer transition-colors whitespace-nowrap"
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
                className="inline-flex items-center gap-1.5 min-h-[36px] h-9 px-3 rounded-xl border border-white/15 bg-white/[0.04] hover:bg-white/[0.09] disabled:opacity-45 disabled:cursor-not-allowed text-xs font-bold text-slate-200 cursor-pointer transition-colors whitespace-nowrap"
              >
                <Zap className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                Encerrar Rodada
              </button>

              <button
                type="button"
                data-testid="btt-zero-scores"
                disabled={!isLive && !isAdmin}
                onClick={handleZeroScores}
                className="inline-flex items-center gap-1.5 min-h-[36px] h-9 px-3 rounded-xl border border-white/15 bg-white/[0.04] hover:bg-white/[0.09] disabled:opacity-45 disabled:cursor-not-allowed text-xs font-bold text-slate-300 cursor-pointer transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Zerar Rodada
              </button>
            </>
          }
          controlsRight={
            <div className="flex items-center gap-2">
              {canEditAdminMvps && (
                <button
                  type="button"
                  data-testid="btt-open-admin-mvp-btn"
                  onClick={() => {
                    setAdminMvpError(null);
                    setAdminMvpModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[36px] h-9 px-3 rounded-xl border border-amber-400/50 bg-amber-500/15 hover:bg-amber-500/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 text-xs font-bold text-amber-200 cursor-pointer transition-colors whitespace-nowrap"
                >
                  <Pencil className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                  Editar MVPs (ADM)
                </button>
              )}
              <button
                type="button"
                data-testid="btt-open-reset-ranking-btn"
                onClick={() => {
                  setResetError(null);
                  setResetModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 min-h-[36px] h-9 px-3 rounded-xl border border-rose-500/40 bg-rose-500/12 hover:bg-rose-500/22 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-400 text-xs font-bold text-rose-200 cursor-pointer transition-colors whitespace-nowrap"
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
                className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg border border-amber-400/40 bg-amber-500/15 hover:bg-amber-500/25 text-xs text-amber-200 font-bold cursor-pointer whitespace-nowrap"
              >
                <Coins className="w-3.5 h-3.5" aria-hidden="true" />
                +250 Jogador A
              </button>
              <button
                type="button"
                data-testid="btt-sim-coins-b"
                onClick={() => handleSimulateCoins('right', 250)}
                className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg border border-amber-400/40 bg-amber-500/15 hover:bg-amber-500/25 text-xs text-amber-200 font-bold cursor-pointer whitespace-nowrap"
              >
                <Coins className="w-3.5 h-3.5" aria-hidden="true" />
                +250 Jogador B
              </button>
              <button
                type="button"
                data-testid="btt-sim-likes-c"
                onClick={() => handleSimulateLikes('left', 500)}
                className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg border border-rose-500/45 bg-rose-500/15 hover:bg-rose-500/25 text-xs text-rose-200 font-bold cursor-pointer whitespace-nowrap"
              >
                <Heart className="w-3.5 h-3.5" aria-hidden="true" />
                +500 Jogador C
              </button>
              <button
                type="button"
                data-testid="btt-sim-likes-d"
                onClick={() => handleSimulateLikes('right', 500)}
                className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg border border-purple-500/45 bg-purple-500/15 hover:bg-purple-500/25 text-xs text-purple-200 font-bold cursor-pointer whitespace-nowrap"
              >
                <Heart className="w-3.5 h-3.5" aria-hidden="true" />
                +500 Jogador D
              </button>
              <button
                type="button"
                data-testid="btt-restore-showcase"
                onClick={handleLoadShowcaseDemo}
                className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] text-xs text-slate-200 font-semibold cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                Carregar Exemplo
              </button>
              <button
                type="button"
                data-testid="btt-demo-interactions-btn"
                onClick={handleTriggerDemoInteractions}
                className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg border border-purple-400/45 bg-purple-500/15 hover:bg-purple-500/25 text-xs text-purple-200 font-bold cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                Testar Interações
              </button>
            </>
          }
        />
      )}

      {!isFullscreen && resetFeedback && (
        <div
          role="status"
          aria-live="polite"
          data-testid="btt-reset-feedback"
          className="rounded-xl border border-emerald-400/35 bg-emerald-500/12 px-4 py-2.5 text-xs font-bold text-emerald-200 flex items-center justify-between gap-3"
        >
          <span>{resetFeedback}</span>
          <button
            type="button"
            onClick={() => setResetFeedback(null)}
            className="text-emerald-300/80 hover:text-white text-xs font-bold cursor-pointer"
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
              ? 'fixed inset-0 z-50 bg-[#060913] flex items-center justify-center overflow-hidden'
              : 'w-full flex justify-center'
        }
      >
        <div
          data-testid="btt-broadcast-stage"
          style={{ gridTemplateRows: getBattleArenaGridTemplateRows() }}
          className={
            captureMode
              ? 'relative w-full h-full [container-type:size] btt-stage-obsidian text-white grid overflow-hidden select-none'
              : isFullscreen
                ? 'relative h-[100dvh] w-auto aspect-[9/16] max-w-full [container-type:size] btt-stage-obsidian text-white grid overflow-hidden select-none shadow-[0_0_60px_rgba(0,0,0,0.95)]'
                : 'relative w-full max-w-[430px] aspect-[9/16] max-h-[860px] [container-type:size] rounded-2xl border border-white/[0.12] btt-stage-obsidian text-white grid overflow-hidden select-none shadow-[0_24px_64px_rgba(0,0,0,0.88)]'
          }
        >
          {/* Iluminação ambiental sutil e textura técnica muito discreta */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 btt-cyber-grid opacity-[0.09]" />

          {/* LivePix Floating Widget Overlay */}
          {livepixSettings && (
            <LivePixWidgetOverlay settings={livepixSettings} reloadNonce={livepixReloadNonce} />
          )}

          {/* 1. ÁREA DE CONTROLES SUPERIORES — 5% (Faixa 0% – 5%) */}
          <div
            data-testid="btt-margin-top"
            data-area-pct="5"
            className="relative z-30 h-full w-full min-h-0 px-2 flex items-center justify-between"
          >
            {/* Controles à esquerda: < VOLTAR e botão circular de Áudio/Som com acabamento metálico dourado fosco */}
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                type="button"
                data-testid={isFullscreen ? 'btt-exit-fullscreen-btn' : 'btt-stage-back-btn'}
                onClick={handleStageBackAction}
                aria-label="Voltar"
                className="h-[clamp(22px,3.1cqh,28px)] px-2.5 rounded-full border border-[#D4AF37]/65 bg-gradient-to-b from-[#2A2212]/90 via-[#17130C]/92 to-[#0C0B0E]/95 backdrop-blur-md hover:brightness-110 text-[#F8E7B4] inline-flex items-center gap-1 text-[clamp(8.5px,1.15cqh,10.5px)] btt-font-rajdhani font-bold uppercase tracking-[0.08em] shadow-[inset_0_1px_0_rgba(254,240,138,0.22),0_2px_10px_rgba(0,0,0,0.55)] cursor-pointer transition-all"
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
                className={`w-[clamp(22px,3.1cqh,28px)] h-[clamp(22px,3.1cqh,28px)] rounded-full border backdrop-blur-md flex items-center justify-center cursor-pointer transition-all ${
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
            <div className="flex items-center gap-1.5 shrink-0">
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
                className={`w-[clamp(22px,3.1cqh,28px)] h-[clamp(22px,3.1cqh,28px)] rounded-full border backdrop-blur-md flex items-center justify-center cursor-pointer transition-colors shadow-[inset_0_1px_0_rgba(255,255,255,0.09),0_2px_8px_rgba(0,0,0,0.45)] ${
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
                className="w-[clamp(22px,3.1cqh,28px)] h-[clamp(22px,3.1cqh,28px)] rounded-full border border-white/[0.16] bg-slate-900/60 hover:bg-slate-800/80 backdrop-blur-md text-slate-200 flex items-center justify-center cursor-pointer transition-colors shadow-[inset_0_1px_0_rgba(255,255,255,0.09),0_2px_8px_rgba(0,0,0,0.45)]"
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
                className="w-[clamp(22px,3.1cqh,28px)] h-[clamp(22px,3.1cqh,28px)] rounded-full border border-white/[0.16] bg-slate-900/60 hover:bg-slate-800/80 backdrop-blur-md text-slate-200 flex items-center justify-center cursor-pointer transition-colors shadow-[inset_0_1px_0_rgba(255,255,255,0.09),0_2px_8px_rgba(0,0,0,0.45)]"
              >
                <X strokeWidth={2} className="w-3 h-3" aria-hidden="true" />
              </button>
            </div>

            {/* Popover rápido de configurações internas do jogo (Câmera do Jogo + Timer) */}
            {stageSettingsOpen && !captureMode && (
              <div
                data-testid="btt-stage-settings-popover"
                className="absolute right-2 top-[calc(100%+4px)] z-50 w-56 rounded-xl border border-slate-400/30 bg-[#090F1E]/98 p-2.5 shadow-[0_16px_40px_rgba(0,0,0,0.92)] backdrop-blur-md space-y-2 text-left"
              >
                <div className="flex items-center justify-between border-b border-white/10 pb-1.5">
                  <span className="font-display text-[10px] font-black uppercase tracking-wider text-amber-300">
                    Controles do Jogo
                  </span>
                  <button
                    type="button"
                    onClick={() => setStageSettingsOpen(false)}
                    aria-label="Fechar menu de configurações"
                    className="w-5 h-5 rounded-md hover:bg-white/10 flex items-center justify-center text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                  </button>
                </div>

                {camera && (
                  <div className="space-y-1.5">
                    <span className="block text-[9px] font-bold uppercase tracking-wider text-slate-400">
                      Câmera ({battleCameraPreset.shortSpec})
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        data-testid="btt-popover-camera-toggle"
                        onClick={() => void camera.toggleCamera()}
                        className={`flex-1 inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[10px] font-extrabold cursor-pointer transition-colors ${
                          camera.enabled
                            ? 'border-rose-400/60 bg-rose-500/20 text-rose-200 hover:bg-rose-500/30'
                            : 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200 hover:bg-cyan-500/30'
                        }`}
                      >
                        {camera.enabled ? (
                          <>
                            <CameraOff className="w-3 h-3" aria-hidden="true" />
                            Desativar
                          </>
                        ) : (
                          <>
                            <Camera className="w-3 h-3" aria-hidden="true" />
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
                            className="w-7 h-7 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-200 cursor-pointer"
                          >
                            <FlipHorizontal2 className="w-3 h-3" aria-hidden="true" />
                          </button>
                          {camera.canSwitchCamera && (
                            <button
                              type="button"
                              onClick={() => void camera.switchCamera()}
                              title="Alternar lente"
                              aria-label="Alternar lente"
                              className="w-7 h-7 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-200 cursor-pointer"
                            >
                              <RefreshCw className="w-3 h-3" aria-hidden="true" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                )}

                <div className="space-y-1.5 pt-1 border-t border-white/10">
                  <span className="block text-[9px] font-bold uppercase tracking-wider text-slate-400">
                    Cronômetro
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        unlockBattleAudio();
                        setTimerPaused((p) => !p);
                      }}
                      className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-emerald-400/50 bg-emerald-500/15 hover:bg-emerald-500/25 px-2 py-1 text-[10px] font-bold text-emerald-200 cursor-pointer"
                    >
                      {timerPaused ? (
                        <>
                          <Play className="w-2.5 h-2.5" aria-hidden="true" />
                          Iniciar
                        </>
                      ) : (
                        <>
                          <Pause className="w-2.5 h-2.5" aria-hidden="true" />
                          Pausar
                        </>
                      )}
                    </button>
                    {DURATION_OPTIONS.slice(0, 3).map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => handleDurationChange(opt.value)}
                        className={`px-1.5 py-1 rounded-md text-[9.5px] font-bold cursor-pointer ${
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
                    className="w-full inline-flex items-center justify-center gap-1 rounded-lg border border-amber-400/45 bg-amber-500/15 hover:bg-amber-500/25 px-2 py-1 text-[10px] font-bold text-amber-200 cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" aria-hidden="true" />
                    Editar MVPs (ADM)
                  </button>
                )}
              </div>
            )}
          </div>

          {/* 2. ÁREA DA CÂMERA E EMBLEMAS DE DESTAQUE — 20% (Faixa 5% – 25%) */}
          <BattleTikTokCameraEmblemsBand
            weeklyTop={displayedWeeklyTop}
            liveMetrics={matchState.liveMetrics}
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

          {/* 3. ÁREA DE PLACAR, CRONÔMETRO E INTERAÇÕES DE DESTAQUE — 5% (Faixa 25% – 30%) */}
          <BattleTikTokScoreboardBand
            roundNumber={matchState.roundNumber}
            formattedClock={formattedClock}
            timerTension={timerTension}
            remainingMs={matchState.remainingMs}
            activeInteractions={activeInteractions}
            resolveFrame={resolveSummaryFrame}
          />

          {/* 4. ARENA MOEDAS — 13% (Faixa 30% – 43% | Sublinha 4.1: 3% | Sublinha 4.2: 10%) */}
          <BattleTikTokArenaPanel
            kind="coins"
            arena={matchState.arenaCoins}
            leader={coinsLeader}
            phase={matchState.phase}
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
            resolveFrame={resolveCoinsContextFrame}
          />

          {/* 5. ARENA CURTIDAS — 10% (Faixa 43% – 53% | Sublinha 5.1: 2% | Sublinha 5.2: 8%) */}
          <BattleTikTokArenaPanel
            kind="likes"
            arena={matchState.arenaLikes}
            leader={likesLeader}
            phase={matchState.phase}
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
            resolveFrame={resolveLikesContextFrame}
          />

          {/* 6. TOP DIÁRIO (FUNDO TRANSPARENTE) — 12% (Faixa 53% – 65% | Sublinha 6.1: 2% | Sublinha 6.2: 10%) */}
          <BattleTikTokGrandChampionsRow
            topCoinsWinner={displayedDailyChampions.grandCoins}
            roundCoinsChampion={displayedDailyChampions.runnerUpCoins}
            topLikesWinner={displayedDailyChampions.grandLikes}
            roundLikesChampion={displayedDailyChampions.runnerUpLikes}
          />

          {/* 7. RANKINGS TOP 5 — 25% (Faixa 65% – 90% | 2 colunas de 50% | 5 linhas internas de 20% cada) */}
          <div
            data-testid="btt-rankings-45"
            data-area-pct="25"
            className="relative z-10 h-full w-full min-h-0 px-1.5 py-0.5 flex flex-col"
          >
            <div className="flex-1 min-h-0 w-full grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-1.5">
              <BattleTikTokTop10Table
                title="TOP 5 MOEDAS"
                rows={matchState.coinsRankings}
                theme="gold"
                testId="btt-table-top10-coins"
                flashingUserKeys={flashingCoinsUsers}
                rankDeltas={coinsRankDeltas}
                resolveFrame={resolveCoinsContextFrame}
                limit={5}
              />
              <BattleTikTokTop10Table
                title="TOP 5 CURTIDAS"
                rows={matchState.likesRankings}
                theme="crimson"
                testId="btt-table-top10-likes"
                flashingUserKeys={flashingLikesUsers}
                rankDeltas={likesRankDeltas}
                resolveFrame={resolveLikesContextFrame}
                limit={5}
              />
            </div>
          </div>

          {/* 8. CARDS DE INTERAÇÕES AO VIVO — 5% (Faixa 90% – 95% | 3 colunas iguais de 33,33%) */}
          <BattleTikTokArea1Row2
            activeInteractions={activeInteractions}
            resolveFrame={resolveSummaryFrame}
          />

          {/* 9. RODAPÉ — 5% (Faixa 95% – 100% | leveluplive.com.br em branco-prateado suave a 80%) */}
          <div
            data-testid="btt-margin-bottom"
            data-area-pct="5"
            className="relative z-10 h-full w-full min-h-0 flex items-center justify-center px-2"
          >
            <span
              data-testid="btt-site-watermark"
              className="btt-font-rajdhani text-[clamp(13px,2cqh,18px)] font-bold tracking-[0.06em] text-slate-200/80 leading-none select-none"
            >
              leveluplive.com.br
            </span>
          </div>

          {/* ANIMAÇÃO DE PRESENTES COMO FOGOS DE ARTIFÍCIO */}
          <GiftFireworksOverlay fireworks={activeFireworks} resolveFrame={resolveSummaryFrame} />

          {/* TELA DE RESUMO DA RODADA + TIMER AUTOMÁTICO 15S + BOTÃO INICIAR PRÓXIMA PARTIDA */}
          {matchState.phase === 'celebration' && matchState.roundSummary && (
            <BattleTikTokRoundSummaryModal
              roundSummary={matchState.roundSummary}
              celebrationRemainingMs={matchState.celebrationRemainingMs}
              resolveFrame={resolveSummaryFrame}
              onStartNextRound={handleStartNextRound}
            />
          )}
        </div>
      </div>

      {!isFullscreen && (
        <GameTikTokLiveCaptureSection
          gameId="battle-tiktok"
          activeUsername={normalizedBoundHandle || activeUsername}
          accountId={normalizedAccountId}
          status={status}
        />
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
