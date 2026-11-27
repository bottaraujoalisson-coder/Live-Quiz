import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CONFETTI_BURST_PIECES,
  computeRankingDeltas,
  computeScoreDeltas,
  computeVoteDeltas,
  getLeadingOptionIndex,
} from './quizMotion';

describe('computeVoteDeltas', () => {
  it('detects single and combo vote increments on the same question', () => {
    const res = computeVoteDeltas([2, 0, 1], [3, 5, 1], 'q1', 'q1');
    assert.deepEqual(res.deltas, [1, 5, 0]);
    assert.equal(res.totalDelta, 6);
    assert.equal(res.questionChanged, false);
  });

  it('resets deltas to zero when question changes', () => {
    const res = computeVoteDeltas([4, 2, 1], [1, 0, 0], 'q1', 'q2');
    assert.deepEqual(res.deltas, [0, 0, 0]);
    assert.equal(res.totalDelta, 0);
    assert.equal(res.questionChanged, true);
  });

  it('never produces negative deltas when votes are manually cleared', () => {
    const res = computeVoteDeltas([5, 3, 2], [0, 0, 0], 'q1', 'q1');
    assert.deepEqual(res.deltas, [0, 0, 0]);
    assert.equal(res.totalDelta, 0);
  });
});

describe('getLeadingOptionIndex', () => {
  it('returns null when there are no votes or a tie for first place', () => {
    assert.equal(getLeadingOptionIndex([0, 0, 0]), null);
    assert.equal(getLeadingOptionIndex([3, 3, 1]), null);
    assert.equal(getLeadingOptionIndex([2, 2, 2]), null);
  });

  it('returns the sole leading option index', () => {
    assert.equal(getLeadingOptionIndex([4, 2, 1]), 0);
    assert.equal(getLeadingOptionIndex([1, 7, 3]), 1);
    assert.equal(getLeadingOptionIndex([0, 0, 1]), 2);
  });
});

describe('computeScoreDeltas', () => {
  it('detects positive score changes and ignores resets', () => {
    assert.deepEqual(computeScoreDeltas(2, 1, 3, 1), {
      heroesDelta: 1,
      villainDelta: 0,
    });
    assert.deepEqual(computeScoreDeltas(2, 1, 2, 2), {
      heroesDelta: 0,
      villainDelta: 1,
    });
    assert.deepEqual(computeScoreDeltas(5, 4, 0, 0), {
      heroesDelta: 0,
      villainDelta: 0,
    });
  });
});

describe('computeRankingDeltas', () => {
  it('flags new entries, rank climbs, score bumps, and crown takeovers', () => {
    const prev = [
      { uniqueId: 'ana', score: 10 },
      { uniqueId: 'bruno', score: 8 },
    ];
    const next = [
      { uniqueId: 'bruno', score: 15 },
      { uniqueId: 'ana', score: 10 },
      { uniqueId: 'carla', score: 5 },
    ];

    const deltas = computeRankingDeltas(prev, next);

    assert.deepEqual(deltas.bruno, {
      uniqueId: 'bruno',
      scoreDelta: 7,
      climbed: true,
      isNew: false,
      tookCrown: true,
    });
    assert.equal(deltas.ana, undefined);
    assert.deepEqual(deltas.carla, {
      uniqueId: 'carla',
      scoreDelta: 5,
      climbed: false,
      isNew: true,
      tookCrown: false,
    });
  });

  it('returns empty record when rankings do not change', () => {
    const list = [
      { uniqueId: 'ana', score: 10 },
      { uniqueId: 'bruno', score: 5 },
    ];
    assert.deepEqual(computeRankingDeltas(list, list), {});
  });
});

describe('CONFETTI_BURST_PIECES', () => {
  it('provides deterministic lightweight particle specs', () => {
    assert.equal(CONFETTI_BURST_PIECES.length, 10);
    for (const p of CONFETTI_BURST_PIECES) {
      assert.equal(typeof p.x, 'number');
      assert.equal(typeof p.y, 'number');
      assert.ok(p.colorClass.startsWith('bg-'));
    }
  });
});
