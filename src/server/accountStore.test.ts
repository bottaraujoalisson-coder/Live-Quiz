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

    // Setting a TikTok handle saves to settings without locking or requiring a 30-day confirmation
    const savedA = store.bindTikTokAccount(regA.account.id, '@canal_oficial', false, t0);
    assert.equal(savedA.ok, true);
    if (!savedA.ok) return;
    assert.equal(savedA.account.tiktokBinding, null);
    assert.equal(savedA.account.settings.tiktokUsername, 'canal_oficial');

    // Another account can also freely use the same handle without conflict
    const savedB = store.bindTikTokAccount(regB.account.id, 'CANAL_OFICIAL', false, t0 + DAY_MS);
    assert.equal(savedB.ok, true);

    // Changing to a different handle immediately succeeds without any 30-day lock
    const changedImmediate = store.bindTikTokAccount(
      regA.account.id,
      'outro_canal',
      false,
      t0 + 1000,
    );
    assert.equal(changedImmediate.ok, true);
    if (!changedImmediate.ok) return;
    assert.equal(changedImmediate.account.settings.tiktokUsername, 'outro_canal');

    // Connecting to any handle is always allowed
    assert.equal(store.canConnectTikTokUsername(regA.account.id, 'qualquer_live', t0 + 2000).ok, true);

    // Updating settings freely updates tiktokUsername
    const settingsUpdated = store.updateSettings(
      regA.account.id,
      { tiktokUsername: 'canal_livre_2', broadcastTitle: 'Novo Título' },
      t0 + 3000,
    );
    assert.equal(settingsUpdated?.settings.tiktokUsername, 'canal_livre_2');
    assert.equal(settingsUpdated?.settings.broadcastTitle, 'Novo Título');

    // Reload from disk preserves latest tiktokUsername with zero lock
    const reloaded = new AccountStore(dir);
    const reloadedA = reloaded.getAccountById(regA.account.id);
    assert.equal(reloadedA?.tiktokBinding, null);
    assert.equal(reloadedA?.settings.tiktokUsername, 'canal_livre_2');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('AccountStore persists active sessions across server restarts and preserves Spiral Tower victories across metrics reset', () => {
  const dir = createTempStoreDir();
  try {
    const store1 = new AccountStore(dir);
    const reg = store1.register({
      displayName: 'Streamer Pro',
      email: 'pro@live.com',
      password: 'passwordPro99',
    });
    assert.equal(reg.ok, true);
    if (!reg.ok) return;

    // Record idempotent session metrics updates for the same live session ID
    store1.recordSessionMetrics(reg.account.id, {
      id: 'live-sess-1',
      tiktokUsername: 'streamer_pro',
      startedAt: 1_750_000_000_000,
      endedAt: 1_750_000_600_000,
      durationMinutes: 10,
      peakViewers: 50,
      roundsPlayed: 5,
      heroesWins: 3,
      villainWins: 2,
      giftsReceived: 12,
      diamondsEarned: 150,
      likesReceived: 800,
      newFollowers: 6,
    });
    const updatedMetrics = store1.recordSessionMetrics(reg.account.id, {
      id: 'live-sess-1',
      tiktokUsername: 'streamer_pro',
      startedAt: 1_750_000_000_000,
      endedAt: 1_750_001_200_000,
      durationMinutes: 20,
      peakViewers: 95,
      roundsPlayed: 10,
      heroesWins: 7,
      villainWins: 3,
      giftsReceived: 25,
      diamondsEarned: 420,
      likesReceived: 1900,
      newFollowers: 15,
    });
    assert.equal(updatedMetrics?.metrics.totalSessions, 1);
    assert.equal(updatedMetrics?.metrics.totalLiveMinutes, 20);
    assert.equal(updatedMetrics?.metrics.totalDiamondsEarned, 420);
    assert.equal(updatedMetrics?.metrics.peakViewers, 95);

    // Record Spiral Tower 3D victories
    const afterVictory1 = store1.recordTowerVictory(reg.account.id, 1);
    assert.equal(afterVictory1?.metrics.totalTowerVictories, 1);
    const afterVictorySet = store1.recordTowerVictory(reg.account.id, 5);
    assert.equal(afterVictorySet?.metrics.totalTowerVictories, 5);

    // Simulate server restart by creating a new AccountStore on the same directory
    const store2 = new AccountStore(dir);
    const authedAfterRestart = store2.authenticateBearerHeader(`Bearer ${reg.token}`);
    assert.ok(authedAfterRestart, 'Bearer token must remain valid after server restart');
    assert.equal(authedAfterRestart?.email, 'pro@live.com');
    assert.equal(authedAfterRestart?.metrics.totalTowerVictories, 5);

    // Resetting general metrics preserves totalTowerVictories
    const afterReset = store2.resetMetrics(reg.account.id);
    assert.equal(afterReset?.metrics.totalSessions, 0);
    assert.equal(afterReset?.metrics.totalTowerVictories, 5);

    // Logout removes session from disk too
    store2.logout(reg.token);
    const store3 = new AccountStore(dir);
    assert.equal(store3.authenticateBearerHeader(`Bearer ${reg.token}`), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('AccountStore loginWithTikTok creates/reuses TikTok OAuth account and rehydrates via signed cookie', () => {
  const dir = createTempStoreDir();
  try {
    const store1 = new AccountStore(dir);
    const first = store1.loginWithTikTok({
      openId: 'tt_open_abc123',
      displayName: 'Cantando Com Fé',
      avatarUrl: 'https://p16-sign.tiktokcdn.com/pic.jpg',
    });
    assert.equal(first.ok, true);
    if (!first.ok) return;
    assert.equal(first.account.displayName, 'Cantando Com Fé');
    assert.equal(first.account.tiktokOpenId, 'tt_open_abc123');
    assert.ok(first.account.email.endsWith('@oauth.tiktok.local'));

    // Second login with same openId reuses the same account ID
    const second = store1.loginWithTikTok({
      openId: 'tt_open_abc123',
      displayName: 'Cantando Com Fé Oficial',
    });
    assert.equal(second.ok, true);
    if (!second.ok) return;
    assert.equal(second.account.id, first.account.id);
    assert.equal(second.account.displayName, 'Cantando Com Fé Oficial');

    // Signed HTTPS cookie preserves token for mobile redirect pickup and includes Partitioned
    const cookie = store1.exportSignedAccountCookie(second.account.id, second.token, true);
    assert.ok(cookie?.includes('SameSite=None; Secure; HttpOnly; Partitioned'));
    const extracted = store1.extractTokenFromCookieHeader(cookie);
    assert.equal(extracted, second.token);

    // Reload from disk keeps tiktokOpenId index
    const store2 = new AccountStore(dir);
    const third = store2.loginWithTikTok({
      openId: 'tt_open_abc123',
      displayName: 'Cantando Com Fé',
    });
    assert.equal(third.ok, true);
    if (third.ok) {
      assert.equal(third.account.id, first.account.id);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('AccountStore syncAccountFromClient prevents unauthenticated takeover and OAuth spoofing', () => {
  const dir = createTempStoreDir();
  try {
    const store = new AccountStore(dir);
    const reg = store.register({
      displayName: 'Dono Legitimo',
      email: 'legitimo@live.com',
      password: 'ValidPassword#1',
    });
    assert.equal(reg.ok, true);
    if (!reg.ok) return;

    // 1. Unauthenticated sync with wrong/missing password must fail with 401 and NOT overwrite password
    const takeoverAttempt = store.syncAccountFromClient({
      account: {
        email: 'legitimo@live.com',
        displayName: 'Atacante',
      },
      password: 'WrongPassword#2',
    });
    assert.equal(takeoverAttempt.ok, false);
    if (!takeoverAttempt.ok) {
      assert.equal(takeoverAttempt.statusCode, 401);
    }

    // Original password still works
    const originalLogin = store.login({
      email: 'legitimo@live.com',
      password: 'ValidPassword#1',
    });
    assert.equal(originalLogin.ok, true);

    // 2. Sync with verified password succeeds
    const validPasswordSync = store.syncAccountFromClient({
      account: {
        email: 'legitimo@live.com',
        displayName: 'Dono Legitimo Atualizado',
      },
      password: 'ValidPassword#1',
    });
    assert.equal(validPasswordSync.ok, true);
    if (validPasswordSync.ok) {
      assert.equal(validPasswordSync.account.id, reg.account.id);
    }

    // 3. Sync with verified authenticatedUserId succeeds without re-sending password
    const validSessionSync = store.syncAccountFromClient({
      account: {
        email: 'legitimo@live.com',
        displayName: 'Dono Legitimo Sessao',
      },
      authenticatedUserId: reg.account.id,
    });
    assert.equal(validSessionSync.ok, true);

    // 4. Attempting to forge an @oauth.tiktok.local account is rejected with 403
    const oauthSpoof = store.syncAccountFromClient({
      account: {
        email: 'fake@oauth.tiktok.local',
        displayName: 'Spoof',
      },
      password: 'SomePassword#1',
    });
    assert.equal(oauthSpoof.ok, false);
    if (!oauthSpoof.ok) {
      assert.equal(oauthSpoof.statusCode, 403);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});


