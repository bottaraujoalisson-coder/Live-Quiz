import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStableTop10Slots,
  detectRankClimbers,
  detectScoreDelta,
  didArenaChallengerChange,
  getArenaLeader,
  getDeltaImpactTier,
  getTimerTensionTier,
  updateRankMovementTracker,
} from './reactiveHud';
import type { BattleTikTokRankingRow } from './types';

function makeRow(userKey: string, rank: number, score: number): BattleTikTokRankingRow {
  return {
    rank,
    previousRank: null,
    rankDelta: 0,
    userKey,
    uniqueId: userKey,
    nickname: userKey,
    avatarUrl: null,
    score,
    x1Wins: 0,
  };
}

test('getArenaLeader returns tie for empty 0-0 slots and resolves equal active scores by seniority', () => {
  assert.equal(getArenaLeader(0, 0), 'tie');
  assert.equal(getArenaLeader(250, 250), 'tie');
  assert.equal(getArenaLeader(300, 250), 'left');
  assert.equal(getArenaLeader(250, 400), 'right');

  // When two real fighters are tied in score, the older participant (smaller firstSeenAt / seniorityOrder) leads
  assert.equal(
    getArenaLeader(
      1,
      1,
      { userKey: 'phzx', firstSeenAt: 1000, seniorityOrder: 1 },
      { userKey: 'lae', firstSeenAt: 3000, seniorityOrder: 2 },
    ),
    'left',
  );
  assert.equal(
    getArenaLeader(
      1,
      1,
      { userKey: 'novato', firstSeenAt: 5000, seniorityOrder: 2 },
      { userKey: 'veterano', firstSeenAt: 1000, seniorityOrder: 1 },
    ),
    'right',
  );
});

test('detectScoreDelta returns positive delta on score increase and placeholder claim, 0 on reset', () => {
  assert.equal(
    detectScoreDelta({ userKey: 'alice', score: 100 }, { userKey: 'alice', score: 350 }),
    250,
  );
  assert.equal(
    detectScoreDelta({ userKey: 'slot_a', score: 0 }, { userKey: 'alice', score: 150 }),
    150,
  );
  assert.equal(
    detectScoreDelta({ userKey: 'alice', score: 350 }, { userKey: 'slot_a', score: 0 }),
    0,
  );
});

test('getDeltaImpactTier scales visual intensity proportionally for coins and likes', () => {
  assert.equal(getDeltaImpactTier(10, 'coins'), 'small');
  assert.equal(getDeltaImpactTier(50, 'coins'), 'medium');
  assert.equal(getDeltaImpactTier(100, 'coins'), 'mega');
  assert.equal(getDeltaImpactTier(250, 'coins'), 'mega');

  assert.equal(getDeltaImpactTier(25, 'likes'), 'small');
  assert.equal(getDeltaImpactTier(150, 'likes'), 'medium');
  assert.equal(getDeltaImpactTier(500, 'likes'), 'mega');
});

test('detectRankClimbers flags users who overtake to a higher position (lower rank number)', () => {
  const prevRanks = new Map<string, number>([
    ['alice', 1],
    ['bob', 2],
    ['carol', 3],
  ]);

  const nextRows = [
    makeRow('carol', 1, 500),
    makeRow('alice', 2, 400),
    makeRow('bob', 3, 300),
    makeRow('dave', 4, 200),
  ];

  assert.deepEqual(detectRankClimbers(prevRanks, nextRows), ['carol', 'dave']);
});

test('getTimerTensionTier switches cleanly at 30s and 10s thresholds', () => {
  assert.equal(getTimerTensionTier(300_000), 'normal');
  assert.equal(getTimerTensionTier(30_001), 'normal');
  assert.equal(getTimerTensionTier(30_000), 'warning');
  assert.equal(getTimerTensionTier(10_001), 'warning');
  assert.equal(getTimerTensionTier(10_000), 'critical');
  assert.equal(getTimerTensionTier(1_000), 'critical');
});

test('updateRankMovementTracker accumulates multi-step overtakes and clears expired indicators back to neutral', () => {
  // Initial baseline: 5 players
  const t0 = 1000;
  const baseline = updateRankMovementTracker(
    new Map(),
    new Map(),
    [
      makeRow('p1', 1, 500),
      makeRow('p2', 2, 400),
      makeRow('p3', 3, 300),
      makeRow('p4', 4, 200),
      makeRow('p5', 5, 100),
    ],
    t0,
    5000,
  );
  assert.equal(baseline.nextMovements.size, 0);

  // Step 1: p5 climbs from 5th -> 3rd (+2)
  const step1 = updateRankMovementTracker(
    baseline.nextRanks,
    baseline.nextMovements,
    [
      makeRow('p1', 1, 500),
      makeRow('p2', 2, 400),
      makeRow('p5', 3, 450),
      makeRow('p3', 4, 300),
      makeRow('p4', 5, 200),
    ],
    t0 + 400,
    5000,
  );
  assert.equal(step1.nextMovements.get('p5')?.delta, 2);
  assert.equal(step1.nextMovements.get('p3')?.delta, -1);
  assert.equal(step1.nextMovements.get('p4')?.delta, -1);
  assert.equal(step1.nextMovements.has('p1'), false);

  // Step 2: p5 climbs again from 3rd -> 1st (+2 more => accumulated +4!)
  const step2 = updateRankMovementTracker(
    step1.nextRanks,
    step1.nextMovements,
    [
      makeRow('p5', 1, 700),
      makeRow('p1', 2, 500),
      makeRow('p2', 3, 400),
      makeRow('p3', 4, 300),
      makeRow('p4', 5, 200),
    ],
    t0 + 900,
    5000,
  );
  assert.equal(step2.nextMovements.get('p5')?.delta, 4);
  assert.equal(step2.nextMovements.get('p1')?.delta, -1);
  assert.equal(step2.nextMovements.get('p2')?.delta, -1);

  // Step 3: After TTL expires without rank changes, movements reset cleanly to empty
  const expired = updateRankMovementTracker(
    step2.nextRanks,
    step2.nextMovements,
    [
      makeRow('p5', 1, 750),
      makeRow('p1', 2, 500),
      makeRow('p2', 3, 400),
      makeRow('p3', 4, 300),
      makeRow('p4', 5, 200),
    ],
    t0 + 7000,
    5000,
  );
  assert.equal(expired.nextMovements.size, 0);
});

test('buildStableTop10Slots deduplicates userKeys, fixes rank gaps, and uses stable empty_slot keys', () => {
  const messy = [
    makeRow('alice', 1, 900),
    makeRow('ALICE', 1, 850),
    makeRow('bob', 4, 700),
    makeRow('empty_9', 5, 0),
  ];
  const slots = buildStableTop10Slots(messy);
  assert.equal(slots.length, 10);
  assert.deepEqual(
    slots.map((r) => r.rank),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  );
  assert.equal(slots[0].userKey, 'alice');
  assert.equal(slots[1].userKey, 'bob');
  assert.equal(slots[2].userKey, 'empty_slot_3');
  assert.equal(slots[9].userKey, 'empty_slot_10');
});

test('didArenaChallengerChange detects real challenger swaps and ignores placeholder resets', () => {
  assert.equal(didArenaChallengerChange('slot_left', 'alice'), true);
  assert.equal(didArenaChallengerChange('alice', 'bob'), true);
  assert.equal(didArenaChallengerChange('alice', 'alice'), false);
  assert.equal(didArenaChallengerChange('alice', 'slot_left'), false);
});

test('tryAcquireAudioCooldown enforces anti-spam cooldowns per audio channel (like 200ms, coin 150ms, tension 4000ms)', async () => {
  const {
    BATTLE_AUDIO_COOLDOWN_MS,
    resetBattleAudioCooldowns,
    tryAcquireAudioCooldown,
  } = await import('./soundEffects');

  resetBattleAudioCooldowns();
  assert.equal(BATTLE_AUDIO_COOLDOWN_MS.like, 200);
  assert.equal(BATTLE_AUDIO_COOLDOWN_MS.coin, 150);
  assert.equal(BATTLE_AUDIO_COOLDOWN_MS.tension, 4000);

  // Like channel: 200ms cooldown
  assert.equal(tryAcquireAudioCooldown('like', 1000), true);
  assert.equal(tryAcquireAudioCooldown('like', 1100), false);
  assert.equal(tryAcquireAudioCooldown('like', 1199), false);
  assert.equal(tryAcquireAudioCooldown('like', 1200), true);

  // Coin channel: 150ms cooldown
  assert.equal(tryAcquireAudioCooldown('coin', 1000), true);
  assert.equal(tryAcquireAudioCooldown('coin', 1100), false);
  assert.equal(tryAcquireAudioCooldown('coin', 1150), true);

  // Tension zone channel: 4000ms cooldown
  assert.equal(tryAcquireAudioCooldown('tension', 5000), true);
  assert.equal(tryAcquireAudioCooldown('tension', 8999), false);
  assert.equal(tryAcquireAudioCooldown('tension', 9000), true);

  // Firework launch & explosion channels: 75ms cooldown allows independent concurrent gifts
  assert.equal(BATTLE_AUDIO_COOLDOWN_MS.fireworkLaunch, 75);
  assert.equal(BATTLE_AUDIO_COOLDOWN_MS.fireworkExplosion, 75);
  assert.equal(tryAcquireAudioCooldown('fireworkLaunch', 10_000), true);
  assert.equal(tryAcquireAudioCooldown('fireworkLaunch', 10_080), true);
  assert.equal(tryAcquireAudioCooldown('fireworkExplosion', 10_680), true);
});

test('createGiftFireworkInstance builds independent concurrent gift firework animations with sender avatar and sparks', async () => {
  const {
    FIREWORK_ASCENT_MS,
    FIREWORK_EXPLOSION_MS,
    createGiftFireworkInstance,
    selectFireworkTheme,
  } = await import('./giftFireworks');

  const fw1 = createGiftFireworkInstance(
    {
      userKey: 'anthhhony',
      nickname: '_Anthhhony',
      avatarUrl: 'https://example.com/anthony.png',
      giftName: 'Rosa',
      giftImageUrl: 'https://example.com/rose.png',
      coins: 30,
      comboCount: 5,
    },
    1000,
  );
  const fw2 = createGiftFireworkInstance(
    {
      userKey: 'roana',
      nickname: 'Roana',
      avatarUrl: 'https://example.com/roana.png',
      giftName: 'Leão',
      giftImageUrl: null,
      coins: 1200,
      comboCount: 1,
    },
    1005,
  );

  assert.notEqual(fw1.id, fw2.id);
  assert.notEqual(fw1.startXPct, fw2.startXPct, 'Simultaneous gifts must launch in distinct horizontal lanes');
  assert.notEqual(fw1.targetXPct, fw2.targetXPct);
  assert.equal(fw1.ascentDurationMs, FIREWORK_ASCENT_MS);
  assert.equal(fw1.explosionDurationMs, FIREWORK_EXPLOSION_MS);
  assert.equal(fw1.totalDurationMs, FIREWORK_ASCENT_MS + FIREWORK_EXPLOSION_MS);
  assert.equal(fw1.nickname, '_Anthhhony');
  assert.equal(fw1.avatarUrl, 'https://example.com/anthony.png');
  assert.equal(fw1.giftImageUrl, 'https://example.com/rose.png');
  assert.equal(fw1.sparks.length, 22);
  assert.equal(fw2.sparks.length, 26, 'High-value gifts generate denser 26-spark bursts');
  assert.equal(fw1.trailParticles.length, 7);
  assert.equal(selectFireworkTheme(1200, 0), 'gold');
});

test('getGiftFeedbackTier classifies common (1), medium/combo (2), and high/rare (3) gifts', async () => {
  const { getGiftFeedbackTier } = await import('./reactiveHud');
  assert.equal(getGiftFeedbackTier(1, 1), 1);
  assert.equal(getGiftFeedbackTier(49, 4), 1);
  assert.equal(getGiftFeedbackTier(50, 1), 2);
  assert.equal(getGiftFeedbackTier(10, 5), 2);
  assert.equal(getGiftFeedbackTier(499, 19), 2);
  assert.equal(getGiftFeedbackTier(500, 1), 3);
  assert.equal(getGiftFeedbackTier(10, 20), 3);
  assert.equal(getGiftFeedbackTier(1200, 1), 3);
});

test('isCloseTopRace activates loss-aversion alert when #1 and #2 are within 10% or tight early margin', async () => {
  const { isCloseTopRace } = await import('./reactiveHud');
  assert.equal(isCloseTopRace([]), false);
  assert.equal(isCloseTopRace([makeRow('p1', 1, 500)]), false);
  assert.equal(isCloseTopRace([makeRow('p1', 1, 500), makeRow('empty_slot_2', 2, 0)]), false);
  assert.equal(isCloseTopRace([makeRow('p1', 1, 1000), makeRow('p2', 2, 850)]), false);
  assert.equal(isCloseTopRace([makeRow('p1', 1, 1000), makeRow('p2', 2, 910)]), true);
  assert.equal(isCloseTopRace([makeRow('p1', 1, 1000), makeRow('p2', 2, 1000)]), true);
  assert.equal(isCloseTopRace([makeRow('p1', 1, 100), makeRow('p2', 2, 85)]), true);
});

test('isDuelGoalGradientZone detects active 45%–55% near-tie battles and ignores empty 0-0 slots', async () => {
  const { isDuelGoalGradientZone } = await import('./reactiveHud');
  assert.equal(isDuelGoalGradientZone(0, 0, 50, 50), false);
  assert.equal(isDuelGoalGradientZone(500, 480, 51, 49), true);
  assert.equal(isDuelGoalGradientZone(550, 450, 55, 45), true);
  assert.equal(isDuelGoalGradientZone(450, 550, 45, 55), true);
  assert.equal(isDuelGoalGradientZone(600, 400, 60, 40), false);
});




