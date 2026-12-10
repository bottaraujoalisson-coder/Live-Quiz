import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ANTI_IDLE_CALLOUTS,
  TIKTOK_BINDING_LOCK_DAYS,
  TIKTOK_BINDING_LOCK_MS,
  applySessionDeltaToMetrics,
  buildAntiIdleInvitationSpeech,
  canChangeBoundTikTokAccount,
  computeAccountPerformanceSummary,
  createDefaultAccountSettings,
  createDefaultLiveControlButtonsSettings,
  createDefaultPerformanceMetrics,
  formatBindingUnlockDatePtBr,
  formatUptimeClock,
  getAntiIdleCallout,
  getTikTokBindingStatus,
  sanitizeAccountSettings,
  sanitizeLiveControlButtonsSettings,
  validateLoginInput,
  validateRegistrationInput,
} from './authHelpers.ts';

test('validateRegistrationInput validates name, email, and password cleanly', () => {
  const ok = validateRegistrationInput({
    displayName: '  Canal   Quiz BR  ',
    email: '  Streamer@Exemplo.COM ',
    password: 'segredo123',
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.data.displayName, 'Canal Quiz BR');
    assert.equal(ok.data.email, 'streamer@exemplo.com');
  }

  const badEmail = validateRegistrationInput({
    displayName: 'Streamer',
    email: 'invalido',
    password: 'segredo123',
  });
  assert.equal(badEmail.ok, false);

  const shortPass = validateLoginInput({
    email: 'ok@exemplo.com',
    password: '123',
  });
  assert.equal(shortPass.ok, false);
});

test('sanitizeAccountSettings filters invalid fields and preserves valid preferences', () => {
  const base = createDefaultAccountSettings();
  const updated = sanitizeAccountSettings(base, {
    tiktokUsername: '@meu_canal.live',
    broadcastTitle: 'Desafio da Noite',
    broadcastTheme: 'chroma',
    broadcastPosition: 'center',
    voiceEnabled: false,
    voiceName: 'antonio_grave',
    antiIdleEnabled: true,
    antiIdleSoundEnabled: false,
  });

  assert.equal(updated.tiktokUsername, 'meu_canal.live');
  assert.equal(updated.broadcastTitle, 'Desafio da Noite');
  assert.equal(updated.broadcastTheme, 'chroma');
  assert.equal(updated.broadcastPosition, 'center');
  assert.equal(updated.voiceEnabled, false);
  assert.equal(updated.voiceName, 'antonio_grave');
  assert.equal(updated.antiIdleSoundEnabled, false);

  // Invalid username with spaces/symbols is rejected without corrupting prior valid setting
  const rejected = sanitizeAccountSettings(updated, {
    tiktokUsername: 'bad user!@#',
    broadcastTheme: 'invalid' as unknown as 'dark',
  });
  assert.equal(rejected.tiktokUsername, 'meu_canal.live');
  assert.equal(rejected.broadcastTheme, 'chroma');
});

test('applySessionDeltaToMetrics aggregates new sessions and updates active sessions without double-counting', () => {
  let metrics = createDefaultPerformanceMetrics();

  metrics = applySessionDeltaToMetrics(metrics, {
    id: 'session-1',
    tiktokUsername: 'canal_a',
    startedAt: 1_700_000_000_000,
    endedAt: 1_700_001_800_000,
    durationMinutes: 30,
    peakViewers: 45,
    roundsPlayed: 10,
    heroesWins: 7,
    villainWins: 3,
    giftsReceived: 25,
    diamondsEarned: 120,
    likesReceived: 1500,
    newFollowers: 14,
  });

  assert.equal(metrics.totalSessions, 1);
  assert.equal(metrics.totalDiamondsEarned, 120);
  assert.equal(metrics.peakViewers, 45);

  // Upsert same sessionId with higher live numbers — must replace delta cleanly
  metrics = applySessionDeltaToMetrics(metrics, {
    id: 'session-1',
    tiktokUsername: 'canal_a',
    startedAt: 1_700_000_000_000,
    endedAt: 1_700_003_600_000,
    durationMinutes: 60,
    peakViewers: 82,
    roundsPlayed: 20,
    heroesWins: 14,
    villainWins: 6,
    giftsReceived: 50,
    diamondsEarned: 310,
    likesReceived: 4000,
    newFollowers: 33,
  });

  assert.equal(metrics.totalSessions, 1);
  assert.equal(metrics.totalLiveMinutes, 60);
  assert.equal(metrics.totalDiamondsEarned, 310);
  assert.equal(metrics.peakViewers, 82);

  // Add second session
  metrics = applySessionDeltaToMetrics(metrics, {
    id: 'session-2',
    tiktokUsername: 'canal_a',
    startedAt: 1_700_010_000_000,
    endedAt: 1_700_011_800_000,
    durationMinutes: 30,
    peakViewers: 40,
    roundsPlayed: 10,
    heroesWins: 6,
    villainWins: 4,
    giftsReceived: 10,
    diamondsEarned: 90,
    likesReceived: 800,
    newFollowers: 7,
  });

  assert.equal(metrics.totalSessions, 2);
  assert.equal(metrics.totalLiveMinutes, 90);
  assert.equal(metrics.totalDiamondsEarned, 400);
  assert.equal(metrics.peakViewers, 82);

  const summary = computeAccountPerformanceSummary(metrics);
  assert.equal(summary.heroesWinRatePct, 67);
  assert.equal(summary.villainWinRatePct, 33);
  assert.equal(summary.avgGiftsPerSession, 30);
  assert.equal(summary.totalHoursLabel, '1h 30m');
});

test('Anti-idle callouts, voice invitations, and uptime clock format deterministically', () => {
  assert.ok(ANTI_IDLE_CALLOUTS.length >= 4);
  assert.deepEqual(getAntiIdleCallout(0), getAntiIdleCallout(ANTI_IDLE_CALLOUTS.length));
  assert.ok(buildAntiIdleInvitationSpeech(0).length > 20);
  assert.equal(formatUptimeClock(0), '00:00:00');
  assert.equal(formatUptimeClock(3665), '01:01:05');
});

test('TikTok binding helpers allow free TikTok account switching with zero fixed lock', () => {
  const t0 = 1_750_000_000_000;
  const legacyBinding = {
    username: 'canal_oficial',
    boundAt: t0,
    unlockAt: t0 + TIKTOK_BINDING_LOCK_MS,
  };

  const unboundStatus = getTikTokBindingStatus(null, t0);
  assert.equal(unboundStatus.isBound, false);
  assert.equal(unboundStatus.isLocked, false);
  assert.equal(unboundStatus.remainingDays, 0);

  const status = getTikTokBindingStatus(legacyBinding, t0 + 10 * 24 * 60 * 60 * 1000);
  assert.equal(status.isLocked, false);
  assert.equal(status.remainingDays, 0);
  assert.equal(canChangeBoundTikTokAccount(legacyBinding, '@CANAL_OFICIAL', t0 + 10 * 24 * 60 * 60 * 1000).ok, true);
  assert.equal(canChangeBoundTikTokAccount(legacyBinding, 'outro_canal', t0 + 10 * 24 * 60 * 60 * 1000).ok, true);

  const formattedDate = formatBindingUnlockDatePtBr(legacyBinding.unlockAt);
  assert.ok(/\d{2}\/\d{2}\/\d{4}/.test(formattedDate));
});

test('liveControlButtons default disabled and sanitize custom enabled states and labels safely', () => {
  const defaults = createDefaultLiveControlButtonsSettings();
  assert.equal(defaults.pauseResume.enabled, false);
  assert.equal(defaults.skipAlert.enabled, false);

  const sanitized = sanitizeLiveControlButtonsSettings(undefined, {
    pauseResume: { enabled: true, label: 'Pausar Live', resumeLabel: 'Voltar Live' },
    skipAlert: { enabled: true, label: 'Próximo Alerta' },
  });
  assert.equal(sanitized.pauseResume.enabled, true);
  assert.equal(sanitized.pauseResume.label, 'Pausar Live');
  assert.equal(sanitized.pauseResume.resumeLabel, 'Voltar Live');
  assert.equal(sanitized.skipAlert.enabled, true);
  assert.equal(sanitized.skipAlert.label, 'Próximo Alerta');

  const merged = sanitizeAccountSettings(createDefaultAccountSettings(), {
    liveControlButtons: sanitized,
  });
  assert.deepEqual(merged.liveControlButtons, sanitized);
});

test('evaluatePasswordStrength and validatePasswordChangeInput reject weak, common, or identical passwords', async () => {
  const {
    evaluatePasswordStrength,
    validateStrongPassword,
    validatePasswordChangeInput,
  } = await import('./authHelpers.ts');

  const weak = validateStrongPassword('12345678');
  assert.equal(weak.ok, false);

  const onlyLetters = validateStrongPassword('abcdefghijk');
  assert.equal(onlyLetters.ok, false);

  const strong = validateStrongPassword('LevelUp#2026', 'streamer@exemplo.com');
  assert.equal(strong.ok, true);
  assert.ok(evaluatePasswordStrength('LevelUp#2026').score >= 3);

  const samePass = validatePasswordChangeInput({
    currentPassword: 'LevelUp#2026',
    newPassword: 'LevelUp#2026',
  });
  assert.equal(samePass.ok, false);

  const validChange = validatePasswordChangeInput({
    currentPassword: 'OldPassword#1',
    newPassword: 'NewPassword#2026',
    emailHint: 'user@live.com',
  });
  assert.equal(validChange.ok, true);
});


