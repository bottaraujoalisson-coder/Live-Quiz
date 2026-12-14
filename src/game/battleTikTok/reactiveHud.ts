import type { BattleTikTokRankingRow } from './types';

export type ArenaLeaderSide = 'left' | 'right' | 'tie';
export type TimerTensionTier = 'normal' | 'warning' | 'critical';
export type DeltaImpactTier = 'small' | 'medium' | 'mega';

/**
 * Determines who currently leads an arena:
 * - Higher score leads.
 * - When scores are equal and both fighters are real participants with seniority metadata,
 *   the older participant leads (no tie between active participants).
 * - Returns 'tie' when both sides are empty placeholders (0 vs 0) or no seniority metadata is passed.
 */
export function getArenaLeader(
  leftScore: number,
  rightScore: number,
  leftFighter?: { userKey?: string; firstSeenAt?: number; seniorityOrder?: number },
  rightFighter?: { userKey?: string; firstSeenAt?: number; seniorityOrder?: number },
): ArenaLeaderSide {
  if (leftScore > rightScore) return 'left';
  if (rightScore > leftScore) return 'right';

  if (leftFighter && rightFighter) {
    const leftReal = Boolean(leftFighter.userKey && !leftFighter.userKey.startsWith('slot_'));
    const rightReal = Boolean(rightFighter.userKey && !rightFighter.userKey.startsWith('slot_'));
    if (leftReal && !rightReal) return 'left';
    if (rightReal && !leftReal) return 'right';
    if (leftReal && rightReal) {
      const lSeen = leftFighter.firstSeenAt ?? Number.MAX_SAFE_INTEGER;
      const rSeen = rightFighter.firstSeenAt ?? Number.MAX_SAFE_INTEGER;
      if (lSeen !== rSeen) return lSeen < rSeen ? 'left' : 'right';
      const lOrd = leftFighter.seniorityOrder ?? Number.MAX_SAFE_INTEGER;
      const rOrd = rightFighter.seniorityOrder ?? Number.MAX_SAFE_INTEGER;
      if (lOrd !== rOrd) return lOrd < rOrd ? 'left' : 'right';
      return (leftFighter.userKey || '').localeCompare(rightFighter.userKey || '') <= 0
        ? 'left'
        : 'right';
    }
  }

  return 'tie';
}

/**
 * Computes the positive score gain for a fighter slot between renders.
 * Handles same-user increments and placeholder-to-real-player transitions cleanly.
 */
export function detectScoreDelta(
  prev: { userKey: string; score: number } | null | undefined,
  curr: { userKey: string; score: number },
): number {
  if (!prev) return 0;
  if (curr.score <= 0) return 0;

  if (prev.userKey === curr.userKey) {
    return curr.score > prev.score ? Math.round(curr.score - prev.score) : 0;
  }

  // When a placeholder slot is claimed by an active participant with points
  if (prev.userKey.startsWith('slot_') && !curr.userKey.startsWith('slot_')) {
    return Math.round(curr.score);
  }

  return 0;
}

/**
 * Classifies score increments into proportional visual impact tiers.
 */
export function getDeltaImpactTier(
  amount: number,
  arena: 'coins' | 'likes',
): DeltaImpactTier {
  if (arena === 'coins') {
    if (amount >= 100) return 'mega';
    if (amount >= 50) return 'medium';
    return 'small';
  }
  if (amount >= 500) return 'mega';
  if (amount >= 100) return 'medium';
  return 'small';
}

/**
 * Detects userKeys that improved (moved to a lower rank number) in Top 10.
 */
export function detectRankClimbers(
  prevRanks: Map<string, number>,
  rows: BattleTikTokRankingRow[],
): string[] {
  const climbers: string[] = [];
  for (const row of rows) {
    if (!row.userKey || row.userKey.startsWith('empty_')) continue;
    const prevRank = prevRanks.get(row.userKey);
    if (typeof prevRank === 'number') {
      if (row.rank < prevRank) {
        climbers.push(row.userKey);
      }
    } else if (prevRanks.size > 0 && row.score > 0 && row.rank <= 10) {
      // Newly entered Top 10 during an active match
      climbers.push(row.userKey);
    }
  }
  return climbers;
}

export interface RankMovementEntry {
  delta: number;
  expiresAt: number;
}

export const RANK_MOVEMENT_TTL_MS = 5_000;

/**
 * Computes real rank movement deltas over a short display window:
 * - Accumulates multi-step overtakes occurring within the TTL window (e.g. +2 then +2 => +4).
 * - Cleans up expired movements so stationary players revert to 0 (neutral dash).
 * - Returns `climbers` (userKeys that gained positions on this update) for row highlight flashes.
 */
export function updateRankMovementTracker(
  prevRanks: Map<string, number>,
  prevMovements: Map<string, RankMovementEntry>,
  rows: BattleTikTokRankingRow[],
  nowMs: number,
  ttlMs: number = RANK_MOVEMENT_TTL_MS,
): {
  nextRanks: Map<string, number>;
  nextMovements: Map<string, RankMovementEntry>;
  climbers: string[];
} {
  const nextRanks = new Map<string, number>();
  for (const row of rows) {
    if (row.userKey && !row.userKey.startsWith('empty_')) {
      nextRanks.set(row.userKey, row.rank);
    }
  }

  const nextMovements = new Map<string, RankMovementEntry>();
  if (prevRanks.size === 0) {
    return { nextRanks, nextMovements, climbers: [] };
  }

  for (const [userKey, entry] of prevMovements.entries()) {
    if (entry.expiresAt > nowMs && entry.delta !== 0 && nextRanks.has(userKey)) {
      nextMovements.set(userKey, entry);
    }
  }

  const climbers: string[] = [];
  const baselineNewEntryRank = Math.min(11, prevRanks.size + 1);

  for (const row of rows) {
    if (!row.userKey || row.userKey.startsWith('empty_')) continue;
    const prevRank = prevRanks.get(row.userKey);
    let stepDelta = 0;

    if (typeof prevRank === 'number') {
      stepDelta = prevRank - row.rank;
    } else if (row.score > 0 && row.rank <= 10 && baselineNewEntryRank > row.rank) {
      stepDelta = baselineNewEntryRank - row.rank;
    }

    if (stepDelta !== 0) {
      const existing = nextMovements.get(row.userKey);
      const accumulated = (existing ? existing.delta : 0) + stepDelta;
      if (accumulated !== 0) {
        nextMovements.set(row.userKey, {
          delta: accumulated,
          expiresAt: nowMs + ttlMs,
        });
      } else {
        nextMovements.delete(row.userKey);
      }
      if (stepDelta > 0) {
        climbers.push(row.userKey);
      }
    }
  }

  return { nextRanks, nextMovements, climbers };
}

/**
 * Maps remaining round milliseconds to countdown visual urgency tiers:
 * - > 30s: 'normal' (neon green)
 * - <= 30s and > 10s: 'warning' (vibrant orange/amber)
 * - <= 10s: 'critical' (intense pulsing neon red)
 */
export function getTimerTensionTier(remainingMs: number): TimerTensionTier {
  if (remainingMs <= 10_000) return 'critical';
  if (remainingMs <= 30_000) return 'warning';
  return 'normal';
}

/**
 * Deduplicates ranking rows by userKey, assigns contiguous 1..10 ranks,
 * and pads remaining slots with unique, slot-stable `empty_slot_N` placeholders.
 */
export function buildStableTop10Slots(
  rows: BattleTikTokRankingRow[],
  limit: number = 10,
): BattleTikTokRankingRow[] {
  const safeLimit = Math.max(1, Math.min(10, Math.floor(limit)));
  const seenKeys = new Set<string>();
  const uniqueActive: BattleTikTokRankingRow[] = [];

  for (const row of rows) {
    if (!row || !row.userKey || row.userKey.startsWith('empty_')) continue;
    const normKey = row.userKey.trim().toLowerCase();
    if (!normKey || seenKeys.has(normKey)) continue;
    seenKeys.add(normKey);
    uniqueActive.push(row);
    if (uniqueActive.length >= safeLimit) break;
  }

  return Array.from({ length: safeLimit }, (_, idx) => {
    const existing = uniqueActive[idx];
    if (existing) {
      return {
        ...existing,
        rank: idx + 1,
      };
    }
    return {
      rank: idx + 1,
      previousRank: null,
      rankDelta: 0,
      userKey: `empty_slot_${idx + 1}`,
      uniqueId: `empty_slot_${idx + 1}`,
      nickname: 'Aguardando',
      avatarUrl: null,
      score: 0,
      x1Wins: 0,
    };
  });
}

/**
 * Returns true when an arena side transitions to a different active challenger
 * (including claiming an empty placeholder slot or swapping to a new user).
 */
export function didArenaChallengerChange(
  prevUserKey: string | null | undefined,
  currUserKey: string | null | undefined,
): boolean {
  const nextKey = (currUserKey || '').trim();
  if (!nextKey || nextKey.startsWith('slot_')) return false;
  const oldKey = (prevUserKey || '').trim();
  return oldKey !== nextKey;
}

export type GiftFeedbackTier = 1 | 2 | 3;

/**
 * Classifies incoming gifts into 3 variable-reward visual intensity tiers:
 * - Tier 1 (common): clean pulse & subtle highlight
 * - Tier 2 (medium gift >= 50 coins or combo >= 5x): luminous bar flash + light particles
 * - Tier 3 (high/rare gift >= 500 coins or combo >= 20x): screen-edge impact glow + amplified sender highlight
 */
export function getGiftFeedbackTier(coins: number, comboCount: number = 1): GiftFeedbackTier {
  const safeCoins = Number.isFinite(coins) ? Math.max(0, coins) : 0;
  const safeCombo = Number.isFinite(comboCount) ? Math.max(1, comboCount) : 1;
  if (safeCoins >= 500 || safeCombo >= 20) return 3;
  if (safeCoins >= 50 || safeCombo >= 5) return 2;
  return 1;
}

/**
 * Loss Aversion trigger: returns true when 1st and 2nd place in a ranking are both active (> 0)
 * and separated by a tight margin (< 10% of the leader's score, or <= 20 points for early scores <= 250).
 */
export function isCloseTopRace(rows: BattleTikTokRankingRow[]): boolean {
  const active: BattleTikTokRankingRow[] = [];
  for (const row of rows) {
    if (!row || !row.userKey || row.userKey.startsWith('empty_') || row.score <= 0) continue;
    active.push(row);
    if (active.length === 2) break;
  }
  if (active.length < 2) return false;
  const first = active[0].score;
  const second = active[1].score;
  if (first <= 0 || second <= 0) return false;
  const diff = Math.max(0, first - second);
  return diff / first < 0.1 || (first <= 250 && diff <= 20);
}

/**
 * Goal-Gradient ("Quase Lá") trigger: returns true when an active duel is tightly balanced
 * between 45% and 55% so the clash point intensifies with sparks and micro-tremor.
 */
export function isDuelGoalGradientZone(
  leftScore: number,
  rightScore: number,
  leftPct: number,
  rightPct: number,
): boolean {
  if (leftScore + rightScore <= 0) return false;
  return leftPct >= 45 && leftPct <= 55 && Math.abs(leftPct - rightPct) <= 10;
}

