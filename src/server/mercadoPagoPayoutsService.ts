import crypto from 'node:crypto';
import type {
  MercadoPagoPayoutConnectionStatus,
  MercadoPagoPayoutEnvironment,
  MercadoPagoPayoutsConnectionTestResult,
  PartnerPixKeyType,
  PartnerWithdrawalStatus,
} from '../types/partner.ts';
import {
  mapPartnerPixTypeToMercadoPago,
  sanitizeMercadoPagoDescription,
  sanitizeMercadoPagoReference,
} from '../utils/partnerHelpers.ts';

const MERCADOPAGO_API_BASE = 'https://api.mercadopago.com';
const PAYOUT_REQUEST_TIMEOUT_MS = 15_000;

export type FetchLike = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

const EPHEMERAL_DEV_ENCRYPTION_SEED = crypto.randomBytes(32).toString('hex');
const HKDF_INFO_PAYOUT_SECRETS = Buffer.from('leveluplive-payout-secrets-v2', 'utf8');
const HKDF_SALT_PAYOUT_SECRETS = Buffer.from('leveluplive-kms-salt-v2', 'utf8');

function resolveMasterSecretSeed(explicitSeed?: string): string {
  const configuredSeed =
    explicitSeed ||
    process.env.PAYOUT_SECRETS_MASTER_KEY?.trim() ||
    process.env.AUTH_SECRET?.trim() ||
    process.env.SUPABASE_SECRET_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    '';
  if (!configuredSeed) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error(
        'Configuração de segurança ausente: defina PAYOUT_SECRETS_MASTER_KEY (ou AUTH_SECRET) para criptografar credenciais em produção.',
      );
    }
    return EPHEMERAL_DEV_ENCRYPTION_SEED;
  }
  return configuredSeed;
}

function resolveLegacyV1EncryptionKey(explicitSeed?: string): Buffer {
  // Legacy v1 key derivation kept strictly for backward-compatible decryption of existing enc_v1 rows
  const legacySeed =
    explicitSeed ||
    process.env.AUTH_SECRET?.trim() ||
    process.env.SUPABASE_SECRET_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.PAYOUT_SECRETS_MASTER_KEY?.trim() ||
    '';
  if (!legacySeed) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error(
        'Configuração de segurança ausente: defina AUTH_SECRET ou PAYOUT_SECRETS_MASTER_KEY em produção.',
      );
    }
    return crypto.createHash('sha256').update(EPHEMERAL_DEV_ENCRYPTION_SEED, 'utf8').digest();
  }
  return crypto.createHash('sha256').update(legacySeed, 'utf8').digest();
}

function resolveV2EncryptionKey(explicitSeed?: string): Buffer {
  const seed = resolveMasterSecretSeed(explicitSeed);
  return Buffer.from(
    crypto.hkdfSync(
      'sha256',
      Buffer.from(seed, 'utf8'),
      HKDF_SALT_PAYOUT_SECRETS,
      HKDF_INFO_PAYOUT_SECRETS,
      32,
    ),
  );
}

export function encryptServerSecret(
  plaintext: string | null | undefined,
  explicitSeed?: string,
): string | null {
  const clean = typeof plaintext === 'string' ? plaintext.trim() : '';
  if (!clean) return null;
  if (clean.startsWith('enc_v2:') || clean.startsWith('enc_v1:')) return clean;

  const key = resolveV2EncryptionKey(explicitSeed);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(clean, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc_v2:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptServerSecret(
  stored: string | null | undefined,
  explicitSeed?: string,
  options?: { allowPlaintext?: boolean },
): string | null {
  const clean = typeof stored === 'string' ? stored.trim() : '';
  if (!clean) return null;

  const isV2 = clean.startsWith('enc_v2:');
  const isV1 = clean.startsWith('enc_v1:');
  if (!isV2 && !isV1) {
    // Allow reading pre-existing plaintext fields only when explicitly allowed (e.g. legacy migration of PIX keys)
    if (options?.allowPlaintext !== false) return clean;
    return null;
  }

  const parts = clean.split(':');
  if (parts.length !== 4) return null;
  try {
    const iv = Buffer.from(parts[1], 'base64');
    const tag = Buffer.from(parts[2], 'base64');
    const ciphertext = Buffer.from(parts[3], 'base64');
    const key = isV2
      ? resolveV2EncryptionKey(explicitSeed)
      : resolveLegacyV1EncryptionKey(explicitSeed);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

export function generateEd25519KeyPairPem(): {
  privateKeyPem: string;
  publicKeyPem: string;
} {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  return {
    privateKeyPem: privateKey,
    publicKeyPem: publicKey,
  };
}

export function deriveEd25519PublicKeyFromPrivatePem(privateKeyPem: string): string | null {
  const trimmed = String(privateKeyPem || '').trim();
  if (!trimmed) return null;
  try {
    const keyObj = crypto.createPrivateKey(trimmed);
    if (keyObj.asymmetricKeyType !== 'ed25519') {
      return null;
    }
    const pubObj = crypto.createPublicKey(keyObj);
    return pubObj.export({ type: 'spki', format: 'pem' }).toString();
  } catch {
    return null;
  }
}

export function isValidEd25519PrivateKeyPem(privateKeyPem: string): boolean {
  return deriveEd25519PublicKeyFromPrivatePem(privateKeyPem) !== null;
}

/**
 * Signs raw JSON request body with Ed25519 private key and encodes as Base64
 * for Mercado Pago's `X-signature` header.
 */
export function signMercadoPagoPayoutPayload(rawBody: string, privateKeyPem: string): string {
  const keyObj = crypto.createPrivateKey(privateKeyPem);
  if (keyObj.asymmetricKeyType !== 'ed25519') {
    throw new Error('A chave privada configurada não é do tipo Ed25519.');
  }
  const signature = crypto.sign(null, Buffer.from(rawBody, 'utf8'), keyObj);
  return signature.toString('base64');
}

function isPrivateOrReservedIpLiteral(rawHost: string): boolean {
  const host = rawHost.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host) return true;

  // IPv6 loopback / private / link-local / IPv4-mapped
  if (host.includes(':')) {
    if (
      host === '::' ||
      host === '::1' ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe80') ||
      host.startsWith('::ffff:')
    ) {
      return true;
    }
    return true; // Reject raw IPv6 literals for webhook notification_url (require public DNS domain)
  }

  // IPv4 literal check (decimal or dotted-quad)
  if (/^\d+$/.test(host) || /^(\d{1,3}\.){3}\d{1,3}$/.test(host)) {
    const octets = host.split('.').map((p) => Number(p));
    if (octets.length !== 4 || octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = octets;
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    ) {
      return true;
    }
    return true; // Require public domain name, not bare IP literals
  }
  return false;
}

export function isValidPublicHttpsNotificationUrl(urlStr: string | null | undefined): boolean {
  const clean = String(urlStr || '').trim();
  if (!clean || clean.length > 512) return false;
  try {
    const parsed = new URL(clean);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.port && parsed.port !== '443') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      !host.includes('.') ||
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.endsWith('.localhost') ||
      isPrivateOrReservedIpLiteral(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

const DEFAULT_WEBHOOK_MAX_SKEW_SECONDS = 300;

export function verifyMercadoPagoPayoutWebhookSignature(params: {
  webhookSecret: string | null | undefined;
  xSignature: string | undefined;
  xRequestId: string | undefined;
  dataId: string;
  nowMs?: number;
  maxSkewSeconds?: number;
}): boolean {
  const secret = typeof params.webhookSecret === 'string' ? params.webhookSecret.trim() : '';
  if (!secret) {
    // Fail-closed in production: webhook secret is mandatory
    if (process.env.NODE_ENV === 'production') {
      return false;
    }
    // In non-production dev/test environments without a secret, caller still verifies via MP API GET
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
  const maxSkew = params.maxSkewSeconds ?? DEFAULT_WEBHOOK_MAX_SKEW_SECONDS;
  if (!Number.isFinite(tsSeconds) || Math.abs(nowSeconds - tsSeconds) > maxSkew) {
    return false;
  }

  const manifestParts: string[] = [`id:${params.dataId.toLowerCase()};`];
  const cleanRequestId = typeof params.xRequestId === 'string' ? params.xRequestId.trim() : '';
  if (cleanRequestId) {
    manifestParts.push(`request-id:${cleanRequestId};`);
  }
  manifestParts.push(`ts:${ts};`);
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

export interface CreateMercadoPagoPixPayoutInput {
  withdrawalId: string;
  idempotencyKey: string;
  amountCents: number;
  pixKeyType: PartnerPixKeyType;
  pixKey: string;
  description?: string;
  notificationUrl?: string;
  environment: MercadoPagoPayoutEnvironment;
  accessToken: string;
  ed25519PrivateKeyPem?: string | null;
  fetchImpl?: FetchLike;
}

export interface CreateMercadoPagoPixPayoutResult {
  ok: true;
  payoutId: string;
  transactionId: string | null;
  status: string;
  externalReference: string;
  transactionExternalReference: string;
  environment: MercadoPagoPayoutEnvironment;
}

export interface MercadoPagoPayoutTransactionInfo {
  id: string;
  payoutId: string;
  externalReference: string;
  status: string;
  statusDetail: string | null;
  amountValue: number | null;
  currency: string | null;
  createdDate: string | null;
  lastUpdateDate: string | null;
}

export interface MercadoPagoPayoutBatchInfo {
  id: string;
  externalReference: string;
  status: string;
  summary: {
    pending: number;
    canceled: number;
    success: number;
    error: number;
  };
  transactions: Array<{
    id: string;
    externalReference: string;
    amountValue: number | null;
    status?: string;
    statusDetail?: string | null;
  }>;
}

export interface MercadoPagoPixPayoutRequestBody {
  external_reference: string;
  description: string;
  config?: {
    notification_url: string;
  };
  transactions: Array<{
    external_reference: string;
    description: string;
    type: 'pix';
    pix: {
      type: ReturnType<typeof mapPartnerPixTypeToMercadoPago>;
      chave: string;
    };
    amount: {
      currency: 'BRL';
      value: number;
    };
  }>;
}

/**
 * Builds the exact PIX-only request body for `POST https://api.mercadopago.com/v1/payouts`.
 * Uses ONLY `type: "pix"` with `pix: { type: CPF|CNPJ|EMAIL|PHONE|PIX_CODE, chave }`.
 */
export function buildMercadoPagoPixPayoutRequestBody(input: {
  withdrawalId: string;
  amountCents: number;
  pixKeyType: PartnerPixKeyType;
  pixKey: string;
  description?: string;
  notificationUrl?: string;
}): MercadoPagoPixPayoutRequestBody {
  const payoutExternalRef = sanitizeMercadoPagoReference(input.withdrawalId);
  const txExternalRef = sanitizeMercadoPagoReference(`tx_${input.withdrawalId}`);
  const payoutDescription = sanitizeMercadoPagoDescription(
    input.description || `Saque comissao parceiro ${input.withdrawalId}`,
  );
  const txDescription = sanitizeMercadoPagoDescription('Comissao parceiro Level Up Live PIX');

  const body: MercadoPagoPixPayoutRequestBody = {
    external_reference: payoutExternalRef,
    description: payoutDescription,
    transactions: [
      {
        external_reference: txExternalRef,
        description: txDescription,
        type: 'pix',
        pix: {
          type: mapPartnerPixTypeToMercadoPago(input.pixKeyType),
          chave: input.pixKey,
        },
        amount: {
          currency: 'BRL',
          value: Number((Math.round(input.amountCents) / 100).toFixed(2)),
        },
      },
    ],
  };

  if (isValidPublicHttpsNotificationUrl(input.notificationUrl)) {
    body.config = {
      notification_url: String(input.notificationUrl).trim(),
    };
  }

  return body;
}

function parseMpErrorMessage(rawText: string, status: number): string {
  try {
    const parsed = JSON.parse(rawText) as {
      message?: string;
      error?: string;
      cause?: Array<{ code?: string | number; description?: string }>;
    };
    const causeMsg = parsed?.cause?.[0]?.description;
    if (causeMsg) return causeMsg;
    if (parsed?.message) return parsed.message;
    if (parsed?.error) return parsed.error;
  } catch {
    // ignore JSON parse failure
  }
  return `Erro Mercado Pago Payouts (HTTP ${status})`;
}

export async function createMercadoPagoPixPayout(
  input: CreateMercadoPagoPixPayoutInput,
): Promise<
  | CreateMercadoPagoPixPayoutResult
  | { ok: false; statusCode: number; error: string; mpErrorCode?: string }
> {
  const token = String(input.accessToken || '').trim();
  if (!token) {
    return {
      ok: false,
      statusCode: 503,
      error: `Access Token do Mercado Pago Payouts (${input.environment === 'production' ? 'Produção' : 'Homologação'}) não configurado no backend.`,
    };
  }

  if (!Number.isInteger(input.amountCents) || input.amountCents < 100) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Valor inválido para PIX via Mercado Pago Payouts (mínimo R$ 1,00).',
    };
  }

  if (input.environment === 'production') {
    const privPem = String(input.ed25519PrivateKeyPem || '').trim();
    if (!privPem || !isValidEd25519PrivateKeyPem(privPem)) {
      return {
        ok: false,
        statusCode: 412,
        error:
          'Transferências em Produção exigem uma chave privada Ed25519 válida configurada no backend (cabeçalho X-signature).',
      };
    }
  }

  const bodyObj = buildMercadoPagoPixPayoutRequestBody({
    withdrawalId: input.withdrawalId,
    amountCents: input.amountCents,
    pixKeyType: input.pixKeyType,
    pixKey: input.pixKey,
    description: input.description,
    notificationUrl: input.notificationUrl,
  });

  const rawBody = JSON.stringify(bodyObj);
  const enforceSignature = input.environment === 'production';

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    'X-Idempotency-Key': input.idempotencyKey,
    'X-test-token': input.environment === 'test' ? 'true' : 'false',
    'X-enforce-signature': enforceSignature ? 'true' : 'false',
  };

  if (enforceSignature && input.ed25519PrivateKeyPem) {
    headers['X-signature'] = signMercadoPagoPayoutPayload(rawBody, input.ed25519PrivateKeyPem);
  }

  const fetchFn: FetchLike = input.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PAYOUT_REQUEST_TIMEOUT_MS);

  try {
    const res = await fetchFn(`${MERCADOPAGO_API_BASE}/v1/payouts`, {
      method: 'POST',
      headers,
      body: rawBody,
      signal: controller.signal,
    });

    const rawResponseText = await res.text();
    if (!res.ok) {
      const msg = parseMpErrorMessage(rawResponseText, res.status);
      if (res.status === 401) {
        return {
          ok: false,
          statusCode: 401,
          mpErrorCode: 'invalid_credentials',
          error: `Credenciais do Mercado Pago inválidas ou expiradas (HTTP 401): ${msg}`,
        };
      }
      if (res.status === 403) {
        return {
          ok: false,
          statusCode: 403,
          mpErrorCode: 'payouts_forbidden',
          error: `A conta Mercado Pago não possui permissão ativa para a API Payouts (HTTP 403): ${msg}`,
        };
      }
      return {
        ok: false,
        statusCode: res.status >= 400 && res.status < 500 ? res.status : 502,
        error: msg,
      };
    }

    const parsed = JSON.parse(rawResponseText) as {
      id?: string;
      status?: string;
      external_reference?: string;
      transactions?: Array<{
        id?: string;
        external_reference?: string;
      }>;
    };

    const payoutId = String(parsed?.id || '').trim();
    if (!payoutId) {
      return {
        ok: false,
        statusCode: 502,
        error: 'Resposta inesperada do Mercado Pago Payouts: ID do payout ausente.',
      };
    }

    const firstTx = Array.isArray(parsed.transactions) ? parsed.transactions[0] : undefined;
    return {
      ok: true,
      payoutId,
      transactionId: firstTx?.id ? String(firstTx.id) : null,
      status: String(parsed.status || 'created'),
      externalReference: String(parsed.external_reference || bodyObj.external_reference),
      transactionExternalReference: String(
        firstTx?.external_reference ||
          ((bodyObj.transactions as Array<Record<string, unknown>>)?.[0]?.external_reference ?? ''),
      ),
      environment: input.environment,
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      statusCode: 504,
      error: isAbort
        ? 'Tempo limite excedido ao comunicar com a API Mercado Pago Payouts.'
        : 'Falha de comunicação com a API Mercado Pago Payouts.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function getMercadoPagoPayoutById(params: {
  payoutId: string;
  accessToken: string;
  environment: MercadoPagoPayoutEnvironment;
  fetchImpl?: FetchLike;
}): Promise<{ ok: true; payout: MercadoPagoPayoutBatchInfo } | { ok: false; statusCode: number; error: string }> {
  const token = String(params.accessToken || '').trim();
  const payoutId = String(params.payoutId || '').trim();
  if (!token || !payoutId) {
    return { ok: false, statusCode: 400, error: 'Token ou Payout ID inválido.' };
  }

  const fetchFn: FetchLike = params.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PAYOUT_REQUEST_TIMEOUT_MS);

  try {
    const res = await fetchFn(
      `${MERCADOPAGO_API_BASE}/v1/payouts/${encodeURIComponent(payoutId)}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          'X-test-token': params.environment === 'test' ? 'true' : 'false',
        },
        signal: controller.signal,
      },
    );
    const rawText = await res.text();
    if (!res.ok) {
      return {
        ok: false,
        statusCode: res.status,
        error: parseMpErrorMessage(rawText, res.status),
      };
    }

    const parsed = JSON.parse(rawText) as {
      id?: string;
      external_reference?: string;
      status?: string;
      summary?: { pending?: number; canceled?: number; success?: number; error?: number };
      transactions?: Array<{
        id?: string;
        external_reference?: string;
        amount?: { value?: number };
        status?: string;
        status_detail?: string;
      }>;
    };

    return {
      ok: true,
      payout: {
        id: String(parsed.id || payoutId),
        externalReference: String(parsed.external_reference || ''),
        status: String(parsed.status || 'created'),
        summary: {
          pending: Number(parsed.summary?.pending || 0),
          canceled: Number(parsed.summary?.canceled || 0),
          success: Number(parsed.summary?.success || 0),
          error: Number(parsed.summary?.error || 0),
        },
        transactions: Array.isArray(parsed.transactions)
          ? parsed.transactions.map((t) => ({
              id: String(t.id || ''),
              externalReference: String(t.external_reference || ''),
              amountValue: typeof t.amount?.value === 'number' ? t.amount.value : null,
              status: typeof t.status === 'string' ? t.status : undefined,
              statusDetail: typeof t.status_detail === 'string' ? t.status_detail : null,
            }))
          : [],
      },
    };
  } catch {
    return {
      ok: false,
      statusCode: 504,
      error: 'Erro ao consultar lote Payout no Mercado Pago.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function getMercadoPagoPayoutTransactions(params: {
  payoutId: string;
  accessToken: string;
  environment: MercadoPagoPayoutEnvironment;
  limit?: number;
  offset?: number;
  fetchImpl?: FetchLike;
}): Promise<
  | { ok: true; transactions: MercadoPagoPayoutTransactionInfo[] }
  | { ok: false; statusCode: number; error: string }
> {
  const token = String(params.accessToken || '').trim();
  const payoutId = String(params.payoutId || '').trim();
  if (!token || !payoutId) {
    return { ok: false, statusCode: 400, error: 'Token ou Payout ID inválido.' };
  }

  const limit = Math.min(Math.max(1, Math.round(params.limit ?? 10)), 50);
  const offset = Math.max(0, Math.round(params.offset ?? 0));
  const fetchFn: FetchLike = params.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PAYOUT_REQUEST_TIMEOUT_MS);

  try {
    const res = await fetchFn(
      `${MERCADOPAGO_API_BASE}/v1/payouts/${encodeURIComponent(payoutId)}/transactions?limit=${limit}&offset=${offset}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          'X-test-token': params.environment === 'test' ? 'true' : 'false',
        },
        signal: controller.signal,
      },
    );
    const rawText = await res.text();
    if (!res.ok) {
      return {
        ok: false,
        statusCode: res.status,
        error: parseMpErrorMessage(rawText, res.status),
      };
    }

    const parsed = JSON.parse(rawText) as {
      results?: Array<{
        id?: string;
        external_reference?: string;
        status?: string;
        status_detail?: string;
        amount?: { value?: number; currency?: string };
        created_date?: string;
        last_update_date?: string;
      }>;
    };

    const list = Array.isArray(parsed.results) ? parsed.results : [];
    return {
      ok: true,
      transactions: list.map((item) => ({
        id: String(item.id || ''),
        payoutId,
        externalReference: String(item.external_reference || ''),
        status: String(item.status || 'pending'),
        statusDetail: typeof item.status_detail === 'string' ? item.status_detail : null,
        amountValue: typeof item.amount?.value === 'number' ? item.amount.value : null,
        currency: typeof item.amount?.currency === 'string' ? item.amount.currency : null,
        createdDate: typeof item.created_date === 'string' ? item.created_date : null,
        lastUpdateDate: typeof item.last_update_date === 'string' ? item.last_update_date : null,
      })),
    };
  } catch {
    return {
      ok: false,
      statusCode: 504,
      error: 'Erro ao listar transações do Payout no Mercado Pago.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function getMercadoPagoPayoutTransactionById(params: {
  payoutId: string;
  transactionId: string;
  accessToken: string;
  environment: MercadoPagoPayoutEnvironment;
  fetchImpl?: FetchLike;
}): Promise<
  | { ok: true; transaction: MercadoPagoPayoutTransactionInfo }
  | { ok: false; statusCode: number; error: string }
> {
  const token = String(params.accessToken || '').trim();
  const payoutId = String(params.payoutId || '').trim();
  const transactionId = String(params.transactionId || '').trim();
  if (!token || !payoutId || !transactionId) {
    return { ok: false, statusCode: 400, error: 'Parâmetros obrigatórios ausentes para consulta da transação.' };
  }

  const fetchFn: FetchLike = params.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PAYOUT_REQUEST_TIMEOUT_MS);

  try {
    const res = await fetchFn(
      `${MERCADOPAGO_API_BASE}/v1/payouts/${encodeURIComponent(payoutId)}/transactions/${encodeURIComponent(transactionId)}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          'X-test-token': params.environment === 'test' ? 'true' : 'false',
        },
        signal: controller.signal,
      },
    );
    const rawText = await res.text();
    if (!res.ok) {
      return {
        ok: false,
        statusCode: res.status,
        error: parseMpErrorMessage(rawText, res.status),
      };
    }

    const parsed = JSON.parse(rawText) as {
      id?: string;
      external_reference?: string;
      status?: string;
      status_detail?: string;
      amount?: { value?: number; currency?: string };
      created_date?: string;
      last_update_date?: string;
    };

    return {
      ok: true,
      transaction: {
        id: String(parsed.id || transactionId),
        payoutId,
        externalReference: String(parsed.external_reference || ''),
        status: String(parsed.status || 'pending'),
        statusDetail: typeof parsed.status_detail === 'string' ? parsed.status_detail : null,
        amountValue: typeof parsed.amount?.value === 'number' ? parsed.amount.value : null,
        currency: typeof parsed.amount?.currency === 'string' ? parsed.amount.currency : null,
        createdDate: typeof parsed.created_date === 'string' ? parsed.created_date : null,
        lastUpdateDate: typeof parsed.last_update_date === 'string' ? parsed.last_update_date : null,
      },
    };
  } catch {
    return {
      ok: false,
      statusCode: 504,
      error: 'Erro ao consultar transação do Payout no Mercado Pago.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export function describeMercadoPagoPayoutStatusDetail(
  status: string,
  statusDetail: string | null | undefined,
): string {
  const detail = String(statusDetail || '').toLowerCase();
  if (detail === 'accredited' || detail === 'approved' || status === 'processed') {
    return 'Transferência PIX creditada ao destinatário com sucesso.';
  }
  if (detail === 'in_progress' || detail === 'pending_authorized' || detail === 'pending_bank') {
    return 'Transferência PIX em processamento pelo Mercado Pago / rede bancária.';
  }
  switch (detail) {
    case 'invalid_chave_pix':
      return 'Chave PIX inválida ou não encontrada no DICT.';
    case 'missing_pix_alias':
      return 'Parâmetro obrigatório da chave PIX ausente ou incompatível.';
    case 'insufficient_funds':
      return 'Saldo insuficiente na conta Mercado Pago de origem.';
    case 'high_risk':
      return 'Transferência bloqueada pela análise antifraude / risco.';
    case 'by_bank':
      return 'Transferência recusada pelo banco destinatário.';
    case 'incomplete_recipient_data':
      return 'Dados do destinatário incompletos.';
    case 'downstream_service_unavailable':
      return 'Serviço PIX bancário temporariamente indisponível.';
    case 'processing_cancelled':
      return 'Processamento do payout cancelado.';
    default:
      return detail ? `Detalhe Mercado Pago: ${detail}` : `Status Mercado Pago: ${status}`;
  }
}

/**
 * Maps official Mercado Pago Payouts transaction status + status_detail to our withdrawal lifecycle:
 * - success + accredited (or processed) -> 'paid'
 * - success + in_progress -> STILL 'processing' (per official MP docs)
 * - created / pending / approved / in_process / transaction_in_process -> 'processing'
 * - error / failed / rejected / canceled / refunded -> 'rejected'
 */
export function mapMercadoPagoTransactionToWithdrawalState(
  rawStatus: string | null | undefined,
  rawStatusDetail?: string | null | undefined,
): {
  withdrawalStatus: PartnerWithdrawalStatus;
  failureMessage: string | null;
} {
  const status = String(rawStatus || '').trim().toLowerCase();
  const detail = String(rawStatusDetail || '').trim().toLowerCase();

  if (status === 'processed') {
    return { withdrawalStatus: 'paid', failureMessage: null };
  }

  if (status === 'success') {
    if (detail === 'in_progress') {
      return { withdrawalStatus: 'processing', failureMessage: null };
    }
    if (!detail || detail === 'accredited' || detail === 'approved') {
      return { withdrawalStatus: 'paid', failureMessage: null };
    }
  }

  if (
    status === 'error' ||
    status === 'failed' ||
    status === 'rejected' ||
    status === 'canceled' ||
    status === 'cancelled' ||
    status === 'refunded'
  ) {
    return {
      withdrawalStatus: 'rejected',
      failureMessage: describeMercadoPagoPayoutStatusDetail(status, detail),
    };
  }

  return { withdrawalStatus: 'processing', failureMessage: null };
}

/**
 * Tests Mercado Pago credentials in Homologation (Test) or Production and explicitly verifies
 * whether the account has access to the Payouts API (distinguishing 401 vs 403 forbidden vs active).
 */
export async function testMercadoPagoPayoutsConnection(params: {
  environment: MercadoPagoPayoutEnvironment;
  accessToken: string;
  runSandboxPayoutTest?: boolean;
  sandboxNotificationUrl?: string;
  fetchImpl?: FetchLike;
}): Promise<MercadoPagoPayoutsConnectionTestResult> {
  const checkedAt = Date.now();
  const token = String(params.accessToken || '').trim();
  if (!token) {
    return {
      ok: false,
      environment: params.environment,
      connectionStatus: 'not_configured',
      payoutsAccessVerified: false,
      httpStatus: 400,
      message: `Configure o Access Token de ${params.environment === 'test' ? 'Homologação (Teste)' : 'Produção'} antes de testar.`,
      checkedAt,
    };
  }

  const fetchFn: FetchLike = params.fetchImpl ?? fetch;

  // Step 1: Validate Bearer token identity on /users/me
  const meController = new AbortController();
  const meTimer = setTimeout(() => meController.abort(), PAYOUT_REQUEST_TIMEOUT_MS);
  let accountId: string | undefined;
  let accountEmail: string | undefined;

  try {
    const meRes = await fetchFn(`${MERCADOPAGO_API_BASE}/users/me`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      signal: meController.signal,
    });
    if (meRes.status === 401) {
      return {
        ok: false,
        environment: params.environment,
        connectionStatus: 'invalid_credentials',
        payoutsAccessVerified: false,
        httpStatus: 401,
        message: 'Access Token inválido ou revogado pelo Mercado Pago (HTTP 401).',
        checkedAt,
      };
    }
    if (meRes.ok) {
      const meJson = (await meRes.json().catch(() => null)) as {
        id?: string | number;
        email?: string;
      } | null;
      if (meJson?.id !== undefined) accountId = String(meJson.id);
      if (typeof meJson?.email === 'string') accountEmail = meJson.email;
    }
  } catch {
    return {
      ok: false,
      environment: params.environment,
      connectionStatus: 'error',
      payoutsAccessVerified: false,
      httpStatus: 504,
      message: 'Falha ao conectar com api.mercadopago.com para validar credenciais.',
      checkedAt,
    };
  } finally {
    clearTimeout(meTimer);
  }

  // Step 2: Probe GET /v1/payouts/{nonexistent} with X-test-token to detect 403 Payouts Permission Error
  const probeController = new AbortController();
  const probeTimer = setTimeout(() => probeController.abort(), PAYOUT_REQUEST_TIMEOUT_MS);
  try {
    const probeRes = await fetchFn(
      `${MERCADOPAGO_API_BASE}/v1/payouts/POP00000000000000000000000000`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          'X-test-token': params.environment === 'test' ? 'true' : 'false',
        },
        signal: probeController.signal,
      },
    );
    const probeText = await probeRes.text();

    if (probeRes.status === 401) {
      return {
        ok: false,
        environment: params.environment,
        connectionStatus: 'invalid_credentials',
        payoutsAccessVerified: false,
        httpStatus: 401,
        accountId,
        accountEmail,
        message: 'Credencial sem autorização para consultar /v1/payouts (HTTP 401).',
        checkedAt,
      };
    }

    if (probeRes.status === 403) {
      return {
        ok: false,
        environment: params.environment,
        connectionStatus: 'payouts_forbidden',
        payoutsAccessVerified: false,
        httpStatus: 403,
        accountId,
        accountEmail,
        message:
          'Conta autenticada, porém sem acesso habilitado à API Mercado Pago Payouts (HTTP 403 Forbidden). Solicite a liberação comercial do produto Payouts junto ao Mercado Pago.',
        checkedAt,
      };
    }

    // 404 (not found for dummy ID) or 200 proves Payouts endpoint permission is granted!
    const connectedStatus: MercadoPagoPayoutConnectionStatus =
      params.environment === 'test' ? 'connected_sandbox' : 'connected_production';

    if (params.environment === 'test' && params.runSandboxPayoutTest) {
      const testRefId = `sandbox_probe_${checkedAt}`;
      const sandboxRes = await createMercadoPagoPixPayout({
        withdrawalId: testRefId,
        idempotencyKey: crypto.randomUUID(),
        amountCents: 100,
        pixKeyType: 'cpf',
        pixKey: '11144477735',
        description: 'Teste homologacao Level Up Live Payouts',
        notificationUrl: params.sandboxNotificationUrl,
        environment: 'test',
        accessToken: token,
        fetchImpl: fetchFn,
      });

      if (!sandboxRes.ok) {
        return {
          ok: false,
          environment: 'test',
          connectionStatus:
            sandboxRes.mpErrorCode === 'payouts_forbidden'
              ? 'payouts_forbidden'
              : sandboxRes.mpErrorCode === 'invalid_credentials'
                ? 'invalid_credentials'
                : 'error',
          payoutsAccessVerified: sandboxRes.mpErrorCode !== 'payouts_forbidden' && sandboxRes.statusCode !== 401,
          httpStatus: sandboxRes.statusCode,
          accountId,
          accountEmail,
          message: `Erro no disparo de homologação POST /v1/payouts: ${sandboxRes.error}`,
          checkedAt,
        };
      }

      const batchCheck = await getMercadoPagoPayoutById({
        payoutId: sandboxRes.payoutId,
        accessToken: token,
        environment: 'test',
        fetchImpl: fetchFn,
      });

      return {
        ok: true,
        environment: 'test',
        connectionStatus: 'connected_sandbox',
        payoutsAccessVerified: true,
        httpStatus: 202,
        accountId,
        accountEmail,
        sandboxPayoutId: sandboxRes.payoutId,
        sandboxTransactionId: sandboxRes.transactionId ?? undefined,
        sandboxStatus: batchCheck.ok ? batchCheck.payout.status : sandboxRes.status,
        message: `Homologação aprovada! POST /v1/payouts retornou 202 (Payout ${sandboxRes.payoutId}).`,
        checkedAt,
      };
    }

    if (probeRes.status !== 200 && probeRes.status !== 404) {
      const errDetail = parseMpErrorMessage(probeText, probeRes.status);
      return {
        ok: false,
        environment: params.environment,
        connectionStatus: 'error',
        payoutsAccessVerified: false,
        httpStatus: probeRes.status,
        accountId,
        accountEmail,
        message: `Resposta inesperada ao verificar API Payouts (HTTP ${probeRes.status}): ${errDetail}`,
        checkedAt,
      };
    }

    return {
      ok: true,
      environment: params.environment,
      connectionStatus: connectedStatus,
      payoutsAccessVerified: true,
      httpStatus: 200,
      accountId,
      accountEmail,
      message:
        params.environment === 'test'
          ? 'Conexão em Homologação validada! A conta possui acesso liberado à API Mercado Pago Payouts.'
          : 'Conexão em Produção validada! A conta possui acesso liberado à API Mercado Pago Payouts.',
      checkedAt,
    };
  } catch {
    return {
      ok: false,
      environment: params.environment,
      connectionStatus: 'error',
      payoutsAccessVerified: false,
      httpStatus: 504,
      accountId,
      accountEmail,
      message: 'Falha de rede ou timeout ao consultar endpoint /v1/payouts no Mercado Pago.',
      checkedAt,
    };
  } finally {
    clearTimeout(probeTimer);
  }
}
