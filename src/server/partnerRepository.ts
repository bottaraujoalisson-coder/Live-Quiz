import crypto from 'node:crypto';
import type { PaymentOrderStatus, UserAccountPublic } from '../types/account.ts';
import type {
  AdminPartnerListItem,
  AdminPartnerProfileDetail,
  AdminReferralRow,
  MercadoPagoPayoutConnectionStatus,
  MercadoPagoPayoutEnvironment,
  MercadoPagoPayoutsAdminConfigPublic,
  MercadoPagoPayoutsAdminConfigRecord,
  MercadoPagoPayoutsConnectionTestResult,
  PartnerAccountSummary,
  PartnerAdminAuditAction,
  PartnerAdminAuditLogRecord,
  PartnerCommissionRecord,
  PartnerCommissionReversalReason,
  PartnerCommissionStatus,
  PartnerPaymentCommissionSyncResult,
  PartnerPixConfigPublic,
  PartnerPixKeyType,
  PartnerProfileRecord,
  PartnerProgramSettings,
  PartnerReferralRecord,
  PartnerReferralSignupMethod,
  PartnerSelfOverviewPayload,
  PartnerStatus,
  PartnerWalletIntegrityReport,
  PartnerWalletLedgerEntry,
  PartnerWalletRecord,
  PartnerWithdrawalConfirmationPreview,
  PartnerWithdrawalDailyQuotaSummary,
  PartnerWithdrawalRequestRecord,
} from '../types/partner.ts';
import {
  DEFAULT_PARTNER_COMMISSION_BPS,
  MAX_PARTNER_COMMISSION_BPS,
  MIN_PARTNER_COMMISSION_BPS,
  buildPartnerReferralUrl,
  calculatePartnerCommissionCents,
  computeWithdrawalConfirmationPreview,
  computeWithdrawalDailyQuota,
  formatCentsBrl,
  formatCommissionRatePercent,
  generateUniquePartnerReferralCode,
  getBrazilCivilDateKey,
  isValidPartnerReferralCode,
  maskEmailForPartnerView,
  maskPartnerPixKey,
  maskSecretTokenPreview,
  maskTaxDocument,
  normalizePartnerReferralCode,
  validatePartnerPixRegistration,
  validateWithdrawalEligibility,
  verifyPartnerWalletLedgerIntegrity,
} from '../utils/partnerHelpers.ts';
import {
  createMercadoPagoPixPayout,
  decryptServerSecret,
  deriveEd25519PublicKeyFromPrivatePem,
  encryptServerSecret,
  generateEd25519KeyPairPem,
  getMercadoPagoPayoutById,
  getMercadoPagoPayoutTransactionById,
  getMercadoPagoPayoutTransactions,
  isValidEd25519PrivateKeyPem,
  isValidPublicHttpsNotificationUrl,
  mapMercadoPagoTransactionToWithdrawalState,
  testMercadoPagoPayoutsConnection,
  verifyMercadoPagoPayoutWebhookSignature,
  type FetchLike,
} from './mercadoPagoPayoutsService.ts';
import { getServerSupabaseClient } from './quizDatabase.ts';

const SYS_PARTNERS_CATEGORY = '__sys_partner_profiles_v1__';
const SYS_WALLETS_CATEGORY = '__sys_partner_wallets_v1__';
const SYS_REFERRALS_CATEGORY = '__sys_partner_referrals_v1__';
const SYS_COMMISSIONS_CATEGORY = '__sys_partner_commissions_v1__';
const SYS_WITHDRAWALS_CATEGORY = '__sys_partner_withdrawals_v1__';
const SYS_LEDGER_CATEGORY = '__sys_partner_ledger_v1__';
const SYS_AUDIT_CATEGORY = '__sys_partner_audit_v1__';
const SYS_SETTINGS_CATEGORY = '__sys_partner_program_settings_v1__';
const SYS_PAYOUT_CONFIG_CATEGORY = '__sys_partner_payout_config_v1__';

export interface PartnerRepositoryOptions {
  scope?: string;
  inMemoryOnly?: boolean;
}

export interface ActivatePartnerInput {
  userId: string;
  displayName: string;
  email: string;
  tiktokUsername?: string | null;
  adminUserId: string;
  adminEmail: string;
  customReferralCode?: string | null;
  commissionRateBps?: number | null;
  adminNote?: string | null;
}

export interface DeactivatePartnerInput {
  userId: string;
  adminUserId: string;
  adminEmail: string;
  adminNote?: string | null;
}

export interface UpdatePartnerCommissionRateInput {
  userId: string;
  commissionRateBps: number;
  adminUserId: string;
  adminEmail: string;
  adminNote?: string | null;
}

export interface UpdateGlobalCommissionRateInput {
  commissionRateBps: number;
  applyToExistingPartners?: boolean;
  adminUserId: string;
  adminEmail: string;
  adminNote?: string | null;
}

export interface ProcessPaymentOrderCommissionInput {
  buyerUserId: string;
  orderId: string;
  mpPaymentId?: string | null;
  packageId: string;
  packageName: string;
  orderAmountCents: number;
  orderStatus: PaymentOrderStatus;
  orderCreatedAt: number;
  nowMs?: number;
}

export interface PartnerAccountFlags {
  isPartner: boolean;
  partnerStatus: PartnerStatus | null;
  partnerReferralCode: string | null;
}

export class PartnerDomainError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'PartnerDomainError';
    this.statusCode = statusCode;
  }
}

function getScopePrefix(scope = 'prod'): string {
  if (!scope || scope === 'prod') return '';
  const hash = crypto.createHash('sha256').update(scope).digest('hex').slice(0, 10);
  return `__t_${hash}__`;
}

function toDbId(id: string, scope = 'prod'): string {
  const prefix = getScopePrefix(scope);
  return prefix && !id.startsWith(prefix) ? `${prefix}${id}` : id;
}

function fromDbId(id: string, scope = 'prod'): string {
  const prefix = getScopePrefix(scope);
  return prefix && id.startsWith(prefix) ? id.slice(prefix.length) : id;
}

function toDeterministicUuid(rawId: string): string {
  const hex = crypto.createHash('sha256').update(rawId).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function isMissingRelationError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const msg = String(err.message || '').toLowerCase();
  return (
    err.code === '42P01' ||
    err.code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table')
  );
}

function isMissingRpcOrColumnError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const msg = String(err.message || '').toLowerCase();
  return (
    err.code === '42883' ||
    err.code === '42703' ||
    err.code === 'PGRST202' ||
    err.code === 'PGRST204' ||
    msg.includes('could not find the function') ||
    msg.includes('column') && msg.includes('does not exist')
  );
}

function normalizeCommissionStatus(raw: unknown): PartnerCommissionStatus {
  switch (raw) {
    case 'pending':
    case 'credited':
    case 'reversed':
    case 'cancelled':
    case 'rejected':
      return raw;
    default:
      return 'credited';
  }
}

function createZeroWallet(partnerUserId: string, now: number): PartnerWalletRecord {
  return {
    partnerUserId,
    availableCents: 0,
    pendingCents: 0,
    reservedCents: 0,
    totalEarnedCents: 0,
    totalWithdrawnCents: 0,
    version: 1,
    createdAt: now,
    updatedAt: now,
  };
}

function createDefaultProgramSettings(now = Date.now()): PartnerProgramSettings {
  return {
    defaultCommissionRateBps: DEFAULT_PARTNER_COMMISSION_BPS,
    updatedByAdminId: null,
    updatedByAdminEmail: null,
    updatedAt: now,
  };
}

function createDefaultPayoutConfig(now = Date.now()): MercadoPagoPayoutsAdminConfigRecord {
  const envMode =
    process.env.MERCADOPAGO_PAYOUTS_ENVIRONMENT?.trim() === 'production' ? 'production' : 'test';
  const envTestToken = process.env.MERCADOPAGO_PAYOUTS_TEST_ACCESS_TOKEN?.trim() || null;
  const envProdToken = process.env.MERCADOPAGO_PAYOUTS_ACCESS_TOKEN?.trim() || null;
  const envPrivKey = process.env.MERCADOPAGO_PAYOUTS_PRIVATE_KEY_PEM?.trim() || null;
  const derivedPub = envPrivKey ? deriveEd25519PublicKeyFromPrivatePem(envPrivKey) : null;
  const envWebhookSecret = process.env.MERCADOPAGO_PAYOUTS_WEBHOOK_SECRET?.trim() || null;
  return {
    environment: envMode,
    realTransfersEnabled: false,
    testAccessToken: envTestToken,
    prodAccessToken: envProdToken,
    ed25519PrivateKeyPem: envPrivKey,
    ed25519PublicKeyPem: derivedPub,
    webhookSecret: envWebhookSecret,
    webhookUrl: '',
    connectionStatus: 'not_configured',
    payoutsAccessVerified: false,
    lastTestedAt: null,
    lastTestMessage: null,
    updatedAt: now,
    updatedByAdminId: null,
    updatedByAdminEmail: null,
  };
}

function buildPartnerPixConfigPublic(partner: PartnerProfileRecord): PartnerPixConfigPublic {
  const configured = Boolean(partner.defaultPixKeyType && partner.defaultPixKey);
  return {
    configured,
    pixKeyType: partner.defaultPixKeyType,
    pixKeyMasked: configured
      ? maskPartnerPixKey(partner.defaultPixKeyType, partner.defaultPixKey)
      : null,
    holderName: partner.defaultPixHolderName ?? null,
    holderDocumentMasked: partner.defaultPixHolderDocument
      ? maskTaxDocument(partner.defaultPixHolderDocument)
      : null,
    hasHolderDocument: Boolean(partner.defaultPixHolderDocument),
    updatedAt: partner.pixUpdatedAt ?? null,
  };
}

export class PartnerRepository {
  private readonly scope: string;
  private readonly inMemoryOnly: boolean;
  private hydrated = false;
  private hydratingPromise: Promise<void> | null = null;
  private dedicatedTablesReady = true;
  private atomicRpcReady = true;

  private partners = new Map<string, PartnerProfileRecord>();
  private wallets = new Map<string, PartnerWalletRecord>();
  private referrals = new Map<string, PartnerReferralRecord>();
  private commissions = new Map<string, PartnerCommissionRecord>();
  private withdrawals = new Map<string, PartnerWithdrawalRequestRecord>();
  private ledger = new Map<string, PartnerWalletLedgerEntry>();
  private auditLogs = new Map<string, PartnerAdminAuditLogRecord>();
  private programSettings: PartnerProgramSettings = createDefaultProgramSettings();
  private payoutConfig: MercadoPagoPayoutsAdminConfigRecord = createDefaultPayoutConfig();

  // Per-key serialized async locks preventing concurrent double-credits, double-withdrawals, or lost wallet updates
  private readonly orderLocks = new Map<string, Promise<unknown>>();
  private readonly partnerLocks = new Map<string, Promise<unknown>>();
  private readonly withdrawalLocks = new Map<string, Promise<unknown>>();

  constructor(options?: string | PartnerRepositoryOptions) {
    if (typeof options === 'string') {
      this.scope = options || 'prod';
      this.inMemoryOnly = false;
    } else {
      this.scope = options?.scope || 'prod';
      this.inMemoryOnly = Boolean(options?.inMemoryOnly);
    }
  }

  private async withKeyLock<T>(
    lockMap: Map<string, Promise<unknown>>,
    key: string,
    work: () => Promise<T>,
  ): Promise<T> {
    const previous = lockMap.get(key) ?? Promise.resolve();
    let releaseCurrent!: () => void;
    const currentGate = new Promise<void>((resolve) => {
      releaseCurrent = resolve;
    });
    const chained = previous.catch(() => undefined).then(() => currentGate);
    lockMap.set(key, chained);

    await previous.catch(() => undefined);
    try {
      return await work();
    } finally {
      releaseCurrent();
      if (lockMap.get(key) === chained) {
        lockMap.delete(key);
      }
    }
  }

  private getScopedCategory(base: string): string {
    const prefix = getScopePrefix(this.scope);
    return prefix ? `${prefix}${base}` : base;
  }

  private getClient() {
    if (this.inMemoryOnly) return null;
    return getServerSupabaseClient();
  }

  getStorageStatus(): { dedicatedTablesReady: boolean; persistedInSupabase: boolean } {
    return {
      dedicatedTablesReady: this.dedicatedTablesReady,
      persistedInSupabase: Boolean(this.getClient()),
    };
  }

  async ensureHydratedAsync(force = false): Promise<void> {
    if (this.hydrated && !force) return;
    if (this.hydratingPromise && !force) {
      return this.hydratingPromise;
    }

    const work = this.hydrateInternalAsync();
    this.hydratingPromise = work;
    try {
      await work;
    } finally {
      this.hydratingPromise = null;
    }
  }

  private async hydrateInternalAsync(): Promise<void> {
    const supabase = this.getClient();
    if (!supabase) {
      this.hydrated = true;
      return;
    }

    const prefix = getScopePrefix(this.scope);
    const matchesScope = (rawId: string) =>
      prefix ? rawId.startsWith(prefix) : !rawId.startsWith('__t_');

    // Probe native partners table first to detect whether SQL migration was applied
    const partnerProbe = await supabase
      .from('partners')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(1000);

    if (partnerProbe.error && isMissingRelationError(partnerProbe.error)) {
      this.dedicatedTablesReady = false;
      await this.hydrateFromFallbackStoreAsync();
      this.hydrated = true;
      return;
    }

    if (!partnerProbe.error && Array.isArray(partnerProbe.data)) {
      this.dedicatedTablesReady = true;

      const [
        walletsRes,
        referralsRes,
        commissionsRes,
        withdrawalsRes,
        ledgerRes,
        auditRes,
        settingsRes,
        payoutConfigRes,
        partnersColProbe,
        walletsColProbe,
        withdrawalsColProbe,
      ] = await Promise.all([
        supabase
          .from('partner_wallets')
          .select('*')
          .limit(1000),
        supabase
          .from('partner_referrals')
          .select(
            'id, partner_user_id, referred_user_id, referral_code_used, signup_method, created_at',
          )
          .order('created_at', { ascending: false })
          .limit(5000),
        supabase
          .from('partner_commissions')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(5000),
        supabase
          .from('partner_withdrawal_requests')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(5000),
        supabase
          .from('partner_wallet_ledger')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(5000),
        supabase
          .from('partner_admin_audit_logs')
          .select(
            'id, partner_user_id, action, admin_user_id, admin_email, detail, metadata, created_at',
          )
          .order('created_at', { ascending: false })
          .limit(2000),
        supabase
          .from('partner_program_settings')
          .select('id, default_commission_rate_bps, updated_by_admin_id, updated_by_admin_email, updated_at')
          .eq('id', 'default')
          .maybeSingle(),
        supabase
          .from('partner_payout_provider_config')
          .select('*')
          .eq('id', 'default')
          .maybeSingle(),
        supabase.from('partners').select('default_pix_holder_name').limit(1),
        supabase.from('partner_wallets').select('pending_cents').limit(1),
        supabase.from('partner_withdrawal_requests').select('idempotency_key, quota_released_at').limit(1),
      ]);

      // If any core secondary table is missing, safely fall back so no partial reads crash
      if (
        isMissingRelationError(walletsRes.error) ||
        isMissingRelationError(referralsRes.error) ||
        isMissingRelationError(commissionsRes.error) ||
        isMissingRelationError(withdrawalsRes.error) ||
        isMissingRelationError(ledgerRes.error) ||
        isMissingRelationError(auditRes.error)
      ) {
        this.dedicatedTablesReady = false;
        await this.hydrateFromFallbackStoreAsync();
        this.hydrated = true;
        return;
      }

      const partialSchemaDetected =
        isMissingRelationError(settingsRes.error) ||
        isMissingRelationError(payoutConfigRes.error) ||
        isMissingRpcOrColumnError(partnersColProbe.error) ||
        isMissingRpcOrColumnError(walletsColProbe.error) ||
        isMissingRpcOrColumnError(withdrawalsColProbe.error);

      this.partners.clear();
      for (const row of partnerProbe.data as Array<Record<string, unknown>>) {
        const rawUserId = String(row.user_id || '');
        if (!rawUserId || !matchesScope(rawUserId)) continue;
        const userId = fromDbId(rawUserId, this.scope);
        this.partners.set(userId, {
          userId,
          referralCode: normalizePartnerReferralCode(String(row.referral_code || '')) || String(row.referral_code || '').toLowerCase(),
          status: row.status === 'inactive' ? 'inactive' : 'active',
          commissionRateBps: Number(row.commission_rate_bps) || DEFAULT_PARTNER_COMMISSION_BPS,
          defaultPixKeyType: (row.default_pix_key_type as PartnerPixKeyType | null) ?? null,
          defaultPixKey:
            typeof row.default_pix_key === 'string'
              ? decryptServerSecret(row.default_pix_key, undefined, { allowPlaintext: true })
              : null,
          defaultPixHolderName:
            typeof row.default_pix_holder_name === 'string' ? row.default_pix_holder_name : null,
          defaultPixHolderDocument:
            typeof row.default_pix_holder_document === 'string'
              ? decryptServerSecret(row.default_pix_holder_document, undefined, {
                  allowPlaintext: true,
                })
              : null,
          pixUpdatedAt: row.pix_updated_at != null ? Number(row.pix_updated_at) : null,
          activatedByAdminId:
            typeof row.activated_by_admin_id === 'string' ? row.activated_by_admin_id : null,
          activatedByAdminEmail:
            typeof row.activated_by_admin_email === 'string' ? row.activated_by_admin_email : null,
          activatedAt: Number(row.activated_at) || Date.now(),
          deactivatedAt: row.deactivated_at != null ? Number(row.deactivated_at) : null,
          createdAt: Number(row.created_at) || Date.now(),
          updatedAt: Number(row.updated_at) || Date.now(),
        });
      }

      this.wallets.clear();
      if (Array.isArray(walletsRes.data)) {
        for (const row of walletsRes.data as Array<Record<string, unknown>>) {
          const rawUserId = String(row.partner_user_id || '');
          if (!rawUserId || !matchesScope(rawUserId)) continue;
          const partnerUserId = fromDbId(rawUserId, this.scope);
          this.wallets.set(partnerUserId, {
            partnerUserId,
            availableCents: Number(row.available_cents) || 0,
            pendingCents: Number(row.pending_cents) || 0,
            reservedCents: Number(row.reserved_cents) || 0,
            totalEarnedCents: Number(row.total_earned_cents) || 0,
            totalWithdrawnCents: Number(row.total_withdrawn_cents) || 0,
            version: Math.max(1, Number(row.version) || 1),
            createdAt: Number(row.created_at) || Date.now(),
            updatedAt: Number(row.updated_at) || Date.now(),
          });
        }
      }

      this.referrals.clear();
      if (Array.isArray(referralsRes.data)) {
        for (const row of referralsRes.data) {
          const rawId = String(row.id || '');
          if (!rawId || !matchesScope(rawId)) continue;
          const id = fromDbId(rawId, this.scope);
          this.referrals.set(id, {
            id,
            partnerUserId: fromDbId(String(row.partner_user_id || ''), this.scope),
            referredUserId: fromDbId(String(row.referred_user_id || ''), this.scope),
            referralCodeUsed: String(row.referral_code_used || ''),
            signupMethod: row.signup_method === 'tiktok_oauth' ? 'tiktok_oauth' : 'email',
            createdAt: Number(row.created_at) || Date.now(),
          });
        }
      }

      this.commissions.clear();
      if (Array.isArray(commissionsRes.data)) {
        for (const row of commissionsRes.data as Array<Record<string, unknown>>) {
          const rawId = String(row.id || '');
          if (!rawId || !matchesScope(rawId)) continue;
          const id = fromDbId(rawId, this.scope);
          const createdAt = Number(row.created_at) || Date.now();
          const status = normalizeCommissionStatus(row.status);
          this.commissions.set(id, {
            id,
            partnerUserId: fromDbId(String(row.partner_user_id || ''), this.scope),
            referredUserId: fromDbId(String(row.referred_user_id || ''), this.scope),
            orderId: String(row.order_id || ''),
            mpPaymentId: typeof row.mp_payment_id === 'string' ? row.mp_payment_id : null,
            packageId: String(row.package_id || ''),
            packageName: String(row.package_name || ''),
            orderAmountCents: Number(row.order_amount_cents) || 0,
            commissionRateBps: Number(row.commission_rate_bps) || DEFAULT_PARTNER_COMMISSION_BPS,
            commissionAmountCents: Number(row.commission_amount_cents) || 0,
            status,
            createdAt,
            creditedAt:
              row.credited_at != null
                ? Number(row.credited_at)
                : status === 'credited'
                  ? createdAt
                  : null,
            reversedAt: row.reversed_at != null ? Number(row.reversed_at) : null,
            reversalReason:
              row.reversal_reason === 'cancelled' || row.reversal_reason === 'refunded'
                ? row.reversal_reason
                : null,
            updatedAt: Number(row.updated_at) || createdAt,
          });
        }
      }

      this.withdrawals.clear();
      if (Array.isArray(withdrawalsRes.data)) {
        for (const row of withdrawalsRes.data as Array<Record<string, unknown>>) {
          const rawId = String(row.id || '');
          if (!rawId || !matchesScope(rawId)) continue;
          const id = fromDbId(rawId, this.scope);
          this.withdrawals.set(id, {
            id,
            partnerUserId: fromDbId(String(row.partner_user_id || ''), this.scope),
            amountCents: Number(row.amount_cents) || 0,
            pixKeyType: (row.pix_key_type || 'cpf') as PartnerPixKeyType,
            pixKey:
              typeof row.pix_key === 'string'
                ? (decryptServerSecret(row.pix_key, undefined, { allowPlaintext: true }) ?? '')
                : '',
            holderName: typeof row.holder_name === 'string' ? row.holder_name : null,
            holderDocument:
              typeof row.holder_document === 'string'
                ? decryptServerSecret(row.holder_document, undefined, { allowPlaintext: true })
                : null,
            requestDayBrt: String(row.request_day_brt || ''),
            status: (row.status || 'pending') as PartnerWithdrawalRequestRecord['status'],
            adminNote: typeof row.admin_note === 'string' ? row.admin_note : null,
            payoutReference: typeof row.payout_reference === 'string' ? row.payout_reference : null,
            payoutId: typeof row.payout_id === 'string' ? row.payout_id : null,
            payoutTransactionId:
              typeof row.payout_transaction_id === 'string' ? row.payout_transaction_id : null,
            idempotencyKey:
              typeof row.idempotency_key === 'string' ? row.idempotency_key : null,
            mpEnvironment:
              row.mp_environment === 'production' || row.mp_environment === 'test'
                ? row.mp_environment
                : null,
            mpStatus: typeof row.mp_status === 'string' ? row.mp_status : null,
            mpStatusDetail:
              typeof row.mp_status_detail === 'string' ? row.mp_status_detail : null,
            payoutError: typeof row.payout_error === 'string' ? row.payout_error : null,
            processedByAdminId:
              typeof row.processed_by_admin_id === 'string' ? row.processed_by_admin_id : null,
            confirmedByPartner:
              typeof row.confirmed_by_partner === 'boolean' ? row.confirmed_by_partner : true,
            confirmedAt: row.confirmed_at != null ? Number(row.confirmed_at) : null,
            quotaReleasedAt: row.quota_released_at != null ? Number(row.quota_released_at) : null,
            quotaReleasedReason:
              typeof row.quota_released_reason === 'string' ? row.quota_released_reason : null,
            createdAt: Number(row.created_at) || Date.now(),
            processedAt: row.processed_at != null ? Number(row.processed_at) : null,
            lastSyncedAt: row.last_synced_at != null ? Number(row.last_synced_at) : null,
          });
        }
      }

      this.ledger.clear();
      if (Array.isArray(ledgerRes.data)) {
        for (const row of ledgerRes.data as Array<Record<string, unknown>>) {
          const rawId = String(row.id || '');
          if (!rawId || !matchesScope(rawId)) continue;
          const id = fromDbId(rawId, this.scope);
          this.ledger.set(id, {
            id,
            partnerUserId: fromDbId(String(row.partner_user_id || ''), this.scope),
            entryType: row.entry_type as PartnerWalletLedgerEntry['entryType'],
            deltaCents: Number(row.delta_cents) || 0,
            pendingDeltaCents: Number(row.pending_delta_cents) || 0,
            balanceBeforeCents: Number(row.balance_before_cents) || 0,
            balanceAfterCents: Number(row.balance_after_cents) || 0,
            pendingBeforeCents: Number(row.pending_before_cents) || 0,
            pendingAfterCents: Number(row.pending_after_cents) || 0,
            referenceType: (row.reference_type || 'wallet') as PartnerWalletLedgerEntry['referenceType'],
            referenceId: String(row.reference_id || ''),
            idempotencyKey: String(row.idempotency_key || ''),
            description: String(row.description || ''),
            createdAt: Number(row.created_at) || Date.now(),
          });
        }
      }

      this.auditLogs.clear();
      if (Array.isArray(auditRes.data)) {
        for (const row of auditRes.data) {
          const rawId = String(row.id || '');
          if (!rawId || !matchesScope(rawId)) continue;
          const id = fromDbId(rawId, this.scope);
          this.auditLogs.set(id, {
            id,
            partnerUserId: fromDbId(String(row.partner_user_id || ''), this.scope),
            action: row.action as PartnerAdminAuditAction,
            adminUserId: String(row.admin_user_id || ''),
            adminEmail: String(row.admin_email || ''),
            detail: String(row.detail || ''),
            metadata:
              row.metadata && typeof row.metadata === 'object'
                ? (row.metadata as Record<string, unknown>)
                : {},
            createdAt: Number(row.created_at) || Date.now(),
          });
        }
      }

      if (!settingsRes.error && settingsRes.data) {
        const s = settingsRes.data as Record<string, unknown>;
        this.programSettings = {
          defaultCommissionRateBps:
            Number(s.default_commission_rate_bps) || DEFAULT_PARTNER_COMMISSION_BPS,
          updatedByAdminId:
            typeof s.updated_by_admin_id === 'string' ? s.updated_by_admin_id : null,
          updatedByAdminEmail:
            typeof s.updated_by_admin_email === 'string' ? s.updated_by_admin_email : null,
          updatedAt: Number(s.updated_at) || Date.now(),
        };
      }

      if (!payoutConfigRes.error && payoutConfigRes.data) {
        const pc = payoutConfigRes.data as Record<string, unknown>;
        const base = createDefaultPayoutConfig();
        const privPem =
          decryptServerSecret(
            typeof pc.ed25519_private_key_enc === 'string' ? pc.ed25519_private_key_enc : null,
          ) ?? base.ed25519PrivateKeyPem;
        const pubPem =
          (typeof pc.ed25519_public_key_pem === 'string' ? pc.ed25519_public_key_pem : null) ||
          (privPem ? deriveEd25519PublicKeyFromPrivatePem(privPem) : null);
        this.payoutConfig = {
          environment: pc.environment === 'production' ? 'production' : 'test',
          realTransfersEnabled: Boolean(pc.real_transfers_enabled),
          testAccessToken:
            decryptServerSecret(
              typeof pc.test_access_token_enc === 'string' ? pc.test_access_token_enc : null,
            ) ?? base.testAccessToken,
          prodAccessToken:
            decryptServerSecret(
              typeof pc.prod_access_token_enc === 'string' ? pc.prod_access_token_enc : null,
            ) ?? base.prodAccessToken,
          ed25519PrivateKeyPem: privPem,
          ed25519PublicKeyPem: pubPem,
          webhookSecret:
            decryptServerSecret(
              typeof pc.webhook_secret_enc === 'string' ? pc.webhook_secret_enc : null,
            ) ?? base.webhookSecret,
          webhookUrl: typeof pc.webhook_url === 'string' ? pc.webhook_url : '',
          connectionStatus:
            (pc.connection_status as MercadoPagoPayoutConnectionStatus) || 'not_configured',
          payoutsAccessVerified: Boolean(pc.payouts_access_verified),
          lastTestedAt: pc.last_tested_at != null ? Number(pc.last_tested_at) : null,
          lastTestMessage:
            typeof pc.last_test_message === 'string' ? pc.last_test_message : null,
          updatedAt: Number(pc.updated_at) || base.updatedAt,
          updatedByAdminId:
            typeof pc.updated_by_admin_id === 'string' ? pc.updated_by_admin_id : null,
          updatedByAdminEmail:
            typeof pc.updated_by_admin_email === 'string' ? pc.updated_by_admin_email : null,
        };
      }

      if (partialSchemaDetected) {
        // Keep v1 native rows loaded above, overlay any v2/v3 records saved in fallback store,
        // and route future writes consistently to fallback until all partner SQL migrations are applied.
        this.dedicatedTablesReady = false;
        await this.hydrateFromFallbackStoreAsync(true);
      }
    }

    this.hydrated = true;
  }

  private async hydrateFromFallbackStoreAsync(merge = false): Promise<void> {
    const supabase = this.getClient();
    if (!supabase) return;

    const loadCategory = async <T>(baseCategory: string): Promise<T[]> => {
      const cat = this.getScopedCategory(baseCategory);
      const { data } = await supabase
        .from('quiz_questions')
        .select('id, option_b')
        .eq('category', cat)
        .limit(2000);
      if (!Array.isArray(data)) return [];
      const out: T[] = [];
      for (const row of data) {
        try {
          const parsed = JSON.parse(String(row.option_b || '{}')) as T;
          if (parsed && typeof parsed === 'object') out.push(parsed);
        } catch {
          // Ignore corrupted fallback rows
        }
      }
      return out;
    };

    const [
      partners,
      wallets,
      referrals,
      commissions,
      withdrawals,
      ledgerEntries,
      audits,
      settingsRows,
      payoutConfigRows,
    ] = await Promise.all([
      loadCategory<PartnerProfileRecord>(SYS_PARTNERS_CATEGORY),
      loadCategory<PartnerWalletRecord>(SYS_WALLETS_CATEGORY),
      loadCategory<PartnerReferralRecord>(SYS_REFERRALS_CATEGORY),
      loadCategory<PartnerCommissionRecord>(SYS_COMMISSIONS_CATEGORY),
      loadCategory<PartnerWithdrawalRequestRecord>(SYS_WITHDRAWALS_CATEGORY),
      loadCategory<PartnerWalletLedgerEntry>(SYS_LEDGER_CATEGORY),
      loadCategory<PartnerAdminAuditLogRecord>(SYS_AUDIT_CATEGORY),
      loadCategory<PartnerProgramSettings>(SYS_SETTINGS_CATEGORY),
      loadCategory<Record<string, unknown>>(SYS_PAYOUT_CONFIG_CATEGORY),
    ]);

    if (!merge) this.partners.clear();
    for (const p of partners) {
      if (p.userId) {
        this.partners.set(p.userId, {
          ...p,
          defaultPixHolderName: p.defaultPixHolderName ?? null,
          defaultPixHolderDocument: p.defaultPixHolderDocument ?? null,
          pixUpdatedAt: p.pixUpdatedAt ?? null,
        });
      }
    }

    if (!merge) this.wallets.clear();
    for (const w of wallets) {
      if (w.partnerUserId) {
        this.wallets.set(w.partnerUserId, {
          ...w,
          pendingCents: Number(w.pendingCents) || 0,
          version: Math.max(1, Number(w.version) || 1),
        });
      }
    }

    if (!merge) this.referrals.clear();
    for (const r of referrals) if (r.id) this.referrals.set(r.id, r);

    if (!merge) this.commissions.clear();
    for (const c of commissions) {
      if (c.id) {
        this.commissions.set(c.id, {
          ...c,
          status: normalizeCommissionStatus(c.status),
          creditedAt: c.creditedAt ?? (c.status === 'credited' ? c.createdAt : null),
          reversalReason: c.reversalReason ?? null,
          updatedAt: c.updatedAt ?? c.createdAt,
        });
      }
    }

    if (!merge) this.withdrawals.clear();
    for (const w of withdrawals) {
      if (w.id) {
        this.withdrawals.set(w.id, {
          ...w,
          holderName: w.holderName ?? null,
          holderDocument: w.holderDocument ?? null,
          payoutId: w.payoutId ?? null,
          payoutTransactionId: w.payoutTransactionId ?? null,
          idempotencyKey: w.idempotencyKey ?? null,
          mpEnvironment: w.mpEnvironment ?? null,
          mpStatus: w.mpStatus ?? null,
          mpStatusDetail: w.mpStatusDetail ?? null,
          payoutError: w.payoutError ?? null,
          confirmedByPartner:
            typeof w.confirmedByPartner === 'boolean' ? w.confirmedByPartner : true,
          confirmedAt: w.confirmedAt ?? null,
          quotaReleasedAt: w.quotaReleasedAt ?? null,
          quotaReleasedReason: w.quotaReleasedReason ?? null,
          lastSyncedAt: w.lastSyncedAt ?? null,
        });
      }
    }

    if (!merge) this.ledger.clear();
    for (const l of ledgerEntries) {
      if (l.id) {
        this.ledger.set(l.id, {
          ...l,
          pendingDeltaCents: Number(l.pendingDeltaCents) || 0,
          pendingBeforeCents: Number(l.pendingBeforeCents) || 0,
          pendingAfterCents: Number(l.pendingAfterCents) || 0,
        });
      }
    }

    if (!merge) this.auditLogs.clear();
    for (const a of audits) if (a.id) this.auditLogs.set(a.id, a);

    if (settingsRows.length > 0) {
      const latest = settingsRows[0];
      if (latest && Number.isInteger(latest.defaultCommissionRateBps)) {
        this.programSettings = {
          defaultCommissionRateBps: latest.defaultCommissionRateBps,
          updatedByAdminId: latest.updatedByAdminId ?? null,
          updatedByAdminEmail: latest.updatedByAdminEmail ?? null,
          updatedAt: latest.updatedAt || Date.now(),
        };
      }
    }

    if (payoutConfigRows.length > 0) {
      const pc = payoutConfigRows[0];
      const base = createDefaultPayoutConfig();
      const privPem =
        decryptServerSecret(
          typeof pc.ed25519PrivateKeyEnc === 'string' ? pc.ed25519PrivateKeyEnc : null,
        ) ?? base.ed25519PrivateKeyPem;
      this.payoutConfig = {
        environment: pc.environment === 'production' ? 'production' : 'test',
        realTransfersEnabled: Boolean(pc.realTransfersEnabled),
        testAccessToken:
          decryptServerSecret(
            typeof pc.testAccessTokenEnc === 'string' ? pc.testAccessTokenEnc : null,
          ) ?? base.testAccessToken,
        prodAccessToken:
          decryptServerSecret(
            typeof pc.prodAccessTokenEnc === 'string' ? pc.prodAccessTokenEnc : null,
          ) ?? base.prodAccessToken,
        ed25519PrivateKeyPem: privPem,
        ed25519PublicKeyPem:
          (typeof pc.ed25519PublicKeyPem === 'string' ? pc.ed25519PublicKeyPem : null) ||
          (privPem ? deriveEd25519PublicKeyFromPrivatePem(privPem) : null),
        webhookSecret:
          decryptServerSecret(
            typeof pc.webhookSecretEnc === 'string' ? pc.webhookSecretEnc : null,
          ) ?? base.webhookSecret,
        webhookUrl: typeof pc.webhookUrl === 'string' ? pc.webhookUrl : '',
        connectionStatus:
          (pc.connectionStatus as MercadoPagoPayoutConnectionStatus) || 'not_configured',
        payoutsAccessVerified: Boolean(pc.payoutsAccessVerified),
        lastTestedAt: pc.lastTestedAt != null ? Number(pc.lastTestedAt) : null,
        lastTestMessage: typeof pc.lastTestMessage === 'string' ? pc.lastTestMessage : null,
        updatedAt: Number(pc.updatedAt) || base.updatedAt,
        updatedByAdminId: typeof pc.updatedByAdminId === 'string' ? pc.updatedByAdminId : null,
        updatedByAdminEmail:
          typeof pc.updatedByAdminEmail === 'string' ? pc.updatedByAdminEmail : null,
      };
    }
  }

  private async upsertFallbackRowAsync(
    baseCategory: string,
    recordKey: string,
    payload: unknown,
  ): Promise<void> {
    const supabase = this.getClient();
    if (!supabase) return;
    const cat = this.getScopedCategory(baseCategory);
    const uuid = toDeterministicUuid(`${cat}:${recordKey}`);
    await supabase.from('quiz_questions').upsert(
      {
        id: uuid,
        category: cat,
        question: recordKey.slice(0, 120),
        option_a: 'v1',
        option_b: JSON.stringify(payload),
        option_c: '-',
        correct_option: 0,
      },
      { onConflict: 'id' },
    );
  }

  private async persistPartnerAsync(record: PartnerProfileRecord): Promise<void> {
    const supabase = this.getClient();
    if (!supabase) return;

    if (this.dedicatedTablesReady) {
      const fullPayload = {
        user_id: toDbId(record.userId, this.scope),
        referral_code: record.referralCode,
        status: record.status,
        commission_rate_bps: record.commissionRateBps,
        default_pix_key_type: record.defaultPixKeyType,
        default_pix_key: encryptServerSecret(record.defaultPixKey),
        default_pix_holder_name: record.defaultPixHolderName,
        default_pix_holder_document: encryptServerSecret(record.defaultPixHolderDocument),
        pix_updated_at: record.pixUpdatedAt ?? null,
        activated_by_admin_id: record.activatedByAdminId,
        activated_by_admin_email: record.activatedByAdminEmail,
        activated_at: record.activatedAt,
        deactivated_at: record.deactivatedAt,
        created_at: record.createdAt,
        updated_at: record.updatedAt,
      };
      const { error } = await supabase.from('partners').upsert(fullPayload, { onConflict: 'user_id' });
      if (error && (isMissingRelationError(error) || isMissingRpcOrColumnError(error))) {
        this.dedicatedTablesReady = false;
      } else if (!error) {
        return;
      } else {
        throw new PartnerDomainError(
          'Falha ao persistir cadastro do parceiro no banco de dados.',
          503,
        );
      }
    }

    await this.upsertFallbackRowAsync(SYS_PARTNERS_CATEGORY, record.userId, record);
  }

  private async persistWithdrawalAsync(record: PartnerWithdrawalRequestRecord): Promise<void> {
    const supabase = this.getClient();
    if (!supabase) return;

    if (this.dedicatedTablesReady) {
      const baseRow = {
        id: toDbId(record.id, this.scope),
        partner_user_id: toDbId(record.partnerUserId, this.scope),
        amount_cents: record.amountCents,
        pix_key_type: record.pixKeyType,
        pix_key: encryptServerSecret(record.pixKey) ?? '',
        holder_name: record.holderName,
        holder_document: encryptServerSecret(record.holderDocument),
        request_day_brt: record.requestDayBrt,
        status: record.status,
        admin_note: record.adminNote,
        payout_reference: record.payoutReference,
        payout_id: record.payoutId,
        payout_transaction_id: record.payoutTransactionId,
        idempotency_key: record.idempotencyKey,
        mp_environment: record.mpEnvironment,
        mp_status: record.mpStatus,
        mp_status_detail: record.mpStatusDetail,
        payout_error: record.payoutError,
        processed_by_admin_id: record.processedByAdminId,
        created_at: record.createdAt,
        processed_at: record.processedAt,
        last_synced_at: record.lastSyncedAt,
      };
      const extendedRow = {
        ...baseRow,
        confirmed_by_partner: record.confirmedByPartner ?? true,
        confirmed_at: record.confirmedAt ?? record.createdAt,
        quota_released_at: record.quotaReleasedAt ?? null,
        quota_released_reason: record.quotaReleasedReason ?? null,
      };
      let { error } = await supabase
        .from('partner_withdrawal_requests')
        .upsert(extendedRow, { onConflict: 'id' });
      if (error && isMissingRpcOrColumnError(error)) {
        const retry = await supabase
          .from('partner_withdrawal_requests')
          .upsert(baseRow, { onConflict: 'id' });
        error = retry.error;
      }
      if (error && error.code === '23505') {
        throw new PartnerDomainError(
          'É permitido apenas 1 saque por dia (horário oficial de Brasília) ou solicitação duplicada em andamento.',
          409,
        );
      }
      if (error && (isMissingRelationError(error) || isMissingRpcOrColumnError(error))) {
        this.dedicatedTablesReady = false;
      } else if (!error) {
        return;
      } else {
        throw new PartnerDomainError(
          'Falha ao persistir solicitação de saque no banco de dados.',
          503,
        );
      }
    }

    await this.upsertFallbackRowAsync(SYS_WITHDRAWALS_CATEGORY, record.id, record);
  }

  private async persistPayoutConfigAsync(cfg: MercadoPagoPayoutsAdminConfigRecord): Promise<void> {
    const supabase = this.getClient();
    if (!supabase) return;

    const encodedFallback = {
      environment: cfg.environment,
      realTransfersEnabled: cfg.realTransfersEnabled,
      testAccessTokenEnc: encryptServerSecret(cfg.testAccessToken),
      prodAccessTokenEnc: encryptServerSecret(cfg.prodAccessToken),
      ed25519PrivateKeyEnc: encryptServerSecret(cfg.ed25519PrivateKeyPem),
      ed25519PublicKeyPem: cfg.ed25519PublicKeyPem,
      webhookSecretEnc: encryptServerSecret(cfg.webhookSecret),
      webhookUrl: cfg.webhookUrl,
      connectionStatus: cfg.connectionStatus,
      payoutsAccessVerified: cfg.payoutsAccessVerified,
      lastTestedAt: cfg.lastTestedAt,
      lastTestMessage: cfg.lastTestMessage,
      updatedAt: cfg.updatedAt,
      updatedByAdminId: cfg.updatedByAdminId,
      updatedByAdminEmail: cfg.updatedByAdminEmail,
    };

    if (this.dedicatedTablesReady) {
      const { error } = await supabase.from('partner_payout_provider_config').upsert(
        {
          id: 'default',
          environment: cfg.environment,
          real_transfers_enabled: cfg.realTransfersEnabled,
          test_access_token_enc: encodedFallback.testAccessTokenEnc,
          prod_access_token_enc: encodedFallback.prodAccessTokenEnc,
          ed25519_private_key_enc: encodedFallback.ed25519PrivateKeyEnc,
          ed25519_public_key_pem: cfg.ed25519PublicKeyPem,
          webhook_secret_enc: encodedFallback.webhookSecretEnc,
          webhook_url: cfg.webhookUrl,
          connection_status: cfg.connectionStatus,
          payouts_access_verified: cfg.payoutsAccessVerified,
          last_tested_at: cfg.lastTestedAt,
          last_test_message: cfg.lastTestMessage,
          updated_by_admin_id: cfg.updatedByAdminId,
          updated_by_admin_email: cfg.updatedByAdminEmail,
          updated_at: cfg.updatedAt,
        },
        { onConflict: 'id' },
      );
      if (!error) return;
      if (!isMissingRelationError(error) && !isMissingRpcOrColumnError(error)) {
        throw new PartnerDomainError(
          'Falha ao persistir configuração de Payout no banco de dados.',
          503,
        );
      }
    }

    await this.upsertFallbackRowAsync(SYS_PAYOUT_CONFIG_CATEGORY, 'default', encodedFallback);
  }

  private async persistWalletAsync(record: PartnerWalletRecord): Promise<void> {
    const supabase = this.getClient();
    if (!supabase) return;

    if (this.dedicatedTablesReady) {
      const { error } = await supabase.from('partner_wallets').upsert(
        {
          partner_user_id: toDbId(record.partnerUserId, this.scope),
          available_cents: record.availableCents,
          pending_cents: record.pendingCents,
          reserved_cents: record.reservedCents,
          total_earned_cents: record.totalEarnedCents,
          total_withdrawn_cents: record.totalWithdrawnCents,
          version: record.version,
          created_at: record.createdAt,
          updated_at: record.updatedAt,
        },
        { onConflict: 'partner_user_id' },
      );
      if (error && (isMissingRelationError(error) || isMissingRpcOrColumnError(error))) {
        this.dedicatedTablesReady = false;
      } else if (!error) {
        return;
      } else {
        throw new PartnerDomainError(
          'Falha de integridade ao atualizar carteira do parceiro no banco de dados.',
          503,
        );
      }
    }

    await this.upsertFallbackRowAsync(SYS_WALLETS_CATEGORY, record.partnerUserId, record);
  }

  private async persistReferralAsync(record: PartnerReferralRecord): Promise<void> {
    const supabase = this.getClient();
    if (!supabase) return;

    if (this.dedicatedTablesReady) {
      const { error } = await supabase.from('partner_referrals').upsert(
        {
          id: toDbId(record.id, this.scope),
          partner_user_id: toDbId(record.partnerUserId, this.scope),
          referred_user_id: toDbId(record.referredUserId, this.scope),
          referral_code_used: record.referralCodeUsed,
          signup_method: record.signupMethod,
          created_at: record.createdAt,
        },
        { onConflict: 'referred_user_id' },
      );
      if (error && isMissingRelationError(error)) {
        this.dedicatedTablesReady = false;
      } else if (!error) {
        return;
      } else {
        throw new PartnerDomainError(
          'Falha ao persistir indicação de parceiro no banco de dados.',
          503,
        );
      }
    }

    await this.upsertFallbackRowAsync(SYS_REFERRALS_CATEGORY, record.referredUserId, record);
  }

  private async persistCommissionAsync(record: PartnerCommissionRecord): Promise<void> {
    const supabase = this.getClient();
    if (!supabase) return;

    if (this.dedicatedTablesReady) {
      const { error } = await supabase.from('partner_commissions').upsert(
        {
          id: toDbId(record.id, this.scope),
          partner_user_id: toDbId(record.partnerUserId, this.scope),
          referred_user_id: toDbId(record.referredUserId, this.scope),
          order_id: record.orderId,
          mp_payment_id: record.mpPaymentId,
          package_id: record.packageId,
          package_name: record.packageName,
          order_amount_cents: record.orderAmountCents,
          commission_rate_bps: record.commissionRateBps,
          commission_amount_cents: record.commissionAmountCents,
          status: record.status,
          created_at: record.createdAt,
          credited_at: record.creditedAt,
          reversed_at: record.reversedAt,
          reversal_reason: record.reversalReason,
          updated_at: record.updatedAt,
        },
        { onConflict: 'id' },
      );
      if (error && (isMissingRelationError(error) || isMissingRpcOrColumnError(error))) {
        this.dedicatedTablesReady = false;
      } else if (!error) {
        return;
      } else {
        throw new PartnerDomainError(
          'Falha ao persistir comissão de parceiro no banco de dados.',
          503,
        );
      }
    }

    await this.upsertFallbackRowAsync(SYS_COMMISSIONS_CATEGORY, record.id, record);
  }

  private async persistLedgerEntryAsync(entry: PartnerWalletLedgerEntry): Promise<void> {
    const supabase = this.getClient();
    if (!supabase) return;

    if (this.dedicatedTablesReady) {
      const { error } = await supabase.from('partner_wallet_ledger').insert({
        id: toDbId(entry.id, this.scope),
        partner_user_id: toDbId(entry.partnerUserId, this.scope),
        entry_type: entry.entryType,
        delta_cents: entry.deltaCents,
        pending_delta_cents: entry.pendingDeltaCents,
        balance_before_cents: entry.balanceBeforeCents,
        balance_after_cents: entry.balanceAfterCents,
        pending_before_cents: entry.pendingBeforeCents,
        pending_after_cents: entry.pendingAfterCents,
        reference_type: entry.referenceType,
        reference_id: entry.referenceId,
        idempotency_key: entry.idempotencyKey,
        description: entry.description,
        created_at: entry.createdAt,
      });
      if (error && (isMissingRelationError(error) || isMissingRpcOrColumnError(error))) {
        this.dedicatedTablesReady = false;
      } else if (!error || error.code === '23505') {
        return;
      } else {
        throw new PartnerDomainError(
          'Falha ao registrar lançamento no ledger do parceiro.',
          503,
        );
      }
    }

    await this.upsertFallbackRowAsync(SYS_LEDGER_CATEGORY, entry.id, entry);
  }

  private async persistProgramSettingsAsync(settings: PartnerProgramSettings): Promise<void> {
    const supabase = this.getClient();
    if (!supabase) return;

    if (this.dedicatedTablesReady) {
      const { error } = await supabase.from('partner_program_settings').upsert(
        {
          id: 'default',
          default_commission_rate_bps: settings.defaultCommissionRateBps,
          updated_by_admin_id: settings.updatedByAdminId,
          updated_by_admin_email: settings.updatedByAdminEmail,
          updated_at: settings.updatedAt,
        },
        { onConflict: 'id' },
      );
      if (!error) return;
      if (!isMissingRelationError(error) && !isMissingRpcOrColumnError(error)) {
        throw new PartnerDomainError(
          'Falha ao persistir configuração de Payout no banco de dados.',
          503,
        );
      }
    }

    await this.upsertFallbackRowAsync(SYS_SETTINGS_CATEGORY, 'default', settings);
  }

  private async persistAuditLogAsync(entry: PartnerAdminAuditLogRecord): Promise<void> {
    const supabase = this.getClient();
    if (!supabase) return;

    if (this.dedicatedTablesReady) {
      const { error } = await supabase.from('partner_admin_audit_logs').upsert(
        {
          id: toDbId(entry.id, this.scope),
          partner_user_id: toDbId(entry.partnerUserId, this.scope),
          action: entry.action,
          admin_user_id: entry.adminUserId,
          admin_email: entry.adminEmail,
          detail: entry.detail,
          metadata: entry.metadata,
          created_at: entry.createdAt,
        },
        { onConflict: 'id' },
      );
      if (error && isMissingRelationError(error)) {
        this.dedicatedTablesReady = false;
      } else if (!error) {
        return;
      }
    }

    await this.upsertFallbackRowAsync(SYS_AUDIT_CATEGORY, entry.id, entry);
  }

  private async appendAuditLogAsync(params: {
    partnerUserId: string;
    action: PartnerAdminAuditAction;
    adminUserId: string;
    adminEmail: string;
    detail: string;
    metadata?: Record<string, unknown>;
    createdAt?: number;
  }): Promise<PartnerAdminAuditLogRecord> {
    const entry: PartnerAdminAuditLogRecord = {
      id: `paud_${crypto.randomBytes(9).toString('hex')}`,
      partnerUserId: params.partnerUserId,
      action: params.action,
      adminUserId: params.adminUserId,
      adminEmail: params.adminEmail,
      detail: params.detail,
      metadata: params.metadata ?? {},
      createdAt: params.createdAt ?? Date.now(),
    };
    this.auditLogs.set(entry.id, entry);
    await this.persistAuditLogAsync(entry);
    return entry;
  }

  private async appendLedgerEntryOnceAsync(
    entry: Omit<PartnerWalletLedgerEntry, 'id'>,
  ): Promise<PartnerWalletLedgerEntry> {
    for (const existing of this.ledger.values()) {
      if (existing.idempotencyKey === entry.idempotencyKey) {
        return existing;
      }
    }
    const created: PartnerWalletLedgerEntry = {
      id: `pled_${crypto.randomBytes(9).toString('hex')}`,
      ...entry,
    };
    this.ledger.set(created.id, created);
    await this.persistLedgerEntryAsync(created);
    return created;
  }

  private getUsedReferralCodes(excludeUserId?: string): Set<string> {
    const used = new Set<string>();
    for (const partner of this.partners.values()) {
      if (excludeUserId && partner.userId === excludeUserId) continue;
      used.add(partner.referralCode.toLowerCase());
    }
    return used;
  }

  getPartnerAccountFlags(userId: string): PartnerAccountFlags {
    const partner = this.partners.get(userId);
    if (!partner) {
      return {
        isPartner: false,
        partnerStatus: null,
        partnerReferralCode: null,
      };
    }
    return {
      isPartner: partner.status === 'active',
      partnerStatus: partner.status,
      partnerReferralCode: partner.referralCode,
    };
  }

  async getPartnerAccountFlagsAsync(userId: string): Promise<PartnerAccountFlags> {
    await this.ensureHydratedAsync();
    return this.getPartnerAccountFlags(userId);
  }

  async getPartnerByUserIdAsync(userId: string): Promise<PartnerProfileRecord | null> {
    await this.ensureHydratedAsync();
    const record = this.partners.get(userId);
    return record ? { ...record } : null;
  }

  async getPartnerByReferralCodeAsync(code: string): Promise<PartnerProfileRecord | null> {
    await this.ensureHydratedAsync();
    const normalized = normalizePartnerReferralCode(code);
    if (!normalized) return null;
    for (const partner of this.partners.values()) {
      if (partner.referralCode.toLowerCase() === normalized) {
        return { ...partner };
      }
    }
    return null;
  }

  async isActivePartnerAsync(userId: string): Promise<boolean> {
    await this.ensureHydratedAsync();
    const partner = this.partners.get(userId);
    return Boolean(partner && partner.status === 'active');
  }

  async activatePartnerAsync(input: ActivatePartnerInput): Promise<{
    partner: PartnerProfileRecord;
    wallet: PartnerWalletRecord;
    wasReactivated: boolean;
    walletCreated: boolean;
  }> {
    await this.ensureHydratedAsync();
    const now = Date.now();
    const userId = String(input.userId || '').trim();
    if (!userId) {
      throw new PartnerDomainError('Usuário inválido para ativação de parceiro.', 400);
    }

    const existing = this.partners.get(userId);
    const usedCodes = this.getUsedReferralCodes(userId);
    let resolvedReferralCode: string;

    if (input.customReferralCode && input.customReferralCode.trim().length > 0) {
      const normalizedCustom = normalizePartnerReferralCode(input.customReferralCode);
      if (!isValidPartnerReferralCode(normalizedCustom)) {
        throw new PartnerDomainError(
          'Código de indicação inválido. Use entre 4 e 24 caracteres alfanuméricos.',
          400,
        );
      }
      if (usedCodes.has(normalizedCustom)) {
        throw new PartnerDomainError(
          'Este código exclusivo de indicação já está em uso por outro parceiro.',
          409,
        );
      }
      resolvedReferralCode = normalizedCustom;
    } else if (existing?.referralCode) {
      resolvedReferralCode = existing.referralCode;
    } else {
      resolvedReferralCode = generateUniquePartnerReferralCode({
        displayName: input.displayName,
        tiktokUsername: input.tiktokUsername,
        email: input.email,
        userId,
        existingCodes: usedCodes,
      });
    }

    const commissionRateBps =
      typeof input.commissionRateBps === 'number' &&
      Number.isInteger(input.commissionRateBps) &&
      input.commissionRateBps >= MIN_PARTNER_COMMISSION_BPS &&
      input.commissionRateBps <= MAX_PARTNER_COMMISSION_BPS
        ? input.commissionRateBps
        : existing?.commissionRateBps ?? this.programSettings.defaultCommissionRateBps;

    const wasReactivated = Boolean(existing && existing.status === 'inactive');
    const codeChanged = Boolean(existing && existing.referralCode !== resolvedReferralCode);
    const noteSuffix = input.adminNote?.trim() ? ` Motivo: ${input.adminNote.trim().slice(0, 240)}` : '';

    const partnerRecord: PartnerProfileRecord = existing
      ? {
          ...existing,
          referralCode: resolvedReferralCode,
          status: 'active',
          commissionRateBps,
          activatedByAdminId: input.adminUserId,
          activatedByAdminEmail: input.adminEmail,
          activatedAt: existing.status === 'active' ? existing.activatedAt : now,
          deactivatedAt: null,
          updatedAt: now,
        }
      : {
          userId,
          referralCode: resolvedReferralCode,
          status: 'active',
          commissionRateBps,
          defaultPixKeyType: null,
          defaultPixKey: null,
          defaultPixHolderName: null,
          defaultPixHolderDocument: null,
          pixUpdatedAt: null,
          activatedByAdminId: input.adminUserId,
          activatedByAdminEmail: input.adminEmail,
          activatedAt: now,
          deactivatedAt: null,
          createdAt: now,
          updatedAt: now,
        };

    this.partners.set(userId, partnerRecord);
    await this.persistPartnerAsync(partnerRecord);

    let wallet = this.wallets.get(userId);
    let walletCreated = false;
    if (!wallet) {
      wallet = createZeroWallet(userId, now);
      this.wallets.set(userId, wallet);
      await this.persistWalletAsync(wallet);
      walletCreated = true;

      await this.appendLedgerEntryOnceAsync({
        partnerUserId: userId,
        entryType: 'wallet_created',
        deltaCents: 0,
        pendingDeltaCents: 0,
        balanceBeforeCents: 0,
        balanceAfterCents: 0,
        pendingBeforeCents: 0,
        pendingAfterCents: 0,
        referenceType: 'wallet',
        referenceId: userId,
        idempotencyKey: `wallet_created:${userId}`,
        description: 'Carteira financeira do parceiro criada com saldo inicial R$ 0,00.',
        createdAt: now,
      });

      await this.appendAuditLogAsync({
        partnerUserId: userId,
        action: 'wallet_created',
        adminUserId: input.adminUserId,
        adminEmail: input.adminEmail,
        detail: `Carteira financeira criada para ${input.displayName || input.email} (código ${resolvedReferralCode}).`,
        metadata: {
          referralCode: resolvedReferralCode,
          initialBalanceCents: 0,
        },
        createdAt: now,
      });
    }

    if (!existing) {
      await this.appendAuditLogAsync({
        partnerUserId: userId,
        action: 'partner_activated',
        adminUserId: input.adminUserId,
        adminEmail: input.adminEmail,
        detail: `Usuário ${input.displayName || input.email} promovido a parceiro ativo com código ${resolvedReferralCode} (${(commissionRateBps / 100).toFixed(0)}% de comissão).${noteSuffix}`,
        metadata: {
          referralCode: resolvedReferralCode,
          commissionRateBps,
          email: input.email,
        },
        createdAt: now + 1,
      });
    } else if (wasReactivated) {
      await this.appendAuditLogAsync({
        partnerUserId: userId,
        action: 'partner_reactivated',
        adminUserId: input.adminUserId,
        adminEmail: input.adminEmail,
        detail: `Condição de parceiro reativada para ${input.displayName || input.email} (código ${resolvedReferralCode}, saldo preservado).${noteSuffix}`,
        metadata: {
          referralCode: resolvedReferralCode,
          commissionRateBps,
          availableCents: wallet.availableCents,
        },
        createdAt: now + 1,
      });
    }

    if (codeChanged) {
      await this.appendAuditLogAsync({
        partnerUserId: userId,
        action: 'referral_code_updated',
        adminUserId: input.adminUserId,
        adminEmail: input.adminEmail,
        detail: `Código exclusivo atualizado de ${existing?.referralCode} para ${resolvedReferralCode}.${noteSuffix}`,
        metadata: {
          previousReferralCode: existing?.referralCode ?? null,
          newReferralCode: resolvedReferralCode,
        },
        createdAt: now + 2,
      });
    }

    return {
      partner: { ...partnerRecord },
      wallet: { ...wallet },
      wasReactivated,
      walletCreated,
    };
  }

  async deactivatePartnerAsync(input: DeactivatePartnerInput): Promise<{
    partner: PartnerProfileRecord;
    wallet: PartnerWalletRecord;
  }> {
    await this.ensureHydratedAsync();
    const userId = String(input.userId || '').trim();
    const existing = this.partners.get(userId);
    if (!existing) {
      throw new PartnerDomainError('Este usuário não possui perfil de parceiro.', 404);
    }

    const now = Date.now();
    const updated: PartnerProfileRecord = {
      ...existing,
      status: 'inactive',
      deactivatedAt: now,
      updatedAt: now,
    };
    this.partners.set(userId, updated);
    await this.persistPartnerAsync(updated);

    const wallet = this.wallets.get(userId) ?? createZeroWallet(userId, existing.createdAt);
    const noteSuffix = input.adminNote?.trim() ? ` Motivo: ${input.adminNote.trim().slice(0, 240)}` : '';

    await this.appendAuditLogAsync({
      partnerUserId: userId,
      action: 'partner_deactivated',
      adminUserId: input.adminUserId,
      adminEmail: input.adminEmail,
      detail: `Condição de parceiro removida (código ${updated.referralCode}, carteira e histórico preservados).${noteSuffix}`,
      metadata: {
        referralCode: updated.referralCode,
        availableCents: wallet.availableCents,
        totalEarnedCents: wallet.totalEarnedCents,
      },
      createdAt: now,
    });

    return {
      partner: { ...updated },
      wallet: { ...wallet },
    };
  }

  private buildPartnerSummary(
    partner: PartnerProfileRecord,
    origin: string,
  ): PartnerAccountSummary {
    const wallet =
      this.wallets.get(partner.userId) ?? createZeroWallet(partner.userId, partner.createdAt);
    let referralsCount = 0;
    for (const r of this.referrals.values()) {
      if (r.partnerUserId === partner.userId) referralsCount += 1;
    }
    let commissionsCount = 0;
    let pendingCommissionsCount = 0;
    for (const c of this.commissions.values()) {
      if (c.partnerUserId === partner.userId) {
        if (c.status === 'credited') commissionsCount += 1;
        else if (c.status === 'pending') pendingCommissionsCount += 1;
      }
    }
    let withdrawalsCount = 0;
    let pendingWithdrawalsCount = 0;
    for (const w of this.withdrawals.values()) {
      if (w.partnerUserId === partner.userId) {
        withdrawalsCount += 1;
        if (w.status === 'pending' || w.status === 'approved' || w.status === 'processing') {
          pendingWithdrawalsCount += 1;
        }
      }
    }

    return {
      userId: partner.userId,
      referralCode: partner.referralCode,
      referralUrl: buildPartnerReferralUrl(origin, partner.referralCode),
      status: partner.status,
      commissionRateBps: partner.commissionRateBps,
      activatedAt: partner.activatedAt,
      deactivatedAt: partner.deactivatedAt,
      wallet: { ...wallet },
      pixConfig: buildPartnerPixConfigPublic(partner),
      referralsCount,
      commissionsCount,
      pendingCommissionsCount,
      withdrawalsCount,
      pendingWithdrawalsCount,
    };
  }

  private toPublicWithdrawalDto(
    w: PartnerWithdrawalRequestRecord,
    accountsById?: Map<string, UserAccountPublic>,
  ): PartnerWithdrawalRequestRecord {
    const maskedKey = maskPartnerPixKey(w.pixKeyType, w.pixKey);
    const maskedDoc = w.holderDocument ? maskTaxDocument(w.holderDocument) : null;
    const acc = accountsById?.get(w.partnerUserId);
    return {
      ...w,
      pixKey: maskedKey,
      pixKeyMasked: maskedKey,
      holderDocument: null,
      holderDocumentMasked: maskedDoc,
      ...(acc ? { partnerDisplayName: acc.displayName, partnerEmail: acc.email } : {}),
    };
  }

  async getProgramSettingsAsync(): Promise<PartnerProgramSettings> {
    await this.ensureHydratedAsync();
    return { ...this.programSettings };
  }

  async updateGlobalCommissionRateAsync(
    input: UpdateGlobalCommissionRateInput,
  ): Promise<{ settings: PartnerProgramSettings; updatedPartnersCount: number }> {
    await this.ensureHydratedAsync();
    if (
      !Number.isInteger(input.commissionRateBps) ||
      input.commissionRateBps < MIN_PARTNER_COMMISSION_BPS ||
      input.commissionRateBps > MAX_PARTNER_COMMISSION_BPS
    ) {
      throw new PartnerDomainError(
        'O percentual de comissão deve ficar entre 1% e 50%.',
        400,
      );
    }

    const now = Date.now();
    const previousBps = this.programSettings.defaultCommissionRateBps;
    const nextSettings: PartnerProgramSettings = {
      defaultCommissionRateBps: input.commissionRateBps,
      updatedByAdminId: input.adminUserId,
      updatedByAdminEmail: input.adminEmail,
      updatedAt: now,
    };

    this.programSettings = nextSettings;
    await this.persistProgramSettingsAsync(nextSettings);

    let updatedPartnersCount = 0;
    if (input.applyToExistingPartners) {
      for (const [partnerId, partner] of this.partners.entries()) {
        if (partner.commissionRateBps === input.commissionRateBps) continue;
        const updatedPartner: PartnerProfileRecord = {
          ...partner,
          commissionRateBps: input.commissionRateBps,
          updatedAt: now,
        };
        this.partners.set(partnerId, updatedPartner);
        await this.persistPartnerAsync(updatedPartner);
        updatedPartnersCount += 1;
      }
    }

    const noteSuffix = input.adminNote?.trim() ? ` Motivo: ${input.adminNote.trim().slice(0, 240)}` : '';
    await this.appendAuditLogAsync({
      partnerUserId: 'global_program',
      action: 'global_commission_rate_updated',
      adminUserId: input.adminUserId,
      adminEmail: input.adminEmail,
      detail: `Percentual padrão de comissão atualizado de ${formatCommissionRatePercent(previousBps)} para ${formatCommissionRatePercent(input.commissionRateBps)}${input.applyToExistingPartners ? ` (aplicado a ${updatedPartnersCount} parceiro(s) existente(s))` : ' (aplicado a novos parceiros)'}.${noteSuffix}`,
      metadata: {
        previousRateBps: previousBps,
        newRateBps: input.commissionRateBps,
        applyToExistingPartners: Boolean(input.applyToExistingPartners),
        updatedPartnersCount,
      },
      createdAt: now,
    });

    return {
      settings: { ...nextSettings },
      updatedPartnersCount,
    };
  }

  async updatePartnerCommissionRateAsync(
    input: UpdatePartnerCommissionRateInput,
  ): Promise<{ partner: PartnerProfileRecord; previousRateBps: number }> {
    await this.ensureHydratedAsync();
    const userId = String(input.userId || '').trim();
    const existing = this.partners.get(userId);
    if (!existing) {
      throw new PartnerDomainError('Este usuário não possui perfil de parceiro.', 404);
    }
    if (
      !Number.isInteger(input.commissionRateBps) ||
      input.commissionRateBps < MIN_PARTNER_COMMISSION_BPS ||
      input.commissionRateBps > MAX_PARTNER_COMMISSION_BPS
    ) {
      throw new PartnerDomainError(
        'O percentual de comissão deve ficar entre 1% e 50%.',
        400,
      );
    }

    return this.withKeyLock(this.partnerLocks, userId, async () => {
      const current = this.partners.get(userId);
      if (!current) {
        throw new PartnerDomainError('Este usuário não possui perfil de parceiro.', 404);
      }
      const previousRateBps = current.commissionRateBps;
      const now = Date.now();
      const updated: PartnerProfileRecord = {
        ...current,
        commissionRateBps: input.commissionRateBps,
        updatedAt: now,
      };
      this.partners.set(userId, updated);
      await this.persistPartnerAsync(updated);

      const noteSuffix = input.adminNote?.trim() ? ` Motivo: ${input.adminNote.trim().slice(0, 240)}` : '';
      await this.appendAuditLogAsync({
        partnerUserId: userId,
        action: 'commission_rate_updated',
        adminUserId: input.adminUserId,
        adminEmail: input.adminEmail,
        detail: `Percentual de comissão do parceiro atualizado de ${formatCommissionRatePercent(previousRateBps)} para ${formatCommissionRatePercent(input.commissionRateBps)} para futuras compras elegíveis.${noteSuffix}`,
        metadata: {
          previousRateBps,
          newRateBps: input.commissionRateBps,
        },
        createdAt: now,
      });

      return { partner: { ...updated }, previousRateBps };
    });
  }

  async verifyPartnerWalletIntegrityAsync(
    partnerUserId: string,
  ): Promise<PartnerWalletIntegrityReport> {
    await this.ensureHydratedAsync();
    const wallet =
      this.wallets.get(partnerUserId) ?? createZeroWallet(partnerUserId, Date.now());
    const entries = Array.from(this.ledger.values()).filter(
      (l) => l.partnerUserId === partnerUserId,
    );
    return verifyPartnerWalletLedgerIntegrity(wallet, entries);
  }

  async listAdminPartnersAsync(
    accountsById: Map<string, UserAccountPublic>,
    origin: string,
  ): Promise<AdminPartnerListItem[]> {
    await this.ensureHydratedAsync();
    const list: AdminPartnerListItem[] = [];
    for (const partner of this.partners.values()) {
      const account = accountsById.get(partner.userId);
      const summary = this.buildPartnerSummary(partner, origin);
      list.push({
        ...summary,
        displayName: account?.displayName || 'Usuário removido',
        email: account?.email || '-',
        tiktokUsername: account?.settings?.tiktokUsername || account?.tiktokBinding?.username || null,
        activatedByAdminEmail: partner.activatedByAdminEmail,
      });
    }
    list.sort((a, b) => {
      if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
      return b.activatedAt - a.activatedAt;
    });
    return list;
  }

  async getAdminPartnerDetailAsync(
    userId: string,
    accountsById: Map<string, UserAccountPublic>,
    origin: string,
  ): Promise<AdminPartnerProfileDetail | null> {
    await this.ensureHydratedAsync();
    const partner = this.partners.get(userId);
    if (!partner) return null;

    const account = accountsById.get(userId);
    const summary = this.buildPartnerSummary(partner, origin);
    const partnerItem: AdminPartnerListItem = {
      ...summary,
      displayName: account?.displayName || 'Usuário removido',
      email: account?.email || '-',
      tiktokUsername: account?.settings?.tiktokUsername || account?.tiktokBinding?.username || null,
      activatedByAdminEmail: partner.activatedByAdminEmail,
    };

    const referrals = Array.from(this.referrals.values())
      .filter((r) => r.partnerUserId === userId)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((r) => {
        const refAcc = accountsById.get(r.referredUserId);
        return {
          ...r,
          referredDisplayName: refAcc?.displayName || 'Usuário',
          referredEmail: refAcc?.email || '-',
          referredEmailMasked: maskEmailForPartnerView(refAcc?.email || ''),
          referredTikTokUsername:
            refAcc?.settings?.tiktokUsername || refAcc?.tiktokBinding?.username || null,
        };
      });

    const commissions = Array.from(this.commissions.values())
      .filter((c) => c.partnerUserId === userId)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((c) => {
        const refAcc = accountsById.get(c.referredUserId);
        return {
          ...c,
          referredDisplayName: refAcc?.displayName || 'Usuário indicado',
        };
      });

    const withdrawals = Array.from(this.withdrawals.values())
      .filter((w) => w.partnerUserId === userId)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((w) => this.toPublicWithdrawalDto(w, accountsById));

    const ledger = Array.from(this.ledger.values())
      .filter((l) => l.partnerUserId === userId)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((l) => ({ ...l }));

    const auditLogs = Array.from(this.auditLogs.values())
      .filter((a) => a.partnerUserId === userId)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((a) => ({
        ...a,
        partnerDisplayName: account?.displayName || 'Usuário',
        partnerEmail: account?.email || '-',
      }));

    const ledgerIntegrity = verifyPartnerWalletLedgerIntegrity(partnerItem.wallet, ledger);

    return {
      partner: partnerItem,
      referrals,
      commissions,
      withdrawals,
      ledger,
      auditLogs,
      ledgerIntegrity,
    };
  }

  async getPartnerSelfOverviewAsync(
    userId: string,
    accountsById: Map<string, UserAccountPublic>,
    origin: string,
    nowMs = Date.now(),
  ): Promise<PartnerSelfOverviewPayload | null> {
    await this.ensureHydratedAsync();
    const partner = this.partners.get(userId);
    if (!partner || partner.status !== 'active') {
      return null;
    }

    const summary = this.buildPartnerSummary(partner, origin);

    const referrals = Array.from(this.referrals.values())
      .filter((r) => r.partnerUserId === userId)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((r) => {
        const refAcc = accountsById.get(r.referredUserId);
        return {
          id: r.id,
          partnerUserId: r.partnerUserId,
          referredUserId: r.referredUserId,
          referralCodeUsed: r.referralCodeUsed,
          signupMethod: r.signupMethod,
          createdAt: r.createdAt,
          referredDisplayName: refAcc?.displayName || 'Usuário indicado',
          referredEmailMasked: maskEmailForPartnerView(refAcc?.email || ''),
          referredTikTokUsername:
            refAcc?.settings?.tiktokUsername || refAcc?.tiktokBinding?.username || null,
        };
      });

    const commissions = Array.from(this.commissions.values())
      .filter((c) => c.partnerUserId === userId)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((c) => {
        const refAcc = accountsById.get(c.referredUserId);
        return {
          ...c,
          referredDisplayName: refAcc?.displayName || 'Usuário indicado',
        };
      });

    const withdrawals = Array.from(this.withdrawals.values())
      .filter((w) => w.partnerUserId === userId)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((w) => this.toPublicWithdrawalDto(w));

    const dailyQuota = computeWithdrawalDailyQuota({
      withdrawals: Array.from(this.withdrawals.values()).filter((w) => w.partnerUserId === userId),
      nowMs,
    });

    const ledger = Array.from(this.ledger.values())
      .filter((l) => l.partnerUserId === userId)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((l) => ({ ...l }));

    const ledgerIntegrity = verifyPartnerWalletLedgerIntegrity(summary.wallet, ledger);

    return {
      ok: true,
      partner: summary,
      pixConfig: summary.pixConfig,
      dailyQuota,
      referrals,
      commissions,
      withdrawals,
      ledger,
      ledgerIntegrity,
    };
  }

  async getReferralByReferredUserIdAsync(
    referredUserId: string,
  ): Promise<PartnerReferralRecord | null> {
    await this.ensureHydratedAsync();
    const cleanId = String(referredUserId || '').trim();
    if (!cleanId) return null;
    for (const ref of this.referrals.values()) {
      if (ref.referredUserId === cleanId) {
        return { ...ref };
      }
    }
    return null;
  }

  async getReferralPreviewByCodeAsync(
    rawCode: string | null | undefined,
    accountsById: Map<string, UserAccountPublic>,
  ): Promise<{ valid: boolean; referralCode?: string; partnerDisplayName?: string }> {
    await this.ensureHydratedAsync();
    const normalized = normalizePartnerReferralCode(rawCode);
    if (!isValidPartnerReferralCode(normalized)) {
      return { valid: false };
    }
    const partner = await this.getPartnerByReferralCodeAsync(normalized);
    if (!partner || partner.status !== 'active') {
      return { valid: false };
    }
    const partnerAccount = accountsById.get(partner.userId);
    return {
      valid: true,
      referralCode: partner.referralCode,
      partnerDisplayName: partnerAccount?.displayName || 'Parceiro Level Up Live',
    };
  }

  /**
   * Permanently binds a newly registered user to an active partner.
   * Enforces:
   * - Valid referral code matching an ACTIVE partner
   * - No self-referral (same userId OR same email)
   * - Single permanent partner per user (never overwrites/switches an existing link)
   * - Stores exact timestamp so prior orders are never attributed
   */
  async bindReferralOnSignupAsync(input: {
    referredUserId: string;
    referredEmail?: string | null;
    rawReferralCode?: string | null;
    signupMethod: PartnerReferralSignupMethod;
    accountsById?: Map<string, UserAccountPublic>;
    createdAt?: number;
  }): Promise<
    | { bound: true; referral: PartnerReferralRecord }
    | {
        bound: false;
        reason:
          | 'empty_code'
          | 'invalid_code'
          | 'partner_not_found'
          | 'partner_inactive'
          | 'self_referral'
          | 'already_referred';
      }
  > {
    await this.ensureHydratedAsync();

    const referredUserId = String(input.referredUserId || '').trim();
    if (!referredUserId) {
      return { bound: false, reason: 'invalid_code' };
    }

    const rawCode = String(input.rawReferralCode || '').trim();
    if (!rawCode) {
      return { bound: false, reason: 'empty_code' };
    }

    const normalizedCode = normalizePartnerReferralCode(rawCode);
    if (!isValidPartnerReferralCode(normalizedCode)) {
      return { bound: false, reason: 'invalid_code' };
    }

    // Rule: One partner per user forever — never switch an existing referral binding
    for (const existing of this.referrals.values()) {
      if (existing.referredUserId === referredUserId) {
        return { bound: false, reason: 'already_referred' };
      }
    }

    const partner = await this.getPartnerByReferralCodeAsync(normalizedCode);
    if (!partner) {
      return { bound: false, reason: 'partner_not_found' };
    }
    if (partner.status !== 'active') {
      return { bound: false, reason: 'partner_inactive' };
    }

    // Rule: Block self-referral by userId or matching email
    if (partner.userId === referredUserId) {
      return { bound: false, reason: 'self_referral' };
    }
    const partnerAccount = input.accountsById?.get(partner.userId);
    const cleanReferredEmail = String(input.referredEmail || '').trim().toLowerCase();
    const cleanPartnerEmail = String(partnerAccount?.email || '').trim().toLowerCase();
    if (cleanReferredEmail && cleanPartnerEmail && cleanReferredEmail === cleanPartnerEmail) {
      return { bound: false, reason: 'self_referral' };
    }

    const now = typeof input.createdAt === 'number' && Number.isFinite(input.createdAt)
      ? input.createdAt
      : Date.now();

    const record: PartnerReferralRecord = {
      id: `pref_${crypto.randomBytes(9).toString('hex')}`,
      partnerUserId: partner.userId,
      referredUserId,
      referralCodeUsed: partner.referralCode,
      signupMethod: input.signupMethod,
      createdAt: now,
    };

    this.referrals.set(record.id, record);
    await this.persistReferralAsync(record);

    return { bound: true, referral: { ...record } };
  }

  /**
   * Authoritative eligibility check ensuring:
   * - Unlinked users NEVER generate commissions
   * - Purchases made BEFORE the referral binding timestamp NEVER generate commissions
   * - Self-referrals NEVER generate commissions
   * - Inactive partners NEVER accrue new commissions
   */
  async isOrderEligibleForCommissionAsync(input: {
    buyerUserId: string;
    orderCreatedAt: number;
  }): Promise<
    | {
        eligible: true;
        partner: PartnerProfileRecord;
        referral: PartnerReferralRecord;
      }
    | {
        eligible: false;
        reason:
          | 'not_referred'
          | 'order_before_referral'
          | 'partner_not_found'
          | 'partner_inactive'
          | 'self_referral';
      }
  > {
    await this.ensureHydratedAsync();
    const referral = await this.getReferralByReferredUserIdAsync(input.buyerUserId);
    if (!referral) {
      return { eligible: false, reason: 'not_referred' };
    }
    if (referral.partnerUserId === input.buyerUserId) {
      return { eligible: false, reason: 'self_referral' };
    }
    if (!Number.isFinite(input.orderCreatedAt) || input.orderCreatedAt < referral.createdAt) {
      return { eligible: false, reason: 'order_before_referral' };
    }
    const partner = this.partners.get(referral.partnerUserId);
    if (!partner) {
      return { eligible: false, reason: 'partner_not_found' };
    }
    if (partner.status !== 'active') {
      return { eligible: false, reason: 'partner_inactive' };
    }
    return {
      eligible: true,
      partner: { ...partner },
      referral,
    };
  }

  private findCommissionByOrderId(orderId: string): PartnerCommissionRecord | null {
    for (const c of this.commissions.values()) {
      if (c.orderId === orderId) return c;
    }
    return null;
  }

  private findCommissionByMpPaymentId(mpPaymentId: string): PartnerCommissionRecord | null {
    const clean = mpPaymentId.trim();
    if (!clean) return null;
    for (const c of this.commissions.values()) {
      if (c.mpPaymentId === clean) return c;
    }
    return null;
  }

  private findLedgerByIdempotencyKey(idempotencyKey: string): PartnerWalletLedgerEntry | null {
    for (const entry of this.ledger.values()) {
      if (entry.idempotencyKey === idempotencyKey) return entry;
    }
    return null;
  }

  /**
   * Authoritative, atomic, concurrency-protected payment-to-commission ledger processor.
   * Integrates directly with existing Mercado Pago order lifecycle transitions:
   * - pending    -> records individual pending commission + pending_cents (available_cents untouched)
   * - approved   -> credits available_cents & total_earned_cents (moves from pending if previously pending)
   * - rejected   -> never credits; releases pending_cents if previously pending
   * - expired    -> never credits; releases pending_cents if previously pending
   * - cancelled  -> reverses credited commission via financial adjustment OR releases pending_cents
   * - refunded   -> reverses credited commission via financial adjustment OR releases pending_cents
   *
   * Enforces:
   * - Strict integer cents on every monetary value
   * - Zero duplicate commissions (idempotent by orderId, mpPaymentId, and ledger idempotencyKey)
   * - No wallet balance mutation without a matching immutable ledger entry
   * - Per-order + per-partner async mutex locks AND PostgreSQL FOR UPDATE atomic RPC transaction
   */
  async processPaymentOrderCommissionAsync(
    input: ProcessPaymentOrderCommissionInput,
  ): Promise<PartnerPaymentCommissionSyncResult> {
    await this.ensureHydratedAsync();

    const orderId = String(input.orderId || '').trim();
    const buyerUserId = String(input.buyerUserId || '').trim();
    const mpPaymentId =
      typeof input.mpPaymentId === 'string' && input.mpPaymentId.trim()
        ? input.mpPaymentId.trim()
        : null;
    const orderAmountCents = Number(input.orderAmountCents);

    if (!orderId || !buyerUserId) {
      return { action: 'ignored', reason: 'missing_order_or_buyer' };
    }
    if (!Number.isInteger(orderAmountCents) || orderAmountCents <= 0) {
      return { action: 'ignored', reason: 'invalid_integer_cents_amount' };
    }

    return this.withKeyLock(this.orderLocks, orderId, async () => {
      const now =
        typeof input.nowMs === 'number' && Number.isFinite(input.nowMs)
          ? Math.round(input.nowMs)
          : Date.now();

      const existingByOrder = this.findCommissionByOrderId(orderId);
      const existingByMp = !existingByOrder && mpPaymentId ? this.findCommissionByMpPaymentId(mpPaymentId) : null;

      // Guard against duplicate commissions across different orderIds sharing the same MP payment ID
      if (existingByMp && existingByMp.orderId !== orderId) {
        const dupWallet = this.wallets.get(existingByMp.partnerUserId);
        return {
          action: 'already_processed',
          reason: 'duplicate_mp_payment_id',
          partnerUserId: existingByMp.partnerUserId,
          commission: { ...existingByMp },
          ...(dupWallet ? { wallet: { ...dupWallet } } : {}),
        };
      }

      // Resolve partner: either from existing commission (so reversals still work even if partner later deactivated)
      // or via authoritative referral eligibility check for new pending/approved orders
      let partnerUserId: string;
      let commissionRateBps: number;

      if (existingByOrder) {
        partnerUserId = existingByOrder.partnerUserId;
        commissionRateBps = existingByOrder.commissionRateBps;
        // Re-verify partner is still active before crediting a previously pending commission (reversals still allowed)
        if (input.orderStatus === 'approved' && existingByOrder.status === 'pending') {
          const existingPartner = this.partners.get(partnerUserId);
          if (!existingPartner || existingPartner.status !== 'active') {
            return { action: 'not_eligible', reason: 'partner_inactive', partnerUserId };
          }
        }
      } else {
        // Rejected / cancelled / expired / refunded orders without a prior commission never create anything
        if (input.orderStatus !== 'pending' && input.orderStatus !== 'approved') {
          return { action: 'ignored', reason: `status_${input.orderStatus}_no_commission` };
        }
        const eligibility = await this.isOrderEligibleForCommissionAsync({
          buyerUserId,
          orderCreatedAt: input.orderCreatedAt,
        });
        if (!eligibility.eligible) {
          return { action: 'not_eligible', reason: eligibility.reason };
        }
        partnerUserId = eligibility.partner.userId;
        commissionRateBps = eligibility.partner.commissionRateBps;
      }

      return this.withKeyLock(this.partnerLocks, partnerUserId, async () => {
        const wallet = this.wallets.get(partnerUserId);
        if (!wallet) {
          return { action: 'not_eligible', reason: 'wallet_not_found', partnerUserId };
        }

        const currentComm = this.findCommissionByOrderId(orderId);
        const computedCommissionCents = currentComm
          ? currentComm.commissionAmountCents
          : calculatePartnerCommissionCents(orderAmountCents, commissionRateBps);

        if (!Number.isInteger(computedCommissionCents) || computedCommissionCents < 0) {
          return { action: 'ignored', reason: 'invalid_commission_cents', partnerUserId };
        }

        const commissionId = currentComm?.id ?? `pcom_${crypto.randomBytes(9).toString('hex')}`;
        const ledgerId = `pled_${crypto.randomBytes(9).toString('hex')}`;

        // 1. Primary path: PostgreSQL ACID transaction with SELECT ... FOR UPDATE & ledger trigger guard
        const supabase = this.getClient();
        if (supabase && this.dedicatedTablesReady && this.atomicRpcReady) {
          const { data: rpcData, error: rpcErr } = await supabase.rpc(
            'rpc_partner_process_payment_commission',
            {
              p_commission_id: toDbId(commissionId, this.scope),
              p_ledger_id: toDbId(ledgerId, this.scope),
              p_partner_user_id: toDbId(partnerUserId, this.scope),
              p_referred_user_id: toDbId(buyerUserId, this.scope),
              p_order_id: orderId,
              p_mp_payment_id: mpPaymentId,
              p_package_id: input.packageId,
              p_package_name: input.packageName,
              p_order_amount_cents: orderAmountCents,
              p_commission_rate_bps: commissionRateBps,
              p_commission_amount_cents: computedCommissionCents,
              p_payment_status: input.orderStatus,
              p_now_ms: now,
            },
          );

          if (!rpcErr && rpcData && typeof rpcData === 'object') {
            // Re-hydrate authoritative state from DB to keep memory cache 100% synced
            await this.ensureHydratedAsync(true);
            const refreshedComm = this.findCommissionByOrderId(orderId);
            const refreshedWallet = this.wallets.get(partnerUserId);
            const action = String((rpcData as Record<string, unknown>).action || 'ignored') as PartnerPaymentCommissionSyncResult['action'];
            const reason =
              typeof (rpcData as Record<string, unknown>).reason === 'string'
                ? String((rpcData as Record<string, unknown>).reason)
                : undefined;
            const latestLedger = Array.from(this.ledger.values())
              .filter((l) => l.partnerUserId === partnerUserId && l.referenceId === orderId)
              .sort((a, b) => b.createdAt - a.createdAt)[0];
            return {
              action,
              ...(reason ? { reason } : {}),
              partnerUserId,
              ...(refreshedComm ? { commission: { ...refreshedComm } } : {}),
              ...(refreshedWallet ? { wallet: { ...refreshedWallet } } : {}),
              ...(latestLedger ? { ledgerEntry: { ...latestLedger } } : {}),
            };
          }

          if (rpcErr) {
            if (isMissingRpcOrColumnError(rpcErr)) {
              this.atomicRpcReady = false;
            } else {
              throw new PartnerDomainError(
                'Falha ao processar comissão de parceiro de forma atômica no banco de dados.',
                503,
              );
            }
          }
        }

        // 2. Transactional locked in-memory + persistent fallback path with snapshot rollback
        return this.applyCommissionTransitionLockedAsync({
          commissionId,
          ledgerId,
          partnerUserId,
          buyerUserId,
          orderId,
          mpPaymentId,
          packageId: input.packageId,
          packageName: input.packageName,
          orderAmountCents,
          commissionRateBps,
          commissionAmountCents: computedCommissionCents,
          orderStatus: input.orderStatus,
          now,
        });
      });
    });
  }

  private async applyCommissionTransitionLockedAsync(params: {
    commissionId: string;
    ledgerId: string;
    partnerUserId: string;
    buyerUserId: string;
    orderId: string;
    mpPaymentId: string | null;
    packageId: string;
    packageName: string;
    orderAmountCents: number;
    commissionRateBps: number;
    commissionAmountCents: number;
    orderStatus: PaymentOrderStatus;
    now: number;
  }): Promise<PartnerPaymentCommissionSyncResult> {
    const wallet = this.wallets.get(params.partnerUserId);
    if (!wallet) {
      return { action: 'not_eligible', reason: 'wallet_not_found', partnerUserId: params.partnerUserId };
    }

    const existing = this.findCommissionByOrderId(params.orderId);
    const prevWalletSnapshot = { ...wallet };
    const prevCommissionSnapshot = existing ? { ...existing } : null;

    let action: PartnerPaymentCommissionSyncResult['action'] = 'ignored';
    let entryType: PartnerWalletLedgerEntry['entryType'] | null = null;
    let idempotencyKey = '';
    let deltaCents = 0;
    let pendingDeltaCents = 0;
    let earnedDeltaCents = 0;
    let description = '';
    let nextCommission: PartnerCommissionRecord | null = null;

    if (params.orderStatus === 'pending') {
      if (existing) {
        return {
          action: 'already_processed',
          partnerUserId: params.partnerUserId,
          commission: { ...existing },
          wallet: { ...wallet },
        };
      }

      const rateLabel = formatCommissionRatePercent(params.commissionRateBps);
      entryType = 'commission_pending';
      idempotencyKey = `commission_pending:${params.orderId}`;
      deltaCents = 0;
      pendingDeltaCents = params.commissionAmountCents;
      earnedDeltaCents = 0;
      description = `Comissão pendente (${rateLabel}) do pedido ${params.orderId} (${params.packageName}) aguardando confirmação de pagamento.`;
      action = 'pending_recorded';
      nextCommission = {
        id: params.commissionId,
        partnerUserId: params.partnerUserId,
        referredUserId: params.buyerUserId,
        orderId: params.orderId,
        mpPaymentId: params.mpPaymentId,
        packageId: params.packageId,
        packageName: params.packageName,
        orderAmountCents: params.orderAmountCents,
        commissionRateBps: params.commissionRateBps,
        commissionAmountCents: params.commissionAmountCents,
        status: 'pending',
        createdAt: params.now,
        creditedAt: null,
        reversedAt: null,
        reversalReason: null,
        updatedAt: params.now,
      };
    } else if (params.orderStatus === 'approved') {
      if (existing) {
        if (existing.status === 'credited' || existing.status === 'reversed') {
          return {
            action: 'already_processed',
            partnerUserId: params.partnerUserId,
            commission: { ...existing },
            wallet: { ...wallet },
          };
        }
        const rateLabel = formatCommissionRatePercent(existing.commissionRateBps);
        entryType = 'commission_earned';
        idempotencyKey = `commission_earned:${params.orderId}`;
        deltaCents = existing.commissionAmountCents;
        pendingDeltaCents = existing.status === 'pending' ? -existing.commissionAmountCents : 0;
        earnedDeltaCents = existing.commissionAmountCents;
        description = `Comissão confirmada (${rateLabel}) do pedido ${params.orderId} (${existing.packageName}).`;
        action = 'credited';
        nextCommission = {
          ...existing,
          mpPaymentId: params.mpPaymentId ?? existing.mpPaymentId,
          status: 'credited',
          creditedAt: params.now,
          updatedAt: params.now,
        };
      } else {
        const rateLabel = formatCommissionRatePercent(params.commissionRateBps);
        entryType = 'commission_earned';
        idempotencyKey = `commission_earned:${params.orderId}`;
        deltaCents = params.commissionAmountCents;
        pendingDeltaCents = 0;
        earnedDeltaCents = params.commissionAmountCents;
        description = `Comissão confirmada (${rateLabel}) do pedido ${params.orderId} (${params.packageName}).`;
        action = 'credited';
        nextCommission = {
          id: params.commissionId,
          partnerUserId: params.partnerUserId,
          referredUserId: params.buyerUserId,
          orderId: params.orderId,
          mpPaymentId: params.mpPaymentId,
          packageId: params.packageId,
          packageName: params.packageName,
          orderAmountCents: params.orderAmountCents,
          commissionRateBps: params.commissionRateBps,
          commissionAmountCents: params.commissionAmountCents,
          status: 'credited',
          createdAt: params.now,
          creditedAt: params.now,
          reversedAt: null,
          reversalReason: null,
          updatedAt: params.now,
        };
      }
    } else if (params.orderStatus === 'cancelled' || params.orderStatus === 'refunded') {
      if (!existing) {
        return {
          action: 'ignored',
          reason: 'no_commission_for_order',
          partnerUserId: params.partnerUserId,
          wallet: { ...wallet },
        };
      }
      const reversalReason: PartnerCommissionReversalReason = params.orderStatus;
      const reasonText = params.orderStatus === 'refunded' ? 'reembolso' : 'cancelamento';

      if (existing.status === 'credited') {
        entryType = 'commission_reversal';
        idempotencyKey = `commission_reversal:${params.orderId}`;
        deltaCents = -existing.commissionAmountCents;
        pendingDeltaCents = 0;
        earnedDeltaCents = -existing.commissionAmountCents;
        description = `Ajuste financeiro de estorno (${reasonText}) referente ao pedido ${params.orderId} (${existing.packageName}).`;
        action = 'reversed';
        nextCommission = {
          ...existing,
          status: 'reversed',
          reversedAt: params.now,
          reversalReason,
          updatedAt: params.now,
        };
      } else if (existing.status === 'pending') {
        entryType = 'commission_pending_released';
        idempotencyKey = `commission_pending_released:${params.orderId}`;
        deltaCents = 0;
        pendingDeltaCents = -existing.commissionAmountCents;
        earnedDeltaCents = 0;
        description = `Comissão pendente removida por ${reasonText} do pedido ${params.orderId} (${existing.packageName}).`;
        action = 'pending_released';
        nextCommission = {
          ...existing,
          status: 'cancelled',
          reversedAt: params.now,
          reversalReason,
          updatedAt: params.now,
        };
      } else {
        return {
          action: 'already_processed',
          partnerUserId: params.partnerUserId,
          commission: { ...existing },
          wallet: { ...wallet },
        };
      }
    } else if (params.orderStatus === 'rejected' || params.orderStatus === 'expired') {
      if (!existing) {
        return {
          action: 'ignored',
          reason: 'rejected_order_no_commission',
          partnerUserId: params.partnerUserId,
          wallet: { ...wallet },
        };
      }
      if (existing.status === 'pending') {
        const statusWord = params.orderStatus === 'expired' ? 'expirado' : 'recusado';
        entryType = 'commission_pending_released';
        idempotencyKey = `commission_pending_released:${params.orderId}`;
        deltaCents = 0;
        pendingDeltaCents = -existing.commissionAmountCents;
        earnedDeltaCents = 0;
        description = `Comissão pendente encerrada por pagamento ${statusWord} no pedido ${params.orderId} (${existing.packageName}).`;
        action = 'pending_released';
        nextCommission = {
          ...existing,
          status: params.orderStatus === 'rejected' ? 'rejected' : 'cancelled',
          updatedAt: params.now,
        };
      } else {
        return {
          action: 'already_processed',
          partnerUserId: params.partnerUserId,
          commission: { ...existing },
          wallet: { ...wallet },
        };
      }
    }

    if (!entryType || !nextCommission || !idempotencyKey) {
      return {
        action: 'ignored',
        partnerUserId: params.partnerUserId,
        wallet: { ...wallet },
      };
    }

    // Strict ledger idempotency guard: if this ledger key already exists, never re-apply deltas
    const existingLedger = this.findLedgerByIdempotencyKey(idempotencyKey);
    if (existingLedger) {
      return {
        action: 'already_processed',
        partnerUserId: params.partnerUserId,
        commission: { ...(existing ?? nextCommission) },
        wallet: { ...wallet },
        ledgerEntry: { ...existingLedger },
      };
    }

    const nextAvailableCents = wallet.availableCents + deltaCents;
    const nextPendingCents = Math.max(0, wallet.pendingCents + pendingDeltaCents);
    const nextTotalEarnedCents = Math.max(0, wallet.totalEarnedCents + earnedDeltaCents);

    if (
      !Number.isInteger(nextAvailableCents) ||
      !Number.isInteger(nextPendingCents) ||
      !Number.isInteger(nextTotalEarnedCents)
    ) {
      throw new PartnerDomainError('Invariante de centavos inteiros violada na carteira.', 500);
    }

    const ledgerEntry: PartnerWalletLedgerEntry = {
      id: params.ledgerId,
      partnerUserId: params.partnerUserId,
      entryType,
      deltaCents,
      pendingDeltaCents,
      balanceBeforeCents: wallet.availableCents,
      balanceAfterCents: nextAvailableCents,
      pendingBeforeCents: wallet.pendingCents,
      pendingAfterCents: nextPendingCents,
      referenceType: 'order',
      referenceId: params.orderId,
      idempotencyKey,
      description,
      createdAt: params.now,
    };

    const nextWallet: PartnerWalletRecord = {
      ...wallet,
      availableCents: nextAvailableCents,
      pendingCents: nextPendingCents,
      totalEarnedCents: nextTotalEarnedCents,
      version: wallet.version + 1,
      updatedAt: params.now,
    };

    // Atomic state update with rollback on any persistence error
    this.commissions.set(nextCommission.id, nextCommission);
    this.ledger.set(ledgerEntry.id, ledgerEntry);
    this.wallets.set(params.partnerUserId, nextWallet);

    try {
      await this.persistCommissionAsync(nextCommission);
      await this.persistLedgerEntryAsync(ledgerEntry);
      await this.persistWalletAsync(nextWallet);
    } catch (err) {
      // Roll back in-memory state if persistence fails
      this.wallets.set(params.partnerUserId, prevWalletSnapshot);
      this.ledger.delete(ledgerEntry.id);
      if (prevCommissionSnapshot) {
        this.commissions.set(prevCommissionSnapshot.id, prevCommissionSnapshot);
      } else {
        this.commissions.delete(nextCommission.id);
      }
      throw err;
    }

    return {
      action,
      partnerUserId: params.partnerUserId,
      commission: { ...nextCommission },
      wallet: { ...nextWallet },
      ledgerEntry: { ...ledgerEntry },
    };
  }

  async listAllAdminReferralsAsync(
    accountsById: Map<string, UserAccountPublic>,
    filterPartnerUserId?: string | null,
  ): Promise<AdminReferralRow[]> {
    await this.ensureHydratedAsync();
    const cleanFilter = String(filterPartnerUserId || '').trim();
    const rows: AdminReferralRow[] = [];

    for (const ref of this.referrals.values()) {
      if (cleanFilter && ref.partnerUserId !== cleanFilter) continue;
      const partner = this.partners.get(ref.partnerUserId);
      const partnerAcc = accountsById.get(ref.partnerUserId);
      const refAcc = accountsById.get(ref.referredUserId);

      rows.push({
        ...ref,
        partnerDisplayName: partnerAcc?.displayName || 'Parceiro',
        partnerEmail: partnerAcc?.email || '-',
        partnerReferralCode: partner?.referralCode || ref.referralCodeUsed,
        partnerStatus: partner?.status ?? 'inactive',
        referredDisplayName: refAcc?.displayName || 'Usuário',
        referredEmail: refAcc?.email || '-',
        referredEmailMasked: maskEmailForPartnerView(refAcc?.email || ''),
        referredTikTokUsername:
          refAcc?.settings?.tiktokUsername || refAcc?.tiktokBinding?.username || null,
      });
    }

    rows.sort((a, b) => b.createdAt - a.createdAt);
    return rows;
  }

  async listAdminAuditLogsAsync(
    accountsById: Map<string, UserAccountPublic>,
    limit = 100,
  ): Promise<PartnerAdminAuditLogRecord[]> {
    await this.ensureHydratedAsync();
    return Array.from(this.auditLogs.values())
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, Math.max(1, Math.min(limit, 500)))
      .map((a) => {
        const acc = accountsById.get(a.partnerUserId);
        return {
          ...a,
          partnerDisplayName: acc?.displayName || 'Usuário',
          partnerEmail: acc?.email || '-',
        };
      });
  }

  async getStatsSnapshotAsync(): Promise<{
    totalPartners: number;
    activePartners: number;
    inactivePartners: number;
    referralsCount: number;
    commissionsCount: number;
    withdrawalsCount: number;
    ledgerCount: number;
    auditLogsCount: number;
    dedicatedTablesReady: boolean;
  }> {
    await this.ensureHydratedAsync();
    let activePartners = 0;
    let inactivePartners = 0;
    for (const p of this.partners.values()) {
      if (p.status === 'active') activePartners += 1;
      else inactivePartners += 1;
    }
    return {
      totalPartners: this.partners.size,
      activePartners,
      inactivePartners,
      referralsCount: this.referrals.size,
      commissionsCount: this.commissions.size,
      withdrawalsCount: this.withdrawals.size,
      ledgerCount: this.ledger.size,
      auditLogsCount: this.auditLogs.size,
      dedicatedTablesReady: this.dedicatedTablesReady,
    };
  }

  // =========================================================================
  // PARTNER PIX KEY REGISTRATION & WITHDRAWALS + MERCADO PAGO PAYOUTS
  // =========================================================================

  async savePartnerPixKeyAsync(input: {
    userId: string;
    partnerEmail: string;
    pixKeyType: PartnerPixKeyType;
    pixKey: string;
    holderName: string;
    holderDocument?: string | null;
  }): Promise<PartnerPixConfigPublic> {
    await this.ensureHydratedAsync();
    const userId = String(input.userId || '').trim();

    return this.withKeyLock(this.partnerLocks, userId, async () => {
      const partner = this.partners.get(userId);
      if (!partner || partner.status !== 'active') {
        throw new PartnerDomainError('Somente parceiros ativos podem cadastrar chave PIX.', 403);
      }

      const validated = validatePartnerPixRegistration({
        pixKeyType: input.pixKeyType,
        pixKey: input.pixKey,
        holderName: input.holderName,
        holderDocument: input.holderDocument,
      });
      if (!validated.ok) {
        throw new PartnerDomainError(validated.error, 400);
      }

      const now = Date.now();
      const updated: PartnerProfileRecord = {
        ...partner,
        defaultPixKeyType: validated.pixKeyType,
        defaultPixKey: validated.normalizedKey,
        defaultPixHolderName: validated.normalizedHolderName,
        defaultPixHolderDocument: validated.normalizedHolderDocument,
        pixUpdatedAt: now,
        updatedAt: now,
      };

      this.partners.set(userId, updated);
      await this.persistPartnerAsync(updated);

      const maskedPreview = maskPartnerPixKey(validated.pixKeyType, validated.normalizedKey);
      await this.appendAuditLogAsync({
        partnerUserId: userId,
        action: 'pix_key_updated',
        adminUserId: userId,
        adminEmail: input.partnerEmail,
        detail: `Chave PIX (${validated.pixKeyType.toUpperCase()}) cadastrada para titular ${validated.normalizedHolderName}: ${maskedPreview}.`,
        metadata: {
          pixKeyType: validated.pixKeyType,
          pixKeyMasked: maskedPreview,
          holderDocumentMasked: maskTaxDocument(validated.normalizedHolderDocument),
        },
        createdAt: now,
      });

      return buildPartnerPixConfigPublic(updated);
    });
  }

  private getDailyQuotaSummaryForPartner(
    partnerUserId: string,
    nowMs: number = Date.now(),
  ): PartnerWithdrawalDailyQuotaSummary {
    const partnerWithdrawals = Array.from(this.withdrawals.values()).filter(
      (w) => w.partnerUserId === partnerUserId,
    );
    return computeWithdrawalDailyQuota({
      withdrawals: partnerWithdrawals,
      nowMs,
    });
  }

  async previewPartnerWithdrawalAsync(input: {
    partnerUserId: string;
    amountCents: number;
    nowMs?: number;
  }): Promise<PartnerWithdrawalConfirmationPreview> {
    await this.ensureHydratedAsync();
    const partnerUserId = String(input.partnerUserId || '').trim();
    const now =
      typeof input.nowMs === 'number' && Number.isFinite(input.nowMs)
        ? Math.round(input.nowMs)
        : Date.now();

    const partner = this.partners.get(partnerUserId);
    if (!partner || partner.status !== 'active') {
      throw new PartnerDomainError('Somente parceiros ativos podem solicitar saque PIX.', 403);
    }

    const wallet = this.wallets.get(partnerUserId);
    if (!wallet) {
      throw new PartnerDomainError('Carteira financeira do parceiro não encontrada.', 404);
    }

    const pixPublic = buildPartnerPixConfigPublic(partner);
    const partnerWithdrawals = Array.from(this.withdrawals.values()).filter(
      (w) => w.partnerUserId === partnerUserId,
    );

    const previewResult = computeWithdrawalConfirmationPreview({
      partnerStatus: partner.status,
      amountCents: input.amountCents,
      availableCents: wallet.availableCents,
      pendingCents: wallet.pendingCents,
      reservedCents: wallet.reservedCents,
      pixKeyType: pixPublic.pixKeyType,
      pixKeyMasked: pixPublic.pixKeyMasked,
      holderName: partner.defaultPixHolderName,
      holderDocumentMasked: pixPublic.holderDocumentMasked,
      withdrawals: partnerWithdrawals,
      idempotencyKey: crypto.randomUUID(),
      nowMs: now,
    });

    if (!previewResult.ok) {
      const isDailyQuotaError = previewResult.error.includes('1 saque por dia');
      throw new PartnerDomainError(previewResult.error, isDailyQuotaError ? 409 : 400);
    }

    return previewResult.preview;
  }

  async requestPartnerWithdrawalAsync(input: {
    partnerUserId: string;
    partnerEmail: string;
    amountCents: number;
    confirmed?: boolean;
    idempotencyKey?: string | null;
    autoDispatchToMercadoPago?: boolean;
    suggestedWebhookUrl?: string;
    fetchImpl?: FetchLike;
    nowMs?: number;
  }): Promise<{
    withdrawal: PartnerWithdrawalRequestRecord;
    wallet: PartnerWalletRecord;
    ledgerEntry: PartnerWalletLedgerEntry;
    idempotentReplay?: boolean;
    refundedOnProviderRejection?: boolean;
    dailyQuota: PartnerWithdrawalDailyQuotaSummary;
  }> {
    await this.ensureHydratedAsync();
    const partnerUserId = String(input.partnerUserId || '').trim();
    const now =
      typeof input.nowMs === 'number' && Number.isFinite(input.nowMs)
        ? Math.round(input.nowMs)
        : Date.now();

    const reservationResult = await this.withKeyLock(this.partnerLocks, partnerUserId, async () => {
      if (input.confirmed !== true) {
        throw new PartnerDomainError(
          'É obrigatório confirmar os dados do saque PIX antes de concluir a solicitação.',
          400,
        );
      }

      const partner = this.partners.get(partnerUserId);
      if (!partner || partner.status !== 'active') {
        throw new PartnerDomainError('Somente parceiros ativos podem solicitar saque PIX.', 403);
      }
      if (!partner.defaultPixKeyType || !partner.defaultPixKey || !partner.defaultPixHolderName) {
        throw new PartnerDomainError(
          'Cadastre uma chave PIX válida e os dados do titular antes de solicitar um saque.',
          400,
        );
      }

      const wallet = this.wallets.get(partnerUserId);
      if (!wallet) {
        throw new PartnerDomainError('Carteira financeira do parceiro não encontrada.', 404);
      }

      const cleanIdempotencyKey =
        typeof input.idempotencyKey === 'string' && input.idempotencyKey.trim().length > 0
          ? input.idempotencyKey.trim().slice(0, 128)
          : crypto.randomUUID();

      // Idempotency replay protection: same partner + idempotencyKey returns existing reservation safely
      for (const existing of this.withdrawals.values()) {
        if (
          existing.partnerUserId === partnerUserId &&
          existing.idempotencyKey === cleanIdempotencyKey
        ) {
          if (existing.amountCents !== input.amountCents) {
            throw new PartnerDomainError(
              'Chave de idempotência já utilizada para outro valor de saque.',
              409,
            );
          }
          const existingLedger =
            this.findLedgerByIdempotencyKey(`withdrawal_reserved:${existing.id}`) ??
            Array.from(this.ledger.values()).find(
              (l) => l.partnerUserId === partnerUserId && l.referenceId === existing.id,
            );
          return {
            withdrawal: existing,
            wallet: { ...wallet },
            ledgerEntry: existingLedger!,
            idempotentReplay: true,
          };
        }
      }

      const requestDayBrt = getBrazilCivilDateKey(now);
      let hasWithdrawalToday = false;
      for (const w of this.withdrawals.values()) {
        if (
          w.partnerUserId === partnerUserId &&
          w.requestDayBrt === requestDayBrt &&
          w.status !== 'rejected'
        ) {
          hasWithdrawalToday = true;
          break;
        }
      }

      const eligibility = validateWithdrawalEligibility({
        partnerStatus: partner.status,
        amountCents: input.amountCents,
        availableCents: wallet.availableCents,
        pendingCents: wallet.pendingCents,
        hasWithdrawalToday,
        hasRegisteredPixKey: true,
      });
      if (!eligibility.ok) {
        throw new PartnerDomainError(eligibility.error, hasWithdrawalToday ? 409 : 400);
      }

      const withdrawalId = `pwd_${crypto.randomBytes(9).toString('hex')}`;
      const ledgerId = `pled_${crypto.randomBytes(9).toString('hex')}`;
      const maskedKey = maskPartnerPixKey(partner.defaultPixKeyType, partner.defaultPixKey);

      // Primary path: PostgreSQL ACID RPC (SELECT ... FOR UPDATE + partial unique index + ledger guard)
      const supabase = this.getClient();
      if (supabase && this.dedicatedTablesReady && this.atomicRpcReady) {
        const { data: rpcData, error: rpcErr } = await supabase.rpc(
          'rpc_partner_request_withdrawal',
          {
            p_withdrawal_id: toDbId(withdrawalId, this.scope),
            p_ledger_id: toDbId(ledgerId, this.scope),
            p_partner_user_id: toDbId(partnerUserId, this.scope),
            p_amount_cents: input.amountCents,
            p_request_day_brt: requestDayBrt,
            p_idempotency_key: cleanIdempotencyKey,
            p_confirmed: true,
            p_masked_pix_key: maskedKey,
            p_now_ms: now,
          },
        );

        if (!rpcErr && rpcData && typeof rpcData === 'object') {
          const payload = rpcData as Record<string, unknown>;
          if (payload.status === 'error') {
            throw new PartnerDomainError(
              String(payload.message || 'Falha ao reservar saque PIX.'),
              Number(payload.http_status) || 400,
            );
          }

          await this.ensureHydratedAsync(true);
          let resolvedWithdrawal = this.withdrawals.get(withdrawalId);
          if (!resolvedWithdrawal) {
            for (const w of this.withdrawals.values()) {
              if (w.partnerUserId === partnerUserId && w.idempotencyKey === cleanIdempotencyKey) {
                resolvedWithdrawal = w;
                break;
              }
            }
          }
          const refreshedWallet = this.wallets.get(partnerUserId) ?? wallet;
          const resolvedLedger = resolvedWithdrawal
            ? this.findLedgerByIdempotencyKey(`withdrawal_reserved:${resolvedWithdrawal.id}`)
            : undefined;

          if (resolvedWithdrawal && resolvedLedger) {
            const isReplay = payload.status === 'idempotent_replay';
            if (!isReplay) {
              await this.appendAuditLogAsync({
                partnerUserId,
                action: 'withdrawal_requested',
                adminUserId: partnerUserId,
                adminEmail: input.partnerEmail,
                detail: `Solicitação confirmada de saque PIX no valor de ${formatCentsBrl(input.amountCents)} para chave ${maskedKey}.`,
                metadata: {
                  withdrawalId: resolvedWithdrawal.id,
                  amountCents: input.amountCents,
                  pixKeyType: partner.defaultPixKeyType,
                  pixKeyMasked: maskedKey,
                  requestDayBrt,
                  confirmedByPartner: true,
                  idempotencyKey: cleanIdempotencyKey,
                },
                createdAt: now,
              });
            }
            return {
              withdrawal: resolvedWithdrawal,
              wallet: refreshedWallet,
              ledgerEntry: resolvedLedger,
              idempotentReplay: isReplay,
            };
          }
        } else if (rpcErr) {
          if (isMissingRpcOrColumnError(rpcErr)) {
            this.atomicRpcReady = false;
          } else {
            throw new PartnerDomainError(
              'Falha ao reservar saque PIX de forma atômica no banco de dados. Tente novamente.',
              503,
            );
          }
        }
      }

      // Locked in-memory + persistent fallback path with snapshot rollback
      const withdrawalRecord: PartnerWithdrawalRequestRecord = {
        id: withdrawalId,
        partnerUserId,
        amountCents: input.amountCents,
        pixKeyType: partner.defaultPixKeyType,
        pixKey: partner.defaultPixKey,
        holderName: partner.defaultPixHolderName,
        holderDocument: partner.defaultPixHolderDocument,
        requestDayBrt,
        status: 'pending',
        adminNote: null,
        payoutReference: null,
        payoutId: null,
        payoutTransactionId: null,
        idempotencyKey: cleanIdempotencyKey,
        mpEnvironment: null,
        mpStatus: null,
        mpStatusDetail: null,
        payoutError: null,
        processedByAdminId: null,
        confirmedByPartner: true,
        confirmedAt: now,
        quotaReleasedAt: null,
        quotaReleasedReason: null,
        createdAt: now,
        processedAt: null,
        lastSyncedAt: null,
      };

      const prevWallet = { ...wallet };
      const nextAvailableCents = wallet.availableCents - input.amountCents;
      const nextReservedCents = wallet.reservedCents + input.amountCents;

      const ledgerEntry: PartnerWalletLedgerEntry = {
        id: ledgerId,
        partnerUserId,
        entryType: 'withdrawal_reserved',
        deltaCents: -input.amountCents,
        pendingDeltaCents: 0,
        balanceBeforeCents: wallet.availableCents,
        balanceAfterCents: nextAvailableCents,
        pendingBeforeCents: wallet.pendingCents,
        pendingAfterCents: wallet.pendingCents,
        referenceType: 'withdrawal',
        referenceId: withdrawalId,
        idempotencyKey: `withdrawal_reserved:${withdrawalId}`,
        description: `Reserva para saque PIX ${formatCentsBrl(input.amountCents)} na chave ${maskedKey}.`,
        createdAt: now,
      };

      const nextWallet: PartnerWalletRecord = {
        ...wallet,
        availableCents: nextAvailableCents,
        reservedCents: nextReservedCents,
        version: wallet.version + 1,
        updatedAt: now,
      };

      this.withdrawals.set(withdrawalId, withdrawalRecord);
      this.ledger.set(ledgerEntry.id, ledgerEntry);
      this.wallets.set(partnerUserId, nextWallet);

      try {
        await this.persistWithdrawalAsync(withdrawalRecord);
        await this.persistLedgerEntryAsync(ledgerEntry);
        await this.persistWalletAsync(nextWallet);
      } catch (err) {
        this.withdrawals.delete(withdrawalId);
        this.ledger.delete(ledgerEntry.id);
        this.wallets.set(partnerUserId, prevWallet);
        throw err;
      }

      await this.appendAuditLogAsync({
        partnerUserId,
        action: 'withdrawal_requested',
        adminUserId: partnerUserId,
        adminEmail: input.partnerEmail,
        detail: `Solicitação confirmada de saque PIX no valor de ${formatCentsBrl(input.amountCents)} para chave ${maskedKey}.`,
        metadata: {
          withdrawalId,
          amountCents: input.amountCents,
          pixKeyType: partner.defaultPixKeyType,
          pixKeyMasked: maskedKey,
          requestDayBrt,
          confirmedByPartner: true,
          idempotencyKey: cleanIdempotencyKey,
        },
        createdAt: now,
      });

      return {
        withdrawal: withdrawalRecord,
        wallet: nextWallet,
        ledgerEntry,
        idempotentReplay: false,
      };
    });

    // Step 7-10: Automatic Mercado Pago Payouts dispatch ONLY when explicitly authorized & verified
    const cfg = this.payoutConfig;
    const isAutoDispatchAllowed =
      input.autoDispatchToMercadoPago !== false &&
      ((cfg.environment === 'test' && Boolean(cfg.testAccessToken) && cfg.payoutsAccessVerified) ||
        (cfg.environment === 'production' &&
          cfg.realTransfersEnabled &&
          Boolean(cfg.prodAccessToken) &&
          Boolean(cfg.ed25519PrivateKeyPem) &&
          cfg.payoutsAccessVerified));

    if (!reservationResult.idempotentReplay && isAutoDispatchAllowed && reservationResult.withdrawal.status === 'pending') {
      const dispatchOutcome = await this.tryAutoDispatchReservedWithdrawalAsync({
        withdrawalId: reservationResult.withdrawal.id,
        actorId: partnerUserId,
        actorEmail: input.partnerEmail,
        suggestedWebhookUrl:
          input.suggestedWebhookUrl ||
          cfg.webhookUrl ||
          'https://leveluplive.com.br/api/partner/withdrawals/payout-webhook',
        fetchImpl: input.fetchImpl,
      });

      return {
        withdrawal: dispatchOutcome.withdrawal,
        wallet: dispatchOutcome.wallet,
        ledgerEntry: dispatchOutcome.ledgerEntry ?? reservationResult.ledgerEntry,
        idempotentReplay: false,
        refundedOnProviderRejection: dispatchOutcome.refundedOnProviderRejection,
        dailyQuota: this.getDailyQuotaSummaryForPartner(partnerUserId, now),
      };
    }

    return {
      withdrawal: this.toPublicWithdrawalDto(reservationResult.withdrawal),
      wallet: { ...reservationResult.wallet },
      ledgerEntry: { ...reservationResult.ledgerEntry },
      idempotentReplay: reservationResult.idempotentReplay,
      dailyQuota: this.getDailyQuotaSummaryForPartner(partnerUserId, now),
    };
  }

  private async tryAutoDispatchReservedWithdrawalAsync(input: {
    withdrawalId: string;
    actorId: string;
    actorEmail: string;
    suggestedWebhookUrl: string;
    fetchImpl?: FetchLike;
  }): Promise<{
    withdrawal: PartnerWithdrawalRequestRecord;
    wallet: PartnerWalletRecord;
    ledgerEntry?: PartnerWalletLedgerEntry;
    refundedOnProviderRejection: boolean;
  }> {
    return this.withKeyLock(this.withdrawalLocks, input.withdrawalId, async () => {
      const existing = this.withdrawals.get(input.withdrawalId);
      if (!existing) {
        throw new PartnerDomainError('Solicitação de saque não encontrada.', 404);
      }
      const wallet = this.wallets.get(existing.partnerUserId);
      if (!wallet) {
        throw new PartnerDomainError('Carteira financeira do parceiro não encontrada.', 404);
      }

      const cfg = this.payoutConfig;
      const env = cfg.environment;
      const accessToken = env === 'production' ? cfg.prodAccessToken : cfg.testAccessToken;
      if (!accessToken || (env === 'production' && !cfg.realTransfersEnabled)) {
        return {
          withdrawal: this.toPublicWithdrawalDto(existing),
          wallet: { ...wallet },
          refundedOnProviderRejection: false,
        };
      }

      const idempotencyKey = existing.idempotencyKey || crypto.randomUUID();
      const notificationUrl = cfg.webhookUrl || input.suggestedWebhookUrl;
      const now = Date.now();

      const mpRes = await createMercadoPagoPixPayout({
        withdrawalId: existing.id,
        idempotencyKey,
        amountCents: existing.amountCents,
        pixKeyType: existing.pixKeyType,
        pixKey: existing.pixKey,
        description: `Saque parceiro ${existing.holderName || existing.partnerUserId} ${existing.id}`,
        notificationUrl,
        environment: env,
        accessToken,
        ed25519PrivateKeyPem: cfg.ed25519PrivateKeyPem,
        fetchImpl: input.fetchImpl,
      });

      if (!mpRes.ok) {
        // Definitive recipient/validation rejection (HTTP 400 / 422 / 404): immediately return reserved funds & release quota
        const isDefinitiveRejection =
          mpRes.statusCode === 400 || mpRes.statusCode === 422 || mpRes.statusCode === 404;

        if (isDefinitiveRejection) {
          const refunded = await this.settleRejectedWithdrawalLockedAsync({
            withdrawalId: existing.id,
            mpStatus: 'error',
            mpStatusDetail: mpRes.mpErrorCode || 'provider_rejected',
            mpEnvironment: env,
            payoutId: null,
            transactionId: null,
            reason: mpRes.error,
            actorId: input.actorId,
            actorEmail: input.actorEmail,
            source: 'auto_dispatch',
          });
          const refundLedger = this.findLedgerByIdempotencyKey(`withdrawal_refunded:${existing.id}`);
          return {
            withdrawal: refunded.withdrawal,
            wallet: refunded.wallet,
            ...(refundLedger ? { ledgerEntry: { ...refundLedger } } : {}),
            refundedOnProviderRejection: true,
          };
        }

        // Transient / network / 5xx / 429 error: KEEP funds reserved and keep status 'pending' for safe retry
        const pendingWithError: PartnerWithdrawalRequestRecord = {
          ...existing,
          idempotencyKey,
          mpEnvironment: env,
          mpStatus: mpRes.mpErrorCode || 'dispatch_retry_pending',
          payoutError: mpRes.error,
          lastSyncedAt: now,
        };
        this.withdrawals.set(existing.id, pendingWithError);
        await this.persistWithdrawalAsync(pendingWithError);

        return {
          withdrawal: this.toPublicWithdrawalDto(pendingWithError),
          wallet: { ...wallet },
          refundedOnProviderRejection: false,
        };
      }

      // MP accepted the payout creation: check if already synchronously settled or processing
      const mapped = mapMercadoPagoTransactionToWithdrawalState(mpRes.status, null);
      if (mapped.withdrawalStatus === 'paid') {
        const settled = await this.settlePaidWithdrawalLockedAsync({
          withdrawalId: existing.id,
          mpStatus: mpRes.status,
          mpStatusDetail: null,
          mpEnvironment: env,
          payoutId: mpRes.payoutId,
          transactionId: mpRes.transactionId,
          actorId: input.actorId,
          actorEmail: input.actorEmail,
          source: 'auto_dispatch',
        });
        const paidLedger = this.findLedgerByIdempotencyKey(`withdrawal_paid:${existing.id}`);
        return {
          withdrawal: settled.withdrawal,
          wallet: settled.wallet,
          ...(paidLedger ? { ledgerEntry: { ...paidLedger } } : {}),
          refundedOnProviderRejection: false,
        };
      }

      if (mapped.withdrawalStatus === 'rejected') {
        const refunded = await this.settleRejectedWithdrawalLockedAsync({
          withdrawalId: existing.id,
          mpStatus: mpRes.status,
          mpStatusDetail: null,
          mpEnvironment: env,
          payoutId: mpRes.payoutId,
          transactionId: mpRes.transactionId,
          reason: mapped.failureMessage || 'Transferência recusada pelo Mercado Pago',
          actorId: input.actorId,
          actorEmail: input.actorEmail,
          source: 'auto_dispatch',
        });
        const refundLedger = this.findLedgerByIdempotencyKey(`withdrawal_refunded:${existing.id}`);
        return {
          withdrawal: refunded.withdrawal,
          wallet: refunded.wallet,
          ...(refundLedger ? { ledgerEntry: { ...refundLedger } } : {}),
          refundedOnProviderRejection: true,
        };
      }

      const processingRecord: PartnerWithdrawalRequestRecord = {
        ...existing,
        idempotencyKey,
        status: 'processing',
        payoutId: mpRes.payoutId,
        payoutTransactionId: mpRes.transactionId,
        payoutReference: mpRes.payoutId,
        mpEnvironment: env,
        mpStatus: mpRes.status,
        mpStatusDetail: null,
        payoutError: null,
        lastSyncedAt: now,
      };
      this.withdrawals.set(existing.id, processingRecord);
      await this.persistWithdrawalAsync(processingRecord);

      await this.appendAuditLogAsync({
        partnerUserId: existing.partnerUserId,
        action: 'payout_dispatched',
        adminUserId: input.actorId,
        adminEmail: input.actorEmail,
        detail: `Payout PIX ${formatCentsBrl(existing.amountCents)} enviado ao Mercado Pago (${env === 'production' ? 'Produção' : 'Homologação'}) · ID ${mpRes.payoutId}.`,
        metadata: {
          withdrawalId: existing.id,
          payoutId: mpRes.payoutId,
          transactionId: mpRes.transactionId,
          environment: env,
          automaticDispatch: true,
        },
        createdAt: now,
      });

      return {
        withdrawal: this.toPublicWithdrawalDto(processingRecord),
        wallet: { ...wallet },
        refundedOnProviderRejection: false,
      };
    });
  }

  async listAdminWithdrawalsAsync(
    accountsById: Map<string, UserAccountPublic>,
  ): Promise<PartnerWithdrawalRequestRecord[]> {
    await this.ensureHydratedAsync();
    return Array.from(this.withdrawals.values())
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((w) => this.toPublicWithdrawalDto(w, accountsById));
  }

  async getPayoutProviderConfigPublicAsync(
    suggestedWebhookUrl: string,
  ): Promise<MercadoPagoPayoutsAdminConfigPublic> {
    await this.ensureHydratedAsync();
    const cfg = this.payoutConfig;
    const derivedPub =
      cfg.ed25519PublicKeyPem ||
      (cfg.ed25519PrivateKeyPem
        ? deriveEd25519PublicKeyFromPrivatePem(cfg.ed25519PrivateKeyPem)
        : null);
    return {
      environment: cfg.environment,
      realTransfersEnabled: cfg.realTransfersEnabled,
      hasTestAccessToken: Boolean(cfg.testAccessToken && cfg.testAccessToken.length > 5),
      testAccessTokenMasked: maskSecretTokenPreview(cfg.testAccessToken),
      hasProdAccessToken: Boolean(cfg.prodAccessToken && cfg.prodAccessToken.length > 5),
      prodAccessTokenMasked: maskSecretTokenPreview(cfg.prodAccessToken),
      hasEd25519PrivateKey: Boolean(cfg.ed25519PrivateKeyPem),
      ed25519PublicKeyPem: derivedPub,
      hasWebhookSecret: Boolean(cfg.webhookSecret),
      webhookUrl: cfg.webhookUrl || suggestedWebhookUrl,
      suggestedWebhookUrl,
      connectionStatus: cfg.connectionStatus,
      payoutsAccessVerified: cfg.payoutsAccessVerified,
      lastTestedAt: cfg.lastTestedAt,
      lastTestMessage: cfg.lastTestMessage,
      updatedAt: cfg.updatedAt,
      updatedByAdminEmail: cfg.updatedByAdminEmail,
    };
  }

  async updatePayoutProviderConfigAsync(input: {
    adminUserId: string;
    adminEmail: string;
    environment?: MercadoPagoPayoutEnvironment;
    realTransfersEnabled?: boolean;
    testAccessToken?: string;
    prodAccessToken?: string;
    clearTestAccessToken?: boolean;
    clearProdAccessToken?: boolean;
    ed25519PrivateKeyPem?: string;
    generateNewEd25519Keys?: boolean;
    webhookSecret?: string;
    clearWebhookSecret?: boolean;
    webhookUrl?: string;
    suggestedWebhookUrl: string;
  }): Promise<MercadoPagoPayoutsAdminConfigPublic> {
    await this.ensureHydratedAsync();
    const now = Date.now();
    const prev = this.payoutConfig;

    const nextEnvironment: MercadoPagoPayoutEnvironment =
      input.environment === 'production' || input.environment === 'test'
        ? input.environment
        : prev.environment;

    let nextTestToken = prev.testAccessToken;
    if (input.clearTestAccessToken) nextTestToken = null;
    else if (typeof input.testAccessToken === 'string' && input.testAccessToken.trim()) {
      nextTestToken = input.testAccessToken.trim();
    }

    let nextProdToken = prev.prodAccessToken;
    if (input.clearProdAccessToken) nextProdToken = null;
    else if (typeof input.prodAccessToken === 'string' && input.prodAccessToken.trim()) {
      nextProdToken = input.prodAccessToken.trim();
    }

    let nextPrivateKey = prev.ed25519PrivateKeyPem;
    let nextPublicKey = prev.ed25519PublicKeyPem;
    if (input.generateNewEd25519Keys) {
      const pair = generateEd25519KeyPairPem();
      nextPrivateKey = pair.privateKeyPem;
      nextPublicKey = pair.publicKeyPem;
    } else if (
      typeof input.ed25519PrivateKeyPem === 'string' &&
      input.ed25519PrivateKeyPem.trim()
    ) {
      const cleanPem = input.ed25519PrivateKeyPem.trim();
      if (!isValidEd25519PrivateKeyPem(cleanPem)) {
        throw new PartnerDomainError(
          'Chave privada Ed25519 inválida. Informe um bloco PEM PKCS#8 Ed25519 válido ou gere um novo par de chaves.',
          400,
        );
      }
      nextPrivateKey = cleanPem;
      nextPublicKey = deriveEd25519PublicKeyFromPrivatePem(cleanPem);
    }

    let nextWebhookSecret = prev.webhookSecret;
    if (input.clearWebhookSecret) nextWebhookSecret = null;
    else if (typeof input.webhookSecret === 'string' && input.webhookSecret.trim()) {
      nextWebhookSecret = input.webhookSecret.trim();
    }

    const nextWebhookUrl =
      typeof input.webhookUrl === 'string' ? input.webhookUrl.trim() : prev.webhookUrl;
    if (nextWebhookUrl && !isValidPublicHttpsNotificationUrl(nextWebhookUrl)) {
      throw new PartnerDomainError(
        'URL de webhook inválida. Utilize uma URL pública HTTPS válida (sem IPs locais ou credenciais).',
        400,
      );
    }

    // Never auto-enable real transfers: must be explicitly requested when environment is production
    let nextRealEnabled = prev.realTransfersEnabled;
    if (typeof input.realTransfersEnabled === 'boolean') {
      if (input.realTransfersEnabled) {
        if (!nextProdToken) {
          throw new PartnerDomainError(
            'Configure o Access Token de Produção antes de habilitar transferências reais.',
            400,
          );
        }
        if (!nextPrivateKey) {
          throw new PartnerDomainError(
            'Configure ou gere a chave privada Ed25519 antes de habilitar transferências reais em Produção.',
            400,
          );
        }
      }
      nextRealEnabled = input.realTransfersEnabled;
    }

    const activeToken = nextEnvironment === 'production' ? nextProdToken : nextTestToken;
    const credentialsChanged =
      nextEnvironment !== prev.environment ||
      nextTestToken !== prev.testAccessToken ||
      nextProdToken !== prev.prodAccessToken;

    const nextConfig: MercadoPagoPayoutsAdminConfigRecord = {
      environment: nextEnvironment,
      realTransfersEnabled: nextRealEnabled,
      testAccessToken: nextTestToken,
      prodAccessToken: nextProdToken,
      ed25519PrivateKeyPem: nextPrivateKey,
      ed25519PublicKeyPem: nextPublicKey,
      webhookSecret: nextWebhookSecret,
      webhookUrl: nextWebhookUrl,
      connectionStatus: !activeToken
        ? 'not_configured'
        : credentialsChanged
          ? 'testing'
          : prev.connectionStatus,
      payoutsAccessVerified: credentialsChanged ? false : prev.payoutsAccessVerified,
      lastTestedAt: credentialsChanged ? null : prev.lastTestedAt,
      lastTestMessage: credentialsChanged
        ? 'Credenciais atualizadas. Execute o teste de homologação para validar o acesso Payouts.'
        : prev.lastTestMessage,
      updatedAt: now,
      updatedByAdminId: input.adminUserId,
      updatedByAdminEmail: input.adminEmail,
    };

    this.payoutConfig = nextConfig;
    await this.persistPayoutConfigAsync(nextConfig);

    await this.appendAuditLogAsync({
      partnerUserId: 'global_program',
      action: 'payout_config_updated',
      adminUserId: input.adminUserId,
      adminEmail: input.adminEmail,
      detail: `Configuração Mercado Pago Payouts atualizada (ambiente: ${nextEnvironment === 'production' ? 'Produção' : 'Homologação/Teste'}, transferências reais: ${nextRealEnabled ? 'ATIVAS' : 'desativadas'}).`,
      metadata: {
        environment: nextEnvironment,
        realTransfersEnabled: nextRealEnabled,
        hasTestToken: Boolean(nextTestToken),
        hasProdToken: Boolean(nextProdToken),
        hasEd25519Key: Boolean(nextPrivateKey),
        generatedNewKeys: Boolean(input.generateNewEd25519Keys),
      },
      createdAt: now,
    });

    return this.getPayoutProviderConfigPublicAsync(input.suggestedWebhookUrl);
  }

  async testPayoutProviderConnectionAsync(input: {
    adminUserId: string;
    adminEmail: string;
    environment?: MercadoPagoPayoutEnvironment;
    runSandboxPayoutTest?: boolean;
    suggestedWebhookUrl: string;
    fetchImpl?: FetchLike;
  }): Promise<{
    result: MercadoPagoPayoutsConnectionTestResult;
    config: MercadoPagoPayoutsAdminConfigPublic;
  }> {
    await this.ensureHydratedAsync();
    const targetEnv =
      input.environment === 'production' || input.environment === 'test'
        ? input.environment
        : this.payoutConfig.environment;

    const token =
      targetEnv === 'production'
        ? this.payoutConfig.prodAccessToken
        : this.payoutConfig.testAccessToken;

    const webhookUrl = this.payoutConfig.webhookUrl || input.suggestedWebhookUrl;
    const result = await testMercadoPagoPayoutsConnection({
      environment: targetEnv,
      accessToken: token || '',
      runSandboxPayoutTest: Boolean(input.runSandboxPayoutTest && targetEnv === 'test'),
      sandboxNotificationUrl: webhookUrl,
      fetchImpl: input.fetchImpl,
    });

    const isActiveEnvironment = targetEnv === this.payoutConfig.environment;
    const updated: MercadoPagoPayoutsAdminConfigRecord = {
      ...this.payoutConfig,
      // Only update active verification flags when testing the currently active environment
      connectionStatus: isActiveEnvironment
        ? result.connectionStatus
        : this.payoutConfig.connectionStatus,
      payoutsAccessVerified: isActiveEnvironment
        ? result.payoutsAccessVerified
        : this.payoutConfig.payoutsAccessVerified,
      lastTestedAt: result.checkedAt,
      lastTestMessage: result.message,
      updatedAt: Date.now(),
      updatedByAdminId: input.adminUserId,
      updatedByAdminEmail: input.adminEmail,
    };
    this.payoutConfig = updated;
    await this.persistPayoutConfigAsync(updated);

    return {
      result,
      config: await this.getPayoutProviderConfigPublicAsync(input.suggestedWebhookUrl),
    };
  }

  async dispatchWithdrawalPayoutAsync(input: {
    withdrawalId: string;
    adminUserId: string;
    adminEmail: string;
    suggestedWebhookUrl: string;
    fetchImpl?: FetchLike;
  }): Promise<PartnerWithdrawalRequestRecord> {
    await this.ensureHydratedAsync();
    const withdrawalId = String(input.withdrawalId || '').trim();

    return this.withKeyLock(this.withdrawalLocks, withdrawalId, async () => {
      const existing = this.withdrawals.get(withdrawalId);
      if (!existing) {
        throw new PartnerDomainError('Solicitação de saque não encontrada.', 404);
      }
      if (existing.status === 'paid') {
        throw new PartnerDomainError('Este saque já foi pago.', 409);
      }
      if (existing.status === 'rejected') {
        throw new PartnerDomainError('Este saque já foi recusado/estornado.', 409);
      }
      if (existing.status === 'processing' && existing.payoutId) {
        throw new PartnerDomainError(
          `Este saque já foi enviado ao Mercado Pago (Payout ${existing.payoutId}). Utilize "Consultar Status MP".`,
          409,
        );
      }

      const cfg = this.payoutConfig;
      const env = cfg.environment;
      if (env === 'production' && !cfg.realTransfersEnabled) {
        throw new PartnerDomainError(
          'Transferências reais em Produção estão desativadas por segurança. Teste primeiro em Homologação e habilite manualmente quando a conta estiver liberada.',
          412,
        );
      }

      const accessToken = env === 'production' ? cfg.prodAccessToken : cfg.testAccessToken;
      if (!accessToken) {
        throw new PartnerDomainError(
          `Configure o Access Token de ${env === 'production' ? 'Produção' : 'Homologação (Teste)'} antes de enviar o pagamento PIX.`,
          400,
        );
      }

      const idempotencyKey = existing.idempotencyKey || crypto.randomUUID();
      const notificationUrl = cfg.webhookUrl || input.suggestedWebhookUrl;
      const now = Date.now();

      const mpRes = await createMercadoPagoPixPayout({
        withdrawalId: existing.id,
        idempotencyKey,
        amountCents: existing.amountCents,
        pixKeyType: existing.pixKeyType,
        pixKey: existing.pixKey,
        description: `Saque parceiro ${existing.holderName || existing.partnerUserId} ${existing.id}`,
        notificationUrl,
        environment: env,
        accessToken,
        ed25519PrivateKeyPem: cfg.ed25519PrivateKeyPem,
        fetchImpl: input.fetchImpl,
      });

      if (!mpRes.ok) {
        const failedRecord: PartnerWithdrawalRequestRecord = {
          ...existing,
          idempotencyKey,
          mpEnvironment: env,
          mpStatus: mpRes.mpErrorCode || 'dispatch_failed',
          payoutError: mpRes.error,
          lastSyncedAt: now,
        };
        this.withdrawals.set(withdrawalId, failedRecord);
        await this.persistWithdrawalAsync(failedRecord);
        throw new PartnerDomainError(mpRes.error, mpRes.statusCode);
      }

      const updated: PartnerWithdrawalRequestRecord = {
        ...existing,
        idempotencyKey,
        status: 'processing',
        payoutId: mpRes.payoutId,
        payoutTransactionId: mpRes.transactionId,
        payoutReference: mpRes.payoutId,
        mpEnvironment: env,
        mpStatus: mpRes.status,
        mpStatusDetail: null,
        payoutError: null,
        processedByAdminId: input.adminUserId,
        lastSyncedAt: now,
      };

      this.withdrawals.set(withdrawalId, updated);
      await this.persistWithdrawalAsync(updated);

      await this.appendAuditLogAsync({
        partnerUserId: existing.partnerUserId,
        action: 'payout_dispatched',
        adminUserId: input.adminUserId,
        adminEmail: input.adminEmail,
        detail: `Payout PIX ${formatCentsBrl(existing.amountCents)} enviado ao Mercado Pago (${env === 'production' ? 'Produção' : 'Homologação'}) · ID ${mpRes.payoutId}.`,
        metadata: {
          withdrawalId: existing.id,
          payoutId: mpRes.payoutId,
          transactionId: mpRes.transactionId,
          environment: env,
        },
        createdAt: now,
      });

      return this.toPublicWithdrawalDto(updated);
    });
  }

  private async settlePaidWithdrawalLockedAsync(params: {
    withdrawalId: string;
    mpStatus: string;
    mpStatusDetail?: string | null;
    mpEnvironment?: MercadoPagoPayoutEnvironment | null;
    payoutId?: string | null;
    transactionId?: string | null;
    actorId: string;
    actorEmail: string;
    source: 'admin_sync' | 'webhook' | 'auto_dispatch';
  }): Promise<{ withdrawal: PartnerWithdrawalRequestRecord; wallet: PartnerWalletRecord }> {
    const existing = this.withdrawals.get(params.withdrawalId);
    if (!existing) {
      throw new PartnerDomainError('Solicitação de saque não encontrada.', 404);
    }

    return this.withKeyLock(this.partnerLocks, existing.partnerUserId, async () => {
      const wallet = this.wallets.get(existing.partnerUserId);
      if (!wallet) {
        throw new PartnerDomainError('Carteira do parceiro não encontrada.', 404);
      }
      if (existing.status === 'paid' || existing.status === 'rejected') {
        return { withdrawal: this.toPublicWithdrawalDto(existing), wallet: { ...wallet } };
      }

      const now = Date.now();
      const ledgerId = `pled_${crypto.randomBytes(9).toString('hex')}`;
      const supabase = this.getClient();

      if (supabase && this.dedicatedTablesReady && this.atomicRpcReady) {
        const { data: rpcData, error: rpcErr } = await supabase.rpc(
          'rpc_partner_settle_withdrawal',
          {
            p_withdrawal_id: toDbId(existing.id, this.scope),
            p_ledger_id: toDbId(ledgerId, this.scope),
            p_target_status: 'paid',
            p_payout_id: params.payoutId || existing.payoutId || null,
            p_transaction_id: params.transactionId || existing.payoutTransactionId || null,
            p_mp_environment: params.mpEnvironment || existing.mpEnvironment || null,
            p_mp_status: params.mpStatus,
            p_mp_status_detail: params.mpStatusDetail ?? null,
            p_error_reason: null,
            p_admin_id: params.actorId,
            p_now_ms: now,
          },
        );
        if (!rpcErr && rpcData && typeof rpcData === 'object') {
          await this.ensureHydratedAsync(true);
          const refreshedW = this.withdrawals.get(existing.id) ?? existing;
          const refreshedWallet = this.wallets.get(existing.partnerUserId) ?? wallet;
          await this.appendAuditLogAsync({
            partnerUserId: existing.partnerUserId,
            action: 'withdrawal_paid',
            adminUserId: params.actorId,
            adminEmail: params.actorEmail,
            detail: `Saque PIX ${formatCentsBrl(existing.amountCents)} concluído (${params.source === 'webhook' ? 'webhook MP' : params.source === 'auto_dispatch' ? 'envio automático MP' : 'consulta MP'}).`,
            metadata: {
              withdrawalId: existing.id,
              payoutId: refreshedW.payoutId,
              transactionId: refreshedW.payoutTransactionId,
              mpStatus: params.mpStatus,
              mpStatusDetail: params.mpStatusDetail ?? null,
            },
            createdAt: now,
          });
          return {
            withdrawal: this.toPublicWithdrawalDto(refreshedW),
            wallet: { ...refreshedWallet },
          };
        }
        if (rpcErr) {
          if (isMissingRpcOrColumnError(rpcErr)) {
            this.atomicRpcReady = false;
          } else {
            throw new PartnerDomainError(
              'Falha ao liquidar pagamento de saque no banco de dados.',
              503,
            );
          }
        }
      }

      const ledgerIdem = `withdrawal_paid:${existing.id}`;
      const prevWallet = { ...wallet };
      const nextReserved = Math.max(0, wallet.reservedCents - existing.amountCents);
      const nextWithdrawn = wallet.totalWithdrawnCents + existing.amountCents;

      await this.appendLedgerEntryOnceAsync({
        partnerUserId: existing.partnerUserId,
        entryType: 'withdrawal_paid',
        deltaCents: 0,
        pendingDeltaCents: 0,
        balanceBeforeCents: wallet.availableCents,
        balanceAfterCents: wallet.availableCents,
        pendingBeforeCents: wallet.pendingCents,
        pendingAfterCents: wallet.pendingCents,
        referenceType: 'withdrawal',
        referenceId: existing.id,
        idempotencyKey: ledgerIdem,
        description: `Saque PIX ${formatCentsBrl(existing.amountCents)} confirmado pelo Mercado Pago (${params.payoutId || existing.payoutId || existing.id}).`,
        createdAt: now,
      });

      const nextWallet: PartnerWalletRecord = {
        ...wallet,
        reservedCents: nextReserved,
        totalWithdrawnCents: nextWithdrawn,
        version: wallet.version + 1,
        updatedAt: now,
      };

      const paidRecord: PartnerWithdrawalRequestRecord = {
        ...existing,
        status: 'paid',
        payoutId: params.payoutId || existing.payoutId,
        payoutTransactionId: params.transactionId || existing.payoutTransactionId,
        payoutReference: params.payoutId || existing.payoutId || existing.payoutReference,
        mpEnvironment: params.mpEnvironment || existing.mpEnvironment,
        mpStatus: params.mpStatus,
        mpStatusDetail: params.mpStatusDetail ?? null,
        payoutError: null,
        processedAt: now,
        lastSyncedAt: now,
      };

      try {
        this.wallets.set(existing.partnerUserId, nextWallet);
        this.withdrawals.set(existing.id, paidRecord);
        await this.persistWalletAsync(nextWallet);
        await this.persistWithdrawalAsync(paidRecord);
      } catch (err) {
        this.wallets.set(existing.partnerUserId, prevWallet);
        this.withdrawals.set(existing.id, existing);
        throw err;
      }

      await this.appendAuditLogAsync({
        partnerUserId: existing.partnerUserId,
        action: 'withdrawal_paid',
        adminUserId: params.actorId,
        adminEmail: params.actorEmail,
        detail: `Saque PIX ${formatCentsBrl(existing.amountCents)} concluído (${params.source === 'webhook' ? 'webhook MP' : params.source === 'auto_dispatch' ? 'envio automático MP' : 'consulta MP'}).`,
        metadata: {
          withdrawalId: existing.id,
          payoutId: paidRecord.payoutId,
          transactionId: paidRecord.payoutTransactionId,
          mpStatus: params.mpStatus,
          mpStatusDetail: params.mpStatusDetail ?? null,
        },
        createdAt: now,
      });

      return {
        withdrawal: this.toPublicWithdrawalDto(paidRecord),
        wallet: { ...nextWallet },
      };
    });
  }

  private async settleRejectedWithdrawalLockedAsync(params: {
    withdrawalId: string;
    mpStatus: string | null;
    mpStatusDetail?: string | null;
    mpEnvironment?: MercadoPagoPayoutEnvironment | null;
    payoutId?: string | null;
    transactionId?: string | null;
    reason: string;
    actorId: string;
    actorEmail: string;
    source: 'admin_manual' | 'admin_sync' | 'webhook' | 'auto_dispatch';
  }): Promise<{ withdrawal: PartnerWithdrawalRequestRecord; wallet: PartnerWalletRecord }> {
    const existing = this.withdrawals.get(params.withdrawalId);
    if (!existing) {
      throw new PartnerDomainError('Solicitação de saque não encontrada.', 404);
    }

    return this.withKeyLock(this.partnerLocks, existing.partnerUserId, async () => {
      const wallet = this.wallets.get(existing.partnerUserId);
      if (!wallet) {
        throw new PartnerDomainError('Carteira do parceiro não encontrada.', 404);
      }
      if (existing.status === 'paid' || existing.status === 'rejected') {
        return { withdrawal: this.toPublicWithdrawalDto(existing), wallet: { ...wallet } };
      }

      const now = Date.now();
      const ledgerId = `pled_${crypto.randomBytes(9).toString('hex')}`;
      const supabase = this.getClient();

      if (supabase && this.dedicatedTablesReady && this.atomicRpcReady) {
        const { data: rpcData, error: rpcErr } = await supabase.rpc(
          'rpc_partner_settle_withdrawal',
          {
            p_withdrawal_id: toDbId(existing.id, this.scope),
            p_ledger_id: toDbId(ledgerId, this.scope),
            p_target_status: 'rejected',
            p_payout_id: params.payoutId || existing.payoutId || null,
            p_transaction_id: params.transactionId || existing.payoutTransactionId || null,
            p_mp_environment: params.mpEnvironment || existing.mpEnvironment || null,
            p_mp_status: params.mpStatus,
            p_mp_status_detail: params.mpStatusDetail ?? null,
            p_error_reason: params.reason,
            p_admin_id: params.actorId,
            p_now_ms: now,
          },
        );
        if (!rpcErr && rpcData && typeof rpcData === 'object') {
          await this.ensureHydratedAsync(true);
          const refreshedW = this.withdrawals.get(existing.id) ?? existing;
          const refreshedWallet = this.wallets.get(existing.partnerUserId) ?? wallet;
          await this.appendAuditLogAsync({
            partnerUserId: existing.partnerUserId,
            action: 'withdrawal_rejected',
            adminUserId: params.actorId,
            adminEmail: params.actorEmail,
            detail: `Saque PIX ${formatCentsBrl(existing.amountCents)} recusado e estornado para saldo disponível (${params.reason}) — cota diária (${existing.requestDayBrt}) liberada para novas solicitações.`,
            metadata: {
              withdrawalId: existing.id,
              payoutId: refreshedW.payoutId,
              amountCents: existing.amountCents,
              mpStatus: params.mpStatus,
              mpStatusDetail: params.mpStatusDetail ?? null,
              reason: params.reason,
              quotaReleased: true,
              quotaReleasedDayBrt: existing.requestDayBrt,
              quotaReleasedAt: now,
              quotaReleasedReason: params.reason,
              source: params.source,
            },
            createdAt: now,
          });
          return {
            withdrawal: this.toPublicWithdrawalDto(refreshedW),
            wallet: { ...refreshedWallet },
          };
        }
        if (rpcErr) {
          if (isMissingRpcOrColumnError(rpcErr)) {
            this.atomicRpcReady = false;
          } else {
            throw new PartnerDomainError(
              'Falha ao estornar saque recusado no banco de dados.',
              503,
            );
          }
        }
      }

      const ledgerIdem = `withdrawal_refunded:${existing.id}`;
      const prevWallet = { ...wallet };
      const nextReserved = Math.max(0, wallet.reservedCents - existing.amountCents);
      const nextAvailable = wallet.availableCents + existing.amountCents;

      await this.appendLedgerEntryOnceAsync({
        partnerUserId: existing.partnerUserId,
        entryType: 'withdrawal_refunded',
        deltaCents: existing.amountCents,
        pendingDeltaCents: 0,
        balanceBeforeCents: wallet.availableCents,
        balanceAfterCents: nextAvailable,
        pendingBeforeCents: wallet.pendingCents,
        pendingAfterCents: wallet.pendingCents,
        referenceType: 'withdrawal',
        referenceId: existing.id,
        idempotencyKey: ledgerIdem,
        description: `Estorno de saque PIX ${formatCentsBrl(existing.amountCents)} recusado (${params.reason}) · cota diária (${existing.requestDayBrt}) liberada.`,
        createdAt: now,
      });

      const nextWallet: PartnerWalletRecord = {
        ...wallet,
        availableCents: nextAvailable,
        reservedCents: nextReserved,
        version: wallet.version + 1,
        updatedAt: now,
      };

      const rejectedRecord: PartnerWithdrawalRequestRecord = {
        ...existing,
        status: 'rejected',
        adminNote: params.source === 'admin_manual' ? params.reason : existing.adminNote,
        payoutId: params.payoutId || existing.payoutId,
        payoutTransactionId: params.transactionId || existing.payoutTransactionId,
        mpEnvironment: params.mpEnvironment || existing.mpEnvironment,
        mpStatus: params.mpStatus,
        mpStatusDetail: params.mpStatusDetail ?? null,
        payoutError: params.reason,
        quotaReleasedAt: now,
        quotaReleasedReason: params.reason,
        processedByAdminId: params.source === 'admin_manual' ? params.actorId : existing.processedByAdminId,
        processedAt: now,
        lastSyncedAt: now,
      };

      try {
        this.wallets.set(existing.partnerUserId, nextWallet);
        this.withdrawals.set(existing.id, rejectedRecord);
        await this.persistWalletAsync(nextWallet);
        await this.persistWithdrawalAsync(rejectedRecord);
      } catch (err) {
        this.wallets.set(existing.partnerUserId, prevWallet);
        this.withdrawals.set(existing.id, existing);
        throw err;
      }

      await this.appendAuditLogAsync({
        partnerUserId: existing.partnerUserId,
        action: 'withdrawal_rejected',
        adminUserId: params.actorId,
        adminEmail: params.actorEmail,
        detail: `Saque PIX ${formatCentsBrl(existing.amountCents)} recusado e estornado para saldo disponível (${params.reason}) — cota diária (${existing.requestDayBrt}) liberada para novas solicitações.`,
        metadata: {
          withdrawalId: existing.id,
          payoutId: rejectedRecord.payoutId,
          amountCents: existing.amountCents,
          mpStatus: params.mpStatus,
          mpStatusDetail: params.mpStatusDetail ?? null,
          reason: params.reason,
          quotaReleased: true,
          quotaReleasedDayBrt: existing.requestDayBrt,
          quotaReleasedAt: now,
          quotaReleasedReason: params.reason,
          source: params.source,
        },
        createdAt: now,
      });

      return {
        withdrawal: this.toPublicWithdrawalDto(rejectedRecord),
        wallet: { ...nextWallet },
      };
    });
  }

  async reconcileWithdrawalWithMercadoPagoResultAsync(input: {
    withdrawalId: string;
    mpStatus: string;
    mpStatusDetail?: string | null;
    payoutId?: string | null;
    transactionId?: string | null;
    actorId: string;
    actorEmail: string;
    source: 'admin_sync' | 'webhook';
  }): Promise<PartnerWithdrawalRequestRecord> {
    await this.ensureHydratedAsync();
    const withdrawalId = String(input.withdrawalId || '').trim();

    return this.withKeyLock(this.withdrawalLocks, withdrawalId, async () => {
      const existing = this.withdrawals.get(withdrawalId);
      if (!existing) {
        throw new PartnerDomainError('Solicitação de saque não encontrada.', 404);
      }

      const now = Date.now();
      const mapped = mapMercadoPagoTransactionToWithdrawalState(
        input.mpStatus,
        input.mpStatusDetail,
      );

      // Idempotency: once settled as paid or refunded/rejected, never double-settle
      if (existing.status === 'paid' || existing.status === 'rejected') {
        const untouched: PartnerWithdrawalRequestRecord = {
          ...existing,
          lastSyncedAt: now,
        };
        this.withdrawals.set(withdrawalId, untouched);
        await this.persistWithdrawalAsync(untouched);
        return this.toPublicWithdrawalDto(untouched);
      }

      if (mapped.withdrawalStatus === 'paid') {
        const settled = await this.settlePaidWithdrawalLockedAsync({
          withdrawalId,
          mpStatus: input.mpStatus,
          mpStatusDetail: input.mpStatusDetail,
          payoutId: input.payoutId,
          transactionId: input.transactionId,
          actorId: input.actorId,
          actorEmail: input.actorEmail,
          source: input.source,
        });
        return settled.withdrawal;
      }

      if (mapped.withdrawalStatus === 'rejected') {
        const refunded = await this.settleRejectedWithdrawalLockedAsync({
          withdrawalId,
          mpStatus: input.mpStatus,
          mpStatusDetail: input.mpStatusDetail,
          payoutId: input.payoutId,
          transactionId: input.transactionId,
          reason: mapped.failureMessage || input.mpStatus || 'Recusado pelo Mercado Pago',
          actorId: input.actorId,
          actorEmail: input.actorEmail,
          source: input.source,
        });
        return refunded.withdrawal;
      }

      // Still intermediate / processing (money remains strictly reserved & daily quota occupied)
      const updatedProcessing: PartnerWithdrawalRequestRecord = {
        ...existing,
        status: 'processing',
        payoutId: input.payoutId || existing.payoutId,
        payoutTransactionId: input.transactionId || existing.payoutTransactionId,
        mpStatus: input.mpStatus,
        mpStatusDetail: input.mpStatusDetail ?? null,
        lastSyncedAt: now,
      };
      this.withdrawals.set(withdrawalId, updatedProcessing);
      await this.persistWithdrawalAsync(updatedProcessing);

      await this.appendAuditLogAsync({
        partnerUserId: existing.partnerUserId,
        action: 'payout_synced',
        adminUserId: input.actorId,
        adminEmail: input.actorEmail,
        detail: `Status consultado no Mercado Pago: ${input.mpStatus}${input.mpStatusDetail ? ` (${input.mpStatusDetail})` : ''}.`,
        metadata: {
          withdrawalId,
          payoutId: updatedProcessing.payoutId,
          transactionId: updatedProcessing.payoutTransactionId,
        },
        createdAt: now,
      });

      return this.toPublicWithdrawalDto(updatedProcessing);
    });
  }

  async syncWithdrawalPayoutStatusAsync(input: {
    withdrawalId: string;
    actorId: string;
    actorEmail: string;
    fetchImpl?: FetchLike;
  }): Promise<PartnerWithdrawalRequestRecord> {
    await this.ensureHydratedAsync();
    const withdrawal = this.withdrawals.get(String(input.withdrawalId || '').trim());
    if (!withdrawal) {
      throw new PartnerDomainError('Solicitação de saque não encontrada.', 404);
    }
    if (!withdrawal.payoutId) {
      throw new PartnerDomainError(
        'Este saque ainda não foi enviado ao Mercado Pago Payouts.',
        400,
      );
    }

    const env = withdrawal.mpEnvironment || this.payoutConfig.environment;
    const accessToken =
      env === 'production'
        ? this.payoutConfig.prodAccessToken
        : this.payoutConfig.testAccessToken;
    if (!accessToken) {
      throw new PartnerDomainError(
        `Access Token de ${env === 'production' ? 'Produção' : 'Homologação'} não configurado para consultar o Payout.`,
        400,
      );
    }

    if (withdrawal.payoutTransactionId) {
      const txRes = await getMercadoPagoPayoutTransactionById({
        payoutId: withdrawal.payoutId,
        transactionId: withdrawal.payoutTransactionId,
        accessToken,
        environment: env,
        fetchImpl: input.fetchImpl,
      });
      if (!txRes.ok) {
        throw new PartnerDomainError(txRes.error, txRes.statusCode || 502);
      }
      return this.reconcileWithdrawalWithMercadoPagoResultAsync({
        withdrawalId: withdrawal.id,
        mpStatus: txRes.transaction.status,
        mpStatusDetail: txRes.transaction.statusDetail,
        payoutId: withdrawal.payoutId,
        transactionId: txRes.transaction.id,
        actorId: input.actorId,
        actorEmail: input.actorEmail,
        source: 'admin_sync',
      });
    }

    const listRes = await getMercadoPagoPayoutTransactions({
      payoutId: withdrawal.payoutId,
      accessToken,
      environment: env,
      fetchImpl: input.fetchImpl,
    });
    if (listRes.ok && listRes.transactions.length > 0) {
      const first = listRes.transactions[0];
      return this.reconcileWithdrawalWithMercadoPagoResultAsync({
        withdrawalId: withdrawal.id,
        mpStatus: first.status,
        mpStatusDetail: first.statusDetail,
        payoutId: withdrawal.payoutId,
        transactionId: first.id,
        actorId: input.actorId,
        actorEmail: input.actorEmail,
        source: 'admin_sync',
      });
    }

    const batchRes = await getMercadoPagoPayoutById({
      payoutId: withdrawal.payoutId,
      accessToken,
      environment: env,
      fetchImpl: input.fetchImpl,
    });
    if (!batchRes.ok) {
      throw new PartnerDomainError(batchRes.error, batchRes.statusCode || 502);
    }

    const tx = batchRes.payout.transactions[0];
    return this.reconcileWithdrawalWithMercadoPagoResultAsync({
      withdrawalId: withdrawal.id,
      mpStatus: tx?.status || batchRes.payout.status,
      mpStatusDetail: tx?.statusDetail ?? null,
      payoutId: batchRes.payout.id,
      transactionId: tx?.id ?? null,
      actorId: input.actorId,
      actorEmail: input.actorEmail,
      source: 'admin_sync',
    });
  }

  async rejectWithdrawalAsync(input: {
    withdrawalId: string;
    adminUserId: string;
    adminEmail: string;
    adminNote?: string | null;
  }): Promise<PartnerWithdrawalRequestRecord> {
    await this.ensureHydratedAsync();
    const withdrawalId = String(input.withdrawalId || '').trim();

    return this.withKeyLock(this.withdrawalLocks, withdrawalId, async () => {
      const existing = this.withdrawals.get(withdrawalId);
      if (!existing) {
        throw new PartnerDomainError('Solicitação de saque não encontrada.', 404);
      }
      if (existing.status === 'paid') {
        throw new PartnerDomainError('Não é possível recusar um saque já pago.', 409);
      }
      if (existing.status === 'rejected') {
        return this.toPublicWithdrawalDto(existing);
      }
      if (existing.status === 'processing') {
        throw new PartnerDomainError(
          'Este saque já foi enviado ao Mercado Pago e está em processamento. Consulte o status no MP antes de estornar.',
          409,
        );
      }

      const reason = input.adminNote?.trim() || 'Recusado pelo administrador';
      const settled = await this.settleRejectedWithdrawalLockedAsync({
        withdrawalId,
        mpStatus: existing.mpStatus,
        mpStatusDetail: existing.mpStatusDetail,
        reason,
        actorId: input.adminUserId,
        actorEmail: input.adminEmail,
        source: 'admin_manual',
      });
      return settled.withdrawal;
    });
  }

  async handleMercadoPagoPayoutWebhookAsync(input: {
    payoutId?: string | null;
    transactionId?: string | null;
    externalReference?: string | null;
    xSignature?: string;
    xRequestId?: string;
    dataId?: string;
    fetchImpl?: FetchLike;
  }): Promise<{ handled: boolean; reason?: string; withdrawal?: PartnerWithdrawalRequestRecord }> {
    await this.ensureHydratedAsync();

    // Verify webhook HMAC secret (mandatory / fail-closed in production)
    const signatureValid = verifyMercadoPagoPayoutWebhookSignature({
      webhookSecret: this.payoutConfig.webhookSecret,
      xSignature: input.xSignature,
      xRequestId: input.xRequestId,
      dataId: input.dataId || input.transactionId || input.payoutId || '',
    });
    if (!signatureValid) {
      throw new PartnerDomainError('Assinatura de webhook Mercado Pago inválida.', 401);
    }

    const cleanPayoutId = String(input.payoutId || '').trim();
    const cleanTxId = String(input.transactionId || '').trim();
    const cleanExtRef = String(input.externalReference || '').trim();

    let target: PartnerWithdrawalRequestRecord | null = null;
    for (const w of this.withdrawals.values()) {
      if (
        (cleanPayoutId && w.payoutId === cleanPayoutId) ||
        (cleanTxId && w.payoutTransactionId === cleanTxId) ||
        (cleanExtRef && (w.id === cleanExtRef || `tx_${w.id}` === cleanExtRef))
      ) {
        target = w;
        break;
      }
    }

    if (!target) {
      return { handled: false, reason: 'withdrawal_not_found' };
    }

    // Prevent Cross-Withdrawal Confusion: reject payloads whose IDs contradict the persisted withdrawal record
    if (!target.payoutId) {
      return { handled: false, reason: 'missing_payout_id' };
    }
    if (cleanPayoutId && cleanPayoutId !== target.payoutId) {
      return { handled: false, reason: 'payout_id_mismatch' };
    }
    if (cleanTxId && target.payoutTransactionId && cleanTxId !== target.payoutTransactionId) {
      return { handled: false, reason: 'transaction_id_mismatch' };
    }
    if (cleanExtRef && cleanExtRef !== target.id && cleanExtRef !== `tx_${target.id}`) {
      return { handled: false, reason: 'external_reference_mismatch' };
    }

    const env = target.mpEnvironment || this.payoutConfig.environment;
    const accessToken =
      env === 'production'
        ? this.payoutConfig.prodAccessToken
        : this.payoutConfig.testAccessToken;
    if (!accessToken) {
      return { handled: false, reason: 'missing_access_token' };
    }

    // Always query MP API exclusively using persisted DB identifiers, never unsigned request overrides
    const persistedPayoutId = target.payoutId;
    const persistedTxId = target.payoutTransactionId || '';

    const matchesTargetReference = (ref: string | null | undefined): boolean => {
      const cleanRef = String(ref || '').trim();
      if (!cleanRef) return true; // MP sandbox occasionally omits external_reference on nested objects
      return cleanRef === target.id || cleanRef === `tx_${target.id}`;
    };

    const matchesTargetAmount = (amountValue: number | null | undefined): boolean => {
      if (typeof amountValue !== 'number' || !Number.isFinite(amountValue)) return true;
      return Math.round(amountValue * 100) === target.amountCents;
    };

    if (persistedTxId) {
      const txRes = await getMercadoPagoPayoutTransactionById({
        payoutId: persistedPayoutId,
        transactionId: persistedTxId,
        accessToken,
        environment: env,
        fetchImpl: input.fetchImpl,
      });
      if (!txRes.ok) {
        return { handled: false, reason: 'mp_api_lookup_failed' };
      }
      if (
        !matchesTargetReference(txRes.transaction.externalReference) ||
        !matchesTargetAmount(txRes.transaction.amountValue)
      ) {
        return { handled: false, reason: 'mp_transaction_mismatch' };
      }
      const reconciled = await this.reconcileWithdrawalWithMercadoPagoResultAsync({
        withdrawalId: target.id,
        mpStatus: txRes.transaction.status,
        mpStatusDetail: txRes.transaction.statusDetail,
        payoutId: persistedPayoutId,
        transactionId: txRes.transaction.id,
        actorId: 'mp_payout_webhook',
        actorEmail: 'webhook@mercadopago.com',
        source: 'webhook',
      });
      return { handled: true, withdrawal: reconciled };
    }

    const batchRes = await getMercadoPagoPayoutById({
      payoutId: persistedPayoutId,
      accessToken,
      environment: env,
      fetchImpl: input.fetchImpl,
    });
    if (!batchRes.ok) {
      return { handled: false, reason: 'mp_api_batch_lookup_failed' };
    }
    if (!matchesTargetReference(batchRes.payout.externalReference)) {
      return { handled: false, reason: 'mp_batch_reference_mismatch' };
    }
    const tx =
      batchRes.payout.transactions.find(
        (t) => t.externalReference === `tx_${target.id}` || t.externalReference === target.id,
      ) ?? batchRes.payout.transactions[0];
    if (
      tx &&
      (!matchesTargetReference(tx.externalReference) || !matchesTargetAmount(tx.amountValue))
    ) {
      return { handled: false, reason: 'mp_batch_transaction_mismatch' };
    }
    const reconciled = await this.reconcileWithdrawalWithMercadoPagoResultAsync({
      withdrawalId: target.id,
      mpStatus: tx?.status || batchRes.payout.status,
      mpStatusDetail: tx?.statusDetail ?? null,
      payoutId: persistedPayoutId,
      transactionId: tx?.id ?? null,
      actorId: 'mp_payout_webhook',
      actorEmail: 'webhook@mercadopago.com',
      source: 'webhook',
    });
    return { handled: true, withdrawal: reconciled };
  }
}
