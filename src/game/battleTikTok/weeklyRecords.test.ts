import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createEmptyBattleTikTokState,
  resetDailyBattleTikTokTitles,
  resolveParticipantChampionFrame,
} from './engine';
import {
  createEmptyWeeklyTopState,
  ensureCurrentWeek,
  getBrazilDayKey,
  getBrazilWeekKey,
  hasWeeklyTopData,
  mergeWeeklyTopStates,
  normalizeBoundTikTokHandle,
  recordWeeklyRoundVictory,
  sanitizeWeeklyTopState,
  syncWeeklyRecordsFromMatch,
} from './weeklyRecords';

test('getBrazilDayKey flips precisely at 00:00 BRT (03:00 UTC)', () => {
  const beforeMidnightBrt = Date.UTC(2026, 11, 10, 2, 59, 59); // 2026-12-09 23:59:59 BRT
  const atMidnightBrt = Date.UTC(2026, 11, 10, 3, 0, 0); // 2026-12-10 00:00:00 BRT
  assert.equal(getBrazilDayKey(beforeMidnightBrt), '2026-12-09');
  assert.equal(getBrazilDayKey(atMidnightBrt), '2026-12-10');
});

test('getBrazilWeekKey groups same Mon-Sun week together and rolls over on next Monday', () => {
  const monday = Date.UTC(2026, 11, 7, 12, 0, 0); // Mon 2026-12-07 BRT
  const sunday = Date.UTC(2026, 11, 13, 23, 0, 0); // Sun 2026-12-13 BRT
  const nextMonday = Date.UTC(2026, 11, 14, 12, 0, 0); // Mon 2026-12-14 BRT

  assert.equal(getBrazilWeekKey(monday), getBrazilWeekKey(sunday));
  assert.notEqual(getBrazilWeekKey(sunday), getBrazilWeekKey(nextMonday));
});

test('recordWeeklyRoundVictory accumulates weekly wins, deduplicates rounds, and uses strict > takeover', () => {
  const t0 = Date.UTC(2026, 11, 9, 15, 0, 0);
  let weekly = createEmptyWeeklyTopState(t0);

  weekly = recordWeeklyRoundVictory(weekly, {
    roundCreditKey: 'r1',
    coinsWinner: { userKey: 'alice', nickname: 'Alice', avatarUrl: null },
    likesWinner: { userKey: 'bob', nickname: 'Bob', avatarUrl: null },
    nowMs: t0,
  });
  assert.equal(weekly.topCoinsWinner?.userKey, 'alice');
  assert.equal(weekly.topCoinsWinner?.wins, 1);
  assert.equal(weekly.topLikesWinner?.userKey, 'bob');
  assert.equal(weekly.topLikesWinner?.wins, 1);

  // Duplicate round key is ignored
  weekly = recordWeeklyRoundVictory(weekly, {
    roundCreditKey: 'r1',
    coinsWinner: { userKey: 'alice', nickname: 'Alice', avatarUrl: null },
    likesWinner: { userKey: 'bob', nickname: 'Bob', avatarUrl: null },
    nowMs: t0 + 1000,
  });
  assert.equal(weekly.topCoinsWinner?.wins, 1);

  // Challenger tying at 1 win does NOT displace incumbent Alice
  weekly = recordWeeklyRoundVictory(weekly, {
    roundCreditKey: 'r2',
    coinsWinner: { userKey: 'carol', nickname: 'Carol', avatarUrl: null },
    likesWinner: { userKey: 'bob', nickname: 'Bob', avatarUrl: null },
    nowMs: t0 + 2000,
  });
  assert.equal(weekly.topCoinsWinner?.userKey, 'alice');
  assert.equal(weekly.topCoinsWinner?.wins, 1);
  assert.equal(weekly.topLikesWinner?.userKey, 'bob');
  assert.equal(weekly.topLikesWinner?.wins, 2);

  // Challenger strictly overtaking with 2 wins takes weekly crown
  weekly = recordWeeklyRoundVictory(weekly, {
    roundCreditKey: 'r3',
    coinsWinner: { userKey: 'carol', nickname: 'Carol', avatarUrl: null },
    likesWinner: null,
    nowMs: t0 + 3000,
  });
  assert.equal(weekly.topCoinsWinner?.userKey, 'carol');
  assert.equal(weekly.topCoinsWinner?.wins, 2);
});

test('syncWeeklyRecordsFromMatch retains highest weekly gift and combo without downgrading', () => {
  const t0 = Date.UTC(2026, 11, 9, 15, 0, 0);
  let weekly = createEmptyWeeklyTopState(t0);

  weekly = syncWeeklyRecordsFromMatch(
    weekly,
    {
      isShowcaseDemo: false,
      participants: {},
      liveMetrics: {
        likesCount: 0,
        giftsCount: 1,
        followersCount: 0,
        sharesCount: 0,
        entriesCount: 0,
        biggestGift: {
          userKey: 'gaby',
          nickname: '꧁༺༒Gaby༒༻꧂',
          avatarUrl: null,
          giftName: 'Leão',
          giftImageUrl: null,
          coins: 500,
        },
        biggestCombo: {
          userKey: 'davi',
          nickname: 'Davi',
          avatarUrl: null,
          giftName: 'Rosa',
          giftImageUrl: null,
          comboCount: 45,
        },
      },
    },
    t0,
  );

  assert.equal(weekly.biggestGift?.coins, 500);
  assert.equal(weekly.biggestCombo?.comboCount, 45);

  // Lower gift/combo in a new round must NOT overwrite the weekly record
  weekly = syncWeeklyRecordsFromMatch(
    weekly,
    {
      isShowcaseDemo: false,
      participants: {},
      liveMetrics: {
        likesCount: 0,
        giftsCount: 1,
        followersCount: 0,
        sharesCount: 0,
        entriesCount: 0,
        biggestGift: {
          userKey: 'other',
          nickname: 'Other',
          avatarUrl: null,
          giftName: 'Rosa',
          giftImageUrl: null,
          coins: 10,
        },
        biggestCombo: {
          userKey: 'other',
          nickname: 'Other',
          avatarUrl: null,
          giftName: 'Rosa',
          giftImageUrl: null,
          comboCount: 5,
        },
      },
    },
    t0 + 5000,
  );

  assert.equal(weekly.biggestGift?.coins, 500);
  assert.equal(weekly.biggestCombo?.comboCount, 45);

  // Automatic reset when entering a brand new week
  const nextWeekMs = Date.UTC(2026, 11, 15, 12, 0, 0);
  const rolled = ensureCurrentWeek(weekly, nextWeekMs);
  assert.equal(rolled.biggestGift, null);
  assert.equal(rolled.biggestCombo, null);
  assert.equal(rolled.topCoinsWinner, null);
});

test('resolveParticipantChampionFrame enforces strict hierarchy: Top da Semana > Maior Campeão (diário) > Campeão (diário)', () => {
  const match = createEmptyBattleTikTokState();
  match.topCoinsWinner = {
    userKey: 'daily_king',
    nickname: 'DailyKing',
    avatarUrl: null,
    wins: 5,
  };
  match.topLikesWinner = {
    userKey: 'wk_likes',
    nickname: 'WeeklyLikes',
    avatarUrl: null,
    wins: 4,
  };
  match.roundCoinsChampionUserKey = 'round_hero';
  match.roundLikesChampionUserKey = 'wk_coins';

  const weekly = {
    topCoinsWinner: { userKey: 'wk_coins', nickname: 'WeeklyCoins', wins: 10 },
    topLikesWinner: { userKey: 'wk_likes', nickname: 'WeeklyLikes', wins: 8 },
  };

  // Top da Semana ALWAYS keeps weekly frame even when holding daily Maior Campeão or Campeão
  assert.equal(resolveParticipantChampionFrame(match, 'wk_coins', 'coins', weekly), 'weekly_coins');
  assert.equal(resolveParticipantChampionFrame(match, 'wk_coins', 'likes', weekly), 'weekly_coins');
  assert.equal(resolveParticipantChampionFrame(match, 'wk_likes', 'likes', weekly), 'weekly_likes');
  assert.equal(resolveParticipantChampionFrame(match, 'wk_likes', 'coins', weekly), 'weekly_likes');

  // Same player who is BOTH Top da Semana Coins AND Daily Maior Campeão Coins still shows weekly_coins
  const overlapMatch = {
    ...match,
    topCoinsWinner: { userKey: 'wk_coins', nickname: 'WeeklyCoins', avatarUrl: null, wins: 6 },
  };
  assert.equal(resolveParticipantChampionFrame(overlapMatch, 'wk_coins', 'coins', weekly), 'weekly_coins');

  // Non-weekly players fall through to daily Maior Campeão, then daily Campeão, then null
  assert.equal(resolveParticipantChampionFrame(match, 'daily_king', 'coins', weekly), 'grand_coins');
  assert.equal(resolveParticipantChampionFrame(match, 'round_hero', 'coins', weekly), 'round_coins');
  assert.equal(resolveParticipantChampionFrame(match, 'gift_only_user', 'coins', weekly), null);
});

test('Top da Semana frame persists with 0 daily wins after midnight reset, and transfers when overtaken', () => {
  const t0 = Date.UTC(2026, 11, 9, 23, 0, 0);
  let weekly = createEmptyWeeklyTopState(t0, 'canal_demo');

  // Player A wins 1 round -> becomes Top da Semana
  weekly = recordWeeklyRoundVictory(weekly, {
    roundCreditKey: 'r1',
    coinsWinner: { userKey: 'alpha', nickname: 'Alpha', avatarUrl: null },
    likesWinner: null,
    nowMs: t0,
  });

  // Setup match where Alpha has weekly crown, Beta is today's Maior Campeão, Gamma is today's Campeão
  const match = createEmptyBattleTikTokState();
  match.topCoinsWinner = { userKey: 'beta', nickname: 'Beta', avatarUrl: null, wins: 1 };
  match.roundCoinsChampionUserKey = 'gamma';

  assert.equal(resolveParticipantChampionFrame(match, 'alpha', 'coins', weekly), 'weekly_coins');
  assert.equal(resolveParticipantChampionFrame(match, 'beta', 'coins', weekly), 'grand_coins');
  assert.equal(resolveParticipantChampionFrame(match, 'gamma', 'coins', weekly), 'round_coins');

  // Midnight rollover: daily Maior Campeão & Campeão expire, but Alpha STILL keeps Top da Semana with 0 wins today
  const afterMidnight = resetDailyBattleTikTokTitles(match);
  assert.equal(afterMidnight.topCoinsWinner.wins, 0);
  assert.equal(afterMidnight.roundCoinsChampionUserKey, null);
  assert.equal(resolveParticipantChampionFrame(afterMidnight, 'alpha', 'coins', weekly), 'weekly_coins');
  assert.equal(resolveParticipantChampionFrame(afterMidnight, 'beta', 'coins', weekly), null);
  assert.equal(resolveParticipantChampionFrame(afterMidnight, 'gamma', 'coins', weekly), null);

  // Next day: Beta (daily Maior Campeão) wins 2 rounds and overtakes Alpha in weekly wins -> Beta takes weekly_coins, Alpha loses it
  weekly = recordWeeklyRoundVictory(weekly, {
    roundCreditKey: 'r2',
    coinsWinner: { userKey: 'beta', nickname: 'Beta', avatarUrl: null },
    likesWinner: null,
    nowMs: t0 + 10_000,
  });
  // Tied 1-1: Alpha still holds Top da Semana
  assert.equal(resolveParticipantChampionFrame(afterMidnight, 'alpha', 'coins', weekly), 'weekly_coins');

  weekly = recordWeeklyRoundVictory(weekly, {
    roundCreditKey: 'r3',
    coinsWinner: { userKey: 'beta', nickname: 'Beta', avatarUrl: null },
    likesWinner: null,
    nowMs: t0 + 20_000,
  });
  // Beta now has 2 > 1: Beta upgrades to weekly_coins, Alpha loses it
  assert.equal(resolveParticipantChampionFrame(afterMidnight, 'beta', 'coins', weekly), 'weekly_coins');
  assert.equal(resolveParticipantChampionFrame(afterMidnight, 'alpha', 'coins', weekly), null);
});

test('normalizeBoundTikTokHandle strips leading @ and rejects placeholder handles', () => {
  assert.equal(normalizeBoundTikTokHandle('  @@Meu_Canal.BR  '), 'meu_canal.br');
  assert.equal(normalizeBoundTikTokHandle('tiktok'), null);
  assert.equal(normalizeBoundTikTokHandle('@TikTok'), null);
  assert.equal(normalizeBoundTikTokHandle('aladdin_ofc'), null);
  assert.equal(normalizeBoundTikTokHandle('@Aladdin_Ofc'), null);
  assert.equal(normalizeBoundTikTokHandle(''), null);
  assert.equal(normalizeBoundTikTokHandle(null), null);
});

test('sanitizeWeeklyTopState blocks unsafe URLs, mismatched bound handle, and stale week', () => {
  const t0 = Date.UTC(2026, 11, 9, 15, 0, 0);
  const weekKey = getBrazilWeekKey(t0);

  const sanitized = sanitizeWeeklyTopState(
    {
      weekKey,
      boundUsername: 'canal_alpha',
      coinsWinnersByUser: {
        alice: {
          userKey: 'alice',
          nickname: 'Alice',
          avatarUrl: 'javascript:alert(1)',
          wins: 3,
        },
      },
      biggestGift: {
        userKey: 'alice',
        nickname: 'Alice',
        avatarUrl: 'https://cdn.example.com/a.png',
        giftName: 'Leão',
        giftImageUrl: 'http://insecure.example.com/bad.png',
        coins: 29999,
      },
      creditedRoundKeys: ['r1', 'r1', 'r2'],
    },
    'canal_alpha',
    t0,
  );

  assert.ok(sanitized);
  assert.equal(sanitized.topCoinsWinner?.userKey, 'alice');
  assert.equal(sanitized.topCoinsWinner?.wins, 3);
  assert.equal(sanitized.topCoinsWinner?.avatarUrl, null);
  assert.equal(sanitized.biggestGift?.avatarUrl, 'https://cdn.example.com/a.png');
  assert.equal(sanitized.biggestGift?.giftImageUrl, null);
  assert.deepEqual(sanitized.creditedRoundKeys, ['r1', 'r2']);
  assert.equal(hasWeeklyTopData(sanitized), true);

  // Different bound handle must return a clean empty weekly state (no leaked data)
  const mismatched = sanitizeWeeklyTopState(sanitized, 'canal_beta', t0);
  assert.equal(hasWeeklyTopData(mismatched), false);
  assert.equal(mismatched.boundUsername, 'canal_beta');
  assert.equal(mismatched.topCoinsWinner, null);

  // Old week must return a clean empty weekly state for the new week
  const nextWeek = sanitizeWeeklyTopState(sanitized, 'canal_alpha', t0 + 8 * 86_400_000);
  assert.equal(hasWeeklyTopData(nextWeek), false);
  assert.equal(nextWeek.topCoinsWinner, null);
});

test('mergeWeeklyTopStates merges server and incoming states monotonically without losing progress', () => {
  const t0 = Date.UTC(2026, 11, 9, 15, 0, 0);
  let serverState = createEmptyWeeklyTopState(t0, 'canal_alpha');
  serverState = recordWeeklyRoundVictory(serverState, {
    roundCreditKey: 'r1',
    coinsWinner: { userKey: 'alice', nickname: 'Alice', avatarUrl: null },
    likesWinner: { userKey: 'bob', nickname: 'Bob', avatarUrl: null },
    nowMs: t0,
  });
  serverState = syncWeeklyRecordsFromMatch(
    serverState,
    {
      isShowcaseDemo: false,
      participants: {},
      liveMetrics: {
        likesCount: 0,
        giftsCount: 1,
        followersCount: 0,
        sharesCount: 0,
        entriesCount: 0,
        biggestGift: {
          userKey: 'alice',
          nickname: 'Alice',
          avatarUrl: null,
          giftName: 'Universo',
          giftImageUrl: null,
          coins: 15000,
        },
        biggestCombo: {
          userKey: 'bob',
          nickname: 'Bob',
          avatarUrl: null,
          giftName: 'Rosa',
          giftImageUrl: null,
          comboCount: 20,
        },
      },
    },
    t0,
  );

  // Incoming device has fewer Alice wins & smaller gift, but higher Carol wins & higher combo
  let incomingState = createEmptyWeeklyTopState(t0, 'canal_alpha');
  incomingState = recordWeeklyRoundVictory(incomingState, {
    roundCreditKey: 'r2',
    coinsWinner: { userKey: 'carol', nickname: 'Carol', avatarUrl: null },
    likesWinner: { userKey: 'bob', nickname: 'Bob', avatarUrl: null },
    nowMs: t0 + 1000,
  });
  incomingState = recordWeeklyRoundVictory(incomingState, {
    roundCreditKey: 'r3',
    coinsWinner: { userKey: 'carol', nickname: 'Carol', avatarUrl: null },
    likesWinner: { userKey: 'bob', nickname: 'Bob', avatarUrl: null },
    nowMs: t0 + 2000,
  });
  incomingState = syncWeeklyRecordsFromMatch(
    incomingState,
    {
      isShowcaseDemo: false,
      participants: {},
      liveMetrics: {
        likesCount: 0,
        giftsCount: 1,
        followersCount: 0,
        sharesCount: 0,
        entriesCount: 0,
        biggestGift: {
          userKey: 'carol',
          nickname: 'Carol',
          avatarUrl: null,
          giftName: 'Rosa',
          giftImageUrl: null,
          coins: 50,
        },
        biggestCombo: {
          userKey: 'carol',
          nickname: 'Carol',
          avatarUrl: null,
          giftName: 'Rosa',
          giftImageUrl: null,
          comboCount: 99,
        },
      },
    },
    t0 + 3000,
  );

  const merged = mergeWeeklyTopStates(serverState, incomingState, 'canal_alpha', t0 + 4000);
  assert.equal(merged.boundUsername, 'canal_alpha');
  assert.equal(merged.coinsWinnersByUser['alice']?.wins, 1);
  assert.equal(merged.coinsWinnersByUser['carol']?.wins, 2);
  assert.equal(merged.topCoinsWinner?.userKey, 'carol');
  assert.equal(merged.topLikesWinner?.userKey, 'bob');
  assert.equal(merged.topLikesWinner?.wins, 2);
  assert.equal(merged.biggestGift?.coins, 15000);
  assert.equal(merged.biggestCombo?.comboCount, 99);
  assert.ok(merged.creditedRoundKeys.includes('r1'));
  assert.ok(merged.creditedRoundKeys.includes('r2'));
  assert.ok(merged.creditedRoundKeys.includes('r3'));
});
