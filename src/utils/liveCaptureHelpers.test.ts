import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TIKTOK_LIVE_CAPTURE_GAMES,
  buildGameLiveBroadcastUrl,
  buildTikTokLiveCaptureUrl,
  parseLiveCaptureRoute,
  sanitizeLiveCaptureConfig,
} from './liveCaptureHelpers';

test('parseLiveCaptureRoute parses direct game URLs and dynamic stream URLs accurately', () => {
  const r1 = parseLiveCaptureRoute('/live-capture/battle-tiktok', '?u=MeuCanal');
  assert.equal(r1.isCaptureRoute, true);
  assert.equal(r1.mode, 'direct');
  assert.equal(r1.explicitGameId, 'battle-tiktok');
  assert.equal(r1.channelUsername, 'MeuCanal');

  const r2 = parseLiveCaptureRoute('/live-capture/community-tower/@gamer_br', '');
  assert.equal(r2.isCaptureRoute, true);
  assert.equal(r2.mode, 'direct');
  assert.equal(r2.explicitGameId, 'community-tower');
  assert.equal(r2.channelUsername, 'gamer_br');

  const r3 = parseLiveCaptureRoute('/live-capture/stream/@canal_live', '');
  assert.equal(r3.isCaptureRoute, true);
  assert.equal(r3.mode, 'dynamic');
  assert.equal(r3.explicitGameId, null);
  assert.equal(r3.channelUsername, 'canal_live');

  const r4 = parseLiveCaptureRoute('/live-capture/spiral-tower', '?user=torre_pro');
  assert.equal(r4.isCaptureRoute, true);
  assert.equal(r4.mode, 'direct');
  assert.equal(r4.explicitGameId, 'tower');
  assert.equal(r4.channelUsername, 'torre_pro');

  const r5 = parseLiveCaptureRoute('/', '');
  assert.equal(r5.isCaptureRoute, false);
});

test('buildGameLiveBroadcastUrl & parseLiveCaptureRoute support permanent /live/[id] for every game', () => {
  const seenUrls = new Set<string>();
  for (const game of TIKTOK_LIVE_CAPTURE_GAMES) {
    const url = buildGameLiveBroadcastUrl({
      origin: 'https://leveluplive.com.br/',
      gameId: game.id,
      tiktokUsername: '@StreamerOficial',
      accountId: 'acc_777',
    });

    // Exclusive per-game permanent URL under /live/[slug]
    assert.equal(
      url,
      `https://leveluplive.com.br/live/${game.slug}?user=StreamerOficial&accountId=acc_777`,
    );
    assert.equal(seenUrls.has(url), false, `Duplicate URL generated for ${game.id}`);
    seenUrls.add(url);

    // Must never contain admin flags, tokens, or secrets
    assert.equal(url.includes('admin'), false);
    assert.equal(url.includes('token'), false);
    assert.equal(url.includes('password'), false);

    // Round-trip parse matches the exact game and persists cleanly across page reloads
    const parsedUrl = new URL(url);
    const parsedRoute = parseLiveCaptureRoute(parsedUrl.pathname, parsedUrl.search);
    assert.equal(parsedRoute.isCaptureRoute, true);
    assert.equal(parsedRoute.mode, 'direct');
    assert.equal(parsedRoute.explicitGameId, game.id);
    assert.equal(parsedRoute.isUnknownGame, false);
    assert.equal(parsedRoute.channelUsername, 'StreamerOficial');
    assert.equal(parsedRoute.accountId, 'acc_777');
  }

  // Unknown game slug under /live/[id] is detected safely without throwing or misrouting
  const unknown = parseLiveCaptureRoute('/live/jogo-inexistente', '');
  assert.equal(unknown.isCaptureRoute, true);
  assert.equal(unknown.explicitGameId, null);
  assert.equal(unknown.isUnknownGame, true);
  assert.equal(unknown.requestedSlug, 'jogo-inexistente');
});

test('buildTikTokLiveCaptureUrl generates clean HTTPS Browser Source URLs', () => {
  const directUrl = buildTikTokLiveCaptureUrl({
    origin: 'https://leveluplive.com.br/',
    mode: 'direct',
    gameId: 'battle-tiktok',
    tiktokUsername: '@CreatorLive',
  });
  assert.equal(directUrl, 'https://leveluplive.com.br/live-capture/battle-tiktok?user=CreatorLive');

  const spiralUrl = buildTikTokLiveCaptureUrl({
    origin: 'https://leveluplive.com.br',
    mode: 'direct',
    gameId: 'tower',
  });
  assert.equal(spiralUrl, 'https://leveluplive.com.br/live-capture/spiral-tower');

  const dynamicUrl = buildTikTokLiveCaptureUrl({
    origin: 'https://leveluplive.com.br',
    mode: 'dynamic',
    tiktokUsername: 'creator_pro',
  });
  assert.equal(dynamicUrl, 'https://leveluplive.com.br/live-capture/stream/creator_pro');

  const accountScopedDirectUrl = buildTikTokLiveCaptureUrl({
    origin: 'https://leveluplive.com.br',
    mode: 'direct',
    gameId: 'battle-tiktok',
    tiktokUsername: '@CreatorLive',
    accountId: 'usr_account_42',
  });
  assert.equal(
    accountScopedDirectUrl,
    'https://leveluplive.com.br/live-capture/battle-tiktok?user=CreatorLive&accountId=usr_account_42',
  );

  const parsedWithAccountId = parseLiveCaptureRoute(
    '/live-capture/battle-tiktok',
    '?user=CreatorLive&accountId=usr_account_42',
  );
  assert.equal(parsedWithAccountId.accountId, 'usr_account_42');
  assert.equal(parsedWithAccountId.channelUsername, 'CreatorLive');

  const parsedWithAidAlias = parseLiveCaptureRoute(
    '/live-capture/stream/creator_pro',
    '?aid=usr_alias_99',
  );
  assert.equal(parsedWithAidAlias.accountId, 'usr_alias_99');
});

test('sanitizeLiveCaptureConfig normalizes gameId and username safely', () => {
  const cfg = sanitizeLiveCaptureConfig({
    activeGameId: 'spiral-tower',
    tiktokUsername: '@@Canal.Oficial ',
    updatedAt: 123456,
  });
  assert.equal(cfg.activeGameId, 'tower');
  assert.equal(cfg.tiktokUsername, 'Canal.Oficial');
  assert.equal(cfg.aspectRatio, '9:16');
  assert.equal(cfg.resolutionWidth, 1080);
  assert.equal(cfg.resolutionHeight, 1920);
  assert.equal(cfg.updatedAt, 123456);
});
