import crypto from 'node:crypto';
import {
  ControlAction,
  ControlEvent,
  RouteConfig,
  SignConfig,
  TikTokLiveConnection,
  WebcastEvent,
} from 'tiktok-live-connector';
import type {
  AvailableGiftItem,
  CheckStatusResult,
  CoinRankingEntry,
  ConnectorDiagnosticError,
  HighestLoveComboRecord,
  LikeRankingEntry,
  LiveEventCategory,
  LiveEventItem,
  LiveEventUser,
  LiveQuizState,
  QuizQuestion,
  QuizScorerEntry,
  QuizTtsMode,
  RecentFollowerRecord,
  RecentGiftRecord,
  RecentMemberRecord,
  RoomMetadata,
  ServerWsMessage,
  SessionSnapshot,
  SessionStats,
  ShareRankingEntry,
  TopGifter,
} from '../types/tiktok.ts';
import {
  DEFAULT_QUIZ_QUESTIONS,
  QUIZ_BATTERY_SIZE,
  QUIZ_INTERMISSION_SEC,
  QUIZ_OPTION_LETTERS,
  QUIZ_ROUND_DURATION_SEC,
  buildQuestionSpeechText,
  buildRankingShoutoutSpeech,
  buildVillainReaction,
  checkQuizStartEligibility,
  computeRevealHoldDurationMs,
  createInitialQuizState,
  evaluateAutoQuizTransition,
  evaluateBatteryOutcome,
  evaluateQuizRoundOutcome,
  parseChatVoteLetter,
  pickNextBatteryQuestion,
  pickRandomGiftOrder,
  sanitizeQuizQuestionPayload,
  shuffleQuestionOptions,
  updateQuizScorerRankings,
  type RoundCorrectVoter,
} from '../utils/quizHelpers.ts';
import {
  DEFAULT_TIKTOK_USERNAME,
  MAX_STORED_EVENTS,
  classifyConnectorError,
  createInitialStats,
  evaluateHighestLoveComboRecord,
  getCurrentDailyDateKey,
  isSafeImageUrl,
  isSafeTikTokRedirectUrl,
  normalizeUserKey,
  parseTikTokApiLiveResponse,
  parseTikTokLiveHtmlSnapshot,
  prependBoundedEvent,
  sanitizeUsername,
  shouldResetDailyRankings,
  toSerializableJson,
  updateCoinRankingFromGift,
  updateLikeRanking,
  updateShareRanking,
  type ParsedTikTokApiLiveResult,
  type ParsedTikTokWebLiveSnapshot,
} from '../utils/tiktokHelpers.ts';
import {
  OFFICIAL_TIKTOK_GIFTS_FALLBACK,
  classifyGiftFetchError,
  normalizeAvailableGiftsResponse,
  type GiftCatalogApiResponse,
  type NormalizedTikTokGift,
} from '../utils/giftCatalogHelpers.ts';
import {
  resolveGiftComboDelta,
  type GiftComboTrackerState,
} from '../game/spiralTowerEngine.ts';
import { prewarmFreeMaleSpeechMp3 } from './freeMaleTts.ts';
import { globalBandwidthMetrics } from './observability.ts';

const IS_TEST_ENV =
  Boolean(process.env.NODE_TEST_CONTEXT) ||
  process.execArgv.includes('--test') ||
  process.argv.includes('--test') ||
  process.argv.some((arg) => /\.test\.[cm]?[jt]sx?$/i.test(arg)) ||
  process.env.NODE_ENV === 'test';

const VOLATILE_REALTIME_EVENT_BUFFER = 200;
const SHARED_GIFT_CATALOG_TTL_MS = 6 * 60 * 60 * 1000;
const LIKE_RANKING_COALESCE_MS = 1_000;

interface SharedGiftCatalogEntry {
  gifts: NormalizedTikTokGift[];
  fetchedAt: number;
  username: string;
  roomId: string | null;
}

const sharedGiftCatalogByUser = new Map<string, SharedGiftCatalogEntry>();
let latestSharedGiftCatalog: SharedGiftCatalogEntry | null = null;

interface PersistedDailyRankingProfile {
  dailyDateKey: string;
  accountId?: string | null;
  username: string;
  likeRankings: LikeRankingEntry[];
  shareRankings: ShareRankingEntry[];
  coinRankings: CoinRankingEntry[];
  scorerRankings: QuizScorerEntry[];
  maxLoveCombo: HighestLoveComboRecord | null;
  heroesBatteriesWon: number;
  villainBatteriesWon: number;
  heroesTotalRounds: number;
  villainTotalRounds: number;
  stats: Pick<
    SessionStats,
    'likeCount' | 'totalLikeCount' | 'giftCount' | 'diamondCount' | 'followCount' | 'shareCount'
  >;
}

type Broadcaster = (msg: ServerWsMessage) => void;

function pickAvatarUrl(user: Record<string, unknown> | undefined | null): string | null {
  if (!user || typeof user !== 'object') return null;
  const profilePicture = user.profilePicture as { url?: unknown } | undefined;
  const avatarThumbCamel = user.avatarThumb as { urlList?: unknown } | string | undefined;
  const avatarMediumCamel = user.avatarMedium as { urlList?: unknown } | string | undefined;
  const avatarLargerCamel = user.avatarLarger as string | undefined;
  const avatarThumbSnake = user.avatar_thumb as { url_list?: unknown } | undefined;
  const avatarMediumSnake = user.avatar_medium as { url_list?: unknown } | undefined;

  const candidates: unknown[] = [
    typeof avatarMediumCamel === 'string' ? avatarMediumCamel : undefined,
    typeof avatarThumbCamel === 'string' ? avatarThumbCamel : undefined,
    typeof avatarLargerCamel === 'string' ? avatarLargerCamel : undefined,
    typeof avatarThumbCamel === 'object' && Array.isArray(avatarThumbCamel?.urlList)
      ? avatarThumbCamel.urlList[0]
      : undefined,
    typeof avatarMediumCamel === 'object' && Array.isArray(avatarMediumCamel?.urlList)
      ? avatarMediumCamel.urlList[0]
      : undefined,
    Array.isArray(profilePicture?.url) ? profilePicture.url[0] : undefined,
    Array.isArray(avatarThumbSnake?.url_list) ? avatarThumbSnake.url_list[0] : undefined,
    Array.isArray(avatarMediumSnake?.url_list) ? avatarMediumSnake.url_list[0] : undefined,
    user.profilePictureUrl,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === 'string') {
      const safe = isSafeImageUrl(candidate);
      if (safe) return safe;
    }
  }
  return null;
}

function extractValidUserId(rawUser: Record<string, unknown>): string | undefined {
  const candidates = [rawUser.id, rawUser.idStr, rawUser.userId];
  for (const candidate of candidates) {
    if (candidate === undefined || candidate === null) continue;
    const cleaned = String(candidate).trim();
    if (cleaned && cleaned !== '0' && !/^0+$/.test(cleaned)) {
      return cleaned;
    }
  }
  return undefined;
}

function extractUser(rawUser: unknown): LiveEventUser | undefined {
  if (!rawUser || typeof rawUser !== 'object') return undefined;
  const u = rawUser as Record<string, unknown>;
  const rawUniqueId =
    typeof u.displayId === 'string' && u.displayId.trim()
      ? u.displayId.trim()
      : typeof u.uniqueId === 'string' && u.uniqueId.trim()
        ? u.uniqueId.trim()
        : '';
  const rawNickname =
    typeof u.nickname === 'string' && u.nickname.trim() ? u.nickname.trim() : '';
  const userId = extractValidUserId(u);

  if (!rawUniqueId && !rawNickname && !userId) return undefined;

  const uniqueId = rawUniqueId || (userId ? `user_${userId}` : rawNickname);
  const nickname = rawNickname || rawUniqueId || 'Espectador';

  const userAttr = u.userAttr as { isAdmin?: boolean } | undefined;
  const subscribeInfo = u.subscribeInfo as { isSubscribed?: boolean } | undefined;
  return {
    uniqueId,
    nickname,
    userId,
    avatarUrl: pickAvatarUrl(u),
    isModerator: Boolean(userAttr?.isAdmin),
    isSubscriber: Boolean(subscribeInfo?.isSubscribed || u.isSubscriber),
  };
}

function parseApiLiveRoomMetadata(
  fallbackRoomId: string,
  apiLiveResp: unknown,
  availableGiftsRaw?: unknown,
): RoomMetadata {
  const root = (
    apiLiveResp && typeof apiLiveResp === 'object' ? apiLiveResp : {}
  ) as Record<string, unknown>;
  const data = (
    root.data && typeof root.data === 'object' ? root.data : root
  ) as Record<string, unknown>;

  const user = (data.user && typeof data.user === 'object' ? data.user : null) as
    | Record<string, unknown>
    | null;
  const stats = (data.stats && typeof data.stats === 'object' ? data.stats : null) as
    | Record<string, unknown>
    | null;
  const liveRoom = (
    data.liveRoom && typeof data.liveRoom === 'object' ? data.liveRoom : null
  ) as Record<string, unknown> | null;
  const liveRoomStats = (
    liveRoom?.liveRoomStats && typeof liveRoom.liveRoomStats === 'object'
      ? liveRoom.liveRoomStats
      : null
  ) as Record<string, unknown> | null;

  const availableGifts: AvailableGiftItem[] = normalizeAvailableGiftsResponse(
    availableGiftsRaw,
  ).map((g) => ({
    id: g.id,
    name: g.name,
    diamondCount: g.diamond_count,
    imageUrl: g.imageUrl,
  }));

  const roomId =
    fallbackRoomId ||
    (typeof user?.roomId === 'string' ? user.roomId : '') ||
    (typeof data.id_str === 'string' ? data.id_str : '');

  return {
    roomId,
    title: typeof liveRoom?.title === 'string' ? liveRoom.title : '',
    status:
      typeof liveRoom?.status === 'number'
        ? liveRoom.status
        : typeof user?.status === 'number'
          ? user.status
          : null,
    createTime: typeof liveRoom?.startTime === 'number' ? liveRoom.startTime : null,
    viewerCount:
      typeof liveRoomStats?.userCount === 'number' ? liveRoomStats.userCount : null,
    totalUserCount:
      typeof liveRoomStats?.enterCount === 'number' ? liveRoomStats.enterCount : null,
    likeCount: null,
    hlsUrl: null,
    flvUrl: null,
    owner: user
      ? {
          uniqueId: String(user.uniqueId ?? ''),
          nickname: String(user.nickname ?? user.uniqueId ?? ''),
          bio: String(user.signature ?? ''),
          avatarUrl: pickAvatarUrl(user),
          followerCount: typeof stats?.followerCount === 'number' ? stats.followerCount : null,
          followingCount:
            typeof stats?.followingCount === 'number' ? stats.followingCount : null,
        }
      : null,
    availableGifts,
  };
}

export class TikTokLiveManager {
  private connection: TikTokLiveConnection | null = null;
  private epoch = 0;
  private lastSystemErrorKey = '';
  private lastSystemErrorAt = 0;
  private broadcast: Broadcaster;
  private statusListeners = new Set<
    (payload: Pick<SessionSnapshot, 'status' | 'username' | 'roomId' | 'connectedAt' | 'lastError'>) => void
  >();

  private roundTimer: ReturnType<typeof setTimeout> | null = null;
  private phaseTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private roomHealthSyncTimer: ReturnType<typeof setInterval> | null = null;
  private lastFrameAt = 0;
  private reconnectAttempts = 0;
  private manualDisconnect = false;
  private manualQuizPause = false;
  private adminBypassQuizGate = false;
  private pausedQuizResumeState: {
    phase: 'question' | 'reveal' | 'intermission';
    remainingMs: number;
    roundId: number;
    announcementId?: number;
  } | null = null;
  private lastScoredRoundId = -1;
  private lastScoredBatteryNumber = 0;
  private announcementSeq = 0;
  private questionPool: QuizQuestion[] = [...DEFAULT_QUIZ_QUESTIONS];
  private preparedNextQuestion: QuizQuestion | null = null;
  private usedQuestionIdsInSession = new Set<string>();
  private roundVoterKeys = new Set<string>();
  private roundVoters: [
    Map<string, RoundCorrectVoter>,
    Map<string, RoundCorrectVoter>,
    Map<string, RoundCorrectVoter>,
  ] = [new Map(), new Map(), new Map()];
  private giftCatalogCache: {
    gifts: NormalizedTikTokGift[];
    fetchedAt: number;
    username: string;
    roomId: string | null;
  } | null = null;
  private readonly giftCatalogCacheTtlMs = SHARED_GIFT_CATALOG_TTL_MS;
  private consecutiveEmptyDegradedPolls = 0;
  private giftComboTracker: GiftComboTrackerState = {};
  private comboGiftRecordId = new Map<string, string>();
  private ownerAccountId: string | null = null;
  private dailyProfiles = new Map<string, PersistedDailyRankingProfile>();
  private healthProbeInFlight = false;
  private incrementalPollInFlight = false;
  private lastIncrementalPollAt = 0;
  private lastSignedIncrementalPollAt = 0;
  private lastDegradedUpgradeAttemptAt = 0;
  private lastLikeRankingBroadcastAt = 0;
  private likeRankingFlushTimer: ReturnType<typeof setTimeout> | null = null;
  private eulerRateLimitedUntil = 0;
  private consecutiveOfflineHealthProbes = 0;
  private lastConfirmedOnlineAt = 0;

  private state: SessionSnapshot = {
    status: 'idle',
    username: DEFAULT_TIKTOK_USERNAME,
    roomId: null,
    connectedAt: null,
    dailyDateKey: getCurrentDailyDateKey(),
    options: {
      processInitialData: true,
      enableExtendedGiftInfo: false,
    },
    roomMetadata: null,
    stats: createInitialStats(),
    topGifters: [],
    likeRankings: [],
    shareRankings: [],
    coinRankings: [],
    maxLoveCombo: null,
    recentGifts: [],
    recentFollowers: [],
    recentMembers: [],
    quiz: createInitialQuizState(),
    events: [],
    lastError: null,
  };

  constructor(broadcast: Broadcaster, ownerAccountId: string | null = null) {
    this.broadcast = broadcast;
    this.ownerAccountId = ownerAccountId?.trim() || null;
    this.restoreDailyProfile(this.state.username);
    // Quiz auto-starts immediately once a TikTok Live connects with >= 1 viewer,
    // auto-pauses when viewers reach 0, and auto-resumes when >= 1 viewer enters.
  }

  setOwnerAccountId(accountId: string | null): void {
    const clean = accountId?.trim() || null;
    if (this.ownerAccountId === clean) return;
    const prevOwner = this.ownerAccountId;
    const prevKey = this.getDailyProfileKey(this.state.username);
    this.ownerAccountId = clean;
    // Only migrate an unassigned (anonymous) profile into the first assigned accountId;
    // never copy one account's daily rankings into a different accountId.
    if (!prevOwner && clean) {
      const nextKey = this.getDailyProfileKey(this.state.username);
      const existing = this.dailyProfiles.get(prevKey);
      if (existing && !this.dailyProfiles.has(nextKey)) {
        this.dailyProfiles.set(nextKey, { ...existing, accountId: clean });
        if (prevKey !== nextKey) {
          this.dailyProfiles.delete(prevKey);
        }
      }
    }
  }

  getOwnerAccountId(): string | null {
    return this.ownerAccountId;
  }

  private getDailyProfileKey(username?: string): string {
    if (this.ownerAccountId) {
      return `account:${this.ownerAccountId}`;
    }
    return (username || this.state.username || DEFAULT_TIKTOK_USERNAME).toLowerCase();
  }

  private persistCurrentDailyProfile(nowMs = Date.now()): void {
    const todayKey = getCurrentDailyDateKey(nowMs);
    this.state.dailyDateKey = todayKey;
    const profileKey = this.getDailyProfileKey(this.state.username);
    const profile: PersistedDailyRankingProfile = {
      dailyDateKey: todayKey,
      accountId: this.ownerAccountId,
      username: this.state.username || DEFAULT_TIKTOK_USERNAME,
      likeRankings: this.state.likeRankings.map((item) => ({ ...item })),
      shareRankings: (this.state.shareRankings ?? []).map((item) => ({ ...item })),
      coinRankings: this.state.coinRankings.map((item) => ({ ...item })),
      scorerRankings: this.state.quiz.scorerRankings.map((item) => ({ ...item })),
      maxLoveCombo: this.state.maxLoveCombo ? { ...this.state.maxLoveCombo } : null,
      heroesBatteriesWon: this.state.quiz.heroesBatteriesWon,
      villainBatteriesWon: this.state.quiz.villainBatteriesWon,
      heroesTotalRounds: this.state.quiz.heroesTotalRounds,
      villainTotalRounds: this.state.quiz.villainTotalRounds,
      stats: {
        likeCount: this.state.stats.likeCount,
        totalLikeCount: this.state.stats.totalLikeCount,
        giftCount: this.state.stats.giftCount,
        diamondCount: this.state.stats.diamondCount,
        followCount: this.state.stats.followCount,
        shareCount: this.state.stats.shareCount,
      },
    };
    this.dailyProfiles.set(profileKey, profile);
  }

  private restoreDailyProfile(username: string, nowMs = Date.now()): void {
    const todayKey = getCurrentDailyDateKey(nowMs);
    this.state.dailyDateKey = todayKey;
    const profileKey = this.getDailyProfileKey(username);
    const saved = this.dailyProfiles.get(profileKey);
    if (saved && saved.dailyDateKey === todayKey) {
      this.state.likeRankings = saved.likeRankings.map((item) => ({ ...item }));
      this.state.shareRankings = (saved.shareRankings ?? []).map((item) => ({ ...item }));
      this.state.coinRankings = saved.coinRankings.map((item) => ({ ...item }));
      this.state.maxLoveCombo = saved.maxLoveCombo ? { ...saved.maxLoveCombo } : null;
      this.state.quiz.scorerRankings = saved.scorerRankings.map((item) => ({ ...item }));
      this.state.quiz.heroesBatteriesWon = saved.heroesBatteriesWon;
      this.state.quiz.villainBatteriesWon = saved.villainBatteriesWon;
      this.state.quiz.heroesTotalRounds = saved.heroesTotalRounds;
      this.state.quiz.villainTotalRounds = saved.villainTotalRounds;
      this.state.stats = {
        ...this.state.stats,
        likeCount: saved.stats.likeCount,
        totalLikeCount: saved.stats.totalLikeCount,
        giftCount: saved.stats.giftCount,
        diamondCount: saved.stats.diamondCount,
        followCount: saved.stats.followCount,
        shareCount: saved.stats.shareCount,
      };
    } else {
      this.state.likeRankings = [];
      this.state.shareRankings = [];
      this.state.coinRankings = [];
      this.state.maxLoveCombo = null;
      this.state.quiz.scorerRankings = [];
    }
  }

  /**
   * Checks if the calendar day (in America/Sao_Paulo) has rolled over past midnight.
   * Only when the day changes are the rankings reset to zero.
   */
  ensureDailyResetCurrent(nowMs = Date.now()): boolean {
    const todayKey = getCurrentDailyDateKey(nowMs);
    if (!shouldResetDailyRankings(this.state.dailyDateKey, nowMs)) {
      this.state.dailyDateKey = todayKey;
      return false;
    }

    this.state.dailyDateKey = todayKey;
    this.dailyProfiles.clear();
    this.clearLikeRankingFlushTimer();
    this.giftComboTracker = {};
    this.comboGiftRecordId.clear();
    this.state.likeRankings = [];
    this.state.shareRankings = [];
    this.state.coinRankings = [];
    this.state.maxLoveCombo = null;
    this.state.quiz.scorerRankings = [];
    this.state.stats = {
      ...createInitialStats(),
      viewerCount: this.state.stats.viewerCount,
    };
    this.broadcast({
      type: 'snapshot',
      payload: this.getSnapshot(),
    });
    return true;
  }

  onStatusChange(
    listener: (
      payload: Pick<SessionSnapshot, 'status' | 'username' | 'roomId' | 'connectedAt' | 'lastError'>,
    ) => void,
  ): () => void {
    this.statusListeners.add(listener);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  setAdminMode(enabled: boolean): void {
    this.adminBypassQuizGate = Boolean(enabled);
  }

  isAdminMode(): boolean {
    return this.adminBypassQuizGate;
  }

  getQuizStartEligibility(): { ok: true; reason: null } | { ok: false; reason: string } {
    return checkQuizStartEligibility(
      this.state.status,
      this.state.stats.viewerCount,
      this.adminBypassQuizGate,
    );
  }

  private clearRoundTimer(): void {
    if (this.roundTimer) {
      clearTimeout(this.roundTimer);
      this.roundTimer = null;
    }
  }

  private clearPhaseTimer(): void {
    if (this.phaseTimer) {
      clearTimeout(this.phaseTimer);
      this.phaseTimer = null;
    }
  }

  private clearAllQuizTimers(): void {
    this.clearRoundTimer();
    this.clearPhaseTimer();
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private clearLikeRankingFlushTimer(): void {
    if (this.likeRankingFlushTimer) {
      clearTimeout(this.likeRankingFlushTimer);
      this.likeRankingFlushTimer = null;
    }
  }

  private clearRoomHealthSyncTimer(): void {
    this.clearLikeRankingFlushTimer();
    if (this.roomHealthSyncTimer) {
      clearInterval(this.roomHealthSyncTimer);
      this.roomHealthSyncTimer = null;
    }
  }

  private startRoomHealthSyncTimer(username: string): void {
    this.clearRoomHealthSyncTimer();
    if (IS_TEST_ENV) return;
    this.lastFrameAt = Date.now();
    this.roomHealthSyncTimer = setInterval(() => {
      this.ensureDailyResetCurrent();
      if (this.manualDisconnect || this.state.status !== 'connected') {
        this.clearRoomHealthSyncTimer();
        return;
      }
      const wsStillOpen = Boolean(
        (this.connection as unknown as { isConnected?: boolean } | null)?.isConnected,
      );
      const now = Date.now();
      const silenceMs = now - this.lastFrameAt;
      // CRITICAL: Never invoke EulerStream incremental polling while the live WebSocket is already open!
      // In degraded mode (!wsStillOpen), poll rapidly via TikTok's free unsigned im/fetch/ endpoint
      // while keeping EulerStream signed calls strictly rate-protected.
      if (!wsStillOpen && !this.incrementalPollInFlight) {
        void this.pollIncrementalRoomEvents(username);
      }
      // In degraded mode, attempt a clean WebSocket upgrade periodically even if unsigned im/fetch/
      // keeps resetting lastFrameAt, so the stream returns to native instant WS as soon as possible.
      if (
        !wsStillOpen &&
        !this.manualDisconnect &&
        !this.reconnectTimer &&
        now >= this.eulerRateLimitedUntil &&
        now - this.lastDegradedUpgradeAttemptAt >= 45_000 &&
        this.state.roomMetadata?.roomId &&
        this.state.roomMetadata?.status === 2
      ) {
        this.lastDegradedUpgradeAttemptAt = now;
        this.reconnectAttempts = 0;
        this.scheduleAutoReconnect(username, 400);
        return;
      }
      const healthIntervalMs = wsStillOpen ? 60_000 : 25_000;
      if (silenceMs < healthIntervalMs || this.healthProbeInFlight) {
        return;
      }
      const conn = this.connection;
      if (!conn) return;
      this.healthProbeInFlight = true;
      void (async () => {
        try {
          const directApi = await this.fetchDirectTikTokApiLive(username).catch(() => null);
          const apiMeta = directApi?.roomMetadata ?? null;
          // Never scrape full 350-600 KB TikTok HTML pages inside periodic health probes;
          // rely strictly on lightweight JSON API + unsigned webcast/room/info/.
          globalBandwidthMetrics.recordServiceInitiatedCall({
            service: 'tiktok_html',
            operation: 'scrape_live_html',
            throttledSkip: true,
          });

          // Enrich via TikTok's free unsigned webcast/room/info/ endpoint when in degraded mode
          // or when viewer/like counters need refresh without touching EulerStream.
          const activeRoomId = apiMeta?.roomId || this.state.roomId || '';
          const unsignedInfo =
            !wsStillOpen && activeRoomId
              ? await this.fetchUnsignedWebcastRoomInfo(conn, activeRoomId).catch(() => null)
              : null;

          this.healthProbeInFlight = false;
          if (this.manualDisconnect || this.state.status !== 'connected') return;
          const baseMeta = apiMeta || null;
          const meta: RoomMetadata | null = baseMeta
            ? {
                ...baseMeta,
                roomId: baseMeta.roomId || activeRoomId,
                title: unsignedInfo?.title || baseMeta.title || this.state.roomMetadata?.title || '',
                status:
                  unsignedInfo?.status !== null && unsignedInfo?.status !== undefined
                    ? unsignedInfo.status
                    : baseMeta.status,
                viewerCount:
                  unsignedInfo?.viewerCount !== null && unsignedInfo?.viewerCount !== undefined
                    ? unsignedInfo.viewerCount
                    : baseMeta.viewerCount,
                totalUserCount:
                  unsignedInfo?.totalUserCount !== null && unsignedInfo?.totalUserCount !== undefined
                    ? unsignedInfo.totalUserCount
                    : baseMeta.totalUserCount,
                likeCount:
                  unsignedInfo?.likeCount !== null && unsignedInfo?.likeCount !== undefined
                    ? unsignedInfo.likeCount
                    : baseMeta.likeCount,
                availableGifts:
                  baseMeta.availableGifts && baseMeta.availableGifts.length > 0
                    ? baseMeta.availableGifts
                    : this.state.roomMetadata?.availableGifts ?? [],
              }
            : null;

          if (meta) {
            const prevViewers = this.state.stats.viewerCount;
            const prevTotalLikes = this.state.stats.totalLikeCount;
            const prevStatus = this.state.roomMetadata?.status;
            const prevTitle = this.state.roomMetadata?.title;
            let statsChanged = false;
            this.state.roomMetadata = {
              ...meta,
              roomId: meta.roomId || this.state.roomId || '',
            };
            if (meta.likeCount !== null && meta.likeCount !== undefined && meta.likeCount > prevTotalLikes) {
              // Avoid fabricating a massive bogus spike on the first health probe of an older live;
              // establish the room baseline first, then credit real incremental like deltas.
              const deltaLikes = prevTotalLikes > 0 ? meta.likeCount - prevTotalLikes : 0;
              this.state.stats.totalLikeCount = meta.likeCount;
              if (deltaLikes > 0) {
                this.state.stats.likeCount += deltaLikes;
              }
              statsChanged = true;
            }
            if (meta.viewerCount !== null && meta.viewerCount !== undefined) {
              this.state.stats.viewerCount = meta.viewerCount;
              if (meta.viewerCount !== prevViewers) {
                statsChanged = true;
              }
              this.syncAutoQuizLifecycle();
            }
            const metaChanged =
              statsChanged ||
              meta.status !== prevStatus ||
              (meta.title && meta.title !== prevTitle);
            if (metaChanged) {
              // Emit a tiny ~200B delta instead of re-broadcasting full RoomMetadata + full Snapshot
              globalBandwidthMetrics.recordWsOptimizationHit('coalesced_frame');
              this.broadcast({
                type: 'stats_delta',
                payload: {
                  stats: { ...this.state.stats },
                  roomMetadataPatch: {
                    viewerCount: meta.viewerCount,
                    totalUserCount: meta.totalUserCount,
                    likeCount: meta.likeCount,
                    status: meta.status,
                    title: meta.title,
                  },
                },
              });
            }
            if ((meta.status === 4 || directApi?.outcome === 'offline') && !this.manualDisconnect) {
              this.consecutiveOfflineHealthProbes += 1;
              const frameSilenceMs = Date.now() - this.lastFrameAt;
              if (this.consecutiveOfflineHealthProbes < 3 || (wsStillOpen && frameSilenceMs < 45_000)) {
                if (!wsStillOpen && !this.reconnectTimer && Date.now() >= this.eulerRateLimitedUntil) {
                  this.scheduleAutoReconnect(username, 2_000);
                }
                return;
              }
              this.persistCurrentDailyProfile();
              this.pushEvent(
                'system',
                'streamEnd',
                `Live de @${username} foi encerrada no TikTok.`,
                {
                  status: meta.status,
                  source: 'health_sync',
                  consecutiveOfflineProbes: this.consecutiveOfflineHealthProbes,
                },
              );
              void this.disconnect('Transmissão encerrada no TikTok.', {
                preserveDailyProfile: true,
              });
              return;
            }
            if (meta.status === 2 || directApi?.outcome === 'live') {
              this.consecutiveOfflineHealthProbes = 0;
              this.lastConfirmedOnlineAt = Date.now();
            }
          }

          // If degraded (!wsStillOpen) and EulerStream cooldown has elapsed, attempt a single clean WS upgrade
          if (
            !wsStillOpen &&
            !this.manualDisconnect &&
            !this.reconnectTimer &&
            Date.now() >= this.eulerRateLimitedUntil &&
            meta &&
            meta.roomId &&
            meta.status === 2
          ) {
            this.lastFrameAt = Date.now();
            this.lastDegradedUpgradeAttemptAt = Date.now();
            this.reconnectAttempts = 0;
            this.scheduleAutoReconnect(username, 500);
            return;
          }

          // Only trigger a full socket reconnect if no frames have arrived for >= 45s
          // and the room is no longer confirmed active (status !== 2) via HTTP health probe.
          const currentSilenceMs = Date.now() - this.lastFrameAt;
          const isConfirmedActiveRoom = Boolean(
            meta && meta.roomId && meta.status === 2,
          );
          if (
            currentSilenceMs >= 45_000 &&
            !isConfirmedActiveRoom &&
            !this.manualDisconnect &&
            !this.reconnectTimer &&
            Date.now() >= this.eulerRateLimitedUntil
          ) {
            this.lastFrameAt = Date.now();
            this.reconnectAttempts = 0;
            this.scheduleAutoReconnect(username, 350);
          }
        } catch {
          this.healthProbeInFlight = false;
        }
      })();
    }, 2_000);
    (this.roomHealthSyncTimer as unknown as { unref?: () => void })?.unref?.();
  }

  /**
   * Pulls incremental live room events when the WebSocket push channel is silent
   * (e.g., on serverless instances or throttled datacenter IPs) or re-attaches
   * if the session state was cold-started.
   */
  async pollIncrementalRoomEvents(expectedUsername?: string): Promise<SessionSnapshot> {
    this.ensureDailyResetCurrent();
    const rawTarget = (expectedUsername || this.state.username || '').trim();
    if (rawTarget) {
      const check = sanitizeUsername(rawTarget);
      if (check.ok) {
        const sameUser = this.state.username.toLowerCase() === check.username.toLowerCase();
        if (
          !this.manualDisconnect &&
          !this.isAutoReconnectPending() &&
          (!sameUser || this.state.status === 'idle' || this.state.status === 'disconnected')
        ) {
          return this.connect(check.username, {
            processInitialData: true,
            enableExtendedGiftInfo: false,
            preserveSession: sameUser,
          });
        }
      }
    }

    if (
      IS_TEST_ENV ||
      this.manualDisconnect ||
      this.state.status !== 'connected' ||
      !this.connection ||
      this.incrementalPollInFlight
    ) {
      return this.getSnapshot();
    }

    const now = Date.now();
    const wsStillOpen = Boolean(
      (this.connection as unknown as { isConnected?: boolean } | null)?.isConnected,
    );
    // CRITICAL: When the TikTok WebSocket IS open, events stream directly over WS.
    // Never call EulerStream signed fetch while WS is healthy — doing so exhausts daily quotas on quiet lives!
    if (wsStillOpen) {
      return this.getSnapshot();
    }
    const hasEulerKey = Boolean(this.resolveEulerSignApiKey());
    // Progressive backoff in degraded fallback mode (4s -> 8s -> 16s -> 30s on empty polls,
    // immediately resetting to 4s whenever messages arrive) so quiet degraded sessions never hammer TikTok.
    const backoffStep = Math.min(3, this.consecutiveEmptyDegradedPolls);
    const minUnsignedPollIntervalMs = Math.min(30_000, 4_000 * Math.pow(2, backoffStep));
    const minSignedPollIntervalMs = hasEulerKey ? 25_000 : 40_000;
    if (now - this.lastIncrementalPollAt < minUnsignedPollIntervalMs) {
      return this.getSnapshot();
    }

    this.incrementalPollInFlight = true;
    this.lastIncrementalPollAt = now;
    const conn = this.connection as TikTokLiveConnection & {
      apiClient?: unknown;
      clientParams?: Record<string, string>;
      webClient?: {
        roomId?: string;
        apiClient?: unknown;
        clientParams?: Record<string, string>;
        cookieJar?: {
          processSetCookieHeader?: (cookieHeader?: string) => Promise<void>;
        };
        getDeserializedObjectFromWebcastApi?: (
          path: string,
          params: Record<string, unknown>,
          schemaName: string,
          shouldSign?: boolean,
        ) => Promise<{
          messages?: unknown[];
          cursor?: string;
          internalExt?: string;
        }>;
      };
      processProtoMessageFetchResult?: (res: unknown) => Promise<void> | void;
    };

    try {
      const roomId = this.state.roomId || conn.roomId || '';
      const webClient = conn.webClient;
      const apiClient = conn.apiClient ?? webClient?.apiClient;
      const clientParams = conn.clientParams ?? webClient?.clientParams ?? {};

      if (
        roomId &&
        webClient &&
        typeof conn.processProtoMessageFetchResult === 'function'
      ) {
        if (!webClient.roomId) {
          webClient.roomId = roomId;
        }
        type ProtoFetchBatch = {
          messages?: unknown[];
          cursor?: string;
          internalExt?: string;
        };
        let protoResult: ProtoFetchBatch | null = null;

        // First try TikTok's fast, free unsigned im/fetch/ endpoint (0 EulerStream quota!)
        if (typeof webClient.getDeserializedObjectFromWebcastApi === 'function') {
          const fetchParams: Record<string, unknown> = {
            ...clientParams,
            room_id: roomId,
            cursor: clientParams.cursor || '',
            internal_ext: clientParams.internal_ext || '',
            fetch_rule: '1',
            resp_content_type: 'protobuf',
          };
          protoResult = await Promise.race([
            webClient
              .getDeserializedObjectFromWebcastApi(
                'im/fetch/',
                fetchParams,
                'ProtoMessageFetchResult',
                false,
              )
              .catch(() => null),
            new Promise<null>((resolve) => {
              const t = setTimeout(() => resolve(null), 2_800);
              (t as unknown as { unref?: () => void })?.unref?.();
            }),
          ]);
        }

        // Only fall back to EulerStream signed fetch when unsigned im/fetch/ returned no messages
        // AND the signed quota cooldown has elapsed.
        const unsignedHasMessages = Boolean(
          protoResult && Array.isArray(protoResult.messages) && protoResult.messages.length > 0,
        );
        if (
          !unsignedHasMessages &&
          apiClient &&
          Date.now() >= this.eulerRateLimitedUntil &&
          now - this.lastSignedIncrementalPollAt >= minSignedPollIntervalMs
        ) {
          this.lastSignedIncrementalPollAt = now;
          let eulerErr: unknown = null;
          const signedResp = await Promise.race([
            RouteConfig.fetchSignedWebSocketFromProvider({
              roomId,
              cursor:
                typeof clientParams.cursor === 'string' && clientParams.cursor
                  ? clientParams.cursor
                  : undefined,
              webClient: webClient as never,
              apiClient: apiClient as never,
              authenticateWs: false,
              useMobile: false,
            } as never).catch((err: unknown) => {
              eulerErr = err;
              return null;
            }),
            new Promise<null>((resolve) => {
              const t = setTimeout(() => resolve(null), 4_000);
              (t as unknown as { unref?: () => void })?.unref?.();
            }),
          ]);
          if (eulerErr) {
            const msg = eulerErr instanceof Error ? eulerErr.message : String(eulerErr);
            if (/rate.?limit|429|too many connections/i.test(msg)) {
              this.eulerRateLimitedUntil = Date.now() + this.computeEulerCooldownMs(msg);
              const rateErr: ConnectorDiagnosticError = {
                code: 'SIGN_RATE_LIMIT',
                title: 'Limite temporário do servidor de assinatura TikTok (EulerStream)',
                detail: hasEulerKey
                  ? 'A chave EULER_SIGN_API_KEY atingiu o limite temporário. Aguardando a janela de recuperação para retomar a leitura de eventos.'
                  : 'O IP compartilhado atingiu o limite gratuito do EulerStream. Configure a variável EULER_SIGN_API_KEY nas variáveis de ambiente do servidor para sincronizar curtidas, comentários e presentes sem bloqueios.',
                rawMessage: msg,
              };
              this.state.lastError = rateErr;
              this.emitStatus();
            }
          }
          if (signedResp?.fetchResultCookieHeader && webClient.cookieJar?.processSetCookieHeader) {
            await webClient.cookieJar
              .processSetCookieHeader(signedResp.fetchResultCookieHeader)
              .catch(() => {});
          }
          if (signedResp?.fetchResult) {
            protoResult = signedResp.fetchResult as ProtoFetchBatch;
          }
        }

        if (protoResult && Array.isArray(protoResult.messages)) {
          if (protoResult.messages.length > 0) {
            this.consecutiveEmptyDegradedPolls = 0;
          } else {
            this.consecutiveEmptyDegradedPolls = Math.min(4, this.consecutiveEmptyDegradedPolls + 1);
          }
          if (protoResult.cursor) {
            if (conn.clientParams) conn.clientParams.cursor = protoResult.cursor;
            if (webClient.clientParams) webClient.clientParams.cursor = protoResult.cursor;
          }
          if (protoResult.internalExt) {
            if (conn.clientParams) conn.clientParams.internal_ext = protoResult.internalExt;
            if (webClient.clientParams) webClient.clientParams.internal_ext = protoResult.internalExt;
          }
          if (protoResult.messages.length > 0) {
            this.lastFrameAt = Date.now();
            if (this.state.lastError?.code === 'SIGN_RATE_LIMIT') {
              this.state.lastError = null;
              this.emitStatus();
            }
            await conn.processProtoMessageFetchResult(protoResult);
          }
        }
      }
    } catch {
      // Never disrupt active session if incremental poll encounters a transient error
    } finally {
      this.incrementalPollInFlight = false;
    }

    return this.getSnapshot();
  }

  private clearRoundVoters(): void {
    this.roundVoterKeys.clear();
    this.roundVoters = [new Map(), new Map(), new Map()];
  }

  private isAutoReconnectPending(): boolean {
    return (
      !this.manualDisconnect &&
      (this.state.status === 'connecting' ||
        this.state.status === 'reconnecting' ||
        this.reconnectTimer !== null)
    );
  }

  private cloneQuizState(): LiveQuizState {
    return {
      serverNow: Date.now(),
      phase: this.state.quiz.phase,
      autoLoop: this.state.quiz.autoLoop,
      paused: Boolean(this.state.quiz.paused),
      pausedRemainingSec: this.state.quiz.pausedRemainingSec ?? null,
      waitingForViewers: this.state.quiz.waitingForViewers,
      poolSize: this.questionPool.length,
      roundId: this.state.quiz.roundId,
      roundDurationSec: this.state.quiz.roundDurationSec,
      roundStartedAt: this.state.quiz.roundStartedAt,
      roundEndsAt: this.state.quiz.roundEndsAt,
      roundActive: this.state.quiz.roundActive,
      revealDurationSec: this.state.quiz.revealDurationSec,
      revealEndsAt: this.state.quiz.revealEndsAt,
      batteryNumber: this.state.quiz.batteryNumber,
      batteryIndex: this.state.quiz.batteryIndex,
      batterySize: this.state.quiz.batterySize,
      intermissionDurationSec: this.state.quiz.intermissionDurationSec,
      intermissionEndsAt: this.state.quiz.intermissionEndsAt,
      rankingAnnouncement: this.state.quiz.rankingAnnouncement
        ? { ...this.state.quiz.rankingAnnouncement }
        : null,
      activeQuestion: {
        ...this.state.quiz.activeQuestion,
        options: [...this.state.quiz.activeQuestion.options] as [string, string, string],
      },
      upcomingQuestionText: this.preparedNextQuestion
        ? buildQuestionSpeechText(this.preparedNextQuestion)
        : null,
      votes: [...this.state.quiz.votes] as [number, number, number],
      totalVotes: this.state.quiz.totalVotes,
      revealed: this.state.quiz.revealed,
      heroesScore: this.state.quiz.heroesScore,
      villainScore: this.state.quiz.villainScore,
      heroesBatteriesWon: this.state.quiz.heroesBatteriesWon,
      villainBatteriesWon: this.state.quiz.villainBatteriesWon,
      heroesTotalRounds: this.state.quiz.heroesTotalRounds,
      villainTotalRounds: this.state.quiz.villainTotalRounds,
      lastBatteryWinner: this.state.quiz.lastBatteryWinner,
      lastOutcome: this.state.quiz.lastOutcome,
      villainReaction: this.state.quiz.villainReaction
        ? { ...this.state.quiz.villainReaction }
        : null,
      scorerRankings: this.state.quiz.scorerRankings.map((item) => ({ ...item })),
      giftMatchers: [...this.state.quiz.giftMatchers] as [string, string, string],
      giftOrder: [...this.state.quiz.giftOrder] as [0 | 1 | 2, 0 | 1 | 2, 0 | 1 | 2],
      lastVoter: this.state.quiz.lastVoter ? { ...this.state.quiz.lastVoter } : null,
    };
  }

  getSnapshot(options?: { omitAvailableGifts?: boolean; maxEvents?: number }): SessionSnapshot {
    this.ensureDailyResetCurrent();
    const maxEvents =
      options?.maxEvents !== undefined ? Math.max(0, options.maxEvents) : undefined;
    const baseRoomMeta = this.state.roomMetadata;
    const roomMetadata =
      baseRoomMeta && options?.omitAvailableGifts
        ? { ...baseRoomMeta, availableGifts: [] }
        : baseRoomMeta;
    return {
      ...this.state,
      roomMetadata,
      dailyDateKey: this.state.dailyDateKey || getCurrentDailyDateKey(),
      stats: { ...this.state.stats },
      options: { ...this.state.options },
      topGifters: [...this.state.topGifters],
      likeRankings: [...this.state.likeRankings],
      shareRankings: [...(this.state.shareRankings ?? [])],
      coinRankings: [...this.state.coinRankings],
      maxLoveCombo: this.state.maxLoveCombo ? { ...this.state.maxLoveCombo } : null,
      recentGifts: [...this.state.recentGifts],
      recentFollowers: [...this.state.recentFollowers],
      recentMembers: [...this.state.recentMembers],
      quiz: this.cloneQuizState(),
      events:
        maxEvents === undefined
          ? [...this.state.events]
          : maxEvents === 0
            ? []
            : this.state.events.slice(0, maxEvents),
    };
  }

  private prewarmAudio(text: string, mode: QuizTtsMode): void {
    if (IS_TEST_ENV || !text.trim()) return;
    prewarmFreeMaleSpeechMp3(text, mode, 'antonio_normal');
  }

  private pickNextRandomizedQuestion(excludeId?: string): QuizQuestion {
    if (
      this.questionPool.length > 0 &&
      this.usedQuestionIdsInSession.size >= this.questionPool.length
    ) {
      this.usedQuestionIdsInSession.clear();
    }
    const base = pickNextBatteryQuestion(
      this.questionPool,
      excludeId ?? this.state.quiz.activeQuestion.id,
      this.usedQuestionIdsInSession,
    );
    return shuffleQuestionOptions(base);
  }

  private consumeOrPickNextQuestion(): QuizQuestion {
    if (this.preparedNextQuestion) {
      const next = this.preparedNextQuestion;
      this.preparedNextQuestion = null;
      return next;
    }
    return this.pickNextRandomizedQuestion();
  }

  private prepareUpcomingQuestion(): void {
    this.preparedNextQuestion = this.pickNextRandomizedQuestion(this.state.quiz.activeQuestion.id);
    this.prewarmAudio(buildQuestionSpeechText(this.preparedNextQuestion), 'question');
  }

  private applyNextGiftOrder(): void {
    this.state.quiz.giftOrder = pickRandomGiftOrder(this.state.quiz.giftOrder);
  }

  loadQuestionsFromDatabase(questions: QuizQuestion[]): LiveQuizState {
    if (!Array.isArray(questions) || questions.length === 0) {
      return this.cloneQuizState();
    }
    this.setQuizPool(questions);
    if (this.state.quiz.phase === 'idle' && this.state.quiz.roundId === 0) {
      this.preparedNextQuestion = null;
      this.state.quiz.activeQuestion = this.pickNextRandomizedQuestion();
      this.applyNextGiftOrder();
      this.prewarmAudio(buildQuestionSpeechText(this.state.quiz.activeQuestion), 'question');
      const cloned = this.cloneQuizState();
      this.broadcast({ type: 'quiz', payload: cloned });
      return cloned;
    }
    return this.cloneQuizState();
  }

  setQuizPool(rawQuestions: unknown[]): LiveQuizState {
    if (!Array.isArray(rawQuestions)) return this.cloneQuizState();
    const sanitized: QuizQuestion[] = [];
    const seen = new Set<string>();
    for (const item of rawQuestions.slice(0, 2000)) {
      const clean = sanitizeQuizQuestionPayload(item);
      if (clean && !seen.has(clean.id)) {
        seen.add(clean.id);
        sanitized.push(clean);
      }
    }
    if (sanitized.length > 0) {
      this.questionPool = sanitized;
      this.state.quiz.poolSize = sanitized.length;
    }
    return this.cloneQuizState();
  }

  private isQuizCurrentlyRunning(): boolean {
    return (
      this.state.quiz.autoLoop &&
      (this.state.quiz.phase === 'question' ||
        this.state.quiz.phase === 'reveal' ||
        this.state.quiz.phase === 'intermission')
    );
  }

  private autoPauseForZeroViewers(): LiveQuizState {
    const wasIntermission = this.state.quiz.phase === 'intermission';
    this.clearAllQuizTimers();
    this.clearRoundVoters();
    this.state.quiz = {
      ...this.state.quiz,
      autoLoop: false,
      waitingForViewers: this.state.status === 'connected',
      phase: 'idle',
      batteryNumber: wasIntermission
        ? this.state.quiz.batteryNumber + 1
        : this.state.quiz.batteryNumber,
      batteryIndex: wasIntermission ? 1 : this.state.quiz.batteryIndex,
      heroesScore: wasIntermission ? 0 : this.state.quiz.heroesScore,
      villainScore: wasIntermission ? 0 : this.state.quiz.villainScore,
      roundActive: false,
      roundEndsAt: null,
      revealEndsAt: null,
      intermissionEndsAt: null,
      votes: [0, 0, 0],
      totalVotes: 0,
      revealed: false,
      lastOutcome: null,
      villainReaction: null,
      lastVoter: null,
    };
    const cloned = this.cloneQuizState();
    this.broadcast({ type: 'quiz', payload: cloned });
    return cloned;
  }

  private resumeBatteryFromViewerWait(): { ok: boolean; error?: string; quiz: LiveQuizState } {
    const elig = this.getQuizStartEligibility();
    if (!elig.ok) {
      return { ok: false, error: elig.reason, quiz: this.cloneQuizState() };
    }
    this.clearAllQuizTimers();
    this.manualQuizPause = false;
    this.state.quiz.autoLoop = true;
    this.state.quiz.waitingForViewers = false;
    this.state.quiz.batterySize = QUIZ_BATTERY_SIZE;
    this.state.quiz.activeQuestion = this.consumeOrPickNextQuestion();
    this.applyNextGiftOrder();
    return this.startQuizRound();
  }

  /**
   * Synchronizes automatic quiz start, auto-pause (0 viewers), and auto-resume (>= 1 viewer).
   */
  syncAutoQuizLifecycle(): void {
    if (this.adminBypassQuizGate && this.state.status !== 'connected') {
      return;
    }
    const action = evaluateAutoQuizTransition({
      status: this.state.status,
      viewerCount: this.state.stats.viewerCount,
      isRunning: this.isQuizCurrentlyRunning(),
      waitingForViewers: this.state.quiz.waitingForViewers,
      manualPause: this.manualQuizPause,
    });

    if (action === 'start') {
      this.startBattery();
    } else if (action === 'resume') {
      this.resumeBatteryFromViewerWait();
    } else if (action === 'pause_no_viewers') {
      // If a question round already received votes, let it finish and score cleanly before pausing in advanceAfterReveal
      if (
        this.state.quiz.phase === 'question' &&
        this.state.quiz.roundActive &&
        this.state.quiz.totalVotes > 0
      ) {
        return;
      }
      this.autoPauseForZeroViewers();
    } else if (
      this.state.status === 'connected' &&
      this.state.stats.viewerCount < 1 &&
      !this.manualQuizPause &&
      !this.state.quiz.waitingForViewers
    ) {
      this.state.quiz.waitingForViewers = true;
      this.broadcast({ type: 'quiz', payload: this.cloneQuizState() });
    }
  }

  startBattery(): { ok: boolean; error?: string; quiz: LiveQuizState } {
    const elig = this.getQuizStartEligibility();
    if (!elig.ok) {
      return { ok: false, error: elig.reason, quiz: this.cloneQuizState() };
    }

    this.clearAllQuizTimers();
    this.manualQuizPause = false;
    this.pausedQuizResumeState = null;
    this.state.quiz.autoLoop = true;
    this.state.quiz.paused = false;
    this.state.quiz.pausedRemainingSec = null;
    this.state.quiz.waitingForViewers = false;
    this.state.quiz.batterySize = QUIZ_BATTERY_SIZE;
    this.state.quiz.batteryIndex = 1;
    const batteryAlreadyScored =
      this.lastScoredBatteryNumber === this.state.quiz.batteryNumber &&
      (this.state.quiz.heroesScore > 0 || this.state.quiz.villainScore > 0);
    if (this.state.quiz.phase === 'intermission' || batteryAlreadyScored) {
      this.state.quiz.batteryNumber += 1;
      this.state.quiz.heroesScore = 0;
      this.state.quiz.villainScore = 0;
    }
    this.state.quiz.activeQuestion = this.consumeOrPickNextQuestion();
    this.applyNextGiftOrder();
    return this.startQuizRound();
  }

  pauseBattery(isManual = true): LiveQuizState {
    const now = Date.now();
    let capturedResume: {
      phase: 'question' | 'reveal' | 'intermission';
      remainingMs: number;
      roundId: number;
      announcementId?: number;
    } | null = null;

    if (isManual) {
      if (this.state.quiz.phase === 'question' && this.state.quiz.roundEndsAt) {
        capturedResume = {
          phase: 'question',
          remainingMs: Math.max(1_000, this.state.quiz.roundEndsAt - now),
          roundId: this.state.quiz.roundId,
        };
      } else if (this.state.quiz.phase === 'reveal' && this.state.quiz.revealEndsAt) {
        capturedResume = {
          phase: 'reveal',
          remainingMs: Math.max(1_000, this.state.quiz.revealEndsAt - now),
          roundId: this.state.quiz.roundId,
        };
      } else if (this.state.quiz.phase === 'intermission' && this.state.quiz.intermissionEndsAt) {
        capturedResume = {
          phase: 'intermission',
          remainingMs: Math.max(1_000, this.state.quiz.intermissionEndsAt - now),
          roundId: this.state.quiz.roundId,
          announcementId: this.state.quiz.rankingAnnouncement?.id,
        };
      }
      this.manualQuizPause = true;
      this.pausedQuizResumeState = capturedResume;
    } else {
      this.pausedQuizResumeState = null;
    }

    this.clearAllQuizTimers();
    this.state.quiz = {
      ...this.state.quiz,
      autoLoop: false,
      paused: isManual,
      pausedRemainingSec: capturedResume ? Math.ceil(capturedResume.remainingMs / 1000) : null,
      waitingForViewers: false,
      phase: this.state.quiz.revealed ? 'reveal' : 'idle',
      roundActive: false,
      roundEndsAt: null,
      revealEndsAt: null,
      intermissionEndsAt: null,
    };
    const cloned = this.cloneQuizState();
    this.broadcast({ type: 'quiz', payload: cloned });
    return cloned;
  }

  resumeBattery(): { ok: boolean; error?: string; quiz: LiveQuizState } {
    const elig = this.getQuizStartEligibility();
    if (!elig.ok) {
      return { ok: false, error: elig.reason, quiz: this.cloneQuizState() };
    }

    const saved = this.pausedQuizResumeState;
    if (!saved) {
      return this.startBattery();
    }

    this.clearAllQuizTimers();
    this.manualQuizPause = false;
    this.pausedQuizResumeState = null;
    const now = Date.now();

    if (saved.phase === 'question') {
      this.state.quiz = {
        ...this.state.quiz,
        autoLoop: true,
        paused: false,
        pausedRemainingSec: null,
        waitingForViewers: false,
        phase: 'question',
        roundActive: true,
        roundEndsAt: now + saved.remainingMs,
        revealEndsAt: null,
        intermissionEndsAt: null,
      };
      const expectedRoundId = saved.roundId;
      this.roundTimer = setTimeout(() => {
        this.finishQuizRound(expectedRoundId);
      }, saved.remainingMs);
      (this.roundTimer as unknown as { unref?: () => void })?.unref?.();
    } else if (saved.phase === 'reveal') {
      this.state.quiz = {
        ...this.state.quiz,
        autoLoop: true,
        paused: false,
        pausedRemainingSec: null,
        waitingForViewers: false,
        phase: 'reveal',
        roundActive: false,
        revealEndsAt: now + saved.remainingMs,
      };
      const completedRoundId = saved.roundId;
      this.phaseTimer = setTimeout(() => {
        this.advanceAfterReveal(completedRoundId);
      }, saved.remainingMs);
      (this.phaseTimer as unknown as { unref?: () => void })?.unref?.();
    } else {
      this.state.quiz = {
        ...this.state.quiz,
        autoLoop: true,
        paused: false,
        pausedRemainingSec: null,
        waitingForViewers: false,
        phase: 'intermission',
        roundActive: false,
        intermissionEndsAt: now + saved.remainingMs,
      };
      this.phaseTimer = setTimeout(() => {
        if (this.state.quiz.phase !== 'intermission') return;
        this.state.quiz.batteryNumber += 1;
        this.state.quiz.batteryIndex = 1;
        this.state.quiz.heroesScore = 0;
        this.state.quiz.villainScore = 0;
        this.state.quiz.activeQuestion = this.consumeOrPickNextQuestion();
        this.applyNextGiftOrder();
        this.startQuizRound();
      }, saved.remainingMs);
      (this.phaseTimer as unknown as { unref?: () => void })?.unref?.();
    }

    const cloned = this.cloneQuizState();
    this.broadcast({ type: 'quiz', payload: cloned });
    return { ok: true, quiz: cloned };
  }

  startQuizRound(): { ok: boolean; error?: string; quiz: LiveQuizState } {
    const elig = this.getQuizStartEligibility();
    if (!elig.ok) {
      return { ok: false, error: elig.reason, quiz: this.cloneQuizState() };
    }

    this.clearAllQuizTimers();
    this.clearRoundVoters();
    const now = Date.now();
    const nextRoundId = this.state.quiz.roundId + 1;
    this.usedQuestionIdsInSession.add(this.state.quiz.activeQuestion.id);

    this.state.quiz = {
      ...this.state.quiz,
      phase: 'question',
      waitingForViewers: false,
      roundId: nextRoundId,
      roundDurationSec: QUIZ_ROUND_DURATION_SEC,
      roundStartedAt: now,
      roundEndsAt: now + QUIZ_ROUND_DURATION_SEC * 1000,
      roundActive: true,
      revealEndsAt: null,
      intermissionEndsAt: null,
      rankingAnnouncement: null,
      votes: [0, 0, 0],
      totalVotes: 0,
      revealed: false,
      lastOutcome: null,
      villainReaction: null,
      lastVoter: null,
    };

    this.roundTimer = setTimeout(() => {
      this.finishQuizRound(nextRoundId);
    }, QUIZ_ROUND_DURATION_SEC * 1000);
    (this.roundTimer as unknown as { unref?: () => void })?.unref?.();

    const cloned = this.cloneQuizState();
    this.broadcast({ type: 'quiz', payload: cloned });
    return { ok: true, quiz: cloned };
  }

  stopQuizRound(): LiveQuizState {
    return this.pauseBattery(true);
  }

  triggerIntermission(): LiveQuizState {
    if (this.state.status !== 'connected' && !this.adminBypassQuizGate) {
      return this.cloneQuizState();
    }
    this.clearAllQuizTimers();
    const now = Date.now();
    this.announcementSeq += 1;

    // Award primary scoreboard point for this completed battery once per batteryNumber
    let batteryWinner: 'heroes' | 'villain' | 'draw' = evaluateBatteryOutcome(
      this.state.quiz.heroesScore,
      this.state.quiz.villainScore,
    );
    if (
      this.lastScoredBatteryNumber !== this.state.quiz.batteryNumber &&
      (this.state.quiz.heroesScore > 0 || this.state.quiz.villainScore > 0)
    ) {
      this.lastScoredBatteryNumber = this.state.quiz.batteryNumber;
      if (batteryWinner === 'heroes') {
        this.state.quiz.heroesBatteriesWon += 1;
      } else if (batteryWinner === 'villain') {
        this.state.quiz.villainBatteriesWon += 1;
      }
      this.state.quiz.lastBatteryWinner = batteryWinner;
    } else if (this.state.quiz.lastBatteryWinner) {
      batteryWinner = this.state.quiz.lastBatteryWinner;
    }

    const totalLikesForThanks =
      this.state.stats.totalLikeCount > 0
        ? this.state.stats.totalLikeCount
        : this.state.stats.likeCount;

    const text = buildRankingShoutoutSpeech({
      batteryNumber: this.state.quiz.batteryNumber,
      batterySize: this.state.quiz.batterySize,
      heroesScore: this.state.quiz.heroesScore,
      villainScore: this.state.quiz.villainScore,
      heroesBatteriesWon: this.state.quiz.heroesBatteriesWon,
      villainBatteriesWon: this.state.quiz.villainBatteriesWon,
      batteryWinner,
      scorerRankings: this.state.quiz.scorerRankings,
      coinRankings: this.state.coinRankings,
      likeRankings: this.state.likeRankings,
      newFollowersCount: this.state.stats.followCount,
      totalLikesCount: totalLikesForThanks,
      viewerCount: this.state.stats.viewerCount,
    });

    const announcementId = this.announcementSeq;
    this.prepareUpcomingQuestion();
    this.prewarmAudio(text, 'ranking');
    this.state.quiz = {
      ...this.state.quiz,
      phase: 'intermission',
      roundActive: false,
      roundEndsAt: null,
      revealEndsAt: null,
      revealed: false,
      villainReaction: null,
      intermissionDurationSec: QUIZ_INTERMISSION_SEC,
      intermissionEndsAt: now + QUIZ_INTERMISSION_SEC * 1000,
      rankingAnnouncement: {
        id: announcementId,
        text,
        createdAt: now,
      },
    };

    const handleIntermissionComplete = () => {
      if (
        this.state.quiz.phase !== 'intermission' ||
        this.state.quiz.rankingAnnouncement?.id !== announcementId
      ) {
        return;
      }

      if (!this.state.quiz.autoLoop) {
        this.state.quiz = {
          ...this.state.quiz,
          phase: 'idle',
          intermissionEndsAt: null,
        };
        const idleState = this.cloneQuizState();
        this.broadcast({ type: 'quiz', payload: idleState });
        return;
      }

      const elig = this.getQuizStartEligibility();
      if (!elig.ok) {
        if (this.isAutoReconnectPending()) {
          this.phaseTimer = setTimeout(handleIntermissionComplete, 3_000);
          (this.phaseTimer as unknown as { unref?: () => void })?.unref?.();
          return;
        }
        if (this.state.status === 'connected' && this.state.stats.viewerCount < 1) {
          this.autoPauseForZeroViewers();
          return;
        }
        this.pauseBattery(false);
        return;
      }

      this.state.quiz.batteryNumber += 1;
      this.state.quiz.batteryIndex = 1;
      this.state.quiz.heroesScore = 0;
      this.state.quiz.villainScore = 0;
      this.state.quiz.activeQuestion = this.consumeOrPickNextQuestion();
      this.applyNextGiftOrder();
      this.startQuizRound();
    };

    this.phaseTimer = setTimeout(handleIntermissionComplete, QUIZ_INTERMISSION_SEC * 1000);
    (this.phaseTimer as unknown as { unref?: () => void })?.unref?.();

    const cloned = this.cloneQuizState();
    this.broadcast({ type: 'quiz', payload: cloned });
    return cloned;
  }

  private advanceAfterReveal(completedRoundId: number): void {
    if (!this.state.quiz.autoLoop) return;
    if (this.state.quiz.roundId !== completedRoundId || this.state.quiz.phase !== 'reveal') {
      return;
    }

    const elig = this.getQuizStartEligibility();
    if (!elig.ok) {
      if (this.isAutoReconnectPending()) {
        this.clearPhaseTimer();
        this.phaseTimer = setTimeout(() => {
          this.advanceAfterReveal(completedRoundId);
        }, 3_000);
        (this.phaseTimer as unknown as { unref?: () => void })?.unref?.();
        return;
      }
      if (this.state.status === 'connected' && this.state.stats.viewerCount < 1) {
        this.autoPauseForZeroViewers();
        return;
      }
      this.pauseBattery(false);
      return;
    }

    if (this.state.quiz.batteryIndex >= this.state.quiz.batterySize) {
      this.triggerIntermission();
      return;
    }

    this.state.quiz.batteryIndex += 1;
    this.state.quiz.activeQuestion = this.consumeOrPickNextQuestion();
    this.applyNextGiftOrder();
    this.startQuizRound();
  }

  private finishQuizRound(expectedRoundId?: number): LiveQuizState {
    if (expectedRoundId !== undefined && this.state.quiz.roundId !== expectedRoundId) {
      return this.cloneQuizState();
    }
    this.clearAllQuizTimers();
    if (this.state.quiz.revealed) {
      return this.cloneQuizState();
    }

    const now = Date.now();
    const correctIdx = this.state.quiz.activeQuestion.correctOption;
    const { outcome } = evaluateQuizRoundOutcome(this.state.quiz.votes, correctIdx);

    if (this.lastScoredRoundId !== this.state.quiz.roundId) {
      this.lastScoredRoundId = this.state.quiz.roundId;

      if (outcome === 'heroes') {
        this.state.quiz.heroesScore += 1;
        this.state.quiz.heroesTotalRounds += 1;
      } else {
        this.state.quiz.villainScore += 1;
        this.state.quiz.villainTotalRounds += 1;
      }

      const correctVoters = Array.from(this.roundVoters[correctIdx].values());
      if (correctVoters.length > 0) {
        this.state.quiz.scorerRankings = updateQuizScorerRankings(
          this.state.quiz.scorerRankings,
          correctVoters,
          now,
        );
      }
    }

    const correctText = this.state.quiz.activeQuestion.options[correctIdx] || 'a opção correta';
    const reaction = buildVillainReaction(outcome, correctText, this.state.quiz.roundId);
    const finishedRoundId = this.state.quiz.roundId;
    const revealHoldMs = computeRevealHoldDurationMs(reaction.text);
    const revealDurationSec = Math.round(revealHoldMs / 1000);

    // Pre-warm villain result speech AND pre-pick + pre-warm next question during the 10s reveal pause
    this.prewarmAudio(reaction.text, outcome === 'heroes' ? 'villain_angry' : 'villain_happy');
    if (this.state.quiz.batteryIndex < this.state.quiz.batterySize) {
      this.prepareUpcomingQuestion();
    } else {
      this.preparedNextQuestion = null;
    }

    this.state.quiz = {
      ...this.state.quiz,
      phase: 'reveal',
      roundActive: false,
      roundEndsAt: null,
      revealDurationSec,
      revealEndsAt: this.state.quiz.autoLoop ? now + revealHoldMs : null,
      revealed: true,
      lastOutcome: outcome,
      villainReaction: reaction,
    };

    if (this.state.quiz.autoLoop) {
      this.phaseTimer = setTimeout(() => {
        this.advanceAfterReveal(finishedRoundId);
      }, revealHoldMs);
      (this.phaseTimer as unknown as { unref?: () => void })?.unref?.();
    }

    const cloned = this.cloneQuizState();
    this.broadcast({ type: 'quiz', payload: cloned });
    return cloned;
  }

  setQuizQuestion(
    rawQuestion: QuizQuestion,
    startTimer = true,
  ): { ok: boolean; error?: string; quiz: LiveQuizState } {
    const sanitized = sanitizeQuizQuestionPayload(rawQuestion);
    if (!sanitized) {
      return { ok: false, error: 'Pergunta inválida.', quiz: this.cloneQuizState() };
    }

    if (this.state.status !== 'connected' && !this.adminBypassQuizGate) {
      return {
        ok: false,
        error: 'Conecte uma live do TikTok ativa antes de usar o Quiz.',
        quiz: this.cloneQuizState(),
      };
    }

    if (startTimer) {
      const elig = this.getQuizStartEligibility();
      if (!elig.ok) {
        return { ok: false, error: elig.reason, quiz: this.cloneQuizState() };
      }
    }

    this.state.quiz.activeQuestion = shuffleQuestionOptions(sanitized);
    this.applyNextGiftOrder();

    if (this.state.quiz.phase === 'intermission') {
      this.state.quiz.batteryNumber += 1;
      this.state.quiz.batteryIndex = 1;
      this.state.quiz.heroesScore = 0;
      this.state.quiz.villainScore = 0;
    } else if (this.state.quiz.phase === 'reveal') {
      if (this.state.quiz.batteryIndex >= this.state.quiz.batterySize) {
        this.state.quiz.batteryNumber += 1;
        this.state.quiz.batteryIndex = 1;
        this.state.quiz.heroesScore = 0;
        this.state.quiz.villainScore = 0;
      } else {
        this.state.quiz.batteryIndex += 1;
      }
    }

    if (startTimer) {
      return this.startQuizRound();
    }

    this.clearAllQuizTimers();
    this.clearRoundVoters();
    this.lastScoredRoundId = -1;
    this.state.quiz = {
      ...this.state.quiz,
      phase: 'idle',
      roundActive: false,
      roundStartedAt: null,
      roundEndsAt: null,
      revealEndsAt: null,
      intermissionEndsAt: null,
      rankingAnnouncement: null,
      votes: [0, 0, 0],
      totalVotes: 0,
      revealed: false,
      lastOutcome: null,
      villainReaction: null,
      lastVoter: null,
    };
    const cloned = this.cloneQuizState();
    this.broadcast({ type: 'quiz', payload: cloned });
    return { ok: true, quiz: cloned };
  }

  setQuizRevealed(revealed: boolean): LiveQuizState {
    if (this.state.status !== 'connected' && !this.adminBypassQuizGate) {
      return this.cloneQuizState();
    }
    if (revealed && !this.state.quiz.revealed) {
      return this.finishQuizRound();
    }
    this.clearAllQuizTimers();
    this.state.quiz.roundActive = false;
    this.state.quiz.roundEndsAt = null;
    this.state.quiz.revealEndsAt = null;
    this.state.quiz.revealed = Boolean(revealed);
    this.state.quiz.phase = revealed ? 'reveal' : 'idle';
    if (!revealed) {
      this.state.quiz.lastOutcome = null;
      this.state.quiz.villainReaction = null;
    }
    const cloned = this.cloneQuizState();
    this.broadcast({ type: 'quiz', payload: cloned });
    return cloned;
  }

  resetQuizVotes(): LiveQuizState {
    this.clearAllQuizTimers();
    this.clearRoundVoters();
    this.lastScoredRoundId = -1;
    this.state.quiz = {
      ...this.state.quiz,
      phase: 'idle',
      roundActive: false,
      roundStartedAt: null,
      roundEndsAt: null,
      revealEndsAt: null,
      intermissionEndsAt: null,
      rankingAnnouncement: null,
      votes: [0, 0, 0],
      totalVotes: 0,
      revealed: false,
      lastOutcome: null,
      villainReaction: null,
      lastVoter: null,
    };
    const cloned = this.cloneQuizState();
    this.broadcast({ type: 'quiz', payload: cloned });
    return cloned;
  }

  resetQuizScoreboard(): LiveQuizState {
    this.lastScoredRoundId = -1;
    this.lastScoredBatteryNumber = 0;
    this.state.quiz = {
      ...this.state.quiz,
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
    };
    const cloned = this.cloneQuizState();
    this.broadcast({ type: 'quiz', payload: cloned });
    return cloned;
  }

  /**
   * Tallies a single immutable chat-letter vote ('A'/'a', 'B'/'b', or 'C'/'c')
   * for the active round. Each viewer gets strictly 1 vote per question; repeated messages or
   * different letters from the same viewer are ignored so the first vote cannot be altered.
   */
  recordChatVote(comment: string, user?: LiveEventUser): boolean {
    if (!this.state.quiz.roundActive || this.state.quiz.revealed) {
      return false;
    }

    const matchedIndex = parseChatVoteLetter(comment);
    if (matchedIndex === null) {
      return false;
    }

    const userKey = normalizeUserKey(user?.uniqueId || user?.nickname, user?.userId);
    if (!userKey || userKey === 'anon') {
      return false;
    }

    // Enforce strictly 1 immutable vote per person per question (first vote wins)
    if (this.roundVoterKeys.has(userKey)) {
      return false;
    }

    const now = Date.now();
    this.roundVoterKeys.add(userKey);
    this.state.quiz.votes[matchedIndex] += 1;
    this.state.quiz.totalVotes =
      this.state.quiz.votes[0] + this.state.quiz.votes[1] + this.state.quiz.votes[2];
    this.state.quiz.lastVoter = {
      nickname: user?.nickname || user?.uniqueId || 'Espectador',
      giftName: QUIZ_OPTION_LETTERS[matchedIndex],
      optionIndex: matchedIndex,
      count: 1,
      timestamp: now,
    };

    this.roundVoters[matchedIndex].set(userKey, {
      userKey,
      uniqueId: user?.uniqueId || user?.nickname || userKey,
      nickname: user?.nickname || user?.uniqueId || 'Espectador',
      avatarUrl: user?.avatarUrl ?? null,
      giftCount: 1,
    });

    return true;
  }

  recordAdminTestVote(letter: 'A' | 'B' | 'C'): LiveQuizState {
    if (!this.adminBypassQuizGate) {
      return this.cloneQuizState();
    }
    const suffix = `${Date.now().toString(36)}_${Math.floor(Math.random() * 10000)}`;
    const recorded = this.recordChatVote(letter, {
      userId: `admin_sim_${suffix}`,
      uniqueId: `admin_teste_${suffix.slice(-4)}`,
      nickname: `Teste Admin (${letter})`,
    });
    const cloned = this.cloneQuizState();
    if (recorded) {
      this.broadcast({ type: 'quiz', payload: cloned });
    }
    return cloned;
  }

  setQuizMatchers(matchers: [string, string, string]): LiveQuizState {
    const clean: [string, string, string] = [
      String(matchers[0] ?? '').trim().slice(0, 140),
      String(matchers[1] ?? '').trim().slice(0, 140),
      String(matchers[2] ?? '').trim().slice(0, 140),
    ];
    this.state.quiz.giftMatchers = clean;
    const cloned = this.cloneQuizState();
    this.broadcast({ type: 'quiz', payload: cloned });
    return cloned;
  }

  private seenMsgIds = new Set<string>();
  private seenPushEventIds = new Set<string>();

  /**
   * Builds a deduplication key from a protobuf `common.msgId` only when the ID is a real
   * non-zero identifier. In `tiktok-live-proto/v3`, int64 `msgId` defaults to `"0"` when
   * omitted; treating `"0"` as truthy would produce `"like-0"` / `"member-0"` and drop all
   * subsequent events after the first one.
   */
  private extractValidMsgDedupeKey(prefix: string, rawMsgId: unknown): string | undefined {
    if (rawMsgId === undefined || rawMsgId === null) return undefined;
    const trimmed = String(rawMsgId).trim();
    if (!trimmed || trimmed === '0' || /^0+$/.test(trimmed)) return undefined;
    return `${prefix}-${trimmed}`;
  }

  private createEventId(dedupeKey?: string): string {
    if (dedupeKey && dedupeKey !== '0' && !/-(0+)$/.test(dedupeKey)) {
      return dedupeKey;
    }
    return `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  }

  private isDuplicateMsgId(msgId: unknown): boolean {
    if (!msgId) return false;
    const key = String(msgId).trim();
    if (!key || key === '0' || /^0+$/.test(key) || /-(0+)$/.test(key)) return false;
    if (this.seenMsgIds.has(key)) return true;
    this.seenMsgIds.add(key);
    if (this.seenMsgIds.size > 5000) {
      const oldest = this.seenMsgIds.values().next().value;
      if (oldest) this.seenMsgIds.delete(oldest);
    }
    return false;
  }

  private pushEvent(
    type: LiveEventCategory,
    eventName: string,
    message: string,
    raw: unknown,
    user?: LiveEventUser,
    meta?: LiveEventItem['meta'],
    extraTopGifters?: TopGifter[],
    dedupeKey?: string,
    includeRankings?: {
      likes?: boolean;
      shares?: boolean;
      coins?: boolean;
      maxLoveCombo?: boolean;
      quiz?: boolean;
      recentGifts?: boolean;
      recentFollowers?: boolean;
      recentMembers?: boolean;
    },
  ): void {
    const eventId = this.createEventId(dedupeKey);
    if (dedupeKey) {
      if (this.seenPushEventIds.has(eventId)) {
        return;
      }
      this.seenPushEventIds.add(eventId);
      if (this.seenPushEventIds.size > 4000) {
        const oldestEventId = this.seenPushEventIds.values().next().value;
        if (oldestEventId) this.seenPushEventIds.delete(oldestEventId);
      }
    }

    const event: LiveEventItem = {
      id: eventId,
      type,
      eventName,
      timestamp: Date.now(),
      user,
      message,
      meta,
    };

    // Keep only a small volatile real-time buffer for WS/HTTP sync; never store unbounded event history.
    this.state.events = prependBoundedEvent(
      this.state.events,
      event,
      Math.min(MAX_STORED_EVENTS, VOLATILE_REALTIME_EVENT_BUFFER),
    );

    if (type !== 'system') {
      this.state.stats.totalEvents += 1;
    }

    if (extraTopGifters) {
      this.state.topGifters = extraTopGifters;
    }

    this.broadcast({
      type: 'event',
      payload: {
        event,
        stats: { ...this.state.stats },
        ...(extraTopGifters ? { topGifters: [...extraTopGifters] } : {}),
        ...(includeRankings?.likes ? { likeRankings: [...this.state.likeRankings] } : {}),
        ...(includeRankings?.shares ? { shareRankings: [...(this.state.shareRankings ?? [])] } : {}),
        ...(includeRankings?.coins ? { coinRankings: [...this.state.coinRankings] } : {}),
        ...(includeRankings?.coins || includeRankings?.maxLoveCombo
          ? { maxLoveCombo: this.state.maxLoveCombo ? { ...this.state.maxLoveCombo } : null }
          : {}),
        ...(includeRankings?.recentGifts ? { recentGifts: [...this.state.recentGifts] } : {}),
        ...(includeRankings?.recentFollowers
          ? { recentFollowers: [...this.state.recentFollowers] }
          : {}),
        ...(includeRankings?.recentMembers
          ? { recentMembers: [...this.state.recentMembers] }
          : {}),
        ...(includeRankings?.quiz ? { quiz: this.cloneQuizState() } : {}),
      },
    });
  }

  private emitStatus(): void {
    const payload = {
      status: this.state.status,
      username: this.state.username,
      roomId: this.state.roomId,
      connectedAt: this.state.connectedAt,
      lastError: this.state.lastError,
    };
    this.broadcast({
      type: 'status',
      payload,
    });
    for (const listener of this.statusListeners) {
      try {
        listener(payload);
      } catch {
        // Ignore status listener errors
      }
    }
  }

  private resolveEulerSignApiKey(): string | undefined {
    return (
      process.env.EULER_SIGN_API_KEY?.trim() ||
      process.env.EULERSTREAM_API_KEY?.trim() ||
      process.env.SIGN_API_KEY?.trim() ||
      undefined
    );
  }

  private computeEulerCooldownMs(rawMessage: string | undefined): number {
    const msg = (rawMessage || '').toLowerCase();
    if (msg.includes('rate_limit_account_day') || msg.includes('day')) {
      return 5 * 60 * 1000;
    }
    if (msg.includes('rate_limit_account_hour') || msg.includes('hour')) {
      return 3 * 60 * 1000;
    }
    return 60 * 1000;
  }

  private syncEulerSignConfig(signApiKey: string | undefined): void {
    const mutableSignConfig = SignConfig as unknown as {
      apiKey?: string;
      cachedInstance?: unknown;
    };
    if (signApiKey && mutableSignConfig.apiKey !== signApiKey) {
      mutableSignConfig.apiKey = signApiKey;
      mutableSignConfig.cachedInstance = undefined;
    }
  }

  private buildConnectionOptions(opts: {
    processInitialData: boolean;
    enableExtendedGiftInfo?: boolean;
  }) {
    const signApiKey = this.resolveEulerSignApiKey();
    this.syncEulerSignConfig(signApiKey);
    // Never enable TikTokLiveConnection's built-in enableExtendedGiftInfo during connect():
    // in tiktok-live-connector v2 it invokes EulerStream's paid Business Plan gift route
    // and aborts the entire live WebSocket handshake. We warm up the official gift catalog
    // separately via the free unsigned webcast gift/list/ endpoint right after connecting.
    void opts.enableExtendedGiftInfo;
    return {
      ...(signApiKey ? { signApiKey } : {}),
      processInitialData: opts.processInitialData,
      fetchRoomInfoOnConnect: false,
      enableExtendedGiftInfo: false,
      wsClientOptions: {
        handshakeTimeout: 15000,
      },
    };
  }

  /**
   * Direct, zero-EulerStream query to TikTok's public `/api-live/user/room/` endpoint.
   * Cleanly distinguishes LIVE, OFFLINE, and USER_NOT_FOUND in ~230ms without spending Euler quota.
   */
  private async fetchDirectTikTokApiLive(
    username: string,
  ): Promise<ParsedTikTokApiLiveResult | null> {
    const cleanCheck = sanitizeUsername(username);
    if (!cleanCheck.ok) return null;
    const clean = cleanCheck.username;
    const startMs = Date.now();
    try {
      const targetUrl = `https://www.tiktok.com/api-live/user/room/?aid=1988&sourceType=54&uniqueId=${encodeURIComponent(clean)}`;
      const response = await fetch(targetUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(4_500),
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'application/json, text/plain, */*',
          'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
          Referer: 'https://www.tiktok.com/',
        },
      });
      if (!response.ok) {
        globalBandwidthMetrics.recordServiceInitiatedCall({
          service: 'tiktok_webcast',
          operation: 'fetch_direct_api_live',
          bytesOut: 240,
          bytesIn: 0,
          durationMs: Date.now() - startMs,
          error: true,
        });
        return null;
      }
      const rawText = await response.text();
      globalBandwidthMetrics.recordServiceInitiatedCall({
        service: 'tiktok_webcast',
        operation: 'fetch_direct_api_live',
        bytesOut: 240,
        bytesIn: Buffer.byteLength(rawText, 'utf8'),
        durationMs: Date.now() - startMs,
      });
      const parsed = JSON.parse(rawText) as unknown;
      return parseTikTokApiLiveResponse(parsed, clean);
    } catch {
      globalBandwidthMetrics.recordServiceInitiatedCall({
        service: 'tiktok_webcast',
        operation: 'fetch_direct_api_live',
        bytesOut: 240,
        bytesIn: 0,
        durationMs: Date.now() - startMs,
        error: true,
      });
      return null;
    }
  }

  /**
   * Free unsigned TikTok webcast `room/info/` query to fetch live viewer count, total likes,
   * room title, and live/ended status without consuming EulerStream signing quota.
   */
  private async fetchUnsignedWebcastRoomInfo(
    conn: TikTokLiveConnection,
    roomId: string,
  ): Promise<{
    status: number | null;
    title: string;
    viewerCount: number | null;
    totalUserCount: number | null;
    likeCount: number | null;
  } | null> {
    if (!roomId) return null;
    const startMs = Date.now();
    try {
      const resp = (await Promise.race([
        RouteConfig.fetchRoomInfo({ webClient: conn.webClient, roomId }),
        new Promise<null>((resolve) => {
          const t = setTimeout(() => resolve(null), 3_500);
          (t as unknown as { unref?: () => void })?.unref?.();
        }),
      ])) as { data?: Record<string, unknown> } | null;
      const d = resp?.data;
      if (!d || typeof d !== 'object') return null;
      globalBandwidthMetrics.recordServiceInitiatedCall({
        service: 'tiktok_webcast',
        operation: 'fetch_unsigned_room_info',
        bytesOut: 220,
        bytesIn: Buffer.byteLength(JSON.stringify(d), 'utf8'),
        durationMs: Date.now() - startMs,
      });
      const stats = d.stats && typeof d.stats === 'object' ? (d.stats as Record<string, unknown>) : null;
      const likeCountCandidate =
        typeof d.like_count === 'number'
          ? d.like_count
          : typeof stats?.like_count === 'number'
            ? stats.like_count
            : null;
      return {
        status: typeof d.status === 'number' ? d.status : null,
        title: typeof d.title === 'string' ? d.title : '',
        viewerCount: typeof d.user_count === 'number' ? d.user_count : null,
        totalUserCount: typeof stats?.total_user === 'number' ? stats.total_user : null,
        likeCount: likeCountCandidate,
      };
    } catch {
      return null;
    }
  }

  private async fetchPublicRoomMetadata(
    conn: TikTokLiveConnection,
    username: string,
    fallbackRoomId = '',
  ): Promise<RoomMetadata | null> {
    const startMs = Date.now();
    try {
      const apiLive = await RouteConfig.fetchRoomInfoFromApiLive({
        webClient: conn.webClient,
        uniqueId: username,
      });
      globalBandwidthMetrics.recordServiceInitiatedCall({
        service: 'tiktok_webcast',
        operation: 'fetch_room_info_api',
        bytesOut: 240,
        bytesIn: apiLive ? Buffer.byteLength(JSON.stringify(apiLive), 'utf8') : 0,
        durationMs: Date.now() - startMs,
      });
      return parseApiLiveRoomMetadata(fallbackRoomId, apiLive, conn.availableGifts);
    } catch {
      globalBandwidthMetrics.recordServiceInitiatedCall({
        service: 'tiktok_webcast',
        operation: 'fetch_room_info_api',
        bytesOut: 240,
        bytesIn: 0,
        durationMs: Date.now() - startMs,
        error: true,
      });
      return fallbackRoomId ? parseApiLiveRoomMetadata(fallbackRoomId, {}, conn.availableGifts) : null;
    }
  }

  private async fetchDirectTikTokLiveWebMetadata(
    username: string,
  ): Promise<ParsedTikTokWebLiveSnapshot | null> {
    const cleanCheck = sanitizeUsername(username);
    if (!cleanCheck.ok) return null;
    const clean = cleanCheck.username;
    const startMs = Date.now();
    try {
      let currentUrl = `https://www.tiktok.com/@${encodeURIComponent(clean)}/live`;
      let response: Response | null = null;
      for (let hop = 0; hop < 3; hop += 1) {
        const res = await fetch(currentUrl, {
          method: 'GET',
          redirect: 'manual',
          signal: AbortSignal.timeout(4_500),
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
            'Cache-Control': 'no-cache',
          },
        });
        if (res.status >= 300 && res.status < 400) {
          const location = res.headers.get('location');
          const safeNext = location ? isSafeTikTokRedirectUrl(location, currentUrl) : null;
          if (!safeNext) {
            response = null;
            break;
          }
          currentUrl = safeNext;
          continue;
        }
        response = res;
        break;
      }
      if (!response || !response.ok) {
        globalBandwidthMetrics.recordServiceInitiatedCall({
          service: 'tiktok_html',
          operation: 'scrape_live_html',
          bytesOut: 320,
          bytesIn: 0,
          durationMs: Date.now() - startMs,
          error: true,
        });
        return null;
      }
      const html = await response.text();
      globalBandwidthMetrics.recordServiceInitiatedCall({
        service: 'tiktok_html',
        operation: 'scrape_live_html',
        bytesOut: 320,
        bytesIn: Buffer.byteLength(html, 'utf8'),
        durationMs: Date.now() - startMs,
      });
      return parseTikTokLiveHtmlSnapshot(html, clean);
    } catch {
      globalBandwidthMetrics.recordServiceInitiatedCall({
        service: 'tiktok_html',
        operation: 'scrape_live_html',
        bytesOut: 320,
        bytesIn: 0,
        durationMs: Date.now() - startMs,
        error: true,
      });
      return null;
    }
  }

  private async invokeFetchAvailableGiftsCompat(
    conn: TikTokLiveConnection,
    roomIdOverride?: string | null,
  ): Promise<unknown> {
    const compatConn = conn as TikTokLiveConnection & {
      getAvailableGifts?: () => Promise<unknown>;
    };

    // Prefer TikTok's unsigned webcast gift/list/ endpoint first (free, fast, never hits
    // EulerStream's Business Plan signing restriction) before falling back to library methods.
    const webClient = conn.webClient as
      | {
          roomId?: string;
          clientParams?: Record<string, string>;
          getJsonObjectFromWebcastApi?: (
            path: string,
            params?: Record<string, unknown>,
            signRequest?: boolean,
          ) => Promise<unknown>;
        }
      | undefined;

    let primaryError: unknown = null;
    if (typeof webClient?.getJsonObjectFromWebcastApi === 'function') {
      try {
        const effectiveRoomId = roomIdOverride || conn.roomId || webClient.roomId || '';
        const params: Record<string, unknown> = {
          ...(webClient.clientParams ?? {}),
          ...(effectiveRoomId ? { room_id: effectiveRoomId } : {}),
        };
        const unsignedResp = await webClient.getJsonObjectFromWebcastApi(
          'gift/list/',
          params,
          false,
        );
        if (normalizeAvailableGiftsResponse(unsignedResp).length > 0) {
          return unsignedResp;
        }
      } catch (err) {
        primaryError = err;
      }
    }

    try {
      if (typeof compatConn.fetchAvailableGifts === 'function') {
        const res = await compatConn.fetchAvailableGifts();
        if (normalizeAvailableGiftsResponse(res).length > 0) {
          return res;
        }
      } else if (typeof compatConn.getAvailableGifts === 'function') {
        const res = await compatConn.getAvailableGifts();
        if (normalizeAvailableGiftsResponse(res).length > 0) {
          return res;
        }
      }
    } catch (err) {
      if (!primaryError) {
        primaryError = err;
      }
    }

    if (primaryError) {
      throw primaryError;
    }
    return [];
  }

  async fetchAvailableGiftsCatalog(options?: {
    refresh?: boolean;
    username?: string;
  }): Promise<{ statusCode: number; body: GiftCatalogApiResponse }> {
    const forceRefresh = Boolean(options?.refresh);
    const requestedRaw = options?.username?.trim();
    let targetUsername = this.state.username || DEFAULT_TIKTOK_USERNAME;

    if (requestedRaw) {
      const check = sanitizeUsername(requestedRaw);
      if (!check.ok) {
        return {
          statusCode: 400,
          body: {
            ok: false,
            gifts: [],
            count: 0,
            cached: false,
            fetchedAt: this.giftCatalogCache?.fetchedAt ?? null,
            username: requestedRaw,
            roomId: null,
            error: {
              code: 'INVALID_USERNAME',
              title: 'Usuário inválido',
              detail: check.error,
              httpStatus: 400,
            },
          },
        };
      }
      targetUsername = check.username;
    }

    const now = Date.now();
    const targetLower = targetUsername.toLowerCase();
    if (
      !forceRefresh &&
      this.giftCatalogCache &&
      this.giftCatalogCache.gifts.length > 0 &&
      this.giftCatalogCache.username.toLowerCase() === targetLower &&
      now - this.giftCatalogCache.fetchedAt < this.giftCatalogCacheTtlMs
    ) {
      return {
        statusCode: 200,
        body: {
          ok: true,
          gifts: this.giftCatalogCache.gifts,
          count: this.giftCatalogCache.gifts.length,
          cached: true,
          fetchedAt: this.giftCatalogCache.fetchedAt,
          username: this.giftCatalogCache.username,
          roomId: this.giftCatalogCache.roomId,
          error: null,
        },
      };
    }

    // Cross-account shared gift catalog cache (TikTok gift catalog is global per region; 6h TTL saves repeated outbound fetches)
    const sharedHit = !forceRefresh
      ? sharedGiftCatalogByUser.get(targetLower) ?? latestSharedGiftCatalog
      : null;
    if (
      sharedHit &&
      sharedHit.gifts.length > 0 &&
      now - sharedHit.fetchedAt < SHARED_GIFT_CATALOG_TTL_MS
    ) {
      this.giftCatalogCache = {
        gifts: sharedHit.gifts,
        fetchedAt: sharedHit.fetchedAt,
        username: targetUsername,
        roomId: sharedHit.roomId,
      };
      return {
        statusCode: 200,
        body: {
          ok: true,
          gifts: sharedHit.gifts,
          count: sharedHit.gifts.length,
          cached: true,
          fetchedAt: sharedHit.fetchedAt,
          username: targetUsername,
          roomId: sharedHit.roomId,
          error: null,
        },
      };
    }

    const activeMatchesTarget =
      this.connection !== null &&
      this.state.username.toLowerCase() === targetUsername.toLowerCase();

    try {
      let rawGifts: unknown = null;
      let resolvedRoomId: string | null = activeMatchesTarget ? this.state.roomId : null;

      if (activeMatchesTarget && this.connection) {
        const activeConn = this.connection;
        if (!forceRefresh && activeConn.availableGifts) {
          const preloaded = normalizeAvailableGiftsResponse(activeConn.availableGifts);
          if (preloaded.length > 0) {
            rawGifts = activeConn.availableGifts;
          }
        }

        if (!rawGifts) {
          if (!activeConn.roomId) {
            try {
              resolvedRoomId = await activeConn.fetchRoomId();
            } catch {
              // Allow fetchAvailableGifts to try with existing roomId or throw clean diagnostic
            }
          } else {
            resolvedRoomId = activeConn.roomId;
          }
          rawGifts = await this.invokeFetchAvailableGiftsCompat(activeConn, resolvedRoomId);
        }
      } else {
        const probe = new TikTokLiveConnection(
          targetUsername,
          this.buildConnectionOptions({
            processInitialData: false,
            enableExtendedGiftInfo: false,
          }),
        );

        let roomId = '';
        let roomLookupError: unknown = null;
        try {
          roomId = await probe.fetchRoomId();
        } catch (roomIdErr) {
          roomLookupError = roomIdErr;
          const publicMeta = await this.fetchPublicRoomMetadata(probe, targetUsername);
          if (publicMeta?.roomId && (publicMeta.status === 2 || publicMeta.status === 4)) {
            roomId = publicMeta.roomId;
            roomLookupError = null;
          }
        }

        resolvedRoomId = roomId || probe.roomId || null;
        if (resolvedRoomId && !probe.roomId && probe.webClient) {
          probe.webClient.roomId = resolvedRoomId;
        }
        try {
          rawGifts = await this.invokeFetchAvailableGiftsCompat(probe, resolvedRoomId);
        } catch (giftErr) {
          throw roomLookupError ?? giftErr;
        }
        if (normalizeAvailableGiftsResponse(rawGifts).length === 0 && roomLookupError) {
          throw roomLookupError;
        }
      }

      const normalizedGifts = normalizeAvailableGiftsResponse(rawGifts);
      const fetchedAt = Date.now();

      this.giftCatalogCache = {
        gifts: normalizedGifts,
        fetchedAt,
        username: targetUsername,
        roomId: resolvedRoomId,
      };
      if (normalizedGifts.length > 0) {
        if (sharedGiftCatalogByUser.size >= 16) {
          const oldestKey = sharedGiftCatalogByUser.keys().next().value;
          if (oldestKey) sharedGiftCatalogByUser.delete(oldestKey);
        }
        sharedGiftCatalogByUser.set(targetLower, this.giftCatalogCache);
        latestSharedGiftCatalog = this.giftCatalogCache;
      }

      if (activeMatchesTarget && this.state.roomMetadata && normalizedGifts.length > 0) {
        this.state.roomMetadata = {
          ...this.state.roomMetadata,
          availableGifts: normalizedGifts.map((g) => ({
            id: g.id,
            name: g.name,
            diamondCount: g.diamond_count,
            imageUrl: g.imageUrl,
          })),
        };
        this.broadcast({ type: 'room', payload: this.state.roomMetadata });
      }

      return {
        statusCode: 200,
        body: {
          ok: true,
          gifts: normalizedGifts,
          count: normalizedGifts.length,
          cached: false,
          fetchedAt,
          username: targetUsername,
          roomId: resolvedRoomId,
          error: null,
        },
      };
    } catch (err) {
      const classified = classifyGiftFetchError(err, targetUsername);
      return {
        statusCode: classified.statusCode,
        body: {
          ok: false,
          gifts: [],
          count: 0,
          cached: false,
          fetchedAt: this.giftCatalogCache?.fetchedAt ?? null,
          username: targetUsername,
          roomId: activeMatchesTarget ? this.state.roomId : null,
          error: classified.error,
        },
      };
    }
  }

  async checkLiveStatus(rawUsername: string): Promise<CheckStatusResult> {
    const sanitized = sanitizeUsername(rawUsername);
    if (!sanitized.ok) {
      return {
        username: rawUsername,
        checkedAt: Date.now(),
        isLive: false,
        roomId: null,
        roomMetadata: null,
        error: {
          code: 'INVALID_USERNAME',
          title: 'Usuário inválido',
          detail: sanitized.error,
        },
      };
    }

    const username = sanitized.username;

    // Fast-path only when actively connected via live WebSocket to this exact username
    const activeWsOpen = Boolean(
      (this.connection as unknown as { isConnected?: boolean } | null)?.isConnected,
    );
    if (
      activeWsOpen &&
      this.state.status === 'connected' &&
      this.state.username.toLowerCase() === username.toLowerCase() &&
      this.state.roomId
    ) {
      if (!IS_TEST_ENV) {
        void this.fetchAvailableGiftsCatalog({ username }).catch(() => {});
      }
      return {
        username: this.state.username || username,
        checkedAt: Date.now(),
        isLive: true,
        roomId: this.state.roomId,
        roomMetadata: this.state.roomMetadata,
        error: null,
      };
    }

    const probe = new TikTokLiveConnection(
      username,
      this.buildConnectionOptions({ processInitialData: false, enableExtendedGiftInfo: false }),
    );

    const withTimeout = <T,>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> =>
      new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => {
          reject(new Error(`ETIMEDOUT: Tempo limite excedido ao consultar ${label}.`));
        }, timeoutMs);
        (timer as unknown as { unref?: () => void })?.unref?.();
        promise.then(
          (val) => {
            clearTimeout(timer);
            resolve(val);
          },
          (err) => {
            clearTimeout(timer);
            reject(err);
          },
        );
      });

    try {
      // Step 1: Fast, zero-EulerStream check directly against TikTok's public api-live/user/room endpoint.
      const directApi = await this.fetchDirectTikTokApiLive(username);

      if (directApi?.outcome === 'live' && directApi.roomId) {
        if (!IS_TEST_ENV) {
          void this.fetchAvailableGiftsCatalog({ username }).catch(() => {});
        }
        return {
          username,
          checkedAt: Date.now(),
          isLive: true,
          roomId: directApi.roomId,
          roomMetadata: directApi.roomMetadata,
          error: null,
        };
      }

      if (directApi?.outcome === 'user_not_found') {
        return {
          username,
          checkedAt: Date.now(),
          isLive: false,
          roomId: null,
          roomMetadata: null,
          error: {
            code: 'USER_OFFLINE',
            title: `Perfil @${username} não encontrado no TikTok`,
            detail:
              'Verifique se o @usuário foi digitado exatamente como aparece no TikTok (sem espaços ou caracteres extras) e tente novamente.',
          },
        };
      }

      if (directApi?.outcome === 'offline') {
        return {
          username,
          checkedAt: Date.now(),
          isLive: false,
          roomId: null,
          roomMetadata: directApi.roomMetadata,
          error: {
            code: 'USER_OFFLINE',
            title: `@${username} está offline no momento`,
            detail:
              'Consulta real concluída: o perfil não possui uma transmissão ativa no TikTok neste instante.',
          },
        };
      }

      // Step 2: Direct API was inconclusive — fallback to library api-live + safe-redirect HTML scrape (still zero EulerStream).
      const [apiMetaResult, webMetaResult] = await Promise.allSettled([
        withTimeout(
          this.fetchPublicRoomMetadata(probe, username),
          4_500,
          'metadados da live',
        ),
        withTimeout(
          this.fetchDirectTikTokLiveWebMetadata(username),
          5_000,
          'página ao vivo do TikTok',
        ),
      ]);

      const apiMeta = apiMetaResult.status === 'fulfilled' ? apiMetaResult.value : null;
      const webMeta = webMetaResult.status === 'fulfilled' ? webMetaResult.value : null;

      // Step 3: Only invoke probe.fetchIsLive() as last resort if both direct sources failed AND Euler isn't rate-limited.
      let probeLive: boolean | null = null;
      let probeRejectedReason: unknown = null;
      const apiLiveConfirmed = Boolean(apiMeta && apiMeta.roomId && apiMeta.status === 2);
      const webLiveConfirmed = Boolean(webMeta && webMeta.isLive === true && webMeta.roomId);
      const apiExplicitlyOffline = apiMeta?.status === 4;
      const webExplicitlyOffline = webMeta?.isLive === false || webMeta?.status === 4;

      if (
        !apiLiveConfirmed &&
        !webLiveConfirmed &&
        !apiExplicitlyOffline &&
        !webExplicitlyOffline &&
        Date.now() >= this.eulerRateLimitedUntil
      ) {
        try {
          probeLive = Boolean(
            await withTimeout(probe.fetchIsLive(), 5_000, 'status ao vivo no TikTok'),
          );
        } catch (err) {
          probeRejectedReason = err;
        }
      }

      const isLive =
        apiLiveConfirmed ||
        webLiveConfirmed ||
        (probeLive === true && !(apiExplicitlyOffline && webExplicitlyOffline));

      const mergedMetadata: RoomMetadata | null =
        apiMeta || webMeta?.roomMetadata
          ? {
              ...(webMeta?.roomMetadata ?? apiMeta!),
              ...(apiMeta ?? {}),
              roomId: apiMeta?.roomId || webMeta?.roomId || webMeta?.roomMetadata?.roomId || '',
              title: apiMeta?.title || webMeta?.roomMetadata?.title || '',
              status:
                apiMeta?.status !== null && apiMeta?.status !== undefined
                  ? apiMeta.status
                  : (webMeta?.status ?? null),
              viewerCount:
                apiMeta?.viewerCount ?? webMeta?.roomMetadata?.viewerCount ?? null,
              owner: apiMeta?.owner ?? webMeta?.roomMetadata?.owner ?? null,
            }
          : null;

      if (!isLive) {
        if (
          !apiExplicitlyOffline &&
          !webExplicitlyOffline &&
          probeLive !== false &&
          probeRejectedReason
        ) {
          return {
            username,
            checkedAt: Date.now(),
            isLive: false,
            roomId: null,
            roomMetadata: mergedMetadata,
            error: classifyConnectorError(probeRejectedReason, username),
          };
        }

        return {
          username,
          checkedAt: Date.now(),
          isLive: false,
          roomId: null,
          roomMetadata: mergedMetadata,
          error: {
            code: 'USER_OFFLINE',
            title: `@${username} está offline no momento`,
            detail:
              'Consulta real concluída: o perfil não possui uma transmissão ativa no TikTok neste instante.',
          },
        };
      }

      const roomId =
        apiMeta?.roomId ||
        webMeta?.roomId ||
        (await withTimeout(probe.fetchRoomId(), 4_000, 'Room ID do TikTok').catch(() => '')) ||
        '';

      if (!IS_TEST_ENV) {
        void this.fetchAvailableGiftsCatalog({ username }).catch(() => {});
      }

      return {
        username,
        checkedAt: Date.now(),
        isLive: true,
        roomId: roomId || null,
        roomMetadata: mergedMetadata
          ? { ...mergedMetadata, roomId: mergedMetadata.roomId || roomId }
          : null,
        error: null,
      };
    } catch (err) {
      return {
        username,
        checkedAt: Date.now(),
        isLive: false,
        roomId: null,
        roomMetadata: null,
        error: classifyConnectorError(err, username),
      };
    }
  }

  async disconnect(
    reasonOrOpts?: string | { preserveDailyProfile?: boolean },
    opts?: { preserveDailyProfile?: boolean },
  ): Promise<SessionSnapshot> {
    const resolvedOpts =
      typeof reasonOrOpts === 'object' && reasonOrOpts !== null ? reasonOrOpts : opts;
    this.manualDisconnect = true;
    this.clearReconnectTimer();
    this.clearRoomHealthSyncTimer();
    this.reconnectAttempts = 0;
    this.consecutiveOfflineHealthProbes = 0;
    this.epoch += 1;
    const prev = this.connection;
    this.connection = null;

    if (prev) {
      try {
        await prev.disconnect();
      } catch {
        // Ignore teardown errors when closing an already closed socket
      }
    }

    if (resolvedOpts?.preserveDailyProfile) {
      this.persistCurrentDailyProfile();
    } else {
      // Discard volatile live events, metrics, and temporary dedup caches when the broadcast ends manually
      this.dailyProfiles.clear();
    }
    this.seenMsgIds.clear();
    this.seenPushEventIds.clear();
    this.giftComboTracker = {};
    this.comboGiftRecordId.clear();
    this.state.events = [];
    this.state.likeRankings = [];
    this.state.shareRankings = [];
    this.state.coinRankings = [];
    this.state.maxLoveCombo = null;
    this.state.recentGifts = [];
    this.state.recentFollowers = [];
    this.state.recentMembers = [];
    this.state.stats = createInitialStats();

    if (
      this.state.status === 'connected' ||
      this.state.status === 'connecting' ||
      this.state.status === 'reconnecting'
    ) {
      this.state.status = 'disconnected';
      this.state.connectedAt = null;
      this.pauseBattery(false);
      this.emitStatus();
      this.broadcast({ type: 'snapshot', payload: this.getSnapshot() });
    }

    return this.getSnapshot();
  }

  clearEvents(): SessionSnapshot {
    const keepViewers = this.state.stats.viewerCount;
    const todayKey = getCurrentDailyDateKey();
    this.state.dailyDateKey = todayKey;
    this.clearLikeRankingFlushTimer();
    this.giftComboTracker = {};
    this.comboGiftRecordId.clear();
    this.seenPushEventIds.clear();
    this.state.events = [];
    this.state.likeRankings = [];
    this.state.shareRankings = [];
    this.state.coinRankings = [];
    this.state.maxLoveCombo = null;
    this.state.recentGifts = [];
    this.state.recentFollowers = [];
    this.state.recentMembers = [];
    this.state.stats = {
      ...createInitialStats(),
      viewerCount: keepViewers,
    };
    this.persistCurrentDailyProfile();
    this.broadcast({
      type: 'cleared',
      payload: {
        stats: { ...this.state.stats },
        likeRankings: [],
        shareRankings: [],
        coinRankings: [],
        maxLoveCombo: null,
        recentGifts: [],
        recentFollowers: [],
        recentMembers: [],
      },
    });
    return this.getSnapshot();
  }

  processIncomingLike(
    rawData: Record<string, unknown>,
    now = Date.now(),
  ): { likeCount: number; totalLikeCount: number } | null {
    if (!rawData || typeof rawData !== 'object') return null;

    this.ensureDailyResetCurrent(now);
    const common = rawData.common as Record<string, unknown> | undefined;
    const likeDedupeKey = this.extractValidMsgDedupeKey('like', common?.msgId);
    if (likeDedupeKey && this.isDuplicateMsgId(likeDedupeKey)) return null;

    const user =
      extractUser(rawData.user) ??
      extractUser(rawData.sender) ??
      extractUser(rawData);
    const rawCountCandidates = [
      rawData.count,
      rawData.likeCount,
      rawData.like_count,
      rawData.deltaLikes,
    ];
    let likeCount = 0;
    for (const candidate of rawCountCandidates) {
      if (candidate === undefined || candidate === null) continue;
      const parsed = Math.round(Number(candidate) || 0);
      if (parsed > 0) {
        likeCount = parsed;
        break;
      }
    }

    const rawTotalCandidates = [
      rawData.total,
      rawData.totalLikeCount,
      rawData.total_like_count,
    ];
    let totalLikeCount = 0;
    for (const candidate of rawTotalCandidates) {
      if (candidate === undefined || candidate === null) continue;
      const parsed = Math.round(Number(candidate) || 0);
      if (parsed > 0) {
        totalLikeCount = parsed;
        break;
      }
    }

    if (likeCount <= 0 && totalLikeCount <= 0) return null;

    if (this.state.status === 'connected' && this.state.stats.viewerCount < 1) {
      this.state.stats.viewerCount = 1;
      this.syncAutoQuizLifecycle();
    }
    if (totalLikeCount > this.state.stats.totalLikeCount) {
      this.state.stats.totalLikeCount = totalLikeCount;
    }

    if (likeCount <= 0) {
      return { likeCount: 0, totalLikeCount };
    }

    this.state.stats.likeCount += likeCount;
    this.state.likeRankings = updateLikeRanking(
      this.state.likeRankings,
      user,
      likeCount,
      now,
    );
    this.persistCurrentDailyProfile(now);

    const shouldIncludeLikesNow = now - this.lastLikeRankingBroadcastAt >= LIKE_RANKING_COALESCE_MS;
    if (shouldIncludeLikesNow) {
      this.lastLikeRankingBroadcastAt = now;
      this.clearLikeRankingFlushTimer();
    } else {
      globalBandwidthMetrics.recordWsOptimizationHit('coalesced_frame');
      if (!this.likeRankingFlushTimer) {
        const delayMs = Math.max(250, LIKE_RANKING_COALESCE_MS - (now - this.lastLikeRankingBroadcastAt));
        this.likeRankingFlushTimer = setTimeout(() => {
          this.likeRankingFlushTimer = null;
          if (this.manualDisconnect || this.state.status !== 'connected') return;
          this.lastLikeRankingBroadcastAt = Date.now();
          // Emit a tiny ~1 KB delta instead of broadcasting the entire SessionSnapshot (50-175 KB)!
          this.broadcast({
            type: 'stats_delta',
            payload: {
              stats: { ...this.state.stats },
              likeRankings: this.state.likeRankings.slice(0, 20),
            },
          });
        }, delayMs);
        this.likeRankingFlushTimer.unref?.();
      }
    }

    this.pushEvent(
      'like',
      'like',
      `Enviou +${likeCount} curtida${likeCount === 1 ? '' : 's'}`,
      rawData,
      user,
      { likeCount, totalLikeCount },
      undefined,
      likeDedupeKey,
      shouldIncludeLikesNow ? { likes: true } : undefined,
    );

    return { likeCount, totalLikeCount };
  }

  /**
   * Processes a raw TikTok LIVE WebcastGiftMessage packet with exact incremental combo
   * accounting, batch `groupCount` multiplication, out-of-order monotonic protection,
   * duplicate suppression, and official catalog diamond fallback.
   */
  processIncomingGift(
    rawData: Record<string, unknown>,
    now = Date.now(),
  ): { deltaCount: number; deltaDiamonds: number; cumulativeCount: number } | null {
    if (!rawData || typeof rawData !== 'object') return null;

    this.ensureDailyResetCurrent(now);

    const common = rawData.common as Record<string, unknown> | undefined;
    const rawMsgId = common?.msgId;
    if (rawMsgId !== undefined && rawMsgId !== null) {
      const msgKey = String(rawMsgId).trim();
      if (msgKey && msgKey !== '0' && this.isDuplicateMsgId(`gift-${msgKey}`)) {
        return null;
      }
    }

    const user = extractUser(rawData.user);
    const gift = rawData.gift as Record<string, unknown> | undefined;
    const extendedGift = rawData.extendedGiftInfo as Record<string, unknown> | undefined;

    const giftIdNum = Math.max(0, Math.floor(Number(rawData.giftId ?? gift?.id ?? 0) || 0));

    const rawGroupId = rawData.groupId;
    const trimmedGroupId =
      typeof rawGroupId === 'string' || typeof rawGroupId === 'number'
        ? String(rawGroupId).trim()
        : '';
    // Protobuf int64 defaults to "0" when no real combo group exists
    const groupId =
      trimmedGroupId && trimmedGroupId !== '0' && !/^0+$/.test(trimmedGroupId)
        ? trimmedGroupId
        : undefined;

    const rawTypeCandidate = gift?.type ?? extendedGift?.type;
    const hasExplicitType =
      rawTypeCandidate !== undefined &&
      rawTypeCandidate !== null &&
      Number.isFinite(Number(rawTypeCandidate));
    const rawGiftType = hasExplicitType ? Math.floor(Number(rawTypeCandidate)) : undefined;

    const rawRepeatEndVal = rawData.repeatEnd;
    const hasExplicitRepeatEnd = rawRepeatEndVal !== undefined && rawRepeatEndVal !== null;
    const parsedRepeatEnd =
      typeof rawRepeatEndVal === 'boolean'
        ? rawRepeatEndVal
        : Number(rawRepeatEndVal) === 1;

    // On TikTok v3 WebcastGiftMessage, ONLY gift.type === 1 is streakable.
    // Non-streakable types (0, 2, 4...) may carry gift.combo === true while NEVER sending repeatEnd: 1.
    const isStreakable = hasExplicitType
      ? rawGiftType === 1
      : Boolean(groupId) || (hasExplicitRepeatEnd && !parsedRepeatEnd);
    const giftType = hasExplicitType ? rawGiftType! : isStreakable ? 1 : 0;
    const repeatEnd = isStreakable ? parsedRepeatEnd : true;

    // Protobuf int32 defaults to 0 (not undefined), so avoid `0 ?? comboCount` masking comboCount!
    const repeatNum = Number(rawData.repeatCount);
    const comboNum = Number(rawData.comboCount);
    const rawRepeatCount =
      Number.isFinite(repeatNum) && repeatNum > 0
        ? Math.floor(repeatNum)
        : Number.isFinite(comboNum) && comboNum > 0
          ? Math.floor(comboNum)
          : 1;

    const groupCountNum = Number(rawData.groupCount);
    const groupCount =
      Number.isFinite(groupCountNum) && groupCountNum > 0 ? Math.floor(groupCountNum) : 1;

    let giftName = String(gift?.name ?? extendedGift?.name ?? '').trim();
    const lowerName = giftName.toLowerCase();

    const cachedMatch = this.giftCatalogCache?.gifts.find(
      (g) => (giftIdNum > 0 && g.id === giftIdNum) || (lowerName && g.name.trim().toLowerCase() === lowerName),
    );
    const roomMatch = this.state.roomMetadata?.availableGifts?.find(
      (g) => (giftIdNum > 0 && g.id === giftIdNum) || (lowerName && g.name.trim().toLowerCase() === lowerName),
    );
    const fallbackMatch = OFFICIAL_TIKTOK_GIFTS_FALLBACK.find(
      (g) => (giftIdNum > 0 && g.id === giftIdNum) || (lowerName && g.name.trim().toLowerCase() === lowerName),
    );

    if (!giftName) {
      giftName =
        cachedMatch?.name ??
        roomMatch?.name ??
        fallbackMatch?.name ??
        `Presente #${giftIdNum || 0}`;
    }

    let diamondUnit = Math.max(
      0,
      Math.round(
        Number(
          gift?.diamondCount ??
            gift?.diamond_count ??
            extendedGift?.diamond_count ??
            extendedGift?.diamondCount ??
            0,
        ) || 0,
      ),
    );
    if (diamondUnit <= 0) {
      if (cachedMatch && cachedMatch.diamond_count > 0) {
        diamondUnit = cachedMatch.diamond_count;
      } else if (roomMatch && roomMatch.diamondCount > 0) {
        diamondUnit = roomMatch.diamondCount;
      } else if (fallbackMatch && fallbackMatch.diamond_count > 0) {
        diamondUnit = fallbackMatch.diamond_count;
      }
    }

    const giftImageObj = gift?.image as { urlList?: unknown } | undefined;
    const rawGiftImage =
      Array.isArray(giftImageObj?.urlList) && typeof giftImageObj.urlList[0] === 'string'
        ? isSafeImageUrl(giftImageObj.urlList[0])
        : null;
    const giftImageUrl =
      rawGiftImage ??
      cachedMatch?.imageUrl ??
      roomMatch?.imageUrl ??
      fallbackMatch?.imageUrl ??
      null;

    const comboDelta = resolveGiftComboDelta(
      this.giftComboTracker,
      {
        senderUniqueId: user?.uniqueId || user?.nickname || 'anon',
        giftId: giftIdNum > 0 ? giftIdNum : undefined,
        giftName,
        giftType,
        groupId,
        groupCount,
        repeatCount: rawRepeatCount,
        repeatEnd,
        diamondCount: diamondUnit * rawRepeatCount * groupCount,
        unitDiamonds: diamondUnit,
        timestamp: now,
      },
      0,
    );
    this.giftComboTracker = comboDelta.nextTracker;

    const cumulativeCount = comboDelta.cumulativeCount;
    const cumulativeDiamonds = comboDelta.unitDiamonds * cumulativeCount;

    if (comboDelta.deltaCount <= 0) {
      if (isStreakable && repeatEnd) {
        const activeRecordId = this.comboGiftRecordId.get(comboDelta.comboKey);
        this.comboGiftRecordId.delete(comboDelta.comboKey);
        if (activeRecordId) {
          const instanceKey = `${comboDelta.comboKey}#${activeRecordId}`;
          const existingEvt = this.state.events.find(
            (ev) => ev.type === 'gift' && ev.meta?.comboKey === instanceKey,
          );
          if (existingEvt && existingEvt.meta) {
            existingEvt.meta.repeatEnd = true;
            existingEvt.message = existingEvt.message.replace(/ \(combo em andamento\)$/, '');
          }
        }
      }
      return {
        deltaCount: 0,
        deltaDiamonds: 0,
        cumulativeCount,
      };
    }

    // Apply exact incremental delta immediately so dropped repeatEnd packets never lose gifts
    // and duplicate/out-of-order frames never double-count.
    this.state.stats.giftCount += comboDelta.deltaCount;
    this.state.stats.diamondCount += comboDelta.deltaDiamonds;
    if (this.state.status === 'connected' && this.state.stats.viewerCount < 1) {
      this.state.stats.viewerCount = 1;
      this.syncAutoQuizLifecycle();
    }
    if (comboDelta.deltaDiamonds > 0) {
      this.state.coinRankings = updateCoinRankingFromGift(
        this.state.coinRankings,
        user,
        comboDelta.deltaDiamonds,
        comboDelta.deltaCount,
        now,
      );
    }

    // Evaluate Highest Love/Gift Combo record ("Maior Combo de Amor")
    const comboEval = evaluateHighestLoveComboRecord(this.state.maxLoveCombo, {
      user,
      giftName,
      giftImageUrl,
      comboCount: cumulativeCount,
      diamondCount: cumulativeDiamonds,
      timestamp: now,
    });
    this.state.maxLoveCombo = comboEval.record;
    this.persistCurrentDailyProfile(now);

    let recordId: string;
    if (!isStreakable || comboDelta.isNewCombo || !this.comboGiftRecordId.has(comboDelta.comboKey)) {
      recordId = this.createEventId();
      if (isStreakable) {
        this.comboGiftRecordId.set(comboDelta.comboKey, recordId);
        if (this.comboGiftRecordId.size > 1000) {
          const oldest = this.comboGiftRecordId.keys().next().value;
          if (oldest) this.comboGiftRecordId.delete(oldest);
        }
      }
    } else {
      recordId = this.comboGiftRecordId.get(comboDelta.comboKey)!;
    }

    const giftRecord: RecentGiftRecord = {
      id: recordId,
      nickname: user?.nickname || user?.uniqueId || 'Espectador',
      uniqueId: user?.uniqueId || user?.nickname || 'anon',
      avatarUrl: user?.avatarUrl ?? null,
      giftName,
      giftImageUrl,
      repeatCount: cumulativeCount,
      diamondCount: cumulativeDiamonds,
      timestamp: now,
    };
    this.state.recentGifts = [
      giftRecord,
      ...this.state.recentGifts.filter((g) => g.id !== recordId),
    ].slice(0, 10);

    const comboInstanceKey = isStreakable ? `${comboDelta.comboKey}#${recordId}` : undefined;
    if (isStreakable && repeatEnd) {
      this.comboGiftRecordId.delete(comboDelta.comboKey);
    }

    const suffix = isStreakable && !repeatEnd ? ' (combo em andamento)' : '';
    const message = `Enviou ${giftName} ×${cumulativeCount}${
      cumulativeDiamonds > 0 ? ` (${cumulativeDiamonds} moedas)` : ''
    }${suffix}`;

    this.pushEvent(
      'gift',
      'gift',
      message,
      rawData,
      user,
      {
        giftId: giftIdNum,
        giftName,
        giftType,
        groupId,
        groupCount,
        repeatCount: cumulativeCount,
        repeatEnd,
        diamondCount: cumulativeDiamonds,
        unitDiamonds: comboDelta.unitDiamonds,
        deltaCount: comboDelta.deltaCount,
        deltaDiamonds: comboDelta.deltaDiamonds,
        comboKey: comboInstanceKey,
        giftImageUrl,
      },
      undefined,
      undefined,
      { coins: true, maxLoveCombo: true, recentGifts: true },
    );

    return {
      deltaCount: comboDelta.deltaCount,
      deltaDiamonds: comboDelta.deltaDiamonds,
      cumulativeCount,
    };
  }

  async connect(
    rawUsername: string,
    opts?: {
      processInitialData?: boolean;
      enableExtendedGiftInfo?: boolean;
      preserveSession?: boolean;
    },
  ): Promise<SessionSnapshot> {
    const sanitized = sanitizeUsername(rawUsername);
    if (!sanitized.ok) {
      const errObj: ConnectorDiagnosticError = {
        code: 'INVALID_USERNAME',
        title: 'Usuário inválido',
        detail: sanitized.error,
      };
      this.state.lastError = errObj;
      this.state.status = 'error';
      this.emitStatus();
      return this.getSnapshot();
    }

    const username = sanitized.username;
    const processInitialData = opts?.processInitialData ?? true;
    // Always keep enableExtendedGiftInfo false on WebSocket handshake so EulerStream's
    // Business Plan gift signing check never blocks connecting to a live stream.
    const enableExtendedGiftInfo = false;
    const preserveSession = Boolean(opts?.preserveSession);

    // Check daily turnover first and save any active same-day rankings before switching
    const dayRolledOver = this.ensureDailyResetCurrent();
    if (
      !dayRolledOver &&
      (this.state.likeRankings.length > 0 ||
        this.state.coinRankings.length > 0 ||
        this.state.quiz.scorerRankings.length > 0 ||
        this.state.maxLoveCombo)
    ) {
      this.persistCurrentDailyProfile();
    }

    const sameUsernameOnSameDay =
      !dayRolledOver &&
      this.state.username.toLowerCase() === username.toLowerCase();

    this.manualDisconnect = false;
    this.clearReconnectTimer();
    this.clearRoomHealthSyncTimer();
    if (!preserveSession) {
      this.reconnectAttempts = 0;
      this.manualQuizPause = false;
    }

    // Close any previous live connection cleanly
    this.epoch += 1;
    const currentEpoch = this.epoch;
    if (!preserveSession && !sameUsernameOnSameDay) {
      this.seenMsgIds.clear();
      this.seenPushEventIds.clear();
      this.giftComboTracker = {};
      this.comboGiftRecordId.clear();
    }
    this.lastSystemErrorKey = '';
    this.lastSystemErrorAt = 0;

    if (this.connection) {
      const oldConn = this.connection;
      this.connection = null;
      try {
        await oldConn.disconnect();
      } catch {
        // Ignore teardown error
      }
    }

    if (preserveSession) {
      this.state = {
        ...this.state,
        status: 'reconnecting',
        username,
        lastError: null,
      };
    } else {
      this.clearAllQuizTimers();
      this.clearRoundVoters();
      const todayKey = getCurrentDailyDateKey();
      this.state = {
        status: 'connecting',
        username,
        roomId: null,
        connectedAt: null,
        dailyDateKey: todayKey,
        options: {
          processInitialData,
          enableExtendedGiftInfo,
        },
        roomMetadata: null,
        stats: createInitialStats(),
        topGifters: [],
        likeRankings: [],
        shareRankings: [],
        coinRankings: [],
        maxLoveCombo: null,
        recentGifts: [],
        recentFollowers: [],
        recentMembers: [],
        quiz: {
          ...this.cloneQuizState(),
          phase: 'idle',
          autoLoop: false,
          waitingForViewers: false,
          roundActive: false,
          roundStartedAt: null,
          roundEndsAt: null,
          revealEndsAt: null,
          intermissionEndsAt: null,
          votes: [0, 0, 0],
          totalVotes: 0,
          revealed: false,
          lastOutcome: null,
          villainReaction: null,
          lastVoter: null,
        },
        events: [],
        lastError: null,
      };
      // Restore same-day rankings & stats bound to this account ID so multiple lives on the same day
      // (even across different TikTok handles on the same account) continue seamlessly until midnight!
      this.restoreDailyProfile(username);
    }

    this.broadcast({ type: 'snapshot', payload: this.getSnapshot() });

    const conn = new TikTokLiveConnection(
      username,
      this.buildConnectionOptions({ processInitialData, enableExtendedGiftInfo }),
    );
    this.connection = conn;

    this.attachListeners(conn, currentEpoch, username);

    try {
      // Fast, zero-EulerStream pre-check against TikTok's public api-live/user/room endpoint.
      const directPre = await this.fetchDirectTikTokApiLive(username).catch(() => null);
      if (directPre?.outcome === 'user_not_found') {
        throw new Error('user_not_found (19881007)');
      }
      if (directPre?.outcome === 'offline') {
        const recentlyConfirmedOnline =
          preserveSession &&
          Boolean(this.state.roomId) &&
          this.reconnectAttempts <= 2 &&
          Date.now() - this.lastConfirmedOnlineAt < 90_000;
        if (!recentlyConfirmedOnline) {
          throw new Error('UserOfflineError: user is not live (status 4)');
        }
      }
      if (directPre?.outcome === 'live') {
        this.consecutiveOfflineHealthProbes = 0;
        this.lastConfirmedOnlineAt = Date.now();
      }

      // Only fallback to library api-live / HTML scrape if direct api-live was inconclusive
      const apiPre =
        directPre?.roomMetadata ??
        (await Promise.race([
          this.fetchPublicRoomMetadata(conn, username),
          new Promise<null>((resolve) => {
            const t = setTimeout(() => resolve(null), 3_500);
            (t as unknown as { unref?: () => void })?.unref?.();
          }),
        ]).catch(() => null));

      let webPre: ParsedTikTokWebLiveSnapshot | null = null;
      if (!apiPre || !apiPre.roomId) {
        webPre = await this.fetchDirectTikTokLiveWebMetadata(username).catch(() => null);
      } else {
        globalBandwidthMetrics.recordServiceInitiatedCall({
          service: 'tiktok_html',
          operation: 'scrape_live_html',
          throttledSkip: true,
        });
      }
      const preMetadata: RoomMetadata | null =
        apiPre || webPre?.roomMetadata
          ? {
              ...(webPre?.roomMetadata ?? apiPre!),
              ...(apiPre ?? {}),
              roomId: apiPre?.roomId || webPre?.roomId || webPre?.roomMetadata?.roomId || '',
              title: apiPre?.title || webPre?.roomMetadata?.title || '',
              status:
                apiPre?.status !== null && apiPre?.status !== undefined
                  ? apiPre.status
                  : (webPre?.status ?? null),
              viewerCount:
                apiPre?.viewerCount ?? webPre?.roomMetadata?.viewerCount ?? null,
              owner: apiPre?.owner ?? webPre?.roomMetadata?.owner ?? null,
            }
          : null;

      if (this.epoch !== currentEpoch) {
        return this.getSnapshot();
      }
      if (preMetadata) {
        this.state.roomMetadata = preMetadata;
        if (preMetadata.roomId) this.state.roomId = preMetadata.roomId;
        if (preMetadata.viewerCount !== null) {
          this.state.stats.viewerCount = preMetadata.viewerCount;
        }
        if (preMetadata.status === 2) {
          this.consecutiveOfflineHealthProbes = 0;
          this.lastConfirmedOnlineAt = Date.now();
        }
        this.broadcast({ type: 'room', payload: preMetadata });
      }

      const connectedState = await conn.connect(preMetadata?.roomId || undefined);
      if (this.epoch !== currentEpoch) {
        try {
          await conn.disconnect();
        } catch {
          // Stale connection
        }
        return this.getSnapshot();
      }

      const roomId = connectedState.roomId || conn.roomId || preMetadata?.roomId || '';
      const metadata = preMetadata
        ? { ...preMetadata, roomId: preMetadata.roomId || roomId }
        : await this.fetchPublicRoomMetadata(conn, username, roomId);

      this.reconnectAttempts = 0;
      this.consecutiveOfflineHealthProbes = 0;
      this.lastConfirmedOnlineAt = Date.now();
      this.state.status = 'connected';
      this.state.roomId = roomId;
      this.state.connectedAt = Date.now();
      this.state.roomMetadata = metadata;
      this.state.lastError = null;
      if (metadata?.viewerCount !== null && metadata?.viewerCount !== undefined && this.state.stats.viewerCount === 0) {
        this.state.stats.viewerCount = metadata.viewerCount;
      }

      this.emitStatus();
      this.broadcast({ type: 'room', payload: metadata });
      this.pushEvent(
        'system',
        'connected',
        preserveSession
          ? `Reconectado automaticamente à live de @${username} (Room ID: ${roomId || 'desconhecido'}).`
          : `Conectado à live de @${username} (Room ID: ${roomId || 'desconhecido'}).`,
        { roomId, hasRoomMetadata: Boolean(metadata), reconnected: preserveSession },
      );

      this.startRoomHealthSyncTimer(username);

      // Give initial WebSocket frames (ROOM_USER viewer count, initial chats/likes/gifts) 450ms to flush
      // so HTTP callers receive a populated snapshot immediately.
      if (!IS_TEST_ENV) {
        await new Promise((resolve) => setTimeout(resolve, 450));
      }

      // Auto-start quiz immediately if >= 1 viewer is already in the live, or wait for viewers
      this.syncAutoQuizLifecycle();

      // Non-blocking warm-up of official gift catalog for the active room
      if (!IS_TEST_ENV) {
        void this.fetchAvailableGiftsCatalog({ refresh: true, username }).catch(() => {
          // Never disturb active WebSocket live connection if gift catalog endpoint fails
        });
      }

      return this.getSnapshot();
    } catch (err) {
      if (this.epoch !== currentEpoch) {
        return this.getSnapshot();
      }

      this.connection = null;
      const diagnostic = classifyConnectorError(err, username);

      // If TikTok's official public API already confirmed the user is LIVE (status === 2 with roomId)
      // and only the secondary WebSocket sign handshake timed out or hit a serverless IP rate limit,
      // keep the session connected with verified room metadata and schedule background WebSocket retry.
      const confirmedLiveMeta =
        this.state.roomMetadata &&
        this.state.roomMetadata.roomId &&
        this.state.roomMetadata.status === 2
          ? this.state.roomMetadata
          : null;

      if (
        confirmedLiveMeta &&
        diagnostic.code !== 'USER_OFFLINE' &&
        diagnostic.code !== 'INVALID_USERNAME'
      ) {
        const roomId = confirmedLiveMeta.roomId;
        this.connection = conn;
        this.reconnectAttempts = 0;
        this.state.status = 'connected';
        this.state.roomId = roomId;
        this.state.connectedAt = this.state.connectedAt || Date.now();
        const isEulerRateLimited =
          diagnostic.code === 'SIGN_RATE_LIMIT' ||
          /rate.?limit|429|too many connections/i.test(diagnostic.rawMessage || '');
        if (isEulerRateLimited) {
          this.eulerRateLimitedUntil = Date.now() + this.computeEulerCooldownMs(diagnostic.rawMessage);
          this.state.lastError = {
            code: 'SIGN_RATE_LIMIT',
            title: 'Limite temporário do servidor de assinatura TikTok (EulerStream)',
            detail: this.resolveEulerSignApiKey()
              ? 'A chave EULER_SIGN_API_KEY atingiu o limite temporário. Os eventos em tempo real serão retomados automaticamente assim que a janela liberar.'
              : 'O IP compartilhado do servidor atingiu o limite diário gratuito do EulerStream. Configure a variável EULER_SIGN_API_KEY nas variáveis de ambiente do servidor para receber curtidas, comentários e presentes sem bloqueios.',
            rawMessage: diagnostic.rawMessage,
          };
        } else {
          this.state.lastError = null;
        }
        if (this.state.stats.viewerCount < 1) {
          this.state.stats.viewerCount = Math.max(1, confirmedLiveMeta.viewerCount ?? 1);
        }
        this.emitStatus();
        this.broadcast({ type: 'room', payload: confirmedLiveMeta });
        this.pushEvent(
          'system',
          'connected',
          `Conectado à live de @${username} (Room ID: ${roomId}).`,
          { roomId, hasRoomMetadata: true, fallbackFromSignHandshake: diagnostic.code },
        );
        this.startRoomHealthSyncTimer(username);
        this.syncAutoQuizLifecycle();
        if (!IS_TEST_ENV) {
          void this.fetchUnsignedWebcastRoomInfo(conn, roomId)
            .then((unsignedInfo) => {
              if (!unsignedInfo || this.epoch !== currentEpoch) return;
              if (this.state.roomMetadata) {
                this.state.roomMetadata = {
                  ...this.state.roomMetadata,
                  title: unsignedInfo.title || this.state.roomMetadata.title,
                  viewerCount: unsignedInfo.viewerCount ?? this.state.roomMetadata.viewerCount,
                  totalUserCount:
                    unsignedInfo.totalUserCount ?? this.state.roomMetadata.totalUserCount,
                  likeCount: unsignedInfo.likeCount ?? this.state.roomMetadata.likeCount,
                };
                if (unsignedInfo.viewerCount !== null) {
                  this.state.stats.viewerCount = unsignedInfo.viewerCount;
                }
                if (unsignedInfo.likeCount !== null && unsignedInfo.likeCount > this.state.stats.totalLikeCount) {
                  this.state.stats.totalLikeCount = unsignedInfo.likeCount;
                }
                this.broadcast({ type: 'room', payload: this.state.roomMetadata });
              }
            })
            .catch(() => {});
          void this.fetchAvailableGiftsCatalog({ refresh: true, username }).catch(() => {});
        }
        return this.getSnapshot();
      }

      if (
        diagnostic.code === 'SIGN_RATE_LIMIT' ||
        /rate.?limit|429|too many connections/i.test(diagnostic.rawMessage || '')
      ) {
        this.eulerRateLimitedUntil = Date.now() + this.computeEulerCooldownMs(diagnostic.rawMessage);
      }

      this.state.status = 'error';
      this.state.lastError = diagnostic;
      this.emitStatus();
      this.pushEvent(
        'system',
        'error',
        `${diagnostic.title}: ${diagnostic.rawMessage ?? diagnostic.detail}`,
        {
          code: diagnostic.code,
          rawMessage: diagnostic.rawMessage,
        },
      );

      if (
        preserveSession &&
        !this.manualDisconnect &&
        diagnostic.code !== 'INVALID_USERNAME'
      ) {
        if (diagnostic.code === 'SIGN_RATE_LIMIT') {
          this.scheduleAutoReconnect(username, 15_000);
        } else if (diagnostic.code === 'USER_OFFLINE') {
          if (this.reconnectAttempts < 4) {
            this.scheduleAutoReconnect(username, 4_000);
          }
        } else {
          this.scheduleAutoReconnect(username);
        }
      }

      return this.getSnapshot();
    }
  }

  private scheduleAutoReconnect(username: string, overrideDelayMs?: number): void {
    if (this.manualDisconnect) return;
    const maxAttempts = 60;
    if (this.reconnectAttempts >= maxAttempts) {
      this.clearRoomHealthSyncTimer();
      this.state.status = 'disconnected';
      this.emitStatus();
      this.pauseBattery(false);
      return;
    }
    const delaysMs = [1200, 2500, 4000, 6000, 9000, 12000, 15000];
    const delayMs =
      typeof overrideDelayMs === 'number' && overrideDelayMs >= 0
        ? overrideDelayMs
        : delaysMs[Math.min(this.reconnectAttempts, delaysMs.length - 1)];
    this.reconnectAttempts += 1;
    this.state.status = 'reconnecting';
    this.emitStatus();
    this.clearReconnectTimer();
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.manualDisconnect) return;
      void this.connect(username, {
        ...this.state.options,
        preserveSession: true,
      });
    }, delayMs);
    (this.reconnectTimer as unknown as { unref?: () => void })?.unref?.();
  }

  private attachListeners(
    conn: TikTokLiveConnection,
    epoch: number,
    username: string,
  ): void {
    const isStale = () => this.epoch !== epoch;

    conn.on(WebcastEvent.CHAT, (data) => {
      if (isStale()) return;
      this.lastFrameAt = Date.now();
      this.ensureDailyResetCurrent();
      const chatDedupeKey = this.extractValidMsgDedupeKey('chat', data.common?.msgId);
      if (chatDedupeKey && this.isDuplicateMsgId(chatDedupeKey)) return;
      const user = extractUser(data.user);
      const comment = data.content || '';
      this.state.stats.chatCount += 1;
      if (this.state.status === 'connected' && this.state.stats.viewerCount < 1) {
        this.state.stats.viewerCount = 1;
        this.syncAutoQuizLifecycle();
      }
      const quizUpdated = this.recordChatVote(comment, user);
      this.pushEvent(
        'chat',
        'chat',
        comment,
        data,
        user,
        undefined,
        undefined,
        chatDedupeKey,
        quizUpdated ? { quiz: true } : undefined,
      );
    });

    conn.on(WebcastEvent.GIFT, (data) => {
      if (isStale()) return;
      this.lastFrameAt = Date.now();
      this.processIncomingGift(data as unknown as Record<string, unknown>);
    });

    conn.on(WebcastEvent.LIKE, (data) => {
      if (isStale()) return;
      this.lastFrameAt = Date.now();
      this.processIncomingLike(data as unknown as Record<string, unknown>);
    });

    conn.on(WebcastEvent.MEMBER, (data) => {
      if (isStale()) return;
      this.lastFrameAt = Date.now();
      const memberDedupeKey = this.extractValidMsgDedupeKey('member', data.common?.msgId);
      if (memberDedupeKey && this.isDuplicateMsgId(memberDedupeKey)) return;
      const user = extractUser(data.user);
      const memberCount = Number(data.memberCount ?? 0);
      this.state.stats.memberCount += 1;
      if (memberCount > 0) {
        this.state.stats.viewerCount = memberCount;
      } else if (this.state.status === 'connected' && this.state.stats.viewerCount < 1) {
        this.state.stats.viewerCount = 1;
      }
      const memberRecord: RecentMemberRecord = {
        id: this.createEventId(memberDedupeKey),
        nickname: user?.nickname || user?.uniqueId || 'Espectador',
        uniqueId: user?.uniqueId || user?.nickname || 'espectador',
        avatarUrl: user?.avatarUrl ?? null,
        timestamp: Date.now(),
      };
      this.state.recentMembers = [
        memberRecord,
        ...this.state.recentMembers.filter((m) => m.id !== memberRecord.id),
      ].slice(0, 10);
      this.pushEvent(
        'member',
        'member',
        'Entrou na live',
        data,
        user,
        { memberCount },
        undefined,
        memberDedupeKey,
        { recentMembers: true },
      );
      this.syncAutoQuizLifecycle();
    });

    conn.on(WebcastEvent.FOLLOW, (data) => {
      if (isStale()) return;
      const now = Date.now();
      this.lastFrameAt = now;
      this.ensureDailyResetCurrent(now);
      const user = extractUser(data.user);
      const followDedupeKey = this.extractValidMsgDedupeKey('follow', data.common?.msgId);
      if (followDedupeKey && this.isDuplicateMsgId(followDedupeKey)) return;
      this.state.stats.followCount += 1;
      this.persistCurrentDailyProfile(now);
      if (this.state.status === 'connected' && this.state.stats.viewerCount < 1) {
        this.state.stats.viewerCount = 1;
        this.syncAutoQuizLifecycle();
      }
      const followerRecord: RecentFollowerRecord = {
        id: this.createEventId(followDedupeKey),
        nickname: user?.nickname || user?.uniqueId || 'Novo seguidor',
        uniqueId: user?.uniqueId || user?.nickname || 'seguidor',
        avatarUrl: user?.avatarUrl ?? null,
        timestamp: now,
      };
      this.state.recentFollowers = [
        followerRecord,
        ...this.state.recentFollowers.filter((f) => f.id !== followerRecord.id),
      ].slice(0, 10);
      this.pushEvent(
        'social',
        'follow',
        'Começou a seguir o apresentador',
        data,
        user,
        { socialAction: 'follow' },
        undefined,
        followDedupeKey,
        { recentFollowers: true },
      );
    });

    conn.on(WebcastEvent.SHARE, (data) => {
      if (isStale()) return;
      const now = Date.now();
      this.lastFrameAt = now;
      this.ensureDailyResetCurrent(now);
      const shareDedupeKey = this.extractValidMsgDedupeKey('share', data.common?.msgId);
      if (shareDedupeKey && this.isDuplicateMsgId(shareDedupeKey)) return;
      const user = extractUser(data.user);
      this.state.stats.shareCount += 1;
      if (user) {
        this.state.shareRankings = updateShareRanking(
          this.state.shareRankings ?? [],
          user,
          1,
          now,
        );
      }
      this.persistCurrentDailyProfile(now);
      if (this.state.status === 'connected' && this.state.stats.viewerCount < 1) {
        this.state.stats.viewerCount = 1;
        this.syncAutoQuizLifecycle();
      }
      this.pushEvent(
        'social',
        'share',
        'Compartilhou a live',
        data,
        user,
        {
          socialAction: 'share',
        },
        undefined,
        shareDedupeKey,
        { shares: true },
      );
    });

    conn.on(WebcastEvent.ROOM_USER, (data) => {
      if (isStale()) return;
      const now = Date.now();
      this.lastFrameAt = now;
      this.ensureDailyResetCurrent(now);
      const viewerCount = Math.max(0, Number(data.total ?? 0));
      const prevViewerCount = this.state.stats.viewerCount;
      this.state.stats.viewerCount = viewerCount;

      const ranksList = Array.isArray(data.ranks) ? data.ranks : [];
      const topGifters: TopGifter[] = ranksList.slice(0, 20).map((entry, idx) => {
        const u = extractUser(entry.user);
        return {
          rank: Number(entry.rank || idx + 1),
          uniqueId: u?.uniqueId ?? `usuario_${idx + 1}`,
          nickname: u?.nickname ?? u?.uniqueId ?? `Usuário ${idx + 1}`,
          coinCount: Number(entry.score ?? 0),
          avatarUrl: u?.avatarUrl ?? null,
        };
      });

      this.state.topGifters = topGifters;

      if (viewerCount !== prevViewerCount) {
        this.pushEvent(
          'roomUser',
          'roomUser',
          `Contagem de espectadores atualizada: ${viewerCount}`,
          data,
          undefined,
          { viewerCount },
          topGifters,
        );
      } else {
        globalBandwidthMetrics.recordWsOptimizationHit('coalesced_frame');
      }

      // Auto-pause if viewers hit 0; auto-start/resume if >= 1 viewer is watching
      this.syncAutoQuizLifecycle();
    });

    conn.on(WebcastEvent.QUESTION_NEW, (data) => {
      if (isStale()) return;
      const user = extractUser(data.data?.user);
      const text = data.data?.content || 'Nova pergunta enviada';
      this.pushEvent('chat', 'questionNew', `Pergunta: ${text}`, data, user);
    });

    conn.on(WebcastEvent.EMOTE, (data) => {
      if (isStale()) return;
      const user = extractUser(data.user);
      const emoteId = data.emoteList?.[0]?.emoteId ?? 'emote';
      this.pushEvent('chat', 'emote', `Enviou figurinha (${emoteId})`, data, user);
    });

    conn.on(WebcastEvent.ENVELOPE, (data) => {
      if (isStale()) return;
      const env = data.envelopeInfo;
      const sender = env?.sendUserName || 'Espectador';
      const diamonds = Number(env?.diamondCount ?? 0);
      this.pushEvent(
        'gift',
        'envelope',
        `${sender} enviou um Baú do Tesouro (${diamonds} diamantes)`,
        data,
      );
    });

    conn.on(WebcastEvent.STREAM_END, ({ action }) => {
      if (isStale()) return;
      this.clearReconnectTimer();
      this.clearRoomHealthSyncTimer();
      const reason =
        action === ControlAction.CONTROL_ACTION_STREAM_SUSPENDED
          ? 'A live foi encerrada pela moderação da plataforma.'
          : 'A live foi encerrada pelo apresentador.';
      this.state.status = 'disconnected';
      this.state.connectedAt = null;
      this.state.lastError = {
        code: 'STREAM_ENDED',
        title: `Transmissão de @${username} encerrada`,
        detail: reason,
      };
      this.pauseBattery(false);
      this.emitStatus();
      this.pushEvent('system', 'streamEnd', reason, { action });
    });

    conn.on(ControlEvent.DISCONNECTED, ({ code, reason }) => {
      if (isStale()) return;
      if (this.state.status === 'connected') {
        this.state.connectedAt = null;
        if (!this.manualDisconnect) {
          this.state.status = 'reconnecting';
          this.emitStatus();
          this.pushEvent(
            'system',
            'disconnected',
            `Conexão oscilou (código ${code}${reason ? ` — ${reason}` : ''}). Tentando reconectar automaticamente mantendo o placar...`,
            { code, reason },
          );
          this.scheduleAutoReconnect(username);
        } else {
          this.state.status = 'disconnected';
          this.emitStatus();
          this.pauseBattery(false);
          this.pushEvent(
            'system',
            'disconnected',
            `Conexão encerrada (código ${code}${reason ? ` — ${reason}` : ''}).`,
            { code, reason },
          );
        }
      }
    });

    conn.on(ControlEvent.ERROR, ({ info, exception }) => {
      if (isStale()) return;
      // Avoid emitting redundant error rows while initial connect() promise is handling its own rejection
      if (this.state.status === 'connecting' || this.state.status === 'reconnecting') return;
      const errText =
        exception instanceof Error ? exception.message : info || 'Erro interno no conector.';
      const now = Date.now();
      if (errText === this.lastSystemErrorKey && now - this.lastSystemErrorAt < 3000) {
        return;
      }
      this.lastSystemErrorKey = errText;
      this.lastSystemErrorAt = now;
      this.pushEvent('system', 'error', `Aviso do conector: ${errText}`, {
        info,
        exception: exception instanceof Error ? exception.message : String(exception ?? ''),
      });
    });
  }
}
