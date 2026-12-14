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
  buildCompactMirrorWeeklyTop,
  buildDailyStorageKey,
  buildWeeklyAccumulatedTop10,
  buildWeeklyStorageKey,
  computeWeeklySessionDeltas,
  createEmptyDailyState,
  createEmptyWeeklyTopState,
  ensureCurrentWeek,
  extractDailyStateFromMatch,
  getBrazilDayKey,
  getBrazilWeekKey,
  hasDailyStateData,
  hasSyntheticTestDataInDailyState,
  hasSyntheticTestDataInWeeklyTop,
  hasWeeklyTopData,
  isSyntheticBattleTestIdentity,
  isValidRankingResetScope,
  mergeDailyStates,
  mergeWeeklyTopStates,
  normalizeBoundTikTokHandle,
  normalizeRankingAccountId,
  recordWeeklyAccumulatedDelta,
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

  // Weekly rollover: entering a brand new Sunday week MUST reset weekly records cleanly
  const nextWeekMs = Date.UTC(2026, 11, 15, 12, 0, 0);
  const rolled = ensureCurrentWeek(weekly, nextWeekMs);
  assert.equal(rolled.weekKey, getBrazilWeekKey(nextWeekMs));
  assert.equal(rolled.biggestGift, null);
  assert.equal(rolled.biggestCombo, null);
  assert.equal(hasWeeklyTopData(rolled), false);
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

  // Next week MUST reset weekly rankings cleanly on Sunday rollover
  const nextWeekMs = t0 + 8 * 86_400_000;
  const nextWeek = sanitizeWeeklyTopState(sanitized, 'usr_alpha', nextWeekMs);
  assert.equal(hasWeeklyTopData(nextWeek), false);
  assert.equal(nextWeek.weekKey, getBrazilWeekKey(nextWeekMs));
  assert.equal(nextWeek.accountId, 'usr_alpha');
  assert.equal(nextWeek.topCoinsWinner, null);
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

test('sanitizeWeeklyTopState and ensureCurrentWeek migrate legacy YYYY-WXX and same-week ALL_TIME records then reset on Sunday 00:00 BRT', () => {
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

  // Legacy 2026-W50 is migrated to canonical Sunday week key and stamped with usr_tony
  const hydratedThu = sanitizeWeeklyTopState(legacyPayload, 'usr_tony', thursdayMs);
  assert.equal(hydratedThu.weekKey, getBrazilWeekKey(thursdayMs));
  assert.equal(hydratedThu.accountId, 'usr_tony');
  assert.equal(hydratedThu.topCoinsWinner?.userKey, 'rf.ofc94');
  assert.equal(hydratedThu.topCoinsWinner?.wins, 6);
  assert.equal(hydratedThu.topLikesWinner?.userKey, 'im.xp.sagrado');
  assert.equal(hydratedThu.topLikesWinner?.wins, 7);
  assert.equal(hydratedThu.biggestGift?.coins, 30);
  assert.equal(hydratedThu.biggestCombo?.comboCount, 20);

  // Legacy ALL_TIME updated inside the same week migrates cleanly, then resets on Sunday
  const legacyAllTimeSameWeek = { ...legacyPayload, weekKey: ALL_TIME_MVP_KEY };
  const migratedAllTime = sanitizeWeeklyTopState(legacyAllTimeSameWeek, 'usr_tony', saturdayEndMs);
  assert.equal(migratedAllTime.weekKey, getBrazilWeekKey(saturdayEndMs));
  assert.equal(migratedAllTime.topCoinsWinner?.wins, 6);

  const resetAllTimeOnSunday = sanitizeWeeklyTopState(legacyAllTimeSameWeek, 'usr_tony', nextSundayStartMs);
  assert.equal(resetAllTimeOnSunday.weekKey, getBrazilWeekKey(nextSundayStartMs));
  assert.equal(hasWeeklyTopData(resetAllTimeOnSunday), false);

  // Once stamped with usr_tony, another accountId cannot read it
  const blockedOtherAccount = sanitizeWeeklyTopState(hydratedThu, 'usr_other', thursdayMs);
  assert.equal(hasWeeklyTopData(blockedOtherAccount), false);
  assert.equal(blockedOtherAccount.accountId, 'usr_other');

  const hydratedSat = sanitizeWeeklyTopState(legacyPayload, 'usr_tony', saturdayEndMs);
  assert.equal(hydratedSat.weekKey, getBrazilWeekKey(saturdayEndMs));
  assert.equal(hydratedSat.topCoinsWinner?.wins, 6);

  // ensureCurrentWeek migrates in-place during the same week, and wipes cleanly on Sunday 00:00 BRT
  const ensured = ensureCurrentWeek(legacyPayload, thursdayMs);
  assert.equal(ensured.weekKey, getBrazilWeekKey(thursdayMs));
  assert.equal(ensured.topCoinsWinner?.wins, 6);

  const resetOnSunday = sanitizeWeeklyTopState(legacyPayload, 'usr_tony', nextSundayStartMs);
  assert.equal(resetOnSunday.weekKey, getBrazilWeekKey(nextSundayStartMs));
  assert.equal(resetOnSunday.accountId, 'usr_tony');
  assert.equal(hasWeeklyTopData(resetOnSunday), false);
  assert.equal(resetOnSunday.topCoinsWinner, null);

  const ensuredSunday = ensureCurrentWeek(hydratedSat, nextSundayStartMs);
  assert.equal(ensuredSunday.weekKey, getBrazilWeekKey(nextSundayStartMs));
  assert.equal(hasWeeklyTopData(ensuredSunday), false);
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

  assert.equal(edited.weekKey, getBrazilWeekKey(t0 + 5_000));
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

test('synthetic test/demo entries are rejected and automatically purged without affecting real players', () => {
  const now = Date.UTC(2026, 11, 14, 15, 0, 0);

  assert.equal(isSyntheticBattleTestIdentity('jogador_1', 'JOGADOR A'), true);
  assert.equal(isSyntheticBattleTestIdentity('jogador_2', 'JOGADOR B'), true);
  assert.equal(isSyntheticBattleTestIdentity('slot_left', 'JOGADOR A'), true);
  assert.equal(isSyntheticBattleTestIdentity('admin_tester', 'Admin Tester'), true);
  assert.equal(isSyntheticBattleTestIdentity('jogador_teste_1', 'Jogador Teste #1'), true);
  assert.equal(isSyntheticBattleTestIdentity('gaby', 'Gaby'), false);
  assert.equal(isSyntheticBattleTestIdentity('pedrinho2444', 'pedrinho2444'), false);

  const pollutedWeekly = {
    weekKey: ALL_TIME_MVP_KEY,
    accountId: 'usr_real',
    topCoinsWinner: { userKey: 'gaby', nickname: 'Gaby', avatarUrl: null, wins: 23 },
    topLikesWinner: { userKey: 'jogador_3', nickname: 'JOGADOR C', avatarUrl: null, wins: 99 },
    biggestGift: {
      userKey: 'jogador_1',
      nickname: 'JOGADOR A',
      avatarUrl: null,
      giftName: 'Presente',
      giftImageUrl: null,
      coins: 250,
    },
    biggestCombo: {
      userKey: 'gaby',
      nickname: 'Gaby',
      avatarUrl: null,
      giftName: 'Rosa',
      giftImageUrl: null,
      comboCount: 124,
    },
    coinsWinnersByUser: {
      gaby: { userKey: 'gaby', nickname: 'Gaby', avatarUrl: null, wins: 23, firstWinAt: now - 1000 },
      jogador_1: { userKey: 'jogador_1', nickname: 'JOGADOR A', avatarUrl: null, wins: 999, firstWinAt: now },
    },
    likesWinnersByUser: {
      pedrinho2444: { userKey: 'pedrinho2444', nickname: 'pedrinho2444', avatarUrl: null, wins: 7, firstWinAt: now - 1000 },
      jogador_3: { userKey: 'jogador_3', nickname: 'JOGADOR C', avatarUrl: null, wins: 99, firstWinAt: now },
    },
    creditedRoundKeys: [],
  };

  assert.equal(hasSyntheticTestDataInWeeklyTop(pollutedWeekly), true);
  const cleanedWeekly = sanitizeWeeklyTopState(pollutedWeekly, 'usr_real', now);
  assert.equal(hasSyntheticTestDataInWeeklyTop(cleanedWeekly), false);
  assert.equal(cleanedWeekly.biggestGift, null);
  assert.equal(cleanedWeekly.biggestCombo?.userKey, 'gaby');
  assert.equal(cleanedWeekly.topCoinsWinner?.userKey, 'gaby');
  assert.equal(cleanedWeekly.topCoinsWinner?.wins, 23);
  assert.equal(cleanedWeekly.topLikesWinner?.userKey, 'pedrinho2444');
  assert.equal(cleanedWeekly.topLikesWinner?.wins, 7);

  // syncWeeklyRecordsFromMatch ignores synthetic gifts even if isShowcaseDemo is false
  const afterSync = syncWeeklyRecordsFromMatch(
    cleanedWeekly,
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
          userKey: 'jogador_1',
          nickname: 'JOGADOR A',
          avatarUrl: null,
          giftName: 'Presente',
          giftImageUrl: null,
          coins: 5000,
        },
        biggestCombo: {
          userKey: 'jogador_2',
          nickname: 'JOGADOR B',
          avatarUrl: null,
          giftName: 'Rosa',
          giftImageUrl: null,
          comboCount: 999,
        },
      },
    },
    now + 1000,
  );
  assert.equal(afterSync.biggestGift, null);
  assert.equal(afterSync.biggestCombo?.userKey, 'gaby');

  // Daily state sanitization also strips synthetic test entries while preserving real ones
  const pollutedDaily = {
    dayKey: getBrazilDayKey(now),
    accountId: 'usr_real',
    roundNumber: 4,
    participantsWins: {},
    topCoinsWinner: { userKey: 'gaby', nickname: 'Gaby', avatarUrl: null, wins: 3 },
    topLikesWinner: null,
    roundCoinsChampionUserKey: null,
    roundLikesChampionUserKey: null,
    roundCoinsChampion: null,
    roundLikesChampion: null,
    biggestGift: {
      userKey: 'jogador_1',
      nickname: 'JOGADOR A',
      avatarUrl: null,
      giftName: 'Presente',
      giftImageUrl: null,
      coins: 250,
    },
    biggestCombo: null,
  };
  assert.equal(hasSyntheticTestDataInDailyState(pollutedDaily), true);
  const cleanedDaily = sanitizeDailyState(pollutedDaily, 'usr_real', now);
  assert.equal(hasSyntheticTestDataInDailyState(cleanedDaily), false);
  assert.equal(cleanedDaily.biggestGift, null);
  assert.equal(cleanedDaily.topCoinsWinner?.userKey, 'gaby');
});

test('recordWeeklyAccumulatedDelta and buildWeeklyAccumulatedTop10 track cumulative Top 10 coins and likes, merge monotonically, block test users, and reset on Sunday', () => {
  const wedMs = Date.UTC(2026, 11, 9, 18, 0, 0); // Wed 2026-12-09 BRT
  const nextSundayMs = Date.UTC(2026, 11, 13, 3, 0, 0); // Sun 2026-12-13 00:00:00 BRT
  let state = createEmptyWeeklyTopState(wedMs, 'usr_alpha');

  // Seed 12 real users with different cumulative coins & likes
  for (let i = 1; i <= 12; i++) {
    state = recordWeeklyAccumulatedDelta(state, {
      userKey: `real_user_${i}`,
      nickname: `Real User ${i}`,
      avatarUrl: `https://cdn.example.com/u${i}.png`,
      coinsDelta: i * 100,
      likesDelta: (13 - i) * 500,
      nowMs: wedMs + i * 1000,
    });
  }

  // Add incremental delta to real_user_1 so it accumulates rather than overwriting
  state = recordWeeklyAccumulatedDelta(state, {
    userKey: 'real_user_1',
    nickname: 'Real User 1',
    avatarUrl: 'https://cdn.example.com/u1.png',
    coinsDelta: 5000,
    likesDelta: 1000,
    nowMs: wedMs + 20_000,
  });

  // Synthetic test users must NEVER enter the cumulative Top 10
  state = recordWeeklyAccumulatedDelta(state, {
    userKey: 'jogador_1',
    nickname: 'JOGADOR A',
    avatarUrl: null,
    coinsDelta: 999999,
    likesDelta: 999999,
    nowMs: wedMs + 25_000,
  });

  const top10Coins = buildWeeklyAccumulatedTop10(state.coinsAccumulatedByUser);
  assert.equal(top10Coins.length, 10);
  assert.equal(top10Coins[0].userKey, 'real_user_1');
  assert.equal(top10Coins[0].total, 5100);
  assert.equal(top10Coins[1].userKey, 'real_user_12');
  assert.equal(top10Coins[1].total, 1200);
  assert.equal(top10Coins.some((e) => e.userKey === 'jogador_1'), false);

  const top10Likes = buildWeeklyAccumulatedTop10(state.likesAccumulatedByUser);
  assert.equal(top10Likes.length, 10);
  assert.equal(top10Likes[0].userKey, 'real_user_1');
  assert.equal(top10Likes[0].total, 7000); // 12*500 + 1000
  assert.equal(top10Likes[1].userKey, 'real_user_2');
  assert.equal(top10Likes[1].total, 5500);

  // Monotonic merge preserves highest accumulated totals across devices
  let otherDevice = createEmptyWeeklyTopState(wedMs, 'usr_alpha');
  otherDevice = recordWeeklyAccumulatedDelta(otherDevice, {
    userKey: 'real_user_12',
    nickname: 'Real User 12',
    avatarUrl: null,
    coinsDelta: 9000,
    nowMs: wedMs + 30_000,
  });
  const merged = mergeWeeklyTopStates(state, otherDevice, 'usr_alpha', wedMs + 35_000);
  const mergedCoins = buildWeeklyAccumulatedTop10(merged.coinsAccumulatedByUser);
  assert.equal(mergedCoins[0].userKey, 'real_user_12');
  assert.equal(mergedCoins[0].total, 9000);
  assert.equal(mergedCoins[1].userKey, 'real_user_1');
  assert.equal(mergedCoins[1].total, 5100);

  // Sunday 00:00 BRT rollover resets both Top 10 accumulated rankings to empty
  const afterSunday = ensureCurrentWeek(merged, nextSundayMs);
  assert.equal(afterSunday.weekKey, getBrazilWeekKey(nextSundayMs));
  assert.equal(buildWeeklyAccumulatedTop10(afterSunday.coinsAccumulatedByUser).length, 0);
  assert.equal(buildWeeklyAccumulatedTop10(afterSunday.likesAccumulatedByUser).length, 0);
  assert.equal(hasWeeklyTopData(afterSunday), false);
});

test('computeWeeklySessionDeltas prevents F5 double-counting while capturing live deltas, reload-gap deltas, post-reset floors, and Session 2 scores', () => {
  const now = Date.UTC(2026, 11, 14, 15, 0, 0);
  let weekly = createEmptyWeeklyTopState(now, 'usr_live');
  weekly = recordWeeklyAccumulatedDelta(weekly, {
    userKey: 'maria',
    nickname: 'Maria',
    avatarUrl: null,
    coinsDelta: 500,
    likesDelta: 1200,
    nowMs: now,
  });

  // 1. Mid-live F5 reload: server snapshot arrives with maria at 500 coins / 1200 likes -> ZERO double-count
  const accountedAfterF5 = new Map<string, { coins: number; likes: number }>();
  const reloadDeltas = computeWeeklySessionDeltas({
    participants: {
      maria: { userKey: 'maria', nickname: 'Maria', totalCoins: 500, totalLikes: 1200 },
    },
    accounted: accountedAfterF5,
    existingWeeklyTop: weekly,
    isInitialSnapshotHydration: true,
  });
  assert.equal(reloadDeltas.length, 0);
  assert.deepEqual(accountedAfterF5.get('maria'), { coins: 500, likes: 1200 });

  // 2. Subsequent live gift (+80 coins) after reload -> exact +80 delta
  const liveDeltas = computeWeeklySessionDeltas({
    participants: {
      maria: { userKey: 'maria', nickname: 'Maria', totalCoins: 580, totalLikes: 1200 },
    },
    accounted: accountedAfterF5,
    existingWeeklyTop: weekly,
    isInitialSnapshotHydration: false,
  });
  assert.equal(liveDeltas.length, 1);
  assert.equal(liveDeltas[0].coinsDelta, 80);
  assert.equal(liveDeltas[0].likesDelta, 0);

  // 3. Reload gap: maria sent +50 coins while streamer pressed F5 (snapshot 550 vs persisted 500) -> exact +50 delta
  const accountedGap = new Map<string, { coins: number; likes: number }>();
  const gapDeltas = computeWeeklySessionDeltas({
    participants: {
      maria: { userKey: 'maria', nickname: 'Maria', totalCoins: 550, totalLikes: 1200 },
    },
    accounted: accountedGap,
    existingWeeklyTop: weekly,
    isInitialSnapshotHydration: true,
  });
  assert.equal(gapDeltas.length, 1);
  assert.equal(gapDeltas[0].coinsDelta, 50);
  assert.equal(gapDeltas[0].likesDelta, 0);

  // 4. Mid-live weekly reset followed by F5: weeklyTop is empty (0), but sessionFloor recorded 500 -> ZERO resurrection
  const emptyWeekly = createEmptyWeeklyTopState(now, 'usr_live');
  const floorAfterReset = new Map<string, { coins: number; likes: number }>([
    ['maria', { coins: 500, likes: 1200 }],
  ]);
  const accountedPostResetF5 = new Map<string, { coins: number; likes: number }>();
  const postResetDeltas = computeWeeklySessionDeltas({
    participants: {
      maria: { userKey: 'maria', nickname: 'Maria', totalCoins: 500, totalLikes: 1200 },
    },
    accounted: accountedPostResetF5,
    existingWeeklyTop: emptyWeekly,
    sessionFloor: floorAfterReset,
    isInitialSnapshotHydration: true,
  });
  assert.equal(postResetDeltas.length, 0);

  // Next gift (+30) after post-reset F5 -> credits exact +30
  const afterResetGift = computeWeeklySessionDeltas({
    participants: {
      maria: { userKey: 'maria', nickname: 'Maria', totalCoins: 530, totalLikes: 1200 },
    },
    accounted: accountedPostResetF5,
    existingWeeklyTop: emptyWeekly,
    sessionFloor: floorAfterReset,
    isInitialSnapshotHydration: false,
  });
  assert.equal(afterResetGift.length, 1);
  assert.equal(afterResetGift[0].coinsDelta, 30);

  // 5. Same-day Session 2 (new live after server cleared): weeklyTop has 500 from morning, live event arrives with 15 coins -> credits exact +15
  const accountedSession2 = new Map<string, { coins: number; likes: number }>();
  const session2Deltas = computeWeeklySessionDeltas({
    participants: {
      maria: { userKey: 'maria', nickname: 'Maria', totalCoins: 15, totalLikes: 0 },
    },
    accounted: accountedSession2,
    existingWeeklyTop: weekly,
    isInitialSnapshotHydration: false,
  });
  assert.equal(session2Deltas.length, 1);
  assert.equal(session2Deltas[0].coinsDelta, 15);
});

test('buildCompactMirrorWeeklyTop bounds accumulated and winner maps for fast SSE mirroring while preserving Top 10 accuracy', () => {
  const now = Date.UTC(2026, 11, 14, 15, 0, 0);
  let state = createEmptyWeeklyTopState(now, 'usr_stream');
  for (let i = 1; i <= 40; i++) {
    state = recordWeeklyAccumulatedDelta(state, {
      userKey: `viewer_${i}`,
      nickname: `Viewer ${i}`,
      avatarUrl: null,
      coinsDelta: i * 10,
      likesDelta: i * 50,
      nowMs: now + i,
    });
  }
  state = recordWeeklyRoundVictory(state, {
    roundCreditKey: 'r1',
    coinsWinner: { userKey: 'viewer_40', nickname: 'Viewer 40', avatarUrl: null, dailyWins: 3 },
    likesWinner: { userKey: 'viewer_39', nickname: 'Viewer 39', avatarUrl: null, dailyWins: 2 },
    nowMs: now + 500,
  });

  const compact = buildCompactMirrorWeeklyTop(state);
  assert.equal(Object.keys(compact.coinsAccumulatedByUser ?? {}).length, 15);
  assert.equal(Object.keys(compact.likesAccumulatedByUser ?? {}).length, 15);
  assert.equal(compact.creditedRoundKeys.length, 0);
  assert.equal(compact.topCoinsWinner?.userKey, 'viewer_40');
  assert.equal(compact.topLikesWinner?.userKey, 'viewer_39');

  const top10Full = buildWeeklyAccumulatedTop10(state.coinsAccumulatedByUser);
  const top10Compact = buildWeeklyAccumulatedTop10(compact.coinsAccumulatedByUser);
  assert.deepEqual(top10Compact, top10Full);
});






