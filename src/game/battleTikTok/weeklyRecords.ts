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

export interface BattleTikTokWeeklyAccumulatedEntry {
  userKey: string;
  nickname: string;
  avatarUrl: string | null;
  total: number;
  firstSeenAt: number;
}

/** Legacy key retained strictly for seamless migration of pre-weekly records */
export const ALL_TIME_MVP_KEY = 'ALL_TIME';

export interface BattleTikTokWeeklyTopState {
  /** Sunday-anchored Brazil week key ('YYYY-SUN-MM-DD'); resets automatically every Sunday 00:00 BRT */
  weekKey: string;
  /** Account ID (user.id) that owns this weekly ranking */
  accountId?: string | null;
  /** Optional informational TikTok handle (never used as ownership key) */
  boundUsername?: string | null;
  /** Last mutation timestamp (ms) */
  updatedAt?: number;
  /** Timestamp (ms) of the last authoritative Administrator override within the current week */
  adminUpdatedAt?: number;
  coinsWinnersByUser: Record<string, BattleTikTokWeeklyWinnerEntry>;
  likesWinnersByUser: Record<string, BattleTikTokWeeklyWinnerEntry>;
  /** Cumulative real coins sent per user during the current week (Top 10 weekly coins ranking) */
  coinsAccumulatedByUser?: Record<string, BattleTikTokWeeklyAccumulatedEntry>;
  /** Cumulative real likes sent per user during the current week (Top 10 weekly likes ranking) */
  likesAccumulatedByUser?: Record<string, BattleTikTokWeeklyAccumulatedEntry>;
  topCoinsWinner: BattleTikTokHeaderChampion | null;
  topLikesWinner: BattleTikTokHeaderChampion | null;
  biggestGift: BattleTikTokLiveGiftRecord | null;
  biggestCombo: BattleTikTokLiveComboRecord | null;
  /** Round keys already credited so re-renders never double-count the same resolved round */
  creditedRoundKeys: string[];
}

export interface BattleTikTokAdminMvpPatch {
  topCoinsWinner?: {
    userKey?: string;
    nickname: string;
    avatarUrl?: string | null;
    wins: number;
  } | null;
  topLikesWinner?: {
    userKey?: string;
    nickname: string;
    avatarUrl?: string | null;
    wins: number;
  } | null;
  biggestGift?: {
    userKey?: string;
    nickname: string;
    avatarUrl?: string | null;
    giftName: string;
    giftImageUrl?: string | null;
    coins: number;
    quantity?: number;
  } | null;
  biggestCombo?: {
    userKey?: string;
    nickname: string;
    avatarUrl?: string | null;
    giftName: string;
    giftImageUrl?: string | null;
    comboCount: number;
  } | null;
}

const WEEKLY_STORAGE_PREFIX = 'btt_weekly_top_account_v2:';
const MAX_CREDITED_KEYS = 80;
const MAX_WEEKLY_USERS_PER_MAP = 150;
const MAX_WEEKLY_ACCUMULATED_USERS = 250;

/**
 * Normalizes an account ID (user.id) for authoritative ranking ownership & storage scoping.
 * Returns null if empty, too long, or contains unsafe control/whitespace characters.
 */
export function normalizeRankingAccountId(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const clean = raw.trim();
  if (!clean || clean.length > 120) return null;
  if (/[\s\r\n\0]/.test(clean)) return null;
  return clean;
}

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

const SYNTHETIC_TEST_USER_KEY_RE =
  /^(jogador_(?:[1-9]|10)|jogador_teste_\d+|admin_tester|slot_.*|none_.*|empty_slot_.*)$/i;
const SYNTHETIC_TEST_NICKNAME_RE = /^(jogador\s+[a-d]|jogador\s+teste(?:\s+#?\d+)?|admin\s+tester)$/i;

/**
 * Identifies synthetic simulator / showcase demo identities that must NEVER
 * pollute or remain persisted inside real Battle TikTok rankings or MVPs.
 */
export function isSyntheticBattleTestIdentity(
  userKey: string | null | undefined,
  nickname?: string | null | undefined,
): boolean {
  const cleanKey = sanitizeShortText(userKey, 80).replace(/^@+/, '').toLowerCase();
  const cleanNick = sanitizeShortText(nickname, 80);
  if (cleanKey && SYNTHETIC_TEST_USER_KEY_RE.test(cleanKey)) {
    return true;
  }
  if (cleanNick && SYNTHETIC_TEST_NICKNAME_RE.test(cleanNick)) {
    return true;
  }
  return false;
}

/**
 * Checks whether a raw persisted weekly MVP object contains any synthetic test entry
 * that needs to be purged from storage/database.
 */
export function hasSyntheticTestDataInWeeklyTop(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Partial<BattleTikTokWeeklyTopState>;
  if (
    obj.topCoinsWinner &&
    isSyntheticBattleTestIdentity(obj.topCoinsWinner.userKey, obj.topCoinsWinner.nickname)
  ) {
    return true;
  }
  if (
    obj.topLikesWinner &&
    isSyntheticBattleTestIdentity(obj.topLikesWinner.userKey, obj.topLikesWinner.nickname)
  ) {
    return true;
  }
  if (
    obj.biggestGift &&
    isSyntheticBattleTestIdentity(obj.biggestGift.userKey, obj.biggestGift.nickname)
  ) {
    return true;
  }
  if (
    obj.biggestCombo &&
    isSyntheticBattleTestIdentity(obj.biggestCombo.userKey, obj.biggestCombo.nickname)
  ) {
    return true;
  }
  if (obj.coinsWinnersByUser && typeof obj.coinsWinnersByUser === 'object') {
    for (const [k, v] of Object.entries(obj.coinsWinnersByUser)) {
      if (isSyntheticBattleTestIdentity(v?.userKey ?? k, v?.nickname)) return true;
    }
  }
  if (obj.likesWinnersByUser && typeof obj.likesWinnersByUser === 'object') {
    for (const [k, v] of Object.entries(obj.likesWinnersByUser)) {
      if (isSyntheticBattleTestIdentity(v?.userKey ?? k, v?.nickname)) return true;
    }
  }
  if (obj.coinsAccumulatedByUser && typeof obj.coinsAccumulatedByUser === 'object') {
    for (const [k, v] of Object.entries(obj.coinsAccumulatedByUser)) {
      if (isSyntheticBattleTestIdentity(v?.userKey ?? k, v?.nickname)) return true;
    }
  }
  if (obj.likesAccumulatedByUser && typeof obj.likesAccumulatedByUser === 'object') {
    for (const [k, v] of Object.entries(obj.likesAccumulatedByUser)) {
      if (isSyntheticBattleTestIdentity(v?.userKey ?? k, v?.nickname)) return true;
    }
  }
  return false;
}

/**
 * Checks whether a raw persisted daily state object contains any synthetic test entry
 * that needs to be purged from storage/database.
 */
export function hasSyntheticTestDataInDailyState(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Partial<BattleTikTokDailyState>;
  if (
    obj.topCoinsWinner &&
    isSyntheticBattleTestIdentity(obj.topCoinsWinner.userKey, obj.topCoinsWinner.nickname)
  ) {
    return true;
  }
  if (
    obj.topLikesWinner &&
    isSyntheticBattleTestIdentity(obj.topLikesWinner.userKey, obj.topLikesWinner.nickname)
  ) {
    return true;
  }
  if (
    obj.roundCoinsChampion &&
    isSyntheticBattleTestIdentity(obj.roundCoinsChampion.userKey, obj.roundCoinsChampion.nickname)
  ) {
    return true;
  }
  if (
    obj.roundLikesChampion &&
    isSyntheticBattleTestIdentity(obj.roundLikesChampion.userKey, obj.roundLikesChampion.nickname)
  ) {
    return true;
  }
  if (
    obj.biggestGift &&
    isSyntheticBattleTestIdentity(obj.biggestGift.userKey, obj.biggestGift.nickname)
  ) {
    return true;
  }
  if (
    obj.biggestCombo &&
    isSyntheticBattleTestIdentity(obj.biggestCombo.userKey, obj.biggestCombo.nickname)
  ) {
    return true;
  }
  if (obj.participantsWins && typeof obj.participantsWins === 'object') {
    for (const [k, v] of Object.entries(obj.participantsWins)) {
      if (isSyntheticBattleTestIdentity(v?.userKey ?? k, v?.nickname)) return true;
    }
  }
  return false;
}

function getBrazilSundayStartUtcMs(nowMs: number = Date.now()): number {
  const brtDate = new Date(nowMs - 3 * 60 * 60 * 1000);
  const year = brtDate.getUTCFullYear();
  const month = brtDate.getUTCMonth();
  const day = brtDate.getUTCDate();
  const temp = new Date(Date.UTC(year, month, day));
  const dayOfWeek = temp.getUTCDay(); // Sunday = 0 .. Saturday = 6
  temp.setUTCDate(temp.getUTCDate() - dayOfWeek); // Anchor to Sunday 00:00 BRT
  return temp.getTime() + 3 * 60 * 60 * 1000;
}

/**
 * Legacy ISO-8601 week key (YYYY-WXX) in BRT (-03:00), retained strictly to recognize
 * and seamlessly migrate existing weekly records saved before the Sunday-anchored key rollout.
 */
export function getLegacyBrazilIsoWeekKey(nowMs: number = Date.now()): string {
  const brtDate = new Date(nowMs - 3 * 60 * 60 * 1000);
  const temp = new Date(
    Date.UTC(brtDate.getUTCFullYear(), brtDate.getUTCMonth(), brtDate.getUTCDate()),
  );
  const dayNum = temp.getUTCDay() || 7; // Mon=1 .. Sun=7
  temp.setUTCDate(temp.getUTCDate() + 4 - dayNum); // Thursday determines ISO week-year
  const yearStart = new Date(Date.UTC(temp.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((temp.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${temp.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

/**
 * Returns the Sunday-anchored week key (YYYY-SUN-MM-DD) in America/Sao_Paulo local time (-03:00)
 * so the weekly leaderboard ("MVPs da Semana") resets cleanly every Sunday at 00:00 BRT.
 */
export function getBrazilWeekKey(nowMs: number = Date.now()): string {
  // Shift UTC to BRT (-03:00) consistently across browsers & Node without DST ambiguity
  const brtDate = new Date(nowMs - 3 * 60 * 60 * 1000);
  const year = brtDate.getUTCFullYear();
  const month = brtDate.getUTCMonth();
  const day = brtDate.getUTCDate();

  const temp = new Date(Date.UTC(year, month, day));
  const dayOfWeek = temp.getUTCDay(); // Sunday = 0 .. Saturday = 6
  temp.setUTCDate(temp.getUTCDate() - dayOfWeek); // Anchor to Sunday 00:00 BRT
  const sunYear = temp.getUTCFullYear();
  const sunMonth = String(temp.getUTCMonth() + 1).padStart(2, '0');
  const sunDay = String(temp.getUTCDate()).padStart(2, '0');
  return `${sunYear}-SUN-${sunMonth}-${sunDay}`;
}

/**
 * Checks whether a persisted weekKey belongs to the current Sunday-anchored Brazil week.
 * Accepts both the canonical `YYYY-SUN-MM-DD` format and the legacy `YYYY-WXX` ISO key
 * corresponding to Monday–Saturday of this exact same week (and still expires cleanly
 * at Sunday 00:00 BRT when the next Sunday's Monday advances to W+1).
 */
export function isMatchingBrazilWeekKey(
  rawWeekKey: string | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  if (typeof rawWeekKey !== 'string' || !rawWeekKey.trim()) return false;
  const trimmed = rawWeekKey.trim();
  const canonicalKey = getBrazilWeekKey(nowMs);
  if (trimmed === canonicalKey) return true;
  const currentSundayStartMs = getBrazilSundayStartUtcMs(nowMs);
  const mondayOfCurrentWeekIsoKey = getLegacyBrazilIsoWeekKey(
    currentSundayStartMs + 24 * 60 * 60 * 1000,
  );
  return trimmed === mondayOfCurrentWeekIsoKey;
}

/**
 * Returns the calendar day key (YYYY-MM-DD) in America/Sao_Paulo (-03:00)
 * so daily champion frames (Lenda and Destaque), daily wins, daily round counter,
 * and daily biggest gift/combo expire cleanly only at 00:00 BRT when the day changes.
 */
export function getBrazilDayKey(nowMs: number = Date.now()): string {
  const brtDate = new Date(nowMs - 3 * 60 * 60 * 1000);
  const year = brtDate.getUTCFullYear();
  const month = String(brtDate.getUTCMonth() + 1).padStart(2, '0');
  const day = String(brtDate.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function isLegacyAllTimeFromCurrentWeek(
  rawWeekKey: string | null | undefined,
  rawUpdatedAt: unknown,
  nowMs: number,
): boolean {
  if (typeof rawWeekKey !== 'string' || rawWeekKey.trim() !== ALL_TIME_MVP_KEY) {
    return false;
  }
  const ts = Number(rawUpdatedAt);
  if (!Number.isFinite(ts) || ts <= 0) {
    // One-time migration for legacy ALL_TIME records lacking updatedAt
    return true;
  }
  return getBrazilWeekKey(ts) === getBrazilWeekKey(nowMs);
}

export function createEmptyWeeklyTopState(
  nowMs: number = Date.now(),
  accountId: string | null = null,
): BattleTikTokWeeklyTopState {
  const normalizedAccountId = normalizeRankingAccountId(accountId);
  return {
    weekKey: getBrazilWeekKey(nowMs),
    ...(normalizedAccountId ? { accountId: normalizedAccountId } : {}),
    updatedAt: nowMs,
    coinsWinnersByUser: {},
    likesWinnersByUser: {},
    coinsAccumulatedByUser: {},
    likesAccumulatedByUser: {},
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
    coinsAccumulatedByUser: {
      jogador_1: { userKey: 'jogador_1', nickname: 'JOGADOR A', avatarUrl: null, total: 4850, firstSeenAt: nowMs - 100_000 },
      jogador_2: { userKey: 'jogador_2', nickname: 'JOGADOR B', avatarUrl: null, total: 3620, firstSeenAt: nowMs - 95_000 },
      jogador_3: { userKey: 'jogador_3', nickname: 'JOGADOR C', avatarUrl: null, total: 2410, firstSeenAt: nowMs - 90_000 },
      jogador_4: { userKey: 'jogador_4', nickname: 'JOGADOR D', avatarUrl: null, total: 1890, firstSeenAt: nowMs - 85_000 },
      jogador_5: { userKey: 'jogador_5', nickname: 'JOGADOR E', avatarUrl: null, total: 1340, firstSeenAt: nowMs - 80_000 },
    },
    likesAccumulatedByUser: {
      jogador_2: { userKey: 'jogador_2', nickname: 'JOGADOR B', avatarUrl: null, total: 28400, firstSeenAt: nowMs - 100_000 },
      jogador_1: { userKey: 'jogador_1', nickname: 'JOGADOR A', avatarUrl: null, total: 21750, firstSeenAt: nowMs - 95_000 },
      jogador_4: { userKey: 'jogador_4', nickname: 'JOGADOR D', avatarUrl: null, total: 16200, firstSeenAt: nowMs - 90_000 },
      jogador_3: { userKey: 'jogador_3', nickname: 'JOGADOR C', avatarUrl: null, total: 11850, firstSeenAt: nowMs - 85_000 },
      jogador_5: { userKey: 'jogador_5', nickname: 'JOGADOR E', avatarUrl: null, total: 8900, firstSeenAt: nowMs - 80_000 },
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

/**
 * Ensures the weekly ranking state belongs to the current Sunday-anchored Brazil week
 * (`YYYY-SUN-MM-DD`). Automatically resets all weekly records (champions, biggest gift,
 * biggest combo, and cumulative Top 10 coins/likes) when the week rolls over every
 * Sunday at 00:00 BRT.
 */
export function ensureCurrentWeek(
  state: BattleTikTokWeeklyTopState,
  nowMs: number = Date.now(),
): BattleTikTokWeeklyTopState {
  const canonicalKey = getBrazilWeekKey(nowMs);
  if (state.weekKey === canonicalKey) {
    return state;
  }
  if (
    isMatchingBrazilWeekKey(state.weekKey, nowMs) ||
    isLegacyAllTimeFromCurrentWeek(state.weekKey, state.updatedAt, nowMs)
  ) {
    return {
      ...state,
      weekKey: canonicalKey,
      coinsAccumulatedByUser: state.coinsAccumulatedByUser ?? {},
      likesAccumulatedByUser: state.likesAccumulatedByUser ?? {},
    };
  }
  return createEmptyWeeklyTopState(nowMs, state.accountId ?? null);
}

function trimAccumulatedMap(
  map: Record<string, BattleTikTokWeeklyAccumulatedEntry>,
): Record<string, BattleTikTokWeeklyAccumulatedEntry> {
  const entries = Object.values(map);
  if (entries.length <= MAX_WEEKLY_ACCUMULATED_USERS) return map;
  entries.sort((a, b) => b.total - a.total || a.firstSeenAt - b.firstSeenAt);
  const bounded: Record<string, BattleTikTokWeeklyAccumulatedEntry> = {};
  for (const item of entries.slice(0, MAX_WEEKLY_ACCUMULATED_USERS)) {
    bounded[item.userKey] = item;
  }
  return bounded;
}

/**
 * Adds real cumulative coins and/or likes deltas for a participant into the current week's
 * Top 10 accumulated rankings. Automatically resets on Sunday 00:00 BRT and strictly
 * rejects synthetic test/demo identities.
 */
export function recordWeeklyAccumulatedDelta(
  prevState: BattleTikTokWeeklyTopState,
  params: {
    userKey: string;
    nickname: string;
    avatarUrl: string | null;
    coinsDelta?: number;
    likesDelta?: number;
    nowMs?: number;
  },
): BattleTikTokWeeklyTopState {
  const nowMs = params.nowMs ?? Date.now();
  const base = ensureCurrentWeek(prevState, nowMs);
  const cleanKey = sanitizeShortText(params.userKey, 80).replace(/^@+/, '').toLowerCase();
  const cleanNick = sanitizeShortText(params.nickname, 80) || cleanKey;
  if (!cleanKey || isSyntheticBattleTestIdentity(cleanKey, cleanNick)) {
    return base;
  }

  const coinsDelta = sanitizeBoundedPositiveInt(params.coinsDelta ?? 0, 100_000_000);
  const likesDelta = sanitizeBoundedPositiveInt(params.likesDelta ?? 0, 100_000_000);
  if (coinsDelta <= 0 && likesDelta <= 0) {
    return base;
  }

  const safeAvatar = sanitizeSafeHttpsUrl(params.avatarUrl);
  let nextCoinsAcc = base.coinsAccumulatedByUser ?? {};
  let nextLikesAcc = base.likesAccumulatedByUser ?? {};

  if (coinsDelta > 0) {
    const existing = nextCoinsAcc[cleanKey];
    nextCoinsAcc = trimAccumulatedMap({
      ...nextCoinsAcc,
      [cleanKey]: {
        userKey: cleanKey,
        nickname: cleanNick,
        avatarUrl: safeAvatar ?? existing?.avatarUrl ?? null,
        total: Math.min(1_000_000_000, (existing?.total ?? 0) + coinsDelta),
        firstSeenAt: existing?.firstSeenAt ?? nowMs,
      },
    });
  }

  if (likesDelta > 0) {
    const existing = nextLikesAcc[cleanKey];
    nextLikesAcc = trimAccumulatedMap({
      ...nextLikesAcc,
      [cleanKey]: {
        userKey: cleanKey,
        nickname: cleanNick,
        avatarUrl: safeAvatar ?? existing?.avatarUrl ?? null,
        total: Math.min(1_000_000_000, (existing?.total ?? 0) + likesDelta),
        firstSeenAt: existing?.firstSeenAt ?? nowMs,
      },
    });
  }

  return {
    ...base,
    updatedAt: nowMs,
    coinsAccumulatedByUser: nextCoinsAcc,
    likesAccumulatedByUser: nextLikesAcc,
  };
}

/**
 * Returns the sorted Top 10 list for a cumulative weekly ranking (coins or likes).
 */
export function buildWeeklyAccumulatedTop10(
  entriesMap: Record<string, BattleTikTokWeeklyAccumulatedEntry> | null | undefined,
  options?: { allowShowcaseDemo?: boolean },
): BattleTikTokWeeklyAccumulatedEntry[] {
  if (!entriesMap || typeof entriesMap !== 'object') return [];
  const allowDemo = Boolean(options?.allowShowcaseDemo);
  return Object.values(entriesMap)
    .filter((entry) => {
      if (!entry || !entry.userKey || entry.total <= 0) return false;
      if (!allowDemo && isSyntheticBattleTestIdentity(entry.userKey, entry.nickname)) return false;
      return true;
    })
    .sort(
      (a, b) =>
        b.total - a.total ||
        a.firstSeenAt - b.firstSeenAt ||
        a.userKey.localeCompare(b.userKey),
    )
    .slice(0, 10);
}

/**
 * Produces a lightweight weekly ranking payload for real-time Studio -> Browser Source
 * SSE mirroring. Keeps the top 15 accumulated coins/likes entries and top 10 winner entries
 * so high-traffic lives (hundreds of viewers) remain < 3 KB per frame while full maps stay
 * persisted locally and in the database.
 */
export function buildCompactMirrorWeeklyTop(
  state: BattleTikTokWeeklyTopState,
): BattleTikTokWeeklyTopState {
  const compactAcc = (
    map: Record<string, BattleTikTokWeeklyAccumulatedEntry> | undefined,
  ): Record<string, BattleTikTokWeeklyAccumulatedEntry> => {
    if (!map) return {};
    const top = Object.values(map)
      .filter((entry) => entry && entry.userKey && entry.total > 0)
      .sort(
        (a, b) =>
          b.total - a.total ||
          a.firstSeenAt - b.firstSeenAt ||
          a.userKey.localeCompare(b.userKey),
      )
      .slice(0, 15);
    const out: Record<string, BattleTikTokWeeklyAccumulatedEntry> = {};
    for (const item of top) {
      out[item.userKey] = item;
    }
    return out;
  };

  const compactWinners = (
    map: Record<string, BattleTikTokWeeklyWinnerEntry> | undefined,
  ): Record<string, BattleTikTokWeeklyWinnerEntry> => {
    if (!map) return {};
    const top = Object.values(map)
      .filter((entry) => entry && entry.userKey && entry.wins > 0)
      .sort((a, b) => b.wins - a.wins || a.firstWinAt - b.firstWinAt)
      .slice(0, 10);
    const out: Record<string, BattleTikTokWeeklyWinnerEntry> = {};
    for (const item of top) {
      out[item.userKey] = item;
    }
    return out;
  };

  return {
    weekKey: state.weekKey,
    ...(state.accountId ? { accountId: state.accountId } : {}),
    ...(state.boundUsername ? { boundUsername: state.boundUsername } : {}),
    ...(typeof state.updatedAt === 'number' ? { updatedAt: state.updatedAt } : {}),
    ...(typeof state.adminUpdatedAt === 'number' ? { adminUpdatedAt: state.adminUpdatedAt } : {}),
    coinsWinnersByUser: compactWinners(state.coinsWinnersByUser),
    likesWinnersByUser: compactWinners(state.likesWinnersByUser),
    coinsAccumulatedByUser: compactAcc(state.coinsAccumulatedByUser),
    likesAccumulatedByUser: compactAcc(state.likesAccumulatedByUser),
    topCoinsWinner: state.topCoinsWinner,
    topLikesWinner: state.topLikesWinner,
    biggestGift: state.biggestGift,
    biggestCombo: state.biggestCombo,
    creditedRoundKeys: [],
  };
}

export interface WeeklySessionTotalsEntry {
  coins: number;
  likes: number;
}

export interface WeeklySessionDeltaItem {
  userKey: string;
  nickname: string;
  avatarUrl: string | null;
  coinsDelta: number;
  likesDelta: number;
}

const WEEKLY_SESSION_FLOOR_PREFIX = 'btt_weekly_session_floor_v1:';

export function loadWeeklySessionFloor(
  accountId: string | null | undefined,
  nowMs: number = Date.now(),
): Map<string, WeeklySessionTotalsEntry> {
  const map = new Map<string, WeeklySessionTotalsEntry>();
  const cleanAccountId = normalizeRankingAccountId(accountId);
  if (!cleanAccountId || typeof window === 'undefined') return map;
  try {
    const raw = window.sessionStorage.getItem(`${WEEKLY_SESSION_FLOOR_PREFIX}${cleanAccountId}`);
    if (!raw) return map;
    const parsed = JSON.parse(raw) as {
      dayKey?: string;
      weekKey?: string;
      totals?: Record<string, { coins?: number; likes?: number }>;
    } | null;
    if (
      !parsed ||
      parsed.dayKey !== getBrazilDayKey(nowMs) ||
      parsed.weekKey !== getBrazilWeekKey(nowMs) ||
      !parsed.totals ||
      typeof parsed.totals !== 'object'
    ) {
      return map;
    }
    for (const [key, val] of Object.entries(parsed.totals)) {
      if (!val || typeof val !== 'object') continue;
      const coins = Math.max(0, Math.trunc(Number(val.coins) || 0));
      const likes = Math.max(0, Math.trunc(Number(val.likes) || 0));
      if (coins > 0 || likes > 0) {
        map.set(key, { coins, likes });
      }
    }
  } catch {
    // ignore private browsing / sessionStorage restrictions
  }
  return map;
}

export function saveWeeklySessionFloor(
  accountId: string | null | undefined,
  totalsMap: Map<string, WeeklySessionTotalsEntry>,
  nowMs: number = Date.now(),
): void {
  const cleanAccountId = normalizeRankingAccountId(accountId);
  if (!cleanAccountId || typeof window === 'undefined') return;
  try {
    const entries = Array.from(totalsMap.entries())
      .filter(([, v]) => v.coins > 0 || v.likes > 0)
      .slice(-MAX_WEEKLY_ACCUMULATED_USERS);
    const totals: Record<string, WeeklySessionTotalsEntry> = {};
    for (const [k, v] of entries) {
      totals[k] = { coins: Math.max(0, Math.trunc(v.coins)), likes: Math.max(0, Math.trunc(v.likes)) };
    }
    window.sessionStorage.setItem(
      `${WEEKLY_SESSION_FLOOR_PREFIX}${cleanAccountId}`,
      JSON.stringify({
        dayKey: getBrazilDayKey(nowMs),
        weekKey: getBrazilWeekKey(nowMs),
        totals,
      }),
    );
  } catch {
    // ignore storage quota / private browsing errors
  }
}

export function clearWeeklySessionFloor(accountId: string | null | undefined): void {
  const cleanAccountId = normalizeRankingAccountId(accountId);
  if (!cleanAccountId || typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(`${WEEKLY_SESSION_FLOOR_PREFIX}${cleanAccountId}`);
  } catch {
    // ignore storage errors
  }
}

/**
 * Computes exact, reload-safe weekly cumulative coin/like deltas from `participants`.
 * - Tracks per-user session totals monotonically in `accounted` (mutated in place).
 * - On first encounter of a user after mount/F5 reload (`!prev`), caps the initial delta
 *   using `existingWeeklyTop` and `sessionFloor` so mid-live refreshes or weekly resets
 *   NEVER double-count already-persisted session coins/likes, while brand-new live scores
 *   or deltas earned during a reload are still credited accurately.
 */
export function computeWeeklySessionDeltas(params: {
  participants: Record<
    string,
    {
      userKey?: string;
      uniqueId?: string;
      nickname?: string;
      avatarUrl?: string | null;
      totalCoins?: number;
      totalLikes?: number;
    }
  >;
  accounted: Map<string, WeeklySessionTotalsEntry>;
  existingWeeklyTop: BattleTikTokWeeklyTopState;
  sessionFloor?: Map<string, WeeklySessionTotalsEntry>;
  isInitialSnapshotHydration?: boolean;
}): WeeklySessionDeltaItem[] {
  const deltas: WeeklySessionDeltaItem[] = [];
  const { participants, accounted, existingWeeklyTop, sessionFloor, isInitialSnapshotHydration } =
    params;

  for (const [rawKey, p] of Object.entries(participants)) {
    const userKey = p.userKey || rawKey;
    const normKey = sanitizeShortText(userKey, 80).replace(/^@+/, '').toLowerCase();
    const currCoins = Math.max(0, Math.trunc(p.totalCoins || 0));
    const currLikes = Math.max(0, Math.trunc(p.totalLikes || 0));
    const prev = accounted.get(rawKey);

    if (!prev) {
      accounted.set(rawKey, { coins: currCoins, likes: currLikes });
      if (currCoins > 0 || currLikes > 0) {
        const floorEntry = sessionFloor?.get(rawKey) ?? (normKey ? sessionFloor?.get(normKey) : undefined);
        const alreadyWeeklyCoins =
          existingWeeklyTop.coinsAccumulatedByUser?.[normKey]?.total ?? 0;
        const alreadyWeeklyLikes =
          existingWeeklyTop.likesAccumulatedByUser?.[normKey]?.total ?? 0;

        // If hydrating an existing server snapshot on mount/reload, never re-credit totals
        // already reflected in the weekly ranking or saved session floor.
        const baselineCoins = isInitialSnapshotHydration
          ? Math.max(floorEntry?.coins ?? 0, alreadyWeeklyCoins)
          : floorEntry && currCoins <= floorEntry.coins
            ? currCoins
            : 0;
        const baselineLikes = isInitialSnapshotHydration
          ? Math.max(floorEntry?.likes ?? 0, alreadyWeeklyLikes)
          : floorEntry && currLikes <= floorEntry.likes
            ? currLikes
            : 0;

        const coinsDelta = currCoins > baselineCoins ? currCoins - baselineCoins : 0;
        const likesDelta = currLikes > baselineLikes ? currLikes - baselineLikes : 0;

        if (coinsDelta > 0 || likesDelta > 0) {
          deltas.push({
            userKey,
            nickname: p.nickname || p.uniqueId || rawKey,
            avatarUrl: p.avatarUrl ?? null,
            coinsDelta,
            likesDelta,
          });
        }
      }
    } else {
      const coinsDelta = currCoins > prev.coins ? currCoins - prev.coins : 0;
      const likesDelta = currLikes > prev.likes ? currLikes - prev.likes : 0;
      if (currCoins !== prev.coins || currLikes !== prev.likes) {
        accounted.set(rawKey, { coins: currCoins, likes: currLikes });
      }
      if (coinsDelta > 0 || likesDelta > 0) {
        deltas.push({
          userKey,
          nickname: p.nickname || p.uniqueId || rawKey,
          avatarUrl: p.avatarUrl ?? null,
          coinsDelta,
          likesDelta,
        });
      }
    }
  }

  return deltas;
}

/**
 * Credits a resolved Battle TikTok round's winners into the weekly ranking.
 * High-Water-Mark Rule:
 * - On the day a user enters the weekly ranking, each daily win increases their dailyWins (1, 2, 3...)
 *   and updates their weekly record accordingly.
 * - On subsequent days within the same week, if the user already holds a weekly record (e.g. 3 wins from yesterday),
 *   winning 1, 2, or 3 rounds today does NOT add +1 on top of yesterday's 3. Instead, the user must surpass
 *   their own weekly win count within today's daily wins (e.g. reaching 4 wins today) for their weekly win count
 *   to increase to 4. Until surpassed, they retain their weekly record and emblem.
 */
export function recordWeeklyRoundVictory(
  prevState: BattleTikTokWeeklyTopState,
  params: {
    roundCreditKey: string;
    coinsWinner: {
      userKey: string;
      nickname: string;
      avatarUrl: string | null;
      dailyWins?: number;
    } | null;
    likesWinner: {
      userKey: string;
      nickname: string;
      avatarUrl: string | null;
      dailyWins?: number;
    } | null;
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

  if (
    params.coinsWinner &&
    params.coinsWinner.userKey &&
    !isSyntheticBattleTestIdentity(params.coinsWinner.userKey, params.coinsWinner.nickname)
  ) {
    const k = params.coinsWinner.userKey;
    const existing = nextCoinsMap[k];
    const existingWins = existing?.wins ?? 0;
    const nextWins =
      typeof params.coinsWinner.dailyWins === 'number' && Number.isFinite(params.coinsWinner.dailyWins)
        ? Math.max(existingWins, Math.max(1, Math.trunc(params.coinsWinner.dailyWins)))
        : existingWins + 1;
    nextCoinsMap[k] = {
      userKey: k,
      nickname: params.coinsWinner.nickname,
      avatarUrl: params.coinsWinner.avatarUrl ?? existing?.avatarUrl ?? null,
      wins: nextWins,
      firstWinAt: existing?.firstWinAt ?? nowMs,
    };
  }

  if (
    params.likesWinner &&
    params.likesWinner.userKey &&
    !isSyntheticBattleTestIdentity(params.likesWinner.userKey, params.likesWinner.nickname)
  ) {
    const k = params.likesWinner.userKey;
    const existing = nextLikesMap[k];
    const existingWins = existing?.wins ?? 0;
    const nextWins =
      typeof params.likesWinner.dailyWins === 'number' && Number.isFinite(params.likesWinner.dailyWins)
        ? Math.max(existingWins, Math.max(1, Math.trunc(params.likesWinner.dailyWins)))
        : existingWins + 1;
    nextLikesMap[k] = {
      userKey: k,
      nickname: params.likesWinner.nickname,
      avatarUrl: params.likesWinner.avatarUrl ?? existing?.avatarUrl ?? null,
      wins: nextWins,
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
  if (
    candidateGift &&
    candidateGift.coins > 0 &&
    !isSyntheticBattleTestIdentity(candidateGift.userKey, candidateGift.nickname)
  ) {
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
  if (
    candidateCombo &&
    candidateCombo.comboCount > 0 &&
    !isSyntheticBattleTestIdentity(candidateCombo.userKey, candidateCombo.nickname)
  ) {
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
      Object.keys(state.likesWinnersByUser || {}).length > 0 ||
      Object.keys(state.coinsAccumulatedByUser || {}).length > 0 ||
      Object.keys(state.likesAccumulatedByUser || {}).length > 0,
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
    if (isSyntheticBattleTestIdentity(userKey, nickname)) continue;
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

function sanitizeAccumulatedEntryMap(
  rawMap: unknown,
  fallbackNow: number,
): Record<string, BattleTikTokWeeklyAccumulatedEntry> {
  if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) return {};
  const entries: BattleTikTokWeeklyAccumulatedEntry[] = [];
  for (const [rawKey, rawVal] of Object.entries(rawMap as Record<string, unknown>)) {
    if (!rawVal || typeof rawVal !== 'object') continue;
    const obj = rawVal as Record<string, unknown>;
    const userKey = sanitizeShortText(obj.userKey ?? rawKey, 80).replace(/^@+/, '').toLowerCase();
    if (!userKey) continue;
    const total = sanitizeBoundedPositiveInt(obj.total, 1_000_000_000);
    if (total <= 0) continue;
    const nickname = sanitizeShortText(obj.nickname, 80) || userKey;
    if (isSyntheticBattleTestIdentity(userKey, nickname)) continue;
    const avatarUrl = sanitizeSafeHttpsUrl(obj.avatarUrl);
    const rawFirst = Number(obj.firstSeenAt);
    const firstSeenAt =
      Number.isFinite(rawFirst) && rawFirst > 0 ? Math.trunc(rawFirst) : fallbackNow;
    entries.push({
      userKey,
      nickname,
      avatarUrl,
      total,
      firstSeenAt,
    });
  }
  entries.sort((a, b) => b.total - a.total || a.firstSeenAt - b.firstSeenAt);
  const out: Record<string, BattleTikTokWeeklyAccumulatedEntry> = {};
  for (const entry of entries.slice(0, MAX_WEEKLY_ACCUMULATED_USERS)) {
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
  const nickname = sanitizeShortText(obj.nickname, 80) || userKey;
  if (isSyntheticBattleTestIdentity(userKey, nickname)) return null;
  return {
    userKey,
    nickname,
    avatarUrl: sanitizeSafeHttpsUrl(obj.avatarUrl),
    wins,
  };
}

function sanitizeGiftRecord(raw: unknown): BattleTikTokLiveGiftRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const nickname = sanitizeShortText(obj.nickname, 80);
  const userKey = sanitizeShortText(obj.userKey ?? nickname, 80).replace(/^@+/, '').toLowerCase();
  const coins = sanitizeBoundedPositiveInt(obj.coins, 100_000_000);
  if (!userKey || coins <= 0) return null;
  if (isSyntheticBattleTestIdentity(userKey, nickname)) return null;
  const quantity = sanitizeBoundedPositiveInt(obj.quantity, 1_000_000);
  return {
    userKey,
    nickname: nickname || userKey,
    avatarUrl: sanitizeSafeHttpsUrl(obj.avatarUrl),
    giftName: sanitizeShortText(obj.giftName, 80) || 'Presente',
    giftImageUrl: sanitizeSafeHttpsUrl(obj.giftImageUrl),
    coins,
    ...(quantity > 0 ? { quantity } : {}),
  };
}

function sanitizeComboRecord(raw: unknown): BattleTikTokLiveComboRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const nickname = sanitizeShortText(obj.nickname, 80);
  const userKey = sanitizeShortText(obj.userKey ?? nickname, 80).replace(/^@+/, '').toLowerCase();
  const comboCount = sanitizeBoundedPositiveInt(obj.comboCount, 1_000_000);
  if (!userKey || comboCount <= 0) return null;
  if (isSyntheticBattleTestIdentity(userKey, nickname)) return null;
  return {
    userKey,
    nickname: nickname || userKey,
    avatarUrl: sanitizeSafeHttpsUrl(obj.avatarUrl),
    giftName: sanitizeShortText(obj.giftName, 80) || 'Presente',
    giftImageUrl: sanitizeSafeHttpsUrl(obj.giftImageUrl),
    comboCount,
  };
}

/**
 * Strictly validates and sanitizes an untrusted weekly ranking payload for a specific
 * account ID. Enforces Sunday 00:00 BRT weekly rollover, strict cross-account isolation,
 * synthetic test filtering, and HTTPS-only image URLs.
 */
export function sanitizeWeeklyTopState(
  raw: unknown,
  accountId: string | null | undefined,
  nowMs: number = Date.now(),
): BattleTikTokWeeklyTopState {
  const normalizedAccountId = normalizeRankingAccountId(accountId);
  const empty = createEmptyWeeklyTopState(nowMs, normalizedAccountId);
  if (!raw || typeof raw !== 'object') return empty;
  const obj = raw as Partial<BattleTikTokWeeklyTopState>;

  const isCurrentWeek =
    isMatchingBrazilWeekKey(obj.weekKey, nowMs) ||
    isLegacyAllTimeFromCurrentWeek(obj.weekKey, obj.updatedAt, nowMs);
  if (!isCurrentWeek) {
    return empty;
  }

  const storedAccountId = normalizeRankingAccountId(obj.accountId ?? null);
  if (normalizedAccountId && storedAccountId && storedAccountId !== normalizedAccountId) {
    return empty;
  }

  const coinsWinnersByUser = sanitizeWinnerEntryMap(obj.coinsWinnersByUser, nowMs);
  const likesWinnersByUser = sanitizeWinnerEntryMap(obj.likesWinnersByUser, nowMs);
  const coinsAccumulatedByUser = sanitizeAccumulatedEntryMap(obj.coinsAccumulatedByUser, nowMs);
  const likesAccumulatedByUser = sanitizeAccumulatedEntryMap(obj.likesAccumulatedByUser, nowMs);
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
  const rawAdminUpdatedAt = Number(obj.adminUpdatedAt);

  return {
    weekKey: empty.weekKey,
    ...(normalizedAccountId ? { accountId: normalizedAccountId } : {}),
    updatedAt:
      Number.isFinite(rawUpdatedAt) && rawUpdatedAt > 0 ? Math.trunc(rawUpdatedAt) : nowMs,
    ...(Number.isFinite(rawAdminUpdatedAt) && rawAdminUpdatedAt > 0
      ? { adminUpdatedAt: Math.trunc(rawAdminUpdatedAt) }
      : {}),
    coinsWinnersByUser,
    likesWinnersByUser,
    coinsAccumulatedByUser,
    likesAccumulatedByUser,
    topCoinsWinner: resolveWeeklyLeader(coinsWinnersByUser, sanitizedTopCoins),
    topLikesWinner: resolveWeeklyLeader(likesWinnersByUser, sanitizedTopLikes),
    biggestGift: sanitizeGiftRecord(obj.biggestGift),
    biggestCombo: sanitizeComboRecord(obj.biggestCombo),
    creditedRoundKeys,
  };
}

/**
 * Authoritative Administrator edit for All-Time MVPs.
 * Allows setting, lowering, replacing, or clearing (null) any of the 4 MVP slots
 * (Campeão de Moedas, Campeão de Curtidas, Maior Presente, Top Combo) while stamping
 * adminUpdatedAt so stale client states cannot overwrite the admin's changes.
 */
export function applyAdminMvpEdit(
  prevState: BattleTikTokWeeklyTopState | null | undefined,
  patch: BattleTikTokAdminMvpPatch,
  accountId: string | null | undefined,
  nowMs: number = Date.now(),
): BattleTikTokWeeklyTopState {
  const normalizedAccountId = normalizeRankingAccountId(accountId);
  const base = sanitizeWeeklyTopState(prevState, normalizedAccountId, nowMs);

  let nextCoinsMap = { ...base.coinsWinnersByUser };
  let nextTopCoins = base.topCoinsWinner;
  if (patch.topCoinsWinner !== undefined) {
    if (patch.topCoinsWinner === null) {
      nextCoinsMap = {};
      nextTopCoins = null;
    } else {
      const nickname = sanitizeShortText(patch.topCoinsWinner.nickname, 80);
      const userKey = sanitizeShortText(
        patch.topCoinsWinner.userKey || nickname,
        80,
      )
        .replace(/^@+/, '')
        .toLowerCase();
      const wins = sanitizeBoundedPositiveInt(patch.topCoinsWinner.wins, 1_000_000);
      if (userKey && wins > 0) {
        const safeChampion: BattleTikTokHeaderChampion = {
          userKey,
          nickname: nickname || userKey,
          avatarUrl: sanitizeSafeHttpsUrl(patch.topCoinsWinner.avatarUrl),
          wins,
        };
        // Rebuild map so no older higher-win entry immediately overrides the admin's chosen MVP
        nextCoinsMap = {
          [userKey]: {
            ...safeChampion,
            firstWinAt: base.coinsWinnersByUser[userKey]?.firstWinAt ?? nowMs,
          },
        };
        nextTopCoins = safeChampion;
      } else {
        nextCoinsMap = {};
        nextTopCoins = null;
      }
    }
  }

  let nextLikesMap = { ...base.likesWinnersByUser };
  let nextTopLikes = base.topLikesWinner;
  if (patch.topLikesWinner !== undefined) {
    if (patch.topLikesWinner === null) {
      nextLikesMap = {};
      nextTopLikes = null;
    } else {
      const nickname = sanitizeShortText(patch.topLikesWinner.nickname, 80);
      const userKey = sanitizeShortText(
        patch.topLikesWinner.userKey || nickname,
        80,
      )
        .replace(/^@+/, '')
        .toLowerCase();
      const wins = sanitizeBoundedPositiveInt(patch.topLikesWinner.wins, 1_000_000);
      if (userKey && wins > 0) {
        const safeChampion: BattleTikTokHeaderChampion = {
          userKey,
          nickname: nickname || userKey,
          avatarUrl: sanitizeSafeHttpsUrl(patch.topLikesWinner.avatarUrl),
          wins,
        };
        nextLikesMap = {
          [userKey]: {
            ...safeChampion,
            firstWinAt: base.likesWinnersByUser[userKey]?.firstWinAt ?? nowMs,
          },
        };
        nextTopLikes = safeChampion;
      } else {
        nextLikesMap = {};
        nextTopLikes = null;
      }
    }
  }

  let nextBiggestGift = base.biggestGift;
  if (patch.biggestGift !== undefined) {
    nextBiggestGift =
      patch.biggestGift === null ? null : sanitizeGiftRecord(patch.biggestGift);
  }

  let nextBiggestCombo = base.biggestCombo;
  if (patch.biggestCombo !== undefined) {
    nextBiggestCombo =
      patch.biggestCombo === null ? null : sanitizeComboRecord(patch.biggestCombo);
  }

  return {
    weekKey: getBrazilWeekKey(nowMs),
    ...(normalizedAccountId ? { accountId: normalizedAccountId } : {}),
    updatedAt: nowMs,
    adminUpdatedAt: nowMs,
    coinsWinnersByUser: nextCoinsMap,
    likesWinnersByUser: nextLikesMap,
    coinsAccumulatedByUser: base.coinsAccumulatedByUser ?? {},
    likesAccumulatedByUser: base.likesAccumulatedByUser ?? {},
    topCoinsWinner: nextTopCoins,
    topLikesWinner: nextTopLikes,
    biggestGift: nextBiggestGift,
    biggestCombo: nextBiggestCombo,
    creditedRoundKeys: base.creditedRoundKeys,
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

function mergeAccumulatedMaps(
  baseMap: Record<string, BattleTikTokWeeklyAccumulatedEntry> | undefined,
  incomingMap: Record<string, BattleTikTokWeeklyAccumulatedEntry> | undefined,
): Record<string, BattleTikTokWeeklyAccumulatedEntry> {
  const merged: Record<string, BattleTikTokWeeklyAccumulatedEntry> = { ...(baseMap ?? {}) };
  for (const [key, inc] of Object.entries(incomingMap ?? {})) {
    const prev = merged[key];
    if (!prev) {
      merged[key] = { ...inc };
    } else {
      merged[key] = {
        userKey: key,
        nickname: inc.nickname || prev.nickname,
        avatarUrl: inc.avatarUrl ?? prev.avatarUrl,
        total: Math.max(prev.total, inc.total),
        firstSeenAt: Math.min(prev.firstSeenAt, inc.firstSeenAt),
      };
    }
  }
  return trimAccumulatedMap(merged);
}

/**
 * Monotonic, loss-proof merge between authoritative server state and incoming client state
 * for the same account ID within the current week. Respects authoritative admin edits
 * (adminUpdatedAt) while always merging cumulative weekly Top 10 coins/likes monotonically.
 */
export function mergeWeeklyTopStates(
  serverState: BattleTikTokWeeklyTopState | null | undefined,
  incomingState: BattleTikTokWeeklyTopState | null | undefined,
  accountId: string | null | undefined,
  nowMs: number = Date.now(),
): BattleTikTokWeeklyTopState {
  const normalizedAccountId = normalizeRankingAccountId(accountId);
  const safeServer = sanitizeWeeklyTopState(serverState, normalizedAccountId, nowMs);
  const safeIncoming = sanitizeWeeklyTopState(incomingState, normalizedAccountId, nowMs);

  const coinsAccumulatedByUser = mergeAccumulatedMaps(
    safeServer.coinsAccumulatedByUser,
    safeIncoming.coinsAccumulatedByUser,
  );
  const likesAccumulatedByUser = mergeAccumulatedMaps(
    safeServer.likesAccumulatedByUser,
    safeIncoming.likesAccumulatedByUser,
  );

  const serverAdminTs = safeServer.adminUpdatedAt ?? 0;
  const incomingAdminTs = safeIncoming.adminUpdatedAt ?? 0;
  if (serverAdminTs > incomingAdminTs) {
    return {
      ...safeServer,
      ...(normalizedAccountId ? { accountId: normalizedAccountId } : {}),
      coinsAccumulatedByUser,
      likesAccumulatedByUser,
    };
  }
  if (incomingAdminTs > serverAdminTs) {
    return {
      ...safeIncoming,
      ...(normalizedAccountId ? { accountId: normalizedAccountId } : {}),
      coinsAccumulatedByUser,
      likesAccumulatedByUser,
    };
  }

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
    weekKey: getBrazilWeekKey(nowMs),
    ...(normalizedAccountId ? { accountId: normalizedAccountId } : {}),
    updatedAt: nowMs,
    ...(serverAdminTs > 0 ? { adminUpdatedAt: serverAdminTs } : {}),
    coinsWinnersByUser,
    likesWinnersByUser,
    coinsAccumulatedByUser,
    likesAccumulatedByUser,
    topCoinsWinner: resolveWeeklyLeader(coinsWinnersByUser, initialTopCoins),
    topLikesWinner: resolveWeeklyLeader(likesWinnersByUser, initialTopLikes),
    biggestGift: pickHigherGift(safeServer.biggestGift, safeIncoming.biggestGift),
    biggestCombo: pickHigherCombo(safeServer.biggestCombo, safeIncoming.biggestCombo),
    creditedRoundKeys,
  };
}

export function buildWeeklyStorageKey(accountId: string): string {
  const clean = normalizeRankingAccountId(accountId) || 'default';
  return `${WEEKLY_STORAGE_PREFIX}${clean}`;
}

export function loadWeeklyTopFromStorage(
  accountId: string | null | undefined,
  nowMs: number = Date.now(),
): BattleTikTokWeeklyTopState {
  const normalizedAccountId = normalizeRankingAccountId(accountId);
  const empty = createEmptyWeeklyTopState(nowMs, normalizedAccountId);
  if (!normalizedAccountId || typeof window === 'undefined') return empty;
  try {
    const raw = window.localStorage.getItem(buildWeeklyStorageKey(normalizedAccountId));
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as unknown;
    const sanitized = sanitizeWeeklyTopState(parsed, normalizedAccountId, nowMs);
    if (hasSyntheticTestDataInWeeklyTop(parsed)) {
      saveWeeklyTopToStorage(normalizedAccountId, sanitized);
    }
    return sanitized;
  } catch {
    return empty;
  }
}

export function saveWeeklyTopToStorage(
  accountId: string | null | undefined,
  state: BattleTikTokWeeklyTopState,
): void {
  const normalizedAccountId = normalizeRankingAccountId(accountId);
  if (!normalizedAccountId || typeof window === 'undefined') return;
  try {
    const tagged: BattleTikTokWeeklyTopState = {
      ...state,
      accountId: normalizedAccountId,
      updatedAt: Date.now(),
    };
    window.localStorage.setItem(buildWeeklyStorageKey(normalizedAccountId), JSON.stringify(tagged));
  } catch {
    // ignore quota / private browsing errors
  }
}

export function clearWeeklyTopFromStorage(accountId: string | null | undefined): void {
  const normalizedAccountId = normalizeRankingAccountId(accountId);
  if (!normalizedAccountId || typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(buildWeeklyStorageKey(normalizedAccountId));
  } catch {
    // ignore storage access errors
  }
}

/* ============================================================================
 * BATTLE TIKTOK — DAILY STATE PERSISTENCE (Resets only at 00:00 BRT)
 * ========================================================================== */

export interface BattleTikTokDailyParticipantWins {
  userKey: string;
  uniqueId: string;
  nickname: string;
  avatarUrl: string | null;
  coinsArenaWins: number;
  likesArenaWins: number;
  x1Wins: number;
  firstSeenAt: number;
  seniorityOrder: number;
}

export interface BattleTikTokDailyState {
  dayKey: string;
  /** Account ID (user.id) that owns this daily ranking */
  accountId?: string | null;
  /** Optional informational TikTok handle (never used as ownership key) */
  boundUsername?: string | null;
  updatedAt?: number;
  roundNumber: number;
  participantsWins: Record<string, BattleTikTokDailyParticipantWins>;
  topCoinsWinner: BattleTikTokHeaderChampion | null;
  topLikesWinner: BattleTikTokHeaderChampion | null;
  roundCoinsChampionUserKey: string | null;
  roundLikesChampionUserKey: string | null;
  roundCoinsChampion: BattleTikTokHeaderChampion | null;
  roundLikesChampion: BattleTikTokHeaderChampion | null;
  biggestGift: BattleTikTokLiveGiftRecord | null;
  biggestCombo: BattleTikTokLiveComboRecord | null;
}

const DAILY_STORAGE_PREFIX = 'btt_daily_state_account_v2:';
const MAX_DAILY_PARTICIPANTS = 200;

export function createEmptyDailyState(
  nowMs: number = Date.now(),
  accountId: string | null = null,
): BattleTikTokDailyState {
  const normalizedAccountId = normalizeRankingAccountId(accountId);
  return {
    dayKey: getBrazilDayKey(nowMs),
    ...(normalizedAccountId ? { accountId: normalizedAccountId } : {}),
    updatedAt: nowMs,
    roundNumber: 1,
    participantsWins: {},
    topCoinsWinner: null,
    topLikesWinner: null,
    roundCoinsChampionUserKey: null,
    roundLikesChampionUserKey: null,
    roundCoinsChampion: null,
    roundLikesChampion: null,
    biggestGift: null,
    biggestCombo: null,
  };
}

export function hasDailyStateData(state: BattleTikTokDailyState | null | undefined): boolean {
  if (!state) return false;
  return Boolean(
    state.roundNumber > 1 ||
      (state.topCoinsWinner && state.topCoinsWinner.wins > 0) ||
      (state.topLikesWinner && state.topLikesWinner.wins > 0) ||
      state.roundCoinsChampion ||
      state.roundLikesChampion ||
      state.roundCoinsChampionUserKey ||
      state.roundLikesChampionUserKey ||
      state.biggestGift ||
      state.biggestCombo ||
      Object.keys(state.participantsWins || {}).length > 0,
  );
}

function sanitizeDailyParticipantsWinsMap(
  rawMap: unknown,
  fallbackNow: number,
): Record<string, BattleTikTokDailyParticipantWins> {
  if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) return {};
  const list: BattleTikTokDailyParticipantWins[] = [];
  let idx = 1;
  for (const [rawKey, rawVal] of Object.entries(rawMap as Record<string, unknown>)) {
    if (!rawVal || typeof rawVal !== 'object') continue;
    const obj = rawVal as Record<string, unknown>;
    const userKey = sanitizeShortText(obj.userKey ?? rawKey, 80).toLowerCase();
    if (!userKey || userKey.startsWith('none_') || userKey.startsWith('slot_')) continue;
    const coinsArenaWins = sanitizeBoundedPositiveInt(obj.coinsArenaWins, 100_000);
    const likesArenaWins = sanitizeBoundedPositiveInt(obj.likesArenaWins, 100_000);
    const x1Wins = Math.max(
      coinsArenaWins + likesArenaWins,
      sanitizeBoundedPositiveInt(obj.x1Wins, 200_000),
    );
    if (coinsArenaWins <= 0 && likesArenaWins <= 0 && x1Wins <= 0) continue;
    const uniqueId = sanitizeShortText(obj.uniqueId ?? userKey, 80) || userKey;
    const nickname = sanitizeShortText(obj.nickname, 80) || uniqueId;
    if (isSyntheticBattleTestIdentity(userKey, nickname)) continue;
    const avatarUrl = sanitizeSafeHttpsUrl(obj.avatarUrl);
    const rawSeen = Number(obj.firstSeenAt);
    const firstSeenAt =
      Number.isFinite(rawSeen) && rawSeen > 0 ? Math.trunc(rawSeen) : fallbackNow;
    const rawOrder = Number(obj.seniorityOrder);
    const seniorityOrder =
      Number.isFinite(rawOrder) && rawOrder > 0 ? Math.trunc(rawOrder) : idx++;
    list.push({
      userKey,
      uniqueId,
      nickname,
      avatarUrl,
      coinsArenaWins,
      likesArenaWins,
      x1Wins,
      firstSeenAt,
      seniorityOrder,
    });
  }
  list.sort((a, b) => b.x1Wins - a.x1Wins || a.firstSeenAt - b.firstSeenAt);
  const out: Record<string, BattleTikTokDailyParticipantWins> = {};
  for (const entry of list.slice(0, MAX_DAILY_PARTICIPANTS)) {
    out[entry.userKey] = entry;
  }
  return out;
}

export function sanitizeDailyState(
  raw: unknown,
  accountId: string | null | undefined,
  nowMs: number = Date.now(),
): BattleTikTokDailyState {
  const normalizedAccountId = normalizeRankingAccountId(accountId);
  const empty = createEmptyDailyState(nowMs, normalizedAccountId);
  if (!raw || typeof raw !== 'object') return empty;
  const obj = raw as Partial<BattleTikTokDailyState>;
  if (obj.dayKey !== empty.dayKey) {
    return empty;
  }
  const storedAccountId = normalizeRankingAccountId(obj.accountId ?? null);
  if (normalizedAccountId && storedAccountId && storedAccountId !== normalizedAccountId) {
    return empty;
  }

  const roundNumber = Math.max(1, sanitizeBoundedPositiveInt(obj.roundNumber, 100_000) || 1);
  const participantsWins = sanitizeDailyParticipantsWinsMap(obj.participantsWins, nowMs);
  const topCoinsWinner = sanitizeHeaderChampion(obj.topCoinsWinner);
  const topLikesWinner = sanitizeHeaderChampion(obj.topLikesWinner);
  const roundCoinsChampion = sanitizeHeaderChampion(obj.roundCoinsChampion);
  const roundLikesChampion = sanitizeHeaderChampion(obj.roundLikesChampion);

  const rawRoundCoinsKey = sanitizeShortText(obj.roundCoinsChampionUserKey, 80).toLowerCase();
  const roundCoinsChampionUserKey =
    (rawRoundCoinsKey && !rawRoundCoinsKey.startsWith('none_') ? rawRoundCoinsKey : null) ??
    roundCoinsChampion?.userKey ??
    null;

  const rawRoundLikesKey = sanitizeShortText(obj.roundLikesChampionUserKey, 80).toLowerCase();
  const roundLikesChampionUserKey =
    (rawRoundLikesKey && !rawRoundLikesKey.startsWith('none_') ? rawRoundLikesKey : null) ??
    roundLikesChampion?.userKey ??
    null;

  const rawUpdatedAt = Number(obj.updatedAt);

  return {
    dayKey: empty.dayKey,
    ...(normalizedAccountId ? { accountId: normalizedAccountId } : {}),
    updatedAt:
      Number.isFinite(rawUpdatedAt) && rawUpdatedAt > 0 ? Math.trunc(rawUpdatedAt) : nowMs,
    roundNumber,
    participantsWins,
    topCoinsWinner,
    topLikesWinner,
    roundCoinsChampionUserKey,
    roundLikesChampionUserKey,
    roundCoinsChampion,
    roundLikesChampion,
    biggestGift: sanitizeGiftRecord(obj.biggestGift),
    biggestCombo: sanitizeComboRecord(obj.biggestCombo),
  };
}

export function mergeDailyStates(
  serverState: BattleTikTokDailyState | null | undefined,
  incomingState: BattleTikTokDailyState | null | undefined,
  accountId: string | null | undefined,
  nowMs: number = Date.now(),
): BattleTikTokDailyState {
  const normalizedAccountId = normalizeRankingAccountId(accountId);
  const safeServer = sanitizeDailyState(serverState, normalizedAccountId, nowMs);
  const safeIncoming = sanitizeDailyState(incomingState, normalizedAccountId, nowMs);

  const mergedParticipants: Record<string, BattleTikTokDailyParticipantWins> = {
    ...safeServer.participantsWins,
  };
  for (const [key, inc] of Object.entries(safeIncoming.participantsWins)) {
    const prev = mergedParticipants[key];
    if (!prev) {
      mergedParticipants[key] = { ...inc };
    } else {
      const coinsArenaWins = Math.max(prev.coinsArenaWins, inc.coinsArenaWins);
      const likesArenaWins = Math.max(prev.likesArenaWins, inc.likesArenaWins);
      const x1Wins = Math.max(prev.x1Wins, inc.x1Wins, coinsArenaWins + likesArenaWins);
      mergedParticipants[key] = {
        userKey: key,
        uniqueId: inc.uniqueId || prev.uniqueId,
        nickname: inc.nickname || prev.nickname,
        avatarUrl: inc.avatarUrl ?? prev.avatarUrl,
        coinsArenaWins,
        likesArenaWins,
        x1Wins,
        firstSeenAt: Math.min(prev.firstSeenAt, inc.firstSeenAt),
        seniorityOrder: Math.min(prev.seniorityOrder, inc.seniorityOrder),
      };
    }
  }

  const pickChampion = (
    a: BattleTikTokHeaderChampion | null,
    b: BattleTikTokHeaderChampion | null,
  ): BattleTikTokHeaderChampion | null => {
    if (!a) return b ? { ...b } : null;
    if (!b) return { ...a };
    if (b.wins > a.wins) return { ...b };
    if (a.wins > b.wins) return { ...a };
    return {
      ...a,
      nickname: b.nickname || a.nickname,
      avatarUrl: b.avatarUrl ?? a.avatarUrl,
    };
  };

  // For the last round champion ("Destaque"), prefer the state from whichever side is at a later roundNumber or later updatedAt
  const incomingIsNewer =
    safeIncoming.roundNumber > safeServer.roundNumber ||
    (safeIncoming.roundNumber === safeServer.roundNumber &&
      (safeIncoming.updatedAt ?? 0) >= (safeServer.updatedAt ?? 0));

  const roundCoinsChampion = incomingIsNewer
    ? safeIncoming.roundCoinsChampion ?? safeServer.roundCoinsChampion
    : safeServer.roundCoinsChampion ?? safeIncoming.roundCoinsChampion;

  const roundLikesChampion = incomingIsNewer
    ? safeIncoming.roundLikesChampion ?? safeServer.roundLikesChampion
    : safeServer.roundLikesChampion ?? safeIncoming.roundLikesChampion;

  const roundCoinsChampionUserKey = incomingIsNewer
    ? safeIncoming.roundCoinsChampionUserKey ??
      roundCoinsChampion?.userKey ??
      safeServer.roundCoinsChampionUserKey
    : safeServer.roundCoinsChampionUserKey ??
      roundCoinsChampion?.userKey ??
      safeIncoming.roundCoinsChampionUserKey;

  const roundLikesChampionUserKey = incomingIsNewer
    ? safeIncoming.roundLikesChampionUserKey ??
      roundLikesChampion?.userKey ??
      safeServer.roundLikesChampionUserKey
    : safeServer.roundLikesChampionUserKey ??
      roundLikesChampion?.userKey ??
      safeIncoming.roundLikesChampionUserKey;

  return {
    dayKey: safeServer.dayKey,
    ...(normalizedAccountId ? { accountId: normalizedAccountId } : {}),
    updatedAt: nowMs,
    roundNumber: Math.max(safeServer.roundNumber, safeIncoming.roundNumber, 1),
    participantsWins: mergedParticipants,
    topCoinsWinner: pickChampion(safeServer.topCoinsWinner, safeIncoming.topCoinsWinner),
    topLikesWinner: pickChampion(safeServer.topLikesWinner, safeIncoming.topLikesWinner),
    roundCoinsChampionUserKey: roundCoinsChampionUserKey ?? null,
    roundLikesChampionUserKey: roundLikesChampionUserKey ?? null,
    roundCoinsChampion: roundCoinsChampion ?? null,
    roundLikesChampion: roundLikesChampion ?? null,
    biggestGift: pickHigherGift(safeServer.biggestGift, safeIncoming.biggestGift),
    biggestCombo: pickHigherCombo(safeServer.biggestCombo, safeIncoming.biggestCombo),
  };
}

export function extractDailyStateFromMatch(
  matchState: BattleTikTokMatchState,
  accountId: string | null | undefined,
  nowMs: number = Date.now(),
): BattleTikTokDailyState {
  const normalizedAccountId = normalizeRankingAccountId(accountId);
  if (matchState.isShowcaseDemo) {
    return createEmptyDailyState(nowMs, normalizedAccountId);
  }

  const participantsWins: Record<string, BattleTikTokDailyParticipantWins> = {};
  for (const [key, p] of Object.entries(matchState.participants)) {
    if (isSyntheticBattleTestIdentity(p.userKey, p.nickname)) continue;
    if (p.coinsArenaWins > 0 || p.likesArenaWins > 0 || p.x1Wins > 0) {
      participantsWins[key] = {
        userKey: p.userKey,
        uniqueId: p.uniqueId,
        nickname: p.nickname,
        avatarUrl: p.avatarUrl,
        coinsArenaWins: p.coinsArenaWins,
        likesArenaWins: p.likesArenaWins,
        x1Wins: p.x1Wins,
        firstSeenAt: p.firstSeenAt,
        seniorityOrder: p.seniorityOrder,
      };
    }
  }

  const topCoins =
    matchState.topCoinsWinner &&
    matchState.topCoinsWinner.wins > 0 &&
    !matchState.topCoinsWinner.userKey.startsWith('none_') &&
    !isSyntheticBattleTestIdentity(matchState.topCoinsWinner.userKey, matchState.topCoinsWinner.nickname)
      ? { ...matchState.topCoinsWinner }
      : null;

  const topLikes =
    matchState.topLikesWinner &&
    matchState.topLikesWinner.wins > 0 &&
    !matchState.topLikesWinner.userKey.startsWith('none_') &&
    !isSyntheticBattleTestIdentity(matchState.topLikesWinner.userKey, matchState.topLikesWinner.nickname)
      ? { ...matchState.topLikesWinner }
      : null;

  const roundCoinsKey = matchState.roundCoinsChampionUserKey;
  const roundCoinsP = roundCoinsKey ? matchState.participants[roundCoinsKey] : null;
  const rawRoundCoinsChampion: BattleTikTokHeaderChampion | null = roundCoinsP
    ? {
        userKey: roundCoinsP.userKey,
        nickname: roundCoinsP.nickname,
        avatarUrl: roundCoinsP.avatarUrl,
        wins: Math.max(1, roundCoinsP.coinsArenaWins),
      }
    : matchState.roundCoinsChampion ?? null;
  const roundCoinsChampion =
    rawRoundCoinsChampion &&
    !isSyntheticBattleTestIdentity(rawRoundCoinsChampion.userKey, rawRoundCoinsChampion.nickname)
      ? rawRoundCoinsChampion
      : null;

  const roundLikesKey = matchState.roundLikesChampionUserKey;
  const roundLikesP = roundLikesKey ? matchState.participants[roundLikesKey] : null;
  const rawRoundLikesChampion: BattleTikTokHeaderChampion | null = roundLikesP
    ? {
        userKey: roundLikesP.userKey,
        nickname: roundLikesP.nickname,
        avatarUrl: roundLikesP.avatarUrl,
        wins: Math.max(1, roundLikesP.likesArenaWins),
      }
    : matchState.roundLikesChampion ?? null;
  const roundLikesChampion =
    rawRoundLikesChampion &&
    !isSyntheticBattleTestIdentity(rawRoundLikesChampion.userKey, rawRoundLikesChampion.nickname)
      ? rawRoundLikesChampion
      : null;

  const safeBiggestGift =
    matchState.liveMetrics.biggestGift &&
    !isSyntheticBattleTestIdentity(
      matchState.liveMetrics.biggestGift.userKey,
      matchState.liveMetrics.biggestGift.nickname,
    )
      ? { ...matchState.liveMetrics.biggestGift }
      : null;

  const safeBiggestCombo =
    matchState.liveMetrics.biggestCombo &&
    !isSyntheticBattleTestIdentity(
      matchState.liveMetrics.biggestCombo.userKey,
      matchState.liveMetrics.biggestCombo.nickname,
    )
      ? { ...matchState.liveMetrics.biggestCombo }
      : null;

  return {
    dayKey: getBrazilDayKey(nowMs),
    ...(normalizedAccountId ? { accountId: normalizedAccountId } : {}),
    updatedAt: nowMs,
    roundNumber: Math.max(1, matchState.roundNumber || 1),
    participantsWins,
    topCoinsWinner: topCoins,
    topLikesWinner: topLikes,
    roundCoinsChampionUserKey: roundCoinsChampion?.userKey ?? null,
    roundLikesChampionUserKey: roundLikesChampion?.userKey ?? null,
    roundCoinsChampion,
    roundLikesChampion,
    biggestGift: safeBiggestGift,
    biggestCombo: safeBiggestCombo,
  };
}

export function applyDailyStateToMatch(
  matchState: BattleTikTokMatchState,
  dailyState: BattleTikTokDailyState | null | undefined,
  nowMs: number = Date.now(),
): BattleTikTokMatchState {
  if (!dailyState || dailyState.dayKey !== getBrazilDayKey(nowMs)) {
    return matchState;
  }
  if (!hasDailyStateData(dailyState)) {
    return matchState;
  }

  // If the match is still in showcase demo mode, exit demo mode so the real saved daily state is displayed
  const baseParticipants: Record<string, BattleTikTokMatchState['participants'][string]> =
    matchState.isShowcaseDemo ? {} : { ...matchState.participants };

  for (const [key, saved] of Object.entries(dailyState.participantsWins)) {
    const existing = baseParticipants[key];
    if (existing) {
      const coinsArenaWins = Math.max(existing.coinsArenaWins, saved.coinsArenaWins);
      const likesArenaWins = Math.max(existing.likesArenaWins, saved.likesArenaWins);
      const x1Wins = Math.max(existing.x1Wins, saved.x1Wins, coinsArenaWins + likesArenaWins);
      baseParticipants[key] = {
        ...existing,
        nickname: existing.nickname || saved.nickname,
        avatarUrl: existing.avatarUrl ?? saved.avatarUrl,
        coinsArenaWins,
        likesArenaWins,
        x1Wins,
      };
    } else {
      baseParticipants[key] = {
        userKey: saved.userKey,
        uniqueId: saved.uniqueId || saved.userKey,
        nickname: saved.nickname,
        avatarUrl: saved.avatarUrl,
        totalCoins: 0,
        totalLikes: 0,
        roundBaselineCoins: 0,
        roundBaselineLikes: 0,
        roundCoins: 0,
        roundLikes: 0,
        lastServerCoins: 0,
        lastServerLikes: 0,
        coinsArenaWins: saved.coinsArenaWins,
        likesArenaWins: saved.likesArenaWins,
        x1Wins: saved.x1Wins,
        firstSeenAt: saved.firstSeenAt || nowMs,
        seniorityOrder: saved.seniorityOrder || 1,
        lastUpdatedAt: nowMs,
      };
    }
  }

  const nextTopCoins: BattleTikTokHeaderChampion =
    dailyState.topCoinsWinner &&
    dailyState.topCoinsWinner.wins > (matchState.isShowcaseDemo ? 0 : matchState.topCoinsWinner.wins)
      ? { ...dailyState.topCoinsWinner }
      : matchState.isShowcaseDemo
        ? { userKey: 'none_coins', nickname: 'Aguardando', avatarUrl: null, wins: 0 }
        : matchState.topCoinsWinner;

  const nextTopLikes: BattleTikTokHeaderChampion =
    dailyState.topLikesWinner &&
    dailyState.topLikesWinner.wins > (matchState.isShowcaseDemo ? 0 : matchState.topLikesWinner.wins)
      ? { ...dailyState.topLikesWinner }
      : matchState.isShowcaseDemo
        ? { userKey: 'none_likes', nickname: 'Aguardando', avatarUrl: null, wins: 0 }
        : matchState.topLikesWinner;

  const currentRoundCoinsChampion = matchState.isShowcaseDemo
    ? null
    : matchState.roundCoinsChampion ?? null;
  const currentRoundLikesChampion = matchState.isShowcaseDemo
    ? null
    : matchState.roundLikesChampion ?? null;

  const rawRoundCoinsChampion = currentRoundCoinsChampion ?? dailyState.roundCoinsChampion ?? null;
  const rawRoundLikesChampion = currentRoundLikesChampion ?? dailyState.roundLikesChampion ?? null;

  const nextRoundCoinsChampion =
    rawRoundCoinsChampion && rawRoundCoinsChampion.userKey !== nextTopCoins.userKey
      ? rawRoundCoinsChampion
      : null;
  const nextRoundLikesChampion =
    rawRoundLikesChampion && rawRoundLikesChampion.userKey !== nextTopLikes.userKey
      ? rawRoundLikesChampion
      : null;

  const rawRoundCoinsKey =
    (matchState.isShowcaseDemo ? null : matchState.roundCoinsChampionUserKey) ??
    dailyState.roundCoinsChampionUserKey ??
    nextRoundCoinsChampion?.userKey ??
    null;
  const nextRoundCoinsKey =
    rawRoundCoinsKey && rawRoundCoinsKey !== nextTopCoins.userKey ? rawRoundCoinsKey : null;

  const rawRoundLikesKey =
    (matchState.isShowcaseDemo ? null : matchState.roundLikesChampionUserKey) ??
    dailyState.roundLikesChampionUserKey ??
    nextRoundLikesChampion?.userKey ??
    null;
  const nextRoundLikesKey =
    rawRoundLikesKey && rawRoundLikesKey !== nextTopLikes.userKey ? rawRoundLikesKey : null;

  const currentGift = matchState.isShowcaseDemo ? null : matchState.liveMetrics.biggestGift;
  const currentCombo = matchState.isShowcaseDemo ? null : matchState.liveMetrics.biggestCombo;

  return {
    ...matchState,
    isShowcaseDemo: false,
    roundNumber: Math.max(matchState.isShowcaseDemo ? 1 : matchState.roundNumber, dailyState.roundNumber, 1),
    participants: baseParticipants,
    coinsRankings: matchState.isShowcaseDemo
      ? []
      : matchState.coinsRankings.map((row) => ({
          ...row,
          x1Wins: baseParticipants[row.userKey]?.x1Wins ?? row.x1Wins,
        })),
    likesRankings: matchState.isShowcaseDemo
      ? []
      : matchState.likesRankings.map((row) => ({
          ...row,
          x1Wins: baseParticipants[row.userKey]?.x1Wins ?? row.x1Wins,
        })),
    topCoinsWinner: nextTopCoins,
    topLikesWinner: nextTopLikes,
    roundCoinsChampionUserKey: nextRoundCoinsKey,
    roundLikesChampionUserKey: nextRoundLikesKey,
    roundCoinsChampion: nextRoundCoinsChampion,
    roundLikesChampion: nextRoundLikesChampion,
    liveMetrics: {
      ...(matchState.isShowcaseDemo
        ? {
            likesCount: 0,
            giftsCount: 0,
            followersCount: 0,
            sharesCount: 0,
            entriesCount: 0,
            biggestGift: null,
            biggestCombo: null,
          }
        : matchState.liveMetrics),
      biggestGift: pickHigherGift(currentGift, dailyState.biggestGift),
      biggestCombo: pickHigherCombo(currentCombo, dailyState.biggestCombo),
    },
  };
}

export function buildDailyStorageKey(accountId: string): string {
  const clean = normalizeRankingAccountId(accountId) || 'default';
  return `${DAILY_STORAGE_PREFIX}${clean}`;
}

export function loadDailyStateFromStorage(
  accountId: string | null | undefined,
  nowMs: number = Date.now(),
): BattleTikTokDailyState {
  const normalizedAccountId = normalizeRankingAccountId(accountId);
  const empty = createEmptyDailyState(nowMs, normalizedAccountId);
  if (!normalizedAccountId || typeof window === 'undefined') return empty;
  try {
    const raw = window.localStorage.getItem(buildDailyStorageKey(normalizedAccountId));
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as unknown;
    const sanitized = sanitizeDailyState(parsed, normalizedAccountId, nowMs);
    if (hasSyntheticTestDataInDailyState(parsed)) {
      saveDailyStateToStorage(normalizedAccountId, sanitized);
    }
    return sanitized;
  } catch {
    return empty;
  }
}

export function saveDailyStateToStorage(
  accountId: string | null | undefined,
  state: BattleTikTokDailyState,
): void {
  const normalizedAccountId = normalizeRankingAccountId(accountId);
  if (!normalizedAccountId || typeof window === 'undefined') return;
  try {
    const tagged: BattleTikTokDailyState = {
      ...state,
      accountId: normalizedAccountId,
      updatedAt: Date.now(),
    };
    window.localStorage.setItem(buildDailyStorageKey(normalizedAccountId), JSON.stringify(tagged));
  } catch {
    // ignore quota / private browsing errors
  }
}

export function clearDailyStateFromStorage(accountId: string | null | undefined): void {
  const normalizedAccountId = normalizeRankingAccountId(accountId);
  if (!normalizedAccountId || typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(buildDailyStorageKey(normalizedAccountId));
  } catch {
    // ignore storage access errors
  }
}

export type BattleTikTokRankingResetScope = 'daily' | 'weekly' | 'both';

export function isValidRankingResetScope(value: unknown): value is BattleTikTokRankingResetScope {
  return value === 'daily' || value === 'weekly' || value === 'both';
}

