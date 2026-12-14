import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FIRST_SIGNUP_BONUS_SECONDS,
  SIGNUP_BONUS_WELCOME_MESSAGE,
  addPaidHoursToTimeWallet,
  adjustTimeWalletAdmin,
  canGrantFirstSignupBonus,
  createEmptyTimeWallet,
  endServerLiveSession,
  formatHoursCompact,
  formatSecondsHMS,
  grantFirstSignupBonusToTimeWallet,
  hasReceivedFirstSignupBonus,
  heartbeatServerLiveSession,
  pauseServerLiveSession,
  resumeServerLiveSession,
  sanitizeTimeWallet,
  startServerLiveSession,
} from './hoursHelpers.ts';
import { validatePartnershipSubmission } from './partnershipHelpers.ts';

test('new accounts start with 0 available seconds (no free trial) and paid hours credit idempotently', () => {
  const t0 = 1_750_000_000_000;
  const emptyWallet = createEmptyTimeWallet();
  assert.equal(emptyWallet.availableSeconds, 0);
  assert.equal(emptyWallet.totalGrantedSeconds, 0);
  assert.equal(emptyWallet.totalUsedSeconds, 0);
  assert.equal(emptyWallet.freeTrialGrantedAt, null);

  // Starting a live without paid hours is strictly blocked
  const blocked = startServerLiveSession(
    emptyWallet,
    { sessionId: 'sess_unpaid', tiktokUsername: '@criador_sem_plano' },
    t0,
  );
  assert.equal(blocked.ok, false);

  // Crediting a confirmed 4-hour paid plan adds exactly 14,400 seconds once
  const firstCredit = addPaidHoursToTimeWallet(
    emptyWallet,
    {
      orderId: 'ord_paid_4h',
      hours: 4,
      packageName: '4 horas',
    },
    t0,
  );
  assert.equal(firstCredit.credited, true);
  assert.equal(firstCredit.addedSeconds, 14_400);
  assert.equal(firstCredit.wallet.availableSeconds, 14_400);
  assert.equal(firstCredit.wallet.totalGrantedSeconds, 14_400);
  assert.equal(firstCredit.wallet.auditLogs[0]?.action, 'credit_purchase');

  // Replaying the same orderId is a strict no-op (idempotent)
  const duplicateCredit = addPaidHoursToTimeWallet(
    firstCredit.wallet,
    {
      orderId: 'ord_paid_4h',
      hours: 4,
      packageName: '4 horas',
    },
    t0 + 60_000,
  );
  assert.equal(duplicateCredit.credited, false);
  assert.equal(duplicateCredit.addedSeconds, 0);
  assert.equal(duplicateCredit.wallet.availableSeconds, 14_400);
  assert.equal(duplicateCredit.wallet.auditLogs.length, 1);
});

test('server billing deducts active time, pauses on outage without charging offline gap, and avoids duplicate sessions', () => {
  const t0 = 1_750_000_000_000;
  let wallet = addPaidHoursToTimeWallet(
    createEmptyTimeWallet(),
    { orderId: 'ord_2h', hours: 2, packageName: '2 horas' },
    t0,
  ).wallet;
  const initialSeconds = 7_200;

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
  assert.equal(hb1.wallet.availableSeconds, initialSeconds - 30);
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
  assert.equal(outageHb.wallet.availableSeconds, initialSeconds - 30);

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
  assert.equal(hb2.wallet.availableSeconds, initialSeconds - 40);
  assert.equal(hb2.wallet.totalUsedSeconds, 40);

  // End session cleanly
  const ended = endServerLiveSession(hb2.wallet, 'Encerrada pelo criador', t0 + 345_000);
  assert.equal(ended.activeSession, null);
  assert.equal(ended.availableSeconds, initialSeconds - 45);
  assert.equal(ended.usageHistory.length, 1);
  assert.equal(ended.usageHistory[0]?.billedSeconds, 45);
  assert.equal(ended.usageHistory[0]?.reconnectCount, 1);
});

test('server billing enforces zero balance exhaustion and blocks starting when empty', () => {
  const t0 = 1_750_000_000_000;
  const wallet = sanitizeTimeWallet({
    ...createEmptyTimeWallet(),
    availableSeconds: 12,
    totalGrantedSeconds: 12,
  });
  assert.equal(wallet.freeTrialGrantedAt, null);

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

  assert.equal(formatSecondsHMS(14_400), '04:00:00');
  assert.equal(formatHoursCompact(14_400), '4h 00m');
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

test('first-signup bonus grants exactly 1h (3600s) once, blocks duplicates/old accounts, and stays independent from paid packages', () => {
  const t0 = 1_750_000_000_000;
  assert.equal(FIRST_SIGNUP_BONUS_SECONDS, 3600);
  assert.equal(
    SIGNUP_BONUS_WELCOME_MESSAGE,
    '🎁 Parabéns! Você ganhou 1 hora de LIVE gratuita por realizar seu primeiro cadastro. Aproveite!',
  );

  const fresh = createEmptyTimeWallet();
  assert.equal(hasReceivedFirstSignupBonus(fresh), false);
  assert.equal(canGrantFirstSignupBonus(fresh), true);

  // First grant succeeds and sets freeTrialGrantedAt + signup_bonus audit entry
  const firstGrant = grantFirstSignupBonusToTimeWallet(fresh, { actor: 'user@test.com' }, t0);
  assert.equal(firstGrant.granted, true);
  assert.equal(firstGrant.addedSeconds, 3600);
  assert.equal(firstGrant.wallet.availableSeconds, 3600);
  assert.equal(firstGrant.wallet.totalGrantedSeconds, 3600);
  assert.equal(firstGrant.wallet.freeTrialGrantedAt, t0);
  assert.equal(hasReceivedFirstSignupBonus(firstGrant.wallet), true);
  assert.equal(canGrantFirstSignupBonus(firstGrant.wallet), false);
  assert.equal(firstGrant.wallet.auditLogs[0]?.action, 'signup_bonus');
  assert.equal(firstGrant.wallet.auditLogs[0]?.deltaSeconds, 3600);

  // Duplicate attempt must be strictly rejected
  const dupGrant = grantFirstSignupBonusToTimeWallet(firstGrant.wallet, { actor: 'user@test.com' }, t0 + 1000);
  assert.equal(dupGrant.granted, false);
  assert.equal(dupGrant.addedSeconds, 0);
  assert.equal(dupGrant.wallet.availableSeconds, 3600);
  assert.equal(dupGrant.wallet.auditLogs.length, 1);

  // Adding paid hours preserves freeTrialGrantedAt and keeps the 1h bonus independent
  const withPaid = addPaidHoursToTimeWallet(
    firstGrant.wallet,
    { orderId: 'ord_paid_3h', hours: 3, packageName: '3 horas' },
    t0 + 2000,
  );
  assert.equal(withPaid.credited, true);
  assert.equal(withPaid.wallet.availableSeconds, 3600 + 3 * 3600);
  assert.equal(withPaid.wallet.freeTrialGrantedAt, t0);

  // Sanitization preserves freeTrialGrantedAt and signup_bonus action
  const sanitized = sanitizeTimeWallet(withPaid.wallet);
  assert.equal(sanitized.freeTrialGrantedAt, t0);
  assert.equal(sanitized.auditLogs.some((e) => e.action === 'signup_bonus'), true);

  // Legacy/existing account with zero balance after consuming prior hours cannot receive signup bonus
  const legacyConsumed = sanitizeTimeWallet({
    ...createEmptyTimeWallet(),
    availableSeconds: 0,
    totalGrantedSeconds: 7200,
    totalUsedSeconds: 7200,
    freeTrialGrantedAt: null,
  });
  assert.equal(canGrantFirstSignupBonus(legacyConsumed), false);
  const blockedLegacy = grantFirstSignupBonusToTimeWallet(legacyConsumed, { actor: 'old@test.com' }, t0);
  assert.equal(blockedLegacy.granted, false);
  assert.equal(blockedLegacy.wallet.availableSeconds, 0);
});
