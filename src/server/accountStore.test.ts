import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  AccountStore,
  hashPasswordScrypt,
  verifyPasswordScrypt,
} from './accountStore.ts';

function createTempStoreDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'tiktok-live-quiz-accounts-'));
}

test('hashPasswordScrypt and verifyPasswordScrypt use unique salts and verify safely', () => {
  const hash1 = hashPasswordScrypt('MinhaSenha!99');
  const hash2 = hashPasswordScrypt('MinhaSenha!99');

  assert.notEqual(hash1, hash2);
  assert.ok(hash1.startsWith('scrypt2:') || hash1.startsWith('scrypt:'));
  assert.equal(verifyPasswordScrypt('MinhaSenha!99', hash1), true);
  assert.equal(verifyPasswordScrypt('MinhaSenha!99', hash2), true);
  assert.equal(verifyPasswordScrypt('senha-errada', hash1), false);
  assert.equal(verifyPasswordScrypt('MinhaSenha!99', 'invalid-format'), false);
});

test('AccountStore enforces registration uniqueness, password verification, and Bearer logout', () => {
  const dir = createTempStoreDir();
  try {
    const store = new AccountStore(dir);

    const reg = store.register({
      displayName: 'Canal Alfa',
      email: 'alfa@live.com',
      password: 'password123',
    });
    assert.equal(reg.ok, true);
    if (!reg.ok) return;

    // Duplicate email rejected with 409
    const dup = store.register({
      displayName: 'Outro Alfa',
      email: 'ALFA@live.com',
      password: 'password456',
    });
    assert.equal(dup.ok, false);
    if (!dup.ok) assert.equal(dup.statusCode, 409);

    // Wrong password rejected with 401
    const badLogin = store.login({
      email: 'alfa@live.com',
      password: 'wrong-password',
    });
    assert.equal(badLogin.ok, false);
    if (!badLogin.ok) assert.equal(badLogin.statusCode, 401);

    // Bearer header works before logout and fails after logout
    const authed = store.authenticateBearerHeader(`Bearer ${reg.token}`);
    assert.equal(authed?.email, 'alfa@live.com');

    store.logout(reg.token);
    assert.equal(store.authenticateBearerHeader(`Bearer ${reg.token}`), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('AccountStore strictly isolates settings and metrics per account and persists to disk', () => {
  const dir = createTempStoreDir();
  try {
    const store = new AccountStore(dir);

    const regA = store.register({
      displayName: 'Streamer A',
      email: 'conta.a@live.com',
      password: 'passwordA1',
    });
    const regB = store.register({
      displayName: 'Streamer B',
      email: 'conta.b@live.com',
      password: 'passwordB1',
    });
    assert.equal(regA.ok, true);
    assert.equal(regB.ok, true);
    if (!regA.ok || !regB.ok) return;

    store.updateSettings(regA.account.id, {
      tiktokUsername: 'perfil_a',
      broadcastTitle: 'Live da Conta A',
      broadcastTheme: 'chroma',
    });
    store.recordSessionMetrics(regA.account.id, {
      id: 'sess-a1',
      tiktokUsername: 'perfil_a',
      startedAt: 1_700_000_000_000,
      endedAt: 1_700_001_200_000,
      durationMinutes: 20,
      peakViewers: 120,
      roundsPlayed: 15,
      heroesWins: 11,
      villainWins: 4,
      giftsReceived: 40,
      diamondsEarned: 550,
      likesReceived: 3200,
      newFollowers: 22,
    });

    // Account B remains completely unaffected
    const freshB = store.getAccountById(regB.account.id);
    assert.equal(freshB?.settings.broadcastTitle, 'Quiz Heróis × Vilão');
    assert.equal(freshB?.metrics.totalSessions, 0);
    assert.equal(freshB?.metrics.totalDiamondsEarned, 0);

    // Reload from disk in a brand-new AccountStore instance
    const reloadedStore = new AccountStore(dir);
    const loginA = reloadedStore.login({
      email: 'conta.a@live.com',
      password: 'passwordA1',
    });
    assert.equal(loginA.ok, true);
    if (!loginA.ok) return;

    assert.equal(loginA.account.settings.tiktokUsername, 'perfil_a');
    assert.equal(loginA.account.settings.broadcastTitle, 'Live da Conta A');
    assert.equal(loginA.account.settings.broadcastTheme, 'chroma');
    assert.equal(loginA.account.metrics.totalSessions, 1);
    assert.equal(loginA.account.metrics.totalDiamondsEarned, 550);
    assert.equal(loginA.account.metrics.peakViewers, 120);

    // Resetting Account A's metrics clears only Account A
    const clearedA = reloadedStore.resetMetrics(loginA.account.id);
    assert.equal(clearedA?.metrics.totalSessions, 0);
    assert.equal(clearedA?.metrics.sessionHistory.length, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('AccountStore binds TikTok account as unique identifier with strict 30-day lock and persistence', () => {
  const dir = createTempStoreDir();
  try {
    const store = new AccountStore(dir);
    const regA = store.register({
      displayName: 'Streamer A',
      email: 'bind.a@live.com',
      password: 'passwordA1',
    });
    const regB = store.register({
      displayName: 'Streamer B',
      email: 'bind.b@live.com',
      password: 'passwordB1',
    });
    assert.equal(regA.ok, true);
    assert.equal(regB.ok, true);
    if (!regA.ok || !regB.ok) return;

    const t0 = 1_750_000_000_000;
    const DAY_MS = 24 * 60 * 60 * 1000;

    // Must require explicit 30-day lock confirmation
    const unconfirmed = store.bindTikTokAccount(regA.account.id, 'canal_oficial', false, t0);
    assert.equal(unconfirmed.ok, false);
    if (!unconfirmed.ok) assert.equal(unconfirmed.statusCode, 400);

    // Confirmed binding succeeds and persists as account identifier
    const boundA = store.bindTikTokAccount(regA.account.id, '@canal_oficial', true, t0);
    assert.equal(boundA.ok, true);
    if (!boundA.ok) return;
    assert.equal(boundA.account.tiktokBinding?.username, 'canal_oficial');
    assert.equal(boundA.account.tiktokBinding?.boundAt, t0);
    assert.equal(boundA.account.tiktokBinding?.unlockAt, t0 + 30 * DAY_MS);
    assert.equal(boundA.account.settings.tiktokUsername, 'canal_oficial');

    // Another account cannot bind the exact same TikTok handle (409 conflict)
    const conflictB = store.bindTikTokAccount(regB.account.id, 'CANAL_OFICIAL', true, t0 + DAY_MS);
    assert.equal(conflictB.ok, false);
    if (!conflictB.ok) assert.equal(conflictB.statusCode, 409);

    // Changing to a different handle before 30 days is rejected (403)
    const earlyChange = store.bindTikTokAccount(
      regA.account.id,
      'outro_canal',
      true,
      t0 + 15 * DAY_MS,
    );
    assert.equal(earlyChange.ok, false);
    if (!earlyChange.ok) assert.equal(earlyChange.statusCode, 403);

    // Connecting to a different handle before 30 days is also blocked
    assert.equal(store.canConnectTikTokUsername(regA.account.id, 'outro_canal', t0 + 15 * DAY_MS).ok, false);
    assert.equal(store.canConnectTikTokUsername(regA.account.id, 'canal_oficial', t0 + 15 * DAY_MS).ok, true);

    // Updating settings cannot bypass the locked tiktokUsername
    const settingsAttempt = store.updateSettings(
      regA.account.id,
      { tiktokUsername: 'outro_canal', broadcastTitle: 'Novo Título' },
      t0 + 15 * DAY_MS,
    );
    assert.equal(settingsAttempt?.settings.tiktokUsername, 'canal_oficial');
    assert.equal(settingsAttempt?.settings.broadcastTitle, 'Novo Título');

    // Reload from disk preserves binding lock
    const reloaded = new AccountStore(dir);
    const reloadedA = reloaded.getAccountById(regA.account.id);
    assert.equal(reloadedA?.tiktokBinding?.username, 'canal_oficial');
    assert.equal(reloadedA?.tiktokBinding?.unlockAt, t0 + 30 * DAY_MS);

    // After 30 days, changing to a new TikTok account succeeds and starts a fresh 30-day lock
    const tAfter30 = t0 + 30 * DAY_MS + 1000;
    const changedA = reloaded.bindTikTokAccount(regA.account.id, 'canal_novo_2', true, tAfter30);
    assert.equal(changedA.ok, true);
    if (!changedA.ok) return;
    assert.equal(changedA.account.tiktokBinding?.username, 'canal_novo_2');
    assert.equal(changedA.account.tiktokBinding?.unlockAt, tAfter30 + 30 * DAY_MS);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
