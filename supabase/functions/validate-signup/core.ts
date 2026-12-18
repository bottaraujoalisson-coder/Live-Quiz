import {
  extractDomainCandidates,
  isInStaticDisposableBlocklist,
} from './disposableDomains.ts';

export type SignupValidationMode = 'validate_only' | 'create_user';
export type AuthValidationFlow = 'signup' | 'login';

export interface ValidateSignupPayload {
  email: string;
  recaptchaToken: string;
  deviceFingerprint?: string;
  flow?: AuthValidationFlow;
  recaptchaAction?: string;
  mode?: SignupValidationMode;
  password?: string;
  displayName?: string;
  reserveEmailHash?: boolean;
  userAgent?: string;
}

export interface NormalizedEmailResult {
  /** E-mail sanitizado preservando a caixa postal original (usado para entrega/criação de conta). */
  sanitizedEmail: string;
  /** E-mail canônico sem espaços, em minúsculo, sem pontos e sem sufixo `+tag` na parte local (usado para hash anti-abuso). */
  canonicalEmail: string;
  localPartCanonical: string;
  domain: string;
}

export interface RateLimitResult {
  allowed: boolean;
  attempts: number;
  remaining: number;
  retryAfterSeconds: number;
  resetAt: string;
}

export interface DeviceEmailRiskResult {
  action: 'allow' | 'challenge' | 'block';
  reasonCode: string;
  emailAlreadyClaimed: boolean;
  isKnownPair: boolean;
  deviceOtherAccounts: number;
  challengeType: string | null;
}

export interface RecaptchaAssessmentResult {
  ok: boolean;
  score: number | null;
  reasons: string[];
  action: string | null;
  invalidReason: string | null;
  errorCode?:
    | 'RECAPTCHA_TOKEN_INVALID'
    | 'RECAPTCHA_ACTION_MISMATCH'
    | 'RECAPTCHA_LOW_SCORE'
    | 'RECAPTCHA_UNAVAILABLE'
    | 'RECAPTCHA_MISCONFIGURED';
}

export interface SignupAuditEntry {
  emailHash: string | null;
  deviceFingerprintHash: string | null;
  ipHash: string;
  flow: AuthValidationFlow;
  decision: 'allowed' | 'challenged' | 'blocked' | 'error';
  reasonCode: string;
  recaptchaScore: number | null;
  recaptchaReasons: string[];
  mode: SignupValidationMode;
}

export interface CreateUserInput {
  email: string;
  password: string;
  displayName?: string;
  emailHash: string;
  deviceFingerprintHash: string | null;
  recaptchaScore: number;
  eligibleForFreeLive: boolean;
}

export interface CreateUserResult {
  ok: boolean;
  userId?: string;
  statusCode?: number;
  errorCode?: string;
  errorMessage?: string;
}

export interface UpsertUserDeviceInput {
  deviceFingerprintHash: string;
  emailHash: string;
  userId: string | null;
  ipHash: string;
  flow: AuthValidationFlow;
  trustStatus: 'trusted' | 'suspicious' | 'challenged' | 'blocked';
  riskFlags: string[];
}

export interface SignupGuardStore {
  checkRateLimit(
    ipHash: string,
    params: { maxAttempts: number; windowSeconds: number; blockSeconds: number },
  ): Promise<RateLimitResult>;
  isDisposableDomainInDb(domainCandidates: string[]): Promise<boolean>;
  hasClaimedEmailHash(emailHash: string): Promise<boolean>;
  evaluateDeviceEmailRisk(params: {
    emailHash: string;
    deviceFingerprintHash: string | null;
    flow: AuthValidationFlow;
    challengeThreshold: number;
    blockThreshold: number;
  }): Promise<DeviceEmailRiskResult>;
  upsertUserDevice(input: UpsertUserDeviceInput): Promise<void>;
  reserveEmailHash(
    emailHash: string,
    recaptchaScore: number,
    deviceFingerprintHash: string | null,
    metadata: Record<string, unknown>,
  ): Promise<{ ok: true } | { ok: false; conflict: boolean; error?: string }>;
  releaseEmailHash(emailHash: string): Promise<void>;
  attachAccountToEmailHash(emailHash: string, accountId: string): Promise<void>;
  createUser(input: CreateUserInput): Promise<CreateUserResult>;
  writeAuditLog(entry: SignupAuditEntry): Promise<void>;
}

export interface SignupGuardConfig {
  /** Segredo (pepper) para HMAC-SHA-256 de e-mails, fingerprints de dispositivo e IPs. */
  hashPepper: string;
  /** Segredo opcional para assinar o comprovante de validação no modo `validate_only`. */
  validationSigningSecret?: string;
  validationProofTtlSeconds: number;
  /** Google Cloud reCAPTCHA Enterprise */
  recaptchaProjectId: string;
  recaptchaSiteKey: string;
  recaptchaApiKey?: string;
  recaptchaAccessToken?: string;
  recaptchaExpectedAction: string;
  recaptchaMinScore: number;
  /** Score mínimo reforçado quando o dispositivo é suspeito (multi-conta). */
  recaptchaChallengeMinScore: number;
  recaptchaTimeoutMs: number;
  /** Limites de multi-conta por dispositivo */
  requireDeviceFingerprint: boolean;
  deviceChallengeAccountThreshold: number;
  deviceBlockAccountThreshold: number;
  /** Limitação de tentativas por IP */
  rateLimitMaxAttempts: number;
  rateLimitWindowSeconds: number;
  rateLimitBlockSeconds: number;
  rateLimitFailClosed: boolean;
  allowedOrigins: string[];
  maxBodyBytes: number;
  fetchFn?: typeof fetch;
  nowMs?: () => number;
}

export interface SignupGuardDeps {
  store: SignupGuardStore;
  config: SignupGuardConfig;
  memoryFallbackLimiter?: InMemoryIpRateLimiter;
}

const EMAIL_LOCAL_REGEX = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/;
const EMAIL_DOMAIN_REGEX = /^(?=.{3,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const IPV4_REGEX = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/;
const IPV6_REGEX = /^[0-9a-f:]+$/i;

const CANONICAL_DOMAIN_ALIASES: Record<string, string> = {
  'googlemail.com': 'gmail.com',
};

const TEXT_ENCODER = new TextEncoder();

export class InMemoryIpRateLimiter {
  private readonly buckets = new Map<
    string,
    { attempts: number; windowStartMs: number; blockedUntilMs: number }
  >();

  check(
    ipHash: string,
    params: { maxAttempts: number; windowSeconds: number; blockSeconds: number },
    nowMs = Date.now(),
  ): RateLimitResult {
    const windowMs = params.windowSeconds * 1000;
    const blockMs = params.blockSeconds * 1000;
    const existing = this.buckets.get(ipHash);

    if (existing && existing.blockedUntilMs > nowMs) {
      return {
        allowed: false,
        attempts: existing.attempts,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((existing.blockedUntilMs - nowMs) / 1000)),
        resetAt: new Date(existing.blockedUntilMs).toISOString(),
      };
    }

    if (
      !existing ||
      existing.windowStartMs + windowMs <= nowMs ||
      (existing.blockedUntilMs > 0 && existing.blockedUntilMs <= nowMs)
    ) {
      this.buckets.set(ipHash, {
        attempts: 1,
        windowStartMs: nowMs,
        blockedUntilMs: 0,
      });
      this.pruneIfNeeded(nowMs, windowMs);
      return {
        allowed: true,
        attempts: 1,
        remaining: Math.max(0, params.maxAttempts - 1),
        retryAfterSeconds: 0,
        resetAt: new Date(nowMs + windowMs).toISOString(),
      };
    }

    const nextAttempts = existing.attempts + 1;
    if (nextAttempts > params.maxAttempts) {
      const blockedUntilMs = nowMs + blockMs;
      existing.attempts = nextAttempts;
      existing.blockedUntilMs = blockedUntilMs;
      return {
        allowed: false,
        attempts: nextAttempts,
        remaining: 0,
        retryAfterSeconds: params.blockSeconds,
        resetAt: new Date(blockedUntilMs).toISOString(),
      };
    }

    existing.attempts = nextAttempts;
    return {
      allowed: true,
      attempts: nextAttempts,
      remaining: Math.max(0, params.maxAttempts - nextAttempts),
      retryAfterSeconds: 0,
      resetAt: new Date(existing.windowStartMs + windowMs).toISOString(),
    };
  }

  private pruneIfNeeded(nowMs: number, windowMs: number): void {
    if (this.buckets.size <= 2000) return;
    for (const [key, value] of this.buckets.entries()) {
      if (value.blockedUntilMs <= nowMs && value.windowStartMs + windowMs <= nowMs) {
        this.buckets.delete(key);
      }
    }
  }
}

export function normalizeEmailForAntiAbuse(
  rawEmail: string,
): { ok: true; data: NormalizedEmailResult } | { ok: false; error: string } {
  if (typeof rawEmail !== 'string') {
    return { ok: false, error: 'Informe um endereço de e-mail válido.' };
  }

  const compact = rawEmail.normalize('NFKC').replace(/\s+/g, '').toLowerCase();
  if (!compact || compact.length > 254) {
    return { ok: false, error: 'Informe um endereço de e-mail válido.' };
  }

  const atIndex = compact.indexOf('@');
  if (atIndex <= 0 || atIndex !== compact.lastIndexOf('@')) {
    return { ok: false, error: 'Formato de e-mail inválido.' };
  }

  const rawLocal = compact.slice(0, atIndex);
  const rawDomain = compact.slice(atIndex + 1);

  if (
    rawLocal.length === 0 ||
    rawLocal.length > 64 ||
    rawLocal.startsWith('.') ||
    rawLocal.endsWith('.') ||
    rawLocal.includes('..') ||
    !EMAIL_LOCAL_REGEX.test(rawLocal)
  ) {
    return { ok: false, error: 'Formato de e-mail inválido.' };
  }

  if (!EMAIL_DOMAIN_REGEX.test(rawDomain)) {
    return { ok: false, error: 'Domínio de e-mail inválido.' };
  }

  const canonicalDomain = CANONICAL_DOMAIN_ALIASES[rawDomain] ?? rawDomain;
  const localWithoutTag = rawLocal.split('+')[0];
  // Only Gmail ignores dots in the local-part; other providers treat dots as distinct mailboxes
  const localPartCanonical =
    canonicalDomain === 'gmail.com' ? localWithoutTag.replace(/\./g, '') : localWithoutTag;

  if (!localPartCanonical) {
    return { ok: false, error: 'Formato de e-mail inválido.' };
  }

  return {
    ok: true,
    data: {
      sanitizedEmail: `${rawLocal}@${rawDomain}`,
      canonicalEmail: `${localPartCanonical}@${canonicalDomain}`,
      localPartCanonical,
      domain: canonicalDomain,
    },
  };
}

export function normalizeDeviceFingerprint(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/\s+/g, '').slice(0, 256);
  if (cleaned.length < 8) return null;
  return cleaned;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

/**
 * Calcula hash criptográfico (HMAC-SHA-256 quando `pepper` está definido; SHA-256 caso contrário)
 * com separação de domínio (`email:`, `device:`, `ip:`).
 */
export async function computeSensitiveHash(
  namespace: 'email' | 'ip' | 'device',
  value: string,
  pepper: string,
): Promise<string> {
  const payload = TEXT_ENCODER.encode(`${namespace}:${value}`);
  if (pepper && pepper.trim().length > 0) {
    const key = await crypto.subtle.importKey(
      'raw',
      TEXT_ENCODER.encode(pepper),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    const sig = await crypto.subtle.sign('HMAC', key, payload);
    return bytesToHex(new Uint8Array(sig));
  }
  const digest = await crypto.subtle.digest('SHA-256', payload);
  return bytesToHex(new Uint8Array(digest));
}

export async function signValidationProof(
  claims: {
    emailHash: string;
    deviceFingerprintHash: string | null;
    eligibleForFreeLive: boolean;
    recaptchaScore: number;
    iat: number;
    exp: number;
  },
  secret: string,
): Promise<string> {
  const payloadB64 = base64UrlEncode(TEXT_ENCODER.encode(JSON.stringify(claims)));
  const key = await crypto.subtle.importKey(
    'raw',
    TEXT_ENCODER.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, TEXT_ENCODER.encode(payloadB64));
  return `${payloadB64}.${base64UrlEncode(new Uint8Array(sig))}`;
}

function sanitizeIpCandidate(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/^\[|\]$/g, '');
  if (!trimmed || trimmed.length > 45) return null;
  if (IPV4_REGEX.test(trimmed)) return trimmed;
  if (trimmed.includes(':') && IPV6_REGEX.test(trimmed)) return trimmed.toLowerCase();
  return null;
}

export function extractClientIp(headers: Headers): string {
  const cfIp = sanitizeIpCandidate(headers.get('cf-connecting-ip'));
  if (cfIp) return cfIp;

  const realIp = sanitizeIpCandidate(headers.get('x-real-ip'));
  if (realIp) return realIp;

  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0] ?? '';
    const parsed = sanitizeIpCandidate(first);
    if (parsed) return parsed;
  }

  return 'unknown';
}

export async function verifyRecaptchaEnterprise(params: {
  token: string;
  expectedAction: string;
  clientIp: string;
  userAgent: string;
  minScoreOverride?: number;
  config: Pick<
    SignupGuardConfig,
    | 'recaptchaProjectId'
    | 'recaptchaSiteKey'
    | 'recaptchaApiKey'
    | 'recaptchaAccessToken'
    | 'recaptchaMinScore'
    | 'recaptchaTimeoutMs'
    | 'fetchFn'
  >;
}): Promise<RecaptchaAssessmentResult> {
  const { config } = params;
  const effectiveMinScore = params.minScoreOverride ?? config.recaptchaMinScore;

  if (
    !config.recaptchaProjectId ||
    !config.recaptchaSiteKey ||
    (!config.recaptchaApiKey && !config.recaptchaAccessToken)
  ) {
    return {
      ok: false,
      score: null,
      reasons: [],
      action: null,
      invalidReason: null,
      errorCode: 'RECAPTCHA_MISCONFIGURED',
    };
  }

  const baseUrl = `https://recaptchaenterprise.googleapis.com/v1/projects/${encodeURIComponent(
    config.recaptchaProjectId,
  )}/assessments`;
  const url = config.recaptchaApiKey
    ? `${baseUrl}?key=${encodeURIComponent(config.recaptchaApiKey)}`
    : baseUrl;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (config.recaptchaAccessToken && !config.recaptchaApiKey) {
    headers.Authorization = `Bearer ${config.recaptchaAccessToken}`;
  }

  const eventPayload: Record<string, string> = {
    token: params.token,
    siteKey: config.recaptchaSiteKey,
    expectedAction: params.expectedAction,
  };
  if (params.clientIp && params.clientIp !== 'unknown') {
    eventPayload.userIpAddress = params.clientIp;
  }
  if (params.userAgent) {
    eventPayload.userAgent = params.userAgent.slice(0, 512);
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), Math.max(1000, config.recaptchaTimeoutMs));
  const fetchImpl = config.fetchFn ?? fetch;

  try {
    const response = await fetchImpl(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ event: eventPayload }),
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        ok: false,
        score: null,
        reasons: [],
        action: null,
        invalidReason: null,
        errorCode: 'RECAPTCHA_UNAVAILABLE',
      };
    }

    const data = (await response.json()) as {
      tokenProperties?: {
        valid?: boolean;
        invalidReason?: string;
        action?: string;
      };
      riskAnalysis?: {
        score?: number;
        reasons?: string[];
      };
    };

    const valid = Boolean(data?.tokenProperties?.valid);
    const invalidReason =
      typeof data?.tokenProperties?.invalidReason === 'string'
        ? data.tokenProperties.invalidReason
        : null;
    const action =
      typeof data?.tokenProperties?.action === 'string' ? data.tokenProperties.action : null;
    const score =
      typeof data?.riskAnalysis?.score === 'number' && Number.isFinite(data.riskAnalysis.score)
        ? Number(data.riskAnalysis.score.toFixed(2))
        : null;
    const reasons = Array.isArray(data?.riskAnalysis?.reasons)
      ? data.riskAnalysis.reasons.filter((r): r is string => typeof r === 'string')
      : [];

    if (!valid) {
      return {
        ok: false,
        score,
        reasons,
        action,
        invalidReason,
        errorCode: 'RECAPTCHA_TOKEN_INVALID',
      };
    }

    if (params.expectedAction && action !== params.expectedAction) {
      return {
        ok: false,
        score,
        reasons,
        action,
        invalidReason,
        errorCode: 'RECAPTCHA_ACTION_MISMATCH',
      };
    }

    if (score === null || score < effectiveMinScore) {
      return {
        ok: false,
        score,
        reasons,
        action,
        invalidReason,
        errorCode: 'RECAPTCHA_LOW_SCORE',
      };
    }

    return {
      ok: true,
      score,
      reasons,
      action,
      invalidReason: null,
    };
  } catch {
    return {
      ok: false,
      score: null,
      reasons: [],
      action: null,
      invalidReason: null,
      errorCode: 'RECAPTCHA_UNAVAILABLE',
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

function resolveCorsHeaders(req: Request, allowedOrigins: string[]): Record<string, string> {
  const requestOrigin = req.headers.get('origin') ?? '';
  let allowOrigin = '*';

  if (allowedOrigins.length > 0 && !allowedOrigins.includes('*')) {
    allowOrigin = allowedOrigins.includes(requestOrigin) ? requestOrigin : allowedOrigins[0];
  } else if (requestOrigin) {
    allowOrigin = requestOrigin;
  }

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  corsHeaders: Record<string, string>,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...corsHeaders,
      ...(extraHeaders ?? {}),
    },
  });
}

async function safeWriteAudit(store: SignupGuardStore, entry: SignupAuditEntry): Promise<void> {
  try {
    await store.writeAuditLog(entry);
  } catch {
    // Falha de auditoria não deve mascarar a decisão de segurança principal
  }
}

export async function handleValidateSignupRequest(
  req: Request,
  deps: SignupGuardDeps,
): Promise<Response> {
  const { store, config } = deps;
  const nowMs = config.nowMs ?? Date.now;
  const corsHeaders = resolveCorsHeaders(req, config.allowedOrigins);

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse(
      { ok: false, code: 'METHOD_NOT_ALLOWED', error: 'Use o método POST.' },
      405,
      corsHeaders,
    );
  }

  // 1. Limitação de tentativas por IP (sempre antes de chamadas externas ou persistência)
  const clientIp = extractClientIp(req.headers);
  const ipHash = await computeSensitiveHash('ip', clientIp, config.hashPepper);

  let rateLimit: RateLimitResult;
  try {
    rateLimit = await store.checkRateLimit(ipHash, {
      maxAttempts: config.rateLimitMaxAttempts,
      windowSeconds: config.rateLimitWindowSeconds,
      blockSeconds: config.rateLimitBlockSeconds,
    });
  } catch {
    if (config.rateLimitFailClosed || !deps.memoryFallbackLimiter) {
      await safeWriteAudit(store, {
        emailHash: null,
        deviceFingerprintHash: null,
        ipHash,
        flow: 'signup',
        decision: 'error',
        reasonCode: 'RATE_LIMIT_UNAVAILABLE',
        recaptchaScore: null,
        recaptchaReasons: [],
        mode: 'validate_only',
      });
      return jsonResponse(
        {
          ok: false,
          code: 'RATE_LIMIT_UNAVAILABLE',
          error: 'Serviço de proteção temporariamente indisponível. Tente novamente em instantes.',
        },
        503,
        corsHeaders,
      );
    }
    rateLimit = deps.memoryFallbackLimiter.check(
      ipHash,
      {
        maxAttempts: config.rateLimitMaxAttempts,
        windowSeconds: config.rateLimitWindowSeconds,
        blockSeconds: config.rateLimitBlockSeconds,
      },
      nowMs(),
    );
  }

  const rateLimitHeaders: Record<string, string> = {
    'X-RateLimit-Limit': String(config.rateLimitMaxAttempts),
    'X-RateLimit-Remaining': String(rateLimit.remaining),
    'X-RateLimit-Reset': rateLimit.resetAt,
  };

  if (!rateLimit.allowed) {
    await safeWriteAudit(store, {
      emailHash: null,
      deviceFingerprintHash: null,
      ipHash,
      flow: 'signup',
      decision: 'blocked',
      reasonCode: 'RATE_LIMIT_EXCEEDED',
      recaptchaScore: null,
      recaptchaReasons: [],
      mode: 'validate_only',
    });
    return jsonResponse(
      {
        ok: false,
        code: 'RATE_LIMIT_EXCEEDED',
        error: 'Muitas tentativas a partir deste IP. Aguarde antes de tentar novamente.',
        retryAfterSeconds: rateLimit.retryAfterSeconds,
      },
      429,
      corsHeaders,
      {
        ...rateLimitHeaders,
        'Retry-After': String(rateLimit.retryAfterSeconds),
      },
    );
  }

  // 2. Leitura segura e validação do payload
  let rawBodyText = '';
  try {
    rawBodyText = await req.text();
  } catch {
    return jsonResponse(
      { ok: false, code: 'INVALID_BODY', error: 'Não foi possível ler o corpo da requisição.' },
      400,
      corsHeaders,
      rateLimitHeaders,
    );
  }

  if (TEXT_ENCODER.encode(rawBodyText).byteLength > config.maxBodyBytes) {
    return jsonResponse(
      { ok: false, code: 'PAYLOAD_TOO_LARGE', error: 'Payload excede o limite permitido.' },
      413,
      corsHeaders,
      rateLimitHeaders,
    );
  }

  let parsedBody: Record<string, unknown>;
  try {
    const json = JSON.parse(rawBodyText);
    if (!json || typeof json !== 'object' || Array.isArray(json)) {
      throw new Error('JSON must be an object');
    }
    parsedBody = json as Record<string, unknown>;
  } catch {
    return jsonResponse(
      { ok: false, code: 'INVALID_JSON', error: 'Corpo JSON inválido.' },
      400,
      corsHeaders,
      rateLimitHeaders,
    );
  }

  const rawEmail = typeof parsedBody.email === 'string' ? parsedBody.email : '';
  const recaptchaToken =
    typeof parsedBody.recaptchaToken === 'string'
      ? parsedBody.recaptchaToken.trim()
      : typeof parsedBody.recaptcha_token === 'string'
        ? parsedBody.recaptcha_token.trim()
        : '';

  const rawDeviceFingerprint =
    normalizeDeviceFingerprint(parsedBody.deviceFingerprint) ??
    normalizeDeviceFingerprint(parsedBody.device_fingerprint) ??
    normalizeDeviceFingerprint(req.headers.get('x-device-fingerprint'));

  const flow: AuthValidationFlow = parsedBody.flow === 'login' ? 'login' : 'signup';
  const mode: SignupValidationMode =
    flow === 'signup' && parsedBody.mode === 'create_user' ? 'create_user' : 'validate_only';
  // Security: never allow client to override expected reCAPTCHA action; strictly bind to server flow
  const expectedAction = flow === 'login' ? 'LOGIN' : config.recaptchaExpectedAction;

  const password = typeof parsedBody.password === 'string' ? parsedBody.password : '';
  const displayName =
    typeof parsedBody.displayName === 'string' ? parsedBody.displayName.trim() : undefined;
  // Security: only reserve email_hash during real user creation (prevents unauthenticated DoS lockouts via validate_only)
  const reserveEmailHash = flow === 'signup' && mode === 'create_user';

  if (config.requireDeviceFingerprint && !rawDeviceFingerprint) {
    return jsonResponse(
      {
        ok: false,
        code: 'MISSING_DEVICE_FINGERPRINT',
        error: 'Identificador de dispositivo ausente. Recarregue a página e tente novamente.',
      },
      400,
      corsHeaders,
      rateLimitHeaders,
    );
  }

  const deviceFingerprintHash = rawDeviceFingerprint
    ? await computeSensitiveHash('device', rawDeviceFingerprint, config.hashPepper)
    : null;

  if (!recaptchaToken || recaptchaToken.length < 10) {
    await safeWriteAudit(store, {
      emailHash: null,
      deviceFingerprintHash,
      ipHash,
      flow,
      decision: 'blocked',
      reasonCode: 'MISSING_RECAPTCHA_TOKEN',
      recaptchaScore: null,
      recaptchaReasons: [],
      mode,
    });
    return jsonResponse(
      {
        ok: false,
        code: 'MISSING_RECAPTCHA_TOKEN',
        error: 'Token do reCAPTCHA ausente ou inválido.',
      },
      400,
      corsHeaders,
      rateLimitHeaders,
    );
  }

  if (mode === 'create_user' && password.length < 8) {
    return jsonResponse(
      {
        ok: false,
        code: 'WEAK_PASSWORD',
        error: 'A senha deve possuir no mínimo 8 caracteres.',
      },
      400,
      corsHeaders,
      rateLimitHeaders,
    );
  }

  // 3. Normalização do e-mail e cálculo do hash (sem persistir PII)
  const normalized = normalizeEmailForAntiAbuse(rawEmail);
  if (!normalized.ok) {
    await safeWriteAudit(store, {
      emailHash: null,
      deviceFingerprintHash,
      ipHash,
      flow,
      decision: 'blocked',
      reasonCode: 'INVALID_EMAIL',
      recaptchaScore: null,
      recaptchaReasons: [],
      mode,
    });
    return jsonResponse(
      { ok: false, code: 'INVALID_EMAIL', error: normalized.error },
      400,
      corsHeaders,
      rateLimitHeaders,
    );
  }

  const { sanitizedEmail, canonicalEmail, domain } = normalized.data;
  const emailHash = await computeSensitiveHash('email', canonicalEmail, config.hashPepper);

  // 4. Bloqueio de e-mails temporários (blocklist em memória + tabela `disposable_email_domains` + subdomínios)
  if (flow === 'signup') {
    const domainCandidates = extractDomainCandidates(domain);
    let isDisposable = isInStaticDisposableBlocklist(domain);
    if (!isDisposable) {
      try {
        isDisposable = await store.isDisposableDomainInDb(domainCandidates);
      } catch {
        isDisposable = false;
      }
    }

    if (isDisposable) {
      await safeWriteAudit(store, {
        emailHash,
        deviceFingerprintHash,
        ipHash,
        flow,
        decision: 'blocked',
        reasonCode: 'DISPOSABLE_EMAIL_BLOCKED',
        recaptchaScore: null,
        recaptchaReasons: [],
        mode,
      });
      return jsonResponse(
        {
          ok: false,
          code: 'DISPOSABLE_EMAIL_BLOCKED',
          error: 'E-mails temporários ou descartáveis não são permitidos para o cadastro.',
        },
        403,
        corsHeaders,
        rateLimitHeaders,
      );
    }
  }

  // 5. Validação conjunta `email_hash` + `device_fingerprint_hash` (duplicidade e multi-conta)
  let risk: DeviceEmailRiskResult;
  try {
    risk = await store.evaluateDeviceEmailRisk({
      emailHash,
      deviceFingerprintHash,
      flow,
      challengeThreshold: config.deviceChallengeAccountThreshold,
      blockThreshold: config.deviceBlockAccountThreshold,
    });
  } catch {
    await safeWriteAudit(store, {
      emailHash,
      deviceFingerprintHash,
      ipHash,
      flow,
      decision: 'error',
      reasonCode: 'RISK_LOOKUP_ERROR',
      recaptchaScore: null,
      recaptchaReasons: [],
      mode,
    });
    return jsonResponse(
      {
        ok: false,
        code: 'VALIDATION_UNAVAILABLE',
        error: 'Não foi possível validar a segurança do dispositivo no momento. Tente novamente.',
      },
      503,
      corsHeaders,
      rateLimitHeaders,
    );
  }

  // Block device-level abuse immediately before calling reCAPTCHA, but defer email-existence
  // disclosure (EMAIL_HASH_ALREADY_USED) until AFTER reCAPTCHA Enterprise passes to prevent email enumeration
  const isDuplicateEmailBlock =
    risk.action === 'block' && risk.reasonCode === 'EMAIL_HASH_ALREADY_USED';

  if (risk.action === 'block' && !isDuplicateEmailBlock) {
    await safeWriteAudit(store, {
      emailHash,
      deviceFingerprintHash,
      ipHash,
      flow,
      decision: 'blocked',
      reasonCode: risk.reasonCode,
      recaptchaScore: null,
      recaptchaReasons: [],
      mode,
    });
    return jsonResponse(
      {
        ok: false,
        code: risk.reasonCode,
        error: 'Múltiplas contas detectadas neste dispositivo. Novo cadastro bloqueado por segurança.',
      },
      403,
      corsHeaders,
      rateLimitHeaders,
    );
  }

  // 6. Avaliação de risco em tempo real via Google reCAPTCHA Enterprise
  // Se o dispositivo foi sinalizado como suspeito (`risk.action === 'challenge'`),
  // exigimos score mais rigoroso (`recaptchaChallengeMinScore`) ou retornamos desafio adicional.
  const isSuspiciousDevice = risk.action === 'challenge';
  const requiredMinScore = isSuspiciousDevice
    ? Math.max(config.recaptchaMinScore, config.recaptchaChallengeMinScore)
    : config.recaptchaMinScore;

  const userAgent =
    typeof parsedBody.userAgent === 'string' && parsedBody.userAgent.trim().length > 0
      ? parsedBody.userAgent.trim()
      : req.headers.get('user-agent') ?? '';

  const recaptcha = await verifyRecaptchaEnterprise({
    token: recaptchaToken,
    expectedAction,
    clientIp,
    userAgent,
    minScoreOverride: requiredMinScore,
    config,
  });

  if (!recaptcha.ok || recaptcha.score === null) {
    const isServerSideFailure =
      recaptcha.errorCode === 'RECAPTCHA_UNAVAILABLE' ||
      recaptcha.errorCode === 'RECAPTCHA_MISCONFIGURED';

    const needsChallenge =
      isSuspiciousDevice && recaptcha.errorCode === 'RECAPTCHA_LOW_SCORE';

    await safeWriteAudit(store, {
      emailHash,
      deviceFingerprintHash,
      ipHash,
      flow,
      decision: isServerSideFailure ? 'error' : needsChallenge ? 'challenged' : 'blocked',
      reasonCode: needsChallenge
        ? 'ADDITIONAL_CHALLENGE_REQUIRED'
        : recaptcha.errorCode ?? 'RECAPTCHA_REJECTED',
      recaptchaScore: recaptcha.score,
      recaptchaReasons: recaptcha.reasons,
      mode,
    });

    if (isServerSideFailure) {
      return jsonResponse(
        {
          ok: false,
          code: recaptcha.errorCode,
          error: 'Não foi possível verificar a segurança do dispositivo agora. Tente novamente.',
        },
        503,
        corsHeaders,
        rateLimitHeaders,
      );
    }

    if (needsChallenge) {
      return jsonResponse(
        {
          ok: false,
          code: 'ADDITIONAL_CHALLENGE_REQUIRED',
          challengeRequired: true,
          challengeType: risk.challengeType ?? 'recaptcha_high_score_or_mfa',
          error:
            'Detectamos outra conta neste dispositivo. Conclua a verificação adicional de segurança (CAPTCHA/MFA) para continuar.',
        },
        403,
        corsHeaders,
        rateLimitHeaders,
      );
    }

    return jsonResponse(
      {
        ok: false,
        code: recaptcha.errorCode ?? 'RECAPTCHA_REJECTED',
        error: 'Verificação de segurança reprovada. Tente novamente em um navegador válido.',
      },
      403,
      corsHeaders,
      rateLimitHeaders,
    );
  }

  // Only reveal duplicate email conflict AFTER reCAPTCHA Enterprise verification succeeds
  if (isDuplicateEmailBlock) {
    await safeWriteAudit(store, {
      emailHash,
      deviceFingerprintHash,
      ipHash,
      flow,
      decision: 'blocked',
      reasonCode: risk.reasonCode,
      recaptchaScore: recaptcha.score,
      recaptchaReasons: recaptcha.reasons,
      mode,
    });
    return jsonResponse(
      {
        ok: false,
        code: risk.reasonCode,
        error: 'Este e-mail já possui cadastro ou já utilizou o benefício de live grátis.',
      },
      409,
      corsHeaders,
      rateLimitHeaders,
    );
  }

  // Dispositivo que já possui outra conta não recebe novo benefício de live grátis
  const eligibleForFreeLive = flow === 'signup' && risk.deviceOtherAccounts === 0;
  const deviceRiskFlags: string[] = [];
  if (risk.deviceOtherAccounts > 0) {
    deviceRiskFlags.push(`multi_account_device:${risk.deviceOtherAccounts}`);
  }
  const trustStatus: 'trusted' | 'suspicious' | 'challenged' = isSuspiciousDevice
    ? 'challenged'
    : risk.deviceOtherAccounts > 0
      ? 'suspicious'
      : 'trusted';

  // 7. Tudo aprovado: reservar hash (se aplicável), vincular dispositivo e prosseguir
  let fingerprintReserved = false;
  if (reserveEmailHash) {
    const reservation = await store.reserveEmailHash(
      emailHash,
      recaptcha.score,
      deviceFingerprintHash,
      {
        mode,
        action: recaptcha.action,
        reasons: recaptcha.reasons,
        deviceOtherAccounts: risk.deviceOtherAccounts,
      },
    );

    if (!reservation.ok) {
      await safeWriteAudit(store, {
        emailHash,
        deviceFingerprintHash,
        ipHash,
        flow,
        decision: reservation.conflict ? 'blocked' : 'error',
        reasonCode: reservation.conflict ? 'EMAIL_HASH_RACE_CONFLICT' : 'FINGERPRINT_SAVE_ERROR',
        recaptchaScore: recaptcha.score,
        recaptchaReasons: recaptcha.reasons,
        mode,
      });

      if (reservation.conflict) {
        return jsonResponse(
          {
            ok: false,
            code: 'EMAIL_HASH_ALREADY_USED',
            error: 'Este e-mail já possui cadastro ou já utilizou o benefício de live grátis.',
          },
          409,
          corsHeaders,
          rateLimitHeaders,
        );
      }

      return jsonResponse(
        {
          ok: false,
          code: 'PERSISTENCE_ERROR',
          error: 'Erro ao registrar proteção anti-abuso do cadastro.',
        },
        503,
        corsHeaders,
        rateLimitHeaders,
      );
    }
    fingerprintReserved = true;
  }

  if (mode === 'create_user') {
    const created = await store.createUser({
      email: sanitizedEmail,
      password,
      displayName,
      emailHash,
      deviceFingerprintHash,
      recaptchaScore: recaptcha.score,
      eligibleForFreeLive,
    });

    if (!created.ok || !created.userId) {
      if (fingerprintReserved) {
        await store.releaseEmailHash(emailHash).catch(() => {});
      }
      await safeWriteAudit(store, {
        emailHash,
        deviceFingerprintHash,
        ipHash,
        flow,
        decision: 'error',
        reasonCode: created.errorCode ?? 'USER_CREATION_FAILED',
        recaptchaScore: recaptcha.score,
        recaptchaReasons: recaptcha.reasons,
        mode,
      });
      return jsonResponse(
        {
          ok: false,
          code: created.errorCode ?? 'USER_CREATION_FAILED',
          error: created.errorMessage ?? 'Não foi possível concluir a criação da conta.',
        },
        created.statusCode ?? 400,
        corsHeaders,
        rateLimitHeaders,
      );
    }

    await store.attachAccountToEmailHash(emailHash, created.userId).catch(() => {});
    if (deviceFingerprintHash) {
      await store
        .upsertUserDevice({
          deviceFingerprintHash,
          emailHash,
          userId: created.userId,
          ipHash,
          flow,
          trustStatus,
          riskFlags: deviceRiskFlags,
        })
        .catch(() => {});
    }

    await safeWriteAudit(store, {
      emailHash,
      deviceFingerprintHash,
      ipHash,
      flow,
      decision: 'allowed',
      reasonCode: 'USER_CREATED',
      recaptchaScore: recaptcha.score,
      recaptchaReasons: recaptcha.reasons,
      mode,
    });

    return jsonResponse(
      {
        ok: true,
        flow,
        mode: 'create_user',
        userId: created.userId,
        emailHash,
        ...(deviceFingerprintHash ? { deviceFingerprintHash } : {}),
        eligibleForFreeLive,
        deviceOtherAccounts: risk.deviceOtherAccounts,
        recaptchaScore: recaptcha.score,
      },
      201,
      corsHeaders,
      rateLimitHeaders,
    );
  }

  // Modo `validate_only` (cadastro ou login): read-only validation — never pollute user_devices without account creation
  const nowSeconds = Math.floor(nowMs() / 1000);
  const validationToken = config.validationSigningSecret
    ? await signValidationProof(
        {
          emailHash,
          deviceFingerprintHash,
          eligibleForFreeLive,
          recaptchaScore: recaptcha.score,
          iat: nowSeconds,
          exp: nowSeconds + config.validationProofTtlSeconds,
        },
        config.validationSigningSecret,
      )
    : undefined;

  await safeWriteAudit(store, {
    emailHash,
    deviceFingerprintHash,
    ipHash,
    flow,
    decision: 'allowed',
    reasonCode: flow === 'login' ? 'LOGIN_VALIDATED' : 'SIGNUP_VALIDATED',
    recaptchaScore: recaptcha.score,
    recaptchaReasons: recaptcha.reasons,
    mode,
  });

  return jsonResponse(
    {
      ok: true,
      flow,
      mode: 'validate_only',
      emailHash,
      ...(deviceFingerprintHash ? { deviceFingerprintHash } : {}),
      eligibleForFreeLive,
      deviceOtherAccounts: risk.deviceOtherAccounts,
      fingerprintReserved,
      recaptchaScore: recaptcha.score,
      ...(validationToken ? { validationToken } : {}),
    },
    200,
    corsHeaders,
    rateLimitHeaders,
  );
}
