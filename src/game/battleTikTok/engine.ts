import type {
  CoinRankingEntry,
  HighestLoveComboRecord,
  LikeRankingEntry,
  RecentGiftRecord,
  SessionStats,
} from '../../types/tiktok';
import type {
  BattleTikTokArenaDuel,
  BattleTikTokChampionFrameKind,
  BattleTikTokDuelFighter,
  BattleTikTokHeaderChampion,
  BattleTikTokLiveMetrics,
  BattleTikTokMatchState,
  BattleTikTokParticipant,
  BattleTikTokRankingRow,
  BattleTikTokRoundDurationSec,
  BattleTikTokRoundSummaryEntry,
} from './types';

export const BATTLE_TIKTOK_TOP_LIMIT = 10;
export const BATTLE_TIKTOK_CELEBRATION_MS = 15_000;
export const DEFAULT_BATTLE_TIKTOK_DURATION_SEC: BattleTikTokRoundDurationSec = 300; // 05:00

/**
 * Calcula a força percentual da disputa X1 garantindo soma exata de 100%
 * (ex.: 1.250 vs 980 => 56% x 44%; 8.400 vs 6.200 => 58% x 42%).
 */
export function computeDisputeForce(
  leftScore: number,
  rightScore: number,
): { leftPct: number; rightPct: number } {
  const safeLeft = Math.max(0, Number.isFinite(leftScore) ? leftScore : 0);
  const safeRight = Math.max(0, Number.isFinite(rightScore) ? rightScore : 0);
  const total = safeLeft + safeRight;
  if (total <= 0) {
    return { leftPct: 50, rightPct: 50 };
  }
  const leftPct = Math.max(0, Math.min(100, Math.round((safeLeft / total) * 100)));
  const rightPct = 100 - leftPct;
  return { leftPct, rightPct };
}

export function formatBattleTikTokClock(remainingMs: number): string {
  const safeSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(safeSec / 60);
  const secs = safeSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function normalizeParticipantKey(
  uniqueId?: string | null,
  nickname?: string | null,
  userId?: string | null,
): string {
  const cleanUid = (uniqueId || '').trim().replace(/^@+/, '').toLowerCase();
  if (cleanUid && cleanUid !== 'anon') {
    return cleanUid;
  }
  const cleanUserId = (userId || '').trim();
  if (cleanUserId && cleanUserId !== '0') {
    return `id:${cleanUserId}`;
  }
  const cleanNick = (nickname || '').trim().replace(/^@+/, '').toLowerCase();
  return cleanNick && cleanNick !== 'anon' ? cleanNick : 'anon';
}

function isRichDisplayNickname(
  name: string | null | undefined,
  uniqueId?: string | null,
  userKey?: string | null,
): boolean {
  const trimmed = (name || '').trim();
  if (!trimmed) return false;
  const norm = trimmed.toLowerCase().replace(/^@+/, '');
  const normUid = (uniqueId || '').trim().toLowerCase().replace(/^@+/, '');
  const normKey = (userKey || '').trim().toLowerCase().replace(/^@+/, '');
  if (norm === 'anon' || norm === 'aguardando') return false;
  return norm !== normUid && norm !== normKey;
}

export function resolveParticipantDisplayName(params: {
  incomingNickname?: string | null;
  incomingUniqueId?: string | null;
  existingNickname?: string | null;
  existingUniqueId?: string | null;
  userKey?: string;
}): string {
  const incomingNick = (params.incomingNickname || '').trim();
  const incomingUid = (params.incomingUniqueId || '').trim();
  const existingNick = (params.existingNickname || '').trim();
  const existingUid = (params.existingUniqueId || '').trim();
  const uid = incomingUid || existingUid || params.userKey || '';

  if (isRichDisplayNickname(incomingNick, uid, params.userKey)) {
    return incomingNick;
  }
  if (isRichDisplayNickname(existingNick, uid, params.userKey)) {
    return existingNick;
  }
  return incomingNick || existingNick || incomingUid || existingUid || params.userKey || 'Participante';
}

function isPlaceholderUserKey(userKey: string | null | undefined): boolean {
  if (!userKey) return true;
  return (
    userKey.startsWith('slot_') ||
    userKey.startsWith('empty_slot_') ||
    userKey.startsWith('none_')
  );
}

/**
 * Critério definitivo e exclusivo de desempate por antiguidade:
 * Retorna < 0 se `a` for mais antigo que `b`, > 0 se `b` for mais antigo que `a`.
 * Não utiliza combos, presentes recebidos, totais acumulados ou qualquer outro indicador.
 */
export function compareParticipantSeniority(
  a: Pick<BattleTikTokParticipant, 'userKey' | 'firstSeenAt' | 'seniorityOrder'>,
  b: Pick<BattleTikTokParticipant, 'userKey' | 'firstSeenAt' | 'seniorityOrder'>,
): number {
  const aSeen = Number.isFinite(a.firstSeenAt) ? a.firstSeenAt : Number.MAX_SAFE_INTEGER;
  const bSeen = Number.isFinite(b.firstSeenAt) ? b.firstSeenAt : Number.MAX_SAFE_INTEGER;
  if (aSeen !== bSeen) {
    return aSeen - bSeen;
  }
  const aOrd = Number.isFinite(a.seniorityOrder) ? a.seniorityOrder : Number.MAX_SAFE_INTEGER;
  const bOrd = Number.isFinite(b.seniorityOrder) ? b.seniorityOrder : Number.MAX_SAFE_INTEGER;
  if (aOrd !== bOrd) {
    return aOrd - bOrd;
  }
  return a.userKey.localeCompare(b.userKey);
}

function getMaxSeniorityOrder(
  participants: Record<string, BattleTikTokParticipant>,
): number {
  let maxOrder = 0;
  for (const p of Object.values(participants)) {
    if (Number.isFinite(p.seniorityOrder) && p.seniorityOrder > maxOrder) {
      maxOrder = p.seniorityOrder;
    }
  }
  return maxOrder;
}

function buildRankingsForMetric(
  participants: Record<string, BattleTikTokParticipant>,
  metric: 'roundCoins' | 'roundLikes',
  previousRanks: Record<string, number>,
  existingRankings: BattleTikTokRankingRow[] = [],
  fallbackDeltas?: Record<string, number>,
): { rows: BattleTikTokRankingRow[]; nextRankMap: Record<string, number> } {
  const sorted = Object.values(participants)
    .filter((p) => p[metric] > 0)
    .sort((a, b) => {
      if (b[metric] !== a[metric]) return b[metric] - a[metric];
      // Regra definitiva: em caso de igualdade na pontuação, o participante mais antigo vence
      return compareParticipantSeniority(a, b);
    })
    .slice(0, BATTLE_TIKTOK_TOP_LIMIT);

  const existingByKey = new Map<string, BattleTikTokRankingRow>();
  for (const r of existingRankings) {
    existingByKey.set(r.userKey, r);
  }

  const nextRankMap: Record<string, number> = {};
  const rows: BattleTikTokRankingRow[] = sorted.map((p, idx) => {
    const rank = idx + 1;
    nextRankMap[p.userKey] = rank;
    const prevRank = previousRanks[p.userKey] ?? null;
    const prevRow = existingByKey.get(p.userKey);
    let rankDelta = 0;

    if (prevRank !== null && prevRank !== rank) {
      rankDelta = prevRank - rank; // ex: era 3º e foi para 2º => +1 (↑ 1)
    } else if (fallbackDeltas && typeof fallbackDeltas[p.userKey] === 'number') {
      rankDelta = fallbackDeltas[p.userKey];
    } else if (prevRow && prevRank === rank) {
      // Preserva o último movimento quando a pontuação atualiza sem trocar de posição
      rankDelta = prevRow.rankDelta;
    }

    return {
      rank,
      previousRank: prevRank,
      rankDelta,
      userKey: p.userKey,
      uniqueId: p.uniqueId,
      nickname: p.nickname,
      avatarUrl: p.avatarUrl,
      score: p[metric],
      x1Wins: p.x1Wins,
    };
  });

  return { rows, nextRankMap };
}

function resolveHeaderChampionForMetric(
  participants: Record<string, BattleTikTokParticipant>,
  winsField: 'coinsArenaWins' | 'likesArenaWins',
  currentChampion: BattleTikTokHeaderChampion,
  excludedUserKeys?: ReadonlySet<string>,
): BattleTikTokHeaderChampion {
  let champion = { ...currentChampion };

  if (excludedUserKeys && excludedUserKeys.has(champion.userKey)) {
    champion = {
      userKey: winsField === 'coinsArenaWins' ? 'none_coins' : 'none_likes',
      nickname: 'Aguardando',
      avatarUrl: null,
      wins: 0,
    };
  }

  // Sincroniza dados/vitórias do detentor atual caso ele esteja nos participantes
  const incumbent = participants[champion.userKey];
  if (
    incumbent &&
    incumbent[winsField] > 0 &&
    !(excludedUserKeys && excludedUserKeys.has(incumbent.userKey))
  ) {
    champion = {
      userKey: incumbent.userKey,
      nickname: incumbent.nickname,
      avatarUrl: incumbent.avatarUrl,
      wins: Math.max(champion.wins, incumbent[winsField]),
    };
  }

  // Só tira do TOP WINS quem PASSAR estritamente (>) a quantidade de wins atual (empate não toma o lugar).
  // Entre dois desafiantes empatados acima do campeão, prevalece exclusivamente o mais antigo.
  let bestChallenger: BattleTikTokParticipant | null = null;
  for (const p of Object.values(participants)) {
    if (isPlaceholderUserKey(p.userKey)) continue;
    if (excludedUserKeys && excludedUserKeys.has(p.userKey)) continue;
    if (p.userKey === champion.userKey) continue;
    const pWins = p[winsField];
    if (pWins > champion.wins) {
      if (
        !bestChallenger ||
        pWins > bestChallenger[winsField] ||
        (pWins === bestChallenger[winsField] && compareParticipantSeniority(p, bestChallenger) < 0)
      ) {
        bestChallenger = p;
      }
    }
  }

  if (bestChallenger) {
    return {
      userKey: bestChallenger.userKey,
      nickname: bestChallenger.nickname,
      avatarUrl: bestChallenger.avatarUrl,
      wins: bestChallenger[winsField],
    };
  }

  return champion;
}

/**
 * Resolve o 2º colocado em vitórias diárias (Destaque / Campeão) garantindo que a mesma pessoa
 * nunca possua os emblemas de Lenda (1º lugar diário) e Destaque (2º lugar diário) ao mesmo tempo,
 * nem acumule emblemas com o MVP da Semana.
 */
function resolveSecondPlaceDailyChampionForMetric(
  participants: Record<string, BattleTikTokParticipant>,
  winsField: 'coinsArenaWins' | 'likesArenaWins',
  firstPlaceChampion: BattleTikTokHeaderChampion | null,
  currentSecondPlace: BattleTikTokHeaderChampion | null,
  excludedUserKeys?: ReadonlySet<string>,
): BattleTikTokHeaderChampion | null {
  const excluded = new Set<string>(excludedUserKeys ?? []);
  if (
    firstPlaceChampion &&
    !isPlaceholderUserKey(firstPlaceChampion.userKey) &&
    firstPlaceChampion.wins > 0
  ) {
    excluded.add(firstPlaceChampion.userKey);
  }

  let secondPlace: BattleTikTokHeaderChampion | null =
    currentSecondPlace &&
    !isPlaceholderUserKey(currentSecondPlace.userKey) &&
    currentSecondPlace.wins > 0 &&
    !excluded.has(currentSecondPlace.userKey)
      ? { ...currentSecondPlace }
      : null;

  if (secondPlace) {
    const incumbent = participants[secondPlace.userKey];
    if (incumbent && incumbent[winsField] > 0 && !excluded.has(incumbent.userKey)) {
      secondPlace = {
        userKey: incumbent.userKey,
        nickname: incumbent.nickname,
        avatarUrl: incumbent.avatarUrl,
        wins: Math.max(secondPlace.wins, incumbent[winsField]),
      };
    }
  }

  let bestRunnerUp: BattleTikTokParticipant | null = null;
  const currentThreshold = secondPlace?.wins ?? 0;

  for (const p of Object.values(participants)) {
    if (isPlaceholderUserKey(p.userKey)) continue;
    if (excluded.has(p.userKey)) continue;
    if (secondPlace && p.userKey === secondPlace.userKey) continue;
    const pWins = p[winsField];
    if (pWins <= 0) continue;
    if (pWins > currentThreshold) {
      if (
        !bestRunnerUp ||
        pWins > bestRunnerUp[winsField] ||
        (pWins === bestRunnerUp[winsField] && compareParticipantSeniority(p, bestRunnerUp) < 0)
      ) {
        bestRunnerUp = p;
      }
    }
  }

  if (bestRunnerUp) {
    return {
      userKey: bestRunnerUp.userKey,
      nickname: bestRunnerUp.nickname,
      avatarUrl: bestRunnerUp.avatarUrl,
      wins: bestRunnerUp[winsField],
    };
  }

  return secondPlace;
}

function computeHeaderChampions(
  participants: Record<string, BattleTikTokParticipant>,
  currentCoinsChampion: BattleTikTokHeaderChampion,
  currentLikesChampion: BattleTikTokHeaderChampion,
  currentRoundCoinsChampion?: BattleTikTokHeaderChampion | null,
  currentRoundLikesChampion?: BattleTikTokHeaderChampion | null,
): {
  topCoinsWinner: BattleTikTokHeaderChampion;
  topLikesWinner: BattleTikTokHeaderChampion;
  roundCoinsChampion: BattleTikTokHeaderChampion | null;
  roundLikesChampion: BattleTikTokHeaderChampion | null;
  roundCoinsChampionUserKey: string | null;
  roundLikesChampionUserKey: string | null;
} {
  const topCoinsWinner = resolveHeaderChampionForMetric(
    participants,
    'coinsArenaWins',
    currentCoinsChampion,
  );
  const topLikesWinner = resolveHeaderChampionForMetric(
    participants,
    'likesArenaWins',
    currentLikesChampion,
  );
  const roundCoinsChampion = resolveSecondPlaceDailyChampionForMetric(
    participants,
    'coinsArenaWins',
    topCoinsWinner,
    currentRoundCoinsChampion ?? null,
  );
  const roundLikesChampion = resolveSecondPlaceDailyChampionForMetric(
    participants,
    'likesArenaWins',
    topLikesWinner,
    currentRoundLikesChampion ?? null,
  );
  return {
    topCoinsWinner,
    topLikesWinner,
    roundCoinsChampion,
    roundLikesChampion,
    roundCoinsChampionUserKey: roundCoinsChampion?.userKey ?? null,
    roundLikesChampionUserKey: roundLikesChampion?.userKey ?? null,
  };
}

/**
 * Resolve qual moldura deve envolver a foto do participante em qualquer lugar do jogo.
 * Regra de hierarquia estrita:
 * 1) Moldura Top da Semana (weekly_coins / weekly_likes) — PRIORIDADE MÁXIMA:
 *    - Aplica-se durante toda a semana enquanto ninguém ultrapassar o detentor no ranking semanal,
 *      independentemente de ter vencido ou não algo no dia.
 *    - Mesmo vencendo rodadas ou virando Maior Campeão no dia, continua com a moldura Top da Semana.
 *    - Se outro jogador ultrapassá-lo no Top da Semana, perde a moldura semanal e o novo líder a assume.
 * 2) Moldura Maior Campeão do Dia (grand_coins / grand_likes) — DIÁRIA:
 *    - Aplica-se a quem não é Top da Semana e lidera as vitórias do dia (1º lugar); expira na virada do dia.
 * 3) Moldura Campeão / Destaque (round_coins / round_likes) — DIÁRIA:
 *    - Aplica-se a quem está em 2º lugar em vitórias diárias e não possui título superior; expira na virada do dia.
 * 4) Se detiver os dois títulos equivalentes (Moedas e Curtidas), escolhe conforme o contexto atual.
 */
export interface BattleTikTokWeeklyFrameLookup {
  topCoinsWinner?: { userKey?: string | null; nickname?: string | null; wins?: number } | null;
  topLikesWinner?: { userKey?: string | null; nickname?: string | null; wins?: number } | null;
  coinsWinnersByUser?: Record<
    string,
    { userKey: string; nickname: string; avatarUrl: string | null; wins: number; firstWinAt: number }
  >;
  likesWinnersByUser?: Record<
    string,
    { userKey: string; nickname: string; avatarUrl: string | null; wins: number; firstWinAt: number }
  >;
}

/**
 * Resolve os slots do Top Diário (Lenda = 1º lugar diário, Destaque = 2º lugar diário) aplicando a
 * regra de exclusividade de 1 único emblema por jogador:
 * - Hierarquia: 1) Semanal (MVP da Semana) > 2) Maior Campeão (Lenda - 1º lugar diário) > 3) Campeão (Destaque - 2º lugar diário).
 * - Exceção da 1ª live após zerar: se o MVP da Semana foi conquistado no próprio dia atual (primeira live após zerar,
 *   quando ainda não existia MVP semanal de dias anteriores), a mesma pessoa pode exibir os dois títulos
 *   (MVP da Semana + Maior Campeão / Lenda) simultaneamente.
 * - Caso o MVP da Semana já existisse de um dia anterior da semana, ele mantém exclusivamente o emblema de MVP da Semana
 *   e não ocupa os slots diários de Lenda ou Destaque; os slots de Lenda (1º) e Destaque (2º) vão para os jogadores
 *   com mais vitórias diárias que não possuem emblema superior.
 * - Lenda (1º lugar diário) e Destaque (2º lugar diário) nunca podem ser a mesma pessoa.
 */
export function resolveDailyChampionsForDisplay(
  state: Pick<
    BattleTikTokMatchState,
    | 'participants'
    | 'topCoinsWinner'
    | 'topLikesWinner'
    | 'roundCoinsChampion'
    | 'roundLikesChampion'
    | 'roundCoinsChampionUserKey'
    | 'roundLikesChampionUserKey'
  >,
  weeklyTop?: BattleTikTokWeeklyFrameLookup | null,
  optionsOrNowMs?: number | { coins?: boolean; likes?: boolean; nowMs?: number },
): {
  grandCoins: BattleTikTokHeaderChampion;
  runnerUpCoins: BattleTikTokHeaderChampion | null;
  grandLikes: BattleTikTokHeaderChampion;
  runnerUpLikes: BattleTikTokHeaderChampion | null;
  isFirstLiveAfterResetCoins: boolean;
  isFirstLiveAfterResetLikes: boolean;
} {
  const nowMs =
    typeof optionsOrNowMs === 'number'
      ? optionsOrNowMs
      : optionsOrNowMs?.nowMs ?? Date.now();
  const explicitCoinsOverride =
    typeof optionsOrNowMs === 'object' && optionsOrNowMs !== null
      ? optionsOrNowMs.coins
      : undefined;
  const explicitLikesOverride =
    typeof optionsOrNowMs === 'object' && optionsOrNowMs !== null
      ? optionsOrNowMs.likes
      : undefined;

  const toBrazilDay = (ms: number) => {
    const brtDate = new Date(ms - 3 * 60 * 60 * 1000);
    return `${brtDate.getUTCFullYear()}-${String(brtDate.getUTCMonth() + 1).padStart(2, '0')}-${String(brtDate.getUTCDate()).padStart(2, '0')}`;
  };
  const todayDayKey = toBrazilDay(nowMs);

  const computeDefaultAllowOverlap = (
    leader: { userKey?: string | null; wins?: number; firstWinAt?: number } | null | undefined,
    winnersMap?: Record<string, { firstWinAt: number }>,
  ): boolean => {
    if (!leader || !leader.userKey || (leader.wins ?? 0) <= 0) return true;
    const entryFirstWin = winnersMap?.[leader.userKey]?.firstWinAt ?? leader.firstWinAt;
    if (!entryFirstWin || !Number.isFinite(entryFirstWin) || entryFirstWin <= 0) {
      return true;
    }
    return toBrazilDay(entryFirstWin) === todayDayKey;
  };

  const allowCoinsOverlap =
    explicitCoinsOverride ??
    computeDefaultAllowOverlap(weeklyTop?.topCoinsWinner, weeklyTop?.coinsWinnersByUser);
  const allowLikesOverlap =
    explicitLikesOverride ??
    computeDefaultAllowOverlap(weeklyTop?.topLikesWinner, weeklyTop?.likesWinnersByUser);

  const getWeeklyKey = (
    leader: { userKey?: string | null; nickname?: string | null; wins?: number } | null | undefined,
  ) =>
    leader &&
    (leader.wins ?? 0) > 0 &&
    leader.userKey &&
    !isPlaceholderUserKey(leader.userKey)
      ? normalizeParticipantKey(leader.userKey, leader.nickname)
      : null;

  const weeklyCoinsKey = getWeeklyKey(weeklyTop?.topCoinsWinner);
  const weeklyLikesKey = getWeeklyKey(weeklyTop?.topLikesWinner);

  const resolveGrand = (
    winsField: 'coinsArenaWins' | 'likesArenaWins',
    rawGrand: BattleTikTokHeaderChampion,
    excludedForGrand: ReadonlySet<string>,
  ): BattleTikTokHeaderChampion => {
    const emptyKey = winsField === 'coinsArenaWins' ? 'none_coins' : 'none_likes';
    const baseGrand: BattleTikTokHeaderChampion =
      rawGrand &&
      rawGrand.wins > 0 &&
      !isPlaceholderUserKey(rawGrand.userKey) &&
      !excludedForGrand.has(rawGrand.userKey) &&
      !excludedForGrand.has(normalizeParticipantKey(rawGrand.userKey, rawGrand.nickname))
        ? rawGrand
        : {
            userKey: emptyKey,
            nickname: 'Aguardando',
            avatarUrl: null,
            wins: 0,
          };

    return resolveHeaderChampionForMetric(
      state.participants,
      winsField,
      baseGrand,
      excludedForGrand,
    );
  };

  const excludedGrandCoins = new Set<string>();
  if (weeklyCoinsKey && !allowCoinsOverlap) excludedGrandCoins.add(weeklyCoinsKey);
  if (weeklyLikesKey && !allowLikesOverlap) excludedGrandCoins.add(weeklyLikesKey);

  const excludedGrandLikes = new Set<string>();
  if (weeklyLikesKey && !allowLikesOverlap) excludedGrandLikes.add(weeklyLikesKey);
  if (weeklyCoinsKey && !allowCoinsOverlap) excludedGrandLikes.add(weeklyCoinsKey);

  const grandCoins = resolveGrand('coinsArenaWins', state.topCoinsWinner, excludedGrandCoins);
  const grandLikes = resolveGrand('likesArenaWins', state.topLikesWinner, excludedGrandLikes);

  const resolveRunnerUp = (
    winsField: 'coinsArenaWins' | 'likesArenaWins',
    ownGrand: BattleTikTokHeaderChampion,
    otherGrand: BattleTikTokHeaderChampion,
    rawRunnerUp: BattleTikTokHeaderChampion | null | undefined,
    rawRunnerUpKey: string | null | undefined,
  ): BattleTikTokHeaderChampion | null => {
    const excluded = new Set<string>();
    if (weeklyCoinsKey) excluded.add(weeklyCoinsKey);
    if (weeklyLikesKey) excluded.add(weeklyLikesKey);
    if (ownGrand && ownGrand.wins > 0 && !isPlaceholderUserKey(ownGrand.userKey)) {
      excluded.add(ownGrand.userKey);
      excluded.add(normalizeParticipantKey(ownGrand.userKey, ownGrand.nickname));
    }
    if (otherGrand && otherGrand.wins > 0 && !isPlaceholderUserKey(otherGrand.userKey)) {
      excluded.add(otherGrand.userKey);
      excluded.add(normalizeParticipantKey(otherGrand.userKey, otherGrand.nickname));
    }

    let fallbackRunnerUp: BattleTikTokHeaderChampion | null = rawRunnerUp ?? null;
    if (!fallbackRunnerUp && rawRunnerUpKey && !isPlaceholderUserKey(rawRunnerUpKey)) {
      const p = state.participants[rawRunnerUpKey];
      if (p && p[winsField] > 0) {
        fallbackRunnerUp = {
          userKey: p.userKey,
          nickname: p.nickname,
          avatarUrl: p.avatarUrl,
          wins: p[winsField],
        };
      }
    }

    return resolveSecondPlaceDailyChampionForMetric(
      state.participants,
      winsField,
      ownGrand,
      fallbackRunnerUp,
      excluded,
    );
  };

  const runnerUpCoins = resolveRunnerUp(
    'coinsArenaWins',
    grandCoins,
    grandLikes,
    state.roundCoinsChampion,
    state.roundCoinsChampionUserKey,
  );
  const runnerUpLikes = resolveRunnerUp(
    'likesArenaWins',
    grandLikes,
    grandCoins,
    state.roundLikesChampion,
    state.roundLikesChampionUserKey,
  );

  return {
    grandCoins,
    runnerUpCoins,
    grandLikes,
    runnerUpLikes,
    isFirstLiveAfterResetCoins: allowCoinsOverlap,
    isFirstLiveAfterResetLikes: allowLikesOverlap,
  };
}

export function resolveParticipantChampionFrame(
  state: Pick<
    BattleTikTokMatchState,
    | 'topCoinsWinner'
    | 'topLikesWinner'
    | 'roundCoinsChampionUserKey'
    | 'roundLikesChampionUserKey'
  > & {
    roundCoinsChampion?: BattleTikTokHeaderChampion | null;
    roundLikesChampion?: BattleTikTokHeaderChampion | null;
    participants?: Record<string, BattleTikTokParticipant>;
  },
  userKeyOrNickname: string | null | undefined,
  preferredContext: 'coins' | 'likes' = 'coins',
  weeklyTop?: BattleTikTokWeeklyFrameLookup | null,
  nowMs?: number,
): BattleTikTokChampionFrameKind | null {
  const raw = userKeyOrNickname?.trim() ?? '';
  if (
    !raw ||
    raw.startsWith('slot_') ||
    raw.startsWith('empty_slot_') ||
    raw.startsWith('none_')
  ) {
    return null;
  }

  const normalizedCandidate = normalizeParticipantKey(raw, raw);
  const candidateParticipant =
    state.participants?.[raw] ?? state.participants?.[normalizedCandidate];
  const candidateNickNorm = candidateParticipant
    ? normalizeParticipantKey(undefined, candidateParticipant.nickname)
    : normalizedCandidate;

  const matchesKeyOrName = (targetKey: string | null | undefined, targetName?: string | null) => {
    if (!targetKey && !targetName) return false;
    if (targetKey && !targetKey.startsWith('none_')) {
      if (targetKey === raw || targetKey === normalizedCandidate) return true;
      const p = state.participants?.[targetKey];
      if (p) {
        const pUidNorm = normalizeParticipantKey(p.uniqueId, p.nickname);
        const pNickNorm = normalizeParticipantKey(undefined, p.nickname);
        if (
          pUidNorm === normalizedCandidate ||
          pNickNorm === normalizedCandidate ||
          pNickNorm === candidateNickNorm
        ) {
          return true;
        }
      }
    }
    if (targetName) {
      const targetNameNorm = normalizeParticipantKey(undefined, targetName);
      if (targetNameNorm === normalizedCandidate || targetNameNorm === candidateNickNorm) {
        return true;
      }
    }
    return false;
  };

  // 1º PRIORIDADE MÁXIMA: Moldura Top da Semana (vale a semana toda, independente de vitórias no dia)
  if (weeklyTop) {
    const isWeeklyCoins =
      (weeklyTop.topCoinsWinner?.wins ?? 0) > 0 &&
      matchesKeyOrName(weeklyTop.topCoinsWinner?.userKey, weeklyTop.topCoinsWinner?.nickname);
    const isWeeklyLikes =
      (weeklyTop.topLikesWinner?.wins ?? 0) > 0 &&
      matchesKeyOrName(weeklyTop.topLikesWinner?.userKey, weeklyTop.topLikesWinner?.nickname);

    if (isWeeklyCoins && isWeeklyLikes) {
      return preferredContext === 'likes' ? 'weekly_likes' : 'weekly_coins';
    }
    if (isWeeklyCoins) return 'weekly_coins';
    if (isWeeklyLikes) return 'weekly_likes';
  }

  const hasParticipants = Boolean(state.participants && Object.keys(state.participants).length > 0);
  const effectiveDaily = hasParticipants
    ? resolveDailyChampionsForDisplay(
        {
          participants: state.participants!,
          topCoinsWinner: state.topCoinsWinner,
          topLikesWinner: state.topLikesWinner,
          roundCoinsChampion: state.roundCoinsChampion ?? null,
          roundLikesChampion: state.roundLikesChampion ?? null,
          roundCoinsChampionUserKey: state.roundCoinsChampionUserKey,
          roundLikesChampionUserKey: state.roundLikesChampionUserKey,
        },
        weeklyTop,
        nowMs,
      )
    : null;

  const grandCoinsTarget = effectiveDaily ? effectiveDaily.grandCoins : state.topCoinsWinner;
  const grandLikesTarget = effectiveDaily ? effectiveDaily.grandLikes : state.topLikesWinner;

  // 2º PRIORIDADE DIÁRIA: Moldura Maior Campeão do Dia (Lenda — 1º lugar diário)
  const isGrandCoins =
    grandCoinsTarget.wins > 0 &&
    matchesKeyOrName(grandCoinsTarget.userKey, grandCoinsTarget.nickname);
  const isGrandLikes =
    grandLikesTarget.wins > 0 &&
    matchesKeyOrName(grandLikesTarget.userKey, grandLikesTarget.nickname);

  if (isGrandCoins && isGrandLikes) {
    return preferredContext === 'likes' ? 'grand_likes' : 'grand_coins';
  }
  if (isGrandCoins) return 'grand_coins';
  if (isGrandLikes) return 'grand_likes';

  // 3º PRIORIDADE DIÁRIA: Moldura Destaque (Campeão — 2º lugar diário)
  const roundCoinsKey = effectiveDaily
    ? effectiveDaily.runnerUpCoins?.userKey ?? null
    : state.roundCoinsChampionUserKey;
  const roundCoinsNick = effectiveDaily
    ? effectiveDaily.runnerUpCoins?.nickname
    : state.roundCoinsChampion?.nickname;
  const roundLikesKey = effectiveDaily
    ? effectiveDaily.runnerUpLikes?.userKey ?? null
    : state.roundLikesChampionUserKey;
  const roundLikesNick = effectiveDaily
    ? effectiveDaily.runnerUpLikes?.nickname
    : state.roundLikesChampion?.nickname;

  const isRoundCoins = matchesKeyOrName(roundCoinsKey, roundCoinsNick);
  const isRoundLikes = matchesKeyOrName(roundLikesKey, roundLikesNick);

  if (isRoundCoins && isRoundLikes) {
    return preferredContext === 'likes' ? 'round_likes' : 'round_coins';
  }
  if (isRoundCoins) return 'round_coins';
  if (isRoundLikes) return 'round_likes';

  return null;
}

/**
 * Reseta os títulos e estatísticas DIÁRIAS (Lenda, Destaque, vitórias do dia, rodadas do dia,
 * maior presente do dia e maior combo do dia) somente na virada do dia (00:00 BRT),
 * sem afetar o ranking semanal (MVPs da Semana).
 */
export function resetDailyBattleTikTokTitles(
  state: BattleTikTokMatchState,
): BattleTikTokMatchState {
  if (state.isShowcaseDemo) return state;

  const nextParticipants: Record<string, BattleTikTokParticipant> = {};
  for (const [k, p] of Object.entries(state.participants)) {
    nextParticipants[k] = {
      ...p,
      coinsArenaWins: 0,
      likesArenaWins: 0,
      x1Wins: 0,
    };
  }

  return {
    ...state,
    roundNumber: 1,
    participants: nextParticipants,
    coinsRankings: state.coinsRankings.map((row) => ({ ...row, x1Wins: 0 })),
    likesRankings: state.likesRankings.map((row) => ({ ...row, x1Wins: 0 })),
    topCoinsWinner: {
      userKey: 'none_coins',
      nickname: 'Aguardando',
      avatarUrl: null,
      wins: 0,
    },
    topLikesWinner: {
      userKey: 'none_likes',
      nickname: 'Aguardando',
      avatarUrl: null,
      wins: 0,
    },
    roundCoinsChampionUserKey: null,
    roundLikesChampionUserKey: null,
    roundCoinsChampion: null,
    roundLikesChampion: null,
    liveMetrics: {
      ...state.liveMetrics,
      biggestGift: null,
      biggestCombo: null,
    },
  };
}

/**
 * Seleciona ou atualiza sempre os 2 primeiros colocados da rodada na Arena X1
 * (1º colocado contra 2º colocado pelo placar da rodada atual), preservando o lado
 * de quem já estava na arena para manter a continuidade visual da barra e da virada.
 */
function toDuelFighter(p: BattleTikTokParticipant, score: number): BattleTikTokDuelFighter {
  return {
    userKey: p.userKey,
    uniqueId: p.uniqueId,
    nickname: p.nickname,
    avatarUrl: p.avatarUrl,
    score,
    firstSeenAt: p.firstSeenAt,
    seniorityOrder: p.seniorityOrder,
  };
}

/**
 * Seleciona ou atualiza sempre os 2 primeiros colocados da rodada na Arena X1
 * (1º colocado contra 2º colocado pelo placar da rodada atual; em caso de igualdade,
 * prevalece o participante mais antigo), preservando o lado de quem já estava na arena.
 */
function reconcileArenaDuelFromParticipants(
  currentArena: BattleTikTokArenaDuel,
  participants: Record<string, BattleTikTokParticipant>,
  roundMetric: 'roundCoins' | 'roundLikes',
  _totalMetric: 'totalCoins' | 'totalLikes',
  defaultLeftLabel: string,
  defaultRightLabel: string,
  preferredSideForNewSolo?: 'left' | 'right',
): BattleTikTokArenaDuel {
  const activeContenders = Object.values(participants)
    .filter((p) => p[roundMetric] > 0)
    .map((p) => ({
      participant: p,
      score: p[roundMetric],
    }))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      // Critério definitivo de desempate: participante mais antigo vence
      return compareParticipantSeniority(a.participant, b.participant);
    });

  if (activeContenders.length === 0) {
    return currentArena;
  }

  const top1 = activeContenders[0];
  const top2 = activeContenders[1] ?? null;

  const curLeftKey = currentArena.fighterLeft.userKey;
  const curRightKey = currentArena.fighterRight.userKey;

  let nextLeft: BattleTikTokDuelFighter;
  let nextRight: BattleTikTokDuelFighter;

  if (!top2) {
    // Apenas 1 competidor pontuou até agora na rodada
    const placeRight =
      curRightKey === top1.participant.userKey ||
      (curLeftKey.startsWith('slot_') && preferredSideForNewSolo === 'right');

    if (placeRight) {
      nextLeft = {
        userKey: 'slot_left',
        uniqueId: 'aguardando',
        nickname: defaultLeftLabel,
        avatarUrl: null,
        score: 0,
      };
      nextRight = toDuelFighter(top1.participant, top1.score);
    } else {
      nextLeft = toDuelFighter(top1.participant, top1.score);
      nextRight = {
        userKey: 'slot_right',
        uniqueId: 'aguardando',
        nickname: defaultRightLabel,
        avatarUrl: null,
        score: 0,
      };
    }
  } else {
    // Competição sempre do 1º contra o 2º da rodada, preservando o lado de quem já estava no duelo
    const top1IsRight = curRightKey === top1.participant.userKey;
    const top2IsLeft = curLeftKey === top2.participant.userKey;

    if (top1IsRight || top2IsLeft) {
      nextLeft = toDuelFighter(top2.participant, top2.score);
      nextRight = toDuelFighter(top1.participant, top1.score);
    } else {
      nextLeft = toDuelFighter(top1.participant, top1.score);
      nextRight = toDuelFighter(top2.participant, top2.score);
    }
  }

  const force = computeDisputeForce(nextLeft.score, nextRight.score);
  return {
    ...currentArena,
    fighterLeft: nextLeft,
    fighterRight: nextRight,
    leftPct: force.leftPct,
    rightPct: force.rightPct,
  };
}

export function createEmptyBattleTikTokState(
  durationSec: BattleTikTokRoundDurationSec = DEFAULT_BATTLE_TIKTOK_DURATION_SEC,
): BattleTikTokMatchState {
  return {
    gameTitle: 'BATLE TIK TOK',
    roundNumber: 1,
    phase: 'active',
    isShowcaseDemo: false,
    roundDurationMs: durationSec * 1000,
    remainingMs: durationSec * 1000,
    celebrationRemainingMs: 0,
    roundSummary: null,
    participants: {},
    coinsRankings: [],
    likesRankings: [],
    previousCoinsRanks: {},
    previousLikesRanks: {},
    arenaCoins: {
      fighterLeft: {
        userKey: 'slot_a',
        uniqueId: 'jogador_a',
        nickname: 'JOGADOR A',
        avatarUrl: null,
        score: 0,
      },
      fighterRight: {
        userKey: 'slot_b',
        uniqueId: 'jogador_b',
        nickname: 'JOGADOR B',
        avatarUrl: null,
        score: 0,
      },
      leftPct: 50,
      rightPct: 50,
      lastWinnerUserKey: null,
      lastWinnerName: null,
      lastWinningScore: 0,
    },
    arenaLikes: {
      fighterLeft: {
        userKey: 'slot_c',
        uniqueId: 'jogador_c',
        nickname: 'JOGADOR C',
        avatarUrl: null,
        score: 0,
      },
      fighterRight: {
        userKey: 'slot_d',
        uniqueId: 'jogador_d',
        nickname: 'JOGADOR D',
        avatarUrl: null,
        score: 0,
      },
      leftPct: 50,
      rightPct: 50,
      lastWinnerUserKey: null,
      lastWinnerName: null,
      lastWinningScore: 0,
    },
    topCoinsWinner: {
      userKey: 'none_coins',
      nickname: 'Aguardando',
      avatarUrl: null,
      wins: 0,
    },
    topLikesWinner: {
      userKey: 'none_likes',
      nickname: 'Aguardando',
      avatarUrl: null,
      wins: 0,
    },
    roundCoinsChampionUserKey: null,
    roundLikesChampionUserKey: null,
    liveMetrics: {
      likesCount: 0,
      giftsCount: 0,
      followersCount: 0,
      sharesCount: 0,
      entriesCount: 0,
      biggestGift: null,
      biggestCombo: null,
    },
  };
}

/**
 * Cria o estado de demonstração fiel aos dados de referência do layout
 * (25 vitórias Maior Wins Moedas, 18 vitórias Maior Wins Likes, 05:00 temporizador,
 * Arena 3A: Jogador A 1.250 vs Jogador B 980 [56% x 44%],
 * Arena 3B: Jogador C 8.400 vs Jogador D 6.200 [58% x 42%],
 * e Top 10 Moedas + Top 10 Likes com estatística X1 unificada).
 * Assim que um evento real da Live chegar via syncBattleTikTokServerRankings,
 * o estado de demonstração é substituído automaticamente pelos espectadores reais da Live.
 */
export function createShowcaseBattleTikTokState(
  durationSec: BattleTikTokRoundDurationSec = DEFAULT_BATTLE_TIKTOK_DURATION_SEC,
): BattleTikTokMatchState {
  const now = Date.now();
  const participants: Record<string, BattleTikTokParticipant> = {};
  const initialDeltas: Record<string, number> = {};

  const showcaseNames: Record<number, string> = {
    1: 'JOGADOR A',
    2: 'JOGADOR B',
    3: 'JOGADOR C',
    4: 'JOGADOR D',
  };

  const showcaseRoundCoins: Record<number, number> = {
    1: 1250,
    2: 980,
    3: 900,
    4: 800,
    5: 700,
    6: 600,
    7: 500,
    8: 400,
    9: 300,
    10: 200,
  };
  const showcaseRoundLikes: Record<number, number> = {
    1: 5800,
    2: 5200,
    3: 8400,
    4: 6200,
    5: 4600,
    6: 4000,
    7: 3400,
    8: 2800,
    9: 2200,
    10: 1600,
  };

  for (let i = 1; i <= 10; i++) {
    const key = `jogador_${i}`;
    const x1 = 11 - i; // 10..1
    const coinsScore = showcaseRoundCoins[i];
    const likesScore = showcaseRoundLikes[i];
    const displayName = showcaseNames[i] ?? `Jogador ${i}`;
    const firstSeenAt = now - (11 - i) * 1000;
    participants[key] = {
      userKey: key,
      uniqueId: key,
      nickname: displayName,
      avatarUrl: null,
      totalCoins: coinsScore,
      totalLikes: likesScore,
      roundBaselineCoins: 0,
      roundBaselineLikes: 0,
      roundCoins: coinsScore,
      roundLikes: likesScore,
      lastServerCoins: 0,
      lastServerLikes: 0,
      coinsArenaWins:
        i === 1 ? 25 : i === 4 ? 5 : i === 2 ? 3 : Math.min(2, Math.ceil(x1 / 4)),
      likesArenaWins:
        i === 2 ? 18 : i === 3 ? 6 : i === 1 ? 2 : Math.min(2, Math.floor(x1 / 4)),
      x1Wins: x1,
      firstSeenAt,
      seniorityOrder: i,
      lastUpdatedAt: firstSeenAt,
    };
    initialDeltas[key] = 0;
  }

  const fighterA: BattleTikTokDuelFighter = toDuelFighter(participants['jogador_1'], 1250);
  const fighterB: BattleTikTokDuelFighter = toDuelFighter(participants['jogador_2'], 980);
  const coinsForce = computeDisputeForce(fighterA.score, fighterB.score);

  const fighterC: BattleTikTokDuelFighter = toDuelFighter(participants['jogador_3'], 8400);
  const fighterD: BattleTikTokDuelFighter = toDuelFighter(participants['jogador_4'], 6200);
  const likesForce = computeDisputeForce(fighterC.score, fighterD.score);

  const coinsBuilt = buildRankingsForMetric(participants, 'roundCoins', {}, [], initialDeltas);
  const likesBuilt = buildRankingsForMetric(participants, 'roundLikes', {}, [], initialDeltas);

  const prevCoinsRanks: Record<string, number> = {};
  const prevLikesRanks: Record<string, number> = {};
  for (const row of coinsBuilt.rows) {
    prevCoinsRanks[row.userKey] = row.rank;
  }
  for (const row of likesBuilt.rows) {
    prevLikesRanks[row.userKey] = row.rank;
  }

  return {
    gameTitle: 'BATLE TIK TOK',
    roundNumber: 1,
    phase: 'active',
    isShowcaseDemo: true,
    roundDurationMs: durationSec * 1000,
    remainingMs: durationSec * 1000,
    celebrationRemainingMs: 0,
    roundSummary: null,
    participants,
    coinsRankings: coinsBuilt.rows,
    likesRankings: likesBuilt.rows,
    previousCoinsRanks: prevCoinsRanks,
    previousLikesRanks: prevLikesRanks,
    arenaCoins: {
      fighterLeft: fighterA,
      fighterRight: fighterB,
      leftPct: coinsForce.leftPct,
      rightPct: coinsForce.rightPct,
      lastWinnerUserKey: null,
      lastWinnerName: null,
      lastWinningScore: 0,
    },
    arenaLikes: {
      fighterLeft: fighterC,
      fighterRight: fighterD,
      leftPct: likesForce.leftPct,
      rightPct: likesForce.rightPct,
      lastWinnerUserKey: null,
      lastWinnerName: null,
      lastWinningScore: 0,
    },
    topCoinsWinner: {
      userKey: 'jogador_1',
      nickname: 'JOGADOR A',
      avatarUrl: null,
      wins: 25,
    },
    topLikesWinner: {
      userKey: 'jogador_2',
      nickname: 'JOGADOR B',
      avatarUrl: null,
      wins: 18,
    },
    roundCoinsChampionUserKey: 'jogador_4',
    roundLikesChampionUserKey: 'jogador_3',
    roundCoinsChampion: {
      userKey: 'jogador_4',
      nickname: 'JOGADOR D',
      avatarUrl: null,
      wins: 5,
    },
    roundLikesChampion: {
      userKey: 'jogador_3',
      nickname: 'JOGADOR C',
      avatarUrl: null,
      wins: 6,
    },
    liveMetrics: {
      likesCount: 45200,
      giftsCount: 184,
      followersCount: 62,
      sharesCount: 49,
      entriesCount: 318,
      biggestGift: {
        userKey: 'jogador_1',
        nickname: 'JOGADOR A',
        avatarUrl: null,
        giftName: 'Leão',
        giftImageUrl: null,
        coins: 1250,
      },
      biggestCombo: {
        userKey: 'jogador_2',
        nickname: 'JOGADOR B',
        avatarUrl: null,
        giftName: 'Rosa',
        giftImageUrl: null,
        comboCount: 99,
      },
    },
  };
}

/**
 * Sincroniza continuamente os rankings reais do servidor TikTok Live (`coinRankings` e `likeRankings`)
 * com o estado do Batle Tik Tok:
 * - Se o estado ainda estava em modo demonstração (`isShowcaseDemo: true`) e dados reais chegam da Live,
 *   limpa automaticamente os dados fictícios para que espectadores reais com qualquer quantidade de
 *   moedas/curtidas assumam imediatamente as Arenas 3A e 3B e as tabelas TOP 10.
 * - Atualiza `totalCoins`, `roundCoins`, `totalLikes`, `roundLikes`, as Arenas 3A e 3B,
 *   e os rankings TOP 10 MOEDAS e TOP 10 LIKES mantendo `x1Wins` unificado por participante.
 */
export function syncBattleTikTokServerRankings(
  state: BattleTikTokMatchState,
  params: {
    coinRankings: readonly CoinRankingEntry[];
    likeRankings: readonly LikeRankingEntry[];
    isLiveConnected?: boolean;
    nowMs?: number;
  },
): BattleTikTokMatchState {
  const hasRealServerData =
    params.coinRankings.length > 0 || params.likeRankings.length > 0;

  if (!hasRealServerData && !params.isLiveConnected) {
    return state;
  }

  const now = params.nowMs ?? Date.now();
  const durationSec = Math.round(state.roundDurationMs / 1000) as BattleTikTokRoundDurationSec;

  // Se estava com dados de demonstração e a Live conectou ou enviou rankings reais, limpa o demo
  const baseState = state.isShowcaseDemo
    ? {
        ...createEmptyBattleTikTokState(durationSec),
        roundNumber: state.roundNumber,
        remainingMs: state.remainingMs,
      }
    : state;

  if (!hasRealServerData) {
    return baseState;
  }

  const nextParticipants: Record<string, BattleTikTokParticipant> = {
    ...baseState.participants,
  };

  let nextSeniorityOrder = getMaxSeniorityOrder(nextParticipants);
  let changed = baseState !== state;

  for (const entry of params.coinRankings) {
    const serverCoins = Math.max(0, Math.round(entry.coins || entry.sessionCoins || 0));
    if (serverCoins <= 0) continue;
    const key = entry.userKey?.startsWith('id:')
      ? entry.userKey
      : normalizeParticipantKey(entry.uniqueId || entry.userKey, entry.nickname);
    const existing = nextParticipants[key];

    if (!existing) {
      changed = true;
      nextSeniorityOrder += 1;
      const uid = entry.uniqueId?.trim() || key;
      const seenAt = entry.lastUpdatedAt && entry.lastUpdatedAt > 0 ? entry.lastUpdatedAt : now;
      nextParticipants[key] = {
        userKey: key,
        uniqueId: uid,
        nickname: resolveParticipantDisplayName({
          incomingNickname: entry.nickname,
          incomingUniqueId: uid,
          userKey: key,
        }),
        avatarUrl: entry.avatarUrl ?? null,
        totalCoins: serverCoins,
        totalLikes: 0,
        roundBaselineCoins: baseState.phase === 'celebration' ? serverCoins : 0,
        roundBaselineLikes: 0,
        roundCoins: baseState.phase === 'celebration' ? 0 : serverCoins,
        roundLikes: 0,
        lastServerCoins: serverCoins,
        lastServerLikes: 0,
        unreconciledWsCoins: 0,
        unreconciledWsLikes: 0,
        coinsArenaWins: 0,
        likesArenaWins: 0,
        x1Wins: 0,
        firstSeenAt: seenAt,
        seniorityOrder: nextSeniorityOrder,
        lastUpdatedAt: seenAt,
      };
    } else {
      const serverResetCoins =
        existing.lastServerCoins > 0 && serverCoins < existing.lastServerCoins;
      const serverDeltaCoins = serverResetCoins
        ? serverCoins
        : Math.max(0, serverCoins - existing.lastServerCoins);
      const pendingWsCoins = existing.unreconciledWsCoins ?? 0;
      const extraMissingCoins = Math.max(0, serverDeltaCoins - pendingWsCoins);
      const nextUnreconciledWsCoins = Math.max(0, pendingWsCoins - serverDeltaCoins);

      const nextTotalCoins = existing.totalCoins + extraMissingCoins;
      const nextRoundBaselineCoins =
        baseState.phase === 'celebration'
          ? Math.max(existing.roundBaselineCoins, nextTotalCoins)
          : existing.roundBaselineCoins;
      const nextRoundCoins =
        baseState.phase === 'celebration'
          ? 0
          : Math.max(existing.roundCoins, nextTotalCoins - nextRoundBaselineCoins);
      const nextAvatar = entry.avatarUrl || existing.avatarUrl;
      const nextUid = entry.uniqueId?.trim() || existing.uniqueId;
      const nextNickname = resolveParticipantDisplayName({
        incomingNickname: entry.nickname,
        incomingUniqueId: nextUid,
        existingNickname: existing.nickname,
        existingUniqueId: existing.uniqueId,
        userKey: key,
      });
      const nextLastServerCoins =
        serverResetCoins || serverCoins > existing.lastServerCoins
          ? serverCoins
          : existing.lastServerCoins;
      if (
        nextTotalCoins !== existing.totalCoins ||
        nextRoundCoins !== existing.roundCoins ||
        nextRoundBaselineCoins !== existing.roundBaselineCoins ||
        nextLastServerCoins !== existing.lastServerCoins ||
        nextUnreconciledWsCoins !== pendingWsCoins ||
        nextAvatar !== existing.avatarUrl ||
        nextNickname !== existing.nickname
      ) {
        changed = true;
        nextParticipants[key] = {
          ...existing,
          uniqueId: nextUid,
          nickname: nextNickname,
          avatarUrl: nextAvatar,
          totalCoins: nextTotalCoins,
          roundBaselineCoins: nextRoundBaselineCoins,
          roundCoins: nextRoundCoins,
          lastServerCoins: nextLastServerCoins,
          unreconciledWsCoins: nextUnreconciledWsCoins,
          lastUpdatedAt: Math.max(existing.lastUpdatedAt, entry.lastUpdatedAt || now),
        };
      }
    }
  }

  for (const entry of params.likeRankings) {
    const serverLikes = Math.max(0, Math.round(entry.likeCount || 0));
    if (serverLikes <= 0) continue;
    const key = entry.userKey?.startsWith('id:')
      ? entry.userKey
      : normalizeParticipantKey(entry.uniqueId || entry.userKey, entry.nickname);
    const existing = nextParticipants[key];

    if (!existing) {
      changed = true;
      nextSeniorityOrder += 1;
      const uid = entry.uniqueId?.trim() || key;
      const seenAt = entry.lastUpdatedAt && entry.lastUpdatedAt > 0 ? entry.lastUpdatedAt : now;
      nextParticipants[key] = {
        userKey: key,
        uniqueId: uid,
        nickname: resolveParticipantDisplayName({
          incomingNickname: entry.nickname,
          incomingUniqueId: uid,
          userKey: key,
        }),
        avatarUrl: entry.avatarUrl ?? null,
        totalCoins: 0,
        totalLikes: serverLikes,
        roundBaselineCoins: 0,
        roundBaselineLikes: baseState.phase === 'celebration' ? serverLikes : 0,
        roundCoins: 0,
        roundLikes: baseState.phase === 'celebration' ? 0 : serverLikes,
        lastServerCoins: 0,
        lastServerLikes: serverLikes,
        unreconciledWsCoins: 0,
        unreconciledWsLikes: 0,
        coinsArenaWins: 0,
        likesArenaWins: 0,
        x1Wins: 0,
        firstSeenAt: seenAt,
        seniorityOrder: nextSeniorityOrder,
        lastUpdatedAt: seenAt,
      };
    } else {
      const serverResetLikes =
        existing.lastServerLikes > 0 && serverLikes < existing.lastServerLikes;
      const serverDeltaLikes = serverResetLikes
        ? serverLikes
        : Math.max(0, serverLikes - existing.lastServerLikes);
      const pendingWsLikes = existing.unreconciledWsLikes ?? 0;
      const extraMissingLikes = Math.max(0, serverDeltaLikes - pendingWsLikes);
      const nextUnreconciledWsLikes = Math.max(0, pendingWsLikes - serverDeltaLikes);

      const nextTotalLikes = existing.totalLikes + extraMissingLikes;
      const nextRoundBaselineLikes =
        baseState.phase === 'celebration'
          ? Math.max(existing.roundBaselineLikes, nextTotalLikes)
          : existing.roundBaselineLikes;
      const nextRoundLikes =
        baseState.phase === 'celebration'
          ? 0
          : Math.max(existing.roundLikes, nextTotalLikes - nextRoundBaselineLikes);
      const nextAvatar = entry.avatarUrl || existing.avatarUrl;
      const nextUid = entry.uniqueId?.trim() || existing.uniqueId;
      const nextNickname = resolveParticipantDisplayName({
        incomingNickname: entry.nickname,
        incomingUniqueId: nextUid,
        existingNickname: existing.nickname,
        existingUniqueId: existing.uniqueId,
        userKey: key,
      });
      const nextLastServerLikes =
        serverResetLikes || serverLikes > existing.lastServerLikes
          ? serverLikes
          : existing.lastServerLikes;
      if (
        nextTotalLikes !== existing.totalLikes ||
        nextRoundLikes !== existing.roundLikes ||
        nextRoundBaselineLikes !== existing.roundBaselineLikes ||
        nextLastServerLikes !== existing.lastServerLikes ||
        nextUnreconciledWsLikes !== pendingWsLikes ||
        nextAvatar !== existing.avatarUrl ||
        nextNickname !== existing.nickname
      ) {
        changed = true;
        nextParticipants[key] = {
          ...existing,
          uniqueId: nextUid,
          nickname: nextNickname,
          avatarUrl: nextAvatar,
          totalLikes: nextTotalLikes,
          roundBaselineLikes: nextRoundBaselineLikes,
          roundLikes: nextRoundLikes,
          lastServerLikes: nextLastServerLikes,
          unreconciledWsLikes: nextUnreconciledWsLikes,
          lastUpdatedAt: Math.max(existing.lastUpdatedAt, entry.lastUpdatedAt || now),
        };
      }
    }
  }

  if (!changed) {
    return baseState;
  }

  // Enquanto o resumo da rodada está na tela, preserva as tabelas e arenas zeradas
  if (baseState.phase === 'celebration') {
    return {
      ...baseState,
      participants: nextParticipants,
    };
  }

  const coinsBuilt = buildRankingsForMetric(
    nextParticipants,
    'roundCoins',
    baseState.previousCoinsRanks,
    baseState.coinsRankings,
  );
  const likesBuilt = buildRankingsForMetric(
    nextParticipants,
    'roundLikes',
    baseState.previousLikesRanks,
    baseState.likesRankings,
  );

  const nextArenaCoins = reconcileArenaDuelFromParticipants(
    baseState.arenaCoins,
    nextParticipants,
    'roundCoins',
    'totalCoins',
    'JOGADOR A',
    'JOGADOR B',
  );
  const nextArenaLikes = reconcileArenaDuelFromParticipants(
    baseState.arenaLikes,
    nextParticipants,
    'roundLikes',
    'totalLikes',
    'JOGADOR C',
    'JOGADOR D',
  );

  const champions = computeHeaderChampions(
    nextParticipants,
    baseState.topCoinsWinner,
    baseState.topLikesWinner,
    baseState.roundCoinsChampion,
    baseState.roundLikesChampion,
  );

  return {
    ...baseState,
    participants: nextParticipants,
    coinsRankings: coinsBuilt.rows,
    likesRankings: likesBuilt.rows,
    previousCoinsRanks: coinsBuilt.nextRankMap,
    previousLikesRanks: likesBuilt.nextRankMap,
    arenaCoins: nextArenaCoins,
    arenaLikes: nextArenaLikes,
    topCoinsWinner: champions.topCoinsWinner,
    topLikesWinner: champions.topLikesWinner,
    roundCoinsChampion: champions.roundCoinsChampion,
    roundLikesChampion: champions.roundLikesChampion,
    roundCoinsChampionUserKey: champions.roundCoinsChampionUserKey,
    roundLikesChampionUserKey: champions.roundLikesChampionUserKey,
  };
}

function updateArenaDuelForMetric(
  currentArena: BattleTikTokArenaDuel,
  participants: Record<string, BattleTikTokParticipant>,
  _updatedParticipant: BattleTikTokParticipant,
  _addedScore: number,
  roundMetric: 'roundCoins' | 'roundLikes',
  totalMetric: 'totalCoins' | 'totalLikes',
  defaultLeftLabel: string,
  defaultRightLabel: string,
  targetSide?: 'left' | 'right',
): BattleTikTokArenaDuel {
  return reconcileArenaDuelFromParticipants(
    currentArena,
    participants,
    roundMetric,
    totalMetric,
    defaultLeftLabel,
    defaultRightLabel,
    targetSide,
  );
}

/**
 * Processa presentes e moedas em tempo real:
 * - Atualiza pontuação e barra da Arena 3A — Moedas
 * - Atualiza o ranking TOP 10 MOEDAS e preserva a estatística X1 unificada nos dois rankings
 * - NÃO altera a Arena 3B — Curtidas (batalhas independentes)
 */
export function processBattleTikTokCoinEvent(
  state: BattleTikTokMatchState,
  payload: {
    uniqueId?: string | null;
    nickname?: string | null;
    userId?: string | null;
    avatarUrl?: string | null;
    coins: number;
    /** Valor unitário de 1 único presente em moedas (sem multiplicar pelo combo) */
    unitCoins?: number;
    giftName?: string | null;
    giftImageUrl?: string | null;
    comboCount?: number;
    giftCountDelta?: number;
    targetSide?: 'left' | 'right';
    isRealLiveEvent?: boolean;
    nowMs?: number;
  },
): BattleTikTokMatchState {
  const coins = Math.max(0, Math.round(payload.coins));
  if (coins <= 0) return state;

  const durationSec = Math.round(state.roundDurationMs / 1000) as BattleTikTokRoundDurationSec;
  const baseState =
    payload.isRealLiveEvent && state.isShowcaseDemo
      ? {
          ...createEmptyBattleTikTokState(durationSec),
          roundNumber: state.roundNumber,
          remainingMs: state.remainingMs,
        }
      : state;

  const now = payload.nowMs ?? Date.now();
  const userKey = normalizeParticipantKey(payload.uniqueId, payload.nickname, payload.userId);
  const existing = baseState.participants[userKey];
  const nextSeniorityOrder = existing
    ? existing.seniorityOrder
    : getMaxSeniorityOrder(baseState.participants) + 1;
  const isCelebration = baseState.phase === 'celebration';

  const updatedParticipant: BattleTikTokParticipant = existing
    ? {
        ...existing,
        uniqueId: payload.uniqueId?.trim() || existing.uniqueId,
        nickname: resolveParticipantDisplayName({
          incomingNickname: payload.nickname,
          incomingUniqueId: payload.uniqueId,
          existingNickname: existing.nickname,
          existingUniqueId: existing.uniqueId,
          userKey,
        }),
        avatarUrl: payload.avatarUrl ?? existing.avatarUrl,
        totalCoins: existing.totalCoins + coins,
        roundBaselineCoins: isCelebration
          ? existing.totalCoins + coins
          : existing.roundBaselineCoins,
        roundCoins: isCelebration ? 0 : existing.roundCoins + coins,
        unreconciledWsCoins: payload.isRealLiveEvent
          ? (existing.unreconciledWsCoins ?? 0) + coins
          : (existing.unreconciledWsCoins ?? 0),
        lastUpdatedAt: now,
      }
    : {
        userKey,
        uniqueId: payload.uniqueId?.trim() || userKey,
        nickname: resolveParticipantDisplayName({
          incomingNickname: payload.nickname,
          incomingUniqueId: payload.uniqueId,
          userKey,
        }),
        avatarUrl: payload.avatarUrl ?? null,
        totalCoins: coins,
        totalLikes: 0,
        roundBaselineCoins: isCelebration ? coins : 0,
        roundBaselineLikes: 0,
        roundCoins: isCelebration ? 0 : coins,
        roundLikes: 0,
        lastServerCoins: 0,
        lastServerLikes: 0,
        unreconciledWsCoins: payload.isRealLiveEvent ? coins : 0,
        unreconciledWsLikes: 0,
        coinsArenaWins: 0,
        likesArenaWins: 0,
        x1Wins: 0,
        firstSeenAt: now,
        seniorityOrder: nextSeniorityOrder,
        lastUpdatedAt: now,
      };

  const nextParticipants = {
    ...baseState.participants,
    [userKey]: updatedParticipant,
  };

  const giftCountDelta = Math.max(1, Math.round(payload.giftCountDelta ?? 1));
  const comboCount = Math.max(1, Math.round(payload.comboCount ?? giftCountDelta));
  const singleGiftCoins = Math.max(
    1,
    Math.round(
      typeof payload.unitCoins === 'number' && Number.isFinite(payload.unitCoins) && payload.unitCoins > 0
        ? payload.unitCoins
        : coins / giftCountDelta,
    ),
  );
  const cleanGiftName = payload.giftName?.trim() || 'Presente';
  const cleanGiftImg = payload.giftImageUrl ?? null;
  const prevMetrics = baseState.liveMetrics;
  const nextBiggestGift =
    !prevMetrics.biggestGift || singleGiftCoins > prevMetrics.biggestGift.coins
      ? {
          userKey: updatedParticipant.userKey,
          nickname: updatedParticipant.nickname,
          avatarUrl: updatedParticipant.avatarUrl,
          giftName: cleanGiftName,
          giftImageUrl: cleanGiftImg,
          coins: singleGiftCoins,
        }
      : prevMetrics.biggestGift;
  const nextBiggestCombo =
    !prevMetrics.biggestCombo || comboCount > prevMetrics.biggestCombo.comboCount
      ? {
          userKey: updatedParticipant.userKey,
          nickname: updatedParticipant.nickname,
          avatarUrl: updatedParticipant.avatarUrl,
          giftName: cleanGiftName,
          giftImageUrl: cleanGiftImg,
          comboCount,
        }
      : prevMetrics.biggestCombo;

  const nextLiveMetrics: BattleTikTokLiveMetrics = {
    ...prevMetrics,
    giftsCount: prevMetrics.giftsCount + giftCountDelta,
    biggestGift: nextBiggestGift,
    biggestCombo: nextBiggestCombo,
  };

  if (isCelebration) {
    return {
      ...baseState,
      participants: nextParticipants,
      liveMetrics: nextLiveMetrics,
    };
  }

  const nextArenaCoins = updateArenaDuelForMetric(
    baseState.arenaCoins,
    nextParticipants,
    updatedParticipant,
    coins,
    'roundCoins',
    'totalCoins',
    'JOGADOR A',
    'JOGADOR B',
    payload.targetSide,
  );

  const coinsBuilt = buildRankingsForMetric(
    nextParticipants,
    'roundCoins',
    baseState.previousCoinsRanks,
    baseState.coinsRankings,
  );

  const syncedLikesRankings = baseState.likesRankings.map((row) => {
    const p = nextParticipants[row.userKey];
    return p
      ? { ...row, nickname: p.nickname, uniqueId: p.uniqueId, avatarUrl: p.avatarUrl, x1Wins: p.x1Wins }
      : row;
  });

  return {
    ...baseState,
    participants: nextParticipants,
    coinsRankings: coinsBuilt.rows,
    likesRankings: syncedLikesRankings,
    previousCoinsRanks: coinsBuilt.nextRankMap,
    arenaCoins: nextArenaCoins,
    liveMetrics: nextLiveMetrics,
  };
}

/**
 * Processa curtidas em tempo real:
 * - Atualiza pontuação e barra da Arena 3B — Curtidas (independente da arena de moedas)
 * - Atualiza o ranking TOP 10 LIKES e preserva a estatística X1 unificada nos dois rankings
 */
export function processBattleTikTokLikeEvent(
  state: BattleTikTokMatchState,
  payload: {
    uniqueId?: string | null;
    nickname?: string | null;
    userId?: string | null;
    avatarUrl?: string | null;
    likes: number;
    targetSide?: 'left' | 'right';
    isRealLiveEvent?: boolean;
    nowMs?: number;
  },
): BattleTikTokMatchState {
  const likes = Math.max(0, Math.round(payload.likes));
  if (likes <= 0) return state;

  const durationSec = Math.round(state.roundDurationMs / 1000) as BattleTikTokRoundDurationSec;
  const baseState =
    payload.isRealLiveEvent && state.isShowcaseDemo
      ? {
          ...createEmptyBattleTikTokState(durationSec),
          roundNumber: state.roundNumber,
          remainingMs: state.remainingMs,
        }
      : state;

  const now = payload.nowMs ?? Date.now();
  const userKey = normalizeParticipantKey(payload.uniqueId, payload.nickname, payload.userId);
  const existing = baseState.participants[userKey];
  const nextSeniorityOrder = existing
    ? existing.seniorityOrder
    : getMaxSeniorityOrder(baseState.participants) + 1;
  const isCelebration = baseState.phase === 'celebration';

  const updatedParticipant: BattleTikTokParticipant = existing
    ? {
        ...existing,
        uniqueId: payload.uniqueId?.trim() || existing.uniqueId,
        nickname: resolveParticipantDisplayName({
          incomingNickname: payload.nickname,
          incomingUniqueId: payload.uniqueId,
          existingNickname: existing.nickname,
          existingUniqueId: existing.uniqueId,
          userKey,
        }),
        avatarUrl: payload.avatarUrl ?? existing.avatarUrl,
        totalLikes: existing.totalLikes + likes,
        roundBaselineLikes: isCelebration
          ? existing.totalLikes + likes
          : existing.roundBaselineLikes,
        roundLikes: isCelebration ? 0 : existing.roundLikes + likes,
        unreconciledWsLikes: payload.isRealLiveEvent
          ? (existing.unreconciledWsLikes ?? 0) + likes
          : (existing.unreconciledWsLikes ?? 0),
        lastUpdatedAt: now,
      }
    : {
        userKey,
        uniqueId: payload.uniqueId?.trim() || userKey,
        nickname: resolveParticipantDisplayName({
          incomingNickname: payload.nickname,
          incomingUniqueId: payload.uniqueId,
          userKey,
        }),
        avatarUrl: payload.avatarUrl ?? null,
        totalCoins: 0,
        totalLikes: likes,
        roundBaselineCoins: 0,
        roundBaselineLikes: isCelebration ? likes : 0,
        roundCoins: 0,
        roundLikes: isCelebration ? 0 : likes,
        lastServerCoins: 0,
        lastServerLikes: 0,
        unreconciledWsCoins: 0,
        unreconciledWsLikes: payload.isRealLiveEvent ? likes : 0,
        coinsArenaWins: 0,
        likesArenaWins: 0,
        x1Wins: 0,
        firstSeenAt: now,
        seniorityOrder: nextSeniorityOrder,
        lastUpdatedAt: now,
      };

  const nextParticipants = {
    ...baseState.participants,
    [userKey]: updatedParticipant,
  };

  if (isCelebration) {
    return {
      ...baseState,
      participants: nextParticipants,
      liveMetrics: {
        ...baseState.liveMetrics,
        likesCount: baseState.liveMetrics.likesCount + likes,
      },
    };
  }

  const nextArenaLikes = updateArenaDuelForMetric(
    baseState.arenaLikes,
    nextParticipants,
    updatedParticipant,
    likes,
    'roundLikes',
    'totalLikes',
    'JOGADOR C',
    'JOGADOR D',
    payload.targetSide,
  );

  const likesBuilt = buildRankingsForMetric(
    nextParticipants,
    'roundLikes',
    baseState.previousLikesRanks,
    baseState.likesRankings,
  );

  const syncedCoinsRankings = baseState.coinsRankings.map((row) => {
    const p = nextParticipants[row.userKey];
    return p
      ? { ...row, nickname: p.nickname, uniqueId: p.uniqueId, avatarUrl: p.avatarUrl, x1Wins: p.x1Wins }
      : row;
  });

  return {
    ...baseState,
    participants: nextParticipants,
    coinsRankings: syncedCoinsRankings,
    likesRankings: likesBuilt.rows,
    previousLikesRanks: likesBuilt.nextRankMap,
    arenaLikes: nextArenaLikes,
    liveMetrics: {
      ...baseState.liveMetrics,
      likesCount: baseState.liveMetrics.likesCount + likes,
    },
  };
}

/**
 * Processa eventos de seguidores, compartilhamentos e entradas na sala em tempo real.
 */
export function processBattleTikTokSocialOrMemberEvent(
  state: BattleTikTokMatchState,
  payload: {
    kind: 'follow' | 'share' | 'member';
    delta?: number;
    isRealLiveEvent?: boolean;
  },
): BattleTikTokMatchState {
  const delta = Math.max(1, Math.round(payload.delta ?? 1));
  const durationSec = Math.round(state.roundDurationMs / 1000) as BattleTikTokRoundDurationSec;
  const baseState =
    payload.isRealLiveEvent && state.isShowcaseDemo
      ? {
          ...createEmptyBattleTikTokState(durationSec),
          roundNumber: state.roundNumber,
          remainingMs: state.remainingMs,
        }
      : state;

  const prev = baseState.liveMetrics;
  return {
    ...baseState,
    liveMetrics: {
      ...prev,
      followersCount: payload.kind === 'follow' ? prev.followersCount + delta : prev.followersCount,
      sharesCount: payload.kind === 'share' ? prev.sharesCount + delta : prev.sharesCount,
      entriesCount: payload.kind === 'member' ? prev.entriesCount + delta : prev.entriesCount,
    },
  };
}

/**
 * Sincroniza as métricas ao vivo (Curtidas, Presentes, Seguidores, Compartilhamentos, Entradas,
 * Maior presente e Maior combo) com os snapshots do servidor TikTok Live sem regredir contadores locais.
 */
export function syncBattleTikTokLiveMetrics(
  state: BattleTikTokMatchState,
  params: {
    stats?: SessionStats | null;
    recentGifts?: readonly RecentGiftRecord[];
    maxLoveCombo?: HighestLoveComboRecord | null;
    isLiveConnected?: boolean;
  },
): BattleTikTokMatchState {
  const stats = params.stats;
  const recentGifts = params.recentGifts ?? [];
  const maxLoveCombo = params.maxLoveCombo ?? null;

  const hasLiveSignals = Boolean(
    params.isLiveConnected ||
      maxLoveCombo ||
      recentGifts.length > 0 ||
      (stats &&
        (stats.likeCount > 0 ||
          stats.totalLikeCount > 0 ||
          stats.giftCount > 0 ||
          stats.followCount > 0 ||
          stats.shareCount > 0 ||
          stats.memberCount > 0)),
  );

  if (!hasLiveSignals) {
    return state;
  }

  const durationSec = Math.round(state.roundDurationMs / 1000) as BattleTikTokRoundDurationSec;
  const baseState = state.isShowcaseDemo
    ? {
        ...createEmptyBattleTikTokState(durationSec),
        roundNumber: state.roundNumber,
        remainingMs: state.remainingMs,
      }
    : state;

  const prev = baseState.liveMetrics;
  let biggestGift = prev.biggestGift;
  let biggestCombo = prev.biggestCombo;

  for (const gift of recentGifts) {
    const giftRepeat = Math.max(1, Math.round(Number(gift.repeatCount) || 1));
    const totalDiamonds = Math.max(0, Math.round(Number(gift.diamondCount) || 0));
    // Maior presente considera estritamente 1 único presente em moedas (nunca soma de combo)
    const unitGiftCoins = totalDiamonds > 0 ? Math.max(1, Math.round(totalDiamonds / giftRepeat)) : 0;
    const senderUserKey = normalizeParticipantKey(gift.uniqueId, gift.nickname);
    const senderName = resolveParticipantDisplayName({
      incomingNickname: gift.nickname,
      incomingUniqueId: gift.uniqueId,
      userKey: senderUserKey,
    });
    const cleanGiftName = gift.giftName?.trim() || 'Presente';

    if (unitGiftCoins > 0 && (!biggestGift || unitGiftCoins > biggestGift.coins)) {
      biggestGift = {
        userKey: senderUserKey,
        nickname: senderName,
        avatarUrl: gift.avatarUrl ?? null,
        giftName: cleanGiftName,
        giftImageUrl: gift.giftImageUrl ?? null,
        coins: unitGiftCoins,
      };
    }
    if (!biggestCombo || giftRepeat > biggestCombo.comboCount) {
      biggestCombo = {
        userKey: senderUserKey,
        nickname: senderName,
        avatarUrl: gift.avatarUrl ?? null,
        giftName: cleanGiftName,
        giftImageUrl: gift.giftImageUrl ?? null,
        comboCount: giftRepeat,
      };
    }
  }

  if (maxLoveCombo && maxLoveCombo.comboCount > 0) {
    const comboCount = Math.max(1, Math.round(maxLoveCombo.comboCount));
    const comboUserKey = normalizeParticipantKey(maxLoveCombo.uniqueId, maxLoveCombo.nickname);
    const comboName = resolveParticipantDisplayName({
      incomingNickname: maxLoveCombo.nickname,
      incomingUniqueId: maxLoveCombo.uniqueId,
      userKey: comboUserKey,
    });
    if (!biggestCombo || comboCount > biggestCombo.comboCount) {
      biggestCombo = {
        userKey: comboUserKey,
        nickname: comboName,
        avatarUrl: maxLoveCombo.avatarUrl ?? null,
        giftName: maxLoveCombo.giftName?.trim() || 'Combo',
        giftImageUrl: maxLoveCombo.giftImageUrl ?? null,
        comboCount,
      };
    }
    const totalComboDiamonds = Math.max(0, Math.round(Number(maxLoveCombo.diamondCount) || 0));
    const unitComboCoins =
      totalComboDiamonds > 0 ? Math.max(1, Math.round(totalComboDiamonds / comboCount)) : 0;
    if (unitComboCoins > 0 && (!biggestGift || unitComboCoins > biggestGift.coins)) {
      biggestGift = {
        userKey: comboUserKey,
        nickname: comboName,
        avatarUrl: maxLoveCombo.avatarUrl ?? null,
        giftName: maxLoveCombo.giftName?.trim() || 'Presente',
        giftImageUrl: maxLoveCombo.giftImageUrl ?? null,
        coins: unitComboCoins,
      };
    }
  }

  const nextMetrics: BattleTikTokLiveMetrics = {
    likesCount: Math.max(
      prev.likesCount,
      Math.round(Number(stats?.likeCount ?? 0)),
      Math.round(Number(stats?.totalLikeCount ?? 0)),
    ),
    giftsCount: Math.max(prev.giftsCount, Math.round(Number(stats?.giftCount ?? 0))),
    followersCount: Math.max(prev.followersCount, Math.round(Number(stats?.followCount ?? 0))),
    sharesCount: Math.max(prev.sharesCount, Math.round(Number(stats?.shareCount ?? 0))),
    entriesCount: Math.max(prev.entriesCount, Math.round(Number(stats?.memberCount ?? 0))),
    biggestGift,
    biggestCombo,
  };

  const unchanged =
    !state.isShowcaseDemo &&
    nextMetrics.likesCount === prev.likesCount &&
    nextMetrics.giftsCount === prev.giftsCount &&
    nextMetrics.followersCount === prev.followersCount &&
    nextMetrics.sharesCount === prev.sharesCount &&
    nextMetrics.entriesCount === prev.entriesCount &&
    nextMetrics.biggestGift === prev.biggestGift &&
    nextMetrics.biggestCombo === prev.biggestCombo;

  if (unchanged) return state;

  return {
    ...baseState,
    liveMetrics: nextMetrics,
  };
}

/**
 * Resolve o vencedor definitivo de uma arena X1 aplicando a regra:
 * - Não pode existir empate nas batalhas: sempre haverá um vencedor se houver participante real.
 * - Maior pontuação total vence.
 * - Se os dois participantes terminarem com exatamente a mesma pontuação, o participante mais antigo vence.
 * - A antiguidade é o único critério de desempate.
 */
export function resolveArenaDuelWinner(
  arena: BattleTikTokArenaDuel,
  participants: Record<string, BattleTikTokParticipant>,
  roundMetric: 'roundCoins' | 'roundLikes',
): BattleTikTokDuelFighter | null {
  const left = arena.fighterLeft;
  const right = arena.fighterRight;
  const leftReal = !isPlaceholderUserKey(left.userKey);
  const rightReal = !isPlaceholderUserKey(right.userKey);

  if (leftReal && !rightReal) {
    return left;
  }
  if (rightReal && !leftReal) {
    return right;
  }
  if (leftReal && rightReal) {
    if (left.score > right.score) return left;
    if (right.score > left.score) return right;

    // Pontuação idêntica: vence estritamente o participante mais antigo
    const pLeft = participants[left.userKey];
    const pRight = participants[right.userKey];
    const cmp = compareParticipantSeniority(
      {
        userKey: left.userKey,
        firstSeenAt: pLeft?.firstSeenAt ?? left.firstSeenAt ?? Number.MAX_SAFE_INTEGER,
        seniorityOrder: pLeft?.seniorityOrder ?? left.seniorityOrder ?? Number.MAX_SAFE_INTEGER,
      },
      {
        userKey: right.userKey,
        firstSeenAt: pRight?.firstSeenAt ?? right.firstSeenAt ?? Number.MAX_SAFE_INTEGER,
        seniorityOrder: pRight?.seniorityOrder ?? right.seniorityOrder ?? Number.MAX_SAFE_INTEGER,
      },
    );
    return cmp <= 0 ? left : right;
  }

  // Caso ambos os slots estejam vazios no card, verifica se existe algum participante com pontuação na categoria nesta rodada
  const realParticipants = Object.values(participants).filter(
    (p) => !isPlaceholderUserKey(p.userKey) && p[roundMetric] > 0,
  );
  if (realParticipants.length === 0) {
    return null;
  }
  const sorted = [...realParticipants].sort((a, b) => {
    if (b[roundMetric] !== a[roundMetric]) return b[roundMetric] - a[roundMetric];
    return compareParticipantSeniority(a, b);
  });
  const best = sorted[0];
  return toDuelFighter(best, best[roundMetric]);
}

/**
 * Encerra a rodada X1 ao final do temporizador (ou acionamento manual):
 * - Não permite empate: maior pontuação vence; em igualdade, o participante mais antigo vence.
 * - Captura o resumo da rodada (vencedor de Moedas, vencedor de Curtidas e Top 3 de cada ranking)
 * - Contabiliza +1 vitória na respectiva arena e +1 vitória X1 unificada para quem venceu
 * - Atualiza TOP WINS somente se alguém ultrapassar (>) a quantidade atual de vitórias
 * - Zera os placares das arenas (0 x 0, 50% x 50%) e ZERA as tabelas de ranking para a nova rodada,
 *   mantendo a tela de resumo visível até o usuário clicar em "Iniciar Próxima Partida".
 */
export function resolveBattleTikTokRound(
  state: BattleTikTokMatchState,
  nowMs: number = Date.now(),
): BattleTikTokMatchState {
  if (state.phase === 'celebration' && state.roundSummary) {
    return state;
  }

  const finishedRoundNumber = state.roundNumber;
  const top3CoinsSnapshot = buildRankingsForMetric(
    state.participants,
    'roundCoins',
    state.previousCoinsRanks,
    state.coinsRankings,
  ).rows.slice(0, 3);
  const top3LikesSnapshot = buildRankingsForMetric(
    state.participants,
    'roundLikes',
    state.previousLikesRanks,
    state.likesRankings,
  ).rows.slice(0, 3);

  // 1. Vencedor definitivo da Arena 3A — Moedas (sem empate; antiguidade desempata)
  const coinsWinner = resolveArenaDuelWinner(
    state.arenaCoins,
    state.participants,
    'roundCoins',
  );

  // 2. Vencedor definitivo da Arena 3B — Curtidas (sem empate; antiguidade desempata)
  const likesWinner = resolveArenaDuelWinner(
    state.arenaLikes,
    state.participants,
    'roundLikes',
  );

  const nextParticipants: Record<string, BattleTikTokParticipant> = {};
  for (const [k, p] of Object.entries(state.participants)) {
    nextParticipants[k] = {
      ...p,
      roundBaselineCoins: p.totalCoins,
      roundBaselineLikes: p.totalLikes,
      roundCoins: 0,
      roundLikes: 0,
    };
  }

  if (coinsWinner) {
    const target = nextParticipants[coinsWinner.userKey];
    if (target) {
      target.coinsArenaWins += 1;
      target.x1Wins += 1;
      target.lastUpdatedAt = nowMs;
    }
  }

  if (likesWinner) {
    const target = nextParticipants[likesWinner.userKey];
    if (target) {
      target.likesArenaWins += 1;
      target.x1Wins += 1;
      target.lastUpdatedAt = nowMs;
    }
  }

  const toSummaryEntry = (
    row: BattleTikTokRankingRow,
  ): BattleTikTokRoundSummaryEntry => {
    const updated = nextParticipants[row.userKey];
    return {
      rank: row.rank,
      userKey: row.userKey,
      nickname: updated ? updated.nickname : row.nickname,
      avatarUrl: updated ? updated.avatarUrl : row.avatarUrl,
      score: row.score,
      x1Wins: updated ? updated.x1Wins : row.x1Wins,
    };
  };

  const resolvedChampions = computeHeaderChampions(
    nextParticipants,
    state.topCoinsWinner,
    state.topLikesWinner,
    state.roundCoinsChampion,
    state.roundLikesChampion,
  );

  const coinsWinnerParticipant = coinsWinner ? nextParticipants[coinsWinner.userKey] : null;
  const likesWinnerParticipant = likesWinner ? nextParticipants[likesWinner.userKey] : null;

  // Regra do Destaque (Campeão): pertence ao 2º colocado em vitórias diárias (nunca a mesma pessoa que a Lenda em 1º lugar).
  // Se apenas 1 pessoa venceu até agora no dia, o 2º lugar permanece aguardando até um segundo jogador pontuar vitórias.
  const nextRoundCoinsChampion = resolvedChampions.roundCoinsChampion;
  const nextRoundLikesChampion = resolvedChampions.roundLikesChampion;
  const nextRoundCoinsKey = resolvedChampions.roundCoinsChampionUserKey;
  const nextRoundLikesKey = resolvedChampions.roundLikesChampionUserKey;

  return {
    ...state,
    phase: 'celebration',
    remainingMs: 0,
    celebrationRemainingMs: BATTLE_TIKTOK_CELEBRATION_MS,
    roundSummary: {
      roundNumber: finishedRoundNumber,
      coinsWinner: coinsWinner
        ? {
            rank: 1,
            userKey: coinsWinner.userKey,
            nickname: coinsWinnerParticipant?.nickname ?? coinsWinner.nickname,
            avatarUrl: coinsWinnerParticipant?.avatarUrl ?? coinsWinner.avatarUrl,
            score: coinsWinner.score,
            x1Wins: coinsWinnerParticipant?.x1Wins ?? 1,
          }
        : null,
      likesWinner: likesWinner
        ? {
            rank: 1,
            userKey: likesWinner.userKey,
            nickname: likesWinnerParticipant?.nickname ?? likesWinner.nickname,
            avatarUrl: likesWinnerParticipant?.avatarUrl ?? likesWinner.avatarUrl,
            score: likesWinner.score,
            x1Wins: likesWinnerParticipant?.x1Wins ?? 1,
          }
        : null,
      top3Coins: top3CoinsSnapshot.map(toSummaryEntry),
      top3Likes: top3LikesSnapshot.map(toSummaryEntry),
    },
    participants: nextParticipants,
    coinsRankings: [],
    likesRankings: [],
    previousCoinsRanks: {},
    previousLikesRanks: {},
    arenaCoins: {
      fighterLeft: {
        userKey: 'slot_a',
        uniqueId: 'jogador_a',
        nickname: 'JOGADOR A',
        avatarUrl: null,
        score: 0,
      },
      fighterRight: {
        userKey: 'slot_b',
        uniqueId: 'jogador_b',
        nickname: 'JOGADOR B',
        avatarUrl: null,
        score: 0,
      },
      leftPct: 50,
      rightPct: 50,
      lastWinnerUserKey: coinsWinner?.userKey ?? null,
      lastWinnerName: coinsWinner?.nickname ?? null,
      lastWinningScore: coinsWinner?.score ?? 0,
    },
    arenaLikes: {
      fighterLeft: {
        userKey: 'slot_c',
        uniqueId: 'jogador_c',
        nickname: 'JOGADOR C',
        avatarUrl: null,
        score: 0,
      },
      fighterRight: {
        userKey: 'slot_d',
        uniqueId: 'jogador_d',
        nickname: 'JOGADOR D',
        avatarUrl: null,
        score: 0,
      },
      leftPct: 50,
      rightPct: 50,
      lastWinnerUserKey: likesWinner?.userKey ?? null,
      lastWinnerName: likesWinner?.nickname ?? null,
      lastWinningScore: likesWinner?.score ?? 0,
    },
    topCoinsWinner: resolvedChampions.topCoinsWinner,
    topLikesWinner: resolvedChampions.topLikesWinner,
    roundCoinsChampionUserKey: nextRoundCoinsKey,
    roundLikesChampionUserKey: nextRoundLikesKey,
    roundCoinsChampion: nextRoundCoinsChampion,
    roundLikesChampion: nextRoundLikesChampion,
  };
}

export function startNextBattleTikTokRound(
  state: BattleTikTokMatchState,
): BattleTikTokMatchState {
  const nextParticipants: Record<string, BattleTikTokParticipant> = {};
  for (const [k, p] of Object.entries(state.participants)) {
    nextParticipants[k] = {
      ...p,
      roundBaselineCoins: p.totalCoins,
      roundBaselineLikes: p.totalLikes,
      roundCoins: 0,
      roundLikes: 0,
    };
  }

  return {
    ...state,
    roundNumber: state.phase === 'celebration' ? state.roundNumber + 1 : state.roundNumber,
    phase: 'active',
    remainingMs: state.roundDurationMs,
    celebrationRemainingMs: 0,
    roundSummary: null,
    participants: nextParticipants,
    coinsRankings: [],
    likesRankings: [],
    previousCoinsRanks: {},
    previousLikesRanks: {},
    arenaCoins: {
      fighterLeft: {
        userKey: 'slot_a',
        uniqueId: 'jogador_a',
        nickname: 'JOGADOR A',
        avatarUrl: null,
        score: 0,
      },
      fighterRight: {
        userKey: 'slot_b',
        uniqueId: 'jogador_b',
        nickname: 'JOGADOR B',
        avatarUrl: null,
        score: 0,
      },
      leftPct: 50,
      rightPct: 50,
      lastWinnerUserKey: null,
      lastWinnerName: null,
      lastWinningScore: 0,
    },
    arenaLikes: {
      fighterLeft: {
        userKey: 'slot_c',
        uniqueId: 'jogador_c',
        nickname: 'JOGADOR C',
        avatarUrl: null,
        score: 0,
      },
      fighterRight: {
        userKey: 'slot_d',
        uniqueId: 'jogador_d',
        nickname: 'JOGADOR D',
        avatarUrl: null,
        score: 0,
      },
      leftPct: 50,
      rightPct: 50,
      lastWinnerUserKey: null,
      lastWinnerName: null,
      lastWinningScore: 0,
    },
  };
}

export function stepBattleTikTokTimer(
  state: BattleTikTokMatchState,
  deltaMs: number,
  nowMs: number = Date.now(),
): BattleTikTokMatchState {
  const safeDelta = Math.max(0, deltaMs);
  if (safeDelta === 0) return state;

  // Durante o resumo da rodada, executa contagem regressiva automática de 15s e inicia a próxima rodada ao zerar
  if (state.phase === 'celebration') {
    const nextCelebrationRemaining = state.celebrationRemainingMs - safeDelta;
    if (nextCelebrationRemaining > 0) {
      return {
        ...state,
        celebrationRemainingMs: nextCelebrationRemaining,
      };
    }
    return startNextBattleTikTokRound(state);
  }

  const nextRemaining = state.remainingMs - safeDelta;
  if (nextRemaining > 0) {
    return {
      ...state,
      remainingMs: nextRemaining,
    };
  }

  return resolveBattleTikTokRound(state, nowMs);
}
