import { DEFAULT_TIKTOK_USERNAME, sanitizeUsername } from './tiktokHelpers.ts';

export type TikTokLiveCaptureGameId = 'battle-tiktok' | 'community-tower' | 'tower';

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
}

/**
 * Parses URL pathname and query string to detect if the current browser window
 * is a TikTok Live Capture Browser Source URL (/live-capture, /live-capture/:slug, or ?liveCapture=1).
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
  const queryCaptureFlag =
    params.get('liveCapture') === '1' ||
    params.get('capture') === '1' ||
    params.get('tiktokLive') === '1';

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
      };
    }

    // If first segment is a username: /live-capture/@streamer or /live-capture/streamer/battle-tiktok
    const userFromFirst = normalizeCaptureUsername(firstSeg);
    const gameFromSecond = normalizeCaptureGameId(secondSeg);
    return {
      isCaptureRoute: true,
      mode: gameFromSecond || queryGame ? 'direct' : 'dynamic',
      explicitGameId: gameFromSecond ?? queryGame,
      channelUsername: queryUser || userFromFirst,
    };
  }

  if (queryCaptureFlag) {
    return {
      isCaptureRoute: true,
      mode: queryGame ? 'direct' : 'dynamic',
      explicitGameId: queryGame,
      channelUsername: queryUser,
    };
  }

  return {
    isCaptureRoute: false,
    mode: 'dynamic',
    explicitGameId: null,
    channelUsername: '',
  };
}

export function buildTikTokLiveCaptureUrl(params: {
  origin: string;
  mode: TikTokLiveCaptureSourceMode;
  gameId?: TikTokLiveCaptureGameId;
  tiktokUsername?: string | null;
}): string {
  const safeOrigin = (params.origin || 'https://leveluplive.com.br').replace(/\/+$/, '');
  const cleanUser = normalizeCaptureUsername(params.tiktokUsername);

  if (params.mode === 'dynamic') {
    const path = cleanUser
      ? `/live-capture/stream/${encodeURIComponent(cleanUser)}`
      : '/live-capture/stream';
    return `${safeOrigin}${path}`;
  }

  const meta = getCaptureGameMeta(params.gameId ?? 'battle-tiktok');
  const query = cleanUser ? `?user=${encodeURIComponent(cleanUser)}` : '';
  return `${safeOrigin}/live-capture/${meta.slug}${query}`;
}
