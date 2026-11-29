import type {
  CoinRankingEntry,
  GiftSlotIndex,
  LikeRankingEntry,
  LiveConnectionStatus,
  LiveQuizState,
  QuizQuestion,
  QuizScorerEntry,
  QuizVillainReaction,
} from '../types/tiktok.ts';
import { QUIZ_BANK_CATEGORIES } from '../data/quizQuestions500.ts';

export const DEFAULT_GAME_TITLE = 'Quiz Heróis × Vilão';
export const QUIZ_ROUND_DURATION_SEC = 20;
export const QUIZ_BATTERY_SIZE = 10;
export const QUIZ_INTERMISSION_SEC = 90;
export const QUIZ_REVEAL_MIN_MS = 10_000;
export const QUIZ_REVEAL_MAX_MS = 10_000;
export const QUIZ_REVEAL_HOLD_SEC = 10;
export const LIVE_FOOTER_TOAST_MS = 2_000;
export const LIVE_TICKER_GIFT_MS = 3_000;
export const LIVE_TICKER_FOLLOW_MS = 2_000;
export const LIVE_TICKER_MEMBER_MS = 2_000;
export const QUIZ_OPTION_LETTERS = ['A', 'B', 'C'] as const;

/**
 * Parses a chat message as an exact single-letter vote ('A'/'a', 'B'/'b', or 'C'/'c').
 * Accepts both uppercase and lowercase single letters and rejects messages with
 * extra characters, words, or symbols.
 */
export function parseChatVoteLetter(rawComment: string): 0 | 1 | 2 | null {
  if (typeof rawComment !== 'string') return null;
  const normalized = rawComment.trim().toUpperCase();
  if (normalized === 'A') return 0;
  if (normalized === 'B') return 1;
  if (normalized === 'C') return 2;
  return null;
}

/**
 * Evaluates a completed 10-question battery to award the primary scoreboard point.
 */
export function evaluateBatteryOutcome(
  heroesBatteryScore: number,
  villainBatteryScore: number,
): 'heroes' | 'villain' | 'draw' {
  if (heroesBatteryScore > villainBatteryScore) return 'heroes';
  if (villainBatteryScore > heroesBatteryScore) return 'villain';
  return 'draw';
}

/**
 * Computes signed clock offset (serverNow - clientNow) in milliseconds.
 * Used by countdown displays and audio ticks so client timers stay locked to the server
 * even if the streamer's PC / OBS system clock drifts.
 */
export function computeServerClockOffsetMs(
  serverNow: number | null | undefined,
  clientNow: number,
): number {
  if (typeof serverNow !== 'number' || !Number.isFinite(serverNow) || serverNow <= 0) {
    return 0;
  }
  if (!Number.isFinite(clientNow)) return 0;
  const diff = serverNow - clientNow;
  // Ignore sub-250ms network jitter to avoid visual 1-second flicker
  return Math.abs(diff) < 250 ? 0 : diff;
}

/**
 * Fixed 10-second pause between questions so the narrator announces the result cleanly
 * while the next question's audio is pre-warmed in the background.
 */
export function computeRevealHoldDurationMs(_reactionText: string): number {
  return QUIZ_REVEAL_HOLD_SEC * 1000;
}

export interface QuizGiftOptionConfig {
  index: 0 | 1 | 2;
  letter: 'A' | 'B' | 'C';
  label: string;
  imagePath: string;
  defaultMatcher: string;
}

export const QUIZ_GIFT_OPTIONS: readonly [
  QuizGiftOptionConfig,
  QuizGiftOptionConfig,
  QuizGiftOptionConfig,
] = [
  {
    index: 0,
    letter: 'A',
    label: 'Rosa',
    imagePath: '/assets/aistudio/eba3a9bb85c33e017f3648eaf88d7189_tplv-obj_933c8658.png',
    defaultMatcher: 'rose, rosa, 5655',
  },
  {
    index: 1,
    letter: 'B',
    label: 'Rosa Branca',
    imagePath: '/assets/aistudio/a2d81f3847457be9083a9c76a59b08cb_tplv-obj_5c85b977.png',
    defaultMatcher: 'white rose, rosa branca, golden rose, rosa dourada, 8913',
  },
  {
    index: 2,
    letter: 'C',
    label: 'Heart Me',
    imagePath:
      '/assets/aistudio/composed.847f1738ab6db7d838901f4fafb49d93.png_tplv-resize_258_258_189259a6.webp',
    defaultMatcher: 'heart me, coracao, coração, heart, 7934',
  },
];

export const DEFAULT_GIFT_MATCHERS: [string, string, string] = [
  QUIZ_GIFT_OPTIONS[0].defaultMatcher,
  QUIZ_GIFT_OPTIONS[1].defaultMatcher,
  QUIZ_GIFT_OPTIONS[2].defaultMatcher,
];

export const DEFAULT_GIFT_ORDER: [GiftSlotIndex, GiftSlotIndex, GiftSlotIndex] = [0, 1, 2];

const ALL_GIFT_PERMUTATIONS: ReadonlyArray<readonly [GiftSlotIndex, GiftSlotIndex, GiftSlotIndex]> = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 0, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0],
];

/**
 * Picks a randomized gift-to-row order so no gift stays fixed at the top row across consecutive rounds.
 */
export function pickRandomGiftOrder(
  previousOrder?: readonly [GiftSlotIndex, GiftSlotIndex, GiftSlotIndex],
  rng: () => number = Math.random,
): [GiftSlotIndex, GiftSlotIndex, GiftSlotIndex] {
  const candidates = previousOrder
    ? ALL_GIFT_PERMUTATIONS.filter((perm) => perm[0] !== previousOrder[0])
    : ALL_GIFT_PERMUTATIONS;
  const safeVal = Math.min(0.999999999, Math.max(0, rng()));
  const chosen = candidates[Math.floor(safeVal * candidates.length)] ?? ALL_GIFT_PERMUTATIONS[0];
  return [chosen[0], chosen[1], chosen[2]];
}

/**
 * Shuffles the 3 answer options of a question while preserving the exact correct answer index.
 */
export function shuffleQuestionOptions(
  question: QuizQuestion,
  rng: () => number = Math.random,
): QuizQuestion {
  const indices: GiftSlotIndex[] = [0, 1, 2];
  for (let i = indices.length - 1; i > 0; i--) {
    const safeVal = Math.min(0.999999999, Math.max(0, rng()));
    const j = Math.floor(safeVal * (i + 1));
    const tmp = indices[i];
    indices[i] = indices[j];
    indices[j] = tmp;
  }

  const shuffledOptions: [string, string, string] = [
    question.options[indices[0]],
    question.options[indices[1]],
    question.options[indices[2]],
  ];
  const newCorrect = indices.indexOf(question.correctOption) as GiftSlotIndex;

  return {
    ...question,
    options: shuffledOptions,
    correctOption: newCorrect === 1 || newCorrect === 2 ? newCorrect : 0,
  };
}

/**
 * Reorders the base gift matchers to align with the active round's randomized giftOrder.
 */
export function resolveGiftMatchersForOrder(
  baseMatchers: [string, string, string] = DEFAULT_GIFT_MATCHERS,
  giftOrder: readonly [GiftSlotIndex, GiftSlotIndex, GiftSlotIndex] = DEFAULT_GIFT_ORDER,
): [string, string, string] {
  return [
    baseMatchers[giftOrder[0]] ?? DEFAULT_GIFT_MATCHERS[0],
    baseMatchers[giftOrder[1]] ?? DEFAULT_GIFT_MATCHERS[1],
    baseMatchers[giftOrder[2]] ?? DEFAULT_GIFT_MATCHERS[2],
  ];
}

export const QUIZ_CATEGORIES = QUIZ_BANK_CATEGORIES;

export const DEFAULT_QUIZ_QUESTIONS: QuizQuestion[] = [
  {
    id: 'local-geo-1',
    category: 'Geografia',
    question: 'Qual é o maior país do mundo em extensão territorial?',
    options: ['Rússia', 'Canadá', 'China'],
    correctOption: 0,
    source: 'local',
  },
  {
    id: 'local-geo-2',
    category: 'Geografia',
    question: 'Qual rio é considerado o mais extenso da América do Sul?',
    options: ['Rio Paraná', 'Rio Amazonas', 'Rio São Francisco'],
    correctOption: 1,
    source: 'local',
  },
  {
    id: 'local-geo-3',
    category: 'Geografia',
    question: 'Em qual continente fica o deserto do Saara?',
    options: ['Ásia', 'Oceania', 'África'],
    correctOption: 2,
    source: 'local',
  },
  {
    id: 'local-hist-1',
    category: 'História',
    question: 'Em que ano o homem pisou na Lua pela primeira vez?',
    options: ['1965', '1969', '1972'],
    correctOption: 1,
    source: 'local',
  },
  {
    id: 'local-hist-2',
    category: 'História',
    question: 'Qual civilização antiga construiu Machu Picchu?',
    options: ['Incas', 'Maias', 'Astecas'],
    correctOption: 0,
    source: 'local',
  },
  {
    id: 'local-hist-3',
    category: 'História',
    question: 'Em que ano foi proclamada a Independência do Brasil?',
    options: ['1808', '1889', '1822'],
    correctOption: 2,
    source: 'local',
  },
  {
    id: 'local-sci-1',
    category: 'Ciência',
    question: 'Qual planeta do Sistema Solar é conhecido como Planeta Vermelho?',
    options: ['Júpiter', 'Marte', 'Vênus'],
    correctOption: 1,
    source: 'local',
  },
  {
    id: 'local-sci-2',
    category: 'Ciência',
    question: 'Qual é o elemento químico representado pelo símbolo Au?',
    options: ['Ouro', 'Prata', 'Alumínio'],
    correctOption: 0,
    source: 'local',
  },
  {
    id: 'local-sci-3',
    category: 'Ciência',
    question: 'Quantos ossos tem aproximadamente o corpo humano adulto?',
    options: ['186', '242', '206'],
    correctOption: 2,
    source: 'local',
  },
  {
    id: 'local-pop-1',
    category: 'Cultura Pop',
    question: 'Qual filme conquistou o primeiro Oscar de Melhor Animação em 2002?',
    options: ['Shrek', 'Monstros S.A.', 'Toy Story'],
    correctOption: 0,
    source: 'local',
  },
  {
    id: 'local-pop-2',
    category: 'Cultura Pop',
    question: 'Qual banda britânica lançou o álbum clássico "Abbey Road"?',
    options: ['Queen', 'The Beatles', 'Pink Floyd'],
    correctOption: 1,
    source: 'local',
  },
  {
    id: 'local-pop-3',
    category: 'Cultura Pop',
    question: 'Em que país nasceu a franquia de jogos Pokémon?',
    options: ['Coreia do Sul', 'Estados Unidos', 'Japão'],
    correctOption: 2,
    source: 'local',
  },
  {
    id: 'local-esp-1',
    category: 'Esportes',
    question: 'Quantas Copas do Mundo de Futebol a Seleção Brasileira já venceu?',
    options: ['4 títulos', '5 títulos', '6 títulos'],
    correctOption: 1,
    source: 'local',
  },
  {
    id: 'local-esp-2',
    category: 'Esportes',
    question: 'Em qual esporte se usa o termo "tie-break" com mais frequência?',
    options: ['Tênis', 'Basquete', 'Natação'],
    correctOption: 0,
    source: 'local',
  },
  {
    id: 'local-esp-3',
    category: 'Esportes',
    question: 'De quantos em quantos anos acontecem os Jogos Olímpicos de Verão?',
    options: ['2 anos', '6 anos', '4 anos'],
    correctOption: 2,
    source: 'local',
  },
  {
    id: 'local-gen-1',
    category: 'Conhecimentos Gerais',
    question: 'Qual é o idioma oficial com mais falantes nativos no mundo?',
    options: ['Mandarim', 'Inglês', 'Espanhol'],
    correctOption: 0,
    source: 'local',
  },
  {
    id: 'local-gen-2',
    category: 'Conhecimentos Gerais',
    question: 'Qual instrumento musical possui 88 teclas no padrão moderno?',
    options: ['Acordeão', 'Piano', 'Órgão'],
    correctOption: 1,
    source: 'local',
  },
  {
    id: 'local-gen-3',
    category: 'Conhecimentos Gerais',
    question: 'Quantos estados brasileiros formam a Federação (além do DF)?',
    options: ['24 estados', '27 estados', '26 estados'],
    correctOption: 2,
    source: 'local',
  },
];

export function createInitialQuizState(): LiveQuizState {
  return {
    serverNow: Date.now(),
    phase: 'idle',
    autoLoop: false,
    waitingForViewers: false,
    poolSize: DEFAULT_QUIZ_QUESTIONS.length,
    roundId: 0,
    roundDurationSec: QUIZ_ROUND_DURATION_SEC,
    roundStartedAt: null,
    roundEndsAt: null,
    roundActive: false,
    revealDurationSec: QUIZ_REVEAL_HOLD_SEC,
    revealEndsAt: null,
    batteryNumber: 1,
    batteryIndex: 1,
    batterySize: QUIZ_BATTERY_SIZE,
    intermissionDurationSec: QUIZ_INTERMISSION_SEC,
    intermissionEndsAt: null,
    rankingAnnouncement: null,
    activeQuestion: DEFAULT_QUIZ_QUESTIONS[0],
    upcomingQuestionText: null,
    votes: [0, 0, 0],
    totalVotes: 0,
    revealed: false,
    heroesScore: 0,
    villainScore: 0,
    heroesBatteriesWon: 0,
    villainBatteriesWon: 0,
    heroesTotalRounds: 0,
    villainTotalRounds: 0,
    lastBatteryWinner: null,
    lastOutcome: null,
    villainReaction: null,
    scorerRankings: [],
    giftMatchers: [...DEFAULT_GIFT_MATCHERS] as [string, string, string],
    giftOrder: [...DEFAULT_GIFT_ORDER] as [GiftSlotIndex, GiftSlotIndex, GiftSlotIndex],
    lastVoter: null,
  };
}

/**
 * Enforces that a live TikTok account is connected AND has at least 1 viewer watching
 * before the quiz runs.
 */
export function checkQuizStartEligibility(
  status: LiveConnectionStatus,
  viewerCount: number,
): { ok: true; reason: null } | { ok: false; reason: string } {
  if (status !== 'connected') {
    return {
      ok: false,
      reason: 'Conecte uma live do TikTok ativa — o quiz iniciará automaticamente assim que houver espectadores.',
    };
  }
  if (!Number.isFinite(viewerCount) || viewerCount < 1) {
    return {
      ok: false,
      reason: 'Live conectada sem espectadores no momento. O quiz iniciará automaticamente quando entrar pelo menos 1 pessoa.',
    };
  }
  return { ok: true, reason: null };
}

export type AutoQuizAction = 'start' | 'resume' | 'pause_no_viewers' | 'noop';

/**
 * Determines the automatic quiz lifecycle transition whenever connection status or viewerCount updates.
 * - Connected + >= 1 viewer (not manually paused): auto-starts immediately or resumes from viewer wait.
 * - Connected + 0 viewers: auto-pauses active quiz until at least 1 viewer enters.
 */
export function evaluateAutoQuizTransition(params: {
  status: LiveConnectionStatus;
  viewerCount: number;
  isRunning: boolean;
  waitingForViewers: boolean;
  manualPause: boolean;
}): AutoQuizAction {
  const { status, viewerCount, isRunning, waitingForViewers, manualPause } = params;
  if (status !== 'connected') return 'noop';

  const hasViewers = Number.isFinite(viewerCount) && viewerCount >= 1;
  if (!hasViewers) {
    return isRunning ? 'pause_no_viewers' : 'noop';
  }

  if (manualPause || isRunning) {
    return 'noop';
  }

  return waitingForViewers ? 'resume' : 'start';
}

/**
 * Computes exact Tug-of-War bar percentages (50%/50% at 0×0, exact rounded share otherwise, 0%..100%).
 */
export function computeTugOfWarShares(
  heroesScore: number,
  villainScore: number,
): { heroesPct: number; villainPct: number } {
  const h = Math.max(0, Number.isFinite(heroesScore) ? heroesScore : 0);
  const v = Math.max(0, Number.isFinite(villainScore) ? villainScore : 0);
  const total = h + v;
  if (total <= 0) {
    return { heroesPct: 50, villainPct: 50 };
  }
  const heroesPct = Math.min(100, Math.max(0, Math.round((h / total) * 100)));
  return {
    heroesPct,
    villainPct: 100 - heroesPct,
  };
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function parseMatcherTokens(raw: string): string[] {
  return raw
    .split(',')
    .map((token) => normalizeText(token))
    .filter(Boolean);
}

/**
 * Matches a real TikTok Live gift (by giftId or giftName) to one of the 3 quiz options.
 * Checks exact gift IDs first, then exact normalized names, then longest-first substring tokens
 * so "White Rose" / "Rosa Branca" matches option 1 before "Rose" / "Rosa" matches option 0.
 */
export function matchGiftToOptionIndex(
  giftName: string,
  giftId: number | null | undefined,
  giftMatchers: [string, string, string] = DEFAULT_GIFT_MATCHERS,
): 0 | 1 | 2 | null {
  const normalizedGift = normalizeText(giftName || '');
  const idToken =
    typeof giftId === 'number' && Number.isFinite(giftId) && giftId > 0 ? String(giftId) : '';

  const tokenLists: Array<{ index: 0 | 1 | 2; tokens: string[] }> = [
    { index: 0, tokens: parseMatcherTokens(giftMatchers[0]) },
    { index: 1, tokens: parseMatcherTokens(giftMatchers[1]) },
    { index: 2, tokens: parseMatcherTokens(giftMatchers[2]) },
  ];

  // 1. Exact Gift ID match
  if (idToken) {
    for (const group of tokenLists) {
      if (group.tokens.includes(idToken)) {
        return group.index;
      }
    }
  }

  if (!normalizedGift) return null;

  // 2. Exact normalized gift name match
  for (const group of tokenLists) {
    if (group.tokens.includes(normalizedGift)) {
      return group.index;
    }
  }

  // 3. Longest-first phrase match (prevents "rose" stealing "white rose")
  const allNonNumeric: Array<{ index: 0 | 1 | 2; token: string }> = [];
  for (const group of tokenLists) {
    for (const token of group.tokens) {
      if (!/^\d+$/.test(token) && token.length >= 2) {
        allNonNumeric.push({ index: group.index, token });
      }
    }
  }
  allNonNumeric.sort((a, b) => b.token.length - a.token.length);

  for (const candidate of allNonNumeric) {
    if (normalizedGift.includes(candidate.token)) {
      return candidate.index;
    }
  }

  return null;
}

export function computeOptionPercentages(
  votes: [number, number, number],
): [number, number, number] {
  const total = votes[0] + votes[1] + votes[2];
  if (total <= 0) return [0, 0, 0];
  return [
    Math.round((votes[0] / total) * 100),
    Math.round((votes[1] / total) * 100),
    Math.round((votes[2] / total) * 100),
  ];
}

/**
 * Evaluates a completed quiz round: Heroes (chat) win only if the correct option
 * strictly leads all other options with at least 1 gift vote; otherwise the Villain scores.
 */
export function evaluateQuizRoundOutcome(
  votes: [number, number, number],
  correctOption: 0 | 1 | 2,
): { outcome: 'heroes' | 'villain'; winningOption: 0 | 1 | 2 | null } {
  const maxVotes = Math.max(votes[0], votes[1], votes[2]);
  if (maxVotes <= 0) {
    return { outcome: 'villain', winningOption: null };
  }

  const leaders: Array<0 | 1 | 2> = [];
  ([0, 1, 2] as const).forEach((idx) => {
    if (votes[idx] === maxVotes) leaders.push(idx);
  });

  if (leaders.length === 1) {
    const winner = leaders[0];
    return {
      outcome: winner === correctOption ? 'heroes' : 'villain',
      winningOption: winner,
    };
  }

  return { outcome: 'villain', winningOption: null };
}

export interface RoundCorrectVoter {
  userKey: string;
  uniqueId: string;
  nickname: string;
  avatarUrl: string | null;
  giftCount: number;
}

/**
 * Credits +1 correct answer to each user who sent a gift for the right option during the round.
 */
export function updateQuizScorerRankings(
  current: QuizScorerEntry[],
  correctVoters: RoundCorrectVoter[],
  timestamp: number,
  limit = 50,
): QuizScorerEntry[] {
  if (!correctVoters.length) return current;
  const next = current.map((item) => ({ ...item }));

  for (const voter of correctVoters) {
    const existing = next.find((item) => item.userKey === voter.userKey);
    if (existing) {
      existing.correctCount += 1;
      existing.correctGifts += Math.max(1, voter.giftCount);
      existing.lastUpdatedAt = timestamp;
      if (voter.nickname) existing.nickname = voter.nickname;
      if (voter.uniqueId) existing.uniqueId = voter.uniqueId;
      if (voter.avatarUrl) existing.avatarUrl = voter.avatarUrl;
    } else {
      next.push({
        rank: next.length + 1,
        userKey: voter.userKey,
        uniqueId: voter.uniqueId,
        nickname: voter.nickname || voter.uniqueId,
        avatarUrl: voter.avatarUrl,
        correctCount: 1,
        correctGifts: Math.max(1, voter.giftCount),
        lastUpdatedAt: timestamp,
      });
    }
  }

  next.sort((a, b) => {
    if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
    if (b.correctGifts !== a.correctGifts) return b.correctGifts - a.correctGifts;
    return b.lastUpdatedAt - a.lastUpdatedAt;
  });

  return next.slice(0, limit).map((item, idx) => ({
    ...item,
    rank: idx + 1,
  }));
}

export function buildQuestionSpeechText(
  question: QuizQuestion,
  _batteryIndex?: number,
  _batterySize?: number,
  _giftOrder?: readonly [GiftSlotIndex, GiftSlotIndex, GiftSlotIndex],
): string {
  return question.question.replace(/\s+/g, ' ').trim();
}

function formatPodiumNamesPtBr(names: string[]): string {
  const clean = names.map((n) => n.trim()).filter(Boolean).slice(0, 3);
  if (clean.length === 0) return '';
  if (clean.length === 1) return `em primeiro lugar, ${clean[0]}`;
  if (clean.length === 2) return `em primeiro lugar, ${clean[0]}, e em segundo, ${clean[1]}`;
  return `em primeiro lugar, ${clean[0]}; em segundo, ${clean[1]}; e em terceiro, ${clean[2]}`;
}

export function buildRankingShoutoutSpeech(params: {
  batteryNumber: number;
  batterySize: number;
  heroesScore: number;
  villainScore: number;
  heroesBatteriesWon?: number;
  villainBatteriesWon?: number;
  batteryWinner?: 'heroes' | 'villain' | 'draw';
  scorerRankings: QuizScorerEntry[];
  coinRankings: CoinRankingEntry[];
  likeRankings: LikeRankingEntry[];
  newFollowersCount?: number;
  totalLikesCount?: number;
  viewerCount?: number;
}): string {
  const {
    batteryNumber,
    batterySize,
    heroesScore,
    villainScore,
    heroesBatteriesWon = 0,
    villainBatteriesWon = 0,
    batteryWinner = evaluateBatteryOutcome(heroesScore, villainScore),
    scorerRankings,
    coinRankings,
    likeRankings,
    newFollowersCount = 0,
    totalLikesCount = 0,
    viewerCount = 0,
  } = params;

  const batterySummary =
    batteryWinner === 'heroes'
      ? `Vitória dos Heróis do chat na bateria ${batteryNumber} por ${heroesScore} a ${villainScore}!`
      : batteryWinner === 'villain'
        ? `O Vilão levou a bateria ${batteryNumber} por ${villainScore} a ${heroesScore}!`
        : `Empate emocionante na bateria ${batteryNumber} por ${heroesScore} a ${villainScore}!`;

  const parts: string[] = [
    `Fim da bateria ${batteryNumber} de ${batterySize} perguntas! ${batterySummary} No placar geral de baterias finalizadas: Heróis com ${heroesBatteriesWon}, contra ${villainBatteriesWon} do Vilão!`,
  ];

  const topScorers = scorerRankings.slice(0, 3).map((u) => u.nickname || u.uniqueId);
  const topCoins = coinRankings.slice(0, 3).map((u) => u.nickname || u.uniqueId);
  const topLikes = likeRankings.slice(0, 3).map((u) => u.nickname || u.uniqueId);

  const rankingSegments: string[] = [];
  if (topScorers.length > 0) {
    rankingSegments.push(`No Top 3 Acertadores do Quiz: ${formatPodiumNamesPtBr(topScorers)}.`);
  }
  if (topCoins.length > 0) {
    rankingSegments.push(`No Top 3 Presenteadores da live: ${formatPodiumNamesPtBr(topCoins)}.`);
  }
  if (topLikes.length > 0) {
    rankingSegments.push(`No Top 3 Curtidores da live: ${formatPodiumNamesPtBr(topLikes)}.`);
  }

  if (rankingSegments.length > 0) {
    parts.push('Vamos anunciar agora todos os campeões dos nossos rankings, nome por nome!');
    parts.push(...rankingSegments);
    parts.push(
      'Galera que está assistindo a live agora, sigam a conta da live e sigam também todos os campeões do Top 3 Acertadores, Top 3 Presenteadores e Top 3 Curtidores!',
    );
  } else {
    parts.push(
      'Os pódios ainda estão abertos esperando os primeiros campeões! Sigam a conta da live, respondam enviando A, B ou C no chat e enviem curtidas e presentes para subir ao pódio!',
    );
  }

  const thanksParts: string[] = [];
  if (newFollowersCount > 0) {
    thanksParts.push(
      `${newFollowersCount} ${newFollowersCount === 1 ? 'novo seguidor' : 'novos seguidores'}`,
    );
  }
  if (totalLikesCount > 0) {
    thanksParts.push(`${totalLikesCount} curtidas`);
  }
  if (viewerCount > 0) {
    thanksParts.push(
      `${viewerCount} ${viewerCount === 1 ? 'pessoa acompanhando' : 'pessoas acompanhando'} ao vivo agora`,
    );
  }

  if (thanksParts.length > 0) {
    parts.push(
      `Muito obrigado de coração a toda galera pelos nossos números da transmissão: já somamos ${thanksParts.join(', ')}!`,
    );
  } else {
    parts.push(
      'Muito obrigado a todos que estão participando, seguindo e curtindo a nossa transmissão ao vivo!',
    );
  }

  parts.push(
    `Vamos fazer uma pausa de um minuto e meio para vocês seguirem os líderes e já voltamos com a próxima bateria de ${batterySize} perguntas de vinte segundos!`,
  );

  return parts.join(' ');
}

export function pickNextBatteryQuestion(
  pool: QuizQuestion[],
  currentQuestionId: string,
  usedIds: Set<string>,
  rng: () => number = Math.random,
): QuizQuestion {
  const safePool = pool.length > 0 ? pool : DEFAULT_QUIZ_QUESTIONS;
  const unused = safePool.filter((q) => !usedIds.has(q.id) && q.id !== currentQuestionId);
  const candidates =
    unused.length > 0
      ? unused
      : safePool.filter((q) => !usedIds.has(q.id)).length > 0
        ? safePool.filter((q) => !usedIds.has(q.id))
        : safePool.length > 1
          ? safePool.filter((q) => q.id !== currentQuestionId)
          : safePool;
  const safeVal = Math.min(0.999999999, Math.max(0, rng()));
  return candidates[Math.floor(safeVal * candidates.length)] ?? safePool[0];
}

const VILLAIN_HAPPY_LINES = [
  (ans: string) => `Hahaha! Ponto do Vilão! A resposta certa era ${ans}.`,
  (ans: string) => `Muahaha! Mais um ponto pra mim! A certa era ${ans}.`,
  (ans: string) => `Hahaha! O chat perdeu essa! A resposta certa era ${ans}.`,
];

const VILLAIN_ANGRY_LINES = [
  (ans: string) => `Nããão! Vocês acertaram ${ans}! Ponto pros heróis!`,
  (ans: string) => `Argh! Que raiva! A resposta certa era ${ans}, ponto do chat!`,
  (ans: string) => `Heróis do chat acertaram ${ans}! Na próxima eu viro!`,
];

export function buildVillainReaction(
  outcome: 'heroes' | 'villain',
  correctAnswerText: string,
  roundNumber: number,
): QuizVillainReaction {
  const safeIdx = Math.abs(roundNumber) % 3;
  if (outcome === 'heroes') {
    return {
      mood: 'angry',
      text: VILLAIN_ANGRY_LINES[safeIdx](correctAnswerText),
    };
  }
  return {
    mood: 'happy',
    text: VILLAIN_HAPPY_LINES[safeIdx](correctAnswerText),
  };
}

export function validateQuizQuestionInput(input: {
  category: string;
  question: string;
  optionA: string;
  optionB: string;
  optionC: string;
  correctOption: number;
}):
  | {
      ok: true;
      data: {
        category: string;
        question: string;
        options: [string, string, string];
        correctOption: 0 | 1 | 2;
      };
    }
  | { ok: false; error: string } {
  const category = input.category.trim().slice(0, 40);
  const question = input.question.trim().slice(0, 180);
  const optionA = input.optionA.trim().slice(0, 80);
  const optionB = input.optionB.trim().slice(0, 80);
  const optionC = input.optionC.trim().slice(0, 80);

  if (!category) {
    return { ok: false, error: 'Informe a categoria da pergunta.' };
  }
  if (question.length < 5) {
    return { ok: false, error: 'Escreva uma pergunta com pelo menos 5 caracteres.' };
  }
  if (!optionA || !optionB || !optionC) {
    return { ok: false, error: 'Preencha todas as 3 opções de resposta.' };
  }
  if (input.correctOption !== 0 && input.correctOption !== 1 && input.correctOption !== 2) {
    return { ok: false, error: 'Selecione qual das 3 opções é a resposta correta.' };
  }

  return {
    ok: true,
    data: {
      category,
      question,
      options: [optionA, optionB, optionC],
      correctOption: input.correctOption,
    },
  };
}

export function sanitizeQuizQuestionPayload(raw: unknown): QuizQuestion | null {
  if (!raw || typeof raw !== 'object') return null;
  const q = raw as Record<string, unknown>;
  const options = Array.isArray(q.options) ? q.options : [];
  if (options.length !== 3) return null;

  const validated = validateQuizQuestionInput({
    category: typeof q.category === 'string' ? q.category : '',
    question: typeof q.question === 'string' ? q.question : '',
    optionA: typeof options[0] === 'string' ? options[0] : '',
    optionB: typeof options[1] === 'string' ? options[1] : '',
    optionC: typeof options[2] === 'string' ? options[2] : '',
    correctOption: Number(q.correctOption),
  });

  if (!validated.ok) return null;

  return {
    id: typeof q.id === 'string' && q.id.trim() ? q.id.trim().slice(0, 80) : `q-${Date.now()}`,
    category: validated.data.category,
    question: validated.data.question,
    options: validated.data.options,
    correctOption: validated.data.correctOption,
    createdAt: typeof q.createdAt === 'string' ? q.createdAt : undefined,
    source: q.source === 'supabase' ? 'supabase' : 'local',
  };
}

export const SUPABASE_QUIZ_SCHEMA_SQL = `create table if not exists public.quiz_questions (
  id uuid primary key default gen_random_uuid(),
  category text not null,
  question text not null,
  option_a text not null,
  option_b text not null,
  option_c text not null,
  correct_option smallint not null check (correct_option in (0, 1, 2)),
  created_at timestamptz not null default now()
);

create index if not exists idx_quiz_questions_category
  on public.quiz_questions (category);

alter table public.quiz_questions enable row level security;

drop policy if exists "Permitir leitura publica do quiz" on public.quiz_questions;
create policy "Permitir leitura publica do quiz"
  on public.quiz_questions for select using (true);

drop policy if exists "Permitir criacao de perguntas do quiz" on public.quiz_questions;
create policy "Permitir criacao de perguntas do quiz"
  on public.quiz_questions for insert with check (true);

drop policy if exists "Permitir exclusao de perguntas do quiz" on public.quiz_questions;
create policy "Permitir exclusao de perguntas do quiz"
  on public.quiz_questions for delete using (true);`;
