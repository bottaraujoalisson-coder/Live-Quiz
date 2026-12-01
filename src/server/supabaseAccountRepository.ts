import crypto from 'node:crypto';
import type {
  LiveSessionMetricRecord,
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
import { sanitizeTimeWallet } from '../utils/hoursHelpers.ts';
import { getServerSupabaseClient } from './quizDatabase.ts';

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

interface LiveSessionHistoryDbRow {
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

function serializeAccountToDbRow(user: StoredUserAccount, scope = 'prod'): AppAccountDbRow {
  return {
    id: toDbId(user.id, scope),
    email: toDbEmail(user.email, scope),
    display_name: user.displayName,
    password_hash: user.passwordHash,
    tiktok_open_id: toDbOpenId(user.tiktokOpenId, scope),
    avatar_url: user.avatarUrl ?? null,
    tiktok_binding: user.tiktokBinding ?? null,
    settings: user.settings,
    metrics: user.metrics,
    created_at: user.createdAt,
    updated_at: new Date().toISOString(),
  };
}

function parseDbRowToAccount(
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

  return {
    id: fromDbId(row.id, scope),
    email: fromDbEmail(row.email, scope),
    displayName: typeof row.display_name === 'string' ? row.display_name : 'Streamer',
    passwordHash: typeof row.password_hash === 'string' ? row.password_hash : '',
    createdAt: Number(row.created_at) || Date.now(),
    ...(openId ? { tiktokOpenId: openId } : {}),
    ...(typeof row.avatar_url === 'string' && row.avatar_url.startsWith('https://')
      ? { avatarUrl: row.avatar_url }
      : {}),
    tiktokBinding: (row.tiktok_binding as TikTokAccountBinding | null) ?? null,
    settings: sanitizeAccountSettings(defaultSettings, rawSettings),
    metrics: {
      ...defaultMetrics,
      ...rawMetrics,
      timeWallet: sanitizeTimeWallet(rawMetrics.timeWallet),
      sessionHistory: Array.isArray(rawMetrics.sessionHistory)
        ? rawMetrics.sessionHistory.slice(0, 30)
        : [],
    },
  };
}

function serializeHistoryRows(
  user: StoredUserAccount,
  scope = 'prod',
): LiveSessionHistoryDbRow[] {
  const dbUserId = toDbId(user.id, scope);
  const history: LiveSessionMetricRecord[] = Array.isArray(user.metrics?.sessionHistory)
    ? user.metrics.sessionHistory
    : [];
  return history.map((h) => ({
    id: toDbId(`${user.id}_${h.id}`, scope),
    user_id: dbUserId,
    tiktok_username: h.tiktokUsername || user.settings.tiktokUsername || 'live',
    started_at: Number(h.startedAt) || Date.now(),
    ended_at: Number(h.endedAt) || Date.now(),
    duration_minutes: Math.max(0, Math.floor(Number(h.durationMinutes) || 0)),
    peak_viewers: Math.max(0, Math.floor(Number(h.peakViewers) || 0)),
    rounds_played: Math.max(0, Math.floor(Number(h.roundsPlayed) || 0)),
    heroes_wins: Math.max(0, Math.floor(Number(h.heroesWins) || 0)),
    villain_wins: Math.max(0, Math.floor(Number(h.villainWins) || 0)),
    gifts_received: Math.max(0, Math.floor(Number(h.giftsReceived) || 0)),
    diamonds_earned: Math.max(0, Math.floor(Number(h.diamondsEarned) || 0)),
    likes_received: Math.max(0, Math.floor(Number(h.likesReceived) || 0)),
    new_followers: Math.max(0, Math.floor(Number(h.newFollowers) || 0)),
  }));
}

// ============================================================================
// Coalesced Transactional Micro-Batcher for High-Concurrency Supabase Commits
// Direct to public.app_accounts, public.app_sessions, public.live_session_history
// ============================================================================
interface PendingBatchState {
  accountUpserts: Map<string, AppAccountDbRow>;
  accountDeletes: Set<string>;
  sessionUpserts: Map<string, AppSessionDbRow>;
  sessionDeletes: Set<string>;
  historyUpserts: Map<string, LiveSessionHistoryDbRow>;
  clearHistoryUserIds: Set<string>;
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
      historyUpserts: new Map(),
      clearHistoryUserIds: new Set(),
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
  const historyUpsertList = Array.from(state.historyUpserts.values());
  const clearHistoryUsers = Array.from(state.clearHistoryUserIds);

  try {
    // 1. Upsert accounts in public.app_accounts (must happen before foreign-key dependent sessions/history)
    if (accountUpsertList.length > 0) {
      for (let i = 0; i < accountUpsertList.length; i += CHUNK_SIZE) {
        const chunk = accountUpsertList.slice(i, i + CHUNK_SIZE);
        const { error } = await client.from('app_accounts').upsert(chunk, { onConflict: 'id' });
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
        const { error } = await client.from('app_sessions').upsert(chunk, { onConflict: 'token' });
        if (error) {
          for (const resolve of state.waiters) {
            resolve({ ok: false, error: 'Não foi possível iniciar a sessão no momento.' });
          }
          return;
        }
      }
    }

    // 3. Clear history for users who reset metrics
    if (clearHistoryUsers.length > 0) {
      for (let i = 0; i < clearHistoryUsers.length; i += CHUNK_SIZE) {
        const chunk = clearHistoryUsers.slice(i, i + CHUNK_SIZE);
        await client.from('live_session_history').delete().in('user_id', chunk);
      }
    }

    // 4. Upsert live session history in public.live_session_history
    if (historyUpsertList.length > 0) {
      for (let i = 0; i < historyUpsertList.length; i += CHUNK_SIZE) {
        const chunk = historyUpsertList.slice(i, i + CHUNK_SIZE);
        const { error } = await client
          .from('live_session_history')
          .upsert(chunk, { onConflict: 'id' });
        if (error) {
          for (const resolve of state.waiters) {
            resolve({
              ok: false,
              error: 'Não foi possível salvar o histórico da transmissão no momento.',
            });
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
    let accQuery = client.from('app_accounts').select('*').limit(5000);
    let sesQuery = client.from('app_sessions').select('*').limit(10000);

    if (prefix) {
      accQuery = accQuery.like('id', `${prefix}%`);
      sesQuery = sesQuery.like('user_id', `${prefix}%`);
    } else {
      accQuery = accQuery.not('id', 'like', '__t_%');
      sesQuery = sesQuery.not('user_id', 'like', '__t_%');
    }

    const [accRes, sesRes] = await Promise.all([accQuery, sesQuery]);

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

  for (const hRow of serializeHistoryRows(user, scope)) {
    batch.historyUpserts.set(hRow.id, hRow);
  }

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

  const histRows = serializeHistoryRows(user, scope);
  if (histRows.length === 0) {
    batch.clearHistoryUserIds.add(row.id);
  } else {
    for (const hRow of histRows) {
      batch.historyUpserts.set(hRow.id, hRow);
    }
  }

  return new Promise((resolve) => {
    batch.waiters.push(resolve);
    scheduleScopeBatchFlush(scope);
  });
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
  const { data, error } = await client
    .from('app_accounts')
    .select('*')
    .eq('id', dbId)
    .maybeSingle();

  if (error || !data) return null;
  return parseDbRowToAccount(data as Record<string, unknown>, scope);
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
