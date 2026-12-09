import type {
  BattleTikTokHeaderChampion,
  BattleTikTokLiveComboRecord,
  BattleTikTokLiveGiftRecord,
  BattleTikTokMatchState,
} from './types.ts';
import { DEFAULT_TIKTOK_USERNAME } from '../../utils/tiktokHelpers.ts';

export interface BattleTikTokWeeklyWinnerEntry {
  userKey: string;
  nickname: string;
  avatarUrl: string | null;
  wins: number;
  firstWinAt: number;
}

export interface BattleTikTokWeeklyTopState {
  weekKey: string;
  /** Normalized TikTok handle (@ stripped, lowercase) that owns this weekly ranking */
  boundUsername?: string | null;
  /** Last mutation timestamp (ms) */
  updatedAt?: number;
  coinsWinnersByUser: Record<string, BattleTikTokWeeklyWinnerEntry>;
  likesWinnersByUser: Record<string, BattleTikTokWeeklyWinnerEntry>;
  topCoinsWinner: BattleTikTokHeaderChampion | null;
  topLikesWinner: BattleTikTokHeaderChampion | null;
  biggestGift: BattleTikTokLiveGiftRecord | null;
  biggestCombo: BattleTikTokLiveComboRecord | null;
  /** Round keys already credited so re-renders never double-count the same resolved round */
  creditedRoundKeys: string[];
}

const WEEKLY_STORAGE_PREFIX = 'btt_weekly_top_v1:';
const MAX_CREDITED_KEYS = 80;
const MAX_WEEKLY_USERS_PER_MAP = 150;

/**
 * Normalizes a TikTok handle to a canonical lowercase identifier without leading '@'.
 * Returns null if empty or if it is an unconfigured placeholder ('tiktok' or DEFAULT_TIKTOK_USERNAME).
 */
export function normalizeBoundTikTokHandle(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const clean = raw.trim().replace(/^@+/, '').toLowerCase().slice(0, 40);
  if (!clean || clean === 'tiktok' || clean === DEFAULT_TIKTOK_USERNAME.toLowerCase()) return null;
  return clean;
}

function sanitizeSafeHttpsUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1024) return null;
  if (!trimmed.startsWith('https://')) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function sanitizeShortText(raw: unknown, maxLen = 80): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, maxLen);
}

function sanitizeBoundedPositiveInt(raw: unknown, maxVal: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.min(maxVal, Math.trunc(num));
}

/**
 * Returns the ISO week key (YYYY-Www, Monday-start) in America/Sao_Paulo local time
 * so the weekly leaderboard resets cleanly every Monday at 00:00 BRT.
 */
export function getBrazilWeekKey(nowMs: number = Date.now()): string {
  // Shift UTC to BRT (-03:00) consistently across browsers & Node without DST ambiguity
  const brtDate = new Date(nowMs - 3 * 60 * 60 * 1000);
  const year = brtDate.getUTCFullYear();
  const month = brtDate.getUTCMonth();
  const day = brtDate.getUTCDate();

  const temp = new Date(Date.UTC(year, month, day));
  const dayNum = temp.getUTCDay() || 7; // Mon=1 .. Sun=7
  temp.setUTCDate(temp.getUTCDate() + 4 - dayNum); // Nearest Thursday decides ISO week year
  const isoYear = temp.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const weekNo = Math.ceil(((temp.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${isoYear}-W${String(weekNo).padStart(2, '0')}`;
}

/**
 * Returns the calendar day key (YYYY-MM-DD) in America/Sao_Paulo (-03:00)
 * so daily champion frames (Maior Campeão and Campeão) expire cleanly at 00:00 BRT
 * while weekly Top da Semana frames remain active throughout the week.
 */
export function getBrazilDayKey(nowMs: number = Date.now()): string {
  const brtDate = new Date(nowMs - 3 * 60 * 60 * 1000);
  const year = brtDate.getUTCFullYear();
  const month = String(brtDate.getUTCMonth() + 1).padStart(2, '0');
  const day = String(brtDate.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function createEmptyWeeklyTopState(
  nowMs: number = Date.now(),
  boundUsername: string | null = null,
): BattleTikTokWeeklyTopState {
  const normalizedHandle = normalizeBoundTikTokHandle(boundUsername);
  return {
    weekKey: getBrazilWeekKey(nowMs),
    ...(normalizedHandle ? { boundUsername: normalizedHandle } : {}),
    updatedAt: nowMs,
    coinsWinnersByUser: {},
    likesWinnersByUser: {},
    topCoinsWinner: null,
    topLikesWinner: null,
    biggestGift: null,
    biggestCombo: null,
    creditedRoundKeys: [],
  };
}

export function createShowcaseWeeklyTopState(nowMs: number = Date.now()): BattleTikTokWeeklyTopState {
  return {
    weekKey: getBrazilWeekKey(nowMs),
    coinsWinnersByUser: {
      jogador_1: {
        userKey: 'jogador_1',
        nickname: 'JOGADOR A',
        avatarUrl: null,
        wins: 25,
        firstWinAt: nowMs - 60_000,
      },
    },
    likesWinnersByUser: {
      jogador_2: {
        userKey: 'jogador_2',
        nickname: 'JOGADOR B',
        avatarUrl: null,
        wins: 18,
        firstWinAt: nowMs - 50_000,
      },
    },
    topCoinsWinner: {
      userKey: 'jogador_1',
      nickname: 'JOGADOR A',
      avatarUrl: null,
      wins: 25,
    },
    topLikesWinner: {
      userKey: 'jogador_2',
      nickname: 'JOGADOR B',
      avatarUrl: null,
      wins: 18,
    },
    biggestGift: {
      userKey: 'jogador_1',
      nickname: 'JOGADOR A',
      avatarUrl: null,
      giftName: 'Leão',
      giftImageUrl: null,
      coins: 1250,
    },
    biggestCombo: {
      userKey: 'jogador_2',
      nickname: 'JOGADOR B',
      avatarUrl: null,
      giftName: 'Rosa',
      giftImageUrl: null,
      comboCount: 99,
    },
    creditedRoundKeys: [],
  };
}

function resolveWeeklyLeader(
  entries: Record<string, BattleTikTokWeeklyWinnerEntry>,
  current: BattleTikTokHeaderChampion | null,
): BattleTikTokHeaderChampion | null {
  let leader: BattleTikTokHeaderChampion | null = current ? { ...current } : null;

  if (leader && entries[leader.userKey]) {
    const inc = entries[leader.userKey];
    leader = {
      userKey: inc.userKey,
      nickname: inc.nickname,
      avatarUrl: inc.avatarUrl,
      wins: Math.max(leader.wins, inc.wins),
    };
  }

  let bestChallenger: BattleTikTokWeeklyWinnerEntry | null = null;
  for (const entry of Object.values(entries)) {
    if (entry.wins <= 0) continue;
    if (leader && entry.userKey === leader.userKey) continue;
    if (!leader || entry.wins > leader.wins) {
      if (
        !bestChallenger ||
        entry.wins > bestChallenger.wins ||
        (entry.wins === bestChallenger.wins && entry.firstWinAt < bestChallenger.firstWinAt)
      ) {
        bestChallenger = entry;
      }
    }
  }

  if (bestChallenger) {
    return {
      userKey: bestChallenger.userKey,
      nickname: bestChallenger.nickname,
      avatarUrl: bestChallenger.avatarUrl,
      wins: bestChallenger.wins,
    };
  }

  return leader;
}

export function ensureCurrentWeek(
  state: BattleTikTokWeeklyTopState,
  nowMs: number = Date.now(),
): BattleTikTokWeeklyTopState {
  const currentKey = getBrazilWeekKey(nowMs);
  if (state.weekKey === currentKey) return state;
  return createEmptyWeeklyTopState(nowMs);
}

/**
 * Credits a resolved Battle TikTok round's winners (+1 weekly win for Coins Arena winner
 * and +1 weekly win for Likes Arena winner). Deduplicated via roundCreditKey.
 */
export function recordWeeklyRoundVictory(
  prevState: BattleTikTokWeeklyTopState,
  params: {
    roundCreditKey: string;
    coinsWinner: { userKey: string; nickname: string; avatarUrl: string | null } | null;
    likesWinner: { userKey: string; nickname: string; avatarUrl: string | null } | null;
    nowMs?: number;
  },
): BattleTikTokWeeklyTopState {
  const nowMs = params.nowMs ?? Date.now();
  const base = ensureCurrentWeek(prevState, nowMs);

  if (base.creditedRoundKeys.includes(params.roundCreditKey)) {
    return base;
  }

  const nextCoinsMap = { ...base.coinsWinnersByUser };
  const nextLikesMap = { ...base.likesWinnersByUser };

  if (params.coinsWinner && params.coinsWinner.userKey) {
    const k = params.coinsWinner.userKey;
    const existing = nextCoinsMap[k];
    nextCoinsMap[k] = {
      userKey: k,
      nickname: params.coinsWinner.nickname,
      avatarUrl: params.coinsWinner.avatarUrl ?? existing?.avatarUrl ?? null,
      wins: (existing?.wins ?? 0) + 1,
      firstWinAt: existing?.firstWinAt ?? nowMs,
    };
  }

  if (params.likesWinner && params.likesWinner.userKey) {
    const k = params.likesWinner.userKey;
    const existing = nextLikesMap[k];
    nextLikesMap[k] = {
      userKey: k,
      nickname: params.likesWinner.nickname,
      avatarUrl: params.likesWinner.avatarUrl ?? existing?.avatarUrl ?? null,
      wins: (existing?.wins ?? 0) + 1,
      firstWinAt: existing?.firstWinAt ?? nowMs,
    };
  }

  const nextCredited = [...base.creditedRoundKeys, params.roundCreditKey].slice(-MAX_CREDITED_KEYS);

  return {
    ...base,
    coinsWinnersByUser: nextCoinsMap,
    likesWinnersByUser: nextLikesMap,
    topCoinsWinner: resolveWeeklyLeader(nextCoinsMap, base.topCoinsWinner),
    topLikesWinner: resolveWeeklyLeader(nextLikesMap, base.topLikesWinner),
    creditedRoundKeys: nextCredited,
  };
}

/**
 * Updates weekly biggest single gift and weekly biggest combo from live match metrics
 * (never downgrades existing weekly records).
 */
export function syncWeeklyRecordsFromMatch(
  prevState: BattleTikTokWeeklyTopState,
  matchState: Pick<BattleTikTokMatchState, 'isShowcaseDemo' | 'liveMetrics' | 'participants'>,
  nowMs: number = Date.now(),
): BattleTikTokWeeklyTopState {
  if (matchState.isShowcaseDemo) return prevState;
  const base = ensureCurrentWeek(prevState, nowMs);

  let nextBiggestGift = base.biggestGift;
  const candidateGift = matchState.liveMetrics.biggestGift;
  if (candidateGift && candidateGift.coins > 0) {
    if (!nextBiggestGift || candidateGift.coins > nextBiggestGift.coins) {
      nextBiggestGift = { ...candidateGift };
    } else if (
      nextBiggestGift &&
      candidateGift.coins === nextBiggestGift.coins &&
      candidateGift.userKey === nextBiggestGift.userKey &&
      !nextBiggestGift.giftImageUrl &&
      candidateGift.giftImageUrl
    ) {
      nextBiggestGift = { ...nextBiggestGift, giftImageUrl: candidateGift.giftImageUrl };
    }
  }

  let nextBiggestCombo = base.biggestCombo;
  const candidateCombo = matchState.liveMetrics.biggestCombo;
  if (candidateCombo && candidateCombo.comboCount > 0) {
    if (!nextBiggestCombo || candidateCombo.comboCount > nextBiggestCombo.comboCount) {
      nextBiggestCombo = { ...candidateCombo };
    } else if (
      nextBiggestCombo &&
      candidateCombo.comboCount === nextBiggestCombo.comboCount &&
      candidateCombo.userKey === nextBiggestCombo.userKey &&
      !nextBiggestCombo.giftImageUrl &&
      candidateCombo.giftImageUrl
    ) {
      nextBiggestCombo = { ...nextBiggestCombo, giftImageUrl: candidateCombo.giftImageUrl };
    }
  }

  // Refresh latest nickname/avatar if weekly leaders are active in the current match
  let nextTopCoins = base.topCoinsWinner;
  if (nextTopCoins && matchState.participants[nextTopCoins.userKey]) {
    const p = matchState.participants[nextTopCoins.userKey];
    if (p.nickname !== nextTopCoins.nickname || (p.avatarUrl && p.avatarUrl !== nextTopCoins.avatarUrl)) {
      nextTopCoins = {
        ...nextTopCoins,
        nickname: p.nickname,
        avatarUrl: p.avatarUrl ?? nextTopCoins.avatarUrl,
      };
    }
  }

  let nextTopLikes = base.topLikesWinner;
  if (nextTopLikes && matchState.participants[nextTopLikes.userKey]) {
    const p = matchState.participants[nextTopLikes.userKey];
    if (p.nickname !== nextTopLikes.nickname || (p.avatarUrl && p.avatarUrl !== nextTopLikes.avatarUrl)) {
      nextTopLikes = {
        ...nextTopLikes,
        nickname: p.nickname,
        avatarUrl: p.avatarUrl ?? nextTopLikes.avatarUrl,
      };
    }
  }

  if (
    base === prevState &&
    nextBiggestGift === base.biggestGift &&
    nextBiggestCombo === base.biggestCombo &&
    nextTopCoins === base.topCoinsWinner &&
    nextTopLikes === base.topLikesWinner
  ) {
    return prevState;
  }

  return {
    ...base,
    topCoinsWinner: nextTopCoins,
    topLikesWinner: nextTopLikes,
    biggestGift: nextBiggestGift,
    biggestCombo: nextBiggestCombo,
  };
}

export function hasWeeklyTopData(state: BattleTikTokWeeklyTopState | null | undefined): boolean {
  if (!state) return false;
  return Boolean(
    state.topCoinsWinner ||
      state.topLikesWinner ||
      state.biggestGift ||
      state.biggestCombo ||
      Object.keys(state.coinsWinnersByUser || {}).length > 0 ||
      Object.keys(state.likesWinnersByUser || {}).length > 0,
  );
}

function sanitizeWinnerEntryMap(
  rawMap: unknown,
  fallbackNow: number,
): Record<string, BattleTikTokWeeklyWinnerEntry> {
  if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) return {};
  const entries: BattleTikTokWeeklyWinnerEntry[] = [];
  for (const [rawKey, rawVal] of Object.entries(rawMap as Record<string, unknown>)) {
    if (!rawVal || typeof rawVal !== 'object') continue;
    const obj = rawVal as Record<string, unknown>;
    const userKey = sanitizeShortText(obj.userKey ?? rawKey, 80).toLowerCase();
    if (!userKey) continue;
    const wins = sanitizeBoundedPositiveInt(obj.wins, 1_000_000);
    if (wins <= 0) continue;
    const nickname = sanitizeShortText(obj.nickname, 80) || userKey;
    const avatarUrl = sanitizeSafeHttpsUrl(obj.avatarUrl);
    const rawFirst = Number(obj.firstWinAt);
    const firstWinAt =
      Number.isFinite(rawFirst) && rawFirst > 0 ? Math.trunc(rawFirst) : fallbackNow;
    entries.push({
      userKey,
      nickname,
      avatarUrl,
      wins,
      firstWinAt,
    });
  }
  entries.sort((a, b) => b.wins - a.wins || a.firstWinAt - b.firstWinAt);
  const out: Record<string, BattleTikTokWeeklyWinnerEntry> = {};
  for (const entry of entries.slice(0, MAX_WEEKLY_USERS_PER_MAP)) {
    out[entry.userKey] = entry;
  }
  return out;
}

function sanitizeHeaderChampion(raw: unknown): BattleTikTokHeaderChampion | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const userKey = sanitizeShortText(obj.userKey, 80).toLowerCase();
  const wins = sanitizeBoundedPositiveInt(obj.wins, 1_000_000);
  if (!userKey || wins <= 0) return null;
  return {
    userKey,
    nickname: sanitizeShortText(obj.nickname, 80) || userKey,
    avatarUrl: sanitizeSafeHttpsUrl(obj.avatarUrl),
    wins,
  };
}

function sanitizeGiftRecord(raw: unknown): BattleTikTokLiveGiftRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const userKey = sanitizeShortText(obj.userKey, 80).toLowerCase();
  const coins = sanitizeBoundedPositiveInt(obj.coins, 100_000_000);
  if (!userKey || coins <= 0) return null;
  return {
    userKey,
    nickname: sanitizeShortText(obj.nickname, 80) || userKey,
    avatarUrl: sanitizeSafeHttpsUrl(obj.avatarUrl),
    giftName: sanitizeShortText(obj.giftName, 80) || 'Presente',
    giftImageUrl: sanitizeSafeHttpsUrl(obj.giftImageUrl),
    coins,
  };
}

function sanitizeComboRecord(raw: unknown): BattleTikTokLiveComboRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const userKey = sanitizeShortText(obj.userKey, 80).toLowerCase();
  const comboCount = sanitizeBoundedPositiveInt(obj.comboCount, 1_000_000);
  if (!userKey || comboCount <= 0) return null;
  return {
    userKey,
    nickname: sanitizeShortText(obj.nickname, 80) || userKey,
    avatarUrl: sanitizeSafeHttpsUrl(obj.avatarUrl),
    giftName: sanitizeShortText(obj.giftName, 80) || 'Presente',
    giftImageUrl: sanitizeSafeHttpsUrl(obj.giftImageUrl),
    comboCount,
  };
}

/**
 * Strictly validates and sanitizes an untrusted weekly ranking payload for a specific
 * bound TikTok handle and current Brazil ISO week. Automatically drops stale weeks or
 * mismatched handles so cross-account / cross-handle contamination is impossible.
 */
export function sanitizeWeeklyTopState(
  raw: unknown,
  boundUsername: string | null | undefined,
  nowMs: number = Date.now(),
): BattleTikTokWeeklyTopState {
  const normalizedHandle = normalizeBoundTikTokHandle(boundUsername);
  const empty = createEmptyWeeklyTopState(nowMs, normalizedHandle);
  if (!raw || typeof raw !== 'object') return empty;
  const obj = raw as Partial<BattleTikTokWeeklyTopState>;
  if (obj.weekKey !== empty.weekKey) {
    return empty;
  }

  const storedHandle = normalizeBoundTikTokHandle(obj.boundUsername ?? null);
  if (normalizedHandle && storedHandle && storedHandle !== normalizedHandle) {
    return empty;
  }

  const coinsWinnersByUser = sanitizeWinnerEntryMap(obj.coinsWinnersByUser, nowMs);
  const likesWinnersByUser = sanitizeWinnerEntryMap(obj.likesWinnersByUser, nowMs);
  const sanitizedTopCoins = sanitizeHeaderChampion(obj.topCoinsWinner);
  const sanitizedTopLikes = sanitizeHeaderChampion(obj.topLikesWinner);

  if (sanitizedTopCoins && !coinsWinnersByUser[sanitizedTopCoins.userKey]) {
    coinsWinnersByUser[sanitizedTopCoins.userKey] = {
      ...sanitizedTopCoins,
      firstWinAt: nowMs,
    };
  }
  if (sanitizedTopLikes && !likesWinnersByUser[sanitizedTopLikes.userKey]) {
    likesWinnersByUser[sanitizedTopLikes.userKey] = {
      ...sanitizedTopLikes,
      firstWinAt: nowMs,
    };
  }

  const creditedRoundKeys = Array.isArray(obj.creditedRoundKeys)
    ? Array.from(
        new Set(
          obj.creditedRoundKeys
            .map((k) => sanitizeShortText(k, 120))
            .filter(Boolean),
        ),
      ).slice(-MAX_CREDITED_KEYS)
    : [];

  const rawUpdatedAt = Number(obj.updatedAt);

  return {
    weekKey: empty.weekKey,
    ...(normalizedHandle ? { boundUsername: normalizedHandle } : {}),
    updatedAt:
      Number.isFinite(rawUpdatedAt) && rawUpdatedAt > 0 ? Math.trunc(rawUpdatedAt) : nowMs,
    coinsWinnersByUser,
    likesWinnersByUser,
    topCoinsWinner: resolveWeeklyLeader(coinsWinnersByUser, sanitizedTopCoins),
    topLikesWinner: resolveWeeklyLeader(likesWinnersByUser, sanitizedTopLikes),
    biggestGift: sanitizeGiftRecord(obj.biggestGift),
    biggestCombo: sanitizeComboRecord(obj.biggestCombo),
    creditedRoundKeys,
  };
}

function mergeWinnerMaps(
  baseMap: Record<string, BattleTikTokWeeklyWinnerEntry>,
  incomingMap: Record<string, BattleTikTokWeeklyWinnerEntry>,
): Record<string, BattleTikTokWeeklyWinnerEntry> {
  const merged: Record<string, BattleTikTokWeeklyWinnerEntry> = { ...baseMap };
  for (const [key, inc] of Object.entries(incomingMap)) {
    const prev = merged[key];
    if (!prev) {
      merged[key] = { ...inc };
    } else {
      merged[key] = {
        userKey: key,
        nickname: inc.nickname || prev.nickname,
        avatarUrl: inc.avatarUrl ?? prev.avatarUrl,
        wins: Math.max(prev.wins, inc.wins),
        firstWinAt: Math.min(prev.firstWinAt, inc.firstWinAt),
      };
    }
  }
  const sorted = Object.values(merged)
    .sort((a, b) => b.wins - a.wins || a.firstWinAt - b.firstWinAt)
    .slice(0, MAX_WEEKLY_USERS_PER_MAP);
  const bounded: Record<string, BattleTikTokWeeklyWinnerEntry> = {};
  for (const item of sorted) {
    bounded[item.userKey] = item;
  }
  return bounded;
}

function pickHigherGift(
  a: BattleTikTokLiveGiftRecord | null,
  b: BattleTikTokLiveGiftRecord | null,
): BattleTikTokLiveGiftRecord | null {
  if (!a) return b ? { ...b } : null;
  if (!b) return { ...a };
  if (b.coins > a.coins) return { ...b };
  if (a.coins > b.coins) return { ...a };
  return {
    ...a,
    nickname: b.nickname || a.nickname,
    avatarUrl: a.avatarUrl ?? b.avatarUrl,
    giftImageUrl: a.giftImageUrl ?? b.giftImageUrl,
  };
}

function pickHigherCombo(
  a: BattleTikTokLiveComboRecord | null,
  b: BattleTikTokLiveComboRecord | null,
): BattleTikTokLiveComboRecord | null {
  if (!a) return b ? { ...b } : null;
  if (!b) return { ...a };
  if (b.comboCount > a.comboCount) return { ...b };
  if (a.comboCount > b.comboCount) return { ...a };
  return {
    ...a,
    nickname: b.nickname || a.nickname,
    avatarUrl: a.avatarUrl ?? b.avatarUrl,
    giftImageUrl: a.giftImageUrl ?? b.giftImageUrl,
  };
}

/**
 * Monotonic, loss-proof merge between authoritative server state and incoming client state
 * for the same bound TikTok handle and Brazil ISO week. Guarantees reconnects, reloads,
 * or multi-tab sessions never downgrade wins, highest gift, or highest combo.
 */
export function mergeWeeklyTopStates(
  serverState: BattleTikTokWeeklyTopState | null | undefined,
  incomingState: BattleTikTokWeeklyTopState | null | undefined,
  boundUsername: string | null | undefined,
  nowMs: number = Date.now(),
): BattleTikTokWeeklyTopState {
  const normalizedHandle = normalizeBoundTikTokHandle(boundUsername);
  const safeServer = sanitizeWeeklyTopState(serverState, normalizedHandle, nowMs);
  const safeIncoming = sanitizeWeeklyTopState(incomingState, normalizedHandle, nowMs);

  const coinsWinnersByUser = mergeWinnerMaps(
    safeServer.coinsWinnersByUser,
    safeIncoming.coinsWinnersByUser,
  );
  const likesWinnersByUser = mergeWinnerMaps(
    safeServer.likesWinnersByUser,
    safeIncoming.likesWinnersByUser,
  );
  const creditedRoundKeys = Array.from(
    new Set([...safeServer.creditedRoundKeys, ...safeIncoming.creditedRoundKeys]),
  ).slice(-MAX_CREDITED_KEYS);

  const initialTopCoins =
    safeServer.topCoinsWinner && safeIncoming.topCoinsWinner
      ? safeIncoming.topCoinsWinner.wins > safeServer.topCoinsWinner.wins
        ? safeIncoming.topCoinsWinner
        : safeServer.topCoinsWinner
      : safeServer.topCoinsWinner ?? safeIncoming.topCoinsWinner;

  const initialTopLikes =
    safeServer.topLikesWinner && safeIncoming.topLikesWinner
      ? safeIncoming.topLikesWinner.wins > safeServer.topLikesWinner.wins
        ? safeIncoming.topLikesWinner
        : safeServer.topLikesWinner
      : safeServer.topLikesWinner ?? safeIncoming.topLikesWinner;

  return {
    weekKey: safeServer.weekKey,
    ...(normalizedHandle ? { boundUsername: normalizedHandle } : {}),
    updatedAt: nowMs,
    coinsWinnersByUser,
    likesWinnersByUser,
    topCoinsWinner: resolveWeeklyLeader(coinsWinnersByUser, initialTopCoins),
    topLikesWinner: resolveWeeklyLeader(likesWinnersByUser, initialTopLikes),
    biggestGift: pickHigherGift(safeServer.biggestGift, safeIncoming.biggestGift),
    biggestCombo: pickHigherCombo(safeServer.biggestCombo, safeIncoming.biggestCombo),
    creditedRoundKeys,
  };
}

export function buildWeeklyStorageKey(streamerUsername: string): string {
  const clean = normalizeBoundTikTokHandle(streamerUsername) || 'default';
  return `${WEEKLY_STORAGE_PREFIX}${clean}`;
}

export function loadWeeklyTopFromStorage(
  streamerUsername: string,
  nowMs: number = Date.now(),
): BattleTikTokWeeklyTopState {
  const normalizedHandle = normalizeBoundTikTokHandle(streamerUsername);
  const empty = createEmptyWeeklyTopState(nowMs, normalizedHandle);
  if (!normalizedHandle || typeof window === 'undefined') return empty;
  try {
    const raw = window.localStorage.getItem(buildWeeklyStorageKey(normalizedHandle));
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as unknown;
    return sanitizeWeeklyTopState(parsed, normalizedHandle, nowMs);
  } catch {
    return empty;
  }
}

export function saveWeeklyTopToStorage(
  streamerUsername: string,
  state: BattleTikTokWeeklyTopState,
): void {
  const normalizedHandle = normalizeBoundTikTokHandle(streamerUsername);
  if (!normalizedHandle || typeof window === 'undefined') return;
  try {
    const tagged: BattleTikTokWeeklyTopState = {
      ...state,
      boundUsername: normalizedHandle,
      updatedAt: Date.now(),
    };
    window.localStorage.setItem(buildWeeklyStorageKey(normalizedHandle), JSON.stringify(tagged));
  } catch {
    // ignore quota / private browsing errors
  }
}

export function clearWeeklyTopFromStorage(streamerUsername: string | null | undefined): void {
  const normalizedHandle = normalizeBoundTikTokHandle(streamerUsername);
  if (!normalizedHandle || typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(buildWeeklyStorageKey(normalizedHandle));
  } catch {
    // ignore storage access errors
  }
}
