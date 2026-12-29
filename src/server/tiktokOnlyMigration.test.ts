import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { AccountStore } from './accountStore.ts';
import {
  ADMIN_HOURS_BACKUP_COLUMNS,
  ADMIN_HOURS_BACKUP_SQL_QUERY,
  buildAdminHoursBackupCsv,
  buildAdminHoursBackupRow,
  escapeCsvCell,
} from './hoursBackup.ts';
import { adjustTimeWalletAdmin, sanitizeTimeWallet } from '../utils/hoursHelpers.ts';
import { createServerRuntime } from '../../server.ts';

function makeScope(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

test('buildAdminHoursBackupCsv emits UTF-8 BOM, semicolon delimiter, exact 8 headers, and formula-injection guard', () => {
  const csv = buildAdminHoursBackupCsv([
    {
      id_antigo: 'usr_legacy_1',
      email: 'criador@exemplo.com',
      nome: '=SUM(A1:A5)',
      arroba_atual: '@criador_live',
      horas_restantes: '02:30:00',
      plano_ativo: 'Pacote 2h',
      status: 'ativo',
      data_ultimo_acesso: '2026-12-29 10:00:00',
      availableSeconds: 9000,
      tiktokOpenId: null,
      authProvider: 'legacy_email',
    },
  ]);

  assert.ok(csv.startsWith('\uFEFF'), 'CSV must start with UTF-8 BOM');
  const rawBytes = Buffer.from(csv, 'utf8');
  assert.equal(rawBytes[0], 0xef);
  assert.equal(rawBytes[1], 0xbb);
  assert.equal(rawBytes[2], 0xbf);

  const lines = csv.slice(1).trim().split('\r\n');
  assert.equal(lines.length, 2);
  assert.equal(lines[0], ADMIN_HOURS_BACKUP_COLUMNS.join(';'));
  assert.equal(
    lines[0],
    'id_antigo;email;nome;arroba_atual;horas_restantes;plano_ativo;status;data_ultimo_acesso',
  );
  assert.ok(
    lines[1].includes("'=SUM(A1:A5)"),
    'Formula injection must be neutralized with leading quote',
  );
  assert.ok(lines[1].includes(';criador_live;02:30:00;Pacote 2h;ativo;2026-12-29 10:00:00'));
  assert.equal(escapeCsvCell('+1234'), "'+1234");
  assert.ok(ADMIN_HOURS_BACKUP_SQL_QUERY.includes('AS id_antigo'));
  assert.ok(ADMIN_HOURS_BACKUP_SQL_QUERY.includes('AS data_ultimo_acesso'));
});

test('AccountStore upserts strictly by immutable tiktok_open_id, preserves hours across @ renames, and locks manual @ edits', () => {
  const scope = makeScope('tt_openid');
  const store = new AccountStore(scope);

  // 1. First TikTok OAuth login
  const first = store.loginWithTikTok({
    openId: `open_immutable_${scope}`,
    unionId: 'union_001',
    displayName: 'Streamer Antigo',
    username: 'arroba_antigo',
    avatarUrl: 'https://p16-sign.tiktokcdn.com/a1.jpg',
    usernameMissing: false,
  });
  assert.equal(first.ok, true);
  if (!first.ok) return;
  assert.equal(first.isNewAccount, true);
  assert.equal(first.account.tiktokOpenId, `open_immutable_${scope}`);
  assert.equal(first.account.tiktokUsername, 'arroba_antigo');

  // 2. Credit +2h (7200s) onto the account's timeWallet
  const creditedWallet = adjustTimeWalletAdmin(
    sanitizeTimeWallet(first.account.timeWallet),
    {
      deltaSeconds: 7200,
      operation: 'add',
      reason: 'Recarga de 2h antes de trocar @',
      actorEmail: 'bottaraujoalisson@gmail.com',
    },
    Date.now(),
  );
  assert.equal(creditedWallet.ok, true);
  if (!creditedWallet.ok) return;
  const expectedSeconds = creditedWallet.wallet.availableSeconds;
  // Persist into store's internal user record via sync (simulating DB state)
  const internalUser = (store as unknown as { usersById: Map<string, { metrics: { timeWallet?: unknown } }> }).usersById.get(
    first.account.id,
  );
  assert.ok(internalUser);
  internalUser.metrics.timeWallet = creditedWallet.wallet;

  // 3. User renames TikTok display name and @handle, logs in again with SAME open_id
  const second = store.loginWithTikTok({
    openId: `open_immutable_${scope}`,
    unionId: 'union_001',
    displayName: 'Streamer Renomeado',
    username: 'arroba_novo_2026',
    avatarUrl: 'https://p16-sign.tiktokcdn.com/a2.jpg',
    usernameMissing: false,
  });
  assert.equal(second.ok, true);
  if (!second.ok) return;
  assert.equal(second.isNewAccount, false);
  assert.equal(second.account.id, first.account.id, 'Must reuse exact same account ID');
  assert.equal(second.account.displayName, 'Streamer Renomeado');
  assert.equal(second.account.tiktokUsername, 'arroba_novo_2026');
  assert.equal(second.account.avatarUrl, 'https://p16-sign.tiktokcdn.com/a2.jpg');
  assert.equal(
    second.account.timeWallet?.availableSeconds,
    expectedSeconds,
    '100% of hours must remain intact after @ rename',
  );

  // 4. Manual @ editing is strictly blocked
  const manualBind = store.bindTikTokAccount(first.account.id, 'outro_hack', true);
  assert.equal(manualBind.ok, false);
  if (!manualBind.ok) {
    assert.equal(manualBind.statusCode, 403);
  }

  const settingsAttempt = store.updateSettings(first.account.id, {
    tiktokUsername: 'tentativa_spoof',
    broadcastTitle: 'Título Permitido',
  });
  assert.ok(settingsAttempt, 'updateSettings should return updated UserAccountPublic');
  assert.equal(settingsAttempt.tiktokUsername, 'arroba_novo_2026');
  assert.equal(settingsAttempt.settings.tiktokUsername, 'arroba_novo_2026');
  assert.equal(settingsAttempt.settings.broadcastTitle, 'Título Permitido');

  const wrongHandleConnect = store.canConnectTikTokUsername(first.account.id, 'outro_canal');
  assert.equal(wrongHandleConnect.ok, false);
  if (!wrongHandleConnect.ok) {
    assert.equal(wrongHandleConnect.statusCode, 403);
  }

  const ownHandleConnect = store.canConnectTikTokUsername(first.account.id, 'arroba_novo_2026');
  assert.equal(ownHandleConnect.ok, true);

  // 5. Backup row preserves open_id and clean @handle
  const row = buildAdminHoursBackupRow(second.account);
  assert.equal(row.arroba_atual, '@arroba_novo_2026');
  assert.equal(row.tiktokOpenId, `open_immutable_${scope}`);
  assert.equal(row.authProvider, 'tiktok_oauth');
});

test('AccountStore handles graceful basic-only login without @username (display_name/open_id fallback)', () => {
  const scope = makeScope('tt_missing_handle');
  const store = new AccountStore(scope);

  const login = store.loginWithTikTok({
    openId: `open_basic_only_${scope}`,
    displayName: 'Criador Sem Profile Scope',
    username: undefined,
    usernameMissing: true,
  });
  assert.equal(login.ok, true);
  if (!login.ok) return;
  assert.equal(login.account.tiktokOpenId, `open_basic_only_${scope}`);
  assert.equal(login.account.tiktokUsername, undefined);
  assert.equal(login.account.tiktokUsernameMissing, true);

  // Attempting to connect to a typed @ before binding is strictly blocked (403)
  const connectAttempt = store.canConnectTikTokUsername(login.account.id, 'qualquer_arroba');
  assert.equal(connectAttempt.ok, false);
  if (!connectAttempt.ok) {
    assert.equal(connectAttempt.statusCode, 403);
  }

  // User can bind manually ONCE with explicit confirmation, then becomes permanently locked (403)
  const firstBind = store.bindTikTokAccount(login.account.id, 'criador_confirmado', true);
  assert.equal(firstBind.ok, true);

  const secondBind = store.bindTikTokAccount(login.account.id, 'tentativa_troca', true);
  assert.equal(secondBind.ok, false);
  if (!secondBind.ok) {
    assert.equal(secondBind.statusCode, 403);
    assert.equal(secondBind.code, 'TIKTOK_HANDLE_LOCKED');
  }
});

test('HTTP routes enforce exclusive TikTok login, expose /auth/tiktok, lock @ binding, and serve BOM CSV backup', async () => {
  const scope = makeScope('tt_http');
  const prevClientKey = process.env.TIKTOK_CLIENT_KEY;
  const prevClientSecret = process.env.TIKTOK_CLIENT_SECRET;
  const prevAdminOpenIds = process.env.ADMIN_TIKTOK_OPEN_IDS;
  const adminOpenId = `open_admin_${scope}`;
  process.env.TIKTOK_CLIENT_KEY = 'test_key_only';
  process.env.TIKTOK_CLIENT_SECRET = 'test_secret_only';
  process.env.ADMIN_TIKTOK_OPEN_IDS = adminOpenId;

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
    // 1. All email/password/recovery endpoints MUST return 403 TIKTOK_ONLY_AUTH
    for (const endpoint of [
      '/api/auth/register',
      '/api/auth/login',
      '/api/auth/request-password-reset',
      '/api/auth/recover-password',
      '/api/account/password',
    ]) {
      const r = await fetch(`${baseUrl}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'a@b.com', password: 'Password123!' }),
      });
      assert.equal(r.status, 403, `${endpoint} must return 403`);
      const body = (await r.json()) as { code?: string };
      assert.equal(body.code, 'TIKTOK_ONLY_AUTH');
    }

    // 2. GET /auth/tiktok redirects to TikTok OAuth with PKCE + strictly user.info.basic scope + binding cookie
    const oauthStart = await fetch(`${baseUrl}/auth/tiktok`, { redirect: 'manual' });
    assert.equal(oauthStart.status, 302);
    const location = oauthStart.headers.get('location') || '';
    assert.ok(location.startsWith('https://www.tiktok.com/v2/auth/authorize/'));
    const parsedLoc = new URL(location);
    assert.equal(parsedLoc.searchParams.get('scope'), 'user.info.basic');
    assert.ok(parsedLoc.searchParams.get('code_challenge'));
    assert.equal(parsedLoc.searchParams.get('code_challenge_method'), 'S256');
    assert.ok((oauthStart.headers.get('set-cookie') || '').includes('tlq_oauth_bind='));

    // 3. Admin CSV backup rejects unauthenticated requests
    const unauthCsv = await fetch(`${baseUrl}/api/admin/hours-backup.csv`);
    assert.equal(unauthCsv.status, 401);

    // 4. Non-admin TikTok user gets 403 on admin CSV backup
    const creatorLogin = runtime.accountStore.loginWithTikTok({
      openId: `open_creator_${scope}`,
      displayName: 'Criador Normal',
      username: 'criador_normal',
      usernameMissing: false,
    });
    assert.equal(creatorLogin.ok, true);
    if (!creatorLogin.ok) return;
    const forbiddenCsv = await fetch(`${baseUrl}/api/admin/hours-backup.csv`, {
      headers: { Authorization: `Bearer ${creatorLogin.token}` },
    });
    assert.equal(forbiddenCsv.status, 403);

    // 5. Admin TikTok session fetches CSV backup with exact UTF-8 BOM bytes & semicolon headers
    const adminLogin = runtime.accountStore.loginWithTikTok({
      openId: adminOpenId,
      displayName: 'Admin TikTok',
      username: 'admin_levelup',
      usernameMissing: false,
    });
    assert.equal(adminLogin.ok, true);
    if (!adminLogin.ok) return;
    assert.equal(adminLogin.account.isAdmin, true);

    const csvRes = await fetch(`${baseUrl}/api/admin/hours-backup.csv`, {
      headers: { Authorization: `Bearer ${adminLogin.token}` },
    });
    assert.equal(csvRes.status, 200);
    assert.ok((csvRes.headers.get('content-type') || '').includes('text/csv'));
    const rawBuf = Buffer.from(await csvRes.arrayBuffer());
    assert.equal(rawBuf[0], 0xef, 'Wire response must begin with UTF-8 BOM byte 0xEF');
    assert.equal(rawBuf[1], 0xbb, 'Wire response must begin with UTF-8 BOM byte 0xBB');
    assert.equal(rawBuf[2], 0xbf, 'Wire response must begin with UTF-8 BOM byte 0xBF');
    const csvUtf8 = rawBuf.subarray(3).toString('utf8');
    assert.ok(
      csvUtf8.startsWith(
        'id_antigo;email;nome;arroba_atual;horas_restantes;plano_ativo;status;data_ultimo_acesso',
      ),
    );
    assert.ok(csvUtf8.includes('criador_normal'), 'Backup CSV must include registered users');

    // 6. Admin backup preview returns SQL query & rows
    const previewRes = await fetch(`${baseUrl}/api/admin/hours-backup/preview`, {
      headers: { Authorization: `Bearer ${adminLogin.token}` },
    });
    assert.equal(previewRes.status, 200);
    const previewJson = (await previewRes.json()) as {
      ok?: boolean;
      sqlQuery?: string;
      rows?: unknown[];
    };
    assert.equal(previewJson.ok, true);
    assert.ok(previewJson.sqlQuery?.includes('AS horas_restantes'));
    assert.ok(Array.isArray(previewJson.rows) && previewJson.rows.length >= 2);

    // 7. Manual @ change endpoint returns 403 TIKTOK_HANDLE_LOCKED once account already has a bound @
    const bindRes = await fetch(`${baseUrl}/api/account/tiktok-binding`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${creatorLogin.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ username: 'manual_edit', confirmedPermanentLock: true }),
    });
    assert.equal(bindRes.status, 403);
    const bindBody = (await bindRes.json()) as { code?: string };
    assert.equal(bindBody.code, 'TIKTOK_HANDLE_LOCKED');
  } finally {
    await runtime.close();
    if (prevClientKey !== undefined) process.env.TIKTOK_CLIENT_KEY = prevClientKey;
    else delete process.env.TIKTOK_CLIENT_KEY;
    if (prevClientSecret !== undefined) process.env.TIKTOK_CLIENT_SECRET = prevClientSecret;
    else delete process.env.TIKTOK_CLIENT_SECRET;
    if (prevAdminOpenIds !== undefined) process.env.ADMIN_TIKTOK_OPEN_IDS = prevAdminOpenIds;
    else delete process.env.ADMIN_TIKTOK_OPEN_IDS;
  }
});
