import type {
  CreditPaymentOrder,
  PaymentMethodType,
  PaymentOrderStatus,
  UserCreditWallet,
} from '../types/account.ts';

export const BASE_HOURLY_RATE_CENTS = 99; // R$ 0,99/hora (plano referência de 1 hora)
export const BASE_HOURLY_RATE_BRL = 0.99;

export const PROGRESSIVE_DISCOUNT_BY_HOURS = {
  1: 0,
  3: 5,
  6: 10,
  12: 15,
  24: 20,
  48: 25,
} as const;

export interface CreditPackage {
  id: string;
  name: string;
  hours: number;
  durationSeconds: number;
  credits: number;
  bonusCredits: number;
  originalPriceCents: number;
  originalPriceBrl: number;
  priceCents: number;
  priceBrl: number;
  hourlyRateCents: number;
  hourlyRateBrl: number;
  discountPercent: number;
  discountLabel: string;
  subtitle: string;
  badge?: string;
  featured?: boolean;
}

export function toPriceCents(amountBrl: number): number {
  if (!Number.isFinite(amountBrl) || amountBrl < 0) return 0;
  return Math.round(amountBrl * 100);
}

export function centsToBrl(cents: number): number {
  if (!Number.isFinite(cents) || cents <= 0) return 0;
  return Math.round(cents) / 100;
}

export function calculateProgressivePackagePriceCents(
  hours: number,
  discountPercent: number,
  baseHourlyRateCents: number = BASE_HOURLY_RATE_CENTS,
): { originalPriceCents: number; finalPriceCents: number } {
  const safeHours = Number.isFinite(hours) && hours > 0 ? Math.floor(hours) : 1;
  const safeBase =
    Number.isFinite(baseHourlyRateCents) && baseHourlyRateCents > 0
      ? Math.round(baseHourlyRateCents)
      : BASE_HOURLY_RATE_CENTS;
  const safeDiscount =
    Number.isFinite(discountPercent) && discountPercent > 0
      ? Math.min(99, Math.max(0, discountPercent))
      : 0;
  const originalPriceCents = safeBase * safeHours;
  const finalPriceCents = Math.round((originalPriceCents * (100 - safeDiscount)) / 100);
  return { originalPriceCents, finalPriceCents };
}

export function calculateHourlyRateCents(priceCents: number, hours: number): number {
  if (!Number.isFinite(priceCents) || !Number.isFinite(hours) || hours <= 0) return 0;
  return Math.round(priceCents / hours);
}

export interface CreditPackageOverride {
  id?: string;
  priceCents?: number;
  priceBrl?: number;
  subtitle?: string;
  badge?: string;
}

export function calculateDiscountPercent(
  priceCents: number,
  hours: number,
  baseHourlyRateCents: number = BASE_HOURLY_RATE_CENTS,
): number {
  if (!Number.isFinite(priceCents) || !Number.isFinite(hours) || hours <= 0) return 0;
  const effectiveBase =
    Number.isFinite(baseHourlyRateCents) && baseHourlyRateCents > 0
      ? baseHourlyRateCents
      : BASE_HOURLY_RATE_CENTS;
  const referenceCents = effectiveBase * hours;
  if (referenceCents <= 0 || priceCents >= referenceCents) return 0;
  const rawPct = (1 - priceCents / referenceCents) * 100;
  const roundedInt = Math.round(rawPct);
  if (Math.abs(rawPct - roundedInt) <= 0.25) {
    return roundedInt;
  }
  return Math.round(rawPct * 10) / 10;
}

export function formatDiscountLabelPtBr(discountPercent: number): string {
  if (!Number.isFinite(discountPercent) || discountPercent <= 0) {
    return '0%';
  }
  const formatted = Number.isInteger(discountPercent)
    ? String(discountPercent)
    : discountPercent.toFixed(1).replace('.', ',');
  return `${formatted}%`;
}

function defineDurationPlan(
  config: {
    id: string;
    hours: number;
    discountPercent?: number;
    priceCents?: number;
    subtitle: string;
    badge?: string;
    featured?: boolean;
  },
  baseHourlyRateCents: number = BASE_HOURLY_RATE_CENTS,
): CreditPackage {
  const effectiveBase =
    Number.isFinite(baseHourlyRateCents) && baseHourlyRateCents > 0
      ? Math.round(baseHourlyRateCents)
      : BASE_HOURLY_RATE_CENTS;
  const computed =
    typeof config.priceCents === 'number'
      ? {
          originalPriceCents: effectiveBase * config.hours,
          finalPriceCents: Math.round(config.priceCents),
        }
      : calculateProgressivePackagePriceCents(
          config.hours,
          config.discountPercent ?? 0,
          effectiveBase,
        );

  const originalPriceCents = Math.max(computed.finalPriceCents, computed.originalPriceCents);
  const priceCents = computed.finalPriceCents;
  const hourlyRateCents = calculateHourlyRateCents(priceCents, config.hours);
  const discountPercent =
    typeof config.priceCents === 'number'
      ? calculateDiscountPercent(priceCents, config.hours, effectiveBase)
      : (config.discountPercent ?? 0);
  const label = config.hours === 1 ? '1 hora' : `${config.hours} horas`;

  return {
    id: config.id,
    name: label,
    hours: config.hours,
    durationSeconds: config.hours * 3600,
    credits: config.hours,
    bonusCredits: 0,
    originalPriceCents,
    originalPriceBrl: centsToBrl(originalPriceCents),
    priceCents,
    priceBrl: centsToBrl(priceCents),
    hourlyRateCents,
    hourlyRateBrl: centsToBrl(hourlyRateCents),
    discountPercent,
    discountLabel: formatDiscountLabelPtBr(discountPercent),
    subtitle: config.subtitle,
    ...(config.badge ? { badge: config.badge } : {}),
    ...(config.featured ? { featured: true } : {}),
  };
}

export const DEFAULT_CREDIT_PACKAGES: readonly CreditPackage[] = [
  defineDurationPlan({
    id: 'plan_1h',
    hours: 1,
    discountPercent: PROGRESSIVE_DISCOUNT_BY_HOURS[1],
    subtitle: '1 hora de transmissão ao vivo com preço base (sem desconto).',
  }),
  defineDurationPlan({
    id: 'plan_3h',
    hours: 3,
    discountPercent: PROGRESSIVE_DISCOUNT_BY_HOURS[3],
    subtitle: '3 horas de live com 5% de desconto progressivo (R$ 0,94/h).',
  }),
  defineDurationPlan({
    id: 'plan_6h',
    hours: 6,
    discountPercent: PROGRESSIVE_DISCOUNT_BY_HOURS[6],
    subtitle: '6 horas de live com 10% de desconto progressivo (R$ 0,89/h).',
  }),
  defineDurationPlan({
    id: 'plan_12h',
    hours: 12,
    discountPercent: PROGRESSIVE_DISCOUNT_BY_HOURS[12],
    subtitle: '12 horas acumuláveis com 15% de desconto progressivo (R$ 0,84/h).',
  }),
  defineDurationPlan({
    id: 'plan_24h',
    hours: 24,
    discountPercent: PROGRESSIVE_DISCOUNT_BY_HOURS[24],
    subtitle: '24 horas acumuláveis com 20% de desconto progressivo (R$ 0,79/h).',
  }),
  defineDurationPlan({
    id: 'plan_48h',
    hours: 48,
    discountPercent: PROGRESSIVE_DISCOUNT_BY_HOURS[48],
    subtitle: '48 horas com 25% de desconto progressivo e maior economia (R$ 0,74/h).',
    badge: 'Maior Economia',
    featured: true,
  }),
] as const;

export const CREDIT_PACKAGES: CreditPackage[] = DEFAULT_CREDIT_PACKAGES.map((pkg) => ({ ...pkg }));

export const LIVE_DURATION_PLANS = CREDIT_PACKAGES;

export function sanitizeCreditPackageOverrides(
  raw: unknown,
): Record<string, CreditPackageOverride> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const allowedIds = new Set(DEFAULT_CREDIT_PACKAGES.map((p) => p.id));
  const out: Record<string, CreditPackageOverride> = {};

  for (const [rawKey, rawVal] of Object.entries(raw as Record<string, unknown>)) {
    if (!rawVal || typeof rawVal !== 'object') continue;
    const obj = rawVal as Record<string, unknown>;
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : rawKey.trim();
    if (!allowedIds.has(id)) continue;

    const rawCents =
      typeof obj.priceCents === 'number' && Number.isFinite(obj.priceCents)
        ? obj.priceCents
        : typeof obj.priceBrl === 'number' && Number.isFinite(obj.priceBrl)
          ? toPriceCents(obj.priceBrl)
          : NaN;
    if (!Number.isFinite(rawCents) || rawCents < 50 || rawCents > 10_000_000) continue;
    const priceCents = Math.round(rawCents);

    const subtitle =
      typeof obj.subtitle === 'string' && obj.subtitle.trim()
        ? obj.subtitle.trim().slice(0, 180)
        : undefined;
    const badge =
      typeof obj.badge === 'string' ? obj.badge.trim().slice(0, 40) : undefined;

    out[id] = {
      id,
      priceCents,
      priceBrl: centsToBrl(priceCents),
      ...(subtitle !== undefined ? { subtitle } : {}),
      ...(badge !== undefined ? { badge } : {}),
    };
  }
  return out;
}

export function buildCreditPackagesWithOverrides(
  overrides?: unknown,
): CreditPackage[] {
  const safeOverrides = overrides ? sanitizeCreditPackageOverrides(overrides) : {};
  const plan1hOverride = safeOverrides['plan_1h'];
  const base1hCents = plan1hOverride?.priceCents ?? BASE_HOURLY_RATE_CENTS;

  return DEFAULT_CREDIT_PACKAGES.map((basePkg) => {
    const ov = safeOverrides[basePkg.id];
    if (!ov || typeof ov.priceCents !== 'number') {
      return defineDurationPlan(
        {
          id: basePkg.id,
          hours: basePkg.hours,
          discountPercent: basePkg.discountPercent,
          subtitle: basePkg.subtitle,
          badge: basePkg.badge,
          featured: basePkg.featured,
        },
        base1hCents,
      );
    }
    const nextPriceCents = ov.priceCents;
    const hourlyBrl = centsToBrl(calculateHourlyRateCents(nextPriceCents, basePkg.hours))
      .toFixed(2)
      .replace('.', ',');
    const discPct = calculateDiscountPercent(nextPriceCents, basePkg.hours, base1hCents);
    const discLabel = formatDiscountLabelPtBr(discPct);
    const autoSubtitle =
      basePkg.hours === 1
        ? '1 hora de transmissão ao vivo com preço base.'
        : `${basePkg.hours} horas de live${discPct > 0 ? ` com ${discLabel} de desconto progressivo` : ''} (R$ ${hourlyBrl}/h).`;

    return defineDurationPlan(
      {
        id: basePkg.id,
        hours: basePkg.hours,
        priceCents: nextPriceCents,
        subtitle: ov.subtitle || autoSubtitle,
        badge: ov.badge !== undefined ? (ov.badge || undefined) : basePkg.badge,
        featured: basePkg.featured,
      },
      base1hCents,
    );
  });
}

export function setRuntimeCreditPackages(
  overrides?: unknown,
): CreditPackage[] {
  const updated = buildCreditPackagesWithOverrides(overrides);
  CREDIT_PACKAGES.splice(0, CREDIT_PACKAGES.length, ...updated);
  return CREDIT_PACKAGES;
}

export function getRuntimeCreditPackages(): CreditPackage[] {
  return CREDIT_PACKAGES.map((pkg) => ({ ...pkg }));
}

const MAX_STORED_ORDERS = 50;

export function createDefaultCreditWallet(): UserCreditWallet {
  return {
    balance: 0,
    totalPurchasedCredits: 0,
    totalSpentBrl: 0,
    orders: [],
  };
}

export function sanitizeCreditWallet(raw: unknown): UserCreditWallet {
  const base = createDefaultCreditWallet();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Partial<UserCreditWallet>;

  const rawOrders = Array.isArray(obj.orders) ? obj.orders : [];
  const orders: CreditPaymentOrder[] = [];
  for (const item of rawOrders.slice(0, MAX_STORED_ORDERS)) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Partial<CreditPaymentOrder>;
    if (typeof o.id !== 'string' || !o.id.trim()) continue;
    const matchedPkg = typeof o.packageId === 'string' ? getCreditPackageById(o.packageId) : null;
    const hours =
      typeof o.hours === 'number' && Number.isFinite(o.hours) && o.hours > 0
        ? Math.floor(o.hours)
        : matchedPkg?.hours ?? Math.max(0, Math.floor(Number(o.credits) || 0));
    const amountBrl = Math.max(0, Math.round((Number(o.amountBrl) || 0) * 100) / 100);
    const priceCents =
      typeof o.priceCents === 'number' && Number.isFinite(o.priceCents) && o.priceCents > 0
        ? Math.round(o.priceCents)
        : toPriceCents(amountBrl);

    orders.push({
      id: o.id.trim().slice(0, 80),
      ...(typeof o.mpPaymentId === 'string' && o.mpPaymentId.trim()
        ? { mpPaymentId: o.mpPaymentId.trim().slice(0, 40) }
        : {}),
      ...(typeof o.mpPreferenceId === 'string' && o.mpPreferenceId.trim()
        ? { mpPreferenceId: o.mpPreferenceId.trim().slice(0, 80) }
        : {}),
      packageId: typeof o.packageId === 'string' ? o.packageId.slice(0, 40) : 'plan_1h',
      packageName: typeof o.packageName === 'string' ? o.packageName.slice(0, 80) : 'Plano de Horas',
      hours,
      durationSeconds:
        typeof o.durationSeconds === 'number' && Number.isFinite(o.durationSeconds) && o.durationSeconds > 0
          ? Math.floor(o.durationSeconds)
          : hours * 3600,
      credits: Math.max(0, Math.floor(Number(o.credits) || hours)),
      priceCents,
      amountBrl,
      method: o.method === 'credit_card' ? 'credit_card' : 'pix',
      ...(typeof o.paymentMethodId === 'string' && o.paymentMethodId.trim()
        ? { paymentMethodId: o.paymentMethodId.trim().slice(0, 40) }
        : {}),
      ...(typeof o.cardLastFour === 'string' && /^\d{4}$/.test(o.cardLastFour.trim())
        ? { cardLastFour: o.cardLastFour.trim() }
        : {}),
      ...(typeof o.installments === 'number' &&
      Number.isInteger(o.installments) &&
      o.installments >= 1 &&
      o.installments <= 24
        ? { installments: o.installments }
        : {}),
      ...(typeof o.statusDetail === 'string' && o.statusDetail.trim()
        ? { statusDetail: o.statusDetail.trim().slice(0, 80) }
        : {}),
      status: normalizeMercadoPagoStatus(typeof o.status === 'string' ? o.status : 'pending'),
      createdAt: Number(o.createdAt) || Date.now(),
      updatedAt: Number(o.updatedAt) || Date.now(),
      creditedAt: typeof o.creditedAt === 'number' && Number.isFinite(o.creditedAt) ? o.creditedAt : null,
      ...(typeof o.qrCode === 'string' && o.qrCode.length <= 2000 ? { qrCode: o.qrCode } : {}),
      ...(typeof o.qrCodeBase64 === 'string' && o.qrCodeBase64.length <= 120_000
        ? { qrCodeBase64: o.qrCodeBase64 }
        : {}),
      ...(typeof o.checkoutUrl === 'string' && isSafeMercadoPagoCheckoutUrl(o.checkoutUrl)
        ? { checkoutUrl: o.checkoutUrl }
        : {}),
      expiresAt: typeof o.expiresAt === 'string' ? o.expiresAt.slice(0, 64) : null,
    });
  }

  return {
    balance: Math.max(0, Math.floor(Number(obj.balance) || 0)),
    totalPurchasedCredits: Math.max(0, Math.floor(Number(obj.totalPurchasedCredits) || 0)),
    totalSpentBrl: Math.max(0, Math.round((Number(obj.totalSpentBrl) || 0) * 100) / 100),
    orders,
  };
}

export function getCreditPackageById(packageId: string): CreditPackage | null {
  const clean = String(packageId || '').trim();
  return CREDIT_PACKAGES.find((pkg) => pkg.id === clean) ?? null;
}

/**
 * Authoritative integer-cent validation verifying that the paid amount reported by
 * Mercado Pago matches (or covers) the exact expected plan price without rounding drift.
 */
export function validatePaidAmountForPackage(pkg: CreditPackage, paidAmountBrl: number): boolean {
  if (!Number.isFinite(paidAmountBrl) || paidAmountBrl <= 0) return false;
  const paidCents = toPriceCents(paidAmountBrl);
  return paidCents >= pkg.priceCents;
}

const BASE62_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

function hex32ToBase62(hex32: string): string {
  let num = BigInt(`0x${hex32}`);
  let out = '';
  for (let i = 0; i < 22; i += 1) {
    const rem = Number(num % 62n);
    out = BASE62_ALPHABET[rem] + out;
    num /= 62n;
  }
  return out;
}

function base62ToUuid(encoded: string): string | null {
  if (!/^[0-9A-Za-z]{22}$/.test(encoded)) return null;
  let num = 0n;
  for (let i = 0; i < encoded.length; i += 1) {
    const idx = BASE62_ALPHABET.indexOf(encoded[i]);
    if (idx < 0) return null;
    num = num * 62n + BigInt(idx);
  }
  if (num >= 1n << 128n) return null;
  const hex = num.toString(16).padStart(32, '0');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function encodeCompactUserId(userId: string): string {
  const uuidMatch = /^(usr_tt_|usr_)([0-9a-f]{8})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{12})$/.exec(
    userId,
  );
  if (uuidMatch) {
    const prefix = uuidMatch[1] === 'usr_tt_' ? 't' : 'u';
    const hex32 = `${uuidMatch[2]}${uuidMatch[3]}${uuidMatch[4]}${uuidMatch[5]}${uuidMatch[6]}`;
    return `${prefix}${hex32ToBase62(hex32)}`;
  }
  const clean = String(userId)
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .replace(/_{2,}/g, '_')
    .slice(0, 26);
  return `r${clean}`;
}

function decodeCompactUserId(encoded: string): string | null {
  if (!encoded || encoded.length < 2) return null;
  const tag = encoded[0];
  const body = encoded.slice(1);
  if (tag === 'u' || tag === 't') {
    const uuid = base62ToUuid(body);
    if (!uuid) return null;
    return `${tag === 't' ? 'usr_tt_' : 'usr_'}${uuid}`;
  }
  if (tag === 'r') return body;
  return null;
}

function encodeCompactPackageId(packageId: string): string {
  const planMatch = /^plan_(\d{1,3}h)$/.exec(packageId);
  if (planMatch) return planMatch[1];
  const clean = String(packageId)
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .replace(/_{2,}/g, '_')
    .slice(0, 12);
  return `r${clean}`;
}

function decodeCompactPackageId(encoded: string): string | null {
  if (!encoded) return null;
  if (/^\d{1,3}h$/.test(encoded)) return `plan_${encoded}`;
  if (encoded.startsWith('r') && encoded.length > 1) return encoded.slice(1);
  return null;
}

export function buildExternalReference(userId: string, packageId: string, orderId: string): string {
  const safeUser = String(userId).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  const safePkg = String(packageId).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
  const safeOrder = String(orderId).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return `lvlup:${safeUser}:${safePkg}:${safeOrder}`;
}

export function buildOrdersExternalReference(
  userId: string,
  packageId: string,
  orderId: string,
): string {
  const cUser = encodeCompactUserId(userId);
  const cPkg = encodeCompactPackageId(packageId);
  const cOrder = String(orderId)
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .replace(/_{2,}/g, '_')
    .slice(0, 30);
  return `lu__${cUser}__${cPkg}__${cOrder}`;
}

export function parseExternalReference(
  ref: string,
): { userId: string; packageId: string; orderId: string } | null {
  if (typeof ref !== 'string') return null;
  const trimmed = ref.trim();
  if (trimmed.startsWith('lvlup:')) {
    const parts = trimmed.split(':');
    if (parts.length !== 4) return null;
    const [, userId, packageId, orderId] = parts;
    if (!userId || !packageId || !orderId) return null;
    return { userId, packageId, orderId };
  }
  if (trimmed.startsWith('lu__')) {
    const parts = trimmed.split('__');
    if (parts.length !== 4) return null;
    const userId = decodeCompactUserId(parts[1]);
    const packageId = decodeCompactPackageId(parts[2]);
    const orderId = parts[3];
    if (!userId || !packageId || !orderId) return null;
    return { userId, packageId, orderId };
  }
  if (trimmed.startsWith('lvlup__')) {
    const parts = trimmed.split('__');
    if (parts.length !== 4) return null;
    const [, userId, packageId, orderId] = parts;
    if (!userId || !packageId || !orderId) return null;
    return { userId, packageId, orderId };
  }
  return null;
}

export function normalizeMercadoPagoStatus(rawStatus: string): PaymentOrderStatus {
  const normalized = String(rawStatus || '').trim().toLowerCase();
  if (normalized === 'approved' || normalized === 'accredited' || normalized === 'processed') {
    return 'approved';
  }
  if (normalized === 'rejected' || normalized === 'failed') return 'rejected';
  if (normalized === 'cancelled' || normalized === 'canceled') return 'cancelled';
  if (normalized === 'expired') return 'expired';
  if (normalized === 'refunded' || normalized === 'charged_back') return 'refunded';
  return 'pending';
}

const ALLOWED_MERCADOPAGO_DOMAINS = [
  'mercadopago.com',
  'mercadopago.com.br',
  'mercadolivre.com.br',
  'mercadolibre.com',
];

export function isSafeMercadoPagoCheckoutUrl(rawUrl: string): boolean {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_MERCADOPAGO_DOMAINS.some(
      (domain) => host === domain || host.endsWith(`.${domain}`),
    );
  } catch {
    return false;
  }
}

export function isValidMercadoPagoPaymentId(rawId: unknown): rawId is string {
  if (typeof rawId !== 'string') return false;
  const trimmed = rawId.trim();
  return /^\d{1,30}$/.test(trimmed) || /^(ORDTST|ORD|PAY)[A-Z0-9]{10,40}$/.test(trimmed);
}

/**
 * Idempotently records or updates a payment order on a user's wallet.
 * Plan hours/credits are added strictly ONCE when transitioning to 'approved' and creditedAt is null.
 */
export function applyPaymentUpdateToWallet(
  currentWallet: UserCreditWallet | undefined,
  incoming: CreditPaymentOrder,
  nowMs = Date.now(),
): { wallet: UserCreditWallet; order: CreditPaymentOrder; newlyCredited: boolean } {
  const wallet = sanitizeCreditWallet(currentWallet);
  const existingIndex = wallet.orders.findIndex(
    (o) =>
      o.id === incoming.id ||
      (Boolean(incoming.mpPaymentId) && o.mpPaymentId === incoming.mpPaymentId),
  );
  const existing = existingIndex >= 0 ? wallet.orders[existingIndex] : null;

  const alreadyCredited = Boolean(existing?.creditedAt);
  const shouldCreditNow = incoming.status === 'approved' && !alreadyCredited;

  const canonicalPkg = getCreditPackageById(existing?.packageId ?? incoming.packageId);
  const resolvedHours = canonicalPkg?.hours ?? existing?.hours ?? incoming.hours;
  const resolvedDurationSeconds =
    canonicalPkg?.durationSeconds ?? existing?.durationSeconds ?? resolvedHours * 3600;
  const resolvedPriceCents =
    canonicalPkg?.priceCents ?? existing?.priceCents ?? toPriceCents(incoming.amountBrl);
  const resolvedAmountBrl = centsToBrl(resolvedPriceCents);

  const mergedOrder: CreditPaymentOrder = {
    ...(existing ?? {}),
    ...incoming,
    id: existing?.id ?? incoming.id,
    packageId: existing?.packageId ?? incoming.packageId,
    packageName: canonicalPkg?.name ?? existing?.packageName ?? incoming.packageName,
    hours: resolvedHours,
    durationSeconds: resolvedDurationSeconds,
    credits: resolvedHours,
    priceCents: resolvedPriceCents,
    amountBrl: resolvedAmountBrl,
    method: existing?.method ?? incoming.method,
    paymentMethodId: incoming.paymentMethodId ?? existing?.paymentMethodId,
    cardLastFour: incoming.cardLastFour ?? existing?.cardLastFour,
    installments: incoming.installments ?? existing?.installments,
    statusDetail: incoming.statusDetail ?? existing?.statusDetail,
    createdAt: existing?.createdAt ?? incoming.createdAt ?? nowMs,
    updatedAt: nowMs,
    creditedAt: alreadyCredited
      ? existing!.creditedAt
      : shouldCreditNow
        ? nowMs
        : null,
    qrCode: incoming.qrCode ?? existing?.qrCode,
    qrCodeBase64: incoming.qrCodeBase64 ?? existing?.qrCodeBase64,
    checkoutUrl: incoming.checkoutUrl ?? existing?.checkoutUrl,
    mpPaymentId: incoming.mpPaymentId ?? existing?.mpPaymentId,
    mpPreferenceId: incoming.mpPreferenceId ?? existing?.mpPreferenceId,
  };

  const nextOrders = [...wallet.orders];
  if (existingIndex >= 0) {
    nextOrders[existingIndex] = mergedOrder;
  } else {
    nextOrders.unshift(mergedOrder);
  }
  nextOrders.sort((a, b) => b.createdAt - a.createdAt);

  const nextBalance = shouldCreditNow
    ? wallet.balance + mergedOrder.hours
    : wallet.balance;
  const nextTotalPurchased = shouldCreditNow
    ? wallet.totalPurchasedCredits + mergedOrder.hours
    : wallet.totalPurchasedCredits;
  const currentSpentCents = toPriceCents(wallet.totalSpentBrl);
  const nextTotalSpent = shouldCreditNow
    ? centsToBrl(currentSpentCents + mergedOrder.priceCents)
    : wallet.totalSpentBrl;

  return {
    wallet: {
      balance: nextBalance,
      totalPurchasedCredits: nextTotalPurchased,
      totalSpentBrl: nextTotalSpent,
      orders: nextOrders.slice(0, MAX_STORED_ORDERS),
    },
    order: mergedOrder,
    newlyCredited: shouldCreditNow,
  };
}

export function formatCurrencyBrl(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(Number.isFinite(value) ? value : 0);
}

export function getPaymentStatusLabelPtBr(status: PaymentOrderStatus): string {
  switch (status) {
    case 'approved':
      return 'Aprovado';
    case 'pending':
      return 'Aguardando pagamento';
    case 'rejected':
      return 'Recusado';
    case 'cancelled':
      return 'Cancelado';
    case 'expired':
      return 'Expirado';
    case 'refunded':
      return 'Reembolsado';
    default:
      return 'Pendente';
  }
}

export function getPaymentMethodLabelPtBr(method: PaymentMethodType): string {
  return method === 'credit_card' ? 'Cartão de Crédito' : 'PIX';
}
