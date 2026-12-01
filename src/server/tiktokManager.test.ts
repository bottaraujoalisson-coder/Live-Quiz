import test from 'node:test';
import assert from 'node:assert/strict';
import { TikTokLiveManager } from './tiktokManager.ts';
import { QUIZ_BANK_500 } from '../data/quizQuestions500.ts';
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
    const t0 = 1_760_000_000_000;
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



