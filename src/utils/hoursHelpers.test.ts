import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FREE_SIGNUP_HOURS,
  FREE_SIGNUP_SECONDS,
  adjustTimeWalletAdmin,
  createEmptyTimeWallet,
  createInitialFreeTrialTimeWallet,
  endServerLiveSession,
  formatHoursCompact,
  formatSecondsHMS,
  grantFreeSignupHoursOnce,
  heartbeatServerLiveSession,
  pauseServerLiveSession,
  resumeServerLiveSession,
  sanitizeTimeWallet,
  startServerLiveSession,
} from './hoursHelpers.ts';
import { validatePartnershipSubmission } from './partnershipHelpers.ts';

test('new signup grants strictly 6 hours (21600 seconds) exactly once and records audit', () => {
  const t0 = 1_750_000_000_000;
  const wallet = createInitialFreeTrialTimeWallet(t0);
  assert.equal(FREE_SIGNUP_HOURS, 6);
  assert.equal(FREE_SIGNUP_SECONDS, 21_600);
  assert.equal(wallet.availableSeconds, 21_600);
  assert.equal(wallet.totalGrantedSeconds, 21_600);
  assert.equal(wallet.totalUsedSeconds, 0);
  assert.equal(wallet.freeTrialGrantedAt, t0);
  assert.equal(wallet.auditLogs[0]?.action, 'signup_free_grant');

  // Calling grantFreeSignupHoursOnce a second time must be a strict no-op
  const repeat = grantFreeSignupHoursOnce(wallet, t0 + 60_000);
  assert.equal(repeat.granted, false);
  assert.equal(repeat.wallet.availableSeconds, 21_600);
  assert.equal(repeat.wallet.auditLogs.length, 1);
});

test('server billing deducts active time, pauses on outage without charging offline gap, and avoids duplicate sessions', () => {
  const t0 = 1_750_000_000_000;
  let wallet = createInitialFreeTrialTimeWallet(t0);

  // Start session
  const startRes = startServerLiveSession(
    wallet,
    { sessionId: 'sess_1', tiktokUsername: '@CriadorTeste', roomId: 'room_99' },
    t0,
  );
  assert.equal(startRes.ok, true);
  if (!startRes.ok) return;
  assert.equal(startRes.reusedExisting, false);
  wallet = startRes.wallet;
  assert.equal(wallet.activeSession?.tiktokUsername, 'criadorteste');

  // Re-starting the same handle reuses session cleanly (no duplicate session)
  const dupStart = startServerLiveSession(
    wallet,
    { sessionId: 'sess_dup', tiktokUsername: 'criadorteste', roomId: 'room_99' },
    t0 + 2_000,
  );
  assert.equal(dupStart.ok, true);
  if (!dupStart.ok) return;
  assert.equal(dupStart.reusedExisting, true);
  assert.equal(dupStart.wallet.activeSession?.sessionId, 'sess_1');

  // Bill 30 seconds while healthy
  const hb1 = heartbeatServerLiveSession(dupStart.wallet, {
    now: t0 + 30_000,
    isUpstreamHealthy: true,
  });
  assert.equal(hb1.billedDeltaSeconds, 30);
  assert.equal(hb1.wallet.availableSeconds, 21_600 - 30);
  assert.equal(hb1.wallet.activeSession?.billedSeconds, 30);

  // Drop connection at t0 + 30s -> pause billing
  const paused = pauseServerLiveSession(hb1.wallet, 'Queda de internet', t0 + 30_000);
  assert.equal(paused.changed, true);
  assert.equal(paused.wallet.activeSession?.status, 'paused_reconnect');

  // Outage lasts 5 minutes; heartbeats arrive during outage -> ZERO seconds deducted!
  const outageHb = heartbeatServerLiveSession(paused.wallet, {
    now: t0 + 330_000,
    isUpstreamHealthy: false,
  });
  assert.equal(outageHb.billedDeltaSeconds, 0);
  assert.equal(outageHb.wallet.availableSeconds, 21_600 - 30);

  // Reconnect at t0 + 330s -> resumes cleanly, reconnectCount = 1, gap NOT charged
  const resumed = resumeServerLiveSession(outageHb.wallet, t0 + 330_000, 'room_99');
  assert.equal(resumed.activeSession?.status, 'active');
  assert.equal(resumed.activeSession?.reconnectCount, 1);

  // 10 more seconds healthy -> deducts exactly 10s (total 40s used)
  const hb2 = heartbeatServerLiveSession(resumed, {
    now: t0 + 340_000,
    isUpstreamHealthy: true,
  });
  assert.equal(hb2.billedDeltaSeconds, 10);
  assert.equal(hb2.wallet.availableSeconds, 21_600 - 40);
  assert.equal(hb2.wallet.totalUsedSeconds, 40);

  // End session cleanly
  const ended = endServerLiveSession(hb2.wallet, 'Encerrada pelo criador', t0 + 345_000);
  assert.equal(ended.activeSession, null);
  assert.equal(ended.availableSeconds, 21_600 - 45);
  assert.equal(ended.usageHistory.length, 1);
  assert.equal(ended.usageHistory[0]?.billedSeconds, 45);
  assert.equal(ended.usageHistory[0]?.reconnectCount, 1);
});

test('server billing enforces zero balance exhaustion and blocks starting when empty', () => {
  const t0 = 1_750_000_000_000;
  let wallet = sanitizeTimeWallet({
    ...createEmptyTimeWallet(),
    availableSeconds: 12,
    totalGrantedSeconds: 12,
    freeTrialGrantedAt: t0,
  });

  const started = startServerLiveSession(
    wallet,
    { sessionId: 'sess_short', tiktokUsername: 'canal_curto' },
    t0,
  );
  assert.equal(started.ok, true);
  if (!started.ok) return;

  const hb = heartbeatServerLiveSession(started.wallet, {
    now: t0 + 25_000,
    isUpstreamHealthy: true,
  });
  assert.equal(hb.exhausted, true);
  assert.equal(hb.billedDeltaSeconds, 12);
  assert.equal(hb.wallet.availableSeconds, 0);
  assert.equal(hb.wallet.activeSession, null);
  assert.equal(hb.wallet.auditLogs[0]?.action, 'session_exhausted');

  // Cannot start another live with 0 balance
  const blocked = startServerLiveSession(
    hb.wallet,
    { sessionId: 'sess_blocked', tiktokUsername: 'canal_curto' },
    t0 + 30_000,
  );
  assert.equal(blocked.ok, false);
});

test('adjustTimeWalletAdmin adds or deducts hours safely with audit trail and formatting works', () => {
  const t0 = 1_750_000_000_000;
  const wallet = createEmptyTimeWallet();
  const res = adjustTimeWalletAdmin(
    wallet,
    { deltaSeconds: 3600, reason: 'Bonificação de parceiro', actorEmail: 'admin@site.com' },
    t0,
  );
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.wallet.availableSeconds, 3600);
  assert.equal(res.wallet.auditLogs[0]?.action, 'admin_adjustment');
  assert.equal(res.wallet.auditLogs[0]?.actor, 'admin@site.com');

  assert.equal(formatSecondsHMS(21600), '06:00:00');
  assert.equal(formatHoursCompact(21600), '6h 00m');
  assert.equal(formatHoursCompact(95), '1m 35s');
});

test('validatePartnershipSubmission validates all 7 required partnership fields', () => {
  const invalid = validatePartnershipSubmission({
    fullName: 'Jo',
    tiktokUsername: '',
    email: 'not-an-email',
    whatsapp: '123',
    followersCount: '',
    partnershipType: 'Invalido',
    proposal: 'curta',
  });
  assert.equal(invalid.ok, false);

  const valid = validatePartnershipSubmission({
    fullName: 'Alisson Araújo',
    tiktokUsername: '@alisson_live',
    email: 'ALISSON@EXAMPLE.COM',
    whatsapp: '(18) 99743-2487',
    followersCount: '18.500',
    partnershipType: 'Criador parceiro',
    proposal: 'Faço lives diárias de quiz e games interativos e quero divulgar a plataforma.',
  });
  assert.equal(valid.ok, true);
  if (!valid.ok) return;
  assert.equal(valid.data.tiktokUsername, 'alisson_live');
  assert.equal(valid.data.email, 'alisson@example.com');
  assert.equal(valid.data.followersCount, 18500);
});

test('unlimited mode (admin) allows live sessions at 0s balance without deducting or exhausting availableSeconds', () => {
  const t0 = 1_750_000_000_000;
  let wallet = createEmptyTimeWallet();
  assert.equal(wallet.availableSeconds, 0);

  const started = startServerLiveSession(
    wallet,
    { sessionId: 'adm_sess_1', tiktokUsername: '@AdminLive', roomId: 'room_adm', unlimited: true },
    t0,
  );
  assert.equal(started.ok, true);
  if (!started.ok) return;
  wallet = started.wallet;

  const hb = heartbeatServerLiveSession(wallet, {
    now: t0 + 45_000,
    isUpstreamHealthy: true,
    unlimited: true,
  });
  assert.equal(hb.exhausted, false);
  assert.equal(hb.billedDeltaSeconds, 0);
  assert.equal(hb.wallet.availableSeconds, 0);
  assert.equal(hb.wallet.activeSession?.billedSeconds, 45);
  assert.equal(hb.wallet.totalUsedSeconds, 45);
  assert.ok(hb.wallet.activeSession !== null);

  const paused = pauseServerLiveSession(hb.wallet, 'Oscilação temporária', t0 + 50_000, true);
  assert.equal(paused.wallet.availableSeconds, 0);
  assert.equal(paused.wallet.activeSession?.billedSeconds, 50);

  const ended = endServerLiveSession(paused.wallet, 'Fim da live admin', t0 + 55_000, false, true);
  assert.equal(ended.activeSession, null);
  assert.equal(ended.availableSeconds, 0);
  assert.equal(ended.auditLogs[0]?.action, 'session_end');
});

