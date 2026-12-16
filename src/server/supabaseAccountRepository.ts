import crypto from 'node:crypto';
import type {
  TikTokAccountBinding,
  UserAccountSettings,
  UserPerformanceMetrics,
} from '../types/account.ts';
import {
  createDefaultAccountSettings,
  createDefaultPerformanceMetrics,
  normalizeEmail,
  sanitizeAccountSettings,
} from '../utils/authHelpers.ts';
import {
  hasDailyStateData,
  hasWeeklyTopData,
  sanitizeDailyState,
  sanitizeWeeklyTopState,
} from '../game/battleTikTok/weeklyRecords.ts';
import { sanitizeTimeWallet } from '../utils/hoursHelpers.ts';
import { globalBandwidthMetrics } from './observability.ts';
import { getServerSupabaseClient } from './quizDatabase.ts';

const APP_ACCOUNT_SELECT_COLUMNS =
  'id, email, display_name, password_hash, tiktok_open_id, avatar_url, tiktok_binding, settings, metrics, created_at';
const APP_SESSION_SELECT_COLUMNS = 'token, user_id, created_at, expires_at';

export interface StoredUserAccount {
  id: string;
  email: string;
  displayName: string;
  passwordHash: string;
  createdAt: number;
  tiktokOpenId?: string;
  avatarUrl?: string;
  tiktokBinding: TikTokAccountBinding | null;
  settings: UserAccountSettings;
  metrics: UserPerformanceMetrics;
}

export interface ActiveSessionRecord {
  token: string;
  userId: string;
  createdAt: number;
  expiresAt: number;
}

interface AppAccountDbRow {
  id: string;
  email: string;
  display_name: string;
  password_hash: string;
  tiktok_open_id: string | null;
  avatar_url: string | null;
  tiktok_binding: TikTokAccountBinding | null;
  settings: UserAccountSettings;
  metrics: UserPerformanceMetrics;
  created_at: number;
  updated_at?: string;
}

interface AppSessionDbRow {
  token: string;
  user_id: string;
  created_at: number;
  expires_at: number;
}

function getScopePrefix(scope = 'prod'): string {
  if (!scope || scope === 'prod') return '';
  const hash = crypto.createHash('sha256').update(scope).digest('hex').slice(0, 10);
  return `__t_${hash}__`;
}

function toDbId(rawId: string, scope = 'prod'): string {
  const prefix = getScopePrefix(scope);
  if (!prefix) return rawId;
  return rawId.startsWith(prefix) ? rawId : `${prefix}${rawId}`;
}

function fromDbId(dbId: string, scope = 'prod'): string {
  const prefix = getScopePrefix(scope);
  if (!prefix) return dbId;
  return dbId.startsWith(prefix) ? dbId.slice(prefix.length) : dbId;
}

function toDbEmail(rawEmail: string, scope = 'prod'): string {
  const clean = normalizeEmail(rawEmail);
  const prefix = getScopePrefix(scope);
  if (!prefix) return clean;
  return clean.startsWith(prefix) ? clean : `${prefix}${clean}`;
}

function fromDbEmail(dbEmail: string, scope = 'prod'): string {
  const clean = normalizeEmail(dbEmail);
  const prefix = getScopePrefix(scope);
  if (!prefix) return clean;
  return clean.startsWith(prefix) ? clean.slice(prefix.length) : clean;
}

function toDbOpenId(rawOpenId: string | undefined, scope = 'prod'): string | null {
  if (!rawOpenId || !rawOpenId.trim()) return null;
  const clean = rawOpenId.trim();
  const prefix = getScopePrefix(scope);
  if (!prefix) return clean;
  return clean.startsWith(prefix) ? clean : `${prefix}${clean}`;
}

function fromDbOpenId(dbOpenId: string | null | undefined, scope = 'prod'): string | undefined {
  if (!dbOpenId || typeof dbOpenId !== 'string') return undefined;
  const prefix = getScopePrefix(scope);
  if (!prefix) return dbOpenId;
  return dbOpenId.startsWith(prefix) ? dbOpenId.slice(prefix.length) : dbOpenId;
}

function toNonNegInt(value: unknown, fallback = 0): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return Math.floor(num);
}

function toNullableTimestamp(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? Math.floor(num) : null;
}

export function serializeAccountToDbRow(user: StoredUserAccount, scope = 'prod'): AppAccountDbRow {
  const rawWallet = user.metrics?.wallet;
  const compactWallet = rawWallet
    ? {
        ...rawWallet,
        orders: Array.isArray(rawWallet.orders)
          ? rawWallet.orders.slice(0, 25).map((ord) => {
              // Strip bulky qrCodeBase64 (~8 KB per order) from finalized non-pending orders
              if (ord.status !== 'pending' && ord.qrCodeBase64) {
                const { qrCodeBase64: _droppedBase64, ...restOrder } = ord;
                return restOrder;
              }
              return ord;
            })
          : [],
      }
    : undefined;
  const timeWallet = sanitizeTimeWallet(user.metrics?.timeWallet);
  const rawWeekly = user.metrics?.battleTikTokWeeklyTop;
  const sanitizedWeekly = rawWeekly ? sanitizeWeeklyTopState(rawWeekly, user.id) : null;
  const persistedWeekly =
    sanitizedWeekly && hasWeeklyTopData(sanitizedWeekly) ? sanitizedWeekly : null;

  const rawDaily = user.metrics?.battleTikTokDailyState;
  const sanitizedDaily = rawDaily ? sanitizeDailyState(rawDaily, user.id) : null;
  const persistedDaily =
    sanitizedDaily && hasDailyStateData(sanitizedDaily) ? sanitizedDaily : null;

  const m = user.metrics;
  const persistedMetrics: UserPerformanceMetrics = {
    ...createDefaultPerformanceMetrics(),
    totalSessions: toNonNegInt(m?.totalSessions),
    totalLiveMinutes: toNonNegInt(m?.totalLiveMinutes),
    totalRoundsPlayed: toNonNegInt(m?.totalRoundsPlayed),
    totalHeroesWins: toNonNegInt(m?.totalHeroesWins),
    totalVillainWins: toNonNegInt(m?.totalVillainWins),
    totalGiftsReceived: toNonNegInt(m?.totalGiftsReceived),
    totalDiamondsEarned: toNonNegInt(m?.totalDiamondsEarned),
    totalLikesReceived: toNonNegInt(m?.totalLikesReceived),
    totalNewFollowers: toNonNegInt(m?.totalNewFollowers),
    peakViewers: toNonNegInt(m?.peakViewers),
    totalTowerVictories: toNonNegInt(m?.totalTowerVictories),
    lastLiveAt: toNullableTimestamp(m?.lastLiveAt),
    ...(compactWallet ? { wallet: compactWallet } : {}),
    timeWallet,
    ...(persistedWeekly ? { battleTikTokWeeklyTop: persistedWeekly } : {}),
    ...(persistedDaily ? { battleTikTokDailyState: persistedDaily } : {}),
  };
  return {
    id: toDbId(user.id, scope),
    email: toDbEmail(user.email, scope),
    display_name: user.displayName,
    password_hash: user.passwordHash,
    tiktok_open_id: toDbOpenId(user.tiktokOpenId, scope),
    avatar_url: user.avatarUrl ?? null,
    tiktok_binding: user.tiktokBinding ?? null,
    settings: user.settings,
    metrics: persistedMetrics,
    created_at: user.createdAt,
    updated_at: new Date().toISOString(),
  };
}

export function parseDbRowToAccount(
  row: Record<string, unknown>,
  scope = 'prod',
): StoredUserAccount | null {
  if (typeof row.id !== 'string' || typeof row.email !== 'string') return null;
  const defaultSettings = createDefaultAccountSettings();
  const defaultMetrics = createDefaultPerformanceMetrics();
  const rawSettings =
    row.settings && typeof row.settings === 'object'
      ? (row.settings as Partial<Record<keyof UserAccountSettings, unknown>>)
      : {};
  const rawMetrics =
    row.metrics && typeof row.metrics === 'object'
      ? (row.metrics as Partial<UserPerformanceMetrics>)
      : {};
  const openId = fromDbOpenId(
    typeof row.tiktok_open_id === 'string' ? row.tiktok_open_id : null,
    scope,
  );
  const accountId = fromDbId(row.id, scope);
  const hydratedSettings = sanitizeAccountSettings(defaultSettings, rawSettings);
  const hydratedBinding = (row.tiktok_binding as TikTokAccountBinding | null) ?? null;
  const hydratedWeekly = rawMetrics.battleTikTokWeeklyTop
    ? sanitizeWeeklyTopState(rawMetrics.battleTikTokWeeklyTop, accountId)
    : null;
  const hydratedDaily = rawMetrics.battleTikTokDailyState
    ? sanitizeDailyState(rawMetrics.battleTikTokDailyState, accountId)
    : null;

  return {
    id: accountId,
    email: fromDbEmail(row.email, scope),
    displayName: typeof row.display_name === 'string' ? row.display_name : 'Streamer',
    passwordHash: typeof row.password_hash === 'string' ? row.password_hash : '',
    createdAt: Number(row.created_at) || Date.now(),
    ...(openId ? { tiktokOpenId: openId } : {}),
    ...(typeof row.avatar_url === 'string' && row.avatar_url.startsWith('https://')
      ? { avatarUrl: row.avatar_url }
      : {}),
    tiktokBinding: hydratedBinding,
    settings: hydratedSettings,
    metrics: {
      ...defaultMetrics,
      totalSessions: toNonNegInt(rawMetrics.totalSessions),
      totalLiveMinutes: toNonNegInt(rawMetrics.totalLiveMinutes),
      totalRoundsPlayed: toNonNegInt(rawMetrics.totalRoundsPlayed),
      totalHeroesWins: toNonNegInt(rawMetrics.totalHeroesWins),
      totalVillainWins: toNonNegInt(rawMetrics.totalVillainWins),
      totalGiftsReceived: toNonNegInt(rawMetrics.totalGiftsReceived),
      totalDiamondsEarned: toNonNegInt(rawMetrics.totalDiamondsEarned),
      totalLikesReceived: toNonNegInt(rawMetrics.totalLikesReceived),
      totalNewFollowers: toNonNegInt(rawMetrics.totalNewFollowers),
      peakViewers: toNonNegInt(rawMetrics.peakViewers),
      totalTowerVictories: toNonNegInt(rawMetrics.totalTowerVictories),
      lastLiveAt: toNullableTimestamp(rawMetrics.lastLiveAt),
      ...(rawMetrics.wallet ? { wallet: rawMetrics.wallet } : {}),
      timeWallet: sanitizeTimeWallet(rawMetrics.timeWallet),
      ...(hydratedWeekly && hasWeeklyTopData(hydratedWeekly)
        ? { battleTikTokWeeklyTop: hydratedWeekly }
        : {}),
      ...(hydratedDaily && hasDailyStateData(hydratedDaily)
        ? { battleTikTokDailyState: hydratedDaily }
        : {}),
    },
  };
}

// ============================================================================
// Coalesced Transactional Micro-Batcher for High-Concurrency Supabase Commits
// Direct to public.app_accounts and public.app_sessions only (no event/metric history)
// ============================================================================
interface PendingBatchState {
  accountUpserts: Map<string, AppAccountDbRow>;
  accountDeletes: Set<string>;
  sessionUpserts: Map<string, AppSessionDbRow>;
  sessionDeletes: Set<string>;
  waiters: Array<(res: { ok: boolean; error?: string }) => void>;
  timer: ReturnType<typeof setTimeout> | null;
}

const pendingBatchesByScope = new Map<string, PendingBatchState>();
const inFlightFlushByScope = new Map<string, Promise<void>>();
const BATCH_WINDOW_MS = 12;
const CHUNK_SIZE = 200;

function getOrCreateBatch(scope: string): PendingBatchState {
  let state = pendingBatchesByScope.get(scope);
  if (!state) {
    state = {
      accountUpserts: new Map(),
      accountDeletes: new Set(),
      sessionUpserts: new Map(),
      sessionDeletes: new Set(),
      waiters: [],
      timer: null,
    };
    pendingBatchesByScope.set(scope, state);
  }
  return state;
}

async function executeScopeBatchFlush(scope: string): Promise<void> {
  const state = pendingBatchesByScope.get(scope);
  if (!state) return;
  pendingBatchesByScope.delete(scope);
  if (state.timer) {
    clearTimeout(state.timer);
    state.timer = null;
  }

  const client = getServerSupabaseClient();
  if (!client) {
    for (const resolve of state.waiters) {
      resolve({ ok: false, error: 'Serviço temporariamente indisponível no momento.' });
    }
    return;
  }

  const accountUpsertList = Array.from(state.accountUpserts.values());
  const accountDeleteList = Array.from(state.accountDeletes);
  const sessionUpsertList = Array.from(state.sessionUpserts.values());
  const sessionDeleteList = Array.from(state.sessionDeletes);

  try {
    // 1. Upsert accounts in public.app_accounts
    if (accountUpsertList.length > 0) {
      for (let i = 0; i < accountUpsertList.length; i += CHUNK_SIZE) {
        const chunk = accountUpsertList.slice(i, i + CHUNK_SIZE);
        const startMs = Date.now();
        const bytesOut = Buffer.byteLength(JSON.stringify(chunk), 'utf8');
        const { error } = await client
          .from('app_accounts')
          .upsert(chunk, { onConflict: 'id', ignoreDuplicates: false });
        globalBandwidthMetrics.recordServiceInitiatedCall({
          service: 'supabase',
          operation: 'upsert_app_accounts',
          bytesOut,
          bytesIn: 0,
          durationMs: Date.now() - startMs,
          error: Boolean(error),
        });
        if (error) {
          for (const resolve of state.waiters) {
            resolve({ ok: false, error: 'Não foi possível salvar os dados da conta no momento.' });
          }
          return;
        }
      }
    }

    // 2. Upsert sessions in public.app_sessions
    if (sessionUpsertList.length > 0) {
      for (let i = 0; i < sessionUpsertList.length; i += CHUNK_SIZE) {
        const chunk = sessionUpsertList.slice(i, i + CHUNK_SIZE);
        const startMs = Date.now();
        const bytesOut = Buffer.byteLength(JSON.stringify(chunk), 'utf8');
        const { error } = await client
          .from('app_sessions')
          .upsert(chunk, { onConflict: 'token', ignoreDuplicates: false });
        globalBandwidthMetrics.recordServiceInitiatedCall({
          service: 'supabase',
          operation: 'upsert_app_sessions',
          bytesOut,
          bytesIn: 0,
          durationMs: Date.now() - startMs,
          error: Boolean(error),
        });
        if (error) {
          for (const resolve of state.waiters) {
            resolve({ ok: false, error: 'Não foi possível iniciar a sessão no momento.' });
          }
          return;
        }
      }
    }

    // 5. Delete revoked sessions from public.app_sessions
    if (sessionDeleteList.length > 0) {
      for (let i = 0; i < sessionDeleteList.length; i += CHUNK_SIZE) {
        const chunk = sessionDeleteList.slice(i, i + CHUNK_SIZE);
        const { error } = await client.from('app_sessions').delete().in('token', chunk);
        if (error) {
          for (const resolve of state.waiters) {
            resolve({ ok: false, error: 'Não foi possível encerrar a sessão no momento.' });
          }
          return;
        }
      }
    }

    // 6. Delete accounts from public.app_accounts (cascades to app_sessions and live_session_history)
    if (accountDeleteList.length > 0) {
      for (let i = 0; i < accountDeleteList.length; i += CHUNK_SIZE) {
        const chunk = accountDeleteList.slice(i, i + CHUNK_SIZE);
        const { error } = await client.from('app_accounts').delete().in('id', chunk);
        if (error) {
          for (const resolve of state.waiters) {
            resolve({ ok: false, error: 'Não foi possível excluir a conta no momento.' });
          }
          return;
        }
      }
    }

    for (const resolve of state.waiters) {
      resolve({ ok: true });
    }
  } catch {
    for (const resolve of state.waiters) {
      resolve({ ok: false, error: 'Falha temporária de comunicação. Tente novamente.' });
    }
  }
}

function scheduleScopeBatchFlush(scope: string): void {
  const state = pendingBatchesByScope.get(scope);
  if (!state || state.timer) return;
  state.timer = setTimeout(() => {
    state.timer = null;
    const prev = inFlightFlushByScope.get(scope) ?? Promise.resolve();
    const next = prev.then(() => executeScopeBatchFlush(scope)).finally(() => {
      if (inFlightFlushByScope.get(scope) === next) {
        inFlightFlushByScope.delete(scope);
      }
    });
    inFlightFlushByScope.set(scope, next);
  }, BATCH_WINDOW_MS);
}

export async function flushPendingSupabaseWrites(scope = 'prod'): Promise<void> {
  const state = pendingBatchesByScope.get(scope);
  if (state) {
    if (state.timer) {
      clearTimeout(state.timer);
      state.timer = null;
    }
    const prev = inFlightFlushByScope.get(scope) ?? Promise.resolve();
    const next = prev.then(() => executeScopeBatchFlush(scope)).finally(() => {
      if (inFlightFlushByScope.get(scope) === next) {
        inFlightFlushByScope.delete(scope);
      }
    });
    inFlightFlushByScope.set(scope, next);
  }
  const active = inFlightFlushByScope.get(scope);
  if (active) {
    await active;
  }
}

export async function loadAllAccountsAndSessionsFromSupabase(scope = 'prod'): Promise<{
  ok: boolean;
  users: StoredUserAccount[];
  sessions: ActiveSessionRecord[];
  error?: string;
}> {
  await flushPendingSupabaseWrites(scope);

  const client = getServerSupabaseClient();
  if (!client) {
    return {
      ok: false,
      users: [],
      sessions: [],
      error: 'Serviço temporariamente indisponível no momento.',
    };
  }

  const prefix = getScopePrefix(scope);
  try {
    let accQuery = client.from('app_accounts').select(APP_ACCOUNT_SELECT_COLUMNS).limit(5000);
    let sesQuery = client
      .from('app_sessions')
      .select(APP_SESSION_SELECT_COLUMNS)
      .gt('expires_at', Date.now())
      .limit(10000);

    if (prefix) {
      accQuery = accQuery.like('id', `${prefix}%`);
      sesQuery = sesQuery.like('user_id', `${prefix}%`);
    } else {
      accQuery = accQuery.not('id', 'like', '__t_%');
      sesQuery = sesQuery.not('user_id', 'like', '__t_%');
    }

    const startMs = Date.now();
    const [accRes, sesRes] = await Promise.all([accQuery, sesQuery]);
    globalBandwidthMetrics.recordServiceInitiatedCall({
      service: 'supabase',
      operation: 'select_accounts_and_sessions',
      bytesOut: 220,
      bytesIn: Buffer.byteLength(
        JSON.stringify({ a: accRes.data ?? [], s: sesRes.data ?? [] }),
        'utf8',
      ),
      durationMs: Date.now() - startMs,
      error: Boolean(accRes.error || sesRes.error),
    });

    if (accRes.error) {
      return {
        ok: false,
        users: [],
        sessions: [],
        error: 'Não foi possível carregar os dados no momento.',
      };
    }

    const users: StoredUserAccount[] = [];
    for (const row of accRes.data || []) {
      const parsed = parseDbRowToAccount(row as Record<string, unknown>, scope);
      if (parsed) users.push(parsed);
    }

    const sessions: ActiveSessionRecord[] = [];
    for (const row of sesRes.data || []) {
      if (typeof row.token === 'string' && typeof row.user_id === 'string') {
        sessions.push({
          token: fromDbId(row.token, scope),
          userId: fromDbId(row.user_id, scope),
          createdAt: Number(row.created_at) || Date.now(),
          expiresAt: Number(row.expires_at) || 0,
        });
      }
    }

    return { ok: true, users, sessions };
  } catch {
    return {
      ok: false,
      users: [],
      sessions: [],
      error: 'Falha temporária de conexão.',
    };
  }
}

export function insertAccountInSupabase(
  user: StoredUserAccount,
  scope = 'prod',
): Promise<{ ok: boolean; error?: string }> {
  const client = getServerSupabaseClient();
  if (!client) {
    return Promise.resolve({
      ok: false,
      error: 'Serviço temporariamente indisponível no momento.',
    });
  }
  const row = serializeAccountToDbRow(user, scope);
  const batch = getOrCreateBatch(scope);
  batch.accountDeletes.delete(row.id);
  batch.accountUpserts.set(row.id, row);

  return new Promise((resolve) => {
    batch.waiters.push(resolve);
    scheduleScopeBatchFlush(scope);
  });
}

export function updateAccountInSupabase(
  user: StoredUserAccount,
  scope = 'prod',
): Promise<{ ok: boolean; error?: string }> {
  const client = getServerSupabaseClient();
  if (!client) {
    return Promise.resolve({
      ok: false,
      error: 'Serviço temporariamente indisponível no momento.',
    });
  }
  const row = serializeAccountToDbRow(user, scope);
  const batch = getOrCreateBatch(scope);
  batch.accountDeletes.delete(row.id);
  batch.accountUpserts.set(row.id, row);

  return new Promise((resolve) => {
    batch.waiters.push(resolve);
    scheduleScopeBatchFlush(scope);
  });
}

/**
 * Lightweight targeted metrics-only patch for periodic live billing heartbeats.
 * Avoids re-uploading bulky settings, towerGiftRules, and auth columns to Supabase.
 */
export async function updateAccountMetricsInSupabase(
  user: StoredUserAccount,
  scope = 'prod',
): Promise<{ ok: boolean; error?: string }> {
  const client = getServerSupabaseClient();
  if (!client) {
    return {
      ok: false,
      error: 'Serviço temporariamente indisponível no momento.',
    };
  }
  const row = serializeAccountToDbRow(user, scope);
  const pending = pendingBatchesByScope.get(scope);
  if (pending?.accountUpserts.has(row.id)) {
    return updateAccountInSupabase(user, scope);
  }
  const patch = {
    metrics: row.metrics,
    updated_at: row.updated_at,
  };
  const startMs = Date.now();
  const bytesOut = Buffer.byteLength(JSON.stringify(patch), 'utf8');
  try {
    const { error } = await client
      .from('app_accounts')
      .update(patch)
      .eq('id', row.id);
    globalBandwidthMetrics.recordServiceInitiatedCall({
      service: 'supabase',
      operation: 'patch_app_accounts_metrics',
      bytesOut,
      bytesIn: 0,
      durationMs: Date.now() - startMs,
      error: Boolean(error),
    });
    if (error) {
      return { ok: false, error: 'Não foi possível salvar os dados da conta no momento.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Falha temporária de comunicação. Tente novamente.' };
  }
}

export function deleteAccountFromSupabase(
  userId: string,
  scope = 'prod',
): Promise<{ ok: boolean; error?: string }> {
  const client = getServerSupabaseClient();
  if (!client) {
    return Promise.resolve({
      ok: false,
      error: 'Serviço temporariamente indisponível no momento.',
    });
  }
  const dbId = toDbId(userId, scope);
  const batch = getOrCreateBatch(scope);
  batch.accountUpserts.delete(dbId);
  batch.accountDeletes.add(dbId);
  return new Promise((resolve) => {
    batch.waiters.push(resolve);
    scheduleScopeBatchFlush(scope);
  });
}

export function insertSessionInSupabase(
  session: ActiveSessionRecord,
  scope = 'prod',
): Promise<{ ok: boolean; error?: string }> {
  const client = getServerSupabaseClient();
  if (!client) {
    return Promise.resolve({
      ok: false,
      error: 'Serviço temporariamente indisponível no momento.',
    });
  }
  const dbToken = toDbId(session.token, scope);
  const dbUserId = toDbId(session.userId, scope);
  const batch = getOrCreateBatch(scope);
  batch.sessionDeletes.delete(dbToken);
  batch.sessionUpserts.set(dbToken, {
    token: dbToken,
    user_id: dbUserId,
    created_at: session.createdAt,
    expires_at: session.expiresAt,
  });
  return new Promise((resolve) => {
    batch.waiters.push(resolve);
    scheduleScopeBatchFlush(scope);
  });
}

export function deleteSessionFromSupabase(
  token: string,
  scope = 'prod',
): Promise<{ ok: boolean; error?: string }> {
  const client = getServerSupabaseClient();
  if (!client) {
    return Promise.resolve({
      ok: false,
      error: 'Serviço temporariamente indisponível no momento.',
    });
  }
  const dbToken = toDbId(token, scope);
  const batch = getOrCreateBatch(scope);
  batch.sessionUpserts.delete(dbToken);
  batch.sessionDeletes.add(dbToken);
  return new Promise((resolve) => {
    batch.waiters.push(resolve);
    scheduleScopeBatchFlush(scope);
  });
}

export async function findAccountInSupabaseById(
  userId: string,
  scope = 'prod',
): Promise<StoredUserAccount | null> {
  await flushPendingSupabaseWrites(scope);

  const client = getServerSupabaseClient();
  if (!client) return null;

  const dbId = toDbId(userId, scope);
  const startMs = Date.now();
  const { data, error } = await client
    .from('app_accounts')
    .select(APP_ACCOUNT_SELECT_COLUMNS)
    .eq('id', dbId)
    .maybeSingle();

  globalBandwidthMetrics.recordServiceInitiatedCall({
    service: 'supabase',
    operation: 'select_account_by_id',
    bytesOut: 140,
    bytesIn: data ? Buffer.byteLength(JSON.stringify(data), 'utf8') : 0,
    durationMs: Date.now() - startMs,
    error: Boolean(error),
  });

  if (error || !data) return null;
  return parseDbRowToAccount(data as Record<string, unknown>, scope);
}

export interface PersistedLiveSessionHistoryRow {
  id: string;
  user_id: string;
  tiktok_username: string;
  started_at: number;
  ended_at: number;
  duration_minutes: number;
  peak_viewers: number;
  rounds_played: number;
  heroes_wins: number;
  villain_wins: number;
  gifts_received: number;
  diamonds_earned: number;
  likes_received: number;
  new_followers: number;
}

export async function upsertLiveSessionHistoryInSupabase(
  row: PersistedLiveSessionHistoryRow,
  scope = 'prod',
): Promise<{ ok: boolean; error?: string }> {
  const client = getServerSupabaseClient();
  if (!client) {
    return { ok: false, error: 'Banco de dados indisponível.' };
  }
  try {
    const dbRow: PersistedLiveSessionHistoryRow = {
      ...row,
      id: toDbId(row.id, scope),
      user_id: toDbId(row.user_id, scope),
      duration_minutes: toNonNegInt(row.duration_minutes),
      peak_viewers: toNonNegInt(row.peak_viewers),
      rounds_played: toNonNegInt(row.rounds_played),
      heroes_wins: toNonNegInt(row.heroes_wins),
      villain_wins: toNonNegInt(row.villain_wins),
      gifts_received: toNonNegInt(row.gifts_received),
      diamonds_earned: toNonNegInt(row.diamonds_earned),
      likes_received: toNonNegInt(row.likes_received),
      new_followers: toNonNegInt(row.new_followers),
    };
    const { error } = await client
      .from('live_session_history')
      .upsert(dbRow, { onConflict: 'id', ignoreDuplicates: false });
    if (error) {
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Falha ao gravar histórico da live.' };
  }
}

export async function loadRecentLiveSessionHistoryFromSupabase(
  scope = 'prod',
  limit = 150,
): Promise<PersistedLiveSessionHistoryRow[]> {
  const client = getServerSupabaseClient();
  if (!client) return [];
  const prefix = getScopePrefix(scope);
  try {
    let query = client
      .from('live_session_history')
      .select(
        'id, user_id, tiktok_username, started_at, ended_at, duration_minutes, peak_viewers, rounds_played, heroes_wins, villain_wins, gifts_received, diamonds_earned, likes_received, new_followers',
      )
      .order('started_at', { ascending: false })
      .limit(limit);
    if (prefix) {
      query = query.like('user_id', `${prefix}%`);
    } else {
      query = query.not('user_id', 'like', '__t_%');
    }
    const { data, error } = await query;
    if (error || !Array.isArray(data)) return [];
    return data.map((r) => ({
      id: fromDbId(String(r.id ?? ''), scope),
      user_id: fromDbId(String(r.user_id ?? ''), scope),
      tiktok_username: String(r.tiktok_username ?? ''),
      started_at: Number(r.started_at) || 0,
      ended_at: Number(r.ended_at) || 0,
      duration_minutes: toNonNegInt(r.duration_minutes),
      peak_viewers: toNonNegInt(r.peak_viewers),
      rounds_played: toNonNegInt(r.rounds_played),
      heroes_wins: toNonNegInt(r.heroes_wins),
      villain_wins: toNonNegInt(r.villain_wins),
      gifts_received: toNonNegInt(r.gifts_received),
      diamonds_earned: toNonNegInt(r.diamonds_earned),
      likes_received: toNonNegInt(r.likes_received),
      new_followers: toNonNegInt(r.new_followers),
    }));
  } catch {
    return [];
  }
}

const SYNTHETIC_INTERNAL_EMAIL_PREFIXES = [
  'lp_',
  'audit',
  'streamer_1',
  'sync_visual_',
  'tester1',
  'mobile_1',
  'mobile_final_',
  'qa_',
  'qa.',
  'fw_verify',
  'prod_audit',
  'e2e_',
  'verify_',
];

const SYNTHETIC_DISPLAY_NAMES = new Set([
  'sonda auditoria',
  'tester livepix',
  'auditor qa',
  'qa tester',
  'qa tester 2',
  'qa auditor',
  'qa studio',
  'streamer e2e',
  'modal check',
  'teste verificacao',
  'audit prod',
  'audit prod 3',
  'streamer multi dispositivo',
  'streamer mobile',
  'streamer final',
]);

export function isSyntheticTestAccountRecord(record: {
  id?: string | null;
  email?: string | null;
  displayName?: string | null;
}): boolean {
  const id = String(record.id ?? '').trim().toLowerCase();
  const email = String(record.email ?? '').trim().toLowerCase();
  const displayName = String(record.displayName ?? '').trim().toLowerCase();
  const envAdmin = normalizeEmail(process.env.ADMIN_BOOTSTRAP_EMAIL || '');
  if (id.startsWith('__t_')) return true;
  if (id === 'usr_admin_auditor' && (!envAdmin || email !== envAdmin)) return true;
  if (email.startsWith('__t_')) return true;
  if (
    email.endsWith('@audit.leveluplive.local') ||
    email.endsWith('@levelup.test') ||
    email.endsWith('@leveluplive.test') ||
    email.endsWith('@levelup-test.local') ||
    email.endsWith('@example.com') ||
    email.endsWith('@test.com') ||
    email.endsWith('@test.local') ||
    (email === 'admin@leveluplive.com' && envAdmin !== 'admin@leveluplive.com')
  ) {
    return true;
  }
  const [localPart = '', domain = ''] = email.split('@');
  if (
    (domain === 'leveluplive.com' || domain === 'leveluplive.com.br') &&
    SYNTHETIC_INTERNAL_EMAIL_PREFIXES.some((prefix) => localPart.startsWith(prefix))
  ) {
    return true;
  }
  if (
    displayName.startsWith('sonda auditoria') ||
    SYNTHETIC_DISPLAY_NAMES.has(displayName)
  ) {
    return true;
  }
  return false;
}

export async function purgeSyntheticTestDataFromSupabase(): Promise<{
  ok: boolean;
  purgedAccountsCount: number;
  purgedAccountIds: string[];
}> {
  await flushPendingSupabaseWrites('prod');
  const client = getServerSupabaseClient();
  if (!client) {
    return { ok: false, purgedAccountsCount: 0, purgedAccountIds: [] };
  }
  try {
    const { data } = await client
      .from('app_accounts')
      .select('id, email, display_name')
      .limit(5000);
    const idsToDelete: string[] = [];
    for (const row of data || []) {
      if (
        isSyntheticTestAccountRecord({
          id: typeof row.id === 'string' ? row.id : '',
          email: typeof row.email === 'string' ? row.email : '',
          displayName: typeof row.display_name === 'string' ? row.display_name : '',
        })
      ) {
        idsToDelete.push(String(row.id));
      }
    }
    if (idsToDelete.length > 0) {
      await client.from('app_accounts').delete().in('id', idsToDelete);
    }
    await client.from('app_sessions').delete().like('token', '__t_%');
    await client.from('app_sessions').delete().like('user_id', '__t_%');
    return {
      ok: true,
      purgedAccountsCount: idsToDelete.length,
      purgedAccountIds: idsToDelete,
    };
  } catch {
    return { ok: false, purgedAccountsCount: 0, purgedAccountIds: [] };
  }
}

export async function purgeScopeFromSupabase(scope: string): Promise<void> {
  if (!scope || scope === 'prod') return;
  const pending = pendingBatchesByScope.get(scope);
  if (pending) {
    if (pending.timer) clearTimeout(pending.timer);
    pendingBatchesByScope.delete(scope);
  }
  await flushPendingSupabaseWrites(scope);
  const client = getServerSupabaseClient();
  if (!client) return;
  const prefix = getScopePrefix(scope);
  if (!prefix) return;
  await client.from('app_accounts').delete().like('id', `${prefix}%`);
}

