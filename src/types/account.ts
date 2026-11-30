import type { QuizTtsVoiceName } from './tiktok.ts';

export type AccountBroadcastTheme = 'dark' | 'light' | 'chroma';
export type AccountBroadcastPosition = 'top' | 'center' | 'bottom';

export interface TowerPersistedGiftRulePatch {
  id: string;
  stepDelta: number;
  giftNameMatcher: string;
  selectedGiftId: number | null;
  selectedGiftName: string | null;
  selectedGiftImageUrl: string | null;
  secondaryGiftId?: number | null;
  secondaryGiftName?: string | null;
  secondaryGiftImageUrl?: string | null;
  minDiamonds: number;
  requiredQuantity: number;
}

export interface UserAccountSettings {
  tiktokUsername: string;
  broadcastTitle: string;
  broadcastTheme: AccountBroadcastTheme;
  broadcastPosition: AccountBroadcastPosition;
  voiceEnabled: boolean;
  voiceName: QuizTtsVoiceName;
  antiIdleEnabled: boolean;
  antiIdleSoundEnabled: boolean;
  selectedGiftIds?: number[];
  towerAutoPlay?: boolean;
  towerHeroWins?: number;
  towerVillainWins?: number;
  towerGiftRules?: TowerPersistedGiftRulePatch[];
}

export interface LiveSessionMetricRecord {
  id: string;
  tiktokUsername: string;
  startedAt: number;
  endedAt: number;
  durationMinutes: number;
  peakViewers: number;
  roundsPlayed: number;
  heroesWins: number;
  villainWins: number;
  giftsReceived: number;
  diamondsEarned: number;
  likesReceived: number;
  newFollowers: number;
}

export type PaymentMethodType = 'pix' | 'checkout_pro';

export type PaymentOrderStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'cancelled'
  | 'expired'
  | 'refunded';

export interface CreditPaymentOrder {
  id: string;
  mpPaymentId?: string;
  mpPreferenceId?: string;
  packageId: string;
  packageName: string;
  credits: number;
  amountBrl: number;
  method: PaymentMethodType;
  status: PaymentOrderStatus;
  createdAt: number;
  updatedAt: number;
  creditedAt: number | null;
  qrCode?: string;
  qrCodeBase64?: string;
  checkoutUrl?: string;
  expiresAt?: string | null;
}

export interface UserCreditWallet {
  balance: number;
  totalPurchasedCredits: number;
  totalSpentBrl: number;
  orders: CreditPaymentOrder[];
}

export interface UserPerformanceMetrics {
  totalSessions: number;
  totalLiveMinutes: number;
  totalRoundsPlayed: number;
  totalHeroesWins: number;
  totalVillainWins: number;
  totalGiftsReceived: number;
  totalDiamondsEarned: number;
  totalLikesReceived: number;
  totalNewFollowers: number;
  peakViewers: number;
  lastLiveAt: number | null;
  totalTowerVictories?: number;
  sessionHistory: LiveSessionMetricRecord[];
  wallet?: UserCreditWallet;
}

export interface TikTokAccountBinding {
  username: string;
  boundAt: number;
  unlockAt: number;
}

export interface UserAccountPublic {
  id: string;
  email: string;
  displayName: string;
  createdAt: number;
  isAdmin?: boolean;
  tiktokOpenId?: string;
  avatarUrl?: string;
  tiktokBinding: TikTokAccountBinding | null;
  settings: UserAccountSettings;
  metrics: UserPerformanceMetrics;
  wallet: UserCreditWallet;
}

export interface AuthSessionResponse {
  ok: true;
  token: string;
  account: UserAccountPublic;
}
