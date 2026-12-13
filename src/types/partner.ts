export type PartnerStatus = 'active' | 'inactive';

export type PartnerPixKeyType = 'cpf' | 'cnpj' | 'email' | 'phone' | 'random';

export type MercadoPagoPixKeyType = 'CPF' | 'CNPJ' | 'EMAIL' | 'PHONE' | 'PIX_CODE';

export type MercadoPagoPayoutEnvironment = 'test' | 'production';

export type MercadoPagoPayoutConnectionStatus =
  | 'not_configured'
  | 'testing'
  | 'connected_sandbox'
  | 'connected_production'
  | 'payouts_forbidden'
  | 'invalid_credentials'
  | 'error';

export type PartnerReferralSignupMethod = 'email' | 'tiktok_oauth';

export type PartnerCommissionStatus =
  | 'pending'
  | 'credited'
  | 'reversed'
  | 'cancelled'
  | 'rejected';

export type PartnerCommissionReversalReason = 'cancelled' | 'refunded';

export type PartnerWithdrawalStatus =
  | 'pending'
  | 'approved'
  | 'processing'
  | 'paid'
  | 'rejected';

export type PartnerWalletLedgerEntryType =
  | 'wallet_created'
  | 'commission_pending'
  | 'commission_earned'
  | 'commission_pending_released'
  | 'commission_reversal'
  | 'withdrawal_reserved'
  | 'withdrawal_paid'
  | 'withdrawal_refunded';

export type PartnerAdminAuditAction =
  | 'partner_activated'
  | 'partner_reactivated'
  | 'partner_deactivated'
  | 'wallet_created'
  | 'referral_code_updated'
  | 'commission_rate_updated'
  | 'global_commission_rate_updated'
  | 'pix_key_updated'
  | 'withdrawal_requested'
  | 'withdrawal_approved'
  | 'withdrawal_paid'
  | 'withdrawal_rejected'
  | 'payout_config_updated'
  | 'payout_dispatched'
  | 'payout_synced';

export interface PartnerProfileRecord {
  userId: string;
  referralCode: string;
  status: PartnerStatus;
  commissionRateBps: number;
  defaultPixKeyType: PartnerPixKeyType | null;
  defaultPixKey: string | null;
  defaultPixHolderName: string | null;
  defaultPixHolderDocument: string | null;
  pixUpdatedAt?: number | null;
  activatedByAdminId: string | null;
  activatedByAdminEmail: string | null;
  activatedAt: number;
  deactivatedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface PartnerPixConfigPublic {
  configured: boolean;
  pixKeyType: PartnerPixKeyType | null;
  pixKeyMasked: string | null;
  holderName: string | null;
  holderDocumentMasked: string | null;
  hasHolderDocument: boolean;
  updatedAt: number | null;
}

export interface PartnerWalletRecord {
  partnerUserId: string;
  availableCents: number;
  pendingCents: number;
  reservedCents: number;
  totalEarnedCents: number;
  totalWithdrawnCents: number;
  version: number;
  createdAt: number;
  updatedAt: number;
}

export interface PartnerProgramSettings {
  defaultCommissionRateBps: number;
  updatedByAdminId: string | null;
  updatedByAdminEmail: string | null;
  updatedAt: number;
}

export interface PartnerWalletIntegrityReport {
  valid: boolean;
  expectedAvailableCents: number;
  actualAvailableCents: number;
  expectedPendingCents: number;
  actualPendingCents: number;
  ledgerEntriesCount: number;
}

export interface PartnerReferralRecord {
  id: string;
  partnerUserId: string;
  referredUserId: string;
  referralCodeUsed: string;
  signupMethod: PartnerReferralSignupMethod;
  createdAt: number;
  referredDisplayName?: string;
  referredEmailMasked?: string;
  referredEmail?: string;
  referredTikTokUsername?: string | null;
}

export interface PartnerCommissionRecord {
  id: string;
  partnerUserId: string;
  referredUserId: string;
  referredDisplayName?: string;
  orderId: string;
  mpPaymentId: string | null;
  packageId: string;
  packageName: string;
  orderAmountCents: number;
  commissionRateBps: number;
  commissionAmountCents: number;
  status: PartnerCommissionStatus;
  createdAt: number;
  creditedAt: number | null;
  reversedAt: number | null;
  reversalReason: PartnerCommissionReversalReason | null;
  updatedAt: number;
}

export interface PartnerWithdrawalRequestRecord {
  id: string;
  partnerUserId: string;
  amountCents: number;
  pixKeyType: PartnerPixKeyType;
  pixKey: string;
  pixKeyMasked?: string;
  holderName: string | null;
  holderDocument: string | null;
  holderDocumentMasked?: string | null;
  requestDayBrt: string;
  status: PartnerWithdrawalStatus;
  adminNote: string | null;
  payoutReference: string | null;
  payoutId: string | null;
  payoutTransactionId: string | null;
  idempotencyKey: string | null;
  mpEnvironment: MercadoPagoPayoutEnvironment | null;
  mpStatus: string | null;
  mpStatusDetail: string | null;
  payoutError: string | null;
  processedByAdminId: string | null;
  confirmedByPartner?: boolean;
  confirmedAt?: number | null;
  quotaReleasedAt?: number | null;
  quotaReleasedReason?: string | null;
  createdAt: number;
  processedAt: number | null;
  lastSyncedAt: number | null;
  partnerDisplayName?: string;
  partnerEmail?: string;
}

export interface PartnerWalletLedgerEntry {
  id: string;
  partnerUserId: string;
  entryType: PartnerWalletLedgerEntryType;
  deltaCents: number;
  pendingDeltaCents: number;
  balanceBeforeCents: number;
  balanceAfterCents: number;
  pendingBeforeCents: number;
  pendingAfterCents: number;
  referenceType: 'wallet' | 'order' | 'withdrawal' | 'admin';
  referenceId: string;
  idempotencyKey: string;
  description: string;
  createdAt: number;
}

export interface PartnerAdminAuditLogRecord {
  id: string;
  partnerUserId: string;
  partnerDisplayName?: string;
  partnerEmail?: string;
  action: PartnerAdminAuditAction;
  adminUserId: string;
  adminEmail: string;
  detail: string;
  metadata: Record<string, unknown>;
  createdAt: number;
}

export interface PartnerAccountSummary {
  userId: string;
  referralCode: string;
  referralUrl: string;
  status: PartnerStatus;
  commissionRateBps: number;
  activatedAt: number;
  deactivatedAt: number | null;
  wallet: PartnerWalletRecord;
  pixConfig: PartnerPixConfigPublic;
  referralsCount: number;
  commissionsCount: number;
  pendingCommissionsCount: number;
  withdrawalsCount: number;
  pendingWithdrawalsCount: number;
}

export interface AdminPartnerListItem extends PartnerAccountSummary {
  displayName: string;
  email: string;
  tiktokUsername: string | null;
  activatedByAdminEmail: string | null;
}

export interface AdminPartnerProfileDetail {
  partner: AdminPartnerListItem;
  referrals: PartnerReferralRecord[];
  commissions: PartnerCommissionRecord[];
  withdrawals: PartnerWithdrawalRequestRecord[];
  ledger: PartnerWalletLedgerEntry[];
  auditLogs: PartnerAdminAuditLogRecord[];
  ledgerIntegrity: PartnerWalletIntegrityReport;
}

export interface AdminReferralRow extends PartnerReferralRecord {
  partnerDisplayName: string;
  partnerEmail: string;
  partnerReferralCode: string;
  partnerStatus: PartnerStatus;
}

export interface PartnerReferralPreviewPayload {
  ok: true;
  valid: boolean;
  referralCode?: string;
  partnerDisplayName?: string;
}

export interface PartnerWithdrawalDailyQuotaSummary {
  platformTimezone: string;
  requestDayBrt: string;
  dailyLimit: number;
  usedToday: boolean;
  remainingToday: number;
  blockingWithdrawalId: string | null;
  blockingWithdrawalStatus: PartnerWithdrawalStatus | null;
  releasedRejectedCountToday: number;
  lastQuotaReleasedAt: number | null;
  lastQuotaReleasedReason: string | null;
}

export interface PartnerWithdrawalConfirmationPreview {
  amountCents: number;
  amountFormatted: string;
  availableBeforeCents: number;
  availableAfterCents: number;
  pendingCents: number;
  reservedBeforeCents: number;
  reservedAfterCents: number;
  pixKeyType: PartnerPixKeyType;
  pixKeyMasked: string;
  holderName: string;
  holderDocumentMasked: string | null;
  requestDayBrt: string;
  platformTimezone: string;
  dailyQuota: PartnerWithdrawalDailyQuotaSummary;
  idempotencyKey: string;
}

export interface PartnerSelfOverviewPayload {
  ok: true;
  partner: PartnerAccountSummary;
  pixConfig: PartnerPixConfigPublic;
  dailyQuota?: PartnerWithdrawalDailyQuotaSummary;
  referrals: PartnerReferralRecord[];
  commissions: PartnerCommissionRecord[];
  withdrawals: PartnerWithdrawalRequestRecord[];
  ledger: PartnerWalletLedgerEntry[];
  ledgerIntegrity: PartnerWalletIntegrityReport;
}

export interface MercadoPagoPayoutsAdminConfigRecord {
  environment: MercadoPagoPayoutEnvironment;
  realTransfersEnabled: boolean;
  testAccessToken: string | null;
  prodAccessToken: string | null;
  ed25519PrivateKeyPem: string | null;
  ed25519PublicKeyPem: string | null;
  webhookSecret: string | null;
  webhookUrl: string;
  connectionStatus: MercadoPagoPayoutConnectionStatus;
  payoutsAccessVerified: boolean;
  lastTestedAt: number | null;
  lastTestMessage: string | null;
  updatedAt: number;
  updatedByAdminId: string | null;
  updatedByAdminEmail: string | null;
}

export interface MercadoPagoPayoutsAdminConfigPublic {
  environment: MercadoPagoPayoutEnvironment;
  realTransfersEnabled: boolean;
  hasTestAccessToken: boolean;
  testAccessTokenMasked: string | null;
  hasProdAccessToken: boolean;
  prodAccessTokenMasked: string | null;
  hasEd25519PrivateKey: boolean;
  ed25519PublicKeyPem: string | null;
  hasWebhookSecret: boolean;
  webhookUrl: string;
  suggestedWebhookUrl: string;
  connectionStatus: MercadoPagoPayoutConnectionStatus;
  payoutsAccessVerified: boolean;
  lastTestedAt: number | null;
  lastTestMessage: string | null;
  updatedAt: number;
  updatedByAdminEmail: string | null;
}

export interface MercadoPagoPayoutsConnectionTestResult {
  ok: boolean;
  environment: MercadoPagoPayoutEnvironment;
  connectionStatus: MercadoPagoPayoutConnectionStatus;
  payoutsAccessVerified: boolean;
  httpStatus: number;
  accountId?: string;
  accountEmail?: string;
  sandboxPayoutId?: string;
  sandboxTransactionId?: string;
  sandboxStatus?: string;
  message: string;
  checkedAt: number;
}

export type PartnerPaymentCommissionAction =
  | 'pending_recorded'
  | 'credited'
  | 'reversed'
  | 'pending_released'
  | 'already_processed'
  | 'not_eligible'
  | 'ignored';

export interface PartnerPaymentCommissionSyncResult {
  action: PartnerPaymentCommissionAction;
  reason?: string;
  partnerUserId?: string;
  commission?: PartnerCommissionRecord;
  wallet?: PartnerWalletRecord;
  ledgerEntry?: PartnerWalletLedgerEntry;
}
