import type {
  CoinRankingEntry,
  ConnectorDiagnosticError,
  EventFilterType,
  LikeRankingEntry,
  LiveEventItem,
  LiveEventUser,
  SessionStats,
  TopGifter,
} from '../types/tiktok.ts';

export const DEFAULT_TIKTOK_USERNAME = 'aladdin_ofc';
export const MAX_STORED_EVENTS = 500;
export const MAX_RANKING_ENTRIES = 50;

export type SanitizeUsernameResult =
  | { ok: true; username: string }
  | { ok: false; error: string };

/**
 * Validates and normalizes a TikTok @uniqueId.
 * Rejects full URLs, paths, or invalid characters so untrusted input never reaches outbound requests.
 */
export function sanitizeUsername(raw: string): SanitizeUsernameResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'Informe um nome de usuário do TikTok (ex: aladdin_ofc).' };
  }

  if (/^https?:\/\//i.test(trimmed) || trimmed.includes('/') || trimmed.includes('?')) {
    return {
      ok: false,
      error: 'Digite apenas o @usuário (sem link completo), por exemplo: aladdin_ofc.',
    };
  }

  const withoutAt = trimmed.replace(/^@+/, '');

  if (withoutAt.length < 2 || withoutAt.length > 24) {
    return {
      ok: false,
      error: 'O usuário do TikTok deve ter entre 2 e 24 caracteres.',
    };
  }

  if (!/^[a-zA-Z0-9._]+$/.test(withoutAt)) {
    return {
      ok: false,
      error: 'Use apenas letras, números, ponto (.) ou sublinhado (_) no nome de usuário.',
    };
  }

  return { ok: true, username: withoutAt };
}

/**
 * Allows only safe HTTPS image URLs from external payloads (blocks javascript:, data:, http:).
 */
export function isSafeImageUrl(url?: string | null): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function createInitialStats(): SessionStats {
  return {
    viewerCount: 0,
    chatCount: 0,
    likeCount: 0,
    totalLikeCount: 0,
    giftCount: 0,
    diamondCount: 0,
    memberCount: 0,
    followCount: 0,
    shareCount: 0,
    totalEvents: 0,
  };
}

/**
 * Idempotently prepends a new event to a bounded list (newest first) without duplicating IDs.
 */
export function prependBoundedEvent(
  existing: LiveEventItem[],
  incoming: LiveEventItem,
  limit = MAX_STORED_EVENTS,
): LiveEventItem[] {
  if (existing.some((item) => item.id === incoming.id)) {
    return existing;
  }
  const next = [incoming, ...existing];
  return next.length > limit ? next.slice(0, limit) : next;
}

/**
 * Filters live events by category and free-text query across user handles, nicknames, messages, and gift names.
 */
export function filterLiveEvents(
  events: LiveEventItem[],
  filter: EventFilterType,
  query: string,
): LiveEventItem[] {
  const normalizedQuery = query.trim().toLowerCase();

  return events.filter((event) => {
    if (filter !== 'all' && event.type !== filter) {
      return false;
    }
    if (!normalizedQuery) {
      return true;
    }

    const haystack = [
      event.eventName,
      event.message,
      event.user?.uniqueId ?? '',
      event.user?.nickname ?? '',
      event.meta?.giftName ?? '',
    ]
      .join(' ')
      .toLowerCase();

    return haystack.includes(normalizedQuery);
  });
}

/**
 * Maps raw tiktok-live-connector exceptions into clear Portuguese diagnostics.
 */
export function classifyConnectorError(
  err: unknown,
  username?: string,
): ConnectorDiagnosticError {
  const rawMessage =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : err && typeof err === 'object' && 'info' in err
          ? String((err as { info?: unknown }).info ?? 'Erro desconhecido')
          : 'Erro desconhecido ao conectar.';

  const errName = err instanceof Error ? err.name : '';
  const combined = `${errName} ${rawMessage}`.toLowerCase();
  const handle = username ? `@${username}` : 'este usuário';

  if (
    combined.includes('offline') ||
    combined.includes('userofflineerror') ||
    combined.includes('not live') ||
    combined.includes('live has ended') ||
    combined.includes('room id') && combined.includes('not found') ||
    combined.includes('could not extract room id') ||
    combined.includes('isn\'t online') ||
    combined.includes('is not online')
  ) {
    return {
      code: 'USER_OFFLINE',
      title: `${handle} não está ao vivo no momento`,
      detail:
        'Nenhuma transmissão ativa foi encontrada para este perfil agora. Tente novamente quando a live começar ou informe outro usuário ao vivo.',
      rawMessage,
    };
  }

  if (
    combined.includes('rate limit') ||
    combined.includes('429') ||
    combined.includes('too many requests') ||
    combined.includes('business plan') ||
    combined.includes('signapierror') ||
    combined.includes('euler')
  ) {
    const isRateLimit =
      combined.includes('429') || combined.includes('rate limit') || combined.includes('too many');
    const isBusinessPlan = combined.includes('business plan');
    return {
      code: isRateLimit ? 'SIGN_RATE_LIMIT' : 'SIGN_ERROR',
      title: isRateLimit
        ? 'Muitas tentativas de conexão no momento'
        : isBusinessPlan
          ? 'Recurso indisponível nesta conexão'
          : 'Não foi possível conectar à transmissão agora',
      detail: isRateLimit
        ? 'O limite temporário de consultas foi atingido. Aguarde alguns instantes e tente novamente.'
        : isBusinessPlan
          ? 'Tente conectar novamente no modo padrão da transmissão.'
          : 'Verifique se o usuário está ao vivo no TikTok e tente novamente em alguns instantes.',
      rawMessage,
    };
  }

  if (combined.includes('invalid') && (combined.includes('uniqueid') || combined.includes('username'))) {
    return {
      code: 'INVALID_USERNAME',
      title: 'Nome de usuário inválido',
      detail: 'Verifique se o @usuário foi digitado corretamente (sem espaços ou caracteres inválidos).',
      rawMessage,
    };
  }

  if (
    combined.includes('enotfound') ||
    combined.includes('etimedout') ||
    combined.includes('econnrefused') ||
    combined.includes('timeout') ||
    combined.includes('fetch failed') ||
    combined.includes('network')
  ) {
    return {
      code: 'NETWORK_ERROR',
      title: 'Falha de conexão com o TikTok',
      detail:
        'A conexão demorou mais que o esperado. Tente novamente em alguns segundos.',
      rawMessage,
    };
  }

  return {
    code: 'UNKNOWN',
    title: `Não foi possível conectar à live de ${handle}`,
    detail:
      'Verifique se a conta está transmitindo ao vivo no momento e tente novamente em instantes.',
    rawMessage,
  };
}

export function formatNumberPtBr(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return new Intl.NumberFormat('pt-BR').format(value);
}

/**
 * Formats podium scores compactly so high counts fit cleanly inside narrow 9:16 pedestals.
 */
export function formatCompactScore(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '0';
  const safe = Math.max(0, Math.floor(value));
  if (safe < 10_000) return formatNumberPtBr(safe);
  if (safe < 1_000_000) {
    const k = safe / 1_000;
    const formatted = k >= 100 ? Math.floor(k).toString() : k.toFixed(1).replace(/\.0$/, '').replace('.', ',');
    return `${formatted}k`;
  }
  const m = safe / 1_000_000;
  const formatted = m >= 100 ? Math.floor(m).toString() : m.toFixed(1).replace(/\.0$/, '').replace('.', ',');
  return `${formatted}M`;
}

export function formatTimePtBr(timestamp: number): string {
  return new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date(timestamp));
}

export function formatDateTimePtBr(timestampSecondsOrMs: number | null | undefined): string {
  if (!timestampSecondsOrMs) return '—';
  const ms = timestampSecondsOrMs < 1e12 ? timestampSecondsOrMs * 1000 : timestampSecondsOrMs;
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'medium',
  }).format(new Date(ms));
}

/**
 * Safely serializes arbitrary objects (including BigInt values from protobufs) to JSON.
 */
export function safeJsonStringify(value: unknown, space = 2): string {
  try {
    return JSON.stringify(
      value,
      (_key, val) => (typeof val === 'bigint' ? val.toString() : val),
      space,
    );
  } catch {
    return '{}';
  }
}

/**
 * Strips BigInt/non-serializable values from protobuf objects before sending over JSON/WS.
 */
export function toSerializableJson(value: unknown): unknown {
  try {
    return JSON.parse(safeJsonStringify(value, 0));
  } catch {
    return null;
  }
}

export function normalizeUserKey(uniqueId: string | undefined, userId?: string): string {
  const cleanHandle = (uniqueId ?? '').trim().toLowerCase();
  if (cleanHandle) return cleanHandle;
  const cleanId = (userId ?? '').trim();
  return cleanId ? `id:${cleanId}` : 'anon';
}

/**
 * Updates and sorts the live likes leaderboard (descending by likeCount).
 */
export function updateLikeRanking(
  current: LikeRankingEntry[],
  user: LiveEventUser | undefined,
  deltaLikes: number,
  timestamp: number,
  limit = MAX_RANKING_ENTRIES,
): LikeRankingEntry[] {
  if (!user || !Number.isFinite(deltaLikes) || deltaLikes <= 0) return current;
  const userKey = normalizeUserKey(user.uniqueId, user.userId);
  const next = current.map((entry) => ({ ...entry }));
  const existing = next.find((entry) => entry.userKey === userKey);

  if (existing) {
    existing.likeCount += deltaLikes;
    existing.eventsCount += 1;
    existing.lastUpdatedAt = timestamp;
    if (user.nickname) existing.nickname = user.nickname;
    if (user.uniqueId) existing.uniqueId = user.uniqueId;
    if (user.avatarUrl) existing.avatarUrl = user.avatarUrl;
  } else {
    next.push({
      rank: next.length + 1,
      userKey,
      uniqueId: user.uniqueId || user.nickname,
      nickname: user.nickname || user.uniqueId,
      avatarUrl: user.avatarUrl ?? null,
      likeCount: deltaLikes,
      eventsCount: 1,
      lastUpdatedAt: timestamp,
    });
  }

  next.sort((a, b) => {
    if (b.likeCount !== a.likeCount) return b.likeCount - a.likeCount;
    return b.lastUpdatedAt - a.lastUpdatedAt;
  });

  return next.slice(0, limit).map((entry, idx) => ({
    ...entry,
    rank: idx + 1,
  }));
}

/**
 * Updates and sorts the live coins leaderboard when a gift arrives.
 */
export function updateCoinRankingFromGift(
  current: CoinRankingEntry[],
  user: LiveEventUser | undefined,
  deltaCoins: number,
  deltaGifts: number,
  timestamp: number,
  limit = MAX_RANKING_ENTRIES,
): CoinRankingEntry[] {
  const safeDeltaCoins = Number.isFinite(deltaCoins) ? Math.max(0, deltaCoins) : 0;
  const safeDeltaGifts = Number.isFinite(deltaGifts) ? Math.max(0, deltaGifts) : 0;
  // Gift ranking is strictly by diamond/coin VALUE — ignore 0-value payloads so quantity never inflates rank
  if (!user || safeDeltaCoins <= 0) return current;
  const userKey = normalizeUserKey(user.uniqueId, user.userId);
  const next = current.map((entry) => ({ ...entry }));
  const existing = next.find((entry) => entry.userKey === userKey);

  if (existing) {
    existing.sessionCoins += safeDeltaCoins;
    existing.giftCount += safeDeltaGifts;
    existing.coins = Math.max(existing.officialCoins, existing.sessionCoins);
    existing.lastUpdatedAt = timestamp;
    if (user.nickname) existing.nickname = user.nickname;
    if (user.uniqueId) existing.uniqueId = user.uniqueId;
    if (user.avatarUrl) existing.avatarUrl = user.avatarUrl;
  } else {
    next.push({
      rank: next.length + 1,
      userKey,
      uniqueId: user.uniqueId || user.nickname,
      nickname: user.nickname || user.uniqueId,
      avatarUrl: user.avatarUrl ?? null,
      coins: safeDeltaCoins,
      officialCoins: 0,
      sessionCoins: safeDeltaCoins,
      giftCount: safeDeltaGifts,
      lastUpdatedAt: timestamp,
    });
  }

  // Strictly rank by total diamond/coin VALUE (descending), never by gift quantity
  next.sort((a, b) => {
    if (b.coins !== a.coins) return b.coins - a.coins;
    return b.lastUpdatedAt - a.lastUpdatedAt;
  });

  return next.slice(0, limit).map((entry, idx) => ({
    ...entry,
    rank: idx + 1,
  }));
}

/**
 * Merges TikTok's official roomUser top-gifters coins into the live coins leaderboard.
 */
export function mergeOfficialCoinRanking(
  current: CoinRankingEntry[],
  topGifters: TopGifter[],
  timestamp: number,
  limit = MAX_RANKING_ENTRIES,
): CoinRankingEntry[] {
  if (!topGifters.length) return current;
  const next = current.map((entry) => ({ ...entry }));

  for (const gifter of topGifters) {
    if (gifter.coinCount <= 0) continue;
    const userKey = normalizeUserKey(gifter.uniqueId);
    const existing = next.find((entry) => entry.userKey === userKey);

    if (existing) {
      existing.officialCoins = Math.max(existing.officialCoins, gifter.coinCount);
      existing.coins = Math.max(existing.officialCoins, existing.sessionCoins);
      existing.lastUpdatedAt = timestamp;
      if (gifter.nickname) existing.nickname = gifter.nickname;
      if (gifter.uniqueId) existing.uniqueId = gifter.uniqueId;
      if (gifter.avatarUrl) existing.avatarUrl = gifter.avatarUrl;
    } else {
      next.push({
        rank: next.length + 1,
        userKey,
        uniqueId: gifter.uniqueId,
        nickname: gifter.nickname || gifter.uniqueId,
        avatarUrl: gifter.avatarUrl ?? null,
        coins: gifter.coinCount,
        officialCoins: gifter.coinCount,
        sessionCoins: 0,
        giftCount: 0,
        lastUpdatedAt: timestamp,
      });
    }
  }

  next.sort((a, b) => {
    if (b.coins !== a.coins) return b.coins - a.coins;
    if (b.giftCount !== a.giftCount) return b.giftCount - a.giftCount;
    return b.lastUpdatedAt - a.lastUpdatedAt;
  });

  return next.slice(0, limit).map((entry, idx) => ({
    ...entry,
    rank: idx + 1,
  }));
}
