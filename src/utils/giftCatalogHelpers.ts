import { isSafeImageUrl } from './tiktokHelpers.ts';

export interface NormalizedTikTokGift {
  id: number;
  name: string;
  diamond_count: number;
  imageUrl: string | null;
  describe?: string;
}

export type GiftCatalogSortOrder = 'asc' | 'desc';

export interface GiftCatalogErrorInfo {
  code: string;
  title: string;
  detail: string;
  httpStatus?: number;
}

export interface GiftCatalogApiResponse {
  ok: boolean;
  gifts: NormalizedTikTokGift[];
  count: number;
  cached: boolean;
  fetchedAt: number | null;
  username: string | null;
  roomId: string | null;
  error: GiftCatalogErrorInfo | null;
}

const ALLOWED_TIKTOK_CDN_SUFFIXES = [
  'tiktokcdn.com',
  'tiktokcdn-us.com',
  'tiktokcdn-eu.com',
  'tiktokcdn-in.com',
  'tiktokcdn-ap.com',
  'tiktokv.com',
  'tiktokv.us',
  'byteoversea.com',
  'ibytedtos.com',
  'muscdn.com',
  'ttwstatic.com',
  'tiktok.com',
];

const IPV4_PATTERN = /^\d{1,3}(?:\.\d{1,3}){3}$/;

export function isAllowedTikTokImageHost(
  rawUrl: string,
): { ok: true; url: URL } | { ok: false; error: string } {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed || trimmed.length > 2048) {
    return { ok: false, error: 'Parâmetro de URL da imagem ausente ou inválido.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'URL da imagem malformada.' };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'Apenas URLs HTTPS de ícones oficiais são permitidas.' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: 'URLs com credenciais embutidas não são permitidas.' };
  }

  if (parsed.port && parsed.port !== '443') {
    return { ok: false, error: 'Porta não permitida para o proxy de imagens.' };
  }

  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.includes(':') ||
    IPV4_PATTERN.test(hostname)
  ) {
    return { ok: false, error: 'Host não autorizado para carregamento de imagens.' };
  }

  const allowed = ALLOWED_TIKTOK_CDN_SUFFIXES.some(
    (suffix) => hostname === suffix || hostname.endsWith(`.${suffix}`),
  );
  if (!allowed) {
    return {
      ok: false,
      error: 'Domínio não pertence à lista oficial de CDNs do TikTok.',
    };
  }

  return { ok: true, url: parsed };
}

export function extractRawGiftList(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (!raw || typeof raw !== 'object') return [];

  const obj = raw as Record<string, unknown>;
  if (Array.isArray(obj.gifts)) return obj.gifts;
  if (Array.isArray(obj.availableGifts)) return obj.availableGifts;

  if (obj.data && typeof obj.data === 'object') {
    const dataObj = obj.data as Record<string, unknown>;
    if (Array.isArray(dataObj.gifts)) return dataObj.gifts;
    if (Array.isArray(dataObj.availableGifts)) return dataObj.availableGifts;
  }

  return [];
}

function readFirstUrlFromImageObj(val: unknown): string | null {
  if (typeof val === 'string') return isSafeImageUrl(val);
  if (!val || typeof val !== 'object') return null;

  const img = val as Record<string, unknown>;
  const lists = [img.url_list, img.urlList, img.url];
  for (const list of lists) {
    if (Array.isArray(list)) {
      for (const candidate of list) {
        if (typeof candidate === 'string') {
          const safe = isSafeImageUrl(candidate);
          if (safe) return safe;
        }
      }
    } else if (typeof list === 'string') {
      const safe = isSafeImageUrl(list);
      if (safe) return safe;
    }
  }
  return null;
}

export function extractGiftImageUrl(rawGift: Record<string, unknown>): string | null {
  const candidates = [
    rawGift.image,
    rawGift.icon,
    rawGift.giftPictureUrl,
    rawGift.imageUrl,
    rawGift.giftImageUrl,
  ];
  for (const candidate of candidates) {
    const resolved = readFirstUrlFromImageObj(candidate);
    if (resolved) return resolved;
  }
  return null;
}

export function normalizeAvailableGiftsResponse(raw: unknown): NormalizedTikTokGift[] {
  const list = extractRawGiftList(raw);
  const byId = new Map<number, NormalizedTikTokGift>();

  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const g = item as Record<string, unknown>;
    const numericId = Number(g.id ?? g.gift_id ?? g.giftId);
    if (!Number.isFinite(numericId) || numericId <= 0) continue;

    const rawName =
      typeof g.name === 'string' && g.name.trim()
        ? g.name.trim()
        : `Presente #${Math.trunc(numericId)}`;

    const rawDiamonds = Number(g.diamond_count ?? g.diamondCount ?? g.coins ?? 0);
    const diamondCount =
      Number.isFinite(rawDiamonds) && rawDiamonds >= 0 ? Math.trunc(rawDiamonds) : 0;

    const imageUrl = extractGiftImageUrl(g);
    const describe =
      typeof g.describe === 'string' && g.describe.trim() ? g.describe.trim() : undefined;

    const normalized: NormalizedTikTokGift = {
      id: Math.trunc(numericId),
      name: rawName,
      diamond_count: diamondCount,
      imageUrl,
      ...(describe ? { describe } : {}),
    };

    const existing = byId.get(normalized.id);
    if (!existing || (!existing.imageUrl && normalized.imageUrl)) {
      byId.set(normalized.id, normalized);
    }
  }

  return Array.from(byId.values()).sort((a, b) => {
    if (a.diamond_count !== b.diamond_count) return a.diamond_count - b.diamond_count;
    const byName = a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' });
    if (byName !== 0) return byName;
    return a.id - b.id;
  });
}

function foldSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function filterAndSortGiftCatalog(
  gifts: NormalizedTikTokGift[],
  query: string,
  sortOrder: GiftCatalogSortOrder = 'asc',
): NormalizedTikTokGift[] {
  const foldedQuery = foldSearchText(query);

  const filtered = foldedQuery
    ? gifts.filter((gift) => {
        const nameMatch = foldSearchText(gift.name).includes(foldedQuery);
        const describeMatch = gift.describe
          ? foldSearchText(gift.describe).includes(foldedQuery)
          : false;
        const idMatch = String(gift.id).includes(foldedQuery);
        const valueMatch = String(gift.diamond_count) === foldedQuery;
        return nameMatch || describeMatch || idMatch || valueMatch;
      })
    : [...gifts];

  return filtered.sort((a, b) => {
    if (a.diamond_count !== b.diamond_count) {
      return sortOrder === 'asc'
        ? a.diamond_count - b.diamond_count
        : b.diamond_count - a.diamond_count;
    }
    const byName = a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' });
    if (byName !== 0) return byName;
    return a.id - b.id;
  });
}

export function buildGiftImageProxyUrl(
  imageUrl: string | null | undefined,
  opts?: { download?: boolean; name?: string },
): string | null {
  if (!imageUrl) return null;
  const safe = isSafeImageUrl(imageUrl);
  if (!safe) return null;
  const params = new URLSearchParams();
  params.set('url', safe);
  if (opts?.download) {
    params.set('download', '1');
  }
  if (opts?.name) {
    params.set('name', opts.name.slice(0, 80));
  }
  return `/api/gifts/image?${params.toString()}`;
}

export function extensionFromImageContentType(contentType: string | null | undefined): string {
  const normalized = (contentType ?? '').split(';')[0].trim().toLowerCase();
  if (normalized === 'image/png') return 'png';
  if (normalized === 'image/webp') return 'webp';
  if (normalized === 'image/jpeg' || normalized === 'image/jpg') return 'jpg';
  if (normalized === 'image/gif') return 'gif';
  if (normalized === 'image/avif') return 'avif';
  return 'png';
}

export function sanitizeGiftDownloadFilename(giftName: string, extension = 'png'): string {
  const cleanExt = extension.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'png';
  const slug = giftName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);

  return `presente-${slug || 'tiktok'}.${cleanExt}`;
}

export function classifyGiftFetchError(
  err: unknown,
  username?: string,
): { statusCode: number; error: GiftCatalogErrorInfo } {
  const errObj = (err && typeof err === 'object' ? err : {}) as Record<string, unknown>;
  const rawMessage =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : typeof errObj.message === 'string'
          ? errObj.message
          : 'Erro inesperado ao buscar presentes do TikTok.';
  const lower = rawMessage.toLowerCase();
  const responseObj =
    errObj.response && typeof errObj.response === 'object'
      ? (errObj.response as Record<string, unknown>)
      : null;
  const statusFromErr = Number(
    errObj.statusCode ?? errObj.status ?? responseObj?.statusCode ?? responseObj?.status ?? 0,
  );
  const handleLabel = username ? `@${username}` : 'esta conta';

  if (
    statusFromErr === 403 ||
    lower.includes('403') ||
    lower.includes('forbidden') ||
    lower.includes('access denied') ||
    lower.includes('blocked')
  ) {
    return {
      statusCode: 403,
      error: {
        code: 'FORBIDDEN_403',
        title: 'Acesso temporariamente bloqueado pelo TikTok (HTTP 403)',
        detail:
          'O TikTok recusou a consulta da lista de presentes neste momento. A conexão ativa da live permanece intacta; aguarde alguns segundos ou conecte uma transmissão ativa e tente atualizar novamente.',
        httpStatus: 403,
      },
    };
  }

  if (
    lower.includes('offline') ||
    lower.includes("isn't online") ||
    lower.includes('not live') ||
    lower.includes('missing roomid') ||
    lower.includes('room_id') ||
    lower.includes('room id') ||
    lower.includes('user not found') ||
    lower.includes('cannot find room') ||
    statusFromErr === 404
  ) {
    return {
      statusCode: 404,
      error: {
        code: 'ROOM_OFFLINE',
        title: `Live de ${handleLabel} offline ou sala não encontrada`,
        detail:
          'Para carregar o catálogo oficial de presentes do TikTok, é necessário que o perfil informado esteja ao vivo no momento ou conectado no painel.',
        httpStatus: 404,
      },
    };
  }

  if (
    statusFromErr === 429 ||
    lower.includes('429') ||
    lower.includes('rate limit') ||
    lower.includes('too many requests')
  ) {
    return {
      statusCode: 429,
      error: {
        code: 'RATE_LIMITED',
        title: 'Limite temporário de consultas atingido',
        detail:
          'O TikTok ou o serviço de assinatura atingiu o limite temporário de requisições. Aguarde alguns instantes e clique em "Atualizar lista".',
        httpStatus: 429,
      },
    };
  }

  if (
    lower.includes('enotfound') ||
    lower.includes('econnrefused') ||
    lower.includes('etimedout') ||
    lower.includes('econnreset') ||
    lower.includes('network') ||
    lower.includes('timeout') ||
    lower.includes('fetch failed') ||
    lower.includes('socket hang up')
  ) {
    return {
      statusCode: 503,
      error: {
        code: 'NETWORK_ERROR',
        title: 'Falha de rede ao consultar o TikTok',
        detail:
          'Não foi possível se comunicar com os servidores do TikTok agora. Verifique sua conexão e tente atualizar novamente.',
        httpStatus: 503,
      },
    };
  }

  return {
    statusCode: 502,
    error: {
      code: 'GIFT_FETCH_FAILED',
      title: 'Não foi possível carregar os presentes da live',
      detail: rawMessage,
      httpStatus: 502,
    },
  };
}

/**
 * Curated official TikTok LIVE gifts catalog (with authentic TikTok gift IDs, diamond values,
 * and official webcast CDN icons) so streamers can configure and pick Hero/Villain gifts
 * in the game at any time — even while offline before starting their TikTok Live broadcast.
 */
export const OFFICIAL_TIKTOK_GIFTS_FALLBACK: NormalizedTikTokGift[] = [
  // Tier 1 (1 coin)
  {
    id: 5655,
    name: 'Rose',
    diamond_count: 1,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/eba3a9bb85c33e017f3648eaf88d7189~tplv-obj.webp',
  },
  {
    id: 5269,
    name: 'TikTok',
    diamond_count: 1,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/802a21ae29f9fae5abe3693de9f874bd~tplv-obj.webp',
  },
  {
    id: 6064,
    name: 'GG',
    diamond_count: 1,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/3f02fa9594bd1495ff4e8aa5ae265eef~tplv-obj.webp',
  },
  {
    id: 7934,
    name: 'Heart Me',
    diamond_count: 1,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/d56945782445b0b8c8658ed44f894c7b~tplv-obj.webp',
  },
  {
    id: 5827,
    name: 'Ice Cream Cone',
    diamond_count: 1,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/968820bc85e274713c795a6aef3f7c67~tplv-obj.png',
  },
  // Tier 2 (5 coins)
  {
    id: 5487,
    name: 'Finger Heart',
    diamond_count: 5,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/a4c4dc437fd3a6632aba149769491f49.png~tplv-obj.webp',
  },
  {
    id: 37,
    name: 'Panda',
    diamond_count: 5,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/77259f70262b6632b9926a4a7ed12391~tplv-obj.png',
  },
  {
    id: 835936,
    name: 'Coconut Drink',
    diamond_count: 5,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/alisg/webcast-sg/resource/ce27ad017f987240dc447e65ae866f4f.png~tplv-obj.webp',
  },
  {
    id: 5650,
    name: 'Mic',
    diamond_count: 5,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/8d4381b7d2272ffc14227c3705832e24~tplv-obj.png',
  },
  // Tier 3 (10 coins)
  {
    id: 6560,
    name: 'Tiny Diny',
    diamond_count: 10,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/3851a489dea62b3a9fe99f61de5470ae~tplv-obj.webp',
  },
  {
    id: 5657,
    name: 'Lollipop',
    diamond_count: 10,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/7d055532898d2060101306de62b89882~tplv-obj.png',
  },
  {
    id: 8913,
    name: 'Rosa',
    diamond_count: 10,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/eb77ead5c3abb6da6034d3cf6cfeb438~tplv-obj.webp',
  },
  {
    id: 6052,
    name: 'Gamepad',
    diamond_count: 10,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/8ebe28a907bb6237fa3b11a97deffe96~tplv-obj.png',
  },
  // Tier 4 (20 coins)
  {
    id: 5658,
    name: 'Perfume',
    diamond_count: 20,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/alisg/webcast-sg/resource/f1b0b043890f33ba610f2b30fffad49f.png~tplv-obj.webp',
  },
  {
    id: 5901,
    name: 'Singing Mic',
    diamond_count: 20,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/8d4381b7d2272ffc14227c3705832e24~tplv-obj.png',
  },
  {
    id: 5902,
    name: 'Birthday Cake',
    diamond_count: 20,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/968820bc85e274713c795a6aef3f7c67~tplv-obj.png',
  },
  {
    id: 5903,
    name: 'Tea',
    diamond_count: 20,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/alisg/webcast-sg/resource/ce27ad017f987240dc447e65ae866f4f.png~tplv-obj.webp',
  },
  // Tier 5 (30 coins)
  {
    id: 14488,
    name: 'Capybara',
    diamond_count: 30,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/alisg/webcast-sg/resource/6703facdac34caefbd0617a6321afe9b.png~tplv-obj.webp',
  },
  {
    id: 5660,
    name: 'Bouquet',
    diamond_count: 30,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/alisg/webcast-sg/resource/f1b0b043890f33ba610f2b30fffad49f.png~tplv-obj.webp',
  },
  {
    id: 5879,
    name: 'Doughnut',
    diamond_count: 30,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/4e7ad6bdf0a1d860c538f38026d4e812~tplv-obj.webp',
  },
  {
    id: 6070,
    name: 'Mirror',
    diamond_count: 30,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/840b3d6e362053e4eb83af0ca7228762~tplv-obj.png',
  },
  // Tier 6 (99 coins)
  {
    id: 6104,
    name: 'Cap',
    diamond_count: 99,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/6c2ab2da19249ea570a2ece5e3377f04~tplv-obj.webp',
  },
  {
    id: 6097,
    name: 'Little Crown',
    diamond_count: 99,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/cf3db11b94a975417043b53401d0afe1~tplv-obj.png',
  },
  {
    id: 6427,
    name: 'Hat and Mustache',
    diamond_count: 99,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/2f1e4f3f5c728ffbfa35705b480fdc92~tplv-obj.webp',
  },
  {
    id: 5659,
    name: 'Paper Crane',
    diamond_count: 99,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/0f158a08f7886189cdabf496e8a07c21~tplv-obj.png',
  },
  // Tier 6 (100 coins)
  {
    id: 5662,
    name: 'Confetti',
    diamond_count: 100,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/6c2ab2da19249ea570a2ece5e3377f04~tplv-obj.webp',
  },
  {
    id: 5762,
    name: 'Hand Hearts',
    diamond_count: 100,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/2f1e4f3f5c728ffbfa35705b480fdc92~tplv-obj.webp',
  },
  {
    id: 6267,
    name: 'Game Controller',
    diamond_count: 100,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/cf3db11b94a975417043b53401d0afe1~tplv-obj.png',
  },
  {
    id: 6646,
    name: 'Super GG',
    diamond_count: 100,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/0f158a08f7886189cdabf496e8a07c21~tplv-obj.png',
  },
  // Tier 7 (199 coins — kept for legacy compatibility)
  {
    id: 5794,
    name: 'Coconut',
    diamond_count: 199,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/eb0923dbab5251f4c2e0496b11b55c4f~tplv-obj.webp',
  },
  {
    id: 5586,
    name: 'Hearts',
    diamond_count: 199,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/934b5a10dee8376df5870a61d2ea5cb6.png~tplv-obj.png',
  },
  {
    id: 11177,
    name: 'Coffee Magic',
    diamond_count: 199,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/resource/0cb623f44c34f77fe14c2e11bfe4ee62.png~tplv-obj.webp',
  },
  {
    id: 5880,
    name: 'Lock and Key',
    diamond_count: 199,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/2c9cec686b98281f7319b1a02ba2864a~tplv-obj.png',
  },
  // Tier 7 (200 coins)
  {
    id: 6042,
    name: 'Gold Medal',
    diamond_count: 200,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/eb0923dbab5251f4c2e0496b11b55c4f~tplv-obj.webp',
  },
  {
    id: 6425,
    name: 'Bowknot',
    diamond_count: 200,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/resource/0cb623f44c34f77fe14c2e11bfe4ee62.png~tplv-obj.webp',
  },
  {
    id: 6812,
    name: 'Pinch Cheek',
    diamond_count: 200,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/934b5a10dee8376df5870a61d2ea5cb6.png~tplv-obj.png',
  },
  {
    id: 7215,
    name: 'Stargazing',
    diamond_count: 200,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/2c9cec686b98281f7319b1a02ba2864a~tplv-obj.png',
  },
  // Tier 8 (500 coins — Fúria na Granja ±10.000 ovos, official TikTok IDs & CDN icons)
  {
    id: 7168,
    name: 'Money Gun',
    diamond_count: 500,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/e0589e95a2b41970f0f30f6202f5fce6~tplv-obj.webp',
  },
  {
    id: 9948,
    name: "You're Amazing",
    diamond_count: 500,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/resource/b48c69f4df49c28391bcc069bbc31b41.png~tplv-obj.webp',
  },
  {
    id: 7122,
    name: 'Gem Gun',
    diamond_count: 500,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/dd06007ade737f1001977590b11d3f61~tplv-obj.webp',
  },
  {
    id: 10667,
    name: 'VR Goggles',
    diamond_count: 500,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/resource/18c51791197b413bbd1b4f1b983bda36.png~tplv-obj.webp',
  },
  {
    id: 11583,
    name: 'DJ Glasses',
    diamond_count: 500,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/resource/d4aad726e2759e54a924fbcd628ea143.png~tplv-obj.webp',
  },
  {
    id: 13072,
    name: 'Dragon Crown',
    diamond_count: 500,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/resource/1d3f3738f57d6a45dd6df904bedd59ae.png~tplv-obj.webp',
  },
  // High-tier extras
  {
    id: 11046,
    name: 'Galaxy',
    diamond_count: 1000,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/resource/79a02148079526539f7599150da9fd28.png~tplv-obj.webp',
  },
  {
    id: 6369,
    name: 'Lion',
    diamond_count: 29999,
    imageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/4fb89af2082a290b37d704e20f4fe729~tplv-obj.webp',
  },
];

export function filterGiftCatalogByExactCoins(
  gifts: NormalizedTikTokGift[],
  exactDiamondCount: number | null | undefined,
): NormalizedTikTokGift[] {
  if (
    typeof exactDiamondCount !== 'number' ||
    !Number.isFinite(exactDiamondCount) ||
    exactDiamondCount <= 0
  ) {
    return gifts;
  }
  const targetCoins = Math.round(exactDiamondCount);
  return gifts.filter((g) => Math.round(g.diamond_count) === targetCoins);
}

export function mergeGiftCatalogWithOfficialFallback(
  liveGifts: NormalizedTikTokGift[] | null | undefined,
): NormalizedTikTokGift[] {
  const byId = new Map<number, NormalizedTikTokGift>();
  for (const fallbackGift of OFFICIAL_TIKTOK_GIFTS_FALLBACK) {
    byId.set(fallbackGift.id, fallbackGift);
  }
  if (Array.isArray(liveGifts)) {
    for (const gift of liveGifts) {
      if (gift && Number.isFinite(gift.id) && gift.id > 0) {
        byId.set(gift.id, gift);
      }
    }
  }
  return Array.from(byId.values()).sort((a, b) => {
    if (a.diamond_count !== b.diamond_count) return a.diamond_count - b.diamond_count;
    const byName = a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' });
    if (byName !== 0) return byName;
    return a.id - b.id;
  });
}
