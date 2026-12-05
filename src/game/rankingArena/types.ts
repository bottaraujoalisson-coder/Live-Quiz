import type { RankMovementDirection } from '../../types/tiktok';

export const TOP_RANKING_LIMIT = 10;
export const VICTORY_CELEBRATION_MS = 10_000;

export type RankingCategory = 'likes' | 'shares' | 'coins';

export type ArenaGiftEffectType =
  | 'likes_turbo'
  | 'share_boost'
  | 'crown_shock'
  | 'mega_frenzy';

export interface ArenaCompetitorEntry {
  rank: number;
  previousRank: number | null;
  rankDirection: RankMovementDirection;
  userKey: string;
  uniqueId: string;
  nickname: string;
  avatarUrl: string | null;
  score: number;
  baseScore: number;
  bonusScore: number;
  gapToAbove: number;
  gapToLeader: number;
  turboUntilMs: number;
  crownWins: number;
  lastUpdatedAt: number;
  lastActionLabel?: string;
}

export interface ArenaOvertakeAlert {
  id: string;
  category: RankingCategory;
  kind: 'new_leader' | 'top3_break' | 'crown_shock' | 'mega_frenzy';
  userKey: string;
  nickname: string;
  uniqueId: string;
  avatarUrl: string | null;
  previousLeaderName: string | null;
  newRank: number;
  score: number;
  message: string;
  createdAt: number;
}

export interface ArenaChatVoiceCallout {
  id: string;
  userKey: string;
  nickname: string;
  uniqueId: string;
  avatarUrl: string | null;
  category: RankingCategory;
  rank: number;
  badgeLabel: string;
  message: string;
  isCommandReply: boolean;
  timestamp: number;
}

export interface ArenaFeedPulse {
  id: string;
  category: RankingCategory | 'follow' | 'chat';
  nickname: string;
  uniqueId: string;
  avatarUrl: string | null;
  actionLabel: string;
  timestamp: number;
}

export interface ArenaGiftRule {
  id: string;
  effectType: ArenaGiftEffectType;
  label: string;
  giftNameMatcher: string;
  selectedGiftId: number | null;
  selectedGiftName: string | null;
  selectedGiftImageUrl: string | null;
  minDiamonds: number;
  bonusPoints: number;
  turboDurationSec: number;
  description: string;
}

export type ArenaRoundDurationSec = 0 | 180 | 300 | 600;

export interface ArenaSettings {
  aspectMode: '16:9' | '9:16';
  soundEnabled: boolean;
  roundDurationSec: ArenaRoundDurationSec;
  resetRankingsPerRound: boolean;
  turboMultiplier: number;
  turboDurationSec: number;
  shareBonusLikes: number;
  followBonusLikes: number;
  enableChatTop10Spotlight: boolean;
  enableChatRankCommand: boolean;
}

export interface ArenaMultiCrownLeader {
  userKey: string;
  nickname: string;
  uniqueId: string;
  avatarUrl: string | null;
  categories: RankingCategory[];
}

export interface ArenaRoundBaselines {
  likes: Record<string, number>;
  shares: Record<string, number>;
  coins: Record<string, number>;
}

export interface ArenaViewerProfile {
  userKey: string;
  uniqueId: string;
  nickname: string;
  avatarUrl: string | null;
  lastUpdatedAt: number;
}

export interface ArenaBonusStore {
  likes: Record<string, number>;
  shares: Record<string, number>;
  coins: Record<string, number>;
}

export interface ArenaMatchState {
  roundNumber: number;
  matchPhase: 'active' | 'victory';
  roundDurationMs: number;
  roundRemainingMs: number;
  victoryRemainingMs: number;
  likesEntries: ArenaCompetitorEntry[];
  sharesEntries: ArenaCompetitorEntry[];
  coinsEntries: ArenaCompetitorEntry[];
  baselines: ArenaRoundBaselines;
  bonuses: ArenaBonusStore;
  profiles: Record<string, ArenaViewerProfile>;
  previousRanks: {
    likes: Record<string, number>;
    shares: Record<string, number>;
    coins: Record<string, number>;
  };
  lastLeaders: {
    likes: string | null;
    shares: string | null;
    coins: string | null;
  };
  crownWinsByUserKey: Record<string, number>;
  turboUntilByUserKey: Record<string, { untilMs: number; multiplier: number }>;
  multiCrownLeader: ArenaMultiCrownLeader | null;
  activeOvertake: ArenaOvertakeAlert | null;
  activeChatVoice: ArenaChatVoiceCallout | null;
  recentFeed: ArenaFeedPulse[];
  lastRoundWinners: {
    likes: ArenaCompetitorEntry | null;
    shares: ArenaCompetitorEntry | null;
    coins: ArenaCompetitorEntry | null;
  } | null;
}

export interface ArenaEffectTrigger {
  kind: 'overtake_leader' | 'gift_mega' | 'gift_shock' | 'share_surge' | 'victory' | 'countdown_tick';
  category?: RankingCategory;
}
