import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bindTikTokInClientVault,
  getRestoredVaultSession,
  hashPasswordClientSha256,
  loginInClientVault,
  logoutFromClientVault,
  mirrorAuthenticatedAccountToVault,
  recordSessionMetricsInClientVault,
  recordTowerVictoryInClientVault,
  registerInClientVault,
  resetMetricsInClientVault,
  updateSettingsInClientVault,
} from './clientAccountVault.ts';
import { createDefaultCreditWallet } from './paymentsHelpers.ts';
import { createInitialFreeTrialTimeWallet } from './hoursHelpers.ts';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

test('clientAccountVault supports registration, salted SHA-256 login, duplicate email detection, settings, and metrics on static/Netlify hosts', async () => {
  const storage = createMemoryStorage();

  // 1. Register user (exact scenario from user screenshot)
  const reg = await registerInClientVault(
    {
      displayName: 'Alisson Araújo Bott',
      email: 'bottaraujoalisson@gmail.com',
      password: 'TestPass#2026',
    },
    storage,
  );
  assert.equal(reg.ok, true);
  if (!reg.ok) return;
  assert.equal(reg.account.displayName, 'Alisson Araújo Bott');
  assert.equal(reg.account.email, 'bottaraujoalisson@gmail.com');

  // 2. Duplicate registration returns 409
  const dup = await registerInClientVault(
    {
      displayName: 'Outro Nome',
      email: 'BOTTARAUJOALISSON@gmail.com',
      password: 'TestPass#2026',
    },
    storage,
  );
  assert.equal(dup.ok, false);
  if (!dup.ok) assert.equal(dup.statusCode, 409);

  // 3. Session restoration works across page reloads
  const restored = getRestoredVaultSession(storage);
  assert.ok(restored);
  assert.equal(restored?.account.email, 'bottaraujoalisson@gmail.com');

  // 4. Update settings & freely switch TikTok @username
  const updatedSettings = updateSettingsInClientVault(
    {
      broadcastTitle: 'Live Torre 3D',
      broadcastTheme: 'chroma',
    },
    storage,
  );
  assert.equal(updatedSettings?.settings.broadcastTitle, 'Live Torre 3D');
  assert.equal(updatedSettings?.settings.broadcastTheme, 'chroma');

  const bind1 = bindTikTokInClientVault('@canal_alisson_1', storage);
  assert.equal(bind1.ok, true);
  if (bind1.ok) assert.equal(bind1.account.settings.tiktokUsername, 'canal_alisson_1');

  const bind2 = bindTikTokInClientVault('@canal_alisson_2', storage);
  assert.equal(bind2.ok, true);
  if (bind2.ok) assert.equal(bind2.account.settings.tiktokUsername, 'canal_alisson_2');

  // 5. Record session metrics & Spiral Tower 3D victories
  const afterMetrics = recordSessionMetricsInClientVault(
    {
      id: 'sess-netlify-1',
      tiktokUsername: 'canal_alisson_2',
      startedAt: 1_750_000_000_000,
      endedAt: 1_750_000_600_000,
      durationMinutes: 15,
      peakViewers: 140,
      roundsPlayed: 8,
      heroesWins: 6,
      villainWins: 2,
      giftsReceived: 30,
      diamondsEarned: 520,
      likesReceived: 4500,
      newFollowers: 19,
    },
    storage,
  );
  assert.equal(afterMetrics?.metrics.totalSessions, 1);
  assert.equal(afterMetrics?.metrics.totalDiamondsEarned, 520);

  const afterVictory = recordTowerVictoryInClientVault(4, storage);
  assert.equal(afterVictory?.metrics.totalTowerVictories, 4);

  const afterReset = resetMetricsInClientVault(storage);
  assert.equal(afterReset?.metrics.totalSessions, 0);
  assert.equal(afterReset?.metrics.totalTowerVictories, 4);

  // 6. Logout and re-login with password verification
  logoutFromClientVault(storage);
  assert.equal(getRestoredVaultSession(storage), null);

  const badLogin = await loginInClientVault(
    {
      email: 'bottaraujoalisson@gmail.com',
      password: 'WrongPassword',
    },
    storage,
  );
  assert.equal(badLogin.ok, false);
  if (!badLogin.ok) assert.equal(badLogin.statusCode, 401);

  const goodLogin = await loginInClientVault(
    {
      email: 'bottaraujoalisson@gmail.com',
      password: 'TestPass#2026',
    },
    storage,
  );
  assert.equal(goodLogin.ok, true);
  if (goodLogin.ok) {
    assert.equal(goodLogin.account.settings.tiktokUsername, 'canal_alisson_2');
    assert.equal(goodLogin.account.metrics.totalTowerVictories, 4);
  }
});

test('hashPasswordClientSha256 and mirrorAuthenticatedAccountToVault produce deterministic salted digests', async () => {
  const h1 = await hashPasswordClientSha256('TestPass#2026', 'saltA');
  const h2 = await hashPasswordClientSha256('TestPass#2026', 'saltA');
  const h3 = await hashPasswordClientSha256('TestPass#2026', 'saltB');
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);

  const storage = createMemoryStorage();
  await mirrorAuthenticatedAccountToVault(
    'tok_123456',
    {
      id: 'usr_backend_1',
      email: 'server@live.com',
      displayName: 'Canal Server',
      createdAt: 1_750_000_000_000,
      tiktokBinding: null,
      settings: {
        tiktokUsername: 'server_handle',
        broadcastTitle: 'Quiz Heróis × Vilão',
        broadcastTheme: 'dark',
        broadcastPosition: 'top',
        voiceEnabled: true,
        voiceName: 'antonio_normal',
        antiIdleEnabled: true,
        antiIdleSoundEnabled: true,
      },
      metrics: {
        totalSessions: 2,
        totalLiveMinutes: 45,
        totalRoundsPlayed: 20,
        totalHeroesWins: 14,
        totalVillainWins: 6,
        totalGiftsReceived: 50,
        totalDiamondsEarned: 900,
        totalLikesReceived: 8000,
        totalNewFollowers: 40,
        totalTowerVictories: 2,
        peakViewers: 300,
        lastLiveAt: 1_750_000_000_000,
        sessionHistory: [],
      },
      wallet: createDefaultCreditWallet(),
      timeWallet: createInitialFreeTrialTimeWallet(),
    },
    'TestPass#2026',
    storage,
  );
  // Simulate immediate settings update and subsequent mirror without password
  updateSettingsInClientVault({ tiktokUsername: 'darkjoker_00' }, storage);
  const restored = getRestoredVaultSession(storage);
  assert.equal(restored?.token, 'tok_123456');
  assert.equal(restored?.account.settings.tiktokUsername, 'darkjoker_00');
  assert.equal(restored?.account.metrics.totalTowerVictories, 2);

  // Verify logout and re-login works with stored passwordHash
  logoutFromClientVault(storage);
  const relogin = await loginInClientVault(
    {
      email: 'server@live.com',
      password: 'TestPass#2026',
    },
    storage,
  );
  assert.equal(relogin.ok, true);
  if (relogin.ok) {
    assert.equal(relogin.account.settings.tiktokUsername, 'darkjoker_00');
  }
});
