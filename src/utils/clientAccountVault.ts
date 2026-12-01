import type {
  LiveSessionMetricRecord,
  UserAccountPublic,
  UserAccountSettings,
  UserPerformanceMetrics,
} from '../types/account';
import {
  applySessionDeltaToMetrics,
  createDefaultAccountSettings,
  createDefaultPerformanceMetrics,
  normalizeEmail,
  sanitizeAccountSettings,
  validateDisplayName,
  validateEmail,
  validateLoginInput,
  validatePassword,
  validateRegistrationInput,
} from './authHelpers';
import { sanitizeCreditWallet } from './paymentsHelpers';
import { sanitizeTimeWallet } from './hoursHelpers';
import { sanitizeUsername } from './tiktokHelpers';

interface VaultStoredUser {
  id: string;
  email: string;
  displayName: string;
  passwordSalt: string;
  passwordHash: string;
  createdAt: number;
  settings: UserAccountSettings;
  metrics: UserPerformanceMetrics;
}

interface VaultSessionData {
  token: string;
  userId: string;
  createdAt: number;
}

interface VaultPayload {
  version: 1;
  users: VaultStoredUser[];
  activeSession: VaultSessionData | null;
}

const VAULT_STORAGE_KEY = 'tiktok_live_studio_accounts_vault_v1';

function getStorage(customStorage?: Storage | null): Storage | null {
  if (customStorage !== undefined) return customStorage;
  return null;
}

const memoryFallbackMap = new Map<string, string>();

function readRawVault(customStorage?: Storage | null): VaultPayload {
  const storage = getStorage(customStorage);
  try {
    const raw = storage ? storage.getItem(VAULT_STORAGE_KEY) : memoryFallbackMap.get(VAULT_STORAGE_KEY);
    if (!raw) {
      return { version: 1, users: [], activeSession: null };
    }
    const parsed = JSON.parse(raw) as Partial<VaultPayload>;
    const users = Array.isArray(parsed.users) ? parsed.users : [];
    const activeSession =
      parsed.activeSession &&
      typeof parsed.activeSession.token === 'string' &&
      typeof parsed.activeSession.userId === 'string'
        ? parsed.activeSession
        : null;
    return {
      version: 1,
      users,
      activeSession,
    };
  } catch {
    return { version: 1, users: [], activeSession: null };
  }
}

function writeRawVault(payload: VaultPayload, customStorage?: Storage | null): void {
  const storage = getStorage(customStorage);
  const serialized = JSON.stringify(payload);
  try {
    if (storage) {
      storage.setItem(VAULT_STORAGE_KEY, serialized);
    } else {
      memoryFallbackMap.set(VAULT_STORAGE_KEY, serialized);
    }
  } catch {
    memoryFallbackMap.set(VAULT_STORAGE_KEY, serialized);
  }
}

function randomHex(byteLength: number): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(byteLength);
    globalThis.crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  let out = '';
  for (let i = 0; i < byteLength * 2; i++) {
    out += Math.floor(Math.random() * 16).toString(16);
  }
  return out;
}

export async function hashPasswordClientSha256(password: string, salt: string): Promise<string> {
  const input = `tiktok-live-vault-v1:${salt}:${password}`;
  if (
    typeof globalThis.crypto !== 'undefined' &&
    globalThis.crypto.subtle &&
    typeof globalThis.crypto.subtle.digest === 'function'
  ) {
    const encoded = new TextEncoder().encode(input);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Deterministic fallback hash if WebCrypto subtle is unavailable
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

function toPublicAccount(user: VaultStoredUser): UserAccountPublic {
  const wallet = sanitizeCreditWallet(user.metrics?.wallet);
  const timeWallet = sanitizeTimeWallet(user.metrics?.timeWallet);
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    createdAt: user.createdAt,
    tiktokBinding: null,
    settings: { ...createDefaultAccountSettings(), ...user.settings },
    metrics: {
      ...createDefaultPerformanceMetrics(),
      ...user.metrics,
      wallet,
      timeWallet,
      sessionHistory: Array.isArray(user.metrics?.sessionHistory)
        ? user.metrics.sessionHistory.map((item) => ({ ...item }))
        : [],
    },
    wallet,
    timeWallet,
  };
}

/**
 * Mirrors an authenticated account and session token from the backend API into the local vault
 * so session restoration and static/serverless failovers stay in sync without race conditions.
 */
export async function mirrorAuthenticatedAccountToVault(
  token: string,
  account: UserAccountPublic,
  rawPassword?: string,
  customStorage?: Storage | null,
): Promise<void> {
  const vault = readRawVault(customStorage);
  const cleanEmail = normalizeEmail(account.email);
  const existingIdx = vault.users.findIndex(
    (u) => u.id === account.id || normalizeEmail(u.email) === cleanEmail,
  );
  const existingUser = existingIdx >= 0 ? vault.users[existingIdx] : undefined;

  const passwordSalt =
    existingUser?.passwordSalt && existingUser.passwordSalt.length >= 8
      ? existingUser.passwordSalt
      : randomHex(16);

  let passwordHash = existingUser?.passwordHash || '';
  if (typeof rawPassword === 'string' && rawPassword.length > 0) {
    passwordHash = await hashPasswordClientSha256(rawPassword, passwordSalt);
  }

  // Re-read currentVault after any async digest so we never overwrite concurrent settings updates
  const currentVault = readRawVault(customStorage);
  const idx = currentVault.users.findIndex(
    (u) => u.id === account.id || normalizeEmail(u.email) === cleanEmail,
  );
  const latestExisting = idx >= 0 ? currentVault.users[idx] : undefined;

  const finalSalt =
    rawPassword && rawPassword.length > 0
      ? passwordSalt
      : latestExisting?.passwordSalt || passwordSalt;
  const finalHash =
    rawPassword && rawPassword.length > 0
      ? passwordHash
      : latestExisting?.passwordHash || passwordHash;

  const record: VaultStoredUser = {
    id: account.id,
    email: cleanEmail,
    displayName: account.displayName,
    passwordSalt: finalSalt,
    passwordHash: finalHash,
    createdAt: account.createdAt || latestExisting?.createdAt || Date.now(),
    settings: { ...createDefaultAccountSettings(), ...account.settings },
    metrics: {
      ...createDefaultPerformanceMetrics(),
      ...account.metrics,
      wallet: sanitizeCreditWallet(account.wallet ?? account.metrics?.wallet),
      timeWallet: sanitizeTimeWallet(account.timeWallet ?? account.metrics?.timeWallet),
    },
  };

  if (idx >= 0) {
    currentVault.users[idx] = record;
  } else {
    currentVault.users.push(record);
  }
  currentVault.activeSession = {
    token,
    userId: record.id,
    createdAt: Date.now(),
  };
  writeRawVault(currentVault, customStorage);
}

export function getRestoredVaultSession(
  customStorage?: Storage | null,
): { token: string; account: UserAccountPublic } | null {
  const vault = readRawVault(customStorage);
  if (!vault.activeSession) return null;
  const user = vault.users.find((u) => u.id === vault.activeSession?.userId);
  if (!user) return null;
  return {
    token: vault.activeSession.token,
    account: toPublicAccount(user),
  };
}

export async function registerInClientVault(
  input: {
    displayName: string;
    email: string;
    password: string;
  },
  customStorage?: Storage | null,
): Promise<
  | { ok: true; token: string; account: UserAccountPublic }
  | { ok: false; statusCode: number; error: string }
> {
  const check = validateRegistrationInput(input);
  if (!check.ok) {
    return { ok: false, statusCode: 400, error: check.error };
  }

  const vault = readRawVault(customStorage);
  const existingIdx = vault.users.findIndex((u) => normalizeEmail(u.email) === check.data.email);
  if (existingIdx >= 0) {
    const existing = vault.users[existingIdx];
    // If an incomplete record without a passwordHash was left by an older version, repair it in place
    if (!existing.passwordHash) {
      const salt = existing.passwordSalt || randomHex(16);
      const passwordHash = await hashPasswordClientSha256(check.data.password, salt);
      const token = randomHex(32);
      const repaired: VaultStoredUser = {
        ...existing,
        displayName: check.data.displayName,
        passwordSalt: salt,
        passwordHash,
      };
      vault.users[existingIdx] = repaired;
      vault.activeSession = {
        token,
        userId: repaired.id,
        createdAt: Date.now(),
      };
      writeRawVault(vault, customStorage);
      return {
        ok: true,
        token,
        account: toPublicAccount(repaired),
      };
    }

    return {
      ok: false,
      statusCode: 409,
      error: 'Já existe uma conta cadastrada com este e-mail. Faça login para continuar.',
    };
  }

  const salt = randomHex(16);
  const passwordHash = await hashPasswordClientSha256(check.data.password, salt);
  const newUser: VaultStoredUser = {
    id: `usr_${randomHex(16)}`,
    email: check.data.email,
    displayName: check.data.displayName,
    passwordSalt: salt,
    passwordHash,
    createdAt: Date.now(),
    settings: createDefaultAccountSettings(),
    metrics: createDefaultPerformanceMetrics(),
  };

  const token = randomHex(32);
  vault.users.push(newUser);
  vault.activeSession = {
    token,
    userId: newUser.id,
    createdAt: Date.now(),
  };
  writeRawVault(vault, customStorage);

  return {
    ok: true,
    token,
    account: toPublicAccount(newUser),
  };
}

export async function loginInClientVault(
  input: {
    email: string;
    password: string;
  },
  customStorage?: Storage | null,
): Promise<
  | { ok: true; token: string; account: UserAccountPublic }
  | { ok: false; statusCode: number; error: string }
> {
  const check = validateLoginInput(input);
  if (!check.ok) {
    return { ok: false, statusCode: 400, error: check.error };
  }

  const vault = readRawVault(customStorage);
  const matchingUsers = vault.users.filter((u) => normalizeEmail(u.email) === check.data.email);

  if (matchingUsers.length === 0) {
    return {
      ok: false,
      statusCode: 401,
      error: 'E-mail ou senha incorretos.',
    };
  }

  const rawPass = check.data.password;
  const trimmedPass = rawPass.trim();
  let verifiedUser: VaultStoredUser | null = null;

  for (const candidateUser of matchingUsers) {
    if (!candidateUser.passwordHash) continue;
    const hRaw = await hashPasswordClientSha256(rawPass, candidateUser.passwordSalt);
    if (hRaw === candidateUser.passwordHash) {
      verifiedUser = candidateUser;
      break;
    }
    if (trimmedPass !== rawPass && trimmedPass.length >= 6) {
      const hTrim = await hashPasswordClientSha256(trimmedPass, candidateUser.passwordSalt);
      if (hTrim === candidateUser.passwordHash) {
        verifiedUser = candidateUser;
        break;
      }
    }
  }

  if (!verifiedUser) {
    return {
      ok: false,
      statusCode: 401,
      error: 'E-mail ou senha incorretos.',
    };
  }

  const token = randomHex(32);
  vault.activeSession = {
    token,
    userId: verifiedUser.id,
    createdAt: Date.now(),
  };
  writeRawVault(vault, customStorage);

  return {
    ok: true,
    token,
    account: toPublicAccount(verifiedUser),
  };
}

export function logoutFromClientVault(customStorage?: Storage | null): void {
  const vault = readRawVault(customStorage);
  vault.activeSession = null;
  writeRawVault(vault, customStorage);
}

export function updateSettingsInClientVault(
  patch: Partial<UserAccountSettings>,
  customStorage?: Storage | null,
): UserAccountPublic | null {
  const vault = readRawVault(customStorage);
  if (!vault.activeSession) return null;
  const idx = vault.users.findIndex((u) => u.id === vault.activeSession?.userId);
  if (idx < 0) return null;

  const current = vault.users[idx];
  const updatedSettings = sanitizeAccountSettings(
    { ...createDefaultAccountSettings(), ...current.settings },
    patch as Partial<Record<keyof UserAccountSettings, unknown>>,
  );
  vault.users[idx] = {
    ...current,
    settings: updatedSettings,
  };
  writeRawVault(vault, customStorage);
  return toPublicAccount(vault.users[idx]);
}

export function bindTikTokInClientVault(
  rawUsername: string,
  customStorage?: Storage | null,
): { ok: true; account: UserAccountPublic } | { ok: false; error: string } {
  const check = sanitizeUsername(rawUsername);
  if (!check.ok) {
    return { ok: false, error: check.error };
  }
  const updated = updateSettingsInClientVault({ tiktokUsername: check.username }, customStorage);
  if (!updated) {
    return { ok: false, error: 'Sessão expirada. Faça login novamente.' };
  }
  return { ok: true, account: updated };
}

export function recordSessionMetricsInClientVault(
  record: LiveSessionMetricRecord,
  customStorage?: Storage | null,
): UserAccountPublic | null {
  const vault = readRawVault(customStorage);
  if (!vault.activeSession) return null;
  const idx = vault.users.findIndex((u) => u.id === vault.activeSession?.userId);
  if (idx < 0) return null;

  const current = vault.users[idx];
  const prevTowerVictories = current.metrics?.totalTowerVictories ?? 0;
  const nextMetrics = applySessionDeltaToMetrics(
    { ...createDefaultPerformanceMetrics(), ...current.metrics },
    record,
  );
  vault.users[idx] = {
    ...current,
    metrics: {
      ...nextMetrics,
      totalTowerVictories: prevTowerVictories,
    },
  };
  writeRawVault(vault, customStorage);
  return toPublicAccount(vault.users[idx]);
}

export function resetMetricsInClientVault(customStorage?: Storage | null): UserAccountPublic | null {
  const vault = readRawVault(customStorage);
  if (!vault.activeSession) return null;
  const idx = vault.users.findIndex((u) => u.id === vault.activeSession?.userId);
  if (idx < 0) return null;

  const current = vault.users[idx];
  const prevTowerVictories = current.metrics?.totalTowerVictories ?? 0;
  const prevWallet = sanitizeCreditWallet(current.metrics?.wallet);
  vault.users[idx] = {
    ...current,
    metrics: {
      ...createDefaultPerformanceMetrics(),
      totalTowerVictories: prevTowerVictories,
      wallet: prevWallet,
    },
  };
  writeRawVault(vault, customStorage);
  return toPublicAccount(vault.users[idx]);
}

export function recordTowerVictoryInClientVault(
  victories = 1,
  customStorage?: Storage | null,
): UserAccountPublic | null {
  const vault = readRawVault(customStorage);
  if (!vault.activeSession) return null;
  const idx = vault.users.findIndex((u) => u.id === vault.activeSession?.userId);
  if (idx < 0) return null;

  const current = vault.users[idx];
  const prev = current.metrics?.totalTowerVictories ?? 0;
  const nextTotal =
    victories > prev ? Math.floor(victories) : prev + Math.max(1, Math.floor(victories));
  vault.users[idx] = {
    ...current,
    metrics: {
      ...createDefaultPerformanceMetrics(),
      ...current.metrics,
      totalTowerVictories: nextTotal,
    },
  };
  writeRawVault(vault, customStorage);
  return toPublicAccount(vault.users[idx]);
}

export function updateProfileInClientVault(
  displayName: string,
  customStorage?: Storage | null,
): { ok: true; account: UserAccountPublic } | { ok: false; error: string } {
  const nameCheck = validateDisplayName(displayName);
  if (!nameCheck.ok) return nameCheck;
  const vault = readRawVault(customStorage);
  if (!vault.activeSession) {
    return { ok: false, error: 'Sessão expirada. Faça login novamente.' };
  }
  const idx = vault.users.findIndex((u) => u.id === vault.activeSession?.userId);
  if (idx < 0) {
    return { ok: false, error: 'Conta não encontrada.' };
  }
  vault.users[idx] = {
    ...vault.users[idx],
    displayName: nameCheck.displayName,
  };
  writeRawVault(vault, customStorage);
  return { ok: true, account: toPublicAccount(vault.users[idx]) };
}

export async function recoverPasswordInClientVault(
  input: {
    email: string;
    displayName: string;
    newPassword: string;
  },
  customStorage?: Storage | null,
): Promise<
  | { ok: true; token: string; account: UserAccountPublic }
  | { ok: false; statusCode: number; error: string }
> {
  const emailCheck = validateEmail(input.email);
  if (!emailCheck.ok) return { ok: false, statusCode: 400, error: emailCheck.error };
  const nameCheck = validateDisplayName(input.displayName);
  if (!nameCheck.ok) return { ok: false, statusCode: 400, error: nameCheck.error };
  const passCheck = validatePassword(input.newPassword);
  if (!passCheck.ok) return { ok: false, statusCode: 400, error: passCheck.error };

  const vault = readRawVault(customStorage);
  const idx = vault.users.findIndex(
    (u) =>
      normalizeEmail(u.email) === emailCheck.email &&
      u.displayName.trim().toLowerCase() === nameCheck.displayName.trim().toLowerCase(),
  );
  if (idx < 0) {
    return {
      ok: false,
      statusCode: 401,
      error: 'Não foi possível confirmar os dados da conta (verifique e-mail e nome do canal).',
    };
  }
  const salt = randomHex(16);
  const passwordHash = await hashPasswordClientSha256(passCheck.password, salt);
  const token = randomHex(32);
  vault.users[idx] = {
    ...vault.users[idx],
    passwordSalt: salt,
    passwordHash,
  };
  vault.activeSession = {
    token,
    userId: vault.users[idx].id,
    createdAt: Date.now(),
  };
  writeRawVault(vault, customStorage);
  return {
    ok: true,
    token,
    account: toPublicAccount(vault.users[idx]),
  };
}

export function deleteAccountFromClientVault(customStorage?: Storage | null): boolean {
  const vault = readRawVault(customStorage);
  if (!vault.activeSession) return false;
  const userId = vault.activeSession.userId;
  const beforeLen = vault.users.length;
  vault.users = vault.users.filter((u) => u.id !== userId);
  vault.activeSession = null;
  writeRawVault(vault, customStorage);
  return vault.users.length < beforeLen;
}
