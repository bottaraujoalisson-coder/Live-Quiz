export type LiveConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'reconnecting'
  | 'connected'
  | 'disconnected'
  | 'error';

export type LiveEventCategory =
  | 'chat'
  | 'gift'
  | 'like'
  | 'member'
  | 'social'
  | 'roomUser'
  | 'system';

export type EventFilterType = 'all' | 'chat' | 'gift' | 'like' | 'member' | 'social';

export interface LiveEventUser {
  uniqueId: string;
  nickname: string;
  userId?: string;
  avatarUrl?: string | null;
  isModerator?: boolean;
  isSubscriber?: boolean;
}

export interface LiveEventItem {
  id: string;
  type: LiveEventCategory;
  eventName: string;
  timestamp: number;
  user?: LiveEventUser;
  message: string;
  meta?: {
    giftId?: number;
    giftName?: string;
    giftType?: number;
    groupId?: string;
    groupCount?: number;
    repeatCount?: number;
    repeatEnd?: boolean;
    diamondCount?: number;
    unitDiamonds?: number;
    deltaCount?: number;
    deltaDiamonds?: number;
    comboKey?: string;
    giftImageUrl?: string | null;
    likeCount?: number;
    totalLikeCount?: number;
    viewerCount?: number;
    memberCount?: number;
    socialAction?: string;
  };
  raw?: unknown;
}

export interface TopGifter {
  rank: number;
  uniqueId: string;
  nickname: string;
  coinCount: number;
  avatarUrl?: string | null;
}

export type RankMovementDirection = 'up' | 'down' | 'same' | 'new';

export interface LikeRankingEntry {
  rank: number;
  previousRank?: number | null;
  rankDirection?: RankMovementDirection;
  userKey: string;
  uniqueId: string;
  nickname: string;
  avatarUrl: string | null;
  likeCount: number;
  eventsCount: number;
  lastUpdatedAt: number;
}

export interface CoinRankingEntry {
  rank: number;
  previousRank?: number | null;
  rankDirection?: RankMovementDirection;
  userKey: string;
  uniqueId: string;
  nickname: string;
  avatarUrl: string | null;
  coins: number;
  officialCoins: number;
  sessionCoins: number;
  giftCount: number;
  lastUpdatedAt: number;
}

export interface ShareRankingEntry {
  rank: number;
  previousRank?: number | null;
  rankDirection?: RankMovementDirection;
  userKey: string;
  uniqueId: string;
  nickname: string;
  avatarUrl: string | null;
  shareCount: number;
  lastUpdatedAt: number;
}

export interface HighestLoveComboRecord {
  userKey: string;
  uniqueId: string;
  nickname: string;
  avatarUrl: string | null;
  giftName: string;
  giftImageUrl: string | null;
  comboCount: number;
  diamondCount: number;
  updatedAt: number;
}

export interface SimultaneousBattleSnapshot {
  active: boolean;
  battleId: number;
  phase: 'idle' | 'clashing' | 'winner';
  heroPoints: number;
  villainPoints: number;
  startedAt: number | null;
  endsAt: number | null;
  remainingMs: number;
  winner: 'hero' | 'villain' | 'tie' | null;
  lastHeroContributor: string | null;
  lastVillainContributor: string | null;
}

export interface RoomOwnerSummary {
  uniqueId: string;
  nickname: string;
  bio: string;
  avatarUrl: string | null;
  followerCount: number | null;
  followingCount: number | null;
}

export interface AvailableGiftItem {
  id: number;
  name: string;
  diamondCount: number;
  imageUrl: string | null;
}

export interface RoomMetadata {
  roomId: string;
  title: string;
  status: number | null;
  createTime: number | null;
  viewerCount: number | null;
  totalUserCount: number | null;
  likeCount: number | null;
  hlsUrl: string | null;
  flvUrl: string | null;
  owner: RoomOwnerSummary | null;
  availableGifts: AvailableGiftItem[];
  rawRoomInfo?: unknown;
}

export interface SessionStats {
  viewerCount: number;
  chatCount: number;
  likeCount: number;
  totalLikeCount: number;
  giftCount: number;
  diamondCount: number;
  memberCount: number;
  followCount: number;
  shareCount: number;
  totalEvents: number;
}

export interface ConnectorDiagnosticError {
  code:
    | 'INVALID_USERNAME'
    | 'USER_OFFLINE'
    | 'SIGN_RATE_LIMIT'
    | 'SIGN_ERROR'
    | 'NETWORK_ERROR'
    | 'STREAM_ENDED'
    | 'UNKNOWN';
  title: string;
  detail: string;
  rawMessage?: string;
}

export interface CheckStatusResult {
  username: string;
  checkedAt: number;
  isLive: boolean;
  roomId: string | null;
  roomMetadata: RoomMetadata | null;
  syncToken?: string | null;
  syncExpiresAt?: number | null;
  error?: ConnectorDiagnosticError | null;
}

export interface QuizQuestion {
  id: string;
  category: string;
  question: string;
  options: [string, string, string];
  correctOption: 0 | 1 | 2;
  createdAt?: string;
  source?: 'saved' | 'local' | 'supabase';
}

export interface QuizLastVoter {
  nickname: string;
  giftName: string;
  optionIndex: 0 | 1 | 2;
  count: number;
  timestamp: number;
}

export interface QuizScorerEntry {
  rank: number;
  userKey: string;
  uniqueId: string;
  nickname: string;
  avatarUrl: string | null;
  correctCount: number;
  correctGifts: number;
  lastUpdatedAt: number;
}

export interface QuizVillainReaction {
  mood: 'happy' | 'angry';
  text: string;
}

export interface RecentGiftRecord {
  id: string;
  nickname: string;
  uniqueId: string;
  avatarUrl: string | null;
  giftName: string;
  giftImageUrl: string | null;
  repeatCount: number;
  diamondCount: number;
  timestamp: number;
}

export interface RecentFollowerRecord {
  id: string;
  nickname: string;
  uniqueId: string;
  avatarUrl: string | null;
  timestamp: number;
}

export interface RecentMemberRecord {
  id: string;
  nickname: string;
  uniqueId: string;
  avatarUrl: string | null;
  timestamp: number;
}

export type QuizPhase = 'idle' | 'question' | 'reveal' | 'intermission';
export type QuizTtsVoiceName = 'antonio_normal' | 'antonio_grave' | 'antonio_animado';
export type QuizTtsMode = 'question' | 'villain_happy' | 'villain_angry' | 'ranking';

export interface QuizRankingAnnouncement {
  id: number;
  text: string;
  createdAt: number;
}

export type GiftSlotIndex = 0 | 1 | 2;

export interface LiveQuizState {
  serverNow: number;
  phase: QuizPhase;
  autoLoop: boolean;
  paused?: boolean;
  pausedRemainingSec?: number | null;
  waitingForViewers: boolean;
  poolSize: number;
  roundId: number;
  roundDurationSec: number;
  roundStartedAt: number | null;
  roundEndsAt: number | null;
  roundActive: boolean;
  revealDurationSec: number;
  revealEndsAt: number | null;
  batteryNumber: number;
  batteryIndex: number;
  batterySize: number;
  intermissionDurationSec: number;
  intermissionEndsAt: number | null;
  rankingAnnouncement: QuizRankingAnnouncement | null;
  activeQuestion: QuizQuestion;
  upcomingQuestionText?: string | null;
  votes: [number, number, number];
  totalVotes: number;
  revealed: boolean;
  heroesScore: number;
  villainScore: number;
  heroesBatteriesWon: number;
  villainBatteriesWon: number;
  heroesTotalRounds: number;
  villainTotalRounds: number;
  lastBatteryWinner: 'heroes' | 'villain' | 'draw' | null;
  lastOutcome: 'heroes' | 'villain' | null;
  villainReaction: QuizVillainReaction | null;
  scorerRankings: QuizScorerEntry[];
  giftMatchers: [string, string, string];
  giftOrder: [GiftSlotIndex, GiftSlotIndex, GiftSlotIndex];
  lastVoter: QuizLastVoter | null;
}

export interface SessionSnapshot {
  status: LiveConnectionStatus;
  username: string;
  roomId: string | null;
  connectedAt: number | null;
  dailyDateKey?: string;
  options: {
    processInitialData: boolean;
    enableExtendedGiftInfo: boolean;
  };
  roomMetadata: RoomMetadata | null;
  stats: SessionStats;
  topGifters: TopGifter[];
  likeRankings: LikeRankingEntry[];
  shareRankings?: ShareRankingEntry[];
  coinRankings: CoinRankingEntry[];
  maxLoveCombo?: HighestLoveComboRecord | null;
  recentGifts: RecentGiftRecord[];
  recentFollowers: RecentFollowerRecord[];
  recentMembers: RecentMemberRecord[];
  quiz: LiveQuizState;
  events: LiveEventItem[];
  lastError: ConnectorDiagnosticError | null;
}

export type ServerWsMessage =
  | { type: 'snapshot'; payload: SessionSnapshot }
  | { type: 'status'; payload: Pick<SessionSnapshot, 'status' | 'username' | 'roomId' | 'connectedAt' | 'lastError'> }
  | { type: 'room'; payload: RoomMetadata | null }
  | { type: 'quiz'; payload: LiveQuizState }
  | { type: 'quizNotice'; payload: { message: string } }
  | {
      type: 'event';
      payload: {
        event: LiveEventItem;
        stats: SessionStats;
        topGifters?: TopGifter[];
        likeRankings?: LikeRankingEntry[];
        shareRankings?: ShareRankingEntry[];
        coinRankings?: CoinRankingEntry[];
        maxLoveCombo?: HighestLoveComboRecord | null;
        recentGifts?: RecentGiftRecord[];
        recentFollowers?: RecentFollowerRecord[];
        recentMembers?: RecentMemberRecord[];
        quiz?: LiveQuizState;
      };
    }
  | {
      type: 'cleared';
      payload: {
        stats: SessionStats;
        likeRankings: LikeRankingEntry[];
        shareRankings?: ShareRankingEntry[];
        coinRankings: CoinRankingEntry[];
        maxLoveCombo?: HighestLoveComboRecord | null;
        recentGifts: RecentGiftRecord[];
        recentFollowers: RecentFollowerRecord[];
        recentMembers: RecentMemberRecord[];
      };
    }
  | {
      type: 'stats_delta';
      payload: {
        stats: SessionStats;
        likeRankings?: LikeRankingEntry[];
        roomMetadataPatch?: Partial<
          Pick<RoomMetadata, 'viewerCount' | 'totalUserCount' | 'likeCount' | 'status' | 'title'>
        >;
      };
    }
  | {
      type: 'captureListeners';
      payload: {
        activeListeners: number;
      };
    }
  | { type: 'timeStatus'; payload: { userId: string; exhausted?: boolean; paused?: boolean; message?: string } };

export type ClientWsMessage =
  | {
      type: 'connect';
      username: string;
      authToken?: string;
      liveSyncToken?: string;
      options?: {
        processInitialData?: boolean;
        enableExtendedGiftInfo?: boolean;
      };
    }
  | { type: 'disconnect' }
  | { type: 'clear' }
  | { type: 'sync'; lastEventId?: string; totalEvents?: number }
  | { type: 'quiz:setQuestion'; question: QuizQuestion; startTimer?: boolean }
  | { type: 'quiz:setPool'; questions: QuizQuestion[] }
  | { type: 'quiz:startRound' }
  | { type: 'quiz:stopRound' }
  | { type: 'quiz:startBattery' }
  | { type: 'quiz:pauseBattery' }
  | { type: 'quiz:resumeBattery' }
  | { type: 'quiz:triggerIntermission' }
  | { type: 'quiz:setRevealed'; revealed: boolean }
  | { type: 'quiz:resetVotes' }
  | { type: 'quiz:resetScoreboard' }
  | { type: 'quiz:setMatchers'; giftMatchers: [string, string, string] };
