import assert from 'node:assert/strict';
import test from 'node:test';
import {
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
