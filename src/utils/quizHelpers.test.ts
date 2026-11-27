import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_GAME_TITLE,
  DEFAULT_GIFT_MATCHERS,
  DEFAULT_GIFT_ORDER,
  DEFAULT_QUIZ_QUESTIONS,
  LIVE_FOOTER_TOAST_MS,
  LIVE_TICKER_FOLLOW_MS,
  LIVE_TICKER_GIFT_MS,
  LIVE_TICKER_MEMBER_MS,
  QUIZ_BATTERY_SIZE,
  QUIZ_INTERMISSION_SEC,
  QUIZ_ROUND_DURATION_SEC,
  buildQuestionSpeechText,
  buildRankingShoutoutSpeech,
  buildVillainReaction,
  checkQuizStartEligibility,
  computeOptionPercentages,
  computeRevealHoldDurationMs,
  computeServerClockOffsetMs,
  computeTugOfWarShares,
  createInitialQuizState,
  evaluateAutoQuizTransition,
  evaluateBatteryOutcome,
  evaluateQuizRoundOutcome,
  matchGiftToOptionIndex,
  parseChatVoteLetter,
  pickNextBatteryQuestion,
  pickRandomGiftOrder,
  resolveGiftMatchersForOrder,
  sanitizeQuizQuestionPayload,
  shuffleQuestionOptions,
  updateQuizScorerRankings,
  validateQuizQuestionInput,
} from './quizHelpers';
import { QUIZ_BANK_500, QUIZ_BANK_CATEGORIES } from '../data/quizQuestions500';
import type { CoinRankingEntry, LikeRankingEntry, QuizScorerEntry } from '../types/tiktok';

test('QUIZ_BANK_500 has exactly 500 unique valid questions evenly distributed across 10 categories', () => {
  assert.equal(QUIZ_BANK_500.length, 500);
  assert.equal(QUIZ_BANK_CATEGORIES.length, 10);

  const countsByCategory = new Map<string, number>();
  const seenQuestions = new Set<string>();

  for (const item of QUIZ_BANK_500) {
    assert.ok(
      (QUIZ_BANK_CATEGORIES as readonly string[]).includes(item.category),
      `Unexpected category: ${item.category}`,
    );
    countsByCategory.set(item.category, (countsByCategory.get(item.category) ?? 0) + 1);

    const normalizedQ = item.question
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
    assert.ok(!seenQuestions.has(normalizedQ), `Duplicate question found: ${item.question}`);
    seenQuestions.add(normalizedQ);

    assert.ok(item.question.length >= 10 && item.question.length <= 140);
    assert.equal(item.options.length, 3);
    const trimmedOpts = item.options.map((opt) => opt.trim());
    assert.ok(trimmedOpts.every((opt) => opt.length > 0 && opt.length <= 80));
    assert.equal(new Set(trimmedOpts.map((o) => o.toLowerCase())).size, 3);
    assert.ok(item.correctOption === 0 || item.correctOption === 1 || item.correctOption === 2);
  }

  for (const cat of QUIZ_BANK_CATEGORIES) {
    assert.equal(countsByCategory.get(cat), 50, `Expected 50 questions in ${cat}`);
  }
});

test('matchGiftToOptionIndex distinguishes White Rose from Rose and matches Heart Me by name or ID', () => {
  assert.equal(matchGiftToOptionIndex('Rose', 5655, DEFAULT_GIFT_MATCHERS), 0);
  assert.equal(matchGiftToOptionIndex('Rosa', 0, DEFAULT_GIFT_MATCHERS), 0);
  assert.equal(matchGiftToOptionIndex('White Rose', 8913, DEFAULT_GIFT_MATCHERS), 1);
  assert.equal(matchGiftToOptionIndex('Rosa Branca', 0, DEFAULT_GIFT_MATCHERS), 1);
  assert.equal(matchGiftToOptionIndex('Heart Me', 7934, DEFAULT_GIFT_MATCHERS), 2);
  assert.equal(matchGiftToOptionIndex('Coração', 0, DEFAULT_GIFT_MATCHERS), 2);
  assert.equal(matchGiftToOptionIndex('Lion', 99999, DEFAULT_GIFT_MATCHERS), null);
});

test('matchGiftToOptionIndex respects custom streamer gift matchers', () => {
  const custom: [string, string, string] = ['gg, 100', 'finger heart, 200', 'tiktok, 300'];
  assert.equal(matchGiftToOptionIndex('GG', 100, custom), 0);
  assert.equal(matchGiftToOptionIndex('Finger Heart', 0, custom), 1);
  assert.equal(matchGiftToOptionIndex('Outro', 300, custom), 2);
});

test('pickRandomGiftOrder always alternates top gift and returns a valid permutation of [0, 1, 2]', () => {
  let prev = DEFAULT_GIFT_ORDER;
  for (let i = 0; i < 30; i++) {
    const rngVal = (i * 0.173) % 1;
    const next = pickRandomGiftOrder(prev, () => rngVal);
    assert.deepEqual([...next].sort(), [0, 1, 2]);
    assert.notEqual(next[0], prev[0], 'Top gift must rotate every round');
    prev = next;
  }
});

test('resolveGiftMatchersForOrder aligns gift vote matching with rotated giftOrder', () => {
  // Heart Me on top (slot 0), Rosa in middle (slot 1), Rosa Branca on bottom (slot 2)
  const rotatedMatchers = resolveGiftMatchersForOrder(DEFAULT_GIFT_MATCHERS, [2, 0, 1]);
  assert.equal(matchGiftToOptionIndex('Heart Me', 7934, rotatedMatchers), 0);
  assert.equal(matchGiftToOptionIndex('Rose', 5655, rotatedMatchers), 1);
  assert.equal(matchGiftToOptionIndex('White Rose', 8913, rotatedMatchers), 2);
});

test('shuffleQuestionOptions preserves all 3 options and tracks exact correctOption answer without mutating input', () => {
  const original = {
    ...DEFAULT_QUIZ_QUESTIONS[1],
    options: [...DEFAULT_QUIZ_QUESTIONS[1].options] as [string, string, string],
  };
  const expectedAnswer = original.options[original.correctOption];

  const seeds = [0, 0.15, 0.34, 0.51, 0.78, 0.99];
  const seenCorrectIndices = new Set<number>();

  for (const seed of seeds) {
    let step = 0;
    const shuffled = shuffleQuestionOptions(original, () => {
      step += 1;
      return (seed + step * 0.29) % 1;
    });
    assert.deepEqual([...shuffled.options].sort(), [...original.options].sort());
    assert.equal(shuffled.options[shuffled.correctOption], expectedAnswer);
    seenCorrectIndices.add(shuffled.correctOption);
  }

  // Original object must remain untouched
  assert.equal(original.options[original.correctOption], expectedAnswer);
  assert.equal(original.correctOption, 1);
  assert.ok(seenCorrectIndices.size >= 2, 'Expected shuffled correctOption to move across positions');
});

test('computeOptionPercentages handles zero totals and calculates rounded shares', () => {
  assert.deepEqual(computeOptionPercentages([0, 0, 0]), [0, 0, 0]);
  assert.deepEqual(computeOptionPercentages([5, 3, 2]), [50, 30, 20]);
  assert.deepEqual(computeOptionPercentages([1, 0, 0]), [100, 0, 0]);
});

test('evaluateQuizRoundOutcome awards Heroes only when correct option strictly wins, otherwise Villain', () => {
  assert.equal(DEFAULT_GAME_TITLE, 'Quiz Heróis × Vilão');
  assert.equal(QUIZ_ROUND_DURATION_SEC, 20);
  assert.equal(QUIZ_BATTERY_SIZE, 10);
  assert.equal(QUIZ_INTERMISSION_SEC, 90);
  assert.equal(LIVE_TICKER_GIFT_MS, 3_000);
  assert.equal(LIVE_TICKER_FOLLOW_MS, 2_000);
  assert.equal(LIVE_TICKER_MEMBER_MS, 2_000);
  // Zero votes -> Villain wins
  assert.deepEqual(evaluateQuizRoundOutcome([0, 0, 0], 1), {
    outcome: 'villain',
    winningOption: null,
  });
  // Correct option strictly leads -> Heroes win
  assert.deepEqual(evaluateQuizRoundOutcome([2, 8, 1], 1), {
    outcome: 'heroes',
    winningOption: 1,
  });
  // Wrong option leads -> Villain wins
  assert.deepEqual(evaluateQuizRoundOutcome([9, 4, 1], 1), {
    outcome: 'villain',
    winningOption: 0,
  });
  // Tie between correct and wrong -> Villain wins
  assert.deepEqual(evaluateQuizRoundOutcome([5, 5, 0], 1), {
    outcome: 'villain',
    winningOption: null,
  });
});

test('parseChatVoteLetter accepts both uppercase and lowercase exact single letter A, B, or C and rejects extra text', () => {
  assert.equal(parseChatVoteLetter('A'), 0);
  assert.equal(parseChatVoteLetter('B'), 1);
  assert.equal(parseChatVoteLetter('C'), 2);
  assert.equal(parseChatVoteLetter('  B  '), 1);

  // Lowercase single letters must also count as valid votes
  assert.equal(parseChatVoteLetter('a'), 0);
  assert.equal(parseChatVoteLetter('b'), 1);
  assert.equal(parseChatVoteLetter('c'), 2);
  assert.equal(parseChatVoteLetter('  a  '), 0);

  // Extra characters, punctuation, words, or other letters must be rejected
  assert.equal(parseChatVoteLetter('A!'), null);
  assert.equal(parseChatVoteLetter('a!'), null);
  assert.equal(parseChatVoteLetter('AA'), null);
  assert.equal(parseChatVoteLetter('ab'), null);
  assert.equal(parseChatVoteLetter('Letra A'), null);
  assert.equal(parseChatVoteLetter('A é a resposta'), null);
  assert.equal(parseChatVoteLetter('D'), null);
  assert.equal(parseChatVoteLetter('d'), null);
  assert.equal(parseChatVoteLetter(''), null);
  assert.equal(parseChatVoteLetter('   '), null);
});

test('evaluateBatteryOutcome determines completed battery winner cleanly', () => {
  assert.equal(evaluateBatteryOutcome(6, 4), 'heroes');
  assert.equal(evaluateBatteryOutcome(3, 7), 'villain');
  assert.equal(evaluateBatteryOutcome(5, 5), 'draw');
  assert.equal(evaluateBatteryOutcome(0, 0), 'draw');
});

test('updateQuizScorerRankings accumulates correct answers per user in descending rank order', () => {
  let board: QuizScorerEntry[] = [];
  board = updateQuizScorerRankings(
    board,
    [
      { userKey: 'ana_br', uniqueId: 'ana_br', nickname: 'Ana Carolina', avatarUrl: null, giftCount: 3 },
      { userKey: 'joao', uniqueId: 'joao', nickname: 'João Pedro', avatarUrl: null, giftCount: 1 },
    ],
    1000,
  );
  assert.equal(board.length, 2);
  assert.equal(board[0].uniqueId, 'ana_br');
  assert.equal(board[0].correctCount, 1);
  assert.equal(board[0].correctGifts, 3);

  board = updateQuizScorerRankings(
    board,
    [{ userKey: 'joao', uniqueId: 'joao', nickname: 'João Pedro', avatarUrl: null, giftCount: 2 }],
    2000,
  );
  assert.equal(board[0].uniqueId, 'joao');
  assert.equal(board[0].rank, 1);
  assert.equal(board[0].correctCount, 2);
  assert.equal(board[1].uniqueId, 'ana_br');
  assert.equal(board[1].rank, 2);
});

test('buildQuestionSpeechText speaks ONLY the question text cleanly without prefix or option list', () => {
  const speech = buildQuestionSpeechText(DEFAULT_QUIZ_QUESTIONS[0], 3, 10);
  assert.equal(speech, DEFAULT_QUIZ_QUESTIONS[0].question);
  assert.ok(!speech.includes('Letra A'));
  assert.ok(!speech.includes('Pergunta 3 de 10'));

  const villainHappy = buildVillainReaction('villain', 'Rússia', 1);
  assert.equal(villainHappy.mood, 'happy');
  assert.ok(villainHappy.text.includes('Rússia'));

  const villainAngry = buildVillainReaction('heroes', 'Rússia', 2);
  assert.equal(villainAngry.mood, 'angry');
  assert.ok(villainAngry.text.includes('Rússia'));
});

test('buildRankingShoutoutSpeech names top leaders across all 3 rankings, asks to follow, and thanks live metrics over 1m30s', () => {
  const scorers: QuizScorerEntry[] = [
    { rank: 1, userKey: 'ana', uniqueId: 'ana', nickname: 'Ana Silva', avatarUrl: null, correctCount: 5, correctGifts: 8, lastUpdatedAt: 10 },
    { rank: 2, userKey: 'bruno', uniqueId: 'bruno', nickname: 'Bruno Costa', avatarUrl: null, correctCount: 3, correctGifts: 4, lastUpdatedAt: 9 },
  ];
  const coins: CoinRankingEntry[] = [
    { rank: 1, userKey: 'carla', uniqueId: 'carla', nickname: 'Carla Vip', avatarUrl: null, coins: 500, officialCoins: 500, sessionCoins: 500, giftCount: 10, lastUpdatedAt: 10 },
  ];
  const likes: LikeRankingEntry[] = [
    { rank: 1, userKey: 'diego', uniqueId: 'diego', nickname: 'Diego Live', avatarUrl: null, likeCount: 1200, eventsCount: 40, lastUpdatedAt: 10 },
  ];

  const text = buildRankingShoutoutSpeech({
    batteryNumber: 1,
    batterySize: 10,
    heroesScore: 6,
    villainScore: 4,
    heroesBatteriesWon: 1,
    villainBatteriesWon: 0,
    scorerRankings: scorers,
    coinRankings: coins,
    likeRankings: likes,
    newFollowersCount: 14,
    totalLikesCount: 5400,
    viewerCount: 82,
  });

  assert.ok(text.includes('bateria 1 de 10'));
  assert.ok(text.includes('Heróis com 1, contra 0 do Vilão'));
  assert.ok(text.includes('Top 3 Acertadores'));
  assert.ok(text.includes('Top 3 Presenteadores'));
  assert.ok(text.includes('Top 3 Curtidores'));
  assert.ok(text.includes('Ana Silva'));
  assert.ok(text.includes('Bruno Costa'));
  assert.ok(text.includes('Carla Vip'));
  assert.ok(text.includes('Diego Live'));
  assert.ok(text.toLowerCase().includes('sigam'));
  assert.ok(text.includes('14 novos seguidores'));
  assert.ok(text.includes('5400 curtidas'));
  assert.ok(text.includes('82 pessoas acompanhando'));
  assert.ok(text.toLowerCase().includes('um minuto e meio'));
});

test('pickNextBatteryQuestion picks randomly from unused questions without repeating used or current IDs', () => {
  const used = new Set<string>([DEFAULT_QUIZ_QUESTIONS[0].id, DEFAULT_QUIZ_QUESTIONS[1].id]);
  const firstUnused = pickNextBatteryQuestion(
    DEFAULT_QUIZ_QUESTIONS,
    DEFAULT_QUIZ_QUESTIONS[0].id,
    used,
    () => 0,
  );
  assert.equal(firstUnused.id, DEFAULT_QUIZ_QUESTIONS[2].id);

  const lastUnused = pickNextBatteryQuestion(
    DEFAULT_QUIZ_QUESTIONS,
    DEFAULT_QUIZ_QUESTIONS[0].id,
    used,
    () => 0.999,
  );
  assert.equal(lastUnused.id, DEFAULT_QUIZ_QUESTIONS[DEFAULT_QUIZ_QUESTIONS.length - 1].id);
  assert.ok(!used.has(lastUnused.id));
});

test('evaluateAutoQuizTransition automates start, zero-viewer pause, and viewer-entry resume cleanly', () => {
  // Disconnected -> always noop
  assert.equal(
    evaluateAutoQuizTransition({
      status: 'idle',
      viewerCount: 12,
      isRunning: false,
      waitingForViewers: false,
      manualPause: false,
    }),
    'noop',
  );
  // Connected with >= 1 viewer -> immediate automatic start
  assert.equal(
    evaluateAutoQuizTransition({
      status: 'connected',
      viewerCount: 1,
      isRunning: false,
      waitingForViewers: false,
      manualPause: false,
    }),
    'start',
  );
  // Connected with 0 viewers while running -> immediate automatic pause
  assert.equal(
    evaluateAutoQuizTransition({
      status: 'connected',
      viewerCount: 0,
      isRunning: true,
      waitingForViewers: false,
      manualPause: false,
    }),
    'pause_no_viewers',
  );
  // Connected with >= 1 viewer while waitingForViewers -> automatic resume
  assert.equal(
    evaluateAutoQuizTransition({
      status: 'connected',
      viewerCount: 1,
      isRunning: false,
      waitingForViewers: true,
      manualPause: false,
    }),
    'resume',
  );
  // Manual pause is respected even with viewers present
  assert.equal(
    evaluateAutoQuizTransition({
      status: 'connected',
      viewerCount: 25,
      isRunning: false,
      waitingForViewers: false,
      manualPause: true,
    }),
    'noop',
  );
});

test('validateQuizQuestionInput accepts valid inputs and rejects missing fields', () => {
  const valid = validateQuizQuestionInput({
    category: '  Geografia ',
    question: 'Qual a capital do Brasil?',
    optionA: 'Brasília',
    optionB: 'Rio de Janeiro',
    optionC: 'São Paulo',
    correctOption: 0,
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.data.category, 'Geografia');
    assert.deepEqual(valid.data.options, ['Brasília', 'Rio de Janeiro', 'São Paulo']);
  }

  assert.equal(
    validateQuizQuestionInput({
      category: '',
      question: 'Qual a capital?',
      optionA: 'A',
      optionB: 'B',
      optionC: 'C',
      correctOption: 0,
    }).ok,
    false,
  );
});

test('sanitizeQuizQuestionPayload rejects malformed objects and keeps valid questions', () => {
  assert.equal(sanitizeQuizQuestionPayload(null), null);
  assert.equal(sanitizeQuizQuestionPayload({ question: 'bad', options: ['a'] }), null);

  const sanitized = sanitizeQuizQuestionPayload({
    id: 'q-123',
    category: 'História',
    question: 'Quem descobriu o Brasil segundo os livros escolares?',
    options: ['Pedro Álvares Cabral', 'Cristóvão Colombo', 'Vasco da Gama'],
    correctOption: 0,
    source: 'supabase',
  });
  assert.ok(sanitized);
  assert.equal(sanitized?.id, 'q-123');
  assert.equal(sanitized?.source, 'supabase');
});

test('createInitialQuizState starts idle with default giftOrder and waitingForViewers disabled', () => {
  const initial = createInitialQuizState();
  assert.equal(initial.phase, 'idle');
  assert.equal(initial.autoLoop, false);
  assert.equal(initial.waitingForViewers, false);
  assert.equal(initial.roundActive, false);
  assert.deepEqual(initial.giftOrder, [0, 1, 2]);
});

test('checkQuizStartEligibility requires connected TikTok Live and at least 1 viewer', () => {
  assert.equal(checkQuizStartEligibility('idle', 10).ok, false);
  assert.equal(checkQuizStartEligibility('disconnected', 5).ok, false);
  assert.equal(checkQuizStartEligibility('connecting', 2).ok, false);
  assert.equal(checkQuizStartEligibility('connected', 0).ok, false);
  assert.equal(checkQuizStartEligibility('connected', -1).ok, false);
  assert.deepEqual(checkQuizStartEligibility('connected', 1), { ok: true, reason: null });
  assert.deepEqual(checkQuizStartEligibility('connected', 140), { ok: true, reason: null });
});

test('computeTugOfWarShares returns exact true percentages (50/50 at 0x0 and 0..100 without clamping)', () => {
  assert.deepEqual(computeTugOfWarShares(0, 0), { heroesPct: 50, villainPct: 50 });
  assert.deepEqual(computeTugOfWarShares(3, 3), { heroesPct: 50, villainPct: 50 });
  assert.deepEqual(computeTugOfWarShares(3, 1), { heroesPct: 75, villainPct: 25 });
  assert.deepEqual(computeTugOfWarShares(1, 0), { heroesPct: 100, villainPct: 0 });
  assert.deepEqual(computeTugOfWarShares(10, 0), { heroesPct: 100, villainPct: 0 });
  assert.deepEqual(computeTugOfWarShares(0, 10), { heroesPct: 0, villainPct: 100 });
  assert.deepEqual(computeTugOfWarShares(2, 1), { heroesPct: 67, villainPct: 33 });
});

test('computeRevealHoldDurationMs always returns fixed 10 seconds (10_000ms) between questions', () => {
  assert.equal(LIVE_FOOTER_TOAST_MS, 2000);
  assert.equal(computeRevealHoldDurationMs('Ponto meu!'), 10_000);
  assert.equal(computeRevealHoldDurationMs(buildVillainReaction('villain', 'Rússia', 0).text), 10_000);
  assert.equal(computeRevealHoldDurationMs('a'.repeat(500)), 10_000);
});

test('computeServerClockOffsetMs ignores sub-250ms jitter and reports real clock skew accurately', () => {
  assert.equal(computeServerClockOffsetMs(null, 10_000), 0);
  assert.equal(computeServerClockOffsetMs(undefined, 10_000), 0);
  assert.equal(computeServerClockOffsetMs(10_120, 10_000), 0);
  assert.equal(computeServerClockOffsetMs(9_850, 10_000), 0);
  assert.equal(computeServerClockOffsetMs(15_000, 10_000), 5_000);
  assert.equal(computeServerClockOffsetMs(6_000, 10_000), -4_000);
});
