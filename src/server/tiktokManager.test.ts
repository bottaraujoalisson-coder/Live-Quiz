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
});

