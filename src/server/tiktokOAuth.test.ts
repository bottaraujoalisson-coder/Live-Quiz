import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildTikTokAuthorizeUrl,
  createSignedOAuthState,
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

test('buildTikTokAuthorizeUrl produces exact TikTok v2 Login Kit URL with user.info.basic', () => {
  const urlStr = buildTikTokAuthorizeUrl({
    clientKey: 'demo_tiktok_client_key',
    redirectUri: 'https://leveluplive.com.br/auth/tiktok/callback',
    state: 'abc.123',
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
        display_name: 'Cantando Com Fé',
        avatar_url: 'https://p16-sign.tiktokcdn.com/avatar.jpg',
      },
    },
    error: { code: 'ok', message: '' },
  });
  assert.equal(userRes.ok, true);
  if (userRes.ok) {
    assert.equal(userRes.profile.openId, 'open_999');
    assert.equal(userRes.profile.displayName, 'Cantando Com Fé');
    assert.equal(userRes.profile.avatarUrl, 'https://p16-sign.tiktokcdn.com/avatar.jpg');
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
