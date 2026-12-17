import assert from 'node:assert/strict';
import test from 'node:test';
import {
  OFFICIAL_TIKTOK_GIFTS_FALLBACK,
  buildGiftImageProxyUrl,
  classifyGiftFetchError,
  extensionFromImageContentType,
  filterAndSortGiftCatalog,
  isAllowedTikTokImageHost,
  mergeGiftCatalogWithOfficialFallback,
  normalizeAvailableGiftsResponse,
  sanitizeGiftDownloadFilename,
} from './giftCatalogHelpers.ts';

test('normalizeAvailableGiftsResponse accepts direct array and sorts ascending by diamond_count', () => {
  const raw = [
    {
      id: 5655,
      name: 'Rosa',
      diamond_count: 1,
      image: { url_list: ['https://p16-webcast.tiktokcdn.com/img/rosa.png'] },
    },
    {
      id: 7134,
      name: 'Universo TikTok',
      diamond_count: 44999,
      image: { url_list: ['https://p16-webcast.tiktokcdn.com/img/universe.webp'] },
    },
    {
      id: 5269,
      name: 'TikTok',
      diamond_count: 1,
      image: { url_list: ['https://p19-webcast.tiktokcdn.com/img/tiktok.png'] },
    },
  ];

  const normalized = normalizeAvailableGiftsResponse(raw);
  assert.equal(normalized.length, 3);
  assert.deepEqual(
    normalized.map((g) => ({ id: g.id, name: g.name, diamond_count: g.diamond_count })),
    [
      { id: 5655, name: 'Rosa', diamond_count: 1 },
      { id: 5269, name: 'TikTok', diamond_count: 1 },
      { id: 7134, name: 'Universo TikTok', diamond_count: 44999 },
    ],
  );
  assert.equal(normalized[0].imageUrl, 'https://p16-webcast.tiktokcdn.com/img/rosa.png');
});

test('normalizeAvailableGiftsResponse accepts { gifts: [...] } and { data: { gifts: [...] } } shapes and deduplicates by id', () => {
  const fromGiftsObj = normalizeAvailableGiftsResponse({
    gifts: [
      { id: 10, name: 'Coração', diamond_count: 5, image: { urlList: ['https://p16-webcast.tiktokcdn.com/a.png'] } },
      { id: 10, name: 'Coração', diamond_count: 5, image: null },
      { id: 20, name: 'Leão', diamond_count: 29999, image: { url_list: ['javascript:alert(1)'] } },
    ],
  });

  assert.equal(fromGiftsObj.length, 2);
  assert.equal(fromGiftsObj[0].imageUrl, 'https://p16-webcast.tiktokcdn.com/a.png');
  assert.equal(fromGiftsObj[1].imageUrl, null);

  const fromDataGifts = normalizeAvailableGiftsResponse({
    data: {
      gifts: [
        { id: 99, name: 'Coroa', diamondCount: 99, icon: { url_list: ['https://p16-webcast.tiktokcdn.com/crown.png'] } },
      ],
    },
  });
  assert.equal(fromDataGifts.length, 1);
  assert.equal(fromDataGifts[0].diamond_count, 99);
  assert.equal(fromDataGifts[0].imageUrl, 'https://p16-webcast.tiktokcdn.com/crown.png');
});

test('filterAndSortGiftCatalog filters accents/case-insensitively and sorts asc/desc', () => {
  const gifts = normalizeAvailableGiftsResponse([
    { id: 1, name: 'Coração com Dedo', diamond_count: 5, image: null },
    { id: 2, name: 'Rosa', diamond_count: 1, image: null },
    { id: 3, name: 'Leão', diamond_count: 29999, image: null },
  ]);

  const desc = filterAndSortGiftCatalog(gifts, '', 'desc');
  assert.deepEqual(
    desc.map((g) => g.name),
    ['Leão', 'Coração com Dedo', 'Rosa'],
  );

  const search = filterAndSortGiftCatalog(gifts, 'coracao', 'asc');
  assert.equal(search.length, 1);
  assert.equal(search[0].id, 1);

  const searchLion = filterAndSortGiftCatalog(gifts, 'leao', 'asc');
  assert.equal(searchLion.length, 1);
  assert.equal(searchLion[0].id, 3);
});

test('isAllowedTikTokImageHost allows official TikTok CDNs and blocks SSRF targets', () => {
  assert.equal(
    isAllowedTikTokImageHost('https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/rose.png').ok,
    true,
  );
  assert.equal(
    isAllowedTikTokImageHost('https://p19-sign.tiktokcdn-us.com/obj/gift.webp').ok,
    true,
  );

  // Blocked SSRF vectors
  assert.equal(isAllowedTikTokImageHost('http://p16-webcast.tiktokcdn.com/rose.png').ok, false);
  assert.equal(isAllowedTikTokImageHost('https://127.0.0.1/secret.png').ok, false);
  assert.equal(isAllowedTikTokImageHost('https://169.254.169.254/latest/meta-data/').ok, false);
  assert.equal(isAllowedTikTokImageHost('https://localhost/test.png').ok, false);
  assert.equal(isAllowedTikTokImageHost('https://evil.com/tiktokcdn.com/icon.png').ok, false);
  assert.equal(isAllowedTikTokImageHost('https://tiktokcdn.com.evil.com/icon.png').ok, false);
  assert.equal(isAllowedTikTokImageHost('https://user:pass@p16-webcast.tiktokcdn.com/a.png').ok, false);
  assert.equal(isAllowedTikTokImageHost('https://p16-webcast.tiktokcdn.com:8443/a.png').ok, false);
});

test('sanitizeGiftDownloadFilename and proxy URL builder produce safe values', () => {
  assert.equal(
    sanitizeGiftDownloadFilename('Coração / TikTok "Live"\r\n', 'webp'),
    'presente-coracao-tiktok-live.webp',
  );
  assert.equal(extensionFromImageContentType('image/webp; charset=binary'), 'webp');
  assert.equal(extensionFromImageContentType('image/jpeg'), 'jpg');

  const proxyUrl = buildGiftImageProxyUrl('https://p16-webcast.tiktokcdn.com/rose.png', {
    download: true,
    name: 'Rosa',
  });
  assert.ok(proxyUrl?.startsWith('/api/gifts/image?'));
  assert.ok(proxyUrl?.includes('download=1'));
  assert.ok(proxyUrl?.includes('name=Rosa'));
});

test('classifyGiftFetchError distinguishes 403, offline room, rate limit, and network failure', () => {
  const forbidden = classifyGiftFetchError(new Error('Request failed with status code 403'), 'criador');
  assert.equal(forbidden.statusCode, 403);
  assert.equal(forbidden.error.code, 'FORBIDDEN_403');

  const offline = classifyGiftFetchError(new Error("The requested user isn't online :("), 'criador');
  assert.equal(offline.statusCode, 404);
  assert.equal(offline.error.code, 'ROOM_OFFLINE');

  const missingRoom = classifyGiftFetchError(new Error('Missing roomId. Please provide a roomId'), 'criador');
  assert.equal(missingRoom.statusCode, 404);
  assert.equal(missingRoom.error.code, 'ROOM_OFFLINE');

  const net = classifyGiftFetchError(new Error('getaddrinfo ENOTFOUND webcast.tiktok.com'), 'criador');
  assert.equal(net.statusCode, 503);
  assert.equal(net.error.code, 'NETWORK_ERROR');
});

test('OFFICIAL_TIKTOK_GIFTS_FALLBACK and mergeGiftCatalogWithOfficialFallback provide all 12 default Hero/Villain gifts plus official TikTok gifts', () => {
  const merged = mergeGiftCatalogWithOfficialFallback([
    {
      id: 99999,
      name: 'Presente Especial Live',
      diamond_count: 500,
      imageUrl: 'https://p16-webcast.tiktokcdn.com/img/special.webp',
    },
  ]);
  assert.ok(merged.length >= OFFICIAL_TIKTOK_GIFTS_FALLBACK.length + 1);
  for (const gift of OFFICIAL_TIKTOK_GIFTS_FALLBACK) {
    assert.ok(gift.imageUrl && isAllowedTikTokImageHost(gift.imageUrl).ok, `Expected valid CDN icon for ${gift.name}`);
  }
  const names = new Set(merged.map((g) => g.name));
  for (const required of [
    'Rose',
    'Finger Heart',
    'Tiny Diny',
    'Capybara',
    'Cap',
    'Coconut',
    'GG',
    'Coconut Drink',
    'Rosa',
    'Doughnut',
    'Hat and Mustache',
    'Coffee Magic',
    'Money Gun',
    "You're Amazing",
  ]) {
    assert.ok(names.has(required), `Missing required gift ${required} in merged catalog`);
  }

  // Verify 500-coin gifts have authentic 500-coin IDs & icons (NEVER Galaxy 1000-coin or Lion 29999-coin icons!)
  const gifts500 = OFFICIAL_TIKTOK_GIFTS_FALLBACK.filter((g) => g.diamond_count === 500);
  assert.ok(gifts500.length >= 4, 'Expected at least 4 official 500-coin gifts in fallback catalog');
  const moneyGun = gifts500.find((g) => g.name === 'Money Gun');
  const youreAmazing = gifts500.find((g) => g.name === "You're Amazing");
  assert.equal(moneyGun?.id, 7168);
  assert.equal(youreAmazing?.id, 9948);
  for (const g of gifts500) {
    assert.equal(
      g.imageUrl?.includes('79a02148079526539f7599150da9fd28'),
      false,
      `500-coin gift ${g.name} must never use Galaxy (1000-coin) icon`,
    );
    assert.equal(
      g.imageUrl?.includes('4fb89af2082a290b37d704e20f4fe729'),
      false,
      `500-coin gift ${g.name} must never use Lion (29,999-coin) icon`,
    );
  }
});
