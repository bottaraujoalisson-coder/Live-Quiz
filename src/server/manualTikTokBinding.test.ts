import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { AccountStore } from './accountStore.ts';
import { createServerRuntime } from '../../server.ts';

function makeScope(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

test('Unbound regular user starts blank, requires confirmation to bind once, becomes permanently locked, and preserves @ on next OAuth login', () => {
  const scope = makeScope('manual_bind_store');
  const store = new AccountStore(scope);

  // 1. User logs in via TikTok basic scope (no @username returned) -> starts completely blank
  const login = store.loginWithTikTok({
    openId: `open_user_${scope}`,
    displayName: 'Streamer Novo',
    username: undefined,
    usernameMissing: true,
  });
  assert.equal(login.ok, true);
  if (!login.ok) return;

  assert.equal(login.account.tiktokUsername, undefined);
  assert.equal(login.account.tiktokBinding?.username || '', '');
  assert.equal(login.account.settings.tiktokUsername, '');

  // Cannot connect before binding a @
  const preBindConnect = store.canConnectTikTokUsername(login.account.id, 'streamer_real');
  assert.equal(preBindConnect.ok, false);
  if (!preBindConnect.ok) {
    assert.equal(preBindConnect.statusCode, 403);
  }

  // 2. Trying to bind without explicit confirmation checkbox -> 400
  const unconfirmed = store.bindTikTokAccount(login.account.id, 'streamer_real', false);
  assert.equal(unconfirmed.ok, false);
  if (!unconfirmed.ok) {
    assert.equal(unconfirmed.statusCode, 400);
    assert.equal(unconfirmed.code, 'CONFIRMATION_REQUIRED');
  }

  // 3. Binding WITH confirmation succeeds once
  const bound = store.bindTikTokAccount(login.account.id, '@streamer_real', true);
  assert.equal(bound.ok, true);
  if (!bound.ok) return;
  assert.equal(bound.account.tiktokUsername, 'streamer_real');
  assert.equal(bound.account.settings.tiktokUsername, 'streamer_real');
  assert.equal(bound.account.tiktokBinding?.username, 'streamer_real');
  assert.equal(bound.account.tiktokBinding?.lockedPermanent, true);
  assert.equal(Boolean(bound.account.tiktokUsernameMissing), false);

  // 4. Attempting to change @ again is permanently blocked (403 + support message)
  const secondBind = store.bindTikTokAccount(login.account.id, 'outro_arroba', true);
  assert.equal(secondBind.ok, false);
  if (!secondBind.ok) {
    assert.equal(secondBind.statusCode, 403);
    assert.equal(secondBind.code, 'TIKTOK_HANDLE_LOCKED');
    assert.match(secondBind.error, /suporte/i);
  }

  // 5. Attempting to overwrite @ via updateSettings is stripped/ignored
  const settingsAttempt = store.updateSettings(login.account.id, {
    tiktokUsername: 'bypass_attempt',
    broadcastTitle: 'Live Oficial',
  });
  assert.ok(settingsAttempt);
  assert.equal(settingsAttempt.tiktokUsername, 'streamer_real');
  assert.equal(settingsAttempt.settings.tiktokUsername, 'streamer_real');
  assert.equal(settingsAttempt.settings.broadcastTitle, 'Live Oficial');

  // 6. Returning TikTok OAuth login (without @username in basic scope) preserves the manually bound @
  const returning = store.loginWithTikTok({
    openId: `open_user_${scope}`,
    displayName: 'Streamer Novo Atualizado',
    username: undefined,
    usernameMissing: true,
  });
  assert.equal(returning.ok, true);
  if (!returning.ok) return;
  assert.equal(returning.account.tiktokUsername, 'streamer_real');
  assert.equal(returning.account.settings.tiktokUsername, 'streamer_real');
  assert.equal(Boolean(returning.account.tiktokUsernameMissing), false);

  // 7. Can connect ONLY with the bound @
  assert.equal(store.canConnectTikTokUsername(login.account.id, 'streamer_real').ok, true);
  assert.equal(store.canConnectTikTokUsername(login.account.id, 'outro_canal').ok, false);
});

test('HTTP manual @ binding, exclusivity, admin unlimited changes, and Auditoria ADM user @ editing', async () => {
  const scope = makeScope('manual_bind_http');
  const prevAdminOpenIds = process.env.ADMIN_TIKTOK_OPEN_IDS;
  const adminOpenId = `open_admin_${scope}`;
  process.env.ADMIN_TIKTOK_OPEN_IDS = adminOpenId;

  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (urlStr.includes('.supabase.co/rest/v1/')) {
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return originalFetch(input, init);
  }) as typeof fetch;

  const runtime = await createServerRuntime({
    port: 0,
    storageDir: scope,
    skipFrontend: true,
    skipDatabaseHydration: true,
  });
  await new Promise<void>((resolve) => runtime.server.listen(0, '127.0.0.1', () => resolve()));
  const addr = runtime.server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // Seed 2 regular unbound users and 1 admin user via async Supabase-persisted login
    const userA = await runtime.accountStore.loginWithTikTokAsync({
      openId: `open_a_${scope}`,
      displayName: 'Criador A',
      username: undefined,
      usernameMissing: true,
    });
    const userB = await runtime.accountStore.loginWithTikTokAsync({
      openId: `open_b_${scope}`,
      displayName: 'Criador B',
      username: undefined,
      usernameMissing: true,
    });
    const admin = await runtime.accountStore.loginWithTikTokAsync({
      openId: adminOpenId,
      displayName: 'Admin Master',
      username: undefined,
      usernameMissing: true,
    });
    assert.equal(userA.ok, true);
    assert.equal(userB.ok, true);
    assert.equal(admin.ok, true);
    if (!userA.ok || !userB.ok || !admin.ok) return;

    // 1. Regular user A cannot sync or connect before binding @
    const preSyncRes = await fetch(`${baseUrl}/api/tiktok/sync-validate`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${userA.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ username: 'criador_alpha' }),
    });
    assert.equal(preSyncRes.status, 403);
    const preSyncBody = (await preSyncRes.json()) as { code?: string; error?: { code?: string } };
    assert.equal(preSyncBody.code ?? preSyncBody.error?.code, 'TIKTOK_BINDING_REQUIRED');

    // 2. Regular user A rejected without confirmedPermanentLock
    const noConfirmRes = await fetch(`${baseUrl}/api/account/tiktok-binding`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${userA.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ username: 'criador_alpha', confirmedPermanentLock: false }),
    });
    assert.equal(noConfirmRes.status, 400);

    // 3. Regular user A binds @criador_alpha with confirmation
    const bindARes = await fetch(`${baseUrl}/api/account/tiktok-binding`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${userA.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ username: '@criador_alpha', confirmedPermanentLock: true }),
    });
    assert.equal(bindARes.status, 200);
    const bindABody = (await bindARes.json()) as {
      ok?: boolean;
      account?: { tiktokUsername?: string; settings?: { tiktokUsername?: string } };
    };
    assert.equal(bindABody.ok, true);
    assert.equal(bindABody.account?.tiktokUsername, 'criador_alpha');
    assert.equal(bindABody.account?.settings?.tiktokUsername, 'criador_alpha');

    // 4. Regular user A cannot change @ again
    const rebindARes = await fetch(`${baseUrl}/api/account/tiktok-binding`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${userA.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ username: 'criador_alpha_2', confirmedPermanentLock: true }),
    });
    assert.equal(rebindARes.status, 403);
    const rebindABody = (await rebindARes.json()) as { code?: string; error?: string };
    assert.equal(rebindABody.code, 'TIKTOK_HANDLE_LOCKED');
    assert.match(rebindABody.error || '', /suporte/i);

    // 5. Regular user B cannot steal @criador_alpha (409)
    const stealRes = await fetch(`${baseUrl}/api/account/tiktok-binding`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${userB.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ username: 'criador_alpha', confirmedPermanentLock: true }),
    });
    assert.equal(stealRes.status, 409);

    // 6. Admin can change @ unlimited times WITHOUT confirmation, and even test any handle without stealing user A's lock
    for (const nextHandle of ['adm_teste_1', 'adm_teste_2', 'criador_alpha', 'adm_teste_3']) {
      const admRes: Response = await originalFetch(`${baseUrl}/api/account/tiktok-binding`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${admin.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ username: nextHandle, confirmedPermanentLock: false }),
      });
      assert.equal(admRes.status, 200, `Admin must freely switch to ${nextHandle}`);
      const admBody = (await admRes.json()) as { account?: { tiktokUsername?: string } };
      assert.equal(admBody.account?.tiktokUsername, nextHandle);
    }

    // Admin can connect to any @ without verification or lock
    assert.equal(runtime.accountStore.canConnectTikTokUsername(admin.account.id, 'qualquer_live').ok, true);

    // 7. Auditoria ADM route PUT /api/admin/accounts/:userId/tiktok-username rejects unauth (401) and non-admin (403)
    const unauthAdminEdit = await fetch(
      `${baseUrl}/api/admin/accounts/${encodeURIComponent(userA.account.id)}/tiktok-username`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tiktokUsername: 'novo_via_unauth' }),
      },
    );
    assert.equal(unauthAdminEdit.status, 401);

    const nonAdminEdit = await fetch(
      `${baseUrl}/api/admin/accounts/${encodeURIComponent(userA.account.id)}/tiktok-username`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${userB.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ tiktokUsername: 'novo_via_userb' }),
      },
    );
    assert.equal(nonAdminEdit.status, 403);

    // 8. Admin updates locked User A's @ from @criador_alpha -> @criador_corrigido via Auditoria ADM
    const adminEditRes = await fetch(
      `${baseUrl}/api/admin/accounts/${encodeURIComponent(userA.account.id)}/tiktok-username`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${admin.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          tiktokUsername: '@criador_corrigido',
          reason: 'Correção de erro de digitação via suporte',
        }),
      },
    );
    assert.equal(adminEditRes.status, 200);
    const adminEditBody = (await adminEditRes.json()) as {
      ok?: boolean;
      previousUsername?: string | null;
      newUsername?: string | null;
      account?: {
        tiktokUsername?: string;
        tiktokBinding?: { source?: string; lockedPermanent?: boolean; updatedByAdminEmail?: string };
      };
    };
    assert.equal(adminEditBody.ok, true);
    assert.equal(adminEditBody.previousUsername, 'criador_alpha');
    assert.equal(adminEditBody.newUsername, 'criador_corrigido');
    assert.equal(adminEditBody.account?.tiktokUsername, 'criador_corrigido');
    assert.equal(adminEditBody.account?.tiktokBinding?.source, 'admin');
    assert.equal(adminEditBody.account?.tiktokBinding?.lockedPermanent, true);
    assert.ok(adminEditBody.account?.tiktokBinding?.updatedByAdminEmail);

    // User A remains locked after admin change (still cannot self-edit)
    const userAAfterAdmin = await fetch(`${baseUrl}/api/account/tiktok-binding`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${userA.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ username: 'outro_depois_adm', confirmedPermanentLock: true }),
    });
    assert.equal(userAAfterAdmin.status, 403);

    // 9. Admin can also unlink (clear to blank) User A's @ so User A can re-bind once manually
    const adminClearRes = await fetch(
      `${baseUrl}/api/admin/accounts/${encodeURIComponent(userA.account.id)}/tiktok-username`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${admin.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          tiktokUsername: '',
          reason: 'Liberação para novo vínculo pelo cliente',
        }),
      },
    );
    assert.equal(adminClearRes.status, 200);
    const adminClearBody = (await adminClearRes.json()) as {
      ok?: boolean;
      newUsername?: string | null;
      account?: { tiktokUsername?: string; settings?: { tiktokUsername?: string } };
    };
    assert.equal(adminClearBody.ok, true);
    assert.equal(adminClearBody.newUsername, null);
    assert.equal(adminClearBody.account?.tiktokUsername, undefined);
    assert.equal(adminClearBody.account?.settings?.tiktokUsername, '');

    // Now User A can bind manually once again with confirmation
    const rebindAfterClear = await fetch(`${baseUrl}/api/account/tiktok-binding`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${userA.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ username: 'criador_final_ok', confirmedPermanentLock: true }),
    });
    assert.equal(rebindAfterClear.status, 200);
  } finally {
    await runtime.close();
    globalThis.fetch = originalFetch;
    if (prevAdminOpenIds !== undefined) process.env.ADMIN_TIKTOK_OPEN_IDS = prevAdminOpenIds;
    else delete process.env.ADMIN_TIKTOK_OPEN_IDS;
  }
});
