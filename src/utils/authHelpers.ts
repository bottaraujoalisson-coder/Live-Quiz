import type {
  LiveControlButtonsSettings,
  LiveSessionMetricRecord,
  TikTokAccountBinding,
  UserAccountSettings,
  UserPerformanceMetrics,
} from '../types/account.ts';
import type { LivePixUserSettings } from '../types/livepix.ts';
import {
  createDefaultLivePixSettings,
  sanitizeLivePixSettings,
} from './livepixHelpers.ts';
import {
  createDefaultGlobalGiftConfigs,
  sanitizeGlobalGiftConfigs,
} from './globalGiftConfig.ts';
import {
  createDefaultStudioGameLayout,
  sanitizeStudioGameLayoutSettings,
} from './gameLayoutHelpers.ts';
import { DEFAULT_TIKTOK_USERNAME } from './tiktokHelpers.ts';

export const TIKTOK_BINDING_LOCK_DAYS = 30;
export const TIKTOK_BINDING_LOCK_MS = TIKTOK_BINDING_LOCK_DAYS * 24 * 60 * 60 * 1000;

export interface TikTokBindingStatus {
  isBound: boolean;
  isLocked: boolean;
  username: string | null;
  boundAt: number | null;
  unlockAt: number | null;
  remainingMs: number;
  remainingDays: number;
}

export function formatBindingUnlockDatePtBr(timestampMs: number): string {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(timestampMs));
}

export const EXCLUSIVE_PROFILE_BINDING_CONFLICT_MESSAGE =
  'Este perfil já está vinculado a outra conta e não pode ser vinculado novamente.';

export function getTikTokBindingStatus(
  binding: TikTokAccountBinding | null | undefined,
  _now = Date.now(),
): TikTokBindingStatus {
  if (!binding || !binding.username) {
    return {
      isBound: false,
      isLocked: false,
      username: null,
      boundAt: null,
      unlockAt: null,
      remainingMs: 0,
      remainingDays: 0,
    };
  }
  return {
    isBound: true,
    isLocked: false,
    username: binding.username,
    boundAt: binding.boundAt,
    unlockAt: binding.unlockAt ?? null,
    remainingMs: 0,
    remainingDays: 0,
  };
}

export function canChangeBoundTikTokAccount(
  _binding: TikTokAccountBinding | null | undefined,
  _nextUsername: string,
  _now = Date.now(),
):
  | { ok: true }
  | { ok: false; remainingDays: number; unlockAt: number; error: string } {
  return { ok: true };
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateEmail(raw: string): { ok: true; email: string } | { ok: false; error: string } {
  const email = normalizeEmail(raw);
  if (!email) {
    return { ok: false, error: 'Informe seu e-mail.' };
  }
  if (email.length > 120 || !EMAIL_REGEX.test(email)) {
    return { ok: false, error: 'Informe um endereço de e-mail válido.' };
  }
  return { ok: true, email };
}

const COMMON_WEAK_PASSWORDS = new Set([
  '123456',
  '1234567',
  '12345678',
  '123456789',
  '1234567890',
  'password',
  'password123',
  'qwerty',
  'qwerty123',
  'senha123',
  'senha1234',
  'admin123',
  '111111',
  '11111111',
  '000000',
  '00000000',
  'abcdef',
  'abc12345',
  'iloveyou',
]);

export interface PasswordStrengthEvaluation {
  score: 0 | 1 | 2 | 3 | 4;
  label: 'Muito fraca' | 'Fraca' | 'Média' | 'Forte' | 'Muito forte';
  hasMinLength: boolean;
  hasLetters: boolean;
  hasLetter: boolean;
  hasNumbers: boolean;
  hasDigit: boolean;
  hasMixedCase: boolean;
  hasSymbol: boolean;
  isNotCommonWeak: boolean;
  isNotCommon: boolean;
  isValid: boolean;
}

export function evaluatePasswordStrength(raw: string, _emailHint?: string): PasswordStrengthEvaluation {
  const val = typeof raw === 'string' ? raw : '';
  const lower = val.trim().toLowerCase();
  const hasMinLength = val.length >= 8;
  const hasLetters = /[a-zA-Z]/.test(val);
  const hasNumbers = /\d/.test(val);
  const hasMixedCase = /[a-z]/.test(val) && /[A-Z]/.test(val);
  const hasSymbol = /[^a-zA-Z0-9\s]/.test(val);
  const isNotCommonWeak = val.length > 0 && !COMMON_WEAK_PASSWORDS.has(lower) && !/^(\S)\1{5,}$/.test(val);

  let points = 0;
  if (val.length >= 6) points += 1;
  if (hasMinLength && hasLetters && hasNumbers) points += 1;
  if (hasMixedCase || hasSymbol) points += 1;
  if (val.length >= 10 && (hasMixedCase && (hasNumbers || hasSymbol))) points += 1;
  if (!isNotCommonWeak) points = Math.min(points, 1);

  const score = Math.max(0, Math.min(4, points)) as 0 | 1 | 2 | 3 | 4;
  const labels: Record<0 | 1 | 2 | 3 | 4, PasswordStrengthEvaluation['label']> = {
    0: 'Muito fraca',
    1: 'Fraca',
    2: 'Média',
    3: 'Forte',
    4: 'Muito forte',
  };

  return {
    score,
    label: labels[score],
    hasMinLength,
    hasLetters,
    hasLetter: hasLetters,
    hasNumbers,
    hasDigit: hasNumbers,
    hasMixedCase,
    hasSymbol,
    isNotCommonWeak,
    isNotCommon: isNotCommonWeak,
    isValid: val.length >= 8 && val.length <= 128 && hasLetters && hasNumbers && isNotCommonWeak,
  };
}

export function validatePassword(raw: string): { ok: true; password: string } | { ok: false; error: string } {
  if (typeof raw !== 'string' || raw.length < 6) {
    return { ok: false, error: 'A senha deve ter pelo menos 6 caracteres.' };
  }
  if (raw.length > 128) {
    return { ok: false, error: 'A senha excede o limite máximo permitido.' };
  }
  return { ok: true, password: raw };
}

export function validateStrongPassword(
  raw: string,
  optionsOrEmail?: string | { email?: string; currentPassword?: string },
): { ok: true; password: string } | { ok: false; error: string } {
  const options =
    typeof optionsOrEmail === 'string' ? { email: optionsOrEmail } : optionsOrEmail;
  if (typeof raw !== 'string' || raw.length < 8) {
    return {
      ok: false,
      error: 'A senha deve ter pelo menos 8 caracteres, incluindo letras e números.',
    };
  }
  if (raw.length > 128) {
    return { ok: false, error: 'A senha excede o limite máximo permitido (128 caracteres).' };
  }
  const evalResult = evaluatePasswordStrength(raw, options?.email);
  if (!evalResult.isNotCommonWeak) {
    return {
      ok: false,
      error: 'Esta senha é muito comum ou repetitiva. Escolha uma combinação mais segura.',
    };
  }
  if (!evalResult.hasLetters || !evalResult.hasNumbers) {
    return {
      ok: false,
      error: 'A senha deve conter pelo menos uma letra e um número para sua segurança.',
    };
  }
  if (options?.email) {
    const emailLocal = normalizeEmail(options.email).split('@')[0] || '';
    if (emailLocal.length >= 4 && raw.trim().toLowerCase() === emailLocal) {
      return {
        ok: false,
        error: 'A senha não pode ser igual ao seu endereço de e-mail.',
      };
    }
  }
  if (options?.currentPassword && raw === options.currentPassword) {
    return {
      ok: false,
      error: 'A nova senha deve ser diferente da senha atual.',
    };
  }
  return { ok: true, password: raw };
}

export function validatePasswordChangeInput(input: {
  currentPassword: string;
  newPassword: string;
  confirmPassword?: string;
  email?: string;
  emailHint?: string;
}):
  | { ok: true; data: { currentPassword: string; newPassword: string } }
  | { ok: false; error: string } {
  if (typeof input.currentPassword !== 'string' || input.currentPassword.length < 6) {
    return { ok: false, error: 'Informe sua senha atual corretamente.' };
  }
  if (
    typeof input.confirmPassword === 'string' &&
    input.newPassword !== input.confirmPassword
  ) {
    return { ok: false, error: 'A confirmação da nova senha não confere.' };
  }
  const strongCheck = validateStrongPassword(input.newPassword, {
    email: input.email ?? input.emailHint,
    currentPassword: input.currentPassword,
  });
  if (!strongCheck.ok) return strongCheck;
  return {
    ok: true,
    data: {
      currentPassword: input.currentPassword,
      newPassword: strongCheck.password,
    },
  };
}

export function validateDisplayName(
  raw: string,
): { ok: true; displayName: string } | { ok: false; error: string } {
  const clean = raw.trim().replace(/\s+/g, ' ');
  if (clean.length < 2) {
    return { ok: false, error: 'Informe seu nome ou nome do canal (mínimo 2 caracteres).' };
  }
  if (clean.length > 60) {
    return { ok: false, error: 'O nome deve ter no máximo 60 caracteres.' };
  }
  return { ok: true, displayName: clean };
}

export function validateRegistrationInput(input: {
  displayName: string;
  email: string;
  password: string;
}):
  | { ok: true; data: { displayName: string; email: string; password: string } }
  | { ok: false; error: string } {
  const nameCheck = validateDisplayName(input.displayName);
  if (!nameCheck.ok) return nameCheck;
  const emailCheck = validateEmail(input.email);
  if (!emailCheck.ok) return emailCheck;
  const passCheck = validateStrongPassword(input.password, { email: emailCheck.email });
  if (!passCheck.ok) return passCheck;
  return {
    ok: true,
    data: {
      displayName: nameCheck.displayName,
      email: emailCheck.email,
      password: passCheck.password,
    },
  };
}

export function validateLoginInput(input: {
  email: string;
  password: string;
}): { ok: true; data: { email: string; password: string } } | { ok: false; error: string } {
  const emailCheck = validateEmail(input.email);
  if (!emailCheck.ok) return emailCheck;
  const passCheck = validatePassword(input.password);
  if (!passCheck.ok) return passCheck;
  return {
    ok: true,
    data: {
      email: emailCheck.email,
      password: passCheck.password,
    },
  };
}

export function createDefaultLiveControlButtonsSettings(): LiveControlButtonsSettings {
  return {
    pauseResume: {
      enabled: false,
      label: 'Pausar',
      resumeLabel: 'Retomar',
    },
    skipAlert: {
      enabled: false,
      label: 'Pular Alerta',
    },
  };
}

function sanitizeControlLabel(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  // eslint-disable-next-line no-control-regex
  const clean = raw.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 28);
  return clean || fallback;
}

export function sanitizeLiveControlButtonsSettings(
  current: LiveControlButtonsSettings | undefined,
  patch?: unknown,
): LiveControlButtonsSettings {
  const defaults = createDefaultLiveControlButtonsSettings();
  const base: LiveControlButtonsSettings = {
    pauseResume: {
      enabled:
        typeof current?.pauseResume?.enabled === 'boolean'
          ? current.pauseResume.enabled
          : defaults.pauseResume.enabled,
      label: sanitizeControlLabel(current?.pauseResume?.label, defaults.pauseResume.label),
      resumeLabel: sanitizeControlLabel(
        current?.pauseResume?.resumeLabel,
        defaults.pauseResume.resumeLabel,
      ),
    },
    skipAlert: {
      enabled:
        typeof current?.skipAlert?.enabled === 'boolean'
          ? current.skipAlert.enabled
          : defaults.skipAlert.enabled,
      label: sanitizeControlLabel(current?.skipAlert?.label, defaults.skipAlert.label),
    },
  };

  if (!patch || typeof patch !== 'object') {
    return base;
  }

  const p = patch as Record<string, unknown>;
  if (p.pauseResume && typeof p.pauseResume === 'object') {
    const item = p.pauseResume as Record<string, unknown>;
    if (typeof item.enabled === 'boolean') base.pauseResume.enabled = item.enabled;
    if (item.label !== undefined) {
      base.pauseResume.label = sanitizeControlLabel(item.label, defaults.pauseResume.label);
    }
    if (item.resumeLabel !== undefined) {
      base.pauseResume.resumeLabel = sanitizeControlLabel(
        item.resumeLabel,
        defaults.pauseResume.resumeLabel,
      );
    }
  }
  if (p.skipAlert && typeof p.skipAlert === 'object') {
    const item = p.skipAlert as Record<string, unknown>;
    if (typeof item.enabled === 'boolean') base.skipAlert.enabled = item.enabled;
    if (item.label !== undefined) {
      base.skipAlert.label = sanitizeControlLabel(item.label, defaults.skipAlert.label);
    }
  }

  return base;
}

export function createDefaultAccountSettings(): UserAccountSettings {
  return {
    tiktokUsername: '',
    broadcastTitle: 'Quiz Heróis × Vilão',
    broadcastTheme: 'dark',
    broadcastPosition: 'top',
    voiceEnabled: true,
    voiceName: 'antonio_normal',
    antiIdleEnabled: true,
    antiIdleSoundEnabled: true,
    defaultGameTab: 'ranking',
    broadcastFormat: '9:16',
    previewFormatMode: 'device',
    studioSceneGame: 'spiral',
    studioShowGuides: true,
    cameraEnabledByDefault: false,
    cameraSplitPreset: 'standard',
    cameraPosition: 'top',
    cameraPipSizePct: 30,
    cameraHeightPct: null,
    cameraSplitHeightPct: null,
    cameraPosXPct: null,
    cameraPosYPct: null,
    cameraMirrored: true,
    cameraFacingMode: 'user',
    autoReconnect: true,
    processInitialData: true,
    livepix: createDefaultLivePixSettings(),
    liveControlButtons: createDefaultLiveControlButtonsSettings(),
    selectedGiftIds: [],
    towerAutoPlay: false,
    towerHeroWins: 0,
    towerVillainWins: 0,
    towerGiftRules: [],
    globalGiftConfigs: createDefaultGlobalGiftConfigs(),
    studioGameLayout: createDefaultStudioGameLayout(),
  };
}

export function createDefaultPerformanceMetrics(): UserPerformanceMetrics {
  return {
    totalSessions: 0,
    totalLiveMinutes: 0,
    totalRoundsPlayed: 0,
    totalHeroesWins: 0,
    totalVillainWins: 0,
    totalGiftsReceived: 0,
    totalDiamondsEarned: 0,
    totalLikesReceived: 0,
    totalNewFollowers: 0,
    peakViewers: 0,
    lastLiveAt: null,
    totalTowerVictories: 0,
    sessionHistory: [],
  };
}

export function sanitizeAccountSettings(
  current: UserAccountSettings,
  patch: Partial<Record<keyof UserAccountSettings, unknown>>,
): UserAccountSettings {
  const next = { ...current };

  if (typeof patch.tiktokUsername === 'string') {
    const cleaned = patch.tiktokUsername.trim().replace(/^@+/, '').slice(0, 40);
    if (cleaned && /^[a-zA-Z0-9._]+$/.test(cleaned)) {
      next.tiktokUsername = cleaned;
    }
  }
  if (typeof patch.broadcastTitle === 'string') {
    const cleaned = patch.broadcastTitle.trim().slice(0, 40);
    next.broadcastTitle = cleaned || 'Quiz Heróis × Vilão';
  }
  if (
    patch.broadcastTheme === 'dark' ||
    patch.broadcastTheme === 'light' ||
    patch.broadcastTheme === 'chroma'
  ) {
    next.broadcastTheme = patch.broadcastTheme;
  }
  if (
    patch.broadcastPosition === 'top' ||
    patch.broadcastPosition === 'center' ||
    patch.broadcastPosition === 'bottom'
  ) {
    next.broadcastPosition = patch.broadcastPosition;
  }
  if (patch.broadcastFormat === '9:16' || patch.broadcastFormat === '16:9') {
    next.broadcastFormat = patch.broadcastFormat;
  }
  if (
    patch.previewFormatMode === 'device' ||
    patch.previewFormatMode === '9:16' ||
    patch.previewFormatMode === '16:9'
  ) {
    next.previewFormatMode = patch.previewFormatMode;
  }
  if (
    patch.studioSceneGame === 'battle-tiktok' ||
    patch.studioSceneGame === 'spiral' ||
    patch.studioSceneGame === 'community' ||
    patch.studioSceneGame === 'farm-fury' ||
    patch.studioSceneGame === 'quiz' ||
    patch.studioSceneGame === 'ranking-arena'
  ) {
    next.studioSceneGame = patch.studioSceneGame;
  }
  if (typeof patch.studioShowGuides === 'boolean') {
    next.studioShowGuides = patch.studioShowGuides;
  }
  if (typeof patch.voiceEnabled === 'boolean') {
    next.voiceEnabled = patch.voiceEnabled;
  }
  if (
    patch.voiceName === 'antonio_normal' ||
    patch.voiceName === 'antonio_grave' ||
    patch.voiceName === 'antonio_animado'
  ) {
    next.voiceName = patch.voiceName;
  }
  if (typeof patch.antiIdleEnabled === 'boolean') {
    next.antiIdleEnabled = patch.antiIdleEnabled;
  }
  if (typeof patch.antiIdleSoundEnabled === 'boolean') {
    next.antiIdleSoundEnabled = patch.antiIdleSoundEnabled;
  }
  if (patch.defaultGameTab === 'ranking' || patch.defaultGameTab === 'tower') {
    next.defaultGameTab = patch.defaultGameTab;
  }
  if (typeof patch.cameraEnabledByDefault === 'boolean') {
    next.cameraEnabledByDefault = patch.cameraEnabledByDefault;
  }
  if (
    patch.cameraSplitPreset === 'compact' ||
    patch.cameraSplitPreset === 'standard' ||
    patch.cameraSplitPreset === 'balanced'
  ) {
    next.cameraSplitPreset = patch.cameraSplitPreset;
  }
  if (
    patch.cameraPosition === 'top' ||
    patch.cameraPosition === 'bottom' ||
    patch.cameraPosition === 'pip-top-left' ||
    patch.cameraPosition === 'pip-top-right' ||
    patch.cameraPosition === 'pip-bottom-left' ||
    patch.cameraPosition === 'pip-bottom-right'
  ) {
    next.cameraPosition = patch.cameraPosition;
  }
  if (typeof patch.cameraPipSizePct === 'number' && Number.isFinite(patch.cameraPipSizePct)) {
    next.cameraPipSizePct = Math.max(
      15,
      Math.min(100, Math.round(patch.cameraPipSizePct * 10) / 10),
    );
  }
  if (patch.cameraHeightPct === null) {
    next.cameraHeightPct = null;
  } else if (typeof patch.cameraHeightPct === 'number' && Number.isFinite(patch.cameraHeightPct)) {
    next.cameraHeightPct = Math.max(
      12,
      Math.min(85, Math.round(patch.cameraHeightPct * 10) / 10),
    );
  }
  if (patch.cameraSplitHeightPct === null) {
    next.cameraSplitHeightPct = null;
  } else if (
    typeof patch.cameraSplitHeightPct === 'number' &&
    Number.isFinite(patch.cameraSplitHeightPct)
  ) {
    next.cameraSplitHeightPct = Math.max(18, Math.min(75, Math.round(patch.cameraSplitHeightPct)));
  }
  if (patch.cameraPosXPct === null) {
    next.cameraPosXPct = null;
  } else if (typeof patch.cameraPosXPct === 'number' && Number.isFinite(patch.cameraPosXPct)) {
    next.cameraPosXPct = Math.max(0, Math.min(100, Math.round(patch.cameraPosXPct * 10) / 10));
  }
  if (patch.cameraPosYPct === null) {
    next.cameraPosYPct = null;
  } else if (typeof patch.cameraPosYPct === 'number' && Number.isFinite(patch.cameraPosYPct)) {
    next.cameraPosYPct = Math.max(0, Math.min(100, Math.round(patch.cameraPosYPct * 10) / 10));
  }
  if (typeof patch.cameraMirrored === 'boolean') {
    next.cameraMirrored = patch.cameraMirrored;
  }
  if (patch.cameraFacingMode === 'user' || patch.cameraFacingMode === 'environment') {
    next.cameraFacingMode = patch.cameraFacingMode;
  }
  if (typeof patch.autoReconnect === 'boolean') {
    next.autoReconnect = patch.autoReconnect;
  }
  if (typeof patch.processInitialData === 'boolean') {
    next.processInitialData = patch.processInitialData;
  }
  if (patch.livepix && typeof patch.livepix === 'object') {
    next.livepix = sanitizeLivePixSettings(
      current.livepix,
      patch.livepix as Partial<Record<keyof LivePixUserSettings, unknown>>,
    );
  } else {
    next.livepix = sanitizeLivePixSettings(current.livepix, undefined);
  }
  next.liveControlButtons = sanitizeLiveControlButtonsSettings(
    current.liveControlButtons,
    patch.liveControlButtons,
  );
  if (Array.isArray(patch.selectedGiftIds)) {
    next.selectedGiftIds = patch.selectedGiftIds
      .filter((id): id is number => typeof id === 'number' && Number.isFinite(id))
      .map((id) => Math.trunc(id))
      .slice(0, 30);
  }
  if (typeof patch.towerAutoPlay === 'boolean') {
    next.towerAutoPlay = patch.towerAutoPlay;
  }
  next.towerHeroWins = 0;
  next.towerVillainWins = 0;
  if (Array.isArray(patch.towerGiftRules)) {
    next.towerGiftRules = patch.towerGiftRules
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .slice(0, 20)
      .map((item) => ({
        id: String(item.id || '').slice(0, 60),
        stepDelta:
          typeof item.stepDelta === 'number' && Number.isFinite(item.stepDelta)
            ? Math.max(1, Math.min(2000, Math.round(item.stepDelta)))
            : 1,
        giftNameMatcher: String(item.giftNameMatcher || '').trim().slice(0, 80),
        selectedGiftId:
          typeof item.selectedGiftId === 'number' && Number.isFinite(item.selectedGiftId)
            ? Math.trunc(item.selectedGiftId)
            : null,
        selectedGiftName:
          typeof item.selectedGiftName === 'string' && item.selectedGiftName.trim()
            ? item.selectedGiftName.trim().slice(0, 80)
            : null,
        selectedGiftImageUrl:
          typeof item.selectedGiftImageUrl === 'string' &&
          item.selectedGiftImageUrl.startsWith('https://')
            ? item.selectedGiftImageUrl.slice(0, 500)
            : null,
        secondaryGiftId:
          typeof item.secondaryGiftId === 'number' && Number.isFinite(item.secondaryGiftId)
            ? Math.trunc(item.secondaryGiftId)
            : null,
        secondaryGiftName:
          typeof item.secondaryGiftName === 'string' && item.secondaryGiftName.trim()
            ? item.secondaryGiftName.trim().slice(0, 80)
            : null,
        secondaryGiftImageUrl:
          typeof item.secondaryGiftImageUrl === 'string' &&
          item.secondaryGiftImageUrl.startsWith('https://')
            ? item.secondaryGiftImageUrl.slice(0, 500)
            : null,
        minDiamonds:
          typeof item.minDiamonds === 'number' && Number.isFinite(item.minDiamonds)
            ? Math.max(1, Math.round(item.minDiamonds))
            : 1,
        requiredQuantity:
          typeof item.requiredQuantity === 'number' && Number.isFinite(item.requiredQuantity)
            ? Math.max(1, Math.min(999, Math.round(item.requiredQuantity)))
            : 1,
      }))
      .filter((item) => item.id.length > 0);
  }
  if (Array.isArray(patch.globalGiftConfigs)) {
    next.globalGiftConfigs = sanitizeGlobalGiftConfigs(patch.globalGiftConfigs);
  } else if (!Array.isArray(next.globalGiftConfigs) || next.globalGiftConfigs.length === 0) {
    next.globalGiftConfigs = createDefaultGlobalGiftConfigs();
  }
  next.studioGameLayout = sanitizeStudioGameLayoutSettings(
    current.studioGameLayout,
    patch.studioGameLayout,
  );

  return next;
}

export function applySessionDeltaToMetrics(
  current: UserPerformanceMetrics,
  record: LiveSessionMetricRecord,
): UserPerformanceMetrics {
  const safeDuration = Math.max(0, Math.round(record.durationMinutes));
  const safePeak = Math.max(0, Math.round(record.peakViewers));
  const safeRounds = Math.max(0, Math.round(record.roundsPlayed));
  const safeHeroes = Math.max(0, Math.round(record.heroesWins));
  const safeVillain = Math.max(0, Math.round(record.villainWins));
  const safeGifts = Math.max(0, Math.round(record.giftsReceived));
  const safeDiamonds = Math.max(0, Math.round(record.diamondsEarned));
  const safeLikes = Math.max(0, Math.round(record.likesReceived));
  const safeFollowers = Math.max(0, Math.round(record.newFollowers));

  const cleanRecord: LiveSessionMetricRecord = {
    id: record.id,
    tiktokUsername: record.tiktokUsername,
    startedAt: record.startedAt,
    endedAt: record.endedAt,
    durationMinutes: safeDuration,
    peakViewers: safePeak,
    roundsPlayed: safeRounds,
    heroesWins: safeHeroes,
    villainWins: safeVillain,
    giftsReceived: safeGifts,
    diamondsEarned: safeDiamonds,
    likesReceived: safeLikes,
    newFollowers: safeFollowers,
  };

  const existingIndex = current.sessionHistory.findIndex((s) => s.id === cleanRecord.id);
  const nextHistory =
    existingIndex >= 0
      ? current.sessionHistory.map((item, idx) => (idx === existingIndex ? cleanRecord : item))
      : [cleanRecord, ...current.sessionHistory].slice(0, 30);

  // Recompute aggregate totals cleanly when updating an existing active session or adding a new one
  if (existingIndex >= 0) {
    const prev = current.sessionHistory[existingIndex];
    return {
      ...current,
      totalSessions: Math.max(current.totalSessions, nextHistory.length),
      totalLiveMinutes: Math.max(0, current.totalLiveMinutes - prev.durationMinutes + safeDuration),
      totalRoundsPlayed: Math.max(0, current.totalRoundsPlayed - prev.roundsPlayed + safeRounds),
      totalHeroesWins: Math.max(0, current.totalHeroesWins - prev.heroesWins + safeHeroes),
      totalVillainWins: Math.max(0, current.totalVillainWins - prev.villainWins + safeVillain),
      totalGiftsReceived: Math.max(0, current.totalGiftsReceived - prev.giftsReceived + safeGifts),
      totalDiamondsEarned: Math.max(
        0,
        current.totalDiamondsEarned - prev.diamondsEarned + safeDiamonds,
      ),
      totalLikesReceived: Math.max(0, current.totalLikesReceived - prev.likesReceived + safeLikes),
      totalNewFollowers: Math.max(0, current.totalNewFollowers - prev.newFollowers + safeFollowers),
      peakViewers: Math.max(current.peakViewers, safePeak),
      lastLiveAt: Math.max(current.lastLiveAt ?? 0, cleanRecord.endedAt),
      sessionHistory: nextHistory,
    };
  }

  return {
    ...current,
    totalSessions: current.totalSessions + 1,
    totalLiveMinutes: current.totalLiveMinutes + safeDuration,
    totalRoundsPlayed: current.totalRoundsPlayed + safeRounds,
    totalHeroesWins: current.totalHeroesWins + safeHeroes,
    totalVillainWins: current.totalVillainWins + safeVillain,
    totalGiftsReceived: current.totalGiftsReceived + safeGifts,
    totalDiamondsEarned: current.totalDiamondsEarned + safeDiamonds,
    totalLikesReceived: current.totalLikesReceived + safeLikes,
    totalNewFollowers: current.totalNewFollowers + safeFollowers,
    peakViewers: Math.max(current.peakViewers, safePeak),
    lastLiveAt: Math.max(current.lastLiveAt ?? 0, cleanRecord.endedAt),
    sessionHistory: nextHistory,
  };
}

export function computeAccountPerformanceSummary(metrics: UserPerformanceMetrics): {
  heroesWinRatePct: number;
  villainWinRatePct: number;
  avgGiftsPerSession: number;
  avgRoundsPerSession: number;
  totalHoursLabel: string;
} {
  const totalDecided = metrics.totalHeroesWins + metrics.totalVillainWins;
  const heroesWinRatePct =
    totalDecided > 0 ? Math.round((metrics.totalHeroesWins / totalDecided) * 100) : 0;
  const villainWinRatePct = totalDecided > 0 ? 100 - heroesWinRatePct : 0;
  const avgGiftsPerSession =
    metrics.totalSessions > 0 ? Math.round(metrics.totalGiftsReceived / metrics.totalSessions) : 0;
  const avgRoundsPerSession =
    metrics.totalSessions > 0 ? Math.round(metrics.totalRoundsPlayed / metrics.totalSessions) : 0;

  const hours = Math.floor(metrics.totalLiveMinutes / 60);
  const mins = metrics.totalLiveMinutes % 60;
  const totalHoursLabel = hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;

  return {
    heroesWinRatePct,
    villainWinRatePct,
    avgGiftsPerSession,
    avgRoundsPerSession,
    totalHoursLabel,
  };
}

/**
 * Rotating anti-idle broadcast callouts displayed with continuous live motion
 * when waiting for participants so TikTok never detects a static or idle stream.
 */
export interface AntiIdleCallout {
  title: string;
  subtitle: string;
  cta: string;
}

export const ANTI_IDLE_CALLOUTS: readonly AntiIdleCallout[] = [
  {
    title: 'Arena ao vivo aquecendo',
    subtitle: 'Assim que o primeiro participante entrar, a rodada de 20s começa na hora.',
    cta: 'Participe pelo chat! Envie A, B ou C · vale o 1º voto',
  },
  {
    title: '500 perguntas prontas no banco',
    subtitle: '10 categorias sorteadas com alternativas embaralhadas a cada rodada.',
    cta: 'Entre na live e desafie o Vilão no placar',
  },
  {
    title: 'Top 3 da Live em disputa',
    subtitle: 'Acertadores, Presenteadores e Curtidores ganham destaque e narração ao vivo.',
    cta: 'Curta a tela e garanta sua vaga no pódio',
  },
  {
    title: 'Heróis do Chat contra o Vilão',
    subtitle: 'Cada bateria vencida soma no placar principal da transmissão.',
    cta: 'Chame os amigos e inaugure a primeira bateria',
  },
];

export function getAntiIdleCallout(stepIndex: number): AntiIdleCallout {
  const safe = Math.abs(stepIndex) % ANTI_IDLE_CALLOUTS.length;
  return ANTI_IDLE_CALLOUTS[safe];
}

const ANTI_IDLE_SPEECH_LINES = [
  'Alô galera que está chegando na live! O Quiz Heróis contra o Vilão está ao vivo e pronto para começar. Entre agora para liberar a primeira pergunta de vinte segundos!',
  'Atenção pessoal! São quinhentas perguntas em dez categorias esperando por vocês. Basta mandar A, B ou C no chat para votar e enfrentar o Vilão!',
  'O estúdio está ligado e os pódios do Top três estão abertos! Chegue na live, mande curtidas e prepare seu primeiro voto no chat para derrotar o Vilão!',
];

export function buildAntiIdleInvitationSpeech(stepIndex: number): string {
  const safe = Math.abs(stepIndex) % ANTI_IDLE_SPEECH_LINES.length;
  return ANTI_IDLE_SPEECH_LINES[safe];
}

export function formatUptimeClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
