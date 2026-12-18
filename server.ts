import 'dotenv/config';
import compression from 'compression';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  markTtsClientActive,
  sanitizeFreeTtsRequest,
  synthesizeFreeMaleSpeechMp3,
} from './src/server/freeMaleTts.ts';
import {
  checkDatabaseReadiness,
  createQuizQuestionInDatabase,
  deleteQuizQuestionInDatabase,
  getServerSupabaseClient,
  loadAllQuizQuestionsFromDatabase,
  updateQuizQuestionInDatabase,
} from './src/server/quizDatabase.ts';
import { validateQuizQuestionInput } from './src/utils/quizHelpers.ts';
import crypto from 'node:crypto';
import { AccountStore, type ActiveLiveStatsInput } from './src/server/accountStore.ts';
import { loadRecentLiveSessionHistoryFromSupabase } from './src/server/supabaseAccountRepository.ts';
import {
  ApiMetricsTracker,
  globalBandwidthMetrics,
  logStructured,
} from './src/server/observability.ts';
import { registerTikTokDeveloperPortalRoutes } from './src/server/tiktokDeveloperPortal.ts';
import { registerLivePixCurrencyEmbedRoutes } from './src/server/livepixEmbedSanitizer.ts';
import {
  buildClearOAuthBindingCookie,
  buildOAuthBindingCookie,
  buildTikTokAuthorizeUrl,
  createSignedOAuthState,
  exchangeCodeForTikTokToken,
  fetchTikTokBasicUserInfo,
  generatePkcePair,
  getOAuthStateSecret,
  getTikTokOAuthConfig,
  renderTikTokOAuthPopupHtml,
  resolveTikTokOrigin,
  resolveTikTokRedirectUri,
  verifyOAuthBindingCookie,
  verifySignedOAuthState,
} from './src/server/tiktokOAuth.ts';
import {
  buildRobotsTxt,
  buildSitemapXml,
  injectSeoMetadataIntoHtml,
  resolveCanonicalRedirectPath,
  resolveHtmlRouteStatus,
} from './src/server/seoHelpers.ts';
import { TikTokLiveManager } from './src/server/tiktokManager.ts';
import type { ClientWsMessage, ServerWsMessage } from './src/types/tiktok.ts';
import type { PaymentOrderStatus } from './src/types/account.ts';
import {
  extensionFromImageContentType,
  isAllowedTikTokImageHost,
  sanitizeGiftDownloadFilename,
} from './src/utils/giftCatalogHelpers.ts';
import {
  MercadoPagoWebhookDeduplicator,
  createMercadoPagoCardPayment,
  createMercadoPagoPixPayment,
  fetchMercadoPagoPaymentById,
  getMercadoPagoRuntimeConfig,
  isMercadoPagoSandboxModeAsync,
  sanitizeMercadoPagoDeviceId,
  searchMercadoPagoPaymentByExternalReference,
  verifyMercadoPagoWebhookSignature,
  type MercadoPagoPayerInput,
} from './src/server/mercadoPagoService.ts';
import {
  CREDIT_PACKAGES,
  buildExternalReference,
  getCreditPackageById,
  isValidMercadoPagoPaymentId,
  parseExternalReference,
  toPriceCents,
  validatePaidAmountForPackage,
} from './src/utils/paymentsHelpers.ts';
import { safeJsonStringify, sanitizeUsername } from './src/utils/tiktokHelpers.ts';
import { PlatformDataRepository } from './src/server/platformDataRepository.ts';
import { validatePartnershipSubmission } from './src/utils/partnershipHelpers.ts';
import { sanitizeTimeWallet } from './src/utils/hoursHelpers.ts';
import type { PartnershipStatus } from './src/types/account.ts';
import { registerLivePixRoutes } from './src/server/livepixRoutes.ts';
import { PartnerRepository } from './src/server/partnerRepository.ts';
import { registerPartnerRoutes } from './src/server/partnerRoutes.ts';
import {
  evaluateAuthAntiAbuseAsync,
  recordAuthDeviceBindingAsync,
} from './src/server/signupAntiAbuseService.ts';
import {
  extractReferralCodeFromCookieHeader,
  normalizePartnerReferralCode,
} from './src/utils/partnerHelpers.ts';
import {
  isValidRankingResetScope,
  normalizeBoundTikTokHandle,
} from './src/game/battleTikTok/weeklyRecords.ts';
import {
  normalizeCaptureGameId,
  type TikTokLiveCaptureGameId,
} from './src/utils/liveCaptureHelpers.ts';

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
const MUTATION_RATE_WINDOW_MS = 60_000;
const MUTATION_RATE_MAX_REQUESTS = 600;
const MAX_RATE_LIMIT_BUCKETS = 10_000;

export interface ServerRuntimeOptions {
  port?: number;
  storageDir?: string;
  skipFrontend?: boolean;
  skipDatabaseHydration?: boolean;
}

export async function createServerRuntime(options?: ServerRuntimeOptions) {
  const app = express();
  const apiMetrics = new ApiMetricsTracker(1000);
  const startedAtMs = Date.now();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(
    compression({
      threshold: 1024,
      filter: (req, res) => {
        if (req.path === '/api/live-capture/stream') return false;
        if (req.headers['x-no-compression']) return false;
        return compression.filter(req, res);
      },
    }),
  );
  app.use((req, res, next) => {
    const startNs = process.hrtime.bigint();
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('Permissions-Policy', 'camera=(self), geolocation=(), payment=(), usb=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    if (
      req.path === '/live' ||
      req.path.startsWith('/live/') ||
      req.path === '/live-capture' ||
      req.path.startsWith('/live-capture/') ||
      req.path.startsWith('/api/live-capture/')
    ) {
      res.removeHeader('X-Frame-Options');
      res.setHeader('Content-Security-Policy', 'frame-ancestors *;');
      const isPublicReadOnlyCaptureRoute =
        req.path === '/live' ||
        req.path.startsWith('/live/') ||
        req.path === '/live-capture' ||
        req.path.startsWith('/live-capture/') ||
        req.path === '/api/live-capture/state' ||
        req.path === '/api/live-capture/stream' ||
        req.path === '/api/live-capture/config';
      const preflightMethod = String(req.headers['access-control-request-method'] || 'GET')
        .trim()
        .toUpperCase();
      const allowWildcardCors =
        isPublicReadOnlyCaptureRoute &&
        (req.method === 'GET' ||
          req.method === 'HEAD' ||
          (req.method === 'OPTIONS' && (preflightMethod === 'GET' || preflightMethod === 'HEAD')));
      if (allowWildcardCors) {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
        if (req.method === 'OPTIONS') {
          res.status(204).end();
          return;
        }
      }
    } else if (!req.path.startsWith('/api/livepix/embed/')) {
      res.setHeader('X-Frame-Options', 'DENY');
      res.setHeader(
        'Content-Security-Policy',
        "frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
      );
    }
    const forwardedProto = req.headers['x-forwarded-proto'];
    const protoHeader =
      typeof forwardedProto === 'string' ? forwardedProto.split(',')[0].trim().toLowerCase() : '';
    const hostHeader = (req.get('host') || '').trim().toLowerCase();
    if (
      isProduction &&
      (req.method === 'GET' || req.method === 'HEAD') &&
      (hostHeader === 'leveluplive.com.br' || hostHeader === 'www.leveluplive.com.br') &&
      (protoHeader === 'http' || hostHeader.startsWith('www.'))
    ) {
      res.redirect(301, `https://leveluplive.com.br${req.originalUrl || '/'}`);
      return;
    }
    if (req.method === 'GET' || req.method === 'HEAD') {
      const canonicalRedirect = resolveCanonicalRedirectPath(req.path);
      if (canonicalRedirect) {
        const queryIdx = req.originalUrl.indexOf('?');
        const qs = queryIdx >= 0 ? req.originalUrl.slice(queryIdx) : '';
        res.redirect(301, `${canonicalRedirect}${qs}`);
        return;
      }
    }
    if (req.secure || protoHeader === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    let responseBytesTracked = 0;
    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);
    res.write = ((chunk: unknown, ...args: unknown[]) => {
      if (chunk) {
        responseBytesTracked += Buffer.isBuffer(chunk)
          ? chunk.length
          : typeof chunk === 'string'
            ? Buffer.byteLength(chunk)
            : 0;
      }
      return (origWrite as (...a: unknown[]) => boolean)(chunk, ...args);
    }) as typeof res.write;
    res.end = ((chunk?: unknown, ...args: unknown[]) => {
      if (chunk && typeof chunk !== 'function') {
        responseBytesTracked += Buffer.isBuffer(chunk)
          ? chunk.length
          : typeof chunk === 'string'
            ? Buffer.byteLength(chunk)
            : 0;
      }
      return (origEnd as (...a: unknown[]) => express.Response)(chunk, ...args);
    }) as typeof res.end;

    res.on('finish', () => {
      if (req.path.startsWith('/api/')) {
        const durationMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
        const reqBytes = Number(req.headers['content-length'] || 0) || 0;
        const headerLen = Number(res.getHeader('content-length') || 0) || 0;
        const bytesOut = responseBytesTracked > 0 ? responseBytesTracked : headerLen;
        const cacheHdr = String(
          res.getHeader('x-cache') || res.getHeader('x-tts-cache') || '',
        ).toUpperCase();
        const cacheStatus =
          cacheHdr === 'HIT' ? 'HIT' : cacheHdr === 'MISS' ? 'MISS' : null;
        const recordExtra = {
          method: req.method,
          path: req.path,
          bytesIn: reqBytes,
          bytesOut,
          cacheStatus: cacheStatus as 'HIT' | 'MISS' | null,
        };
        apiMetrics.record(res.statusCode, durationMs, recordExtra);
        globalBandwidthMetrics.record(res.statusCode, durationMs, recordExtra);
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
  const defaultJsonParser = express.json({ limit: '512kb' });
  const mirrorJsonParser = express.json({ limit: '2mb' });
  app.use((req, res, next) => {
    if (req.path === '/api/live-capture/mirror') {
      mirrorJsonParser(req, res, next);
      return;
    }
    defaultJsonParser(req, res, next);
  });
  app.use(express.urlencoded({ extended: false, limit: '64kb' }));

  // Bounded per-IP sliding window rate limiter with strict capacity eviction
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
      while (buckets.size >= MAX_RATE_LIMIT_BUCKETS) {
        const oldestKey = buckets.keys().next().value;
        if (!oldestKey) break;
        buckets.delete(oldestKey);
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

  const mutationRateBuckets = new Map<string, number[]>();
  const checkMutationRateLimit = (ip: string): boolean =>
    checkSlidingWindowLimit(
      mutationRateBuckets,
      ip,
      MUTATION_RATE_WINDOW_MS,
      MUTATION_RATE_MAX_REQUESTS,
    );

  const webhookRateBuckets = new Map<string, number[]>();
  const checkWebhookRateLimit = (ip: string): boolean =>
    checkSlidingWindowLimit(webhookRateBuckets, ip, 60_000, 120);

  const paymentRateBuckets = new Map<string, number[]>();
  const checkPaymentRateLimit = (key: string): boolean =>
    checkSlidingWindowLimit(paymentRateBuckets, key, 60_000, 20);

  const partnershipRateBuckets = new Map<string, number[]>();
  const checkPartnershipRateLimit = (ip: string): boolean =>
    checkSlidingWindowLimit(partnershipRateBuckets, ip, 15 * 60_000, 10);

  const heartbeatRateBuckets = new Map<string, number[]>();
  const checkHeartbeatRateLimit = (key: string): boolean =>
    checkSlidingWindowLimit(heartbeatRateBuckets, key, 60_000, 60);

  const captureConfigRateBuckets = new Map<string, number[]>();
  const checkCaptureConfigRateLimit = (key: string): boolean =>
    checkSlidingWindowLimit(captureConfigRateBuckets, key, 60_000, 60);

  let cachedSchemaSql: string | null = null;
  const getCachedSchemaSql = (): string => {
    if (cachedSchemaSql !== null) return cachedSchemaSql;
    try {
      cachedSchemaSql = fs.readFileSync(path.resolve(__dirname, 'supabase/schema.sql'), 'utf8');
    } catch {
      cachedSchemaSql = '';
    }
    return cachedSchemaSql;
  };
  let warnedMissingMpWebhookSecret = false;

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    noServer: true,
    perMessageDeflate: {
      zlibDeflateOptions: { level: 6 },
      threshold: 512,
      clientNoContextTakeover: true,
      serverNoContextTakeover: true,
      concurrencyLimit: 10,
    },
  });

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
  wsHeartbeat.unref?.();
  wss.on('close', () => clearInterval(wsHeartbeat));

  const MAX_LIVE_CAPTURE_SSE_CLIENTS = 200;
  const liveCaptureSseClients = new Set<{
    res: express.Response;
    targetUserId: string | null;
    targetUsername: string;
    targetGameId: TikTokLiveCaptureGameId | null;
    hasExplicitFilter: boolean;
  }>();

  interface LiveMirrorRecord {
    gameId: TikTokLiveCaptureGameId;
    accountId: string;
    username: string;
    sessionId?: string | null;
    sessionEpoch?: number;
    seq?: number;
    version: number;
    updatedAt: number;
    state: Record<string, unknown>;
  }

  const MAX_LIVE_MIRROR_RECORDS = 500;
  const LIVE_MIRROR_TTL_MS = 6 * 60 * 60 * 1000;
  const MAX_LIVE_MIRROR_BYTES = 1_500_000;
  const liveMirrorByAccountGame = new Map<string, LiveMirrorRecord>();
  const liveMirrorByUsernameGame = new Map<string, LiveMirrorRecord>();
  const liveMirrorLatestByGame = new Map<TikTokLiveCaptureGameId, LiveMirrorRecord>();
  let liveMirrorVersionSeq = 0;

  const pruneExpiredLiveMirrors = () => {
    const cutoff = Date.now() - LIVE_MIRROR_TTL_MS;
    for (const [k, rec] of liveMirrorByAccountGame.entries()) {
      if (rec.updatedAt < cutoff) liveMirrorByAccountGame.delete(k);
    }
    for (const [k, rec] of liveMirrorByUsernameGame.entries()) {
      if (rec.updatedAt < cutoff) liveMirrorByUsernameGame.delete(k);
    }
    for (const [g, rec] of liveMirrorLatestByGame.entries()) {
      if (rec.updatedAt < cutoff) liveMirrorLatestByGame.delete(g);
    }
    if (liveMirrorByAccountGame.size > MAX_LIVE_MIRROR_RECORDS) {
      const oldest = Array.from(liveMirrorByAccountGame.entries())
        .sort((a, b) => a[1].updatedAt - b[1].updatedAt)
        .slice(0, liveMirrorByAccountGame.size - MAX_LIVE_MIRROR_RECORDS);
      for (const [k] of oldest) liveMirrorByAccountGame.delete(k);
    }
  };

  const resolveLiveMirrorRecord = (
    gameId: TikTokLiveCaptureGameId | null,
    accountId: string | null,
    username: string | null,
    hasExplicitFilter = false,
  ): LiveMirrorRecord | null => {
    if (!gameId) return null;
    const cutoff = Date.now() - LIVE_MIRROR_TTL_MS;
    const cleanAccountId = (accountId || '').trim();
    if (cleanAccountId) {
      const byAcc = liveMirrorByAccountGame.get(`${cleanAccountId}::${gameId}`);
      if (byAcc && byAcc.updatedAt >= cutoff) return byAcc;
    }
    const cleanUser = (username || '').trim().replace(/^@+/, '').toLowerCase();
    if (cleanUser) {
      const byUser = liveMirrorByUsernameGame.get(`${cleanUser}::${gameId}`);
      if (byUser && byUser.updatedAt >= cutoff) return byUser;
    }
    const latest = liveMirrorLatestByGame.get(gameId);
    if (latest && latest.updatedAt >= cutoff && (!hasExplicitFilter || (!cleanAccountId && !cleanUser))) {
      return latest;
    }
    return null;
  };

  const broadcastLiveMirrorToSse = (record: LiveMirrorRecord) => {
    if (liveCaptureSseClients.size === 0) return;
    const serialized = safeJsonStringify({ type: 'mirror', payload: record }, 0);
    const sseFrame = `data: ${serialized}\n\n`;
    const recordUserLower = record.username.trim().replace(/^@+/, '').toLowerCase();
    for (const sseClient of liveCaptureSseClients) {
      if (sseClient.res.writableEnded) {
        liveCaptureSseClients.delete(sseClient);
        continue;
      }
      if (sseClient.targetGameId && sseClient.targetGameId !== record.gameId) {
        continue;
      }
      const matchesUserId = Boolean(
        sseClient.targetUserId && sseClient.targetUserId === record.accountId,
      );
      const matchesUsername = Boolean(
        sseClient.targetUsername &&
          recordUserLower &&
          sseClient.targetUsername === recordUserLower,
      );
      const matchesAnyActive =
        !sseClient.hasExplicitFilter || (!sseClient.targetUserId && !sseClient.targetUsername);
      if (matchesUserId || matchesUsername || matchesAnyActive) {
        try {
          sseClient.res.write(sseFrame);
        } catch {
          liveCaptureSseClients.delete(sseClient);
        }
      }
    }
  };

  const broadcastLiveMvpUpdateToSse = (
    accountId: string,
    boundUsername: string | null,
    weeklyTop: unknown,
    dailyState: unknown,
  ) => {
    const cleanUserLower = (boundUsername || '').trim().replace(/^@+/, '').toLowerCase();
    // Keep any cached battle-tiktok live mirror in sync so reloads never revert edited MVPs
    const syncMirrorEntry = (rec: LiveMirrorRecord | undefined) => {
      if (!rec || rec.gameId !== 'battle-tiktok') return;
      if (rec.accountId !== accountId && (!cleanUserLower || rec.username !== cleanUserLower)) return;
      rec.state = {
        ...rec.state,
        weeklyTop,
      };
      liveMirrorVersionSeq += 1;
      rec.version = liveMirrorVersionSeq;
      rec.updatedAt = Date.now();
    };
    syncMirrorEntry(liveMirrorByAccountGame.get(`${accountId}::battle-tiktok`));
    if (cleanUserLower) {
      syncMirrorEntry(liveMirrorByUsernameGame.get(`${cleanUserLower}::battle-tiktok`));
    }
    const latestBtt = liveMirrorLatestByGame.get('battle-tiktok');
    if (latestBtt && latestBtt.accountId === accountId) {
      syncMirrorEntry(latestBtt);
    }

    if (liveCaptureSseClients.size === 0) return;
    const serialized = safeJsonStringify(
      {
        type: 'mvp-update',
        payload: {
          accountId,
          boundUsername: boundUsername || null,
          weeklyTop,
          dailyState,
          updatedAt: Date.now(),
        },
      },
      0,
    );
    const sseFrame = `data: ${serialized}\n\n`;
    for (const sseClient of liveCaptureSseClients) {
      if (sseClient.res.writableEnded) {
        liveCaptureSseClients.delete(sseClient);
        continue;
      }
      if (sseClient.targetGameId && sseClient.targetGameId !== 'battle-tiktok') {
        continue;
      }
      const matchesUserId = Boolean(sseClient.targetUserId && sseClient.targetUserId === accountId);
      const matchesUsername = Boolean(
        sseClient.targetUsername && cleanUserLower && sseClient.targetUsername === cleanUserLower,
      );
      const matchesAnyActive =
        !sseClient.hasExplicitFilter || (!sseClient.targetUserId && !sseClient.targetUsername);
      if (matchesUserId || matchesUsername || matchesAnyActive) {
        try {
          sseClient.res.write(sseFrame);
        } catch {
          liveCaptureSseClients.delete(sseClient);
        }
      }
    }
  };

  const PUBLIC_LIVE_CAPTURE_MSG_TYPES = new Set<ServerWsMessage['type']>([
    'event',
    'snapshot',
    'status',
    'room',
    'stats_delta',
    'cleared',
    'quiz',
  ]);

  const countActiveCaptureSseListeners = (
    targetUserId: string | null,
    targetUsername?: string | null,
  ): number => {
    const cleanUserLower = (targetUsername || '').trim().replace(/^@+/, '').toLowerCase();
    let count = 0;
    for (const sseClient of liveCaptureSseClients) {
      if (sseClient.res.writableEnded) {
        liveCaptureSseClients.delete(sseClient);
        continue;
      }
      const matchesUserId = Boolean(
        sseClient.targetUserId && targetUserId && sseClient.targetUserId === targetUserId,
      );
      const matchesUsername = Boolean(
        sseClient.targetUsername && cleanUserLower && sseClient.targetUsername === cleanUserLower,
      );
      const matchesAnyActive =
        !sseClient.hasExplicitFilter || (!sseClient.targetUserId && !sseClient.targetUsername);
      if (matchesUserId || matchesUsername || matchesAnyActive) {
        count += 1;
      }
    }
    return count;
  };

  const notifyOwnerCaptureListeners = (
    targetUserId: string | null,
    targetUsername?: string | null,
  ) => {
    if (!targetUserId) return;
    const activeListeners = countActiveCaptureSseListeners(targetUserId, targetUsername);
    const serialized = safeJsonStringify(
      {
        type: 'captureListeners',
        payload: { activeListeners },
      } satisfies ServerWsMessage,
      0,
    );
    for (const client of wss.clients) {
      if (client.readyState !== WebSocket.OPEN) continue;
      const clientUserId = (client as WebSocket & { userId?: string }).userId || null;
      if (clientUserId === targetUserId) {
        client.send(serialized);
      }
    }
  };

  const broadcastToUser = (targetUserId: string | null, message: ServerWsMessage) => {
    const serialized = safeJsonStringify(message, 0);
    const rawBytes = Buffer.byteLength(serialized, 'utf8');
    let sentCount = 0;
    for (const client of wss.clients) {
      if (client.readyState !== WebSocket.OPEN) continue;
      const clientUserId = (client as WebSocket & { userId?: string }).userId || null;
      if (targetUserId === null || clientUserId === targetUserId) {
        client.send(serialized);
        sentCount += 1;
      }
    }
    if (liveCaptureSseClients.size > 0 && PUBLIC_LIVE_CAPTURE_MSG_TYPES.has(message.type)) {
      const sourceManager = targetUserId ? managersByUserId.get(targetUserId) ?? manager : manager;
      const sourceUsername = (sourceManager.getSnapshot().username || '').trim().toLowerCase();
      const sseFrame = `data: ${serialized}\n\n`;
      for (const sseClient of liveCaptureSseClients) {
        if (sseClient.res.writableEnded) {
          liveCaptureSseClients.delete(sseClient);
          continue;
        }
        const matchesUserId = Boolean(
          sseClient.targetUserId && targetUserId && sseClient.targetUserId === targetUserId,
        );
        const matchesUsername = Boolean(
          sseClient.targetUsername &&
            sourceUsername &&
            sseClient.targetUsername === sourceUsername,
        );
        const matchesAnyActive = !sseClient.targetUserId && !sseClient.targetUsername;
        if (matchesUserId || matchesUsername || matchesAnyActive) {
          try {
            sseClient.res.write(sseFrame);
            sentCount += 1;
          } catch {
            liveCaptureSseClients.delete(sseClient);
          }
        }
      }
    }
    if (sentCount > 0) {
      apiMetrics.recordWsOutbound(message.type, rawBytes, sentCount, true);
      globalBandwidthMetrics.recordWsOutbound(message.type, rawBytes, sentCount, true);
    }
  };

  const broadcast = (message: ServerWsMessage) => {
    broadcastToUser(primaryManagerOwnerId, message);
  };

  let primaryManagerOwnerId: string | null = null;
  const manager = new TikTokLiveManager(broadcast);
  const managersByUserId = new Map<string, TikTokLiveManager>();
  const lastListenerSeenAtByManagerKey = new Map<string, number>();
  const IDLE_TIKTOK_REAPER_MS = 4 * 60 * 1000;
  const IS_TEST_SERVER =
    Boolean(process.env.NODE_TEST_CONTEXT) ||
    process.execArgv.includes('--test') ||
    process.env.NODE_ENV === 'test';
  const idleTikTokReaper = IS_TEST_SERVER
    ? null
    : setInterval(() => {
        const now = Date.now();
        const checkAndReap = (key: string, userId: string | null, mgr: TikTokLiveManager) => {
          const snap = mgr.getSnapshot({ maxEvents: 0, omitAvailableGifts: true });
          const isLiveOrPending =
            snap.status === 'connected' ||
            snap.status === 'connecting' ||
            snap.status === 'reconnecting';
          if (!isLiveOrPending) {
            lastListenerSeenAtByManagerKey.delete(key);
            return;
          }
          let hasWsListener = false;
          for (const client of wss.clients) {
            if (client.readyState !== WebSocket.OPEN) continue;
            const clientUserId = (client as WebSocket & { userId?: string }).userId || null;
            if (userId === null || clientUserId === userId) {
              hasWsListener = true;
              break;
            }
          }
          const sseListeners = countActiveCaptureSseListeners(userId, snap.username);
          if (hasWsListener || sseListeners > 0) {
            lastListenerSeenAtByManagerKey.set(key, now);
            return;
          }
          const lastSeen = lastListenerSeenAtByManagerKey.get(key) ?? now;
          if (!lastListenerSeenAtByManagerKey.has(key)) {
            lastListenerSeenAtByManagerKey.set(key, now);
            return;
          }
          if (now - lastSeen >= IDLE_TIKTOK_REAPER_MS) {
            lastListenerSeenAtByManagerKey.delete(key);
            logStructured('info', 'tiktok_idle_reaper_disconnect', {
              managerKey: key,
              username: snap.username,
              idleMs: now - lastSeen,
            });
            void mgr.disconnect(
              'Desconectado automaticamente após 4 minutos sem painel ou captura OBS ativos.',
              { preserveDailyProfile: true },
            );
          }
        };

        checkAndReap('primary', primaryManagerOwnerId, manager);
        for (const [uid, mgr] of managersByUserId.entries()) {
          if (mgr === manager) continue;
          checkAndReap(uid, uid, mgr);
        }
      }, 60_000);
  idleTikTokReaper?.unref?.();
  const activeLiveAccountIds = new Set<string>();
  const activeGameByUserId = new Map<string, string>();
  const lastObservedStatusByUser = new Map<string, string>();
  const accountStore = new AccountStore(options?.storageDir);
  const platformDataRepo = new PlatformDataRepository(options?.storageDir || 'prod');
  const partnerRepo = new PartnerRepository(options?.storageDir || 'prod');
  let activeLiveAccountId: string | null = null;

  const enrichAccountWithPartnerAsync = async <T extends { id: string }>(account: T) => {
    const flags = await partnerRepo.getPartnerAccountFlagsAsync(account.id);
    return {
      ...account,
      ...flags,
    };
  };

  const extractLiveStatsFromManager = (
    userManager: TikTokLiveManager,
  ): ActiveLiveStatsInput => {
    const snap = userManager.getSnapshot();
    return {
      tiktokUsername: snap.username,
      diamondCount: snap.stats.diamondCount ?? 0,
      giftCount: snap.stats.giftCount ?? 0,
      likeCount: Math.max(snap.stats.likeCount ?? 0, snap.stats.totalLikeCount ?? 0),
      followCount: snap.stats.followCount ?? 0,
      viewerCount: snap.stats.viewerCount ?? 0,
    };
  };

  const VALID_ACTIVE_GAME_IDS = new Set([
    'battle-tiktok',
    'community-tower',
    'farm-fury',
    'tower',
    'ranking-arena',
    'ranking',
  ]);

  const collectRealTimeActiveBroadcasts = (
    accounts: Array<{
      id: string;
      email: string;
      displayName: string;
      timeWallet?: ReturnType<typeof sanitizeTimeWallet>;
    }>,
  ) => {
    const accountById = new Map(accounts.map((a) => [a.id, a]));
    const broadcasts: Array<{
      userId: string;
      email: string;
      displayName: string;
      tiktokUsername: string;
      status: 'connected' | 'reconnecting' | 'connecting';
      roomId: string | null;
      viewerCount: number;
      diamondsEarned: number;
      giftsReceived: number;
      likesReceived: number;
      newFollowers: number;
      startedAt: number;
      durationSeconds: number;
      activeGame: string | null;
    }> = [];
    const seenUserIds = new Set<string>();
    const now = Date.now();

    for (const [userId, userManager] of managersByUserId.entries()) {
      const snap = userManager.getSnapshot();
      if (
        snap.status !== 'connected' &&
        snap.status !== 'reconnecting' &&
        snap.status !== 'connecting'
      ) {
        continue;
      }
      seenUserIds.add(userId);
      const acc = accountById.get(userId);
      const activeSess = acc?.timeWallet?.activeSession;
      const startedAt = snap.connectedAt || activeSess?.startedAt || now;
      broadcasts.push({
        userId,
        email: acc?.email || '—',
        displayName: acc?.displayName || 'Streamer',
        tiktokUsername: snap.username || activeSess?.tiktokUsername || '—',
        status: snap.status,
        roomId: snap.roomId ?? activeSess?.roomId ?? null,
        viewerCount: Math.max(0, snap.stats.viewerCount || 0),
        diamondsEarned: Math.max(0, snap.stats.diamondCount || 0),
        giftsReceived: Math.max(0, snap.stats.giftCount || 0),
        likesReceived: Math.max(snap.stats.likeCount || 0, snap.stats.totalLikeCount || 0),
        newFollowers: Math.max(0, snap.stats.followCount || 0),
        startedAt,
        durationSeconds: Math.max(0, Math.floor((now - startedAt) / 1000)),
        activeGame: activeGameByUserId.get(userId) ?? null,
      });
    }

    // Include any account whose server billing session is still active/recent even if on a reconnecting gap
    for (const acc of accounts) {
      if (seenUserIds.has(acc.id)) continue;
      const activeSess = acc.timeWallet?.activeSession;
      if (!activeSess) continue;
      const staleMs = now - Math.max(activeSess.lastHeartbeatAt || 0, activeSess.startedAt || 0);
      if (staleMs > 5 * 60 * 1000) continue;
      broadcasts.push({
        userId: acc.id,
        email: acc.email,
        displayName: acc.displayName,
        tiktokUsername: activeSess.tiktokUsername,
        status: activeSess.status === 'paused_reconnect' ? 'reconnecting' : 'connected',
        roomId: activeSess.roomId ?? null,
        viewerCount: 0,
        diamondsEarned: 0,
        giftsReceived: 0,
        likesReceived: 0,
        newFollowers: 0,
        startedAt: activeSess.startedAt,
        durationSeconds: Math.max(0, Math.floor((now - activeSess.startedAt) / 1000)),
        activeGame: activeGameByUserId.get(acc.id) ?? null,
      });
    }

    broadcasts.sort((a, b) => b.viewerCount - a.viewerCount || b.startedAt - a.startedAt);
    return broadcasts;
  };

  const attachManagerLifecycleListeners = (
    userManager: TikTokLiveManager,
    resolveOwnerId: () => string | null,
  ) => {
    let lastObservedStatus = userManager.getSnapshot().status;
    userManager.onStatusChange((statusPayload) => {
      const nextStatus = statusPayload.status;
      if (nextStatus === lastObservedStatus) return;
      const prevStatus = lastObservedStatus;
      lastObservedStatus = nextStatus;

      const ownerId = resolveOwnerId();
      if (ownerId) {
        lastObservedStatusByUser.set(ownerId, nextStatus);
      }

      if (nextStatus === 'reconnecting' && ownerId) {
        void accountStore.pauseLiveBillingSessionAsync(
          ownerId,
          'Conexão oscilou — cobrança pausada durante reconexão',
        );
        void platformDataRepo.recordSystemEventAsync({
          category: 'live_reconnect',
          severity: 'warning',
          message: `Reconexão automática iniciada em @${statusPayload.username}`,
          detail:
            statusPayload.lastError?.detail ||
            'Oscilação de rede detectada; cobrança de horas pausada.',
          userId: ownerId,
          tiktokUsername: statusPayload.username,
        });
        broadcastToUser(ownerId, {
          type: 'timeStatus',
          payload: {
            userId: ownerId,
            paused: true,
            message:
              'Conexão perdida — reconectando automaticamente com contagem de horas pausada.',
          },
        });
      } else if (
        nextStatus === 'connected' &&
        ownerId &&
        (prevStatus === 'reconnecting' || prevStatus === 'error')
      ) {
        activeLiveAccountIds.add(ownerId);
        void accountStore.resumeLiveBillingSessionAsync(ownerId, statusPayload.roomId);
        void platformDataRepo.recordSystemEventAsync({
          category: 'live_reconnect',
          severity: 'info',
          message: `Live @${statusPayload.username} reconectada com sucesso`,
          userId: ownerId,
          tiktokUsername: statusPayload.username,
        });
        broadcastToUser(ownerId, {
          type: 'timeStatus',
          payload: {
            userId: ownerId,
            paused: false,
            message: 'Conexão recuperada — contagem de horas retomada.',
          },
        });
      } else if (nextStatus === 'disconnected' && ownerId) {
        activeLiveAccountIds.delete(ownerId);
        activeGameByUserId.delete(ownerId);
        if (activeLiveAccountId === ownerId) {
          activeLiveAccountId = null;
        }
        const reason = statusPayload.lastError?.detail || 'Transmissão encerrada.';
        void accountStore.endLiveBillingSessionAsync(
          ownerId,
          reason,
          false,
          extractLiveStatsFromManager(userManager),
        );
        void platformDataRepo.recordSystemEventAsync({
          category: 'live_disconnect',
          severity: statusPayload.lastError ? 'warning' : 'info',
          message: `Transmissão @${statusPayload.username} desconectada`,
          detail: reason,
          userId: ownerId,
          tiktokUsername: statusPayload.username,
        });
      } else if (nextStatus === 'error' && statusPayload.lastError) {
        if (ownerId) {
          void accountStore.pauseLiveBillingSessionAsync(ownerId, statusPayload.lastError.detail);
        }
        void platformDataRepo.recordSystemEventAsync({
          category: 'system_error',
          severity: 'error',
          message: statusPayload.lastError.title,
          detail: statusPayload.lastError.detail,
          userId: ownerId,
          tiktokUsername: statusPayload.username,
        });
      }
    });
  };

  attachManagerLifecycleListeners(manager, () => primaryManagerOwnerId ?? activeLiveAccountId);

  const getManagerForUser = (userId?: string | null): TikTokLiveManager => {
    if (!userId) return manager;
    const existing = managersByUserId.get(userId);
    if (existing) return existing;
    if (!primaryManagerOwnerId) {
      primaryManagerOwnerId = userId;
      manager.setOwnerAccountId(userId);
      managersByUserId.set(userId, manager);
      return manager;
    }
    const scopedManager = new TikTokLiveManager((msg) => broadcastToUser(userId, msg), userId);
    const currentPool = manager.getSnapshot().quiz;
    void currentPool;
    attachManagerLifecycleListeners(scopedManager, () => userId);
    managersByUserId.set(userId, scopedManager);
    return scopedManager;
  };

  const syncQuizPoolAcrossManagers = (questions: Awaited<ReturnType<typeof loadAllQuizQuestionsFromDatabase>>) => {
    if (questions.length === 0) return;
    manager.setQuizPool(questions);
    for (const m of managersByUserId.values()) {
      if (m !== manager) {
        m.setQuizPool(questions);
      }
    }
  };

  // 5-second server-authoritative billing & exhaustion watchdog across all active players
  const billingWatchdog = setInterval(async () => {
    const owners = new Set<string>(activeLiveAccountIds);
    if (activeLiveAccountId) owners.add(activeLiveAccountId);
    if (owners.size === 0) return;

    for (const ownerId of owners) {
      try {
        const userManager = getManagerForUser(ownerId);
        const snap = userManager.getSnapshot();
        const tick = await accountStore.heartbeatLiveBillingSessionAsync(ownerId, {
          isUpstreamHealthy: snap.status === 'connected',
          roomId: snap.roomId,
          liveStats: extractLiveStatsFromManager(userManager),
        });
        if (tick.ok && tick.exhausted) {
          activeLiveAccountIds.delete(ownerId);
          if (activeLiveAccountId === ownerId) {
            activeLiveAccountId = null;
          }
          broadcastToUser(ownerId, {
            type: 'timeStatus',
            payload: {
              userId: ownerId,
              exhausted: true,
              message:
                'Seu saldo de horas chegou a zero. A transmissão foi encerrada automaticamente.',
            },
          });
          await platformDataRepo.recordSystemEventAsync({
            category: 'time_exhausted',
            severity: 'warning',
            message: `Saldo de horas zerado para @${snap.username}`,
            detail: 'Transmissão encerrada automaticamente pelo watchdog do servidor.',
            userId: ownerId,
            tiktokUsername: snap.username,
          });
          await userManager.disconnect('Seu saldo de horas disponíveis chegou a zero.');
        }
      } catch {
        // Watchdog tick must never crash event loop
      }
    }
  }, 5_000);
  billingWatchdog.unref?.();

  const closeUserWebSockets = (userId: string, reason = 'Sessão encerrada.') => {
    for (const client of wss.clients) {
      const wsWithUser = client as WebSocket & { userId?: string };
      if (wsWithUser.userId === userId) {
        try {
          client.close(4001, reason);
        } catch {
          try {
            client.terminate();
          } catch {
            // Ignore already-closed sockets
          }
        }
      }
    }
  };

  const MAX_WS_CONNECTIONS = 500;
  server.on('upgrade', async (request, socket, head) => {
    let pathname = '';
    let queryToken: string | null = null;
    try {
      const parsedUrl = new URL(request.url || '/', 'http://localhost');
      pathname = parsedUrl.pathname;
      const rawTok = parsedUrl.searchParams.get('token');
      if (rawTok && /^[a-f0-9]{64}$/i.test(rawTok.trim())) {
        queryToken = rawTok.trim();
      }
    } catch {
      pathname = '';
    }
    if (pathname !== '/ws') return;

    // Cross-Site WebSocket Hijacking (CSWSH) protection: validate Origin header when present
    const wsOriginHeader =
      typeof request.headers.origin === 'string' ? request.headers.origin.trim() : '';
    if (wsOriginHeader) {
      const reqHost = (
        (typeof request.headers['x-forwarded-host'] === 'string'
          ? request.headers['x-forwarded-host'].split(',')[0].trim()
          : request.headers.host) || ''
      ).toLowerCase();
      let originAllowed = false;
      try {
        const parsedWsOrigin = new URL(wsOriginHeader);
        const wsHost = parsedWsOrigin.host.toLowerCase();
        if (reqHost && wsHost === reqHost) {
          originAllowed = true;
        } else if (
          parsedWsOrigin.hostname.toLowerCase() === 'leveluplive.com.br' ||
          parsedWsOrigin.hostname.toLowerCase() === 'www.leveluplive.com.br'
        ) {
          originAllowed = true;
        } else if (process.env.APP_URL) {
          const appOrigin = new URL(process.env.APP_URL);
          if (parsedWsOrigin.origin === appOrigin.origin) {
            originAllowed = true;
          }
        }
      } catch {
        originAllowed = false;
      }
      if (!originAllowed) {
        socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return;
      }
    }

    if (wss.clients.size >= MAX_WS_CONNECTIONS) {
      socket.write('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    const cookieToken = accountStore.extractTokenFromCookieHeader(request.headers.cookie);
    const token = queryToken || cookieToken;
    const wsAccount = token
      ? await accountStore.authenticateBearerHeaderAsync(`Bearer ${token}`)
      : null;

    if (!wsAccount) {
      socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      (ws as WebSocket & { userId?: string }).userId = wsAccount.id;
      wss.emit('connection', ws, request);
    });
  });

  // Hydrate full question bank and dynamic platform config directly from database on backend startup
  if (!options?.skipDatabaseHydration) {
    void loadAllQuizQuestionsFromDatabase().then((dbQuestions) => {
      if (dbQuestions.length > 0) {
        manager.loadQuestionsFromDatabase(dbQuestions);
        logStructured('info', 'quiz_database_hydrated', { count: dbQuestions.length });
      }
    });
    // Never run destructive data purge automatically on production boot (admin-only explicit route)
    void platformDataRepo.ensureHydratedAsync();
  }

  const isHttpsRequest = (req?: express.Request): boolean => {
    if (!req) return false;
    if (req.secure) return true;
    const forwardedProto = req.headers['x-forwarded-proto'];
    return typeof forwardedProto === 'string' && forwardedProto.toLowerCase().includes('https');
  };

  const resolveRequestToken = (req: express.Request): string | null => {
    const authHeader = req.headers.authorization;
    if (typeof authHeader === 'string') {
      const match = /^Bearer\s+([a-f0-9]{64})$/i.exec(authHeader.trim());
      if (match) return match[1];
    }
    return accountStore.extractTokenFromCookieHeader(req.headers.cookie);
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
    if (!token && req) {
      token = resolveRequestToken(req) || undefined;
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
    const token = resolveRequestToken(req);
    const account = token ? accountStore.authenticateBearerHeader(`Bearer ${token}`) : null;
    if (!account) {
      res.status(401).json({ ok: false, error: 'Sessão expirada ou não autenticada. Faça login novamente.' });
      return null;
    }
    return account;
  };

  const requireAuthenticatedAccountAsync = async (
    req: express.Request,
    res: express.Response,
  ) => {
    const token = resolveRequestToken(req);
    if (!token) {
      res.status(401).json({ ok: false, error: 'Sessão expirada ou não autenticada. Faça login novamente.' });
      return null;
    }
    if (!accountStore.isSupabaseReady()) {
      res.status(503).json({
        ok: false,
        error: 'Serviço temporariamente indisponível no momento. Tente novamente em instantes.',
      });
      return null;
    }
    const account = await accountStore.authenticateBearerHeaderAsync(`Bearer ${token}`);
    if (!account) {
      res.status(401).json({ ok: false, error: 'Sessão expirada ou não autenticada. Faça login novamente.' });
      return null;
    }
    return account;
  };

  const isAdminAccount = (account: { isAdmin?: boolean; email: string } | null | undefined): boolean =>
    Boolean(account && (account.isAdmin || accountStore.isAdminEmail(account.email)));

  const requireAdminAccountAsync = async (
    req: express.Request,
    res: express.Response,
  ) => {
    const account = await requireAuthenticatedAccountAsync(req, res);
    if (!account) return null;
    if (!isAdminAccount(account)) {
      res.status(403).json({
        ok: false,
        error: 'Acesso não autorizado.',
      });
      return null;
    }
    return account;
  };

  const isTrustedMutationOrigin = (req: express.Request): boolean => {
    if (typeof req.headers.authorization === 'string' && req.headers.authorization.startsWith('Bearer ')) {
      return true;
    }
    if (req.headers['x-requested-with'] === 'XMLHttpRequest') {
      return true;
    }
    const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
    const forwardedHost =
      typeof req.headers['x-forwarded-host'] === 'string'
        ? req.headers['x-forwarded-host'].split(',')[0].trim()
        : req.get('host') || '';
    if (!originHeader || !forwardedHost) return false;
    try {
      return new URL(originHeader).host.toLowerCase() === forwardedHost.toLowerCase();
    } catch {
      return false;
    }
  };

  registerTikTokDeveloperPortalRoutes(app, {
    requireAuth: async (req, res) => {
      const admin = await requireAdminAccountAsync(req, res);
      return Boolean(admin);
    },
    isTrustedMutationOrigin,
  });

  registerLivePixCurrencyEmbedRoutes(app);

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

  // Authentication endpoints (async scrypt hashed passwords + server-verified Bearer sessions)
  app.post('/api/auth/register', async (req, res) => {
    accountStore.hydrateFromCookieHeader(req.headers.cookie);
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!accountStore.checkRateLimit(`reg:${clientIp}`)) {
      res.status(429).json({ ok: false, error: 'Muitas tentativas seguidas. Aguarde alguns minutos.' });
      return;
    }

    const rawEmail = typeof req.body?.email === 'string' ? req.body.email : '';
    const antiAbuse =
      rawEmail.trim().length > 0
        ? await evaluateAuthAntiAbuseAsync({
            email: rawEmail,
            clientIp,
            deviceFingerprint:
              req.body?.deviceFingerprint ??
              req.body?.device_fingerprint ??
              req.headers['x-device-fingerprint'],
            recaptchaToken: req.body?.recaptchaToken ?? req.body?.recaptcha_token,
            userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '',
            flow: 'signup',
            scope: options?.storageDir || 'prod',
          })
        : null;

    if (antiAbuse && !antiAbuse.ok) {
      res.status(antiAbuse.statusCode).json({
        ok: false,
        code: antiAbuse.code,
        error: antiAbuse.error,
        ...(antiAbuse.challengeRequired
          ? { challengeRequired: true, challengeType: antiAbuse.challengeType ?? null }
          : {}),
      });
      return;
    }

    const result = await accountStore.registerAsync({
      displayName: typeof req.body?.displayName === 'string' ? req.body.displayName : '',
      email: rawEmail,
      password: typeof req.body?.password === 'string' ? req.body.password : '',
      eligibleForFreeLive: antiAbuse ? antiAbuse.eligibleForFreeLive : true,
    });

    if (!result.ok) {
      res.status(result.statusCode).json({ ok: false, error: result.error });
      return;
    }

    if (antiAbuse && antiAbuse.ok) {
      await recordAuthDeviceBindingAsync({
        userId: result.account.id,
        flow: 'signup',
        emailHash: antiAbuse.emailHash,
        deviceFingerprintHash: antiAbuse.deviceFingerprintHash,
        ipHash: antiAbuse.ipHash,
        trustStatus: antiAbuse.trustStatus,
        riskFlags: antiAbuse.riskFlags,
        recaptchaScore: antiAbuse.recaptchaScore,
        eligibleForFreeLive: antiAbuse.eligibleForFreeLive,
        scope: options?.storageDir || 'prod',
      });
    }

    // Validate and permanently bind partner referral (explicit body primary, cookie secondary fallback)
    const rawBodyRef = typeof req.body?.referralCode === 'string' ? req.body.referralCode : '';
    const rawCookieRef = extractReferralCodeFromCookieHeader(req.headers.cookie);
    const candidateRef = rawBodyRef.trim() || rawCookieRef;
    if (candidateRef) {
      try {
        const accountsById = await accountStore.getPublicAccountsMapAsync();
        await partnerRepo.bindReferralOnSignupAsync({
          referredUserId: result.account.id,
          referredEmail: result.account.email,
          rawReferralCode: candidateRef,
          signupMethod: 'email',
          accountsById,
          createdAt: result.account.createdAt,
        });
      } catch {
        // Referral attribution must never break regular user signup
      }
    }

    setSignedVaultCookie(res, result.account.id, undefined, result.token, req);
    const enrichedAccount = await enrichAccountWithPartnerAsync(result.account);
    res.status(201).json({
      ok: true,
      token: result.token,
      account: enrichedAccount,
      signupBonusGranted: result.signupBonusGranted,
    });
  });

  app.post('/api/auth/login', async (req, res) => {
    accountStore.hydrateFromCookieHeader(req.headers.cookie);
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const rawEmail = typeof req.body?.email === 'string' ? req.body.email : '';
    if (
      !accountStore.checkRateLimit(`login:${clientIp}`) ||
      !accountStore.checkAccountBruteForceLimit('login_acct', rawEmail, 10)
    ) {
      res.status(429).json({ ok: false, error: 'Muitas tentativas de login. Aguarde alguns minutos.' });
      return;
    }

    const rawDeviceFingerprint =
      req.body?.deviceFingerprint ??
      req.body?.device_fingerprint ??
      req.headers['x-device-fingerprint'];

    const loginAntiAbuse =
      rawEmail.trim().length > 0 && rawDeviceFingerprint
        ? await evaluateAuthAntiAbuseAsync({
            email: rawEmail,
            clientIp,
            deviceFingerprint: rawDeviceFingerprint,
            recaptchaToken: req.body?.recaptchaToken ?? req.body?.recaptcha_token,
            userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '',
            flow: 'login',
            scope: options?.storageDir || 'prod',
          })
        : null;

    if (loginAntiAbuse && !loginAntiAbuse.ok) {
      res.status(loginAntiAbuse.statusCode).json({
        ok: false,
        code: loginAntiAbuse.code,
        error: loginAntiAbuse.error,
        ...(loginAntiAbuse.challengeRequired
          ? { challengeRequired: true, challengeType: loginAntiAbuse.challengeType ?? null }
          : {}),
      });
      return;
    }

    const result = await accountStore.loginAsync({
      email: rawEmail,
      password: typeof req.body?.password === 'string' ? req.body.password : '',
    });

    if (!result.ok) {
      res.status(result.statusCode).json({ ok: false, error: result.error });
      return;
    }

    if (loginAntiAbuse && loginAntiAbuse.ok) {
      await recordAuthDeviceBindingAsync({
        userId: result.account.id,
        flow: 'login',
        emailHash: loginAntiAbuse.emailHash,
        deviceFingerprintHash: loginAntiAbuse.deviceFingerprintHash,
        ipHash: loginAntiAbuse.ipHash,
        trustStatus: loginAntiAbuse.trustStatus,
        riskFlags: loginAntiAbuse.riskFlags,
        recaptchaScore: loginAntiAbuse.recaptchaScore,
        scope: options?.storageDir || 'prod',
      });
    }

    setSignedVaultCookie(res, result.account.id, undefined, result.token, req);
    const enrichedAccount = await enrichAccountWithPartnerAsync(result.account);
    res.json({
      ok: true,
      token: result.token,
      account: enrichedAccount,
      signupBonusGranted: result.signupBonusGranted,
    });
  });

  app.post('/api/auth/request-password-reset', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    if (
      !accountStore.checkRateLimit(`recover_req:${clientIp}`, 10) ||
      !accountStore.checkAccountBruteForceLimit('recover_acct', rawEmail, 5)
    ) {
      res.status(429).json({
        ok: false,
        error: 'Muitas solicitações de recuperação seguidas. Aguarde alguns minutos.',
      });
      return;
    }

    if (!rawEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(rawEmail)) {
      res.status(400).json({ ok: false, error: 'Informe um endereço de e-mail válido.' });
      return;
    }

    const resendApiKey = (process.env.RESEND_API_KEY || '').trim();
    if (!resendApiKey) {
      res.json({
        ok: true,
        emailDeliveryConfigured: false,
        message:
          'O envio automático por e-mail ainda não está ativo neste servidor. Clique em "Suporte" no WhatsApp oficial para receber seu código único de recuperação (válido por 15 min) e cole-o abaixo.',
      });
      return;
    }

    // Anti-enumeration: always return uniform 200 regardless of whether email exists
    try {
      const issued = await accountStore.issuePasswordRecoveryTokenAsync(rawEmail, 900);
      if (issued.ok) {
        const fromAddress =
          (process.env.EMAIL_FROM || '').trim() || 'Level Up Live <noreply@leveluplive.com.br>';
        const safeCode = issued.recoveryToken;
        const emailHtml = `
          <div style="font-family:system-ui,-apple-system,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#090C15;color:#F8FAFC;border-radius:16px;">
            <h2 style="margin:0 0 12px;color:#00E5FF;">Level Up Live — Código de Recuperação</h2>
            <p style="color:#CBD5E1;line-height:1.6;">Recebemos uma solicitação para redefinir a senha da sua conta <strong>${issued.account.email}</strong>.</p>
            <p style="color:#CBD5E1;line-height:1.6;">Copie o código único abaixo (válido por <strong>15 minutos</strong>) e cole na tela de redefinição de senha:</p>
            <div style="background:#121726;border:1px solid #00D8FF;border-radius:12px;padding:14px;margin:16px 0;font-family:monospace;font-size:14px;word-break:break-all;color:#FFFFFF;">${safeCode}</div>
            <p style="color:#94A3B8;font-size:12px;">Se você não solicitou esta alteração, ignore este e-mail com segurança — sua senha não foi modificada.</p>
          </div>
        `;
        await fetch('https://api.resend.com/emails', {
          method: 'POST',
          signal: AbortSignal.timeout(10_000),
          headers: {
            Authorization: `Bearer ${resendApiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: fromAddress,
            to: [issued.account.email],
            subject: 'Seu código de recuperação de senha — Level Up Live',
            html: emailHtml,
          }),
        }).catch(() => {});
      }
    } catch {
      // Uniform response to avoid leaking account existence or email errors
    }

    res.json({
      ok: true,
      emailDeliveryConfigured: true,
      message:
        'Se este e-mail estiver cadastrado, enviamos um código único de recuperação válido por 15 minutos. Verifique sua caixa de entrada e spam.',
    });
  });

  app.post('/api/auth/recover-password', async (req, res) => {
    accountStore.hydrateFromCookieHeader(req.headers.cookie);
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const rawEmail = typeof req.body?.email === 'string' ? req.body.email : '';
    if (
      !accountStore.checkRateLimit(`recover:${clientIp}`) ||
      !accountStore.checkAccountBruteForceLimit('recover_acct', rawEmail, 5)
    ) {
      res.status(429).json({ ok: false, error: 'Muitas tentativas de recuperação. Aguarde alguns minutos.' });
      return;
    }

    // Uniform recovery path (no role/email enumeration; requires server-verified single-use recoveryToken)
    const result = await accountStore.recoverPasswordAsync({
      email: rawEmail,
      displayName: typeof req.body?.displayName === 'string' ? req.body.displayName : '',
      recoveryToken: typeof req.body?.recoveryToken === 'string' ? req.body.recoveryToken : '',
      newPassword: typeof req.body?.newPassword === 'string' ? req.body.newPassword : '',
    });

    if (!result.ok) {
      res.status(result.statusCode).json({ ok: false, error: result.error });
      return;
    }

    closeUserWebSockets(result.account.id, 'Senha redefinida.');
    setSignedVaultCookie(res, result.account.id, undefined, result.token, req);
    const enrichedAccount = await enrichAccountWithPartnerAsync(result.account);
    res.json({
      ok: true,
      token: result.token,
      account: enrichedAccount,
    });
  });

  app.post('/api/auth/sync', async (req, res) => {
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
      (await accountStore.authenticateBearerHeaderAsync(req.headers.authorization)) ||
      (cookieToken ? await accountStore.authenticateBearerHeaderAsync(`Bearer ${cookieToken}`) : null);
    const token = typeof req.body?.token === 'string' ? req.body.token : undefined;
    const synced = await accountStore.syncAccountFromClientAsync({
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
    const enrichedAccount = await enrichAccountWithPartnerAsync(synced.account);
    res.json({ ok: true, token: synced.token, account: enrichedAccount });
  });

  app.post('/api/auth/logout', async (req, res) => {
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const token = resolveRequestToken(req);
    if (token) {
      const authed = await accountStore.authenticateBearerHeaderAsync(`Bearer ${token}`);
      await accountStore.logoutAsync(token);
      if (authed) {
        closeUserWebSockets(authed.id, 'Logout realizado.');
      }
    }
    res.setHeader('Set-Cookie', accountStore.buildClearAccountCookie(isHttpsRequest(req)));
    res.json({ ok: true });
  });

  app.get('/api/auth/me', async (req, res) => {
    const hasAuthHeader = typeof req.headers.authorization === 'string' && req.headers.authorization.trim().length > 0;
    const hasVaultCookie = typeof req.headers.cookie === 'string' && req.headers.cookie.includes('tlq_vault=');
    if (!hasAuthHeader && !hasVaultCookie) {
      res.json({ ok: false, authenticated: false, account: null });
      return;
    }
    const account = await requireAuthenticatedAccountAsync(req, res);
    if (!account) return;
    const activeToken = resolveRequestToken(req) || undefined;
    setSignedVaultCookie(res, account.id, req.headers.authorization, activeToken, req);
    const enrichedAccount = await enrichAccountWithPartnerAsync(account);
    res.json({ ok: true, token: activeToken, account: enrichedAccount });
  });

  // TikTok Login Kit OAuth v2 (user.info.basic)
  const consumedOAuthNonces = new Map<string, number>();

  app.get('/api/auth/tiktok/status', (_req, res) => {
    const cfg = getTikTokOAuthConfig();
    res.json({
      ok: true,
      configured: cfg.configured,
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
        error: 'Login com TikTok indisponível no momento.',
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
    const rawQueryRef = typeof req.query.ref === 'string' ? req.query.ref : '';
    const rawCookieRef = extractReferralCodeFromCookieHeader(req.headers.cookie);
    const cleanRef = normalizePartnerReferralCode(rawQueryRef || rawCookieRef);
    const state = createSignedOAuthState(redirectUri, getOAuthStateSecret(), Date.now(), cleanRef);
    const stateNonce = state.split('.')[0] || '';
    const pkce = generatePkcePair();
    res.setHeader(
      'Set-Cookie',
      buildOAuthBindingCookie(stateNonce, pkce.codeVerifier, getOAuthStateSecret(), isHttpsRequest(req)),
    );
    const url = buildTikTokAuthorizeUrl({
      clientKey: cfg.clientKey,
      redirectUri,
      state,
      scope: cfg.scope,
      codeChallenge: pkce.codeChallenge,
    });

    res.json({ ok: true, url, redirectUri });
  });

  app.get('/api/auth/tiktok/session', async (req, res) => {
    accountStore.hydrateFromCookieHeader(req.headers.cookie);
    const token = accountStore.extractTokenFromCookieHeader(req.headers.cookie);
    if (!token) {
      res.status(401).json({ ok: false, error: 'Sessão TikTok não encontrada.' });
      return;
    }
    const account = await accountStore.authenticateBearerHeaderAsync(`Bearer ${token}`);
    if (!account) {
      res.status(401).json({ ok: false, error: 'Sessão TikTok expirada.' });
      return;
    }
    setSignedVaultCookie(res, account.id, undefined, token, req);
    const enrichedAccount = await enrichAccountWithPartnerAsync(account);
    res.json({ ok: true, token, account: enrichedAccount });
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

    // Bind OAuth state + PKCE code_verifier to the originating browser cookie (prevents Login CSRF)
    const bindingCheck = verifyOAuthBindingCookie(
      req.headers.cookie,
      stateCheck.nonce,
      getOAuthStateSecret(),
    );
    if (!bindingCheck.ok) {
      res.setHeader('Set-Cookie', buildClearOAuthBindingCookie(isHttpsRequest(req)));
      sendPopup(400, {
        ok: false,
        origin,
        errorMessage: 'Sessão de autorização TikTok não corresponde ao navegador atual. Tente entrar novamente.',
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
      codeVerifier: bindingCheck.codeVerifier,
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

    const loginRes = await accountStore.loginWithTikTokAsync(profileRes.profile);
    if (!loginRes.ok) {
      sendPopup(loginRes.statusCode, {
        ok: false,
        origin,
        errorMessage: loginRes.error,
      });
      return;
    }

    // Bind referral strictly for brand-new TikTok OAuth accounts (never overwrite/switch existing users)
    const oauthRef =
      stateCheck.referralCode || extractReferralCodeFromCookieHeader(req.headers.cookie);
    if (loginRes.isNewAccount && oauthRef) {
      try {
        const accountsById = await accountStore.getPublicAccountsMapAsync();
        await partnerRepo.bindReferralOnSignupAsync({
          referredUserId: loginRes.account.id,
          referredEmail: loginRes.account.email,
          rawReferralCode: oauthRef,
          signupMethod: 'tiktok_oauth',
          accountsById,
          createdAt: loginRes.account.createdAt,
        });
      } catch {
        // Referral attribution must never break TikTok OAuth login
      }
    }

    const vaultCookie = accountStore.exportSignedAccountCookie(
      loginRes.account.id,
      loginRes.token,
      isHttpsRequest(req),
    );
    const clearBindCookie = buildClearOAuthBindingCookie(isHttpsRequest(req));
    res.setHeader('Set-Cookie', vaultCookie ? [vaultCookie, clearBindCookie] : clearBindCookie);
    sendPopup(200, {
      ok: true,
      origin,
      signupBonusGranted: Boolean(loginRes.signupBonusGranted),
    });
  });

  // Per-account isolated settings & live performance metrics (persisted in Supabase PostgreSQL)
  app.put('/api/account/settings', async (req, res) => {
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const account = await requireAuthenticatedAccountAsync(req, res);
    if (!account) return;

    const rawBody = req.body && typeof req.body === 'object' ? req.body : {};
    const patch = { ...(rawBody as Record<string, unknown>) };
    const confirmProgressReset = patch.confirmProgressReset === true;
    delete patch.confirmProgressReset;

    // Protect existing bound @handle from silent background settings overwrites
    if (typeof patch.tiktokUsername === 'string') {
      const currentBound =
        normalizeBoundTikTokHandle(account.tiktokBinding?.username) ??
        normalizeBoundTikTokHandle(account.settings.tiktokUsername);
      const incomingBound = normalizeBoundTikTokHandle(patch.tiktokUsername);
      if (currentBound && incomingBound !== currentBound && !confirmProgressReset) {
        delete patch.tiktokUsername;
      }
    }

    const updated = await accountStore.updateSettingsAsync(account.id, patch);
    if (!updated.ok) {
      res.status(updated.statusCode).json({ ok: false, error: updated.error });
      return;
    }
    res.json({ ok: true, account: updated.account });
  });

  app.post('/api/account/tiktok-binding', async (req, res) => {
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const account = await requireAuthenticatedAccountAsync(req, res);
    if (!account) return;

    const username = typeof req.body?.username === 'string' ? req.body.username : '';
    const confirmed30DayLock = req.body?.confirmed30DayLock === true;
    const confirmProgressReset = req.body?.confirmProgressReset === true;

    const result = await accountStore.bindTikTokAccountAsync(
      account.id,
      username,
      confirmed30DayLock || confirmProgressReset,
    );
    if (!result.ok) {
      res.status(result.statusCode).json({ ok: false, error: result.error });
      return;
    }

    res.json({
      ok: true,
      account: result.account,
      weeklyProgressReset: false,
    });
  });

  // Persistent weekly & daily ranking exclusively for Battle TikTok, scoped to the user's account ID (account.id)
  app.get('/api/battle-tiktok/weekly-top', async (req, res) => {
    const account = await requireAuthenticatedAccountAsync(req, res);
    if (!account) return;

    const result = await accountStore.getBattleTikTokWeeklyTopAsync(account.id);
    if (!result.ok) {
      res.status(result.statusCode).json({ ok: false, error: result.error });
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      accountId: result.accountId,
      boundUsername: result.boundUsername,
      weekKey: result.weekKey,
      weeklyTop: result.weeklyTop,
      dailyState: result.dailyState,
    });
  });

  app.put('/api/battle-tiktok/weekly-top', async (req, res) => {
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const account = await requireAuthenticatedAccountAsync(req, res);
    if (!account) return;

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkMutationRateLimit(`btt_weekly:${account.id}:${clientIp}`)) {
      res.status(429).json({ ok: false, error: 'Muitas atualizações seguidas. Aguarde um instante.' });
      return;
    }

    const incomingWeeklyTop = req.body?.weeklyTop;
    const incomingDailyState = req.body?.dailyState;
    const expectedAccountId =
      typeof req.body?.accountId === 'string'
        ? req.body.accountId
        : typeof req.body?.expectedAccountId === 'string'
          ? req.body.expectedAccountId
          : null;

    const result = await accountStore.syncBattleTikTokWeeklyTopAsync(
      account.id,
      incomingWeeklyTop,
      expectedAccountId,
      Date.now(),
      incomingDailyState,
    );
    if (!result.ok) {
      res.status(result.statusCode).json({ ok: false, error: result.error });
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      accountId: result.accountId,
      boundUsername: result.boundUsername,
      weekKey: result.weekKey,
      weeklyTop: result.weeklyTop,
      dailyState: result.dailyState,
    });
  });

  app.post('/api/battle-tiktok/reset-rankings', async (req, res) => {
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const account = await requireAuthenticatedAccountAsync(req, res);
    if (!account) return;

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkMutationRateLimit(`btt_reset:${account.id}:${clientIp}`)) {
      res.status(429).json({ ok: false, error: 'Muitas solicitações seguidas. Aguarde um instante.' });
      return;
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    if (body.confirmed !== true) {
      res.status(400).json({
        ok: false,
        error: 'Confirme manualmente o reset antes de zerar o ranking.',
      });
      return;
    }
    if (!isValidRankingResetScope(body.scope)) {
      res.status(400).json({
        ok: false,
        error: 'Escopo de reset inválido. Escolha diário, semanal ou ambos.',
      });
      return;
    }

    const result = await accountStore.resetBattleTikTokRankingsAsync(
      account.id,
      body.scope,
      Date.now(),
    );
    if (!result.ok) {
      res.status(result.statusCode).json({ ok: false, error: result.error });
      return;
    }

    if (body.scope === 'daily' || body.scope === 'both') {
      const userManager = getManagerForUser(account.id);
      userManager.clearEvents();
    }

    broadcastLiveMvpUpdateToSse(
      result.accountId,
      result.boundUsername,
      result.weeklyTop,
      result.dailyState,
    );

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      scope: result.scope,
      accountId: result.accountId,
      boundUsername: result.boundUsername,
      weekKey: result.weekKey,
      weeklyTop: result.weeklyTop,
      dailyState: result.dailyState,
      account: result.account,
    });
  });

  app.put('/api/admin/battle-tiktok/mvp', async (req, res) => {
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const admin = await requireAdminAccountAsync(req, res);
    if (!admin) return;

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkMutationRateLimit(`admin_btt_mvp:${admin.id}:${clientIp}`)) {
      res.status(429).json({ ok: false, error: 'Muitas alterações seguidas. Aguarde um instante.' });
      return;
    }

    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : null;
    if (!body) {
      res.status(400).json({ ok: false, error: 'Payload inválido para edição de MVPs.' });
      return;
    }

    const rawPatch =
      body.patch && typeof body.patch === 'object' && !Array.isArray(body.patch) ? body.patch : body;
    const allowedKeys = ['topCoinsWinner', 'topLikesWinner', 'biggestGift', 'biggestCombo'] as const;
    const hasAtLeastOneField = allowedKeys.some((k) =>
      Object.prototype.hasOwnProperty.call(rawPatch, k),
    );
    if (!hasAtLeastOneField) {
      res.status(400).json({
        ok: false,
        error: 'Informe ao menos um campo de MVP para atualizar.',
      });
      return;
    }

    const targetAccountId =
      typeof body.targetAccountId === 'string' && body.targetAccountId.trim().length > 0
        ? body.targetAccountId.trim().slice(0, 120)
        : admin.id;

    const result = await accountStore.adminSetBattleTikTokMvpAsync(
      targetAccountId,
      rawPatch,
      Date.now(),
    );
    if (!result.ok) {
      res.status(result.statusCode).json({ ok: false, error: result.error });
      return;
    }

    broadcastLiveMvpUpdateToSse(
      result.accountId,
      result.boundUsername,
      result.weeklyTop,
      result.dailyState,
    );

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      accountId: result.accountId,
      boundUsername: result.boundUsername,
      weekKey: result.weekKey,
      weeklyTop: result.weeklyTop,
      dailyState: result.dailyState,
      account: result.account,
    });
  });

  app.get('/api/account/metrics', async (req, res) => {
    const account = await requireAuthenticatedAccountAsync(req, res);
    if (!account) return;
    res.json({ ok: true, metrics: account.metrics });
  });

  app.post('/api/account/metrics/sync', async (req, res) => {
    const account = await requireAuthenticatedAccountAsync(req, res);
    if (!account) return;
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da solicitação não autorizada.' });
      return;
    }
    if (!checkMutationRateLimit(`metrics_sync:${account.id}`)) {
      res.status(429).json({ ok: false, error: 'Muitas sincronizações seguidas. Aguarde um instante.' });
      return;
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const userManager = getManagerForUser(account.id);
    const snap = userManager.getSnapshot();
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
        ? Math.max(0, Math.min(24 * 60, Math.round(body.durationMinutes)))
        : Math.max(1, Math.min(24 * 60, Math.round((endedAt - startedAt) / 60_000)));

    const tiktokUsername =
      typeof body.tiktokUsername === 'string' && body.tiktokUsername.trim()
        ? body.tiktokUsername.trim().replace(/^@+/, '').slice(0, 40)
        : snap.username || account.settings.tiktokUsername;

    const peakViewers =
      typeof body.peakViewers === 'number' && Number.isFinite(body.peakViewers)
        ? Math.max(0, Math.min(5_000_000, Math.round(body.peakViewers)))
        : Math.max(0, snap.stats.viewerCount);

    const roundsPlayed =
      typeof body.roundsPlayed === 'number' && Number.isFinite(body.roundsPlayed)
        ? Math.max(0, Math.min(50_000, Math.round(body.roundsPlayed)))
        : Math.max(0, snap.quiz.heroesTotalRounds + snap.quiz.villainTotalRounds);

    const heroesWins =
      typeof body.heroesWins === 'number' && Number.isFinite(body.heroesWins)
        ? Math.max(0, Math.min(50_000, Math.round(body.heroesWins)))
        : Math.max(0, snap.quiz.heroesTotalRounds);

    const villainWins =
      typeof body.villainWins === 'number' && Number.isFinite(body.villainWins)
        ? Math.max(0, Math.min(50_000, Math.round(body.villainWins)))
        : Math.max(0, snap.quiz.villainTotalRounds);

    const giftsReceived =
      typeof body.giftsReceived === 'number' && Number.isFinite(body.giftsReceived)
        ? Math.max(0, Math.min(10_000_000, Math.round(body.giftsReceived)))
        : Math.max(0, snap.stats.giftCount);

    const diamondsEarned =
      typeof body.diamondsEarned === 'number' && Number.isFinite(body.diamondsEarned)
        ? Math.max(0, Math.min(100_000_000, Math.round(body.diamondsEarned)))
        : Math.max(0, snap.stats.diamondCount);

    const likesReceived =
      typeof body.likesReceived === 'number' && Number.isFinite(body.likesReceived)
        ? Math.max(0, Math.min(100_000_000, Math.round(body.likesReceived)))
        : Math.max(0, snap.stats.likeCount);

    const newFollowers =
      typeof body.newFollowers === 'number' && Number.isFinite(body.newFollowers)
        ? Math.max(0, Math.min(10_000_000, Math.round(body.newFollowers)))
        : Math.max(0, snap.stats.followCount);

    const updated = await accountStore.recordSessionMetricsAsync(account.id, {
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

    if (!updated.ok) {
      res.status(updated.statusCode).json({ ok: false, error: updated.error });
      return;
    }

    res.json({ ok: true, account: updated.account });
  });

  app.delete('/api/account/metrics', async (req, res) => {
    const account = await requireAuthenticatedAccountAsync(req, res);
    if (!account) return;
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkMutationRateLimit(`metrics_reset:${account.id}:${clientIp}`)) {
      res.status(429).json({ ok: false, error: 'Limite de requisições atingido.' });
      return;
    }
    const updated = await accountStore.resetMetricsAsync(account.id);
    if (!updated.ok) {
      res.status(updated.statusCode).json({ ok: false, error: updated.error });
      return;
    }
    res.json({ ok: true, account: updated.account });
  });

  app.post('/api/account/tower-victory', async (req, res) => {
    const account = await requireAuthenticatedAccountAsync(req, res);
    if (!account) return;
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da solicitação não autorizada.' });
      return;
    }
    if (!checkMutationRateLimit(`tower_victory:${account.id}`)) {
      res.status(429).json({ ok: false, error: 'Limite de requisições atingido.' });
      return;
    }
    const rawVictories = Number(req.body?.victories);
    const safeVictories =
      Number.isFinite(rawVictories) && rawVictories > 0
        ? Math.min(100_000, Math.floor(rawVictories))
        : 1;
    const updated = await accountStore.recordTowerVictoryAsync(account.id, safeVictories);
    if (!updated.ok) {
      res.status(updated.statusCode).json({ ok: false, error: updated.error });
      return;
    }
    res.json({ ok: true, account: updated.account });
  });

  app.put('/api/account/profile', async (req, res) => {
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const account = await requireAuthenticatedAccountAsync(req, res);
    if (!account) return;
    const displayName = typeof req.body?.displayName === 'string' ? req.body.displayName : '';
    const result = await accountStore.updateProfileAsync(account.id, { displayName });
    if (!result.ok) {
      res.status(result.statusCode).json({ ok: false, error: result.error });
      return;
    }
    setSignedVaultCookie(
      res,
      result.account.id,
      req.headers.authorization,
      resolveRequestToken(req) || undefined,
      req,
    );
    res.json({ ok: true, account: result.account });
  });

  const handleChangePasswordRoute = async (req: express.Request, res: express.Response) => {
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const account = await requireAuthenticatedAccountAsync(req, res);
    if (!account) return;
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (
      !accountStore.checkRateLimit(`passwd:${clientIp}`) ||
      !accountStore.checkAccountBruteForceLimit('passwd_acct', account.email, 6)
    ) {
      res.status(429).json({
        ok: false,
        error: 'Muitas tentativas de alteração de senha. Aguarde alguns minutos.',
      });
      return;
    }
    const currentPassword =
      typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    const result = await accountStore.changePasswordAsync(account.id, {
      currentPassword,
      newPassword,
    });
    if (!result.ok) {
      res.status(result.statusCode).json({ ok: false, error: result.error });
      return;
    }
    closeUserWebSockets(result.account.id, 'Senha alterada.');
    setSignedVaultCookie(res, result.account.id, undefined, result.token, req);
    res.json({ ok: true, token: result.token, account: result.account });
  };

  app.post('/api/account/password', handleChangePasswordRoute);
  app.put('/api/account/password', handleChangePasswordRoute);

  app.delete('/api/account', async (req, res) => {
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const account = await requireAuthenticatedAccountAsync(req, res);
    if (!account) return;
    const deleted = await accountStore.deleteAccountAsync(account.id);
    if (!deleted.ok) {
      res.status(deleted.statusCode ?? 404).json({
        ok: false,
        error: deleted.error || 'Conta não encontrada.',
      });
      return;
    }
    closeUserWebSockets(account.id, 'Conta excluída.');
    res.setHeader('Set-Cookie', accountStore.buildClearAccountCookie(isHttpsRequest(req)));
    res.json({ ok: true });
  });

  // ============================================================================
  // Credits & Mercado Pago Payment Routes (server-verified auth, server-side pricing)
  // ============================================================================
  const isTrustedPaymentMutationOrigin = isTrustedMutationOrigin;

  const syncPartnerCommissionForOrderAsync = async (
    buyerUserId: string,
    order: {
      id: string;
      mpPaymentId?: string | null;
      packageId: string;
      packageName: string;
      priceCents: number;
      status: PaymentOrderStatus;
      createdAt: number;
    },
  ) => {
    try {
      await partnerRepo.processPaymentOrderCommissionAsync({
        buyerUserId,
        orderId: order.id,
        mpPaymentId: order.mpPaymentId ?? null,
        packageId: order.packageId,
        packageName: order.packageName,
        orderAmountCents: order.priceCents,
        orderStatus: order.status,
        orderCreatedAt: order.createdAt,
      });
    } catch (err) {
      console.error('[PartnerCommissionSync] Falha ao sincronizar comissão do pedido:', order.id, err);
    }
  };

  app.get('/api/payments/wallet', async (req, res) => {
    const account = await requireAuthenticatedAccountAsync(req, res);
    if (!account) return;
    const mpConfig = getMercadoPagoRuntimeConfig();
    const sandboxMode = mpConfig.configured ? await isMercadoPagoSandboxModeAsync() : false;
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      configured: mpConfig.configured,
      sandboxMode,
      ...(mpConfig.publicKey ? { publicKey: mpConfig.publicKey } : {}),
      packages: CREDIT_PACKAGES,
      wallet: account.wallet,
      account,
    });
  });

  const mpWebhookDeduplicator = new MercadoPagoWebhookDeduplicator();

  function extractCheckoutBuyerMeta(req: express.Request): {
    deviceId?: string;
    idempotencyKey?: string;
    payer?: MercadoPagoPayerInput;
  } {
    const rawDeviceId =
      (typeof req.body?.deviceId === 'string' && req.body.deviceId) ||
      (typeof req.body?.device_id === 'string' && req.body.device_id) ||
      (typeof req.headers['x-meli-session-id'] === 'string' ? req.headers['x-meli-session-id'] : '');
    const deviceId = sanitizeMercadoPagoDeviceId(rawDeviceId);

    const rawIdempotencyKey =
      typeof req.headers['x-idempotency-key'] === 'string'
        ? req.headers['x-idempotency-key'].trim()
        : typeof req.body?.idempotencyKey === 'string'
          ? req.body.idempotencyKey.trim()
          : undefined;

    const rawPayer =
      req.body?.payer && typeof req.body.payer === 'object'
        ? (req.body.payer as Record<string, unknown>)
        : null;

    if (!rawPayer) {
      return { deviceId, idempotencyKey: rawIdempotencyKey };
    }

    const rawIdent =
      rawPayer.identification && typeof rawPayer.identification === 'object'
        ? (rawPayer.identification as Record<string, unknown>)
        : null;
    const rawPhone = rawPayer.phone;
    const parsedPhone: MercadoPagoPayerInput['phone'] =
      typeof rawPhone === 'string'
        ? rawPhone
        : rawPhone && typeof rawPhone === 'object'
          ? {
              areaCode:
                typeof (rawPhone as Record<string, unknown>).areaCode === 'string'
                  ? ((rawPhone as Record<string, unknown>).areaCode as string)
                  : undefined,
              area_code:
                typeof (rawPhone as Record<string, unknown>).area_code === 'string'
                  ? ((rawPhone as Record<string, unknown>).area_code as string)
                  : undefined,
              number:
                typeof (rawPhone as Record<string, unknown>).number === 'string'
                  ? ((rawPhone as Record<string, unknown>).number as string)
                  : undefined,
            }
          : undefined;

    const payer: MercadoPagoPayerInput = {
      firstName:
        typeof rawPayer.firstName === 'string'
          ? rawPayer.firstName
          : typeof rawPayer.first_name === 'string'
            ? rawPayer.first_name
            : undefined,
      lastName:
        typeof rawPayer.lastName === 'string'
          ? rawPayer.lastName
          : typeof rawPayer.last_name === 'string'
            ? rawPayer.last_name
            : undefined,
      email: typeof rawPayer.email === 'string' ? rawPayer.email : undefined,
      phone: parsedPhone,
      cpf:
        typeof rawPayer.cpf === 'string'
          ? rawPayer.cpf
          : typeof rawIdent?.number === 'string'
            ? rawIdent.number
            : undefined,
    };

    return { deviceId, idempotencyKey: rawIdempotencyKey, payer };
  }

  app.post('/api/payments/pix', async (req, res) => {
    if (!isTrustedPaymentMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const account = await requireAuthenticatedAccountAsync(req, res);
    if (!account) return;
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkPaymentRateLimit(`pay_pix:${account.id}:${clientIp}`)) {
      res.status(429).json({ ok: false, error: 'Muitas solicitações seguidas. Aguarde um instante.' });
      return;
    }

    const packageId = typeof req.body?.packageId === 'string' ? req.body.packageId : '';
    const pkg = getCreditPackageById(packageId);
    if (!pkg) {
      res.status(400).json({ ok: false, error: 'Plano selecionado inválido.' });
      return;
    }
    if (
      req.body?.amountBrl !== undefined &&
      toPriceCents(Number(req.body.amountBrl)) !== pkg.priceCents
    ) {
      res.status(400).json({ ok: false, error: 'Valor informado diverge da tabela oficial do plano.' });
      return;
    }

    const origin = resolveTikTokOrigin({
      host: req.get('host'),
      proto:
        typeof req.headers['x-forwarded-proto'] === 'string'
          ? req.headers['x-forwarded-proto']
          : req.protocol,
      appUrl: process.env.APP_URL,
      port: PORT,
    });
    const orderId = `ord_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const notificationUrl = origin.startsWith('https://')
      ? `${origin.replace(/\/+$/, '')}/api/payments/webhook`
      : undefined;
    const buyerMeta = extractCheckoutBuyerMeta(req);

    const pixResult = await createMercadoPagoPixPayment({
      userId: account.id,
      userEmail: account.email,
      userDisplayName: account.displayName,
      userCreatedAt: account.createdAt,
      pkg,
      orderId,
      payer: buyerMeta.payer,
      deviceId: buyerMeta.deviceId,
      idempotencyKey: buyerMeta.idempotencyKey,
      notificationUrl,
    });

    if (!pixResult.ok) {
      res.status(pixResult.statusCode).json({ ok: false, error: pixResult.error });
      return;
    }

    const now = Date.now();
    const persisted = await accountStore.recordOrUpdatePaymentOrderAsync(account.id, {
      id: orderId,
      mpPaymentId: pixResult.mpPaymentId,
      packageId: pkg.id,
      packageName: pkg.name,
      hours: pkg.hours,
      durationSeconds: pkg.durationSeconds,
      credits: pkg.hours,
      priceCents: pkg.priceCents,
      amountBrl: pkg.priceBrl,
      method: 'pix',
      status: pixResult.status,
      createdAt: now,
      updatedAt: now,
      creditedAt: null,
      qrCode: pixResult.qrCode,
      qrCodeBase64: pixResult.qrCodeBase64,
      checkoutUrl: pixResult.ticketUrl,
      expiresAt: pixResult.expiresAt,
    });

    if (!persisted.ok) {
      res.status(persisted.statusCode).json({ ok: false, error: persisted.error });
      return;
    }

    await syncPartnerCommissionForOrderAsync(account.id, persisted.order);

    res.status(201).json({
      ok: true,
      order: persisted.order,
      wallet: persisted.wallet,
      account: persisted.account,
      newlyCredited: persisted.newlyCredited,
    });
  });

  app.post('/api/payments/card', async (req, res) => {
    if (!isTrustedPaymentMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const account = await requireAuthenticatedAccountAsync(req, res);
    if (!account) return;
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkPaymentRateLimit(`pay_card:${account.id}:${clientIp}`)) {
      res.status(429).json({ ok: false, error: 'Muitas solicitações seguidas. Aguarde um instante.' });
      return;
    }

    const packageId = typeof req.body?.packageId === 'string' ? req.body.packageId : '';
    const pkg = getCreditPackageById(packageId);
    if (!pkg) {
      res.status(400).json({ ok: false, error: 'Plano selecionado inválido.' });
      return;
    }
    if (
      req.body?.amountBrl !== undefined &&
      toPriceCents(Number(req.body.amountBrl)) !== pkg.priceCents
    ) {
      res.status(400).json({ ok: false, error: 'Valor informado diverge da tabela oficial do plano.' });
      return;
    }

    const buyerMeta = extractCheckoutBuyerMeta(req);
    const cardToken = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    const paymentMethodId =
      typeof req.body?.paymentMethodId === 'string' ? req.body.paymentMethodId.trim() : '';
    const issuerId = typeof req.body?.issuerId === 'string' ? req.body.issuerId.trim() : '';
    const payerCpf =
      (typeof req.body?.payerCpf === 'string' && req.body.payerCpf.trim()) ||
      buyerMeta.payer?.cpf ||
      '';
    const rawInstallments = Number(req.body?.installments ?? 1);
    const installments =
      Number.isInteger(rawInstallments) && rawInstallments >= 1 && rawInstallments <= 12
        ? rawInstallments
        : 1;
    const rawLastFour =
      typeof req.body?.cardLastFour === 'string' ? req.body.cardLastFour.replace(/\D/g, '').slice(-4) : '';
    const cardLastFour = /^\d{4}$/.test(rawLastFour) ? rawLastFour : undefined;

    const origin = resolveTikTokOrigin({
      host: req.get('host'),
      proto:
        typeof req.headers['x-forwarded-proto'] === 'string'
          ? req.headers['x-forwarded-proto']
          : req.protocol,
      appUrl: process.env.APP_URL,
      port: PORT,
    });
    const orderId = `ord_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const notificationUrl = origin.startsWith('https://')
      ? `${origin.replace(/\/+$/, '')}/api/payments/webhook`
      : undefined;

    const cardResult = await createMercadoPagoCardPayment({
      userId: account.id,
      userEmail: account.email,
      userDisplayName: account.displayName,
      userCreatedAt: account.createdAt,
      pkg,
      orderId,
      cardToken,
      paymentMethodId: paymentMethodId || undefined,
      issuerId: issuerId || undefined,
      installments,
      payerCpf,
      payer: buyerMeta.payer,
      deviceId: buyerMeta.deviceId,
      idempotencyKey: buyerMeta.idempotencyKey,
      notificationUrl,
    });

    if (!cardResult.ok) {
      res.status(cardResult.statusCode).json({ ok: false, error: cardResult.error });
      return;
    }

    const now = Date.now();
    const persisted = await accountStore.recordOrUpdatePaymentOrderAsync(account.id, {
      id: orderId,
      mpPaymentId: cardResult.mpPaymentId,
      packageId: pkg.id,
      packageName: pkg.name,
      hours: pkg.hours,
      durationSeconds: pkg.durationSeconds,
      credits: pkg.hours,
      priceCents: pkg.priceCents,
      amountBrl: pkg.priceBrl,
      method: 'credit_card',
      paymentMethodId: cardResult.paymentMethodId,
      cardLastFour: cardResult.cardLastFour ?? cardLastFour,
      installments: cardResult.installments,
      statusDetail: cardResult.statusDetail,
      status: cardResult.status,
      createdAt: now,
      updatedAt: now,
      creditedAt: null,
    });

    if (!persisted.ok) {
      res.status(persisted.statusCode).json({ ok: false, error: persisted.error });
      return;
    }

    await syncPartnerCommissionForOrderAsync(account.id, persisted.order);

    res.status(201).json({
      ok: true,
      order: persisted.order,
      wallet: persisted.wallet,
      account: persisted.account,
      newlyCredited: persisted.newlyCredited,
      statusMessage: cardResult.statusMessage,
    });
  });

  app.post('/api/payments/checkout', (_req, res) => {
    res.status(410).json({
      ok: false,
      error: 'A opção Cartão / Checkout Pro foi desativada. Utilize o pagamento via PIX ou Checkout Transparente.',
    });
  });

  app.post('/api/payments/sync', async (req, res) => {
    if (!isTrustedPaymentMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const account = await requireAuthenticatedAccountAsync(req, res);
    if (!account) return;
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkMutationRateLimit(`pay_sync:${account.id}:${clientIp}`)) {
      res.status(429).json({ ok: false, error: 'Aguarde alguns segundos antes de consultar novamente.' });
      return;
    }

    const rawOrderId = typeof req.body?.orderId === 'string' ? req.body.orderId.trim() : '';
    const rawMpPaymentId =
      typeof req.body?.mpPaymentId === 'string' ? req.body.mpPaymentId.trim() : '';

    const wallet = account.wallet;
    const order = wallet.orders.find(
      (o) =>
        (rawOrderId && o.id === rawOrderId) ||
        (rawMpPaymentId && o.mpPaymentId === rawMpPaymentId),
    );
    if (!order) {
      res.status(404).json({ ok: false, error: 'Pedido de pagamento não encontrado nesta conta.' });
      return;
    }

    const pkg = getCreditPackageById(order.packageId);
    if (!pkg) {
      res.status(400).json({ ok: false, error: 'Plano do pedido inválido ou descontinuado.' });
      return;
    }

    const expectedExtRef = buildExternalReference(account.id, order.packageId, order.id);
    const lookupMpId = order.mpPaymentId || (isValidMercadoPagoPaymentId(rawMpPaymentId) ? rawMpPaymentId : '');

    const mpResult = lookupMpId
      ? await fetchMercadoPagoPaymentById(lookupMpId)
      : await searchMercadoPagoPaymentByExternalReference(expectedExtRef);

    if (!mpResult.ok) {
      res.status(502).json({ ok: false, error: mpResult.error });
      return;
    }

    const payment = mpResult.payment;
    if (!payment) {
      res.json({
        ok: true,
        order,
        wallet,
        account,
        newlyCredited: false,
      });
      return;
    }

    // Ownership, order binding & integer-cent amount verification against Mercado Pago record
    const parsedRef = parseExternalReference(payment.externalReference);
    if (
      !parsedRef ||
      parsedRef.userId !== account.id ||
      parsedRef.orderId !== order.id ||
      parsedRef.packageId !== pkg.id
    ) {
      res.status(403).json({
        ok: false,
        error: 'Este pagamento não corresponde ao pedido autenticado desta conta.',
      });
      return;
    }
    if (payment.status === 'approved' && !validatePaidAmountForPackage(pkg, payment.transactionAmount)) {
      res.status(400).json({ ok: false, error: 'Valor pago divergente do plano selecionado.' });
      return;
    }

    const updated = await accountStore.recordOrUpdatePaymentOrderAsync(account.id, {
      ...order,
      mpPaymentId: payment.mpPaymentId,
      ...(payment.paymentMethodId ? { paymentMethodId: payment.paymentMethodId } : {}),
      ...(payment.statusDetail ? { statusDetail: payment.statusDetail } : {}),
      status: payment.status,
      updatedAt: Date.now(),
    });

    if (!updated.ok) {
      res.status(updated.statusCode).json({ ok: false, error: updated.error });
      return;
    }

    await syncPartnerCommissionForOrderAsync(account.id, updated.order);

    res.json({
      ok: true,
      order: updated.order,
      wallet: updated.wallet,
      account: updated.account,
      newlyCredited: updated.newlyCredited,
    });
  });

  const handleMercadoPagoWebhook = async (req: express.Request, res: express.Response) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkWebhookRateLimit(clientIp)) {
      res.status(429).json({ ok: false, error: 'Too many webhook requests.' });
      return;
    }
    if (isProduction && !process.env.MERCADOPAGO_WEBHOOK_SECRET?.trim()) {
      if (!warnedMissingMpWebhookSecret) {
        warnedMissingMpWebhookSecret = true;
        logStructured('error', 'mercadopago_webhook_secret_missing', {
          detail: 'MERCADOPAGO_WEBHOOK_SECRET is required in production (fail-closed).',
        });
      }
      res.status(503).json({ ok: false });
      return;
    }

    const queryDataId =
      (typeof req.query?.['data.id'] === 'string' ? req.query['data.id'].trim() : '') ||
      (typeof req.query?.id === 'string' ? req.query.id.trim() : '');
    const bodyDataId =
      typeof req.body?.data?.id === 'string' || typeof req.body?.data?.id === 'number'
        ? String(req.body.data.id).trim()
        : typeof req.body?.id === 'string' || typeof req.body?.id === 'number'
          ? String(req.body.id).trim()
          : '';
    // Prevent Parameter Confusion: if both query and body supply a payment ID, they MUST match
    if (queryDataId && bodyDataId && queryDataId !== bodyDataId) {
      res.status(400).json({ ok: false });
      return;
    }
    const verifiedDataId = queryDataId || bodyDataId;

    if (!isValidMercadoPagoPaymentId(verifiedDataId)) {
      res.status(200).json({ ok: true });
      return;
    }

    const xRequestId =
      typeof req.headers['x-request-id'] === 'string' ? req.headers['x-request-id'].trim() : undefined;
    const sigValid = verifyMercadoPagoWebhookSignature({
      xSignature: typeof req.headers['x-signature'] === 'string' ? req.headers['x-signature'] : undefined,
      xRequestId,
      dataId: verifiedDataId,
    });
    if (!sigValid) {
      res.status(401).json({ ok: false });
      return;
    }

    const actionTag =
      (typeof req.body?.action === 'string' && req.body.action.trim()) ||
      (typeof req.body?.type === 'string' && req.body.type.trim()) ||
      (typeof req.query?.topic === 'string' && req.query.topic.trim()) ||
      'payment';
    const dedupKey = xRequestId
      ? `req:${xRequestId}:${verifiedDataId}`
      : `evt:${verifiedDataId}:${actionTag}`;
    if (mpWebhookDeduplicator.begin(dedupKey) === 'duplicate') {
      res.status(200).json({ ok: true, deduplicated: true });
      return;
    }

    try {
      // Never trust webhook body blindly — always verify payment directly via Mercado Pago API using verified ID
      const mpLookup = await fetchMercadoPagoPaymentById(verifiedDataId);
      if (!mpLookup.ok) {
        const status = mpLookup.statusCode ?? 502;
        const isPermanentClientError = status >= 400 && status < 500 && status !== 429;
        if (isPermanentClientError) {
          mpWebhookDeduplicator.complete(dedupKey);
          res.status(200).json({ ok: true });
        } else {
          // Release lock and return 503 on transient upstream/network errors so Mercado Pago retries delivery
          mpWebhookDeduplicator.releaseRetryable(dedupKey);
          res.status(503).json({ ok: false, retryable: true });
        }
        return;
      }

      const payment = mpLookup.payment;
      const parsedRef = parseExternalReference(payment.externalReference);
      if (!parsedRef) {
        mpWebhookDeduplicator.complete(dedupKey);
        res.status(200).json({ ok: true });
        return;
      }

      const pkg = getCreditPackageById(parsedRef.packageId);
      if (!pkg) {
        mpWebhookDeduplicator.complete(dedupKey);
        res.status(200).json({ ok: true });
        return;
      }

      if (payment.status === 'approved' && !validatePaidAmountForPackage(pkg, payment.transactionAmount)) {
        mpWebhookDeduplicator.complete(dedupKey);
        res.status(200).json({ ok: true });
        return;
      }

      const now = Date.now();
      const isCardWebhook =
        Boolean(payment.paymentMethodId) && payment.paymentMethodId !== 'pix';
      const persisted = await accountStore.recordOrUpdatePaymentOrderAsync(parsedRef.userId, {
        id: parsedRef.orderId,
        mpPaymentId: payment.mpPaymentId,
        packageId: pkg.id,
        packageName: pkg.name,
        hours: pkg.hours,
        durationSeconds: pkg.durationSeconds,
        credits: pkg.hours,
        priceCents: pkg.priceCents,
        amountBrl: pkg.priceBrl,
        method: isCardWebhook ? 'credit_card' : 'pix',
        ...(payment.paymentMethodId ? { paymentMethodId: payment.paymentMethodId } : {}),
        ...(payment.statusDetail ? { statusDetail: payment.statusDetail } : {}),
        status: payment.status,
        createdAt: now,
        updatedAt: now,
        creditedAt: null,
      });

      if (persisted.ok) {
        await syncPartnerCommissionForOrderAsync(parsedRef.userId, persisted.order);
      }

      mpWebhookDeduplicator.complete(dedupKey);
      res.status(200).json({ ok: true });
    } catch {
      mpWebhookDeduplicator.releaseRetryable(dedupKey);
      res.status(503).json({ ok: false, retryable: true });
    }
  };

  app.post('/api/payments/webhook', handleMercadoPagoWebhook);
  app.post('/api/webhooks/mercadopago', handleMercadoPagoWebhook);

  registerLivePixRoutes({
    app,
    accountStore,
    requireAuthenticatedAccountAsync,
    checkMutationRateLimit,
    isTrustedMutationOrigin,
  });

  registerPartnerRoutes({
    app,
    accountStore,
    partnerRepo,
    platformDataRepo,
    requireAuthenticatedAccountAsync,
    requireAdminAccountAsync,
    isTrustedMutationOrigin,
    checkMutationRateLimit,
    resolveOrigin: (req) =>
      resolveTikTokOrigin({
        host: req.get('host'),
        proto:
          typeof req.headers['x-forwarded-proto'] === 'string'
            ? req.headers['x-forwarded-proto']
            : req.protocol,
        appUrl: process.env.APP_URL,
        port: PORT,
      }),
  });

  // Minimal public liveness & readiness probes (zero internal backend, database, or resource telemetry exposed)
  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      status: manager.getSnapshot().status,
      uptimeSeconds: Math.floor((Date.now() - startedAtMs) / 1000),
    });
  });

  app.get('/api/health/ready', async (_req, res) => {
    const db = await checkDatabaseReadiness();
    const ready = db.healthy;
    res.setHeader('Cache-Control', 'no-store');
    res.status(ready ? 200 : 503).json({
      ok: ready,
      status: ready ? 'ready' : 'unavailable',
    });
  });

  // ===========================================================================
  // ADMIN AUDIT & SUPABASE DATABASE INSPECTION ENDPOINTS (/api/admin/*)
  // ===========================================================================
  app.get('/api/admin/live-sessions', async (req, res) => {
    const admin = await requireAdminAccountAsync(req, res);
    if (!admin) return;
    const auditStore = await accountStore.getAdminAuditSnapshotAsync();
    const broadcasts = collectRealTimeActiveBroadcasts(auditStore.accounts);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      generatedAt: Date.now(),
      totalActive: broadcasts.length,
      broadcasts,
    });
  });

  app.get('/api/admin/audit', async (req, res) => {
    const admin = await requireAdminAccountAsync(req, res);
    if (!admin) return;

    const [dbReadiness, auditStore, quizPool, persistedLiveHistory] = await Promise.all([
      checkDatabaseReadiness(),
      accountStore.getAdminAuditSnapshotAsync(),
      loadAllQuizQuestionsFromDatabase(),
      loadRecentLiveSessionHistoryFromSupabase(options?.storageDir || 'prod', 150),
    ]);

    const activeLiveBroadcasts = collectRealTimeActiveBroadcasts(auditStore.accounts);
    const liveHistoryRows: Array<Record<string, unknown>> = [];
    const seenHistoryIds = new Set<string>();

    for (const b of activeLiveBroadcasts) {
      const liveRowId = `active_${b.userId}_${b.startedAt}`;
      seenHistoryIds.add(liveRowId);
      liveHistoryRows.push({
        id: liveRowId,
        user_id: b.userId,
        user_email: b.email,
        display_name: b.displayName,
        tiktok_username: b.tiktokUsername,
        started_at: b.startedAt,
        ended_at: Date.now(),
        duration_minutes: Math.max(0, Math.round(b.durationSeconds / 60)),
        peak_viewers: b.viewerCount,
        rounds_played: 0,
        heroes_wins: 0,
        villain_wins: 0,
        gifts_received: b.giftsReceived,
        diamonds_earned: b.diamondsEarned,
        likes_received: b.likesReceived,
        new_followers: b.newFollowers,
        status: b.status,
      });
    }

    for (const row of persistedLiveHistory) {
      if (seenHistoryIds.has(row.id)) continue;
      seenHistoryIds.add(row.id);
      liveHistoryRows.push({ ...row, status: 'ended' });
    }

    liveHistoryRows.sort((a, b) => Number(b.started_at ?? 0) - Number(a.started_at ?? 0));
    const liveHistoryTotalCount = liveHistoryRows.length;

    const categoryCounts: Record<string, number> = {};
    for (const q of quizPool) {
      const cat = q.category || 'Geral';
      categoryCounts[cat] = (categoryCounts[cat] ?? 0) + 1;
    }
    const quizCategories = Object.entries(categoryCounts)
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count);

    const mem = process.memoryUsage();
    const cpu = process.cpuUsage();
    const liveSnap = manager.getSnapshot();
    const [partnerships, systemEvents, platformConfig] = await Promise.all([
      platformDataRepo.listPartnershipsAsync(),
      platformDataRepo.listSystemEventsAsync(),
      platformDataRepo.getPlatformConfigAsync(),
    ]);
    const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
    const schemaSql = isProduction ? '-- SQL schema protegido em produção.' : getCachedSchemaSql();

    await partnerRepo.ensureHydratedAsync();
    const enrichedAccounts = auditStore.accounts.map((acc) => ({
      ...acc,
      ...partnerRepo.getPartnerAccountFlags(acc.id),
    }));
    const partnerStats = await partnerRepo.getStatsSnapshotAsync();

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      generatedAt: Date.now(),
      adminAccount: {
        id: admin.id,
        email: admin.email,
        displayName: admin.displayName,
      },
      platformConfig: {
        packages: CREDIT_PACKAGES,
        packageOverrides: platformConfig.packageOverrides,
        defaultGameGifts: platformConfig.defaultGameGifts,
        updatedAt: platformConfig.updatedAt,
      },
      database: {
        engine: 'Supabase PostgreSQL',
        projectUrl: supabaseUrl,
        healthy: dbReadiness.healthy,
        configured: dbReadiness.configured,
        latencyMs: dbReadiness.latencyMs,
        schemaSql,
        tables: {
          app_accounts: {
            count: enrichedAccounts.length,
            rows: enrichedAccounts,
          },
          partners: {
            count: partnerStats.totalPartners,
            activeCount: partnerStats.activePartners,
            inactiveCount: partnerStats.inactivePartners,
            dedicatedTablesReady: partnerStats.dedicatedTablesReady,
          },
          app_sessions: {
            count: auditStore.sessions.length,
            rows: auditStore.sessions,
          },
          live_session_history: {
            count: liveHistoryTotalCount,
            rows: liveHistoryRows,
          },
          quiz_questions: {
            count: quizPool.length,
            categories: quizCategories,
          },
          partnership_requests: {
            count: partnerships.length,
            rows: partnerships,
          },
          platform_events: {
            count: systemEvents.length,
            rows: systemEvents,
          },
        },
      },
      activeLiveBroadcasts,
      system: {
        uptimeSeconds: Math.floor((Date.now() - startedAtMs) / 1000),
        nodeVersion: process.version,
        wsConnections: wss.clients.size,
        liveStatus: liveSnap.status,
        activeTikTokUsername: liveSnap.username,
        activeLiveAccountId,
        activeBroadcastsCount: activeLiveBroadcasts.length,
        viewerCount: liveSnap.stats.viewerCount,
        resources: {
          rssMb: Math.round(mem.rss / (1024 * 1024)),
          heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
          heapTotalMb: Math.round(mem.heapTotal / (1024 * 1024)),
          cpuUserMs: Math.round(cpu.user / 1000),
          cpuSystemMs: Math.round(cpu.system / 1000),
        },
        apiMetrics: apiMetrics.getSummary(),
      },
      compliance: {
        singleSourceOfTruth: 'Supabase PostgreSQL',
        localStorageEliminated: true,
        localJsonFilesEliminated: true,
        rlsEnabledOnAllTables: true,
        passwordHashing: 'scrypt2 (N=16384, r=8, p=1, salt=16B, key=64B)',
        sessionTransport: 'HttpOnly HMAC-SHA256 Cookie (tlq_vault) + Bearer',
        strictConfirmationBeforeVisualSuccess: true,
      },
    });
  });

  app.get('/api/config/platform', async (_req, res) => {
    const cfg = await platformDataRepo.getPlatformConfigAsync();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      packages: CREDIT_PACKAGES,
      packageOverrides: cfg.packageOverrides,
      defaultGameGifts: cfg.defaultGameGifts,
      updatedAt: cfg.updatedAt,
    });
  });

  app.put('/api/admin/config/packages', async (req, res) => {
    const admin = await requireAdminAccountAsync(req, res);
    if (!admin) return;
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const rawOverrides = req.body?.packageOverrides ?? req.body?.packages ?? {};
    const updated = await platformDataRepo.updatePackageOverridesAsync(rawOverrides);
    if (!updated.ok) {
      res.status(503).json({ ok: false, error: updated.error });
      return;
    }
    await platformDataRepo.recordSystemEventAsync({
      category: 'admin_action',
      severity: 'info',
      message: 'Valores dos pacotes de horas atualizados pelo Administrador',
      detail: `Admin: ${admin.email}`,
      userId: admin.id,
      userEmail: admin.email,
    });
    res.json({
      ok: true,
      packages: CREDIT_PACKAGES,
      packageOverrides: updated.config.packageOverrides,
      updatedAt: updated.config.updatedAt,
    });
  });

  app.put('/api/admin/config/default-gifts', async (req, res) => {
    const admin = await requireAdminAccountAsync(req, res);
    if (!admin) return;
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const rawDefaultGifts = req.body?.defaultGameGifts ?? req.body ?? {};
    const updated = await platformDataRepo.updateDefaultGameGiftsAsync(rawDefaultGifts);
    if (!updated.ok) {
      res.status(503).json({ ok: false, error: updated.error });
      return;
    }
    await platformDataRepo.recordSystemEventAsync({
      category: 'admin_action',
      severity: 'info',
      message: 'Presentes padrão por jogo atualizados pelo Administrador',
      detail: `Admin: ${admin.email}`,
      userId: admin.id,
      userEmail: admin.email,
    });
    res.json({
      ok: true,
      defaultGameGifts: updated.config.defaultGameGifts,
      updatedAt: updated.config.updatedAt,
    });
  });

  app.post('/api/admin/purge-test-data', async (req, res) => {
    const admin = await requireAdminAccountAsync(req, res);
    if (!admin) return;
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const [accPurge, platPurge] = await Promise.all([
      accountStore.purgeSyntheticTestAccountsAsync(),
      platformDataRepo.purgeSyntheticTestDataAsync(),
    ]);
    await platformDataRepo.recordSystemEventAsync({
      category: 'admin_action',
      severity: 'info',
      message: `Limpeza de dados fictícios de teste executada (${accPurge.purgedAccountsCount} contas, ${platPurge.purgedPartnershipsCount} parcerias)`,
      detail: `Admin: ${admin.email}`,
      userId: admin.id,
      userEmail: admin.email,
    });
    res.json({
      ok: true,
      purgedAccountsCount: accPurge.purgedAccountsCount,
      purgedAccountIds: accPurge.purgedAccountIds,
      purgedPartnershipsCount: platPurge.purgedPartnershipsCount,
      purgedEventsCount: platPurge.purgedEventsCount,
    });
  });

  app.post('/api/admin/accounts/:userId/time-adjust', async (req, res) => {
    const admin = await requireAdminAccountAsync(req, res);
    if (!admin) return;
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const targetUserId = typeof req.params?.userId === 'string' ? req.params.userId.trim() : '';
    const rawOperation = typeof req.body?.operation === 'string' ? req.body.operation.trim() : '';
    const operation: 'add' | 'remove' | 'zero' | undefined =
      rawOperation === 'add' || rawOperation === 'remove' || rawOperation === 'zero'
        ? rawOperation
        : undefined;
    const deltaSeconds = Number(req.body?.deltaSeconds ?? 0);
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : '';
    const idempotencyKey =
      typeof req.body?.idempotencyKey === 'string' ? req.body.idempotencyKey.trim() : undefined;

    if (operation === 'zero' && req.body?.confirmZero !== true) {
      res.status(400).json({
        ok: false,
        error: 'Operação destrutiva: confirme explicitamente para zerar o saldo de horas.',
      });
      return;
    }

    const adjusted = await accountStore.adjustUserTimeAdminAsync(targetUserId, {
      deltaSeconds,
      reason,
      actorEmail: admin.email,
      operation,
      idempotencyKey,
    });
    if (!adjusted.ok) {
      res.status(adjusted.statusCode).json({ ok: false, error: adjusted.error });
      return;
    }

    const latestEntry = adjusted.account.timeWallet.auditLogs[0];
    const beforeSec = latestEntry?.balanceBeforeSeconds ?? 0;
    const afterSec = adjusted.account.timeWallet.availableSeconds;
    const effectiveDelta = afterSec - beforeSec;

    if (!adjusted.duplicate) {
      await platformDataRepo.recordSystemEventAsync({
        category: 'admin_action',
        severity: operation === 'zero' || effectiveDelta < 0 ? 'warning' : 'info',
        message:
          operation === 'zero'
            ? `Horas zeradas administrativamente (${beforeSec}s -> 0s)`
            : `Ajuste administrativo de horas (${effectiveDelta >= 0 ? '+' : ''}${effectiveDelta}s)`,
        detail: `Admin: ${admin.email} · Alvo: ${adjusted.account.email} · Anterior: ${beforeSec}s · Atual: ${afterSec}s · Motivo: ${reason}`,
        userId: adjusted.account.id,
        userEmail: adjusted.account.email,
      });
    }

    res.json({
      ok: true,
      account: adjusted.account,
      duplicate: Boolean(adjusted.duplicate),
      auditEntry: latestEntry ?? null,
    });
  });

  app.post('/api/admin/accounts/:userId/time-zero', async (req, res) => {
    const admin = await requireAdminAccountAsync(req, res);
    if (!admin) return;
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const targetUserId = typeof req.params?.userId === 'string' ? req.params.userId.trim() : '';
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : '';
    const confirmZero = req.body?.confirmZero === true;
    const idempotencyKey =
      typeof req.body?.idempotencyKey === 'string' ? req.body.idempotencyKey.trim() : undefined;

    if (!confirmZero) {
      res.status(400).json({
        ok: false,
        error: 'Operação destrutiva: confirme explicitamente para zerar o saldo de horas.',
      });
      return;
    }

    const zeroed = await accountStore.zeroUserTimeAdminAsync(targetUserId, {
      reason,
      actorEmail: admin.email,
      idempotencyKey,
    });
    if (!zeroed.ok) {
      res.status(zeroed.statusCode).json({ ok: false, error: zeroed.error });
      return;
    }

    const latestEntry = zeroed.account.timeWallet.auditLogs[0];
    const beforeSec = latestEntry?.balanceBeforeSeconds ?? 0;

    if (!zeroed.duplicate) {
      await platformDataRepo.recordSystemEventAsync({
        category: 'admin_action',
        severity: 'warning',
        message: `Horas zeradas administrativamente (${beforeSec}s -> 0s)`,
        detail: `Admin: ${admin.email} · Alvo: ${zeroed.account.email} · Anterior: ${beforeSec}s · Atual: 0s · Motivo: ${reason}`,
        userId: zeroed.account.id,
        userEmail: zeroed.account.email,
      });
    }

    res.json({
      ok: true,
      account: zeroed.account,
      duplicate: Boolean(zeroed.duplicate),
      auditEntry: latestEntry ?? null,
    });
  });

  app.patch('/api/admin/partnerships/:id', async (req, res) => {
    const admin = await requireAdminAccountAsync(req, res);
    if (!admin) return;
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const partnershipId = typeof req.params?.id === 'string' ? req.params.id.trim() : '';
    const status = req.body?.status as PartnershipStatus;
    const allowedStatuses: PartnershipStatus[] = ['pending', 'reviewing', 'approved', 'rejected'];
    if (!allowedStatuses.includes(status)) {
      res.status(400).json({ ok: false, error: 'Status de parceria inválido.' });
      return;
    }
    const adminNote = typeof req.body?.adminNote === 'string' ? req.body.adminNote.trim().slice(0, 500) : undefined;
    const updated = await platformDataRepo.updatePartnershipStatusAsync(partnershipId, status, adminNote);
    if (!updated.ok) {
      res.status(404).json({ ok: false, error: updated.error });
      return;
    }
    await platformDataRepo.recordSystemEventAsync({
      category: 'admin_action',
      severity: 'info',
      message: `Parceria ${updated.record.fullName} atualizada para ${status}`,
      detail: `Por ${admin.email}`,
      tiktokUsername: updated.record.tiktokUsername,
    });
    res.json({ ok: true, partnership: updated.record });
  });

  app.post('/api/partnerships', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkPartnershipRateLimit(clientIp)) {
      res.status(429).json({ ok: false, error: 'Muitas solicitações. Aguarde alguns instantes.' });
      return;
    }
    const check = validatePartnershipSubmission(req.body || {});
    if (!check.ok) {
      res.status(400).json({ ok: false, error: check.error });
      return;
    }
    const tok = resolveRequestToken(req);
    const maybeAccount = tok
      ? await accountStore.authenticateBearerHeaderAsync(`Bearer ${tok}`)
      : null;

    const created = await platformDataRepo.createPartnershipAsync({
      ...check.data,
      accountId: maybeAccount?.id ?? null,
    });
    if (!created.ok) {
      res.status(503).json({ ok: false, error: created.error });
      return;
    }
    res.status(201).json({
      ok: true,
      message:
        'Solicitação de parceria recebida com sucesso! Nossa equipe analisará sua proposta e entrará em contato.',
      partnership: created.record,
    });
  });

  app.post('/api/admin/audit/self-test', async (req, res) => {
    const admin = await requireAdminAccountAsync(req, res);
    if (!admin) return;
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da solicitação não autorizada.' });
      return;
    }

    const supabase = getServerSupabaseClient();
    if (!supabase) {
      res.status(503).json({
        ok: false,
        error: 'Cliente Supabase indisponível no servidor.',
      });
      return;
    }

    const steps: Array<{
      id: string;
      label: string;
      table: string;
      operation: 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE';
      ok: boolean;
      latencyMs: number;
      detail: string;
    }> = [];

    const totalStart = Date.now();
    const probeId = `__t_adm_probe_${crypto.randomBytes(4).toString('hex')}__usr`;
    const probeToken = `__t_adm_probe_${crypto.randomBytes(6).toString('hex')}__tok`;

    try {
      // Step 1: SELECT public.quiz_questions
      const t1 = Date.now();
      const qCheck = await supabase
        .from('quiz_questions')
        .select('id', { count: 'exact', head: true });
      steps.push({
        id: 'select_quiz',
        label: 'Leitura e contagem de public.quiz_questions',
        table: 'public.quiz_questions',
        operation: 'SELECT',
        ok: !qCheck.error,
        latencyMs: Date.now() - t1,
        detail: qCheck.error
          ? qCheck.error.message
          : `[Confirmado] ${qCheck.count ?? 0} perguntas verificadas no Supabase.`,
      });

      // Step 2: INSERT probe account + session
      const t2 = Date.now();
      const insAcc = await supabase.from('app_accounts').insert({
        id: probeId,
        email: `${probeId}@audit.leveluplive.local`,
        display_name: 'Sonda Auditoria ADM',
        password_hash: 'scrypt2:probe:probe',
        created_at: Date.now(),
        settings: { broadcastTitle: 'Auditoria Insert' },
        metrics: { totalSessions: 0 },
      });
      const insSes = !insAcc.error
        ? await supabase.from('app_sessions').insert({
            token: probeToken,
            user_id: probeId,
            created_at: Date.now(),
            expires_at: Date.now() + 60_000,
          })
        : { error: insAcc.error };
      steps.push({
        id: 'insert_tables',
        label: 'Gravação transacional em app_accounts e app_sessions',
        table: 'public.app_accounts / app_sessions',
        operation: 'INSERT',
        ok: !insAcc.error && !insSes.error,
        latencyMs: Date.now() - t2,
        detail:
          insAcc.error?.message ||
          insSes.error?.message ||
          '[Confirmado] INSERT executado e persistido nas tabelas essenciais.',
      });

      // Step 3: UPDATE probe account in public.app_accounts
      const t3 = Date.now();
      const updAcc = await supabase
        .from('app_accounts')
        .update({
          display_name: 'Sonda Auditoria Editada',
          settings: { broadcastTitle: 'Auditoria Update OK' },
          updated_at: new Date().toISOString(),
        })
        .eq('id', probeId)
        .select('id, display_name')
        .maybeSingle();
      steps.push({
        id: 'update_account',
        label: 'Atualização e releitura imediata em public.app_accounts',
        table: 'public.app_accounts',
        operation: 'UPDATE',
        ok: !updAcc.error && updAcc.data?.display_name === 'Sonda Auditoria Editada',
        latencyMs: Date.now() - t3,
        detail: updAcc.error
          ? updAcc.error.message
          : '[Confirmado] UPDATE persistido e confirmado por SELECT no Supabase.',
      });

      // Step 4: DELETE probe account + verify ON DELETE CASCADE on sessions
      const t4 = Date.now();
      const delAcc = await supabase.from('app_accounts').delete().eq('id', probeId);
      const [verifyAcc, verifySes] = await Promise.all([
        supabase.from('app_accounts').select('id').eq('id', probeId).maybeSingle(),
        supabase.from('app_sessions').select('token').eq('token', probeToken).maybeSingle(),
      ]);
      const cascadeOk = !delAcc.error && !verifyAcc.data && !verifySes.data;
      steps.push({
        id: 'delete_cascade',
        label: 'Exclusão física e verificação de integridade ON DELETE CASCADE',
        table: 'public.app_accounts -> app_sessions',
        operation: 'DELETE',
        ok: cascadeOk,
        latencyMs: Date.now() - t4,
        detail: cascadeOk
          ? '[Confirmado] Registro e sessões removidos fisicamente em cascata do Supabase.'
          : 'Falha ao confirmar remoção física em cascata.',
      });
    } finally {
      await supabase.from('app_accounts').delete().eq('id', probeId);
    }

    const allOk = steps.every((s) => s.ok);
    res.json({
      ok: allOk,
      executedAt: Date.now(),
      totalDurationMs: Date.now() - totalStart,
      steps,
    });
  });

  app.post('/api/admin/accounts/:userId/recovery-token', async (req, res) => {
    const admin = await requireAdminAccountAsync(req, res);
    if (!admin) return;
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const targetId = typeof req.params?.userId === 'string' ? req.params.userId.trim() : '';
    if (!targetId) {
      res.status(400).json({ ok: false, error: 'ID da conta inválido.' });
      return;
    }
    const targetAccount = accountStore.getAccountById(targetId);
    if (!targetAccount) {
      res.status(404).json({ ok: false, error: 'Conta não encontrada.' });
      return;
    }

    const issued = await accountStore.issuePasswordRecoveryTokenAsync(targetAccount.email, 900);
    if (!issued.ok) {
      res.status(issued.statusCode).json({ ok: false, error: issued.error });
      return;
    }

    await platformDataRepo.recordSystemEventAsync({
      category: 'admin_action',
      severity: 'warning',
      message: `Código único de recuperação de senha gerado pelo Administrador para ${targetAccount.email}`,
      detail: `Admin: ${admin.email} · Validade: 15 minutos (uso único)`,
      userId: targetAccount.id,
      userEmail: targetAccount.email,
    });

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      recoveryToken: issued.recoveryToken,
      expiresAt: issued.expiresAt,
      expiresInMinutes: 15,
      targetEmail: targetAccount.email,
    });
  });

  app.delete('/api/admin/accounts/:userId', async (req, res) => {
    const admin = await requireAdminAccountAsync(req, res);
    if (!admin) return;
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const targetId = typeof req.params?.userId === 'string' ? req.params.userId.trim() : '';
    if (!targetId) {
      res.status(400).json({ ok: false, error: 'ID da conta inválido.' });
      return;
    }
    if (targetId === admin.id) {
      res.status(400).json({
        ok: false,
        error: 'Você não pode excluir a própria conta administrativa ativa por esta ação.',
      });
      return;
    }
    const deleted = await accountStore.deleteAccountAsync(targetId);
    if (!deleted.ok) {
      res.status(deleted.statusCode ?? 404).json({
        ok: false,
        error: deleted.error || 'Conta não encontrada no Supabase.',
      });
      return;
    }
    closeUserWebSockets(targetId, 'Conta removida pelo administrador.');
    res.json({ ok: true, deletedUserId: targetId });
  });

  app.delete('/api/admin/sessions/:tokenPrefix', async (req, res) => {
    const admin = await requireAdminAccountAsync(req, res);
    if (!admin) return;
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const prefix =
      typeof req.params?.tokenPrefix === 'string' ? req.params.tokenPrefix.trim() : '';
    const result = await accountStore.revokeSessionByPrefixAsync(prefix);
    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error || 'Não foi possível revogar a sessão.' });
      return;
    }
    res.json({ ok: true, revokedCount: result.revokedCount });
  });

  let lastSyncedPoolRef: unknown = null;

  const sendConditionalJson = (
    req: express.Request,
    res: express.Response,
    payload: unknown,
    cacheControl = 'private, max-age=0, must-revalidate',
  ) => {
    const serialized = JSON.stringify(payload);
    const hash = crypto.createHash('sha1').update(serialized).digest('hex').slice(0, 20);
    const etag = `W/"${hash}"`;
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', cacheControl);
    const ifNoneMatch = req.headers['if-none-match'];
    if (typeof ifNoneMatch === 'string' && ifNoneMatch.includes(etag)) {
      res.setHeader('X-Cache', 'HIT');
      res.status(304).end();
      return;
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.send(serialized);
  };

  app.get('/api/quiz/questions', async (req, res) => {
    const account = await requireAuthenticatedAccountAsync(req, res);
    if (!account) return;

    const dbQuestions = await loadAllQuizQuestionsFromDatabase();
    if (dbQuestions.length > 0 && dbQuestions !== lastSyncedPoolRef) {
      lastSyncedPoolRef = dbQuestions;
      syncQuizPoolAcrossManagers(dbQuestions);
    }
    const rawLimit = Number(req.query.limit);
    const rawOffset = Number(req.query.offset);
    if (Number.isFinite(rawLimit) && rawLimit > 0) {
      const safeOffset = Number.isFinite(rawOffset) && rawOffset >= 0 ? Math.floor(rawOffset) : 0;
      const safeLimit = Math.min(1000, Math.floor(rawLimit));
      const paged = dbQuestions.slice(safeOffset, safeOffset + safeLimit);
      sendConditionalJson(req, res, {
        ok: true,
        count: paged.length,
        totalCount: dbQuestions.length,
        offset: safeOffset,
        limit: safeLimit,
        questions: paged,
      });
      return;
    }
    sendConditionalJson(req, res, {
      ok: true,
      count: dbQuestions.length,
      questions: dbQuestions,
    });
  });

  app.post('/api/quiz/questions', async (req, res) => {
    const account = await requireAdminAccountAsync(req, res);
    if (!account) return;
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da solicitação não autorizada.' });
      return;
    }
    if (!checkMutationRateLimit(`quiz_q:${account.id}`)) {
      res.status(429).json({ ok: false, error: 'Limite de requisições atingido.' });
      return;
    }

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
      res.status(503).json({ ok: false, error: created.error });
      return;
    }

    const updatedPool = await loadAllQuizQuestionsFromDatabase();
    if (updatedPool.length > 0) {
      syncQuizPoolAcrossManagers(updatedPool);
    }

    res.status(201).json({ ok: true, persisted: true, question: created.question });
  });

  app.put('/api/quiz/questions/:id', async (req, res) => {
    const account = await requireAdminAccountAsync(req, res);
    if (!account) return;
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da solicitação não autorizada.' });
      return;
    }
    if (!checkMutationRateLimit(`quiz_q:${account.id}`)) {
      res.status(429).json({ ok: false, error: 'Limite de requisições atingido.' });
      return;
    }

    const id = typeof req.params?.id === 'string' ? req.params.id : '';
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

    const updated = await updateQuizQuestionInDatabase(id, check.data);
    if (!updated.ok) {
      const status = updated.error.includes('indisponível') ? 503 : 400;
      res.status(status).json({ ok: false, error: updated.error });
      return;
    }

    const updatedPool = await loadAllQuizQuestionsFromDatabase();
    if (updatedPool.length > 0) {
      syncQuizPoolAcrossManagers(updatedPool);
    }

    res.json({ ok: true, persisted: true, question: updated.question });
  });

  app.delete('/api/quiz/questions/:id', async (req, res) => {
    const account = await requireAdminAccountAsync(req, res);
    if (!account) return;
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da solicitação não autorizada.' });
      return;
    }
    if (!checkMutationRateLimit(`quiz_q:${account.id}`)) {
      res.status(429).json({ ok: false, error: 'Limite de requisições atingido.' });
      return;
    }

    const id = typeof req.params?.id === 'string' ? req.params.id : '';
    const deleted = await deleteQuizQuestionInDatabase(id);
    if (!deleted.ok) {
      const status = deleted.error.includes('indisponível') ? 503 : 400;
      res.status(status).json({ ok: false, error: deleted.error });
      return;
    }

    const updatedPool = await loadAllQuizQuestionsFromDatabase();
    if (updatedPool.length > 0) {
      syncQuizPoolAcrossManagers(updatedPool);
    }

    res.json({ ok: true });
  });

  app.get('/api/tiktok/status', async (req, res) => {
    const account = await requireAuthenticatedAccountAsync(req, res);
    if (!account) return;
    const userManager = getManagerForUser(account.id);
    const rawUsername = typeof req.query.username === 'string' ? req.query.username.trim() : '';
    const expectConnected = req.query.connected === '1';
    if (expectConnected) {
      const snap = await userManager.pollIncrementalRoomEvents(rawUsername || undefined);
      res.json(snap);
      return;
    }
    res.json(userManager.getSnapshot());
  });

  // ============================================================================
  // TikTok Live Capture (9:16 1080x1920 Browser Source for TikTok LIVE Studio)
  // ============================================================================
  app.get('/api/live-capture/config', async (req, res) => {
    const rawUser = typeof req.query.user === 'string' ? req.query.user.trim() : '';
    const config = await platformDataRepo.getLiveCaptureConfigAsync(rawUser || null);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      config,
    });
  });

  const idleLiveCaptureManager = new TikTokLiveManager(() => {});

  app.put('/api/live-capture/config', async (req, res) => {
    const account = await requireAuthenticatedAccountAsync(req, res);
    if (!account) return;
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkCaptureConfigRateLimit(`cap_cfg:${account.id}:${clientIp}`)) {
      res.status(429).json({ ok: false, error: 'Muitas alterações seguidas. Aguarde um instante.' });
      return;
    }
    const isAdmin = isAdminAccount(account);
    const boundHandle =
      normalizeBoundTikTokHandle(account.tiktokBinding?.username) ??
      normalizeBoundTikTokHandle(account.settings.tiktokUsername) ??
      '';
    const requestedUser =
      typeof req.body?.tiktokUsername === 'string' && req.body.tiktokUsername.trim()
        ? req.body.tiktokUsername.trim()
        : boundHandle;

    if (!isAdmin && requestedUser) {
      const cleanReq = requestedUser.replace(/^@+/, '').toLowerCase();
      if (boundHandle && cleanReq !== boundHandle.toLowerCase()) {
        res.status(403).json({
          ok: false,
          error: 'Você só pode alterar a configuração de captura do seu próprio perfil TikTok vinculado.',
        });
        return;
      }
      const ownershipCheck = accountStore.canConnectTikTokUsername(account.id, requestedUser);
      if (!ownershipCheck.ok) {
        res.status(403).json({
          ok: false,
          error: 'Este @usuário do TikTok pertence a outra conta.',
        });
        return;
      }
    }

    const updated = await platformDataRepo.updateLiveCaptureConfigAsync(
      {
        ...(req.body && typeof req.body === 'object' ? req.body : {}),
        tiktokUsername: requestedUser,
      },
      boundHandle,
      { isAdmin },
    );
    if (!updated.ok) {
      res.status(503).json({ ok: false, error: updated.error });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      config: updated.captureConfig,
    });
  });

  const resolveLiveCaptureTarget = (
    effectiveUser: string,
    recordsUserId: string | null,
    _hasExplicitFilter = false,
  ): { targetManager: TikTokLiveManager; targetUserId: string | null } => {
    const normalizedHandle = effectiveUser.trim().replace(/^@+/, '').toLowerCase();
    if (recordsUserId && managersByUserId.has(recordsUserId)) {
      return { targetManager: managersByUserId.get(recordsUserId)!, targetUserId: recordsUserId };
    }
    if (normalizedHandle) {
      for (const [uid, m] of managersByUserId.entries()) {
        if ((m.getSnapshot().username || '').trim().toLowerCase() === normalizedHandle) {
          return { targetManager: m, targetUserId: uid };
        }
      }
    }
    // Cross-tenant isolation: never fall back to another arbitrary streamer's active session
    return { targetManager: idleLiveCaptureManager, targetUserId: recordsUserId ?? null };
  };

  app.post('/api/live-capture/mirror', async (req, res) => {
    const account = await requireAuthenticatedAccountAsync(req, res);
    if (!account) return;
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkCaptureConfigRateLimit(`cap_cfg:${account.id}:${clientIp}`)) {
      res.status(429).json({ ok: false, error: 'Muitas alterações seguidas. Aguarde um instante.' });
      return;
    }
    const isAdmin = isAdminAccount(account);

    const gameId = normalizeCaptureGameId(req.body?.gameId);
    if (!gameId) {
      res.status(400).json({ ok: false, error: 'gameId inválido para espelhamento ao vivo.' });
      return;
    }

    const rawState = req.body?.state;
    if (!rawState || typeof rawState !== 'object' || Array.isArray(rawState)) {
      res.status(400).json({ ok: false, error: 'Estado de jogo inválido.' });
      return;
    }

    let serializedSize = 0;
    try {
      serializedSize = Buffer.byteLength(safeJsonStringify(rawState, 0), 'utf8');
    } catch {
      res.status(400).json({ ok: false, error: 'Falha ao serializar estado do jogo.' });
      return;
    }
    if (serializedSize > MAX_LIVE_MIRROR_BYTES) {
      res.status(413).json({ ok: false, error: 'Estado do jogo excede o limite de 1.5MB.' });
      return;
    }

    pruneExpiredLiveMirrors();

    const userManager = getManagerForUser(account.id);
    const snapUsername = (userManager.getSnapshot().username || '').trim();
    const boundHandle =
      normalizeBoundTikTokHandle(account.tiktokBinding?.username) ??
      normalizeBoundTikTokHandle(account.settings.tiktokUsername) ??
      '';
    const rawUsername =
      typeof req.body?.username === 'string' && req.body.username.trim()
        ? req.body.username.trim()
        : snapUsername || account.settings.tiktokUsername || account.tiktokBinding?.username || '';
    const cleanUsername = rawUsername.replace(/^@+/, '').toLowerCase();

    if (!isAdmin && cleanUsername) {
      if (boundHandle && cleanUsername !== boundHandle.toLowerCase()) {
        res.status(403).json({
          ok: false,
          error: 'Você não pode publicar estado de espelhamento no canal de outro usuário.',
        });
        return;
      }
      const ownershipCheck = accountStore.canConnectTikTokUsername(account.id, cleanUsername);
      if (!ownershipCheck.ok) {
        res.status(403).json({
          ok: false,
          error: 'Este @usuário do TikTok pertence a outra conta.',
        });
        return;
      }
    }

    const sessionId =
      typeof req.body?.sessionId === 'string' && req.body.sessionId.trim()
        ? req.body.sessionId.trim().slice(0, 80)
        : null;
    const sessionEpoch =
      typeof req.body?.sessionEpoch === 'number' && Number.isFinite(req.body.sessionEpoch)
        ? req.body.sessionEpoch
        : undefined;
    const seq =
      typeof req.body?.seq === 'number' && Number.isFinite(req.body.seq)
        ? Math.max(0, Math.floor(req.body.seq))
        : undefined;

    liveMirrorVersionSeq += 1;
    const record: LiveMirrorRecord = {
      gameId,
      accountId: account.id,
      username: cleanUsername,
      sessionId,
      sessionEpoch,
      seq,
      version: liveMirrorVersionSeq,
      updatedAt: Date.now(),
      state: rawState as Record<string, unknown>,
    };

    liveMirrorByAccountGame.set(`${account.id}::${gameId}`, record);
    if (cleanUsername) {
      liveMirrorByUsernameGame.set(`${cleanUsername}::${gameId}`, record);
    }
    liveMirrorLatestByGame.set(gameId, record);

    broadcastLiveMirrorToSse(record);

    const activeListeners = countActiveCaptureSseListeners(account.id, cleanUsername);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      version: record.version,
      updatedAt: record.updatedAt,
      activeListeners,
    });
  });

  app.get('/api/live-capture/state', async (req, res) => {
    const rawUser = typeof req.query.user === 'string' ? req.query.user.trim() : '';
    const rawAccountId =
      typeof req.query.accountId === 'string' ? req.query.accountId.trim() : '';
    const hasExplicitFilter = Boolean(rawAccountId || rawUser);
    const requestedGameId = normalizeCaptureGameId(req.query.game);
    const sinceVersion =
      typeof req.query.sinceVersion === 'string' && /^\d+$/.test(req.query.sinceVersion.trim())
        ? Number(req.query.sinceVersion.trim())
        : 0;
    const captureConfig = await platformDataRepo.getLiveCaptureConfigAsync(rawUser || null);
    const effectiveUser = rawUser || (hasExplicitFilter ? '' : captureConfig.tiktokUsername || '');
    const records = await accountStore.getPublicLiveCaptureRecordsAsync({
      accountId: rawAccountId || null,
      username: effectiveUser || null,
    });

    const { targetManager, targetUserId } = resolveLiveCaptureTarget(
      effectiveUser,
      records.userId ?? null,
      hasExplicitFilter,
    );

    const liteMode = req.query.lite === '1' || req.query.lite === 'true';
    const snap = targetManager.getSnapshot({
      omitAvailableGifts: liteMode,
      maxEvents: liteMode ? 0 : 45,
    });
    const resolvedUsername =
      records.boundUsername ||
      snap.username ||
      (hasExplicitFilter ? rawUser : captureConfig.tiktokUsername) ||
      'tiktok';

    const effectiveGameId = requestedGameId || captureConfig.activeGameId || null;
    const mirror = resolveLiveMirrorRecord(
      effectiveGameId,
      records.userId || rawAccountId || targetUserId || null,
      resolvedUsername || effectiveUser || null,
      hasExplicitFilter,
    );

    const mirrorUnchanged = Boolean(mirror && sinceVersion > 0 && mirror.version === sinceVersion);
    const responsePayload = {
      ok: true,
      accountId: records.userId,
      config: {
        ...captureConfig,
        tiktokUsername: resolvedUsername,
      },
      snapshot: snap,
      weeklyTop: records.weeklyTop,
      dailyState: records.dailyState,
      mirrorUnchanged,
      mirror: mirrorUnchanged ? null : mirror,
    };

    if (liteMode) {
      sendConditionalJson(req, res, responsePayload, 'no-cache');
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json(responsePayload);
  });

  app.get('/api/live-capture/stream', async (req, res) => {
    if (liveCaptureSseClients.size >= MAX_LIVE_CAPTURE_SSE_CLIENTS) {
      res.status(503).json({ ok: false, error: 'Limite de conexões de transmissão atingido.' });
      return;
    }
    const rawUser = typeof req.query.user === 'string' ? req.query.user.trim() : '';
    const rawAccountId =
      typeof req.query.accountId === 'string' ? req.query.accountId.trim() : '';
    const hasExplicitFilter = Boolean(rawAccountId || rawUser);
    const requestedGameId = normalizeCaptureGameId(req.query.game);
    const captureConfig = await platformDataRepo.getLiveCaptureConfigAsync(rawUser || null);
    const effectiveUser = rawUser || (hasExplicitFilter ? '' : captureConfig.tiktokUsername || '');
    const records = await accountStore.getPublicLiveCaptureRecordsAsync({
      accountId: rawAccountId || null,
      username: effectiveUser || null,
    });
    const { targetManager, targetUserId } = resolveLiveCaptureTarget(
      effectiveUser,
      records.userId ?? null,
      hasExplicitFilter,
    );

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const cleanTargetUsername = (
      records.boundUsername ||
      effectiveUser ||
      ''
    )
      .trim()
      .replace(/^@+/, '')
      .toLowerCase();

    const sseEntry = {
      res,
      targetUserId: records.userId || rawAccountId || targetUserId || null,
      targetUsername: cleanTargetUsername,
      targetGameId: requestedGameId,
      hasExplicitFilter,
    };
    liveCaptureSseClients.add(sseEntry);
    notifyOwnerCaptureListeners(sseEntry.targetUserId, sseEntry.targetUsername);

    try {
      const initialFrame: ServerWsMessage = {
        type: 'snapshot',
        payload: targetManager.getSnapshot({ maxEvents: 30 }),
      };
      res.write(`data: ${safeJsonStringify(initialFrame, 0)}\n\n`);

      const effectiveGameId = requestedGameId || captureConfig.activeGameId || null;
      const initialMirror = resolveLiveMirrorRecord(
        effectiveGameId,
        sseEntry.targetUserId,
        cleanTargetUsername || targetManager.getSnapshot({ maxEvents: 0, omitAvailableGifts: true }).username || null,
        hasExplicitFilter,
      );
      if (initialMirror) {
        res.write(`data: ${safeJsonStringify({ type: 'mirror', payload: initialMirror }, 0)}\n\n`);
      }
    } catch {
      liveCaptureSseClients.delete(sseEntry);
      notifyOwnerCaptureListeners(sseEntry.targetUserId, sseEntry.targetUsername);
      res.end();
      return;
    }

    const keepalive = setInterval(() => {
      if (res.writableEnded) {
        clearInterval(keepalive);
        liveCaptureSseClients.delete(sseEntry);
        notifyOwnerCaptureListeners(sseEntry.targetUserId, sseEntry.targetUsername);
        return;
      }
      try {
        res.write(': keepalive\n\n');
      } catch {
        clearInterval(keepalive);
        liveCaptureSseClients.delete(sseEntry);
        notifyOwnerCaptureListeners(sseEntry.targetUserId, sseEntry.targetUsername);
      }
    }, 30_000);
    keepalive.unref?.();

    req.on('close', () => {
      clearInterval(keepalive);
      liveCaptureSseClients.delete(sseEntry);
      notifyOwnerCaptureListeners(sseEntry.targetUserId, sseEntry.targetUsername);
    });
  });

  app.post('/api/tiktok/sync-validate', async (req, res) => {
    const account = await requireAuthenticatedAccountAsync(req, res);
    if (!account) return;
    const isAdmin = isAdminAccount(account);
    const userManager = getManagerForUser(account.id);

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!isAdmin && !checkLiveStatusRateLimit(clientIp)) {
      res.status(429).json({
        username: typeof req.body?.username === 'string' ? req.body.username : '',
        checkedAt: Date.now(),
        isLive: false,
        roomId: null,
        roomMetadata: null,
        syncToken: null,
        error: {
          code: 'RATE_LIMITED',
          title: 'Muitas verificações seguidas',
          detail: 'Aguarde alguns segundos antes de sincronizar novamente.',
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
        syncToken: null,
        error: {
          code: 'INVALID_USERNAME',
          title: 'Usuário inválido',
          detail: check.error,
        },
      });
      return;
    }

    const bindCheck = accountStore.canConnectTikTokUsername(account.id, check.username);
    if (!bindCheck.ok) {
      res.status(409).json({
        username: check.username,
        checkedAt: Date.now(),
        isLive: false,
        roomId: null,
        roomMetadata: null,
        syncToken: null,
        error: {
          code: 'UNKNOWN',
          title: 'Perfil vinculado a outra conta',
          detail: bindCheck.error,
        },
      });
      return;
    }

    const tw = sanitizeTimeWallet(account.timeWallet);
    if (!isAdmin && tw.availableSeconds <= 0) {
      res.status(403).json({
        username: check.username,
        checkedAt: Date.now(),
        isLive: false,
        roomId: null,
        roomMetadata: null,
        syncToken: null,
        error: {
          code: 'UNKNOWN',
          title: 'Saldo de horas esgotado',
          detail: 'Você não possui saldo de horas disponível para iniciar uma transmissão.',
        },
      });
      return;
    }

    const conflict = isAdmin
      ? { conflict: false }
      : accountStore.hasActiveLiveSessionConflict(account.id, check.username);
    if (conflict.conflict) {
      await platformDataRepo.recordSystemEventAsync({
        category: 'tiktok_sync',
        severity: 'warning',
        message: `Conflito de perfil @${check.username} bloqueado na sincronização`,
        detail: `Conta solicitante: ${account.email}`,
        userId: account.id,
        userEmail: account.email,
        tiktokUsername: check.username,
      });
      res.status(409).json({
        username: check.username,
        checkedAt: Date.now(),
        isLive: false,
        roomId: null,
        roomMetadata: null,
        syncToken: null,
        error: {
          code: 'UNKNOWN',
          title: 'Perfil já em uso em outra transmissão ativa',
          detail:
            'Este @usuário do TikTok já está vinculado a uma transmissão ativa no momento por outra conta.',
        },
      });
      return;
    }

    const result = await userManager.checkLiveStatus(check.username);
    let syncToken: string | null = null;
    let syncExpiresAt: number | null = null;

    if (result.isLive) {
      const issued = accountStore.issueLiveSyncToken({
        userId: account.id,
        username: result.username,
        roomId: result.roomId,
      });
      syncToken = issued.token;
      syncExpiresAt = issued.expiresAt;
    }

    await platformDataRepo.recordSystemEventAsync({
      category: 'tiktok_sync',
      severity: result.isLive ? 'info' : 'warning',
      message: result.isLive
        ? `Sincronização confirmada: @${result.username} está AO VIVO`
        : `Sincronização sem live ativa para @${check.username}`,
      detail: result.isLive
        ? `Room ID: ${result.roomId || 'confirmado'}`
        : result.error?.detail || 'Perfil offline ou indisponível.',
      userId: account.id,
      userEmail: account.email,
      tiktokUsername: check.username,
    });

    res.json({
      ...result,
      syncToken,
      syncExpiresAt,
    });
  });

  app.post('/api/tiktok/check', async (req, res) => {
    const account = await requireAuthenticatedAccountAsync(req, res);
    if (!account) return;
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const isAdmin = isAdminAccount(account);
    const userManager = getManagerForUser(account.id);

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!isAdmin && !checkLiveStatusRateLimit(clientIp)) {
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

    const bindCheck = accountStore.canConnectTikTokUsername(account.id, check.username);
    if (!bindCheck.ok) {
      res.status(409).json({
        username: check.username,
        checkedAt: Date.now(),
        isLive: false,
        roomId: null,
        roomMetadata: null,
        syncToken: null,
        error: {
          code: 'UNKNOWN',
          title: 'Perfil vinculado a outra conta',
          detail: bindCheck.error,
        },
      });
      return;
    }

    const result = await userManager.checkLiveStatus(check.username);
    let syncToken: string | null = null;
    let syncExpiresAt: number | null = null;
    const tw = sanitizeTimeWallet(account.timeWallet);
    if (result.isLive && (isAdmin || tw.availableSeconds > 0)) {
      const issued = accountStore.issueLiveSyncToken({
        userId: account.id,
        username: result.username,
        roomId: result.roomId,
      });
      syncToken = issued.token;
      syncExpiresAt = issued.expiresAt;
    }
    res.json({ ...result, syncToken, syncExpiresAt });
  });

  app.post('/api/tiktok/connect', async (req, res) => {
    const authAccount = await requireAuthenticatedAccountAsync(req, res);
    if (!authAccount) return;
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const isAdmin = isAdminAccount(authAccount);
    const userManager = getManagerForUser(authAccount.id);

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!isAdmin && !checkMutationRateLimit(clientIp)) {
      res.status(429).json({ error: 'Limite de requisições atingido. Aguarde alguns segundos.' });
      return;
    }
    const username = typeof req.body?.username === 'string' ? req.body.username : '';
    const processInitialData =
      typeof req.body?.processInitialData === 'boolean' ? req.body.processInitialData : true;
    const enableExtendedGiftInfo =
      typeof req.body?.enableExtendedGiftInfo === 'boolean'
        ? req.body.enableExtendedGiftInfo
        : false;
    const liveSyncToken =
      typeof req.body?.liveSyncToken === 'string' ? req.body.liveSyncToken.trim() : '';

    const check = sanitizeUsername(username);
    if (!check.ok) {
      res.status(400).json({ error: check.error });
      return;
    }

    const bindCheck = accountStore.canConnectTikTokUsername(authAccount.id, check.username);
    if (!bindCheck.ok) {
      res.status(bindCheck.statusCode ?? 409).json({ error: bindCheck.error });
      return;
    }

    const tw = sanitizeTimeWallet(authAccount.timeWallet);
    if (!isAdmin && tw.availableSeconds <= 0) {
      res.status(403).json({
        error:
          'Saldo de horas insuficiente (00:00:00). Contrate um plano pago para liberar sua transmissão ao vivo.',
      });
      return;
    }

    const conflict = isAdmin
      ? { conflict: false }
      : accountStore.hasActiveLiveSessionConflict(authAccount.id, check.username);
    if (conflict.conflict) {
      res.status(409).json({
        error: 'Este @usuário do TikTok já está em uma transmissão ativa por outra conta.',
      });
      return;
    }

    const isSameActiveOrRecentSession =
      tw.activeSession?.tiktokUsername.toLowerCase() === check.username.toLowerCase() ||
      accountStore.canReconnectActiveOrRecentSession(authAccount.id, check.username);
    if (!isAdmin && !isSameActiveOrRecentSession) {
      const tokenCheck = accountStore.verifyLiveSyncToken(
        liveSyncToken,
        authAccount.id,
        check.username,
      );
      if (!tokenCheck.ok) {
        res.status(403).json({ error: tokenCheck.error });
        return;
      }
    }

    const snapshot = await userManager.connect(check.username, {
      processInitialData,
      enableExtendedGiftInfo,
      preserveSession: isSameActiveOrRecentSession,
    });

    if (snapshot.status === 'connected') {
      activeLiveAccountId = authAccount.id;
      activeLiveAccountIds.add(authAccount.id);
      await accountStore.startLiveBillingSessionAsync(authAccount.id, {
        sessionId: `live_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
        tiktokUsername: check.username,
        roomId: snapshot.roomId,
      });
      await platformDataRepo.recordSystemEventAsync({
        category: 'live_start',
        severity: 'info',
        message: `Live iniciada em @${check.username}`,
        detail: `Room ID: ${snapshot.roomId || 'ativo'} · Conta: ${authAccount.email}`,
        userId: authAccount.id,
        userEmail: authAccount.email,
        tiktokUsername: check.username,
      });
    }

    res.json(snapshot);
  });

  app.post('/api/tiktok/disconnect', async (req, res) => {
    const authAccount = await requireAuthenticatedAccountAsync(req, res);
    if (!authAccount) return;
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const userManager = getManagerForUser(authAccount.id);

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkMutationRateLimit(clientIp)) {
      res.status(429).json({ error: 'Limite de requisições atingido.' });
      return;
    }
    activeLiveAccountIds.delete(authAccount.id);
    activeGameByUserId.delete(authAccount.id);
    if (activeLiveAccountId === authAccount.id) {
      activeLiveAccountId = null;
    }
    const finalStats = extractLiveStatsFromManager(userManager);
    await accountStore.endLiveBillingSessionAsync(
      authAccount.id,
      'Transmissão encerrada pelo streamer.',
      false,
      finalStats,
    );
    const snapshot = await userManager.disconnect();
    res.json(snapshot);
  });

  app.post('/api/live/heartbeat', async (req, res) => {
    const authAccount = await requireAuthenticatedAccountAsync(req, res);
    if (!authAccount) return;
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkHeartbeatRateLimit(`hb:${authAccount.id}:${clientIp}`)) {
      res.status(429).json({ ok: false, error: 'Muitos heartbeats seguidos. Aguarde um instante.' });
      return;
    }
    const userManager = getManagerForUser(authAccount.id);
    const rawActiveGame = typeof req.body?.activeGame === 'string' ? req.body.activeGame.trim() : '';
    if (rawActiveGame && VALID_ACTIVE_GAME_IDS.has(rawActiveGame)) {
      activeGameByUserId.set(authAccount.id, rawActiveGame);
    }

    const snap = userManager.getSnapshot();
    const tick = await accountStore.heartbeatLiveBillingSessionAsync(authAccount.id, {
      isUpstreamHealthy: snap.status === 'connected',
      roomId: snap.roomId,
      liveStats: extractLiveStatsFromManager(userManager),
    });
    if (!tick.ok) {
      res.status(tick.statusCode).json({ ok: false, error: tick.error });
      return;
    }
    if (tick.exhausted) {
      activeLiveAccountIds.delete(authAccount.id);
      activeGameByUserId.delete(authAccount.id);
      if (activeLiveAccountId === authAccount.id) {
        activeLiveAccountId = null;
      }
      await userManager.disconnect('Seu saldo de horas disponíveis chegou a zero.');
    }

    // Issue a sliding liveSyncToken on every active/reconnecting heartbeat so a 30+ minute
    // or multi-hour broadcast NEVER fails to reconnect due to a 15-minute token expiration!
    let refreshedSyncToken: string | null = null;
    let refreshedSyncExpiresAt: number | null = null;
    const activeHandle =
      tick.account.timeWallet.activeSession?.tiktokUsername ||
      (snap.status === 'connected' || snap.status === 'reconnecting' ? snap.username : '');
    if (activeHandle && !tick.exhausted) {
      const issued = accountStore.issueLiveSyncToken({
        userId: authAccount.id,
        username: activeHandle,
        roomId: snap.roomId,
      });
      refreshedSyncToken = issued.token;
      refreshedSyncExpiresAt = issued.expiresAt;
    }

    res.json({
      ok: true,
      account: tick.account,
      exhausted: tick.exhausted,
      billedDeltaSeconds: tick.billedDeltaSeconds,
      liveStatus: snap.status,
      ...(refreshedSyncToken
        ? { syncToken: refreshedSyncToken, syncExpiresAt: refreshedSyncExpiresAt }
        : {}),
    });
  });

  app.post('/api/live/end', async (req, res) => {
    const authAccount = await requireAuthenticatedAccountAsync(req, res);
    if (!authAccount) return;
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const userManager = getManagerForUser(authAccount.id);
    activeLiveAccountIds.delete(authAccount.id);
    activeGameByUserId.delete(authAccount.id);
    if (activeLiveAccountId === authAccount.id) {
      activeLiveAccountId = null;
    }
    const reason =
      typeof req.body?.reason === 'string' && req.body.reason.trim()
        ? req.body.reason.trim().slice(0, 180)
        : 'Sessão encerrada pelo usuário.';
    const finalStats = extractLiveStatsFromManager(userManager);
    const updated = await accountStore.endLiveBillingSessionAsync(
      authAccount.id,
      reason,
      false,
      finalStats,
    );
    if (
      userManager.getSnapshot().status === 'connected' ||
      userManager.getSnapshot().status === 'reconnecting'
    ) {
      await userManager.disconnect(reason);
    }
    res.json({ ok: true, account: updated || authAccount });
  });

  app.post('/api/tiktok/clear', async (req, res) => {
    const authAccount = await requireAuthenticatedAccountAsync(req, res);
    if (!authAccount) return;
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const userManager = getManagerForUser(authAccount.id);

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkMutationRateLimit(clientIp)) {
      res.status(429).json({ error: 'Limite de requisições atingido.' });
      return;
    }
    const snapshot = userManager.clearEvents();
    res.json(snapshot);
  });

  app.get(['/api/gifts', '/api/tiktok/gifts'], async (req, res) => {
    const authAccount = await requireAuthenticatedAccountAsync(req, res);
    if (!authAccount) return;
    const userManager = getManagerForUser(authAccount.id);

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
      const result = await userManager.fetchAvailableGiftsCatalog({
        refresh,
        username: rawUsername || undefined,
      });
      res.setHeader('X-Cache', result.body.cached ? 'HIT' : 'MISS');
      if (result.statusCode === 200) {
        sendConditionalJson(req, res, result.body, 'private, max-age=120, must-revalidate');
        return;
      }
      res.status(result.statusCode).json(result.body);
    } catch (err) {
      logStructured('error', 'gifts_catalog_fetch_failed', {
        userId: authAccount.id,
        message: err instanceof Error ? err.message : String(err),
      });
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
          detail: 'Não foi possível consultar o catálogo de presentes no momento.',
          httpStatus: 502,
        },
      });
    }
  });

  // Bounded in-memory LRU cache + in-flight deduplication for /api/gifts/image (fallback-only)
  const MAX_GIFT_IMAGE_CACHE_ITEMS = 350;
  const MAX_GIFT_IMAGE_CACHE_BYTES = 20 * 1024 * 1024;
  const GIFT_IMAGE_CACHE_TTL_MS = 12 * 60 * 60 * 1000;
  const giftImageCache = new Map<
    string,
    { buffer: Buffer; contentType: string; etag: string; expiresAt: number }
  >();
  let giftImageCacheTotalBytes = 0;
  const inFlightGiftImages = new Map<
    string,
    Promise<{ buffer: Buffer; contentType: string; etag: string }>
  >();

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
    const cacheKey = initialCheck.url.toString();
    const now = Date.now();

    const cachedEntry = giftImageCache.get(cacheKey);
    if (cachedEntry && cachedEntry.expiresAt > now) {
      // Refresh LRU position
      giftImageCache.delete(cacheKey);
      giftImageCache.set(cacheKey, cachedEntry);
      globalBandwidthMetrics.recordServiceInitiatedCall({
        service: 'tiktok_cdn',
        operation: 'fetch_gift_image',
        cached: true,
      });
      res.setHeader('X-Cache', 'HIT');
      res.setHeader('ETag', cachedEntry.etag);
      res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      const ifNoneMatch = req.headers['if-none-match'];
      if (!forceDownload && typeof ifNoneMatch === 'string' && ifNoneMatch.includes(cachedEntry.etag)) {
        res.status(304).end();
        return;
      }
      res.setHeader('Content-Type', cachedEntry.contentType);
      if (forceDownload) {
        const ext = extensionFromImageContentType(cachedEntry.contentType);
        const safeFilename = sanitizeGiftDownloadFilename(rawGiftName, ext);
        res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
      }
      res.send(cachedEntry.buffer);
      return;
    } else if (cachedEntry) {
      giftImageCacheTotalBytes = Math.max(0, giftImageCacheTotalBytes - cachedEntry.buffer.length);
      giftImageCache.delete(cacheKey);
    }

    try {
      let existingPromise = inFlightGiftImages.get(cacheKey);
      let wasSharedInFlight = Boolean(existingPromise);
      if (!existingPromise) {
        existingPromise = (async () => {
          const startMs = Date.now();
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
                throw Object.assign(new Error('Redirecionamento inválido do CDN.'), { statusCode: 502 });
              }
              const resolvedRedirect = new URL(location, currentUrl).toString();
              const redirectCheck = isAllowedTikTokImageHost(resolvedRedirect);
              if (!redirectCheck.ok) {
                throw Object.assign(new Error(redirectCheck.error), { statusCode: 400 });
              }
              currentUrl = redirectCheck.url;
              continue;
            }

            upstream = resp;
            break;
          }

          if (!upstream) {
            throw Object.assign(new Error('Excesso de redirecionamentos ao buscar o ícone.'), {
              statusCode: 502,
            });
          }

          if (!upstream.ok) {
            const statusCode =
              upstream.status === 403 || upstream.status === 404 ? upstream.status : 502;
            throw Object.assign(
              new Error(`CDN do TikTok respondeu com HTTP ${upstream.status}.`),
              { statusCode },
            );
          }

          const contentType = (upstream.headers.get('content-type') || '')
            .split(';')[0]
            .trim()
            .toLowerCase();
          if (!contentType.startsWith('image/') || contentType === 'image/svg+xml') {
            throw Object.assign(new Error('O recurso retornado não é uma imagem suportada.'), {
              statusCode: 415,
            });
          }

          const declaredLength = Number(upstream.headers.get('content-length') || '0');
          if (Number.isFinite(declaredLength) && declaredLength > GIFT_IMAGE_MAX_BYTES) {
            throw Object.assign(new Error('A imagem excede o limite máximo permitido.'), {
              statusCode: 413,
            });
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
                throw Object.assign(new Error('A imagem excede o limite máximo permitido.'), {
                  statusCode: 413,
                });
              }
              chunks.push(value);
            }
          } else {
            const arrBuf = await upstream.arrayBuffer();
            if (arrBuf.byteLength > GIFT_IMAGE_MAX_BYTES) {
              throw Object.assign(new Error('A imagem excede o limite máximo permitido.'), {
                statusCode: 413,
              });
            }
            chunks.push(new Uint8Array(arrBuf));
          }

          const buffer = Buffer.concat(chunks);
          const etag = `"${crypto.createHash('sha1').update(buffer).digest('hex').slice(0, 20)}"`;
          globalBandwidthMetrics.recordServiceInitiatedCall({
            service: 'tiktok_cdn',
            operation: 'fetch_gift_image',
            bytesOut: 220,
            bytesIn: buffer.length,
            durationMs: Date.now() - startMs,
          });
          return { buffer, contentType, etag };
        })();
        inFlightGiftImages.set(cacheKey, existingPromise);
      }

      let fetchedResult: { buffer: Buffer; contentType: string; etag: string };
      try {
        fetchedResult = await existingPromise;
      } finally {
        if (inFlightGiftImages.get(cacheKey) === existingPromise) {
          inFlightGiftImages.delete(cacheKey);
        }
      }

      if (wasSharedInFlight) {
        globalBandwidthMetrics.recordServiceInitiatedCall({
          service: 'tiktok_cdn',
          operation: 'fetch_gift_image',
          cached: true,
        });
      } else if (fetchedResult.buffer.length <= 512 * 1024) {
        while (
          (giftImageCache.size >= MAX_GIFT_IMAGE_CACHE_ITEMS ||
            giftImageCacheTotalBytes + fetchedResult.buffer.length > MAX_GIFT_IMAGE_CACHE_BYTES) &&
          giftImageCache.size > 0
        ) {
          const oldestKey = giftImageCache.keys().next().value;
          if (!oldestKey) break;
          const oldest = giftImageCache.get(oldestKey);
          if (oldest) {
            giftImageCacheTotalBytes = Math.max(0, giftImageCacheTotalBytes - oldest.buffer.length);
          }
          giftImageCache.delete(oldestKey);
        }
        giftImageCache.set(cacheKey, {
          ...fetchedResult,
          expiresAt: Date.now() + GIFT_IMAGE_CACHE_TTL_MS,
        });
        giftImageCacheTotalBytes += fetchedResult.buffer.length;
      }

      res.setHeader('X-Cache', wasSharedInFlight ? 'HIT' : 'MISS');
      res.setHeader('ETag', fetchedResult.etag);
      res.setHeader('Content-Type', fetchedResult.contentType);
      res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (forceDownload) {
        const ext = extensionFromImageContentType(fetchedResult.contentType);
        const safeFilename = sanitizeGiftDownloadFilename(rawGiftName, ext);
        res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
      }
      res.send(fetchedResult.buffer);
    } catch (err) {
      const customStatus =
        typeof err === 'object' &&
        err !== null &&
        'statusCode' in err &&
        typeof (err as { statusCode?: unknown }).statusCode === 'number'
          ? (err as { statusCode: number }).statusCode
          : null;
      if (customStatus) {
        res.status(customStatus).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Erro ao carregar ícone do presente.',
        });
        return;
      }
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
    const authAccount = await requireAuthenticatedAccountAsync(req, res);
    if (!authAccount) return;
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ error: 'Origem da solicitação não autorizada.' });
      return;
    }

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

    markTtsClientActive();

    try {
      const { mp3Buffer, voiceUsed, cached } = await synthesizeFreeMaleSpeechMp3({
        text: check.text,
        voice: check.voice,
        mode: check.mode,
      });
      const etag = `"${crypto.createHash('sha1').update(mp3Buffer).digest('hex').slice(0, 20)}"`;
      res.setHeader('ETag', etag);
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('X-TTS-Voice', voiceUsed);
      res.setHeader('X-TTS-Cache', cached ? 'HIT' : 'MISS');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.send(mp3Buffer);
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'Falha ao gerar áudio gratuito.';
      logStructured('error', 'tts_synthesis_failed', { detail });
      res.status(502).json({
        error: 'Não foi possível sintetizar a voz masculina gratuita.',
      });
    }
  });

  app.post('/api/quiz/question', async (req, res) => {
    const authAccount = await requireAuthenticatedAccountAsync(req, res);
    if (!authAccount) return;
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkMutationRateLimit(clientIp)) {
      res.status(429).json({ error: 'Limite de requisições atingido.' });
      return;
    }
    const isAdmin = isAdminAccount(authAccount);
    const userManager = getManagerForUser(authAccount.id);
    userManager.setAdminMode(isAdmin);
    const startTimer = typeof req.body?.startTimer === 'boolean' ? req.body.startTimer : true;
    const result = userManager.setQuizQuestion(req.body?.question, startTimer);
    if (!result.ok) {
      res.status(409).json({ error: result.error, quiz: result.quiz });
      return;
    }
    res.json(result.quiz);
  });

  app.post('/api/quiz/pool', async (req, res) => {
    const authAccount = await requireAuthenticatedAccountAsync(req, res);
    if (!authAccount) return;
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkMutationRateLimit(clientIp)) {
      res.status(429).json({ error: 'Limite de requisições atingido.' });
      return;
    }
    const userManager = getManagerForUser(authAccount.id);
    userManager.setAdminMode(isAdminAccount(authAccount));
    const questions = Array.isArray(req.body?.questions) ? req.body.questions : [];
    const quiz = userManager.setQuizPool(questions);
    res.json(quiz);
  });

  app.post('/api/quiz/start-battery', async (req, res) => {
    const authAccount = await requireAuthenticatedAccountAsync(req, res);
    if (!authAccount) return;
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkMutationRateLimit(clientIp)) {
      res.status(429).json({ error: 'Limite de requisições atingido.' });
      return;
    }
    const userManager = getManagerForUser(authAccount.id);
    userManager.setAdminMode(isAdminAccount(authAccount));
    const result = userManager.startBattery();
    if (!result.ok) {
      res.status(409).json({ error: result.error, quiz: result.quiz });
      return;
    }
    res.json(result.quiz);
  });

  app.post('/api/quiz/pause-battery', async (req, res) => {
    const authAccount = await requireAuthenticatedAccountAsync(req, res);
    if (!authAccount) return;
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkMutationRateLimit(clientIp)) {
      res.status(429).json({ error: 'Limite de requisições atingido.' });
      return;
    }
    const userManager = getManagerForUser(authAccount.id);
    userManager.setAdminMode(isAdminAccount(authAccount));
    const quiz = userManager.pauseBattery();
    res.json(quiz);
  });

  app.post('/api/quiz/resume-battery', async (req, res) => {
    const authAccount = await requireAuthenticatedAccountAsync(req, res);
    if (!authAccount) return;
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkMutationRateLimit(clientIp)) {
      res.status(429).json({ error: 'Limite de requisições atingido.' });
      return;
    }
    const userManager = getManagerForUser(authAccount.id);
    userManager.setAdminMode(isAdminAccount(authAccount));
    const result = userManager.resumeBattery();
    if (!result.ok) {
      res.status(409).json({ error: result.error, quiz: result.quiz });
      return;
    }
    res.json(result.quiz);
  });

  app.post('/api/quiz/trigger-intermission', async (req, res) => {
    const authAccount = await requireAuthenticatedAccountAsync(req, res);
    if (!authAccount) return;
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkMutationRateLimit(clientIp)) {
      res.status(429).json({ error: 'Limite de requisições atingido.' });
      return;
    }
    const isAdmin = isAdminAccount(authAccount);
    const userManager = getManagerForUser(authAccount.id);
    userManager.setAdminMode(isAdmin);
    if (!isAdmin && userManager.getSnapshot().status !== 'connected') {
      res.status(409).json({
        error: 'Conecte uma live do TikTok ativa antes de anunciar os rankings.',
        quiz: userManager.getSnapshot().quiz,
      });
      return;
    }
    const quiz = userManager.triggerIntermission();
    res.json(quiz);
  });

  app.post('/api/quiz/start-round', async (req, res) => {
    const authAccount = await requireAuthenticatedAccountAsync(req, res);
    if (!authAccount) return;
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkMutationRateLimit(clientIp)) {
      res.status(429).json({ error: 'Limite de requisições atingido.' });
      return;
    }
    const userManager = getManagerForUser(authAccount.id);
    userManager.setAdminMode(isAdminAccount(authAccount));
    const result = userManager.startQuizRound();
    if (!result.ok) {
      res.status(409).json({ error: result.error, quiz: result.quiz });
      return;
    }
    res.json(result.quiz);
  });

  app.post('/api/quiz/stop-round', async (req, res) => {
    const authAccount = await requireAuthenticatedAccountAsync(req, res);
    if (!authAccount) return;
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkMutationRateLimit(clientIp)) {
      res.status(429).json({ error: 'Limite de requisições atingido.' });
      return;
    }
    const userManager = getManagerForUser(authAccount.id);
    userManager.setAdminMode(isAdminAccount(authAccount));
    const quiz = userManager.stopQuizRound();
    res.json(quiz);
  });

  app.post('/api/quiz/reveal', async (req, res) => {
    const authAccount = await requireAuthenticatedAccountAsync(req, res);
    if (!authAccount) return;
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkMutationRateLimit(clientIp)) {
      res.status(429).json({ error: 'Limite de requisições atingido.' });
      return;
    }
    const isAdmin = isAdminAccount(authAccount);
    const userManager = getManagerForUser(authAccount.id);
    userManager.setAdminMode(isAdmin);
    if (!isAdmin && userManager.getSnapshot().status !== 'connected') {
      res.status(409).json({
        error: 'Conecte uma live do TikTok ativa antes de revelar respostas do Quiz.',
        quiz: userManager.getSnapshot().quiz,
      });
      return;
    }
    const quiz = userManager.setQuizRevealed(Boolean(req.body?.revealed));
    res.json(quiz);
  });

  app.post('/api/quiz/reset-votes', async (req, res) => {
    const authAccount = await requireAuthenticatedAccountAsync(req, res);
    if (!authAccount) return;
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkMutationRateLimit(clientIp)) {
      res.status(429).json({ error: 'Limite de requisições atingido.' });
      return;
    }
    const userManager = getManagerForUser(authAccount.id);
    userManager.setAdminMode(isAdminAccount(authAccount));
    const quiz = userManager.resetQuizVotes();
    res.json(quiz);
  });

  app.post('/api/quiz/reset-scoreboard', async (req, res) => {
    const authAccount = await requireAuthenticatedAccountAsync(req, res);
    if (!authAccount) return;
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkMutationRateLimit(clientIp)) {
      res.status(429).json({ error: 'Limite de requisições atingido.' });
      return;
    }
    const userManager = getManagerForUser(authAccount.id);
    userManager.setAdminMode(isAdminAccount(authAccount));
    const quiz = userManager.resetQuizScoreboard();
    res.json(quiz);
  });

  app.post('/api/quiz/matchers', async (req, res) => {
    const authAccount = await requireAuthenticatedAccountAsync(req, res);
    if (!authAccount) return;
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkMutationRateLimit(clientIp)) {
      res.status(429).json({ error: 'Limite de requisições atingido.' });
      return;
    }
    const raw = Array.isArray(req.body?.giftMatchers) ? req.body.giftMatchers : [];
    if (raw.length !== 3) {
      res.status(400).json({ error: 'Informe exatamente 3 configurações de presentes.' });
      return;
    }
    const userManager = getManagerForUser(authAccount.id);
    userManager.setAdminMode(isAdminAccount(authAccount));
    const quiz = userManager.setQuizMatchers([String(raw[0]), String(raw[1]), String(raw[2])]);
    res.json(quiz);
  });

  app.post('/api/quiz/admin-test-vote', async (req, res) => {
    const adminAccount = await requireAdminAccountAsync(req, res);
    if (!adminAccount) return;
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da solicitação não autorizada.' });
      return;
    }
    const rawLetter = String(req.body?.letter ?? 'A').trim().toUpperCase();
    const letter: 'A' | 'B' | 'C' =
      rawLetter === 'B' ? 'B' : rawLetter === 'C' ? 'C' : 'A';
    const userManager = getManagerForUser(adminAccount.id);
    userManager.setAdminMode(true);
    if (!userManager.getSnapshot().quiz.roundActive) {
      userManager.startBattery();
    }
    const quiz = userManager.recordAdminTestVote(letter);
    res.json(quiz);
  });

  // WebSocket handling (authenticated via ?token= or HttpOnly cookie on upgrade)
  wss.on('connection', (socket) => {
    const socketUserId = (socket as WebSocket & { userId?: string }).userId || '';
    if (!socketUserId) {
      socket.close(1008, 'Unauthorized');
      return;
    }
    const userManager = getManagerForUser(socketUserId);
    let wsMsgTimestamps: number[] = [];
    apiMetrics.recordWsConnectionChange(1);
    globalBandwidthMetrics.recordWsConnectionChange(1);
    socket.on('close', () => {
      apiMetrics.recordWsConnectionChange(-1);
      globalBandwidthMetrics.recordWsConnectionChange(-1);
    });
    aliveSockets.set(socket, true);
    socket.on('pong', () => {
      aliveSockets.set(socket, true);
    });
    const sendDirectWs = (msg: ServerWsMessage) => {
      if (socket.readyState !== WebSocket.OPEN) return;
      const serialized = safeJsonStringify(msg, 0);
      const rawBytes = Buffer.byteLength(serialized, 'utf8');
      socket.send(serialized);
      apiMetrics.recordWsOutbound(msg.type, rawBytes, 1, true);
      globalBandwidthMetrics.recordWsOutbound(msg.type, rawBytes, 1, true);
    };
    const initPayload: ServerWsMessage = {
      type: 'snapshot',
      payload: userManager.getSnapshot({ maxEvents: 45 }),
    };
    sendDirectWs(initPayload);

    socket.on('message', async (raw) => {
      try {
        const nowMsg = Date.now();
        wsMsgTimestamps = wsMsgTimestamps.filter((ts) => ts > nowMsg - 10_000);
        if (wsMsgTimestamps.length >= 60) {
          return;
        }
        wsMsgTimestamps.push(nowMsg);

        const text = typeof raw === 'string' ? raw : raw.toString('utf8');
        const inboundBytes = Buffer.byteLength(text, 'utf8');
        apiMetrics.recordWsInbound(inboundBytes);
        globalBandwidthMetrics.recordWsInbound(inboundBytes);
        if (text.length > 524_288) return;
        const parsed = JSON.parse(text) as ClientWsMessage;

        const sendStatusError = (title: string, detail: string) => {
          const snap = userManager.getSnapshot();
          sendDirectWs({
            type: 'status',
            payload: {
              status: snap.status,
              username: snap.username,
              roomId: snap.roomId,
              connectedAt: snap.connectedAt,
              lastError: {
                code: 'UNKNOWN',
                title,
                detail,
              },
            },
          });
        };

        if (parsed.type === 'sync') {
          const snap = await userManager.pollIncrementalRoomEvents();
          const latestServerEventId = snap.events[0]?.id;
          if (
            parsed.lastEventId !== undefined &&
            parsed.lastEventId === latestServerEventId &&
            parsed.totalEvents === snap.stats.totalEvents
          ) {
            apiMetrics.recordWsOptimizationHit('lightweight_sync');
            globalBandwidthMetrics.recordWsOptimizationHit('lightweight_sync');
            sendDirectWs({
              type: 'status',
              payload: {
                status: snap.status,
                username: snap.username,
                roomId: snap.roomId,
                connectedAt: snap.connectedAt,
                lastError: snap.lastError,
              },
            });
            return;
          }
          sendDirectWs({
            type: 'snapshot',
            payload: userManager.getSnapshot({ maxEvents: 45 }),
          });
          return;
        }

        if (parsed.type === 'connect' && typeof parsed.username === 'string') {
          const wsAccount =
            typeof parsed.authToken === 'string' && parsed.authToken.trim()
              ? await accountStore.authenticateBearerHeaderAsync(`Bearer ${parsed.authToken.trim()}`)
              : accountStore.getAccountById(socketUserId);
          if (!wsAccount) {
            sendStatusError('Autenticação necessária', 'Faça login para iniciar uma transmissão.');
            return;
          }
          if (wsAccount.id !== socketUserId) {
            sendStatusError(
              'Sessão incompatível',
              'O token informado não corresponde à conexão WebSocket autenticada.',
            );
            return;
          }
          const isAdmin = isAdminAccount(wsAccount);
          const cleanCheck = sanitizeUsername(parsed.username);
          if (!cleanCheck.ok) {
            sendStatusError('Usuário inválido', cleanCheck.error);
            return;
          }
          const bindCheck = accountStore.canConnectTikTokUsername(wsAccount.id, cleanCheck.username);
          if (!bindCheck.ok) {
            sendStatusError('Perfil vinculado a outra conta', bindCheck.error);
            return;
          }
          const tw = sanitizeTimeWallet(wsAccount.timeWallet);
          if (!isAdmin && tw.availableSeconds <= 0) {
            sendStatusError(
              'Saldo de horas esgotado',
              'Você não possui saldo de horas disponível para iniciar uma transmissão.',
            );
            return;
          }
          const conflict = isAdmin
            ? { conflict: false }
            : accountStore.hasActiveLiveSessionConflict(
                wsAccount.id,
                cleanCheck.username,
              );
          if (conflict.conflict) {
            sendStatusError(
              'Perfil já em uso',
              'Este @usuário do TikTok já está ativo em outra conta conectada.',
            );
            return;
          }
          const isSameActiveOrRecentSession =
            tw.activeSession?.tiktokUsername.toLowerCase() === cleanCheck.username.toLowerCase() ||
            accountStore.canReconnectActiveOrRecentSession(wsAccount.id, cleanCheck.username);
          if (!isAdmin && !isSameActiveOrRecentSession) {
            const syncCheck = accountStore.verifyLiveSyncToken(
              parsed.liveSyncToken,
              wsAccount.id,
              cleanCheck.username,
            );
            if (!syncCheck.ok) {
              sendStatusError('Sincronização obrigatória', syncCheck.error);
              return;
            }
          }

          const targetManager = getManagerForUser(wsAccount.id);
          const rawOpts =
            parsed.options && typeof parsed.options === 'object' ? parsed.options : {};
          const snap = await targetManager.connect(cleanCheck.username, {
            processInitialData:
              typeof rawOpts.processInitialData === 'boolean' ? rawOpts.processInitialData : true,
            enableExtendedGiftInfo:
              typeof rawOpts.enableExtendedGiftInfo === 'boolean'
                ? rawOpts.enableExtendedGiftInfo
                : false,
            preserveSession: isSameActiveOrRecentSession,
          });
          if (snap.status === 'connected') {
            activeLiveAccountId = wsAccount.id;
            activeLiveAccountIds.add(wsAccount.id);
            await accountStore.startLiveBillingSessionAsync(wsAccount.id, {
              sessionId: `live_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
              tiktokUsername: cleanCheck.username,
              roomId: snap.roomId,
            });
            await platformDataRepo.recordSystemEventAsync({
              category: 'live_start',
              severity: 'info',
              message: `Live iniciada em @${cleanCheck.username}`,
              detail: `Room ID: ${snap.roomId || 'ativo'} · Conta: ${wsAccount.email}`,
              userId: wsAccount.id,
              userEmail: wsAccount.email,
              tiktokUsername: cleanCheck.username,
            });
          }
          return;
        }

        if (parsed.type === 'disconnect') {
          activeLiveAccountIds.delete(socketUserId);
          if (activeLiveAccountId === socketUserId) {
            activeLiveAccountId = null;
          }
          await accountStore.endLiveBillingSessionAsync(
            socketUserId,
            'Transmissão encerrada pelo streamer.',
            false,
          );
          await userManager.disconnect();
          return;
        }

        if (parsed.type === 'clear') {
          userManager.clearEvents();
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

        const isWsAdmin = isAdminAccount(accountStore.getAccountById(socketUserId));
        userManager.setAdminMode(isWsAdmin);

        if (parsed.type === 'quiz:setQuestion' && parsed.question) {
          const result = userManager.setQuizQuestion(parsed.question, parsed.startTimer ?? true);
          if (!result.ok) sendQuizNotice(result.error);
          return;
        }

        if (parsed.type === 'quiz:setPool' && Array.isArray(parsed.questions)) {
          userManager.setQuizPool(parsed.questions);
          return;
        }

        if (parsed.type === 'quiz:startBattery') {
          const result = userManager.startBattery();
          if (!result.ok) sendQuizNotice(result.error);
          return;
        }

        if (parsed.type === 'quiz:pauseBattery') {
          userManager.pauseBattery();
          return;
        }

        if (parsed.type === 'quiz:resumeBattery') {
          const result = userManager.resumeBattery();
          if (!result.ok) sendQuizNotice(result.error);
          return;
        }

        if (parsed.type === 'quiz:triggerIntermission') {
          if (!isWsAdmin && userManager.getSnapshot().status !== 'connected') {
            sendQuizNotice('Conecte uma live do TikTok ativa antes de anunciar os rankings.');
            return;
          }
          userManager.triggerIntermission();
          return;
        }

        if (parsed.type === 'quiz:startRound') {
          const result = userManager.startQuizRound();
          if (!result.ok) sendQuizNotice(result.error);
          return;
        }

        if (parsed.type === 'quiz:stopRound') {
          userManager.stopQuizRound();
          return;
        }

        if (parsed.type === 'quiz:setRevealed') {
          if (!isWsAdmin && userManager.getSnapshot().status !== 'connected') {
            sendQuizNotice('Conecte uma live do TikTok ativa antes de revelar respostas do Quiz.');
            return;
          }
          userManager.setQuizRevealed(Boolean(parsed.revealed));
          return;
        }

        if (parsed.type === 'quiz:resetVotes') {
          userManager.resetQuizVotes();
          return;
        }

        if (parsed.type === 'quiz:resetScoreboard') {
          userManager.resetQuizScoreboard();
          return;
        }

        if (parsed.type === 'quiz:setMatchers' && Array.isArray(parsed.giftMatchers) && parsed.giftMatchers.length === 3) {
          userManager.setQuizMatchers(parsed.giftMatchers);
        }
      } catch {
        // Ignore malformed client WS messages
      }
    });
  });

  // Frontend middleware / static build
  let viteServer: { close: () => Promise<void> } | null = null;
  if (!options?.skipFrontend) {
    if (!isProduction) {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          hmr:
            process.env.DISABLE_HMR === 'true'
              ? false
              : {
                  server,
                  path: '/__vite_hmr',
                },
        },
        appType: 'spa',
      });
      viteServer = vite;
      app.use(vite.middlewares);
    } else {
      const distDir = path.resolve(__dirname, 'dist');
      const indexPath = path.join(distDir, 'index.html');
      const rawHtmlTemplate = fs.existsSync(indexPath)
        ? fs.readFileSync(indexPath, 'utf8')
        : null;
      const renderedHtmlCache = new Map<string, string>();

      app.use(
        express.static(distDir, {
          index: false,
          setHeaders: (res, filePath) => {
            if (
              filePath.includes(`${path.sep}assets${path.sep}`) ||
              filePath.includes(`${path.sep}images${path.sep}`) ||
              filePath.includes(`${path.sep}fonts${path.sep}`)
            ) {
              res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            } else if (
              filePath.endsWith('.html') ||
              filePath.endsWith('sw.js') ||
              filePath.endsWith('.webmanifest')
            ) {
              res.setHeader('Cache-Control', 'no-cache');
            } else if (/\.(webp|png|jpg|jpeg|svg|ico|woff2?)$/i.test(filePath)) {
              res.setHeader('Cache-Control', 'public, max-age=604800');
            } else {
              res.setHeader('Cache-Control', 'public, max-age=3600');
            }
          },
        }),
      );
      app.get('*', (req, res) => {
        res.setHeader('Cache-Control', 'no-cache');
        const routeStatus = resolveHtmlRouteStatus(req.path);
        if (routeStatus.kind !== 'public-seo') {
          res.setHeader('X-Robots-Tag', 'noindex, nofollow');
        }
        if (!rawHtmlTemplate) {
          res.status(routeStatus.statusCode).sendFile(indexPath);
          return;
        }
        const origin = resolveTikTokOrigin({
          host: req.get('host'),
          proto:
            typeof req.headers['x-forwarded-proto'] === 'string'
              ? req.headers['x-forwarded-proto']
              : req.protocol,
          appUrl: process.env.APP_URL,
          port: PORT,
        });
        const cachePath = routeStatus.kind === 'not-found' ? '/__404__' : req.path;
        const cacheKey = `${origin}::${cachePath}`;
        let html = renderedHtmlCache.get(cacheKey);
        if (html) {
          // Refresh LRU position
          renderedHtmlCache.delete(cacheKey);
          renderedHtmlCache.set(cacheKey, html);
        } else {
          html = injectSeoMetadataIntoHtml(rawHtmlTemplate, req.path, origin);
          if (renderedHtmlCache.size >= 256) {
            const oldestKey = renderedHtmlCache.keys().next().value;
            if (oldestKey) renderedHtmlCache.delete(oldestKey);
          }
          renderedHtmlCache.set(cacheKey, html);
        }
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.status(routeStatus.statusCode).send(html);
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
    clearInterval(billingWatchdog);
    if (idleTikTokReaper) clearInterval(idleTikTokReaper);
    accountStore.flushToDiskSync();
    for (const client of wss.clients) {
      try {
        client.terminate();
      } catch {
        // Ignore close error
      }
    }
    wss.close();
    if (viteServer) {
      await viteServer.close().catch(() => {});
    }
    await manager.disconnect('Servidor encerrado.').catch(() => {});
    for (const m of managersByUserId.values()) {
      if (m !== manager) {
        await m.disconnect('Servidor encerrado.').catch(() => {});
      }
    }
    server.closeIdleConnections?.();
    await new Promise<void>((resolve) => {
      const safety = setTimeout(() => {
        server.closeAllConnections?.();
        resolve();
      }, 1500);
      safety.unref?.();
      server.close(() => {
        clearTimeout(safety);
        resolve();
      });
      server.closeAllConnections?.();
    });
  };

  return { app, server, wss, manager, accountStore, platformDataRepo, close };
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
    // Exit non-zero so the process supervisor restarts a clean instance instead of running corrupted state
    setTimeout(() => process.exit(1), 500).unref();
  });

  startServer().catch((err) => {
    logStructured('error', 'server_start_failed', {
      message: err instanceof Error ? err.message : String(err),
    });
    process.exit(1);
  });
}
