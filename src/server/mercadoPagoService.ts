import crypto from 'node:crypto';
import type { CreditPackage } from '../utils/paymentsHelpers.ts';
import {
  buildExternalReference,
  isSafeMercadoPagoCheckoutUrl,
  isValidMercadoPagoPaymentId,
  normalizeMercadoPagoStatus,
} from '../utils/paymentsHelpers.ts';
import type { PaymentOrderStatus } from '../types/account.ts';

const MERCADOPAGO_API_BASE = 'https://api.mercadopago.com';
const REQUEST_TIMEOUT_MS = 12_000;

export interface MercadoPagoRuntimeConfig {
  configured: boolean;
  publicKey: string | null;
  hasClientCredentials: boolean;
}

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

export function isMercadoPagoConfigured(): boolean {
  return getMercadoPagoRuntimeConfig().configured;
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
}): boolean {
  const secret = getWebhookSecret();
  if (!secret) {
    // When no webhook secret is configured, caller still verifies payment directly via Mercado Pago API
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
  if (!ts || !v1 || !/^[a-f0-9]{64}$/i.test(v1)) {
    return false;
  }

  const manifest = `id:${params.dataId.toLowerCase()};request-id:${params.xRequestId || ''};ts:${ts};`;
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

export interface CreatePixPaymentInput {
  userId: string;
  userEmail: string;
  userDisplayName: string;
  pkg: CreditPackage;
  orderId: string;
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

  const externalReference = buildExternalReference(input.userId, input.pkg.id, input.orderId);
  const nameParts = input.userDisplayName.trim().split(/\s+/);
  const firstName = (nameParts[0] || 'Jogador').slice(0, 60);
  const lastName = (nameParts.slice(1).join(' ') || 'LevelUp').slice(0, 60);

  const expiresDate = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  const payload: Record<string, unknown> = {
    transaction_amount: Number(input.pkg.priceBrl.toFixed(2)),
    description: `Level Up Live — ${input.pkg.name} (${input.pkg.credits} créditos)`,
    payment_method_id: 'pix',
    external_reference: externalReference,
    date_of_expiration: expiresDate,
    payer: {
      email: input.userEmail,
      first_name: firstName,
      last_name: lastName,
    },
  };

  if (input.notificationUrl && input.notificationUrl.startsWith('https://')) {
    payload.notification_url = input.notificationUrl;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(`${MERCADOPAGO_API_BASE}/v1/payments`, {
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
    if (!res.ok || !data || data.id === undefined) {
      const mpMessage =
        typeof data?.message === 'string' && data.message.trim()
          ? data.message.trim().slice(0, 140)
          : 'Não foi possível gerar o QR Code PIX no Mercado Pago.';
      return {
        ok: false,
        statusCode: res.status >= 400 && res.status < 500 ? 400 : 502,
        error: mpMessage,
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

export interface CreateCheckoutPreferenceInput {
  userId: string;
  userEmail: string;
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

  const payload: Record<string, unknown> = {
    items: [
      {
        id: input.pkg.id,
        title: `Level Up Live — ${input.pkg.name} (${input.pkg.credits} créditos)`,
        description: input.pkg.subtitle,
        quantity: 1,
        currency_id: 'BRL',
        unit_price: Number(input.pkg.priceBrl.toFixed(2)),
      },
    ],
    payer: {
      email: input.userEmail,
    },
    external_reference: externalReference,
    back_urls: {
      success: `${backBase}&payment_status=approved`,
      pending: `${backBase}&payment_status=pending`,
      failure: `${backBase}&payment_status=rejected`,
    },
    statement_descriptor: 'LEVELUPLIVE',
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
  transactionAmount: number;
  externalReference: string;
}

export async function fetchMercadoPagoPaymentById(
  mpPaymentId: string,
): Promise<{ ok: true; payment: VerifiedMercadoPagoPayment } | { ok: false; error: string }> {
  const accessToken = getAccessToken();
  if (!accessToken) {
    return { ok: false, error: 'Gateway Mercado Pago indisponível.' };
  }
  const cleanId = String(mpPaymentId || '').trim();
  if (!isValidMercadoPagoPaymentId(cleanId)) {
    return { ok: false, error: 'Identificador de pagamento inválido.' };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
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
      return { ok: false, error: 'Pagamento não encontrado no Mercado Pago.' };
    }

    return {
      ok: true,
      payment: {
        mpPaymentId: String(data.id),
        status: normalizeMercadoPagoStatus(typeof data.status === 'string' ? data.status : 'pending'),
        transactionAmount: Number(data.transaction_amount) || 0,
        externalReference:
          typeof data.external_reference === 'string' ? data.external_reference.trim() : '',
      },
    };
  } catch {
    return { ok: false, error: 'Falha ao consultar status do pagamento no Mercado Pago.' };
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
    if (!res.ok || !data || !Array.isArray(data.results)) {
      return { ok: false, error: 'Não foi possível consultar pagamentos no Mercado Pago.' };
    }

    const latest = data.results[0];
    if (!latest || latest.id === undefined) {
      return { ok: true, payment: null };
    }

    return {
      ok: true,
      payment: {
        mpPaymentId: String(latest.id),
        status: normalizeMercadoPagoStatus(
          typeof latest.status === 'string' ? latest.status : 'pending',
        ),
        transactionAmount: Number(latest.transaction_amount) || 0,
        externalReference:
          typeof latest.external_reference === 'string' ? latest.external_reference.trim() : '',
      },
    };
  } catch {
    return { ok: false, error: 'Falha ao sincronizar pagamento com o Mercado Pago.' };
  } finally {
    clearTimeout(timeout);
  }
}
