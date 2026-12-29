import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildTikTokAuthorizeUrl,
  createSignedOAuthState,
  fetchTikTokBasicUserInfo,
  getTikTokOAuthConfig,
  parseTikTokTokenResponse,
  parseTikTokUserInfoResponse,
  resolveTikTokRedirectUri,
  verifySignedOAuthState,
} from './tiktokOAuth.ts';

test('resolveTikTokRedirectUri resolves production domain and localhost cleanly', () => {
  assert.equal(
    resolveTikTokRedirectUri({
      host: 'leveluplive.com.br',
      proto: 'https',
    }),
    'https://leveluplive.com.br/auth/tiktok/callback',
  );

  assert.equal(
    resolveTikTokRedirectUri({
      host: 'localhost:3000',
      proto: 'https',
    }),
    'http://localhost:3000/auth/tiktok/callback',
  );

  assert.equal(
    resolveTikTokRedirectUri({
      appUrl: 'https://ais-dev-example.run.app/',
    }),
    'https://ais-dev-example.run.app/auth/tiktok/callback',
  );
});

test('createSignedOAuthState and verifySignedOAuthState validate, embed redirectUri, and reject tampering/expiry', () => {
  const secret = 'test-oauth-state-secret-32-bytes-ok';
  const redirectUri = 'https://leveluplive.com.br/auth/tiktok/callback';
  const now = 1_750_000_000_000;

  const state = createSignedOAuthState(redirectUri, secret, now);
  const valid = verifySignedOAuthState(state, secret, now + 5_000);
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.redirectUri, redirectUri);
    assert.ok(valid.nonce.length >= 16);
  }

  const tampered = verifySignedOAuthState(`${state}x`, secret, now + 5_000);
  assert.equal(tampered.ok, false);

  const expired = verifySignedOAuthState(state, secret, now + 11 * 60 * 1000);
  assert.equal(expired.ok, false);
});

test('buildTikTokAuthorizeUrl produces exact TikTok v2 Login Kit URL strictly with user.info.basic and PKCE', () => {
  const urlStr = buildTikTokAuthorizeUrl({
    clientKey: 'demo_tiktok_client_key',
    redirectUri: 'https://leveluplive.com.br/auth/tiktok/callback',
    state: 'abc.123',
    codeChallenge: 'pkce_challenge_sample',
  });
  const parsed = new URL(urlStr);
  assert.equal(parsed.origin, 'https://www.tiktok.com');
  assert.equal(parsed.pathname, '/v2/auth/authorize/');
  assert.equal(parsed.searchParams.get('client_key'), 'demo_tiktok_client_key');
  assert.equal(parsed.searchParams.get('response_type'), 'code');
  assert.equal(parsed.searchParams.get('scope'), 'user.info.basic');
  assert.equal(
    parsed.searchParams.get('redirect_uri'),
    'https://leveluplive.com.br/auth/tiktok/callback',
  );
  assert.equal(parsed.searchParams.get('state'), 'abc.123');
  assert.equal(parsed.searchParams.get('code_challenge'), 'pkce_challenge_sample');
  assert.equal(parsed.searchParams.get('code_challenge_method'), 'S256');
});

test('parseTikTokTokenResponse and parseTikTokUserInfoResponse sanitize and validate payloads', () => {
  const tokenRes = parseTikTokTokenResponse({
    access_token: 'act.12345',
    open_id: 'open_999',
    scope: 'user.info.basic',
  });
  assert.equal(tokenRes.ok, true);
  if (tokenRes.ok) {
    assert.equal(tokenRes.data.accessToken, 'act.12345');
    assert.equal(tokenRes.data.openId, 'open_999');
    assert.equal(tokenRes.data.scope, 'user.info.basic');
  }

  const tokenErr = parseTikTokTokenResponse({
    error: 'invalid_grant',
    error_description: 'Authorization code expired',
  });
  assert.equal(tokenErr.ok, false);

  const userRes = parseTikTokUserInfoResponse({
    data: {
      user: {
        open_id: 'open_999',
        union_id: 'union_999',
        display_name: 'Cantando Com Fé',
        username: '@cantandocomfe',
        avatar_url: 'https://p16-sign.tiktokcdn.com/avatar.jpg',
      },
    },
    error: { code: 'ok', message: '' },
  });
  assert.equal(userRes.ok, true);
  if (userRes.ok) {
    assert.equal(userRes.profile.openId, 'open_999');
    assert.equal(userRes.profile.unionId, 'union_999');
    assert.equal(userRes.profile.displayName, 'Cantando Com Fé');
    assert.equal(userRes.profile.username, 'cantandocomfe');
    assert.equal(userRes.profile.usernameMissing, false);
    assert.equal(userRes.profile.avatarUrl, 'https://p16-sign.tiktokcdn.com/avatar.jpg');
  }

  const basicOnlyRes = parseTikTokUserInfoResponse({
    data: {
      user: {
        open_id: 'open_777',
        display_name: 'Sem Profile Scope',
      },
    },
    error: { code: 'ok', message: '' },
  });
  assert.equal(basicOnlyRes.ok, true);
  if (basicOnlyRes.ok) {
    assert.equal(basicOnlyRes.profile.openId, 'open_777');
    assert.equal(basicOnlyRes.profile.username, undefined);
    assert.equal(basicOnlyRes.profile.usernameMissing, true);
  }

  const unsafeAvatar = parseTikTokUserInfoResponse({
    data: {
      user: {
        open_id: 'open_888',
        display_name: 'Teste',
        avatar_url: 'javascript:alert(1)',
      },
    },
    error: { code: 'ok', message: '' },
  });
  assert.equal(unsafeAvatar.ok, true);
  if (unsafeAvatar.ok) {
    assert.equal(unsafeAvatar.profile.avatarUrl, undefined);
  }
});

test('getTikTokOAuthConfig reports missing keys and tolerates whitespace/case in env names', () => {
  const prevKey = process.env.TIKTOK_CLIENT_KEY;
  const prevSecret = process.env.TIKTOK_CLIENT_SECRET;
  const prevSpaced = process.env[' tiktok_client_key '];
  try {
    delete process.env.TIKTOK_CLIENT_KEY;
    delete process.env.TIKTOK_CLIENT_SECRET;
    delete process.env[' tiktok_client_key '];

    const emptyCfg = getTikTokOAuthConfig();
    assert.equal(emptyCfg.configured, false);
    assert.deepEqual(emptyCfg.missing, ['TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET']);

    process.env[' tiktok_client_key '] = 'demo_key';
    const partialCfg = getTikTokOAuthConfig();
    assert.equal(partialCfg.configured, false);
    assert.equal(partialCfg.hasClientKey, true);
    assert.equal(partialCfg.hasClientSecret, false);
    assert.deepEqual(partialCfg.missing, ['TIKTOK_CLIENT_SECRET']);

    process.env.TIKTOK_CLIENT_SECRET = 'demo_secret';
    const fullCfg = getTikTokOAuthConfig();
    assert.equal(fullCfg.configured, true);
    assert.deepEqual(fullCfg.missing, []);
  } finally {
    if (prevKey !== undefined) process.env.TIKTOK_CLIENT_KEY = prevKey;
    else delete process.env.TIKTOK_CLIENT_KEY;
    if (prevSecret !== undefined) process.env.TIKTOK_CLIENT_SECRET = prevSecret;
    else delete process.env.TIKTOK_CLIENT_SECRET;
    if (prevSpaced !== undefined) process.env[' tiktok_client_key '] = prevSpaced;
    else delete process.env[' tiktok_client_key '];
  }
});

test('fetchTikTokBasicUserInfo requests strictly user.info.basic fields and falls back to open_id when display_name is absent', async () => {
  const requestedUrls: string[] = [];
  const mockFetch = (async (input: string | URL | Request) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    requestedUrls.push(url);
    return new Response(
      JSON.stringify({
        data: {
          user: {
            open_id: 'open_basic_001',
            union_id: 'union_basic_001',
            avatar_url: 'https://p16-sign.tiktokcdn.com/basic.jpg',
            display_name: 'Streamer Oficial',
          },
        },
        error: { code: 'ok', message: '' },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }) as typeof fetch;

  const res = await fetchTikTokBasicUserInfo({
    accessToken: 'act.basic',
    openIdHint: 'open_basic_001',
    grantedScope: 'user.info.basic',
    fetchImpl: mockFetch,
  });

  assert.equal(res.ok, true);
  assert.equal(requestedUrls.length, 1);
  const parsedUrl = new URL(requestedUrls[0]);
  assert.equal(parsedUrl.origin + parsedUrl.pathname, 'https://open.tiktokapis.com/v2/user/info/');
  assert.equal(parsedUrl.searchParams.get('fields'), 'open_id,union_id,avatar_url,display_name');
  assert.equal(parsedUrl.search.includes('username'), false);
  assert.equal(parsedUrl.search.includes('bio_description'), false);
  assert.equal(parsedUrl.search.includes('profile_deep_link'), false);
  assert.equal(parsedUrl.search.includes('is_verified'), false);
  if (res.ok) {
    assert.equal(res.profile.openId, 'open_basic_001');
    assert.equal(res.profile.unionId, 'union_basic_001');
    assert.equal(res.profile.displayName, 'Streamer Oficial');
    assert.equal(res.profile.avatarUrl, 'https://p16-sign.tiktokcdn.com/basic.jpg');
  }

  // Fallback to open_id when display_name is absent
  const fallbackRes = parseTikTokUserInfoResponse({
    data: { user: { open_id: 'open_fallback_only' } },
    error: { code: 'ok', message: '' },
  });
  assert.equal(fallbackRes.ok, true);
  if (fallbackRes.ok) {
    assert.equal(fallbackRes.profile.displayName, 'open_fallback_only');
  }
});

test('PWA Workbox navigateFallbackDenylist excludes /auth/tiktok/callback WITH query strings so SW never serves SPA 404', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const viteConfigText = fs.readFileSync(path.resolve(process.cwd(), 'vite.config.ts'), 'utf8');
  const denylistBlock =
    viteConfigText.match(/navigateFallbackDenylist:\s*\[([\s\S]*?)\n\s*\],/)?.[1] || '';
  assert.ok(denylistBlock.length > 0, 'navigateFallbackDenylist must exist in vite.config.ts');

  const regexLiterals = denylistBlock
    .split('\n')
    .map((line) => line.trim().replace(/,$/, ''))
    .filter((line) => line.startsWith('/') && line.lastIndexOf('/') > 0)
    .map((line) => {
      const lastSlash = line.lastIndexOf('/');
      return new RegExp(line.slice(1, lastSlash), line.slice(lastSlash + 1));
    });
  assert.ok(regexLiterals.length > 0, 'Should extract denylist regexes from vite.config.ts');

  // Workbox NavigationRoute tests url.pathname + url.search against denylist regexes!
  const oauthCallbackUrls = [
    '/auth/tiktok/callback?code=abc123&scopes=user.info.basic&state=xyz.123',
    '/auth/tiktok/callback/?code=abc123&state=xyz',
    '/auth/tiktok/callback',
    '/auth/tiktok',
    '/auth/tiktok?ref=parceiro1',
  ];
  for (const candidate of oauthCallbackUrls) {
    assert.ok(
      regexLiterals.some((re) => re.test(candidate)),
      `Workbox navigateFallbackDenylist must match "${candidate}" so SW never intercepts OAuth callback`,
    );
  }
});



