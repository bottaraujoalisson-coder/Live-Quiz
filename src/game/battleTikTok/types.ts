export type BattleTikTokRoundDurationSec = 60 | 180 | 300 | 600;

export interface BattleTikTokParticipant {
  userKey: string;
  uniqueId: string;
  nickname: string;
  avatarUrl: string | null;
  totalCoins: number;
  totalLikes: number;
  roundBaselineCoins: number;
  roundBaselineLikes: number;
  roundCoins: number;
  roundLikes: number;
  /** Último total acumulado de moedas recebido do snapshot do servidor */
  lastServerCoins: number;
  /** Último total acumulado de curtidas recebido do snapshot do servidor */
  lastServerLikes: number;
  /** Deltas em tempo real ainda não reconciliados com o snapshot do servidor */
  unreconciledWsCoins?: number;
  unreconciledWsLikes?: number;
  /** Vitórias conquistadas na Arena 3A — Moedas */
  coinsArenaWins: number;
  /** Vitórias conquistadas na Arena 3B — Curtidas */
  likesArenaWins: number;
  /**
   * Estatística unificada X1 do participante:
   * exibida igualmente nos dois rankings (TOP 10 MOEDAS e TOP 10 LIKES).
   */
  x1Wins: number;
  /** Timestamp imutável da primeira entrada/participação do usuário na partida (menor = mais antigo) */
  firstSeenAt: number;
  /** Ordem monotônica estrita de chegada (menor = mais antigo, critério definitivo de desempate) */
  seniorityOrder: number;
  lastUpdatedAt: number;
}

export interface BattleTikTokDuelFighter {
  userKey: string;
  uniqueId: string;
  nickname: string;
  avatarUrl: string | null;
  score: number;
  /** Timestamp imutável da primeira entrada do participante (menor = mais antigo) */
  firstSeenAt?: number;
  /** Ordem monotônica de antiguidade (menor = mais antigo) */
  seniorityOrder?: number;
}

export interface BattleTikTokArenaDuel {
  fighterLeft: BattleTikTokDuelFighter;
  fighterRight: BattleTikTokDuelFighter;
  leftPct: number;
  rightPct: number;
  lastWinnerUserKey: string | null;
  lastWinnerName: string | null;
  lastWinningScore: number;
}

export interface BattleTikTokRankingRow {
  rank: number;
  previousRank: number | null;
  /**
   * Movimentação em relação à classificação anterior:
   * > 0 => subiu N posições (↑ N)
   * = 0 => manteve posição (—)
   * < 0 => caiu |N| posições (↓ |N|)
   */
  rankDelta: number;
  userKey: string;
  uniqueId: string;
  nickname: string;
  avatarUrl: string | null;
  score: number;
  /**
   * Mesma estatística X1 do participante nos dois rankings.
   */
  x1Wins: number;
}

export interface BattleTikTokHeaderChampion {
  userKey: string;
  nickname: string;
  avatarUrl: string | null;
  wins: number;
}

export interface BattleTikTokRoundSummaryEntry {
  rank: number;
  userKey: string;
  nickname: string;
  avatarUrl: string | null;
  score: number;
  x1Wins: number;
}

export interface BattleTikTokRoundSummary {
  roundNumber: number;
  coinsWinner: BattleTikTokRoundSummaryEntry | null;
  likesWinner: BattleTikTokRoundSummaryEntry | null;
  top3Coins: BattleTikTokRoundSummaryEntry[];
  top3Likes: BattleTikTokRoundSummaryEntry[];
}

export type BattleTikTokChampionFrameKind =
  | 'grand_coins'
  | 'grand_likes'
  | 'round_coins'
  | 'round_likes'
  | 'weekly_coins'
  | 'weekly_likes';

export interface BattleTikTokLiveGiftRecord {
  userKey?: string;
  nickname: string;
  avatarUrl: string | null;
  giftName: string;
  giftImageUrl: string | null;
  /** Valor em moedas de 1 único presente (ou total configurado pelo ADM) */
  coins: number;
  /** Quantidade opcional de presentes (editável pelo ADM na área MVP) */
  quantity?: number;
}

export interface BattleTikTokLiveComboRecord {
  userKey?: string;
  nickname: string;
  avatarUrl: string | null;
  giftName: string;
  giftImageUrl: string | null;
  comboCount: number;
}

export type BattleTikTokInteractionCategory =
  | 'like'
  | 'gift'
  | 'follower'
  | 'share'
  | 'member';

export interface BattleTikTokInteractionSlotItem {
  id: string;
  category: BattleTikTokInteractionCategory;
  userKey?: string;
  nickname: string;
  avatarUrl: string | null;
  giftImageUrl?: string | null;
  label: string;
  timestamp: number;
}

export interface BattleTikTokLiveMetrics {
  likesCount: number;
  giftsCount: number;
  followersCount: number;
  sharesCount: number;
  entriesCount: number;
  biggestGift: BattleTikTokLiveGiftRecord | null;
  biggestCombo: BattleTikTokLiveComboRecord | null;
}

export interface BattleTikTokMatchState {
  gameTitle: string;
  roundNumber: number;
  phase: 'active' | 'celebration';
  /** Indica se os dados exibidos são do modo demonstração; limpo automaticamente ao receber dados reais da Live */
  isShowcaseDemo: boolean;
  roundDurationMs: number;
  remainingMs: number;
  celebrationRemainingMs: number;
  roundSummary: BattleTikTokRoundSummary | null;
  participants: Record<string, BattleTikTokParticipant>;
  coinsRankings: BattleTikTokRankingRow[];
  likesRankings: BattleTikTokRankingRow[];
  previousCoinsRanks: Record<string, number>;
  previousLikesRanks: Record<string, number>;
  arenaCoins: BattleTikTokArenaDuel;
  arenaLikes: BattleTikTokArenaDuel;
  topCoinsWinner: BattleTikTokHeaderChampion;
  topLikesWinner: BattleTikTokHeaderChampion;
  roundCoinsChampionUserKey: string | null;
  roundLikesChampionUserKey: string | null;
  roundCoinsChampion?: BattleTikTokHeaderChampion | null;
  roundLikesChampion?: BattleTikTokHeaderChampion | null;
  liveMetrics: BattleTikTokLiveMetrics;
}
