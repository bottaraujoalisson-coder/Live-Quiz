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
  tiktokOpenId?: string;
  avatarUrl?: string;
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
const COOKIE_VAULT_NAME = 'tlq_vault';
const EPHEMERAL_COOKIE_SECRET = crypto.randomBytes(32).toString('hex');

function getCookieHmacSecret(): string {
  return process.env.AUTH_SECRET?.trim() || EPHEMERAL_COOKIE_SECRET;
}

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

function verifySinglePasswordScrypt(candidate: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || (parts[0] !== 'scrypt' && parts[0] !== 'scrypt2')) return false;
  const [scheme, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const safePassword = String(candidate).slice(0, 128);
    const opts = scheme === 'scrypt2' ? SCRYPT_OPTIONS : LEGACY_SCRYPT_OPTIONS;
    const derived = crypto.scryptSync(safePassword, salt, 64, opts);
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

function signVaultPayload(base64Payload: string): string {
  return crypto
    .createHmac('sha256', getCookieHmacSecret())
    .update(base64Payload)
    .digest('base64url');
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
  private userIdByTikTokOpenId = new Map<string, string>();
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
    if (!storageDir) {
      this.seedBootstrapOwnerFromEnvIfConfigured();
    }
  }

  private seedBootstrapOwnerFromEnvIfConfigured(): void {
    const rawEmail = process.env.OWNER_BOOTSTRAP_EMAIL?.trim() || '';
    const rawPassword = process.env.OWNER_BOOTSTRAP_PASSWORD?.trim() || '';
    if (!rawEmail || rawPassword.length < 6) return;
    const ownerEmail = normalizeEmail(rawEmail);
    if (!ownerEmail || this.userIdByEmail.has(ownerEmail)) return;
    const defaultSettings = createDefaultAccountSettings();
    const ownerUser: StoredUserAccount = {
      id: `usr_owner_${crypto.createHash('sha256').update(ownerEmail).digest('hex').slice(0, 12)}`,
      email: ownerEmail,
      displayName: ownerEmail.split('@')[0],
      passwordHash: hashPasswordScrypt(rawPassword),
      createdAt: Date.now(),
      tiktokBinding: null,
      settings: defaultSettings,
      metrics: createDefaultPerformanceMetrics(),
    };
    this.usersById.set(ownerUser.id, ownerUser);
    this.userIdByEmail.set(ownerUser.email, ownerUser.id);
    this.persistToDisk();
  }

  private toPublic(user: StoredUserAccount): UserAccountPublic {
    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      createdAt: user.createdAt,
      ...(user.tiktokOpenId ? { tiktokOpenId: user.tiktokOpenId } : {}),
      ...(user.avatarUrl ? { avatarUrl: user.avatarUrl } : {}),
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
          ...(typeof item.tiktokOpenId === 'string' && item.tiktokOpenId.trim()
            ? { tiktokOpenId: item.tiktokOpenId.trim() }
            : {}),
          ...(typeof item.avatarUrl === 'string' && item.avatarUrl.trim()
            ? { avatarUrl: item.avatarUrl.trim() }
            : {}),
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
        if (user.tiktokOpenId) {
          this.userIdByTikTokOpenId.set(user.tiktokOpenId, user.id);
        }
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

    if (check.data.email.endsWith('@oauth.tiktok.local')) {
      return {
        ok: false,
        statusCode: 400,
        error: 'Este domínio de e-mail é reservado para login via TikTok.',
      };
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

    const token = this.createSession(user.id);
    return { ok: true, token, account: this.toPublic(user) };
  }

  loginWithTikTok(profile: {
    openId: string;
    displayName: string;
    avatarUrl?: string;
  }):
    | { ok: true; token: string; account: UserAccountPublic }
    | { ok: false; statusCode: number; error: string } {
    const cleanOpenId = typeof profile.openId === 'string' ? profile.openId.trim().slice(0, 128) : '';
    if (!cleanOpenId) {
      return { ok: false, statusCode: 400, error: 'Identificador do TikTok inválido.' };
    }

    const cleanName =
      typeof profile.displayName === 'string' && profile.displayName.trim().length >= 2
        ? profile.displayName.trim().slice(0, 60)
        : 'Criador TikTok';
    const cleanAvatar =
      typeof profile.avatarUrl === 'string' && profile.avatarUrl.trim().startsWith('https://')
        ? profile.avatarUrl.trim().slice(0, 500)
        : undefined;

    const existingId = this.userIdByTikTokOpenId.get(cleanOpenId);
    let user = existingId ? this.usersById.get(existingId) : undefined;

    if (!user) {
      const digest = crypto.createHash('sha256').update(cleanOpenId).digest('hex').slice(0, 20);
      const syntheticEmail = `tiktok_${digest}@oauth.tiktok.local`;
      user = {
        id: `usr_tt_${crypto.randomUUID()}`,
        email: syntheticEmail,
        displayName: cleanName,
        passwordHash: hashPasswordScrypt(crypto.randomBytes(32).toString('hex')),
        createdAt: Date.now(),
        tiktokOpenId: cleanOpenId,
        ...(cleanAvatar ? { avatarUrl: cleanAvatar } : {}),
        tiktokBinding: null,
        settings: createDefaultAccountSettings(),
        metrics: createDefaultPerformanceMetrics(),
      };
      this.usersById.set(user.id, user);
      this.userIdByEmail.set(user.email, user.id);
      this.userIdByTikTokOpenId.set(cleanOpenId, user.id);
    } else {
      user.displayName = cleanName;
      if (cleanAvatar) {
        user.avatarUrl = cleanAvatar;
      }
      this.persistToDisk();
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

  /**
   * Exports an HMAC-SHA256 signed Set-Cookie header value containing the user's account
   * (including passwordHash, settings, and compact metrics) plus optional active session token,
   * allowing stateless Netlify Serverless Functions to rehydrate the account across cold starts.
   */
  exportSignedAccountCookie(
    userId: string,
    activeToken?: string | null,
    isHttps = false,
  ): string | null {
    const user = this.usersById.get(userId);
    if (!user) return null;
    const compactUser: StoredUserAccount = {
      ...user,
      metrics: {
        ...user.metrics,
        sessionHistory: user.metrics.sessionHistory.slice(0, 5),
      },
    };
    const payloadJson = JSON.stringify({
      v: 1,
      user: compactUser,
      token: activeToken && /^[a-f0-9]{64}$/i.test(activeToken) ? activeToken : null,
      ts: Date.now(),
    });
    const b64 = Buffer.from(payloadJson, 'utf8').toString('base64url');
    const sig = signVaultPayload(b64);
    const sameSiteAttrs = isHttps
      ? 'SameSite=None; Secure; HttpOnly; Partitioned'
      : 'SameSite=Lax; HttpOnly';
    return `${COOKIE_VAULT_NAME}=${b64}.${sig}; Path=/; Max-Age=31536000; ${sameSiteAttrs}`;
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
      const expectedSig = signVaultPayload(b64);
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

  /**
   * Rehydrates the user account and active session from the signed tlq_vault cookie on cold starts.
   */
  hydrateFromCookieHeader(cookieHeader: string | undefined | null): void {
    if (!cookieHeader || typeof cookieHeader !== 'string') return;
    const parts = cookieHeader.split(';');
    for (const part of parts) {
      const trimmed = part.trim();
      if (!trimmed.startsWith(`${COOKIE_VAULT_NAME}=`)) continue;
      const rawVal = trimmed.slice(COOKIE_VAULT_NAME.length + 1).trim();
      const dotIdx = rawVal.indexOf('.');
      if (dotIdx <= 0) continue;
      const b64 = rawVal.slice(0, dotIdx);
      const sig = rawVal.slice(dotIdx + 1);
      const expectedSig = signVaultPayload(b64);
      if (sig.length !== expectedSig.length) continue;
      try {
        if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) {
          continue;
        }
        const parsed = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8')) as {
          v?: number;
          user?: Partial<StoredUserAccount>;
          token?: string | null;
        };
        const item = parsed?.user;
        if (!item || typeof item !== 'object' || !item.id || !item.email || !item.passwordHash) {
          continue;
        }
        const email = normalizeEmail(String(item.email));
        const existingId = this.userIdByEmail.get(email);
        const existingUser = existingId ? this.usersById.get(existingId) : undefined;
        const userId = existingUser ? existingUser.id : String(item.id);
        const tiktokOpenId =
          typeof item.tiktokOpenId === 'string' && item.tiktokOpenId.trim()
            ? item.tiktokOpenId.trim()
            : existingUser?.tiktokOpenId;
        const avatarUrl =
          typeof item.avatarUrl === 'string' && item.avatarUrl.trim()
            ? item.avatarUrl.trim()
            : existingUser?.avatarUrl;
        const hydratedUser: StoredUserAccount = {
          id: userId,
          email,
          displayName: String(item.displayName || existingUser?.displayName || email.split('@')[0]),
          passwordHash: String(item.passwordHash),
          createdAt: Number(item.createdAt) || existingUser?.createdAt || Date.now(),
          ...(tiktokOpenId ? { tiktokOpenId } : {}),
          ...(avatarUrl ? { avatarUrl } : {}),
          tiktokBinding: null,
          settings: sanitizeAccountSettings(
            existingUser?.settings ?? createDefaultAccountSettings(),
            (item.settings ?? {}) as Partial<Record<keyof UserAccountSettings, unknown>>,
          ),
          metrics: {
            ...createDefaultPerformanceMetrics(),
            ...(existingUser?.metrics ?? {}),
            ...(item.metrics ?? {}),
            totalTowerVictories: Math.max(
              existingUser?.metrics.totalTowerVictories ?? 0,
              Number(item.metrics?.totalTowerVictories) || 0,
            ),
            sessionHistory: Array.isArray(item.metrics?.sessionHistory)
              ? item.metrics.sessionHistory.slice(0, 30)
              : (existingUser?.metrics.sessionHistory ?? []),
          },
        };
        this.usersById.set(hydratedUser.id, hydratedUser);
        this.userIdByEmail.set(hydratedUser.email, hydratedUser.id);
        if (hydratedUser.tiktokOpenId) {
          this.userIdByTikTokOpenId.set(hydratedUser.tiktokOpenId, hydratedUser.id);
        }

        if (parsed.token && /^[a-f0-9]{64}$/i.test(parsed.token) && !this.sessions.has(parsed.token)) {
          const now = Date.now();
          this.sessions.set(parsed.token, {
            token: parsed.token,
            userId: hydratedUser.id,
            createdAt: now,
            expiresAt: now + SESSION_TTL_MS,
          });
        }
      } catch {
        // Ignore malformed cookie
      }
    }
  }

  /**
   * Synchronizes an account and session token from the browser's clientAccountVault
   * when a serverless container cold-starts, while strictly preventing unauthenticated
   * takeover or password overwrite of any existing server account.
   */
  syncAccountFromClient(input: {
    token?: string;
    password?: string;
    account?: Partial<UserAccountPublic>;
    authenticatedUserId?: string | null;
  }):
    | { ok: true; token: string; account: UserAccountPublic }
    | { ok: false; statusCode: number; error: string } {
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
    let user = existingId ? this.usersById.get(existingId) : undefined;
    const rawPassword =
      typeof input.password === 'string' && input.password.length >= 6 ? input.password : null;

    if (!user) {
      if (!rawPassword) {
        return {
          ok: false,
          statusCode: 401,
          error: 'Faça login novamente para sincronizar sua conta com o servidor.',
        };
      }
      const id =
        typeof acc.id === 'string' && /^usr_[a-zA-Z0-9_-]{4,64}$/.test(acc.id.trim())
          ? acc.id.trim()
          : `usr_${crypto.randomUUID()}`;
      user = {
        id,
        email,
        displayName:
          typeof acc.displayName === 'string' && acc.displayName.trim().length >= 2
            ? acc.displayName.trim().slice(0, 60)
            : email.split('@')[0],
        passwordHash: hashPasswordScrypt(rawPassword),
        createdAt: Number(acc.createdAt) || Date.now(),
        tiktokBinding: null,
        settings: sanitizeAccountSettings(
          createDefaultAccountSettings(),
          (acc.settings ?? {}) as Partial<Record<keyof UserAccountSettings, unknown>>,
        ),
        metrics: {
          ...createDefaultPerformanceMetrics(),
          ...(acc.metrics ?? {}),
          sessionHistory: Array.isArray(acc.metrics?.sessionHistory)
            ? acc.metrics.sessionHistory.slice(0, 30)
            : [],
        },
      };
      this.usersById.set(user.id, user);
      this.userIdByEmail.set(user.email, user.id);
    } else {
      const provenBySession =
        typeof input.authenticatedUserId === 'string' && input.authenticatedUserId === user.id;
      const provenByPassword =
        rawPassword !== null && verifyPasswordScrypt(rawPassword, user.passwordHash);

      if (!provenBySession && !provenByPassword) {
        return {
          ok: false,
          statusCode: 401,
          error: 'Autenticação necessária para sincronizar esta conta.',
        };
      }

      if (typeof acc.displayName === 'string' && acc.displayName.trim().length >= 2) {
        user.displayName = acc.displayName.trim().slice(0, 60);
      }
      if (acc.settings && typeof acc.settings === 'object') {
        user.settings = sanitizeAccountSettings(
          user.settings,
          acc.settings as Partial<Record<keyof UserAccountSettings, unknown>>,
        );
      }
      if (acc.metrics && typeof acc.metrics === 'object') {
        user.metrics = {
          ...user.metrics,
          ...acc.metrics,
          totalTowerVictories: Math.max(
            user.metrics.totalTowerVictories ?? 0,
            Number(acc.metrics.totalTowerVictories) || 0,
          ),
          sessionHistory: Array.isArray(acc.metrics.sessionHistory)
            ? acc.metrics.sessionHistory.slice(0, 30)
            : user.metrics.sessionHistory,
        };
      }
    }

    const token =
      typeof input.token === 'string' && /^[a-f0-9]{64}$/i.test(input.token)
        ? input.token
        : crypto.randomBytes(32).toString('hex');
    const now = Date.now();
    this.sessions.set(token, {
      token,
      userId: user.id,
      createdAt: now,
      expiresAt: now + SESSION_TTL_MS,
    });
    this.persistToDisk();

    return { ok: true, token, account: this.toPublic(user) };
  }
}
