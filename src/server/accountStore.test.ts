import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import {
  AccountStore,
  hashPasswordScrypt,
  verifyPasswordScrypt,
} from './accountStore.ts';
import { setSupabaseUnavailableForTesting } from './quizDatabase.ts';

function createIsolatedScope(): string {
  return `test_${crypto.randomBytes(6).toString('hex')}`;
}

test('hashPasswordScrypt and verifyPasswordScrypt use unique salts and verify safely', () => {
  const hash1 = hashPasswordScrypt('MinhaSenha!99');
  const hash2 = hashPasswordScrypt('MinhaSenha!99');

  assert.notEqual(hash1, hash2);
  assert.ok(
    hash1.startsWith('scrypt3:') || hash1.startsWith('scrypt2:') || hash1.startsWith('scrypt:'),
  );
  assert.equal(verifyPasswordScrypt('MinhaSenha!99', hash1), true);
  assert.equal(verifyPasswordScrypt('MinhaSenha!99', hash2), true);
  assert.equal(verifyPasswordScrypt('senha-errada', hash1), false);
  assert.equal(verifyPasswordScrypt('MinhaSenha!99', 'invalid-format'), false);
});

test('AccountStore enforces registration uniqueness, password verification, and Bearer logout in Supabase', async () => {
  const scope = createIsolatedScope();
  const store = new AccountStore(scope);
  try {
    const weakReg = await store.registerAsync({
      displayName: 'Canal Alfa',
      email: 'alfa@live.com',
      password: 'password123',
    });
    assert.equal(weakReg.ok, false);

    const reg = await store.registerAsync({
      displayName: 'Canal Alfa',
      email: 'alfa@live.com',
      password: 'AlfaSenha#123',
    });
    assert.equal(reg.ok, true);
    if (!reg.ok) return;

    // Confirm record exists directly in Supabase
    const foundInDb = await store.verifyAccountExistsInSupabaseAsync(reg.account.id);
    assert.equal(foundInDb?.id, reg.account.id, 'Account must be persisted in Supabase');

    // Duplicate email rejected with 409
    const dup = await store.registerAsync({
      displayName: 'Outro Alfa',
      email: 'ALFA@live.com',
      password: 'AlfaSenha#456',
    });
    assert.equal(dup.ok, false);
    if (!dup.ok) assert.equal(dup.statusCode, 409);

    // Wrong password rejected with 401
    const badLogin = await store.loginAsync({
      email: 'alfa@live.com',
      password: 'wrong-password',
    });
    assert.equal(badLogin.ok, false);
    if (!badLogin.ok) assert.equal(badLogin.statusCode, 401);

    // Bearer header works before logout and fails after logout
    const authed = await store.authenticateBearerHeaderAsync(`Bearer ${reg.token}`);
    assert.equal(authed?.email, 'alfa@live.com');

    await store.logoutAsync(reg.token);
    assert.equal(await store.authenticateBearerHeaderAsync(`Bearer ${reg.token}`), null);
  } finally {
    await store.purgeScopeFromSupabaseAsync();
  }
});

test('AccountStore strictly isolates settings and metrics per account and persists to Supabase', async () => {
  const scope = createIsolatedScope();
  const store = new AccountStore(scope);
  try {
    const regA = await store.registerAsync({
      displayName: 'Streamer A',
      email: 'conta.a@live.com',
      password: 'passwordA1',
    });
    const regB = await store.registerAsync({
      displayName: 'Streamer B',
      email: 'conta.b@live.com',
      password: 'passwordB1',
    });
    assert.equal(regA.ok, true);
    assert.equal(regB.ok, true);
    if (!regA.ok || !regB.ok) return;

    await store.updateSettingsAsync(regA.account.id, {
      tiktokUsername: 'perfil_a',
      broadcastTitle: 'Live da Conta A',
      broadcastTheme: 'chroma',
      selectedGiftIds: [5655, 6267],
      towerAutoPlay: true,
      towerHeroWins: 4,
      towerVillainWins: 2,
    });
    await store.recordSessionMetricsAsync(regA.account.id, {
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

    // Reload directly from Supabase in a brand-new AccountStore instance
    const reloadedStore = new AccountStore(scope);
    await reloadedStore.ensureLoadedFromSupabase();
    const loginA = await reloadedStore.loginAsync({
      email: 'conta.a@live.com',
      password: 'passwordA1',
    });
    assert.equal(loginA.ok, true);
    if (!loginA.ok) return;

    assert.equal(loginA.account.settings.tiktokUsername, 'perfil_a');
    assert.equal(loginA.account.settings.broadcastTitle, 'Live da Conta A');
    assert.equal(loginA.account.settings.broadcastTheme, 'chroma');
    assert.deepEqual(loginA.account.settings.selectedGiftIds, [5655, 6267]);
    assert.equal(loginA.account.settings.towerAutoPlay, true);
    assert.equal(loginA.account.settings.towerHeroWins, 0);
    assert.equal(loginA.account.settings.towerVillainWins, 0);
    assert.equal(loginA.account.metrics.totalSessions, 0);
    assert.equal(loginA.account.metrics.totalDiamondsEarned, 0);
    assert.equal(loginA.account.metrics.peakViewers, 0);

    // Resetting metrics returns empty ephemeral summary cleanly
    const clearedA = await reloadedStore.resetMetricsAsync(loginA.account.id);
    assert.equal(clearedA.ok, true);
    if (clearedA.ok) {
      assert.equal(clearedA.account.metrics.totalSessions, 0);
      assert.equal(clearedA.account.metrics.sessionHistory.length, 0);
    }
  } finally {
    await store.purgeScopeFromSupabaseAsync();
  }
});

test('AccountStore enforces exclusive TikTok profile binding and persists handle in Supabase', async () => {
  const scope = createIsolatedScope();
  const store = new AccountStore(scope);
  try {
    const regA = await store.registerAsync({
      displayName: 'Streamer A',
      email: 'bind.a@live.com',
      password: 'passwordA1',
    });
    const regB = await store.registerAsync({
      displayName: 'Streamer B',
      email: 'bind.b@live.com',
      password: 'passwordB1',
    });
    assert.equal(regA.ok, true);
    assert.equal(regB.ok, true);
    if (!regA.ok || !regB.ok) return;

    const t0 = 1_750_000_000_000;
    const DAY_MS = 24 * 60 * 60 * 1000;

    const savedA = await store.bindTikTokAccountAsync(regA.account.id, '@canal_oficial', false, t0);
    assert.equal(savedA.ok, true);
    if (!savedA.ok) return;
    assert.equal(savedA.account.tiktokBinding?.username, 'canal_oficial');
    assert.equal(savedA.account.settings.tiktokUsername, 'canal_oficial');

    // Another account attempting to bind the same profile (even case-insensitively) MUST fail with 409
    const blockedB = await store.bindTikTokAccountAsync(
      regB.account.id,
      'CANAL_OFICIAL',
      false,
      t0 + DAY_MS,
    );
    assert.equal(blockedB.ok, false);
    if (!blockedB.ok) {
      assert.equal(blockedB.statusCode, 409);
      assert.equal(
        blockedB.error,
        'Este perfil já está vinculado a outra conta e não pode ser vinculado novamente.',
      );
    }

    // canConnectTikTokUsername also blocks regB from using canal_oficial
    const connectBlockedB = store.canConnectTikTokUsername(
      regB.account.id,
      'canal_oficial',
      t0 + 2000,
    );
    assert.equal(connectBlockedB.ok, false);
    if (!connectBlockedB.ok) {
      assert.equal(connectBlockedB.statusCode, 409);
      assert.equal(
        connectBlockedB.error,
        'Este perfil já está vinculado a outra conta e não pode ser vinculado novamente.',
      );
    }

    // Streamer A switches to another unbound profile, releasing canal_oficial
    const changedImmediate = await store.bindTikTokAccountAsync(
      regA.account.id,
      'outro_canal',
      false,
      t0 + 1000,
    );
    assert.equal(changedImmediate.ok, true);
    if (!changedImmediate.ok) return;
    assert.equal(changedImmediate.account.settings.tiktokUsername, 'outro_canal');
    assert.equal(changedImmediate.account.tiktokBinding?.username, 'outro_canal');

    // Now Streamer B can bind canal_oficial since Streamer A released it
    const savedB = await store.bindTikTokAccountAsync(
      regB.account.id,
      'CANAL_OFICIAL',
      false,
      t0 + DAY_MS,
    );
    assert.equal(savedB.ok, true);
    if (savedB.ok) {
      assert.equal(savedB.account.tiktokBinding?.username.toLowerCase(), 'canal_oficial');
    }

    assert.equal(store.canConnectTikTokUsername(regA.account.id, 'qualquer_live', t0 + 2000).ok, true);

    const settingsUpdated = await store.updateSettingsAsync(
      regA.account.id,
      { tiktokUsername: 'canal_livre_2', broadcastTitle: 'Novo Título' },
    );
    assert.equal(settingsUpdated.ok, true);
    if (settingsUpdated.ok) {
      assert.equal(settingsUpdated.account.settings.tiktokUsername, 'canal_livre_2');
      assert.equal(settingsUpdated.account.tiktokBinding?.username, 'canal_livre_2');
      assert.equal(settingsUpdated.account.settings.broadcastTitle, 'Novo Título');
    }

    // Reload from Supabase preserves latest tiktokUsername and exclusive binding index
    const reloaded = new AccountStore(scope);
    await reloaded.ensureLoadedFromSupabase();
    const reloadedA = reloaded.getAccountById(regA.account.id);
    assert.equal(reloadedA?.tiktokBinding?.username, 'canal_livre_2');
    assert.equal(reloadedA?.settings.tiktokUsername, 'canal_livre_2');
    const conflictAfterReload = reloaded.canConnectTikTokUsername(regB.account.id, 'canal_livre_2');
    assert.equal(conflictAfterReload.ok, false);
  } finally {
    await store.purgeScopeFromSupabaseAsync();
  }
});

test('AccountStore persists active sessions in Supabase across server restarts and preserves Spiral Tower victories', async () => {
  const scope = createIsolatedScope();
  const store1 = new AccountStore(scope);
  try {
    const reg = await store1.registerAsync({
      displayName: 'Streamer Pro',
      email: 'pro@live.com',
      password: 'passwordPro99',
    });
    assert.equal(reg.ok, true);
    if (!reg.ok) return;

    await store1.recordSessionMetricsAsync(reg.account.id, {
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
    const updatedMetrics = await store1.recordSessionMetricsAsync(reg.account.id, {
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
    assert.equal(updatedMetrics.ok, true);
    if (updatedMetrics.ok) {
      assert.equal(updatedMetrics.account.metrics.totalSessions, 0);
      assert.equal(updatedMetrics.account.metrics.totalLiveMinutes, 0);
      assert.equal(updatedMetrics.account.metrics.totalDiamondsEarned, 0);
      assert.equal(updatedMetrics.account.metrics.peakViewers, 0);
      assert.equal(updatedMetrics.account.metrics.sessionHistory.length, 0);
    }

    const afterVictory1 = await store1.recordTowerVictoryAsync(reg.account.id, 1);
    assert.equal(afterVictory1.ok, true);
    if (afterVictory1.ok) assert.equal(afterVictory1.account.metrics.totalTowerVictories, 0);
    const afterVictorySet = await store1.recordTowerVictoryAsync(reg.account.id, 5);
    assert.equal(afterVictorySet.ok, true);
    if (afterVictorySet.ok) assert.equal(afterVictorySet.account.metrics.totalTowerVictories, 0);

    // Simulate server restart by creating a new AccountStore hydrated from Supabase
    const store2 = new AccountStore(scope);
    const authedAfterRestart = await store2.authenticateBearerHeaderAsync(`Bearer ${reg.token}`);
    assert.ok(authedAfterRestart, 'Bearer token must remain valid after server restart from Supabase');
    assert.equal(authedAfterRestart?.email, 'pro@live.com');
    assert.equal(authedAfterRestart?.metrics.totalTowerVictories, 0);

    const afterReset = await store2.resetMetricsAsync(reg.account.id);
    assert.equal(afterReset.ok, true);
    if (afterReset.ok) {
      assert.equal(afterReset.account.metrics.totalSessions, 0);
      assert.equal(afterReset.account.metrics.totalTowerVictories, 0);
    }

    // Logout removes session from Supabase too
    await store2.logoutAsync(reg.token);
    const store3 = new AccountStore(scope);
    assert.equal(await store3.authenticateBearerHeaderAsync(`Bearer ${reg.token}`), null);
  } finally {
    await store1.purgeScopeFromSupabaseAsync();
  }
});

test('AccountStore loginWithTikTokAsync creates/reuses TikTok OAuth account in Supabase and rehydrates via signed cookie', async () => {
  const scope = createIsolatedScope();
  const store1 = new AccountStore(scope);
  try {
    const first = await store1.loginWithTikTokAsync({
      openId: 'tt_open_abc123',
      displayName: 'Cantando Com Fé',
      avatarUrl: 'https://p16-sign.tiktokcdn.com/pic.jpg',
    });
    assert.equal(first.ok, true);
    if (!first.ok) return;
    assert.equal(first.account.displayName, 'Cantando Com Fé');
    assert.equal(first.account.tiktokOpenId, 'tt_open_abc123');
    assert.ok(first.account.email.endsWith('@oauth.tiktok.local'));

    const second = await store1.loginWithTikTokAsync({
      openId: 'tt_open_abc123',
      displayName: 'Cantando Com Fé Oficial',
    });
    assert.equal(second.ok, true);
    if (!second.ok) return;
    assert.equal(second.account.id, first.account.id);
    assert.equal(second.account.displayName, 'Cantando Com Fé Oficial');

    const cookie = store1.exportSignedAccountCookie(second.account.id, second.token, true);
    assert.ok(cookie?.includes('SameSite=Lax; Secure; HttpOnly'));
    const extracted = store1.extractTokenFromCookieHeader(cookie);
    assert.equal(extracted, second.token);

    // Reload from Supabase keeps tiktokOpenId index
    const store2 = new AccountStore(scope);
    await store2.ensureLoadedFromSupabase();
    const third = await store2.loginWithTikTokAsync({
      openId: 'tt_open_abc123',
      displayName: 'Cantando Com Fé',
    });
    assert.equal(third.ok, true);
    if (third.ok) {
      assert.equal(third.account.id, first.account.id);
    }
  } finally {
    await store1.purgeScopeFromSupabaseAsync();
  }
});

test('AccountStore syncAccountFromClientAsync prevents unauthenticated takeover and OAuth spoofing', async () => {
  const scope = createIsolatedScope();
  const store = new AccountStore(scope);
  try {
    const reg = await store.registerAsync({
      displayName: 'Dono Legitimo',
      email: 'legitimo@live.com',
      password: 'ValidPassword#1',
    });
    assert.equal(reg.ok, true);
    if (!reg.ok) return;

    const takeoverAttempt = await store.syncAccountFromClientAsync({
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

    const originalLogin = await store.loginAsync({
      email: 'legitimo@live.com',
      password: 'ValidPassword#1',
    });
    assert.equal(originalLogin.ok, true);

    const validPasswordSync = await store.syncAccountFromClientAsync({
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

    const validSessionSync = await store.syncAccountFromClientAsync({
      account: {
        email: 'legitimo@live.com',
        displayName: 'Dono Legitimo Sessao',
      },
      authenticatedUserId: reg.account.id,
    });
    assert.equal(validSessionSync.ok, true);

    const oauthSpoof = await store.syncAccountFromClientAsync({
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
    await store.purgeScopeFromSupabaseAsync();
  }
});

test('AccountStore registerAsync prevents race conditions on 50 concurrent identical registrations and enforces per-user session caps', async () => {
  const scope = createIsolatedScope();
  const store = new AccountStore(scope);
  try {
    const attempts = await Promise.all(
      Array.from({ length: 50 }, (_, idx) =>
        store.registerAsync({
          displayName: `Concorrente ${idx}`,
          email: 'race.condition@live.com',
          password: 'RacePassword#2026',
        }),
      ),
    );

    const successes = attempts.filter((r) => r.ok);
    const conflicts = attempts.filter((r) => !r.ok && r.statusCode === 409);
    assert.equal(successes.length, 1, 'Exactly 1 concurrent registration must succeed');
    assert.equal(conflicts.length, 49, 'All 49 concurrent duplicate attempts must fail with 409');
    assert.equal(store.getDiagnostics().totalAccounts, 1);

    for (let i = 0; i < 20; i++) {
      const loginRes = await store.loginAsync({
        email: 'race.condition@live.com',
        password: 'RacePassword#2026',
      });
      assert.equal(loginRes.ok, true);
    }
    assert.ok(
      store.getDiagnostics().activeSessions <= 15,
      'Per-user active sessions must be capped at 15',
    );
  } finally {
    await store.purgeScopeFromSupabaseAsync();
  }
});

test('AccountStore supports profile editing, password change, password recovery, account deletion, and fails safely when Supabase is unavailable', async () => {
  const scope = createIsolatedScope();
  const store = new AccountStore(scope);
  try {
    const reg = await store.registerAsync({
      displayName: 'Canal Original',
      email: 'ciclo@live.com',
      password: 'SenhaInicial#1',
    });
    assert.equal(reg.ok, true);
    if (!reg.ok) return;

    // 1. Update profile displayName in Supabase
    const profRes = await store.updateProfileAsync(reg.account.id, { displayName: 'Canal Editado Pro' });
    assert.equal(profRes.ok, true);
    if (profRes.ok) {
      assert.equal(profRes.account.displayName, 'Canal Editado Pro');
    }

    // 2. Change password with wrong current password fails with 401
    const badChange = await store.changePasswordAsync(reg.account.id, {
      currentPassword: 'WrongPassword',
      newPassword: 'NovaSenha#2',
    });
    assert.equal(badChange.ok, false);
    if (!badChange.ok) assert.equal(badChange.statusCode, 401);

    // 3. Change password with valid current password succeeds in Supabase
    const goodChange = await store.changePasswordAsync(reg.account.id, {
      currentPassword: 'SenhaInicial#1',
      newPassword: 'NovaSenha#2',
    });
    assert.equal(goodChange.ok, true);

    // 4. Unauthenticated password recovery with only email + displayName (wrong or matching) MUST be blocked with 403 (VULN-01)
    const badRecover = await store.recoverPasswordAsync({
      email: 'ciclo@live.com',
      displayName: 'Nome Errado',
      newPassword: 'SenhaRecuperada#3',
    });
    assert.equal(badRecover.ok, false);
    if (!badRecover.ok) assert.equal(badRecover.statusCode, 403);

    const noTokenRecover = await store.recoverPasswordAsync({
      email: 'ciclo@live.com',
      displayName: 'Canal Editado Pro',
      newPassword: 'SenhaRecuperada#3',
    });
    assert.equal(noTokenRecover.ok, false);
    if (!noTokenRecover.ok) assert.equal(noTokenRecover.statusCode, 403);

    // Original session from changePassword remains valid because unauthenticated recovery was blocked
    assert.equal(await store.authenticateBearerHeaderAsync(`Bearer ${reg.token}`), null);
    assert.equal(
      (await store.authenticateBearerHeaderAsync(`Bearer ${goodChange.ok ? goodChange.token : ''}`))?.displayName,
      'Canal Editado Pro',
    );

    // 5b. Unauthenticated password recovery targeting an admin email MUST be blocked with 403
    const adminRecoverBlocked = await store.recoverPasswordAsync({
      email: 'bottaraujoalisson@gmail.com',
      displayName: 'Admin Master',
      newPassword: 'HackedAdminPassword#99',
    });
    assert.equal(adminRecoverBlocked.ok, false);
    if (!adminRecoverBlocked.ok) {
      assert.equal(adminRecoverBlocked.statusCode, 403);
    }

    // 5c. Per-account brute-force protection blocks repeated recovery attempts on the same target email
    for (let i = 0; i < 5; i += 1) {
      assert.equal(store.checkAccountBruteForceLimit('recover_acct', 'Target.User@Live.com', 5), true);
    }
    assert.equal(store.checkAccountBruteForceLimit('recover_acct', 'target.user@live.com', 5), false);

    // 6. When Supabase is unavailable, operations return 503 and do NOT fake local saves
    setSupabaseUnavailableForTesting(true);
    try {
      const blockedReg = await store.registerAsync({
        displayName: 'Sem Banco',
        email: 'offline@live.com',
        password: 'OfflinePassword#1',
      });
      assert.equal(blockedReg.ok, false);
      if (!blockedReg.ok) {
        assert.equal(blockedReg.statusCode, 503);
      }
      assert.equal(store.getDiagnostics().totalAccounts, 1, 'Offline registration must not mutate store');
    } finally {
      setSupabaseUnavailableForTesting(false);
    }

    // 7. Delete account permanently removes user and sessions from Supabase
    const delRes = await store.deleteAccountAsync(reg.account.id);
    assert.equal(delRes.ok, true);
    assert.equal(store.getDiagnostics().totalAccounts, 0);
    assert.equal(store.getDiagnostics().activeSessions, 0);
    assert.equal(await store.verifyAccountExistsInSupabaseAsync(reg.account.id), null);
  } finally {
    setSupabaseUnavailableForTesting(false);
    await store.purgeScopeFromSupabaseAsync();
  }
});

test('AccountStore grants admins unlimitedAccess, zero-balance live billing bypass, and 15m sync token TTL', async () => {
  const scope = createIsolatedScope();
  const store = new AccountStore(scope);
  try {
    const adminReg = await store.registerAsync({
      displayName: 'Admin Master',
      email: 'bottaraujoalisson@gmail.com',
      password: 'AdminPassword#2026',
    });
    const userReg = await store.registerAsync({
      displayName: 'Criador Comum',
      email: 'comum@live.com',
      password: 'UserPassword#2026',
    });
    assert.equal(adminReg.ok, true);
    assert.equal(userReg.ok, true);
    if (!adminReg.ok || !userReg.ok) return;

    assert.equal(adminReg.account.isAdmin, true);
    assert.equal(adminReg.account.unlimitedAccess, true);
    assert.equal(userReg.account.isAdmin, undefined);
    assert.equal(userReg.account.unlimitedAccess, undefined);

    // Zero out both wallets administratively to test behavior at 0s balance
    await store.adjustUserTimeAdminAsync(adminReg.account.id, {
      deltaSeconds: -adminReg.account.timeWallet.availableSeconds,
      reason: 'Teste saldo zero admin',
      actorEmail: 'test@suite.local',
    });
    await store.adjustUserTimeAdminAsync(userReg.account.id, {
      deltaSeconds: -userReg.account.timeWallet.availableSeconds,
      reason: 'Teste saldo zero usuario',
      actorEmail: 'test@suite.local',
    });

    // Regular user cannot start with 0s
    const userBlocked = await store.startLiveBillingSessionAsync(userReg.account.id, {
      sessionId: 'sess_u_zero',
      tiktokUsername: 'user_canal',
      roomId: 'room_1',
    });
    assert.equal(userBlocked.ok, false);
    if (!userBlocked.ok) assert.equal(userBlocked.statusCode, 403);

    // Admin starts, heartbeats, pauses, and ends freely even at 0s balance
    const adminStarted = await store.startLiveBillingSessionAsync(adminReg.account.id, {
      sessionId: 'sess_adm_zero',
      tiktokUsername: 'admin_canal',
      roomId: 'room_adm',
    });
    assert.equal(adminStarted.ok, true);
    const hb = await store.heartbeatLiveBillingSessionAsync(adminReg.account.id, {
      isUpstreamHealthy: true,
      roomId: 'room_adm',
    });
    assert.equal(hb.ok, true);
    if (hb.ok) {
      assert.equal(hb.exhausted, false);
      assert.equal(hb.billedDeltaSeconds, 0);
      assert.equal(hb.account.isAdmin, true);
      assert.equal(hb.account.unlimitedAccess, true);
    }

    // Sync token stays valid for 14 minutes (15m TTL)
    const t0 = 1_750_000_000_000;
    const issued = store.issueLiveSyncToken({
      userId: adminReg.account.id,
      username: 'admin_canal',
      roomId: 'room_99',
      now: t0,
    });
    assert.equal(
      store.verifyLiveSyncToken(issued.token, adminReg.account.id, 'admin_canal', t0 + 14 * 60 * 1000).ok,
      true,
    );
    assert.equal(
      store.verifyLiveSyncToken(issued.token, adminReg.account.id, 'admin_canal', t0 + 16 * 60 * 1000).ok,
      false,
    );
  } finally {
    await store.purgeScopeFromSupabaseAsync();
  }
});

test('AccountStore prevents race conditions on simultaneous profile binding and maintains permanent hour audit history on add/remove/zero', async () => {
  const scope = createIsolatedScope();
  const store = new AccountStore(scope);
  try {
    // 1. Register 15 accounts and fire simultaneous bindTikTokAccountAsync for the exact same profile
    const registeredIds: string[] = [];
    for (let i = 0; i < 15; i += 1) {
      const reg = await store.registerAsync({
        displayName: `Concorrente ${i}`,
        email: `race.${i}@live.com`,
        password: 'RacePassword#2026',
      });
      assert.equal(reg.ok, true);
      if (reg.ok) registeredIds.push(reg.account.id);
    }

    const bindResults = await Promise.all(
      registeredIds.map((uid) =>
        store.bindTikTokAccountAsync(uid, '@perfil_disputado', false, 1_750_100_000_000),
      ),
    );
    const winners = bindResults.filter((r) => r.ok);
    const losers = bindResults.filter((r) => !r.ok);
    assert.equal(winners.length, 1, 'Exactly one concurrent caller must win exclusive binding');
    assert.equal(losers.length, 14, 'All other 14 concurrent callers must be rejected atomically');
    for (const loser of losers) {
      if (!loser.ok) {
        assert.equal(loser.statusCode, 409);
        assert.equal(
          loser.error,
          'Este perfil já está vinculado a outra conta e não pode ser vinculado novamente.',
        );
      }
    }

    // 2. Test Admin Hours Management: Add (+), Remove (-), Zero (0) with permanent audit history & idempotency
    const targetUserId = registeredIds[0]!;
    const initialAccount = store.getAccountById(targetUserId)!;
    const initialSeconds = initialAccount.timeWallet.availableSeconds;
    const initialAuditLen = initialAccount.timeWallet.auditLogs.length;

    // Add 2 hours (+7200s) with idempotency key
    const addRes = await store.adjustUserTimeAdminAsync(targetUserId, {
      deltaSeconds: 7200,
      operation: 'add',
      reason: 'Bônus administrativo de parceria',
      actorEmail: 'admin@leveluplive.com',
      idempotencyKey: 'idem_add_001',
    });
    assert.equal(addRes.ok, true);
    if (!addRes.ok) return;
    assert.equal(addRes.account.timeWallet.availableSeconds, initialSeconds + 7200);
    const addEntry = addRes.account.timeWallet.auditLogs[0]!;
    assert.equal(addEntry.action, 'admin_adjustment');
    assert.equal(addEntry.balanceBeforeSeconds, initialSeconds);
    assert.equal(addEntry.deltaSeconds, 7200);
    assert.equal(addEntry.balanceAfterSeconds, initialSeconds + 7200);
    assert.equal(addEntry.actor, 'admin@leveluplive.com');
    assert.equal(addEntry.reason, 'Bônus administrativo de parceria');

    // Duplicate call with same idempotencyKey must NOT double-apply
    const dupRes = await store.adjustUserTimeAdminAsync(targetUserId, {
      deltaSeconds: 7200,
      operation: 'add',
      reason: 'Bônus administrativo de parceria',
      actorEmail: 'admin@leveluplive.com',
      idempotencyKey: 'idem_add_001',
    });
    assert.equal(dupRes.ok, true);
    if (dupRes.ok) {
      assert.equal(dupRes.account.timeWallet.availableSeconds, initialSeconds + 7200);
      assert.equal(dupRes.account.timeWallet.auditLogs.length, initialAuditLen + 1);
    }

    // Remove 30 minutes (-1800s)
    const removeRes = await store.adjustUserTimeAdminAsync(targetUserId, {
      deltaSeconds: -1800,
      operation: 'remove',
      reason: 'Estorno parcial de horas',
      actorEmail: 'admin@leveluplive.com',
      idempotencyKey: 'idem_rem_002',
    });
    assert.equal(removeRes.ok, true);
    if (!removeRes.ok) return;
    const expectedAfterRemove = initialSeconds + 7200 - 1800;
    assert.equal(removeRes.account.timeWallet.availableSeconds, expectedAfterRemove);
    const removeEntry = removeRes.account.timeWallet.auditLogs[0]!;
    assert.equal(removeEntry.balanceBeforeSeconds, initialSeconds + 7200);
    assert.equal(removeEntry.deltaSeconds, -1800);
    assert.equal(removeEntry.balanceAfterSeconds, expectedAfterRemove);

    // Zero all hours (admin_zero) — balance becomes 0 AND permanent audit history is preserved
    const zeroRes = await store.zeroUserTimeAdminAsync(targetUserId, {
      reason: 'Encerramento de ciclo promocional',
      actorEmail: 'admin@leveluplive.com',
      idempotencyKey: 'idem_zero_003',
    });
    assert.equal(zeroRes.ok, true);
    if (!zeroRes.ok) return;
    assert.equal(zeroRes.account.timeWallet.availableSeconds, 0);
    assert.equal(
      zeroRes.account.timeWallet.auditLogs.length,
      initialAuditLen + 3,
      'Zeroing hours must NEVER erase prior audit history',
    );
    const zeroEntry = zeroRes.account.timeWallet.auditLogs[0]!;
    assert.equal(zeroEntry.action, 'admin_zero');
    assert.equal(zeroEntry.balanceBeforeSeconds, expectedAfterRemove);
    assert.equal(zeroEntry.deltaSeconds, -expectedAfterRemove);
    assert.equal(zeroEntry.balanceAfterSeconds, 0);
    assert.equal(zeroEntry.actor, 'admin@leveluplive.com');
    assert.equal(zeroEntry.reason, 'Encerramento de ciclo promocional');

    // Concurrent wallet adjustments serialize cleanly without lost updates
    await Promise.all(
      Array.from({ length: 10 }, (_, idx) =>
        store.adjustUserTimeAdminAsync(targetUserId, {
          deltaSeconds: 600,
          operation: 'add',
          reason: `Crédito concorrente #${idx + 1}`,
          actorEmail: 'admin@leveluplive.com',
          idempotencyKey: `conc_credit_${idx + 1}`,
        }),
      ),
    );
    const finalAcc = store.getAccountById(targetUserId)!;
    assert.equal(finalAcc.timeWallet.availableSeconds, 10 * 600);
    assert.equal(finalAcc.timeWallet.auditLogs.length, initialAuditLen + 13);
  } finally {
    await store.purgeScopeFromSupabaseAsync();
  }
});

test('AccountStore persists Battle TikTok weekly & daily rankings strictly per accountId, preserves them across @handle changes, and isolates accounts even when reusing a released @handle', async () => {
  const scope = createIsolatedScope();
  const store = new AccountStore(scope);
  try {
    const regA = await store.registerAsync({
      displayName: 'Streamer Semanal A',
      email: 'semanal.btt@live.com',
      password: 'WeeklyPassword#2026',
    });
    assert.equal(regA.ok, true);
    if (!regA.ok) return;

    const uidA = regA.account.id;
    const nowMs = Date.now();

    // Even WITHOUT a bound TikTok @handle, getting and syncing rankings works strictly by accountId!
    const weekRes0 = await store.getBattleTikTokWeeklyTopAsync(uidA, nowMs);
    assert.equal(weekRes0.ok, true);
    if (!weekRes0.ok) return;
    assert.equal(weekRes0.accountId, uidA);
    assert.equal(weekRes0.boundUsername, null);
    assert.equal(weekRes0.weeklyTop.accountId, uidA);
    assert.equal(weekRes0.weeklyTop.topCoinsWinner, null);

    const syncUnbound = await store.syncBattleTikTokWeeklyTopAsync(
      uidA,
      {
        weekKey: weekRes0.weekKey,
        accountId: uidA,
        coinsWinnersByUser: {
          gaby: { userKey: 'gaby', nickname: 'Gaby', avatarUrl: null, wins: 3 },
        },
        likesWinnersByUser: {
          davi: { userKey: 'davi', nickname: 'Davi', avatarUrl: null, wins: 4 },
        },
        biggestGift: {
          userKey: 'gaby',
          nickname: 'Gaby',
          avatarUrl: null,
          giftName: 'Leão',
          giftImageUrl: null,
          coins: 29999,
        },
        biggestCombo: {
          userKey: 'davi',
          nickname: 'Davi',
          avatarUrl: null,
          giftName: 'Rosa',
          giftImageUrl: null,
          comboCount: 88,
        },
        creditedRoundKeys: ['r1', 'r2'],
      },
      uidA,
      nowMs + 1000,
      {
        dayKey: weekRes0.dailyState.dayKey,
        accountId: uidA,
        roundNumber: 5,
        topCoinsWinner: { userKey: 'gaby', nickname: 'Gaby', avatarUrl: null, wins: 2 },
        biggestGift: {
          userKey: 'gaby',
          nickname: 'Gaby',
          avatarUrl: null,
          giftName: 'Coroa',
          giftImageUrl: null,
          coins: 500,
        },
      },
    );
    assert.equal(syncUnbound.ok, true);
    if (!syncUnbound.ok) return;
    assert.equal(syncUnbound.accountId, uidA);
    assert.equal(syncUnbound.weeklyTop.accountId, uidA);
    assert.equal(syncUnbound.weeklyTop.topCoinsWinner?.userKey, 'gaby');
    assert.equal(syncUnbound.weeklyTop.topCoinsWinner?.wins, 3);
    assert.equal(syncUnbound.weeklyTop.topLikesWinner?.userKey, 'davi');
    assert.equal(syncUnbound.weeklyTop.biggestGift?.coins, 29999);
    assert.equal(syncUnbound.weeklyTop.biggestCombo?.comboCount, 88);
    assert.equal(syncUnbound.dailyState.accountId, uidA);
    assert.equal(syncUnbound.dailyState.roundNumber, 5);
    assert.equal(syncUnbound.dailyState.topCoinsWinner?.userKey, 'gaby');

    // Mismatched expectedAccountId is strictly rejected with 409
    const mismatch = await store.syncBattleTikTokWeeklyTopAsync(
      uidA,
      syncUnbound.weeklyTop,
      'usr_another_person',
      nowMs + 2000,
    );
    assert.equal(mismatch.ok, false);
    if (!mismatch.ok) assert.equal(mismatch.statusCode, 409);

    // Monotonic merge preserves higher gift while adding higher combo
    const sync2 = await store.syncBattleTikTokWeeklyTopAsync(
      uidA,
      {
        weekKey: weekRes0.weekKey,
        accountId: uidA,
        biggestGift: {
          userKey: 'outro',
          nickname: 'Outro',
          avatarUrl: null,
          giftName: 'Rosa',
          giftImageUrl: null,
          coins: 10,
        },
        biggestCombo: {
          userKey: 'davi',
          nickname: 'Davi',
          avatarUrl: null,
          giftName: 'Rosa',
          giftImageUrl: null,
          comboCount: 120,
        },
        creditedRoundKeys: ['r3'],
      },
      uidA,
      nowMs + 3000,
    );
    assert.equal(sync2.ok, true);
    if (!sync2.ok) return;
    assert.equal(sync2.weeklyTop.biggestGift?.coins, 29999);
    assert.equal(sync2.weeklyTop.biggestCombo?.comboCount, 120);

    // Bind initial @canal_alpha -> rankings remain intact
    const bind1 = await store.bindTikTokAccountAsync(uidA, '@canal_alpha', false, nowMs + 3500);
    assert.equal(bind1.ok, true);
    if (!bind1.ok) return;
    assert.equal(bind1.weeklyProgressReset, false);

    // Changing @handle to @canal_beta PRESERVES both weekly and daily rankings (linked to accountId, NOT @handle!)
    const bind2 = await store.bindTikTokAccountAsync(uidA, '@canal_beta', false, nowMs + 4000);
    assert.equal(bind2.ok, true);
    if (!bind2.ok) return;
    assert.equal(bind2.weeklyProgressReset, false);
    assert.equal(bind2.account.metrics.battleTikTokWeeklyTop?.topCoinsWinner?.userKey, 'gaby');
    assert.equal(bind2.account.metrics.battleTikTokWeeklyTop?.biggestGift?.coins, 29999);
    assert.equal(bind2.account.metrics.battleTikTokDailyState?.roundNumber, 5);

    const weekAfterSwitch = await store.getBattleTikTokWeeklyTopAsync(uidA, nowMs + 5000);
    assert.equal(weekAfterSwitch.ok, true);
    if (!weekAfterSwitch.ok) return;
    assert.equal(weekAfterSwitch.accountId, uidA);
    assert.equal(weekAfterSwitch.boundUsername, 'canal_beta');
    assert.equal(weekAfterSwitch.weeklyTop.topCoinsWinner?.userKey, 'gaby');
    assert.equal(weekAfterSwitch.weeklyTop.topLikesWinner?.userKey, 'davi');
    assert.equal(weekAfterSwitch.weeklyTop.biggestGift?.coins, 29999);
    assert.equal(weekAfterSwitch.weeklyTop.biggestCombo?.comboCount, 120);
    assert.equal(weekAfterSwitch.dailyState.roundNumber, 5);

    // Register Account B and bind the released @canal_alpha -> Account B starts completely clean (zero cross-account leak)
    const regB = await store.registerAsync({
      displayName: 'Streamer Semanal B',
      email: 'semanal.b.btt@live.com',
      password: 'WeeklyPasswordB#2026',
    });
    assert.equal(regB.ok, true);
    if (!regB.ok) return;
    const uidB = regB.account.id;

    const bindB = await store.bindTikTokAccountAsync(uidB, '@canal_alpha', false, nowMs + 5500);
    assert.equal(bindB.ok, true);
    const weekB = await store.getBattleTikTokWeeklyTopAsync(uidB, nowMs + 6000);
    assert.equal(weekB.ok, true);
    if (!weekB.ok) return;
    assert.equal(weekB.accountId, uidB);
    assert.equal(weekB.weeklyTop.topCoinsWinner, null);
    assert.equal(weekB.weeklyTop.biggestGift, null);
    assert.equal(weekB.dailyState.roundNumber, 1);

    // Reload fresh store from Supabase -> Account A's rankings persist strictly under Account A's ID
    const reloaded = new AccountStore(scope);
    await reloaded.reloadFromSupabaseAsync();
    const fetchedA = await reloaded.getBattleTikTokWeeklyTopAsync(uidA, nowMs + 7000);
    assert.equal(fetchedA.ok, true);
    if (!fetchedA.ok) return;
    assert.equal(fetchedA.accountId, uidA);
    assert.equal(fetchedA.weeklyTop.topCoinsWinner?.userKey, 'gaby');
    assert.equal(fetchedA.weeklyTop.biggestCombo?.comboCount, 120);
    assert.equal(fetchedA.dailyState.roundNumber, 5);

    // Public live-capture lookup by accountId returns Account A's records directly
    const captureRecords = await reloaded.getPublicLiveCaptureRecordsAsync(
      { accountId: uidA },
      nowMs + 7500,
    );
    assert.equal(captureRecords.userId, uidA);
    assert.equal(captureRecords.weeklyTop?.topCoinsWinner?.userKey, 'gaby');
    assert.equal(captureRecords.dailyState?.roundNumber, 5);
  } finally {
    await store.purgeScopeFromSupabaseAsync();
  }
});

test('AccountStore.resetBattleTikTokRankingsAsync clears daily, weekly, or both scopes cleanly in Supabase without merge-back', async () => {
  const scope = createIsolatedScope();
  const store = new AccountStore(scope);
  const nowMs = Date.now();
  try {
    const reg = await store.registerAsync({
      displayName: 'Streamer Reset',
      email: 'reset.rank@live.com',
      password: 'ResetRank#2026',
    });
    assert.equal(reg.ok, true);
    if (!reg.ok) return;
    const uid = reg.account.id;

    const bindRes = await store.bindTikTokAccountAsync(uid, '@canal_reset', false, nowMs);
    assert.equal(bindRes.ok, true);

    const initial = await store.getBattleTikTokWeeklyTopAsync(uid, nowMs);
    assert.equal(initial.ok, true);
    if (!initial.ok) return;

    const seedWeeklyAndDaily = async (ts: number) => {
      const synced = await store.syncBattleTikTokWeeklyTopAsync(
        uid,
        {
          weekKey: initial.weekKey,
          accountId: uid,
          topCoinsWinner: { userKey: 'gaby', nickname: 'Gaby', avatarUrl: null, wins: 4 },
          topLikesWinner: { userKey: 'davi', nickname: 'Davi', avatarUrl: null, wins: 5 },
          coinsWinnersByUser: {
            gaby: { userKey: 'gaby', nickname: 'Gaby', avatarUrl: null, wins: 4, firstWinAt: ts - 5000 },
          },
          likesWinnersByUser: {
            davi: { userKey: 'davi', nickname: 'Davi', avatarUrl: null, wins: 5, firstWinAt: ts - 4000 },
          },
          biggestGift: {
            userKey: 'gaby',
            nickname: 'Gaby',
            avatarUrl: null,
            giftName: 'Leão',
            giftImageUrl: null,
            coins: 29999,
          },
          biggestCombo: {
            userKey: 'davi',
            nickname: 'Davi',
            avatarUrl: null,
            giftName: 'Rosa',
            giftImageUrl: null,
            comboCount: 75,
          },
          creditedRoundKeys: ['r1'],
        },
        uid,
        ts,
        {
          dayKey: initial.dailyState.dayKey,
          accountId: uid,
          roundNumber: 6,
          topCoinsWinner: { userKey: 'gaby', nickname: 'Gaby', avatarUrl: null, wins: 3 },
          topLikesWinner: { userKey: 'davi', nickname: 'Davi', avatarUrl: null, wins: 2 },
          roundCoinsChampion: { userKey: 'lucas', nickname: 'Lucas', avatarUrl: null, wins: 1 },
          roundLikesChampion: { userKey: 'ana', nickname: 'Ana', avatarUrl: null, wins: 1 },
          coinsWinsByUser: { gaby: 3, lucas: 1 },
          likesWinsByUser: { davi: 2, ana: 1 },
          biggestGift: {
            userKey: 'gaby',
            nickname: 'Gaby',
            avatarUrl: null,
            giftName: 'Coroa',
            giftImageUrl: null,
            coins: 500,
          },
          biggestCombo: {
            userKey: 'davi',
            nickname: 'Davi',
            avatarUrl: null,
            giftName: 'Rosa',
            giftImageUrl: null,
            comboCount: 30,
          },
        },
      );
      assert.equal(synced.ok, true);
    };

    // 1. Seed both daily and weekly, then reset ONLY daily -> daily cleared, weekly preserved
    await seedWeeklyAndDaily(nowMs + 1000);
    const resetDaily = await store.resetBattleTikTokRankingsAsync(uid, 'daily', nowMs + 2000);
    assert.equal(resetDaily.ok, true);
    if (!resetDaily.ok) return;
    assert.equal(resetDaily.scope, 'daily');
    assert.equal(resetDaily.dailyState.roundNumber, 1);
    assert.equal(resetDaily.dailyState.topCoinsWinner, null);
    assert.equal(resetDaily.dailyState.biggestGift, null);
    assert.equal(resetDaily.weeklyTop.topCoinsWinner?.userKey, 'gaby');
    assert.equal(resetDaily.weeklyTop.biggestGift?.coins, 29999);
    assert.equal(resetDaily.account.metrics.battleTikTokDailyState ?? null, null);
    assert.ok(resetDaily.account.metrics.battleTikTokWeeklyTop?.topCoinsWinner);

    // Verify persistence from a fresh reloaded store (forced fresh query from Supabase)
    const reload1 = new AccountStore(scope);
    await reload1.reloadFromSupabaseAsync();
    const fetchedAfterDaily = await reload1.getBattleTikTokWeeklyTopAsync(uid, nowMs + 2500);
    assert.equal(fetchedAfterDaily.ok, true);
    if (!fetchedAfterDaily.ok) return;
    assert.equal(fetchedAfterDaily.dailyState.topCoinsWinner, null);
    assert.equal(fetchedAfterDaily.dailyState.roundNumber, 1);
    assert.equal(fetchedAfterDaily.weeklyTop.topCoinsWinner?.userKey, 'gaby');

    // 2. Re-seed daily, then reset ONLY weekly -> weekly cleared, daily preserved
    await seedWeeklyAndDaily(nowMs + 3000);
    const resetWeekly = await store.resetBattleTikTokRankingsAsync(uid, 'weekly', nowMs + 4000);
    assert.equal(resetWeekly.ok, true);
    if (!resetWeekly.ok) return;
    assert.equal(resetWeekly.scope, 'weekly');
    assert.equal(resetWeekly.weeklyTop.topCoinsWinner, null);
    assert.equal(resetWeekly.weeklyTop.topLikesWinner, null);
    assert.equal(resetWeekly.weeklyTop.biggestGift, null);
    assert.equal(resetWeekly.weeklyTop.biggestCombo, null);
    assert.equal(resetWeekly.dailyState.roundNumber, 6);
    assert.equal(resetWeekly.dailyState.topCoinsWinner?.userKey, 'gaby');
    assert.equal(resetWeekly.account.metrics.battleTikTokWeeklyTop ?? null, null);
    assert.ok(resetWeekly.account.metrics.battleTikTokDailyState?.topCoinsWinner);

    // 3. Re-seed both, then reset BOTH -> daily and weekly completely cleared & persisted
    await seedWeeklyAndDaily(nowMs + 5000);
    const resetBoth = await store.resetBattleTikTokRankingsAsync(uid, 'both', nowMs + 6000);
    assert.equal(resetBoth.ok, true);
    if (!resetBoth.ok) return;
    assert.equal(resetBoth.scope, 'both');
    assert.equal(resetBoth.dailyState.roundNumber, 1);
    assert.equal(resetBoth.dailyState.topCoinsWinner, null);
    assert.equal(resetBoth.weeklyTop.topCoinsWinner, null);
    assert.equal(resetBoth.weeklyTop.biggestGift, null);
    assert.equal(resetBoth.account.metrics.battleTikTokDailyState ?? null, null);
    assert.equal(resetBoth.account.metrics.battleTikTokWeeklyTop ?? null, null);

    const reload2 = new AccountStore(scope);
    await reload2.reloadFromSupabaseAsync();
    const fetchedAfterBoth = await reload2.getBattleTikTokWeeklyTopAsync(uid, nowMs + 6500);
    assert.equal(fetchedAfterBoth.ok, true);
    if (!fetchedAfterBoth.ok) return;
    assert.equal(fetchedAfterBoth.dailyState.topCoinsWinner, null);
    assert.equal(fetchedAfterBoth.weeklyTop.topCoinsWinner, null);
  } finally {
    await store.purgeScopeFromSupabaseAsync();
  }
});

test('AccountStore grants 1h free LIVE signup bonus strictly once per account/email/OpenID and resists concurrency or delete+re-register abuse', async () => {
  const scope = createIsolatedScope();
  const store = new AccountStore(scope);
  try {
    // 1. Brand-new email registration receives exactly 1h (3600s) bonus independently of paid wallet
    const reg = await store.registerAsync({
      displayName: 'Streamer Novo',
      email: 'bonus.primeiro@live.com',
      password: 'StrongPassword#2026',
    });
    assert.equal(reg.ok, true);
    if (!reg.ok) return;
    assert.equal(reg.signupBonusGranted, true);
    assert.equal(reg.account.timeWallet.availableSeconds, 3600);
    assert.equal(reg.account.timeWallet.totalGrantedSeconds, 3600);
    assert.ok(reg.account.timeWallet.freeTrialGrantedAt !== null);
    assert.equal(reg.account.timeWallet.auditLogs[0]?.action, 'signup_bonus');
    assert.equal(reg.account.metrics.wallet?.balance ?? 0, 0);

    // 2. Subsequent login does NOT grant another bonus
    const login = await store.loginAsync({
      email: 'bonus.primeiro@live.com',
      password: 'StrongPassword#2026',
    });
    assert.equal(login.ok, true);
    if (!login.ok) return;
    assert.equal(login.signupBonusGranted, false);
    assert.equal(login.account.timeWallet.availableSeconds, 3600);

    // 3. Delete account and re-register the SAME email -> bonus MUST NOT be granted a second time
    const del = await store.deleteAccountAsync(reg.account.id);
    assert.equal(del.ok, true);

    const reReg = await store.registerAsync({
      displayName: 'Streamer Reincidente',
      email: 'BONUS.PRIMEIRO@live.com',
      password: 'StrongPassword#2026',
    });
    assert.equal(reReg.ok, true);
    if (!reReg.ok) return;
    assert.equal(reReg.signupBonusGranted, false);
    assert.equal(reReg.account.timeWallet.availableSeconds, 0);

    // 4. Simultaneous TikTok OAuth logins for the same OpenID grant the 1h bonus strictly once
    const ttConcurrent = await Promise.all(
      Array.from({ length: 10 }, () =>
        store.loginWithTikTokAsync({
          openId: 'tt_concurrent_bonus_001',
          displayName: 'Criador TikTok',
        }),
      ),
    );
    const ttSuccess = ttConcurrent.filter((r) => r.ok);
    assert.equal(ttSuccess.length, 10);
    const grantedCount = ttSuccess.filter((r) => r.ok && r.signupBonusGranted === true).length;
    assert.equal(grantedCount, 1, 'Exactly 1 concurrent TikTok OAuth signup must grant bonus');
    const firstTt = ttSuccess[0];
    if (firstTt && firstTt.ok) {
      assert.equal(store.getAccountById(firstTt.account.id)?.timeWallet.availableSeconds, 3600);
      // Deleting TikTok account & logging in again with same OpenID must NOT grant a second bonus
      await store.deleteAccountAsync(firstTt.account.id);
      const ttAgain = await store.loginWithTikTokAsync({
        openId: 'tt_concurrent_bonus_001',
        displayName: 'Criador TikTok',
      });
      assert.equal(ttAgain.ok, true);
      if (ttAgain.ok) {
        assert.equal(ttAgain.signupBonusGranted, false);
        assert.equal(ttAgain.account.timeWallet.availableSeconds, 0);
      }
    }
  } finally {
    await store.purgeScopeFromSupabaseAsync();
  }
});




