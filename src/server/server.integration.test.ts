import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createServerRuntime } from '../../server.ts';

async function startIsolatedServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'leveluplive-int-'));
  const runtime = await createServerRuntime({
    port: 0,
    storageDir: tmpDir,
    skipFrontend: true,
    skipDatabaseHydration: true,
  });

  await new Promise<void>((resolve) => {
    runtime.server.listen(0, '127.0.0.1', () => resolve());
  });

  const addr = runtime.server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  return {
    baseUrl,
    cleanup: async () => {
      await runtime.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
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
    assert.ok(healthRes.headers.get('permissions-policy'));
    const healthJson = await healthRes.json();
    assert.equal(healthJson.ok, true);
    assert.equal(typeof healthJson.status, 'string');
    assert.equal(typeof healthJson.uptimeSeconds, 'number');

    // 2. /api/health/ready
    const readyRes = await fetch(`${baseUrl}/api/health/ready`);
    assert.equal(readyRes.status, 200);
    const readyJson = await readyRes.json();
    assert.equal(readyJson.ok, true);
    assert.equal(typeof readyJson.apiMetrics.totalRequests, 'number');

    // 3. /robots.txt
    const robotsRes = await fetch(`${baseUrl}/robots.txt`);
    assert.equal(robotsRes.status, 200);
    assert.ok(robotsRes.headers.get('content-type')?.includes('text/plain'));
    const robotsText = await robotsRes.text();
    assert.ok(robotsText.includes('User-agent: *'));
    assert.ok(robotsText.includes('Sitemap:'));

    // 4. /sitemap.xml (local origin + production forwarded host)
    const sitemapRes = await fetch(`${baseUrl}/sitemap.xml`);
    assert.equal(sitemapRes.status, 200);
    assert.ok(sitemapRes.headers.get('content-type')?.includes('application/xml'));
    const sitemapXml = await sitemapRes.text();
    assert.ok(sitemapXml.includes('<urlset'));
    assert.ok(sitemapXml.includes('<loc>http'));
    assert.ok(sitemapXml.includes('/privacy'));
    assert.ok(sitemapXml.includes('/terms'));
  } finally {
    await cleanup();
  }
});

test('HTTP Integration: auth lifecycle, sync takeover protection, verification auth, SSRF & JSON error handling', async () => {
  const { baseUrl, cleanup } = await startIsolatedServer();
  try {
    // 1. Register user
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Streamer Integracao',
        email: 'integracao@leveluplive.test',
        password: 'StrongPassword#2026',
      }),
    });
    assert.equal(regRes.status, 201);
    const regJson = await regRes.json();
    assert.equal(regJson.ok, true);
    assert.ok(regJson.token);
    assert.ok(regRes.headers.get('set-cookie')?.includes('tlq_vault='));

    // 2. /api/auth/me succeeds with valid Bearer token
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${regJson.token}` },
    });
    assert.equal(meRes.status, 200);
    const meJson = await meRes.json();
    assert.equal(meJson.account.email, 'integracao@leveluplive.test');

    // 3. Unauthenticated account takeover via /api/auth/sync is blocked with 401
    const syncTakeoverRes = await fetch(`${baseUrl}/api/auth/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        account: {
          email: 'integracao@leveluplive.test',
          displayName: 'Hijacked',
        },
        password: 'AttackerPassword#99',
      }),
    });
    assert.equal(syncTakeoverRes.status, 401);

    // 4. Unauthenticated POST /api/quiz/questions blocked with 401
    const quizCreateUnauth = await fetch(`${baseUrl}/api/quiz/questions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: 'Teste',
        question: 'Pergunta injetada?',
        options: { A: '1', B: '2', C: '3' },
        correctOption: 'A',
      }),
    });
    assert.equal(quizCreateUnauth.status, 401);

    // 5. Unauthenticated POST /api/tiktok-developer/verification blocked with 401
    const verifyUnauth = await fetch(`${baseUrl}/api/tiktok-developer/verification`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        verificationToken: 'tiktok-developers-site-verification=spoofed12345',
      }),
    });
    assert.equal(verifyUnauth.status, 401);

    // 6. Unregistered TikTok verification .txt path returns 404 (no wildcard reflection)
    const bogusTxtRes = await fetch(`${baseUrl}/tiktokSPOOFED99999999.txt`);
    assert.equal(bogusTxtRes.status, 404);

    // 7. SSRF attempt on /api/gifts/image returns 400
    const ssrfRes = await fetch(
      `${baseUrl}/api/gifts/image?url=${encodeURIComponent('http://169.254.169.254/latest/meta-data/')}`,
    );
    assert.equal(ssrfRes.status, 400);

    // 8. Malformed JSON returns 400 without leaking stack trace
    const malformedRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"email": "broken',
    });
    assert.equal(malformedRes.status, 400);
    const malformedJson = await malformedRes.json();
    assert.equal(malformedJson.ok, false);
    assert.equal(typeof malformedJson.stack, 'undefined');
  } finally {
    await cleanup();
  }
});
