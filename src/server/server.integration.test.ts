import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import test from 'node:test';
import { createServerRuntime } from '../../server.ts';
import {
  getServerSupabaseClient,
  setSupabaseUnavailableForTesting,
} from './quizDatabase.ts';

async function startIsolatedServer() {
  const scope = `int_${crypto.randomBytes(6).toString('hex')}`;
  const runtime = await createServerRuntime({
    port: 0,
    storageDir: scope,
    skipFrontend: true,
    skipDatabaseHydration: false,
  });

  await new Promise<void>((resolve) => {
    runtime.server.listen(0, '127.0.0.1', () => resolve());
  });

  const addr = runtime.server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  return {
    baseUrl,
    scope,
    runtime,
    cleanup: async () => {
      setSupabaseUnavailableForTesting(false);
      await Promise.all([
        runtime.accountStore.purgeScopeFromSupabaseAsync(),
        runtime.platformDataRepo.purgeScopeFromSupabaseAsync(),
      ]);
      await runtime.close();
    },
  };
}

test('HTTP Integration: health, readiness, SEO endpoints, and security headers', async () => {
  const { baseUrl, cleanup } = await startIsolatedServer();
  try {
    // 1. /api/health + security headers
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(healthRes.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.equal(healthRes.headers.get('x-powered-by'), null);
    const permissionsPolicy = healthRes.headers.get('permissions-policy') ?? '';
    assert.ok(permissionsPolicy.includes('camera=(self)'));
    const healthJson = await healthRes.json();
    assert.equal(healthJson.ok, true);
    assert.equal(typeof healthJson.status, 'string');
    assert.equal(typeof healthJson.uptimeSeconds, 'number');
    assert.equal(healthJson.memoryMb, undefined);

    // 2. /api/health/ready (minimal public probe without internal backend/DB telemetry leak)
    const readyRes = await fetch(`${baseUrl}/api/health/ready`);
    assert.equal(readyRes.status, 200);
    const readyJson = await readyRes.json();
    assert.equal(readyJson.ok, true);
    assert.equal(readyJson.status, 'ready');
    assert.equal(readyJson.checks, undefined);
    assert.equal(readyJson.apiMetrics, undefined);

    // 2b. /api/auth/tiktok/status must not expose server env var names
    const tiktokStatusRes = await fetch(`${baseUrl}/api/auth/tiktok/status`);
    assert.equal(tiktokStatusRes.status, 200);
    const tiktokStatusJson = await tiktokStatusRes.json();
    assert.equal(tiktokStatusJson.ok, true);
    assert.equal(tiktokStatusJson.missing, undefined);
    assert.equal(tiktokStatusJson.hasClientKey, undefined);

    // 2c. /tiktok-developers must not be accessible publicly
    const devPortalUnauth = await fetch(`${baseUrl}/tiktok-developers`);
    assert.equal(devPortalUnauth.status, 401);

    // 3. /robots.txt
    const robotsRes = await fetch(`${baseUrl}/robots.txt`);
    assert.equal(robotsRes.status, 200);
    assert.ok(robotsRes.headers.get('content-type')?.includes('text/plain'));
    const robotsText = await robotsRes.text();
    assert.ok(robotsText.includes('User-agent: *'));
    assert.ok(robotsText.includes('Sitemap:'));

    // 4. /sitemap.xml
    const sitemapRes = await fetch(`${baseUrl}/sitemap.xml`);
    assert.equal(sitemapRes.status, 200);
    assert.ok(sitemapRes.headers.get('content-type')?.includes('application/xml'));
    const sitemapXml = await sitemapRes.text();
    assert.ok(sitemapXml.includes('<urlset'));
    assert.ok(sitemapXml.includes('<loc>http'));
    assert.ok(sitemapXml.includes('/torre-espiral-3d'));
    assert.ok(sitemapXml.includes('/planos'));
    assert.ok(sitemapXml.includes('/como-usar-na-live'));
    assert.ok(sitemapXml.includes('/privacy'));
    // 5. Private gameplay / quiz / TikTok routes must strictly block unauthenticated visitors (401)
    const unauthRoutes = [
      fetch(`${baseUrl}/api/tiktok/status`),
      fetch(`${baseUrl}/api/tiktok/check`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'teste_user' }),
      }),
      fetch(`${baseUrl}/api/tiktok/sync-validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'teste_user' }),
      }),
      fetch(`${baseUrl}/api/tiktok/connect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'teste_user' }),
      }),
      fetch(`${baseUrl}/api/quiz/questions`),
      fetch(`${baseUrl}/api/gifts`),
    ];
    const unauthResponses = await Promise.all(unauthRoutes);
    for (const r of unauthResponses) {
      assert.equal(r.status, 401, `Unauthenticated request to ${r.url} must return 401`);
    }

    // 6. Public Partnership Intake validation + Supabase persistence
    const invalidPartnerRes = await fetch(`${baseUrl}/api/partnerships`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName: 'AB', email: 'invalid' }),
    });
    assert.equal(invalidPartnerRes.status, 400);

    const validPartnerRes = await fetch(`${baseUrl}/api/partnerships`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Criador Parceiro Teste',
        tiktokUsername: '@criador_parceiro',
        email: 'parceiro@leveluplive.test',
        whatsapp: '(18) 99743-2487',
        followersCount: 42000,
        partnershipType: 'Criador parceiro',
        proposal: 'Lives noturnas diárias com quiz interativo e torre 3D.',
      }),
    });
    assert.equal(validPartnerRes.status, 201);
    const partnerJson = await validPartnerRes.json();
    assert.equal(partnerJson.ok, true);
    assert.equal(partnerJson.partnership.tiktokUsername, 'criador_parceiro');
  } finally {
    await cleanup();
  }
});

test('10 Mandatory Supabase Persistence & Security Tests (Create, Direct DB Verify, Reload, Logout/Login, Edit, Delete, Isolation, Offline 503)', async () => {
  const { baseUrl, runtime, cleanup } = await startIsolatedServer();
  let createdQuestionId: string | null = null;
  try {
    // =========================================================================
    // TEST 1: Criar novo registro (INSERT Conta + INSERT Pergunta de Quiz)
    // =========================================================================
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Streamer Auditoria Supabase',
        email: 'auditoria.supabase@leveluplive.test',
        password: 'StrongPassword#2026',
      }),
    });
    assert.equal(regRes.status, 201);
    const regJson = await regRes.json();
    assert.equal(regJson.ok, true);
    assert.ok(regJson.token);
    const rawSetCookie = regRes.headers.get('set-cookie') ?? '';
    assert.ok(rawSetCookie.includes('tlq_vault='));
    const cookiePair = rawSetCookie.split(';')[0];

    // Register owner admin in isolated test scope for administrative quiz question CRUD (VULN-06)
    const regAdminEarlyRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Administrador Auditoria',
        email: 'bottaraujoalisson@gmail.com',
        password: 'Admin@LevelUp2026',
      }),
    });
    assert.equal(regAdminEarlyRes.status, 201);
    const regAdminEarlyJson = await regAdminEarlyRes.json();
    assert.equal(regAdminEarlyJson.account.isAdmin, true);
    const adminToken = regAdminEarlyJson.token as string;

    // Regular non-admin user MUST be blocked (403) from writing global quiz_questions (VULN-06)
    const nonAdminCreateQRes = await fetch(`${baseUrl}/api/quiz/questions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regJson.token}`,
      },
      body: JSON.stringify({
        category: 'Tentativa Comum',
        question: 'Usuário comum pode gravar perguntas globais?',
        options: ['Não', 'Sim', 'Talvez'],
        correctOption: 0,
      }),
    });
    assert.equal(nonAdminCreateQRes.status, 403);

    const createQRes = await fetch(`${baseUrl}/api/quiz/questions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        category: 'Auditoria Supabase',
        question: 'Qual banco de dados oficial armazena todos os dados da aplicação?',
        options: ['Supabase PostgreSQL', 'localStorage', 'SQLite local'],
        correctOption: 0,
      }),
    });
    assert.equal(createQRes.status, 201);
    const createQJson = await createQRes.json();
    assert.equal(createQJson.ok, true);
    assert.equal(createQJson.persisted, true);
    assert.equal(createQJson.persistedInSupabase, undefined, 'Public response must not leak DB vendor name');
    createdQuestionId = createQJson.question.id as string;
    assert.ok(createdQuestionId);

    // =========================================================================
    // TEST 2: Confirmar existência diretamente no Supabase (SELECT direto)
    // =========================================================================
    const accountInDb = await runtime.accountStore.verifyAccountExistsInSupabaseAsync(
      regJson.account.id,
    );
    assert.equal(accountInDb?.id, regJson.account.id, 'User account must exist directly in Supabase');

    const supabase = getServerSupabaseClient();
    assert.ok(supabase, 'Supabase server client must be configured');
    const { data: dbQuestionRow, error: dbSelectErr } = await supabase
      .from('quiz_questions')
      .select('id, category, question, option_a, option_b, option_c, correct_option')
      .eq('id', createdQuestionId)
      .maybeSingle();
    assert.equal(dbSelectErr, null);
    assert.ok(dbQuestionRow, 'Quiz question row must exist directly in Supabase');
    assert.equal(
      dbQuestionRow.question,
      'Qual banco de dados oficial armazena todos os dados da aplicação?',
    );

    // =========================================================================
    // TEST 3 & 4: Atualizar a página (reload via HttpOnly cookie sem Bearer)
    //             e confirmar que os registros continuam existindo
    // =========================================================================
    const reloadMeRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: cookiePair },
    });
    assert.equal(reloadMeRes.status, 200);
    const reloadMeJson = await reloadMeRes.json();
    assert.equal(reloadMeJson.ok, true);
    assert.equal(reloadMeJson.account.id, regJson.account.id);
    assert.equal(reloadMeJson.account.email, 'auditoria.supabase@leveluplive.test');
    assert.equal(
      reloadMeJson.account.timeWallet.availableSeconds,
      3600,
      'New user receives automatic 1h (3600s) first-signup bonus persisted across reload',
    );
    assert.ok(reloadMeJson.account.timeWallet.freeTrialGrantedAt !== null);

    const reloadQuestionsRes = await fetch(`${baseUrl}/api/quiz/questions`, {
      headers: { Authorization: `Bearer ${regJson.token}` },
    });
    assert.equal(reloadQuestionsRes.status, 200);
    const reloadQuestionsJson = await reloadQuestionsRes.json();
    assert.equal(reloadQuestionsJson.source, undefined, 'Public questions response must not leak DB vendor name');
    assert.ok(
      reloadQuestionsJson.questions.some((q: { id: string }) => q.id === createdQuestionId),
      'Created quiz question must be returned after page reload',
    );

    // Forged / missing TikTok sync token must NOT allow starting a broadcast
    const forgedConnectRes = await fetch(`${baseUrl}/api/tiktok/connect`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regJson.token}`,
      },
      body: JSON.stringify({
        username: 'forged_live_user',
        liveSyncToken: 'forged.invalid_signature',
      }),
    });
    assert.equal(forgedConnectRes.status, 403);

    // =========================================================================
    // TEST 5 & 6: Fazer logout e login novamente e confirmar disponibilidade
    // =========================================================================
    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${regJson.token}` },
    });
    assert.equal(logoutRes.status, 200);

    const meAfterLogout = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${regJson.token}` },
    });
    assert.equal(meAfterLogout.status, 401);

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'auditoria.supabase@leveluplive.test',
        password: 'StrongPassword#2026',
      }),
    });
    assert.equal(loginRes.status, 200);
    const loginJson = await loginRes.json();
    assert.equal(loginJson.ok, true);
    assert.equal(loginJson.account.id, regJson.account.id);
    const activeToken = loginJson.token as string;

    // =========================================================================
    // TEST 7: Editar registros (Perfil, Configurações, Torre 3D e Pergunta)
    //         e verificar a atualização no Supabase
    // =========================================================================
    const profileRes = await fetch(`${baseUrl}/api/account/profile`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${activeToken}`,
      },
      body: JSON.stringify({ displayName: 'Streamer Auditoria Editado' }),
    });
    assert.equal(profileRes.status, 200);

    const settingsRes = await fetch(`${baseUrl}/api/account/settings`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${activeToken}`,
      },
      body: JSON.stringify({
        tiktokUsername: 'streamer_supabase',
        broadcastTitle: 'Live 100% Supabase',
        selectedGiftIds: [5655, 6267],
        towerAutoPlay: true,
        towerHeroWins: 9,
        towerVillainWins: 3,
      }),
    });
    assert.equal(settingsRes.status, 200);
    const settingsJson = await settingsRes.json();
    assert.equal(settingsJson.account.settings.broadcastTitle, 'Live 100% Supabase');
    assert.deepEqual(settingsJson.account.settings.selectedGiftIds, [5655, 6267]);
    assert.equal(settingsJson.account.settings.towerAutoPlay, true);
    assert.equal(settingsJson.account.settings.towerHeroWins, 0);

    const updateQRes = await fetch(`${baseUrl}/api/quiz/questions/${createdQuestionId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        category: 'Auditoria Supabase Editada',
        question: 'Qual é a fonte única de verdade (Single Source of Truth) do sistema?',
        options: ['Supabase PostgreSQL Exclusivo', 'Cache local do navegador', 'Arquivo JSON em disco'],
        correctOption: 0,
      }),
    });
    assert.equal(updateQRes.status, 200);
    const updateQJson = await updateQRes.json();
    assert.equal(updateQJson.ok, true);
    assert.equal(updateQJson.persisted, true);
    assert.equal(updateQJson.persistedInSupabase, undefined);
    assert.equal(updateQJson.question.category, 'Auditoria Supabase Editada');

    // Verify updated question directly in Supabase
    const { data: updatedDbRow } = await supabase
      .from('quiz_questions')
      .select('category, question, option_a')
      .eq('id', createdQuestionId)
      .maybeSingle();
    assert.equal(updatedDbRow?.category, 'Auditoria Supabase Editada');
    assert.equal(updatedDbRow?.option_a, 'Supabase PostgreSQL Exclusivo');

    // =========================================================================
    // TEST 9: Testar permissões com usuários diferentes e bloqueio não autenticado
    // =========================================================================
    const regUserB = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Streamer B Isolado',
        email: 'usuario.b@leveluplive.test',
        password: 'PasswordUserB#2026',
      }),
    });
    assert.equal(regUserB.status, 201);
    const userBJson = await regUserB.json();

    // User B cannot see User A's settings or profile via /api/auth/me
    const meUserB = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${userBJson.token}` },
    });
    const meUserBJson = await meUserB.json();
    assert.equal(meUserBJson.account.email, 'usuario.b@leveluplive.test');
    assert.equal(meUserBJson.account.isAdmin, undefined, 'Normal user payload must not even include isAdmin field');
    assert.notEqual(meUserBJson.account.settings.broadcastTitle, 'Live 100% Supabase');

    // Unauthenticated sync takeover is blocked with 401
    const syncTakeoverRes = await fetch(`${baseUrl}/api/auth/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        account: {
          email: 'auditoria.supabase@leveluplive.test',
          displayName: 'Hijacked',
        },
        password: 'AttackerPassword#99',
      }),
    });
    assert.equal(syncTakeoverRes.status, 401);

    // Unauthenticated quiz write/edit/delete blocked with 401
    const unauthEditQ = await fetch(`${baseUrl}/api/quiz/questions/${createdQuestionId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: 'Hack',
        question: 'Pergunta hackeada?',
        options: ['1', '2', '3'],
        correctOption: 0,
      }),
    });
    assert.equal(unauthEditQ.status, 401);

    // Non-admin user is blocked from /api/admin/audit with 403 Forbidden
    const nonAdminAuditRes = await fetch(`${baseUrl}/api/admin/audit`, {
      headers: { Authorization: `Bearer ${userBJson.token}` },
    });
    assert.equal(nonAdminAuditRes.status, 403);

    // Verify legacy admin@leveluplive.com is NOT granted admin privileges by default
    assert.equal(runtime.accountStore.isAdminEmail('admin@leveluplive.com'), false);

    // Verify admin audit + self-test using the already-registered admin account
    const adminAuditRes = await fetch(`${baseUrl}/api/admin/audit`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(adminAuditRes.status, 200);
    const adminAuditJson = await adminAuditRes.json();
    assert.equal(adminAuditJson.ok, true);
    assert.equal(adminAuditJson.database.healthy, true);
    assert.ok(adminAuditJson.database.tables.app_accounts.count >= 3);
    assert.ok(adminAuditJson.database.tables.quiz_questions.count >= 400);

    const selfTestRes = await fetch(`${baseUrl}/api/admin/audit/self-test`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(selfTestRes.status, 200);
    const selfTestJson = await selfTestRes.json();
    assert.equal(selfTestJson.ok, true);
    assert.equal(selfTestJson.steps.length, 4);

    // =========================================================================
    // TEST 10: Testar comportamento quando o Supabase estiver indisponível (503)
    // =========================================================================
    setSupabaseUnavailableForTesting(true);
    try {
      const offlineSettingsRes = await fetch(`${baseUrl}/api/account/settings`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeToken}`,
        },
        body: JSON.stringify({ broadcastTitle: 'Titulo Fantasma Offline' }),
      });
      assert.equal(offlineSettingsRes.status, 503);

      const offlineCreateQRes = await fetch(`${baseUrl}/api/quiz/questions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          category: 'Offline',
          question: 'Essa pergunta não pode ser salva localmente?',
          options: ['Sim', 'Não', 'Talvez'],
          correctOption: 0,
        }),
      });
      assert.equal(offlineCreateQRes.status, 503);
    } finally {
      setSupabaseUnavailableForTesting(false);
    }

    // Verify offline attempt did NOT mutate the account title
    const checkAfterOffline = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${activeToken}` },
    });
    const checkAfterOfflineJson = await checkAfterOffline.json();
    assert.equal(checkAfterOfflineJson.account.settings.broadcastTitle, 'Live 100% Supabase');

    // =========================================================================
    // TEST 8: Excluir registros (DELETE Pergunta + DELETE Conta) e confirmar
    //         remoção física no Supabase
    // =========================================================================
    const deleteQRes = await fetch(`${baseUrl}/api/quiz/questions/${createdQuestionId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(deleteQRes.status, 200);
    const { data: deletedQuestionCheck } = await supabase
      .from('quiz_questions')
      .select('id')
      .eq('id', createdQuestionId)
      .maybeSingle();
    assert.equal(deletedQuestionCheck, null, 'Deleted quiz question must be removed from Supabase');
    createdQuestionId = null;

    const deleteAccRes = await fetch(`${baseUrl}/api/account`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${activeToken}` },
    });
    assert.equal(deleteAccRes.status, 200);
    assert.equal(
      await runtime.accountStore.verifyAccountExistsInSupabaseAsync(regJson.account.id),
      null,
      'Deleted account must be physically removed from Supabase',
    );
  } finally {
    setSupabaseUnavailableForTesting(false);
    if (createdQuestionId) {
      const supabase = getServerSupabaseClient();
      await supabase?.from('quiz_questions').delete().eq('id', createdQuestionId);
    }
    await cleanup();
  }
});

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(2));
}

function sendHttpRequest(
  agent: http.Agent,
  port: number,
  options: {
    method: 'GET' | 'POST' | 'PUT' | 'DELETE';
    path: string;
    headers?: Record<string, string>;
    body?: string;
  },
): Promise<{ statusCode: number; body: string; durationMs: number }> {
  return new Promise((resolve, reject) => {
    const startNs = process.hrtime.bigint();
    const reqHeaders: Record<string, string> = {
      ...(options.headers ?? {}),
    };
    if (options.body) {
      reqHeaders['Content-Type'] = 'application/json';
      reqHeaders['Content-Length'] = String(Buffer.byteLength(options.body));
    }
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: options.path,
        method: options.method,
        headers: reqHeaders,
        agent,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
        res.on('end', () => {
          const durationMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
          resolve({
            statusCode: res.statusCode ?? 500,
            body: Buffer.concat(chunks).toString('utf8'),
            durationMs,
          });
        });
      },
    );
    req.on('error', reject);
    if (options.body) {
      req.write(options.body);
    }
    req.end();
  });
}

test('Multi-User Concurrency & Progressive Load Benchmark with Supabase Coalesced Batching (10, 50, 100, 500, 1000, 5000 simultaneous operations)', async () => {
  const { baseUrl, cleanup } = await startIsolatedServer();
  const port = Number(new URL(baseUrl).port);
  const agent = new http.Agent({
    keepAlive: true,
    maxSockets: 256,
    maxFreeSockets: 128,
  });

  try {
    // 1. 100 Simultaneous User Registrations + Concurrent Settings & Metrics Sync Isolation in Supabase
    const CONCURRENT_USERS = 100;
    const registeredUsers = await Promise.all(
      Array.from({ length: CONCURRENT_USERS }, async (_, i) => {
        const res = await sendHttpRequest(agent, port, {
          method: 'POST',
          path: '/api/auth/register',
          headers: { 'X-Forwarded-For': `10.20.${Math.floor(i / 250)}.${(i % 250) + 1}` },
          body: JSON.stringify({
            displayName: `Creator ${i}`,
            email: `creator.${i}@scale.leveluplive.test`,
            password: `ScalePass#${i}_2026`,
          }),
        });
        assert.equal(res.statusCode, 201, `User ${i} registration must return 201`);
        const parsed = JSON.parse(res.body) as {
          ok: boolean;
          token: string;
          account: { id: string; email: string };
        };
        return { index: i, token: parsed.token, accountId: parsed.account.id };
      }),
    );

    assert.equal(registeredUsers.length, CONCURRENT_USERS);

    // Simultaneously mutate settings & sync live metrics across all 100 authenticated users
    await Promise.all(
      registeredUsers.map(async (u) => {
        const setRes = await sendHttpRequest(agent, port, {
          method: 'PUT',
          path: '/api/account/settings',
          headers: { Authorization: `Bearer ${u.token}` },
          body: JSON.stringify({
            tiktokUsername: `canal_user_${u.index}`,
            broadcastTitle: `Quiz Exclusivo #${u.index}`,
            broadcastTheme: u.index % 2 === 0 ? 'dark' : 'chroma',
          }),
        });
        assert.equal(setRes.statusCode, 200);

        const syncRes = await sendHttpRequest(agent, port, {
          method: 'POST',
          path: '/api/account/metrics/sync',
          headers: { Authorization: `Bearer ${u.token}` },
          body: JSON.stringify({
            sessionId: `sess_user_${u.index}`,
            tiktokUsername: `canal_user_${u.index}`,
            startedAt: Date.now() - 600_000,
            durationMinutes: 10 + (u.index % 30),
            peakViewers: 100 + u.index * 5,
            roundsPlayed: 10,
            heroesWins: 6,
            villainWins: 4,
            giftsReceived: 20 + u.index,
            diamondsEarned: 500 + u.index * 10,
            likesReceived: 1000 + u.index * 20,
            newFollowers: 15 + u.index,
          }),
        });
        assert.equal(syncRes.statusCode, 200);
      }),
    );

    // Verify 100% strict data isolation across all 100 accounts
    await Promise.all(
      registeredUsers.map(async (u) => {
        const meRes = await sendHttpRequest(agent, port, {
          method: 'GET',
          path: '/api/auth/me',
          headers: { Authorization: `Bearer ${u.token}` },
        });
        assert.equal(meRes.statusCode, 200);
        const meJson = JSON.parse(meRes.body) as {
          account: {
            email: string;
            settings: { tiktokUsername: string; broadcastTitle: string };
            metrics: { totalDiamondsEarned: number; peakViewers: number };
          };
        };
        assert.equal(meJson.account.email, `creator.${u.index}@scale.leveluplive.test`);
        assert.equal(meJson.account.settings.tiktokUsername, `canal_user_${u.index}`);
        assert.equal(meJson.account.settings.broadcastTitle, `Quiz Exclusivo #${u.index}`);
        assert.equal(meJson.account.metrics.totalDiamondsEarned, 0);
        assert.equal(meJson.account.metrics.peakViewers, 0);
      }),
    );

    // 2. Progressive Load & Stress Tiers: 10, 50, 100, 500, 1000, 5000 simultaneous requests
    const tiers = [10, 50, 100, 500, 1000, 5000];
    const benchmarkReport: Array<{
      concurrency: number;
      totalTimeMs: number;
      rps: number;
      avgMs: number;
      p50Ms: number;
      p95Ms: number;
      p99Ms: number;
      error5xx: number;
      errorRatePct: number;
      rssMb: number;
      heapUsedMb: number;
      cpuMs: number;
    }> = [];

    for (const count of tiers) {
      const cpuBefore = process.cpuUsage();
      const wallStartNs = process.hrtime.bigint();

      const results = await Promise.all(
        Array.from({ length: count }, (_, idx) => {
          const user = registeredUsers[idx % registeredUsers.length];
          const routeChoice = idx % 4;
          if (routeChoice === 0) {
            return sendHttpRequest(agent, port, {
              method: 'GET',
              path: '/api/tiktok/status',
              headers: { Authorization: `Bearer ${user.token}` },
            });
          }
          if (routeChoice === 1) {
            return sendHttpRequest(agent, port, {
              method: 'GET',
              path: '/api/auth/me',
              headers: { Authorization: `Bearer ${user.token}` },
            });
          }
          if (routeChoice === 2) {
            return sendHttpRequest(agent, port, {
              method: 'GET',
              path: '/api/quiz/questions',
              headers: { Authorization: `Bearer ${user.token}` },
            });
          }
          return sendHttpRequest(agent, port, {
            method: 'GET',
            path: '/api/health',
          });
        }),
      );

      const totalTimeMs = Number(process.hrtime.bigint() - wallStartNs) / 1_000_000;
      const cpuDelta = process.cpuUsage(cpuBefore);
      const mem = process.memoryUsage();
      const latencies = results.map((r) => r.durationMs).sort((a, b) => a - b);
      const sumMs = latencies.reduce((a, b) => a + b, 0);
      const error5xx = results.filter((r) => r.statusCode >= 500).length;
      const non200 = results.filter((r) => r.statusCode !== 200).length;

      assert.equal(error5xx, 0, `Tier ${count} must have 0 HTTP 5xx errors`);
      assert.equal(non200, 0, `Tier ${count} must have 100% HTTP 200 responses`);

      benchmarkReport.push({
        concurrency: count,
        totalTimeMs: Number(totalTimeMs.toFixed(2)),
        rps: Math.round((count / totalTimeMs) * 1000),
        avgMs: Number((sumMs / count).toFixed(2)),
        p50Ms: percentile(latencies, 50),
        p95Ms: percentile(latencies, 95),
        p99Ms: percentile(latencies, 99),
        error5xx,
        errorRatePct: Number(((non200 / count) * 100).toFixed(2)),
        rssMb: Math.round(mem.rss / (1024 * 1024)),
        heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
        cpuMs: Math.round((cpuDelta.user + cpuDelta.system) / 1000),
      });
    }

    console.log('LOAD_BENCHMARK_RESULTS_JSON:' + JSON.stringify(benchmarkReport));
  } finally {
    agent.destroy();
    await cleanup();
  }
});

test('Admin account enjoys unlimited credits, zero-balance live bypass, and full access while regular users stay gated', async () => {
  const { baseUrl, runtime, cleanup } = await startIsolatedServer();
  try {
    // 1. Bootstrap admin session via seeded bottaraujoalisson@gmail.com or admin@leveluplive.com
    const adminRegRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Alisson Admin',
        email: 'bottaraujoalisson@gmail.com',
        password: 'AdminStrongPassword#2026',
      }),
    });
    assert.equal(adminRegRes.status, 201);
    const adminJson = (await adminRegRes.json()) as {
      ok: boolean;
      token: string;
      account: { id: string; isAdmin?: boolean; unlimitedAccess?: boolean };
    };
    assert.equal(adminJson.account.isAdmin, true);
    assert.equal(adminJson.account.unlimitedAccess, true);

    // Register a regular creator account
    const userRegRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Criador Normal',
        email: 'criador.normal@leveluplive.test',
        password: 'UserStrongPassword#2026',
      }),
    });
    assert.equal(userRegRes.status, 201);
    const userJson = (await userRegRes.json()) as {
      ok: boolean;
      token: string;
      account: { id: string; isAdmin?: boolean; unlimitedAccess?: boolean; timeWallet: { availableSeconds: number } };
    };
    assert.equal(userJson.account.isAdmin, undefined);
    assert.equal(userJson.account.unlimitedAccess, undefined);

    // Zero out BOTH wallets using the admin adjustment API to verify privilege enforcement
    const zeroAdminRes = await fetch(`${baseUrl}/api/admin/accounts/${adminJson.account.id}/time-adjust`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminJson.token}`,
      },
      body: JSON.stringify({
        deltaSeconds: -21600,
        reason: 'Teste saldo zero admin',
      }),
    });
    assert.equal(zeroAdminRes.status, 200);

    const zeroUserRes = await fetch(`${baseUrl}/api/admin/accounts/${userJson.account.id}/time-adjust`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminJson.token}`,
      },
      body: JSON.stringify({
        deltaSeconds: -21600,
        reason: 'Teste saldo zero criador',
      }),
    });
    assert.equal(zeroUserRes.status, 200);

    // Regular user CANNOT access admin routes (403)
    const forbiddenAdminRes = await fetch(`${baseUrl}/api/admin/audit`, {
      headers: { Authorization: `Bearer ${userJson.token}` },
    });
    assert.equal(forbiddenAdminRes.status, 403);

    // Regular user with 0s balance is blocked from sync-validate & connect (403)
    const userSyncRes = await fetch(`${baseUrl}/api/tiktok/sync-validate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userJson.token}`,
      },
      body: JSON.stringify({ username: 'aladdin_ofc' }),
    });
    assert.equal(userSyncRes.status, 403);

    const userConnectRes = await fetch(`${baseUrl}/api/tiktok/connect`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userJson.token}`,
      },
      body: JSON.stringify({ username: 'aladdin_ofc' }),
    });
    assert.equal(userConnectRes.status, 403);

    // Admin with 0s balance is NOT blocked by zero balance, rate limits, or missing syncToken
    // Note: in isolated test env, outbound connect to a random handle returns offline/error snapshot (HTTP 200), never 403!
    const adminConnectRes = await fetch(`${baseUrl}/api/tiktok/connect`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminJson.token}`,
      },
      body: JSON.stringify({ username: 'admin_offline_chk' }),
    });
    assert.equal(adminConnectRes.status, 200, 'Admin connect must never be blocked with 403/429');

    // Heartbeat on admin account returns exhausted: false even at 0s balance
    const hbRes = await fetch(`${baseUrl}/api/live/heartbeat`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminJson.token}` },
    });
    assert.equal(hbRes.status, 200);
    const hbJson = (await hbRes.json()) as {
      ok: boolean;
      exhausted: boolean;
      billedDeltaSeconds: number;
      account: { isAdmin?: boolean; unlimitedAccess?: boolean };
    };
    assert.equal(hbJson.ok, true);
    assert.equal(hbJson.exhausted, false);
    assert.equal(hbJson.billedDeltaSeconds, 0);
    assert.equal(hbJson.account.isAdmin, true);
    assert.equal(hbJson.account.unlimitedAccess, true);

    assert.equal(runtime.accountStore.isAdminEmail('bottaraujoalisson@gmail.com'), true);
    assert.equal(runtime.accountStore.isAdminEmail('admin@leveluplive.com'), false);
  } finally {
    await cleanup();
  }
});

test('LivePix widget-link routes enforce auth, validate widget URLs, and persist config', async () => {
  const { baseUrl, cleanup } = await startIsolatedServer();
  try {
    // 1. Unauthenticated requests must be rejected with 401
    const unauthStatus = await fetch(`${baseUrl}/api/livepix/status`);
    assert.equal(unauthStatus.status, 401);

    // 2. Register an account
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Streamer LivePix',
        email: 'livepix.tester@leveluplive.test',
        password: 'StrongPassword#2026',
      }),
    });
    assert.equal(regRes.status, 201);
    const regJson = await regRes.json();
    const token = regJson.token as string;

    // 3. GET /api/livepix/status returns default compact disabled widget settings
    const statusRes = await fetch(`${baseUrl}/api/livepix/status`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(statusRes.status, 200);
    const statusJson = await statusRes.json();
    assert.equal(statusJson.ok, true);
    assert.equal(statusJson.settings.enabled, false);
    assert.equal(statusJson.settings.widgetUrl, '');
    assert.equal(statusJson.settings.widgetWidthPx, 640);
    assert.equal(statusJson.settings.widgetHeightPx, 360);

    // 4. PUT /api/livepix/config rejects unsafe or non-LivePix widget URLs with 400
    const badCfgRes = await fetch(`${baseUrl}/api/livepix/config`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        enabled: true,
        widgetUrl: 'javascript:alert(1)',
      }),
    });
    assert.equal(badCfgRes.status, 400);

    // 4b. PUT /api/livepix/config rejects private embed URL inside publicUrl with 400
    const badPublicRes = await fetch(`${baseUrl}/api/livepix/config`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        enabled: true,
        publicUrl: 'https://widget.livepix.gg/embed/secret_token',
      }),
    });
    assert.equal(badPublicRes.status, 400);

    // 4c. PUT /api/livepix/config rejects invalid goalWidgetUrl or qrWidgetUrl with 400
    const badGoalRes = await fetch(`${baseUrl}/api/livepix/config`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        goalEnabled: true,
        goalWidgetUrl: 'https://malicious.example/widget',
      }),
    });
    assert.equal(badGoalRes.status, 400);

    const badQrRes = await fetch(`${baseUrl}/api/livepix/config`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        qrEnabled: true,
        qrWidgetUrl: 'javascript:alert(1)',
      }),
    });
    assert.equal(badQrRes.status, 400);

    // 5. PUT /api/livepix/config persists all 3 LivePix widget embed links (Alert, Goal, QR) + free-form publicUrl & buttonUrl
    const cfgRes = await fetch(`${baseUrl}/api/livepix/config`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        enabled: true,
        publicUrl: 'https://livepix.gg/streamerlive',
        buttonUrl: 'Chave PIX: pix@streamer.live',
        widgetUrl: 'https://widget.livepix.gg/embed/98testwidget001',
        widgetWidthPx: 800,
        widgetHeightPx: 600,
        alertPosition: 'center',
        goalEnabled: true,
        goalWidgetUrl: 'https://widget.livepix.gg/embed/98testgoal002',
        qrEnabled: true,
        qrWidgetUrl: 'https://widget.livepix.gg/embed/98testqr003',
        qrSizeMode: 'custom',
        qrWidthPx: 220,
        qrHeightPx: 220,
      }),
    });
    assert.equal(cfgRes.status, 200);
    const cfgJson = await cfgRes.json();
    assert.equal(cfgJson.ok, true);
    assert.equal(cfgJson.settings.enabled, true);
    assert.equal(cfgJson.settings.publicUrl, 'https://livepix.gg/streamerlive');
    assert.equal(cfgJson.settings.buttonUrl, 'Chave PIX: pix@streamer.live');
    assert.equal(cfgJson.settings.widgetUrl, 'https://widget.livepix.gg/embed/98testwidget001');
    assert.equal(cfgJson.settings.widgetWidthPx, 800);
    assert.equal(cfgJson.settings.widgetHeightPx, 600);
    assert.equal(cfgJson.settings.alertPosition, 'center');
    assert.equal(cfgJson.settings.goalEnabled, true);
    assert.equal(cfgJson.settings.goalWidgetUrl, 'https://widget.livepix.gg/embed/98testgoal002');
    assert.equal(cfgJson.settings.qrEnabled, true);
    assert.equal(cfgJson.settings.qrWidgetUrl, 'https://widget.livepix.gg/embed/98testqr003');
    assert.equal(cfgJson.settings.qrWidthPx, 220);
    assert.equal(cfgJson.settings.qrHeightPx, 220);

    // 6. Confirm GET /api/livepix/status returns all 3 persisted widget links & free-form text settings
    const statusAfterRes = await fetch(`${baseUrl}/api/livepix/status`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const statusAfterJson = await statusAfterRes.json();
    assert.equal(statusAfterJson.settings.publicUrl, 'https://livepix.gg/streamerlive');
    assert.equal(statusAfterJson.settings.buttonUrl, 'Chave PIX: pix@streamer.live');
    assert.equal(statusAfterJson.settings.widgetUrl, 'https://widget.livepix.gg/embed/98testwidget001');
    assert.equal(statusAfterJson.settings.goalWidgetUrl, 'https://widget.livepix.gg/embed/98testgoal002');
    assert.equal(statusAfterJson.settings.qrWidgetUrl, 'https://widget.livepix.gg/embed/98testqr003');
    assert.equal(statusAfterJson.settings.enabled, true);
    assert.equal(statusAfterJson.settings.goalEnabled, true);
    assert.equal(statusAfterJson.settings.qrEnabled, true);

    // 7. Persist liveControlButtons via /api/account/settings and confirm on /api/auth/me
    const saveButtonsRes = await fetch(`${baseUrl}/api/account/settings`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        liveControlButtons: {
          pauseResume: { enabled: true, label: 'Pausar', resumeLabel: 'Retomar' },
          skipAlert: { enabled: true, label: 'Pular Alerta' },
        },
      }),
    });
    assert.equal(saveButtonsRes.status, 200);
    const meButtonsRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const meButtonsJson = await meButtonsRes.json();
    assert.equal(meButtonsJson.account.settings.liveControlButtons.pauseResume.enabled, true);
    assert.equal(meButtonsJson.account.settings.liveControlButtons.skipAlert.enabled, true);
  } finally {
    await cleanup();
  }
});

test('First-signup 1h bonus + progressive pricing enforcement: grants 1h once, enforces 6 plans (0%..25% OFF), rejects tampering, and keeps bonus independent of paid hours', async () => {
  const { baseUrl, runtime, cleanup } = await startIsolatedServer();
  try {
    const regA = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Pagante A',
        email: 'pagante.a@leveluplive.test',
        password: 'StrongPassword#2026',
      }),
    });
    assert.equal(regA.status, 201);
    const userA = await regA.json();
    assert.equal(userA.signupBonusGranted, true);
    assert.equal(userA.account.timeWallet.availableSeconds, 3600);
    assert.ok(userA.account.timeWallet.freeTrialGrantedAt !== null);
    assert.equal(userA.account.timeWallet.auditLogs[0]?.action, 'signup_bonus');
    assert.equal(userA.account.metrics.wallet?.balance ?? 0, 0);

    // Re-login with same user must NOT grant a second bonus
    const loginA = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'pagante.a@leveluplive.test',
        password: 'StrongPassword#2026',
      }),
    });
    assert.equal(loginA.status, 200);
    const loginAJson = await loginA.json();
    assert.equal(loginAJson.signupBonusGranted, false);
    assert.equal(loginAJson.account.timeWallet.availableSeconds, 3600);

    const regB = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Pagante B',
        email: 'pagante.b@leveluplive.test',
        password: 'StrongPassword#2026',
      }),
    });
    assert.equal(regB.status, 201);
    const userB = await regB.json();
    assert.equal(userB.signupBonusGranted, true);
    assert.equal(userB.account.timeWallet.availableSeconds, 3600);

    // 1. /api/payments/wallet returns the exact 6 canonical duration plans with progressive discounts
    const pkgsRes = await fetch(`${baseUrl}/api/payments/wallet`, {
      headers: { Authorization: `Bearer ${userA.token}` },
    });
    assert.equal(pkgsRes.status, 200);
    const pkgsJson = await pkgsRes.json();
    assert.equal(pkgsJson.packages.length, 6);
    assert.deepEqual(
      pkgsJson.packages.map(
        (p: {
          id: string;
          originalPriceBrl: number;
          priceBrl: number;
          hourlyRateBrl: number;
          discountLabel: string;
          featured?: boolean;
        }) => [p.id, p.originalPriceBrl, p.priceBrl, p.hourlyRateBrl, p.discountLabel, Boolean(p.featured)],
      ),
      [
        ['plan_1h', 0.99, 0.99, 0.99, '0%', false],
        ['plan_3h', 2.97, 2.82, 0.94, '5%', false],
        ['plan_6h', 5.94, 5.35, 0.89, '10%', false],
        ['plan_12h', 11.88, 10.1, 0.84, '15%', false],
        ['plan_24h', 23.76, 19.01, 0.79, '20%', false],
        ['plan_48h', 47.52, 35.64, 0.74, '25%', true],
      ],
    );

    // 2. Backend rejects client-side price tampering on both PIX & Card (400) and retired Checkout Pro (410)
    const tamperedPix = await fetch(`${baseUrl}/api/payments/pix`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userA.token}`,
      },
      body: JSON.stringify({ packageId: 'plan_48h', amountBrl: 0.99 }),
    });
    assert.equal(tamperedPix.status, 400);

    const tamperedCard = await fetch(`${baseUrl}/api/payments/card`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userA.token}`,
      },
      body: JSON.stringify({ packageId: 'plan_24h', amountBrl: 1.0 }),
    });
    assert.equal(tamperedCard.status, 400);

    const retiredCheckoutPro = await fetch(`${baseUrl}/api/payments/checkout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userA.token}`,
      },
      body: JSON.stringify({ packageId: 'plan_6h' }),
    });
    assert.equal(retiredCheckoutPro.status, 410);

    // 3. Approved payment atomically credits exact plan hours (6h = 21,600s) ON TOP of 1h bonus (total 25,200s) once and blocks duplicate mpPaymentId reuse
    const now = Date.now();
    const approvedA = await runtime.accountStore.recordOrUpdatePaymentOrderAsync(userA.account.id, {
      id: 'ord_test_6h_a',
      mpPaymentId: '777888999001',
      packageId: 'plan_6h',
      packageName: '6 horas',
      hours: 6,
      durationSeconds: 21_600,
      credits: 6,
      priceCents: 535,
      amountBrl: 5.35,
      method: 'pix',
      status: 'approved',
      createdAt: now,
      updatedAt: now,
      creditedAt: null,
    });
    assert.equal(approvedA.ok, true);
    if (!approvedA.ok) return;
    assert.equal(approvedA.newlyCredited, true);
    assert.equal(approvedA.account.timeWallet.availableSeconds, 3600 + 21_600);
    assert.ok(approvedA.account.timeWallet.freeTrialGrantedAt !== null);

    // Replay same orderId -> idempotent, stays 25,200s
    const replayA = await runtime.accountStore.recordOrUpdatePaymentOrderAsync(userA.account.id, {
      ...approvedA.order,
      status: 'approved',
    });
    assert.equal(replayA.ok, true);
    if (!replayA.ok) return;
    assert.equal(replayA.newlyCredited, false);
    assert.equal(replayA.account.timeWallet.availableSeconds, 3600 + 21_600);

    // Reusing the SAME mpPaymentId on another account must fail with 409
    const stolenPaymentReuse = await runtime.accountStore.recordOrUpdatePaymentOrderAsync(
      userB.account.id,
      {
        id: 'ord_test_stolen_b',
        mpPaymentId: '777888999001',
        packageId: 'plan_48h',
        packageName: '48 horas',
        hours: 48,
        durationSeconds: 172_800,
        credits: 48,
        priceCents: 3564,
        amountBrl: 35.64,
        method: 'pix',
        status: 'approved',
        createdAt: now,
        updatedAt: now,
        creditedAt: null,
      },
    );
    assert.equal(stolenPaymentReuse.ok, false);
    if (!stolenPaymentReuse.ok) {
      assert.equal(stolenPaymentReuse.statusCode, 409);
    }

    // 4. Exhausting User B's 1h bonus (to 0s) strictly blocks starting a live without hours
    await runtime.accountStore.adjustUserTimeAdminAsync(userB.account.id, {
      deltaSeconds: -3600,
      operation: 'remove',
      reason: 'Simula término da 1h bônus',
      actorEmail: 'bottaraujoalisson@gmail.com',
    });
    const unpaidConnect = await fetch(`${baseUrl}/api/tiktok/connect`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userB.token}`,
      },
      body: JSON.stringify({ username: 'teste_unpaid' }),
    });
    assert.equal(unpaidConnect.status, 403);
  } finally {
    await cleanup();
  }
});

test('Administrator (bottaraujoalisson@gmail.com) can freely play and test games without any bound account or active live, while regular users remain strictly blocked', async () => {
  const { runtime, baseUrl, cleanup } = await startIsolatedServer();

  try {
    // 1. Register regular user (unbound: tiktokBinding === null, offline: status === 'idle')
    const regUserRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Streamer Comum Sem Conta Vinculada',
        email: 'comum.sem.conta@leveluplive.test',
        password: 'PasswordComum#2026',
      }),
    });
    assert.equal(regUserRes.status, 201);
    const regularUser = await regUserRes.json();
    assert.equal(regularUser.account.isAdmin, undefined);
    assert.equal(regularUser.account.tiktokBinding, null);

    // Regular user CANNOT start quiz battery, reveal answers, trigger intermission, or simulate admin votes without an active live
    const regularStartRes = await fetch(`${baseUrl}/api/quiz/start-battery`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regularUser.token}`,
      },
    });
    assert.equal(regularStartRes.status, 409);

    const regularRevealRes = await fetch(`${baseUrl}/api/quiz/reveal`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regularUser.token}`,
      },
      body: JSON.stringify({ revealed: true }),
    });
    assert.equal(regularRevealRes.status, 409);

    const regularSimVoteRes = await fetch(`${baseUrl}/api/quiz/admin-test-vote`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regularUser.token}`,
      },
      body: JSON.stringify({ letter: 'A' }),
    });
    assert.equal(regularSimVoteRes.status, 403);

    // 2. Authenticate Administrator (bottaraujoalisson@gmail.com) with ZERO bound TikTok account (tiktokBinding === null)
    const regAdminRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Alisson Administrador',
        email: 'bottaraujoalisson@gmail.com',
        password: 'AdminMasterPassword#2026',
      }),
    });
    assert.equal(regAdminRes.status, 201);
    const adminUser = await regAdminRes.json();
    assert.equal(adminUser.account.isAdmin, true);
    assert.equal(adminUser.account.tiktokBinding, null);

    // Administrator CAN freely start quiz battery, simulate votes A/B/C, reveal answers, and trigger intermission offline & without bound account
    const adminStartRes = await fetch(`${baseUrl}/api/quiz/start-battery`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminUser.token}`,
      },
    });
    assert.equal(adminStartRes.status, 200);
    const startedQuiz = await adminStartRes.json();
    assert.equal(startedQuiz.roundActive, true);
    assert.equal(startedQuiz.phase, 'question');

    const adminVoteRes = await fetch(`${baseUrl}/api/quiz/admin-test-vote`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminUser.token}`,
      },
      body: JSON.stringify({ letter: 'A' }),
    });
    assert.equal(adminVoteRes.status, 200);
    const votedQuiz = await adminVoteRes.json();
    assert.equal(votedQuiz.totalVotes, 1);

    const adminRevealRes = await fetch(`${baseUrl}/api/quiz/reveal`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminUser.token}`,
      },
      body: JSON.stringify({ revealed: true }),
    });
    assert.equal(adminRevealRes.status, 200);
    const revealedQuiz = await adminRevealRes.json();
    assert.equal(revealedQuiz.revealed, true);

    const adminIntermissionRes = await fetch(`${baseUrl}/api/quiz/trigger-intermission`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminUser.token}`,
      },
    });
    assert.equal(adminIntermissionRes.status, 200);
    const intermissionQuiz = await adminIntermissionRes.json();
    assert.equal(intermissionQuiz.phase, 'intermission');

    void runtime;
  } finally {
    await cleanup();
  }
});

test('HTTP Integration: Battle TikTok rankings bind strictly to accountId, survive @handle switches, isolate accounts, and support live-capture lookup by accountId', async () => {
  const { baseUrl, cleanup } = await startIsolatedServer();
  try {
    // 1. Register Account A & Account B
    const regARes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Streamer Ranking A',
        email: 'ranking.a@leveluplive.test',
        password: 'RankingPassA#2026',
      }),
    });
    assert.equal(regARes.status, 201);
    const userA = await regARes.json();
    const tokenA = userA.token as string;
    const accountIdA = userA.account.id as string;

    const regBRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Streamer Ranking B',
        email: 'ranking.b@leveluplive.test',
        password: 'RankingPassB#2026',
      }),
    });
    assert.equal(regBRes.status, 201);
    const userB = await regBRes.json();
    const tokenB = userB.token as string;
    const accountIdB = userB.account.id as string;

    // 2. Unauthenticated ranking routes return 401
    const unauthGet = await fetch(`${baseUrl}/api/battle-tiktok/weekly-top`);
    assert.equal(unauthGet.status, 401);

    // 3. Account A can GET & PUT rankings even BEFORE binding any TikTok @handle!
    const initGetRes = await fetch(`${baseUrl}/api/battle-tiktok/weekly-top`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(initGetRes.status, 200);
    const initGet = await initGetRes.json();
    assert.equal(initGet.ok, true);
    assert.equal(initGet.accountId, accountIdA);
    assert.equal(initGet.boundUsername, null);

    const putRes = await fetch(`${baseUrl}/api/battle-tiktok/weekly-top`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        accountId: accountIdA,
        weeklyTop: {
          weekKey: initGet.weekKey,
          accountId: accountIdA,
          coinsWinnersByUser: {
            campeao_a: { userKey: 'campeao_a', nickname: 'Campeao A', avatarUrl: null, wins: 5 },
          },
          biggestGift: {
            userKey: 'campeao_a',
            nickname: 'Campeao A',
            avatarUrl: null,
            giftName: 'Leão',
            giftImageUrl: null,
            coins: 29999,
          },
          creditedRoundKeys: ['r-http-1'],
        },
        dailyState: {
          dayKey: initGet.dailyState.dayKey,
          accountId: accountIdA,
          roundNumber: 4,
          topCoinsWinner: { userKey: 'campeao_a', nickname: 'Campeao A', avatarUrl: null, wins: 3 },
        },
      }),
    });
    assert.equal(putRes.status, 200);
    const putJson = await putRes.json();
    assert.equal(putJson.ok, true);
    assert.equal(putJson.accountId, accountIdA);
    assert.equal(putJson.weeklyTop.topCoinsWinner?.userKey, 'campeao_a');
    assert.equal(putJson.weeklyTop.biggestGift?.coins, 29999);
    assert.equal(putJson.dailyState.roundNumber, 4);

    // 4. Attempting to PUT with another account's expectedAccountId returns 409
    const badExpectedRes = await fetch(`${baseUrl}/api/battle-tiktok/weekly-top`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        accountId: accountIdB,
        weeklyTop: putJson.weeklyTop,
      }),
    });
    assert.equal(badExpectedRes.status, 409);

    // 5. Bind @canal_one on Account A, then switch to @canal_two -> rankings stay intact!
    const bind1Res = await fetch(`${baseUrl}/api/account/tiktok-binding`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ username: '@canal_one', confirmed30DayLock: true }),
    });
    assert.equal(bind1Res.status, 200);

    const bind2Res = await fetch(`${baseUrl}/api/account/tiktok-binding`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ username: '@canal_two', confirmed30DayLock: true }),
    });
    assert.equal(bind2Res.status, 200);
    const bind2Json = await bind2Res.json();
    assert.equal(bind2Json.weeklyProgressReset, false);

    // 6. Verify Account A's rankings survived the @handle switch via GET & public live-capture state
    const afterSwitchRes = await fetch(`${baseUrl}/api/battle-tiktok/weekly-top`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(afterSwitchRes.status, 200);
    const afterSwitch = await afterSwitchRes.json();
    assert.equal(afterSwitch.accountId, accountIdA);
    assert.equal(afterSwitch.boundUsername, 'canal_two');
    assert.equal(afterSwitch.weeklyTop.topCoinsWinner?.userKey, 'campeao_a');
    assert.equal(afterSwitch.weeklyTop.biggestGift?.coins, 29999);
    assert.equal(afterSwitch.dailyState.roundNumber, 4);

    const captureStateRes = await fetch(
      `${baseUrl}/api/live-capture/state?accountId=${encodeURIComponent(accountIdA)}`,
    );
    assert.equal(captureStateRes.status, 200);
    const captureState = await captureStateRes.json();
    assert.equal(captureState.accountId, accountIdA);
    assert.equal(captureState.weeklyTop?.topCoinsWinner?.userKey, 'campeao_a');
    assert.equal(captureState.dailyState?.roundNumber, 4);

    // 7. Account B binds released @canal_one -> Account B's rankings are completely isolated & empty
    const bindBRes = await fetch(`${baseUrl}/api/account/tiktok-binding`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenB}`,
      },
      body: JSON.stringify({ username: '@canal_one' }),
    });
    assert.equal(bindBRes.status, 200);

    const getBRes = await fetch(`${baseUrl}/api/battle-tiktok/weekly-top`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.equal(getBRes.status, 200);
    const getB = await getBRes.json();
    assert.equal(getB.accountId, accountIdB);
    assert.equal(getB.weeklyTop.topCoinsWinner, null);
    assert.equal(getB.dailyState.roundNumber, 1);

    // 8. Reset rankings on Account A requires confirmed: true and clears both daily & weekly cleanly
    const unconfirmedResetRes = await fetch(`${baseUrl}/api/battle-tiktok/reset-rankings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ scope: 'both' }),
    });
    assert.equal(unconfirmedResetRes.status, 400);

    const resetRes = await fetch(`${baseUrl}/api/battle-tiktok/reset-rankings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ scope: 'both', confirmed: true }),
    });
    assert.equal(resetRes.status, 200);
    const resetJson = await resetRes.json();
    assert.equal(resetJson.ok, true);
    assert.equal(resetJson.accountId, accountIdA);
    assert.equal(resetJson.weeklyTop.topCoinsWinner, null);
    assert.equal(resetJson.dailyState.roundNumber, 1);
  } finally {
    await cleanup();
  }
});





