import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  sanitizeFreeTtsRequest,
  synthesizeFreeMaleSpeechMp3,
} from './src/server/freeMaleTts.ts';
import {
  checkDatabaseReadiness,
  createQuizQuestionInDatabase,
  deleteQuizQuestionInDatabase,
  loadAllQuizQuestionsFromDatabase,
} from './src/server/quizDatabase.ts';
import { validateQuizQuestionInput } from './src/utils/quizHelpers.ts';
import crypto from 'node:crypto';
import { AccountStore } from './src/server/accountStore.ts';
import { ApiMetricsTracker, logStructured } from './src/server/observability.ts';
import { registerTikTokDeveloperPortalRoutes } from './src/server/tiktokDeveloperPortal.ts';
import {
  buildTikTokAuthorizeUrl,
  createSignedOAuthState,
  exchangeCodeForTikTokToken,
  fetchTikTokBasicUserInfo,
  getOAuthStateSecret,
  getTikTokOAuthConfig,
  renderTikTokOAuthPopupHtml,
  resolveTikTokOrigin,
  resolveTikTokRedirectUri,
  verifySignedOAuthState,
} from './src/server/tiktokOAuth.ts';
import { buildRobotsTxt, buildSitemapXml } from './src/server/seoHelpers.ts';
import { TikTokLiveManager } from './src/server/tiktokManager.ts';
import type { ClientWsMessage, ServerWsMessage } from './src/types/tiktok.ts';
import {
  extensionFromImageContentType,
  isAllowedTikTokImageHost,
  sanitizeGiftDownloadFilename,
} from './src/utils/giftCatalogHelpers.ts';
import { safeJsonStringify, sanitizeUsername } from './src/utils/tiktokHelpers.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';
const TTS_RATE_WINDOW_MS = 60_000;
const TTS_RATE_MAX_REQUESTS = 30;
const CHECK_RATE_WINDOW_MS = 60_000;
const CHECK_RATE_MAX_REQUESTS = 20;
const GIFTS_RATE_WINDOW_MS = 60_000;
const GIFTS_RATE_MAX_REQUESTS = 30;
const GIFT_IMAGE_RATE_WINDOW_MS = 60_000;
const GIFT_IMAGE_RATE_MAX_REQUESTS = 1200;
const GIFT_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const GIFT_IMAGE_TIMEOUT_MS = 8_000;

export interface ServerRuntimeOptions {
  port?: number;
  storageDir?: string;
  skipFrontend?: boolean;
  skipDatabaseHydration?: boolean;
}

export async function createServerRuntime(options?: ServerRuntimeOptions) {
  const app = express();
  const apiMetrics = new ApiMetricsTracker(500);
  const startedAtMs = Date.now();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    const startNs = process.hrtime.bigint();
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), payment=(), usb=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    const forwardedProto = req.headers['x-forwarded-proto'];
    if (req.secure || (typeof forwardedProto === 'string' && forwardedProto.toLowerCase().includes('https'))) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    res.on('finish', () => {
      if (req.path.startsWith('/api/')) {
        const durationMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
        apiMetrics.record(res.statusCode, durationMs);
        if (res.statusCode >= 500) {
          logStructured('error', 'api_request_error', {
            method: req.method,
            path: req.path,
            statusCode: res.statusCode,
            durationMs: Number(durationMs.toFixed(2)),
          });
        }
      }
    });
    next();
  });
  app.use(express.json({ limit: '512kb' }));
  app.use(express.urlencoded({ extended: false, limit: '64kb' }));

  // Bounded per-IP sliding window rate limiter for /api/tts and /api/tiktok/check
  const ttsRateBuckets = new Map<string, number[]>();
  const checkSlidingWindowLimit = (
    buckets: Map<string, number[]>,
    ip: string,
    windowMs: number,
    maxRequests: number,
  ): boolean => {
    const now = Date.now();
    const cutoff = now - windowMs;
    const recent = (buckets.get(ip) ?? []).filter((ts) => ts > cutoff);
    if (recent.length >= maxRequests) {
      buckets.set(ip, recent);
      return false;
    }
    recent.push(now);
    buckets.set(ip, recent);
    if (buckets.size > 200) {
      for (const [key, timestamps] of buckets.entries()) {
        if (timestamps.length === 0 || timestamps[timestamps.length - 1] <= cutoff) {
          buckets.delete(key);
        }
      }
    }
    return true;
  };
  const checkTtsRateLimit = (ip: string): boolean =>
    checkSlidingWindowLimit(ttsRateBuckets, ip, TTS_RATE_WINDOW_MS, TTS_RATE_MAX_REQUESTS);

  const checkLiveRateBuckets = new Map<string, number[]>();
  const checkLiveStatusRateLimit = (ip: string): boolean =>
    checkSlidingWindowLimit(checkLiveRateBuckets, ip, CHECK_RATE_WINDOW_MS, CHECK_RATE_MAX_REQUESTS);

  const giftsRateBuckets = new Map<string, number[]>();
  const checkGiftsRateLimit = (ip: string): boolean =>
    checkSlidingWindowLimit(giftsRateBuckets, ip, GIFTS_RATE_WINDOW_MS, GIFTS_RATE_MAX_REQUESTS);

  const giftImageRateBuckets = new Map<string, number[]>();
  const checkGiftImageRateLimit = (ip: string): boolean =>
    checkSlidingWindowLimit(
      giftImageRateBuckets,
      ip,
      GIFT_IMAGE_RATE_WINDOW_MS,
      GIFT_IMAGE_RATE_MAX_REQUESTS,
    );

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  // Keep long-running OBS / browser sockets alive and reap stale connections
  const aliveSockets = new WeakMap<WebSocket, boolean>();
  const wsHeartbeat = setInterval(() => {
    for (const client of wss.clients) {
      if (aliveSockets.get(client) === false) {
        client.terminate();
        continue;
      }
      aliveSockets.set(client, false);
      try {
        client.ping();
      } catch {
        client.terminate();
      }
    }
  }, 30_000);
  wss.on('close', () => clearInterval(wsHeartbeat));

  const broadcast = (message: ServerWsMessage) => {
    const serialized = safeJsonStringify(message, 0);
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(serialized);
      }
    }
  };

  const manager = new TikTokLiveManager(broadcast);
  const accountStore = new AccountStore(options?.storageDir);

  // Hydrate full question bank directly from database on backend startup
  if (!options?.skipDatabaseHydration) {
    void loadAllQuizQuestionsFromDatabase().then((dbQuestions) => {
      if (dbQuestions.length > 0) {
        manager.loadQuestionsFromDatabase(dbQuestions);
        logStructured('info', 'quiz_database_hydrated', { count: dbQuestions.length });
      }
    });
  }

  const isHttpsRequest = (req?: express.Request): boolean => {
    if (!req) return false;
    if (req.secure) return true;
    const forwardedProto = req.headers['x-forwarded-proto'];
    return typeof forwardedProto === 'string' && forwardedProto.toLowerCase().includes('https');
  };

  const setSignedVaultCookie = (
    res: express.Response,
    userId: string,
    authHeader?: string,
    explicitToken?: string,
    req?: express.Request,
  ) => {
    let token = explicitToken;
    if (!token && authHeader) {
      const match = /^Bearer\s+([a-f0-9]{64})$/i.exec(authHeader.trim());
      if (match) token = match[1];
    }
    const cookie = accountStore.exportSignedAccountCookie(userId, token, isHttpsRequest(req));
    if (cookie) {
      res.setHeader('Set-Cookie', cookie);
    }
  };

  const requireAuthenticatedAccount = (
    req: express.Request,
    res: express.Response,
  ) => {
    accountStore.hydrateFromCookieHeader(req.headers.cookie);
    const account = accountStore.authenticateBearerHeader(req.headers.authorization);
    if (!account) {
      res.status(401).json({ ok: false, error: 'Sessão expirada ou não autenticada. Faça login novamente.' });
      return null;
    }
    return account;
  };

  registerTikTokDeveloperPortalRoutes(app, {
    requireAuth: (req, res) => Boolean(requireAuthenticatedAccount(req, res)),
  });

  // Search engine crawl directives & XML sitemap
  app.get('/robots.txt', (req, res) => {
    const origin = resolveTikTokOrigin({
      host: req.get('host'),
      proto:
        typeof req.headers['x-forwarded-proto'] === 'string'
          ? req.headers['x-forwarded-proto']
          : req.protocol,
      appUrl: process.env.APP_URL,
      port: PORT,
    });
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buildRobotsTxt(origin));
  });

  app.get('/sitemap.xml', (req, res) => {
    const origin = resolveTikTokOrigin({
      host: req.get('host'),
      proto:
        typeof req.headers['x-forwarded-proto'] === 'string'
          ? req.headers['x-forwarded-proto']
          : req.protocol,
      appUrl: process.env.APP_URL,
      port: PORT,
    });
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buildSitemapXml(origin));
  });

  // Dynamic Web App Manifest for installing the clean standalone 9:16 broadcast screen directly as a native shortcut
  app.get('/api/manifest/standalone.webmanifest', (req, res) => {
    const rawTheme = typeof req.query.theme === 'string' ? req.query.theme : 'dark';
    const safeTheme = rawTheme === 'light' || rawTheme === 'chroma' ? rawTheme : 'dark';
    const rawPos = typeof req.query.pos === 'string' ? req.query.pos : 'top';
    const safePos = rawPos === 'center' || rawPos === 'bottom' ? rawPos : 'top';
    const rawTitle = typeof req.query.title === 'string' ? req.query.title.trim().slice(0, 40) : '';

    const params = new URLSearchParams();
    params.set('view', 'ranking-916');
    params.set('theme', safeTheme);
    params.set('pos', safePos);
    if (rawTitle && rawTitle !== 'Quiz Heróis × Vilão' && rawTitle !== 'Ranking ao Vivo') {
      params.set('title', rawTitle);
    }

    const startUrl = `/?${params.toString()}`;
    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.json({
      id: '/?view=ranking-916',
      name: 'Level Up Live — Tela 9:16',
      short_name: 'Level Up 9:16',
      description: 'Level Up Live: tela limpa 9:16 do Quiz Heróis contra o Vilão e pódios ao vivo no TikTok Live.',
      start_url: startUrl,
      scope: '/',
      display: 'standalone',
      orientation: 'portrait',
      theme_color: safeTheme === 'light' ? '#f1f5f9' : '#080c15',
      background_color: safeTheme === 'light' ? '#f1f5f9' : '#080c15',
      icons: [
        { src: '/assets/aistudio/677651081_1795917674155991_42aedbd6.png', sizes: '2048x2048', type: 'image/png', purpose: 'any' },
        { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: '/pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    });
  });

  // Authentication endpoints (scrypt hashed passwords + server-verified Bearer sessions)
  app.post('/api/auth/register', (req, res) => {
    accountStore.hydrateFromCookieHeader(req.headers.cookie);
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!accountStore.checkRateLimit(`reg:${clientIp}`)) {
      res.status(429).json({ ok: false, error: 'Muitas tentativas seguidas. Aguarde alguns minutos.' });
      return;
    }

    const result = accountStore.register({
      displayName: typeof req.body?.displayName === 'string' ? req.body.displayName : '',
      email: typeof req.body?.email === 'string' ? req.body.email : '',
      password: typeof req.body?.password === 'string' ? req.body.password : '',
    });

    if (!result.ok) {
      res.status(result.statusCode).json({ ok: false, error: result.error });
      return;
    }

    setSignedVaultCookie(res, result.account.id, undefined, result.token, req);
    res.status(201).json({
      ok: true,
      token: result.token,
      account: result.account,
    });
  });

  app.post('/api/auth/login', (req, res) => {
    accountStore.hydrateFromCookieHeader(req.headers.cookie);
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!accountStore.checkRateLimit(`login:${clientIp}`)) {
      res.status(429).json({ ok: false, error: 'Muitas tentativas de login. Aguarde alguns minutos.' });
      return;
    }

    const result = accountStore.login({
      email: typeof req.body?.email === 'string' ? req.body.email : '',
      password: typeof req.body?.password === 'string' ? req.body.password : '',
    });

    if (!result.ok) {
      res.status(result.statusCode).json({ ok: false, error: result.error });
      return;
    }

    setSignedVaultCookie(res, result.account.id, undefined, result.token, req);
    res.json({
      ok: true,
      token: result.token,
      account: result.account,
    });
  });

  app.post('/api/auth/sync', (req, res) => {
    accountStore.hydrateFromCookieHeader(req.headers.cookie);
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!accountStore.checkRateLimit(`sync:${clientIp}`)) {
      res.status(429).json({ ok: false, error: 'Muitas tentativas seguidas. Aguarde alguns minutos.' });
      return;
    }
    const rawAccount = req.body?.account;
    if (!rawAccount || typeof rawAccount !== 'object') {
      res.status(400).json({ ok: false, error: 'Dados da conta inválidos para sincronização.' });
      return;
    }
    const cookieToken = accountStore.extractTokenFromCookieHeader(req.headers.cookie);
    const authedAccount =
      accountStore.authenticateBearerHeader(req.headers.authorization) ||
      (cookieToken ? accountStore.authenticateBearerHeader(`Bearer ${cookieToken}`) : null);
    const token = typeof req.body?.token === 'string' ? req.body.token : undefined;
    const synced = accountStore.syncAccountFromClient({
      account: rawAccount,
      token,
      password: typeof req.body?.password === 'string' ? req.body.password : undefined,
      authenticatedUserId: authedAccount?.id ?? null,
    });
    if (!synced.ok) {
      res.status(synced.statusCode).json({ ok: false, error: synced.error });
      return;
    }
    setSignedVaultCookie(res, synced.account.id, req.headers.authorization, synced.token, req);
    res.json({ ok: true, token: synced.token, account: synced.account });
  });

  app.post('/api/auth/logout', (req, res) => {
    accountStore.hydrateFromCookieHeader(req.headers.cookie);
    const authHeader = req.headers.authorization || '';
    const match = /^Bearer\s+([a-f0-9]{64})$/i.exec(authHeader.trim());
    if (match) {
      accountStore.logout(match[1]);
    }
    res.json({ ok: true });
  });

  app.get('/api/auth/me', (req, res) => {
    const account = requireAuthenticatedAccount(req, res);
    if (!account) return;
    setSignedVaultCookie(res, account.id, req.headers.authorization, undefined, req);
    res.json({ ok: true, account });
  });

  // TikTok Login Kit OAuth v2 (user.info.basic)
  const consumedOAuthNonces = new Map<string, number>();

  app.get('/api/auth/tiktok/status', (_req, res) => {
    const cfg = getTikTokOAuthConfig();
    res.json({
      ok: true,
      configured: cfg.configured,
      hasClientKey: cfg.hasClientKey,
      hasClientSecret: cfg.hasClientSecret,
      missing: cfg.missing,
    });
  });

  app.get('/api/auth/tiktok/url', (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!accountStore.checkRateLimit(`tiktok-oauth:${clientIp}`)) {
      res.status(429).json({ ok: false, error: 'Muitas tentativas seguidas. Aguarde alguns minutos.' });
      return;
    }

    const cfg = getTikTokOAuthConfig();
    if (!cfg.configured) {
      res.status(200).json({
        ok: false,
        configured: false,
        missing: cfg.missing,
        error: `Faltando no servidor: ${cfg.missing.join(' e ')}. Confira os nomes exatos em Environment no Render (ou Secrets no AI Studio).`,
      });
      return;
    }

    const redirectUri = resolveTikTokRedirectUri({
      explicitRedirectUri: process.env.TIKTOK_REDIRECT_URI,
      host: req.get('host'),
      proto:
        typeof req.headers['x-forwarded-proto'] === 'string'
          ? req.headers['x-forwarded-proto']
          : req.protocol,
      appUrl: process.env.APP_URL,
      port: PORT,
    });
    const state = createSignedOAuthState(redirectUri, getOAuthStateSecret());
    const url = buildTikTokAuthorizeUrl({
      clientKey: cfg.clientKey,
      redirectUri,
      state,
      scope: cfg.scope,
    });

    res.json({ ok: true, url, redirectUri });
  });

  app.get('/api/auth/tiktok/session', (req, res) => {
    accountStore.hydrateFromCookieHeader(req.headers.cookie);
    const token = accountStore.extractTokenFromCookieHeader(req.headers.cookie);
    if (!token) {
      res.status(401).json({ ok: false, error: 'Sessão TikTok não encontrada.' });
      return;
    }
    const account = accountStore.authenticateBearerHeader(`Bearer ${token}`);
    if (!account) {
      res.status(401).json({ ok: false, error: 'Sessão TikTok expirada.' });
      return;
    }
    setSignedVaultCookie(res, account.id, undefined, token, req);
    res.json({ ok: true, token, account });
  });

  app.get(['/auth/tiktok/callback', '/auth/tiktok/callback/'], async (req, res) => {
    const origin = resolveTikTokOrigin({
      host: req.get('host'),
      proto:
        typeof req.headers['x-forwarded-proto'] === 'string'
          ? req.headers['x-forwarded-proto']
          : req.protocol,
      appUrl: process.env.APP_URL,
      port: PORT,
    });

    const sendPopup = (
      statusCode: number,
      params: Parameters<typeof renderTikTokOAuthPopupHtml>[0],
    ) => {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.status(statusCode).send(renderTikTokOAuthPopupHtml(params));
    };

    const oauthError = typeof req.query.error === 'string' ? req.query.error.trim() : '';
    const oauthErrorDesc =
      typeof req.query.error_description === 'string' ? req.query.error_description.trim() : '';
    if (oauthError) {
      sendPopup(200, {
        ok: false,
        origin,
        errorMessage: oauthErrorDesc || `Autorização recusada (${oauthError}).`,
      });
      return;
    }

    const code = typeof req.query.code === 'string' ? req.query.code.trim() : '';
    const rawState = typeof req.query.state === 'string' ? req.query.state.trim() : '';
    if (!code || !rawState) {
      sendPopup(400, {
        ok: false,
        origin,
        errorMessage: 'Código de autorização do TikTok ausente ou inválido.',
      });
      return;
    }

    const stateCheck = verifySignedOAuthState(rawState, getOAuthStateSecret());
    if (!stateCheck.ok) {
      sendPopup(400, {
        ok: false,
        origin,
        errorMessage: stateCheck.error,
      });
      return;
    }

    const now = Date.now();
    if (consumedOAuthNonces.size > 500) {
      for (const [k, exp] of consumedOAuthNonces.entries()) {
        if (exp <= now) consumedOAuthNonces.delete(k);
      }
    }
    if (consumedOAuthNonces.has(stateCheck.nonce)) {
      sendPopup(400, {
        ok: false,
        origin,
        errorMessage: 'Esta solicitação de login já foi utilizada. Tente entrar novamente.',
      });
      return;
    }
    consumedOAuthNonces.set(stateCheck.nonce, now + 10 * 60 * 1000);

    const cfg = getTikTokOAuthConfig();
    if (!cfg.configured) {
      sendPopup(503, {
        ok: false,
        origin,
        errorMessage: 'Credenciais do TikTok não configuradas no servidor.',
      });
      return;
    }

    const tokenRes = await exchangeCodeForTikTokToken({
      code,
      clientKey: cfg.clientKey,
      clientSecret: cfg.clientSecret,
      redirectUri: stateCheck.redirectUri,
    });
    if (!tokenRes.ok) {
      sendPopup(401, {
        ok: false,
        origin,
        errorMessage: tokenRes.error,
      });
      return;
    }

    const profileRes = await fetchTikTokBasicUserInfo({
      accessToken: tokenRes.data.accessToken,
      openIdHint: tokenRes.data.openId,
    });
    if (!profileRes.ok) {
      sendPopup(401, {
        ok: false,
        origin,
        errorMessage: profileRes.error,
      });
      return;
    }

    const loginRes = accountStore.loginWithTikTok(profileRes.profile);
    if (!loginRes.ok) {
      sendPopup(loginRes.statusCode, {
        ok: false,
        origin,
        errorMessage: loginRes.error,
      });
      return;
    }

    setSignedVaultCookie(res, loginRes.account.id, undefined, loginRes.token, req);
    sendPopup(200, {
      ok: true,
      origin,
      token: loginRes.token,
      account: loginRes.account,
    });
  });

  // Per-account isolated settings & live performance metrics
  app.put('/api/account/settings', (req, res) => {
    const account = requireAuthenticatedAccount(req, res);
    if (!account) return;

    const patch = req.body && typeof req.body === 'object' ? req.body : {};
    const updated = accountStore.updateSettings(account.id, patch);
    if (!updated) {
      res.status(404).json({ ok: false, error: 'Conta não encontrada.' });
      return;
    }
    res.json({ ok: true, account: updated });
  });

  app.post('/api/account/tiktok-binding', (req, res) => {
    const account = requireAuthenticatedAccount(req, res);
    if (!account) return;

    const username = typeof req.body?.username === 'string' ? req.body.username : '';
    const confirmed30DayLock = req.body?.confirmed30DayLock === true;

    const result = accountStore.bindTikTokAccount(account.id, username, confirmed30DayLock);
    if (!result.ok) {
      res.status(result.statusCode).json({ ok: false, error: result.error });
      return;
    }

    res.json({ ok: true, account: result.account });
  });

  app.get('/api/account/metrics', (req, res) => {
    const account = requireAuthenticatedAccount(req, res);
    if (!account) return;
    res.json({ ok: true, metrics: account.metrics });
  });

  app.post('/api/account/metrics/sync', (req, res) => {
    const account = requireAuthenticatedAccount(req, res);
    if (!account) return;

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const snap = manager.getSnapshot();
    const sessionId =
      typeof body.sessionId === 'string' && body.sessionId.trim().length >= 4
        ? body.sessionId.trim().slice(0, 64)
        : `sess_${crypto.randomUUID()}`;
    const startedAt =
      typeof body.startedAt === 'number' && Number.isFinite(body.startedAt) && body.startedAt > 0
        ? body.startedAt
        : snap.connectedAt || Date.now();
    const endedAt = Date.now();
    const durationMinutes =
      typeof body.durationMinutes === 'number' && Number.isFinite(body.durationMinutes)
        ? Math.max(0, Math.round(body.durationMinutes))
        : Math.max(1, Math.round((endedAt - startedAt) / 60_000));

    const tiktokUsername =
      typeof body.tiktokUsername === 'string' && body.tiktokUsername.trim()
        ? body.tiktokUsername.trim().replace(/^@+/, '').slice(0, 40)
        : snap.username || account.settings.tiktokUsername;

    const peakViewers =
      typeof body.peakViewers === 'number' && Number.isFinite(body.peakViewers)
        ? Math.max(0, Math.round(body.peakViewers))
        : Math.max(0, snap.stats.viewerCount);

    const roundsPlayed =
      typeof body.roundsPlayed === 'number' && Number.isFinite(body.roundsPlayed)
        ? Math.max(0, Math.round(body.roundsPlayed))
        : Math.max(0, snap.quiz.heroesTotalRounds + snap.quiz.villainTotalRounds);

    const heroesWins =
      typeof body.heroesWins === 'number' && Number.isFinite(body.heroesWins)
        ? Math.max(0, Math.round(body.heroesWins))
        : Math.max(0, snap.quiz.heroesTotalRounds);

    const villainWins =
      typeof body.villainWins === 'number' && Number.isFinite(body.villainWins)
        ? Math.max(0, Math.round(body.villainWins))
        : Math.max(0, snap.quiz.villainTotalRounds);

    const giftsReceived =
      typeof body.giftsReceived === 'number' && Number.isFinite(body.giftsReceived)
        ? Math.max(0, Math.round(body.giftsReceived))
        : Math.max(0, snap.stats.giftCount);

    const diamondsEarned =
      typeof body.diamondsEarned === 'number' && Number.isFinite(body.diamondsEarned)
        ? Math.max(0, Math.round(body.diamondsEarned))
        : Math.max(0, snap.stats.diamondCount);

    const likesReceived =
      typeof body.likesReceived === 'number' && Number.isFinite(body.likesReceived)
        ? Math.max(0, Math.round(body.likesReceived))
        : Math.max(0, snap.stats.likeCount);

    const newFollowers =
      typeof body.newFollowers === 'number' && Number.isFinite(body.newFollowers)
        ? Math.max(0, Math.round(body.newFollowers))
        : Math.max(0, snap.stats.followCount);

    const updated = accountStore.recordSessionMetrics(account.id, {
      id: sessionId,
      tiktokUsername,
      startedAt,
      endedAt,
      durationMinutes,
      peakViewers,
      roundsPlayed,
      heroesWins,
      villainWins,
      giftsReceived,
      diamondsEarned,
      likesReceived,
      newFollowers,
    });

    if (!updated) {
      res.status(404).json({ ok: false, error: 'Conta não encontrada.' });
      return;
    }

    res.json({ ok: true, account: updated });
  });

  app.delete('/api/account/metrics', (req, res) => {
    const account = requireAuthenticatedAccount(req, res);
    if (!account) return;
    const updated = accountStore.resetMetrics(account.id);
    if (!updated) {
      res.status(404).json({ ok: false, error: 'Conta não encontrada.' });
      return;
    }
    res.json({ ok: true, account: updated });
  });

  app.post('/api/account/tower-victory', (req, res) => {
    const account = requireAuthenticatedAccount(req, res);
    if (!account) return;
    const rawVictories = Number(req.body?.victories);
    const safeVictories =
      Number.isFinite(rawVictories) && rawVictories > 0 ? Math.floor(rawVictories) : 1;
    const updated = accountStore.recordTowerVictory(account.id, safeVictories);
    if (!updated) {
      res.status(404).json({ ok: false, error: 'Conta não encontrada.' });
      return;
    }
    res.json({ ok: true, account: updated });
  });

  // Health & observability endpoints (liveness + dependency readiness, never expose secrets)
  app.get('/api/health', (_req, res) => {
    const mem = process.memoryUsage();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      status: manager.getSnapshot().status,
      uptimeSeconds: Math.floor((Date.now() - startedAtMs) / 1000),
      memoryMb: {
        rss: Math.round(mem.rss / (1024 * 1024)),
        heapUsed: Math.round(mem.heapUsed / (1024 * 1024)),
      },
    });
  });

  app.get('/api/health/ready', async (_req, res) => {
    const db = await checkDatabaseReadiness();
    const tiktokOAuth = getTikTokOAuthConfig();
    const ready = db.healthy;
    res.setHeader('Cache-Control', 'no-store');
    res.status(ready ? 200 : 503).json({
      ok: ready,
      uptimeSeconds: Math.floor((Date.now() - startedAtMs) / 1000),
      checks: {
        app: { ok: true, liveStatus: manager.getSnapshot().status },
        database: db,
        tiktokOAuth: { configured: tiktokOAuth.configured },
      },
      apiMetrics: apiMetrics.getSummary(),
    });
  });

  app.get('/api/quiz/questions', async (_req, res) => {
    const dbQuestions = await loadAllQuizQuestionsFromDatabase();
    if (dbQuestions.length > 0) {
      manager.setQuizPool(dbQuestions);
    }
    res.json({ ok: true, count: dbQuestions.length, questions: dbQuestions });
  });

  app.post('/api/quiz/questions', async (req, res) => {
    const account = requireAuthenticatedAccount(req, res);
    if (!account) return;

    const rawOptions = Array.isArray(req.body?.options) ? req.body.options : [];
    const check = validateQuizQuestionInput({
      category: typeof req.body?.category === 'string' ? req.body.category : '',
      question: typeof req.body?.question === 'string' ? req.body.question : '',
      optionA: typeof rawOptions[0] === 'string' ? rawOptions[0] : '',
      optionB: typeof rawOptions[1] === 'string' ? rawOptions[1] : '',
      optionC: typeof rawOptions[2] === 'string' ? rawOptions[2] : '',
      correctOption: Number(req.body?.correctOption),
    });

    if (!check.ok) {
      res.status(400).json({ ok: false, error: check.error });
      return;
    }

    const created = await createQuizQuestionInDatabase(check.data);
    if (!created.ok) {
      res.status(502).json({ ok: false, error: created.error });
      return;
    }

    const updatedPool = await loadAllQuizQuestionsFromDatabase();
    if (updatedPool.length > 0) {
      manager.setQuizPool(updatedPool);
    }

    res.status(201).json({ ok: true, question: created.question });
  });

  app.delete('/api/quiz/questions/:id', async (req, res) => {
    const account = requireAuthenticatedAccount(req, res);
    if (!account) return;

    const id = typeof req.params?.id === 'string' ? req.params.id : '';
    const deleted = await deleteQuizQuestionInDatabase(id);
    if (!deleted.ok) {
      res.status(400).json({ ok: false, error: deleted.error });
      return;
    }

    const updatedPool = await loadAllQuizQuestionsFromDatabase();
    if (updatedPool.length > 0) {
      manager.setQuizPool(updatedPool);
    }

    res.json({ ok: true });
  });

  app.get('/api/tiktok/status', (_req, res) => {
    res.json(manager.getSnapshot());
  });

  app.post('/api/tiktok/check', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkLiveStatusRateLimit(clientIp)) {
      res.status(429).json({
        username: typeof req.body?.username === 'string' ? req.body.username : '',
        checkedAt: Date.now(),
        isLive: false,
        roomId: null,
        roomMetadata: null,
        error: {
          code: 'RATE_LIMITED',
          title: 'Muitas verificações seguidas',
          detail: 'Aguarde alguns segundos antes de consultar o status da live novamente.',
        },
      });
      return;
    }

    const username = typeof req.body?.username === 'string' ? req.body.username : '';
    const check = sanitizeUsername(username);
    if (!check.ok) {
      res.status(400).json({
        username,
        checkedAt: Date.now(),
        isLive: false,
        roomId: null,
        roomMetadata: null,
        error: {
          code: 'INVALID_USERNAME',
          title: 'Usuário inválido',
          detail: check.error,
        },
      });
      return;
    }

    const result = await manager.checkLiveStatus(check.username);
    res.json(result);
  });

  app.post('/api/tiktok/connect', async (req, res) => {
    const username = typeof req.body?.username === 'string' ? req.body.username : '';
    const processInitialData =
      typeof req.body?.processInitialData === 'boolean' ? req.body.processInitialData : true;
    const enableExtendedGiftInfo =
      typeof req.body?.enableExtendedGiftInfo === 'boolean'
        ? req.body.enableExtendedGiftInfo
        : false;

    const check = sanitizeUsername(username);
    if (!check.ok) {
      res.status(400).json({ error: check.error });
      return;
    }

    const authAccount = accountStore.authenticateBearerHeader(req.headers.authorization);
    if (authAccount) {
      const bindCheck = accountStore.canConnectTikTokUsername(authAccount.id, check.username);
      if (!bindCheck.ok) {
        res.status(403).json({ error: bindCheck.error });
        return;
      }
    }

    const snapshot = await manager.connect(check.username, {
      processInitialData,
      enableExtendedGiftInfo,
    });
    res.json(snapshot);
  });

  app.post('/api/tiktok/disconnect', async (_req, res) => {
    const snapshot = await manager.disconnect();
    res.json(snapshot);
  });

  app.post('/api/tiktok/clear', (_req, res) => {
    const snapshot = manager.clearEvents();
    res.json(snapshot);
  });

  app.get('/api/gifts', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkGiftsRateLimit(clientIp)) {
      res.status(429).json({
        ok: false,
        gifts: [],
        count: 0,
        cached: false,
        fetchedAt: null,
        username: null,
        roomId: null,
        error: {
          code: 'RATE_LIMITED',
          title: 'Limite temporário de consultas atingido',
          detail: 'Aguarde alguns segundos antes de atualizar novamente o catálogo de presentes.',
          httpStatus: 429,
        },
      });
      return;
    }

    const refreshParam = typeof req.query.refresh === 'string' ? req.query.refresh.toLowerCase() : '';
    const refresh = refreshParam === 'true' || refreshParam === '1';
    const rawUsername = typeof req.query.username === 'string' ? req.query.username.trim() : undefined;

    try {
      const result = await manager.fetchAvailableGiftsCatalog({
        refresh,
        username: rawUsername || undefined,
      });
      res.status(result.statusCode).json(result.body);
    } catch (err) {
      const detail =
        err instanceof Error ? err.message : 'Erro interno ao buscar a lista de presentes.';
      res.status(502).json({
        ok: false,
        gifts: [],
        count: 0,
        cached: false,
        fetchedAt: null,
        username: rawUsername || null,
        roomId: null,
        error: {
          code: 'GIFT_FETCH_FAILED',
          title: 'Não foi possível carregar os presentes da live',
          detail,
          httpStatus: 502,
        },
      });
    }
  });

  app.get('/api/gifts/image', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkGiftImageRateLimit(clientIp)) {
      res.status(429).json({
        ok: false,
        error: 'Muitas solicitações de ícones em sequência. Aguarde alguns segundos.',
      });
      return;
    }

    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const initialCheck = isAllowedTikTokImageHost(rawUrl);
    if (!initialCheck.ok) {
      res.status(400).json({ ok: false, error: initialCheck.error });
      return;
    }

    const downloadParam =
      typeof req.query.download === 'string' ? req.query.download.toLowerCase() : '';
    const forceDownload = downloadParam === '1' || downloadParam === 'true';
    const rawGiftName = typeof req.query.name === 'string' ? req.query.name.trim() : 'tiktok';

    try {
      let currentUrl = initialCheck.url;
      let upstream: Response | null = null;

      for (let hop = 0; hop < 3; hop += 1) {
        const resp = await fetch(currentUrl.toString(), {
          method: 'GET',
          redirect: 'manual',
          signal: AbortSignal.timeout(GIFT_IMAGE_TIMEOUT_MS),
          headers: {
            Accept: 'image/webp,image/png,image/jpeg,image/gif,image/avif,*/*;q=0.5',
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
          },
        });

        if (resp.status >= 300 && resp.status < 400) {
          const location = resp.headers.get('location');
          if (!location) {
            res.status(502).json({ ok: false, error: 'Redirecionamento inválido do CDN.' });
            return;
          }
          const resolvedRedirect = new URL(location, currentUrl).toString();
          const redirectCheck = isAllowedTikTokImageHost(resolvedRedirect);
          if (!redirectCheck.ok) {
            res.status(400).json({ ok: false, error: redirectCheck.error });
            return;
          }
          currentUrl = redirectCheck.url;
          continue;
        }

        upstream = resp;
        break;
      }

      if (!upstream) {
        res.status(502).json({ ok: false, error: 'Excesso de redirecionamentos ao buscar o ícone.' });
        return;
      }

      if (!upstream.ok) {
        const statusCode = upstream.status === 403 || upstream.status === 404 ? upstream.status : 502;
        res.status(statusCode).json({
          ok: false,
          error: `CDN do TikTok respondeu com HTTP ${upstream.status}.`,
        });
        return;
      }

      const contentType = (upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (!contentType.startsWith('image/') || contentType === 'image/svg+xml') {
        res.status(415).json({
          ok: false,
          error: 'O recurso retornado não é uma imagem suportada.',
        });
        return;
      }

      const declaredLength = Number(upstream.headers.get('content-length') || '0');
      if (Number.isFinite(declaredLength) && declaredLength > GIFT_IMAGE_MAX_BYTES) {
        res.status(413).json({
          ok: false,
          error: 'A imagem excede o limite máximo permitido.',
        });
        return;
      }

      const chunks: Uint8Array[] = [];
      let totalBytes = 0;
      const reader = upstream.body?.getReader();
      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value) continue;
          totalBytes += value.byteLength;
          if (totalBytes > GIFT_IMAGE_MAX_BYTES) {
            await reader.cancel().catch(() => {});
            res.status(413).json({
              ok: false,
              error: 'A imagem excede o limite máximo permitido.',
            });
            return;
          }
          chunks.push(value);
        }
      } else {
        const arrBuf = await upstream.arrayBuffer();
        if (arrBuf.byteLength > GIFT_IMAGE_MAX_BYTES) {
          res.status(413).json({
            ok: false,
            error: 'A imagem excede o limite máximo permitido.',
          });
          return;
        }
        chunks.push(new Uint8Array(arrBuf));
      }

      const bodyBuffer = Buffer.concat(chunks);
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (forceDownload) {
        const ext = extensionFromImageContentType(contentType);
        const safeFilename = sanitizeGiftDownloadFilename(rawGiftName, ext);
        res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
      }
      res.send(bodyBuffer);
    } catch (err) {
      const isTimeout = err instanceof Error && err.name === 'TimeoutError';
      res.status(isTimeout ? 504 : 502).json({
        ok: false,
        error: isTimeout
          ? 'Tempo esgotado ao carregar ícone do presente.'
          : 'Não foi possível carregar o ícone do presente.',
      });
    }
  });

  app.post('/api/tts', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkTtsRateLimit(clientIp)) {
      res.status(429).json({
        error: 'Limite temporário de síntese de voz atingido. Aguarde alguns segundos.',
      });
      return;
    }

    const check = sanitizeFreeTtsRequest(req.body);
    if (!check.ok) {
      res.status(400).json({ error: check.error });
      return;
    }

    try {
      const { mp3Buffer, voiceUsed, cached } = await synthesizeFreeMaleSpeechMp3({
        text: check.text,
        voice: check.voice,
        mode: check.mode,
      });
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('X-TTS-Voice', voiceUsed);
      res.setHeader('X-TTS-Cache', cached ? 'HIT' : 'MISS');
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.send(mp3Buffer);
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'Falha ao gerar áudio gratuito.';
      console.error('[/api/tts] Free neural TTS error:', detail);
      res.status(502).json({
        error: 'Não foi possível sintetizar a voz masculina gratuita.',
        detail,
      });
    }
  });

  app.post('/api/quiz/question', (req, res) => {
    const startTimer = typeof req.body?.startTimer === 'boolean' ? req.body.startTimer : true;
    const result = manager.setQuizQuestion(req.body?.question, startTimer);
    if (!result.ok) {
      res.status(409).json({ error: result.error, quiz: result.quiz });
      return;
    }
    res.json(result.quiz);
  });

  app.post('/api/quiz/pool', (req, res) => {
    const questions = Array.isArray(req.body?.questions) ? req.body.questions : [];
    const quiz = manager.setQuizPool(questions);
    res.json(quiz);
  });

  app.post('/api/quiz/start-battery', (_req, res) => {
    const result = manager.startBattery();
    if (!result.ok) {
      res.status(409).json({ error: result.error, quiz: result.quiz });
      return;
    }
    res.json(result.quiz);
  });

  app.post('/api/quiz/pause-battery', (_req, res) => {
    const quiz = manager.pauseBattery();
    res.json(quiz);
  });

  app.post('/api/quiz/trigger-intermission', (_req, res) => {
    const quiz = manager.triggerIntermission();
    res.json(quiz);
  });

  app.post('/api/quiz/start-round', (_req, res) => {
    const result = manager.startQuizRound();
    if (!result.ok) {
      res.status(409).json({ error: result.error, quiz: result.quiz });
      return;
    }
    res.json(result.quiz);
  });

  app.post('/api/quiz/stop-round', (_req, res) => {
    const quiz = manager.stopQuizRound();
    res.json(quiz);
  });

  app.post('/api/quiz/reveal', (req, res) => {
    const quiz = manager.setQuizRevealed(Boolean(req.body?.revealed));
    res.json(quiz);
  });

  app.post('/api/quiz/reset-votes', (_req, res) => {
    const quiz = manager.resetQuizVotes();
    res.json(quiz);
  });

  app.post('/api/quiz/reset-scoreboard', (_req, res) => {
    const quiz = manager.resetQuizScoreboard();
    res.json(quiz);
  });

  app.post('/api/quiz/matchers', (req, res) => {
    const raw = Array.isArray(req.body?.giftMatchers) ? req.body.giftMatchers : [];
    if (raw.length !== 3) {
      res.status(400).json({ error: 'Informe exatamente 3 configurações de presentes.' });
      return;
    }
    const quiz = manager.setQuizMatchers([String(raw[0]), String(raw[1]), String(raw[2])]);
    res.json(quiz);
  });

  // WebSocket handling
  wss.on('connection', (socket) => {
    aliveSockets.set(socket, true);
    socket.on('pong', () => {
      aliveSockets.set(socket, true);
    });
    const initPayload: ServerWsMessage = {
      type: 'snapshot',
      payload: manager.getSnapshot(),
    };
    socket.send(safeJsonStringify(initPayload, 0));

    socket.on('message', async (raw) => {
      try {
        const text = typeof raw === 'string' ? raw : raw.toString('utf8');
        if (text.length > 524_288) return;
        const parsed = JSON.parse(text) as ClientWsMessage;

        if (parsed.type === 'sync') {
          socket.send(
            safeJsonStringify(
              { type: 'snapshot', payload: manager.getSnapshot() } satisfies ServerWsMessage,
              0,
            ),
          );
          return;
        }

        if (parsed.type === 'connect' && typeof parsed.username === 'string') {
          if (typeof parsed.authToken === 'string' && parsed.authToken.trim()) {
            const wsAccount = accountStore.authenticateBearerHeader(
              `Bearer ${parsed.authToken.trim()}`,
            );
            if (wsAccount) {
              const bindCheck = accountStore.canConnectTikTokUsername(
                wsAccount.id,
                parsed.username,
              );
              if (!bindCheck.ok) {
                const snap = manager.getSnapshot();
                socket.send(
                  safeJsonStringify(
                    {
                      type: 'status',
                      payload: {
                        status: snap.status,
                        username: snap.username,
                        roomId: snap.roomId,
                        connectedAt: snap.connectedAt,
                        lastError: {
                          code: 'INVALID_USERNAME',
                          title: 'Conta vinculada bloqueada por 30 dias',
                          detail: bindCheck.error,
                        },
                      },
                    } satisfies ServerWsMessage,
                    0,
                  ),
                );
                return;
              }
            }
          }
          await manager.connect(parsed.username, parsed.options);
          return;
        }

        if (parsed.type === 'disconnect') {
          await manager.disconnect();
          return;
        }

        if (parsed.type === 'clear') {
          manager.clearEvents();
          return;
        }

        const sendQuizNotice = (message?: string) => {
          if (!message || socket.readyState !== WebSocket.OPEN) return;
          socket.send(
            safeJsonStringify(
              { type: 'quizNotice', payload: { message } } satisfies ServerWsMessage,
              0,
            ),
          );
        };

        if (parsed.type === 'quiz:setQuestion' && parsed.question) {
          const result = manager.setQuizQuestion(parsed.question, parsed.startTimer ?? true);
          if (!result.ok) sendQuizNotice(result.error);
          return;
        }

        if (parsed.type === 'quiz:setPool' && Array.isArray(parsed.questions)) {
          manager.setQuizPool(parsed.questions);
          return;
        }

        if (parsed.type === 'quiz:startBattery') {
          const result = manager.startBattery();
          if (!result.ok) sendQuizNotice(result.error);
          return;
        }

        if (parsed.type === 'quiz:pauseBattery') {
          manager.pauseBattery();
          return;
        }

        if (parsed.type === 'quiz:triggerIntermission') {
          manager.triggerIntermission();
          return;
        }

        if (parsed.type === 'quiz:startRound') {
          const result = manager.startQuizRound();
          if (!result.ok) sendQuizNotice(result.error);
          return;
        }

        if (parsed.type === 'quiz:stopRound') {
          manager.stopQuizRound();
          return;
        }

        if (parsed.type === 'quiz:setRevealed') {
          manager.setQuizRevealed(Boolean(parsed.revealed));
          return;
        }

        if (parsed.type === 'quiz:resetVotes') {
          manager.resetQuizVotes();
          return;
        }

        if (parsed.type === 'quiz:resetScoreboard') {
          manager.resetQuizScoreboard();
          return;
        }

        if (parsed.type === 'quiz:setMatchers' && Array.isArray(parsed.giftMatchers) && parsed.giftMatchers.length === 3) {
          manager.setQuizMatchers(parsed.giftMatchers);
        }
      } catch {
        // Ignore malformed client WS messages
      }
    });
  });

  // Frontend middleware / static build
  if (!options?.skipFrontend) {
    if (!isProduction) {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          hmr: process.env.DISABLE_HMR !== 'true',
        },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } else {
      const distDir = path.resolve(__dirname, 'dist');
      app.use(
        express.static(distDir, {
          setHeaders: (res, filePath) => {
            if (filePath.includes(`${path.sep}assets${path.sep}`)) {
              res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            } else if (filePath.endsWith('.html') || filePath.endsWith('sw.js')) {
              res.setHeader('Cache-Control', 'no-cache');
            } else {
              res.setHeader('Cache-Control', 'public, max-age=3600');
            }
          },
        }),
      );
      app.get('*', (_req, res) => {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  // Centralized error handler (malformed JSON, unexpected errors without leaking stack traces)
  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      const status =
        typeof err === 'object' &&
        err !== null &&
        'status' in err &&
        typeof (err as { status?: unknown }).status === 'number'
          ? (err as { status: number }).status
          : 500;
      if (status >= 400 && status < 500) {
        res.status(status).json({ ok: false, error: 'Requisição inválida ou JSON malformado.' });
        return;
      }
      logStructured('error', 'express_unhandled_error', {
        method: req.method,
        path: req.path,
        message: err instanceof Error ? err.message : String(err),
      });
      res.status(500).json({ ok: false, error: 'Erro interno do servidor.' });
    },
  );

  const close = async () => {
    clearInterval(wsHeartbeat);
    for (const client of wss.clients) {
      try {
        client.terminate();
      } catch {
        // Ignore close error
      }
    }
    wss.close();
    await manager.disconnect('Servidor encerrado.').catch(() => {});
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  };

  return { app, server, wss, manager, accountStore, close };
}

async function startServer() {
  const runtime = await createServerRuntime();
  const { server, close } = runtime;

  server.listen(PORT, '0.0.0.0', () => {
    logStructured('info', 'server_listening', {
      port: PORT,
      env: isProduction ? 'production' : 'development',
    });
  });

  let shuttingDown = false;
  const gracefulShutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logStructured('info', 'server_shutdown_started', { signal });
    void close().finally(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 2_000).unref();
  };

  process.once('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.once('SIGINT', () => gracefulShutdown('SIGINT'));
}

const isMainModule =
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMainModule) {
  process.on('unhandledRejection', (reason) => {
    logStructured('error', 'unhandled_rejection', {
      reason: reason instanceof Error ? reason.message : String(reason),
    });
  });

  process.on('uncaughtException', (err) => {
    logStructured('error', 'uncaught_exception', {
      message: err.message,
    });
  });

  startServer().catch((err) => {
    logStructured('error', 'server_start_failed', {
      message: err instanceof Error ? err.message : String(err),
    });
    process.exit(1);
  });
}
