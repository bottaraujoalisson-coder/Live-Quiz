import type { UserAccountPublic } from '../types/account';
import type {
  AdminPartnerListItem,
  AdminPartnerProfileDetail,
  AdminReferralRow,
  MercadoPagoPayoutEnvironment,
  MercadoPagoPayoutsAdminConfigPublic,
  MercadoPagoPayoutsConnectionTestResult,
  PartnerAdminAuditLogRecord,
  PartnerPixConfigPublic,
  PartnerPixKeyType,
  PartnerProgramSettings,
  PartnerReferralPreviewPayload,
  PartnerSelfOverviewPayload,
  PartnerWalletLedgerEntry,
  PartnerWalletRecord,
  PartnerWithdrawalConfirmationPreview,
  PartnerWithdrawalDailyQuotaSummary,
  PartnerWithdrawalRequestRecord,
} from '../types/partner';

function buildAuthHeaders(token: string, includeJson = false): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (includeJson) headers['Content-Type'] = 'application/json';
  return headers;
}

export async function fetchAdminPartners(token: string): Promise<{
  ok: true;
  partners: AdminPartnerListItem[];
  auditLogs: PartnerAdminAuditLogRecord[];
  programSettings: PartnerProgramSettings;
  dedicatedTablesReady: boolean;
}> {
  const res = await fetch('/api/admin/partners', {
    headers: buildAuthHeaders(token),
    credentials: 'include',
    cache: 'no-store',
  });
  const data = (await res.json().catch(() => null)) as {
    ok?: boolean;
    error?: string;
    partners?: AdminPartnerListItem[];
    auditLogs?: PartnerAdminAuditLogRecord[];
    programSettings?: PartnerProgramSettings;
    dedicatedTablesReady?: boolean;
  } | null;

  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || 'Não foi possível carregar os parceiros.');
  }
  return {
    ok: true,
    partners: Array.isArray(data.partners) ? data.partners : [],
    auditLogs: Array.isArray(data.auditLogs) ? data.auditLogs : [],
    programSettings: data.programSettings ?? {
      defaultCommissionRateBps: 1000,
      updatedByAdminId: null,
      updatedByAdminEmail: null,
      updatedAt: 0,
    },
    dedicatedTablesReady: Boolean(data.dedicatedTablesReady),
  };
}

export async function updateGlobalPartnerCommissionRate(
  token: string,
  payload: {
    commissionRatePercent?: number | string;
    commissionRateBps?: number;
    applyToExistingPartners?: boolean;
    adminNote?: string;
  },
): Promise<{
  settings: PartnerProgramSettings;
  updatedPartnersCount: number;
}> {
  const res = await fetch('/api/admin/partners/settings', {
    method: 'PATCH',
    headers: buildAuthHeaders(token, true),
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => null)) as {
    ok?: boolean;
    error?: string;
    settings?: PartnerProgramSettings;
    updatedPartnersCount?: number;
  } | null;

  if (!res.ok || !data?.ok || !data.settings) {
    throw new Error(data?.error || 'Não foi possível atualizar o percentual padrão de comissão.');
  }
  return {
    settings: data.settings,
    updatedPartnersCount: Number(data.updatedPartnersCount || 0),
  };
}

export async function updateAdminPartnerCommissionRate(
  token: string,
  userId: string,
  payload: {
    commissionRatePercent?: number | string;
    commissionRateBps?: number;
    adminNote?: string;
  },
): Promise<{
  previousRateBps: number;
  detail: AdminPartnerProfileDetail | null;
}> {
  const res = await fetch(`/api/admin/partners/${encodeURIComponent(userId)}/commission-rate`, {
    method: 'PATCH',
    headers: buildAuthHeaders(token, true),
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => null)) as {
    ok?: boolean;
    error?: string;
    previousRateBps?: number;
    detail?: AdminPartnerProfileDetail | null;
  } | null;

  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || 'Não foi possível atualizar a comissão deste parceiro.');
  }
  return {
    previousRateBps: Number(data.previousRateBps || 1000),
    detail: data.detail ?? null,
  };
}

export async function fetchAdminPartnerDetail(
  token: string,
  userId: string,
): Promise<AdminPartnerProfileDetail> {
  const res = await fetch(`/api/admin/partners/${encodeURIComponent(userId)}`, {
    headers: buildAuthHeaders(token),
    credentials: 'include',
    cache: 'no-store',
  });
  const data = (await res.json().catch(() => null)) as {
    ok?: boolean;
    error?: string;
    detail?: AdminPartnerProfileDetail;
  } | null;

  if (!res.ok || !data?.ok || !data.detail) {
    throw new Error(data?.error || 'Não foi possível carregar o perfil do parceiro.');
  }
  return data.detail;
}

export async function activateAdminPartner(
  token: string,
  userId: string,
  payload?: { referralCode?: string; adminNote?: string },
): Promise<{
  wasReactivated: boolean;
  walletCreated: boolean;
  detail: AdminPartnerProfileDetail | null;
  account: UserAccountPublic | null;
}> {
  const res = await fetch(`/api/admin/partners/${encodeURIComponent(userId)}/activate`, {
    method: 'POST',
    headers: buildAuthHeaders(token, true),
    credentials: 'include',
    body: JSON.stringify({
      referralCode: payload?.referralCode ?? '',
      adminNote: payload?.adminNote ?? '',
    }),
  });
  const data = (await res.json().catch(() => null)) as {
    ok?: boolean;
    error?: string;
    wasReactivated?: boolean;
    walletCreated?: boolean;
    detail?: AdminPartnerProfileDetail | null;
    account?: UserAccountPublic | null;
  } | null;

  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || 'Não foi possível ativar o parceiro.');
  }
  return {
    wasReactivated: Boolean(data.wasReactivated),
    walletCreated: Boolean(data.walletCreated),
    detail: data.detail ?? null,
    account: data.account ?? null,
  };
}

export async function deactivateAdminPartner(
  token: string,
  userId: string,
  payload?: { adminNote?: string },
): Promise<{
  detail: AdminPartnerProfileDetail | null;
  account: UserAccountPublic | null;
}> {
  const res = await fetch(`/api/admin/partners/${encodeURIComponent(userId)}/deactivate`, {
    method: 'POST',
    headers: buildAuthHeaders(token, true),
    credentials: 'include',
    body: JSON.stringify({
      adminNote: payload?.adminNote ?? '',
    }),
  });
  const data = (await res.json().catch(() => null)) as {
    ok?: boolean;
    error?: string;
    detail?: AdminPartnerProfileDetail | null;
    account?: UserAccountPublic | null;
  } | null;

  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || 'Não foi possível remover a condição de parceiro.');
  }
  return {
    detail: data.detail ?? null,
    account: data.account ?? null,
  };
}

export async function fetchPartnerSelfOverview(
  token: string,
): Promise<PartnerSelfOverviewPayload> {
  const res = await fetch('/api/partner/overview', {
    headers: buildAuthHeaders(token),
    credentials: 'include',
    cache: 'no-store',
  });
  const data = (await res.json().catch(() => null)) as
    | (PartnerSelfOverviewPayload & { error?: string })
    | { ok: false; error?: string }
    | null;

  if (res.status === 403) {
    throw new Error('PARTNER_FORBIDDEN');
  }
  if (!res.ok || !data || !data.ok) {
    const errMsg = data && 'error' in data ? data.error : undefined;
    throw new Error(errMsg || 'Não foi possível carregar os dados do painel de parceiro.');
  }
  return data;
}

export async function savePartnerPixKey(
  token: string,
  payload: {
    pixKeyType: PartnerPixKeyType;
    pixKey: string;
    holderName: string;
    holderDocument?: string | null;
  },
): Promise<PartnerPixConfigPublic> {
  const res = await fetch('/api/partner/pix-key', {
    method: 'PUT',
    headers: buildAuthHeaders(token, true),
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => null)) as {
    ok?: boolean;
    error?: string;
    pixConfig?: PartnerPixConfigPublic;
  } | null;
  if (!res.ok || !data?.ok || !data.pixConfig) {
    throw new Error(data?.error || 'Não foi possível salvar a chave PIX.');
  }
  return data.pixConfig;
}

export async function previewPartnerWithdrawal(
  token: string,
  payload: { amountCents?: number; amountBrl?: string | number },
): Promise<PartnerWithdrawalConfirmationPreview> {
  const res = await fetch('/api/partner/withdrawals/preview', {
    method: 'POST',
    headers: buildAuthHeaders(token, true),
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => null)) as {
    ok?: boolean;
    error?: string;
    preview?: PartnerWithdrawalConfirmationPreview;
  } | null;
  if (!res.ok || !data?.ok || !data.preview) {
    throw new Error(data?.error || 'Não foi possível validar o saque PIX.');
  }
  return data.preview;
}

export async function requestPartnerWithdrawal(
  token: string,
  payload: {
    amountCents?: number;
    amountBrl?: string | number;
    confirmed: boolean;
    idempotencyKey?: string;
  },
): Promise<{
  withdrawal: PartnerWithdrawalRequestRecord;
  wallet: PartnerWalletRecord;
  ledgerEntry: PartnerWalletLedgerEntry;
  idempotentReplay?: boolean;
  refundedOnProviderRejection?: boolean;
  dailyQuota?: PartnerWithdrawalDailyQuotaSummary;
}> {
  const res = await fetch('/api/partner/withdrawals', {
    method: 'POST',
    headers: buildAuthHeaders(token, true),
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => null)) as {
    ok?: boolean;
    error?: string;
    withdrawal?: PartnerWithdrawalRequestRecord;
    wallet?: PartnerWalletRecord;
    ledgerEntry?: PartnerWalletLedgerEntry;
    idempotentReplay?: boolean;
    refundedOnProviderRejection?: boolean;
    dailyQuota?: PartnerWithdrawalDailyQuotaSummary;
  } | null;
  if (!res.ok || !data?.ok || !data.withdrawal || !data.wallet || !data.ledgerEntry) {
    throw new Error(data?.error || 'Não foi possível solicitar o saque PIX.');
  }
  return {
    withdrawal: data.withdrawal,
    wallet: data.wallet,
    ledgerEntry: data.ledgerEntry,
    idempotentReplay: Boolean(data.idempotentReplay),
    refundedOnProviderRejection: Boolean(data.refundedOnProviderRejection),
    dailyQuota: data.dailyQuota,
  };
}

export async function fetchReferralPreview(
  referralCode: string,
): Promise<PartnerReferralPreviewPayload> {
  const clean = referralCode.trim();
  if (!clean) {
    return { ok: true, valid: false };
  }
  const res = await fetch(
    `/api/partner/referral-preview?ref=${encodeURIComponent(clean)}`,
    {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    },
  );
  const data = (await res.json().catch(() => null)) as PartnerReferralPreviewPayload | null;
  if (!res.ok || !data?.ok) {
    return { ok: true, valid: false };
  }
  return data;
}

export async function fetchAdminPartnerReferrals(
  token: string,
  partnerUserId?: string,
): Promise<AdminReferralRow[]> {
  const qs = partnerUserId ? `?partnerUserId=${encodeURIComponent(partnerUserId)}` : '';
  const res = await fetch(`/api/admin/partners/referrals${qs}`, {
    headers: buildAuthHeaders(token),
    credentials: 'include',
    cache: 'no-store',
  });
  const data = (await res.json().catch(() => null)) as {
    ok?: boolean;
    error?: string;
    referrals?: AdminReferralRow[];
  } | null;
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || 'Não foi possível carregar os usuários indicados.');
  }
  return Array.isArray(data.referrals) ? data.referrals : [];
}

export async function fetchAdminPartnerWithdrawals(
  token: string,
): Promise<PartnerWithdrawalRequestRecord[]> {
  const res = await fetch('/api/admin/partners/withdrawals', {
    headers: buildAuthHeaders(token),
    credentials: 'include',
    cache: 'no-store',
  });
  const data = (await res.json().catch(() => null)) as {
    ok?: boolean;
    error?: string;
    withdrawals?: PartnerWithdrawalRequestRecord[];
  } | null;
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || 'Não foi possível carregar os saques PIX dos parceiros.');
  }
  return Array.isArray(data.withdrawals) ? data.withdrawals : [];
}

export async function fetchAdminPayoutsConfig(
  token: string,
): Promise<MercadoPagoPayoutsAdminConfigPublic> {
  const res = await fetch('/api/admin/partners/payouts-config', {
    headers: buildAuthHeaders(token),
    credentials: 'include',
    cache: 'no-store',
  });
  const data = (await res.json().catch(() => null)) as {
    ok?: boolean;
    error?: string;
    config?: MercadoPagoPayoutsAdminConfigPublic;
  } | null;
  if (!res.ok || !data?.ok || !data.config) {
    throw new Error(data?.error || 'Não foi possível carregar a configuração Mercado Pago Payouts.');
  }
  return data.config;
}

export async function updateAdminPayoutsConfig(
  token: string,
  payload: {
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
  },
): Promise<MercadoPagoPayoutsAdminConfigPublic> {
  const res = await fetch('/api/admin/partners/payouts-config', {
    method: 'PUT',
    headers: buildAuthHeaders(token, true),
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => null)) as {
    ok?: boolean;
    error?: string;
    config?: MercadoPagoPayoutsAdminConfigPublic;
  } | null;
  if (!res.ok || !data?.ok || !data.config) {
    throw new Error(data?.error || 'Não foi possível salvar a configuração Mercado Pago Payouts.');
  }
  return data.config;
}

export async function testAdminPayoutsConnection(
  token: string,
  payload?: {
    environment?: MercadoPagoPayoutEnvironment;
    runSandboxPayoutTest?: boolean;
  },
): Promise<{
  result: MercadoPagoPayoutsConnectionTestResult;
  config: MercadoPagoPayoutsAdminConfigPublic;
}> {
  const res = await fetch('/api/admin/partners/payouts-config/test-connection', {
    method: 'POST',
    headers: buildAuthHeaders(token, true),
    credentials: 'include',
    body: JSON.stringify(payload ?? {}),
  });
  const data = (await res.json().catch(() => null)) as {
    ok?: boolean;
    error?: string;
    result?: MercadoPagoPayoutsConnectionTestResult;
    config?: MercadoPagoPayoutsAdminConfigPublic;
  } | null;
  if (!res.ok || !data?.result || !data.config) {
    throw new Error(data?.error || 'Não foi possível testar a conexão com o Mercado Pago Payouts.');
  }
  return {
    result: data.result,
    config: data.config,
  };
}

export async function dispatchAdminWithdrawalPayout(
  token: string,
  withdrawalId: string,
): Promise<PartnerWithdrawalRequestRecord> {
  const res = await fetch(
    `/api/admin/partners/withdrawals/${encodeURIComponent(withdrawalId)}/payout`,
    {
      method: 'POST',
      headers: buildAuthHeaders(token, true),
      credentials: 'include',
      body: JSON.stringify({}),
    },
  );
  const data = (await res.json().catch(() => null)) as {
    ok?: boolean;
    error?: string;
    withdrawal?: PartnerWithdrawalRequestRecord;
  } | null;
  if (!res.ok || !data?.ok || !data.withdrawal) {
    throw new Error(data?.error || 'Falha ao enviar saque PIX via Mercado Pago Payouts.');
  }
  return data.withdrawal;
}

export async function syncAdminWithdrawalPayout(
  token: string,
  withdrawalId: string,
): Promise<PartnerWithdrawalRequestRecord> {
  const res = await fetch(
    `/api/admin/partners/withdrawals/${encodeURIComponent(withdrawalId)}/sync`,
    {
      method: 'POST',
      headers: buildAuthHeaders(token, true),
      credentials: 'include',
      body: JSON.stringify({}),
    },
  );
  const data = (await res.json().catch(() => null)) as {
    ok?: boolean;
    error?: string;
    withdrawal?: PartnerWithdrawalRequestRecord;
  } | null;
  if (!res.ok || !data?.ok || !data.withdrawal) {
    throw new Error(data?.error || 'Falha ao consultar status do Payout no Mercado Pago.');
  }
  return data.withdrawal;
}

export async function rejectAdminWithdrawal(
  token: string,
  withdrawalId: string,
  adminNote?: string,
): Promise<PartnerWithdrawalRequestRecord> {
  const res = await fetch(
    `/api/admin/partners/withdrawals/${encodeURIComponent(withdrawalId)}/reject`,
    {
      method: 'POST',
      headers: buildAuthHeaders(token, true),
      credentials: 'include',
      body: JSON.stringify({ adminNote: adminNote ?? '' }),
    },
  );
  const data = (await res.json().catch(() => null)) as {
    ok?: boolean;
    error?: string;
    withdrawal?: PartnerWithdrawalRequestRecord;
  } | null;
  if (!res.ok || !data?.ok || !data.withdrawal) {
    throw new Error(data?.error || 'Falha ao recusar saque PIX.');
  }
  return data.withdrawal;
}

