import type {
  CreditPaymentOrder,
  PaymentOrderStatus,
  UserCreditWallet,
} from '../types/account.ts';

export interface CreditPackage {
  id: string;
  name: string;
  credits: number;
  bonusCredits: number;
  priceBrl: number;
  subtitle: string;
  featured?: boolean;
}

export const CREDIT_PACKAGES: readonly CreditPackage[] = [
  {
    id: 'pack_starter',
    name: 'Pacote Inicial',
    credits: 100,
    bonusCredits: 0,
    priceBrl: 14.9,
    subtitle: 'Ideal para começar e ativar recursos extras nas suas partidas.',
  },
  {
    id: 'pack_streamer',
    name: 'Pacote Streamer',
    credits: 350,
    bonusCredits: 50,
    priceBrl: 39.9,
    subtitle: '300 créditos + 50 de bônus para criadores que fazem lives frequentes.',
    featured: true,
  },
  {
    id: 'pack_arena',
    name: 'Pacote Arena',
    credits: 1000,
    bonusCredits: 200,
    priceBrl: 89.9,
    subtitle: '800 créditos + 200 de bônus com excelente custo por crédito.',
  },
  {
    id: 'pack_pro',
    name: 'Pacote Pro',
    credits: 2500,
    bonusCredits: 600,
    priceBrl: 189.9,
    subtitle: '1.900 créditos + 600 de bônus para maratonas e transmissões diárias.',
  },
] as const;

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
    orders.push({
      id: o.id.trim().slice(0, 80),
      ...(typeof o.mpPaymentId === 'string' && o.mpPaymentId.trim()
        ? { mpPaymentId: o.mpPaymentId.trim().slice(0, 40) }
        : {}),
      ...(typeof o.mpPreferenceId === 'string' && o.mpPreferenceId.trim()
        ? { mpPreferenceId: o.mpPreferenceId.trim().slice(0, 80) }
        : {}),
      packageId: typeof o.packageId === 'string' ? o.packageId.slice(0, 40) : 'pack_starter',
      packageName: typeof o.packageName === 'string' ? o.packageName.slice(0, 80) : 'Pacote de Créditos',
      credits: Math.max(0, Math.floor(Number(o.credits) || 0)),
      amountBrl: Math.max(0, Number(o.amountBrl) || 0),
      method: o.method === 'checkout_pro' ? 'checkout_pro' : 'pix',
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

export function buildExternalReference(userId: string, packageId: string, orderId: string): string {
  const safeUser = String(userId).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  const safePkg = String(packageId).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
  const safeOrder = String(orderId).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return `lvlup:${safeUser}:${safePkg}:${safeOrder}`;
}

export function parseExternalReference(
  ref: string,
): { userId: string; packageId: string; orderId: string } | null {
  if (typeof ref !== 'string') return null;
  const parts = ref.trim().split(':');
  if (parts.length !== 4 || parts[0] !== 'lvlup') return null;
  const [, userId, packageId, orderId] = parts;
  if (!userId || !packageId || !orderId) return null;
  return { userId, packageId, orderId };
}

export function normalizeMercadoPagoStatus(rawStatus: string): PaymentOrderStatus {
  const normalized = String(rawStatus || '').trim().toLowerCase();
  if (normalized === 'approved' || normalized === 'accredited') return 'approved';
  if (normalized === 'rejected') return 'rejected';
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
  return typeof rawId === 'string' && /^\d{1,30}$/.test(rawId.trim());
}

/**
 * Idempotently records or updates a payment order on a user's wallet.
 * Credits are added strictly ONCE when transitioning to 'approved' and creditedAt is null.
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

  const mergedOrder: CreditPaymentOrder = {
    ...(existing ?? {}),
    ...incoming,
    id: existing?.id ?? incoming.id,
    method: existing?.method ?? incoming.method,
    createdAt: existing?.createdAt ?? incoming.createdAt ?? nowMs,
    updatedAt: nowMs,
    creditedAt: alreadyCredited
      ? existing!.creditedAt
      : shouldCreditNow
        ? nowMs
        : null,
    // Once approved, preserve existing QR/checkout references only if still needed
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
    ? wallet.balance + mergedOrder.credits
    : wallet.balance;
  const nextTotalPurchased = shouldCreditNow
    ? wallet.totalPurchasedCredits + mergedOrder.credits
    : wallet.totalPurchasedCredits;
  const nextTotalSpent = shouldCreditNow
    ? Math.round((wallet.totalSpentBrl + mergedOrder.amountBrl) * 100) / 100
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
