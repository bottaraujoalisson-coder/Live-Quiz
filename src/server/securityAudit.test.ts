import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { createServerRuntime } from '../../server.ts';
import {
  decryptServerSecret,
  encryptServerSecret,
  isValidPublicHttpsNotificationUrl,
  verifyMercadoPagoPayoutWebhookSignature,
} from './mercadoPagoPayoutsService.ts';
import { verifyMercadoPagoWebhookSignature } from './mercadoPagoService.ts';
import { redactSensitiveFields } from './observability.ts';
import { createQuizQuestionInDatabase } from './quizDatabase.ts';
import { renderTikTokOAuthPopupHtml, resolveTikTokOrigin } from './tiktokOAuth.ts';
import { sanitizeLivePixPayloadCurrency, validateLivePixWidgetUrl } from '../utils/livepixHelpers.ts';

async function startAuditServer() {
  const scope = `sec-audit-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const runtime = await createServerRuntime({
    port: 0,
    skipFrontend: true,
    skipDatabaseHydration: true,
    storageDir: scope,
  });
  await new Promise<void>((resolve) => {
    runtime.server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = runtime.server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    runtime,
    baseUrl,
    cleanup: async () => {
      try {
        await Promise.all([
          runtime.accountStore.purgeScopeFromSupabaseAsync(),
          runtime.platformDataRepo.purgeScopeFromSupabaseAsync(),
        ]);
      } finally {
        await runtime.close();
      }
    },
  };
}

function extractCookiePair(res: Response): string {
  const raw = res.headers.get('set-cookie') || '';
  return raw.split(';')[0] || '';
}

test('Security Audit: CSRF blocks cross-site cookie mutations on admin, account, quiz, livepix, and live-capture routes', async () => {
  const { baseUrl, cleanup } = await startAuditServer();
  try {
    const adminReg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Admin CSRF',
        email: 'bottaraujoalisson@gmail.com',
        password: 'StrongPassword#2026',
      }),
    });
    assert.equal(adminReg.status, 201);
    const adminCookie = extractCookiePair(adminReg);
    assert.ok(adminCookie.startsWith('tlq_vault='));

    const userReg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Victim User',
        email: 'victim.csrf@example.com',
        password: 'StrongPassword#2026',
      }),
    });
    assert.equal(userReg.status, 201);
    const userJson = (await userReg.json()) as { token: string; account: { id: string } };
    const userCookie = extractCookiePair(userReg);

    // 1. Cross-site cookie-only POST to admin time-adjust MUST be rejected with 403
    const csrfAdminAdjust = await fetch(
      `${baseUrl}/api/admin/accounts/${encodeURIComponent(userJson.account.id)}/time-adjust`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: adminCookie,
          Origin: 'https://evil-attacker.example',
        },
        body: JSON.stringify({
          operation: 'add',
          deltaSeconds: 3600,
          reason: 'CSRF attack',
        }),
      },
    );
    assert.equal(csrfAdminAdjust.status, 403);

    // 2. Cross-site cookie-only DELETE to admin account deletion MUST be rejected with 403
    const csrfAdminDelete = await fetch(
      `${baseUrl}/api/admin/accounts/${encodeURIComponent(userJson.account.id)}`,
      {
        method: 'DELETE',
        headers: {
          Cookie: adminCookie,
          Origin: 'https://evil-attacker.example',
        },
      },
    );
    assert.equal(csrfAdminDelete.status, 403);

    // 3. Cross-site cookie-only PUT to LivePix config MUST be rejected with 403
    const csrfLivePix = await fetch(`${baseUrl}/api/livepix/config`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: userCookie,
        Origin: 'https://evil-attacker.example',
      },
      body: JSON.stringify({ enabled: true, widgetUrl: 'https://widget.livepix.gg/embed/abc' }),
    });
    assert.equal(csrfLivePix.status, 403);

    // 4. Cross-site cookie-only POST to tower-victory and live-capture mirror MUST be rejected with 403
    const csrfTower = await fetch(`${baseUrl}/api/account/tower-victory`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: userCookie,
        Origin: 'https://evil-attacker.example',
      },
      body: JSON.stringify({ victories: 1 }),
    });
    assert.equal(csrfTower.status, 403);

    const csrfMirror = await fetch(`${baseUrl}/api/live-capture/mirror`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: userCookie,
        Origin: 'https://evil-attacker.example',
      },
      body: JSON.stringify({ gameId: 'quiz', state: { hijacked: true } }),
    });
    assert.equal(csrfMirror.status, 403);

    // 5. Same-origin cookie request succeeds on /api/account/tower-victory AND caps absurd victories input
    const legitTower = await fetch(`${baseUrl}/api/account/tower-victory`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: userCookie,
        Origin: baseUrl,
      },
      body: JSON.stringify({ victories: 999999 }),
    });
    assert.equal(legitTower.status, 200);
    const towerJson = (await legitTower.json()) as {
      ok: boolean;
      account: { metrics: { totalTowerVictories?: number } };
    };
    assert.equal(towerJson.ok, true);
    assert.ok(
      typeof towerJson.account.metrics.totalTowerVictories === 'number' &&
        towerJson.account.metrics.totalTowerVictories <= 100_000,
    );
  } finally {
    await cleanup();
  }
});

test('Security Audit: Live capture restricts wildcard CORS on mutations and enforces strict cross-tenant isolation', async () => {
  const { baseUrl, cleanup } = await startAuditServer();
  try {
    // 1. Public GET /api/live-capture/state allows wildcard CORS for OBS/Live Studio
    const publicGet = await fetch(`${baseUrl}/api/live-capture/state`);
    assert.equal(publicGet.status, 200);
    assert.equal(publicGet.headers.get('access-control-allow-origin'), '*');

    // 2. Preflight OPTIONS for PUT /api/live-capture/config & POST /api/live-capture/mirror MUST NOT grant wildcard CORS
    const putPreflight = await fetch(`${baseUrl}/api/live-capture/config`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://evil.example',
        'Access-Control-Request-Method': 'PUT',
      },
    });
    assert.notEqual(putPreflight.headers.get('access-control-allow-origin'), '*');

    const postPreflight = await fetch(`${baseUrl}/api/live-capture/mirror`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://evil.example',
        'Access-Control-Request-Method': 'POST',
      },
    });
    assert.notEqual(postPreflight.headers.get('access-control-allow-origin'), '*');

    // 3. Register User A (bound to @streamer_alpha) and User B (bound to @streamer_beta)
    const regA = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Streamer Alpha',
        email: 'alpha.isolation@example.com',
        password: 'StrongPassword#2026',
      }),
    });
    const jsonA = (await regA.json()) as { token: string; account: { id: string } };

    const regB = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Streamer Beta',
        email: 'beta.isolation@example.com',
        password: 'StrongPassword#2026',
      }),
    });
    const jsonB = (await regB.json()) as { token: string; account: { id: string } };

    const bindA = await fetch(`${baseUrl}/api/account/tiktok-binding`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${jsonA.token}`,
      },
      body: JSON.stringify({ username: '@streamer_alpha', confirmed30DayLock: true }),
    });
    assert.equal(bindA.status, 200);

    const bindB = await fetch(`${baseUrl}/api/account/tiktok-binding`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${jsonB.token}`,
      },
      body: JSON.stringify({ username: '@streamer_beta', confirmed30DayLock: true }),
    });
    assert.equal(bindB.status, 200);

    // 4. User B attempts to hijack User A's live-capture config and mirror -> MUST be blocked with 403
    const hijackConfig = await fetch(`${baseUrl}/api/live-capture/config`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${jsonB.token}`,
      },
      body: JSON.stringify({ tiktokUsername: 'streamer_alpha', activeGameId: 'quiz' }),
    });
    assert.equal(hijackConfig.status, 403);

    const hijackMirror = await fetch(`${baseUrl}/api/live-capture/mirror`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${jsonB.token}`,
      },
      body: JSON.stringify({
        gameId: 'quiz',
        username: 'streamer_alpha',
        state: { score: 9999 },
      }),
    });
    assert.equal(hijackMirror.status, 403);

    // 5. Explicit ?accountId=nonexistent MUST NOT fall back to leaking User A's rankings/state
    const missingState = await fetch(
      `${baseUrl}/api/live-capture/state?accountId=usr_does_not_exist_12345`,
    );
    assert.equal(missingState.status, 200);
    const missingJson = (await missingState.json()) as {
      accountId: string | null;
      weeklyTop: unknown;
      snapshot: { status: string };
    };
    assert.equal(missingJson.accountId, null);
    assert.equal(missingJson.weeklyTop, null);
    assert.equal(missingJson.snapshot.status, 'idle');
  } finally {
    await cleanup();
  }
});

test('Security Audit: Partner accounts are blocked from display-name password recovery', async () => {
  const { baseUrl, cleanup } = await startAuditServer();
  try {
    const adminReg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Admin Partner Guard',
        email: 'bottaraujoalisson@gmail.com',
        password: 'StrongPassword#2026',
      }),
    });
    const adminJson = (await adminReg.json()) as { token: string };

    const partnerReg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Public Partner Channel',
        email: 'partner.guard@example.com',
        password: 'StrongPassword#2026',
      }),
    });
    assert.equal(partnerReg.status, 201);
    const partnerJson = (await partnerReg.json()) as { account: { id: string } };

    const promoteRes = await fetch(
      `${baseUrl}/api/admin/partners/${encodeURIComponent(partnerJson.account.id)}/activate`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminJson.token}`,
        },
        body: JSON.stringify({
          customReferralCode: 'GUARD2026',
          commissionRate: 20,
        }),
      },
    );
    assert.ok(promoteRes.status === 200 || promoteRes.status === 201);

    // Attempting unauthenticated password reset with email + public displayName MUST be rejected with 403
    const recoverRes = await fetch(`${baseUrl}/api/auth/recover-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'partner.guard@example.com',
        displayName: 'Public Partner Channel',
        newPassword: 'AttackerPassword#2026',
      }),
    });
    assert.equal(recoverRes.status, 403);
  } finally {
    await cleanup();
  }
});

test('Security Audit: Concurrent payment credit + admin adjustment + live billing serialize cleanly under wallet mutex', async () => {
  const { runtime, cleanup } = await startAuditServer();
  try {
    const reg = await runtime.accountStore.registerAsync({
      displayName: 'Concurrency Streamer',
      email: 'concurrency.wallet@example.com',
      password: 'StrongPassword#2026',
    });
    assert.equal(reg.ok, true);
    if (!reg.ok) return;
    const userId = reg.account.id;
    const initialSeconds = reg.account.timeWallet.availableSeconds;
    assert.equal(initialSeconds, 3600);
    const now = Date.now();

    // Fire payment credit + 2 admin time adjustments concurrently on the same account
    const [payRes, adj1, adj2] = await Promise.all([
      runtime.accountStore.recordOrUpdatePaymentOrderAsync(userId, {
        id: 'ord_conc_1',
        mpPaymentId: '9988776655',
        packageId: 'plan_1h',
        packageName: '1 hora',
        hours: 1,
        durationSeconds: 3600,
        credits: 1,
        priceCents: 99,
        amountBrl: 0.99,
        method: 'pix',
        status: 'approved',
        createdAt: now,
        updatedAt: now,
        creditedAt: null,
      }),
      runtime.accountStore.adjustUserTimeAdminAsync(userId, {
        operation: 'add',
        deltaSeconds: 600,
        reason: 'Bonus 1',
        actorEmail: 'bottaraujoalisson@gmail.com',
        idempotencyKey: 'conc_key_1',
      }),
      runtime.accountStore.adjustUserTimeAdminAsync(userId, {
        operation: 'add',
        deltaSeconds: 300,
        reason: 'Bonus 2',
        actorEmail: 'bottaraujoalisson@gmail.com',
        idempotencyKey: 'conc_key_2',
      }),
    ]);

    assert.equal(payRes.ok, true);
    assert.equal(adj1.ok, true);
    assert.equal(adj2.ok, true);

    const finalAcc = runtime.accountStore.getAccountById(userId);
    assert.ok(finalAcc);
    // Exact sum without lost updates: initial 3600 (signup bonus) + 3600 (paid) + 600 + 300 = 8100s
    assert.equal(finalAcc.timeWallet.availableSeconds, initialSeconds + 3600 + 600 + 300);
  } finally {
    await cleanup();
  }
});

test('Security Audit: Crypto fail-fast in production, webhook signature without xRequestId, OAuth postMessage origin safety, and quiz __sys_ guard', async () => {
  // 1. encryptServerSecret throws in production when no secret env var is set
  const prevNodeEnv = process.env.NODE_ENV;
  const prevAuthSecret = process.env.AUTH_SECRET;
  const prevSupaSecret = process.env.SUPABASE_SECRET_KEY;
  const prevSupaRole = process.env.SUPABASE_SERVICE_ROLE_KEY;
  try {
    process.env.NODE_ENV = 'production';
    delete process.env.AUTH_SECRET;
    delete process.env.SUPABASE_SECRET_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    assert.throws(() => encryptServerSecret('APP_USR-secret-token'), /AUTH_SECRET/);

    process.env.AUTH_SECRET = 'test_prod_secret_key_for_unit_test_only_123456';
    const enc = encryptServerSecret('APP_USR-secret-token');
    assert.equal(decryptServerSecret(enc), 'APP_USR-secret-token');
  } finally {
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    if (prevAuthSecret === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = prevAuthSecret;
    if (prevSupaSecret === undefined) delete process.env.SUPABASE_SECRET_KEY;
    else process.env.SUPABASE_SECRET_KEY = prevSupaSecret;
    if (prevSupaRole === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevSupaRole;
  }

  // 2. Payout webhook signature verifies properly when xRequestId is empty and rejects stale replays
  const secret = 'whsec_test_12345';
  const ts = String(Math.floor(Date.now() / 1000));
  const dataId = 'payout_987654';
  const manifestWithoutReqId = `id:${dataId};ts:${ts};`;
  const v1 = crypto.createHmac('sha256', secret).update(manifestWithoutReqId).digest('hex');
  assert.equal(
    verifyMercadoPagoPayoutWebhookSignature({
      webhookSecret: secret,
      xSignature: `ts=${ts},v1=${v1}`,
      xRequestId: '',
      dataId,
    }),
    true,
  );
  // Stale replay (> 300s old) MUST be rejected even with valid HMAC
  const staleTs = '1700000000';
  const staleV1 = crypto
    .createHmac('sha256', secret)
    .update(`id:${dataId};ts:${staleTs};`)
    .digest('hex');
  assert.equal(
    verifyMercadoPagoPayoutWebhookSignature({
      webhookSecret: secret,
      xSignature: `ts=${staleTs},v1=${staleV1}`,
      xRequestId: '',
      dataId,
    }),
    false,
  );
  assert.equal(
    verifyMercadoPagoPayoutWebhookSignature({
      webhookSecret: secret,
      xSignature: `ts=${ts},v1=${'0'.repeat(64)}`,
      xRequestId: '',
      dataId,
    }),
    false,
  );

  // 3. TikTok OAuth popup never emits wildcard '*' targetOrigin and never embeds raw Bearer token
  const html = renderTikTokOAuthPopupHtml({
    ok: true,
    origin: 'javascript:alert(1)',
    token: 'tok_secret_should_never_appear_in_html',
  });
  assert.equal(html.includes("postMessage(payload, '*')"), false);
  assert.equal(html.includes('var targetOrigin = ""'), true);
  assert.equal(html.includes('if (targetOrigin && window.opener'), true);
  assert.equal(html.includes('tok_secret_should_never_appear_in_html'), false);

  // 4. Quiz DB rejects internal __sys_ / __t_ reserved categories
  const reservedRes = await createQuizQuestionInDatabase({
    category: '__sys_platform_config__',
    question: 'Tentativa de injeção de categoria interna?',
    options: ['A', 'B', 'C'],
    correctOption: 0,
  });
  assert.equal(reservedRes.ok, false);
});

test('Integration Audit: PUT /api/account/profile preserves HttpOnly cookie session token on subsequent requests', async () => {
  const { baseUrl, cleanup } = await startAuditServer();
  try {
    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({
        displayName: 'Cookie Streamer',
        email: 'cookie.profile@example.com',
        password: 'StrongPassword#2026',
      }),
    });
    assert.equal(reg.status, 201);
    const setCookie = reg.headers.get('set-cookie') || '';
    const initialCookie = setCookie.split(';')[0];
    assert.ok(initialCookie.startsWith('tlq_vault='));

    // Update profile using ONLY the HttpOnly cookie (no Authorization header)
    const profRes = await fetch(`${baseUrl}/api/account/profile`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        Cookie: initialCookie,
      },
      body: JSON.stringify({ displayName: 'Cookie Streamer Updated' }),
    });
    assert.equal(profRes.status, 200);
    const rotatedSetCookie = profRes.headers.get('set-cookie') || '';
    const updatedCookie = rotatedSetCookie ? rotatedSetCookie.split(';')[0] : initialCookie;

    // Subsequent authenticated request with the updated cookie MUST stay authenticated (200, not 401)
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: updatedCookie },
    });
    assert.equal(meRes.status, 200);
    const meJson = (await meRes.json()) as {
      ok?: boolean;
      account?: { displayName?: string };
    };
    assert.equal(meJson.ok, true);
    assert.equal(meJson.account?.displayName, 'Cookie Streamer Updated');
  } finally {
    await cleanup();
  }
});

test('Cybersecurity Audit Regression Suite (VULN-01, VULN-08, VULN-12, VULN-15, VULN-16, VULN-20, VULN-27)', async () => {
  // 1. SSRF / Private IP / Non-443 port checks on notification URLs (VULN-15)
  assert.equal(isValidPublicHttpsNotificationUrl('https://leveluplive.com.br/api/partner/withdrawals/payout-webhook'), true);
  assert.equal(isValidPublicHttpsNotificationUrl('https://127.0.0.1/hook'), false);
  assert.equal(isValidPublicHttpsNotificationUrl('https://169.254.169.254/latest/meta-data/'), false);
  assert.equal(isValidPublicHttpsNotificationUrl('https://10.0.0.5/internal'), false);
  assert.equal(isValidPublicHttpsNotificationUrl('https://[::1]/hook'), false);
  assert.equal(isValidPublicHttpsNotificationUrl('https://user:pass@leveluplive.com.br/hook'), false);
  assert.equal(isValidPublicHttpsNotificationUrl('https://leveluplive.com.br:8443/hook'), false);

  // 2. Host header poisoning defense in resolveTikTokOrigin (VULN-08 / VULN-15)
  assert.equal(
    resolveTikTokOrigin({ host: 'evil.attacker.com', proto: 'https', appUrl: 'https://leveluplive.com.br' }),
    'https://leveluplive.com.br',
  );

  // 3. LivePix URL validation rejects credentials & non-443 ports + payload recursion/prototype guard (VULN-16 / VULN-33)
  assert.equal(validateLivePixWidgetUrl('https://user:pass@widget.livepix.gg/embed/abc').ok, false);
  assert.equal(validateLivePixWidgetUrl('https://widget.livepix.gg:8443/embed/abc').ok, false);
  const deepObj: Record<string, unknown> = { currency: 'BRL' };
  let cursor = deepObj;
  for (let i = 0; i < 40; i += 1) {
    const next: Record<string, unknown> = { currency: 'USD' };
    cursor.child = next;
    cursor = next;
  }
  const sanitizedDeep = sanitizeLivePixPayloadCurrency(deepObj) as Record<string, unknown>;
  assert.equal(sanitizedDeep.currency, '');
  assert.equal(Object.prototype.hasOwnProperty.call(sanitizedDeep, '__proto__'), false);

  // 4. Structured log redaction (VULN-20): deep truncation, Bearer scrubbing, PIX/CPF redaction
  const redacted = redactSensitiveFields({
    pixKey: '52998224725',
    cpf: '12345678901',
    note: 'Header Authorization: Bearer abcdef1234567890secret',
    nested: { a: { b: { c: { d: { e: { secretLeak: 'hidden' } } } } } },
  }) as Record<string, unknown>;
  assert.equal(redacted.pixKey, '[REDACTED]');
  assert.equal(redacted.cpf, '[REDACTED]');
  assert.equal(String(redacted.note).includes('abcdef1234567890secret'), false);
  assert.equal(JSON.stringify(redacted).includes('hidden'), false);
  assert.equal(JSON.stringify(redacted).includes('[MAX_DEPTH_TRUNCATED]'), true);

  // 5. Mercado Pago payment webhook fail-closed in production without secret + rejects stale timestamps (VULN-12)
  const prevNodeEnv = process.env.NODE_ENV;
  const prevMpSecret = process.env.MERCADOPAGO_WEBHOOK_SECRET;
  try {
    process.env.NODE_ENV = 'production';
    delete process.env.MERCADOPAGO_WEBHOOK_SECRET;
    assert.equal(
      verifyMercadoPagoWebhookSignature({
        xSignature: undefined,
        xRequestId: 'req-1',
        dataId: '12345',
      }),
      false,
    );
    process.env.MERCADOPAGO_WEBHOOK_SECRET = 'prod_wh_secret_123';
    const oldTs = '1700000000';
    const oldSig = crypto
      .createHmac('sha256', 'prod_wh_secret_123')
      .update(`id:12345;request-id:req-1;ts:${oldTs};`)
      .digest('hex');
    assert.equal(
      verifyMercadoPagoWebhookSignature({
        xSignature: `ts=${oldTs},v1=${oldSig}`,
        xRequestId: 'req-1',
        dataId: '12345',
      }),
      false,
    );
  } finally {
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    if (prevMpSecret === undefined) delete process.env.MERCADOPAGO_WEBHOOK_SECRET;
    else process.env.MERCADOPAGO_WEBHOOK_SECRET = prevMpSecret;
  }

  // 6. HTTP checks: anti-clickjacking headers (VULN-27), MP webhook parameter mismatch (VULN-12),
  //    uniform 403 on displayName-only password recovery (VULN-01), and unfiltered live-capture isolation (VULN-19)
  const { baseUrl, cleanup } = await startAuditServer();
  try {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.headers.get('x-frame-options'), 'DENY');
    assert.ok(
      (healthRes.headers.get('content-security-policy') || '').includes("frame-ancestors 'none'"),
    );

    const mpMismatch = await fetch(`${baseUrl}/api/payments/webhook?data.id=111111111`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: { id: '222222222' } }),
    });
    assert.equal(mpMismatch.status, 400);

    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Target Recovery Victim',
        email: 'victim.recover@example.com',
        password: 'StrongPassword#2026',
      }),
    });
    assert.equal(reg.status, 201);

    const recoverAto = await fetch(`${baseUrl}/api/auth/recover-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'victim.recover@example.com',
        displayName: 'Target Recovery Victim',
        newPassword: 'AttackerPassword#999',
      }),
    });
    assert.equal(recoverAto.status, 403);

    // Unfiltered live-capture state must return null accountId (never leak another tenant's records)
    const capState = await fetch(`${baseUrl}/api/live-capture/state`);
    assert.equal(capState.status, 200);
    const capJson = (await capState.json()) as { accountId: string | null };
    assert.equal(capJson.accountId, null);
  } finally {
    await cleanup();
  }
});

test('Security Audit: End-to-end single-use password recovery flow (admin code issuance, reset, session revocation, replay rejection)', async () => {
  const { baseUrl, cleanup } = await startAuditServer();
  try {
    // 1. Register admin & regular user
    const adminReg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Admin Recovery',
        email: 'bottaraujoalisson@gmail.com',
        password: 'AdminPassword#2026',
      }),
    });
    assert.equal(adminReg.status, 201);
    const adminJson = (await adminReg.json()) as { token: string; account: { id: string } };

    const userReg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: 'User Recovery Flow',
        email: 'recover.flow@example.com',
        password: 'OldPassword#2026',
      }),
    });
    assert.equal(userReg.status, 201);
    const userJson = (await userReg.json()) as { token: string; account: { id: string } };

    // 2. Public request-password-reset endpoint responds uniformly (200) without enumerating
    const reqReset = await fetch(`${baseUrl}/api/auth/request-password-reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'recover.flow@example.com' }),
    });
    assert.equal(reqReset.status, 200);
    const reqResetJson = (await reqReset.json()) as { ok: boolean };
    assert.equal(reqResetJson.ok, true);

    // 3. Non-admin MUST NOT be able to generate a recovery code for another account
    const nonAdminGen = await fetch(
      `${baseUrl}/api/admin/accounts/${encodeURIComponent(userJson.account.id)}/recovery-token`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${userJson.token}`,
        },
        body: JSON.stringify({}),
      },
    );
    assert.equal(nonAdminGen.status, 403);

    // 4. Admin generates a single-use recovery code for the user
    const adminGen = await fetch(
      `${baseUrl}/api/admin/accounts/${encodeURIComponent(userJson.account.id)}/recovery-token`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminJson.token}`,
        },
        body: JSON.stringify({}),
      },
    );
    assert.equal(adminGen.status, 200);
    assert.equal(adminGen.headers.get('cache-control'), 'no-store');
    const genJson = (await adminGen.json()) as {
      ok: boolean;
      recoveryToken: string;
      expiresInMinutes: number;
    };
    assert.equal(genJson.ok, true);
    assert.ok(genJson.recoveryToken.includes('.'));
    assert.equal(genJson.expiresInMinutes, 15);

    // 5. Using the token with the WRONG email MUST fail with 403
    const wrongEmailReset = await fetch(`${baseUrl}/api/auth/recover-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'bottaraujoalisson@gmail.com',
        recoveryToken: genJson.recoveryToken,
        newPassword: 'WrongEmailPass#2026',
      }),
    });
    assert.equal(wrongEmailReset.status, 403);

    // 6. Using the valid single-use token for the matching email succeeds (200)
    const validReset = await fetch(`${baseUrl}/api/auth/recover-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'recover.flow@example.com',
        recoveryToken: genJson.recoveryToken,
        newPassword: 'BrandNewPassword#2026',
      }),
    });
    assert.equal(validReset.status, 200);
    const resetJson = (await validReset.json()) as { ok: boolean; token: string };
    assert.equal(resetJson.ok, true);
    assert.ok(resetJson.token && resetJson.token !== userJson.token);

    // 7. Old session token MUST be revoked (401)
    const oldMe = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${userJson.token}` },
    });
    assert.equal(oldMe.status, 401);

    // 8. Replaying the same single-use recoveryToken a second time MUST fail with 403
    const replayReset = await fetch(`${baseUrl}/api/auth/recover-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'recover.flow@example.com',
        recoveryToken: genJson.recoveryToken,
        newPassword: 'ReplayPassword#2026',
      }),
    });
    assert.equal(replayReset.status, 403);

    // 9. Login with new password succeeds, old password fails
    const oldLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'recover.flow@example.com',
        password: 'OldPassword#2026',
      }),
    });
    assert.equal(oldLogin.status, 401);

    const newLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'recover.flow@example.com',
        password: 'BrandNewPassword#2026',
      }),
    });
    assert.equal(newLogin.status, 200);
  } finally {
    await cleanup();
  }
});

