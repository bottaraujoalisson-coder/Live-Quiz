import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyConnectorError,
  evaluateHighestLoveComboRecord,
  filterLiveEvents,
  formatCompactScore,
  getCurrentDailyDateKey,
  isSafeImageUrl,
  mergeOfficialCoinRanking,
  mergePolledSessionSnapshot,
  normalizeUserKey,
  parseTikTokLiveHtmlSnapshot,
  prependBoundedEvent,
  safeJsonStringify,
  sanitizeUsername,
  shouldResetDailyRankings,
  toSerializableJson,
  updateCoinRankingFromGift,
  updateLikeRanking,
} from './tiktokHelpers';
import type { CoinRankingEntry, HighestLoveComboRecord, LikeRankingEntry, LiveEventItem } from '../types/tiktok';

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

test('getCurrentDailyDateKey and shouldResetDailyRankings preserve rankings across multiple same-day lives and reset only on day turnover', () => {
  // 2026-05-10 14:00:00 BRT (17:00 UTC) and 2026-05-10 22:30:00 BRT (01:30 UTC next day) are the same day in America/Sao_Paulo
  const morningBrt = Date.UTC(2026, 4, 10, 17, 0, 0);
  const nightBrt = Date.UTC(2026, 4, 11, 1, 30, 0);
  const nextDayBrt = Date.UTC(2026, 4, 11, 12, 0, 0);

  const keyMorning = getCurrentDailyDateKey(morningBrt, 'America/Sao_Paulo');
  const keyNight = getCurrentDailyDateKey(nightBrt, 'America/Sao_Paulo');
  const keyNextDay = getCurrentDailyDateKey(nextDayBrt, 'America/Sao_Paulo');

  assert.equal(keyMorning, '2026-05-10');
  assert.equal(keyNight, '2026-05-10');
  assert.equal(keyNextDay, '2026-05-11');

  assert.equal(
    shouldResetDailyRankings(keyMorning, nightBrt, 'America/Sao_Paulo'),
    false,
    'Starting a 2nd or 3rd live on the same calendar day must NOT reset rankings',
  );
  assert.equal(
    shouldResetDailyRankings(keyMorning, nextDayBrt, 'America/Sao_Paulo'),
    true,
    'Crossing midnight into the next calendar day MUST trigger daily ranking reset',
  );
});

test('updateLikeRanking and updateCoinRankingFromGift track rankDirection (new, up, down, same) accurately when participants overtake each other', () => {
  let likes: LikeRankingEntry[] = [];
  likes = updateLikeRanking(likes, { uniqueId: 'u1', nickname: 'User 1' }, 50, 1000);
  likes = updateLikeRanking(likes, { uniqueId: 'u2', nickname: 'User 2' }, 30, 1001);
  likes = updateLikeRanking(likes, { uniqueId: 'u3', nickname: 'User 3' }, 20, 1002);

  assert.equal(likes.length, 3);
  assert.equal(likes[0].uniqueId, 'u1');
  assert.equal(likes[1].uniqueId, 'u2');
  assert.equal(likes[2].uniqueId, 'u3');

  // u3 sends 100 likes -> total 120, climbs from 3rd to 1st ('up'), pushing u1 to 2nd ('down') and u2 to 3rd ('down')
  likes = updateLikeRanking(likes, { uniqueId: 'u3', nickname: 'User 3' }, 100, 1003);
  assert.equal(likes[0].uniqueId, 'u3');
  assert.equal(likes[0].likeCount, 120);
  assert.equal(likes[0].previousRank, 3);
  assert.equal(likes[0].rankDirection, 'up');

  assert.equal(likes[1].uniqueId, 'u1');
  assert.equal(likes[1].previousRank, 1);
  assert.equal(likes[1].rankDirection, 'down');

  assert.equal(likes[2].uniqueId, 'u2');
  assert.equal(likes[2].previousRank, 2);
  assert.equal(likes[2].rankDirection, 'down');
});

test('evaluateHighestLoveComboRecord keeps the highest combo holder and updates only when surpassed', () => {
  let record: HighestLoveComboRecord | null = null;

  const r1 = evaluateHighestLoveComboRecord(record, {
    user: { uniqueId: 'ana_love', nickname: 'Ana Love', avatarUrl: null },
    comboCount: 12,
    giftName: 'Rose',
    diamondCount: 12,
    timestamp: 1000,
  });
  record = r1.record;
  assert.equal(r1.broken, true);
  assert.ok(record);
  assert.equal(record?.nickname, 'Ana Love');
  assert.equal(record?.comboCount, 12);

  // Lower combo from another spectator must NOT replace the current record holder
  const r2 = evaluateHighestLoveComboRecord(record, {
    user: { uniqueId: 'bruno_sp', nickname: 'Bruno', avatarUrl: null },
    comboCount: 8,
    giftName: 'Finger Heart',
    diamondCount: 40,
    timestamp: 2000,
  });
  assert.equal(r2.broken, false);
  assert.equal(r2.record?.uniqueId, 'ana_love');
  assert.equal(r2.record?.comboCount, 12);

  // Higher combo from another spectator replaces the record holder immediately
  const r3 = evaluateHighestLoveComboRecord(r2.record, {
    user: { uniqueId: 'carla_vip', nickname: 'Carla VIP', avatarUrl: null },
    comboCount: 25,
    giftName: 'Heart Me',
    diamondCount: 25,
    timestamp: 3000,
  });
  assert.equal(r3.broken, true);
  assert.equal(r3.record?.uniqueId, 'carla_vip');
  assert.equal(r3.record?.nickname, 'Carla VIP');
  assert.equal(r3.record?.comboCount, 25);

  // If a legacy wrapped { record, broken } object was stored in localStorage, evaluateHighestLoveComboRecord & sanitize unwrap it safely
  const fromWrapped = evaluateHighestLoveComboRecord(
    r3 as unknown as HighestLoveComboRecord,
    {
      user: { uniqueId: 'low_user', nickname: 'LowUser', avatarUrl: null },
      comboCount: 3,
      giftName: 'Rose',
      diamondCount: 3,
      timestamp: 4000,
    },
  );
  assert.equal(fromWrapped.record?.comboCount, 25);
  assert.equal(fromWrapped.record?.nickname, 'Carla VIP');
});

test('mergePolledSessionSnapshot preserves active connected state if a poll returns idle from a cold instance', () => {
  const connectedSnap = {
    status: 'connected' as const,
    username: 'heitor_host',
    roomId: 'room-123',
    connectedAt: 1000,
    dailyDateKey: '2026-12-01',
    options: { processInitialData: true, enableExtendedGiftInfo: false },
    roomMetadata: null,
    stats: {
      totalEvents: 5,
      chatCount: 1,
      giftCount: 1,
      diamondCount: 10,
      likeCount: 100,
      totalLikeCount: 100,
      followCount: 1,
      shareCount: 1,
      memberCount: 1,
      viewerCount: 15,
    },
    topGifters: [],
    likeRankings: [],
    coinRankings: [],
    maxLoveCombo: null,
    recentGifts: [],
    recentFollowers: [],
    recentMembers: [],
    quiz: {} as never,
    events: [],
    lastError: null,
  };

  const idlePoll = {
    ...connectedSnap,
    status: 'idle' as const,
    roomId: null,
    stats: {
      ...connectedSnap.stats,
      totalEvents: 0,
      likeCount: 0,
    },
  };

  const merged = mergePolledSessionSnapshot(connectedSnap, idlePoll);
  assert.equal(merged.status, 'connected');
  assert.equal(merged.roomId, 'room-123');
  assert.equal(merged.stats.likeCount, 100);
});

test('normalizeUserKey strips leading @ and preserves >50 daily likers across updateLikeRanking and mergePolledSessionSnapshot', () => {
  assert.equal(normalizeUserKey('@Maria_Live', '10'), 'maria_live');
  assert.equal(normalizeUserKey('', '998877'), 'id:998877');

  let likes: LikeRankingEntry[] = [];
  for (let i = 1; i <= 65; i += 1) {
    likes = updateLikeRanking(
      likes,
      { uniqueId: `liker_${i}`, nickname: `Liker ${i}` },
      1000 - i * 10,
      1000 + i,
    );
  }
  // Viewer #60 (lowest likes) must remain tracked rather than getting evicted at limit 50
  assert.equal(likes.length, 65);
  assert.ok(likes.some((entry) => entry.userKey === 'liker_60'));

  const baseSnap = {
    status: 'connected' as const,
    username: 'host_live',
    roomId: 'r-1',
    connectedAt: 1000,
    dailyDateKey: '2026-12-09',
    options: { processInitialData: true, enableExtendedGiftInfo: false },
    roomMetadata: null,
    stats: {
      totalEvents: 0,
      chatCount: 0,
      giftCount: 0,
      diamondCount: 0,
      likeCount: 0,
      totalLikeCount: 0,
      followCount: 0,
      shareCount: 0,
      memberCount: 0,
      viewerCount: 10,
    },
    topGifters: [],
    likeRankings: likes,
    coinRankings: [],
    maxLoveCombo: null,
    recentGifts: [],
    recentFollowers: [],
    recentMembers: [],
    quiz: {} as never,
    events: [],
    lastError: null,
  };

  const merged = mergePolledSessionSnapshot(baseSnap, { ...baseSnap, likeRankings: likes });
  assert.equal(merged.likeRankings.length, 65);
  assert.ok(merged.likeRankings.some((entry) => entry.userKey === 'liker_65'));
});
