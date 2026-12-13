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

/**
 * Formats an epoch timestamp in ISO-8601 with explicit numeric timezone offset (-03:00 BRT),
 * as required by Mercado Pago /v1/payments `date_of_expiration` (`yyyy-MM-dd'T'HH:mm:ss.SSSZ`).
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

  const expiresDate = formatMercadoPagoIsoOffset(Date.now() + 30 * 60 * 1000);
  const payload: Record<string, unknown> = {
    transaction_amount: centsToBrl(input.pkg.priceCents),
    description: `Level Up Live — Plano ${input.pkg.name} (${input.pkg.hours}h de transmissão)`,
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
      if (res.status === 401 || res.status === 403) {
        return createMercadoPagoPixViaOrdersApi(input, accessToken);
      }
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

function formatBrlAmountString(amountCents: number): string {
  return centsToBrl(amountCents).toFixed(2);
}

async function createMercadoPagoPixViaOrdersApi(
  input: CreatePixPaymentInput,
  accessToken: string,
): Promise<CreatePixPaymentResult | { ok: false; statusCode: number; error: string }> {
  const externalReference = buildOrdersExternalReference(input.userId, input.pkg.id, input.orderId);
  const amountStr = formatBrlAmountString(input.pkg.priceCents);
  const nameParts = input.userDisplayName.trim().split(/\s+/);
  const firstName = (nameParts[0] || 'Jogador').slice(0, 60);
  const lastName = (nameParts.slice(1).join(' ') || 'LevelUp').slice(0, 60);

  const payload: Record<string, unknown> = {
    type: 'online',
    total_amount: amountStr,
    external_reference: externalReference,
    processing_mode: 'automatic',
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
    payer: {
      email: input.userEmail,
      first_name: firstName,
      last_name: lastName,
    },
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(`${MERCADOPAGO_API_BASE}/v1/orders`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'X-Idempotency-Key': `ord_${input.orderId}`,
      },
      body: JSON.stringify(payload),
    });

    const raw = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    const orderData =
      raw?.data && typeof raw.data === 'object' ? (raw.data as Record<string, unknown>) : raw;

    if (!res.ok || !orderData || typeof orderData.id !== 'string') {
      const errList = Array.isArray(raw?.errors)
        ? (raw.errors as Array<{ message?: unknown }>)
        : [];
      const errMsg =
        (typeof errList[0]?.message === 'string' && errList[0].message.trim()) ||
        (typeof raw?.message === 'string' && raw.message.trim()) ||
        'Não foi possível gerar o QR Code PIX no Mercado Pago.';
      return {
        ok: false,
        statusCode: res.status >= 400 && res.status < 500 ? 400 : 502,
        error: errMsg.slice(0, 140),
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
      return 'Pagamento em análise de segurança pelo Mercado Pago. Assim que aprovado, suas horas serão liberadas.';
    }
    return 'Pagamento em processamento pelo Mercado Pago. Aguarde a confirmação.';
  }
  switch (detail) {
    case 'cc_rejected_bad_filled_card_number':
    case 'bad_filled_card_number':
      return 'Número do cartão incorreto. Verifique os dígitos e tente novamente.';
    case 'cc_rejected_bad_filled_date':
    case 'bad_filled_date':
      return 'Data de validade do cartão inválida.';
    case 'cc_rejected_bad_filled_security_code':
    case 'bad_filled_security_code':
      return 'Código de segurança (CVV) inválido.';
    case 'cc_rejected_bad_filled_other':
    case 'bad_filled_other':
      return 'Algum dado do cartão está incorreto. Revise os campos e tente novamente.';
    case 'cc_rejected_insufficient_amount':
    case 'insufficient_amount':
      return 'Cartão sem saldo ou limite suficiente.';
    case 'cc_rejected_call_for_authorize':
    case 'call_for_authorize':
      return 'Pagamento não autorizado pelo banco emissor. Contate o emissor ou use outro cartão.';
    case 'cc_rejected_card_disabled':
    case 'card_disabled':
      return 'Cartão bloqueado ou ainda não ativado para compras online.';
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
  pkg: CreditPackage;
  orderId: string;
  cardToken: string;
  paymentMethodId?: string;
  issuerId?: string;
  installments: number;
  payerCpf: string;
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

  const cleanCpf = String(input.payerCpf || '').replace(/\D/g, '');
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

  const externalReference = buildExternalReference(input.userId, input.pkg.id, input.orderId);
  const nameParts = input.userDisplayName.trim().split(/\s+/);
  const firstName = (nameParts[0] || 'Jogador').slice(0, 60);
  const lastName = (nameParts.slice(1).join(' ') || 'LevelUp').slice(0, 60);

  const payload: Record<string, unknown> = {
    transaction_amount: centsToBrl(input.pkg.priceCents),
    token: cleanToken,
    description: `Level Up Live — Plano ${input.pkg.name} (${input.pkg.hours}h de transmissão)`,
    installments: safeInstallments,
    external_reference: externalReference,
    statement_descriptor: 'LEVELUPLIVE',
    payer: {
      email: input.userEmail,
      first_name: firstName,
      last_name: lastName,
      identification: {
        type: 'CPF',
        number: cleanCpf,
      },
    },
  };

  const cleanMethodId = String(input.paymentMethodId || '').trim().toLowerCase();
  if (/^[a-z0-9_]{2,32}$/.test(cleanMethodId)) {
    payload.payment_method_id = cleanMethodId;
  }
  const cleanIssuerId = String(input.issuerId || '').trim();
  if (/^\d{1,24}$/.test(cleanIssuerId)) {
    payload.issuer_id = cleanIssuerId;
  }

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
      if (res.status === 401 || res.status === 403) {
        return createMercadoPagoCardViaOrdersApi(input, accessToken, {
          cleanToken,
          cleanCpf,
          safeInstallments,
          cleanMethodId,
        });
      }
      const mpMessage =
        typeof data?.message === 'string' && data.message.trim()
          ? data.message.trim().slice(0, 140)
          : 'Não foi possível processar o pagamento com cartão no Mercado Pago.';
      return {
        ok: false,
        statusCode: res.status >= 400 && res.status < 500 ? 400 : 502,
        error: mpMessage,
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
  const externalReference = buildOrdersExternalReference(input.userId, input.pkg.id, input.orderId);
  const amountStr = formatBrlAmountString(input.pkg.priceCents);
  const nameParts = input.userDisplayName.trim().split(/\s+/);
  const firstName = (nameParts[0] || 'Jogador').slice(0, 60);
  const lastName = (nameParts.slice(1).join(' ') || 'LevelUp').slice(0, 60);

  const paymentMethod: Record<string, unknown> = {
    type: 'credit_card',
    token: parsed.cleanToken,
    installments: parsed.safeInstallments,
  };
  if (/^[a-z0-9_]{2,32}$/.test(parsed.cleanMethodId)) {
    paymentMethod.id = parsed.cleanMethodId;
  }

  const payload: Record<string, unknown> = {
    type: 'online',
    total_amount: amountStr,
    external_reference: externalReference,
    processing_mode: 'automatic',
    transactions: {
      payments: [
        {
          amount: amountStr,
          payment_method: paymentMethod,
        },
      ],
    },
    payer: {
      email: input.userEmail,
      first_name: firstName,
      last_name: lastName,
      identification: {
        type: 'CPF',
        number: parsed.cleanCpf,
      },
    },
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(`${MERCADOPAGO_API_BASE}/v1/orders`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'X-Idempotency-Key': `ord_${input.orderId}`,
      },
      body: JSON.stringify(payload),
    });

    const raw = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    const orderData =
      raw?.data && typeof raw.data === 'object' ? (raw.data as Record<string, unknown>) : raw;

    if (!orderData || typeof orderData.id !== 'string') {
      const errList = Array.isArray(raw?.errors)
        ? (raw.errors as Array<{ message?: unknown }>)
        : [];
      const errMsg =
        (typeof errList[0]?.message === 'string' && errList[0].message.trim()) ||
        (typeof raw?.message === 'string' && raw.message.trim()) ||
        'Não foi possível processar o pagamento com cartão no Mercado Pago.';
      return {
        ok: false,
        statusCode: res.status >= 400 && res.status < 500 ? 400 : 502,
        error: errMsg.slice(0, 140),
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
        title: `Level Up Live — Plano ${input.pkg.name}`,
        description: input.pkg.subtitle,
        quantity: 1,
        currency_id: 'BRL',
        unit_price: centsToBrl(input.pkg.priceCents),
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

  return {
    mpPaymentId: String(orderData.id),
    status: normalizeMercadoPagoStatus(
      typeof orderData.status === 'string' ? orderData.status : 'pending',
    ),
    ...(statusDetail ? { statusDetail } : {}),
    ...(paymentMethodId ? { paymentMethodId } : {}),
    transactionAmount:
      Number.isFinite(paidNum) && paidNum > 0
        ? paidNum
        : Number.isFinite(totalNum)
          ? totalNum
          : 0,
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
