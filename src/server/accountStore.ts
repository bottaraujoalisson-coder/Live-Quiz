import crypto from 'node:crypto';
import type {
  AdminHoursBackupRow,
  CreditPaymentOrder,
  LegacyHoursTransferRecord,
  LiveSessionMetricRecord,
  UserAccountPublic,
  UserAccountSettings,
  UserCreditWallet,
} from '../types/account.ts';
import { buildAdminHoursBackupRow } from './hoursBackup.ts';
import {
  applyPaymentUpdateToWallet,
  getCreditPackageById,
  sanitizeCreditWallet,
} from '../utils/paymentsHelpers.ts';
import {
  addPaidHoursToTimeWallet,
  adjustTimeWalletAdmin,
  createEmptyTimeWallet,
  endServerLiveSession,
  grantFirstSignupBonusToTimeWallet,
  heartbeatServerLiveSession,
  pauseServerLiveSession,
  resumeServerLiveSession,
  sanitizeTimeWallet,
  startServerLiveSession,
} from '../utils/hoursHelpers.ts';
import {
  applySessionDeltaToMetrics,
  createDefaultAccountSettings,
  createDefaultPerformanceMetrics,
  EXCLUSIVE_PROFILE_BINDING_CONFLICT_MESSAGE,
  normalizeEmail,
  sanitizeAccountSettings,
  validateDisplayName,
  validateEmail,
  validateLoginInput,
  validatePassword,
  validateRegistrationInput,
  validateStrongPassword,
} from '../utils/authHelpers.ts';
import { DEFAULT_TIKTOK_USERNAME, sanitizeUsername } from '../utils/tiktokHelpers.ts';
import {
  CONFIRM_TIKTOK_BINDING_REQUIRED_MESSAGE,
  extractBoundTikTokHandle,
  PERMANENT_TIKTOK_BINDING_LOCK_MESSAGE,
  REQUIRE_TIKTOK_BINDING_FIRST_MESSAGE,
} from '../utils/tiktokBindingRules.ts';
import {
  applyAdminMvpEdit,
  getBrazilWeekKey,
  hasDailyStateData,
  hasSyntheticTestDataInDailyState,
  hasSyntheticTestDataInWeeklyTop,
  hasWeeklyTopData,
  mergeDailyStates,
  mergeWeeklyTopStates,
  normalizeRankingAccountId,
  sanitizeDailyState,
  sanitizeWeeklyTopState,
  type BattleTikTokAdminMvpPatch,
  type BattleTikTokDailyState,
  type BattleTikTokRankingResetScope,
  type BattleTikTokWeeklyTopState,
} from '../game/battleTikTok/weeklyRecords.ts';
import { globalBandwidthMetrics } from './observability.ts';
import { getServerSupabaseClient } from './quizDatabase.ts';
import {
  deleteAccountFromSupabase,
  deleteSessionFromSupabase,
  findAccountInSupabaseById,
  flushPendingSupabaseWrites,
  insertAccountInSupabase,
  insertSessionInSupabase,
  isSyntheticTestAccountRecord,
  loadAllAccountsAndSessionsFromSupabase,
  purgeScopeFromSupabase,
  purgeSyntheticTestDataFromSupabase,
  updateAccountInSupabase,
  updateAccountMetricsInSupabase,
  upsertLiveSessionHistoryInSupabase,
  type ActiveSessionRecord,
  type StoredUserAccount,
} from './supabaseAccountRepository.ts';

export interface ActiveLiveStatsInput {
  sessionId?: string | null;
  tiktokUsername?: string | null;
  diamondCount: number;
  giftCount: number;
  likeCount: number;
  followCount: number;
  viewerCount: number;
}

export interface ActiveLiveMetricsTracker {
  sessionId: string;
  tiktokUsername: string;
  startedAt: number;
  lastReportedDiamonds: number;
  lastReportedGifts: number;
  lastReportedLikes: number;
  lastReportedFollowers: number;
  totalSessionDiamonds: number;
  totalSessionGifts: number;
  totalSessionLikes: number;
  totalSessionFollowers: number;
  peakViewers: number;
}

export function applyLiveStatsDeltaToTracker(
  prev: ActiveLiveMetricsTracker | undefined,
  input: ActiveLiveStatsInput & { sessionId: string; tiktokUsername: string; now: number },
): {
  next: ActiveLiveMetricsTracker;
  deltaDiamonds: number;
  deltaGifts: number;
  deltaLikes: number;
  deltaFollowers: number;
  changed: boolean;
} {
  const safeDiamonds = Math.max(0, Math.floor(Number(input.diamondCount) || 0));
  const safeGifts = Math.max(0, Math.floor(Number(input.giftCount) || 0));
  const safeLikes = Math.max(0, Math.floor(Number(input.likeCount) || 0));
  const safeFollowers = Math.max(0, Math.floor(Number(input.followCount) || 0));
  const safeViewers = Math.max(0, Math.floor(Number(input.viewerCount) || 0));

  if (!prev || prev.sessionId !== input.sessionId) {
    const next: ActiveLiveMetricsTracker = {
      sessionId: input.sessionId,
      tiktokUsername: input.tiktokUsername,
      startedAt: input.now,
      lastReportedDiamonds: safeDiamonds,
      lastReportedGifts: safeGifts,
      lastReportedLikes: safeLikes,
      lastReportedFollowers: safeFollowers,
      totalSessionDiamonds: safeDiamonds,
      totalSessionGifts: safeGifts,
      totalSessionLikes: safeLikes,
      totalSessionFollowers: safeFollowers,
      peakViewers: safeViewers,
    };
    return {
      next,
      deltaDiamonds: safeDiamonds,
      deltaGifts: safeGifts,
      deltaLikes: safeLikes,
      deltaFollowers: safeFollowers,
      changed:
        safeDiamonds > 0 ||
        safeGifts > 0 ||
        safeLikes > 0 ||
        safeFollowers > 0 ||
        safeViewers > 0,
    };
  }

  // If manager counters reset mid-session (e.g. after reconnect), treat new value as fresh delta
  const deltaDiamonds =
    safeDiamonds >= prev.lastReportedDiamonds
      ? safeDiamonds - prev.lastReportedDiamonds
      : safeDiamonds;
  const deltaGifts =
    safeGifts >= prev.lastReportedGifts ? safeGifts - prev.lastReportedGifts : safeGifts;
  const deltaLikes =
    safeLikes >= prev.lastReportedLikes ? safeLikes - prev.lastReportedLikes : safeLikes;
  const deltaFollowers =
    safeFollowers >= prev.lastReportedFollowers
      ? safeFollowers - prev.lastReportedFollowers
      : safeFollowers;
  const nextPeak = Math.max(prev.peakViewers, safeViewers);

  const next: ActiveLiveMetricsTracker = {
    ...prev,
    tiktokUsername: input.tiktokUsername || prev.tiktokUsername,
    lastReportedDiamonds: safeDiamonds,
    lastReportedGifts: safeGifts,
    lastReportedLikes: safeLikes,
    lastReportedFollowers: safeFollowers,
    totalSessionDiamonds: prev.totalSessionDiamonds + deltaDiamonds,
    totalSessionGifts: prev.totalSessionGifts + deltaGifts,
    totalSessionLikes: prev.totalSessionLikes + deltaLikes,
    totalSessionFollowers: prev.totalSessionFollowers + deltaFollowers,
    peakViewers: nextPeak,
  };

  return {
    next,
    deltaDiamonds,
    deltaGifts,
    deltaLikes,
    deltaFollowers,
    changed:
      deltaDiamonds > 0 ||
      deltaGifts > 0 ||
      deltaLikes > 0 ||
      deltaFollowers > 0 ||
      nextPeak > prev.peakViewers,
  };
}

export interface AccountStoreDiagnostics {
  totalAccounts: number;
  activeSessions: number;
  rateLimitBuckets: number;
  storageEngine: 'supabase';
  supabaseConnected: boolean;
  hydratedFromSupabase: boolean;
}

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const SESSION_ABSOLUTE_MAX_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const ADMIN_SESSION_ABSOLUTE_MAX_TTL_MS = 12 * 60 * 60 * 1000;
const AUTH_RATE_WINDOW_MS = 15 * 60 * 1000;
const AUTH_RATE_MAX_ATTEMPTS = 25;
const MAX_AUTH_RATE_BUCKETS = 10_000;
const MAX_SESSIONS_PER_USER = 15;
const MAX_TOTAL_SESSIONS = 25_000;
const COOKIE_VAULT_NAME = 'tlq_vault';
const EPHEMERAL_COOKIE_SECRET = crypto.randomBytes(32).toString('hex');

function getCookieHmacSecret(): string {
  return process.env.AUTH_SECRET?.trim() || EPHEMERAL_COOKIE_SECRET;
}

const SCRYPT_V2_OPTIONS: crypto.ScryptOptions = {
  N: 4096,
  r: 8,
  p: 1,
  maxmem: 16 * 1024 * 1024,
};
const SCRYPT_STRONG_OPTIONS: crypto.ScryptOptions = {
  N: 16384,
  r: 8,
  p: 1,
  maxmem: 32 * 1024 * 1024,
};

// Constant-time dummy hash used when a login email is not found to prevent timing-based user enumeration
const DUMMY_PASSWORD_HASH = `scrypt3:${'0'.repeat(32)}:${'0'.repeat(128)}`;

export function hashPasswordScrypt(password: string): string {
  const safePassword = String(password).slice(0, 128);
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(safePassword, salt, 64, SCRYPT_STRONG_OPTIONS).toString('hex');
  return `scrypt3:${salt}:${derived}`;
}

export async function hashPasswordScryptAsync(password: string): Promise<string> {
  const safePassword = String(password).slice(0, 128);
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(safePassword, salt, 64, SCRYPT_STRONG_OPTIONS, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  return `scrypt3:${salt}:${derived.toString('hex')}`;
}

function verifySinglePasswordScrypt(candidate: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (
    parts.length !== 3 ||
    (parts[0] !== 'scrypt' && parts[0] !== 'scrypt2' && parts[0] !== 'scrypt3')
  ) {
    return false;
  }
  const [scheme, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const safePassword = String(candidate).slice(0, 128);
    const opts = scheme === 'scrypt2' ? SCRYPT_V2_OPTIONS : SCRYPT_STRONG_OPTIONS;
    const derived = crypto.scryptSync(safePassword, salt, 64, opts);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

async function verifySinglePasswordScryptAsync(
  candidate: string,
  storedHash: string,
): Promise<boolean> {
  const parts = storedHash.split(':');
  if (
    parts.length !== 3 ||
    (parts[0] !== 'scrypt' && parts[0] !== 'scrypt2' && parts[0] !== 'scrypt3')
  ) {
    return false;
  }
  const [scheme, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const safePassword = String(candidate).slice(0, 128);
    const opts = scheme === 'scrypt2' ? SCRYPT_V2_OPTIONS : SCRYPT_STRONG_OPTIONS;
    const derived = await new Promise<Buffer>((resolve, reject) => {
      crypto.scrypt(safePassword, salt, 64, opts, (err, key) => {
        if (err) reject(err);
        else resolve(key);
      });
    });
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function verifyPasswordScrypt(password: string, storedHash: string): boolean {
  if (verifySinglePasswordScrypt(password, storedHash)) return true;
  const trimmed = String(password).trim();
  if (trimmed !== password && trimmed.length >= 6) {
    return verifySinglePasswordScrypt(trimmed, storedHash);
  }
  return false;
}

export async function verifyPasswordScryptAsync(
  password: string,
  storedHash: string,
): Promise<boolean> {
  if (await verifySinglePasswordScryptAsync(password, storedHash)) return true;
  const trimmed = String(password).trim();
  if (trimmed !== password && trimmed.length >= 6) {
    return verifySinglePasswordScryptAsync(trimmed, storedHash);
  }
  return false;
}

function signTokenPayload(base64Payload: string): string {
  return crypto
    .createHmac('sha256', getCookieHmacSecret())
    .update(base64Payload)
    .digest('base64url');
}

const HEARTBEAT_SUPABASE_PERSIST_INTERVAL_MS = 120_000;

export class AccountStore {
  private static activeStoresByScope = new Map<string, AccountStore>();

  private readonly scope: string;
  private usersById = new Map<string, StoredUserAccount>();
  private userIdByEmail = new Map<string, string>();
  private userIdByTikTokOpenId = new Map<string, string>();
  private userIdByTikTokUsername = new Map<string, string>();
  private pendingRegistrationsByEmail = new Set<string>();
  private pendingTikTokLoginsByOpenId = new Map<string, Promise<unknown>>();
  private claimedSignupBonusEmails = new Set<string>();
  private claimedSignupBonusOpenIds = new Set<string>();
  private pendingTikTokBindingsByUsername = new Map<string, string>();
  private walletMutexByUser = new Map<string, Promise<unknown>>();
  private sessions = new Map<string, ActiveSessionRecord>();
  private rateLimits = new Map<string, { count: number; resetAt: number }>();
  private lastHeartbeatPersistAtByUser = new Map<string, number>();
  private dirtyHeartbeatUsers = new Set<string>();
  private activeLiveMetricsByUser = new Map<string, ActiveLiveMetricsTracker>();
  private recordedSessionMetricIds = new Set<string>();
  private hydratedFromSupabase = false;
  private hydrationPromise: Promise<boolean> | null = null;
  private legacyHoursTransfers: LegacyHoursTransferRecord[] = [];

  constructor(customScope?: string) {
    this.scope = customScope && customScope.trim() ? customScope.trim() : 'prod';

    // If a prior instance in the same process exists for this scope, copy its hydrated cache
    // while scheduling an immediate verification against Supabase PostgreSQL.
    const prior = AccountStore.activeStoresByScope.get(this.scope);
    if (prior && prior !== this) {
      for (const [id, u] of prior.usersById.entries()) {
        this.usersById.set(id, structuredClone(u));
      }
      for (const [email, id] of prior.userIdByEmail.entries()) {
        this.userIdByEmail.set(email, id);
      }
      for (const [openId, id] of prior.userIdByTikTokOpenId.entries()) {
        this.userIdByTikTokOpenId.set(openId, id);
      }
      for (const [handle, id] of prior.userIdByTikTokUsername.entries()) {
        this.userIdByTikTokUsername.set(handle, id);
      }
      for (const [tok, ses] of prior.sessions.entries()) {
        this.sessions.set(tok, { ...ses });
      }
      this.hydratedFromSupabase = prior.hydratedFromSupabase;
    }

    AccountStore.activeStoresByScope.set(this.scope, this);

    if (this.scope === 'prod') {
      void this.ensureHydratedFromSupabaseAsync().then(async () => {
        await this.seedBootstrapOwnerFromEnvIfConfiguredAsync();
      });
    }
  }

  private normalizeBoundTikTokUsername(raw: string | undefined | null): string | null {
    if (!raw || typeof raw !== 'string') return null;
    const sanitized = sanitizeUsername(raw);
    if (!sanitized.ok) return null;
    const lower = sanitized.username.toLowerCase();
    if (!lower || lower === DEFAULT_TIKTOK_USERNAME.toLowerCase()) {
      return null;
    }
    return lower;
  }

  private unindexUserTikTokUsername(userId: string): void {
    for (const [handle, ownerId] of this.userIdByTikTokUsername.entries()) {
      if (ownerId === userId) {
        this.userIdByTikTokUsername.delete(handle);
      }
    }
  }

  private indexUserTikTokUsername(user: StoredUserAccount): void {
    this.unindexUserTikTokUsername(user.id);
    const candidate =
      this.normalizeBoundTikTokUsername(user.tiktokBinding?.username) ??
      this.normalizeBoundTikTokUsername(user.settings?.tiktokUsername);
    if (!candidate) return;
    const existingOwner = this.userIdByTikTokUsername.get(candidate);
    const existingOwnerRecord = existingOwner ? this.usersById.get(existingOwner) : undefined;
    // Never let an admin's temporary handle overwrite a non-admin user's exclusive index
    if (
      existingOwner &&
      existingOwner !== user.id &&
      existingOwnerRecord &&
      this.isAdminAccountRecord(user) &&
      !this.isAdminAccountRecord(existingOwnerRecord)
    ) {
      return;
    }
    if (!existingOwner || existingOwner === user.id || !existingOwnerRecord) {
      this.userIdByTikTokUsername.set(candidate, user.id);
    }
  }

  private checkExclusiveTikTokUsername(
    userId: string,
    rawUsername: string,
    options?: { ignoreAdminOwners?: boolean },
  ):
    | { ok: true; normalized: string | null; cleanDisplay: string }
    | { ok: false; statusCode: number; error: string } {
    const sanitized = sanitizeUsername(rawUsername);
    if (!sanitized.ok) {
      return { ok: false, statusCode: 400, error: sanitized.error };
    }
    const normalized = this.normalizeBoundTikTokUsername(sanitized.username);
    if (normalized) {
      const existingOwner = this.userIdByTikTokUsername.get(normalized);
      const existingOwnerRecord = existingOwner ? this.usersById.get(existingOwner) : undefined;
      if (existingOwner && existingOwner !== userId && existingOwnerRecord) {
        if (!(options?.ignoreAdminOwners && this.isAdminAccountRecord(existingOwnerRecord))) {
          return {
            ok: false,
            statusCode: 409,
            error: EXCLUSIVE_PROFILE_BINDING_CONFLICT_MESSAGE,
          };
        }
      }
      const pendingOwner = this.pendingTikTokBindingsByUsername.get(normalized);
      if (pendingOwner && pendingOwner !== userId) {
        return {
          ok: false,
          statusCode: 409,
          error: EXCLUSIVE_PROFILE_BINDING_CONFLICT_MESSAGE,
        };
      }
    }
    return { ok: true, normalized, cleanDisplay: sanitized.username };
  }

  getScope(): string {
    return this.scope;
  }

  isSupabaseReady(): boolean {
    return getServerSupabaseClient() !== null;
  }

  async ensureHydratedFromSupabaseAsync(forceRefresh = false): Promise<boolean> {
    if (!this.isSupabaseReady()) {
      return false;
    }
    if (this.hydratedFromSupabase && !forceRefresh) {
      return true;
    }
    if (this.hydrationPromise && !forceRefresh) {
      return this.hydrationPromise;
    }

    const promise = (async (): Promise<boolean> => {
      if (forceRefresh && this.dirtyHeartbeatUsers.size > 0) {
        await this.flushToSupabaseAsync();
      }
      const loaded = await loadAllAccountsAndSessionsFromSupabase(this.scope);
      if (!loaded.ok) {
        return false;
      }

      const sortedByCreated = [...loaded.users].sort((a, b) => a.createdAt - b.createdAt);
      const now = Date.now();

      if (forceRefresh) {
        const nextUsersById = new Map<string, StoredUserAccount>();
        const nextUserIdByEmail = new Map<string, string>();
        const nextUserIdByTikTokOpenId = new Map<string, string>();
        const nextUserIdByTikTokUsername = new Map<string, string>();
        const nextSessions = new Map<string, ActiveSessionRecord>();

        for (const user of sortedByCreated) {
          nextUsersById.set(user.id, user);
          nextUserIdByEmail.set(user.email, user.id);
          if (user.tiktokOpenId) {
            nextUserIdByTikTokOpenId.set(user.tiktokOpenId, user.id);
          }
          const candidate =
            this.normalizeBoundTikTokUsername(user.tiktokBinding?.username) ??
            this.normalizeBoundTikTokUsername(user.settings?.tiktokUsername);
          if (candidate) {
            const existingOwner = nextUserIdByTikTokUsername.get(candidate);
            if (!existingOwner || existingOwner === user.id || !nextUsersById.has(existingOwner)) {
              nextUserIdByTikTokUsername.set(candidate, user.id);
            }
          }
        }

        for (const s of loaded.sessions) {
          if (s.expiresAt > now && nextUsersById.has(s.userId)) {
            nextSessions.set(s.token, s);
          }
        }

        // Atomic map swap so concurrent readers never observe empty maps mid-refresh
        this.usersById = nextUsersById;
        this.userIdByEmail = nextUserIdByEmail;
        this.userIdByTikTokOpenId = nextUserIdByTikTokOpenId;
        this.userIdByTikTokUsername = nextUserIdByTikTokUsername;
        this.sessions = nextSessions;
      } else {
        for (const user of sortedByCreated) {
          this.usersById.set(user.id, user);
          this.userIdByEmail.set(user.email, user.id);
          if (user.tiktokOpenId) {
            this.userIdByTikTokOpenId.set(user.tiktokOpenId, user.id);
          }
          this.indexUserTikTokUsername(user);
        }

        for (const s of loaded.sessions) {
          if (s.expiresAt > now && this.usersById.has(s.userId)) {
            this.sessions.set(s.token, s);
          }
        }
      }

      this.hydratedFromSupabase = true;
      return true;
    })();

    this.hydrationPromise = promise;
    try {
      return await promise;
    } finally {
      if (this.hydrationPromise === promise) {
        this.hydrationPromise = null;
      }
    }
  }

  async reloadFromSupabaseAsync(): Promise<boolean> {
    return this.ensureHydratedFromSupabaseAsync(true);
  }

  async ensureLoadedFromSupabase(): Promise<boolean> {
    return this.ensureHydratedFromSupabaseAsync();
  }

  async verifyAccountExistsInSupabaseAsync(userId: string): Promise<UserAccountPublic | null> {
    if (this.dirtyHeartbeatUsers.has(userId)) {
      const dirtyUser = this.usersById.get(userId);
      this.dirtyHeartbeatUsers.delete(userId);
      if (dirtyUser) {
        await updateAccountInSupabase(dirtyUser, this.scope);
      }
    }
    const found = await findAccountInSupabaseById(userId, this.scope);
    return found ? this.toPublic(found) : null;
  }

  async flushToSupabaseAsync(): Promise<void> {
    if (this.dirtyHeartbeatUsers.size > 0) {
      const pendingUsers = Array.from(this.dirtyHeartbeatUsers);
      this.dirtyHeartbeatUsers.clear();
      for (const uid of pendingUsers) {
        const user = this.usersById.get(uid);
        if (user) {
          void updateAccountInSupabase(user, this.scope);
        }
      }
    }
    await flushPendingSupabaseWrites(this.scope);
  }

  flushToDiskSync(): void {
    void this.flushToSupabaseAsync();
  }

  async purgeScopeFromSupabaseAsync(): Promise<void> {
    this.dirtyHeartbeatUsers.clear();
    this.lastHeartbeatPersistAtByUser.clear();
    this.pendingTikTokBindingsByUsername.clear();
    this.claimedSignupBonusEmails.clear();
    this.claimedSignupBonusOpenIds.clear();
    await purgeScopeFromSupabase(this.scope);
    this.usersById.clear();
    this.userIdByEmail.clear();
    this.userIdByTikTokOpenId.clear();
    this.userIdByTikTokUsername.clear();
    this.sessions.clear();
  }

  isAdminEmail(rawEmail: string): boolean {
    const clean = normalizeEmail(rawEmail);
    if (!clean) return false;
    const envAdmin = normalizeEmail(process.env.ADMIN_BOOTSTRAP_EMAIL || '');
    const envOwner = normalizeEmail(process.env.OWNER_BOOTSTRAP_EMAIL || '');
    return (
      clean === 'bottaraujoalisson@gmail.com' ||
      (Boolean(envAdmin) && clean === envAdmin) ||
      (Boolean(envOwner) && clean === envOwner)
    );
  }

  isAdminTikTokOpenId(rawOpenId?: string | null): boolean {
    const clean = typeof rawOpenId === 'string' ? rawOpenId.trim() : '';
    if (!clean) return false;
    const rawList = process.env.ADMIN_TIKTOK_OPEN_IDS || '';
    if (!rawList.trim()) return false;
    return rawList
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .includes(clean);
  }

  isAdminAccountRecord(user: Pick<StoredUserAccount, 'email' | 'tiktokOpenId'>): boolean {
    return this.isAdminEmail(user.email) || this.isAdminTikTokOpenId(user.tiktokOpenId);
  }

  async purgeSyntheticTestAccountsAsync(): Promise<{
    purgedAccountsCount: number;
    purgedAccountIds: string[];
  }> {
    const removedIds = new Set<string>();
    for (const [id, user] of this.usersById.entries()) {
      if (
        isSyntheticTestAccountRecord({
          id: user.id,
          email: user.email,
          displayName: user.displayName,
        })
      ) {
        removedIds.add(id);
        this.unindexUserTikTokUsername(id);
        this.usersById.delete(id);
        this.userIdByEmail.delete(user.email);
        if (user.tiktokOpenId) {
          this.userIdByTikTokOpenId.delete(user.tiktokOpenId);
        }
      }
    }
    for (const [tok, ses] of this.sessions.entries()) {
      if (
        removedIds.has(ses.userId) ||
        tok.startsWith('__t_') ||
        ses.userId.startsWith('__t_')
      ) {
        this.sessions.delete(tok);
        void deleteSessionFromSupabase(tok, this.scope);
      }
    }
    const dbPurge =
      this.scope === 'prod'
        ? await purgeSyntheticTestDataFromSupabase()
        : { ok: true, purgedAccountsCount: 0, purgedAccountIds: [] as string[] };
    for (const id of dbPurge.purgedAccountIds) {
      removedIds.add(id);
    }
    return {
      purgedAccountsCount: removedIds.size,
      purgedAccountIds: Array.from(removedIds),
    };
  }

  private async seedBootstrapOwnerFromEnvIfConfiguredAsync(): Promise<void> {
    if (!this.isSupabaseReady()) return;

    // 1. In production scope, seed bootstrap Admin account ONLY when both email and strong password (>= 12 chars) are configured
    if (this.scope === 'prod') {
      const adminEmail = normalizeEmail(process.env.ADMIN_BOOTSTRAP_EMAIL?.trim() || '');
      const adminPassword = process.env.ADMIN_BOOTSTRAP_PASSWORD?.trim() || '';
      if (adminEmail && adminPassword.length >= 12 && !this.userIdByEmail.has(adminEmail)) {
        const adminUser: StoredUserAccount = {
          id: `usr_admin_${crypto.createHash('sha256').update(adminEmail).digest('hex').slice(0, 12)}`,
          email: adminEmail,
          displayName: 'Administrador Level Up Live',
          passwordHash: await hashPasswordScryptAsync(adminPassword),
          createdAt: Date.now(),
          tiktokBinding: null,
          settings: createDefaultAccountSettings(),
          metrics: createDefaultPerformanceMetrics(),
        };
        const res = await insertAccountInSupabase(adminUser, this.scope);
        if (res.ok) {
          this.usersById.set(adminUser.id, adminUser);
          this.userIdByEmail.set(adminUser.email, adminUser.id);
        }
      }
    }

    // 2. Optional custom owner bootstrap from env (require >= 12 chars strong password)
    const rawEmail = process.env.OWNER_BOOTSTRAP_EMAIL?.trim() || '';
    const rawPassword = process.env.OWNER_BOOTSTRAP_PASSWORD?.trim() || '';
    if (!rawEmail || rawPassword.length < 12) return;
    const ownerEmail = normalizeEmail(rawEmail);
    if (!ownerEmail || this.userIdByEmail.has(ownerEmail)) return;
    const defaultSettings = createDefaultAccountSettings();
    const ownerNow = Date.now();
    const ownerUser: StoredUserAccount = {
      id: `usr_owner_${crypto.createHash('sha256').update(ownerEmail).digest('hex').slice(0, 12)}`,
      email: ownerEmail,
      displayName: ownerEmail.split('@')[0],
      passwordHash: await hashPasswordScryptAsync(rawPassword),
      createdAt: ownerNow,
      tiktokBinding: null,
      settings: defaultSettings,
      metrics: {
        ...createDefaultPerformanceMetrics(),
        timeWallet: createEmptyTimeWallet(),
      },
    };
    const res = await insertAccountInSupabase(ownerUser, this.scope);
    if (res.ok) {
      this.usersById.set(ownerUser.id, ownerUser);
      this.userIdByEmail.set(ownerUser.email, ownerUser.id);
    }
  }

  private toPublic(user: StoredUserAccount): UserAccountPublic {
    const isAdmin = this.isAdminAccountRecord(user);
    const timeWallet = sanitizeTimeWallet(user.metrics.timeWallet);
    const weeklySanitized = user.metrics.battleTikTokWeeklyTop
      ? sanitizeWeeklyTopState(user.metrics.battleTikTokWeeklyTop, user.id)
      : null;
    const weeklyTop =
      weeklySanitized && hasWeeklyTopData(weeklySanitized) ? weeklySanitized : null;
    const dailySanitized = user.metrics.battleTikTokDailyState
      ? sanitizeDailyState(user.metrics.battleTikTokDailyState, user.id)
      : null;
    const dailyState =
      dailySanitized && hasDailyStateData(dailySanitized) ? dailySanitized : null;
    const bindingUsername = extractBoundTikTokHandle(user.tiktokBinding?.username) || '';
    const settingsUsername = extractBoundTikTokHandle(user.settings.tiktokUsername) || '';
    const syncedTikTokUsername = bindingUsername || settingsUsername || undefined;
    const tiktokUsernameMissing = Boolean(user.tiktokOpenId && !syncedTikTokUsername);
    const authProvider: 'tiktok_oauth' | 'legacy_email' = user.tiktokOpenId
      ? 'tiktok_oauth'
      : 'legacy_email';
    const lastLoginAt = Math.max(
      user.tiktokBinding?.syncedAt || 0,
      user.metrics.lastLiveAt || 0,
      user.createdAt || 0,
    );

    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      createdAt: user.createdAt,
      ...(isAdmin ? { isAdmin: true, unlimitedAccess: true } : {}),
      ...(user.tiktokOpenId ? { tiktokOpenId: user.tiktokOpenId } : {}),
      ...(user.tiktokBinding?.unionId ? { tiktokUnionId: user.tiktokBinding.unionId } : {}),
      ...(syncedTikTokUsername ? { tiktokUsername: syncedTikTokUsername } : {}),
      ...(tiktokUsernameMissing ? { tiktokUsernameMissing: true } : {}),
      authProvider,
      lastLoginAt,
      ...(user.avatarUrl ? { avatarUrl: user.avatarUrl } : {}),
      tiktokBinding: user.tiktokBinding ? { ...user.tiktokBinding } : null,
      settings: {
        ...user.settings,
        tiktokUsername: syncedTikTokUsername || '',
        ...(Array.isArray(user.settings.selectedGiftIds)
          ? { selectedGiftIds: [...user.settings.selectedGiftIds] }
          : {}),
        ...(Array.isArray(user.settings.towerGiftRules)
          ? { towerGiftRules: user.settings.towerGiftRules.map((r) => ({ ...r })) }
          : {}),
      },
      metrics: {
        ...createDefaultPerformanceMetrics(),
        ...(user.metrics.wallet ? { wallet: sanitizeCreditWallet(user.metrics.wallet) } : {}),
        timeWallet,
        ...(weeklyTop ? { battleTikTokWeeklyTop: weeklyTop } : {}),
        ...(dailyState ? { battleTikTokDailyState: dailyState } : {}),
      },
      wallet: sanitizeCreditWallet(user.metrics.wallet),
      timeWallet,
    };
  }

  async getAdminAuditSnapshotAsync(): Promise<{
    accounts: Array<UserAccountPublic & { activeSessionCount: number }>;
    sessions: Array<{
      tokenPrefix: string;
      userId: string;
      userEmail: string;
      userDisplayName: string;
      createdAt: number;
      expiresAt: number;
      ttlRemainingMinutes: number;
    }>;
  }> {
    await this.ensureHydratedFromSupabaseAsync(true);
    const now = Date.now();
    const sessionCountByUser = new Map<string, number>();
    const sessions: Array<{
      tokenPrefix: string;
      userId: string;
      userEmail: string;
      userDisplayName: string;
      createdAt: number;
      expiresAt: number;
      ttlRemainingMinutes: number;
    }> = [];

    for (const [token, ses] of this.sessions.entries()) {
      if (ses.expiresAt <= now) continue;
      sessionCountByUser.set(ses.userId, (sessionCountByUser.get(ses.userId) ?? 0) + 1);
      const owner = this.usersById.get(ses.userId);
      sessions.push({
        tokenPrefix: token.slice(0, 12),
        userId: ses.userId,
        userEmail: owner?.email ?? 'desconhecido',
        userDisplayName: owner?.displayName ?? 'Usuário',
        createdAt: ses.createdAt,
        expiresAt: ses.expiresAt,
        ttlRemainingMinutes: Math.max(0, Math.round((ses.expiresAt - now) / 60_000)),
      });
    }

    sessions.sort((a, b) => b.createdAt - a.createdAt);

    const accounts = Array.from(this.usersById.values())
      .map((u) => ({
        ...this.toPublic(u),
        activeSessionCount: sessionCountByUser.get(u.id) ?? 0,
      }))
      .sort((a, b) => b.createdAt - a.createdAt);

    return { accounts, sessions };
  }

  async getPublicAccountsMapAsync(): Promise<Map<string, UserAccountPublic>> {
    if (this.isSupabaseReady()) {
      await this.ensureHydratedFromSupabaseAsync(false);
    }
    const map = new Map<string, UserAccountPublic>();
    for (const user of this.usersById.values()) {
      map.set(user.id, this.toPublic(user));
    }
    return map;
  }

  async findAccountByEmailAsync(rawEmail: string): Promise<UserAccountPublic | null> {
    const clean = normalizeEmail(rawEmail);
    if (!clean) return null;
    if (this.isSupabaseReady()) {
      await this.ensureHydratedFromSupabaseAsync(false);
    }
    const userId = this.userIdByEmail.get(clean);
    if (!userId) return null;
    const user = this.usersById.get(userId);
    return user ? this.toPublic(user) : null;
  }

  async revokeSessionByPrefixAsync(
    tokenPrefix: string,
  ): Promise<{ ok: boolean; revokedCount: number; error?: string }> {
    if (!this.isSupabaseReady()) {
      return {
        ok: false,
        revokedCount: 0,
        error: 'Serviço temporariamente indisponível no momento.',
      };
    }
    await this.ensureHydratedFromSupabaseAsync();
    const cleanPrefix = tokenPrefix.trim().toLowerCase();
    if (cleanPrefix.length < 6) {
      return { ok: false, revokedCount: 0, error: 'Prefixo de sessão inválido.' };
    }
    const matchingTokens: string[] = [];
    for (const token of this.sessions.keys()) {
      if (token.toLowerCase().startsWith(cleanPrefix)) {
        matchingTokens.push(token);
      }
    }
    for (const token of matchingTokens) {
      this.sessions.delete(token);
      await deleteSessionFromSupabase(token, this.scope);
    }
    return { ok: true, revokedCount: matchingTokens.length };
  }

  getDiagnostics(): AccountStoreDiagnostics {
    return {
      totalAccounts: this.usersById.size,
      activeSessions: this.sessions.size,
      rateLimitBuckets: this.rateLimits.size,
      storageEngine: 'supabase',
      supabaseConnected: this.isSupabaseReady(),
      hydratedFromSupabase: this.hydratedFromSupabase,
    };
  }

  checkRateLimit(
    clientKey: string,
    maxAttempts = AUTH_RATE_MAX_ATTEMPTS,
    windowMs = AUTH_RATE_WINDOW_MS,
  ): boolean {
    const now = Date.now();
    if (this.rateLimits.size > 500) {
      for (const [key, item] of this.rateLimits.entries()) {
        if (now >= item.resetAt) this.rateLimits.delete(key);
      }
      if (this.rateLimits.size >= MAX_AUTH_RATE_BUCKETS) {
        // Prefer evicting non-locked buckets first so attackers cannot flush active lockouts via key flooding
        for (const [key, item] of this.rateLimits.entries()) {
          if (this.rateLimits.size < MAX_AUTH_RATE_BUCKETS) break;
          if (item.count < maxAttempts) {
            this.rateLimits.delete(key);
          }
        }
        while (this.rateLimits.size >= MAX_AUTH_RATE_BUCKETS) {
          const oldestKey = this.rateLimits.keys().next().value;
          if (!oldestKey) break;
          this.rateLimits.delete(oldestKey);
        }
      }
    }
    const entry = this.rateLimits.get(clientKey);
    if (!entry || now >= entry.resetAt) {
      this.rateLimits.set(clientKey, { count: 1, resetAt: now + windowMs });
      return true;
    }
    if (entry.count >= maxAttempts) {
      return false;
    }
    entry.count += 1;
    return true;
  }

  checkAccountBruteForceLimit(
    bucketPrefix: 'login_acct' | 'recover_acct' | 'passwd_acct' | 'sync_acct',
    rawEmail: string,
    maxAttempts = 8,
    windowMs = AUTH_RATE_WINDOW_MS,
  ): boolean {
    const cleanEmail = normalizeEmail(rawEmail);
    if (!cleanEmail) return true;
    return this.checkRateLimit(`${bucketPrefix}:${cleanEmail}`, maxAttempts, windowMs);
  }

  private enforceSessionBounds(userId: string, now: number): string[] {
    const evictedTokens: string[] = [];
    const userTokens: { token: string; createdAt: number }[] = [];
    for (const [k, s] of this.sessions.entries()) {
      if (s.expiresAt <= now) {
        this.sessions.delete(k);
        evictedTokens.push(k);
      } else if (s.userId === userId) {
        userTokens.push({ token: k, createdAt: s.createdAt });
      }
    }
    if (userTokens.length >= MAX_SESSIONS_PER_USER) {
      userTokens.sort((a, b) => a.createdAt - b.createdAt);
      const excessCount = userTokens.length - MAX_SESSIONS_PER_USER + 1;
      for (let i = 0; i < excessCount; i++) {
        this.sessions.delete(userTokens[i].token);
        evictedTokens.push(userTokens[i].token);
      }
    }

    while (this.sessions.size >= MAX_TOTAL_SESSIONS) {
      const oldestToken = this.sessions.keys().next().value;
      if (!oldestToken) break;
      this.sessions.delete(oldestToken);
      evictedTokens.push(oldestToken);
    }
    return evictedTokens;
  }

  private createSessionSync(userId: string): ActiveSessionRecord {
    const token = crypto.randomBytes(32).toString('hex');
    const now = Date.now();
    const evicted = this.enforceSessionBounds(userId, now);
    for (const oldTok of evicted) {
      void deleteSessionFromSupabase(oldTok, this.scope);
    }
    const session: ActiveSessionRecord = {
      token,
      userId,
      createdAt: now,
      expiresAt: now + SESSION_TTL_MS,
    };
    this.sessions.set(token, session);
    void insertSessionInSupabase(session, this.scope);
    return session;
  }

  private async createSessionAsync(
    userId: string,
  ): Promise<{ ok: true; session: ActiveSessionRecord } | { ok: false; error: string }> {
    const token = crypto.randomBytes(32).toString('hex');
    const now = Date.now();
    const evicted = this.enforceSessionBounds(userId, now);
    for (const oldTok of evicted) {
      void deleteSessionFromSupabase(oldTok, this.scope);
    }
    const session: ActiveSessionRecord = {
      token,
      userId,
      createdAt: now,
      expiresAt: now + SESSION_TTL_MS,
    };
    this.sessions.set(token, session);
    const saved = await insertSessionInSupabase(session, this.scope);
    if (!saved.ok) {
      this.sessions.delete(token);
      return { ok: false, error: saved.error || 'Falha ao iniciar sessão.' };
    }
    return { ok: true, session };
  }

  register(input: {
    displayName: string;
    email: string;
    password: string;
  }):
    | { ok: true; token: string; account: UserAccountPublic; signupBonusGranted: boolean }
    | { ok: false; statusCode: number; error: string } {
    if (!this.isSupabaseReady()) {
      return {
        ok: false,
        statusCode: 503,
        error: 'Serviço temporariamente indisponível no momento.',
      };
    }
    const check = validateRegistrationInput(input);
    if (!check.ok) {
      return { ok: false, statusCode: 400, error: check.error };
    }

    if (check.data.email.endsWith('@oauth.tiktok.local')) {
      return {
        ok: false,
        statusCode: 400,
        error: 'Este domínio de e-mail é reservado para login via TikTok.',
      };
    }

    if (
      this.userIdByEmail.has(check.data.email) ||
      this.pendingRegistrationsByEmail.has(check.data.email)
    ) {
      return {
        ok: false,
        statusCode: 409,
        error: 'Já existe uma conta cadastrada com este e-mail. Faça login para continuar.',
      };
    }

    const now = Date.now();
    const canReceiveBonus = !this.claimedSignupBonusEmails.has(check.data.email);
    const bonusRes = canReceiveBonus
      ? grantFirstSignupBonusToTimeWallet(
          createEmptyTimeWallet(),
          { actor: 'signup:email' },
          now,
        )
      : { wallet: createEmptyTimeWallet(), granted: false, addedSeconds: 0 };

    const user: StoredUserAccount = {
      id: `usr_${crypto.randomUUID()}`,
      email: check.data.email,
      displayName: check.data.displayName,
      passwordHash: hashPasswordScrypt(check.data.password),
      createdAt: now,
      tiktokBinding: null,
      settings: createDefaultAccountSettings(),
      metrics: {
        ...createDefaultPerformanceMetrics(),
        timeWallet: bonusRes.wallet,
      },
    };

    this.usersById.set(user.id, user);
    this.userIdByEmail.set(user.email, user.id);
    if (bonusRes.granted) {
      this.claimedSignupBonusEmails.add(check.data.email);
    }
    void insertAccountInSupabase(user, this.scope);

    const session = this.createSessionSync(user.id);
    return {
      ok: true,
      token: session.token,
      account: this.toPublic(user),
      signupBonusGranted: bonusRes.granted,
    };
  }

  async registerAsync(input: {
    displayName: string;
    email: string;
    password: string;
    eligibleForFreeLive?: boolean;
  }): Promise<
    | { ok: true; token: string; account: UserAccountPublic; signupBonusGranted: boolean }
    | { ok: false; statusCode: number; error: string }
  > {
    if (!this.isSupabaseReady()) {
      return {
        ok: false,
        statusCode: 503,
        error: 'Serviço temporariamente indisponível no momento.',
      };
    }
    await this.ensureHydratedFromSupabaseAsync();

    const check = validateRegistrationInput(input);
    if (!check.ok) {
      return { ok: false, statusCode: 400, error: check.error };
    }

    if (check.data.email.endsWith('@oauth.tiktok.local')) {
      return {
        ok: false,
        statusCode: 400,
        error: 'Este domínio de e-mail é reservado para login via TikTok.',
      };
    }

    // In production, never allow public self-registration of reserved admin/bootstrap emails
    if (
      (this.scope === 'prod' || process.env.NODE_ENV === 'production') &&
      this.isAdminEmail(check.data.email)
    ) {
      return {
        ok: false,
        statusCode: 403,
        error: 'Este endereço de e-mail é reservado e não pode ser cadastrado publicamente.',
      };
    }

    if (
      this.userIdByEmail.has(check.data.email) ||
      this.pendingRegistrationsByEmail.has(check.data.email)
    ) {
      return {
        ok: false,
        statusCode: 409,
        error: 'Já existe uma conta cadastrada com este e-mail. Faça login para continuar.',
      };
    }

    this.pendingRegistrationsByEmail.add(check.data.email);
    try {
      const passwordHash = await hashPasswordScryptAsync(check.data.password);
      if (this.userIdByEmail.has(check.data.email)) {
        return {
          ok: false,
          statusCode: 409,
          error: 'Já existe uma conta cadastrada com este e-mail. Faça login para continuar.',
        };
      }

      const now = Date.now();
      const canReceiveBonus =
        input.eligibleForFreeLive !== false && !this.claimedSignupBonusEmails.has(check.data.email);
      const bonusRes = canReceiveBonus
        ? grantFirstSignupBonusToTimeWallet(
            createEmptyTimeWallet(),
            { actor: 'signup:email' },
            now,
          )
        : { wallet: createEmptyTimeWallet(), granted: false, addedSeconds: 0 };

      const user: StoredUserAccount = {
        id: `usr_${crypto.randomUUID()}`,
        email: check.data.email,
        displayName: check.data.displayName,
        passwordHash,
        createdAt: now,
        tiktokBinding: null,
        settings: createDefaultAccountSettings(),
        metrics: {
          ...createDefaultPerformanceMetrics(),
          timeWallet: bonusRes.wallet,
        },
      };

      this.usersById.set(user.id, user);
      this.userIdByEmail.set(user.email, user.id);

      // Insert account row BEFORE creating session row to guarantee foreign key integrity
      const accSaved = await insertAccountInSupabase(user, this.scope);
      if (!accSaved.ok) {
        this.usersById.delete(user.id);
        this.userIdByEmail.delete(user.email);
        return {
          ok: false,
          statusCode: 503,
          error: accSaved.error || 'Não foi possível concluir o cadastro no momento.',
        };
      }

      const sessionRes = await this.createSessionAsync(user.id);
      if (!sessionRes.ok) {
        this.usersById.delete(user.id);
        this.userIdByEmail.delete(user.email);
        void deleteAccountFromSupabase(user.id, this.scope);
        return {
          ok: false,
          statusCode: 503,
          error: sessionRes.error || 'Não foi possível iniciar a sessão após o cadastro.',
        };
      }

      if (bonusRes.granted) {
        this.claimedSignupBonusEmails.add(check.data.email);
      }

      return {
        ok: true,
        token: sessionRes.session.token,
        account: this.toPublic(user),
        signupBonusGranted: bonusRes.granted,
      };
    } finally {
      this.pendingRegistrationsByEmail.delete(check.data.email);
    }
  }

  login(input: {
    email: string;
    password: string;
  }):
    | { ok: true; token: string; account: UserAccountPublic; signupBonusGranted: false }
    | { ok: false; statusCode: number; error: string } {
    if (!this.isSupabaseReady()) {
      return {
        ok: false,
        statusCode: 503,
        error: 'Serviço temporariamente indisponível no momento.',
      };
    }
    const check = validateLoginInput(input);
    if (!check.ok) {
      return { ok: false, statusCode: 400, error: check.error };
    }

    if (check.data.email.endsWith('@oauth.tiktok.local')) {
      return {
        ok: false,
        statusCode: 401,
        error: 'Use o botão Entrar com TikTok para acessar esta conta.',
      };
    }

    const userId = this.userIdByEmail.get(check.data.email);
    const user = userId ? this.usersById.get(userId) : undefined;
    if (!user || !verifyPasswordScrypt(check.data.password, user.passwordHash)) {
      return {
        ok: false,
        statusCode: 401,
        error: 'E-mail ou senha incorretos.',
      };
    }

    const session = this.createSessionSync(user.id);
    return {
      ok: true,
      token: session.token,
      account: this.toPublic(user),
      signupBonusGranted: false,
    };
  }

  async loginAsync(input: {
    email: string;
    password: string;
  }): Promise<
    | { ok: true; token: string; account: UserAccountPublic; signupBonusGranted: false }
    | { ok: false; statusCode: number; error: string }
  > {
    if (!this.isSupabaseReady()) {
      return {
        ok: false,
        statusCode: 503,
        error: 'Serviço temporariamente indisponível no momento.',
      };
    }
    await this.ensureHydratedFromSupabaseAsync();

    const check = validateLoginInput(input);
    if (!check.ok) {
      return { ok: false, statusCode: 400, error: check.error };
    }

    if (check.data.email.endsWith('@oauth.tiktok.local')) {
      return {
        ok: false,
        statusCode: 401,
        error: 'Use o botão Entrar com TikTok para acessar esta conta.',
      };
    }

    const userId = this.userIdByEmail.get(check.data.email);
    const user = userId ? this.usersById.get(userId) : undefined;
    if (!user) {
      // Constant-time dummy scrypt to prevent timing-based email enumeration
      await verifyPasswordScryptAsync(check.data.password, DUMMY_PASSWORD_HASH);
      return {
        ok: false,
        statusCode: 401,
        error: 'E-mail ou senha incorretos.',
      };
    }
    if (!(await verifyPasswordScryptAsync(check.data.password, user.passwordHash))) {
      return {
        ok: false,
        statusCode: 401,
        error: 'E-mail ou senha incorretos.',
      };
    }

    const sessionRes = await this.createSessionAsync(user.id);
    if (!sessionRes.ok) {
      return {
        ok: false,
        statusCode: 503,
        error: sessionRes.error,
      };
    }
    return {
      ok: true,
      token: sessionRes.session.token,
      account: this.toPublic(user),
      signupBonusGranted: false,
    };
  }

  loginWithTikTok(profile: {
    openId: string;
    unionId?: string;
    displayName: string;
    username?: string;
    avatarUrl?: string;
    usernameMissing?: boolean;
  }):
    | {
        ok: true;
        token: string;
        account: UserAccountPublic;
        isNewAccount?: boolean;
        signupBonusGranted?: boolean;
      }
    | { ok: false; statusCode: number; error: string } {
    if (!this.isSupabaseReady()) {
      return {
        ok: false,
        statusCode: 503,
        error: 'Serviço temporariamente indisponível no momento.',
      };
    }
    const cleanOpenId =
      typeof profile.openId === 'string' ? profile.openId.trim().slice(0, 128) : '';
    if (!cleanOpenId) {
      return { ok: false, statusCode: 400, error: 'Identificador do TikTok inválido.' };
    }

    const cleanUnionId =
      typeof profile.unionId === 'string' && profile.unionId.trim()
        ? profile.unionId.trim().slice(0, 128)
        : undefined;
    const cleanName =
      typeof profile.displayName === 'string' && profile.displayName.trim().length >= 2
        ? profile.displayName.trim().slice(0, 60)
        : cleanOpenId.slice(0, 60);
    const cleanAvatar =
      typeof profile.avatarUrl === 'string' && profile.avatarUrl.trim().startsWith('https://')
        ? profile.avatarUrl.trim().slice(0, 500)
        : undefined;
    const parsedUsername =
      typeof profile.username === 'string' && profile.username.trim()
        ? sanitizeUsername(profile.username.trim())
        : null;
    const cleanUsername = parsedUsername && parsedUsername.ok ? parsedUsername.username : '';
    const now = Date.now();

    // 1. Always look up first by immutable tiktok_open_id
    const existingId = this.userIdByTikTokOpenId.get(cleanOpenId);
    let user = existingId ? this.usersById.get(existingId) : undefined;
    const isNewAccount = !user;
    let signupBonusGranted = false;

    if (!user) {
      const digest = crypto.createHash('sha256').update(cleanOpenId).digest('hex').slice(0, 20);
      const syntheticEmail = `tiktok_${digest}@oauth.tiktok.local`;
      const canReceiveBonus =
        !this.claimedSignupBonusOpenIds.has(cleanOpenId) &&
        !this.claimedSignupBonusEmails.has(syntheticEmail);
      const bonusRes = canReceiveBonus
        ? grantFirstSignupBonusToTimeWallet(
            createEmptyTimeWallet(),
            { actor: 'signup:tiktok_oauth' },
            now,
          )
        : { wallet: createEmptyTimeWallet(), granted: false, addedSeconds: 0 };
      signupBonusGranted = bonusRes.granted;

      const defaultSettings = createDefaultAccountSettings();
      defaultSettings.tiktokUsername = cleanUsername;

      user = {
        id: `usr_tt_${crypto.randomUUID()}`,
        email: syntheticEmail,
        displayName: cleanName,
        passwordHash: hashPasswordScrypt(crypto.randomBytes(32).toString('hex')),
        createdAt: now,
        tiktokOpenId: cleanOpenId,
        ...(cleanAvatar ? { avatarUrl: cleanAvatar } : {}),
        tiktokBinding: {
          username: cleanUsername,
          boundAt: now,
          unlockAt: now,
          source: 'tiktok_oauth',
          ...(cleanUnionId ? { unionId: cleanUnionId } : {}),
          syncedAt: now,
          usernameMissing: !cleanUsername,
        },
        settings: defaultSettings,
        metrics: {
          ...createDefaultPerformanceMetrics(),
          timeWallet: bonusRes.wallet,
        },
      };
      this.usersById.set(user.id, user);
      this.userIdByEmail.set(user.email, user.id);
      this.userIdByTikTokOpenId.set(cleanOpenId, user.id);
      if (cleanUsername) {
        const normalized = this.normalizeBoundTikTokUsername(cleanUsername);
        if (normalized) {
          this.userIdByTikTokUsername.set(normalized, user.id);
        }
      }
      if (bonusRes.granted) {
        this.claimedSignupBonusOpenIds.add(cleanOpenId);
        this.claimedSignupBonusEmails.add(syntheticEmail);
      }
      void insertAccountInSupabase(user, this.scope);
    } else {
      // 2. Returning user matched by immutable open_id:
      // Automatically sync display_name, @username, unionId, and avatar_url from official TikTok API
      // while preserving 100% of hours, history, wallet, rankings, and settings intact!
      user.displayName = cleanName;
      if (cleanAvatar) {
        user.avatarUrl = cleanAvatar;
      }

      const existingBound =
        extractBoundTikTokHandle(user.tiktokBinding?.username) ||
        extractBoundTikTokHandle(user.settings?.tiktokUsername) ||
        '';
      const existingSource = user.tiktokBinding?.source;
      // Preserve manually bound or admin-assigned @ across OAuth re-logins;
      // only take OAuth username when user has not been manually/admin bound or OAuth supplies an update for an OAuth-sourced handle.
      const preservedUsername =
        existingSource === 'manual' || existingSource === 'admin'
          ? existingBound
          : cleanUsername || existingBound || '';
      const hasBoundHandle = Boolean(preservedUsername);

      user.tiktokBinding = {
        ...(user.tiktokBinding ?? {}),
        username: preservedUsername,
        boundAt: user.tiktokBinding?.boundAt ?? now,
        unlockAt: user.tiktokBinding?.unlockAt ?? now,
        source:
          existingSource === 'manual' || existingSource === 'admin'
            ? existingSource
            : 'tiktok_oauth',
        ...(cleanUnionId || user.tiktokBinding?.unionId
          ? { unionId: cleanUnionId || user.tiktokBinding?.unionId }
          : {}),
        syncedAt: now,
        usernameMissing: !hasBoundHandle,
        ...(hasBoundHandle && !this.isAdminAccountRecord(user) ? { lockedPermanent: true } : {}),
      };
      user.settings.tiktokUsername = preservedUsername;

      this.indexUserTikTokUsername(user);
      void updateAccountInSupabase(user, this.scope);
    }

    const session = this.createSessionSync(user.id);
    return {
      ok: true,
      token: session.token,
      account: this.toPublic(user),
      isNewAccount,
      signupBonusGranted,
    };
  }

  async loginWithTikTokAsync(profile: {
    openId: string;
    unionId?: string;
    displayName: string;
    username?: string;
    avatarUrl?: string;
    usernameMissing?: boolean;
  }): Promise<
    | {
        ok: true;
        token: string;
        account: UserAccountPublic;
        isNewAccount?: boolean;
        signupBonusGranted?: boolean;
      }
    | { ok: false; statusCode: number; error: string }
  > {
    if (!this.isSupabaseReady()) {
      return {
        ok: false,
        statusCode: 503,
        error: 'Serviço temporariamente indisponível no momento.',
      };
    }
    const cleanOpenId =
      typeof profile.openId === 'string' ? profile.openId.trim().slice(0, 128) : '';
    const prev = cleanOpenId ? this.pendingTikTokLoginsByOpenId.get(cleanOpenId) : undefined;
    const run = async () => {
      if (prev) {
        try {
          await prev;
        } catch {
          // ignore
        }
      }
      await this.ensureHydratedFromSupabaseAsync();
      const res = this.loginWithTikTok(profile);
      await this.flushToSupabaseAsync();
      return res;
    };
    const nextPromise = run();
    if (cleanOpenId) {
      this.pendingTikTokLoginsByOpenId.set(cleanOpenId, nextPromise);
    }
    try {
      return await nextPromise;
    } finally {
      if (cleanOpenId && this.pendingTikTokLoginsByOpenId.get(cleanOpenId) === nextPromise) {
        this.pendingTikTokLoginsByOpenId.delete(cleanOpenId);
      }
    }
  }

  logout(token: string): void {
    if (token && this.sessions.delete(token)) {
      void deleteSessionFromSupabase(token, this.scope);
    }
  }

  async logoutAsync(token: string): Promise<{ ok: boolean; error?: string }> {
    if (!this.isSupabaseReady()) {
      return { ok: false, error: 'Serviço temporariamente indisponível no momento.' };
    }
    await this.ensureHydratedFromSupabaseAsync();
    if (token) {
      this.sessions.delete(token);
      return deleteSessionFromSupabase(token, this.scope);
    }
    return { ok: true };
  }

  updateProfile(
    userId: string,
    input: { displayName: string },
  ):
    | { ok: true; account: UserAccountPublic }
    | { ok: false; statusCode: number; error: string } {
    if (!this.isSupabaseReady()) {
      return {
        ok: false,
        statusCode: 503,
        error: 'Serviço temporariamente indisponível no momento.',
      };
    }
    const user = this.usersById.get(userId);
    if (!user) {
      return { ok: false, statusCode: 404, error: 'Conta não encontrada.' };
    }
    const nameCheck = validateDisplayName(String(input.displayName ?? ''));
    if (!nameCheck.ok) {
      return { ok: false, statusCode: 400, error: nameCheck.error };
    }
    user.displayName = nameCheck.displayName;
    void updateAccountInSupabase(user, this.scope);
    return { ok: true, account: this.toPublic(user) };
  }

  async updateProfileAsync(
    userId: string,
    input: { displayName: string },
  ): Promise<
    | { ok: true; account: UserAccountPublic }
    | { ok: false; statusCode: number; error: string }
  > {
    if (!this.isSupabaseReady()) {
      return {
        ok: false,
        statusCode: 503,
        error: 'Serviço temporariamente indisponível no momento.',
      };
    }
    await this.ensureHydratedFromSupabaseAsync();
    const user = this.usersById.get(userId);
    if (!user) {
      return { ok: false, statusCode: 404, error: 'Conta não encontrada.' };
    }
    const nameCheck = validateDisplayName(String(input.displayName ?? ''));
    if (!nameCheck.ok) {
      return { ok: false, statusCode: 400, error: nameCheck.error };
    }
    const previousName = user.displayName;
    user.displayName = nameCheck.displayName;
    const saved = await updateAccountInSupabase(user, this.scope);
    if (!saved.ok) {
      user.displayName = previousName;
      return {
        ok: false,
        statusCode: 503,
        error: saved.error || 'Não foi possível atualizar o perfil.',
      };
    }
    return { ok: true, account: this.toPublic(user) };
  }

  async changePasswordAsync(
    userId: string,
    input: { currentPassword: string; newPassword: string },
  ): Promise<
    | { ok: true; token: string; account: UserAccountPublic }
    | { ok: false; statusCode: number; error: string }
  > {
    if (!this.isSupabaseReady()) {
      return {
        ok: false,
        statusCode: 503,
        error: 'Serviço temporariamente indisponível no momento.',
      };
    }
    await this.ensureHydratedFromSupabaseAsync();
    const user = this.usersById.get(userId);
    if (!user) {
      return { ok: false, statusCode: 404, error: 'Conta não encontrada.' };
    }
    if (user.email.endsWith('@oauth.tiktok.local')) {
      return {
        ok: false,
        statusCode: 400,
        error: 'Contas autenticadas via TikTok não utilizam senha local.',
      };
    }
    const rawCurrent = String(input.currentPassword ?? '');
    if (!rawCurrent.trim()) {
      return { ok: false, statusCode: 400, error: 'Informe sua senha atual.' };
    }
    if (!(await verifyPasswordScryptAsync(rawCurrent, user.passwordHash))) {
      return { ok: false, statusCode: 401, error: 'A senha atual informada está incorreta.' };
    }
    const passCheck = validateStrongPassword(String(input.newPassword ?? ''), {
      email: user.email,
      currentPassword: rawCurrent,
    });
    if (!passCheck.ok) {
      return { ok: false, statusCode: 400, error: passCheck.error };
    }
    if (await verifyPasswordScryptAsync(passCheck.password, user.passwordHash)) {
      return {
        ok: false,
        statusCode: 400,
        error: 'A nova senha deve ser diferente da senha atual.',
      };
    }
    const previousHash = user.passwordHash;
    user.passwordHash = await hashPasswordScryptAsync(passCheck.password);

    // Persist the new password hash BEFORE revoking existing sessions so a transient DB error never strands the user
    const saved = await updateAccountInSupabase(user, this.scope);
    if (!saved.ok) {
      user.passwordHash = previousHash;
      return {
        ok: false,
        statusCode: 503,
        error: saved.error || 'Não foi possível atualizar a senha.',
      };
    }

    // Revoke all previous sessions for this user and issue a fresh rotated session
    for (const [k, s] of this.sessions.entries()) {
      if (s.userId === user.id) {
        this.sessions.delete(k);
        void deleteSessionFromSupabase(k, this.scope);
      }
    }

    const sessionRes = await this.createSessionAsync(user.id);
    if (!sessionRes.ok) {
      return {
        ok: false,
        statusCode: 503,
        error: sessionRes.error || 'Senha alterada, mas não foi possível iniciar nova sessão.',
      };
    }
    return {
      ok: true,
      token: sessionRes.session.token,
      account: this.toPublic(user),
    };
  }

  async issuePasswordRecoveryTokenAsync(
    rawEmail: string,
    ttlSeconds = 900,
  ): Promise<
    | { ok: true; recoveryToken: string; expiresAt: number; account: UserAccountPublic }
    | { ok: false; statusCode: number; error: string }
  > {
    if (!this.isSupabaseReady()) {
      return {
        ok: false,
        statusCode: 503,
        error: 'Serviço temporariamente indisponível no momento.',
      };
    }
    await this.ensureHydratedFromSupabaseAsync();
    const emailCheck = validateEmail(String(rawEmail ?? ''));
    if (!emailCheck.ok) {
      return { ok: false, statusCode: 400, error: emailCheck.error };
    }
    if (emailCheck.email.endsWith('@oauth.tiktok.local')) {
      return {
        ok: false,
        statusCode: 400,
        error: 'Contas autenticadas via TikTok não utilizam senha local.',
      };
    }
    const userId = this.userIdByEmail.get(emailCheck.email);
    const user = userId ? this.usersById.get(userId) : undefined;
    if (!user) {
      return { ok: false, statusCode: 404, error: 'Conta não encontrada.' };
    }

    const supabase = getServerSupabaseClient();
    if (!supabase) {
      return { ok: false, statusCode: 503, error: 'Banco de dados indisponível.' };
    }

    const safeTtl = Math.max(120, Math.min(3600, Math.round(ttlSeconds)));
    const emailSubjectHash = crypto
      .createHmac('sha256', getCookieHmacSecret())
      .update(`pwdreset:${emailCheck.email}`)
      .digest('hex');
    const rawSecret = crypto.randomBytes(24).toString('base64url');

    const { data: tokenId, error: rpcErr } = await supabase.rpc('rpc_create_sensitive_token', {
      p_token_type: 'password_reset',
      p_subject_hash: emailSubjectHash,
      p_raw_secret: rawSecret,
      p_ttl_seconds: safeTtl,
      p_max_attempts: 5,
    });

    if (rpcErr || typeof tokenId !== 'string' || !tokenId.trim()) {
      return {
        ok: false,
        statusCode: 503,
        error: 'Não foi possível gerar o código de recuperação seguro no momento.',
      };
    }

    return {
      ok: true,
      recoveryToken: `${tokenId.trim()}.${rawSecret}`,
      expiresAt: Date.now() + safeTtl * 1000,
      account: this.toPublic(user),
    };
  }

  async recoverPasswordAsync(input: {
    email: string;
    displayName?: string;
    newPassword: string;
    recoveryToken?: string;
  }): Promise<
    | { ok: true; token: string; account: UserAccountPublic }
    | { ok: false; statusCode: number; error: string }
  > {
    if (!this.isSupabaseReady()) {
      return {
        ok: false,
        statusCode: 503,
        error: 'Serviço temporariamente indisponível no momento.',
      };
    }
    await this.ensureHydratedFromSupabaseAsync();
    const emailCheck = validateEmail(String(input.email ?? ''));
    if (!emailCheck.ok) {
      return { ok: false, statusCode: 400, error: emailCheck.error };
    }
    const passCheck = validateStrongPassword(String(input.newPassword ?? ''), {
      email: emailCheck.email,
    });
    if (!passCheck.ok) {
      return { ok: false, statusCode: 400, error: passCheck.error };
    }

    // Security hardening (VULN-01): Never allow password reset using only public displayName.
    // Password recovery requires an out-of-band server-issued single-use token (recoveryToken)
    // verified via PostgreSQL sensitive_validation_tokens (or assisted admin recovery).
    // Always return a uniform response without disclosing whether the email exists or its role.
    const rawToken = typeof input.recoveryToken === 'string' ? input.recoveryToken.trim() : '';
    if (!rawToken || !rawToken.includes('.')) {
      return {
        ok: false,
        statusCode: 403,
        error:
          'Por segurança, a redefinição de senha exige verificação assistida ou código de recuperação válido. Entre em contato com o suporte oficial.',
      };
    }

    const dotIdx = rawToken.indexOf('.');
    const tokenId = rawToken.slice(0, dotIdx).trim();
    const rawSecret = rawToken.slice(dotIdx + 1).trim();
    const supabase = getServerSupabaseClient();
    if (!supabase || !tokenId || rawSecret.length < 16) {
      return {
        ok: false,
        statusCode: 403,
        error:
          'Código de recuperação inválido ou expirado. Solicite um novo atendimento de recuperação.',
      };
    }

    const emailSubjectHash = crypto
      .createHmac('sha256', getCookieHmacSecret())
      .update(`pwdreset:${emailCheck.email}`)
      .digest('hex');

    const { data: verifyData, error: verifyErr } = await supabase.rpc('rpc_verify_sensitive_token', {
      p_token_id: tokenId,
      p_raw_secret: rawSecret,
      p_expected_token_type: 'password_reset',
      p_expected_subject_hash: emailSubjectHash,
    });

    const verifiedObj =
      verifyData && typeof verifyData === 'object' ? (verifyData as Record<string, unknown>) : null;
    const tokenValid =
      !verifyErr &&
      Boolean(verifiedObj?.valid) &&
      verifiedObj?.token_type === 'password_reset' &&
      verifiedObj?.subject_hash === emailSubjectHash;

    const userId = this.userIdByEmail.get(emailCheck.email);
    const user = userId ? this.usersById.get(userId) : undefined;
    if (!tokenValid || !user || emailCheck.email.endsWith('@oauth.tiktok.local')) {
      return {
        ok: false,
        statusCode: 403,
        error:
          'Código de recuperação inválido ou expirado. Solicite um novo código de recuperação.',
      };
    }

    const previousHash = user.passwordHash;
    user.passwordHash = await hashPasswordScryptAsync(passCheck.password);

    // Persist new password hash FIRST before revoking sessions (prevents partial-rollback orphans)
    const accSaved = await updateAccountInSupabase(user, this.scope);
    if (!accSaved.ok) {
      user.passwordHash = previousHash;
      return {
        ok: false,
        statusCode: 503,
        error: accSaved.error || 'Não foi possível redefinir a senha no momento.',
      };
    }

    for (const [k, s] of this.sessions.entries()) {
      if (s.userId === user.id) {
        this.sessions.delete(k);
        void deleteSessionFromSupabase(k, this.scope);
      }
    }

    const sessionRes = await this.createSessionAsync(user.id);
    if (!sessionRes.ok) {
      return {
        ok: false,
        statusCode: 503,
        error: sessionRes.error || 'Senha alterada, mas não foi possível iniciar sessão. Faça login.',
      };
    }
    return { ok: true, token: sessionRes.session.token, account: this.toPublic(user) };
  }

  deleteAccount(userId: string): { ok: boolean } {
    if (!this.isSupabaseReady()) return { ok: false };
    const user = this.usersById.get(userId);
    if (!user) return { ok: false };

    this.claimedSignupBonusEmails.add(user.email);
    if (user.tiktokOpenId) {
      this.claimedSignupBonusOpenIds.add(user.tiktokOpenId);
    }

    this.unindexUserTikTokUsername(userId);
    this.usersById.delete(userId);
    this.userIdByEmail.delete(user.email);
    if (user.tiktokOpenId) {
      this.userIdByTikTokOpenId.delete(user.tiktokOpenId);
    }
    for (const [k, s] of this.sessions.entries()) {
      if (s.userId === userId) {
        this.sessions.delete(k);
      }
    }
    void deleteAccountFromSupabase(userId, this.scope);
    return { ok: true };
  }

  async deleteAccountAsync(
    userId: string,
  ): Promise<{ ok: boolean; statusCode?: number; error?: string }> {
    if (!this.isSupabaseReady()) {
      return {
        ok: false,
        statusCode: 503,
        error: 'Serviço temporariamente indisponível no momento.',
      };
    }
    await this.ensureHydratedFromSupabaseAsync();
    const user = this.usersById.get(userId);
    if (!user) {
      return { ok: false, statusCode: 404, error: 'Conta não encontrada.' };
    }

    const delRes = await deleteAccountFromSupabase(userId, this.scope);
    if (!delRes.ok) {
      return {
        ok: false,
        statusCode: 503,
        error: delRes.error || 'Não foi possível excluir a conta.',
      };
    }

    this.claimedSignupBonusEmails.add(user.email);
    if (user.tiktokOpenId) {
      this.claimedSignupBonusOpenIds.add(user.tiktokOpenId);
    }

    this.unindexUserTikTokUsername(userId);
    this.usersById.delete(userId);
    this.userIdByEmail.delete(user.email);
    if (user.tiktokOpenId) {
      this.userIdByTikTokOpenId.delete(user.tiktokOpenId);
    }
    for (const [k, s] of this.sessions.entries()) {
      if (s.userId === userId) {
        this.sessions.delete(k);
      }
    }
    return { ok: true };
  }

  buildClearAccountCookie(isHttps = false): string {
    const attrs = isHttps
      ? 'SameSite=Lax; Secure; HttpOnly'
      : 'SameSite=Lax; HttpOnly';
    return `${COOKIE_VAULT_NAME}=; Path=/; Max-Age=0; ${attrs}`;
  }

  authenticateBearerHeader(authHeader: string | undefined): UserAccountPublic | null {
    if (!authHeader || typeof authHeader !== 'string') return null;
    const match = /^Bearer\s+([a-f0-9]{64})$/i.exec(authHeader.trim());
    if (!match) return null;
    const token = match[1];
    const session = this.sessions.get(token);
    if (!session) return null;

    const user = this.usersById.get(session.userId);
    if (!user) return null;

    const now = Date.now();
    const maxAbsoluteTtl = this.isAdminAccountRecord(user)
      ? ADMIN_SESSION_ABSOLUTE_MAX_TTL_MS
      : SESSION_ABSOLUTE_MAX_TTL_MS;
    const absoluteDeadline = session.createdAt + maxAbsoluteTtl;

    if (session.expiresAt <= now || now >= absoluteDeadline) {
      this.sessions.delete(token);
      void deleteSessionFromSupabase(token, this.scope);
      return null;
    }

    session.expiresAt = Math.min(now + SESSION_TTL_MS, absoluteDeadline);
    return this.toPublic(user);
  }

  async authenticateBearerHeaderAsync(
    authHeader: string | undefined,
  ): Promise<UserAccountPublic | null> {
    if (!this.isSupabaseReady()) return null;
    await this.ensureHydratedFromSupabaseAsync();
    return this.authenticateBearerHeader(authHeader);
  }

  getAccountById(userId: string): UserAccountPublic | null {
    const user = this.usersById.get(userId);
    return user ? this.toPublic(user) : null;
  }

  bindTikTokAccount(
    userId: string,
    rawUsername: string,
    confirmedPermanentLock: boolean,
    now = Date.now(),
  ):
    | { ok: true; account: UserAccountPublic }
    | { ok: false; statusCode: number; code?: string; error: string } {
    if (!this.isSupabaseReady()) {
      return {
        ok: false,
        statusCode: 503,
        error: 'Serviço temporariamente indisponível no momento.',
      };
    }
    const user = this.usersById.get(userId);
    if (!user) {
      return { ok: false, statusCode: 404, error: 'Conta não encontrada.' };
    }

    const isAdmin = this.isAdminAccountRecord(user);
    const safeNow = Number.isFinite(now) && now > 0 ? Math.trunc(now) : Date.now();
    const trimmedRaw = typeof rawUsername === 'string' ? rawUsername.trim() : '';

    if (isAdmin) {
      if (!trimmedRaw) {
        user.tiktokBinding = user.tiktokOpenId
          ? {
              ...(user.tiktokBinding ?? { boundAt: safeNow, unlockAt: safeNow }),
              username: '',
              source: 'admin',
              lockedPermanent: false,
              usernameMissing: true,
            }
          : null;
        user.settings.tiktokUsername = '';
        this.unindexUserTikTokUsername(user.id);
        void updateAccountInSupabase(user, this.scope);
        return { ok: true, account: this.toPublic(user) };
      }

      const sanitized = sanitizeUsername(trimmedRaw);
      if (!sanitized.ok) {
        return { ok: false, statusCode: 400, error: sanitized.error };
      }
      const cleanBound = extractBoundTikTokHandle(sanitized.username);
      if (!cleanBound) {
        return {
          ok: false,
          statusCode: 400,
          error: 'Informe um @ do TikTok válido.',
        };
      }

      user.tiktokBinding = {
        ...(user.tiktokBinding ?? {}),
        username: cleanBound,
        boundAt: safeNow,
        unlockAt: safeNow,
        source: 'admin',
        lockedPermanent: false,
        usernameMissing: false,
      };
      user.settings.tiktokUsername = cleanBound;
      this.indexUserTikTokUsername(user);
      void updateAccountInSupabase(user, this.scope);
      return { ok: true, account: this.toPublic(user) };
    }

    // Non-admin permanent one-time manual binding rules
    const existingBound =
      extractBoundTikTokHandle(user.tiktokBinding?.username) ??
      extractBoundTikTokHandle(user.settings?.tiktokUsername);
    if (existingBound) {
      return {
        ok: false,
        statusCode: 403,
        code: 'TIKTOK_HANDLE_LOCKED',
        error: PERMANENT_TIKTOK_BINDING_LOCK_MESSAGE,
      };
    }

    if (!confirmedPermanentLock) {
      return {
        ok: false,
        statusCode: 400,
        code: 'CONFIRMATION_REQUIRED',
        error: CONFIRM_TIKTOK_BINDING_REQUIRED_MESSAGE,
      };
    }

    const check = this.checkExclusiveTikTokUsername(userId, trimmedRaw, {
      ignoreAdminOwners: true,
    });
    if (!check.ok) {
      return check;
    }
    if (!check.normalized) {
      return {
        ok: false,
        statusCode: 400,
        error: 'Informe um @ do TikTok válido para vincular à sua conta.',
      };
    }

    user.tiktokBinding = {
      ...(user.tiktokBinding ?? {}),
      username: check.cleanDisplay,
      boundAt: safeNow,
      unlockAt: safeNow,
      source: 'manual',
      lockedPermanent: true,
      usernameMissing: false,
    };
    user.settings.tiktokUsername = check.cleanDisplay;
    // Rankings are permanently bound to user.id (accountId), never wiped when binding TikTok @handle
    this.indexUserTikTokUsername(user);
    void updateAccountInSupabase(user, this.scope);

    return { ok: true, account: this.toPublic(user) };
  }

  async bindTikTokAccountAsync(
    userId: string,
    rawUsername: string,
    confirmedPermanentLock: boolean,
    now = Date.now(),
  ): Promise<
    | { ok: true; account: UserAccountPublic; weeklyProgressReset: boolean }
    | { ok: false; statusCode: number; code?: string; error: string }
  > {
    if (!this.isSupabaseReady()) {
      return {
        ok: false,
        statusCode: 503,
        error: 'Serviço temporariamente indisponível no momento.',
      };
    }
    await this.ensureHydratedFromSupabaseAsync();
    const user = this.usersById.get(userId);
    if (!user) {
      return { ok: false, statusCode: 404, error: 'Conta não encontrada.' };
    }

    const isAdmin = this.isAdminAccountRecord(user);
    const prevUsername = user.settings.tiktokUsername;
    const prevBinding = user.tiktokBinding ? { ...user.tiktokBinding } : null;
    const safeNow = Number.isFinite(now) && now > 0 ? Math.trunc(now) : Date.now();
    const trimmedRaw = typeof rawUsername === 'string' ? rawUsername.trim() : '';

    if (isAdmin) {
      if (!trimmedRaw) {
        user.tiktokBinding = user.tiktokOpenId
          ? {
              ...(user.tiktokBinding ?? { boundAt: safeNow, unlockAt: safeNow }),
              username: '',
              source: 'admin',
              lockedPermanent: false,
              usernameMissing: true,
            }
          : null;
        user.settings.tiktokUsername = '';
        this.unindexUserTikTokUsername(user.id);
      } else {
        const sanitized = sanitizeUsername(trimmedRaw);
        if (!sanitized.ok) {
          return { ok: false, statusCode: 400, error: sanitized.error };
        }
        const cleanBound = extractBoundTikTokHandle(sanitized.username);
        if (!cleanBound) {
          return { ok: false, statusCode: 400, error: 'Informe um @ do TikTok válido.' };
        }
        user.tiktokBinding = {
          ...(user.tiktokBinding ?? {}),
          username: cleanBound,
          boundAt: safeNow,
          unlockAt: safeNow,
          source: 'admin',
          lockedPermanent: false,
          usernameMissing: false,
        };
        user.settings.tiktokUsername = cleanBound;
        this.indexUserTikTokUsername(user);
      }

      const saved = await updateAccountInSupabase(user, this.scope);
      if (!saved.ok) {
        user.settings.tiktokUsername = prevUsername;
        user.tiktokBinding = prevBinding;
        this.indexUserTikTokUsername(user);
        return {
          ok: false,
          statusCode: 503,
          error: saved.error || 'Não foi possível salvar o @ do administrador.',
        };
      }
      return { ok: true, account: this.toPublic(user), weeklyProgressReset: false };
    }

    // Non-admin permanent one-time manual binding rules
    const existingBound =
      extractBoundTikTokHandle(user.tiktokBinding?.username) ??
      extractBoundTikTokHandle(user.settings?.tiktokUsername);
    if (existingBound) {
      return {
        ok: false,
        statusCode: 403,
        code: 'TIKTOK_HANDLE_LOCKED',
        error: PERMANENT_TIKTOK_BINDING_LOCK_MESSAGE,
      };
    }

    if (!confirmedPermanentLock) {
      return {
        ok: false,
        statusCode: 400,
        code: 'CONFIRMATION_REQUIRED',
        error: CONFIRM_TIKTOK_BINDING_REQUIRED_MESSAGE,
      };
    }

    const check = this.checkExclusiveTikTokUsername(userId, trimmedRaw, {
      ignoreAdminOwners: true,
    });
    if (!check.ok) {
      return check;
    }
    if (!check.normalized) {
      return {
        ok: false,
        statusCode: 400,
        error: 'Informe um @ do TikTok válido para vincular à sua conta.',
      };
    }

    this.pendingTikTokBindingsByUsername.set(check.normalized, userId);

    user.tiktokBinding = {
      ...(user.tiktokBinding ?? {}),
      username: check.cleanDisplay,
      boundAt: safeNow,
      unlockAt: safeNow,
      source: 'manual',
      lockedPermanent: true,
      usernameMissing: false,
    };
    user.settings.tiktokUsername = check.cleanDisplay;
    // Rankings are permanently bound to user.id (accountId), never wiped when binding TikTok @handle
    this.indexUserTikTokUsername(user);

    try {
      const saved = await updateAccountInSupabase(user, this.scope);
      if (!saved.ok) {
        user.settings.tiktokUsername = prevUsername;
        user.tiktokBinding = prevBinding;
        this.indexUserTikTokUsername(user);
        return {
          ok: false,
          statusCode: 503,
          error: saved.error || 'Não foi possível salvar o vínculo.',
        };
      }
      return { ok: true, account: this.toPublic(user), weeklyProgressReset: false };
    } finally {
      if (this.pendingTikTokBindingsByUsername.get(check.normalized) === userId) {
        this.pendingTikTokBindingsByUsername.delete(check.normalized);
      }
    }
  }

  async adminUpdateUserTikTokUsernameAsync(input: {
    targetUserId: string;
    rawUsername: string;
    adminUserId: string;
    adminEmail: string;
    reason?: string;
    now?: number;
  }): Promise<
    | {
        ok: true;
        account: UserAccountPublic;
        previousUsername: string | null;
        newUsername: string | null;
      }
    | { ok: false; statusCode: number; error: string }
  > {
    if (!this.isSupabaseReady()) {
      return {
        ok: false,
        statusCode: 503,
        error: 'Serviço temporariamente indisponível no momento.',
      };
    }
    await this.ensureHydratedFromSupabaseAsync();
    const targetUser = this.usersById.get(input.targetUserId);
    if (!targetUser) {
      return { ok: false, statusCode: 404, error: 'Conta do usuário não encontrada.' };
    }

    const safeNow =
      typeof input.now === 'number' && Number.isFinite(input.now) && input.now > 0
        ? Math.trunc(input.now)
        : Date.now();
    const cleanReason =
      typeof input.reason === 'string' && input.reason.trim()
        ? input.reason.trim().slice(0, 200)
        : 'Alteração administrativa de @ via Auditoria ADM';
    const previousUsername =
      extractBoundTikTokHandle(targetUser.tiktokBinding?.username) ??
      extractBoundTikTokHandle(targetUser.settings?.tiktokUsername) ??
      null;
    const prevSettingsUsername = targetUser.settings.tiktokUsername;
    const prevBinding = targetUser.tiktokBinding ? { ...targetUser.tiktokBinding } : null;
    const trimmedRaw = typeof input.rawUsername === 'string' ? input.rawUsername.trim() : '';

    if (!trimmedRaw) {
      // Unlink / reset user's @ back to blank so they can manually bind a new one
      targetUser.settings.tiktokUsername = '';
      targetUser.tiktokBinding = targetUser.tiktokOpenId
        ? {
            ...(targetUser.tiktokBinding ?? { boundAt: safeNow, unlockAt: safeNow }),
            username: '',
            source: 'admin',
            lockedPermanent: false,
            usernameMissing: true,
            updatedByAdminEmail: input.adminEmail,
            updatedByAdminAt: safeNow,
            adminUpdateReason: cleanReason,
          }
        : null;
      this.unindexUserTikTokUsername(targetUser.id);

      const saved = await updateAccountInSupabase(targetUser, this.scope);
      if (!saved.ok) {
        targetUser.settings.tiktokUsername = prevSettingsUsername;
        targetUser.tiktokBinding = prevBinding;
        this.indexUserTikTokUsername(targetUser);
        return {
          ok: false,
          statusCode: 503,
          error: saved.error || 'Não foi possível desvincular o @ do usuário no Supabase.',
        };
      }
      return {
        ok: true,
        account: this.toPublic(targetUser),
        previousUsername,
        newUsername: null,
      };
    }

    const isTargetAdmin = this.isAdminAccountRecord(targetUser);
    let cleanDisplay = '';
    let lockedNormalized: string | null = null;

    if (isTargetAdmin) {
      const sanitized = sanitizeUsername(trimmedRaw);
      if (!sanitized.ok) {
        return { ok: false, statusCode: 400, error: sanitized.error };
      }
      const cleanBound = extractBoundTikTokHandle(sanitized.username);
      if (!cleanBound) {
        return { ok: false, statusCode: 400, error: 'Informe um @ do TikTok válido.' };
      }
      cleanDisplay = cleanBound;
    } else {
      const check = this.checkExclusiveTikTokUsername(targetUser.id, trimmedRaw, {
        ignoreAdminOwners: true,
      });
      if (!check.ok) {
        return check;
      }
      if (!check.normalized) {
        return {
          ok: false,
          statusCode: 400,
          error: 'Informe um @ do TikTok válido para atribuir à conta.',
        };
      }
      cleanDisplay = check.cleanDisplay;
      lockedNormalized = check.normalized;
      this.pendingTikTokBindingsByUsername.set(lockedNormalized, targetUser.id);
    }

    targetUser.tiktokBinding = {
      ...(targetUser.tiktokBinding ?? {}),
      username: cleanDisplay,
      boundAt: safeNow,
      unlockAt: safeNow,
      source: 'admin',
      lockedPermanent: !isTargetAdmin,
      usernameMissing: false,
      updatedByAdminEmail: input.adminEmail,
      updatedByAdminAt: safeNow,
      adminUpdateReason: cleanReason,
    };
    targetUser.settings.tiktokUsername = cleanDisplay;
    this.indexUserTikTokUsername(targetUser);

    try {
      const saved = await updateAccountInSupabase(targetUser, this.scope);
      if (!saved.ok) {
        targetUser.settings.tiktokUsername = prevSettingsUsername;
        targetUser.tiktokBinding = prevBinding;
        this.indexUserTikTokUsername(targetUser);
        return {
          ok: false,
          statusCode: 503,
          error: saved.error || 'Não foi possível salvar o novo @ do usuário no Supabase.',
        };
      }
      return {
        ok: true,
        account: this.toPublic(targetUser),
        previousUsername,
        newUsername: cleanDisplay,
      };
    } finally {
      if (
        lockedNormalized &&
        this.pendingTikTokBindingsByUsername.get(lockedNormalized) === targetUser.id
      ) {
        this.pendingTikTokBindingsByUsername.delete(lockedNormalized);
      }
    }
  }

  canConnectTikTokUsername(
    userId: string,
    rawUsername: string,
    _now = Date.now(),
  ): { ok: true } | { ok: false; statusCode?: number; error: string } {
    const user = this.usersById.get(userId);
    const sanitized = sanitizeUsername(rawUsername);
    if (!sanitized.ok) {
      return { ok: false, statusCode: 400, error: sanitized.error };
    }
    // Admin has no limit, no binding lock, and no exclusivity restriction when connecting/testing lives
    if (user && this.isAdminAccountRecord(user)) {
      return { ok: true };
    }

    if (user) {
      const boundHandle =
        extractBoundTikTokHandle(user.tiktokBinding?.username) ??
        extractBoundTikTokHandle(user.settings?.tiktokUsername);
      if (!boundHandle) {
        return {
          ok: false,
          statusCode: 403,
          error: REQUIRE_TIKTOK_BINDING_FIRST_MESSAGE,
        };
      }
      const cleanRequested = sanitized.username.toLowerCase();
      if (cleanRequested !== boundHandle.toLowerCase()) {
        return {
          ok: false,
          statusCode: 403,
          error: `Sua conta está vinculada permanentemente ao perfil @${boundHandle}. Para alterar o @, entre em contato com o suporte.`,
        };
      }
    }

    const check = this.checkExclusiveTikTokUsername(userId, sanitized.username, {
      ignoreAdminOwners: true,
    });
    if (!check.ok) {
      return { ok: false, statusCode: check.statusCode, error: check.error };
    }
    return { ok: true };
  }

  updateSettings(
    userId: string,
    patch: Partial<Record<keyof UserAccountSettings, unknown>>,
    now = Date.now(),
  ): UserAccountPublic | null {
    if (!this.isSupabaseReady()) return null;
    const user = this.usersById.get(userId);
    if (!user) return null;

    const isAdmin = this.isAdminAccountRecord(user);
    // Security: non-admin users cannot mutate tiktokUsername through settings (must use one-time binding endpoint)
    const safePatch: Partial<Record<keyof UserAccountSettings, unknown>> = { ...patch };
    if (!isAdmin) {
      delete safePatch.tiktokUsername;
    }

    const prevBound =
      this.normalizeBoundTikTokUsername(user.tiktokBinding?.username) ??
      this.normalizeBoundTikTokUsername(user.settings.tiktokUsername);
    user.settings = sanitizeAccountSettings(user.settings, safePatch);
    if (isAdmin && typeof safePatch.tiktokUsername === 'string') {
      const normalized = this.normalizeBoundTikTokUsername(user.settings.tiktokUsername);
      const handleChanged = Boolean(prevBound && prevBound !== normalized);
      const safeNow = Number.isFinite(now) && now > 0 ? Math.trunc(now) : Date.now();
      user.tiktokBinding = normalized
        ? {
            ...(user.tiktokBinding ?? {}),
            username: user.settings.tiktokUsername,
            boundAt: handleChanged ? safeNow : (user.tiktokBinding?.boundAt ?? safeNow),
            unlockAt: handleChanged ? safeNow : (user.tiktokBinding?.unlockAt ?? safeNow),
            source: 'admin',
            lockedPermanent: false,
            usernameMissing: false,
          }
        : null;
      this.indexUserTikTokUsername(user);
    }
    void updateAccountInSupabase(user, this.scope);
    return this.toPublic(user);
  }

  async updateSettingsAsync(
    userId: string,
    patch: Partial<Record<keyof UserAccountSettings, unknown>>,
  ): Promise<
    | { ok: true; account: UserAccountPublic }
    | { ok: false; statusCode: number; error: string }
  > {
    if (!this.isSupabaseReady()) {
      return {
        ok: false,
        statusCode: 503,
        error: 'Serviço temporariamente indisponível no momento.',
      };
    }
    await this.ensureHydratedFromSupabaseAsync();
    const user = this.usersById.get(userId);
    if (!user) {
      return { ok: false, statusCode: 404, error: 'Conta não encontrada.' };
    }

    const isAdmin = this.isAdminAccountRecord(user);
    // Security: non-admin users cannot mutate tiktokUsername through settings (must use one-time binding endpoint)
    const safePatch: Partial<Record<keyof UserAccountSettings, unknown>> = { ...patch };
    if (!isAdmin) {
      delete safePatch.tiktokUsername;
    }

    const prevSettings = structuredClone(user.settings);
    const prevBinding = user.tiktokBinding ? { ...user.tiktokBinding } : null;
    const prevBound =
      this.normalizeBoundTikTokUsername(prevBinding?.username) ??
      this.normalizeBoundTikTokUsername(prevSettings.tiktokUsername);
    const safeNow = Date.now();

    user.settings = sanitizeAccountSettings(user.settings, safePatch);
    if (isAdmin && typeof safePatch.tiktokUsername === 'string') {
      const normalized = this.normalizeBoundTikTokUsername(user.settings.tiktokUsername);
      const handleChanged = Boolean(prevBound && prevBound !== normalized);
      user.tiktokBinding = normalized
        ? {
            ...(user.tiktokBinding ?? {}),
            username: user.settings.tiktokUsername,
            boundAt: handleChanged ? safeNow : (prevBinding?.boundAt ?? safeNow),
            unlockAt: handleChanged ? safeNow : (prevBinding?.unlockAt ?? safeNow),
            source: 'admin',
            lockedPermanent: false,
            usernameMissing: false,
          }
        : null;
      this.indexUserTikTokUsername(user);
    }

    const saved = await updateAccountInSupabase(user, this.scope);
    if (!saved.ok) {
      user.settings = prevSettings;
      user.tiktokBinding = prevBinding;
      this.indexUserTikTokUsername(user);
      return {
        ok: false,
        statusCode: 503,
        error: saved.error || 'Não foi possível salvar as configurações.',
      };
    }
    return { ok: true, account: this.toPublic(user) };
  }

  async getBattleTikTokWeeklyTopAsync(
    userId: string,
    nowMs = Date.now(),
  ): Promise<
    | {
        ok: true;
        accountId: string;
        boundUsername: string | null;
        weekKey: string;
        weeklyTop: BattleTikTokWeeklyTopState;
        dailyState: BattleTikTokDailyState;
      }
    | { ok: false; statusCode: number; error: string }
  > {
    if (!this.isSupabaseReady()) {
      return {
        ok: false,
        statusCode: 503,
        error: 'Serviço temporariamente indisponível no momento.',
      };
    }
    await this.ensureHydratedFromSupabaseAsync();
    const user = this.usersById.get(userId);
    if (!user) {
      return { ok: false, statusCode: 404, error: 'Conta não encontrada.' };
    }
    const boundUsername =
      this.normalizeBoundTikTokUsername(user.tiktokBinding?.username) ??
      this.normalizeBoundTikTokUsername(user.settings.tiktokUsername);
    const weekKey = getBrazilWeekKey(nowMs);
    const hadSyntheticWeekly = hasSyntheticTestDataInWeeklyTop(user.metrics.battleTikTokWeeklyTop);
    const hadSyntheticDaily = hasSyntheticTestDataInDailyState(user.metrics.battleTikTokDailyState);
    const weeklyTop = sanitizeWeeklyTopState(
      user.metrics.battleTikTokWeeklyTop,
      user.id,
      nowMs,
    );
    const dailyState = sanitizeDailyState(
      user.metrics.battleTikTokDailyState,
      user.id,
      nowMs,
    );
    if (hadSyntheticWeekly || hadSyntheticDaily) {
      user.metrics.battleTikTokWeeklyTop = hasWeeklyTopData(weeklyTop) ? weeklyTop : null;
      user.metrics.battleTikTokDailyState = hasDailyStateData(dailyState) ? dailyState : null;
      await updateAccountInSupabase(user, this.scope);
    }
    return {
      ok: true,
      accountId: user.id,
      boundUsername,
      weekKey,
      weeklyTop,
      dailyState,
    };
  }

  getAccountIdByTikTokUsername(rawUsername: string | null | undefined): string | null {
    const normalized = this.normalizeBoundTikTokUsername(rawUsername);
    if (!normalized) return null;
    return this.userIdByTikTokUsername.get(normalized) ?? null;
  }

  async getPublicLiveCaptureRecordsAsync(
    params: { accountId?: string | null; username?: string | null },
    nowMs = Date.now(),
  ): Promise<{
    userId: string | null;
    boundUsername: string | null;
    weeklyTop: BattleTikTokWeeklyTopState | null;
    dailyState: BattleTikTokDailyState | null;
  }> {
    if (this.isSupabaseReady()) {
      await this.ensureHydratedFromSupabaseAsync();
    }
    const normalizedAccountId = normalizeRankingAccountId(params.accountId ?? null);
    const normalized = this.normalizeBoundTikTokUsername(params.username ?? null);
    const hasExplicitFilter = Boolean(normalizedAccountId || normalized);
    if (!hasExplicitFilter) {
      // Cross-tenant isolation: never return an arbitrary streamer's records when no filter was provided
      return {
        userId: null,
        boundUsername: null,
        weeklyTop: null,
        dailyState: null,
      };
    }
    let user: StoredUserAccount | undefined;
    if (normalizedAccountId) {
      user = this.usersById.get(normalizedAccountId);
    }
    if (!user && normalized) {
      const uid = this.userIdByTikTokUsername.get(normalized);
      if (uid) user = this.usersById.get(uid);
    }
    if (!user) {
      return {
        userId: null,
        boundUsername: normalized ?? null,
        weeklyTop: null,
        dailyState: null,
      };
    }
    const boundUsername =
      this.normalizeBoundTikTokUsername(user.tiktokBinding?.username) ??
      this.normalizeBoundTikTokUsername(user.settings.tiktokUsername) ??
      normalized ??
      null;
    const weeklyTop = sanitizeWeeklyTopState(user.metrics.battleTikTokWeeklyTop, user.id, nowMs);
    const dailyState = sanitizeDailyState(user.metrics.battleTikTokDailyState, user.id, nowMs);
    return {
      userId: user.id,
      boundUsername,
      weeklyTop,
      dailyState,
    };
  }

  async getPublicLiveCaptureRecordsByUsernameAsync(
    rawUsername: string | null | undefined,
    nowMs = Date.now(),
  ): Promise<{
    userId: string | null;
    boundUsername: string | null;
    weeklyTop: BattleTikTokWeeklyTopState | null;
    dailyState: BattleTikTokDailyState | null;
  }> {
    return this.getPublicLiveCaptureRecordsAsync({ username: rawUsername }, nowMs);
  }

  async syncBattleTikTokWeeklyTopAsync(
    userId: string,
    incomingRaw: unknown,
    expectedAccountId?: string | null,
    nowMs = Date.now(),
    incomingDailyRaw?: unknown,
  ): Promise<
    | {
        ok: true;
        accountId: string;
        boundUsername: string | null;
        weekKey: string;
        weeklyTop: BattleTikTokWeeklyTopState;
        dailyState: BattleTikTokDailyState;
      }
    | { ok: false; statusCode: number; error: string }
  > {
    if (!this.isSupabaseReady()) {
      return {
        ok: false,
        statusCode: 503,
        error: 'Serviço temporariamente indisponível no momento.',
      };
    }
    await this.ensureHydratedFromSupabaseAsync();
    const user = this.usersById.get(userId);
    if (!user) {
      return { ok: false, statusCode: 404, error: 'Conta não encontrada.' };
    }

    const expectedNormalizedAccountId = normalizeRankingAccountId(expectedAccountId ?? null);
    if (expectedNormalizedAccountId && expectedNormalizedAccountId !== user.id) {
      return {
        ok: false,
        statusCode: 409,
        error: 'A conta autenticada foi alterada. Recarregue o ranking atual.',
      };
    }

    const boundUsername =
      this.normalizeBoundTikTokUsername(user.tiktokBinding?.username) ??
      this.normalizeBoundTikTokUsername(user.settings.tiktokUsername);

    const prevWeeklyTop = user.metrics.battleTikTokWeeklyTop
      ? structuredClone(user.metrics.battleTikTokWeeklyTop)
      : null;
    const prevDailyState = user.metrics.battleTikTokDailyState
      ? structuredClone(user.metrics.battleTikTokDailyState)
      : null;

    const sanitizedIncoming = sanitizeWeeklyTopState(incomingRaw, user.id, nowMs);
    const merged = mergeWeeklyTopStates(prevWeeklyTop, sanitizedIncoming, user.id, nowMs);
    user.metrics.battleTikTokWeeklyTop = hasWeeklyTopData(merged) ? merged : null;

    const mergedDaily =
      incomingDailyRaw !== undefined && incomingDailyRaw !== null
        ? mergeDailyStates(
            prevDailyState,
            sanitizeDailyState(incomingDailyRaw, user.id, nowMs),
            user.id,
            nowMs,
          )
        : sanitizeDailyState(prevDailyState, user.id, nowMs);
    user.metrics.battleTikTokDailyState = hasDailyStateData(mergedDaily) ? mergedDaily : null;

    const saved = await updateAccountInSupabase(user, this.scope);
    if (!saved.ok) {
      user.metrics.battleTikTokWeeklyTop = prevWeeklyTop;
      user.metrics.battleTikTokDailyState = prevDailyState;
      return {
        ok: false,
        statusCode: 503,
        error: saved.error || 'Não foi possível salvar o Ranking Semanal no servidor.',
      };
    }

    return {
      ok: true,
      accountId: user.id,
      boundUsername,
      weekKey: merged.weekKey,
      weeklyTop: merged,
      dailyState: mergedDaily,
    };
  }

  async resetBattleTikTokRankingsAsync(
    userId: string,
    scope: BattleTikTokRankingResetScope,
    nowMs = Date.now(),
  ): Promise<
    | {
        ok: true;
        scope: BattleTikTokRankingResetScope;
        accountId: string;
        boundUsername: string | null;
        weekKey: string;
        weeklyTop: BattleTikTokWeeklyTopState;
        dailyState: BattleTikTokDailyState;
        account: UserAccountPublic;
      }
    | { ok: false; statusCode: number; error: string }
  > {
    if (!this.isSupabaseReady()) {
      return {
        ok: false,
        statusCode: 503,
        error: 'Serviço temporariamente indisponível no momento.',
      };
    }
    await this.ensureHydratedFromSupabaseAsync();
    const user = this.usersById.get(userId);
    if (!user) {
      return { ok: false, statusCode: 404, error: 'Conta não encontrada.' };
    }

    const boundUsername =
      this.normalizeBoundTikTokUsername(user.tiktokBinding?.username) ??
      this.normalizeBoundTikTokUsername(user.settings.tiktokUsername);
    const weekKey = getBrazilWeekKey(nowMs);

    const prevWeeklyTop = user.metrics.battleTikTokWeeklyTop
      ? structuredClone(user.metrics.battleTikTokWeeklyTop)
      : null;
    const prevDailyState = user.metrics.battleTikTokDailyState
      ? structuredClone(user.metrics.battleTikTokDailyState)
      : null;

    if (scope === 'daily' || scope === 'both') {
      user.metrics.battleTikTokDailyState = null;
    }
    if (scope === 'weekly' || scope === 'both') {
      user.metrics.battleTikTokWeeklyTop = null;
    }

    const saved = await updateAccountInSupabase(user, this.scope);
    if (!saved.ok) {
      user.metrics.battleTikTokWeeklyTop = prevWeeklyTop;
      user.metrics.battleTikTokDailyState = prevDailyState;
      return {
        ok: false,
        statusCode: 503,
        error: saved.error || 'Não foi possível zerar o ranking no servidor.',
      };
    }

    const nextWeeklyTop = sanitizeWeeklyTopState(
      user.metrics.battleTikTokWeeklyTop,
      user.id,
      nowMs,
    );
    const nextDailyState = sanitizeDailyState(
      user.metrics.battleTikTokDailyState,
      user.id,
      nowMs,
    );

    return {
      ok: true,
      scope,
      accountId: user.id,
      boundUsername,
      weekKey,
      weeklyTop: nextWeeklyTop,
      dailyState: nextDailyState,
      account: this.toPublic(user),
    };
  }

  /**
   * Authoritative Administrator-only overwrite of All-Time MVPs for Battle TikTok.
   * Must ONLY be called from server routes guarded by requireAdminAccountAsync.
   */
  async adminSetBattleTikTokMvpAsync(
    targetUserId: string,
    patch: BattleTikTokAdminMvpPatch,
    nowMs = Date.now(),
  ): Promise<
    | {
        ok: true;
        accountId: string;
        boundUsername: string | null;
        weekKey: string;
        weeklyTop: BattleTikTokWeeklyTopState;
        dailyState: BattleTikTokDailyState;
        account: UserAccountPublic;
      }
    | { ok: false; statusCode: number; error: string }
  > {
    if (!this.isSupabaseReady()) {
      return {
        ok: false,
        statusCode: 503,
        error: 'Serviço temporariamente indisponível no momento.',
      };
    }
    await this.ensureHydratedFromSupabaseAsync();
    const user = this.usersById.get(targetUserId);
    if (!user) {
      return { ok: false, statusCode: 404, error: 'Conta não encontrada.' };
    }

    const boundUsername =
      this.normalizeBoundTikTokUsername(user.tiktokBinding?.username) ??
      this.normalizeBoundTikTokUsername(user.settings.tiktokUsername);

    const prevWeeklyTop = user.metrics.battleTikTokWeeklyTop
      ? structuredClone(user.metrics.battleTikTokWeeklyTop)
      : null;

    const edited = applyAdminMvpEdit(prevWeeklyTop, patch, user.id, nowMs);
    user.metrics.battleTikTokWeeklyTop = edited;

    const saved = await updateAccountInSupabase(user, this.scope);
    if (!saved.ok) {
      user.metrics.battleTikTokWeeklyTop = prevWeeklyTop;
      return {
        ok: false,
        statusCode: 503,
        error: saved.error || 'Não foi possível salvar o Ranking Semanal no servidor.',
      };
    }

    const dailyState = sanitizeDailyState(
      user.metrics.battleTikTokDailyState,
      user.id,
      nowMs,
    );

    return {
      ok: true,
      accountId: user.id,
      boundUsername,
      weekKey: edited.weekKey,
      weeklyTop: edited,
      dailyState,
      account: this.toPublic(user),
    };
  }

  recordSessionMetrics(
    userId: string,
    record: LiveSessionMetricRecord,
  ): UserAccountPublic | null {
    if (!this.isSupabaseReady()) return null;
    const user = this.usersById.get(userId);
    if (!user) return null;
    const dedupeKey = `${userId}:${record.id}`;
    if (this.recordedSessionMetricIds.has(dedupeKey)) {
      return this.toPublic(user);
    }
    this.recordedSessionMetricIds.add(dedupeKey);
    if (this.recordedSessionMetricIds.size > 5000) {
      this.recordedSessionMetricIds.clear();
    }
    user.metrics = applySessionDeltaToMetrics(user.metrics, record);
    void updateAccountInSupabase(user, this.scope);
    void upsertLiveSessionHistoryInSupabase(
      {
        id: `${userId}_${record.id}`,
        user_id: userId,
        tiktok_username: record.tiktokUsername,
        started_at: record.startedAt,
        ended_at: record.endedAt,
        duration_minutes: record.durationMinutes,
        peak_viewers: record.peakViewers,
        rounds_played: record.roundsPlayed,
        heroes_wins: record.heroesWins,
        villain_wins: record.villainWins,
        gifts_received: record.giftsReceived,
        diamonds_earned: record.diamondsEarned,
        likes_received: record.likesReceived,
        new_followers: record.newFollowers,
      },
      this.scope,
    );
    return this.toPublic(user);
  }

  async recordSessionMetricsAsync(
    userId: string,
    record: LiveSessionMetricRecord,
  ): Promise<
    | { ok: true; account: UserAccountPublic }
    | { ok: false; statusCode: number; error: string }
  > {
    if (!this.isSupabaseReady()) {
      return {
        ok: false,
        statusCode: 503,
        error: 'Serviço temporariamente indisponível no momento.',
      };
    }
    await this.ensureHydratedFromSupabaseAsync();
    const user = this.usersById.get(userId);
    if (!user) {
      return { ok: false, statusCode: 404, error: 'Conta não encontrada.' };
    }
    const dedupeKey = `${userId}:${record.id}`;
    if (this.recordedSessionMetricIds.has(dedupeKey)) {
      return { ok: true, account: this.toPublic(user) };
    }
    this.recordedSessionMetricIds.add(dedupeKey);
    if (this.recordedSessionMetricIds.size > 5000) {
      this.recordedSessionMetricIds.clear();
    }
    const prevMetrics = structuredClone(user.metrics);
    user.metrics = applySessionDeltaToMetrics(user.metrics, record);
    const saved = await updateAccountInSupabase(user, this.scope);
    if (!saved.ok) {
      user.metrics = prevMetrics;
      this.recordedSessionMetricIds.delete(dedupeKey);
      return {
        ok: false,
        statusCode: 503,
        error: saved.error || 'Não foi possível salvar as métricas da live.',
      };
    }
    await upsertLiveSessionHistoryInSupabase(
      {
        id: `${userId}_${record.id}`,
        user_id: userId,
        tiktok_username: record.tiktokUsername,
        started_at: record.startedAt,
        ended_at: record.endedAt,
        duration_minutes: record.durationMinutes,
        peak_viewers: record.peakViewers,
        rounds_played: record.roundsPlayed,
        heroes_wins: record.heroesWins,
        villain_wins: record.villainWins,
        gifts_received: record.giftsReceived,
        diamonds_earned: record.diamondsEarned,
        likes_received: record.likesReceived,
        new_followers: record.newFollowers,
      },
      this.scope,
    );
    return { ok: true, account: this.toPublic(user) };
  }

  recordTowerVictory(
    userId: string,
    victoriesTotal: number,
  ): UserAccountPublic | null {
    if (!this.isSupabaseReady()) return null;
    const user = this.usersById.get(userId);
    if (!user) return null;
    const safeTotal = Math.max(0, Math.floor(Number(victoriesTotal) || 0));
    if (safeTotal > (user.metrics.totalTowerVictories ?? 0)) {
      user.metrics = {
        ...user.metrics,
        totalTowerVictories: safeTotal,
      };
      void updateAccountInSupabase(user, this.scope);
    }
    return this.toPublic(user);
  }

  async recordTowerVictoryAsync(
    userId: string,
    victoriesTotal: number,
  ): Promise<
    | { ok: true; account: UserAccountPublic }
    | { ok: false; statusCode: number; error: string }
  > {
    if (!this.isSupabaseReady()) {
      return {
        ok: false,
        statusCode: 503,
        error: 'Serviço temporariamente indisponível no momento.',
      };
    }
    await this.ensureHydratedFromSupabaseAsync();
    const user = this.usersById.get(userId);
    if (!user) {
      return { ok: false, statusCode: 404, error: 'Conta não encontrada.' };
    }
    const safeTotal = Math.max(0, Math.floor(Number(victoriesTotal) || 0));
    if (safeTotal > (user.metrics.totalTowerVictories ?? 0)) {
      user.metrics = {
        ...user.metrics,
        totalTowerVictories: safeTotal,
      };
      await updateAccountInSupabase(user, this.scope);
    }
    return { ok: true, account: this.toPublic(user) };
  }

  resetMetrics(userId: string): UserAccountPublic | null {
    if (!this.isSupabaseReady()) return null;
    const user = this.usersById.get(userId);
    if (!user) return null;
    const preservedWallet = sanitizeCreditWallet(user.metrics.wallet);
    const preservedTimeWallet = sanitizeTimeWallet(user.metrics.timeWallet);
    user.metrics = {
      ...createDefaultPerformanceMetrics(),
      wallet: preservedWallet,
      timeWallet: preservedTimeWallet,
    };
    void updateAccountInSupabase(user, this.scope);
    return this.toPublic(user);
  }

  async resetMetricsAsync(
    userId: string,
  ): Promise<
    | { ok: true; account: UserAccountPublic }
    | { ok: false; statusCode: number; error: string }
  > {
    if (!this.isSupabaseReady()) {
      return {
        ok: false,
        statusCode: 503,
        error: 'Serviço temporariamente indisponível no momento.',
      };
    }
    await this.ensureHydratedFromSupabaseAsync();
    const user = this.usersById.get(userId);
    if (!user) {
      return { ok: false, statusCode: 404, error: 'Conta não encontrada.' };
    }
    const prevMetrics = structuredClone(user.metrics);
    const preservedWallet = sanitizeCreditWallet(user.metrics.wallet);
    const preservedTimeWallet = sanitizeTimeWallet(user.metrics.timeWallet);
    user.metrics = {
      ...createDefaultPerformanceMetrics(),
      wallet: preservedWallet,
      timeWallet: preservedTimeWallet,
    };
    const saved = await updateAccountInSupabase(user, this.scope);
    if (!saved.ok) {
      user.metrics = prevMetrics;
      return {
        ok: false,
        statusCode: 503,
        error: saved.error || 'Não foi possível zerar as métricas.',
      };
    }
    return { ok: true, account: this.toPublic(user) };
  }

  async getWalletAsync(userId: string): Promise<UserCreditWallet | null> {
    if (!this.isSupabaseReady()) return null;
    await this.ensureHydratedFromSupabaseAsync();
    const user = this.usersById.get(userId);
    if (!user) return null;
    return sanitizeCreditWallet(user.metrics.wallet);
  }

  async recordOrUpdatePaymentOrderAsync(
    userId: string,
    incomingOrder: CreditPaymentOrder,
  ): Promise<
    | {
        ok: true;
        account: UserAccountPublic;
        wallet: UserCreditWallet;
        order: CreditPaymentOrder;
        newlyCredited: boolean;
      }
    | { ok: false; statusCode: number; error: string }
  > {
    if (!this.isSupabaseReady()) {
      return {
        ok: false,
        statusCode: 503,
        error: 'Serviço temporariamente indisponível no momento.',
      };
    }
    await this.ensureHydratedFromSupabaseAsync();
    return this.runWithUserWalletLock(userId, async () => {
      const user = this.usersById.get(userId);
      if (!user) {
        return { ok: false, statusCode: 404, error: 'Conta não encontrada.' };
      }

      const canonicalPkg = getCreditPackageById(incomingOrder.packageId);
      if (!canonicalPkg) {
        return { ok: false, statusCode: 400, error: 'Plano selecionado inválido ou descontinuado.' };
      }

      // Prevent reusing the same Mercado Pago payment ID across different orders or accounts
      const cleanMpPaymentId = incomingOrder.mpPaymentId?.trim() || '';
      if (cleanMpPaymentId) {
        for (const otherUser of this.usersById.values()) {
          const otherWallet = sanitizeCreditWallet(otherUser.metrics.wallet);
          const conflictingOrder = otherWallet.orders.find(
            (o) =>
              o.mpPaymentId === cleanMpPaymentId &&
              (otherUser.id !== userId || o.id !== incomingOrder.id),
          );
          if (conflictingOrder) {
            return {
              ok: false,
              statusCode: 409,
              error: 'Este pagamento já foi vinculado a outro pedido e não pode ser reutilizado.',
            };
          }
        }
      }

      const normalizedIncoming: CreditPaymentOrder = {
        ...incomingOrder,
        packageId: canonicalPkg.id,
        packageName: canonicalPkg.name,
        hours: canonicalPkg.hours,
        durationSeconds: canonicalPkg.durationSeconds,
        credits: canonicalPkg.hours,
        priceCents: canonicalPkg.priceCents,
        amountBrl: canonicalPkg.priceBrl,
      };

      const prevMetrics = structuredClone(user.metrics);
      const prevWallet = sanitizeCreditWallet(user.metrics.wallet);
      const existingOrderBefore = prevWallet.orders.find((o) => o.id === normalizedIncoming.id);
      const wasCreditedBefore = Boolean(existingOrderBefore?.creditedAt);
      const now = Date.now();
      const applied = applyPaymentUpdateToWallet(user.metrics.wallet, normalizedIncoming, now);

      let nextTimeWallet = sanitizeTimeWallet(user.metrics.timeWallet);
      if (applied.newlyCredited) {
        const creditedHours = addPaidHoursToTimeWallet(
          nextTimeWallet,
          {
            hours: applied.order.hours,
            orderId: applied.order.id,
            packageName: applied.order.packageName,
            mpPaymentId: applied.order.mpPaymentId,
          },
          now,
        );
        nextTimeWallet = creditedHours.wallet;
      } else if (
        wasCreditedBefore &&
        (normalizedIncoming.status === 'refunded' || normalizedIncoming.status === 'cancelled')
      ) {
        // Anti-chargeback / refund revocation: deduct previously credited paid hours once (idempotent)
        const revokeKey = `refund_revoke:${applied.order.id}`;
        const alreadyRevoked = nextTimeWallet.auditLogs.some(
          (log) => log.idempotencyKey === revokeKey,
        );
        if (!alreadyRevoked && applied.order.durationSeconds > 0) {
          const deductSeconds = Math.min(
            nextTimeWallet.availableSeconds,
            applied.order.durationSeconds,
          );
          if (deductSeconds > 0) {
            const revoked = adjustTimeWalletAdmin(
              nextTimeWallet,
              {
                operation: 'remove',
                deltaSeconds: -deductSeconds,
                reason: `Estorno/cancelamento do pedido ${applied.order.id} (${normalizedIncoming.status})`,
                actorEmail: 'system:payment_refund',
                idempotencyKey: revokeKey,
              },
              now,
            );
            if (revoked.ok) {
              nextTimeWallet = revoked.wallet;
            }
          }
        }
      }

      user.metrics = {
        ...user.metrics,
        wallet: applied.wallet,
        timeWallet: nextTimeWallet,
      };

      const saved = await updateAccountInSupabase(user, this.scope);
      if (!saved.ok) {
        user.metrics = prevMetrics;
        return {
          ok: false,
          statusCode: 503,
          error: saved.error || 'Não foi possível salvar o pedido de horas.',
        };
      }

      return {
        ok: true,
        account: this.toPublic(user),
        wallet: applied.wallet,
        order: applied.order,
        newlyCredited: applied.newlyCredited,
      };
    });
  }

  /**
   * Issues an HMAC-SHA256 signed HttpOnly session cookie referencing the active session token
   * whose session record and account data live exclusively in Supabase PostgreSQL.
   */
  exportSignedAccountCookie(
    userId: string,
    activeToken?: string | null,
    isHttps = false,
  ): string | null {
    const user = this.usersById.get(userId);
    if (!user) return null;
    const payloadJson = JSON.stringify({
      v: 2,
      userId: user.id,
      token: activeToken && /^[a-f0-9]{64}$/i.test(activeToken) ? activeToken : null,
      ts: Date.now(),
    });
    const b64 = Buffer.from(payloadJson, 'utf8').toString('base64url');
    const sig = signTokenPayload(b64);
    const sameSiteAttrs = isHttps
      ? 'SameSite=Lax; Secure; HttpOnly'
      : 'SameSite=Lax; HttpOnly';
    return `${COOKIE_VAULT_NAME}=${b64}.${sig}; Path=/; Max-Age=86400; ${sameSiteAttrs}`;
  }

  extractTokenFromCookieHeader(cookieHeader: string | undefined | null): string | null {
    if (!cookieHeader || typeof cookieHeader !== 'string') return null;
    const parts = cookieHeader.split(';');
    for (const part of parts) {
      const trimmed = part.trim();
      if (!trimmed.startsWith(`${COOKIE_VAULT_NAME}=`)) continue;
      const rawVal = trimmed.slice(COOKIE_VAULT_NAME.length + 1).trim();
      const dotIdx = rawVal.indexOf('.');
      if (dotIdx <= 0) continue;
      const b64 = rawVal.slice(0, dotIdx);
      const sig = rawVal.slice(dotIdx + 1);
      const expectedSig = signTokenPayload(b64);
      if (sig.length !== expectedSig.length) continue;
      try {
        if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) {
          continue;
        }
        const parsed = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8')) as {
          token?: string | null;
        };
        if (parsed.token && /^[a-f0-9]{64}$/i.test(parsed.token)) {
          return parsed.token;
        }
      } catch {
        // Ignore invalid cookie
      }
    }
    return null;
  }

  hydrateFromCookieHeader(_cookieHeader: string | undefined | null): void {
    // No-op: account and session state are hydrated exclusively from Supabase PostgreSQL.
  }

  syncAccountFromClient(input: {
    token?: string;
    password?: string;
    account?: Partial<UserAccountPublic>;
    authenticatedUserId?: string | null;
  }):
    | { ok: true; token: string; account: UserAccountPublic }
    | { ok: false; statusCode: number; error: string } {
    if (!this.isSupabaseReady()) {
      return {
        ok: false,
        statusCode: 503,
        error: 'Serviço temporariamente indisponível no momento.',
      };
    }
    const acc = input.account;
    if (!acc || typeof acc.email !== 'string') {
      return { ok: false, statusCode: 400, error: 'Dados de conta inválidos.' };
    }
    const email = normalizeEmail(acc.email);
    if (!email) {
      return { ok: false, statusCode: 400, error: 'E-mail inválido.' };
    }
    if (email.endsWith('@oauth.tiktok.local')) {
      return {
        ok: false,
        statusCode: 403,
        error: 'Contas vinculadas ao TikTok devem ser autenticadas via OAuth.',
      };
    }

    const existingId = this.userIdByEmail.get(email);
    const user = existingId ? this.usersById.get(existingId) : undefined;
    const rawPassword =
      typeof input.password === 'string' && input.password.length >= 6 ? input.password : null;

    if (!user) {
      return {
        ok: false,
        statusCode: 401,
        error: 'Conta não encontrada. Realize seu cadastro ou login.',
      };
    }

    const provenBySession =
      typeof input.authenticatedUserId === 'string' && input.authenticatedUserId === user.id;
    const provenByPassword =
      rawPassword !== null && verifyPasswordScrypt(rawPassword, user.passwordHash);

    if (!provenBySession && !provenByPassword) {
      return {
        ok: false,
        statusCode: 401,
        error: 'Autenticação necessária para acessar esta conta.',
      };
    }

    const session = this.createSessionSync(user.id);
    return { ok: true, token: session.token, account: this.toPublic(user) };
  }

  async syncAccountFromClientAsync(input: {
    token?: string;
    password?: string;
    account?: Partial<UserAccountPublic>;
    authenticatedUserId?: string | null;
  }): Promise<
    | { ok: true; token: string; account: UserAccountPublic }
    | { ok: false; statusCode: number; error: string }
  > {
    if (!this.isSupabaseReady()) {
      return {
        ok: false,
        statusCode: 503,
        error: 'Serviço temporariamente indisponível no momento.',
      };
    }
    await this.ensureHydratedFromSupabaseAsync();

    const acc = input.account;
    if (!acc || typeof acc.email !== 'string') {
      return { ok: false, statusCode: 400, error: 'Dados de conta inválidos.' };
    }
    const email = normalizeEmail(acc.email);
    if (!email) {
      return { ok: false, statusCode: 400, error: 'E-mail inválido.' };
    }
    if (email.endsWith('@oauth.tiktok.local')) {
      return {
        ok: false,
        statusCode: 403,
        error: 'Contas vinculadas ao TikTok devem ser autenticadas via OAuth.',
      };
    }

    // Per-account brute-force protection on password-based sync attempts
    const rawPassword =
      typeof input.password === 'string' && input.password.length >= 6 ? input.password : null;
    if (rawPassword !== null && !this.checkAccountBruteForceLimit('sync_acct', email, 8)) {
      return {
        ok: false,
        statusCode: 429,
        error: 'Muitas tentativas de sincronização para esta conta. Aguarde alguns minutos.',
      };
    }

    const existingId = this.userIdByEmail.get(email);
    const user = existingId ? this.usersById.get(existingId) : undefined;
    if (!user) {
      if (rawPassword !== null) {
        await verifyPasswordScryptAsync(rawPassword, DUMMY_PASSWORD_HASH);
      }
      return {
        ok: false,
        statusCode: 401,
        error: 'Autenticação necessária para acessar esta conta.',
      };
    }

    const provenBySession =
      typeof input.authenticatedUserId === 'string' && input.authenticatedUserId === user.id;
    const provenByPassword =
      !provenBySession &&
      rawPassword !== null &&
      (await verifyPasswordScryptAsync(rawPassword, user.passwordHash));

    if (!provenBySession && !provenByPassword) {
      return {
        ok: false,
        statusCode: 401,
        error: 'Autenticação necessária para acessar esta conta.',
      };
    }

    const sessionRes = await this.createSessionAsync(user.id);
    if (!sessionRes.ok) {
      return { ok: false, statusCode: 503, error: sessionRes.error };
    }
    return { ok: true, token: sessionRes.session.token, account: this.toPublic(user) };
  }

  issueLiveSyncToken(params: {
    userId: string;
    username: string;
    roomId: string | null;
    now?: number;
  }): { token: string; expiresAt: number } {
    const now = typeof params.now === 'number' && params.now > 0 ? params.now : Date.now();
    const expiresAt = now + 15 * 60 * 1000;
    const cleanCheck = sanitizeUsername(params.username);
    const cleanUser = cleanCheck.ok ? cleanCheck.username.toLowerCase() : '';
    const payload = Buffer.from(
      JSON.stringify({
        v: 1,
        uid: params.userId,
        un: cleanUser,
        rid: params.roomId || null,
        exp: expiresAt,
      }),
      'utf8',
    ).toString('base64url');
    const sig = signTokenPayload(`sync:${payload}`);
    return { token: `${payload}.${sig}`, expiresAt };
  }

  verifyLiveSyncToken(
    token: string | undefined | null,
    userId: string,
    username: string,
    now = Date.now(),
  ): { ok: true; roomId: string | null } | { ok: false; error: string } {
    if (!token || typeof token !== 'string') {
      return {
        ok: false,
        error: 'Sincronize e valide a transmissão ao vivo no TikTok antes de iniciar a live.',
      };
    }
    const dotIdx = token.indexOf('.');
    if (dotIdx <= 0) {
      return { ok: false, error: 'Token de sincronização do TikTok inválido.' };
    }
    const payload = token.slice(0, dotIdx);
    const sig = token.slice(dotIdx + 1);
    const expected = signTokenPayload(`sync:${payload}`);
    if (sig.length !== expected.length) {
      return { ok: false, error: 'Assinatura de sincronização do TikTok inválida.' };
    }
    try {
      if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
        return { ok: false, error: 'Assinatura de sincronização do TikTok inválida.' };
      }
      const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
        uid?: string;
        un?: string;
        rid?: string | null;
        exp?: number;
      };
      if (parsed.uid !== userId) {
        return { ok: false, error: 'Validação pertence a outra conta autenticada.' };
      }
      const cleanReqCheck = sanitizeUsername(username);
      const cleanReq = cleanReqCheck.ok ? cleanReqCheck.username.toLowerCase() : '';
      if (!cleanReq || parsed.un !== cleanReq) {
        return {
          ok: false,
          error: 'O usuário do TikTok foi alterado após a sincronização. Clique em SINCRONIZAR TIKTOK novamente.',
        };
      }
      if (!parsed.exp || parsed.exp < now) {
        return {
          ok: false,
          error: 'Validação de live expirada (mais de 15 minutos). Clique em SINCRONIZAR TIKTOK novamente.',
        };
      }
      return { ok: true, roomId: parsed.rid ?? null };
    } catch {
      return { ok: false, error: 'Token de sincronização corrompido.' };
    }
  }

  hasActiveLiveSessionConflict(
    userId: string,
    tiktokUsername: string,
    now = Date.now(),
  ): { conflict: boolean; ownerEmail?: string } {
    const cleanCheck = sanitizeUsername(tiktokUsername);
    const clean = cleanCheck.ok ? cleanCheck.username.toLowerCase() : '';
    if (!clean) return { conflict: false };
    for (const user of this.usersById.values()) {
      if (user.id === userId) continue;
      const tw = sanitizeTimeWallet(user.metrics.timeWallet);
      const sess = tw.activeSession;
      if (!sess) continue;
      const isRecent = now - sess.lastHeartbeatAt < 2 * 60 * 1000;
      if (isRecent && sess.tiktokUsername.toLowerCase() === clean) {
        return { conflict: true, ownerEmail: user.email };
      }
    }
    return { conflict: false };
  }

  async startLiveBillingSessionAsync(
    userId: string,
    params: { sessionId: string; tiktokUsername: string; roomId?: string | null },
  ): Promise<
    | { ok: true; account: UserAccountPublic; reusedExisting: boolean }
    | { ok: false; statusCode: number; error: string }
  > {
    if (!this.isSupabaseReady()) {
      return { ok: false, statusCode: 503, error: 'Serviço temporariamente indisponível.' };
    }
    await this.ensureHydratedFromSupabaseAsync();
    return this.runWithUserWalletLock(userId, async () => {
      const user = this.usersById.get(userId);
      if (!user) {
        return { ok: false, statusCode: 404, error: 'Conta não encontrada.' };
      }
      const now = Date.now();
      const isUnlimited = this.isAdminAccountRecord(user);
      const currentWallet = sanitizeTimeWallet(user.metrics.timeWallet);
      const result = startServerLiveSession(currentWallet, { ...params, unlimited: isUnlimited }, now);
      if (!result.ok) {
        return { ok: false, statusCode: 403, error: result.error };
      }
      const prevMetrics = structuredClone(user.metrics);
      const activeSessionId = result.wallet.activeSession?.sessionId || params.sessionId;
      if (!result.reusedExisting) {
        this.activeLiveMetricsByUser.set(userId, {
          sessionId: activeSessionId,
          tiktokUsername: params.tiktokUsername,
          startedAt: result.wallet.activeSession?.startedAt || now,
          lastReportedDiamonds: 0,
          lastReportedGifts: 0,
          lastReportedLikes: 0,
          lastReportedFollowers: 0,
          totalSessionDiamonds: 0,
          totalSessionGifts: 0,
          totalSessionLikes: 0,
          totalSessionFollowers: 0,
          peakViewers: 0,
        });
      }
      user.metrics = {
        ...user.metrics,
        totalSessions: result.reusedExisting
          ? Math.max(1, user.metrics.totalSessions || 0)
          : (user.metrics.totalSessions || 0) + 1,
        lastLiveAt: now,
        timeWallet: result.wallet,
      };
      this.dirtyHeartbeatUsers.delete(userId);
      this.lastHeartbeatPersistAtByUser.set(userId, now);
      const saved = await updateAccountInSupabase(user, this.scope);
      if (!saved.ok) {
        user.metrics = prevMetrics;
        return { ok: false, statusCode: 503, error: saved.error || 'Falha ao iniciar controle de horas.' };
      }
      return {
        ok: true,
        account: this.toPublic(user),
        reusedExisting: result.reusedExisting,
      };
    });
  }

  async heartbeatLiveBillingSessionAsync(
    userId: string,
    params: {
      isUpstreamHealthy: boolean;
      roomId?: string | null;
      forcePersist?: boolean;
      liveStats?: ActiveLiveStatsInput;
    },
  ): Promise<
    | { ok: true; account: UserAccountPublic; exhausted: boolean; billedDeltaSeconds: number }
    | { ok: false; statusCode: number; error: string }
  > {
    if (!this.isSupabaseReady()) {
      return { ok: false, statusCode: 503, error: 'Serviço indisponível.' };
    }
    await this.ensureHydratedFromSupabaseAsync();
    return this.runWithUserWalletLock(userId, async () => {
      const user = this.usersById.get(userId);
      if (!user) {
        return { ok: false, statusCode: 404, error: 'Conta não encontrada.' };
      }
      const now = Date.now();
      const isUnlimited = this.isAdminAccountRecord(user);
      const currentWallet = sanitizeTimeWallet(user.metrics.timeWallet);
      const tick = heartbeatServerLiveSession(currentWallet, {
        now,
        isUpstreamHealthy: params.isUpstreamHealthy,
        roomId: params.roomId,
        unlimited: isUnlimited,
      });

      let metricsChanged = false;
      let nextMetrics = user.metrics;
      if (params.liveStats && tick.wallet.activeSession) {
        const delta = applyLiveStatsDeltaToTracker(this.activeLiveMetricsByUser.get(userId), {
          ...params.liveStats,
          sessionId: tick.wallet.activeSession.sessionId,
          tiktokUsername:
            params.liveStats.tiktokUsername || tick.wallet.activeSession.tiktokUsername,
          now,
        });
        this.activeLiveMetricsByUser.set(userId, delta.next);
        if (delta.changed) {
          metricsChanged = true;
          nextMetrics = {
            ...nextMetrics,
            totalDiamondsEarned: (nextMetrics.totalDiamondsEarned || 0) + delta.deltaDiamonds,
            totalGiftsReceived: (nextMetrics.totalGiftsReceived || 0) + delta.deltaGifts,
            totalLikesReceived: (nextMetrics.totalLikesReceived || 0) + delta.deltaLikes,
            totalNewFollowers: (nextMetrics.totalNewFollowers || 0) + delta.deltaFollowers,
            peakViewers: Math.max(nextMetrics.peakViewers || 0, delta.next.peakViewers),
            lastLiveAt: now,
          };
        }
      }

      if (tick.changed || metricsChanged) {
        const prevMetrics = structuredClone(user.metrics);
        user.metrics = {
          ...nextMetrics,
          timeWallet: tick.wallet,
        };
        const lastPersistedAt = this.lastHeartbeatPersistAtByUser.get(userId) ?? 0;
        const shouldPersistNow =
          Boolean(params.forcePersist) ||
          tick.exhausted ||
          !tick.wallet.activeSession ||
          now - lastPersistedAt >= HEARTBEAT_SUPABASE_PERSIST_INTERVAL_MS;

        if (shouldPersistNow) {
          this.dirtyHeartbeatUsers.delete(userId);
          this.lastHeartbeatPersistAtByUser.set(userId, now);
          const saved = await updateAccountMetricsInSupabase(user, this.scope);
          if (!saved.ok) {
            user.metrics = prevMetrics;
          }
        } else {
          this.dirtyHeartbeatUsers.add(userId);
          globalBandwidthMetrics.recordServiceInitiatedCall({
            service: 'supabase',
            operation: 'upsert_app_accounts_heartbeat',
            throttledSkip: true,
          });
        }
      }
      return {
        ok: true,
        account: this.toPublic(user),
        exhausted: tick.exhausted,
        billedDeltaSeconds: tick.billedDeltaSeconds,
      };
    });
  }

  async pauseLiveBillingSessionAsync(
    userId: string,
    reason: string,
  ): Promise<UserAccountPublic | null> {
    if (!this.isSupabaseReady()) return null;
    await this.ensureHydratedFromSupabaseAsync();
    return this.runWithUserWalletLock(userId, async () => {
      const user = this.usersById.get(userId);
      if (!user) return null;
      const isUnlimited = this.isAdminAccountRecord(user);
      const currentWallet = sanitizeTimeWallet(user.metrics.timeWallet);
      const paused = pauseServerLiveSession(currentWallet, reason, Date.now(), isUnlimited);
      if (paused.changed) {
        user.metrics = {
          ...user.metrics,
          timeWallet: paused.wallet,
        };
        this.dirtyHeartbeatUsers.delete(userId);
        this.lastHeartbeatPersistAtByUser.set(userId, Date.now());
        await updateAccountInSupabase(user, this.scope);
      }
      return this.toPublic(user);
    });
  }

  async resumeLiveBillingSessionAsync(
    userId: string,
    roomId?: string | null,
  ): Promise<UserAccountPublic | null> {
    if (!this.isSupabaseReady()) return null;
    await this.ensureHydratedFromSupabaseAsync();
    return this.runWithUserWalletLock(userId, async () => {
      const user = this.usersById.get(userId);
      if (!user) return null;
      const currentWallet = sanitizeTimeWallet(user.metrics.timeWallet);
      if (!currentWallet.activeSession) return this.toPublic(user);
      const resumed = resumeServerLiveSession(currentWallet, Date.now(), roomId);
      user.metrics = {
        ...user.metrics,
        timeWallet: resumed,
      };
      this.dirtyHeartbeatUsers.delete(userId);
      this.lastHeartbeatPersistAtByUser.set(userId, Date.now());
      await updateAccountInSupabase(user, this.scope);
      return this.toPublic(user);
    });
  }

  async endLiveBillingSessionAsync(
    userId: string,
    reason = 'Transmissão encerrada.',
    exhausted = false,
    liveStats?: ActiveLiveStatsInput,
  ): Promise<UserAccountPublic | null> {
    if (!this.isSupabaseReady()) return null;
    await this.ensureHydratedFromSupabaseAsync();
    return this.runWithUserWalletLock(userId, async () => {
      const user = this.usersById.get(userId);
      if (!user) return null;
      const isUnlimited = this.isAdminAccountRecord(user);
      const currentWallet = sanitizeTimeWallet(user.metrics.timeWallet);
      const closingSession = currentWallet.activeSession;
      if (!closingSession) return this.toPublic(user);

      const now = Date.now();
      let finalTracker = this.activeLiveMetricsByUser.get(userId);
      let extraDiamonds = 0;
      let extraGifts = 0;
      let extraLikes = 0;
      let extraFollowers = 0;
      if (liveStats) {
        const delta = applyLiveStatsDeltaToTracker(finalTracker, {
          ...liveStats,
          sessionId: closingSession.sessionId,
          tiktokUsername: liveStats.tiktokUsername || closingSession.tiktokUsername,
          now,
        });
        finalTracker = delta.next;
        extraDiamonds = delta.deltaDiamonds;
        extraGifts = delta.deltaGifts;
        extraLikes = delta.deltaLikes;
        extraFollowers = delta.deltaFollowers;
      }
      this.activeLiveMetricsByUser.delete(userId);

      const ended = endServerLiveSession(
        currentWallet,
        reason,
        now,
        isUnlimited ? false : exhausted,
        isUnlimited,
      );
      const durationMinutes = Math.max(
        0,
        Math.round(
          Math.max(
            ended.usageHistory[0]?.billedSeconds ?? closingSession.billedSeconds ?? 0,
            Math.floor((now - closingSession.startedAt) / 1000),
          ) / 60,
        ),
      );

      user.metrics = {
        ...user.metrics,
        totalLiveMinutes: (user.metrics.totalLiveMinutes || 0) + durationMinutes,
        totalDiamondsEarned: (user.metrics.totalDiamondsEarned || 0) + extraDiamonds,
        totalGiftsReceived: (user.metrics.totalGiftsReceived || 0) + extraGifts,
        totalLikesReceived: (user.metrics.totalLikesReceived || 0) + extraLikes,
        totalNewFollowers: (user.metrics.totalNewFollowers || 0) + extraFollowers,
        peakViewers: Math.max(user.metrics.peakViewers || 0, finalTracker?.peakViewers || 0),
        lastLiveAt: now,
        timeWallet: ended,
      };
      this.dirtyHeartbeatUsers.delete(userId);
      this.lastHeartbeatPersistAtByUser.set(userId, now);
      await updateAccountInSupabase(user, this.scope);

      // Persist completed live session summary in public.live_session_history
      await upsertLiveSessionHistoryInSupabase(
        {
          id: `${userId}_${closingSession.sessionId}`,
          user_id: userId,
          tiktok_username: closingSession.tiktokUsername,
          started_at: closingSession.startedAt,
          ended_at: now,
          duration_minutes: durationMinutes,
          peak_viewers: finalTracker?.peakViewers ?? 0,
          rounds_played: 0,
          heroes_wins: 0,
          villain_wins: 0,
          gifts_received: finalTracker?.totalSessionGifts ?? 0,
          diamonds_earned: finalTracker?.totalSessionDiamonds ?? 0,
          likes_received: finalTracker?.totalSessionLikes ?? 0,
          new_followers: finalTracker?.totalSessionFollowers ?? 0,
        },
        this.scope,
      );

      return this.toPublic(user);
    });
  }

  /**
   * Allows a streamer whose live session dropped mid-broadcast (or is in paused_reconnect)
   * to reconnect seamlessly within a 4-hour recovery window even if the initial 15-minute
   * sync token expired during a prolonged 30+ minute broadcast.
   */
  canReconnectActiveOrRecentSession(
    userId: string,
    tiktokUsername: string,
    now = Date.now(),
  ): boolean {
    const user = this.usersById.get(userId);
    if (!user) return false;
    const cleanCheck = sanitizeUsername(tiktokUsername);
    if (!cleanCheck.ok) return false;
    const clean = cleanCheck.username.toLowerCase();
    const tw = sanitizeTimeWallet(user.metrics.timeWallet);
    if (tw.activeSession && tw.activeSession.tiktokUsername.toLowerCase() === clean) {
      return true;
    }
    const RECONNECT_GRACE_WINDOW_MS = 4 * 60 * 60 * 1000; // 4 hours
    return tw.usageHistory.some(
      (h) =>
        h.tiktokUsername.toLowerCase() === clean &&
        now - h.endedAt <= RECONNECT_GRACE_WINDOW_MS &&
        !h.endReason.toLowerCase().includes('encerrada pelo streamer'),
    );
  }

  private async runWithUserWalletLock<T>(userId: string, task: () => Promise<T>): Promise<T> {
    const previous = this.walletMutexByUser.get(userId) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    const chained = previous.then(() => current);
    this.walletMutexByUser.set(userId, chained);
    await previous;
    try {
      return await task();
    } finally {
      release();
      if (this.walletMutexByUser.get(userId) === chained) {
        this.walletMutexByUser.delete(userId);
      }
    }
  }

  async adjustUserTimeAdminAsync(
    targetUserId: string,
    params: {
      deltaSeconds: number;
      reason: string;
      actorEmail: string;
      operation?: 'add' | 'remove' | 'zero';
      idempotencyKey?: string;
    },
  ): Promise<
    | { ok: true; account: UserAccountPublic; duplicate?: boolean }
    | { ok: false; statusCode: number; error: string }
  > {
    if (!this.isSupabaseReady()) {
      return { ok: false, statusCode: 503, error: 'Serviço indisponível.' };
    }
    await this.ensureHydratedFromSupabaseAsync();
    return this.runWithUserWalletLock(targetUserId, async () => {
      const user = this.usersById.get(targetUserId);
      if (!user) {
        return { ok: false, statusCode: 404, error: 'Usuário não encontrado.' };
      }
      const currentWallet = sanitizeTimeWallet(user.metrics.timeWallet);
      const res = adjustTimeWalletAdmin(currentWallet, params, Date.now());
      if (!res.ok) {
        return { ok: false, statusCode: 400, error: res.error };
      }
      if (res.duplicate) {
        return { ok: true, account: this.toPublic(user), duplicate: true };
      }
      const prevMetrics = structuredClone(user.metrics);
      user.metrics = {
        ...user.metrics,
        timeWallet: res.wallet,
      };
      const saved = await updateAccountInSupabase(user, this.scope);
      if (!saved.ok) {
        user.metrics = prevMetrics;
        return {
          ok: false,
          statusCode: 503,
          error: saved.error || 'Erro ao salvar ajuste de horas.',
        };
      }
      return { ok: true, account: this.toPublic(user), duplicate: false };
    });
  }

  async zeroUserTimeAdminAsync(
    targetUserId: string,
    params: {
      reason: string;
      actorEmail: string;
      idempotencyKey?: string;
    },
  ): Promise<
    | { ok: true; account: UserAccountPublic; duplicate?: boolean }
    | { ok: false; statusCode: number; error: string }
  > {
    return this.adjustUserTimeAdminAsync(targetUserId, {
      deltaSeconds: 0,
      reason: params.reason,
      actorEmail: params.actorEmail,
      operation: 'zero',
      idempotencyKey: params.idempotencyKey,
    });
  }

  async getAdminHoursBackupRowsAsync(): Promise<AdminHoursBackupRow[]> {
    await this.ensureHydratedFromSupabaseAsync(true);
    const latestSessionByUser = new Map<string, number>();
    for (const s of this.sessions.values()) {
      const prev = latestSessionByUser.get(s.userId) || 0;
      if (s.createdAt > prev) {
        latestSessionByUser.set(s.userId, s.createdAt);
      }
    }
    const rows: AdminHoursBackupRow[] = [];
    const orderedUsers = Array.from(this.usersById.values()).sort(
      (a, b) => a.createdAt - b.createdAt,
    );
    for (const user of orderedUsers) {
      rows.push(buildAdminHoursBackupRow(this.toPublic(user), latestSessionByUser.get(user.id)));
    }
    return rows;
  }

  async getLegacyHoursTransfersAsync(): Promise<LegacyHoursTransferRecord[]> {
    const client = getServerSupabaseClient();
    if (client) {
      try {
        const { data, error } = await client
          .from('legacy_hours_transfers')
          .select(
            'id, legacy_account_id, legacy_email, legacy_display_name, legacy_handle, target_account_id, target_tiktok_open_id, transferred_seconds, admin_user_id, admin_email, note, transferred_at',
          )
          .order('transferred_at', { ascending: false })
          .limit(200);
        if (!error && Array.isArray(data)) {
          return data.map((r) => ({
            id: String(r.id ?? ''),
            legacyAccountId: String(r.legacy_account_id ?? ''),
            legacyEmail: String(r.legacy_email ?? ''),
            legacyDisplayName: String(r.legacy_display_name ?? ''),
            legacyHandle: String(r.legacy_handle ?? ''),
            targetAccountId: String(r.target_account_id ?? ''),
            targetTikTokOpenId: String(r.target_tiktok_open_id ?? ''),
            transferredSeconds: Math.max(0, Number(r.transferred_seconds) || 0),
            adminUserId: String(r.admin_user_id ?? ''),
            adminEmail: String(r.admin_email ?? ''),
            note: String(r.note ?? ''),
            transferredAt: Number(r.transferred_at) || 0,
          }));
        }
      } catch {
        // Fall back to in-memory transfer list if SQL migration table is not yet applied
      }
    }
    return [...this.legacyHoursTransfers].sort((a, b) => b.transferredAt - a.transferredAt);
  }

  /**
   * Atomically transfers the remaining hours balance from a legacy account (never deleting it!)
   * to a TikTok OAuth account identified by its immutable `tiktok_open_id`.
   */
  async transferLegacyHoursToTikTokAccountAsync(params: {
    legacyAccountId: string;
    targetTikTokOpenId: string;
    adminUserId: string;
    adminEmail: string;
    note?: string;
  }): Promise<
    | {
        ok: true;
        transfer: LegacyHoursTransferRecord;
        legacyAccount: UserAccountPublic;
        targetAccount: UserAccountPublic;
      }
    | { ok: false; statusCode: number; error: string }
  > {
    if (!this.isSupabaseReady()) {
      return { ok: false, statusCode: 503, error: 'Serviço temporariamente indisponível.' };
    }
    await this.ensureHydratedFromSupabaseAsync(true);

    const cleanLegacyId = typeof params.legacyAccountId === 'string' ? params.legacyAccountId.trim() : '';
    const cleanTargetKey =
      typeof params.targetTikTokOpenId === 'string' ? params.targetTikTokOpenId.trim() : '';
    const cleanNote = typeof params.note === 'string' ? params.note.trim().slice(0, 240) : '';

    if (!cleanLegacyId || !cleanTargetKey) {
      return {
        ok: false,
        statusCode: 400,
        error: 'Selecione a conta antiga e informe o tiktok_open_id da conta de destino.',
      };
    }

    const legacyCandidate = this.usersById.get(cleanLegacyId);
    if (!legacyCandidate) {
      return { ok: false, statusCode: 404, error: 'Conta antiga de origem não encontrada.' };
    }

    const targetIdByOpenId = this.userIdByTikTokOpenId.get(cleanTargetKey);
    const targetCandidate =
      (targetIdByOpenId ? this.usersById.get(targetIdByOpenId) : undefined) ||
      this.usersById.get(cleanTargetKey);
    if (!targetCandidate || !targetCandidate.tiktokOpenId) {
      return {
        ok: false,
        statusCode: 404,
        error:
          'Conta TikTok de destino não encontrada. Peça para o usuário entrar uma vez com o botão "Entrar com TikTok" antes de transferir as horas.',
      };
    }

    if (legacyCandidate.id === targetCandidate.id) {
      return {
        ok: false,
        statusCode: 400,
        error: 'A conta de origem e a conta TikTok de destino não podem ser a mesma.',
      };
    }

    // Lock both wallets in deterministic sorted order to prevent deadlocks
    const [firstLockId, secondLockId] = [legacyCandidate.id, targetCandidate.id].sort();

    return this.runWithUserWalletLock(firstLockId, () =>
      this.runWithUserWalletLock(secondLockId, async () => {
        const legacyUser = this.usersById.get(legacyCandidate.id);
        const targetUser = this.usersById.get(targetCandidate.id);
        if (!legacyUser || !targetUser || !targetUser.tiktokOpenId) {
          return { ok: false, statusCode: 404, error: 'Conta de origem ou destino indisponível.' };
        }

        const legacyWallet = sanitizeTimeWallet(legacyUser.metrics.timeWallet);
        const targetWallet = sanitizeTimeWallet(targetUser.metrics.timeWallet);
        const secondsToTransfer = Math.max(0, Math.floor(legacyWallet.availableSeconds));
        if (secondsToTransfer <= 0) {
          return {
            ok: false,
            statusCode: 400,
            error: 'A conta antiga selecionada não possui saldo de horas restante para transferir.',
          };
        }

        const now = Date.now();
        const transferId = `lht_${now}_${crypto.randomBytes(5).toString('hex')}`;
        const noteSuffix = cleanNote ? ` · Obs.: ${cleanNote}` : '';

        const creditTargetRes = adjustTimeWalletAdmin(
          targetWallet,
          {
            deltaSeconds: secondsToTransfer,
            operation: 'add',
            reason: `Transferência de saldo da conta antiga ${legacyUser.email} (${legacyUser.id})${noteSuffix}`,
            actorEmail: params.adminEmail,
            idempotencyKey: `legacy_xfer_in:${transferId}`,
          },
          now,
        );
        if (!creditTargetRes.ok) {
          return { ok: false, statusCode: 400, error: creditTargetRes.error };
        }

        const debitLegacyRes = adjustTimeWalletAdmin(
          legacyWallet,
          {
            deltaSeconds: 0,
            operation: 'zero',
            reason: `Horas transferidas integralmente para TikTok open_id ${targetUser.tiktokOpenId} (${targetUser.displayName})${noteSuffix}`,
            actorEmail: params.adminEmail,
            idempotencyKey: `legacy_xfer_out:${transferId}`,
          },
          now,
        );
        if (!debitLegacyRes.ok) {
          return { ok: false, statusCode: 400, error: debitLegacyRes.error };
        }

        const prevLegacyMetrics = structuredClone(legacyUser.metrics);
        const prevTargetMetrics = structuredClone(targetUser.metrics);

        legacyUser.metrics = {
          ...legacyUser.metrics,
          timeWallet: debitLegacyRes.wallet,
        };
        targetUser.metrics = {
          ...targetUser.metrics,
          timeWallet: creditTargetRes.wallet,
        };

        const [savedLegacy, savedTarget] = await Promise.all([
          updateAccountInSupabase(legacyUser, this.scope),
          updateAccountInSupabase(targetUser, this.scope),
        ]);
        if (!savedLegacy.ok || !savedTarget.ok) {
          legacyUser.metrics = prevLegacyMetrics;
          targetUser.metrics = prevTargetMetrics;
          void updateAccountInSupabase(legacyUser, this.scope);
          void updateAccountInSupabase(targetUser, this.scope);
          return {
            ok: false,
            statusCode: 503,
            error: 'Falha ao persistir transferência de horas no banco de dados. Nenhum saldo foi perdido.',
          };
        }

        const legacyHandle = (
          legacyUser.tiktokBinding?.username ||
          legacyUser.settings.tiktokUsername ||
          ''
        )
          .trim()
          .replace(/^@+/, '');

        const transferRecord: LegacyHoursTransferRecord = {
          id: transferId,
          legacyAccountId: legacyUser.id,
          legacyEmail: legacyUser.email,
          legacyDisplayName: legacyUser.displayName,
          legacyHandle,
          targetAccountId: targetUser.id,
          targetTikTokOpenId: targetUser.tiktokOpenId,
          transferredSeconds: secondsToTransfer,
          adminUserId: params.adminUserId,
          adminEmail: params.adminEmail,
          note: cleanNote,
          transferredAt: now,
        };

        this.legacyHoursTransfers.unshift(transferRecord);
        if (this.legacyHoursTransfers.length > 200) {
          this.legacyHoursTransfers.length = 200;
        }

        // Persist to dedicated legacy_hours_transfers table if migrated in Supabase
        const client = getServerSupabaseClient();
        if (client) {
          try {
            await client.from('legacy_hours_transfers').insert({
              id: transferRecord.id,
              legacy_account_id: transferRecord.legacyAccountId,
              legacy_email: transferRecord.legacyEmail,
              legacy_display_name: transferRecord.legacyDisplayName,
              legacy_handle: transferRecord.legacyHandle || null,
              target_account_id: transferRecord.targetAccountId,
              target_tiktok_open_id: transferRecord.targetTikTokOpenId,
              transferred_seconds: transferRecord.transferredSeconds,
              admin_user_id: transferRecord.adminUserId,
              admin_email: transferRecord.adminEmail,
              note: transferRecord.note || null,
              transferred_at: transferRecord.transferredAt,
            });
          } catch {
            // Audit trail is already permanently stored in both accounts' timeWallet.auditLogs
          }
        }

        return {
          ok: true,
          transfer: transferRecord,
          legacyAccount: this.toPublic(legacyUser),
          targetAccount: this.toPublic(targetUser),
        };
      }),
    );
  }
}
