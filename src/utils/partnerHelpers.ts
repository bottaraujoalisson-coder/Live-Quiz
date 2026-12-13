import type {
  MercadoPagoPayoutConnectionStatus,
  MercadoPagoPixKeyType,
  PartnerAdminAuditAction,
  PartnerCommissionStatus,
  PartnerPixKeyType,
  PartnerStatus,
  PartnerWalletIntegrityReport,
  PartnerWalletLedgerEntry,
  PartnerWalletLedgerEntryType,
  PartnerWalletRecord,
  PartnerWithdrawalStatus,
} from '../types/partner.ts';

export const DEFAULT_PARTNER_COMMISSION_BPS = 1000; // 10,00%
export const MIN_PARTNER_COMMISSION_BPS = 100; // 1,00%
export const MAX_PARTNER_COMMISSION_BPS = 5000; // 50,00%
export const MIN_PARTNER_WITHDRAWAL_CENTS = 100; // R$ 1,00
export const MAX_PARTNER_REFERRAL_CODE_LEN = 24;
export const MIN_PARTNER_REFERRAL_CODE_LEN = 4;

const REFERRAL_CODE_REGEX = /^[a-z0-9][a-z0-9_-]{3,23}$/;

/**
 * Formats integer cents to pt-BR BRL currency string (e.g., 150 -> "R$ 1,50", -1000 -> "-R$ 10,00").
 */
export function formatCentsBrl(cents: number): string {
  const safeCents = Number.isFinite(cents) ? Math.round(cents) : 0;
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(safeCents / 100);
}

/**
 * Parses a BRL currency input string or number (e.g. "10,50", "10.50", "R$ 1.250,00") into exact integer cents.
 */
export function parseBrlCurrencyInputToCents(
  raw: string | number | null | undefined,
): { ok: true; cents: number } | { ok: false; error: string } {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw <= 0) {
      return { ok: false, error: 'Informe um valor de saque válido maior que zero.' };
    }
    const cents = Math.round(raw * 100);
    if (cents < MIN_PARTNER_WITHDRAWAL_CENTS) {
      return { ok: false, error: 'O valor mínimo para saque via PIX é de R$ 1,00.' };
    }
    return { ok: true, cents };
  }

  const trimmed = String(raw || '').replace(/R\$/gi, '').replace(/\s+/g, '').trim();
  if (!trimmed) {
    return { ok: false, error: 'Informe o valor do saque em reais (ex.: 50,00).' };
  }

  let normalized = trimmed;
  if (normalized.includes(',') && normalized.includes('.')) {
    normalized = normalized.replace(/\./g, '').replace(',', '.');
  } else if (normalized.includes(',')) {
    normalized = normalized.replace(',', '.');
  }

  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
    return { ok: false, error: 'Formato de valor inválido. Use no máximo duas casas decimais (ex.: 25,50).' };
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) {
    return { ok: false, error: 'Valor de saque inválido.' };
  }

  const cents = Math.round(parsed * 100);
  if (!Number.isInteger(cents) || cents < MIN_PARTNER_WITHDRAWAL_CENTS) {
    return { ok: false, error: 'O valor mínimo para saque via PIX é de R$ 1,00.' };
  }

  return { ok: true, cents };
}

/**
 * Formats basis points as a clean pt-BR percentage string (e.g., 1000 -> "10%", 1250 -> "12,5%").
 */
export function formatCommissionRatePercent(commissionRateBps: number): string {
  const safeBps = Number.isFinite(commissionRateBps)
    ? Math.round(commissionRateBps)
    : DEFAULT_PARTNER_COMMISSION_BPS;
  const pct = safeBps / 100;
  if (Number.isInteger(pct)) {
    return `${pct}%`;
  }
  return `${pct.toFixed(2).replace(/0$/, '').replace('.', ',')}%`;
}

/**
 * Parses and validates admin commission rate input (either percentage like 10 / 12.5 or bps like 1000 / 1250).
 * Enforces safe bounds: 1% (100 bps) to 50% (5000 bps).
 */
export function parseCommissionRateInputToBps(input: {
  commissionRateBps?: unknown;
  commissionRatePercent?: unknown;
}): { ok: true; bps: number } | { ok: false; error: string } {
  let rawBps: number | null = null;

  if (input.commissionRateBps !== undefined && input.commissionRateBps !== null && input.commissionRateBps !== '') {
    const num = Number(input.commissionRateBps);
    if (!Number.isFinite(num) || !Number.isInteger(num)) {
      return { ok: false, error: 'Percentual em bps inválido. Informe um número inteiro.' };
    }
    rawBps = num;
  } else if (
    input.commissionRatePercent !== undefined &&
    input.commissionRatePercent !== null &&
    input.commissionRatePercent !== ''
  ) {
    const normalizedStr =
      typeof input.commissionRatePercent === 'string'
        ? input.commissionRatePercent.trim().replace(',', '.')
        : String(input.commissionRatePercent);
    const pct = Number(normalizedStr);
    if (!Number.isFinite(pct)) {
      return { ok: false, error: 'Informe um percentual de comissão numérico válido.' };
    }
    rawBps = Math.round(pct * 100);
  }

  if (rawBps === null) {
    return { ok: false, error: 'Informe o percentual de comissão desejado (entre 1% e 50%).' };
  }

  if (rawBps < MIN_PARTNER_COMMISSION_BPS || rawBps > MAX_PARTNER_COMMISSION_BPS) {
    return {
      ok: false,
      error: 'O percentual de comissão deve ficar entre 1% e 50%.',
    };
  }

  return { ok: true, bps: rawBps };
}

/**
 * Calculates integer-cent partner commission (default 10% = 1000 bps).
 */
export function calculatePartnerCommissionCents(
  orderAmountCents: number,
  commissionRateBps: number = DEFAULT_PARTNER_COMMISSION_BPS,
): number {
  if (!Number.isFinite(orderAmountCents) || orderAmountCents <= 0) return 0;
  if (!Number.isFinite(commissionRateBps) || commissionRateBps <= 0) return 0;
  const clampedBps = Math.min(
    MAX_PARTNER_COMMISSION_BPS,
    Math.max(MIN_PARTNER_COMMISSION_BPS, Math.round(commissionRateBps)),
  );
  return Math.round((Math.round(orderAmountCents) * clampedBps) / 10_000);
}

/**
 * Verifies the accounting invariant between a partner wallet and its immutable ledger.
 */
export function verifyPartnerWalletLedgerIntegrity(
  wallet: Pick<PartnerWalletRecord, 'availableCents' | 'pendingCents'>,
  ledgerEntries: ReadonlyArray<Pick<PartnerWalletLedgerEntry, 'deltaCents' | 'pendingDeltaCents'>>,
): PartnerWalletIntegrityReport {
  let expectedAvailableCents = 0;
  let expectedPendingCents = 0;
  for (const entry of ledgerEntries) {
    expectedAvailableCents += Math.round(Number(entry.deltaCents) || 0);
    expectedPendingCents += Math.round(Number(entry.pendingDeltaCents) || 0);
  }
  const actualAvailableCents = Math.round(Number(wallet.availableCents) || 0);
  const actualPendingCents = Math.round(Number(wallet.pendingCents) || 0);
  return {
    valid:
      expectedAvailableCents === actualAvailableCents &&
      expectedPendingCents === actualPendingCents,
    expectedAvailableCents,
    actualAvailableCents,
    expectedPendingCents,
    actualPendingCents,
    ledgerEntriesCount: ledgerEntries.length,
  };
}

/**
 * Normalizes a candidate referral code into a safe lowercase slug.
 */
export function normalizePartnerReferralCode(raw: string | null | undefined): string {
  if (typeof raw !== 'string') return '';
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, '')
    .replace(/^[_-]+/, '')
    .slice(0, MAX_PARTNER_REFERRAL_CODE_LEN);
}

export function isValidPartnerReferralCode(code: string | null | undefined): boolean {
  if (typeof code !== 'string') return false;
  return REFERRAL_CODE_REGEX.test(code);
}

/**
 * Builds a deterministic human-friendly base slug from display name / TikTok handle / email.
 */
export function generateUniquePartnerReferralCode(params: {
  displayName?: string | null;
  tiktokUsername?: string | null;
  email?: string | null;
  userId: string;
  existingCodes: ReadonlySet<string>;
  randomHex?: () => string;
}): string {
  const candidates = [
    normalizePartnerReferralCode(params.tiktokUsername?.replace(/^@+/, '')),
    normalizePartnerReferralCode(params.displayName),
    normalizePartnerReferralCode(params.email?.split('@')[0]),
  ].filter((c) => c.length >= 3 && c !== 'tiktok' && c !== 'leveluplive');

  let base = candidates[0] || 'parceiro';
  base = base.slice(0, 14);
  if (base.length < 3 || !/^[a-z0-9]/.test(base)) {
    base = `parceiro`;
  }

  const normalizedExisting = new Set<string>();
  for (const code of params.existingCodes) {
    normalizedExisting.add(code.trim().toLowerCase());
  }

  let hash = 2166136261;
  for (let i = 0; i < params.userId.length; i++) {
    hash ^= params.userId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const stableSuffix = (hash >>> 0).toString(36).slice(0, 4).padStart(4, '0');

  const firstCandidate = `${base.slice(0, 18)}-${stableSuffix}`.slice(
    0,
    MAX_PARTNER_REFERRAL_CODE_LEN,
  );
  if (
    isValidPartnerReferralCode(firstCandidate) &&
    !normalizedExisting.has(firstCandidate.toLowerCase())
  ) {
    return firstCandidate;
  }

  const makeHex =
    params.randomHex ??
    (() => Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0'));

  for (let attempt = 0; attempt < 40; attempt++) {
    const suffix = makeHex().toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || String(attempt + 100);
    const candidate = `${base.slice(0, 17)}-${suffix}`.slice(0, MAX_PARTNER_REFERRAL_CODE_LEN);
    if (
      isValidPartnerReferralCode(candidate) &&
      !normalizedExisting.has(candidate.toLowerCase())
    ) {
      return candidate;
    }
  }

  return `p-${Date.now().toString(36)}`.slice(0, MAX_PARTNER_REFERRAL_CODE_LEN);
}

/**
 * Generates the partner's exclusive referral link on the platform's public origin.
 */
export function buildPartnerReferralUrl(origin: string, referralCode: string): string {
  const cleanOrigin = (origin || 'https://leveluplive.com.br').trim().replace(/\/+$/, '');
  const cleanCode = normalizePartnerReferralCode(referralCode);
  if (!cleanCode) return `${cleanOrigin}/cadastro`;
  return `${cleanOrigin}/cadastro?ref=${encodeURIComponent(cleanCode)}`;
}

/**
 * Extracts a referral code from an HTTP Cookie header as a secondary fallback.
 */
export function extractReferralCodeFromCookieHeader(
  cookieHeader: string | null | undefined,
  cookieName = 'lvl_ref_code',
): string {
  if (typeof cookieHeader !== 'string' || !cookieHeader.trim()) return '';
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    if (key !== cookieName) continue;
    try {
      const decoded = decodeURIComponent(pair.slice(idx + 1).trim());
      const normalized = normalizePartnerReferralCode(decoded);
      if (isValidPartnerReferralCode(normalized)) return normalized;
    } catch {
      return '';
    }
  }
  return '';
}

/**
 * Masks an email for privacy when displaying referred users to a partner (e.g., "ma***@gmail.com").
 */
export function maskEmailForPartnerView(email: string | null | undefined): string {
  if (typeof email !== 'string' || !email.includes('@')) return '—';
  const [local, domain] = email.trim().split('@');
  if (!local || !domain) return '—';
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

/**
 * Strict Brazilian CPF check-digit (modulo 11) validation.
 */
export function isValidCpf(rawCpf: string | null | undefined): boolean {
  const digits = String(rawCpf || '').replace(/\D/g, '');
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;

  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += Number(digits[i]) * (10 - i);
  }
  let remainder = (sum * 10) % 11;
  if (remainder === 10) remainder = 0;
  if (remainder !== Number(digits[9])) return false;

  sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += Number(digits[i]) * (11 - i);
  }
  remainder = (sum * 10) % 11;
  if (remainder === 10) remainder = 0;
  return remainder === Number(digits[10]);
}

/**
 * Strict Brazilian CNPJ check-digit (modulo 11) validation.
 */
export function isValidCnpj(rawCnpj: string | null | undefined): boolean {
  const digits = String(rawCnpj || '').replace(/\D/g, '');
  if (digits.length !== 14 || /^(\d)\1{13}$/.test(digits)) return false;

  const weights1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const weights2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];

  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += Number(digits[i]) * weights1[i];
  }
  let mod = sum % 11;
  const digit1 = mod < 2 ? 0 : 11 - mod;
  if (digit1 !== Number(digits[12])) return false;

  sum = 0;
  for (let i = 0; i < 13; i++) {
    sum += Number(digits[i]) * weights2[i];
  }
  mod = sum % 11;
  const digit2 = mod < 2 ? 0 : 11 - mod;
  return digit2 === Number(digits[13]);
}

/**
 * Validates Brazilian CPF (11 digits) or CNPJ (14 digits) with check digits.
 */
export function validateBrazilianTaxDocument(
  rawDoc: string | null | undefined,
): { ok: true; type: 'cpf' | 'cnpj'; normalizedDigits: string } | { ok: false; error: string } {
  const digits = String(rawDoc || '').replace(/\D/g, '');
  if (!digits) {
    return { ok: false, error: 'Informe o CPF ou CNPJ do titular da chave PIX.' };
  }
  if (digits.length === 11) {
    if (!isValidCpf(digits)) {
      return { ok: false, error: 'CPF do titular inválido. Verifique os dígitos informados.' };
    }
    return { ok: true, type: 'cpf', normalizedDigits: digits };
  }
  if (digits.length === 14) {
    if (!isValidCnpj(digits)) {
      return { ok: false, error: 'CNPJ do titular inválido. Verifique os dígitos informados.' };
    }
    return { ok: true, type: 'cnpj', normalizedDigits: digits };
  }
  return {
    ok: false,
    error: 'Documento inválido. Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido.',
  };
}

/**
 * Validates PIX key types and formats strictly (CPF, CNPJ, email, phone E.164 +55, random UUID).
 */
export function validatePartnerPixKey(
  keyType: PartnerPixKeyType,
  rawKey: string,
): { ok: true; normalizedKey: string } | { ok: false; error: string } {
  const trimmed = String(rawKey || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'Informe uma chave PIX válida.' };
  }

  if (keyType === 'cpf') {
    const digits = trimmed.replace(/\D/g, '');
    if (!isValidCpf(digits)) {
      return { ok: false, error: 'CPF inválido. Informe os 11 dígitos de um CPF válido.' };
    }
    return { ok: true, normalizedKey: digits };
  }

  if (keyType === 'cnpj') {
    const digits = trimmed.replace(/\D/g, '');
    if (!isValidCnpj(digits)) {
      return { ok: false, error: 'CNPJ inválido. Informe os 14 dígitos de um CNPJ válido.' };
    }
    return { ok: true, normalizedKey: digits };
  }

  if (keyType === 'email') {
    const cleanEmail = trimmed.toLowerCase();
    if (cleanEmail.length > 77 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      return { ok: false, error: 'Chave PIX de e-mail inválida (máx. 77 caracteres).' };
    }
    return { ok: true, normalizedKey: cleanEmail };
  }

  if (keyType === 'phone') {
    let digits = trimmed.replace(/\D/g, '');
    if (digits.startsWith('0') && digits.length >= 11) {
      digits = digits.replace(/^0+/, '');
    }
    // Accept 10 or 11 local digits (DDD + phone), or 12-13 digits prefixed with 55
    if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
      return { ok: true, normalizedKey: `+${digits}` };
    }
    if (digits.length === 10 || digits.length === 11) {
      return { ok: true, normalizedKey: `+55${digits}` };
    }
    return {
      ok: false,
      error: 'Telefone PIX inválido. Informe DDD + número com 10 ou 11 dígitos (ex.: 11999998888).',
    };
  }

  if (keyType === 'random') {
    const stripped = trimmed.toLowerCase().replace(/[^a-f0-9]/g, '');
    if (/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(trimmed)) {
      return { ok: true, normalizedKey: trimmed.toLowerCase() };
    }
    if (stripped.length === 32 && /^[a-f0-9]{32}$/.test(stripped)) {
      const formatted = `${stripped.slice(0, 8)}-${stripped.slice(8, 12)}-${stripped.slice(12, 16)}-${stripped.slice(16, 20)}-${stripped.slice(20, 32)}`;
      return { ok: true, normalizedKey: formatted };
    }
    return {
      ok: false,
      error: 'Chave PIX aleatória inválida. Informe o código EVP completo (32 caracteres hexadecimais ou UUID).',
    };
  }

  return { ok: false, error: 'Tipo de chave PIX não suportado.' };
}

/**
 * Validates full Partner PIX Key Registration:
 * - Tipo da chave (cpf, cnpj, email, phone, random)
 * - Chave PIX
 * - Nome completo do titular
 * - CPF ou CNPJ do titular (obrigatório quando a chave não é CPF/CNPJ, ou validado em consistência quando informado)
 */
export function validatePartnerPixRegistration(input: {
  pixKeyType: PartnerPixKeyType;
  pixKey: string;
  holderName: string;
  holderDocument?: string | null;
}):
  | {
      ok: true;
      pixKeyType: PartnerPixKeyType;
      normalizedKey: string;
      normalizedHolderName: string;
      normalizedHolderDocument: string;
    }
  | { ok: false; error: string } {
  const keyResult = validatePartnerPixKey(input.pixKeyType, input.pixKey);
  if (!keyResult.ok) {
    return keyResult;
  }

  const cleanHolderName = String(input.holderName || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleanHolderName.length < 3 || cleanHolderName.length > 120) {
    return {
      ok: false,
      error: 'Informe o nome completo do titular da conta PIX (entre 3 e 120 caracteres).',
    };
  }
  const nameWords = cleanHolderName.split(' ').filter((w) => w.length >= 2);
  if (nameWords.length < 2) {
    return {
      ok: false,
      error: 'Informe nome e sobrenome (ou razão social completa) do titular.',
    };
  }

  const rawDoc = String(input.holderDocument || '').replace(/\D/g, '');
  let normalizedHolderDocument = '';

  if (input.pixKeyType === 'cpf') {
    if (rawDoc) {
      const docCheck = validateBrazilianTaxDocument(rawDoc);
      if (!docCheck.ok) return docCheck;
      if (docCheck.type !== 'cpf' || docCheck.normalizedDigits !== keyResult.normalizedKey) {
        return {
          ok: false,
          error: 'O CPF do titular informado não coincide com a chave PIX CPF.',
        };
      }
      normalizedHolderDocument = docCheck.normalizedDigits;
    } else {
      normalizedHolderDocument = keyResult.normalizedKey;
    }
  } else if (input.pixKeyType === 'cnpj') {
    if (rawDoc) {
      const docCheck = validateBrazilianTaxDocument(rawDoc);
      if (!docCheck.ok) return docCheck;
      if (docCheck.type !== 'cnpj' || docCheck.normalizedDigits !== keyResult.normalizedKey) {
        return {
          ok: false,
          error: 'O CNPJ do titular informado não coincide com a chave PIX CNPJ.',
        };
      }
      normalizedHolderDocument = docCheck.normalizedDigits;
    } else {
      normalizedHolderDocument = keyResult.normalizedKey;
    }
  } else {
    // email, phone, or random MUST provide valid holder CPF or CNPJ
    const docCheck = validateBrazilianTaxDocument(rawDoc);
    if (!docCheck.ok) {
      return {
        ok: false,
        error: 'Para chaves de e-mail, telefone ou aleatória, informe um CPF ou CNPJ válido do titular.',
      };
    }
    normalizedHolderDocument = docCheck.normalizedDigits;
  }

  return {
    ok: true,
    pixKeyType: input.pixKeyType,
    normalizedKey: keyResult.normalizedKey,
    normalizedHolderName: cleanHolderName,
    normalizedHolderDocument,
  };
}

/**
 * Masks CPF (11 digits) or CNPJ (14 digits) for UI display.
 */
export function maskTaxDocument(rawDoc: string | null | undefined): string {
  const digits = String(rawDoc || '').replace(/\D/g, '');
  if (digits.length === 11) {
    return `***.${digits.slice(3, 6)}.${digits.slice(6, 9)}-**`;
  }
  if (digits.length === 14) {
    return `**.***.${digits.slice(5, 8)}/${digits.slice(8, 12)}-**`;
  }
  return '—';
}

/**
 * Masks a PIX key for privacy in frontend tables and confirmation cards.
 */
export function maskPartnerPixKey(
  keyType: PartnerPixKeyType | null | undefined,
  rawKey: string | null | undefined,
): string {
  const value = String(rawKey || '').trim();
  if (!value || !keyType) return '—';

  if (keyType === 'cpf') {
    const digits = value.replace(/\D/g, '');
    if (digits.length === 11) {
      return `***.${digits.slice(3, 6)}.${digits.slice(6, 9)}-**`;
    }
    return '***.***.***-**';
  }

  if (keyType === 'cnpj') {
    const digits = value.replace(/\D/g, '');
    if (digits.length === 14) {
      return `**.***.${digits.slice(5, 8)}/${digits.slice(8, 12)}-**`;
    }
    return '**.***.***/****-**';
  }

  if (keyType === 'email') {
    return maskEmailForPartnerView(value);
  }

  if (keyType === 'phone') {
    const digits = value.replace(/\D/g, '');
    const national = digits.startsWith('55') && digits.length >= 12 ? digits.slice(2) : digits;
    if (national.length === 11) {
      return `+55 (${national.slice(0, 2)}) ${national[2]}****-${national.slice(7, 11)}`;
    }
    if (national.length === 10) {
      return `+55 (${national.slice(0, 2)}) ****-${national.slice(6, 10)}`;
    }
    return '+55 (**) *****-****';
  }

  if (keyType === 'random') {
    if (value.length >= 12) {
      return `${value.slice(0, 4)}****-****-****-****-****${value.slice(-4)}`;
    }
    return '****-****-****';
  }

  return '****';
}

/**
 * Masks secret access tokens for backend-only admin config views.
 */
export function maskSecretTokenPreview(token: string | null | undefined): string | null {
  const clean = String(token || '').trim();
  if (!clean) return null;
  if (clean.length <= 8) return '••••••••';
  const prefix = clean.startsWith('APP_USR-') || clean.startsWith('TEST-')
    ? clean.slice(0, clean.indexOf('-') + 1)
    : clean.slice(0, 4);
  const suffix = clean.slice(-4);
  return `${prefix}••••••••${suffix}`;
}

/**
 * Exact Mercado Pago Payouts PIX key type enum mapping:
 * random -> PIX_CODE (per official docs: CPF | CNPJ | EMAIL | PHONE | PIX_CODE)
 */
export function mapPartnerPixTypeToMercadoPago(keyType: PartnerPixKeyType): MercadoPagoPixKeyType {
  switch (keyType) {
    case 'cpf':
      return 'CPF';
    case 'cnpj':
      return 'CNPJ';
    case 'email':
      return 'EMAIL';
    case 'phone':
      return 'PHONE';
    case 'random':
      return 'PIX_CODE';
  }
}

/**
 * Official Mercado Pago Payouts rule:
 * external_reference max 50 chars, ONLY alphanumeric, hyphens and underscores [A-Za-z0-9_-].
 */
export function sanitizeMercadoPagoReference(raw: string): string {
  const clean = String(raw || '')
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 50);
  return clean || `ref_${Date.now()}`;
}

/**
 * Official Mercado Pago Payouts rule:
 * description must contain ONLY letters, numbers, hyphens, underscores and spaces (NO punctuation).
 */
export function sanitizeMercadoPagoDescription(raw: string): string {
  const clean = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9_ -]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
  return clean || 'Saque comissao parceiro Level Up Live';
}

export const PLATFORM_TIMEZONE = 'America/Sao_Paulo';

/**
 * Returns the civil date key in the official platform timezone (America/Sao_Paulo) for daily withdrawal limits.
 */
export function getBrazilCivilDateKey(nowMs: number = Date.now()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: PLATFORM_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date(nowMs));
    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    if (year && month && day) {
      return `${year}-${month}-${day}`;
    }
  } catch {
    // Fallback below if Intl timeZone data is unavailable
  }
  const brtOffsetMs = -3 * 60 * 60 * 1000;
  const brtDate = new Date(nowMs + brtOffsetMs);
  const year = brtDate.getUTCFullYear();
  const month = String(brtDate.getUTCMonth() + 1).padStart(2, '0');
  const day = String(brtDate.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Validates withdrawal eligibility according to mandatory financial rules:
 * 1. Minimum R$ 1,00 (100 integer cents)
 * 2. No maximum limit
 * 3. Maximum 1 non-rejected withdrawal per partner per civil day (America/Sao_Paulo)
 * 4. Available balance only (pendingCents is never withdrawable)
 * 5. Resulting balance can never be negative
 * 6. PIX only + registered PIX key + active partner
 */
export function validateWithdrawalEligibility(input: {
  partnerStatus: PartnerStatus;
  amountCents: number;
  availableCents: number;
  hasWithdrawalToday: boolean;
  hasRegisteredPixKey?: boolean;
  pendingCents?: number;
}): { ok: true } | { ok: false; error: string } {
  if (input.partnerStatus !== 'active') {
    return { ok: false, error: 'Sua conta de parceiro não está ativa no momento.' };
  }
  if (input.hasRegisteredPixKey === false) {
    return {
      ok: false,
      error: 'Cadastre uma chave PIX válida e os dados do titular antes de solicitar um saque.',
    };
  }
  if (!Number.isInteger(input.amountCents) || input.amountCents < MIN_PARTNER_WITHDRAWAL_CENTS) {
    return { ok: false, error: 'O valor mínimo para saque via PIX é de R$ 1,00.' };
  }
  if (input.hasWithdrawalToday) {
    return {
      ok: false,
      error: 'É permitido apenas 1 saque por dia (horário oficial de Brasília). Tente novamente amanhã.',
    };
  }
  if (
    !Number.isInteger(input.availableCents) ||
    input.availableCents <= 0 ||
    input.amountCents > input.availableCents ||
    input.availableCents - input.amountCents < 0
  ) {
    const hasPendingOnly = (input.pendingCents ?? 0) > 0 && input.amountCents <= (input.availableCents + (input.pendingCents ?? 0));
    return {
      ok: false,
      error: hasPendingOnly
        ? 'Saldo disponível insuficiente para este valor de saque (saldo pendente não pode ser sacado).'
        : 'Saldo disponível insuficiente para este valor de saque.',
    };
  }
  return { ok: true };
}

export function computeWithdrawalDailyQuota(input: {
  withdrawals: Array<{
    id: string;
    requestDayBrt: string;
    status: PartnerWithdrawalStatus;
    quotaReleasedAt?: number | null;
    quotaReleasedReason?: string | null;
    processedAt?: number | null;
  }>;
  nowMs?: number;
}) {
  const requestDayBrt = getBrazilCivilDateKey(input.nowMs);
  const todays = input.withdrawals.filter((w) => w.requestDayBrt === requestDayBrt);
  const blocking = todays.find((w) => w.status !== 'rejected') ?? null;
  const releasedToday = todays
    .filter((w) => w.status === 'rejected')
    .sort((a, b) => (b.quotaReleasedAt ?? b.processedAt ?? 0) - (a.quotaReleasedAt ?? a.processedAt ?? 0));
  const latestReleased = releasedToday[0] ?? null;

  return {
    platformTimezone: PLATFORM_TIMEZONE,
    requestDayBrt,
    dailyLimit: 1,
    usedToday: Boolean(blocking),
    remainingToday: blocking ? 0 : 1,
    blockingWithdrawalId: blocking?.id ?? null,
    blockingWithdrawalStatus: blocking?.status ?? null,
    releasedRejectedCountToday: releasedToday.length,
    lastQuotaReleasedAt: latestReleased
      ? latestReleased.quotaReleasedAt ?? latestReleased.processedAt ?? null
      : null,
    lastQuotaReleasedReason: latestReleased?.quotaReleasedReason ?? null,
  };
}

export function computeWithdrawalConfirmationPreview(input: {
  partnerStatus: PartnerStatus;
  amountCents: number;
  availableCents: number;
  pendingCents: number;
  reservedCents: number;
  pixKeyType: PartnerPixKeyType | null;
  pixKeyMasked: string | null;
  holderName: string | null;
  holderDocumentMasked: string | null;
  withdrawals: Array<{
    id: string;
    requestDayBrt: string;
    status: PartnerWithdrawalStatus;
    quotaReleasedAt?: number | null;
    quotaReleasedReason?: string | null;
    processedAt?: number | null;
  }>;
  idempotencyKey: string;
  nowMs?: number;
}) {
  const dailyQuota = computeWithdrawalDailyQuota({
    withdrawals: input.withdrawals,
    nowMs: input.nowMs,
  });
  const hasRegisteredPixKey = Boolean(
    input.pixKeyType && input.pixKeyMasked && input.holderName,
  );
  const check = validateWithdrawalEligibility({
    partnerStatus: input.partnerStatus,
    amountCents: input.amountCents,
    availableCents: input.availableCents,
    pendingCents: input.pendingCents,
    hasWithdrawalToday: dailyQuota.usedToday,
    hasRegisteredPixKey,
  });
  if (!check.ok) {
    return check;
  }

  return {
    ok: true as const,
    preview: {
      amountCents: input.amountCents,
      amountFormatted: formatCentsBrl(input.amountCents),
      availableBeforeCents: input.availableCents,
      availableAfterCents: input.availableCents - input.amountCents,
      pendingCents: input.pendingCents,
      reservedBeforeCents: input.reservedCents,
      reservedAfterCents: input.reservedCents + input.amountCents,
      pixKeyType: input.pixKeyType!,
      pixKeyMasked: input.pixKeyMasked!,
      holderName: input.holderName!,
      holderDocumentMasked: input.holderDocumentMasked,
      requestDayBrt: dailyQuota.requestDayBrt,
      platformTimezone: PLATFORM_TIMEZONE,
      dailyQuota,
      idempotencyKey: input.idempotencyKey,
    },
  };
}

export function getPartnerPixKeyTypeLabelPtBr(keyType: PartnerPixKeyType | null | undefined): string {
  switch (keyType) {
    case 'cpf':
      return 'CPF';
    case 'cnpj':
      return 'CNPJ';
    case 'email':
      return 'E-mail';
    case 'phone':
      return 'Telefone';
    case 'random':
      return 'Chave Aleatória';
    default:
      return 'Não cadastrada';
  }
}

export function getPartnerStatusLabelPtBr(status: PartnerStatus): string {
  return status === 'active' ? 'Parceiro Ativo' : 'Parceiro Inativo';
}

export function getPartnerWithdrawalStatusLabelPtBr(status: PartnerWithdrawalStatus): string {
  switch (status) {
    case 'pending':
      return 'Pendente';
    case 'approved':
      return 'Aprovado';
    case 'processing':
      return 'Processando PIX';
    case 'paid':
      return 'Pago';
    case 'rejected':
      return 'Recusado';
    default:
      return status;
  }
}

export function getMercadoPagoConnectionStatusLabelPtBr(
  status: MercadoPagoPayoutConnectionStatus,
): string {
  switch (status) {
    case 'connected_sandbox':
      return 'Homologação Conectada (Payouts Liberado)';
    case 'connected_production':
      return 'Produção Conectada (Payouts Liberado)';
    case 'payouts_forbidden':
      return 'Conta Sem Acesso à API Payouts (403)';
    case 'invalid_credentials':
      return 'Token Inválido ou Expirado (401)';
    case 'testing':
      return 'Em Homologação';
    case 'error':
      return 'Falha de Conexão';
    case 'not_configured':
    default:
      return 'Não Configurado';
  }
}

export function getPartnerCommissionStatusLabelPtBr(status: PartnerCommissionStatus): string {
  switch (status) {
    case 'pending':
      return 'Pendente';
    case 'credited':
      return 'Confirmada';
    case 'reversed':
      return 'Estornada';
    case 'cancelled':
      return 'Cancelada';
    case 'rejected':
      return 'Recusada';
    default:
      return status;
  }
}

export function getPartnerLedgerEntryLabelPtBr(type: PartnerWalletLedgerEntryType): string {
  switch (type) {
    case 'wallet_created':
      return 'Carteira criada';
    case 'commission_pending':
      return 'Comissão pendente';
    case 'commission_earned':
      return 'Comissão confirmada';
    case 'commission_pending_released':
      return 'Comissão pendente liberada';
    case 'commission_reversal':
      return 'Ajuste / Estorno de comissão';
    case 'withdrawal_reserved':
      return 'Reserva para saque PIX';
    case 'withdrawal_paid':
      return 'Saque PIX pago';
    case 'withdrawal_refunded':
      return 'Estorno de saque recusado';
    default:
      return type;
  }
}

export function getPartnerAuditActionLabelPtBr(action: PartnerAdminAuditAction): string {
  switch (action) {
    case 'partner_activated':
      return 'Parceiro ativado';
    case 'partner_reactivated':
      return 'Parceiro reativado';
    case 'partner_deactivated':
      return 'Condição de parceiro removida';
    case 'wallet_created':
      return 'Carteira criada';
    case 'referral_code_updated':
      return 'Código exclusivo atualizado';
    case 'commission_rate_updated':
      return 'Percentual de comissão atualizado';
    case 'global_commission_rate_updated':
      return 'Percentual padrão atualizado';
    case 'pix_key_updated':
      return 'Chave PIX atualizada';
    case 'withdrawal_requested':
      return 'Saque PIX solicitado';
    case 'withdrawal_approved':
      return 'Saque aprovado';
    case 'withdrawal_paid':
      return 'Saque PIX pago';
    case 'withdrawal_rejected':
      return 'Saque recusado / estornado';
    case 'payout_config_updated':
      return 'Configuração Mercado Pago Payouts';
    case 'payout_dispatched':
      return 'Transferência Payouts enviada';
    case 'payout_synced':
      return 'Status Payouts sincronizado';
    default:
      return action;
  }
}
