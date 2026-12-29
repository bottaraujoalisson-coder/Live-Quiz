import crypto from 'node:crypto';
import type { UserAccountPublic } from '../types/account.ts';
import { isSafeImageUrl, sanitizeUsername } from '../utils/tiktokHelpers.ts';

export const TIKTOK_AUTHORIZE_ENDPOINT = 'https://www.tiktok.com/v2/auth/authorize/';
export const TIKTOK_TOKEN_ENDPOINT = 'https://open.tiktokapis.com/v2/oauth/token/';
export const TIKTOK_USER_INFO_ENDPOINT = 'https://open.tiktokapis.com/v2/user/info/';
export const TIKTOK_LOGIN_SCOPE = 'user.info.basic,user.info.profile';
export const TIKTOK_BASIC_ONLY_SCOPE = 'user.info.basic';
export const TIKTOK_USER_INFO_FULL_FIELDS = 'open_id,union_id,display_name,username,avatar_url';
export const TIKTOK_USER_INFO_BASIC_FIELDS = 'open_id,union_id,display_name,avatar_url';
export const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

const EPHEMERAL_STATE_SECRET = crypto.randomBytes(32).toString('hex');

export interface TikTokOAuthConfig {
  configured: boolean;
  hasClientKey: boolean;
  hasClientSecret: boolean;
  missing: ('TIKTOK_CLIENT_KEY' | 'TIKTOK_CLIENT_SECRET')[];
  clientKey: string;
  clientSecret: string;
  scope: string;
}

function readEnvByNormalizedKey(targetKey: string): string {
  const direct = process.env[targetKey]?.trim();
  if (direct) return direct;
  for (const [key, val] of Object.entries(process.env)) {
    if (key.trim().toUpperCase() === targetKey && typeof val === 'string' && val.trim()) {
      return val.trim();
    }
  }
  return '';
}

export function getTikTokOAuthConfig(): TikTokOAuthConfig {
  const clientKey = readEnvByNormalizedKey('TIKTOK_CLIENT_KEY');
  const clientSecret = readEnvByNormalizedKey('TIKTOK_CLIENT_SECRET');
  const scopeOverride = readEnvByNormalizedKey('TIKTOK_OAUTH_SCOPES');
  const missing: ('TIKTOK_CLIENT_KEY' | 'TIKTOK_CLIENT_SECRET')[] = [];
  if (!clientKey) missing.push('TIKTOK_CLIENT_KEY');
  if (!clientSecret) missing.push('TIKTOK_CLIENT_SECRET');
  return {
    configured: Boolean(clientKey && clientSecret),
    hasClientKey: Boolean(clientKey),
    hasClientSecret: Boolean(clientSecret),
    missing,
    clientKey,
    clientSecret,
    scope: scopeOverride || TIKTOK_LOGIN_SCOPE,
  };
}

export function getOAuthStateSecret(): string {
  return (
    process.env.AUTH_SECRET?.trim() ||
    process.env.TIKTOK_CLIENT_SECRET?.trim() ||
    EPHEMERAL_STATE_SECRET
  );
}

const DEFAULT_CANONICAL_PROD_ORIGIN = 'https://leveluplive.com.br';

function parseValidOriginUrl(raw: string | undefined): URL | null {
  const clean = typeof raw === 'string' ? raw.trim() : '';
  if (!clean || clean === 'MY_APP_URL') return null;
  try {
    const parsed = new URL(clean);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed;
  } catch {
    return null;
  }
}

function isTrustedOriginHost(rawHost: string, appUrlParsed: URL | null): boolean {
  const clean = rawHost.trim().toLowerCase();
  if (!clean || /[\s/\\@?#]/.test(clean) || clean.length > 255) return false;
  const hostname = clean.replace(/:\d+$/, '');
  if (hostname === 'leveluplive.com.br' || hostname === 'www.leveluplive.com.br') {
    return true;
  }
  if (hostname.endsWith('.onrender.com') && /^[a-z0-9-]+\.onrender\.com$/.test(hostname)) {
    return true;
  }
  if (appUrlParsed && hostname === appUrlParsed.hostname.toLowerCase()) {
    return true;
  }
  if (
    process.env.NODE_ENV !== 'production' &&
    (hostname === 'localhost' || hostname === '127.0.0.1')
  ) {
    return true;
  }
  return false;
}

export function resolveTikTokOrigin(input: {
  host?: string;
  proto?: string;
  appUrl?: string;
  port?: string | number;
}): string {
  const appUrlParsed = parseValidOriginUrl(input.appUrl);
  const host = typeof input.host === 'string' ? input.host.trim() : '';
  const rawProto =
    typeof input.proto === 'string' ? input.proto.split(',')[0].trim().toLowerCase() : '';
  const safeProto = rawProto === 'http' || rawProto === 'https' ? rawProto : 'https';

  // In production, always prefer canonical APP_URL when configured to eliminate Host header poisoning
  if (process.env.NODE_ENV === 'production' && appUrlParsed) {
    return appUrlParsed.origin;
  }

  if (host && !host.startsWith('127.0.0.1') && isTrustedOriginHost(host, appUrlParsed)) {
    const inferredProto =
      host.startsWith('localhost') || host.startsWith('127.') ? 'http' : safeProto;
    return `${inferredProto}://${host}`;
  }

  if (appUrlParsed) {
    return appUrlParsed.origin;
  }

  if (process.env.NODE_ENV === 'production') {
    return DEFAULT_CANONICAL_PROD_ORIGIN;
  }

  const port = input.port ?? 3000;
  return `http://localhost:${port}`;
}

export function generatePkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto
    .createHash('sha256')
    .update(codeVerifier, 'ascii')
    .digest('base64url');
  return { codeVerifier, codeChallenge };
}

export const OAUTH_BINDING_COOKIE_NAME = 'tlq_oauth_bind';

export function buildOAuthBindingCookie(
  nonce: string,
  codeVerifier: string,
  secret: string,
  secure: boolean,
): string {
  const payload = `${nonce}.${codeVerifier}`;
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  const value = `${payload}.${sig}`;
  const parts = [
    `${OAUTH_BINDING_COOKIE_NAME}=${value}`,
    'Path=/auth/tiktok',
    'HttpOnly',
    secure ? 'SameSite=None' : 'SameSite=Lax',
    'Max-Age=600',
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

export function buildClearOAuthBindingCookie(secure: boolean): string {
  const parts = [
    `${OAUTH_BINDING_COOKIE_NAME}=`,
    'Path=/auth/tiktok',
    'HttpOnly',
    secure ? 'SameSite=None' : 'SameSite=Lax',
    'Max-Age=0',
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

export function verifyOAuthBindingCookie(
  cookieHeader: string | undefined,
  expectedNonce: string,
  secret: string,
): { ok: true; codeVerifier: string } | { ok: false } {
  if (!cookieHeader || !expectedNonce) return { ok: false };
  const chunks = cookieHeader.split(';');
  let rawValue = '';
  for (const chunk of chunks) {
    const eq = chunk.indexOf('=');
    if (eq <= 0) continue;
    const key = chunk.slice(0, eq).trim();
    if (key === OAUTH_BINDING_COOKIE_NAME) {
      rawValue = chunk.slice(eq + 1).trim();
      break;
    }
  }
  if (!rawValue) return { ok: false };
  const parts = rawValue.split('.');
  if (parts.length !== 3) return { ok: false };
  const [nonce, codeVerifier, sig] = parts;
  if (!nonce || !codeVerifier || !sig || nonce !== expectedNonce) return { ok: false };
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(`${nonce}.${codeVerifier}`)
    .digest('base64url');
  if (sig.length !== expectedSig.length) return { ok: false };
  try {
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) {
      return { ok: false };
    }
    return { ok: true, codeVerifier };
  } catch {
    return { ok: false };
  }
}

export function resolveTikTokRedirectUri(input: {
  explicitRedirectUri?: string;
  host?: string;
  proto?: string;
  appUrl?: string;
  port?: string | number;
}): string {
  const explicit =
    typeof input.explicitRedirectUri === 'string' ? input.explicitRedirectUri.trim() : '';
  if (explicit) {
    try {
      const parsed = new URL(explicit);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.toString();
      }
    } catch {
      // Fall back to resolved origin below
    }
  }

  const origin = resolveTikTokOrigin(input);
  return `${origin.replace(/\/+$/, '')}/auth/tiktok/callback`;
}

function signStatePayload(payload: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(payload).digest('base64url');
}

export function createSignedOAuthState(
  redirectUri: string,
  secret: string,
  now = Date.now(),
  referralCode?: string | null,
): string {
  const nonce = crypto.randomBytes(16).toString('hex');
  const expiresAt = now + OAUTH_STATE_TTL_MS;
  const redirectB64 = Buffer.from(redirectUri, 'utf8').toString('base64url');
  const cleanRef =
    typeof referralCode === 'string' && /^[a-z0-9][a-z0-9_-]{3,23}$/i.test(referralCode.trim())
      ? referralCode.trim().toLowerCase()
      : '';
  const body = cleanRef
    ? `${nonce}.${expiresAt}.${redirectB64}.${cleanRef}`
    : `${nonce}.${expiresAt}.${redirectB64}`;
  const sig = signStatePayload(body, secret);
  return `${body}.${sig}`;
}

export function verifySignedOAuthState(
  rawState: string,
  secret: string,
  now = Date.now(),
):
  | { ok: true; nonce: string; redirectUri: string; referralCode?: string }
  | { ok: false; error: string } {
  if (!rawState || typeof rawState !== 'string') {
    return { ok: false, error: 'Parâmetro state ausente.' };
  }
  const parts = rawState.trim().split('.');
  if (parts.length !== 4 && parts.length !== 5) {
    return { ok: false, error: 'Token state inválido.' };
  }

  const nonce = parts[0];
  const expiresRaw = parts[1];
  const redirectB64 = parts[2];
  const referralCode = parts.length === 5 ? parts[3] : '';
  const sig = parts[parts.length - 1];
  if (!nonce || !expiresRaw || !redirectB64 || !sig) {
    return { ok: false, error: 'Token state malformado.' };
  }

  const body =
    parts.length === 5
      ? `${nonce}.${expiresRaw}.${redirectB64}.${referralCode}`
      : `${nonce}.${expiresRaw}.${redirectB64}`;
  const expectedSig = signStatePayload(body, secret);
  if (sig.length !== expectedSig.length) {
    return { ok: false, error: 'Assinatura do state inválida.' };
  }
  try {
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) {
      return { ok: false, error: 'Assinatura do state divergente.' };
    }
  } catch {
    return { ok: false, error: 'Falha ao validar state.' };
  }

  const expiresAt = Number(expiresRaw);
  if (!Number.isFinite(expiresAt) || now > expiresAt) {
    return { ok: false, error: 'Sessão de login expirada. Tente novamente.' };
  }

  try {
    const redirectUri = Buffer.from(redirectB64, 'base64url').toString('utf8');
    const parsed = new URL(redirectUri);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, error: 'Redirect URI inválido.' };
    }
    return {
      ok: true,
      nonce,
      redirectUri,
      ...(referralCode ? { referralCode } : {}),
    };
  } catch {
    return { ok: false, error: 'Redirect URI malformado.' };
  }
}

export function buildTikTokAuthorizeUrl(params: {
  clientKey: string;
  redirectUri: string;
  state: string;
  scope?: string;
  codeChallenge?: string;
}): string {
  const url = new URL(TIKTOK_AUTHORIZE_ENDPOINT);
  url.searchParams.set('client_key', params.clientKey);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', params.scope || TIKTOK_LOGIN_SCOPE);
  url.searchParams.set('redirect_uri', params.redirectUri);
  url.searchParams.set('state', params.state);
  if (params.codeChallenge) {
    url.searchParams.set('code_challenge', params.codeChallenge);
    url.searchParams.set('code_challenge_method', 'S256');
  }
  return url.toString();
}

export interface TikTokTokenPayload {
  accessToken: string;
  openId: string;
  scope: string;
}

export function parseTikTokTokenResponse(
  raw: unknown,
): { ok: true; data: TikTokTokenPayload } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Resposta inválida do servidor OAuth do TikTok.' };
  }
  const obj = raw as Record<string, unknown>;
  const root =
    obj.data && typeof obj.data === 'object' ? (obj.data as Record<string, unknown>) : obj;

  const errCode =
    typeof obj.error === 'string'
      ? obj.error
      : typeof root.error === 'string'
        ? root.error
        : '';
  const errDesc =
    typeof obj.error_description === 'string'
      ? obj.error_description
      : typeof root.error_description === 'string'
        ? root.error_description
        : '';

  if (errCode) {
    return {
      ok: false,
      error: errDesc || `Erro OAuth TikTok (${errCode}).`,
    };
  }

  const accessToken = typeof root.access_token === 'string' ? root.access_token.trim() : '';
  const openId = typeof root.open_id === 'string' ? root.open_id.trim() : '';
  const scope = typeof root.scope === 'string' ? root.scope.trim() : TIKTOK_LOGIN_SCOPE;

  if (!accessToken) {
    return { ok: false, error: 'Token de acesso não retornado pelo TikTok.' };
  }

  return {
    ok: true,
    data: { accessToken, openId, scope },
  };
}

export interface TikTokBasicProfile {
  openId: string;
  unionId?: string;
  displayName: string;
  username?: string;
  avatarUrl?: string;
  usernameMissing: boolean;
  scopeWarning?: string;
}

const MISSING_USERNAME_WARNING =
  'A API oficial do TikTok não retornou o campo username (@). Verifique se o escopo user.info.profile está aprovado no Portal TikTok for Developers.';

function sanitizeReturnedTikTokUsername(raw: unknown): string | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  const checked = sanitizeUsername(raw.trim());
  if (!checked.ok) return undefined;
  return checked.username;
}

export function parseTikTokUserInfoResponse(
  raw: unknown,
  fallbackOpenId = '',
):
  | { ok: true; profile: TikTokBasicProfile }
  | { ok: false; error: string; errorCode?: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Perfil do TikTok não retornado.' };
  }
  const obj = raw as Record<string, unknown>;
  const errObj =
    obj.error && typeof obj.error === 'object' ? (obj.error as Record<string, unknown>) : null;
  if (errObj && typeof errObj.code === 'string' && errObj.code !== 'ok') {
    const msg =
      typeof errObj.message === 'string' && errObj.message.trim()
        ? errObj.message.trim()
        : `Erro ao ler perfil do TikTok (${errObj.code}).`;
    return { ok: false, error: msg, errorCode: errObj.code };
  }

  const data =
    obj.data && typeof obj.data === 'object' ? (obj.data as Record<string, unknown>) : null;
  const userObj =
    data?.user && typeof data.user === 'object'
      ? (data.user as Record<string, unknown>)
      : data;

  if (!userObj) {
    if (fallbackOpenId) {
      return {
        ok: true,
        profile: {
          openId: fallbackOpenId,
          displayName: 'Criador TikTok',
          usernameMissing: true,
          scopeWarning: MISSING_USERNAME_WARNING,
        },
      };
    }
    return { ok: false, error: 'Dados do usuário TikTok ausentes na resposta.' };
  }

  const openId =
    (typeof userObj.open_id === 'string' ? userObj.open_id.trim() : '') || fallbackOpenId;
  if (!openId) {
    return { ok: false, error: 'Identificador open_id ausente no perfil do TikTok.' };
  }

  const unionId =
    typeof userObj.union_id === 'string' && userObj.union_id.trim()
      ? userObj.union_id.trim().slice(0, 128)
      : undefined;
  const rawName = typeof userObj.display_name === 'string' ? userObj.display_name.trim() : '';
  const displayName = rawName.length >= 2 ? rawName.slice(0, 60) : 'Criador TikTok';
  const username = sanitizeReturnedTikTokUsername(userObj.username);
  const rawAvatar = typeof userObj.avatar_url === 'string' ? userObj.avatar_url.trim() : '';
  const safeAvatar = rawAvatar ? isSafeImageUrl(rawAvatar) : null;
  const usernameMissing = !username;

  return {
    ok: true,
    profile: {
      openId,
      ...(unionId ? { unionId } : {}),
      displayName,
      ...(username ? { username } : {}),
      avatarUrl: safeAvatar || undefined,
      usernameMissing,
      ...(usernameMissing ? { scopeWarning: MISSING_USERNAME_WARNING } : {}),
    },
  };
}

export async function exchangeCodeForTikTokToken(params: {
  code: string;
  clientKey: string;
  clientSecret: string;
  redirectUri: string;
  codeVerifier?: string;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: true; data: TikTokTokenPayload } | { ok: false; error: string }> {
  const fetchFn = params.fetchImpl ?? fetch;
  const body = new URLSearchParams({
    client_key: params.clientKey,
    client_secret: params.clientSecret,
    code: params.code,
    grant_type: 'authorization_code',
    redirect_uri: params.redirectUri,
  });
  if (params.codeVerifier) {
    body.set('code_verifier', params.codeVerifier);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetchFn(TIKTOK_TOKEN_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: body.toString(),
      signal: controller.signal,
    });
    const json = await res.json().catch(() => null);
    const parsed = parseTikTokTokenResponse(json);
    if (!res.ok && parsed.ok) {
      return { ok: false, error: `Falha ao autenticar no TikTok (HTTP ${res.status}).` };
    }
    return parsed;
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error && err.name === 'AbortError'
          ? 'Tempo esgotado ao validar código com o TikTok.'
          : 'Erro de conexão com os servidores do TikTok.',
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function queryTikTokUserInfoEndpoint(
  accessToken: string,
  fields: string,
  fetchFn: typeof fetch,
  openIdHint?: string,
): Promise<
  | { ok: true; profile: TikTokBasicProfile }
  | { ok: false; error: string; errorCode?: string; statusCode?: number }
> {
  const url = `${TIKTOK_USER_INFO_ENDPOINT}?fields=${encodeURIComponent(fields)}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetchFn(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    const json = await res.json().catch(() => null);
    const parsed = parseTikTokUserInfoResponse(json, openIdHint);
    if (!parsed.ok) {
      return { ...parsed, statusCode: res.status };
    }
    return parsed;
  } catch {
    return {
      ok: false,
      error: 'Erro ao consultar dados do usuário na API oficial do TikTok.',
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function fetchTikTokBasicUserInfo(params: {
  accessToken: string;
  openIdHint?: string;
  grantedScope?: string;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: true; profile: TikTokBasicProfile } | { ok: false; error: string }> {
  const fetchFn = params.fetchImpl ?? fetch;
  const scopeLower = (params.grantedScope || '').toLowerCase();
  const hasProfileScopeHint = !scopeLower || scopeLower.includes('user.info.profile');

  // 1. Try full fields (includes username) when user.info.profile is granted or unspecified
  if (hasProfileScopeHint) {
    const fullRes = await queryTikTokUserInfoEndpoint(
      params.accessToken,
      TIKTOK_USER_INFO_FULL_FIELDS,
      fetchFn,
      params.openIdHint,
    );
    if (fullRes.ok) {
      return fullRes;
    }

    // Graceful fallback: if TikTok rejected `username` because `user.info.profile` is pending approval,
    // retry immediately with basic fields so login via open_id succeeds without breaking user access.
    const isScopeOrFieldError =
      fullRes.statusCode === 401 ||
      fullRes.statusCode === 403 ||
      fullRes.statusCode === 400 ||
      /scope|permission|profile|username|invalid_param/i.test(
        `${fullRes.errorCode || ''} ${fullRes.error || ''}`,
      );

    if (isScopeOrFieldError) {
      const basicRes = await queryTikTokUserInfoEndpoint(
        params.accessToken,
        TIKTOK_USER_INFO_BASIC_FIELDS,
        fetchFn,
        params.openIdHint,
      );
      if (basicRes.ok) {
        return {
          ok: true,
          profile: {
            ...basicRes.profile,
            usernameMissing: true,
            scopeWarning: MISSING_USERNAME_WARNING,
          },
        };
      }
    }

    if (params.openIdHint) {
      return {
        ok: true,
        profile: {
          openId: params.openIdHint,
          displayName: 'Criador TikTok',
          usernameMissing: true,
          scopeWarning: MISSING_USERNAME_WARNING,
        },
      };
    }
    return { ok: false, error: fullRes.error };
  }

  // 2. Token explicitly granted only user.info.basic -> request basic fields directly & flag warning
  const basicRes = await queryTikTokUserInfoEndpoint(
    params.accessToken,
    TIKTOK_USER_INFO_BASIC_FIELDS,
    fetchFn,
    params.openIdHint,
  );
  if (basicRes.ok) {
    return {
      ok: true,
      profile: {
        ...basicRes.profile,
        usernameMissing: true,
        scopeWarning: MISSING_USERNAME_WARNING,
      },
    };
  }
  if (params.openIdHint) {
    return {
      ok: true,
      profile: {
        openId: params.openIdHint,
        displayName: 'Criador TikTok',
        usernameMissing: true,
        scopeWarning: MISSING_USERNAME_WARNING,
      },
    };
  }
  return { ok: false, error: basicRes.error };
}

export const fetchTikTokUserInfo = fetchTikTokBasicUserInfo;

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderTikTokOAuthPopupHtml(params: {
  ok: boolean;
  origin: string;
  token?: string;
  account?: UserAccountPublic;
  signupBonusGranted?: boolean;
  errorMessage?: string;
}): string {
  const safeOrigin = (() => {
    try {
      const u = new URL(params.origin);
      return u.protocol === 'http:' || u.protocol === 'https:' ? u.origin : '';
    } catch {
      return '';
    }
  })();

  const fallbackPath = params.ok
    ? `${safeOrigin}/?tiktok_oauth=1${params.signupBonusGranted ? '&signup_bonus=1' : ''}`
    : `${safeOrigin}/?tiktok_oauth_error=${encodeURIComponent(params.errorMessage || 'Falha na autenticação com TikTok.')}`;

  const messagePayload = params.ok
    ? {
        // Security: never embed raw Bearer token in HTML or postMessage; caller hydrates via HttpOnly session cookie
        type: 'TIKTOK_OAUTH_SUCCESS',
        signupBonusGranted: Boolean(params.signupBonusGranted),
      }
    : {
        type: 'TIKTOK_OAUTH_ERROR',
        error: params.errorMessage || 'Falha na autenticação com TikTok.',
      };

  const safeJson = JSON.stringify(messagePayload).replace(/</g, '\\u003c');
  const safeFallbackUrlJson = JSON.stringify(fallbackPath).replace(/</g, '\\u003c');
  const safeTargetOriginJson = JSON.stringify(safeOrigin).replace(/</g, '\\u003c');

  const heading = params.ok
    ? 'Login com TikTok confirmado!'
    : 'Não foi possível concluir o login';
  const subtext = params.ok
    ? 'Redirecionando você para o painel do Level Up Live...'
    : params.errorMessage || 'Tente entrar novamente com sua conta oficial do TikTok.';

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Login TikTok — Level Up Live</title>
</head>
<body style="font-family:system-ui,-apple-system,sans-serif;background:#080c15;color:#f8fafc;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:16px;">
  <div style="max-width:420px;width:100%;background:#101726;border:1px solid #334155;border-radius:16px;padding:28px;text-align:center;">
    <h1 style="font-size:1.25rem;margin:0 0 8px;">${escapeHtmlText(heading)}</h1>
    <p style="color:#94a3b8;font-size:0.92rem;margin:0 0 20px;line-height:1.5;">${escapeHtmlText(subtext)}</p>
    <a href="${escapeHtmlText(fallbackPath)}" style="display:inline-block;background:#e11d48;color:#fff;text-decoration:none;font-weight:700;font-size:0.9rem;padding:10px 18px;border-radius:10px;">Voltar para o Level Up Live</a>
  </div>
  <script>
    (function () {
      var payload = ${safeJson};
      var targetOrigin = ${safeTargetOriginJson};
      var fallbackUrl = ${safeFallbackUrlJson};
      try {
        if (targetOrigin && window.opener && !window.opener.closed) {
          window.opener.postMessage(payload, targetOrigin);
          setTimeout(function () {
            window.close();
          }, 150);
          return;
        }
      } catch (e) {}
      window.location.replace(fallbackUrl);
    })();
  </script>
</body>
</html>`;
}
