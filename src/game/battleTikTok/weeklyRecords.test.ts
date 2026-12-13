import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createEmptyBattleTikTokState,
  resetDailyBattleTikTokTitles,
  resolveParticipantChampionFrame,
} from './engine';
import {
  ALL_TIME_MVP_KEY,
  applyAdminMvpEdit,
  applyDailyStateToMatch,
  buildDailyStorageKey,
  buildWeeklyStorageKey,
  createEmptyDailyState,
  createEmptyWeeklyTopState,
  ensureCurrentWeek,
  extractDailyStateFromMatch,
  getBrazilDayKey,
  getBrazilWeekKey,
  hasDailyStateData,
  hasWeeklyTopData,
  isValidRankingResetScope,
  mergeDailyStates,
  mergeWeeklyTopStates,
  normalizeBoundTikTokHandle,
  normalizeRankingAccountId,
  recordWeeklyRoundVictory,
  sanitizeDailyState,
  sanitizeWeeklyTopState,
  syncWeeklyRecordsFromMatch,
} from './weeklyRecords';

test('getBrazilDayKey flips precisely at 00:00 BRT (03:00 UTC)', () => {
  const beforeMidnightBrt = Date.UTC(2026, 11, 10, 2, 59, 59); // 2026-12-09 23:59:59 BRT
  const atMidnightBrt = Date.UTC(2026, 11, 10, 3, 0, 0); // 2026-12-10 00:00:00 BRT
  assert.equal(getBrazilDayKey(beforeMidnightBrt), '2026-12-09');
  assert.equal(getBrazilDayKey(atMidnightBrt), '2026-12-10');
});

test('getBrazilWeekKey groups same Sun-Sat week together and rolls over precisely at 00:00 BRT on Sunday', () => {
  const sundayStart = Date.UTC(2026, 11, 6, 3, 0, 0); // Sun 2026-12-06 00:00:00 BRT
  const wednesday = Date.UTC(2026, 11, 9, 15, 0, 0); // Wed 2026-12-09 12:00:00 BRT
  const saturdayEnd = Date.UTC(2026, 11, 13, 2, 59, 59); // Sat 2026-12-12 23:59:59 BRT
  const nextSundayStart = Date.UTC(2026, 11, 13, 3, 0, 0); // Sun 2026-12-13 00:00:00 BRT

  assert.equal(getBrazilWeekKey(sundayStart), '2026-SUN-12-06');
  assert.equal(getBrazilWeekKey(wednesday), '2026-SUN-12-06');
  assert.equal(getBrazilWeekKey(saturdayEnd), '2026-SUN-12-06');
  assert.equal(getBrazilWeekKey(nextSundayStart), '2026-SUN-12-13');
  assert.notEqual(getBrazilWeekKey(saturdayEnd), getBrazilWeekKey(nextSundayStart));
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

  // All-Time MVP: entering a brand new week MUST preserve records until someone beats them
  const nextWeekMs = Date.UTC(2026, 11, 15, 12, 0, 0);
  const rolled = ensureCurrentWeek(weekly, nextWeekMs);
  assert.equal(rolled.weekKey, ALL_TIME_MVP_KEY);
  assert.equal(rolled.biggestGift?.coins, 500);
  assert.equal(rolled.biggestCombo?.comboCount, 45);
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
  let weekly = createEmptyWeeklyTopState(t0, 'usr_demo');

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

test('normalizeRankingAccountId and storage keys bind persistence strictly to accountId', () => {
  assert.equal(normalizeRankingAccountId('  usr_abc123  '), 'usr_abc123');
  assert.equal(normalizeRankingAccountId(''), null);
  assert.equal(normalizeRankingAccountId('   '), null);
  assert.equal(normalizeRankingAccountId(null), null);
  assert.equal(normalizeRankingAccountId(undefined), null);

  assert.equal(buildWeeklyStorageKey('usr_abc123'), 'btt_weekly_top_account_v2:usr_abc123');
  assert.equal(buildDailyStorageKey('usr_abc123'), 'btt_daily_state_account_v2:usr_abc123');
  assert.equal(buildWeeklyStorageKey(''), 'btt_weekly_top_account_v2:default');
  assert.equal(buildDailyStorageKey('   '), 'btt_daily_state_account_v2:default');
});

test('sanitizeWeeklyTopState blocks unsafe URLs, mismatched accountId, and stale week while migrating legacy records', () => {
  const t0 = Date.UTC(2026, 11, 9, 15, 0, 0);
  const weekKey = getBrazilWeekKey(t0);

  const sanitized = sanitizeWeeklyTopState(
    {
      weekKey,
      accountId: 'usr_alpha',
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
    'usr_alpha',
    t0,
  );

  assert.ok(sanitized);
  assert.equal(sanitized.accountId, 'usr_alpha');
  assert.equal(sanitized.topCoinsWinner?.userKey, 'alice');
  assert.equal(sanitized.topCoinsWinner?.wins, 3);
  assert.equal(sanitized.topCoinsWinner?.avatarUrl, null);
  assert.equal(sanitized.biggestGift?.avatarUrl, 'https://cdn.example.com/a.png');
  assert.equal(sanitized.biggestGift?.giftImageUrl, null);
  assert.deepEqual(sanitized.creditedRoundKeys, ['r1', 'r2']);
  assert.equal(hasWeeklyTopData(sanitized), true);

  // Different accountId must return a clean empty MVP state (strict cross-account isolation)
  const mismatched = sanitizeWeeklyTopState(sanitized, 'usr_beta', t0);
  assert.equal(hasWeeklyTopData(mismatched), false);
  assert.equal(mismatched.accountId, 'usr_beta');
  assert.equal(mismatched.topCoinsWinner, null);

  // Next week MUST preserve all-time MVPs (never resets on Sunday)
  const nextWeek = sanitizeWeeklyTopState(sanitized, 'usr_alpha', t0 + 8 * 86_400_000);
  assert.equal(hasWeeklyTopData(nextWeek), true);
  assert.equal(nextWeek.weekKey, ALL_TIME_MVP_KEY);
  assert.equal(nextWeek.accountId, 'usr_alpha');
  assert.equal(nextWeek.topCoinsWinner?.userKey, 'alice');
  assert.equal(nextWeek.topCoinsWinner?.wins, 3);
});

test('mergeWeeklyTopStates merges server and incoming states monotonically without losing progress', () => {
  const t0 = Date.UTC(2026, 11, 9, 15, 0, 0);
  let serverState = createEmptyWeeklyTopState(t0, 'usr_alpha');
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
  let incomingState = createEmptyWeeklyTopState(t0, 'usr_alpha');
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

  const merged = mergeWeeklyTopStates(serverState, incomingState, 'usr_alpha', t0 + 4000);
  assert.equal(merged.accountId, 'usr_alpha');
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

test('recordWeeklyRoundVictory enforces high-water-mark rule across days: 3x yesterday + 1x or 2x today keeps 3x until player reaches 4x today', () => {
  const yesterdayMs = Date.UTC(2026, 11, 8, 18, 0, 0); // Tue 2026-12-08 BRT
  const todayMs = Date.UTC(2026, 11, 9, 18, 0, 0); // Wed 2026-12-09 BRT (same week)
  let weekly = createEmptyWeeklyTopState(yesterdayMs, 'usr_alpha');

  // Yesterday: Player Alice wins 3 rounds (dailyWins: 1, 2, 3) -> reaches 3x in MVPs da Semana
  for (let dWin = 1; dWin <= 3; dWin++) {
    weekly = recordWeeklyRoundVictory(weekly, {
      roundCreditKey: `yesterday_r${dWin}`,
      coinsWinner: { userKey: 'alice', nickname: 'Alice', avatarUrl: null, dailyWins: dWin },
      likesWinner: null,
      nowMs: yesterdayMs + dWin * 1000,
    });
  }
  assert.equal(weekly.topCoinsWinner?.userKey, 'alice');
  assert.equal(weekly.topCoinsWinner?.wins, 3);

  // Today: Alice returns and wins 1st round of today (dailyWins: 1) -> must NOT become 4! Stays 3, keeps emblem
  weekly = recordWeeklyRoundVictory(weekly, {
    roundCreditKey: 'today_r1',
    coinsWinner: { userKey: 'alice', nickname: 'Alice', avatarUrl: null, dailyWins: 1 },
    likesWinner: null,
    nowMs: todayMs + 1000,
  });
  assert.equal(weekly.topCoinsWinner?.userKey, 'alice');
  assert.equal(weekly.topCoinsWinner?.wins, 3);

  // Today: Alice wins 2nd and 3rd rounds of today (dailyWins: 2, 3) -> still 3x in weekly MVP
  weekly = recordWeeklyRoundVictory(weekly, {
    roundCreditKey: 'today_r2',
    coinsWinner: { userKey: 'alice', nickname: 'Alice', avatarUrl: null, dailyWins: 2 },
    likesWinner: null,
    nowMs: todayMs + 2000,
  });
  weekly = recordWeeklyRoundVictory(weekly, {
    roundCreditKey: 'today_r3',
    coinsWinner: { userKey: 'alice', nickname: 'Alice', avatarUrl: null, dailyWins: 3 },
    likesWinner: null,
    nowMs: todayMs + 3000,
  });
  assert.equal(weekly.topCoinsWinner?.wins, 3);

  // Today: Alice wins 4th round of today (dailyWins: 4 > 3) -> NOW weekly MVP updates to 4x!
  weekly = recordWeeklyRoundVictory(weekly, {
    roundCreditKey: 'today_r4',
    coinsWinner: { userKey: 'alice', nickname: 'Alice', avatarUrl: null, dailyWins: 4 },
    likesWinner: null,
    nowMs: todayMs + 4000,
  });
  assert.equal(weekly.topCoinsWinner?.userKey, 'alice');
  assert.equal(weekly.topCoinsWinner?.wins, 4);
});

test('Daily state persists roundNumber, daily wins, Lenda, Destaque, biggestGift, and biggestCombo within the day and resets on next day', () => {
  const t0 = Date.UTC(2026, 11, 9, 18, 0, 0); // 2026-12-09 BRT
  const match = createEmptyBattleTikTokState();
  match.isShowcaseDemo = false;
  match.roundNumber = 7;
  match.topCoinsWinner = { userKey: 'alice', nickname: 'Alice', avatarUrl: null, wins: 3 };
  match.topLikesWinner = { userKey: 'bob', nickname: 'Bob', avatarUrl: null, wins: 2 };
  match.roundCoinsChampionUserKey = 'carol';
  match.roundLikesChampionUserKey = 'davi';
  match.roundCoinsChampion = { userKey: 'carol', nickname: 'Carol', avatarUrl: null, wins: 1 };
  match.roundLikesChampion = { userKey: 'davi', nickname: 'Davi', avatarUrl: null, wins: 1 };
  match.participants['alice'] = {
    userKey: 'alice',
    uniqueId: 'alice',
    nickname: 'Alice',
    avatarUrl: null,
    totalCoins: 500,
    totalLikes: 0,
    roundCoins: 0,
    roundLikes: 0,
    roundBaselineCoins: 500,
    roundBaselineLikes: 0,
    lastServerCoins: 500,
    lastServerLikes: 0,
    x1Wins: 3,
    coinsArenaWins: 3,
    likesArenaWins: 0,
    firstSeenAt: t0,
    seniorityOrder: 1,
    lastUpdatedAt: t0,
  };
  match.liveMetrics.biggestGift = {
    userKey: 'alice',
    nickname: 'Alice',
    avatarUrl: null,
    giftName: 'Leão',
    giftImageUrl: null,
    coins: 500,
  };
  match.liveMetrics.biggestCombo = {
    userKey: 'bob',
    nickname: 'Bob',
    avatarUrl: null,
    giftName: 'Rosa',
    giftImageUrl: null,
    comboCount: 44,
  };

  const extracted = extractDailyStateFromMatch(match, 'usr_alpha', t0);
  assert.equal(hasDailyStateData(extracted), true);
  assert.equal(extracted.accountId, 'usr_alpha');
  assert.equal(extracted.roundNumber, 7);
  assert.equal(extracted.topCoinsWinner?.wins, 3);
  assert.equal(extracted.roundCoinsChampion?.userKey, 'carol');
  assert.equal(extracted.biggestGift?.coins, 500);
  assert.equal(extracted.biggestCombo?.comboCount, 44);

  // Cross-account isolation on daily state: another accountId must receive an empty daily state
  const otherAccountDaily = sanitizeDailyState(extracted, 'usr_beta', t0 + 1000);
  assert.equal(hasDailyStateData(otherAccountDaily), false);
  assert.equal(otherAccountDaily.accountId, 'usr_beta');

  // Legacy daily state without accountId migrates cleanly to target accountId
  const legacyDailyWithoutAccountId = { ...extracted, accountId: undefined, boundUsername: 'old_handle' };
  const migratedDaily = sanitizeDailyState(legacyDailyWithoutAccountId, 'usr_alpha', t0 + 1000);
  assert.equal(migratedDaily.accountId, 'usr_alpha');
  assert.equal(migratedDaily.roundNumber, 7);
  assert.equal(migratedDaily.topCoinsWinner?.wins, 3);

  // Applying to a fresh match on the SAME day restores roundNumber, wins, Lenda, Destaque, biggestGift & biggestCombo
  const freshMatch = applyDailyStateToMatch(createEmptyBattleTikTokState(), extracted, t0 + 60_000);
  assert.equal(freshMatch.roundNumber, 7);
  assert.equal(freshMatch.topCoinsWinner.userKey, 'alice');
  assert.equal(freshMatch.topCoinsWinner.wins, 3);
  assert.equal(freshMatch.roundCoinsChampionUserKey, 'carol');
  assert.equal(freshMatch.roundCoinsChampion?.nickname, 'Carol');
  assert.equal(freshMatch.participants['alice']?.coinsArenaWins, 3);
  assert.equal(freshMatch.liveMetrics.biggestGift?.coins, 500);
  assert.equal(freshMatch.liveMetrics.biggestCombo?.comboCount, 44);

  // Applying or sanitizing on the NEXT day (after 00:00 BRT) resets daily state
  const nextDayMs = Date.UTC(2026, 11, 10, 3, 0, 1); // 2026-12-10 00:00:01 BRT
  const sanitizedNextDay = sanitizeDailyState(extracted, 'usr_alpha', nextDayMs);
  assert.equal(hasDailyStateData(sanitizedNextDay), false);
  assert.equal(sanitizedNextDay.accountId, 'usr_alpha');
  assert.equal(sanitizedNextDay.roundNumber, 1);
  assert.equal(sanitizedNextDay.topCoinsWinner, null);
  assert.equal(sanitizedNextDay.roundCoinsChampion, null);
  assert.equal(sanitizedNextDay.biggestGift, null);
  assert.equal(sanitizedNextDay.biggestCombo, null);

  // Merging daily states keeps highest roundNumber, wins, and records
  const olderPartial = createEmptyDailyState(t0, 'usr_alpha');
  olderPartial.roundNumber = 2;
  const mergedDaily = mergeDailyStates(olderPartial, extracted, 'usr_alpha', t0 + 1000);
  assert.equal(mergedDaily.accountId, 'usr_alpha');
  assert.equal(mergedDaily.roundNumber, 7);
  assert.equal(mergedDaily.topCoinsWinner?.wins, 3);
});

test('sanitizeWeeklyTopState and ensureCurrentWeek migrate legacy YYYY-WXX records into permanent ALL_TIME MVPs without resetting on Sunday', () => {
  const thursdayMs = Date.UTC(2026, 11, 10, 15, 0, 0); // Thu 2026-12-10 12:00 BRT
  const saturdayEndMs = Date.UTC(2026, 11, 13, 2, 59, 59); // Sat 2026-12-12 23:59:59 BRT
  const nextSundayStartMs = Date.UTC(2026, 11, 13, 3, 0, 0); // Sun 2026-12-13 00:00:00 BRT

  const legacyPayload = {
    weekKey: '2026-W50',
    boundUsername: 'tonyinho0',
    updatedAt: Date.UTC(2026, 11, 10, 14, 57, 14),
    topCoinsWinner: { userKey: 'rf.ofc94', nickname: 'RF ofc', avatarUrl: null, wins: 6 },
    topLikesWinner: { userKey: 'im.xp.sagrado', nickname: "Im' XP sagrado", avatarUrl: null, wins: 7 },
    biggestGift: {
      userKey: 'rf.ofc94',
      nickname: 'RF ofc',
      avatarUrl: null,
      giftName: 'Capybara',
      giftImageUrl: null,
      coins: 30,
    },
    biggestCombo: {
      userKey: 'im.xp.sagrado',
      nickname: "Im' XP sagrado",
      avatarUrl: null,
      giftName: 'Rose',
      giftImageUrl: null,
      comboCount: 20,
    },
    coinsWinnersByUser: {
      'rf.ofc94': {
        userKey: 'rf.ofc94',
        nickname: 'RF ofc',
        avatarUrl: null,
        wins: 6,
        firstWinAt: Date.UTC(2026, 11, 10, 14, 0, 0),
      },
    },
    likesWinnersByUser: {
      'im.xp.sagrado': {
        userKey: 'im.xp.sagrado',
        nickname: "Im' XP sagrado",
        avatarUrl: null,
        wins: 7,
        firstWinAt: Date.UTC(2026, 11, 10, 14, 5, 0),
      },
    },
    creditedRoundKeys: ['r1'],
  };

  // Legacy 2026-W50 is preserved as ALL_TIME and stamped with usr_tony
  const hydratedThu = sanitizeWeeklyTopState(legacyPayload, 'usr_tony', thursdayMs);
  assert.equal(hydratedThu.weekKey, ALL_TIME_MVP_KEY);
  assert.equal(hydratedThu.accountId, 'usr_tony');
  assert.equal(hydratedThu.topCoinsWinner?.userKey, 'rf.ofc94');
  assert.equal(hydratedThu.topCoinsWinner?.wins, 6);
  assert.equal(hydratedThu.topLikesWinner?.userKey, 'im.xp.sagrado');
  assert.equal(hydratedThu.topLikesWinner?.wins, 7);
  assert.equal(hydratedThu.biggestGift?.coins, 30);
  assert.equal(hydratedThu.biggestCombo?.comboCount, 20);

  // Once stamped with usr_tony, another accountId cannot read it
  const blockedOtherAccount = sanitizeWeeklyTopState(hydratedThu, 'usr_other', thursdayMs);
  assert.equal(hasWeeklyTopData(blockedOtherAccount), false);
  assert.equal(blockedOtherAccount.accountId, 'usr_other');

  const hydratedSat = sanitizeWeeklyTopState(legacyPayload, 'usr_tony', saturdayEndMs);
  assert.equal(hydratedSat.weekKey, ALL_TIME_MVP_KEY);
  assert.equal(hydratedSat.topCoinsWinner?.wins, 6);

  // ensureCurrentWeek migrates in-place without dropping data
  const ensured = ensureCurrentWeek(legacyPayload, thursdayMs);
  assert.equal(ensured.weekKey, ALL_TIME_MVP_KEY);
  assert.equal(ensured.topCoinsWinner?.wins, 6);

  // Next Sunday 00:00:00 BRT (2026-12-13): MVPs are permanent all-time and MUST remain intact
  const keptOnSunday = sanitizeWeeklyTopState(legacyPayload, 'usr_tony', nextSundayStartMs);
  assert.equal(keptOnSunday.weekKey, ALL_TIME_MVP_KEY);
  assert.equal(keptOnSunday.accountId, 'usr_tony');
  assert.equal(hasWeeklyTopData(keptOnSunday), true);
  assert.equal(keptOnSunday.topCoinsWinner?.wins, 6);
});

test('applyAdminMvpEdit allows admin to edit, lower, clear, and link gifts/quantities while beating stale merges', () => {
  const t0 = Date.UTC(2026, 11, 10, 12, 0, 0);
  let state = createEmptyWeeklyTopState(t0, 'usr_admin');
  state = recordWeeklyRoundVictory(state, {
    roundCreditKey: 'r1',
    coinsWinner: { userKey: 'old_king', nickname: 'Old King', avatarUrl: null, dailyWins: 15 },
    likesWinner: { userKey: 'old_likes', nickname: 'Old Likes', avatarUrl: null, dailyWins: 12 },
    nowMs: t0,
  });

  // Admin overrides all 4 MVPs (including lowering wins & setting gift quantity + HTTPS image)
  const edited = applyAdminMvpEdit(
    state,
    {
      topCoinsWinner: {
        userKey: '@NovoRei',
        nickname: 'Novo Rei',
        avatarUrl: 'https://cdn.example.com/rei.png',
        wins: 4,
      },
      topLikesWinner: {
        nickname: 'Rainha Curtidas',
        avatarUrl: 'javascript:alert(1)', // blocked
        wins: 3,
      },
      biggestGift: {
        userKey: 'vip_doador',
        nickname: 'VIP Doador',
        avatarUrl: 'https://cdn.example.com/vip.png',
        giftName: 'Leão',
        giftImageUrl: 'https://p16-webcast.tiktokcdn.com/lion.png',
        coins: 29999,
        quantity: 2,
      },
      biggestCombo: {
        userKey: 'combo_master',
        nickname: 'Combo Master',
        giftName: 'Rosa',
        comboCount: 150,
      },
    },
    'usr_admin',
    t0 + 5_000,
  );

  assert.equal(edited.weekKey, ALL_TIME_MVP_KEY);
  assert.equal(edited.adminUpdatedAt, t0 + 5_000);
  assert.equal(edited.topCoinsWinner?.userKey, 'novorei');
  assert.equal(edited.topCoinsWinner?.wins, 4);
  assert.equal(edited.topLikesWinner?.userKey, 'rainha curtidas');
  assert.equal(edited.topLikesWinner?.avatarUrl, null);
  assert.equal(edited.biggestGift?.giftName, 'Leão');
  assert.equal(edited.biggestGift?.coins, 29999);
  assert.equal(edited.biggestGift?.quantity, 2);
  assert.equal(edited.biggestCombo?.comboCount, 150);

  // Stale client state with old higher wins (15) MUST NOT overwrite the admin's edit
  const mergedWithStale = mergeWeeklyTopStates(edited, state, 'usr_admin', t0 + 6_000);
  assert.equal(mergedWithStale.topCoinsWinner?.userKey, 'novorei');
  assert.equal(mergedWithStale.topCoinsWinner?.wins, 4);

  // A real player beating the admin's MVP later DOES take over naturally ("até alguém ir lá e tirar")
  const overtaken = recordWeeklyRoundVictory(edited, {
    roundCreditKey: 'r2',
    coinsWinner: { userKey: 'challenger', nickname: 'Challenger', avatarUrl: null, dailyWins: 5 },
    likesWinner: null,
    nowMs: t0 + 10_000,
  });
  assert.equal(overtaken.topCoinsWinner?.userKey, 'challenger');
  assert.equal(overtaken.topCoinsWinner?.wins, 5);

  // Admin can clear individual slots with null
  const clearedGift = applyAdminMvpEdit(
    overtaken,
    { biggestGift: null },
    'usr_admin',
    t0 + 15_000,
  );
  assert.equal(clearedGift.biggestGift, null);
  assert.equal(clearedGift.topCoinsWinner?.userKey, 'challenger');
});

test('isValidRankingResetScope accepts daily, weekly, and both while rejecting invalid inputs', () => {
  assert.equal(isValidRankingResetScope('daily'), true);
  assert.equal(isValidRankingResetScope('weekly'), true);
  assert.equal(isValidRankingResetScope('both'), true);
  assert.equal(isValidRankingResetScope('all'), false);
  assert.equal(isValidRankingResetScope(''), false);
  assert.equal(isValidRankingResetScope(null), false);
  assert.equal(isValidRankingResetScope(undefined), false);
  assert.equal(isValidRankingResetScope(123), false);
});



