export type RankingMovementKind = 'enter' | 'overtake' | 'drop' | 'stay';

export interface RankingRowSnapshot {
  id: string;
  rank: number;
  score: number;
}

export interface RankingRowTransitionMeta {
  movement: RankingMovementKind;
  previousRank: number | null;
  rankDelta: number;
  scoreIncreased: boolean;
}

/**
 * Builds a lookup map of viewer ID -> { rank, score } for the next overtake comparison.
 */
export function buildRankingSnapshotMap(
  rows: ReadonlyArray<RankingRowSnapshot>,
): Map<string, { rank: number; score: number }> {
  const map = new Map<string, { rank: number; score: number }>();
  for (const row of rows) {
    if (!row.id) continue;
    map.set(row.id, { rank: row.rank, score: row.score });
  }
  return map;
}

/**
 * Compares the previous Top-N ranking snapshot against the new ordered rows to detect
 * real overtakes (climbing up in rank or breaking into the Top 3), drops, and score ticks.
 */
export function computeRankingTransitionMap(
  previousSnapshot: ReadonlyMap<string, { rank: number; score: number }>,
  currentRows: ReadonlyArray<RankingRowSnapshot>,
): Record<string, RankingRowTransitionMeta> {
  const result: Record<string, RankingRowTransitionMeta> = {};
  const hadPreviousRows = previousSnapshot.size > 0;
  const maxTrackedRank = Math.max(3, currentRows.length);

  for (const row of currentRows) {
    const prev = previousSnapshot.get(row.id);
    if (!hadPreviousRows) {
      result[row.id] = {
        movement: 'enter',
        previousRank: null,
        rankDelta: 0,
        scoreIncreased: false,
      };
      continue;
    }

    if (!prev) {
      // Viewer just overtook someone to break into the Top N from outside
      result[row.id] = {
        movement: 'overtake',
        previousRank: null,
        rankDelta: Math.max(1, maxTrackedRank + 1 - row.rank),
        scoreIncreased: true,
      };
      continue;
    }

    const rankDelta = prev.rank - row.rank;
    const scoreIncreased = row.score > prev.score;
    if (rankDelta > 0) {
      result[row.id] = {
        movement: 'overtake',
        previousRank: prev.rank,
        rankDelta,
        scoreIncreased,
      };
    } else if (rankDelta < 0) {
      result[row.id] = {
        movement: 'drop',
        previousRank: prev.rank,
        rankDelta,
        scoreIncreased,
      };
    } else {
      result[row.id] = {
        movement: 'stay',
        previousRank: prev.rank,
        rankDelta: 0,
        scoreIncreased,
      };
    }
  }

  return result;
}

export interface SimulatedRankingEntry {
  rank: number;
  uniqueId: string;
  nickname: string;
  avatarUrl?: string | null;
  score: number;
  updatedAt: number;
}

/**
 * Pure helper used by the Admin Simulator (when no live TikTok rankings are active)
 * to increment a simulated viewer's score and re-rank entries cleanly so overtakes
 * can be previewed and verified deterministically.
 */
export function applySimulatedRankingIncrement(
  entries: ReadonlyArray<SimulatedRankingEntry>,
  viewer: { uniqueId: string; nickname: string; avatarUrl?: string | null },
  deltaScore: number,
  nowMs: number,
): SimulatedRankingEntry[] {
  const safeDelta = Math.max(1, Math.round(deltaScore));
  const byId = new Map<string, SimulatedRankingEntry>();
  for (const entry of entries) {
    byId.set(entry.uniqueId, { ...entry });
  }

  const existing = byId.get(viewer.uniqueId);
  if (existing) {
    existing.score += safeDelta;
    existing.updatedAt = nowMs;
    if (viewer.nickname) existing.nickname = viewer.nickname;
  } else {
    byId.set(viewer.uniqueId, {
      rank: 1,
      uniqueId: viewer.uniqueId,
      nickname: viewer.nickname,
      avatarUrl: viewer.avatarUrl ?? null,
      score: safeDelta,
      updatedAt: nowMs,
    });
  }

  const sorted = Array.from(byId.values()).sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.updatedAt - a.updatedAt;
  });

  return sorted.slice(0, 10).map((item, idx) => ({
    ...item,
    rank: idx + 1,
  }));
}
