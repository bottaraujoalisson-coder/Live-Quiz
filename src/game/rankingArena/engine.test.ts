import test from 'node:test';
import assert from 'node:assert/strict';
import type {
  CoinRankingEntry,
  LikeRankingEntry,
  LiveEventItem,
  SessionSnapshot,
  ShareRankingEntry,
} from '../../types/tiktok';
import { createInitialQuizState } from '../../utils/quizHelpers';
import {
  createInitialStats,
  mergePolledSessionSnapshot,
  updateShareRanking,
} from '../../utils/tiktokHelpers';
import {
  createDefaultArenaGiftRules,
  createDefaultArenaSettings,
  createInitialArenaState,
  formatArenaClock,
  processArenaLiveEvent,
  rebuildArenaLeaderboards,
  startNewArenaRound,
  stepArenaTimers,
} from './engine';
import { TOP_RANKING_LIMIT } from './types';

function makeLike(uniqueId: string, likeCount: number, ts = 1000): LikeRankingEntry {
  return {
    rank: 1,
    userKey: uniqueId.toLowerCase(),
    uniqueId,
    nickname: uniqueId,
    avatarUrl: null,
    likeCount,
    eventsCount: 1,
    lastUpdatedAt: ts,
  };
}

function makeShare(uniqueId: string, shareCount: number, ts = 1000): ShareRankingEntry {
  return {
    rank: 1,
    userKey: uniqueId.toLowerCase(),
    uniqueId,
    nickname: uniqueId,
    avatarUrl: null,
    shareCount,
    lastUpdatedAt: ts,
  };
}

function makeCoin(uniqueId: string, coins: number, ts = 1000): CoinRankingEntry {
  return {
    rank: 1,
    userKey: uniqueId.toLowerCase(),
    uniqueId,
    nickname: uniqueId,
    avatarUrl: null,
    coins,
    officialCoins: coins,
    sessionCoins: coins,
    giftCount: 1,
    lastUpdatedAt: ts,
  };
}

test('updateShareRanking sorts descending and preserves shareRankings across mergePolledSessionSnapshot', () => {
  let shares: ShareRankingEntry[] = [];
  shares = updateShareRanking(shares, { uniqueId: 'ana', nickname: 'Ana' }, 1, 100);
  shares = updateShareRanking(shares, { uniqueId: 'bruno', nickname: 'Bruno' }, 3, 200);
  shares = updateShareRanking(shares, { uniqueId: 'ana', nickname: 'Ana' }, 4, 300);

  assert.equal(shares.length, 2);
  assert.equal(shares[0].uniqueId, 'ana');
  assert.equal(shares[0].shareCount, 5);
  assert.equal(shares[1].uniqueId, 'bruno');
  assert.equal(shares[1].shareCount, 3);

  const baseSnap = (): SessionSnapshot => ({
    status: 'connected',
    username: 'cantandocomfe',
    roomId: '123',
    connectedAt: 1000,
    dailyDateKey: '2026-12-04',
    options: { processInitialData: true, enableExtendedGiftInfo: false },
    roomMetadata: null,
    stats: createInitialStats(),
    topGifters: [],
    likeRankings: [],
    shareRankings: [],
    coinRankings: [],
    maxLoveCombo: null,
    recentGifts: [],
    recentFollowers: [],
    recentMembers: [],
    quiz: createInitialQuizState(),
    events: [],
    lastError: null,
  });

  const prev = { ...baseSnap(), shareRankings: [makeShare('ana', 5, 300)] };
  const incoming = {
    ...baseSnap(),
    shareRankings: [makeShare('bruno', 8, 400), makeShare('ana', 4, 200)],
  };

  const merged = mergePolledSessionSnapshot(prev, incoming);
  assert.equal(merged.shareRankings?.length, 2);
  assert.equal(merged.shareRankings?.[0].uniqueId, 'bruno');
  assert.equal(merged.shareRankings?.[0].shareCount, 8);
  assert.equal(merged.shareRankings?.[1].uniqueId, 'ana');
  assert.equal(merged.shareRankings?.[1].shareCount, 5);
});

test('Arena dos Rankings enforces strictly 3 rankings capped at 10 positions and detects #1 overtakes', () => {
  const manyLikes = Array.from({ length: 18 }, (_, i) =>
    makeLike(`user_l_${i}`, (18 - i) * 10, 1000 + i),
  );
  const manyShares = Array.from({ length: 14 }, (_, i) =>
    makeShare(`user_s_${i}`, 20 - i, 1000 + i),
  );
  const manyCoins = Array.from({ length: 15 }, (_, i) =>
    makeCoin(`user_c_${i}`, (15 - i) * 5, 1000 + i),
  );

  let state = createInitialArenaState(300, 1);
  const initial = rebuildArenaLeaderboards(state, {
    likeRankings: manyLikes,
    shareRankings: manyShares,
    coinRankings: manyCoins,
    nowMs: 2000,
    emitOvertakes: false,
  });
  state = initial.state;

  assert.equal(state.likesEntries.length, TOP_RANKING_LIMIT);
  assert.equal(state.sharesEntries.length, TOP_RANKING_LIMIT);
  assert.equal(state.coinsEntries.length, TOP_RANKING_LIMIT);
  assert.equal(state.likesEntries[0].uniqueId, 'user_l_0');
  assert.equal(state.likesEntries[9].rank, 10);
  assert.equal(state.likesEntries[1].gapToLeader, 11);

  // Now user_l_1 overtakes user_l_0
  const updatedLikes = manyLikes.map((entry) =>
    entry.uniqueId === 'user_l_1' ? { ...entry, likeCount: 300, lastUpdatedAt: 3000 } : entry,
  );
  const overtaken = rebuildArenaLeaderboards(state, {
    likeRankings: updatedLikes,
    shareRankings: manyShares,
    coinRankings: manyCoins,
    nowMs: 3000,
    emitOvertakes: true,
  });

  assert.equal(overtaken.state.likesEntries[0].uniqueId, 'user_l_1');
  assert.ok(overtaken.state.activeOvertake);
  assert.equal(overtaken.state.activeOvertake?.category, 'likes');
  assert.equal(overtaken.state.activeOvertake?.uniqueId, 'user_l_1');
  assert.ok(overtaken.effects.some((e) => e.kind === 'overtake_leader' && e.category === 'likes'));
});

test('Arena processes gift turbo, share bonus, follow bonus, and chat !rank + Top-10 spotlight', () => {
  const settings = createDefaultArenaSettings();
  const giftRules = createDefaultArenaGiftRules();
  let state = createInitialArenaState(300, 1);

  const serverLikes = [makeLike('maria', 100, 1000), makeLike('joao', 80, 1000)];
  const serverShares = [makeShare('joao', 4, 1000)];
  const serverCoins = [makeCoin('maria', 50, 1000)];

  state = rebuildArenaLeaderboards(state, {
    likeRankings: serverLikes,
    shareRankings: serverShares,
    coinRankings: serverCoins,
    nowMs: 1000,
    emitOvertakes: false,
  }).state;

  // 1. Gift Rosa activates Turbo 2x + bonus likes for joao, pushing joao above maria
  const giftEv: LiveEventItem = {
    id: 'ev_gift_1',
    type: 'gift',
    eventName: 'gift',
    timestamp: 2000,
    user: { uniqueId: 'joao', nickname: 'João' },
    message: 'Enviou Rosa',
    meta: { giftName: 'Rosa', deltaDiamonds: 1, deltaCount: 1 },
  };
  state = processArenaLiveEvent(state, giftEv, {
    settings,
    giftRules,
    serverLikes,
    serverShares,
    serverCoins,
    nowMs: 2000,
  }).state;

  assert.equal(state.likesEntries[0].uniqueId, 'joao');
  assert.equal(state.likesEntries[0].score, 110); // 80 base + 30 bonus
  assert.ok(state.likesEntries[0].turboUntilMs > 2000);

  // 2. Subsequent like from joao while Turbo 2x active awards +10 bonus (total 2x)
  const likeEv: LiveEventItem = {
    id: 'ev_like_1',
    type: 'like',
    eventName: 'like',
    timestamp: 2500,
    user: { uniqueId: 'joao', nickname: 'João' },
    message: 'Curtiu',
    meta: { likeCount: 10 },
  };
  state = processArenaLiveEvent(state, likeEv, {
    settings,
    giftRules,
    serverLikes: [makeLike('maria', 100, 1000), makeLike('joao', 90, 2500)],
    serverShares,
    serverCoins,
    nowMs: 2500,
  }).state;
  assert.equal(state.likesEntries[0].score, 130); // 90 base + 30 gift bonus + 10 turbo extra

  // 3. Top-10 viewer chat comment highlights in Voz do Pódio, and !rank shows positions
  const chatTop10: LiveEventItem = {
    id: 'ev_chat_1',
    type: 'chat',
    eventName: 'chat',
    timestamp: 3000,
    user: { uniqueId: 'joao', nickname: 'João' },
    message: 'Bora defender o #1!',
  };
  state = processArenaLiveEvent(state, chatTop10, {
    settings,
    giftRules,
    serverLikes: [makeLike('maria', 100, 1000), makeLike('joao', 90, 2500)],
    serverShares,
    serverCoins,
    nowMs: 3000,
  }).state;
  assert.equal(state.activeChatVoice?.isCommandReply, false);
  assert.equal(state.activeChatVoice?.rank, 1);
  assert.match(state.activeChatVoice?.badgeLabel ?? '', /#1/);

  const cmdRank: LiveEventItem = {
    id: 'ev_chat_2',
    type: 'chat',
    eventName: 'chat',
    timestamp: 3500,
    user: { uniqueId: 'maria', nickname: 'Maria' },
    message: '!rank',
  };
  state = processArenaLiveEvent(state, cmdRank, {
    settings,
    giftRules,
    serverLikes: [makeLike('maria', 100, 1000), makeLike('joao', 90, 2500)],
    serverShares,
    serverCoins,
    nowMs: 3500,
  }).state;
  assert.equal(state.activeChatVoice?.isCommandReply, true);
  assert.match(state.activeChatVoice?.message ?? '', /Curtidas #2/);
  assert.match(state.activeChatVoice?.message ?? '', /Moedas #1/);

  // 4. Multi-crown detection when same user leads 2+ categories
  const shareBoostEv: LiveEventItem = {
    id: 'ev_share_1',
    type: 'social',
    eventName: 'share',
    timestamp: 4000,
    user: { uniqueId: 'joao', nickname: 'João' },
    message: 'Compartilhou',
    meta: { socialAction: 'share' },
  };
  state = processArenaLiveEvent(state, shareBoostEv, {
    settings,
    giftRules,
    serverLikes: [makeLike('maria', 100, 1000), makeLike('joao', 90, 2500)],
    serverShares: [makeShare('joao', 5, 4000)],
    serverCoins,
    nowMs: 4000,
  }).state;
  assert.equal(state.multiCrownLeader?.uniqueId, 'joao');
  assert.deepEqual(state.multiCrownLeader?.categories, ['likes', 'shares']);
});

test('Timed round victory crowns all 3 #1 winners, increments crownWins, and resets round cleanly', () => {
  const settings = createDefaultArenaSettings();
  settings.roundDurationSec = 180;
  settings.resetRankingsPerRound = true;

  const serverLikes = [makeLike('ana', 120, 1000)];
  const serverShares = [makeShare('pedro', 6, 1000)];
  const serverCoins = [makeCoin('ana', 50, 1000)];

  let state = createInitialArenaState(180, 1);
  state = rebuildArenaLeaderboards(state, {
    likeRankings: serverLikes,
    shareRankings: serverShares,
    coinRankings: serverCoins,
    nowMs: 1000,
    emitOvertakes: false,
  }).state;

  // Step down into final 5s (countdown tick) then to 0 (victory)
  state.roundRemainingMs = 500;
  const finish = stepArenaTimers(state, 600, {
    settings,
    serverLikes,
    serverShares,
    serverCoins,
    nowMs: 2000,
  });
  assert.equal(finish.state.matchPhase, 'victory');
  assert.equal(finish.state.crownWinsByUserKey['ana'], 1);
  assert.equal(finish.state.crownWinsByUserKey['pedro'], 1);
  assert.ok(finish.effects.some((e) => e.kind === 'victory'));
  assert.equal(formatArenaClock(125_000), '02:05');

  // Auto-advance after victory celebration resets round baselines so old scores become 0 for round 2
  const nextRound = startNewArenaRound(finish.state, {
    roundDurationSec: 180,
    resetRankings: true,
    serverLikes,
    serverShares,
    serverCoins,
  });
  assert.equal(nextRound.roundNumber, 2);
  assert.equal(nextRound.matchPhase, 'active');
  assert.equal(nextRound.likesEntries.length, 0);
  assert.equal(nextRound.crownWinsByUserKey['ana'], 1);
});
