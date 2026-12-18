import crypto from 'node:crypto';
import type { CreditPackage } from '../utils/paymentsHelpers.ts';
import {
  buildExternalReference,
  buildOrdersExternalReference,
  centsToBrl,
  isSafeMercadoPagoCheckoutUrl,
  isValidMercadoPagoPaymentId,
  normalizeMercadoPagoStatus,
  parseExternalReference,
} from '../utils/paymentsHelpers.ts';
import type { PaymentOrderStatus } from '../types/account.ts';

const MERCADOPAGO_API_BASE = 'https://api.mercadopago.com';
const REQUEST_TIMEOUT_MS = 12_000;

export interface MercadoPagoRuntimeConfig {
  configured: boolean;
  publicKey: string | null;
  hasClientCredentials: boolean;
}

let cachedEnvCheck: { tokenHash: string; sandboxMode: boolean; checkedAt: number } | null = null;

function getAccessToken(): string {
  return process.env.MERCADOPAGO_ACCESS_TOKEN?.trim() || '';
}

function getPublicKey(): string {
  return process.env.MERCADOPAGO_PUBLIC_KEY?.trim() || '';
}

function getWebhookSecret(): string {
  return process.env.MERCADOPAGO_WEBHOOK_SECRET?.trim() || '';
}

export function getMercadoPagoRuntimeConfig(): MercadoPagoRuntimeConfig {
  const token = getAccessToken();
  const publicKey = getPublicKey();
  const clientId = process.env.MERCADOPAGO_CLIENT_ID?.trim() || '';
  const clientSecret = process.env.MERCADOPAGO_CLIENT_SECRET?.trim() || '';

  return {
    configured: token.length > 10,
    publicKey: publicKey || null,
    hasClientCredentials: Boolean(clientId && clientSecret),
  };
}

export async function isMercadoPagoSandboxModeAsync(): Promise<boolean> {
  const token = getAccessToken();
  if (!token) return false;
  if (token.startsWith('TEST-')) return true;

  const tokenHash = crypto.createHash('sha256').update(token).digest('hex').slice(0, 16);
  const now = Date.now();
  if (cachedEnvCheck && cachedEnvCheck.tokenHash === tokenHash && now - cachedEnvCheck.checkedAt < 10 * 60_000) {
    return cachedEnvCheck.sandboxMode;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5_000);
  try {
    const res = await fetch(`${MERCADOPAGO_API_BASE}/users/me`, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
    });
    const data = (await res.json().catch(() => null)) as { tags?: unknown } | null;
    const isTestUser =
      res.ok &&
      Array.isArray(data?.tags) &&
      data.tags.some((t) => String(t).toLowerCase() === 'test_user');
    cachedEnvCheck = { tokenHash, sandboxMode: isTestUser, checkedAt: now };
    return isTestUser;
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

export function isMercadoPagoConfigured(): boolean {
  return getMercadoPagoRuntimeConfig().configured;
}

const DEFAULT_MP_WEBHOOK_MAX_SKEW_SECONDS = 300;

function sanitizeMpErrorLogMeta(raw: Record<string, unknown> | null): Record<string, unknown> {
  if (!raw) return {};
  const cause = Array.isArray(raw.cause)
    ? raw.cause.slice(0, 3).map((item) => {
        if (!item || typeof item !== 'object') return String(item);
        const obj = item as Record<string, unknown>;
        return { code: obj.code ?? null, description: obj.description ?? null };
      })
    : undefined;
  return {
    error: typeof raw.error === 'string' ? raw.error : undefined,
    status: typeof raw.status === 'number' || typeof raw.status === 'string' ? raw.status : undefined,
    message: typeof raw.message === 'string' ? raw.message.slice(0, 180) : undefined,
    ...(cause ? { cause } : {}),
  };
}

/**
 * Verifies Mercado Pago's x-signature header when MERCADOPAGO_WEBHOOK_SECRET is configured.
 * Format: ts=<timestamp>,v1=<hex_hmac_sha256>
 * Manifest: id:<data.id>;request-id:<x-request-id>;ts:<ts>;
 */
export function verifyMercadoPagoWebhookSignature(params: {
  xSignature: string | undefined;
  xRequestId: string | undefined;
  dataId: string;
  nowMs?: number;
  maxSkewSeconds?: number;
}): boolean {
  const secret = getWebhookSecret();
  if (!secret) {
    // Fail-closed in production: MERCADOPAGO_WEBHOOK_SECRET is mandatory
    if (process.env.NODE_ENV === 'production') {
      return false;
    }
    // In non-production dev/test without a secret, caller still verifies payment directly via Mercado Pago API
    return true;
  }
  if (!params.xSignature || !params.dataId) {
    return false;
  }

  let ts = '';
  let v1 = '';
  for (const part of params.xSignature.split(',')) {
    const [rawKey, rawValue] = part.split('=');
    const key = rawKey?.trim();
    const value = rawValue?.trim();
    if (key === 'ts' && value) ts = value;
    if (key === 'v1' && value) v1 = value;
  }
  if (!ts || !v1 || !/^\d{10,13}$/.test(ts) || !/^[a-f0-9]{64}$/i.test(v1)) {
    return false;
  }

  // Anti-replay timestamp skew validation (supports epoch seconds and epoch ms)
  const rawTsNum = Number(ts);
  const tsSeconds = rawTsNum > 1e12 ? Math.floor(rawTsNum / 1000) : rawTsNum;
  const nowSeconds = Math.floor((params.nowMs ?? Date.now()) / 1000);
  const maxSkew = params.maxSkewSeconds ?? DEFAULT_MP_WEBHOOK_MAX_SKEW_SECONDS;
  if (!Number.isFinite(tsSeconds) || Math.abs(nowSeconds - tsSeconds) > maxSkew) {
    return false;
  }

  const manifestParts: string[] = [];
  if (params.dataId) manifestParts.push(`id:${params.dataId.toLowerCase()};`);
  if (params.xRequestId) manifestParts.push(`request-id:${params.xRequestId};`);
  if (ts) manifestParts.push(`ts:${ts};`);
  const manifest = manifestParts.join('');
  const expectedHex = crypto.createHmac('sha256', secret).update(manifest).digest('hex');

  try {
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    const providedBuf = Buffer.from(v1, 'hex');
    if (expectedBuf.length !== providedBuf.length) return false;
    return crypto.timingSafeEqual(expectedBuf, providedBuf);
  } catch {
    return false;
  }
}

export const MERCADOPAGO_STATEMENT_DESCRIPTOR = 'LEVELUPLIVE';

/**
 * Formats an epoch timestamp in ISO-8601 with explicit numeric timezone offset (-03:00 BRT),
 * as required by Mercado Pago `date_of_expiration` and `registration_date` (`yyyy-MM-dd'T'HH:mm:ss.SSSZ`).
 */
export function formatMercadoPagoIsoOffset(epochMs: number): string {
  const offsetMinutes = -180; // America/Sao_Paulo (-03:00)
  const local = new Date(epochMs + offsetMinutes * 60 * 1000);
  const pad = (n: number, len = 2) => String(n).padStart(len, '0');
  const y = local.getUTCFullYear();
  const m = pad(local.getUTCMonth() + 1);
  const d = pad(local.getUTCDate());
  const hh = pad(local.getUTCHours());
  const mm = pad(local.getUTCMinutes());
  const ss = pad(local.getUTCSeconds());
  const ms = pad(local.getUTCMilliseconds(), 3);
  return `${y}-${m}-${d}T${hh}:${mm}:${ss}.${ms}-03:00`;
}

export function formatMercadoPagoRegistrationDate(
  createdAt?: number | string | null,
): string | undefined {
  if (typeof createdAt === 'number') {
    if (!Number.isFinite(createdAt) || createdAt <= 0) return undefined;
    return formatMercadoPagoIsoOffset(createdAt);
  }
  if (typeof createdAt === 'string') {
    const trimmed = createdAt.trim();
    if (!trimmed) return undefined;
    const parsedMs = Date.parse(trimmed);
    if (!Number.isFinite(parsedMs) || parsedMs <= 0) return undefined;
    return formatMercadoPagoIsoOffset(parsedMs);
  }
  return undefined;
}

export interface MercadoPagoPayerPhone {
  area_code: string;
  number: string;
}

export interface MercadoPagoPayerInput {
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: { areaCode?: string; area_code?: string; number?: string } | string;
  cpf?: string;
  registrationDate?: number | string;
}

export interface SanitizedMercadoPagoPayer {
  email: string;
  first_name: string;
  last_name: string;
  registration_date?: string;
  phone?: MercadoPagoPayerPhone;
  identification?: {
    type: 'CPF';
    number: string;
  };
}

export interface MercadoPagoOrderItem {
  id: string;
  title: string;
  description: string;
  category_id: string;
  quantity: number;
  unit_price: number;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SAFE_DEVICE_ID_REGEX = /^[a-zA-Z0-9._:@/+=-]{4,256}$/;
const SIMPLE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function sanitizeMercadoPagoDeviceId(raw?: string | null): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.trim();
  if (!cleaned || !SAFE_DEVICE_ID_REGEX.test(cleaned)) return undefined;
  return cleaned;
}

export function generateMercadoPagoIdempotencyKey(provided?: string): string {
  if (typeof provided === 'string' && UUID_REGEX.test(provided.trim())) {
    return provided.trim();
  }
  return crypto.randomUUID();
}

export function buildMercadoPagoPaymentHeaders(params: {
  accessToken: string;
  deviceId?: string | null;
  idempotencyKey?: string;
}): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${params.accessToken}`,
    'Content-Type': 'application/json',
    'X-Idempotency-Key': generateMercadoPagoIdempotencyKey(params.idempotencyKey),
  };
  const cleanDeviceId = sanitizeMercadoPagoDeviceId(params.deviceId);
  if (cleanDeviceId) {
    headers['X-meli-session-id'] = cleanDeviceId;
  }
  return headers;
}

export function sanitizeMercadoPagoPhone(
  phone?: { areaCode?: string; area_code?: string; number?: string } | string | null,
): MercadoPagoPayerPhone | undefined {
  if (!phone) return undefined;
  if (typeof phone === 'string') {
    let digits = phone.replace(/\D/g, '');
    if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
      digits = digits.slice(2);
    }
    if (digits.length === 10 || digits.length === 11) {
      return {
        area_code: digits.slice(0, 2),
        number: digits.slice(2),
      };
    }
    return undefined;
  }

  const rawArea = String(phone.area_code ?? phone.areaCode ?? '').replace(/\D/g, '');
  const rawNumber = String(phone.number ?? '').replace(/\D/g, '');
  if (rawArea.length === 2 && (rawNumber.length === 8 || rawNumber.length === 9)) {
    return {
      area_code: rawArea,
      number: rawNumber,
    };
  }
  // Fallback if caller passed full phone inside number
  return sanitizeMercadoPagoPhone(`${rawArea}${rawNumber}`);
}

function sanitizePersonNamePart(raw: string | undefined, fallback: string): string {
  const cleaned = String(raw || '')
    .replace(/[\r\n\t<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  return cleaned.length >= 2 ? cleaned : fallback;
}

export function sanitizeMercadoPagoBuyerPayer(params: {
  fallbackEmail: string;
  fallbackDisplayName: string;
  payer?: MercadoPagoPayerInput;
  cpfFallback?: string;
  registrationDateFallback?: number | string;
}): SanitizedMercadoPagoPayer {
  const fallbackParts = String(params.fallbackDisplayName || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const defaultFirst = fallbackParts[0] || 'Jogador';
  const defaultLast = fallbackParts.slice(1).join(' ') || 'LevelUp';

  const first_name = sanitizePersonNamePart(params.payer?.firstName, defaultFirst);
  const last_name = sanitizePersonNamePart(params.payer?.lastName, defaultLast);

  const rawEmail = String(params.payer?.email || '').trim().toLowerCase();
  const email =
    rawEmail.length <= 160 && SIMPLE_EMAIL_REGEX.test(rawEmail)
      ? rawEmail
      : String(params.fallbackEmail || '').trim().toLowerCase();

  const phone = sanitizeMercadoPagoPhone(params.payer?.phone);
  const cleanCpf = String(params.payer?.cpf || params.cpfFallback || '').replace(/\D/g, '');
  const identification =
    /^\d{11}$/.test(cleanCpf) ? ({ type: 'CPF', number: cleanCpf } as const) : undefined;
  const registration_date = formatMercadoPagoRegistrationDate(
    params.payer?.registrationDate ?? params.registrationDateFallback,
  );

  return {
    email,
    first_name,
    last_name,
    ...(registration_date ? { registration_date } : {}),
    ...(phone ? { phone } : {}),
    ...(identification ? { identification } : {}),
  };
}

export function buildMercadoPagoItem(pkg: CreditPackage): MercadoPagoOrderItem {
  return {
    id: pkg.id,
    title: `Level Up Live — Plano ${pkg.name}`,
    description: `${pkg.subtitle} (${pkg.hours}h de transmissão ao vivo na Level Up Live)`,
    category_id: 'entertainment',
    quantity: 1,
    unit_price: centsToBrl(pkg.priceCents),
  };
}

/**
 * Bounded TTL idempotency tracker for Mercado Pago webhook deliveries.
 * Prevents duplicate concurrent or replayed deliveries from triggering redundant API lookups.
 */
export class MercadoPagoWebhookDeduplicator {
  private readonly completed = new Map<string, number>();
  private readonly inFlight = new Set<string>();
  private readonly ttlMs: number;
  private readonly maxEntries: number;

  constructor(options?: { ttlMs?: number; maxEntries?: number }) {
    this.ttlMs = options?.ttlMs ?? 10 * 60_000;
    this.maxEntries = options?.maxEntries ?? 2000;
  }

  private prune(now: number): void {
    for (const [key, expiresAt] of this.completed) {
      if (expiresAt <= now) {
        this.completed.delete(key);
      }
    }
    while (this.completed.size > this.maxEntries) {
      const oldestKey = this.completed.keys().next().value;
      if (!oldestKey) break;
      this.completed.delete(oldestKey);
    }
  }

  begin(key: string, now = Date.now()): 'process' | 'duplicate' {
    this.prune(now);
    const existingExpiry = this.completed.get(key);
    if (existingExpiry !== undefined && existingExpiry > now) {
      return 'duplicate';
    }
    if (this.inFlight.has(key)) {
      return 'duplicate';
    }
    this.inFlight.add(key);
    return 'process';
  }

  complete(key: string, now = Date.now()): void {
    this.inFlight.delete(key);
    this.prune(now);
    this.completed.set(key, now + this.ttlMs);
  }

  releaseRetryable(key: string): void {
    this.inFlight.delete(key);
  }
}

export interface CreatePixPaymentInput {
  userId: string;
  userEmail: string;
  userDisplayName: string;
  userCreatedAt?: number | string;
  pkg: CreditPackage;
  orderId: string;
  payer?: MercadoPagoPayerInput;
  deviceId?: string;
  idempotencyKey?: string;
  notificationUrl?: string;
}

export interface CreatePixPaymentResult {
  ok: true;
  mpPaymentId: string;
  status: PaymentOrderStatus;
  qrCode: string;
  qrCodeBase64: string;
  ticketUrl?: string;
  expiresAt: string | null;
}

export function buildMercadoPagoPixPayload(
  input: CreatePixPaymentInput & { expiresDate: string },
): Record<string, unknown> {
  const externalReference = buildExternalReference(input.userId, input.pkg.id, input.orderId);
  const { registration_date, ...payer } = sanitizeMercadoPagoBuyerPayer({
    fallbackEmail: input.userEmail,
    fallbackDisplayName: input.userDisplayName,
    payer: input.payer,
    registrationDateFallback: input.userCreatedAt,
  });
  const item = buildMercadoPagoItem(input.pkg);

  const payload: Record<string, unknown> = {
    transaction_amount: item.unit_price,
    description: `${item.title} (${input.pkg.hours}h de transmissão)`,
    payment_method_id: 'pix',
    external_reference: externalReference,
    statement_descriptor: MERCADOPAGO_STATEMENT_DESCRIPTOR,
    date_of_expiration: input.expiresDate,
    payer,
    additional_info: {
      items: [item],
      payer: {
        first_name: payer.first_name,
        last_name: payer.last_name,
        ...(payer.phone ? { phone: payer.phone } : {}),
        ...(registration_date ? { registration_date } : {}),
      },
    },
  };

  if (input.notificationUrl && input.notificationUrl.startsWith('https://')) {
    payload.notification_url = input.notificationUrl;
  }

  return payload;
}

export function extractMercadoPagoErrorMessage(
  raw: Record<string, unknown> | null | undefined,
  fallbackMessage: string,
): string {
  if (!raw || typeof raw !== 'object') return fallbackMessage;

  const errList = Array.isArray(raw.errors) ? (raw.errors as Array<Record<string, unknown>>) : [];
  if (errList.length > 0) {
    const parts = errList
      .map((entry) => {
        if (!entry || typeof entry !== 'object') return '';
        const msg =
          (typeof entry.message === 'string' && entry.message.trim()) ||
          (typeof entry.code === 'string' && entry.code.trim()) ||
          '';
        const rawDetails = Array.isArray(entry.details)
          ? entry.details
          : typeof entry.details === 'string'
            ? [entry.details]
            : [];
        const detailsStr = rawDetails
          .map((d) => (typeof d === 'string' ? d.trim() : d ? JSON.stringify(d) : ''))
          .filter(Boolean)
          .join(', ');
        if (msg && detailsStr) return `${msg} [${detailsStr}]`;
        return msg || detailsStr;
      })
      .filter(Boolean);
    if (parts.length > 0) {
      return parts.join('; ').slice(0, 360);
    }
  }

  const baseMessage =
    (typeof raw.message === 'string' && raw.message.trim()) ||
    (typeof raw.error === 'string' && raw.error.trim()) ||
    '';
  const causeList = Array.isArray(raw.cause) ? (raw.cause as Array<Record<string, unknown>>) : [];
  const causeParts = causeList
    .map((c) => {
      if (!c || typeof c !== 'object') return '';
      const desc = typeof c.description === 'string' ? c.description.trim() : '';
      const code = c.code !== undefined ? String(c.code).trim() : '';
      return desc || code;
    })
    .filter(Boolean);

  if (baseMessage && causeParts.length > 0) {
    return `${baseMessage} [${causeParts.join(', ')}]`.slice(0, 360);
  }
  if (baseMessage) return baseMessage.slice(0, 360);
  if (causeParts.length > 0) return causeParts.join(', ').slice(0, 360);
  return fallbackMessage;
}

export async function createMercadoPagoPixPayment(
  input: CreatePixPaymentInput,
): Promise<CreatePixPaymentResult | { ok: false; statusCode: number; error: string }> {
  const accessToken = getAccessToken();
  if (!accessToken) {
    return {
      ok: false,
      statusCode: 503,
      error: 'Pagamentos via Mercado Pago indisponíveis no momento.',
    };
  }

  const expiresDate = formatMercadoPagoIsoOffset(Date.now() + 30 * 60 * 1000);
  const payload = buildMercadoPagoPixPayload({ ...input, expiresDate });
  const headers = buildMercadoPagoPaymentHeaders({
    accessToken,
    deviceId: input.deviceId,
    idempotencyKey: input.idempotencyKey,
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(`${MERCADOPAGO_API_BASE}/v1/payments`, {
      method: 'POST',
      signal: controller.signal,
      headers,
      body: JSON.stringify(payload),
    });

    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !data || data.id === undefined) {
      if (res.status === 401 || res.status === 403) {
        return createMercadoPagoPixViaOrdersApi(input, accessToken);
      }
      console.error(
        '[MercadoPago] POST /v1/payments (PIX) error:',
        res.status,
        JSON.stringify(sanitizeMpErrorLogMeta(data)),
      );
      return {
        ok: false,
        statusCode: res.status >= 400 && res.status < 500 ? 400 : 502,
        error: extractMercadoPagoErrorMessage(
          data,
          'Não foi possível gerar o QR Code PIX no Mercado Pago.',
        ),
      };
    }

    const txData =
      data.point_of_interaction &&
      typeof data.point_of_interaction === 'object' &&
      (data.point_of_interaction as Record<string, unknown>).transaction_data &&
      typeof (data.point_of_interaction as Record<string, unknown>).transaction_data === 'object'
        ? ((data.point_of_interaction as Record<string, unknown>).transaction_data as Record<
            string,
            unknown
          >)
        : {};

    const qrCode = typeof txData.qr_code === 'string' ? txData.qr_code : '';
    const qrCodeBase64 = typeof txData.qr_code_base64 === 'string' ? txData.qr_code_base64 : '';
    const ticketUrl =
      typeof txData.ticket_url === 'string' && isSafeMercadoPagoCheckoutUrl(txData.ticket_url)
        ? txData.ticket_url
        : undefined;

    return {
      ok: true,
      mpPaymentId: String(data.id),
      status: normalizeMercadoPagoStatus(typeof data.status === 'string' ? data.status : 'pending'),
      qrCode,
      qrCodeBase64,
      ticketUrl,
      expiresAt: typeof data.date_of_expiration === 'string' ? data.date_of_expiration : expiresDate,
    };
  } catch {
    return {
      ok: false,
      statusCode: 502,
      error: 'Falha de comunicação com o Mercado Pago ao gerar PIX. Tente novamente.',
    };
  } finally {
    clearTimeout(timeout);
  }
}

function formatBrlAmountString(amountCents: number): string {
  return centsToBrl(amountCents).toFixed(2);
}

export function buildMercadoPagoPixOrdersPayload(
  input: CreatePixPaymentInput,
): Record<string, unknown> {
  const externalReference = buildOrdersExternalReference(input.userId, input.pkg.id, input.orderId);
  const amountStr = formatBrlAmountString(input.pkg.priceCents);
  const { registration_date: _ignoredRegistrationDate, ...payer } = sanitizeMercadoPagoBuyerPayer({
    fallbackEmail: input.userEmail,
    fallbackDisplayName: input.userDisplayName,
    payer: input.payer,
  });
  const item = buildMercadoPagoItem(input.pkg);

  return {
    type: 'online',
    total_amount: amountStr,
    external_reference: externalReference,
    description: `${item.title} (${input.pkg.hours}h de transmissão)`,
    processing_mode: 'automatic',
    items: [
      {
        external_code: item.id,
        title: item.title,
        description: item.description,
        category_id: item.category_id,
        quantity: item.quantity,
        unit_price: amountStr,
      },
    ],
    transactions: {
      payments: [
        {
          amount: amountStr,
          payment_method: {
            id: 'pix',
            type: 'bank_transfer',
          },
          expiration_time: 'PT30M',
        },
      ],
    },
    payer,
  };
}

async function createMercadoPagoPixViaOrdersApi(
  input: CreatePixPaymentInput,
  accessToken: string,
): Promise<CreatePixPaymentResult | { ok: false; statusCode: number; error: string }> {
  const payload = buildMercadoPagoPixOrdersPayload(input);
  const headers = buildMercadoPagoPaymentHeaders({
    accessToken,
    deviceId: input.deviceId,
    idempotencyKey: input.idempotencyKey,
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(`${MERCADOPAGO_API_BASE}/v1/orders`, {
      method: 'POST',
      signal: controller.signal,
      headers,
      body: JSON.stringify(payload),
    });

    const raw = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    const orderData =
      raw?.data && typeof raw.data === 'object' ? (raw.data as Record<string, unknown>) : raw;

    if (!res.ok || !orderData || typeof orderData.id !== 'string') {
      console.error(
        '[MercadoPago] POST /v1/orders (PIX) error:',
        res.status,
        JSON.stringify(sanitizeMpErrorLogMeta(raw)),
      );
      return {
        ok: false,
        statusCode: res.status >= 400 && res.status < 500 ? 400 : 502,
        error: extractMercadoPagoErrorMessage(
          raw,
          'Não foi possível gerar o QR Code PIX no Mercado Pago.',
        ),
      };
    }

    const txPayments =
      orderData.transactions &&
      typeof orderData.transactions === 'object' &&
      Array.isArray((orderData.transactions as Record<string, unknown>).payments)
        ? ((orderData.transactions as Record<string, unknown>).payments as Array<
            Record<string, unknown>
          >)
        : [];
    const firstPay = txPayments[0] ?? {};
    const pm =
      firstPay.payment_method && typeof firstPay.payment_method === 'object'
        ? (firstPay.payment_method as Record<string, unknown>)
        : {};

    const qrCode = typeof pm.qr_code === 'string' ? pm.qr_code : '';
    const qrCodeBase64 = typeof pm.qr_code_base64 === 'string' ? pm.qr_code_base64 : '';
    const ticketUrl =
      typeof pm.ticket_url === 'string' && isSafeMercadoPagoCheckoutUrl(pm.ticket_url)
        ? pm.ticket_url
        : undefined;
    const expiresAt =
      typeof firstPay.date_of_expiration === 'string'
        ? firstPay.date_of_expiration
        : new Date(Date.now() + 30 * 60 * 1000).toISOString();

    return {
      ok: true,
      mpPaymentId: orderData.id,
      status: normalizeMercadoPagoStatus(
        typeof orderData.status === 'string' ? orderData.status : 'pending',
      ),
      qrCode,
      qrCodeBase64,
      ticketUrl,
      expiresAt,
    };
  } catch {
    return {
      ok: false,
      statusCode: 502,
      error: 'Falha de comunicação com o Mercado Pago ao gerar PIX. Tente novamente.',
    };
  } finally {
    clearTimeout(timeout);
  }
}

export function getMercadoPagoCardStatusDetailMessagePtBr(
  status: PaymentOrderStatus,
  statusDetail?: string | null,
): string {
  const detail = String(statusDetail || '').trim().toLowerCase();
  if (status === 'approved') {
    return 'Pagamento aprovado! Suas horas já foram liberadas na conta.';
  }
  if (status === 'pending') {
    if (
      detail === 'pending_contingency' ||
      detail === 'pending_review_manual' ||
      detail === 'waiting_payment'
    ) {
      return 'Pagamento em análise de segurança pelo Mercado Pago. Assim que aprovado, suas horas serão liberadas automaticamente.';
    }
    return 'Pagamento em processamento pelo Mercado Pago. Aguarde a confirmação automática.';
  }
  switch (detail) {
    case 'cc_rejected_bad_filled_card_number':
    case 'bad_filled_card_number':
      return 'Número do cartão incorreto. Verifique os dígitos e tente novamente.';
    case 'cc_rejected_bad_filled_date':
    case 'bad_filled_date':
      return 'Data de validade do cartão inválida. Revise mês/ano e tente novamente.';
    case 'cc_rejected_bad_filled_security_code':
    case 'bad_filled_security_code':
      return 'Código de segurança (CVV) inválido. Verifique no verso do cartão.';
    case 'cc_rejected_bad_filled_other':
    case 'bad_filled_other':
      return 'Algum dado do cartão ou do comprador está incorreto. Revise os campos e tente novamente.';
    case 'cc_rejected_insufficient_amount':
    case 'insufficient_amount':
      return 'Cartão sem saldo ou limite suficiente. Tente outro cartão ou pague via PIX.';
    case 'cc_rejected_call_for_authorize':
    case 'call_for_authorize':
      return 'Pagamento não autorizado pelo banco emissor. Contate o emissor, use outro cartão ou pague via PIX.';
    case 'cc_rejected_card_disabled':
    case 'card_disabled':
      return 'Cartão bloqueado ou ainda não ativado para compras online.';
    case 'cc_rejected_duplicated_payment':
    case 'duplicated_payment':
      return 'Detectamos um pagamento idêntico recente. Aguarde alguns minutos antes de tentar novamente.';
    case 'cc_rejected_max_attempts':
    case 'max_attempts_exceeded':
      return 'Limite de tentativas excedido para este cartão. Tente outro cartão ou use PIX.';
    case 'cc_rejected_high_risk':
    case 'high_risk':
      return 'Pagamento recusado pela análise antifraude. Tente usar PIX ou outro cartão.';
    case 'rejected_by_issuer':
    case 'cc_rejected_other_reason':
    default:
      return 'Pagamento recusado pela operadora do cartão. Verifique os dados ou tente via PIX.';
  }
}

export interface CreateCardPaymentInput {
  userId: string;
  userEmail: string;
  userDisplayName: string;
  userCreatedAt?: number | string;
  pkg: CreditPackage;
  orderId: string;
  cardToken: string;
  paymentMethodId?: string;
  issuerId?: string;
  installments: number;
  payerCpf: string;
  payer?: MercadoPagoPayerInput;
  deviceId?: string;
  idempotencyKey?: string;
  notificationUrl?: string;
}

export interface CreateCardPaymentResult {
  ok: true;
  mpPaymentId: string;
  status: PaymentOrderStatus;
  statusDetail: string;
  statusMessage: string;
  paymentMethodId?: string;
  cardLastFour?: string;
  installments: number;
}

export function buildMercadoPagoCardPayload(
  input: CreateCardPaymentInput & {
    cleanToken: string;
    cleanCpf: string;
    safeInstallments: number;
    cleanMethodId: string;
  },
): Record<string, unknown> {
  const externalReference = buildExternalReference(input.userId, input.pkg.id, input.orderId);
  const { registration_date, ...payer } = sanitizeMercadoPagoBuyerPayer({
    fallbackEmail: input.userEmail,
    fallbackDisplayName: input.userDisplayName,
    payer: input.payer,
    cpfFallback: input.cleanCpf,
    registrationDateFallback: input.userCreatedAt,
  });
  const item = buildMercadoPagoItem(input.pkg);

  const payload: Record<string, unknown> = {
    transaction_amount: item.unit_price,
    token: input.cleanToken,
    description: `${item.title} (${input.pkg.hours}h de transmissão)`,
    installments: input.safeInstallments,
    external_reference: externalReference,
    statement_descriptor: MERCADOPAGO_STATEMENT_DESCRIPTOR,
    payer: {
      ...payer,
      identification: {
        type: 'CPF',
        number: input.cleanCpf,
      },
    },
    additional_info: {
      items: [item],
      payer: {
        first_name: payer.first_name,
        last_name: payer.last_name,
        ...(payer.phone ? { phone: payer.phone } : {}),
        ...(registration_date ? { registration_date } : {}),
      },
    },
  };

  if (/^[a-z0-9_]{2,32}$/.test(input.cleanMethodId)) {
    payload.payment_method_id = input.cleanMethodId;
  }
  const cleanIssuerId = String(input.issuerId || '').trim();
  if (/^\d{1,24}$/.test(cleanIssuerId)) {
    payload.issuer_id = cleanIssuerId;
  }
  if (input.notificationUrl && input.notificationUrl.startsWith('https://')) {
    payload.notification_url = input.notificationUrl;
  }

  return payload;
}

export async function createMercadoPagoCardPayment(
  input: CreateCardPaymentInput,
): Promise<CreateCardPaymentResult | { ok: false; statusCode: number; error: string }> {
  const accessToken = getAccessToken();
  if (!accessToken) {
    return {
      ok: false,
      statusCode: 503,
      error: 'Pagamentos via Mercado Pago indisponíveis no momento.',
    };
  }

  const cleanToken = String(input.cardToken || '').trim();
  if (!/^[a-zA-Z0-9_-]{8,128}$/.test(cleanToken)) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Token do cartão inválido ou expirado. Preencha os dados novamente.',
    };
  }

  const cleanCpf = String(input.payerCpf || input.payer?.cpf || '').replace(/\D/g, '');
  if (!/^\d{11}$/.test(cleanCpf)) {
    return {
      ok: false,
      statusCode: 400,
      error: 'CPF do titular inválido. Informe os 11 dígitos.',
    };
  }

  const safeInstallments =
    Number.isInteger(input.installments) && input.installments >= 1 && input.installments <= 12
      ? input.installments
      : 1;
  const cleanMethodId = String(input.paymentMethodId || '').trim().toLowerCase();

  const payload = buildMercadoPagoCardPayload({
    ...input,
    cleanToken,
    cleanCpf,
    safeInstallments,
    cleanMethodId,
  });
  const headers = buildMercadoPagoPaymentHeaders({
    accessToken,
    deviceId: input.deviceId,
    idempotencyKey: input.idempotencyKey,
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(`${MERCADOPAGO_API_BASE}/v1/payments`, {
      method: 'POST',
      signal: controller.signal,
      headers,
      body: JSON.stringify(payload),
    });

    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !data || data.id === undefined) {
      if (res.status === 401 || res.status === 403) {
        return createMercadoPagoCardViaOrdersApi(input, accessToken, {
          cleanToken,
          cleanCpf,
          safeInstallments,
          cleanMethodId,
        });
      }
      console.error(
        '[MercadoPago] POST /v1/payments (Card) error:',
        res.status,
        JSON.stringify(sanitizeMpErrorLogMeta(data)),
      );
      return {
        ok: false,
        statusCode: res.status >= 400 && res.status < 500 ? 400 : 502,
        error: extractMercadoPagoErrorMessage(
          data,
          'Não foi possível processar o pagamento com cartão no Mercado Pago.',
        ),
      };
    }

    const status = normalizeMercadoPagoStatus(typeof data.status === 'string' ? data.status : 'pending');
    const statusDetail = typeof data.status_detail === 'string' ? data.status_detail.trim() : '';
    const resolvedMethodId =
      typeof data.payment_method_id === 'string' && data.payment_method_id.trim()
        ? data.payment_method_id.trim()
        : cleanMethodId || undefined;
    const cardObj =
      data.card && typeof data.card === 'object'
        ? (data.card as Record<string, unknown>)
        : null;
    const cardLastFour =
      cardObj && typeof cardObj.last_four_digits === 'string' && /^\d{4}$/.test(cardObj.last_four_digits)
        ? cardObj.last_four_digits
        : undefined;

    return {
      ok: true,
      mpPaymentId: String(data.id),
      status,
      statusDetail,
      statusMessage: getMercadoPagoCardStatusDetailMessagePtBr(status, statusDetail),
      ...(resolvedMethodId ? { paymentMethodId: resolvedMethodId } : {}),
      ...(cardLastFour ? { cardLastFour } : {}),
      installments: Number(data.installments) || safeInstallments,
    };
  } catch {
    return {
      ok: false,
      statusCode: 502,
      error: 'Falha de comunicação com o Mercado Pago ao processar o cartão. Tente novamente.',
    };
  } finally {
    clearTimeout(timeout);
  }
}

export function buildMercadoPagoCardOrdersPayload(
  input: CreateCardPaymentInput,
  parsed: {
    cleanToken: string;
    cleanCpf: string;
    safeInstallments: number;
    cleanMethodId: string;
  },
): Record<string, unknown> {
  const externalReference = buildOrdersExternalReference(input.userId, input.pkg.id, input.orderId);
  const amountStr = formatBrlAmountString(input.pkg.priceCents);
  const { registration_date: _ignoredRegistrationDate, ...payer } = sanitizeMercadoPagoBuyerPayer({
    fallbackEmail: input.userEmail,
    fallbackDisplayName: input.userDisplayName,
    payer: input.payer,
    cpfFallback: parsed.cleanCpf,
  });
  const item = buildMercadoPagoItem(input.pkg);

  const paymentMethod: Record<string, unknown> = {
    type: 'credit_card',
    token: parsed.cleanToken,
    installments: parsed.safeInstallments,
  };
  if (/^[a-z0-9_]{2,32}$/.test(parsed.cleanMethodId)) {
    paymentMethod.id = parsed.cleanMethodId;
  }

  return {
    type: 'online',
    total_amount: amountStr,
    external_reference: externalReference,
    description: `${item.title} (${input.pkg.hours}h de transmissão)`,
    processing_mode: 'automatic',
    items: [
      {
        external_code: item.id,
        title: item.title,
        description: item.description,
        category_id: item.category_id,
        quantity: item.quantity,
        unit_price: amountStr,
      },
    ],
    transactions: {
      payments: [
        {
          amount: amountStr,
          payment_method: paymentMethod,
        },
      ],
    },
    payer: {
      ...payer,
      identification: {
        type: 'CPF',
        number: parsed.cleanCpf,
      },
    },
  };
}

async function createMercadoPagoCardViaOrdersApi(
  input: CreateCardPaymentInput,
  accessToken: string,
  parsed: {
    cleanToken: string;
    cleanCpf: string;
    safeInstallments: number;
    cleanMethodId: string;
  },
): Promise<CreateCardPaymentResult | { ok: false; statusCode: number; error: string }> {
  const payload = buildMercadoPagoCardOrdersPayload(input, parsed);
  const headers = buildMercadoPagoPaymentHeaders({
    accessToken,
    deviceId: input.deviceId,
    idempotencyKey: input.idempotencyKey,
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(`${MERCADOPAGO_API_BASE}/v1/orders`, {
      method: 'POST',
      signal: controller.signal,
      headers,
      body: JSON.stringify(payload),
    });

    const raw = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    const orderData =
      raw?.data && typeof raw.data === 'object' ? (raw.data as Record<string, unknown>) : raw;

    if (!res.ok || !orderData || typeof orderData.id !== 'string') {
      console.error(
        '[MercadoPago] POST /v1/orders (Card) error:',
        res.status,
        JSON.stringify(sanitizeMpErrorLogMeta(raw)),
      );
      return {
        ok: false,
        statusCode: res.status >= 400 && res.status < 500 ? 400 : 502,
        error: extractMercadoPagoErrorMessage(
          raw,
          'Não foi possível processar o pagamento com cartão no Mercado Pago.',
        ),
      };
    }

    const txPayments =
      orderData.transactions &&
      typeof orderData.transactions === 'object' &&
      Array.isArray((orderData.transactions as Record<string, unknown>).payments)
        ? ((orderData.transactions as Record<string, unknown>).payments as Array<
            Record<string, unknown>
          >)
        : [];
    const firstPay = txPayments[0] ?? {};
    const pm =
      firstPay.payment_method && typeof firstPay.payment_method === 'object'
        ? (firstPay.payment_method as Record<string, unknown>)
        : {};

    const status = normalizeMercadoPagoStatus(
      typeof orderData.status === 'string'
        ? orderData.status
        : typeof firstPay.status === 'string'
          ? firstPay.status
          : 'pending',
    );
    const statusDetail =
      (typeof firstPay.status_detail === 'string' && firstPay.status_detail.trim()) ||
      (typeof orderData.status_detail === 'string' && orderData.status_detail.trim()) ||
      '';
    const resolvedMethodId =
      typeof pm.id === 'string' && pm.id.trim()
        ? pm.id.trim()
        : parsed.cleanMethodId || undefined;

    return {
      ok: true,
      mpPaymentId: orderData.id,
      status,
      statusDetail,
      statusMessage: getMercadoPagoCardStatusDetailMessagePtBr(status, statusDetail),
      ...(resolvedMethodId ? { paymentMethodId: resolvedMethodId } : {}),
      installments: Number(pm.installments) || parsed.safeInstallments,
    };
  } catch {
    return {
      ok: false,
      statusCode: 502,
      error: 'Falha de comunicação com o Mercado Pago ao processar o cartão. Tente novamente.',
    };
  } finally {
    clearTimeout(timeout);
  }
}

export interface CreateCheckoutPreferenceInput {
  userId: string;
  userEmail: string;
  userCreatedAt?: number | string;
  pkg: CreditPackage;
  orderId: string;
  origin: string;
  notificationUrl?: string;
}

export async function createMercadoPagoCheckoutPreference(
  input: CreateCheckoutPreferenceInput,
): Promise<
  | { ok: true; preferenceId: string; checkoutUrl: string }
  | { ok: false; statusCode: number; error: string }
> {
  const accessToken = getAccessToken();
  if (!accessToken) {
    return {
      ok: false,
      statusCode: 503,
      error: 'Checkout do Mercado Pago indisponível no momento.',
    };
  }

  const externalReference = buildExternalReference(input.userId, input.pkg.id, input.orderId);
  const cleanOrigin = input.origin.replace(/\/+$/, '');
  const backBase = `${cleanOrigin}/?tab=credits&order=${encodeURIComponent(input.orderId)}`;
  const registrationDate = formatMercadoPagoRegistrationDate(input.userCreatedAt);

  const payload: Record<string, unknown> = {
    items: [
      {
        id: input.pkg.id,
        title: `Level Up Live — Plano ${input.pkg.name}`,
        description: input.pkg.subtitle,
        quantity: 1,
        currency_id: 'BRL',
        unit_price: centsToBrl(input.pkg.priceCents),
      },
    ],
    payer: {
      email: input.userEmail,
      ...(registrationDate ? { registration_date: registrationDate } : {}),
    },
    external_reference: externalReference,
    back_urls: {
      success: `${backBase}&payment_status=approved`,
      pending: `${backBase}&payment_status=pending`,
      failure: `${backBase}&payment_status=rejected`,
    },
    statement_descriptor: MERCADOPAGO_STATEMENT_DESCRIPTOR,
  };

  if (cleanOrigin.startsWith('https://')) {
    payload.auto_return = 'approved';
  }
  if (input.notificationUrl && input.notificationUrl.startsWith('https://')) {
    payload.notification_url = input.notificationUrl;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(`${MERCADOPAGO_API_BASE}/checkout/preferences`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'X-Idempotency-Key': input.orderId,
      },
      body: JSON.stringify(payload),
    });

    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    const initPoint =
      typeof data?.init_point === 'string' && isSafeMercadoPagoCheckoutUrl(data.init_point)
        ? data.init_point
        : typeof data?.sandbox_init_point === 'string' &&
            isSafeMercadoPagoCheckoutUrl(data.sandbox_init_point)
          ? data.sandbox_init_point
          : '';

    if (!res.ok || !data?.id || !initPoint) {
      console.error(
        '[MercadoPago] POST /checkout/preferences error:',
        res.status,
        JSON.stringify(data),
      );
      return {
        ok: false,
        statusCode: res.status >= 400 && res.status < 500 ? 400 : 502,
        error: 'Não foi possível iniciar o Checkout Pro do Mercado Pago.',
      };
    }

    return {
      ok: true,
      preferenceId: String(data.id),
      checkoutUrl: initPoint,
    };
  } catch {
    return {
      ok: false,
      statusCode: 502,
      error: 'Falha de comunicação com o Mercado Pago ao iniciar checkout.',
    };
  } finally {
    clearTimeout(timeout);
  }
}

export interface VerifiedMercadoPagoPayment {
  mpPaymentId: string;
  status: PaymentOrderStatus;
  statusDetail?: string;
  paymentMethodId?: string;
  transactionAmount: number;
  externalReference: string;
}

function mapOrderRecordToVerifiedPayment(
  orderData: Record<string, unknown>,
): VerifiedMercadoPagoPayment {
  const txPayments =
    orderData.transactions &&
    typeof orderData.transactions === 'object' &&
    Array.isArray((orderData.transactions as Record<string, unknown>).payments)
      ? ((orderData.transactions as Record<string, unknown>).payments as Array<
          Record<string, unknown>
        >)
      : [];
  const firstPay = txPayments[0] ?? {};
  const pm =
    firstPay.payment_method && typeof firstPay.payment_method === 'object'
      ? (firstPay.payment_method as Record<string, unknown>)
      : {};

  const statusDetail =
    (typeof firstPay.status_detail === 'string' && firstPay.status_detail.trim()) ||
    (typeof orderData.status_detail === 'string' && orderData.status_detail.trim()) ||
    undefined;
  const paymentMethodId = typeof pm.id === 'string' && pm.id.trim() ? pm.id.trim() : undefined;
  const paidNum = Number(orderData.total_paid_amount);
  const totalNum = Number(orderData.total_amount);

  const normalizedStatus = normalizeMercadoPagoStatus(
    typeof orderData.status === 'string' ? orderData.status : 'pending',
  );
  // For approved orders, require actual total_paid_amount > 0 (never trust unpaid total_amount)
  const verifiedAmount =
    normalizedStatus === 'approved'
      ? Number.isFinite(paidNum) && paidNum > 0
        ? paidNum
        : 0
      : Number.isFinite(paidNum) && paidNum > 0
        ? paidNum
        : Number.isFinite(totalNum)
          ? totalNum
          : 0;

  return {
    mpPaymentId: String(orderData.id),
    status: normalizedStatus,
    ...(statusDetail ? { statusDetail } : {}),
    ...(paymentMethodId ? { paymentMethodId } : {}),
    transactionAmount: verifiedAmount,
    externalReference:
      typeof orderData.external_reference === 'string' ? orderData.external_reference.trim() : '',
  };
}

export async function fetchMercadoPagoPaymentById(
  mpPaymentId: string,
): Promise<
  { ok: true; payment: VerifiedMercadoPagoPayment } | { ok: false; error: string; statusCode?: number }
> {
  const accessToken = getAccessToken();
  if (!accessToken) {
    return { ok: false, error: 'Gateway Mercado Pago indisponível.', statusCode: 503 };
  }
  const cleanId = String(mpPaymentId || '').trim();
  if (!isValidMercadoPagoPaymentId(cleanId)) {
    return { ok: false, error: 'Identificador de pagamento inválido.', statusCode: 400 };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    if (/^(ORDTST|ORD)[A-Z0-9]+$/.test(cleanId)) {
      const ordRes = await fetch(`${MERCADOPAGO_API_BASE}/v1/orders/${encodeURIComponent(cleanId)}`, {
        method: 'GET',
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/json',
        },
      });
      const ordData = (await ordRes.json().catch(() => null)) as Record<string, unknown> | null;
      if (!ordRes.ok || !ordData || ordData.id === undefined) {
        return {
          ok: false,
          error: 'Pedido não encontrado no Mercado Pago.',
          statusCode: ordRes.ok ? 502 : ordRes.status,
        };
      }
      return {
        ok: true,
        payment: mapOrderRecordToVerifiedPayment(ordData),
      };
    }

    const res = await fetch(`${MERCADOPAGO_API_BASE}/v1/payments/${encodeURIComponent(cleanId)}`, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
    });
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !data || data.id === undefined) {
      return {
        ok: false,
        error: 'Pagamento não encontrado no Mercado Pago.',
        statusCode: res.ok ? 502 : res.status,
      };
    }

    return {
      ok: true,
      payment: {
        mpPaymentId: String(data.id),
        status: normalizeMercadoPagoStatus(typeof data.status === 'string' ? data.status : 'pending'),
        ...(typeof data.status_detail === 'string' && data.status_detail.trim()
          ? { statusDetail: data.status_detail.trim() }
          : {}),
        ...(typeof data.payment_method_id === 'string' && data.payment_method_id.trim()
          ? { paymentMethodId: data.payment_method_id.trim() }
          : {}),
        transactionAmount: Number(data.transaction_amount) || 0,
        externalReference:
          typeof data.external_reference === 'string' ? data.external_reference.trim() : '',
      },
    };
  } catch {
    return { ok: false, error: 'Falha ao consultar status do pagamento no Mercado Pago.', statusCode: 503 };
  } finally {
    clearTimeout(timeout);
  }
}

export async function searchMercadoPagoPaymentByExternalReference(
  externalReference: string,
): Promise<{ ok: true; payment: VerifiedMercadoPagoPayment | null } | { ok: false; error: string }> {
  const accessToken = getAccessToken();
  if (!accessToken) {
    return { ok: false, error: 'Gateway Mercado Pago indisponível.' };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const url = `${MERCADOPAGO_API_BASE}/v1/payments/search?external_reference=${encodeURIComponent(externalReference)}&sort=date_created&criteria=desc&limit=1`;
    const res = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
    });
    const data = (await res.json().catch(() => null)) as {
      results?: Array<Record<string, unknown>>;
    } | null;
    if (res.ok && data && Array.isArray(data.results) && data.results[0]?.id !== undefined) {
      const latest = data.results[0];
      return {
        ok: true,
        payment: {
          mpPaymentId: String(latest.id),
          status: normalizeMercadoPagoStatus(
            typeof latest.status === 'string' ? latest.status : 'pending',
          ),
          ...(typeof latest.status_detail === 'string' && latest.status_detail.trim()
            ? { statusDetail: latest.status_detail.trim() }
            : {}),
          ...(typeof latest.payment_method_id === 'string' && latest.payment_method_id.trim()
            ? { paymentMethodId: latest.payment_method_id.trim() }
            : {}),
          transactionAmount: Number(latest.transaction_amount) || 0,
          externalReference:
            typeof latest.external_reference === 'string' ? latest.external_reference.trim() : '',
        },
      };
    }

    const parsedForOrders = parseExternalReference(externalReference);
    const ordersExtRef = parsedForOrders
      ? buildOrdersExternalReference(
          parsedForOrders.userId,
          parsedForOrders.packageId,
          parsedForOrders.orderId,
        )
      : externalReference.replace(/:/g, '__');
    const now = Date.now();
    const beginDate = new Date(now - 7 * 24 * 3600 * 1000).toISOString();
    const endDate = new Date(now + 60 * 60 * 1000).toISOString();
    const ordersUrl = `${MERCADOPAGO_API_BASE}/v1/orders?external_reference=${encodeURIComponent(ordersExtRef)}&begin_date=${encodeURIComponent(beginDate)}&end_date=${encodeURIComponent(endDate)}`;
    const ordRes = await fetch(ordersUrl, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
    });
    const ordData = (await ordRes.json().catch(() => null)) as {
      data?: Array<Record<string, unknown>>;
    } | null;

    if (!ordRes.ok || !ordData || !Array.isArray(ordData.data)) {
      if (!res.ok) {
        return { ok: false, error: 'Não foi possível consultar pagamentos no Mercado Pago.' };
      }
      return { ok: true, payment: null };
    }

    const latestOrder = ordData.data[0];
    if (!latestOrder || latestOrder.id === undefined) {
      return { ok: true, payment: null };
    }
    return {
      ok: true,
      payment: mapOrderRecordToVerifiedPayment(latestOrder),
    };
  } catch {
    return { ok: false, error: 'Falha ao sincronizar pagamento com o Mercado Pago.' };
  } finally {
    clearTimeout(timeout);
  }
}
