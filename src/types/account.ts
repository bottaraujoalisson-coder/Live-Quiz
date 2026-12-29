import type { QuizTtsVoiceName } from './tiktok.ts';
import type { LivePixUserSettings } from './livepix.ts';
import type { GlobalGiftConfigItem } from '../utils/globalGiftConfig.ts';
import type { StudioGameLayoutSettings } from '../utils/gameLayoutHelpers.ts';
import type {
  BattleTikTokDailyState,
  BattleTikTokWeeklyTopState,
} from '../game/battleTikTok/weeklyRecords.ts';

export type AccountBroadcastTheme = 'dark' | 'light' | 'chroma';
export type AccountBroadcastPosition = 'top' | 'center' | 'bottom';
export type AccountDefaultGameTab = 'ranking' | 'tower';
export type AccountCameraSplitPreset = 'compact' | 'standard' | 'balanced';
export type AccountCameraPosition =
  | 'top'
  | 'bottom'
  | 'pip-top-left'
  | 'pip-top-right'
  | 'pip-bottom-left'
  | 'pip-bottom-right';
export type AccountBroadcastFormat = '9:16' | '16:9';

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

export interface LiveControlButtonConfig {
  enabled: boolean;
  label: string;
}

export interface LivePauseResumeButtonConfig extends LiveControlButtonConfig {
  resumeLabel: string;
}

export interface LiveControlButtonsSettings {
  pauseResume: LivePauseResumeButtonConfig;
  skipAlert: LiveControlButtonConfig;
}

export type AccountStudioSceneGame =
  | 'battle-tiktok'
  | 'spiral'
  | 'community'
  | 'farm-fury'
  | 'quiz'
  | 'ranking-arena';
export type AccountCameraFacingMode = 'user' | 'environment';

export interface UserAccountSettings {
  tiktokUsername: string;
  broadcastTitle: string;
  broadcastTheme: AccountBroadcastTheme;
  broadcastPosition: AccountBroadcastPosition;
  broadcastFormat?: AccountBroadcastFormat;
  previewFormatMode?: 'device' | '9:16' | '16:9';
  studioSceneGame?: AccountStudioSceneGame;
  studioShowGuides?: boolean;
  voiceEnabled: boolean;
  voiceName: QuizTtsVoiceName;
  antiIdleEnabled: boolean;
  antiIdleSoundEnabled: boolean;
  defaultGameTab?: AccountDefaultGameTab;
  cameraEnabledByDefault?: boolean;
  cameraSplitPreset?: AccountCameraSplitPreset;
  cameraPosition?: AccountCameraPosition;
  cameraPipSizePct?: number;
  cameraHeightPct?: number | null;
  cameraSplitHeightPct?: number | null;
  cameraPosXPct?: number | null;
  cameraPosYPct?: number | null;
  cameraMirrored?: boolean;
  cameraFacingMode?: AccountCameraFacingMode;
  autoReconnect?: boolean;
  processInitialData?: boolean;
  livepix?: LivePixUserSettings;
  liveControlButtons?: LiveControlButtonsSettings;
  selectedGiftIds?: number[];
  towerAutoPlay?: boolean;
  towerHeroWins?: number;
  towerVillainWins?: number;
  towerGiftRules?: TowerPersistedGiftRulePatch[];
  globalGiftConfigs?: GlobalGiftConfigItem[];
  studioGameLayout?: StudioGameLayoutSettings;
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

export type PaymentMethodType = 'pix' | 'credit_card';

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
  hours: number;
  durationSeconds: number;
  credits: number;
  priceCents: number;
  amountBrl: number;
  method: PaymentMethodType;
  paymentMethodId?: string;
  cardLastFour?: string;
  installments?: number;
  statusDetail?: string;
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

export type ActiveLiveSessionStatus = 'active' | 'paused_reconnect';

export interface ActiveLiveSessionState {
  sessionId: string;
  tiktokUsername: string;
  roomId: string | null;
  startedAt: number;
  lastHeartbeatAt: number;
  lastBillingAt: number;
  pausedAt: number | null;
  status: ActiveLiveSessionStatus;
  billedSeconds: number;
  reconnectCount: number;
  lastDisconnectReason: string | null;
}

export interface LiveSessionUsageRecord {
  sessionId: string;
  tiktokUsername: string;
  startedAt: number;
  endedAt: number;
  billedSeconds: number;
  reconnectCount: number;
  endReason: string;
}

export type HourAuditAction =
  | 'signup_bonus'
  | 'session_start'
  | 'session_pause'
  | 'session_resume'
  | 'session_end'
  | 'session_exhausted'
  | 'admin_adjustment'
  | 'admin_zero'
  | 'credit_purchase';

export interface HourAuditEntry {
  id: string;
  action: HourAuditAction;
  deltaSeconds: number;
  balanceBeforeSeconds?: number;
  balanceAfterSeconds: number;
  timestamp: number;
  reason: string;
  actor?: string;
  sessionId?: string;
  tiktokUsername?: string;
  idempotencyKey?: string;
}

export interface LiveHoursWallet {
  availableSeconds: number;
  totalGrantedSeconds: number;
  totalUsedSeconds: number;
  freeTrialGrantedAt: number | null;
  activeSession: ActiveLiveSessionState | null;
  usageHistory: LiveSessionUsageRecord[];
  auditLogs: HourAuditEntry[];
}

export type PartnershipType =
  | 'Criador parceiro'
  | 'Streamer fixo'
  | 'Divulgação da plataforma'
  | 'Parceria comercial'
  | 'Outros';

export type PartnershipStatus = 'pending' | 'reviewing' | 'approved' | 'rejected';

export interface PartnershipRequestRecord {
  id: string;
  fullName: string;
  tiktokUsername: string;
  email: string;
  whatsapp: string;
  followersCount: number;
  partnershipType: PartnershipType;
  proposal: string;
  status: PartnershipStatus;
  adminNote: string | null;
  createdAt: number;
  updatedAt: number;
  accountId?: string | null;
}

export type PlatformSystemEventCategory =
  | 'tiktok_sync'
  | 'live_start'
  | 'live_reconnect'
  | 'live_disconnect'
  | 'time_exhausted'
  | 'system_error'
  | 'admin_action';

export interface PlatformSystemEventRecord {
  id: string;
  category: PlatformSystemEventCategory;
  severity: 'info' | 'warning' | 'error';
  message: string;
  detail?: string | null;
  userId?: string | null;
  userEmail?: string | null;
  tiktokUsername?: string | null;
  timestamp: number;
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
  timeWallet?: LiveHoursWallet;
  battleTikTokWeeklyTop?: BattleTikTokWeeklyTopState | null;
  battleTikTokDailyState?: BattleTikTokDailyState | null;
}

export interface TikTokAccountBinding {
  username: string;
  boundAt: number;
  unlockAt: number;
  source?: 'tiktok_oauth' | 'legacy' | 'manual' | 'admin';
  unionId?: string;
  syncedAt?: number;
  usernameMissing?: boolean;
  lockedPermanent?: boolean;
  updatedByAdminEmail?: string;
  updatedByAdminAt?: number;
  adminUpdateReason?: string;
}

export interface LegacyHoursTransferRecord {
  id: string;
  legacyAccountId: string;
  legacyEmail: string;
  legacyDisplayName: string;
  legacyHandle: string;
  targetAccountId: string;
  targetTikTokOpenId: string;
  transferredSeconds: number;
  adminUserId: string;
  adminEmail: string;
  note: string;
  transferredAt: number;
}

export interface AdminHoursBackupRow {
  id_antigo: string;
  email: string;
  nome: string;
  arroba_atual: string;
  horas_restantes: string;
  plano_ativo: string;
  status: string;
  data_ultimo_acesso: string;
  availableSeconds: number;
  tiktokOpenId: string | null;
  authProvider: 'tiktok_oauth' | 'legacy_email';
}

export interface UserAccountPublic {
  id: string;
  email: string;
  displayName: string;
  createdAt: number;
  isAdmin?: boolean;
  isPartner?: boolean;
  partnerStatus?: 'active' | 'inactive' | null;
  partnerReferralCode?: string | null;
  unlimitedAccess?: boolean;
  tiktokOpenId?: string;
  tiktokUnionId?: string;
  tiktokUsername?: string;
  tiktokUsernameMissing?: boolean;
  authProvider?: 'tiktok_oauth' | 'legacy_email';
  lastLoginAt?: number;
  avatarUrl?: string;
  tiktokBinding: TikTokAccountBinding | null;
  settings: UserAccountSettings;
  metrics: UserPerformanceMetrics;
  wallet: UserCreditWallet;
  timeWallet: LiveHoursWallet;
}

export interface AuthSessionResponse {
  ok: true;
  token: string;
  account: UserAccountPublic;
  signupBonusGranted?: boolean;
}
