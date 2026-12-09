import type {
  CoinRankingEntry,
  ConnectorDiagnosticError,
  EventFilterType,
  HighestLoveComboRecord,
  LikeRankingEntry,
  LiveEventItem,
  LiveEventUser,
  RankMovementDirection,
  RoomMetadata,
  SessionSnapshot,
  SessionStats,
  ShareRankingEntry,
  TopGifter,
} from '../types/tiktok.ts';

export const DEFAULT_TIKTOK_USERNAME = 'aladdin_ofc';
export const MAX_STORED_EVENTS = 500;
export const MAX_RANKING_ENTRIES = 50;
export const MAX_LIKE_RANKING_ENTRIES = 250;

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
    combined.includes('user_not_found') ||
    combined.includes('19881007') ||
    combined.includes('user not found')
  ) {
    return {
      code: 'USER_OFFLINE',
      title: `Perfil ${handle} não encontrado no TikTok`,
      detail:
        'Verifique se o @usuário foi digitado exatamente como aparece no TikTok (sem espaços ou caracteres extras) e tente novamente.',
      rawMessage,
    };
  }

  if (
    combined.includes('offline') ||
    combined.includes('userofflineerror') ||
    combined.includes('not live') ||
    combined.includes('live has ended') ||
    (combined.includes('room id') && combined.includes('not found')) ||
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
  const cleanHandle = (uniqueId ?? '').trim().replace(/^@+/, '').toLowerCase();
  if (cleanHandle && cleanHandle !== 'anon') return cleanHandle;
  const cleanId = (userId ?? '').trim();
  return cleanId && cleanId !== '0' ? `id:${cleanId}` : 'anon';
}

/**
 * Updates and sorts the live likes leaderboard (descending by likeCount).
 */
/**
 * Computes the calendar day key (YYYY-MM-DD) in the target timezone (defaults to America/Sao_Paulo).
 * Used to reset daily rankings strictly once per day at midnight turnover while preserving rankings
 * across multiple live sessions, page reloads, or reconnections on the same day.
 */
export function getCurrentDailyDateKey(
  nowMs = Date.now(),
  timeZone = 'America/Sao_Paulo',
): string {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const parts = formatter.formatToParts(new Date(nowMs));
    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    if (year && month && day) {
      return `${year}-${month}-${day}`;
    }
  } catch {
    // Fallback to local calendar date if Intl timeZone is unavailable
  }
  const d = new Date(nowMs);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function shouldResetDailyRankings(
  storedDateKey: string | null | undefined,
  nowMs = Date.now(),
  timeZone = 'America/Sao_Paulo',
): boolean {
  if (!storedDateKey || typeof storedDateKey !== 'string') return false;
  const currentKey = getCurrentDailyDateKey(nowMs, timeZone);
  return storedDateKey.trim() !== currentKey;
}

export function resolveRankMovementDirection(
  prevRank: number | null | undefined,
  newRank: number,
  prevDirection?: RankMovementDirection,
): RankMovementDirection {
  if (prevRank === null || prevRank === undefined) {
    return 'new';
  }
  if (newRank < prevRank) return 'up';
  if (newRank > prevRank) return 'down';
  return prevDirection && prevDirection !== 'new' ? prevDirection : 'same';
}

/**
 * Evaluates and updates the Highest Love/Gift Combo record ("Maior Combo de Amor").
 * Updates automatically when a viewer's combo exceeds the current record (or ties with higher diamond value
 * or extends the current record holder's own combo).
 */
export function sanitizeHighestLoveComboRecord(
  raw: unknown,
): HighestLoveComboRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate =
    'record' in (raw as Record<string, unknown>) &&
    typeof (raw as { record?: unknown }).record === 'object'
      ? ((raw as { record?: unknown }).record as Record<string, unknown> | null)
      : (raw as Record<string, unknown>);
  if (!candidate || typeof candidate !== 'object') return null;

  const comboCount = Number(candidate.comboCount);
  if (!Number.isFinite(comboCount) || comboCount <= 0) return null;

  const uniqueId =
    typeof candidate.uniqueId === 'string' && candidate.uniqueId.trim()
      ? candidate.uniqueId.trim()
      : 'espectador';
  const nickname =
    typeof candidate.nickname === 'string' && candidate.nickname.trim()
      ? candidate.nickname.trim()
      : uniqueId;
  const userKey =
    typeof candidate.userKey === 'string' && candidate.userKey.trim()
      ? candidate.userKey.trim()
      : normalizeUserKey(uniqueId, undefined);
  const giftName =
    typeof candidate.giftName === 'string' && candidate.giftName.trim()
      ? candidate.giftName.trim()
      : 'Combo de Amor';
  const diamondCount = Number.isFinite(Number(candidate.diamondCount))
    ? Math.max(0, Math.floor(Number(candidate.diamondCount)))
    : Number.isFinite(Number(candidate.coinValue))
      ? Math.max(0, Math.floor(Number(candidate.coinValue)))
      : 0;
  const updatedAt = Number.isFinite(Number(candidate.updatedAt))
    ? Number(candidate.updatedAt)
    : Date.now();

  return {
    userKey,
    uniqueId,
    nickname,
    avatarUrl: typeof candidate.avatarUrl === 'string' ? candidate.avatarUrl : null,
    giftName,
    giftImageUrl: typeof candidate.giftImageUrl === 'string' ? candidate.giftImageUrl : null,
    comboCount: Math.max(1, Math.floor(comboCount)),
    diamondCount,
    updatedAt,
  };
}

export function evaluateHighestLoveComboRecord(
  rawCurrent: HighestLoveComboRecord | null | undefined,
  candidate: {
    user?: LiveEventUser;
    giftName?: string;
    giftImageUrl?: string | null;
    comboCount: number;
    diamondCount?: number;
    timestamp?: number;
  },
): { record: HighestLoveComboRecord | null; broken: boolean } {
  const current = sanitizeHighestLoveComboRecord(rawCurrent);
  const safeCombo = Number.isFinite(candidate.comboCount)
    ? Math.max(0, Math.floor(candidate.comboCount))
    : 0;
  if (!candidate.user || safeCombo <= 0) {
    return { record: current ?? null, broken: false };
  }

  const userKey = normalizeUserKey(candidate.user.uniqueId, candidate.user.userId);
  const safeDiamonds = Number.isFinite(candidate.diamondCount)
    ? Math.max(0, Math.floor(Number(candidate.diamondCount)))
    : 0;
  const now = candidate.timestamp ?? Date.now();
  const giftName = (candidate.giftName || 'Combo de Amor').trim() || 'Combo de Amor';

  const beatsCurrent =
    !current ||
    safeCombo > current.comboCount ||
    (safeCombo === current.comboCount && safeDiamonds > current.diamondCount) ||
    (current.userKey === userKey && safeCombo >= current.comboCount);

  if (!beatsCurrent) {
    return { record: current, broken: false };
  }

  const isStrictlyNewHigh = !current || safeCombo > current.comboCount || current.userKey !== userKey;

  const nextRecord: HighestLoveComboRecord = {
    userKey,
    uniqueId: candidate.user.uniqueId || candidate.user.nickname || userKey,
    nickname: candidate.user.nickname || candidate.user.uniqueId || 'Espectador',
    avatarUrl: candidate.user.avatarUrl ?? current?.avatarUrl ?? null,
    giftName,
    giftImageUrl: candidate.giftImageUrl ?? null,
    comboCount: safeCombo,
    diamondCount:
      current && current.userKey === userKey && safeCombo === current.comboCount
        ? Math.max(current.diamondCount, safeDiamonds)
        : safeDiamonds,
    updatedAt: now,
  };

  return { record: nextRecord, broken: isStrictlyNewHigh };
}

export function updateLikeRanking(
  current: LikeRankingEntry[],
  user: LiveEventUser | undefined,
  deltaLikes: number,
  timestamp: number,
  limit = MAX_LIKE_RANKING_ENTRIES,
): LikeRankingEntry[] {
  const safeDeltaLikes = Number.isFinite(deltaLikes) ? Math.max(0, Math.round(deltaLikes)) : 0;
  if (!user || safeDeltaLikes <= 0) return current;
  const userKey = normalizeUserKey(user.uniqueId, user.userId);
  const prevRankByKey = new Map<string, { rank: number; dir?: RankMovementDirection }>();
  for (const item of current) {
    prevRankByKey.set(item.userKey, { rank: item.rank, dir: item.rankDirection });
  }

  const next = current.map((entry) => ({ ...entry }));
  const existing = next.find((entry) => entry.userKey === userKey);

  if (existing) {
    existing.likeCount += safeDeltaLikes;
    existing.eventsCount += 1;
    existing.lastUpdatedAt = timestamp;
    if (user.nickname) existing.nickname = user.nickname;
    if (user.uniqueId) existing.uniqueId = user.uniqueId;
    if (user.avatarUrl) existing.avatarUrl = user.avatarUrl;
  } else {
    next.push({
      rank: next.length + 1,
      previousRank: null,
      rankDirection: 'new',
      userKey,
      uniqueId: user.uniqueId || user.nickname,
      nickname: user.nickname || user.uniqueId,
      avatarUrl: user.avatarUrl ?? null,
      likeCount: safeDeltaLikes,
      eventsCount: 1,
      lastUpdatedAt: timestamp,
    });
  }

  next.sort((a, b) => {
    if (b.likeCount !== a.likeCount) return b.likeCount - a.likeCount;
    return b.lastUpdatedAt - a.lastUpdatedAt;
  });

  return next.slice(0, limit).map((entry, idx) => {
    const newRank = idx + 1;
    const prevInfo = prevRankByKey.get(entry.userKey);
    const prevRank = prevInfo ? prevInfo.rank : null;
    const rankDirection = resolveRankMovementDirection(prevRank, newRank, prevInfo?.dir);
    return {
      ...entry,
      rank: newRank,
      previousRank: prevRank ?? newRank,
      rankDirection,
    };
  });
}

/**
 * Updates and sorts the live shares leaderboard (descending by shareCount).
 */
export function updateShareRanking(
  current: ShareRankingEntry[],
  user: LiveEventUser | undefined,
  deltaShares: number,
  timestamp: number,
  limit = MAX_RANKING_ENTRIES,
): ShareRankingEntry[] {
  const safeDeltaShares = Number.isFinite(deltaShares) ? Math.max(0, Math.round(deltaShares)) : 0;
  if (!user || safeDeltaShares <= 0) return current;
  const userKey = normalizeUserKey(user.uniqueId, user.userId);
  const prevRankByKey = new Map<string, { rank: number; dir?: RankMovementDirection }>();
  for (const item of current) {
    prevRankByKey.set(item.userKey, { rank: item.rank, dir: item.rankDirection });
  }

  const next = current.map((entry) => ({ ...entry }));
  const existing = next.find((entry) => entry.userKey === userKey);

  if (existing) {
    existing.shareCount += safeDeltaShares;
    existing.lastUpdatedAt = timestamp;
    if (user.nickname) existing.nickname = user.nickname;
    if (user.uniqueId) existing.uniqueId = user.uniqueId;
    if (user.avatarUrl) existing.avatarUrl = user.avatarUrl;
  } else {
    next.push({
      rank: next.length + 1,
      previousRank: null,
      rankDirection: 'new',
      userKey,
      uniqueId: user.uniqueId || user.nickname,
      nickname: user.nickname || user.uniqueId,
      avatarUrl: user.avatarUrl ?? null,
      shareCount: safeDeltaShares,
      lastUpdatedAt: timestamp,
    });
  }

  next.sort((a, b) => {
    if (b.shareCount !== a.shareCount) return b.shareCount - a.shareCount;
    return b.lastUpdatedAt - a.lastUpdatedAt;
  });

  return next.slice(0, limit).map((entry, idx) => {
    const newRank = idx + 1;
    const prevInfo = prevRankByKey.get(entry.userKey);
    const prevRank = prevInfo ? prevInfo.rank : null;
    const rankDirection = resolveRankMovementDirection(prevRank, newRank, prevInfo?.dir);
    return {
      ...entry,
      rank: newRank,
      previousRank: prevRank ?? newRank,
      rankDirection,
    };
  });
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
  const safeDeltaCoins = Number.isFinite(deltaCoins) ? Math.max(0, Math.round(deltaCoins)) : 0;
  const safeDeltaGifts = Number.isFinite(deltaGifts) ? Math.max(0, Math.round(deltaGifts)) : 0;
  // Gift ranking is strictly by diamond/coin VALUE — ignore 0-value payloads so quantity never inflates rank
  if (!user || safeDeltaCoins <= 0) return current;
  const userKey = normalizeUserKey(user.uniqueId, user.userId);
  const prevRankByKey = new Map<string, { rank: number; dir?: RankMovementDirection }>();
  for (const item of current) {
    prevRankByKey.set(item.userKey, { rank: item.rank, dir: item.rankDirection });
  }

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
      previousRank: null,
      rankDirection: 'new',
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

  return next.slice(0, limit).map((entry, idx) => {
    const newRank = idx + 1;
    const prevInfo = prevRankByKey.get(entry.userKey);
    const prevRank = prevInfo ? prevInfo.rank : null;
    const rankDirection = resolveRankMovementDirection(prevRank, newRank, prevInfo?.dir);
    return {
      ...entry,
      rank: newRank,
      previousRank: prevRank ?? newRank,
      rankDirection,
    };
  });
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
  const prevRankByKey = new Map<string, { rank: number; dir?: RankMovementDirection }>();
  for (const item of current) {
    prevRankByKey.set(item.userKey, { rank: item.rank, dir: item.rankDirection });
  }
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
        previousRank: null,
        rankDirection: 'new',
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

  return next.slice(0, limit).map((entry, idx) => {
    const newRank = idx + 1;
    const prevInfo = prevRankByKey.get(entry.userKey);
    const prevRank = prevInfo ? prevInfo.rank : null;
    const rankDirection = resolveRankMovementDirection(prevRank, newRank, prevInfo?.dir);
    return {
      ...entry,
      rank: newRank,
      previousRank: prevRank ?? newRank,
      rankDirection,
    };
  });
}

/**
 * Merges a polled HTTP SessionSnapshot into the current client SessionSnapshot.
 * Ensures that accumulated events, gifts, followers, rankings, and session
 * counters never drop or duplicate across HTTP/WebSocket reconciliations.
 */
export function extractValidMsgDedupeKey(
  prefix: string,
  rawMsgId: unknown,
): string | undefined {
  if (rawMsgId === undefined || rawMsgId === null) return undefined;
  const trimmed = String(rawMsgId).trim();
  if (!trimmed || trimmed === '0' || /^0+$/.test(trimmed)) return undefined;
  return `${prefix}-${trimmed}`;
}

export function mergePolledSessionSnapshot(
  prev: SessionSnapshot,
  incoming: SessionSnapshot,
): SessionSnapshot {
  // If the calendar day rolled over on the incoming snapshot, trust the fresh daily reset
  if (
    prev.dailyDateKey &&
    incoming.dailyDateKey &&
    prev.dailyDateKey !== incoming.dailyDateKey
  ) {
    return incoming;
  }

  // If the client is already connected and a cold/unattached replica responds with 'idle',
  // preserve the client's active session state so polling never halts mid-stream.
  if (prev.status === 'connected' && incoming.status === 'idle') {
    return prev;
  }

  // Never downgrade an actively connected session to 'idle' if a poll hits a cold/stale instance
  if (
    prev.status === 'connected' &&
    incoming.status === 'idle' &&
    (!incoming.username || prev.username.toLowerCase() === incoming.username.toLowerCase())
  ) {
    return prev;
  }

  if (
    !prev.username ||
    prev.username.toLowerCase() !== incoming.username.toLowerCase() ||
    prev.status === 'idle' ||
    prev.status === 'disconnected' ||
    incoming.status === 'disconnected' ||
    incoming.status === 'error'
  ) {
    return incoming;
  }

  // Merge events without duplicates (newest first)
  const seenEventKeys = new Set<string>();
  const mergedEvents: LiveEventItem[] = [];
  for (const ev of [...incoming.events, ...prev.events]) {
    const key =
      ev.id ||
      `${ev.type}:${ev.eventName}:${ev.user?.uniqueId ?? ''}:${ev.message}:${Math.floor(ev.timestamp / 2000)}`;
    if (!seenEventKeys.has(key)) {
      seenEventKeys.add(key);
      mergedEvents.push(ev);
    }
  }
  mergedEvents.sort((a, b) => b.timestamp - a.timestamp);

  // Merge recentGifts, recentFollowers, recentMembers
  const mergeById = <T extends { id: string; timestamp: number }>(a: T[], b: T[], cap = 30): T[] => {
    const map = new Map<string, T>();
    for (const item of [...a, ...b]) {
      if (!map.has(item.id)) {
        map.set(item.id, item);
      }
    }
    return Array.from(map.values())
      .sort((x, y) => y.timestamp - x.timestamp)
      .slice(0, cap);
  };

  // Merge coinRankings by userKey
  const prevCoinRanks = new Map<string, { rank: number; dir?: RankMovementDirection }>();
  for (const item of prev.coinRankings) {
    prevCoinRanks.set(item.userKey, { rank: item.rank, dir: item.rankDirection });
  }
  const coinMap = new Map<string, CoinRankingEntry>();
  for (const entry of [...incoming.coinRankings, ...prev.coinRankings]) {
    const existing = coinMap.get(entry.userKey);
    if (!existing) {
      coinMap.set(entry.userKey, { ...entry });
    } else {
      existing.coins = Math.max(existing.coins, entry.coins);
      existing.officialCoins = Math.max(existing.officialCoins, entry.officialCoins);
      existing.sessionCoins = Math.max(existing.sessionCoins, entry.sessionCoins);
      existing.giftCount = Math.max(existing.giftCount, entry.giftCount);
      existing.lastUpdatedAt = Math.max(existing.lastUpdatedAt, entry.lastUpdatedAt);
      if (!existing.avatarUrl && entry.avatarUrl) existing.avatarUrl = entry.avatarUrl;
      if (!existing.nickname && entry.nickname) existing.nickname = entry.nickname;
    }
  }
  const mergedCoins = Array.from(coinMap.values())
    .sort((a, b) => (b.coins !== a.coins ? b.coins - a.coins : b.lastUpdatedAt - a.lastUpdatedAt))
    .slice(0, MAX_RANKING_ENTRIES)
    .map((entry, idx) => {
      const newRank = idx + 1;
      const prevInfo = prevCoinRanks.get(entry.userKey);
      return {
        ...entry,
        rank: newRank,
        previousRank: prevInfo?.rank ?? entry.previousRank ?? newRank,
        rankDirection: resolveRankMovementDirection(prevInfo?.rank, newRank, prevInfo?.dir ?? entry.rankDirection),
      };
    });

  // Merge likeRankings by userKey
  const prevLikeRanks = new Map<string, { rank: number; dir?: RankMovementDirection }>();
  for (const item of prev.likeRankings) {
    prevLikeRanks.set(item.userKey, { rank: item.rank, dir: item.rankDirection });
  }
  const likeMap = new Map<string, LikeRankingEntry>();
  for (const entry of [...incoming.likeRankings, ...prev.likeRankings]) {
    const existing = likeMap.get(entry.userKey);
    if (!existing) {
      likeMap.set(entry.userKey, { ...entry });
    } else {
      existing.likeCount = Math.max(existing.likeCount, entry.likeCount);
      existing.eventsCount = Math.max(existing.eventsCount, entry.eventsCount);
      existing.lastUpdatedAt = Math.max(existing.lastUpdatedAt, entry.lastUpdatedAt);
      if (!existing.avatarUrl && entry.avatarUrl) existing.avatarUrl = entry.avatarUrl;
      if (!existing.nickname && entry.nickname) existing.nickname = entry.nickname;
    }
  }
  const mergedLikes = Array.from(likeMap.values())
    .sort((a, b) =>
      b.likeCount !== a.likeCount ? b.likeCount - a.likeCount : b.lastUpdatedAt - a.lastUpdatedAt,
    )
    .slice(0, MAX_LIKE_RANKING_ENTRIES)
    .map((entry, idx) => {
      const newRank = idx + 1;
      const prevInfo = prevLikeRanks.get(entry.userKey);
      return {
        ...entry,
        rank: newRank,
        previousRank: prevInfo?.rank ?? entry.previousRank ?? newRank,
        rankDirection: resolveRankMovementDirection(prevInfo?.rank, newRank, prevInfo?.dir ?? entry.rankDirection),
      };
    });

  // Merge shareRankings by userKey
  const prevShareList = prev.shareRankings ?? [];
  const incomingShareList = incoming.shareRankings ?? [];
  const prevShareRanks = new Map<string, { rank: number; dir?: RankMovementDirection }>();
  for (const item of prevShareList) {
    prevShareRanks.set(item.userKey, { rank: item.rank, dir: item.rankDirection });
  }
  const shareMap = new Map<string, ShareRankingEntry>();
  for (const entry of [...incomingShareList, ...prevShareList]) {
    const existing = shareMap.get(entry.userKey);
    if (!existing) {
      shareMap.set(entry.userKey, { ...entry });
    } else {
      existing.shareCount = Math.max(existing.shareCount, entry.shareCount);
      existing.lastUpdatedAt = Math.max(existing.lastUpdatedAt, entry.lastUpdatedAt);
      if (!existing.avatarUrl && entry.avatarUrl) existing.avatarUrl = entry.avatarUrl;
      if (!existing.nickname && entry.nickname) existing.nickname = entry.nickname;
    }
  }
  const mergedShares = Array.from(shareMap.values())
    .sort((a, b) =>
      b.shareCount !== a.shareCount ? b.shareCount - a.shareCount : b.lastUpdatedAt - a.lastUpdatedAt,
    )
    .slice(0, MAX_RANKING_ENTRIES)
    .map((entry, idx) => {
      const newRank = idx + 1;
      const prevInfo = prevShareRanks.get(entry.userKey);
      return {
        ...entry,
        rank: newRank,
        previousRank: prevInfo?.rank ?? entry.previousRank ?? newRank,
        rankDirection: resolveRankMovementDirection(prevInfo?.rank, newRank, prevInfo?.dir ?? entry.rankDirection),
      };
    });

  const mergedStats: SessionStats = {
    viewerCount:
      incoming.stats.viewerCount > 0 ? incoming.stats.viewerCount : prev.stats.viewerCount,
    likeCount: Math.max(prev.stats.likeCount, incoming.stats.likeCount),
    totalLikeCount: Math.max(prev.stats.totalLikeCount, incoming.stats.totalLikeCount),
    chatCount: Math.max(prev.stats.chatCount, incoming.stats.chatCount),
    giftCount: Math.max(prev.stats.giftCount, incoming.stats.giftCount),
    diamondCount: Math.max(prev.stats.diamondCount, incoming.stats.diamondCount),
    memberCount: Math.max(prev.stats.memberCount, incoming.stats.memberCount),
    followCount: Math.max(prev.stats.followCount, incoming.stats.followCount),
    shareCount: Math.max(prev.stats.shareCount, incoming.stats.shareCount),
    totalEvents: Math.max(
      prev.stats.totalEvents,
      incoming.stats.totalEvents,
      mergedEvents.length,
    ),
  };

  let mergedMaxCombo: HighestLoveComboRecord | null = sanitizeHighestLoveComboRecord(prev.maxLoveCombo);
  const incomingCombo = sanitizeHighestLoveComboRecord(incoming.maxLoveCombo);
  if (incomingCombo) {
    if (
      !mergedMaxCombo ||
      incomingCombo.comboCount > mergedMaxCombo.comboCount ||
      (incomingCombo.comboCount === mergedMaxCombo.comboCount &&
        incomingCombo.diamondCount >= mergedMaxCombo.diamondCount)
    ) {
      mergedMaxCombo = incomingCombo;
    }
  }

  return {
    ...incoming,
    dailyDateKey: incoming.dailyDateKey || prev.dailyDateKey,
    roomId: incoming.roomId || prev.roomId,
    connectedAt: prev.connectedAt || incoming.connectedAt,
    roomMetadata: incoming.roomMetadata || prev.roomMetadata,
    topGifters: incoming.topGifters.length > 0 ? incoming.topGifters : prev.topGifters,
    coinRankings: mergedCoins,
    likeRankings: mergedLikes,
    shareRankings: mergedShares,
    maxLoveCombo: mergedMaxCombo,
    recentGifts: mergeById(incoming.recentGifts, prev.recentGifts, 30),
    recentFollowers: mergeById(incoming.recentFollowers, prev.recentFollowers, 30),
    recentMembers: mergeById(incoming.recentMembers, prev.recentMembers, 30),
    events: mergedEvents.slice(0, MAX_STORED_EVENTS),
    stats: mergedStats,
  };
}

export interface ParsedTikTokWebLiveSnapshot {
  status: number | null;
  isLive: boolean | null;
  roomId: string | null;
  roomMetadata: RoomMetadata | null;
}

/**
 * Pure parser for TikTok's public `/@username/live` HTML payload.
 * Extracts live room state from SIGI_STATE or __UNIVERSAL_DATA_FOR_REHYDRATION__
 * without trusting status === 4 (offline/ended).
 */
export function parseTikTokLiveHtmlSnapshot(
  html: string,
  fallbackUsername = '',
): ParsedTikTokWebLiveSnapshot {
  if (!html || typeof html !== 'string') {
    return { status: null, isLive: null, roomId: null, roomMetadata: null };
  }

  const parseScriptJson = (id: string): Record<string, unknown> | null => {
    const pattern = new RegExp(
      `<script[^>]*id=["']${id}["'][^>]*>([\\s\\S]*?)<\\/script>`,
      'i',
    );
    const match = html.match(pattern);
    if (!match?.[1]) return null;
    try {
      const parsed = JSON.parse(match[1]);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  };

  let liveRoomUserInfo: Record<string, unknown> | null = null;
  const sigi = parseScriptJson('SIGI_STATE');
  if (sigi?.LiveRoom && typeof sigi.LiveRoom === 'object') {
    const lr = sigi.LiveRoom as Record<string, unknown>;
    if (lr.liveRoomUserInfo && typeof lr.liveRoomUserInfo === 'object') {
      liveRoomUserInfo = lr.liveRoomUserInfo as Record<string, unknown>;
    }
  }

  if (!liveRoomUserInfo) {
    const universal = parseScriptJson('__UNIVERSAL_DATA_FOR_REHYDRATION__');
    const defaultScope =
      universal?.__DEFAULT_SCOPE__ && typeof universal.__DEFAULT_SCOPE__ === 'object'
        ? (universal.__DEFAULT_SCOPE__ as Record<string, unknown>)
        : null;
    const candidates = [
      defaultScope?.['webapp.live-detail'],
      defaultScope?.['webapp.user-detail'],
      defaultScope?.LiveRoom,
    ];
    for (const candidate of candidates) {
      if (!candidate || typeof candidate !== 'object') continue;
      const c = candidate as Record<string, unknown>;
      if (c.liveRoomUserInfo && typeof c.liveRoomUserInfo === 'object') {
        liveRoomUserInfo = c.liveRoomUserInfo as Record<string, unknown>;
        break;
      }
      if (c.userInfo && typeof c.userInfo === 'object') {
        liveRoomUserInfo = c.userInfo as Record<string, unknown>;
        break;
      }
      if (c.liveRoom && typeof c.liveRoom === 'object') {
        liveRoomUserInfo = c;
        break;
      }
    }
  }

  if (liveRoomUserInfo) {
    const user =
      liveRoomUserInfo.user && typeof liveRoomUserInfo.user === 'object'
        ? (liveRoomUserInfo.user as Record<string, unknown>)
        : null;
    const stats =
      liveRoomUserInfo.stats && typeof liveRoomUserInfo.stats === 'object'
        ? (liveRoomUserInfo.stats as Record<string, unknown>)
        : null;
    const liveRoom =
      liveRoomUserInfo.liveRoom && typeof liveRoomUserInfo.liveRoom === 'object'
        ? (liveRoomUserInfo.liveRoom as Record<string, unknown>)
        : null;
    const liveRoomStats =
      liveRoom?.liveRoomStats && typeof liveRoom.liveRoomStats === 'object'
        ? (liveRoom.liveRoomStats as Record<string, unknown>)
        : null;

    const rawStatus =
      typeof liveRoom?.status === 'number'
        ? liveRoom.status
        : typeof user?.status === 'number'
          ? user.status
          : null;
    const roomId =
      typeof user?.roomId === 'string' && user.roomId.trim()
        ? user.roomId.trim()
        : typeof liveRoom?.roomId === 'string' && liveRoom.roomId.trim()
          ? liveRoom.roomId.trim()
          : null;
    const isLive = rawStatus === null ? null : rawStatus !== 4 && (rawStatus === 2 || Boolean(roomId));

    const avatarCandidate =
      typeof user?.avatarLarger === 'string'
        ? isSafeImageUrl(user.avatarLarger)
        : typeof user?.avatarMedium === 'string'
          ? isSafeImageUrl(user.avatarMedium)
          : typeof user?.avatarThumb === 'string'
            ? isSafeImageUrl(user.avatarThumb)
            : null;

    const roomMetadata: RoomMetadata = {
      roomId: roomId ?? '',
      title: typeof liveRoom?.title === 'string' ? liveRoom.title : '',
      status: rawStatus,
      createTime: typeof liveRoom?.startTime === 'number' ? liveRoom.startTime : null,
      viewerCount: typeof liveRoomStats?.userCount === 'number' ? liveRoomStats.userCount : null,
      totalUserCount:
        typeof liveRoomStats?.enterCount === 'number' ? liveRoomStats.enterCount : null,
      likeCount: null,
      hlsUrl: null,
      flvUrl: null,
      owner: user
        ? {
            uniqueId: String(user.uniqueId ?? fallbackUsername),
            nickname: String(user.nickname ?? user.uniqueId ?? fallbackUsername),
            bio: String(user.signature ?? ''),
            avatarUrl: avatarCandidate,
            followerCount: typeof stats?.followerCount === 'number' ? stats.followerCount : null,
            followingCount:
              typeof stats?.followingCount === 'number' ? stats.followingCount : null,
          }
        : null,
      availableGifts: [],
      rawRoomInfo: null,
    };

    return {
      status: rawStatus,
      isLive,
      roomId,
      roomMetadata,
    };
  }

  return { status: null, isLive: null, roomId: null, roomMetadata: null };
}

export interface ParsedTikTokApiLiveResult {
  outcome: 'live' | 'offline' | 'user_not_found' | 'inconclusive';
  status: number | null;
  roomId: string | null;
  roomMetadata: RoomMetadata | null;
}

/**
 * Pure parser for TikTok's public `/api-live/user/room/` JSON payload.
 * Cleanly distinguishes LIVE (status === 2 with roomId), OFFLINE (status === 4 or empty roomId),
 * and USER_NOT_FOUND (statusCode === 19881007) without calling EulerStream.
 */
export function parseTikTokApiLiveResponse(
  payload: unknown,
  fallbackUsername = '',
): ParsedTikTokApiLiveResult {
  if (!payload || typeof payload !== 'object') {
    return { outcome: 'inconclusive', status: null, roomId: null, roomMetadata: null };
  }

  const root = payload as Record<string, unknown>;
  const statusCode = typeof root.statusCode === 'number' ? root.statusCode : 0;
  const message = typeof root.message === 'string' ? root.message.toLowerCase() : '';

  if (statusCode === 19881007 || message.includes('user_not_found')) {
    return { outcome: 'user_not_found', status: null, roomId: null, roomMetadata: null };
  }

  const data =
    root.data && typeof root.data === 'object' ? (root.data as Record<string, unknown>) : null;
  if (!data) {
    return { outcome: 'inconclusive', status: null, roomId: null, roomMetadata: null };
  }

  const user =
    data.user && typeof data.user === 'object' ? (data.user as Record<string, unknown>) : null;
  const stats =
    data.stats && typeof data.stats === 'object' ? (data.stats as Record<string, unknown>) : null;
  const liveRoom =
    data.liveRoom && typeof data.liveRoom === 'object'
      ? (data.liveRoom as Record<string, unknown>)
      : null;
  const liveRoomStats =
    liveRoom?.liveRoomStats && typeof liveRoom.liveRoomStats === 'object'
      ? (liveRoom.liveRoomStats as Record<string, unknown>)
      : null;

  const rawRoomId =
    typeof user?.roomId === 'string'
      ? user.roomId.trim()
      : typeof user?.roomId === 'number' && user.roomId > 0
        ? String(user.roomId)
        : typeof liveRoom?.roomId === 'string'
          ? liveRoom.roomId.trim()
          : '';
  const roomId = rawRoomId && rawRoomId !== '0' ? rawRoomId : null;

  const rawStatus =
    typeof liveRoom?.status === 'number'
      ? liveRoom.status
      : typeof user?.status === 'number'
        ? user.status
        : null;

  const avatarCandidate =
    typeof user?.avatarMedium === 'string'
      ? isSafeImageUrl(user.avatarMedium)
      : typeof user?.avatarLarger === 'string'
        ? isSafeImageUrl(user.avatarLarger)
        : typeof user?.avatarThumb === 'string'
          ? isSafeImageUrl(user.avatarThumb)
          : null;

  const roomMetadata: RoomMetadata | null =
    user || liveRoom
      ? {
          roomId: roomId ?? '',
          title: typeof liveRoom?.title === 'string' ? liveRoom.title : '',
          status: rawStatus,
          createTime: typeof liveRoom?.startTime === 'number' ? liveRoom.startTime : null,
          viewerCount:
            typeof liveRoomStats?.userCount === 'number' ? liveRoomStats.userCount : null,
          totalUserCount:
            typeof liveRoomStats?.enterCount === 'number' ? liveRoomStats.enterCount : null,
          likeCount: null,
          hlsUrl: null,
          flvUrl: null,
          owner: user
            ? {
                uniqueId: String(user.uniqueId ?? fallbackUsername),
                nickname: String(user.nickname ?? user.uniqueId ?? fallbackUsername),
                bio: String(user.signature ?? ''),
                avatarUrl: avatarCandidate,
                followerCount:
                  typeof stats?.followerCount === 'number' ? stats.followerCount : null,
                followingCount:
                  typeof stats?.followingCount === 'number' ? stats.followingCount : null,
              }
            : null,
          availableGifts: [],
        }
      : null;

  if (roomId && rawStatus === 2) {
    return { outcome: 'live', status: 2, roomId, roomMetadata };
  }

  if (rawStatus === 4 || (user && !roomId)) {
    return { outcome: 'offline', status: rawStatus ?? 4, roomId: null, roomMetadata };
  }

  return { outcome: 'inconclusive', status: rawStatus, roomId, roomMetadata };
}

/**
 * Validates that a redirect target remains strictly on HTTPS tiktok.com subdomains (SSRF protection).
 */
export function isSafeTikTokRedirectUrl(rawLocation: string, baseUrl: string): string | null {
  if (!rawLocation || typeof rawLocation !== 'string') return null;
  try {
    const resolved = new URL(rawLocation, baseUrl);
    if (resolved.protocol !== 'https:') return null;
    const host = resolved.hostname.toLowerCase();
    if (host !== 'tiktok.com' && !host.endsWith('.tiktok.com')) return null;
    return resolved.toString();
  } catch {
    return null;
  }
}



