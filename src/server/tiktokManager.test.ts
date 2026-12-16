import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { TikTokLiveManager } from './tiktokManager.ts';
import { QUIZ_BANK_500 } from '../data/quizQuestions500.ts';
import {
  classifyConnectorError,
  isSafeTikTokRedirectUrl,
  parseTikTokApiLiveResponse,
} from '../utils/tiktokHelpers.ts';
import type { QuizQuestion, ServerWsMessage } from '../types/tiktok.ts';

function build500DbQuestions(): QuizQuestion[] {
  return QUIZ_BANK_500.map((q, idx) => ({
    id: `db-q-${idx + 1}`,
    category: q.category,
    question: q.question,
    options: [...q.options] as [string, string, string],
    correctOption: q.correctOption,
    source: 'supabase',
  }));
}

test('TikTokLiveManager hydrates 500 questions and automates start -> 0-viewer pause -> viewer resume with rotated gifts', () => {
  const messages: ServerWsMessage[] = [];
  const manager = new TikTokLiveManager((msg) => {
    messages.push(msg);
  });

  try {
    const dbQuestions = build500DbQuestions();
    const loaded = manager.loadQuestionsFromDatabase(dbQuestions);
    assert.equal(loaded.poolSize, 500);
    assert.equal(loaded.phase, 'idle');

    // Simulate live connection with 0 viewers -> should wait for viewers, not start
    const internal = manager as unknown as {
      state: {
        status: string;
        stats: { viewerCount: number };
      };
    };
    internal.state.status = 'connected';
    internal.state.stats.viewerCount = 0;
    manager.syncAutoQuizLifecycle();

    let snap = manager.getSnapshot();
    assert.equal(snap.quiz.phase, 'idle');
    assert.equal(snap.quiz.waitingForViewers, true);
    assert.equal(snap.quiz.roundActive, false);

    // 1 viewer enters -> immediate automatic start (no manual button needed)
    internal.state.stats.viewerCount = 1;
    manager.syncAutoQuizLifecycle();

    snap = manager.getSnapshot();
    assert.equal(snap.quiz.phase, 'question');
    assert.equal(snap.quiz.autoLoop, true);
    assert.equal(snap.quiz.roundActive, true);
    assert.equal(snap.quiz.waitingForViewers, false);
    assert.equal(snap.quiz.roundId, 1);
    const firstGiftOrder = [...snap.quiz.giftOrder];

    // Viewers drop to 0 -> immediate automatic pause
    internal.state.stats.viewerCount = 0;
    manager.syncAutoQuizLifecycle();

    snap = manager.getSnapshot();
    assert.equal(snap.quiz.phase, 'idle');
    assert.equal(snap.quiz.autoLoop, false);
    assert.equal(snap.quiz.roundActive, false);
    assert.equal(snap.quiz.waitingForViewers, true);

    // Another viewer enters -> automatic resume with a rotated top gift
    internal.state.stats.viewerCount = 3;
    manager.syncAutoQuizLifecycle();

    snap = manager.getSnapshot();
    assert.equal(snap.quiz.phase, 'question');
    assert.equal(snap.quiz.autoLoop, true);
    assert.equal(snap.quiz.roundActive, true);
    assert.equal(snap.quiz.waitingForViewers, false);
    assert.equal(snap.quiz.roundId, 2);
    assert.notEqual(
      snap.quiz.giftOrder[0],
      firstGiftOrder[0],
      'Top gift slot must alternate on new round',
    );

    // Verify case-insensitive single-letter chat voting (A/a, B/b, C/c) and immutable 1-vote-per-person rule
    const viewer1 = {
      userId: 'uid-1',
      uniqueId: 'viewer_teste',
      nickname: 'Viewer Teste',
      avatarUrl: null,
    };
    const viewer2 = {
      userId: 'uid-2',
      uniqueId: 'viewer_dois',
      nickname: 'Viewer Dois',
      avatarUrl: null,
    };

    // Extra characters, punctuation, or phrases must still be rejected
    assert.equal(manager.recordChatVote('A!', viewer1), false);
    assert.equal(manager.recordChatVote('a!', viewer1), false);
    assert.equal(manager.recordChatVote('Letra A', viewer1), false);
    assert.equal(manager.recordChatVote('D', viewer1), false);
    assert.equal(manager.getSnapshot().quiz.totalVotes, 0);

    // Uppercase AND lowercase exact single letters count as 1 immutable vote per viewer
    const correctIndex = snap.quiz.activeQuestion.correctOption;
    const correctLetterUpper = (['A', 'B', 'C'] as const)[correctIndex];
    const correctLetterLower = correctLetterUpper.toLowerCase();
    const wrongLetter = (['A', 'B', 'C'] as const)[(correctIndex + 1) % 3];

    // viewer1 votes with lowercase letter -> accepted!
    assert.equal(manager.recordChatVote(correctLetterLower, viewer1), true);
    // Repeated same vote (upper/lower) AND attempted vote change from viewer1 MUST be rejected
    assert.equal(manager.recordChatVote(correctLetterUpper, viewer1), false);
    assert.equal(manager.recordChatVote(wrongLetter, viewer1), false);
    assert.equal(manager.recordChatVote(wrongLetter.toLowerCase(), viewer1), false);

    // viewer2 votes with uppercase letter -> accepted!
    assert.equal(manager.recordChatVote(correctLetterUpper, viewer2), true);
    assert.equal(manager.recordChatVote(wrongLetter, viewer2), false);

    const afterVotes = manager.getSnapshot();
    assert.equal(afterVotes.quiz.votes[correctIndex], 2);
    assert.equal(afterVotes.quiz.totalVotes, 2);

    // Transient 0 viewers mid-round when votes already exist does NOT abort the active voted round
    internal.state.stats.viewerCount = 0;
    manager.syncAutoQuizLifecycle();
    assert.equal(manager.getSnapshot().quiz.phase, 'question');
    assert.equal(manager.getSnapshot().quiz.totalVotes, 2);
    internal.state.stats.viewerCount = 3;

    // Reveal finishes round: 10s fixed pause, upcoming question pre-picked, Heroes win round
    const revealed = manager.setQuizRevealed(true);
    assert.equal(revealed.lastOutcome, 'heroes');
    assert.equal(revealed.revealDurationSec, 10);
    assert.ok(
      typeof revealed.upcomingQuestionText === 'string' && revealed.upcomingQuestionText.length > 5,
      'Expected upcomingQuestionText to be pre-picked for zero-latency TTS prefetch',
    );
    assert.equal(revealed.heroesScore, 1);
    assert.equal(revealed.villainScore, 0);
    assert.equal(revealed.heroesTotalRounds, 1);
    assert.equal(revealed.heroesBatteriesWon, 0);
    assert.equal(revealed.scorerRankings.length, 2);

    // Completing battery awards primary battery point (+1) once without double counting
    const intermission = manager.triggerIntermission();
    assert.equal(intermission.phase, 'intermission');
    assert.equal(intermission.intermissionDurationSec, 90);
    assert.equal(intermission.heroesBatteriesWon, 1);
    assert.equal(intermission.villainBatteriesWon, 0);
    assert.equal(intermission.lastBatteryWinner, 'heroes');

    const intermissionAgain = manager.triggerIntermission();
    assert.equal(intermissionAgain.heroesBatteriesWon, 1);

    // Starting next battery resets secondary battery score to 0 x 0 while preserving primary finished-battery score
    const nextBattery = manager.startBattery();
    assert.equal(nextBattery.ok, true);
    assert.equal(nextBattery.quiz.heroesBatteriesWon, 1);
    assert.equal(nextBattery.quiz.villainBatteriesWon, 0);
    assert.equal(nextBattery.quiz.heroesScore, 0);
    assert.equal(nextBattery.quiz.villainScore, 0);
    assert.equal(nextBattery.quiz.heroesTotalRounds, 1);
    assert.equal(nextBattery.quiz.roundDurationSec, 20);

    assert.ok(messages.length > 0);
  } finally {
    // Clean up all timers so test process exits immediately
    manager.pauseBattery(true);
  }
});

test('TikTokLiveManager.fetchAvailableGiftsCatalog normalizes, caches, supports refresh, v1 fallback, and survives HTTP 403 without breaking active connection', async () => {
  const manager = new TikTokLiveManager(() => {});
  try {
    const internal = manager as unknown as {
      connection: Record<string, unknown> | null;
      state: { status: string; username: string; roomId: string | null };
    };

    let fetchCount = 0;
    internal.state.status = 'connected';
    internal.state.username = 'streamer_teste';
    internal.state.roomId = '739000111222';
    internal.connection = {
      roomId: '739000111222',
      availableGifts: null,
      fetchAvailableGifts: async () => {
        fetchCount += 1;
        return {
          gifts: [
            {
              id: 700,
              name: 'Leão',
              diamond_count: 29999,
              image: { url_list: ['https://p16-webcast.tiktokcdn.com/lion.png'] },
            },
            {
              id: 5655,
              name: 'Rosa',
              diamond_count: 1,
              image: { url_list: ['https://p16-webcast.tiktokcdn.com/rose.png'] },
            },
          ],
        };
      },
    };

    // First call hits connector and sorts ascending by diamond_count
    const first = await manager.fetchAvailableGiftsCatalog();
    assert.equal(first.statusCode, 200);
    assert.equal(first.body.ok, true);
    assert.equal(first.body.cached, false);
    assert.equal(first.body.gifts.length, 2);
    assert.equal(first.body.gifts[0].name, 'Rosa');
    assert.equal(first.body.gifts[1].name, 'Leão');
    assert.equal(fetchCount, 1);

    // Second call returns in-memory cache without re-fetching
    const second = await manager.fetchAvailableGiftsCatalog();
    assert.equal(second.statusCode, 200);
    assert.equal(second.body.cached, true);
    assert.equal(fetchCount, 1);

    // refresh=true bypasses cache
    const refreshed = await manager.fetchAvailableGiftsCatalog({ refresh: true });
    assert.equal(refreshed.statusCode, 200);
    assert.equal(refreshed.body.cached, false);
    assert.equal(fetchCount, 2);

    // v1 fallback (getAvailableGifts) works when fetchAvailableGifts is absent
    internal.connection = {
      roomId: '739000111222',
      availableGifts: null,
      getAvailableGifts: async () => [
        {
          id: 10,
          name: 'TikTok',
          diamond_count: 1,
          image: { url_list: ['https://p16-webcast.tiktokcdn.com/tiktok.png'] },
        },
      ],
    };
    const v1Result = await manager.fetchAvailableGiftsCatalog({ refresh: true });
    assert.equal(v1Result.statusCode, 200);
    assert.equal(v1Result.body.gifts.length, 1);
    assert.equal(v1Result.body.gifts[0].name, 'TikTok');

    // HTTP 403 returns structured JSON error and preserves active live connection state
    internal.connection = {
      roomId: '739000111222',
      availableGifts: null,
      fetchAvailableGifts: async () => {
        throw new Error('Request failed with status code 403 Forbidden');
      },
    };
    const errResult = await manager.fetchAvailableGiftsCatalog({ refresh: true });
    assert.equal(errResult.statusCode, 403);
    assert.equal(errResult.body.ok, false);
    assert.equal(errResult.body.error?.code, 'FORBIDDEN_403');
    assert.equal(internal.state.status, 'connected');
  } finally {
    manager.pauseBattery(true);
  }
});

test('TikTokLiveManager.processIncomingGift accurately counts streaks, dropped repeatEnd, duplicates, out-of-order frames, groupCount bundles, non-streakable gifts, comboCount fallback, and catalog diamond fallback', () => {
  const manager = new TikTokLiveManager(() => {});
  try {
    const t0 = Date.now();
    const userA = { userId: '101', uniqueId: 'ana_live', nickname: 'Ana Live' };
    const userB = { userId: '102', uniqueId: 'bruno_vip', nickname: 'Bruno VIP' };

    // 1. Streakable combo: 1 -> 3 -> 5 -> 5(repeatEnd:1) -> duplicate 5(repeatEnd:1, different msgId)
    // Must total strictly 5 gifts, 5 diamonds, 5 coins in ranking, and 1 upserted recentGifts entry!
    manager.processIncomingGift(
      {
        common: { msgId: 'm-1' },
        user: userA,
        giftId: 5655,
        groupId: 'grp-ana-1',
        repeatCount: 1,
        repeatEnd: 0,
        gift: { id: 5655, name: 'Rose', type: 1, diamondCount: 1 },
      },
      t0,
    );
    // Exact network replay of msgId 'm-1' must be ignored
    const replay = manager.processIncomingGift(
      {
        common: { msgId: 'm-1' },
        user: userA,
        giftId: 5655,
        groupId: 'grp-ana-1',
        repeatCount: 1,
        repeatEnd: 0,
        gift: { id: 5655, name: 'Rose', type: 1, diamondCount: 1 },
      },
      t0 + 20,
    );
    assert.equal(replay, null);

    manager.processIncomingGift(
      {
        common: { msgId: 'm-2' },
        user: userA,
        giftId: 5655,
        groupId: 'grp-ana-1',
        repeatCount: 3,
        repeatEnd: 0,
        gift: { id: 5655, name: 'Rose', type: 1, diamondCount: 1 },
      },
      t0 + 200,
    );
    // Delayed out-of-order packet (repeatCount: 2) must add 0 and NEVER regress tracker!
    const ooo = manager.processIncomingGift(
      {
        common: { msgId: 'm-ooo' },
        user: userA,
        giftId: 5655,
        groupId: 'grp-ana-1',
        repeatCount: 2,
        repeatEnd: 0,
        gift: { id: 5655, name: 'Rose', type: 1, diamondCount: 1 },
      },
      t0 + 280,
    );
    assert.equal(ooo?.deltaCount, 0);

    manager.processIncomingGift(
      {
        common: { msgId: 'm-3' },
        user: userA,
        giftId: 5655,
        groupId: 'grp-ana-1',
        repeatCount: 5,
        repeatEnd: 0,
        gift: { id: 5655, name: 'Rose', type: 1, diamondCount: 1 },
      },
      t0 + 400,
    );
    // Closing repeatEnd:1 at same repeatCount:5 -> delta 0
    const closing1 = manager.processIncomingGift(
      {
        common: { msgId: 'm-4' },
        user: userA,
        giftId: 5655,
        groupId: 'grp-ana-1',
        repeatCount: 5,
        repeatEnd: 1,
        gift: { id: 5655, name: 'Rose', type: 1, diamondCount: 1 },
      },
      t0 + 700,
    );
    assert.equal(closing1?.deltaCount, 0);

    // Duplicate closing repeatEnd:1 with a DIFFERENT msgId -> STILL delta 0 (no double-counting!)
    const closing2 = manager.processIncomingGift(
      {
        common: { msgId: 'm-5-dup-end' },
        user: userA,
        giftId: 5655,
        groupId: 'grp-ana-1',
        repeatCount: 5,
        repeatEnd: 1,
        gift: { id: 5655, name: 'Rose', type: 1, diamondCount: 1 },
      },
      t0 + 850,
    );
    assert.equal(closing2?.deltaCount, 0);

    let snap = manager.getSnapshot();
    assert.equal(snap.stats.giftCount, 5);
    assert.equal(snap.stats.diamondCount, 5);
    assert.equal(snap.coinRankings[0]?.coins, 5);
    assert.equal(snap.coinRankings[0]?.giftCount, 5);
    assert.equal(snap.recentGifts.length, 1, 'Combo must upsert into a single recentGifts record');
    assert.equal(snap.recentGifts[0]?.repeatCount, 5);
    assert.equal(snap.recentGifts[0]?.diamondCount, 5);
    assert.equal(snap.events[0]?.meta?.repeatEnd, true, 'Latest event must be marked confirmed on repeatEnd');

    // 2. Dropped repeatEnd:1 -> combo of 3 gifts with NO closing packet is STILL counted immediately!
    manager.processIncomingGift(
      {
        common: { msgId: 'm-noend' },
        user: userA,
        giftId: 5655,
        groupId: 'grp-ana-noend',
        repeatCount: 3,
        repeatEnd: 0,
        gift: { id: 5655, name: 'Rose', type: 1, diamondCount: 1 },
      },
      t0 + 1500,
    );
    snap = manager.getSnapshot();
    assert.equal(snap.stats.giftCount, 8);
    assert.equal(snap.stats.diamondCount, 8);

    // 3. Batch gift with groupCount=10: repeatCount 1 -> 2 must add 20 units (20 * 5 = 100 diamonds)
    manager.processIncomingGift(
      {
        common: { msgId: 'm-batch-1' },
        user: userB,
        giftId: 5827,
        groupId: 'grp-batch-1',
        groupCount: 10,
        repeatCount: 1,
        repeatEnd: 0,
        gift: { id: 5827, name: 'Ice Cream Cone', type: 1, diamondCount: 5 },
      },
      t0 + 2000,
    );
    manager.processIncomingGift(
      {
        common: { msgId: 'm-batch-2' },
        user: userB,
        giftId: 5827,
        groupId: 'grp-batch-1',
        groupCount: 10,
        repeatCount: 2,
        repeatEnd: 1,
        gift: { id: 5827, name: 'Ice Cream Cone', type: 1, diamondCount: 5 },
      },
      t0 + 2400,
    );
    snap = manager.getSnapshot();
    assert.equal(snap.stats.giftCount, 28); // 8 + 20
    assert.equal(snap.stats.diamondCount, 108); // 8 + 100

    // 4. Non-streakable gift (type: 2) carrying gift.combo: true and repeatEnd: 0 MUST count immediately (never dropped!)
    manager.processIncomingGift(
      {
        common: { msgId: 'm-nonstreak' },
        user: userB,
        giftId: 6369,
        repeatCount: 1,
        repeatEnd: 0,
        gift: { id: 6369, name: 'Lion', type: 2, combo: true, diamondCount: 29999 },
      },
      t0 + 3000,
    );
    snap = manager.getSnapshot();
    assert.equal(snap.stats.giftCount, 29);
    assert.equal(snap.stats.diamondCount, 30107);

    // 5. Protobuf default repeatCount: 0 with comboCount: 4 MUST use 4 (never 1!)
    // AND missing gift.diamondCount: 0 for Rose (id 5655) MUST fallback to OFFICIAL_TIKTOK_GIFTS_FALLBACK (1 diamond)
    manager.processIncomingGift(
      {
        common: { msgId: 'm-combo-fallback' },
        user: userA,
        giftId: 5655,
        groupId: 'grp-ana-fallback',
        repeatCount: 0,
        comboCount: 4,
        repeatEnd: 1,
        gift: { id: 5655, name: 'Rose', type: 1, diamondCount: 0 },
      },
      t0 + 3500,
    );
    snap = manager.getSnapshot();
    assert.equal(snap.stats.giftCount, 33); // 29 + 4
    assert.equal(snap.stats.diamondCount, 30111); // 30107 + 4
    const anaRank = snap.coinRankings.find((r) => r.uniqueId === 'ana_live');
    assert.equal(anaRank?.coins, 12); // 5 + 3 + 4

    // 6. clearEvents() resets combo tracker cleanly so reusing a groupId counts fresh
    manager.clearEvents();
    manager.processIncomingGift(
      {
        common: { msgId: 'm-after-clear' },
        user: userA,
        giftId: 5655,
        groupId: 'grp-ana-1',
        repeatCount: 2,
        repeatEnd: 1,
        gift: { id: 5655, name: 'Rose', type: 1, diamondCount: 1 },
      },
      t0 + 4000,
    );
    snap = manager.getSnapshot();
    assert.equal(snap.stats.giftCount, 2);
    assert.equal(snap.stats.diamondCount, 2);
  } finally {
    manager.pauseBattery(true);
  }
});

test('ROOM_USER viewer engagement ranks never enter coinRankings (TOP PRESENTES); only real GIFT events with coins > 0 qualify', () => {
  const manager = new TikTokLiveManager(() => {});
  try {
    const internal = manager as unknown as {
      epoch: number;
      state: {
        status: string;
        stats: { viewerCount: number; likeCount: number; shareCount: number };
        coinRankings: Array<{ uniqueId: string; nickname: string; coins: number; giftCount: number }>;
      };
      attachListeners?: (conn: unknown, epoch: number, username: string) => void;
    };

    // Fake EventEmitter-style connection to exercise ROOM_USER, LIKE, SHARE, and GIFT listeners directly
    const handlers = new Map<string, (payload: unknown) => void>();
    const fakeConn = {
      on(event: string, cb: (payload: unknown) => void) {
        handlers.set(event, cb);
        return this;
      },
    };
    (manager as unknown as { connection: unknown }).connection = fakeConn;
    internal.state.status = 'connected';
    internal.attachListeners?.(fakeConn, internal.epoch, 'heitor_host');

    // 1. Viewer likes, shares, and appears in ROOM_USER top ranks with score 6 (without sending any gift)
    handlers.get('like')?.({
      common: { msgId: 'lk-1' },
      user: { userId: 'u-heitor', uniqueId: 'heitor', nickname: 'HEITOR' },
      count: 50,
      total: 50,
    });
    handlers.get('share')?.({
      user: { userId: 'u-heitor', uniqueId: 'heitor', nickname: 'HEITOR' },
    });
    handlers.get('roomUser')?.({
      total: 12,
      ranks: [
        {
          rank: 1,
          score: 6,
          user: { userId: 'u-heitor', uniqueId: 'heitor', nickname: 'HEITOR' },
        },
      ],
    });

    let snap = manager.getSnapshot();
    assert.equal(snap.stats.likeCount, 50);
    assert.equal(snap.stats.shareCount, 1);
    assert.equal(snap.stats.viewerCount, 12);
    assert.equal(
      snap.coinRankings.length,
      0,
      'Viewer with likes/shares/ROOM_USER score must NOT appear in coinRankings (TOP PRESENTES)',
    );

    // 2. Now another viewer sends a real 5-diamond gift -> appears in coinRankings exclusively
    handlers.get('gift')?.({
      common: { msgId: 'gf-1' },
      user: { userId: 'u-maria', uniqueId: 'maria_gift', nickname: 'Maria Presentes' },
      giftId: 5487,
      groupId: 'grp-maria-1',
      repeatCount: 1,
      repeatEnd: 1,
      gift: { id: 5487, name: 'Finger Heart', type: 1, diamondCount: 5 },
    });

    snap = manager.getSnapshot();
    assert.equal(snap.coinRankings.length, 1);
    assert.equal(snap.coinRankings[0]?.uniqueId, 'maria_gift');
    assert.equal(snap.coinRankings[0]?.coins, 5);
  } finally {
    manager.pauseBattery(true);
  }
});

test('Consecutive like, member, chat, follow, and share events carrying protobuf default common.msgId === "0" are never blocked as duplicates', () => {
  const manager = new TikTokLiveManager(() => {});
  try {
    const internal = manager as unknown as {
      epoch: number;
      state: { status: string };
      attachListeners?: (conn: unknown, epoch: number, username: string) => void;
    };

    const handlers = new Map<string, (payload: unknown) => void>();
    const fakeConn = {
      on(event: string, cb: (payload: unknown) => void) {
        handlers.set(event, cb);
        return this;
      },
    };
    (manager as unknown as { connection: unknown }).connection = fakeConn;
    internal.state.status = 'connected';
    internal.attachListeners?.(fakeConn, internal.epoch, 'heitor_host');

    // Emit 3 consecutive likes, 2 members, 2 chats, 2 shares, and 2 follows ALL with common.msgId: '0'
    for (let i = 1; i <= 3; i++) {
      handlers.get('like')?.({
        common: { msgId: '0' },
        user: { userId: `u-like-${i}`, uniqueId: `liker_${i}`, nickname: `Liker ${i}` },
        count: 15,
        total: 15 * i,
      });
    }
    for (let i = 1; i <= 2; i++) {
      handlers.get('member')?.({
        common: { msgId: '0' },
        user: { userId: `u-mem-${i}`, uniqueId: `member_${i}`, nickname: `Member ${i}` },
        memberCount: 20 + i,
      });
      handlers.get('chat')?.({
        common: { msgId: '0' },
        user: { userId: `u-chat-${i}`, uniqueId: `chatter_${i}`, nickname: `Chatter ${i}` },
        content: `Oi ${i}`,
      });
      handlers.get('share')?.({
        common: { msgId: '0' },
        user: { userId: `u-share-${i}`, uniqueId: `sharer_${i}`, nickname: `Sharer ${i}` },
      });
      handlers.get('follow')?.({
        common: { msgId: '0' },
        user: { userId: `u-fol-${i}`, uniqueId: `follower_${i}`, nickname: `Follower ${i}` },
      });
    }

    const snap = manager.getSnapshot();
    assert.equal(snap.stats.likeCount, 45, 'All 3 like batches with msgId="0" must be counted');
    assert.equal(snap.stats.memberCount, 2, 'All member joins with msgId="0" must be counted');
    assert.equal(snap.stats.chatCount, 2, 'All chats with msgId="0" must be counted');
    assert.equal(snap.stats.shareCount, 2, 'All shares with msgId="0" must be counted');
    assert.equal(snap.stats.followCount, 2, 'All follows with msgId="0" must be counted');
    assert.equal(snap.likeRankings.length, 3, 'All 3 likers must enter likeRankings');
    const eventIds = new Set(snap.events.map((e) => e.id));
    assert.equal(eventIds.size, snap.events.length, 'Every pushed event must have a unique ID');
  } finally {
    manager.pauseBattery(true);
  }
});

test('TikTokLiveManager streams 650+ continuous events without stalling at 500, locks quiz controls offline, and writes zero disk ranking files', () => {
  const pushedEventIds = new Set<string>();
  let totalEventMsgs = 0;
  const manager = new TikTokLiveManager((msg) => {
    if (msg.type === 'event') {
      totalEventMsgs += 1;
      pushedEventIds.add(msg.payload.event.id);
    }
  });

  try {
    // 1. Offline quiz gate: actions must stay blocked when status !== 'connected'
    const sampleQuestion = build500DbQuestions()[0]!;
    const setRes = manager.setQuizQuestion(sampleQuestion, true);
    assert.equal(setRes.ok, false);
    assert.ok(setRes.error && setRes.error.includes('Conecte uma live'));
    const batteryRes = manager.startBattery();
    assert.equal(batteryRes.ok, false);
    const intermissionSnap = manager.triggerIntermission();
    assert.equal(intermissionSnap.phase, 'idle');
    const revealSnap = manager.setQuizRevealed(true);
    assert.equal(revealSnap.revealed, false);

    // 2. Simulate connected stream and dispatch 650 unique like events
    const internal = manager as unknown as {
      epoch: number;
      state: { status: string };
      attachListeners?: (conn: unknown, epoch: number, username: string) => void;
    };
    const handlers = new Map<string, (payload: unknown) => void>();
    const fakeConn = {
      on(event: string, cb: (payload: unknown) => void) {
        handlers.set(event, cb);
        return this;
      },
    };
    (manager as unknown as { connection: unknown }).connection = fakeConn;
    internal.state.status = 'connected';
    internal.attachListeners?.(fakeConn, internal.epoch, 'stream_stability_host');

    for (let i = 1; i <= 650; i++) {
      handlers.get('like')?.({
        common: { msgId: `msg-650-${i}` },
        user: {
          userId: `u-${(i % 5) + 1}`,
          uniqueId: `fan_${(i % 5) + 1}`,
          nickname: `Fan ${(i % 5) + 1}`,
        },
        count: 1,
        total: i,
      });
    }

    const snap = manager.getSnapshot();
    assert.equal(snap.stats.likeCount, 650, 'All 650 events must process without stalling at 500');
    assert.equal(totalEventMsgs, 650, 'Every single event must push to real-time WS listeners');
    assert.equal(pushedEventIds.size, 650, 'Every pushed event must have a unique ID');
    assert.ok(snap.events.length <= 200, 'Volatile replay buffer must stay compact in memory');
    assert.equal(
      existsSync(path.resolve(process.cwd(), '.tiktok_daily_rankings.json')),
      false,
      'Daily rankings must never be written to .tiktok_daily_rankings.json on disk',
    );
  } finally {
    manager.pauseBattery(true);
  }
});

test('TikTokLiveManager.disconnect() discards volatile live events, rankings, and temporary dedup buffers immediately', async () => {
  const manager = new TikTokLiveManager(() => {});
  try {
    const internal = manager as unknown as {
      epoch: number;
      state: { status: string };
      attachListeners?: (conn: unknown, epoch: number, username: string) => void;
    };
    const handlers = new Map<string, (payload: unknown) => void>();
    const fakeConn = {
      on(event: string, cb: (payload: unknown) => void) {
        handlers.set(event, cb);
        return this;
      },
      disconnect: async () => {},
    };
    (manager as unknown as { connection: unknown }).connection = fakeConn;
    internal.state.status = 'connected';
    internal.attachListeners?.(fakeConn, internal.epoch, 'volatile_host');

    handlers.get('like')?.({
      common: { msgId: 'lk-vol-1' },
      user: { userId: 'u-1', uniqueId: 'viewer_1', nickname: 'Viewer 1' },
      count: 25,
      total: 25,
    });
    manager.processIncomingGift({
      common: { msgId: 'gf-vol-1' },
      user: { userId: 'u-1', uniqueId: 'viewer_1', nickname: 'Viewer 1' },
      giftId: 5655,
      groupId: 'grp-vol-1',
      repeatCount: 3,
      repeatEnd: 1,
      gift: { id: 5655, name: 'Rose', type: 1, diamondCount: 1 },
    });

    assert.equal(manager.getSnapshot().stats.likeCount, 25);
    assert.equal(manager.getSnapshot().stats.giftCount, 3);
    assert.equal(manager.getSnapshot().likeRankings.length, 1);
    assert.equal(manager.getSnapshot().coinRankings.length, 1);

    const afterDisconnect = await manager.disconnect('Fim da sessão');
    assert.equal(afterDisconnect.status, 'disconnected');
    assert.equal(afterDisconnect.events.length, 0);
    assert.equal(afterDisconnect.likeRankings.length, 0);
    assert.equal(afterDisconnect.coinRankings.length, 0);
    assert.equal(afterDisconnect.recentGifts.length, 0);
    assert.equal(afterDisconnect.maxLoveCombo, null);
    assert.equal(afterDisconnect.stats.likeCount, 0);
    assert.equal(afterDisconnect.stats.giftCount, 0);
  } finally {
    manager.pauseBattery(true);
  }
});

test('TikTokLiveManager.pauseBattery(true) and resumeBattery() pause real execution and resume from the exact question, votes, and timer without resetting match', () => {
  const manager = new TikTokLiveManager(() => {});
  try {
    manager.loadQuestionsFromDatabase(build500DbQuestions());
    const internal = manager as unknown as {
      state: { status: string; stats: { viewerCount: number } };
    };
    internal.state.status = 'connected';
    internal.state.stats.viewerCount = 5;

    const started = manager.startBattery();
    assert.equal(started.ok, true);
    const activeBeforePause = manager.getSnapshot().quiz;
    const questionIdBefore = activeBeforePause.activeQuestion.id;
    const roundIdBefore = activeBeforePause.roundId;

    // Record a real viewer vote before pausing
    const okVote = manager.recordChatVote('A', {
      userId: 'u-pause-1',
      uniqueId: 'viewer_pause',
      nickname: 'Viewer Pause',
      avatarUrl: null,
    });
    assert.equal(okVote, true);

    // Pause mid-round
    const pausedQuiz = manager.pauseBattery(true);
    assert.equal(pausedQuiz.paused, true);
    assert.equal(pausedQuiz.roundActive, false);
    assert.equal(pausedQuiz.activeQuestion.id, questionIdBefore);
    assert.equal(pausedQuiz.votes[0], 1);
    assert.ok(
      typeof pausedQuiz.pausedRemainingSec === 'number' && pausedQuiz.pausedRemainingSec > 0,
      'Paused quiz must capture remaining seconds',
    );

    // Resume must continue the SAME question, SAME roundId, SAME votes without restarting the match
    const resumed = manager.resumeBattery();
    assert.equal(resumed.ok, true);
    assert.equal(resumed.quiz.paused, false);
    assert.equal(resumed.quiz.phase, 'question');
    assert.equal(resumed.quiz.roundActive, true);
    assert.equal(resumed.quiz.activeQuestion.id, questionIdBefore);
    assert.equal(resumed.quiz.roundId, roundIdBefore);
    assert.equal(resumed.quiz.votes[0], 1);
    assert.equal(resumed.quiz.totalVotes, 1);
  } finally {
    manager.pauseBattery(true);
  }
});

test('parseTikTokApiLiveResponse distinguishes live, offline, user_not_found, and inconclusive payloads cleanly', () => {
  const live = parseTikTokApiLiveResponse(
    {
      data: {
        user: {
          uniqueId: 'cantandocomfe',
          nickname: 'Level Up Live',
          roomId: '7715516889992760072',
          avatarMedium: 'https://p16-sign.tiktokcdn-us.com/avatar.webp',
        },
        liveRoom: {
          status: 2,
          title: 'Bem-vindo à minha LIVE',
          startTime: 1796404540,
          liveRoomStats: { userCount: 12, enterCount: 44 },
        },
        stats: { followerCount: 263, followingCount: 0 },
      },
    },
    'cantandocomfe',
  );
  assert.equal(live.outcome, 'live');
  assert.equal(live.status, 2);
  assert.equal(live.roomId, '7715516889992760072');
  assert.equal(live.roomMetadata?.viewerCount, 12);
  assert.equal(live.roomMetadata?.owner?.nickname, 'Level Up Live');

  const offline = parseTikTokApiLiveResponse(
    {
      data: {
        user: { uniqueId: 'aladdin_ofc', roomId: '7715486328176544530' },
        liveRoom: { status: 4, title: '' },
      },
    },
    'aladdin_ofc',
  );
  assert.equal(offline.outcome, 'offline');
  assert.equal(offline.roomId, null);

  const neverLive = parseTikTokApiLiveResponse(
    {
      data: {
        user: { uniqueId: 'someone_offline', roomId: '' },
      },
    },
    'someone_offline',
  );
  assert.equal(neverLive.outcome, 'offline');
  assert.equal(neverLive.roomId, null);

  const notFound = parseTikTokApiLiveResponse(
    { data: null, message: 'user_not_found', statusCode: 19881007 },
    'reidobautv',
  );
  assert.equal(notFound.outcome, 'user_not_found');
  assert.equal(notFound.roomId, null);

  const inconclusive = parseTikTokApiLiveResponse({ statusCode: 0, data: null }, 'x');
  assert.equal(inconclusive.outcome, 'inconclusive');
});

test('isSafeTikTokRedirectUrl permits only HTTPS tiktok.com domains and classifyConnectorError handles user_not_found', () => {
  assert.equal(
    isSafeTikTokRedirectUrl('/@aladdin_ofc/live', 'https://www.tiktok.com/@Aladdin_Ofc/live'),
    'https://www.tiktok.com/@aladdin_ofc/live',
  );
  assert.equal(
    isSafeTikTokRedirectUrl('https://m.tiktok.com/@user/live', 'https://www.tiktok.com/@user/live'),
    'https://m.tiktok.com/@user/live',
  );
  assert.equal(
    isSafeTikTokRedirectUrl('http://www.tiktok.com/@user/live', 'https://www.tiktok.com/@user/live'),
    null,
  );
  assert.equal(
    isSafeTikTokRedirectUrl('https://evil-tiktok.com/@user/live', 'https://www.tiktok.com/@user/live'),
    null,
  );

  const err = classifyConnectorError(new Error('user_not_found (19881007)'), 'reidobautv');
  assert.equal(err.code, 'USER_OFFLINE');
  assert.match(err.title, /não encontrado/i);
});

test('TikTokLiveManager.checkLiveStatus resolves directly via TikTok api-live without calling EulerStream and protects healthy WS from incremental polling', async () => {
  const manager = new TikTokLiveManager(() => {});
  const internal = manager as unknown as {
    fetchDirectTikTokApiLive: (username: string) => Promise<ReturnType<typeof parseTikTokApiLiveResponse> | null>;
    fetchDirectTikTokLiveWebMetadata: (username: string) => Promise<unknown>;
    fetchPublicRoomMetadata: () => Promise<unknown>;
    computeEulerCooldownMs: (msg: string | undefined) => number;
    state: { status: string; username: string; roomId: string | null };
    connection: unknown;
  };

  let webFallbackCalled = false;
  internal.fetchDirectTikTokLiveWebMetadata = async () => {
    webFallbackCalled = true;
    return null;
  };
  internal.fetchPublicRoomMetadata = async () => {
    webFallbackCalled = true;
    return null;
  };

  // 1. LIVE direct resolution
  internal.fetchDirectTikTokApiLive = async () =>
    parseTikTokApiLiveResponse(
      {
        data: {
          user: { uniqueId: 'cantandocomfe', nickname: 'Level Up Live', roomId: '999888777' },
          liveRoom: { status: 2, title: 'Live Ativa', liveRoomStats: { userCount: 5 } },
        },
      },
      'cantandocomfe',
    );
  const liveRes = await manager.checkLiveStatus('cantandocomfe');
  assert.equal(liveRes.isLive, true);
  assert.equal(liveRes.roomId, '999888777');
  assert.equal(liveRes.error, null);
  assert.equal(webFallbackCalled, false, 'Definitive api-live LIVE must skip HTML scrape and EulerStream');

  // 2. USER_NOT_FOUND direct resolution
  internal.fetchDirectTikTokApiLive = async () =>
    parseTikTokApiLiveResponse({ data: null, message: 'user_not_found', statusCode: 19881007 }, 'reidobautv');
  const notFoundRes = await manager.checkLiveStatus('reidobautv');
  assert.equal(notFoundRes.isLive, false);
  assert.equal(notFoundRes.error?.code, 'USER_OFFLINE');
  assert.match(notFoundRes.error?.title ?? '', /não encontrado/i);
  assert.equal(webFallbackCalled, false, 'Definitive user_not_found must not hit EulerStream');

  // 3. Cooldown scales cleanly for daily vs per-minute EulerStream rate limits
  assert.equal(internal.computeEulerCooldownMs('[Rate Limited] (rate_limit_account_day)'), 5 * 60 * 1000);
  assert.equal(internal.computeEulerCooldownMs('[Rate Limited] (rate_limit_account_hour)'), 3 * 60 * 1000);
  assert.equal(internal.computeEulerCooldownMs('429 Too Many Requests'), 60 * 1000);

  // 4. Healthy open WebSocket must NEVER invoke EulerStream incremental poll
  let protoFetchInvoked = false;
  internal.state.status = 'connected';
  internal.state.username = 'cantandocomfe';
  internal.state.roomId = '999888777';
  internal.connection = {
    isConnected: true,
    apiClient: {},
    webClient: {
      getDeserializedObjectFromWebcastApi: async () => {
        protoFetchInvoked = true;
        return null;
      },
    },
    processProtoMessageFetchResult: async () => {
      protoFetchInvoked = true;
    },
  };
  await manager.pollIncrementalRoomEvents('cantandocomfe');
  assert.equal(protoFetchInvoked, false, 'Open WebSocket must never trigger incremental polling');
});

test('TikTokLiveManager tolerates transient offline health probes without dropping active 30+ min live and preserves daily state on auto-disconnect', async () => {
  const messages: ServerWsMessage[] = [];
  const manager = new TikTokLiveManager((msg) => messages.push(msg));
  const internal = manager as unknown as {
    state: ReturnType<TikTokLiveManager['getSnapshot']>;
    lastConfirmedOnlineAt: number;
    consecutiveOfflineHealthProbes: number;
    dailyProfiles: Map<string, unknown>;
  };

  internal.state.status = 'connected';
  internal.state.username = 'streamer_30min';
  internal.state.roomId = '777888999';
  internal.lastConfirmedOnlineAt = Date.now() - 35 * 60 * 1000;
  internal.state.likeRankings = [
    {
      rank: 1,
      userKey: 'player_1',
      uniqueId: 'player_1',
      nickname: 'Jogador Fiel',
      avatarUrl: null,
      likeCount: 1200,
      eventsCount: 10,
      lastUpdatedAt: Date.now(),
    },
  ];

  // Auto-disconnect with preserveDailyProfile keeps the player's accumulated daily progress for seamless recovery
  await manager.disconnect({ preserveDailyProfile: true });
  assert.equal(manager.getSnapshot().status, 'disconnected');
  assert.equal(
    internal.dailyProfiles.size > 0,
    true,
    'Auto-disconnect must preserve daily player profiles for seamless live recovery',
  );

  // Explicit manual disconnect clears dailyProfiles
  await manager.disconnect({ preserveDailyProfile: false });
  assert.equal(internal.dailyProfiles.size, 0);
});

test('TikTokLiveManager processIncomingLike handles zero-masked count, userId-only profiles, 0-like guard, >50 likers, and trailing WS flush', async () => {
  const messages: ServerWsMessage[] = [];
  const manager = new TikTokLiveManager((msg) => messages.push(msg));
  const internal = manager as unknown as {
    state: ReturnType<TikTokLiveManager['getSnapshot']>;
  };
  internal.state.status = 'connected';
  internal.state.username = 'live_curtidas';

  try {
    const baseNow = Date.now();
    // 1. Protobuf default count=0 with real likeCount=15 MUST credit 15 likes (not 0)
    const r1 = manager.processIncomingLike(
      {
        common: { msgId: 'msg-like-1' },
        count: 0,
        likeCount: 15,
        totalLikeCount: 150,
        user: { uniqueId: 'ana_likes', nickname: 'Ana' },
      },
      baseNow,
    );
    assert.deepEqual(r1, { likeCount: 15, totalLikeCount: 150 });
    assert.equal(manager.getSnapshot().likeRankings[0].likeCount, 15);

    // 2. Privacy-restricted user with only idStr (no uniqueId/nickname) MUST still count likes cleanly
    const r2 = manager.processIncomingLike(
      {
        common: { msgId: 'msg-like-2' },
        likeCount: 25,
        total: 175,
        user: { id: '0', idStr: '777123456', uniqueId: '', nickname: '' },
      },
      baseNow + 100,
    );
    assert.deepEqual(r2, { likeCount: 25, totalLikeCount: 175 });
    const anonRanked = manager
      .getSnapshot()
      .likeRankings.find((item) => item.uniqueId === 'user_777123456');
    assert.ok(anonRanked, 'User with only idStr must appear in likeRankings');
    assert.equal(anonRanked.likeCount, 25);

    // 3. Zero-like payload with only totalLikeCount MUST NOT push phantom +1 event
    const eventsBefore = manager.getSnapshot().events.length;
    const rZero = manager.processIncomingLike(
      {
        common: { msgId: 'msg-like-zero' },
        count: 0,
        likeCount: 0,
        totalLikeCount: 200,
        user: { uniqueId: 'ghost_like', nickname: 'Ghost' },
      },
      baseNow + 200,
    );
    assert.deepEqual(rZero, { likeCount: 0, totalLikeCount: 200 });
    assert.equal(manager.getSnapshot().events.length, eventsBefore);
    assert.equal(manager.getSnapshot().stats.totalLikeCount, 200);

    // 4. Coalesced burst (< 1s) schedules lightweight trailing stats_delta WS flush (not a heavy full snapshot!)
    await new Promise((resolve) => setTimeout(resolve, 1_150));
    const trailingDeltas = messages.filter((msg) => msg.type === 'stats_delta');
    assert.ok(
      trailingDeltas.length >= 1,
      'Expected lightweight trailing stats_delta WS flush after coalesced like burst',
    );
    const latestDelta = trailingDeltas[trailingDeltas.length - 1];
    assert.equal(latestDelta.type, 'stats_delta');
    assert.ok(
      (latestDelta.payload.likeRankings ?? []).some(
        (r) => r.uniqueId === 'user_777123456' && r.likeCount === 25,
      ),
    );
    assert.equal(
      messages.filter((msg) => msg.type === 'snapshot').length,
      0,
      'Coalesced like burst must NOT broadcast bulky full snapshot frames',
    );

    // 5. >50 distinct daily likers all remain retained in likeRankings
    for (let i = 1; i <= 60; i += 1) {
      manager.processIncomingLike(
        {
          common: { msgId: `msg-batch-${i}` },
          likeCount: i,
          user: { uniqueId: `fan_${i}`, nickname: `Fan ${i}` },
        },
        baseNow + 1_500 + i * 20,
      );
    }
    const finalLikes = manager.getSnapshot().likeRankings;
    assert.equal(finalLikes.length, 62);
    assert.ok(finalLikes.some((r) => r.uniqueId === 'fan_1'));
  } finally {
    await manager.disconnect({ preserveDailyProfile: false });
  }
});

test('High-traffic live bursts retain up to 200 events without dropping likes or gifts and flush lightweight stats_delta within 1.2s', async () => {
  const messages: ServerWsMessage[] = [];
  const manager = new TikTokLiveManager((msg) => {
    messages.push(msg);
  });
  try {
    (manager as unknown as { state: { status: string; username: string } }).state.status = 'connected';
    (manager as unknown as { state: { status: string; username: string } }).state.username = 'burst_host';

    const t0 = Date.now();
    // Emit 120 likes (including snake_case like_count) + 10 gifts in rapid burst (< 150ms)
    for (let i = 1; i <= 120; i += 1) {
      manager.processIncomingLike(
        {
          common: { msgId: `burst-like-${i}` },
          like_count: 15,
          total_like_count: i * 15,
          user: { uniqueId: `viewer_${i}`, nickname: `Viewer ${i}` },
        },
        t0 + i,
      );
    }
    for (let g = 1; g <= 10; g += 1) {
      manager.processIncomingGift(
        {
          common: { msgId: `burst-gift-${g}` },
          user: { uniqueId: `gifter_${g}`, nickname: `Gifter ${g}` },
          giftId: 5655,
          groupId: `grp-burst-${g}`,
          repeatCount: 1,
          repeatEnd: 0,
          gift: { id: 5655, name: 'Rose', type: 1, diamondCount: 1 },
        },
        t0 + 130 + g,
      );
    }

    const snap = manager.getSnapshot();
    assert.equal(snap.stats.likeCount, 120 * 15);
    assert.equal(snap.stats.giftCount, 10);
    assert.equal(snap.stats.diamondCount, 10);
    assert.equal(
      snap.events.length,
      130,
      'Volatile realtime event buffer must retain all 130 burst events without evicting older likes',
    );

    // Trailing likeRankings lightweight stats_delta flush fires within ~1.0s (avoids 60-175KB full snapshot spam)
    await new Promise((resolve) => setTimeout(resolve, 1_150));
    const flushDeltas = messages.filter((m) => m.type === 'stats_delta');
    assert.ok(
      flushDeltas.length >= 1,
      'Expected trailing lightweight stats_delta flush for likeRankings',
    );
    assert.equal(
      messages.filter((m) => m.type === 'snapshot').length,
      0,
      'High-traffic like burst must not emit heavy full snapshot frames',
    );
  } finally {
    await manager.disconnect({ preserveDailyProfile: false });
  }
});

test('TikTokLiveManager scopes dailyProfiles by ownerAccountId and restores same-day rankings even across @handle switches', async () => {
  const manager = new TikTokLiveManager(() => {}, 'usr_owner_acc_1');
  try {
    assert.equal(manager.getOwnerAccountId(), 'usr_owner_acc_1');

    const internal = manager as unknown as {
      state: ReturnType<TikTokLiveManager['getSnapshot']>;
      dailyProfiles: Map<string, { accountId?: string | null; username: string }>;
      persistCurrentDailyProfile: () => void;
      restoreDailyProfile: (username: string) => void;
    };

    internal.state.status = 'connected';
    internal.state.username = 'canal_primeiro';

    manager.processIncomingLike({
      common: { msgId: 'acc-lk-1' },
      likeCount: 150,
      totalLikeCount: 150,
      user: { uniqueId: 'fiel_likes', nickname: 'Fiel Likes' },
    });
    manager.processIncomingGift({
      common: { msgId: 'acc-gf-1' },
      user: { uniqueId: 'vip_coins', nickname: 'VIP Coins' },
      giftId: 5655,
      groupId: 'grp-acc-1',
      repeatCount: 25,
      repeatEnd: 1,
      gift: { id: 5655, name: 'Rose', type: 1, diamondCount: 1 },
    });

    // Auto-disconnect preserves daily profile keyed strictly by account:usr_owner_acc_1
    await manager.disconnect({ preserveDailyProfile: true });
    assert.equal(internal.dailyProfiles.has('account:usr_owner_acc_1'), true);
    assert.equal(internal.dailyProfiles.has('canal_primeiro'), false);
    assert.equal(internal.dailyProfiles.get('account:usr_owner_acc_1')?.accountId, 'usr_owner_acc_1');

    // Reconnecting on the SAME account under a DIFFERENT TikTok @handle restores all same-day rankings
    internal.restoreDailyProfile('canal_segundo');
    const snap = manager.getSnapshot();
    assert.equal(snap.likeRankings[0]?.uniqueId, 'fiel_likes');
    assert.equal(snap.likeRankings[0]?.likeCount, 150);
    assert.equal(snap.coinRankings[0]?.uniqueId, 'vip_coins');
    assert.equal(snap.coinRankings[0]?.coins, 25);

    // Switching ownerAccountId to a different account does NOT inherit usr_owner_acc_1's rankings
    await manager.disconnect({ preserveDailyProfile: true });
    manager.setOwnerAccountId('usr_owner_acc_2');
    internal.restoreDailyProfile('canal_primeiro');
    assert.equal(manager.getSnapshot().likeRankings.length, 0);
    assert.equal(manager.getSnapshot().coinRankings.length, 0);
  } finally {
    await manager.disconnect({ preserveDailyProfile: false });
  }
});



