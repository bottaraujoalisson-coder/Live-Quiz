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
  createDefaultPerformanceMetrics,
  formatBindingUnlockDatePtBr,
  formatUptimeClock,
  getAntiIdleCallout,
  getTikTokBindingStatus,
  sanitizeAccountSettings,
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

test('TikTok binding helpers enforce 30-day lock window and format unlock date', () => {
  assert.equal(TIKTOK_BINDING_LOCK_DAYS, 30);
  assert.equal(TIKTOK_BINDING_LOCK_MS, 30 * 24 * 60 * 60 * 1000);

  const t0 = 1_750_000_000_000;
  const binding = {
    username: 'canal_oficial',
    boundAt: t0,
    unlockAt: t0 + TIKTOK_BINDING_LOCK_MS,
  };

  const unboundStatus = getTikTokBindingStatus(null, t0);
  assert.equal(unboundStatus.isBound, false);
  assert.equal(unboundStatus.isLocked, false);
  assert.equal(unboundStatus.remainingDays, 0);

  const midLockStatus = getTikTokBindingStatus(binding, t0 + 10 * 24 * 60 * 60 * 1000);
  assert.equal(midLockStatus.isBound, true);
  assert.equal(midLockStatus.isLocked, true);
  assert.equal(midLockStatus.remainingDays, 20);
  assert.equal(canChangeBoundTikTokAccount(binding, '@CANAL_OFICIAL', t0 + 10 * 24 * 60 * 60 * 1000).ok, true);
  assert.equal(canChangeBoundTikTokAccount(binding, 'outro_canal', t0 + 10 * 24 * 60 * 60 * 1000).ok, false);

  const unlockedAt = t0 + TIKTOK_BINDING_LOCK_MS + 1000;
  const unlockedStatus = getTikTokBindingStatus(binding, unlockedAt);
  assert.equal(unlockedStatus.isBound, true);
  assert.equal(unlockedStatus.isLocked, false);
  assert.equal(unlockedStatus.remainingDays, 0);
  assert.equal(canChangeBoundTikTokAccount(binding, 'outro_canal', unlockedAt).ok, true);

  const formattedDate = formatBindingUnlockDatePtBr(binding.unlockAt);
  assert.ok(/\d{2}\/\d{2}\/\d{4}/.test(formattedDate));
});

