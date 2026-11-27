export type OptionIndex = 0 | 1 | 2;

export interface VoteDeltaResult {
  deltas: [number, number, number];
  totalDelta: number;
  questionChanged: boolean;
}

export interface ScoreDeltaResult {
  heroesDelta: number;
  villainDelta: number;
}

export interface RankComparableEntry {
  uniqueId: string;
  score: number;
}

export interface RankItemDelta {
  uniqueId: string;
  scoreDelta: number;
  climbed: boolean;
  isNew: boolean;
  tookCrown: boolean;
}

export interface ConfettiPieceSpec {
  id: number;
  x: number;
  y: number;
  rotate: number;
  colorClass: string;
  delay: number;
}

/**
 * Deterministic lightweight confetti burst vectors (no Math.random during render).
 * Rendered inside overflow-hidden containers using GPU-only transform + opacity.
 */
export const CONFETTI_BURST_PIECES: readonly ConfettiPieceSpec[] = [
  { id: 0, x: -72, y: -26, rotate: -48, colorClass: 'bg-emerald-300', delay: 0 },
  { id: 1, x: -46, y: -38, rotate: 35, colorClass: 'bg-amber-300', delay: 0.03 },
  { id: 2, x: -18, y: -42, rotate: -25, colorClass: 'bg-teal-300', delay: 0.05 },
  { id: 3, x: 14, y: -40, rotate: 42, colorClass: 'bg-emerald-400', delay: 0.02 },
  { id: 4, x: 48, y: -34, rotate: -38, colorClass: 'bg-yellow-300', delay: 0.04 },
  { id: 5, x: 76, y: -22, rotate: 54, colorClass: 'bg-sky-300', delay: 0.06 },
  { id: 6, x: -62, y: 18, rotate: 64, colorClass: 'bg-emerald-200', delay: 0.05 },
  { id: 7, x: -24, y: 26, rotate: -52, colorClass: 'bg-amber-400', delay: 0.03 },
  { id: 8, x: 28, y: 24, rotate: 46, colorClass: 'bg-emerald-300', delay: 0.04 },
  { id: 9, x: 66, y: 16, rotate: -60, colorClass: 'bg-rose-300', delay: 0.02 },
] as const;

/**
 * Computes positive per-option vote increments between consecutive quiz snapshots.
 * Resets cleanly (returns zero deltas) whenever the active question changes or votes are reset.
 */
export function computeVoteDeltas(
  prevVotes: readonly [number, number, number],
  nextVotes: readonly [number, number, number],
  prevQuestionId: string,
  nextQuestionId: string
): VoteDeltaResult {
  if (prevQuestionId !== nextQuestionId) {
    return {
      deltas: [0, 0, 0],
      totalDelta: 0,
      questionChanged: true,
    };
  }

  const d0 = Math.max(0, nextVotes[0] - prevVotes[0]);
  const d1 = Math.max(0, nextVotes[1] - prevVotes[1]);
  const d2 = Math.max(0, nextVotes[2] - prevVotes[2]);

  return {
    deltas: [d0, d1, d2],
    totalDelta: d0 + d1 + d2,
    questionChanged: false,
  };
}

/**
 * Returns the unique leading option index (0, 1, or 2) when at least one vote exists
 * and there is no tie for first place; otherwise returns null.
 */
export function getLeadingOptionIndex(
  votes: readonly [number, number, number]
): OptionIndex | null {
  const maxVotes = Math.max(votes[0], votes[1], votes[2]);
  if (maxVotes <= 0) return null;

  const leaders: OptionIndex[] = [];
  if (votes[0] === maxVotes) leaders.push(0);
  if (votes[1] === maxVotes) leaders.push(1);
  if (votes[2] === maxVotes) leaders.push(2);

  return leaders.length === 1 ? leaders[0] : null;
}

/**
 * Computes positive scoreboard increments for Heróis and Vilão.
 * Ignores downward resets (e.g., manual score reset).
 */
export function computeScoreDeltas(
  prevHeroes: number,
  prevVillain: number,
  nextHeroes: number,
  nextVillain: number
): ScoreDeltaResult {
  return {
    heroesDelta: Math.max(0, nextHeroes - prevHeroes),
    villainDelta: Math.max(0, nextVillain - prevVillain),
  };
}

/**
 * Detects Top-3 leaderboard updates (score increments, new entries, rank climbs,
 * and new 1st-place crown takeovers) keyed by uniqueId.
 */
export function computeRankingDeltas(
  prevEntries: readonly RankComparableEntry[],
  nextEntries: readonly RankComparableEntry[]
): Record<string, RankItemDelta> {
  const prevIndexById = new Map<string, { rank: number; score: number }>();
  prevEntries.forEach((entry, idx) => {
    prevIndexById.set(entry.uniqueId, { rank: idx + 1, score: entry.score });
  });

  const result: Record<string, RankItemDelta> = {};

  nextEntries.forEach((entry, idx) => {
    const newRank = idx + 1;
    const prev = prevIndexById.get(entry.uniqueId);

    if (!prev) {
      if (entry.score > 0) {
        result[entry.uniqueId] = {
          uniqueId: entry.uniqueId,
          scoreDelta: entry.score,
          climbed: false,
          isNew: true,
          tookCrown: newRank === 1,
        };
      }
      return;
    }

    const scoreDelta = Math.max(0, entry.score - prev.score);
    const climbed = newRank < prev.rank;
    const tookCrown = newRank === 1 && prev.rank > 1;

    if (scoreDelta > 0 || climbed || tookCrown) {
      result[entry.uniqueId] = {
        uniqueId: entry.uniqueId,
        scoreDelta,
        climbed,
        isNew: false,
        tookCrown,
      };
    }
  });

  return result;
}
