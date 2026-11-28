import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  LiveSessionMetricRecord,
  TikTokAccountBinding,
  UserAccountPublic,
  UserAccountSettings,
  UserPerformanceMetrics,
} from '../types/account.ts';
import {
  TIKTOK_BINDING_LOCK_MS,
  applySessionDeltaToMetrics,
  canChangeBoundTikTokAccount,
  createDefaultAccountSettings,
  createDefaultPerformanceMetrics,
  normalizeEmail,
  sanitizeAccountSettings,
  validateLoginInput,
  validateRegistrationInput,
} from '../utils/authHelpers.ts';
import { sanitizeUsername } from '../utils/tiktokHelpers.ts';

interface StoredUserAccount {
  id: string;
  email: string;
  displayName: string;
  passwordHash: string;
  createdAt: number;
  tiktokBinding: TikTokAccountBinding | null;
  settings: UserAccountSettings;
  metrics: UserPerformanceMetrics;
}

interface PersistedAccountsPayload {
  version: 1;
  users: StoredUserAccount[];
  sessions?: ActiveSessionRecord[];
}

interface ActiveSessionRecord {
  token: string;
  userId: string;
  createdAt: number;
  expiresAt: number;
}

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const AUTH_RATE_WINDOW_MS = 15 * 60 * 1000;
const AUTH_RATE_MAX_ATTEMPTS = 25;
const SCRYPT_OPTIONS: crypto.ScryptOptions = {
  N: 4096,
  r: 8,
  p: 1,
  maxmem: 16 * 1024 * 1024,
};
const LEGACY_SCRYPT_OPTIONS: crypto.ScryptOptions = {
  N: 16384,
  r: 8,
  p: 1,
  maxmem: 32 * 1024 * 1024,
};

export function hashPasswordScrypt(password: string): string {
  const safePassword = String(password).slice(0, 128);
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(safePassword, salt, 64, SCRYPT_OPTIONS).toString('hex');
  return `scrypt2:${salt}:${derived}`;
}

export function verifyPasswordScrypt(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || (parts[0] !== 'scrypt' && parts[0] !== 'scrypt2')) return false;
  const [scheme, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const safePassword = String(password).slice(0, 128);
    const opts = scheme === 'scrypt2' ? SCRYPT_OPTIONS : LEGACY_SCRYPT_OPTIONS;
    const derived = crypto.scryptSync(safePassword, salt, 64, opts);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function resolveDefaultStorageDir(customDir?: string): string {
  if (customDir) return path.resolve(customDir);
  if (process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.VERCEL) {
    return path.resolve(os.tmpdir(), 'tiktok-live-quiz-data');
  }
  const candidate = path.resolve(process.cwd(), '.data');
  try {
    if (!fs.existsSync(candidate)) {
      fs.mkdirSync(candidate, { recursive: true, mode: 0o700 });
    }
    fs.accessSync(candidate, fs.constants.W_OK);
    return candidate;
  } catch {
    return path.resolve(os.tmpdir(), 'tiktok-live-quiz-data');
  }
}

export class AccountStore {
  private readonly baseDir: string;
  private readonly filePath: string;
  private usersById = new Map<string, StoredUserAccount>();
  private userIdByEmail = new Map<string, string>();
  private sessions = new Map<string, ActiveSessionRecord>();
  private rateLimits = new Map<string, { count: number; resetAt: number }>();

  constructor(storageDir?: string) {
    this.baseDir = resolveDefaultStorageDir(storageDir);
    const candidatePath = path.resolve(this.baseDir, 'accounts.json');
    if (!candidatePath.startsWith(this.baseDir + path.sep)) {
      throw new Error('Invalid account storage path boundary.');
    }
    this.filePath = candidatePath;
    this.loadFromDisk();
  }

  private toPublic(user: StoredUserAccount): UserAccountPublic {
    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      createdAt: user.createdAt,
      tiktokBinding: user.tiktokBinding ? { ...user.tiktokBinding } : null,
      settings: { ...user.settings },
      metrics: {
        ...user.metrics,
        sessionHistory: user.metrics.sessionHistory.map((item) => ({ ...item })),
      },
    };
  }

  private sanitizePersistedBinding(raw: unknown): TikTokAccountBinding | null {
    if (!raw || typeof raw !== 'object') return null;
    const obj = raw as Record<string, unknown>;
    const rawUser = typeof obj.username === 'string' ? obj.username : '';
    const check = sanitizeUsername(rawUser);
    if (!check.ok) return null;
    const boundAt = Number(obj.boundAt);
    const unlockAt = Number(obj.unlockAt);
    if (!Number.isFinite(boundAt) || boundAt <= 0) return null;
    const safeUnlockAt =
      Number.isFinite(unlockAt) && unlockAt >= boundAt
        ? unlockAt
        : boundAt + TIKTOK_BINDING_LOCK_MS;
    return {
      username: check.username,
      boundAt,
      unlockAt: safeUnlockAt,
    };
  }

  private loadFromDisk(): void {
    try {
      if (!fs.existsSync(this.filePath)) return;
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedAccountsPayload>;
      if (!Array.isArray(parsed.users)) return;

      for (const item of parsed.users) {
        if (!item || typeof item !== 'object' || !item.id || !item.email || !item.passwordHash) {
          continue;
        }
        const email = normalizeEmail(String(item.email));
        const sanitizedSettings = sanitizeAccountSettings(
          createDefaultAccountSettings(),
          (item.settings ?? {}) as Partial<Record<keyof UserAccountSettings, unknown>>,
        );
        const user: StoredUserAccount = {
          id: String(item.id),
          email,
          displayName: String(item.displayName || email.split('@')[0]),
          passwordHash: String(item.passwordHash),
          createdAt: Number(item.createdAt) || Date.now(),
          tiktokBinding: null,
          settings: sanitizedSettings,
          metrics: {
            ...createDefaultPerformanceMetrics(),
            ...(item.metrics ?? {}),
            sessionHistory: Array.isArray(item.metrics?.sessionHistory)
              ? item.metrics.sessionHistory.slice(0, 30)
              : [],
          },
        };
        this.usersById.set(user.id, user);
        this.userIdByEmail.set(user.email, user.id);
      }

      if (Array.isArray(parsed.sessions)) {
        const now = Date.now();
        for (const s of parsed.sessions) {
          if (
            s &&
            typeof s.token === 'string' &&
            s.token.length >= 32 &&
            typeof s.userId === 'string' &&
            this.usersById.has(s.userId) &&
            typeof s.expiresAt === 'number' &&
            s.expiresAt > now
          ) {
            this.sessions.set(s.token, {
              token: s.token,
              userId: s.userId,
              createdAt: Number(s.createdAt) || now,
              expiresAt: s.expiresAt,
            });
          }
        }
      }
    } catch {
      // Ignore corrupt or missing initial file and start cleanly
    }
  }

  private persistToDisk(): void {
    try {
      if (!fs.existsSync(this.baseDir)) {
        fs.mkdirSync(this.baseDir, { recursive: true, mode: 0o700 });
      }
      const now = Date.now();
      const activeSessions: ActiveSessionRecord[] = [];
      for (const [token, session] of this.sessions.entries()) {
        if (session.expiresAt > now && this.usersById.has(session.userId)) {
          activeSessions.push(session);
        } else {
          this.sessions.delete(token);
        }
      }
      const payload: PersistedAccountsPayload = {
        version: 1,
        users: Array.from(this.usersById.values()),
        sessions: activeSessions,
      };
      const tmpPath = path.resolve(
        this.baseDir,
        `accounts.${crypto.randomBytes(6).toString('hex')}.tmp`,
      );
      if (!tmpPath.startsWith(this.baseDir + path.sep)) return;
      fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmpPath, this.filePath);
    } catch (err) {
      console.error(
        '[accountStore] Failed to persist accounts:',
        err instanceof Error ? err.message : err,
      );
    }
  }

  checkRateLimit(clientKey: string): boolean {
    const now = Date.now();
    if (this.rateLimits.size > 500) {
      for (const [key, item] of this.rateLimits.entries()) {
        if (now >= item.resetAt) this.rateLimits.delete(key);
      }
    }
    const entry = this.rateLimits.get(clientKey);
    if (!entry || now >= entry.resetAt) {
      this.rateLimits.set(clientKey, { count: 1, resetAt: now + AUTH_RATE_WINDOW_MS });
      return true;
    }
    if (entry.count >= AUTH_RATE_MAX_ATTEMPTS) {
      return false;
    }
    entry.count += 1;
    return true;
  }

  private createSession(userId: string): string {
    const token = crypto.randomBytes(32).toString('hex');
    const now = Date.now();
    this.sessions.set(token, {
      token,
      userId,
      createdAt: now,
      expiresAt: now + SESSION_TTL_MS,
    });
    // Prune expired sessions periodically
    if (this.sessions.size > 200) {
      for (const [k, s] of this.sessions.entries()) {
        if (s.expiresAt <= now) this.sessions.delete(k);
      }
    }
    this.persistToDisk();
    return token;
  }

  register(input: {
    displayName: string;
    email: string;
    password: string;
  }):
    | { ok: true; token: string; account: UserAccountPublic }
    | { ok: false; statusCode: number; error: string } {
    const check = validateRegistrationInput(input);
    if (!check.ok) {
      return { ok: false, statusCode: 400, error: check.error };
    }

    if (this.userIdByEmail.has(check.data.email)) {
      return {
        ok: false,
        statusCode: 409,
        error: 'Já existe uma conta cadastrada com este e-mail. Faça login para continuar.',
      };
    }

    const user: StoredUserAccount = {
      id: `usr_${crypto.randomUUID()}`,
      email: check.data.email,
      displayName: check.data.displayName,
      passwordHash: hashPasswordScrypt(check.data.password),
      createdAt: Date.now(),
      tiktokBinding: null,
      settings: createDefaultAccountSettings(),
      metrics: createDefaultPerformanceMetrics(),
    };

    this.usersById.set(user.id, user);
    this.userIdByEmail.set(user.email, user.id);

    const token = this.createSession(user.id);
    return { ok: true, token, account: this.toPublic(user) };
  }

  login(input: {
    email: string;
    password: string;
  }):
    | { ok: true; token: string; account: UserAccountPublic }
    | { ok: false; statusCode: number; error: string } {
    const check = validateLoginInput(input);
    if (!check.ok) {
      return { ok: false, statusCode: 400, error: check.error };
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

    const token = this.createSession(user.id);
    return { ok: true, token, account: this.toPublic(user) };
  }

  logout(token: string): void {
    if (token && this.sessions.delete(token)) {
      this.persistToDisk();
    }
  }

  authenticateBearerHeader(authHeader: string | undefined): UserAccountPublic | null {
    if (!authHeader || typeof authHeader !== 'string') return null;
    const match = /^Bearer\s+([a-f0-9]{64})$/i.exec(authHeader.trim());
    if (!match) return null;
    const token = match[1];
    const session = this.sessions.get(token);
    if (!session) return null;

    const now = Date.now();
    if (session.expiresAt <= now) {
      this.sessions.delete(token);
      return null;
    }

    // Sliding expiration
    session.expiresAt = now + SESSION_TTL_MS;
    const user = this.usersById.get(session.userId);
    return user ? this.toPublic(user) : null;
  }

  getAccountById(userId: string): UserAccountPublic | null {
    const user = this.usersById.get(userId);
    return user ? this.toPublic(user) : null;
  }

  bindTikTokAccount(
    userId: string,
    rawUsername: string,
    _confirmed30DayLock: boolean,
    _now = Date.now(),
  ):
    | { ok: true; account: UserAccountPublic }
    | { ok: false; statusCode: number; error: string } {
    const user = this.usersById.get(userId);
    if (!user) {
      return { ok: false, statusCode: 404, error: 'Conta não encontrada.' };
    }

    const sanitized = sanitizeUsername(rawUsername);
    if (!sanitized.ok) {
      return { ok: false, statusCode: 400, error: sanitized.error };
    }

    // Free switching enabled — save the chosen TikTok username without fixed binding or lock
    user.tiktokBinding = null;
    user.settings.tiktokUsername = sanitized.username;
    this.persistToDisk();

    return { ok: true, account: this.toPublic(user) };
  }

  canConnectTikTokUsername(
    _userId: string,
    _rawUsername: string,
    _now = Date.now(),
  ): { ok: true } | { ok: false; error: string } {
    return { ok: true };
  }

  updateSettings(
    userId: string,
    patch: Partial<Record<keyof UserAccountSettings, unknown>>,
    _now = Date.now(),
  ): UserAccountPublic | null {
    const user = this.usersById.get(userId);
    if (!user) return null;
    user.tiktokBinding = null;
    user.settings = sanitizeAccountSettings(user.settings, patch);
    this.persistToDisk();
    return this.toPublic(user);
  }

  recordSessionMetrics(
    userId: string,
    record: LiveSessionMetricRecord,
  ): UserAccountPublic | null {
    const user = this.usersById.get(userId);
    if (!user) return null;
    user.metrics = applySessionDeltaToMetrics(user.metrics, record);
    this.persistToDisk();
    return this.toPublic(user);
  }

  recordTowerVictory(
    userId: string,
    victoriesTotal: number,
  ): UserAccountPublic | null {
    const user = this.usersById.get(userId);
    if (!user) return null;
    const prevVictories = Math.max(0, Math.floor(user.metrics.totalTowerVictories ?? 0));
    const safeNext = Math.max(prevVictories + 1, Math.floor(victoriesTotal));
    user.metrics = {
      ...user.metrics,
      totalTowerVictories: safeNext,
    };
    this.persistToDisk();
    return this.toPublic(user);
  }

  resetMetrics(userId: string): UserAccountPublic | null {
    const user = this.usersById.get(userId);
    if (!user) return null;
    const preservedTowerVictories = Math.max(0, Math.floor(user.metrics.totalTowerVictories ?? 0));
    user.metrics = {
      ...createDefaultPerformanceMetrics(),
      totalTowerVictories: preservedTowerVictories,
    };
    this.persistToDisk();
    return this.toPublic(user);
  }
}
