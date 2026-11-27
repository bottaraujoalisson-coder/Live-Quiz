import { useEffect, useRef, useState } from 'react';
import {
  computeRankingDeltas,
  type RankComparableEntry,
  type RankItemDelta,
} from '../utils/quizMotion';

export interface ActiveRankPulse extends RankItemDelta {
  pulseId: number;
}

/**
 * Tracks Top-3 leaderboard updates over time and emits short-lived GPU animation
 * pulses whenever a viewer enters the podium, climbs ranks, takes 1st place,
 * or increases their score. Bounded and fully cleaned up for multi-hour streams.
 */
export function useRankingDeltas(
  entries: readonly RankComparableEntry[],
  holdMs = 1200
): Record<string, ActiveRankPulse> {
  const [pulses, setPulses] = useState<Record<string, ActiveRankPulse>>({});
  const prevRef = useRef<readonly RankComparableEntry[]>(entries);
  const pulseCounterRef = useRef(0);
  const timersRef = useRef<Map<string, number>>(new Map());
  const mountedRef = useRef(false);

  const signature = entries.map((e) => `${e.uniqueId}:${e.score}`).join('|');

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      prevRef.current = entries;
      return;
    }

    const deltas = computeRankingDeltas(prevRef.current, entries);
    prevRef.current = entries;

    const changedIds = Object.keys(deltas);
    if (changedIds.length === 0) return;

    setPulses((current) => {
      const next = { ...current };
      for (const uid of changedIds) {
        pulseCounterRef.current += 1;
        next[uid] = {
          ...deltas[uid],
          pulseId: pulseCounterRef.current,
        };
      }
      return next;
    });

    for (const uid of changedIds) {
      const existingTimer = timersRef.current.get(uid);
      if (existingTimer !== undefined) {
        window.clearTimeout(existingTimer);
      }
      const timerId = window.setTimeout(() => {
        timersRef.current.delete(uid);
        setPulses((current) => {
          if (!(uid in current)) return current;
          const copy = { ...current };
          delete copy[uid];
          return copy;
        });
      }, holdMs);
      timersRef.current.set(uid, timerId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, holdMs]);

  useEffect(() => {
    return () => {
      for (const timerId of timersRef.current.values()) {
        window.clearTimeout(timerId);
      }
      timersRef.current.clear();
    };
  }, []);

  return pulses;
}
