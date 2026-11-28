import crypto from 'node:crypto';
import { AccountStore } from '../../src/server/accountStore.ts';
import { TikTokLiveManager } from '../../src/server/tiktokManager.ts';
import {
  createQuizQuestionInDatabase,
  deleteQuizQuestionInDatabase,
  loadAllQuizQuestionsFromDatabase,
} from '../../src/server/quizDatabase.ts';
import {
  sanitizeFreeTtsRequest,
  synthesizeFreeMaleSpeechMp3,
} from '../../src/server/freeMaleTts.ts';
import {
  extensionFromImageContentType,
  isAllowedTikTokImageHost,
  OFFICIAL_TIKTOK_GIFTS_FALLBACK,
  mergeGiftCatalogWithOfficialFallback,
  sanitizeGiftDownloadFilename,
} from '../../src/utils/giftCatalogHelpers.ts';
import {
  DEFAULT_QUIZ_QUESTIONS,
  validateQuizQuestionInput,
} from '../../src/utils/quizHelpers.ts';
import { sanitizeUsername } from '../../src/utils/tiktokHelpers.ts';

const accountStore = new AccountStore();
const manager = new TikTokLiveManager(() => {});

function jsonResponse(body: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...(extraHeaders || {}),
    },
  });
}

async function readJsonBody(req: Request): Promise<Record<string, unknown>> {
  try {
    const parsed = await req.json();
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export default async function handler(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const pathname = url.pathname.replace(/^\/\.netlify\/functions\/api/, '/api');
  const method = req.method.toUpperCase();
  const authHeader = req.headers.get('authorization') || undefined;

  // 1. Health check
  if (pathname === '/api/health' && method === 'GET') {
    return jsonResponse({ ok: true, status: manager.getSnapshot().status });
  }

  // 2. Standalone PWA Manifest
  if (pathname === '/api/manifest/standalone.webmanifest' && method === 'GET') {
    const rawTheme = url.searchParams.get('theme') || '';
    const rawPos = url.searchParams.get('pos') || '';
    const safeTheme = rawTheme === 'light' || rawTheme === 'chroma' ? rawTheme : 'dark';
    const safePos = rawPos === 'center' || rawPos === 'bottom' ? rawPos : 'top';
    const startUrl = `/?view=ranking-916&theme=${safeTheme}&pos=${safePos}`;
    return jsonResponse(
      {
        id: '/?view=ranking-916',
        name: 'TikTok Live Quiz — Tela 9:16',
        short_name: 'Live 9:16',
        description:
          'Tela limpa 9:16 do Quiz Heróis contra o Vilão e pódios ao vivo para transmissão no TikTok Live.',
        start_url: startUrl,
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: safeTheme === 'light' ? '#f1f5f9' : '#080c15',
        background_color: safeTheme === 'light' ? '#f1f5f9' : '#080c15',
        icons: [
          { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      200,
      { 'Content-Type': 'application/manifest+json; charset=utf-8' },
    );
  }

  // 3. Authentication endpoints
  if (pathname === '/api/auth/register' && method === 'POST') {
    const body = await readJsonBody(req);
    const result = accountStore.register({
      displayName: typeof body.displayName === 'string' ? body.displayName : '',
      email: typeof body.email === 'string' ? body.email : '',
      password: typeof body.password === 'string' ? body.password : '',
    });
    if (!result.ok) {
      return jsonResponse({ ok: false, error: result.error }, result.statusCode);
    }
    return jsonResponse({ ok: true, token: result.token, account: result.account }, 201);
  }

  if (pathname === '/api/auth/login' && method === 'POST') {
    const body = await readJsonBody(req);
    const result = accountStore.login({
      email: typeof body.email === 'string' ? body.email : '',
      password: typeof body.password === 'string' ? body.password : '',
    });
    if (!result.ok) {
      return jsonResponse({ ok: false, error: result.error }, result.statusCode);
    }
    return jsonResponse({ ok: true, token: result.token, account: result.account }, 200);
  }

  if (pathname === '/api/auth/logout' && method === 'POST') {
    if (authHeader) {
      const match = /^Bearer\s+([a-f0-9]{64})$/i.exec(authHeader.trim());
      if (match) accountStore.logout(match[1]);
    }
    return jsonResponse({ ok: true });
  }

  if (pathname === '/api/auth/me' && method === 'GET') {
    const account = accountStore.authenticateBearerHeader(authHeader);
    if (!account) {
      return jsonResponse({ ok: false, error: 'Sessão expirada ou não autenticada.' }, 401);
    }
    return jsonResponse({ ok: true, account });
  }

  // 4. Account settings & metrics endpoints
  if (pathname === '/api/account/settings' && method === 'PUT') {
    const account = accountStore.authenticateBearerHeader(authHeader);
    if (!account) {
      return jsonResponse({ ok: false, error: 'Sessão expirada ou não autenticada.' }, 401);
    }
    const body = await readJsonBody(req);
    const updated = accountStore.updateSettings(account.id, body);
    if (!updated) {
      return jsonResponse({ ok: false, error: 'Conta não encontrada.' }, 404);
    }
    return jsonResponse({ ok: true, account: updated });
  }

  if (pathname === '/api/account/tiktok-binding' && method === 'POST') {
    const account = accountStore.authenticateBearerHeader(authHeader);
    if (!account) {
      return jsonResponse({ ok: false, error: 'Sessão expirada ou não autenticada.' }, 401);
    }
    const body = await readJsonBody(req);
    const username = typeof body.username === 'string' ? body.username : '';
    const result = accountStore.bindTikTokAccount(account.id, username, false);
    if (!result.ok) {
      return jsonResponse({ ok: false, error: result.error }, result.statusCode);
    }
    return jsonResponse({ ok: true, account: result.account });
  }

  if (pathname === '/api/account/metrics' && method === 'GET') {
    const account = accountStore.authenticateBearerHeader(authHeader);
    if (!account) {
      return jsonResponse({ ok: false, error: 'Sessão expirada ou não autenticada.' }, 401);
    }
    return jsonResponse({ ok: true, metrics: account.metrics });
  }

  if (pathname === '/api/account/metrics' && method === 'DELETE') {
    const account = accountStore.authenticateBearerHeader(authHeader);
    if (!account) {
      return jsonResponse({ ok: false, error: 'Sessão expirada ou não autenticada.' }, 401);
    }
    const updated = accountStore.resetMetrics(account.id);
    if (!updated) {
      return jsonResponse({ ok: false, error: 'Conta não encontrada.' }, 404);
    }
    return jsonResponse({ ok: true, account: updated });
  }

  if (pathname === '/api/account/metrics/sync' && method === 'POST') {
    const account = accountStore.authenticateBearerHeader(authHeader);
    if (!account) {
      return jsonResponse({ ok: false, error: 'Sessão expirada ou não autenticada.' }, 401);
    }
    const body = await readJsonBody(req);
    const sessionId =
      typeof body.sessionId === 'string' && body.sessionId.trim().length >= 4
        ? body.sessionId.trim().slice(0, 64)
        : `sess_${crypto.randomUUID()}`;
    const startedAt =
      typeof body.startedAt === 'number' && Number.isFinite(body.startedAt) && body.startedAt > 0
        ? body.startedAt
        : Date.now();
    const endedAt = Date.now();
    const updated = accountStore.recordSessionMetrics(account.id, {
      id: sessionId,
      tiktokUsername:
        typeof body.tiktokUsername === 'string' && body.tiktokUsername.trim()
          ? body.tiktokUsername.trim().replace(/^@+/, '').slice(0, 40)
          : account.settings.tiktokUsername,
      startedAt,
      endedAt,
      durationMinutes: Math.max(0, Math.round(Number(body.durationMinutes) || 0)),
      peakViewers: Math.max(0, Math.round(Number(body.peakViewers) || 0)),
      roundsPlayed: Math.max(0, Math.round(Number(body.roundsPlayed) || 0)),
      heroesWins: Math.max(0, Math.round(Number(body.heroesWins) || 0)),
      villainWins: Math.max(0, Math.round(Number(body.villainWins) || 0)),
      giftsReceived: Math.max(0, Math.round(Number(body.giftsReceived) || 0)),
      diamondsEarned: Math.max(0, Math.round(Number(body.diamondsEarned) || 0)),
      likesReceived: Math.max(0, Math.round(Number(body.likesReceived) || 0)),
      newFollowers: Math.max(0, Math.round(Number(body.newFollowers) || 0)),
    });
    if (!updated) {
      return jsonResponse({ ok: false, error: 'Conta não encontrada.' }, 404);
    }
    return jsonResponse({ ok: true, account: updated });
  }

  if (pathname === '/api/account/tower-victory' && method === 'POST') {
    const account = accountStore.authenticateBearerHeader(authHeader);
    if (!account) {
      return jsonResponse({ ok: false, error: 'Sessão expirada ou não autenticada.' }, 401);
    }
    const body = await readJsonBody(req);
    const rawVictories = Number(body.victories);
    const safeVictories =
      Number.isFinite(rawVictories) && rawVictories > 0 ? Math.floor(rawVictories) : 1;
    const updated = accountStore.recordTowerVictory(account.id, safeVictories);
    if (!updated) {
      return jsonResponse({ ok: false, error: 'Conta não encontrada.' }, 404);
    }
    return jsonResponse({ ok: true, account: updated });
  }

  // 5. Quiz questions endpoints
  if (pathname === '/api/quiz/questions' && method === 'GET') {
    const dbQuestions = await loadAllQuizQuestionsFromDatabase();
    if (dbQuestions.length > 0) {
      manager.loadQuestionsFromDatabase(dbQuestions);
      return jsonResponse({ ok: true, count: dbQuestions.length, questions: dbQuestions });
    }
    return jsonResponse({
      ok: true,
      count: DEFAULT_QUIZ_QUESTIONS.length,
      questions: DEFAULT_QUIZ_QUESTIONS,
    });
  }

  if (pathname === '/api/quiz/questions' && method === 'POST') {
    const body = await readJsonBody(req);
    const rawOptions = Array.isArray(body.options) ? body.options : [];
    const check = validateQuizQuestionInput({
      category: typeof body.category === 'string' ? body.category : '',
      question: typeof body.question === 'string' ? body.question : '',
      optionA: typeof body.optionA === 'string' ? body.optionA : String(rawOptions[0] ?? ''),
      optionB: typeof body.optionB === 'string' ? body.optionB : String(rawOptions[1] ?? ''),
      optionC: typeof body.optionC === 'string' ? body.optionC : String(rawOptions[2] ?? ''),
      correctOption: Number(body.correctOption),
    });
    if (!check.ok) {
      return jsonResponse({ ok: false, error: check.error }, 400);
    }
    const created = await createQuizQuestionInDatabase(check.data);
    if (!created.ok) {
      return jsonResponse({ ok: false, error: created.error }, 502);
    }
    return jsonResponse({ ok: true, question: created.question }, 201);
  }

  if (pathname.startsWith('/api/quiz/questions/') && method === 'DELETE') {
    const id = decodeURIComponent(pathname.slice('/api/quiz/questions/'.length));
    const deleted = await deleteQuizQuestionInDatabase(id);
    if (!deleted.ok) {
      return jsonResponse({ ok: false, error: deleted.error }, 502);
    }
    return jsonResponse({ ok: true });
  }

  // 6. Free Male TTS endpoint
  if (pathname === '/api/tts' && method === 'POST') {
    const body = await readJsonBody(req);
    const check = sanitizeFreeTtsRequest(body);
    if (!check.ok) {
      return jsonResponse({ ok: false, error: check.error }, 400);
    }
    try {
      const { mp3Buffer, voiceUsed, cached } = await synthesizeFreeMaleSpeechMp3(check);
      return new Response(new Uint8Array(mp3Buffer), {
        status: 200,
        headers: {
          'Content-Type': 'audio/mpeg',
          'Cache-Control': 'private, max-age=300',
          'X-TTS-Voice': voiceUsed,
          'X-TTS-Cache': cached ? 'HIT' : 'MISS',
        },
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Falha inesperada ao gerar narração masculina.';
      return jsonResponse({ ok: false, error: msg }, 502);
    }
  }

  // 7. TikTok Live status, check, connect, disconnect, clear
  if (pathname === '/api/tiktok/status' && method === 'GET') {
    return jsonResponse(manager.getSnapshot());
  }

  if (pathname === '/api/tiktok/check' && method === 'POST') {
    const body = await readJsonBody(req);
    const raw = typeof body.username === 'string' ? body.username : '';
    const check = sanitizeUsername(raw);
    if (!check.ok) {
      return jsonResponse({ error: check.error }, 400);
    }
    const result = await manager.checkLiveStatus(check.username);
    return jsonResponse(result);
  }

  if (pathname === '/api/tiktok/connect' && method === 'POST') {
    const body = await readJsonBody(req);
    const raw = typeof body.username === 'string' ? body.username : '';
    const check = sanitizeUsername(raw);
    if (!check.ok) {
      return jsonResponse({ error: check.error }, 400);
    }
    void manager.connect(check.username, {
      processInitialData: body.processInitialData !== false,
      enableExtendedGiftInfo: body.enableExtendedGiftInfo === true,
    });
    return jsonResponse(manager.getSnapshot());
  }

  if (pathname === '/api/tiktok/disconnect' && method === 'POST') {
    await manager.disconnect();
    return jsonResponse(manager.getSnapshot());
  }

  if (pathname === '/api/tiktok/clear' && method === 'POST') {
    manager.clearEvents();
    return jsonResponse(manager.getSnapshot());
  }

  // 8. Official TikTok Gifts Catalog & Image Proxy
  if (pathname === '/api/gifts' && method === 'GET') {
    const refresh =
      url.searchParams.get('refresh') === '1' || url.searchParams.get('refresh') === 'true';
    const username = url.searchParams.get('username')?.trim() || undefined;
    const result = await manager.fetchAvailableGiftsCatalog({ refresh, username });
    if (!result.body.ok || result.body.gifts.length === 0) {
      const merged = mergeGiftCatalogWithOfficialFallback(OFFICIAL_TIKTOK_GIFTS_FALLBACK);
      return jsonResponse({
        ok: true,
        gifts: merged,
        count: merged.length,
        cached: true,
        fetchedAt: Date.now(),
        username: username ?? null,
        roomId: null,
        error: null,
      });
    }
    return jsonResponse(result.body, result.statusCode);
  }

  if (pathname === '/api/gifts/image' && method === 'GET') {
    const rawUrl = url.searchParams.get('url') || '';
    const check = isAllowedTikTokImageHost(rawUrl);
    if (!check.ok) {
      return jsonResponse({ ok: false, error: check.error }, 400);
    }
    try {
      const upstream = await fetch(check.url.toString(), {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
          Referer: 'https://www.tiktok.com/',
        },
        redirect: 'follow',
      });
      if (!upstream.ok) {
        return jsonResponse(
          { ok: false, error: `Falha ao carregar ícone do presente (HTTP ${upstream.status}).` },
          upstream.status === 404 ? 404 : 502,
        );
      }
      const contentType = upstream.headers.get('content-type') || 'image/png';
      const arrayBuf = await upstream.arrayBuffer();
      const headers: Record<string, string> = {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=86400',
      };
      if (url.searchParams.get('download') === '1') {
        const ext = extensionFromImageContentType(contentType);
        const filename = sanitizeGiftDownloadFilename(url.searchParams.get('name') || 'tiktok', ext);
        headers['Content-Disposition'] = `attachment; filename="${filename}"`;
      }
      return new Response(new Uint8Array(arrayBuf), { status: 200, headers });
    } catch {
      return jsonResponse(
        { ok: false, error: 'Não foi possível buscar a imagem do presente no CDN do TikTok.' },
        502,
      );
    }
  }

  return jsonResponse({ ok: false, error: 'Rota não encontrada.' }, 404);
}
