import { DEFAULT_TIKTOK_USERNAME, sanitizeUsername } from './tiktokHelpers.ts';

export type TikTokLiveCaptureGameId =
  | 'battle-tiktok'
  | 'community-tower'
  | 'tower'
  | 'cockroach-wedding'
  | 'abyssal-vault'
  | 'ranking-arena'
  | 'ranking';

export type TikTokLiveCaptureSourceMode = 'dynamic' | 'direct';

export interface TikTokLiveCaptureConfig {
  activeGameId: TikTokLiveCaptureGameId;
  tiktokUsername: string;
  aspectRatio: '9:16';
  resolutionWidth: 1080;
  resolutionHeight: 1920;
  autoAdaptVertical: boolean;
  updatedAt: number;
}

export interface TikTokLiveCaptureGameMeta {
  id: TikTokLiveCaptureGameId;
  slug: string;
  title: string;
  shortTitle: string;
  subtitle: string;
  badge: string;
}

export const TIKTOK_LIVE_CAPTURE_GAMES: ReadonlyArray<TikTokLiveCaptureGameMeta> = [
  {
    id: 'battle-tiktok',
    slug: 'battle-tiktok',
    title: 'Batle Tik Tok',
    shortTitle: 'Batle Tik Tok',
    subtitle: 'Arena X1 de Moedas e Curtidas com MVPs da Semana, Top Diário (Lenda e Destaque) e Rankings Top 5',
    badge: 'ARENA X1 9:16',
  },
  {
    id: 'community-tower',
    slug: 'community-tower',
    title: 'Torre da Comunidade',
    shortTitle: 'Torre Comunidade',
    subtitle: 'Parede Interativa 2D de 3.000 blocos com Presentes, Curtidas e Seguidores em tempo real',
    badge: '3.000 BLOCOS 2D',
  },
  {
    id: 'tower',
    slug: 'spiral-tower',
    title: 'Torre Espiral 3D',
    shortTitle: 'Torre Espiral 3D',
    subtitle: 'Escadaria 3D de 2.000 degraus flutuantes até as nuvens controlada pela audiência da Live',
    badge: '2.000 DEGRAUS 3D',
  },
  {
    id: 'cockroach-wedding',
    slug: 'festa-das-baratas',
    title: 'Festa de Casamento das Baratas',
    shortTitle: 'Festa das Baratas',
    subtitle: 'Pista 3D ao ar livre em 9:16 onde presentes viram baratas fantasiadas e comentários viram balões',
    badge: 'FESTA 3D 9:16',
  },
  {
    id: 'abyssal-vault',
    slug: 'abismo-do-ouro',
    title: 'Abismo do Ouro',
    shortTitle: 'Abismo do Ouro',
    subtitle: 'Extração submarina em 9:16 até 1.000m com embarque ENTRAR/SAIR, reparo por curtidas, sonar e Leviatã',
    badge: 'ABISMO 2D 9:16',
  },
  {
    id: 'ranking-arena',
    slug: 'ranking-arena',
    title: 'Arena dos Rankings',
    shortTitle: 'Arena Rankings',
    subtitle: 'Disputa visual ao vivo de Curtidas, Moedas e Compartilhamentos com pilares animados em 9:16',
    badge: 'ARENA RANKING 9:16',
  },
  {
    id: 'ranking',
    slug: 'ranking',
    title: 'Quiz & Ranking ao Vivo',
    shortTitle: 'Quiz & Ranking',
    subtitle: 'Tela interativa de Quiz em tempo real, placar de heróis vs vilão e rankings da Live em 9:16',
    badge: 'QUIZ AO VIVO 9:16',
  },
];

export function normalizeCaptureGameId(raw: unknown): TikTokLiveCaptureGameId | null {
  if (typeof raw !== 'string') return null;
  const clean = raw.trim().toLowerCase();
  if (
    clean === 'battle-tiktok' ||
    clean === 'batle-tiktok' ||
    clean === 'battle' ||
    clean === 'batle'
  ) {
    return 'battle-tiktok';
  }
  if (
    clean === 'community-tower' ||
    clean === 'torre-comunidade' ||
    clean === 'community'
  ) {
    return 'community-tower';
  }
  if (
    clean === 'tower' ||
    clean === 'spiral-tower' ||
    clean === 'torre-espiral' ||
    clean === 'espiral'
  ) {
    return 'tower';
  }
  if (
    clean === 'cockroach-wedding' ||
    clean === 'festa-das-baratas' ||
    clean === 'casamento-das-baratas' ||
    clean === 'baratas'
  ) {
    return 'cockroach-wedding';
  }
  if (
    clean === 'abyssal-vault' ||
    clean === 'abismo-do-ouro' ||
    clean === 'abismo' ||
    clean === 'submarino'
  ) {
    return 'abyssal-vault';
  }
  if (
    clean === 'ranking-arena' ||
    clean === 'arena-ranking' ||
    clean === 'arena-dos-rankings' ||
    clean === 'arena'
  ) {
    return 'ranking-arena';
  }
  if (
    clean === 'ranking' ||
    clean === 'quiz' ||
    clean === 'ranking-quiz' ||
    clean === 'quiz-ranking'
  ) {
    return 'ranking';
  }
  return null;
}

export function getCaptureGameMeta(gameId: TikTokLiveCaptureGameId): TikTokLiveCaptureGameMeta {
  return (
    TIKTOK_LIVE_CAPTURE_GAMES.find((g) => g.id === gameId) ?? TIKTOK_LIVE_CAPTURE_GAMES[0]
  );
}

export function normalizeCaptureUsername(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const clean = raw.trim().replace(/^@+/, '');
  if (!clean) return '';
  const check = sanitizeUsername(clean);
  if (!check.ok) return '';
  if (
    check.username.toLowerCase() === 'tiktok' ||
    check.username.toLowerCase() === DEFAULT_TIKTOK_USERNAME.toLowerCase()
  ) {
    return '';
  }
  return check.username;
}

export function createDefaultLiveCaptureConfig(
  tiktokUsername = '',
  nowMs: number = Date.now(),
): TikTokLiveCaptureConfig {
  return {
    activeGameId: 'battle-tiktok',
    tiktokUsername: normalizeCaptureUsername(tiktokUsername),
    aspectRatio: '9:16',
    resolutionWidth: 1080,
    resolutionHeight: 1920,
    autoAdaptVertical: true,
    updatedAt: nowMs,
  };
}

export function sanitizeLiveCaptureConfig(
  raw: unknown,
  fallbackUsername = '',
  nowMs: number = Date.now(),
): TikTokLiveCaptureConfig {
  const base = createDefaultLiveCaptureConfig(fallbackUsername, nowMs);
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Partial<TikTokLiveCaptureConfig> & Record<string, unknown>;
  const activeGameId = normalizeCaptureGameId(obj.activeGameId ?? obj.gameId) ?? base.activeGameId;
  const tiktokUsername =
    normalizeCaptureUsername(obj.tiktokUsername ?? obj.username) || base.tiktokUsername;
  const rawUpdated = Number(obj.updatedAt);
  return {
    activeGameId,
    tiktokUsername,
    aspectRatio: '9:16',
    resolutionWidth: 1080,
    resolutionHeight: 1920,
    autoAdaptVertical: obj.autoAdaptVertical !== false,
    updatedAt: Number.isFinite(rawUpdated) && rawUpdated > 0 ? Math.trunc(rawUpdated) : nowMs,
  };
}

export interface ParsedLiveCaptureRoute {
  isCaptureRoute: boolean;
  mode: TikTokLiveCaptureSourceMode;
  explicitGameId: TikTokLiveCaptureGameId | null;
  channelUsername: string;
  accountId?: string;
  requestedSlug?: string;
  isUnknownGame?: boolean;
}

function normalizeCaptureAccountId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const clean = raw.trim();
  if (!clean || clean.length > 120 || /[\s\r\n\0]/.test(clean)) return '';
  return clean;
}

/**
 * Parses URL pathname and query string to detect if the current browser window
 * is a TikTok Live Capture Browser Source URL (/live/[id], /live-capture/:slug, or ?liveCapture=1).
 */
export function parseLiveCaptureRoute(
  pathname: string,
  search: string,
): ParsedLiveCaptureRoute {
  const cleanPath = (pathname || '/').replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(search || '');

  const queryGame = normalizeCaptureGameId(params.get('game') ?? params.get('jogo'));
  const queryUser = normalizeCaptureUsername(
    params.get('user') ?? params.get('channel') ?? params.get('username') ?? params.get('u'),
  );
  const queryAccountId = normalizeCaptureAccountId(
    params.get('accountId') ?? params.get('aid'),
  );
  const queryCaptureFlag =
    params.get('liveCapture') === '1' ||
    params.get('capture') === '1' ||
    params.get('tiktokLive') === '1';

  // Canonical permanent broadcast route: /live/[id] (and optional /live/[id]/[user])
  if (cleanPath === '/live' || cleanPath.startsWith('/live/')) {
    const rest = cleanPath.slice('/live'.length).replace(/^\/+/, '');
    const segments = rest ? rest.split('/').filter(Boolean) : [];
    const firstSeg = segments[0] ? decodeURIComponent(segments[0]) : '';
    const secondSeg = segments[1] ? decodeURIComponent(segments[1]) : '';

    if (!firstSeg || firstSeg.toLowerCase() === 'stream' || firstSeg.toLowerCase() === 'ao-vivo') {
      const userFromSeg = normalizeCaptureUsername(secondSeg);
      return {
        isCaptureRoute: true,
        mode: queryGame ? 'direct' : 'dynamic',
        explicitGameId: queryGame,
        channelUsername: queryUser || userFromSeg,
        ...(queryAccountId ? { accountId: queryAccountId } : {}),
      };
    }

    const gameFromFirst = normalizeCaptureGameId(firstSeg);
    if (gameFromFirst) {
      const userFromSecond = normalizeCaptureUsername(secondSeg);
      return {
        isCaptureRoute: true,
        mode: 'direct',
        explicitGameId: gameFromFirst,
        channelUsername: queryUser || userFromSecond,
        requestedSlug: firstSeg,
        isUnknownGame: false,
        ...(queryAccountId ? { accountId: queryAccountId } : {}),
      };
    }

    return {
      isCaptureRoute: true,
      mode: 'direct',
      explicitGameId: null,
      channelUsername: queryUser,
      requestedSlug: firstSeg,
      isUnknownGame: true,
      ...(queryAccountId ? { accountId: queryAccountId } : {}),
    };
  }

  // Backwards-compatible legacy route: /live-capture and /live-capture/*
  if (cleanPath === '/live-capture' || cleanPath.startsWith('/live-capture/')) {
    const rest = cleanPath.slice('/live-capture'.length).replace(/^\/+/, '');
    const segments = rest ? rest.split('/').filter(Boolean) : [];
    const firstSeg = segments[0] ?? '';
    const secondSeg = segments[1] ?? '';

    if (!firstSeg || firstSeg.toLowerCase() === 'stream' || firstSeg.toLowerCase() === 'ao-vivo') {
      const userFromSeg = normalizeCaptureUsername(secondSeg);
      return {
        isCaptureRoute: true,
        mode: queryGame ? 'direct' : 'dynamic',
        explicitGameId: queryGame,
        channelUsername: queryUser || userFromSeg,
        ...(queryAccountId ? { accountId: queryAccountId } : {}),
      };
    }

    const gameFromFirst = normalizeCaptureGameId(firstSeg);
    if (gameFromFirst) {
      const userFromSecond = normalizeCaptureUsername(secondSeg);
      return {
        isCaptureRoute: true,
        mode: 'direct',
        explicitGameId: gameFromFirst,
        channelUsername: queryUser || userFromSecond,
        requestedSlug: firstSeg,
        isUnknownGame: false,
        ...(queryAccountId ? { accountId: queryAccountId } : {}),
      };
    }

    const userFromFirst = normalizeCaptureUsername(firstSeg);
    const gameFromSecond = normalizeCaptureGameId(secondSeg);
    return {
      isCaptureRoute: true,
      mode: gameFromSecond || queryGame ? 'direct' : 'dynamic',
      explicitGameId: gameFromSecond ?? queryGame,
      channelUsername: queryUser || userFromFirst,
      ...(queryAccountId ? { accountId: queryAccountId } : {}),
    };
  }

  if (queryCaptureFlag) {
    return {
      isCaptureRoute: true,
      mode: queryGame ? 'direct' : 'dynamic',
      explicitGameId: queryGame,
      channelUsername: queryUser,
      ...(queryAccountId ? { accountId: queryAccountId } : {}),
    };
  }

  return {
    isCaptureRoute: false,
    mode: 'dynamic',
    explicitGameId: null,
    channelUsername: '',
  };
}

/**
 * Generates the canonical permanent broadcast URL (/live/[slug]) for an individual game.
 * Safe for external browsers and TikTok LIVE Studio Browser Source (no login or secret tokens).
 */
export function buildGameLiveBroadcastUrl(params: {
  origin: string;
  gameId: TikTokLiveCaptureGameId;
  tiktokUsername?: string | null;
  accountId?: string | null;
}): string {
  const safeOrigin = (params.origin || 'https://leveluplive.com.br').replace(/\/+$/, '');
  const cleanUser = normalizeCaptureUsername(params.tiktokUsername);
  const cleanAccountId = normalizeCaptureAccountId(params.accountId);
  const meta = getCaptureGameMeta(params.gameId);

  const queryParts: string[] = [];
  if (cleanUser) queryParts.push(`user=${encodeURIComponent(cleanUser)}`);
  if (cleanAccountId) queryParts.push(`accountId=${encodeURIComponent(cleanAccountId)}`);
  const query = queryParts.length > 0 ? `?${queryParts.join('&')}` : '';
  return `${safeOrigin}/live/${meta.slug}${query}`;
}

export function buildTikTokLiveCaptureUrl(params: {
  origin: string;
  mode: TikTokLiveCaptureSourceMode;
  gameId?: TikTokLiveCaptureGameId;
  tiktokUsername?: string | null;
  accountId?: string | null;
}): string {
  const safeOrigin = (params.origin || 'https://leveluplive.com.br').replace(/\/+$/, '');
  const cleanUser = normalizeCaptureUsername(params.tiktokUsername);
  const cleanAccountId = normalizeCaptureAccountId(params.accountId);

  if (params.mode === 'dynamic') {
    const path = cleanUser
      ? `/live-capture/stream/${encodeURIComponent(cleanUser)}`
      : '/live-capture/stream';
    const query = cleanAccountId ? `?accountId=${encodeURIComponent(cleanAccountId)}` : '';
    return `${safeOrigin}${path}${query}`;
  }

  const meta = getCaptureGameMeta(params.gameId ?? 'battle-tiktok');
  const queryParts: string[] = [];
  if (cleanUser) queryParts.push(`user=${encodeURIComponent(cleanUser)}`);
  if (cleanAccountId) queryParts.push(`accountId=${encodeURIComponent(cleanAccountId)}`);
  const query = queryParts.length > 0 ? `?${queryParts.join('&')}` : '';
  return `${safeOrigin}/live-capture/${meta.slug}${query}`;
}

export async function copyLiveUrlToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below when Clipboard API is blocked inside embedded frames
    }
  }
  if (typeof document !== 'undefined') {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.left = '-9999px';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  }
  return false;
}
