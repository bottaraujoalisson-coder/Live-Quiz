import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyConnectorError,
  filterLiveEvents,
  formatCompactScore,
  isSafeImageUrl,
  mergeOfficialCoinRanking,
  parseTikTokLiveHtmlSnapshot,
  prependBoundedEvent,
  safeJsonStringify,
  sanitizeUsername,
  toSerializableJson,
  updateCoinRankingFromGift,
  updateLikeRanking,
} from './tiktokHelpers';
import type { CoinRankingEntry, LikeRankingEntry, LiveEventItem } from '../types/tiktok';

test('sanitizeUsername strips leading @ and accepts valid TikTok handles', () => {
  assert.deepEqual(sanitizeUsername('aladdin_ofc'), { ok: true, username: 'aladdin_ofc' });
  assert.deepEqual(sanitizeUsername('  @aladdin_ofc  '), { ok: true, username: 'aladdin_ofc' });
  assert.deepEqual(sanitizeUsername('@user.name_123'), { ok: true, username: 'user.name_123' });
});

test('sanitizeUsername rejects empty values, URLs, and invalid characters', () => {
  assert.equal(sanitizeUsername('').ok, false);
  assert.equal(sanitizeUsername('   ').ok, false);
  assert.equal(sanitizeUsername('https://www.tiktok.com/@aladdin_ofc/live').ok, false);
  assert.equal(sanitizeUsername('user/path').ok, false);
  assert.equal(sanitizeUsername('a').ok, false);
  assert.equal(sanitizeUsername('user name!').ok, false);
});

test('isSafeImageUrl allows only https URLs and rejects unsafe schemes', () => {
  assert.equal(isSafeImageUrl('https://p16-sign.tiktokcdn.com/avatar.jpeg'), 'https://p16-sign.tiktokcdn.com/avatar.jpeg');
  assert.equal(isSafeImageUrl('http://example.com/img.png'), null);
  assert.equal(isSafeImageUrl('javascript:alert(1)'), null);
  assert.equal(isSafeImageUrl('data:image/svg+xml;base64,abc'), null);
  assert.equal(isSafeImageUrl(null), null);
});

test('classifyConnectorError distinguishes offline, rate-limit, and network failures', () => {
  const offline = classifyConnectorError(new Error('UserOfflineError: Streamer is not live'), 'aladdin_ofc');
  assert.equal(offline.code, 'USER_OFFLINE');
  assert.match(offline.title, /aladdin_ofc/);

  const rateLimit = classifyConnectorError(new Error('429 Too Many Requests from Euler sign server'), 'aladdin_ofc');
  assert.equal(rateLimit.code, 'SIGN_RATE_LIMIT');

  const network = classifyConnectorError(new Error('Request failed: ETIMEDOUT'), 'aladdin_ofc');
  assert.equal(network.code, 'NETWORK_ERROR');
});

test('prependBoundedEvent deduplicates by id and enforces max capacity', () => {
  const makeEvent = (id: string): LiveEventItem => ({
    id,
    type: 'chat',
    eventName: 'chat',
    timestamp: 1000,
    message: `msg ${id}`,
    raw: {},
  });

  let list: LiveEventItem[] = [];
  list = prependBoundedEvent(list, makeEvent('1'), 2);
  list = prependBoundedEvent(list, makeEvent('1'), 2); // duplicate ignored
  assert.equal(list.length, 1);

  list = prependBoundedEvent(list, makeEvent('2'), 2);
  list = prependBoundedEvent(list, makeEvent('3'), 2);
  assert.deepEqual(
    list.map((e) => e.id),
    ['3', '2'],
  );
});

test('filterLiveEvents filters by type and case-insensitive search query', () => {
  const events: LiveEventItem[] = [
    {
      id: '1',
      type: 'chat',
      eventName: 'chat',
      timestamp: 1000,
      user: { uniqueId: 'maria_sp', nickname: 'Maria' },
      message: 'Salve Aladdin!',
      raw: {},
    },
    {
      id: '2',
      type: 'gift',
      eventName: 'gift',
      timestamp: 1001,
      user: { uniqueId: 'joao_rj', nickname: 'João' },
      message: 'Enviou Rosa x5',
      meta: { giftName: 'Rosa', repeatCount: 5 },
      raw: {},
    },
  ];

  assert.equal(filterLiveEvents(events, 'all', '').length, 2);
  assert.equal(filterLiveEvents(events, 'gift', '').length, 1);
  assert.equal(filterLiveEvents(events, 'all', 'aladdin').length, 1);
  assert.equal(filterLiveEvents(events, 'all', 'rosa')[0].id, '2');
  assert.equal(filterLiveEvents(events, 'chat', 'rosa').length, 0);
});

test('safeJsonStringify and toSerializableJson handle BigInt values safely', () => {
  const payload = { roomId: BigInt('7483920192837465'), ok: true };
  const text = safeJsonStringify(payload, 0);
  assert.equal(text, '{"roomId":"7483920192837465","ok":true}');
  assert.deepEqual(toSerializableJson(payload), { roomId: '7483920192837465', ok: true });
});

test('updateLikeRanking accumulates per user and keeps descending rank order', () => {
  let ranks: LikeRankingEntry[] = [];
  ranks = updateLikeRanking(ranks, { uniqueId: 'ana_br', nickname: 'Ana' }, 15, 1000);
  ranks = updateLikeRanking(ranks, { uniqueId: 'carlos_sp', nickname: 'Carlos' }, 30, 1001);
  ranks = updateLikeRanking(ranks, { uniqueId: 'ANA_BR', nickname: 'Ana' }, 25, 1002);

  assert.equal(ranks.length, 2);
  assert.equal(ranks[0].uniqueId, 'ANA_BR');
  assert.equal(ranks[0].likeCount, 40);
  assert.equal(ranks[0].rank, 1);
  assert.equal(ranks[0].eventsCount, 2);
  assert.equal(ranks[1].uniqueId, 'carlos_sp');
  assert.equal(ranks[1].likeCount, 30);
  assert.equal(ranks[1].rank, 2);
});

test('updateCoinRankingFromGift and mergeOfficialCoinRanking merge official and session coins cleanly', () => {
  let coins: CoinRankingEntry[] = [];
  coins = updateCoinRankingFromGift(coins, { uniqueId: 'pedro_mg', nickname: 'Pedro' }, 10, 2, 1000);
  coins = mergeOfficialCoinRanking(
    coins,
    [
      { rank: 1, uniqueId: 'pedro_mg', nickname: 'Pedro', coinCount: 150 },
      { rank: 2, uniqueId: 'luiza_rj', nickname: 'Luiza', coinCount: 80 },
    ],
    1005,
  );
  coins = updateCoinRankingFromGift(coins, { uniqueId: 'luiza_rj', nickname: 'Luiza' }, 200, 1, 1010);

  assert.equal(coins.length, 2);
  assert.equal(coins[0].uniqueId, 'luiza_rj');
  assert.equal(coins[0].coins, 200);
  assert.equal(coins[0].officialCoins, 80);
  assert.equal(coins[0].sessionCoins, 200);
  assert.equal(coins[0].giftCount, 1);
  assert.equal(coins[1].uniqueId, 'pedro_mg');
  assert.equal(coins[1].coins, 150);
  assert.equal(coins[1].giftCount, 2);
});

test('formatCompactScore formats small values cleanly and abbreviates large podium scores', () => {
  assert.equal(formatCompactScore(0), '0');
  assert.equal(formatCompactScore(450), '450');
  assert.equal(formatCompactScore(9850), '9.850');
  assert.equal(formatCompactScore(12400), '12,4k');
  assert.equal(formatCompactScore(150000), '150k');
  assert.equal(formatCompactScore(1250000), '1,3M');
});

test('updateCoinRankingFromGift ranks strictly by total coin/diamond VALUE rather than gift count', () => {
  let coins: CoinRankingEntry[] = [];
  // User A sends 50 cheap gifts worth 1 coin each = 50 total value
  coins = updateCoinRankingFromGift(coins, { uniqueId: 'spammer', nickname: 'Spammer' }, 50, 50, 1000);
  // User B sends 1 high-value gift worth 500 coins = 500 total value
  coins = updateCoinRankingFromGift(coins, { uniqueId: 'whale', nickname: 'Whale' }, 500, 1, 1001);
  // User C sends 999 zero-value payloads -> must be ignored so quantity never ranks
  coins = updateCoinRankingFromGift(coins, { uniqueId: 'zero_user', nickname: 'ZeroUser' }, 0, 999, 1002);

  assert.equal(coins.length, 2);
  assert.equal(coins[0].uniqueId, 'whale');
  assert.equal(coins[0].coins, 500);
  assert.equal(coins[1].uniqueId, 'spammer');
  assert.equal(coins[1].coins, 50);
});

test('parseTikTokLiveHtmlSnapshot extracts SIGI_STATE live status 2 vs ended status 4 and __UNIVERSAL_DATA_FOR_REHYDRATION__', () => {
  const sigiLiveHtml = `
    <html><head>
      <script id="SIGI_STATE" type="application/json">
        {"LiveRoom":{"liveRoomUserInfo":{"user":{"uniqueId":"criador_top","nickname":"Criador Top","roomId":"748800112233","status":2,"avatarMedium":"https://p16-sign.tiktokcdn.com/top.jpeg"},"liveRoom":{"roomId":"748800112233","title":"Quiz Agora!","status":2,"liveRoomStats":{"userCount":145,"enterCount":900}}}}}
      </script>
    </head><body></body></html>
  `;
  const liveSnap = parseTikTokLiveHtmlSnapshot(sigiLiveHtml, 'criador_top');
  assert.equal(liveSnap.isLive, true);
  assert.equal(liveSnap.status, 2);
  assert.equal(liveSnap.roomId, '748800112233');
  assert.equal(liveSnap.roomMetadata?.title, 'Quiz Agora!');
  assert.equal(liveSnap.roomMetadata?.viewerCount, 145);

  const sigiEndedHtml = sigiLiveHtml.replace(/"status":2/g, '"status":4');
  const endedSnap = parseTikTokLiveHtmlSnapshot(sigiEndedHtml, 'criador_top');
  assert.equal(endedSnap.status, 4);
  assert.equal(endedSnap.isLive, false, 'Status 4 (ended) must NEVER be marked live even when cached roomId exists');

  const universalHtml = `
    <html><head>
      <script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">
        {"__DEFAULT_SCOPE__":{"webapp.live-detail":{"liveRoomUserInfo":{"user":{"uniqueId":"novo_canal","nickname":"Novo Canal","roomId":"749999000111","status":2},"liveRoom":{"title":"Torre Espiral 3D","status":2,"liveRoomStats":{"userCount":88}}}}}}
      </script>
    </head><body></body></html>
  `;
  const uniSnap = parseTikTokLiveHtmlSnapshot(universalHtml, 'novo_canal');
  assert.equal(uniSnap.isLive, true);
  assert.equal(uniSnap.roomId, '749999000111');
  assert.equal(uniSnap.roomMetadata?.viewerCount, 88);

  const emptySnap = parseTikTokLiveHtmlSnapshot('<html><body>no scripts</body></html>', 'x');
  assert.equal(emptySnap.isLive, null);
  assert.equal(emptySnap.roomId, null);
});


