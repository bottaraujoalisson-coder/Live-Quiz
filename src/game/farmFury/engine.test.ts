import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyFarmGift,
  applyFarmLikes,
  applyFarmShares,
  buildFarmHudSnapshot,
  buildGroundEggSlots3D,
  CEILING_VACUUM_DESCENT_SEC,
  CEILING_VACUUM_HOVER_Y,
  CEILING_VACUUM_RETRACT_SEC,
  CEILING_VACUUM_START_Y,
  collectNearbyEggsWithBasket,
  computeComboMultiplier,
  createFarmFuryWorld,
  findBestEggAreaForVacuum,
  finishFarmRoundEarly,
  getNaturalEggColorHex,
  getPlayerSpeedMultiplier,
  getVillainDispatchCountForTier,
  matchRegisteredFarmGiftRule,
  matchTikTokGiftToFarmAction,
  NATURAL_EGG_COLORS,
  resetFarmFuryWorld,
  resetFarmScoreboard,
  resetPlayerPose,
  resolveBarnPlayerCollision,
  stepFarmFuryWorld,
  stepPlayerMovement,
  triggerBarnAmbientCelebration,
  WALL_FEEDER_STATIONS,
  WALL_WATERER_STATIONS,
} from './engine';
import { computeVirtualJoystickVector } from './joystickMath';
import {
  BARN_HALF_DEPTH,
  BARN_HALF_WIDTH,
  BASKET_PICKUP_INTERVAL_SEC,
  BOOST_SPEED_MULTIPLIER,
  COOP_CHICKEN_COUNT,
  COOP_SHELTER_COUNT,
  createDefaultFarmSocialRules,
  HERO_DEFENSE_COUNTDOWN_SECONDS,
  HERO_GIFT_TIERS,
  INITIAL_EGGS,
  LIKES_EGG_DELTA,
  LIKES_TRIGGER_THRESHOLD,
  MAX_ACTIVE_HERO_FARMERS,
  MAX_EGGS,
  MAX_GROUND_EGG_INSTANCES,
  MIN_EGGS,
  PLAYER_COLLISION_RADIUS,
  PLAYER_SPAWN_X,
  PLAYER_SPAWN_Z,
  SHARES_EGG_DELTA,
  SHARES_TRIGGER_THRESHOLD,
  SLOW_SPEED_MULTIPLIER,
  SPEED_EFFECT_DURATION_SEC,
  VICTORY_COUNTDOWN_SECONDS,
  VILLAIN_GIFT_TIERS,
} from './types';

test('world initializes with 10,000 natural eggs spread across ENTIRE barn (no limited square!), 6 coops, 12 hens, and wall-mounted stations', () => {
  const world = createFarmFuryWorld({ initialPhase: 'playing' });
  const snap = buildFarmHudSnapshot(world, 1000);

  assert.equal(world.eggCount, INITIAL_EGGS);
  assert.equal(world.eggCount, 10000);
  assert.equal(MAX_EGGS, 20000);
  assert.equal(world.groundEggSlots.length, MAX_GROUND_EGG_INSTANCES);
  assert.equal(world.groundEggSlots.length, 20000);
  assert.equal(snap.visibleFloorEggs, 10000);
  assert.equal(snap.heroPct, 50);
  assert.equal(snap.villainPct, 50);
  assert.equal(snap.heroPct + snap.villainPct, 100);
  assert.equal(world.coopShelters.length, COOP_SHELTER_COUNT);
  assert.equal(world.coopChickens.length, COOP_CHICKEN_COUNT);
  assert.equal(snap.shelteredChickenCount, 12);
  assert.equal(snap.activeChickenCount, 0);
  assert.equal(world.activeFarmers.length, 0);
  assert.equal(world.basketCollectedEggs, 0);
  assert.equal(world.player.x, PLAYER_SPAWN_X);
  assert.equal(world.player.z, PLAYER_SPAWN_Z);

  // Strictly 4 natural plumage breeds represented across the 12 hens: branco, carijó, marrom, preto
  const plumageKinds = new Set(world.coopChickens.map((c) => c.plumageKind));
  assert.deepEqual(
    Array.from(plumageKinds).sort(),
    ['black', 'brown', 'carijo', 'white'],
  );

  // Feeders & waterers are mounted directly on the interior barn walls
  assert.ok(WALL_FEEDER_STATIONS.length >= 6);
  assert.ok(WALL_WATERER_STATIONS.length >= 6);
  for (const station of [...WALL_FEEDER_STATIONS, ...WALL_WATERER_STATIONS]) {
    const onNorthOrSouthWall = Math.abs(Math.abs(station.z) - BARN_HALF_DEPTH) < 0.2;
    const onWestOrEastWall = Math.abs(Math.abs(station.x) - BARN_HALF_WIDTH) < 0.2;
    assert.ok(
      onNorthOrSouthWall || onWestOrEastWall,
      `station ${station.id} must be mounted on a barn wall`,
    );
    assert.ok(station.y > 0.4, `station ${station.id} should be wall-mounted off the floor`);
  }

  // Verify full-barn egg spread (far beyond the old limited [-10.8..10.8] x [-17.4..16.4] square!)
  const slots = buildGroundEggSlots3D(20000, world.obstacles);
  assert.equal(slots.length, 20000);
  const validTints = new Set(Object.keys(NATURAL_EGG_COLORS));
  const seenTints = new Set<string>();
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let outerWallFlankCount = 0;

  for (const s of slots) {
    assert.ok(s.x > -BARN_HALF_WIDTH && s.x < BARN_HALF_WIDTH);
    assert.ok(s.z > -BARN_HALF_DEPTH && s.z < BARN_HALF_DEPTH);
    assert.ok(s.y > 0);
    assert.ok(validTints.has(s.tint), `unexpected non-natural egg tint ${s.tint}`);
    seenTints.add(s.tint);
    assert.equal(getNaturalEggColorHex(s.tint), NATURAL_EGG_COLORS[s.tint]);

    if (s.x < minX) minX = s.x;
    if (s.x > maxX) maxX = s.x;
    if (s.z < minZ) minZ = s.z;
    if (s.z > maxZ) maxZ = s.z;
    if (Math.abs(s.x) > 12.2 || Math.abs(s.z) > 17.8) {
      outerWallFlankCount += 1;
    }

    // Zero eggs should ever be buried inside a solid coop obstacle footprint
    for (const box of world.obstacles) {
      const insideCoop =
        s.x >= box.minX && s.x <= box.maxX && s.z >= box.minZ && s.z <= box.maxZ;
      assert.equal(insideCoop, false, `egg at (${s.x}, ${s.z}) overlaps coop ${box.id}`);
    }
  }
  assert.equal(seenTints.size, 5);
  assert.ok(minX < -13.5, `eggs must reach far West barn edge, got minX=${minX}`);
  assert.ok(maxX > 13.5, `eggs must reach far East barn edge, got maxX=${maxX}`);
  assert.ok(minZ < -18.5, `eggs must reach far North barn wall, got minZ=${minZ}`);
  assert.ok(maxZ > 18.5, `eggs must reach far South barn wall, got maxZ=${maxZ}`);
  assert.ok(
    outerWallFlankCount > 2500,
    `eggs must populate outer corridors & alcoves across entire barn (got ${outerWallFlankCount})`,
  );
});

test('100 curtidas makes player 50% slower for 5s and adds +5 ovos with accumulator carryover & clean expiry', () => {
  const world = createFarmFuryWorld({ initialPhase: 'playing' });
  const rules = createDefaultFarmSocialRules();
  assert.equal(rules.likesThreshold, LIKES_TRIGGER_THRESHOLD);
  assert.equal(rules.likesEggs, LIKES_EGG_DELTA);
  assert.equal(rules.likesSlowDurationSec, SPEED_EFFECT_DURATION_SEC);
  assert.equal(getPlayerSpeedMultiplier(world), 1);

  // Measure normal walking distance over 0.5s
  const startZNormal = world.player.z;
  for (let i = 0; i < 10; i += 1) {
    stepPlayerMovement(world, { forward: 1, right: 0 }, 0.05);
  }
  const normalDist = Math.abs(world.player.z - startZNormal);
  assert.ok(normalDist > 1.5);

  // 60 curtidas -> below threshold, no trigger yet
  const part1 = applyFarmLikes(world, 60, undefined, 1000, rules);
  assert.equal(part1.triggeredCount, 0);
  assert.equal(part1.remainingAccumulator, 60);
  assert.equal(world.eggCount, INITIAL_EGGS);
  assert.equal(getPlayerSpeedMultiplier(world), 1);

  // +40 curtidas -> hits 100! Triggers 1x: +5 ovos & 50% slower (0.5x) for 5s
  const part2 = applyFarmLikes(world, 40, undefined, 1200, rules);
  assert.equal(part2.triggeredCount, 1);
  assert.equal(part2.appliedEggs, 5);
  assert.equal(part2.remainingAccumulator, 0);
  assert.equal(world.eggCount, INITIAL_EGGS + 5);
  assert.equal(world.slowEffectTimerSec, 5);
  assert.equal(getPlayerSpeedMultiplier(world), SLOW_SPEED_MULTIPLIER);
  assert.equal(getPlayerSpeedMultiplier(world), 0.5);

  // Measure slowed walking distance over 0.5s -> should be ~50% of normal
  resetPlayerPose(world);
  const startZSlow = world.player.z;
  for (let i = 0; i < 10; i += 1) {
    stepPlayerMovement(world, { forward: 1, right: 0 }, 0.05);
  }
  const slowDist = Math.abs(world.player.z - startZSlow);
  assert.ok(
    Math.abs(slowDist / normalDist - 0.5) < 0.08,
    `slowed player should walk ~50% distance (ratio=${(slowDist / normalDist).toFixed(3)})`,
  );

  // Carryover check: 130 curtidas -> 1 trigger (+5 ovos) & 30 remainder
  const carry = applyFarmLikes(world, 130, undefined, 1500, rules);
  assert.equal(carry.triggeredCount, 1);
  assert.equal(carry.appliedEggs, 5);
  assert.equal(carry.remainingAccumulator, 30);
  assert.equal(world.eggCount, INITIAL_EGGS + 10);

  // Step 5.05 seconds -> slow expires back to 1.0x
  let now = 1500;
  for (let i = 0; i < 101; i += 1) {
    now += 50;
    stepFarmFuryWorld(world, 0.05, now);
  }
  assert.equal(world.slowEffectTimerSec, 0);
  assert.equal(getPlayerSpeedMultiplier(world), 1);
});

test('3 compartilhamentos makes player 50% faster for 5s, removes -5 ovos, and mutually replaces slow effect', () => {
  const world = createFarmFuryWorld({ initialPhase: 'playing' });
  const rules = createDefaultFarmSocialRules();
  assert.equal(rules.shareThreshold, SHARES_TRIGGER_THRESHOLD);
  assert.equal(rules.shareEggs, SHARES_EGG_DELTA);

  // Measure normal walking distance over 0.5s
  const startZNormal = world.player.z;
  for (let i = 0; i < 10; i += 1) {
    stepPlayerMovement(world, { forward: 1, right: 0 }, 0.05);
  }
  const normalDist = Math.abs(world.player.z - startZNormal);

  // Activate slow first, then verify 3 shares cleanly replaces slow with +50% boost
  applyFarmLikes(world, 100, undefined, 1000, rules);
  assert.equal(world.slowEffectTimerSec, 5);
  assert.equal(world.eggCount, INITIAL_EGGS + 5);

  const s1 = applyFarmShares(world, 1, undefined, 1100, rules);
  assert.equal(s1.triggeredCount, 0);
  assert.equal(s1.remainingAccumulator, 1);
  assert.equal(world.slowEffectTimerSec, 5);

  const s2 = applyFarmShares(world, 2, undefined, 1200, rules);
  assert.equal(s2.triggeredCount, 1);
  assert.equal(s2.appliedEggs, 5);
  assert.equal(s2.remainingAccumulator, 0);
  assert.equal(world.eggCount, INITIAL_EGGS); // +5 - 5
  assert.equal(world.slowEffectTimerSec, 0, 'boost must replace active slow');
  assert.equal(world.speedBoostTimerSec, 5);
  assert.equal(getPlayerSpeedMultiplier(world), BOOST_SPEED_MULTIPLIER);
  assert.equal(getPlayerSpeedMultiplier(world), 1.5);

  // Measure boosted walking distance over 0.5s -> should be ~150% of normal
  resetPlayerPose(world);
  const startZFast = world.player.z;
  for (let i = 0; i < 10; i += 1) {
    stepPlayerMovement(world, { forward: 1, right: 0 }, 0.05);
  }
  const fastDist = Math.abs(world.player.z - startZFast);
  assert.ok(
    Math.abs(fastDist / normalDist - 1.5) < 0.08,
    `boosted player should walk ~150% distance (ratio=${(fastDist / normalDist).toFixed(3)})`,
  );

  // Carryover check: 5 shares -> 1 trigger (-5 ovos) & 2 remainder
  const carry = applyFarmShares(world, 5, undefined, 1400, rules);
  assert.equal(carry.triggeredCount, 1);
  assert.equal(carry.appliedEggs, 5);
  assert.equal(carry.remainingAccumulator, 2);
  assert.equal(world.eggCount, INITIAL_EGGS - 5);

  // Step 5.05 seconds -> boost expires back to 1.0x
  let now = 1400;
  for (let i = 0; i < 101; i += 1) {
    now += 50;
    stepFarmFuryWorld(world, 0.05, now);
  }
  assert.equal(world.speedBoostTimerSec, 0);
  assert.equal(getPlayerSpeedMultiplier(world), 1);
});

test('continuous active play never times out on idle time and hens remain in coops without Villain events', () => {
  const world = createFarmFuryWorld({ initialPhase: 'playing' });
  let now = 10_000;

  for (let i = 0; i < 1800; i += 1) {
    now += 50;
    stepFarmFuryWorld(world, 0.05, now);
  }

  assert.equal(world.phase, 'playing');
  assert.equal(world.winner, null);
  assert.equal(world.eggCount, 10000);
  assert.equal(
    world.coopChickens.every((c) => c.behavior === 'sheltered'),
    true,
  );
  assert.equal(world.activeFarmers.length, 0);
});

test('coop hens emerge ONLY on Villain gifts across all 5 tiers, lay natural eggs inside barn, and return to their coop nests', () => {
  const world = createFarmFuryWorld({ initialPhase: 'playing' });
  assert.equal(
    world.coopChickens.every((c) => c.behavior === 'sheltered'),
    true,
  );

  assert.equal(getVillainDispatchCountForTier(1), 2);
  assert.equal(getVillainDispatchCountForTier(2), 4);
  assert.equal(getVillainDispatchCountForTier(3), 6);
  assert.equal(getVillainDispatchCountForTier(4), 8);
  assert.equal(getVillainDispatchCountForTier(5), 10);

  // Hero gifts must NOT disturb sheltered hens, and queue progressive suction instead of instant deduction
  const heroRes = applyFarmGift(
    world,
    { team: 'hero', tier: 2, viewerId: 'h1', username: 'heroi_dino' },
    1000,
  );
  assert.equal(heroRes.appliedEggs, 130);
  assert.equal(
    world.coopChickens.every((c) => c.behavior === 'sheltered'),
    true,
  );
  assert.equal(world.eggCount, 10000);
  assert.equal(world.activeFarmers[0]?.pendingEggsToSuck, 130);

  // Villain Tier 5 dispatches 10 hens and adds 3,000 eggs (Torre da Comunidade tier 5 parity)
  const res = applyFarmGift(
    world,
    { team: 'villain', tier: 5, viewerId: 'v1', username: 'galo_caos' },
    2000,
  );
  assert.equal(res.dispatchedChickenCount, 10);
  assert.equal(
    world.coopChickens.filter((c) => c.behavior === 'exiting_coop').length,
    10,
  );
  assert.equal(world.eggCount, 10000 + 3000);

  let now = 2000;
  let sawLaying = false;
  let sawReturning = false;
  for (let i = 0; i < 160; i += 1) {
    now += 40;
    stepFarmFuryWorld(world, 0.04, now);
    for (const c of world.coopChickens) {
      assert.ok(Math.abs(c.x) < BARN_HALF_WIDTH);
      assert.ok(Math.abs(c.z) < BARN_HALF_DEPTH);
      assert.ok(c.y >= 0.4 && c.y <= 9.0);
      if (c.behavior === 'laying') sawLaying = true;
      if (c.behavior === 'returning_coop') sawReturning = true;
    }
  }
  assert.equal(world.eggCount, 10000 - 130 + 3000);
  assert.equal(sawLaying, true);
  assert.equal(sawReturning, true);

  for (let i = 0; i < 120; i += 1) {
    now += 40;
    stepFarmFuryWorld(world, 0.04, now);
  }
  assert.equal(
    world.coopChickens.every((c) => c.behavior === 'sheltered'),
    true,
  );
});

test('fluid 1-by-1 egg-to-basket collection picks up strictly one nearest natural egg per cadence interval', () => {
  const world = createFarmFuryWorld({ initialPhase: 'playing' });
  const initialCount = world.eggCount;

  // Walk onto the egg-covered barn floor
  for (let i = 0; i < 24; i += 1) {
    stepPlayerMovement(world, { forward: 1, right: 0 }, 0.05);
  }

  // First tick collects exactly 1 egg
  const first = collectNearbyEggsWithBasket(world, BASKET_PICKUP_INTERVAL_SEC);
  assert.equal(first.collectedCount, 1, 'should collect strictly 1 egg at a time');
  assert.equal(world.eggCount, initialCount - 1);
  assert.equal(world.basketCollectedEggs, 1);
  assert.equal(world.vacuumedEggs.length, 1);
  assert.equal(world.vacuumedEggs[0].targetMode, 'player_basket');
  assert.ok(
    Object.values(NATURAL_EGG_COLORS).includes(world.vacuumedEggs[0].colorHex),
    'picked egg must preserve its natural eggshell color',
  );

  // Calling again immediately with tiny dt waits for the 1-by-1 cadence cooldown
  const cooldownTick = collectNearbyEggsWithBasket(world, 0.016);
  assert.equal(cooldownTick.collectedCount, 0);

  // After cooldown elapses, the next single egg lifts cleanly into the basket
  const second = collectNearbyEggsWithBasket(world, BASKET_PICKUP_INTERVAL_SEC);
  assert.equal(second.collectedCount, 1);
  assert.equal(world.eggCount, initialCount - 2);
  assert.equal(world.basketCollectedEggs, 2);

  // Stepping the animation delivers eggs visually into the basket (basketEggsVisual increments)
  let now = 5000;
  for (let i = 0; i < 20; i += 1) {
    now += 40;
    stepFarmFuryWorld(world, 0.04, now);
  }
  assert.ok(world.hero.basketEggsVisual >= 2);

  // Paused state must NOT collect eggs
  world.phase = 'paused';
  const pausedRes = collectNearbyEggsWithBasket(world, BASKET_PICKUP_INTERVAL_SEC);
  assert.equal(pausedRes.collectedCount, 0);
});

test('multiple simultaneous 3D Hero farmers spawn with individual sender profiles, tools, and clean despawn', () => {
  const world = createFarmFuryWorld({ initialPhase: 'playing' });
  world.eggCount = MAX_EGGS;

  const donors = [
    { viewerId: 'h1', username: 'fazendeira_ana', avatarUrl: 'https://cdn.example/ana.png', tier: 1 as const, expectedTool: 'vacuum' },
    { viewerId: 'h2', username: 'vassoura_joao', avatarUrl: 'https://cdn.example/joao.png', tier: 2 as const, expectedTool: 'vacuum' },
    { viewerId: 'h3', username: 'turbo_maria', avatarUrl: 'https://cdn.example/maria.png', tier: 3 as const, expectedTool: 'vacuum' },
    { viewerId: 'h4', username: 'confete_pedro', avatarUrl: 'https://cdn.example/pedro.png', tier: 4 as const, expectedTool: 'super_vacuum' },
    { viewerId: 'h5', username: 'ouro_luiza', avatarUrl: 'https://cdn.example/luiza.png', tier: 5 as const, expectedTool: 'super_vacuum' },
  ];

  let now = 5000;
  for (const d of donors) {
    applyFarmGift(
      world,
      {
        team: 'hero',
        tier: d.tier,
        viewerId: d.viewerId,
        username: d.username,
        avatarUrl: d.avatarUrl,
      },
      now,
    );
    now += 350;
  }

  assert.equal(world.activeFarmers.length, 5);
  for (const d of donors) {
    const farmer = world.activeFarmers.find((f) => f.donor.viewerId === d.viewerId);
    assert.ok(farmer);
    assert.equal(farmer.donor.username, d.username);
    assert.equal(farmer.donor.avatarUrl, d.avatarUrl);
    assert.equal(farmer.tool, d.expectedTool);
  }

  for (let i = 6; i <= 10; i += 1) {
    applyFarmGift(
      world,
      {
        team: 'hero',
        tier: 1,
        viewerId: `extra_${i}`,
        username: `heroi_${i}`,
        avatarUrl: `https://cdn.example/h${i}.png`,
      },
      now + i * 100,
    );
  }
  assert.equal(world.activeFarmers.length, MAX_ACTIVE_HERO_FARMERS);

  let t = now + 2000;
  for (let i = 0; i < 360; i += 1) {
    t += 50;
    stepFarmFuryWorld(world, 0.05, t);
  }
  assert.equal(world.activeFarmers.length, 0);
});

test('free first-person locomotion clamps against barn walls and coop colliders', () => {
  const world = createFarmFuryWorld({ initialPhase: 'playing' });
  const startZ = world.player.z;

  for (let i = 0; i < 20; i += 1) {
    stepPlayerMovement(world, { forward: 1, right: 0 }, 0.05);
  }
  assert.ok(world.player.z < startZ - 1.5);
  assert.ok(world.player.bobPhase > 0);

  const farEast = resolveBarnPlayerCollision(50, 0, world.obstacles, PLAYER_COLLISION_RADIUS);
  assert.equal(farEast.collided, true);
  assert.ok(farEast.x <= BARN_HALF_WIDTH - PLAYER_COLLISION_RADIUS);

  const farNorth = resolveBarnPlayerCollision(0, -50, world.obstacles, PLAYER_COLLISION_RADIUS);
  assert.equal(farNorth.collided, true);
  assert.ok(farNorth.z >= -BARN_HALF_DEPTH + PLAYER_COLLISION_RADIUS);

  assert.equal(world.obstacles.length, COOP_SHELTER_COUNT);
  const shelter = world.coopShelters[0];
  const coopHit = resolveBarnPlayerCollision(
    shelter.x,
    shelter.z,
    world.obstacles,
    PLAYER_COLLISION_RADIUS,
  );
  assert.equal(coopHit.collided, true);

  resetPlayerPose(world);
  assert.equal(world.player.x, PLAYER_SPAWN_X);
  assert.equal(world.player.z, PLAYER_SPAWN_Z);
  assert.equal(world.player.yaw, 0);
});

test('victory triggers 10-to-0 countdown and automatically starts the next round while keeping scoreboard wins', () => {
  const world = createFarmFuryWorld({ initialPhase: 'playing' });
  let winV = applyFarmGift(world, { team: 'villain', tier: 5, viewerId: 'v1', username: 'v1' }, 1000);
  for (let i = 1; i < 5 && !winV.winnerTriggered; i += 1) {
    winV = applyFarmGift(world, { team: 'villain', tier: 5, viewerId: 'v1', username: 'v1' }, 1000 + i * 500);
  }

  assert.equal(world.eggCount, MAX_EGGS);
  assert.equal(winV.winnerTriggered, 'villain');
  assert.equal(world.phase, 'victory');
  assert.equal(world.victoryCount, 1);
  assert.equal(world.villainRoundWins, 1);
  assert.equal(world.victoryCountdownSec, VICTORY_COUNTDOWN_SECONDS);

  const snapStart = buildFarmHudSnapshot(world, 4000);
  assert.equal(snapStart.victoryCountdownSec, 10);
  assert.equal(snapStart.villainPct, 100);
  assert.equal(snapStart.heroPct, 0);

  // Step 5 seconds -> countdown should read 5
  let now = 4000;
  for (let i = 0; i < 100; i += 1) {
    now += 50;
    stepFarmFuryWorld(world, 0.05, now);
  }
  assert.equal(world.phase, 'victory');
  assert.equal(buildFarmHudSnapshot(world, now).victoryCountdownSec, 5);

  // Step remaining 5.1 seconds -> reaches 0 and auto-starts Round 2 with 10,000 eggs!
  for (let i = 0; i < 105; i += 1) {
    now += 50;
    stepFarmFuryWorld(world, 0.05, now);
  }
  assert.equal(world.phase, 'playing');
  assert.equal(world.roundNumber, 2);
  assert.equal(world.eggCount, INITIAL_EGGS);
  assert.equal(world.villainRoundWins, 1);
  assert.equal(world.heroRoundWins, 0);
});

test('exact 6-tier gift table (1 to 500 coins / 12 to 10,000 eggs), combo multipliers, early round finish, scoreboard reset, and TikTok mapping', () => {
  assert.equal(VILLAIN_GIFT_TIERS.length, 6);
  assert.equal(HERO_GIFT_TIERS.length, 6);
  const expectedPairs = [
    [1, 12],
    [10, 130],
    [30, 420],
    [100, 1450],
    [200, 3000],
    [500, 10000],
  ] as const;

  for (let i = 0; i < 6; i += 1) {
    assert.equal(VILLAIN_GIFT_TIERS[i].coins, expectedPairs[i][0]);
    assert.equal(VILLAIN_GIFT_TIERS[i].eggImpact, expectedPairs[i][1]);
    assert.equal(HERO_GIFT_TIERS[i].coins, expectedPairs[i][0]);
    assert.equal(HERO_GIFT_TIERS[i].eggImpact, expectedPairs[i][1]);
  }
  assert.equal(getVillainDispatchCountForTier(6), 12);

  assert.equal(computeComboMultiplier(1), 1);
  assert.equal(computeComboMultiplier(2), 1.5);
  assert.equal(computeComboMultiplier(3), 2);
  assert.equal(computeComboMultiplier(5), 3);

  const world = createFarmFuryWorld({ initialPhase: 'playing' });
  applyFarmGift(world, { team: 'villain', tier: 1, viewerId: 'v1', username: 'u1' }, 1000);
  applyFarmGift(world, { team: 'villain', tier: 1, viewerId: 'v2', username: 'u2' }, 1800);
  applyFarmGift(world, { team: 'villain', tier: 1, viewerId: 'v3', username: 'u3' }, 2600);
  applyFarmGift(world, { team: 'villain', tier: 1, viewerId: 'v4', username: 'u4' }, 3400);
  const r5 = applyFarmGift(world, { team: 'villain', tier: 1, viewerId: 'v5', username: 'u5' }, 4200);
  assert.equal(r5.comboMultiplier, 3);
  assert.equal(r5.appliedEggs, 36); // 12 * 3

  // Early round finish awards winner based on current egg balance
  const earlyWinner = finishFarmRoundEarly(world);
  assert.equal(earlyWinner, 'villain');
  assert.equal(world.phase, 'victory');
  assert.equal(world.villainRoundWins, 1);

  // Scoreboard reset zeros round wins & restarts at Round 1 with 10,000 eggs
  resetFarmScoreboard(world);
  assert.equal(world.roundNumber, 1);
  assert.equal(world.villainRoundWins, 0);
  assert.equal(world.heroRoundWins, 0);
  assert.equal(world.victoryCount, 0);
  assert.equal(world.eggCount, INITIAL_EGGS);

  // Hero collecting all eggs starts 10 -> 0 defense countdown first (NOT instant victory),
  // and only counts Hero victory if 10s elapse without any Villain attacking!
  const wHero = createFarmFuryWorld({ initialPhase: 'playing' });
  applyFarmGift(wHero, { team: 'hero', tier: 5, viewerId: 'h1', username: 'h1' }, 1000);
  for (let i = 1; i < 4; i += 1) {
    applyFarmGift(wHero, { team: 'hero', tier: 5, viewerId: 'h1', username: 'h1' }, 1000 + i * 500);
  }
  let heroT = 3000;
  for (let s = 0; s < 360 && wHero.eggCount > 0; s += 1) {
    heroT += 50;
    stepFarmFuryWorld(wHero, 0.05, heroT);
  }
  assert.equal(wHero.eggCount, MIN_EGGS);
  assert.equal(wHero.phase, 'hero_countdown');
  assert.equal(wHero.winner, null);
  assert.equal(wHero.heroRoundWins, 0);
  assert.equal(wHero.heroVictoryCountdownSec, HERO_DEFENSE_COUNTDOWN_SECONDS);

  // Step full 10s with no Villain attacking -> NOW counts Hero victory!
  for (let s = 0; s < 205 && wHero.winner === null; s += 1) {
    heroT += 50;
    stepFarmFuryWorld(wHero, 0.05, heroT);
  }
  assert.equal(wHero.winner, 'hero');
  assert.equal(wHero.phase, 'victory');
  assert.equal(wHero.heroRoundWins, 1);
  assert.equal(wHero.victoryCountdownSec, 10);

  resetFarmFuryWorld(wHero, { keepScoreboard: true, nextPhase: 'playing' });
  assert.equal(wHero.roundNumber, 2);
  assert.equal(wHero.eggCount, INITIAL_EGGS);

  // TikTok gift catalog mapping matches Torre da Comunidade default gifts
  assert.equal(matchTikTokGiftToFarmAction('Ice Cream Cone', 1).id, 'villain-tier-1');
  assert.equal(matchTikTokGiftToFarmAction('Lollipop', 10).id, 'villain-tier-2');
  assert.equal(matchTikTokGiftToFarmAction('Capybara', 30).id, 'villain-tier-3');
  assert.equal(matchTikTokGiftToFarmAction('Hand Hearts', 100).id, 'villain-tier-4');
  assert.equal(matchTikTokGiftToFarmAction('Bowknot', 200).id, 'villain-tier-5');
  assert.equal(matchTikTokGiftToFarmAction('Money Gun', 500).id, 'villain-tier-6');
  assert.equal(matchTikTokGiftToFarmAction('Rose', 1).id, 'hero-tier-1');
  assert.equal(matchTikTokGiftToFarmAction('Tiny Diny', 10).id, 'hero-tier-2');
  assert.equal(matchTikTokGiftToFarmAction('Doughnut', 30).id, 'hero-tier-3');
  assert.equal(matchTikTokGiftToFarmAction('Confetti', 100).id, 'hero-tier-4');
  assert.equal(matchTikTokGiftToFarmAction('Gold Medal', 200).id, 'hero-tier-5');
  assert.equal(matchTikTokGiftToFarmAction("You're Amazing", 500).id, 'hero-tier-6');

  // Tier 6 (500 coins) Villain adds +10,000 eggs (10,000 -> 20,000 immediate villain win)
  const wV6 = createFarmFuryWorld({ initialPhase: 'playing' });
  const v6Res = applyFarmGift(wV6, { team: 'villain', tier: 6, viewerId: 'v6', username: 'v6' }, 2000);
  assert.equal(v6Res.appliedEggs, 10000);
  assert.equal(v6Res.dispatchedChickenCount, 12);
  assert.equal(wV6.eggCount, MAX_EGGS);
  assert.equal(wV6.winner, 'villain');

  // Tier 6 (500 coins) Hero queues -10,000 eggs, progressively vacuums the entire 10,000-egg barn to 0,
  // enters 10->0 defense countdown, and wins once countdown reaches 0 without Villain interference
  const wH6 = createFarmFuryWorld({ initialPhase: 'playing' });
  const h6Res = applyFarmGift(wH6, { team: 'hero', tier: 6, viewerId: 'h6', username: 'h6' }, 2000);
  assert.equal(h6Res.appliedEggs, 10000);
  assert.equal(wH6.activeFarmers[0]?.pendingEggsToSuck, 10000);
  let t6 = 2000;
  for (let s = 0; s < 400 && wH6.eggCount > 0; s += 1) {
    t6 += 50;
    stepFarmFuryWorld(wH6, 0.05, t6);
  }
  assert.equal(wH6.eggCount, MIN_EGGS);
  assert.equal(wH6.phase, 'hero_countdown');
  assert.equal(wH6.winner, null);
  for (let s = 0; s < 205 && wH6.winner === null; s += 1) {
    t6 += 50;
    stepFarmFuryWorld(wH6, 0.05, t6);
  }
  assert.equal(wH6.winner, 'hero');
});

test('malformed numeric inputs (NaN, Infinity, negative, extreme values) never corrupt eggCount, accumulators, or timers', () => {
  const world = createFarmFuryWorld({ initialPhase: 'playing' });
  const initialEggs = world.eggCount;

  // NaN / Infinity / negative likes must be safely ignored
  for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 0, -50]) {
    const r = applyFarmLikes(world, bad, undefined, 1000);
    assert.equal(r.triggeredCount, 0);
    assert.equal(r.appliedEggs, 0);
    assert.equal(Number.isFinite(world.eggCount), true);
    assert.equal(Number.isFinite(world.likesAccumulator), true);
    assert.equal(world.eggCount, initialEggs);
  }

  // NaN / Infinity / negative shares must be safely ignored
  for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 0, -10]) {
    const r = applyFarmShares(world, bad, undefined, 1200);
    assert.equal(r.triggeredCount, 0);
    assert.equal(r.appliedEggs, 0);
    assert.equal(Number.isFinite(world.eggCount), true);
    assert.equal(Number.isFinite(world.sharesAccumulator), true);
    assert.equal(world.eggCount, initialEggs);
  }

  // Malformed gift inputs (NaN tier/repeat/eggDeltaOverride or extreme override) remain bounded and finite
  const g1 = applyFarmGift(
    world,
    {
      team: 'villain',
      tier: Number.NaN as unknown as 1,
      viewerId: 'bad_1',
      username: 'bad_1',
      repeatCount: Number.NaN,
      eggDeltaOverride: Number.POSITIVE_INFINITY,
    },
    1500,
  );
  assert.equal(g1.tier, 1);
  assert.equal(Number.isFinite(g1.appliedEggs), true);
  assert.equal(Number.isFinite(world.eggCount), true);
  assert.ok(world.eggCount >= MIN_EGGS && world.eggCount <= MAX_EGGS);

  const g2 = applyFarmGift(
    world,
    {
      team: 'hero',
      tier: 99 as unknown as 5,
      viewerId: 'bad_2',
      username: 'bad_2',
      repeatCount: 99999,
      eggDeltaOverride: 1e12,
    },
    1700,
  );
  assert.equal(g2.tier, 6);
  assert.equal(Number.isFinite(world.eggCount), true);
  assert.ok(world.eggCount >= MIN_EGGS && world.eggCount <= MAX_EGGS);
});

test('events arriving during paused or victory phases never mutate eggCount, round totals, or speed timers', () => {
  const world = createFarmFuryWorld({ initialPhase: 'playing' });
  world.phase = 'paused';
  const pausedEggs = world.eggCount;

  const pGift = applyFarmGift(world, { team: 'villain', tier: 5, viewerId: 'p1', username: 'p1' }, 1000);
  const pLikes = applyFarmLikes(world, 300, undefined, 1100);
  const pShares = applyFarmShares(world, 9, undefined, 1200);

  assert.equal(pGift.appliedEggs, 0);
  assert.equal(pGift.dispatchedChickenCount, 0);
  assert.equal(pLikes.triggeredCount, 0);
  assert.equal(pShares.triggeredCount, 0);
  assert.equal(world.eggCount, pausedEggs);
  assert.equal(world.totalVillainEggs, 0);
  assert.equal(world.totalHeroEggs, 0);
  assert.equal(world.slowEffectTimerSec, 0);
  assert.equal(world.speedBoostTimerSec, 0);

  // Trigger genuine hero victory via progressive ceiling suction + full 10->0 defense countdown,
  // then verify incoming events during the post-win victory modal are no-ops
  world.phase = 'playing';
  world.eggCount = 100;
  applyFarmGift(world, { team: 'hero', tier: 2, viewerId: 'h1', username: 'h1' }, 2000);
  let tWin = 2000;
  for (let s = 0; s < 260 && world.eggCount > 0; s += 1) {
    tWin += 50;
    stepFarmFuryWorld(world, 0.05, tWin);
  }
  assert.equal(world.eggCount, 0);
  assert.equal(world.phase, 'hero_countdown');
  assert.equal(world.winner, null);

  for (let s = 0; s < 205 && world.winner === null; s += 1) {
    tWin += 50;
    stepFarmFuryWorld(world, 0.05, tWin);
  }
  assert.equal(world.winner, 'hero');
  assert.equal(world.phase, 'victory');
  assert.equal(world.eggCount, 0);

  const afterWinVillain = applyFarmGift(
    world,
    { team: 'villain', tier: 5, viewerId: 'v_late', username: 'v_late' },
    tWin + 500,
  );
  const afterWinLikes = applyFarmLikes(world, 500, undefined, tWin + 600);
  assert.equal(afterWinVillain.appliedEggs, 0);
  assert.equal(afterWinLikes.triggeredCount, 0);
  assert.equal(world.eggCount, 0, 'eggCount must remain 0 during hero victory countdown');
  assert.equal(world.phase, 'victory');
  assert.equal(world.winner, 'hero');
});

test('prolonged stress test: 5,000 physics ticks, 500 rapid live events, and multi-round cycles stay strictly bounded with zero NaN', () => {
  const world = createFarmFuryWorld({ initialPhase: 'playing' });
  const rules = createDefaultFarmSocialRules();
  let now = 10_000;
  let completedRounds = 0;

  for (let tick = 0; tick < 5000; tick += 1) {
    now += 33;

    // Continuously move player around the barn & collect eggs 1-by-1
    world.player.yaw = (tick * 0.03) % (Math.PI * 2);
    stepPlayerMovement(world, { forward: 1, right: Math.sin(tick * 0.05) * 0.5 }, 0.033);
    collectNearbyEggsWithBasket(world, 0.033);

    // Every 10 ticks fire a rapid live event (500 total events across gifts, likes, shares)
    if (tick % 10 === 0) {
      const mod = (tick / 10) % 5;
      if (mod === 0 || mod === 1) {
        applyFarmGift(
          world,
          {
            team: 'villain',
            tier: (((tick / 10) % 5) + 1) as 1 | 2 | 3 | 4 | 5,
            viewerId: `stress_v_${tick % 12}`,
            username: `stress_v_${tick % 12}`,
          },
          now,
        );
      } else if (mod === 2 || mod === 3) {
        applyFarmGift(
          world,
          {
            team: 'hero',
            tier: (((tick / 10) % 5) + 1) as 1 | 2 | 3 | 4 | 5,
            viewerId: `stress_h_${tick % 12}`,
            username: `stress_h_${tick % 12}`,
          },
          now,
        );
      } else if ((tick / 10) % 2 === 0) {
        applyFarmLikes(world, 120, undefined, now, rules);
      } else {
        applyFarmShares(world, 4, undefined, now, rules);
      }
    }

    const prevRound = world.roundNumber;
    stepFarmFuryWorld(world, 0.033, now);
    if (world.roundNumber > prevRound) {
      completedRounds += 1;
    }

    // Strict memory & state invariants on every single frame
    assert.equal(Number.isFinite(world.eggCount), true);
    assert.ok(world.eggCount >= MIN_EGGS && world.eggCount <= MAX_EGGS);
    assert.ok(Math.abs(world.player.x) <= BARN_HALF_WIDTH - PLAYER_COLLISION_RADIUS + 0.01);
    assert.ok(Math.abs(world.player.z) <= BARN_HALF_DEPTH - PLAYER_COLLISION_RADIUS + 0.01);
    assert.ok(world.fallingEggs.length <= 72);
    assert.ok(world.vacuumedEggs.length <= 72);
    assert.ok(world.floatingCallouts.length <= 16);
    assert.ok(world.recentFeed.length <= 8);
    assert.ok(world.activeFarmers.length <= MAX_ACTIVE_HERO_FARMERS);
    assert.equal(world.particles.length, 240);
  }

  const finalSnap = buildFarmHudSnapshot(world, now);
  assert.equal(Number.isFinite(finalSnap.eggCount), true);
  assert.equal(finalSnap.heroPct + finalSnap.villainPct, 100);
  assert.ok(completedRounds >= 0);
});

test('all 4 barn perimeter walls and all 6 coop shelters enforce non-penetrating collision resolution', () => {
  const world = createFarmFuryWorld({ initialPhase: 'playing' });
  const extremePoints = [
    [-100, 0],
    [100, 0],
    [0, -100],
    [0, 100],
    [-100, -100],
    [100, 100],
  ] as const;

  for (const [tx, tz] of extremePoints) {
    const res = resolveBarnPlayerCollision(tx, tz, world.obstacles, PLAYER_COLLISION_RADIUS);
    assert.equal(res.collided, true);
    assert.ok(Math.abs(res.x) <= BARN_HALF_WIDTH - PLAYER_COLLISION_RADIUS + 0.001);
    assert.ok(Math.abs(res.z) <= BARN_HALF_DEPTH - PLAYER_COLLISION_RADIUS + 0.001);
  }

  for (const box of world.obstacles) {
    const cx = (box.minX + box.maxX) * 0.5;
    const cz = (box.minZ + box.maxZ) * 0.5;
    const res = resolveBarnPlayerCollision(cx, cz, world.obstacles, PLAYER_COLLISION_RADIUS);
    assert.equal(res.collided, true);
    const stillDeepInside =
      res.x > box.minX + 0.05 &&
      res.x < box.maxX - 0.05 &&
      res.z > box.minZ + 0.05 &&
      res.z < box.maxZ - 0.05;
    assert.equal(stillDeepInside, false, `player should be pushed out of coop ${box.id}`);
  }
});

test('gifts trigger continuous mid-flight laying, continuous farmer vacuuming, preserved villain donors, shockwaves, and ambient celebrations', () => {
  const world = createFarmFuryWorld({ initialPhase: 'playing' });

  // Ambient follow/member celebration pulses barn lighting without changing eggCount or waking sheltered hens
  triggerBarnAmbientCelebration(world, 'follower');
  assert.equal(world.eggCount, INITIAL_EGGS);
  assert.ok(world.barnPulseIntensity > 0.2);
  assert.equal(
    world.coopChickens.every((c) => c.behavior === 'sheltered'),
    true,
  );

  // Two simultaneous Villain gifters preserve BOTH donor badges while hens fly & lay continuously
  applyFarmGift(world, { team: 'villain', tier: 2, viewerId: 'v_ana', username: 'ana_vila' }, 1000);
  applyFarmGift(world, { team: 'villain', tier: 3, viewerId: 'v_leo', username: 'leo_vilao' }, 1400);
  const villainDonors = new Set(
    world.coopChickens.filter((c) => c.donor !== null).map((c) => c.donor!.username),
  );
  assert.equal(villainDonors.has('ana_vila'), true);
  assert.equal(villainDonors.has('leo_vilao'), true);
  assert.ok(world.shockwaves.length >= 1, 'tier >= 2 villain gift should emit a barn shockwave');
  assert.ok(world.lanternSwingImpulse > 0.3);

  // Clear initial burst falling eggs and step until chickens reach laying phase -> continuous mid-flight laying
  world.fallingEggs.length = 0;
  let now = 1400;
  let sawMidFlightDrop = false;
  for (let i = 0; i < 45; i += 1) {
    now += 40;
    stepFarmFuryWorld(world, 0.04, now);
    if (world.fallingEggs.length > 0) {
      sawMidFlightDrop = true;
    }
  }
  assert.equal(sawMidFlightDrop, true, 'flying villain chickens must drop eggs continuously mid-flight');

  // Hero gift spawns farmer + shockwave, and farmer keeps vacuuming eggs during patrol
  applyFarmGift(world, { team: 'hero', tier: 3, viewerId: 'h_bia', username: 'bia_hero' }, now);
  assert.equal(world.activeFarmers.length, 1);
  world.vacuumedEggs.length = 0;
  let sawContinuousVacuum = false;
  for (let i = 0; i < 30; i += 1) {
    now += 40;
    stepFarmFuryWorld(world, 0.04, now);
    if (world.vacuumedEggs.length > 0) {
      sawContinuousVacuum = true;
    }
  }
  assert.equal(sawContinuousVacuum, true, 'roaming hero farmer must vacuum eggs continuously during patrol');
});

test('interaction progress bars start strictly at 0%, ignore basket walking, and add exact card points per interaction', () => {
  const world = createFarmFuryWorld({ initialPhase: 'playing' });
  const initialSnap = buildFarmHudSnapshot(world, 1000);
  assert.equal(initialSnap.villainInteractionPoints, 0);
  assert.equal(initialSnap.heroInteractionPoints, 0);
  assert.equal(initialSnap.villainInteractionPct, 0);
  assert.equal(initialSnap.heroInteractionPct, 0);

  // Walking and collecting eggs with the basket must NOT raise Hero or Villain interaction bars
  for (let i = 0; i < 20; i += 1) {
    stepPlayerMovement(world, { forward: 1, right: 0 }, 0.05);
    collectNearbyEggsWithBasket(world, BASKET_PICKUP_INTERVAL_SEC);
  }
  const afterWalkSnap = buildFarmHudSnapshot(world, 2000);
  assert.ok(afterWalkSnap.basketCollectedEggs > 0);
  assert.equal(afterWalkSnap.villainInteractionPoints, 0);
  assert.equal(afterWalkSnap.heroInteractionPoints, 0);
  assert.equal(afterWalkSnap.villainInteractionPct, 0);
  assert.equal(afterWalkSnap.heroInteractionPct, 0);

  // Villain gift (tier 2 = +130) & 100 likes (+5) raise ONLY Villain interaction points by exact card values
  applyFarmGift(world, { team: 'villain', tier: 2, viewerId: 'v1', username: 'vila' }, 3000);
  applyFarmLikes(world, 100, undefined, 3200);
  const afterVillainSnap = buildFarmHudSnapshot(world, 3300);
  assert.equal(afterVillainSnap.villainInteractionPoints, 135); // 130 + 5
  assert.equal(afterVillainSnap.heroInteractionPoints, 0);
  assert.equal(afterVillainSnap.heroInteractionPct, 0);
  assert.ok(afterVillainSnap.villainInteractionPct > 0);

  // Hero gift (tier 3 = 420) & 3 shares (5) raise ONLY Hero interaction points by exact card values
  applyFarmGift(world, { team: 'hero', tier: 3, viewerId: 'h1', username: 'heroi' }, 4000);
  applyFarmShares(world, 3, undefined, 4200);
  const afterHeroSnap = buildFarmHudSnapshot(world, 4300);
  assert.equal(afterHeroSnap.villainInteractionPoints, 135);
  assert.equal(afterHeroSnap.heroInteractionPoints, 425); // 420 + 5
  assert.equal(afterHeroSnap.heroInteractionPct, Math.round((425 / INITIAL_EGGS) * 100));
});

test('vacuum egg pickup ALWAYS sucks eggs strictly in a narrow front cone ahead of camera and never from sides or behind', () => {
  const world = createFarmFuryWorld({ initialPhase: 'playing' });
  assert.equal(world.hero.tool, 'vacuum');
  world.player.x = 0;
  world.player.z = 2;
  world.player.yaw = 0; // facing -Z (forward = (0, -1))

  const forwardX = -Math.sin(world.player.yaw);
  const forwardZ = -Math.cos(world.player.yaw);
  const rightX = Math.cos(world.player.yaw);
  const rightZ = -Math.sin(world.player.yaw);

  for (let i = 0; i < 8; i += 1) {
    const res = collectNearbyEggsWithBasket(world, BASKET_PICKUP_INTERVAL_SEC);
    assert.equal(res.collectedCount, 1);
    const picked = world.vacuumedEggs[world.vacuumedEggs.length - 1];
    assert.ok(picked);
    const relX = picked.startX - world.player.x;
    const relZ = picked.startZ - world.player.z;
    const fwdDist = relX * forwardX + relZ * forwardZ;
    const latDist = Math.abs(relX * rightX + relZ * rightZ);
    assert.ok(
      fwdDist >= 2.25,
      `sucked egg must be strictly ahead of vacuum nozzle (got fwdDist=${fwdDist.toFixed(2)})`,
    );
    assert.ok(
      latDist <= fwdDist * 0.31 + 0.01,
      `sucked egg must stay inside narrow front suction cone (lat=${latDist.toFixed(2)}, fwd=${fwdDist.toFixed(2)})`,
    );
  }
});

test('vacuum pickup with visibleSlotLimit strictly collects ONLY currently rendered eggs and never ghost slots', () => {
  const world = createFarmFuryWorld({ initialPhase: 'playing' });
  world.player.x = 0;
  world.player.z = 2;
  world.player.yaw = 0;

  const visibleLimit = 1800;
  const visibleCoordsBefore = new Set<string>();
  for (let i = 0; i < visibleLimit; i += 1) {
    const s = world.groundEggSlots[i];
    visibleCoordsBefore.add(`${s.x.toFixed(4)},${s.z.toFixed(4)}`);
  }

  for (let k = 0; k < 5; k += 1) {
    const res = collectNearbyEggsWithBasket(world, BASKET_PICKUP_INTERVAL_SEC, undefined, visibleLimit);
    if (res.collectedCount === 0) break;
    const picked = world.vacuumedEggs[world.vacuumedEggs.length - 1];
    const key = `${picked.startX.toFixed(4)},${picked.startZ.toFixed(4)}`;
    assert.equal(
      visibleCoordsBefore.has(key),
      true,
      `picked egg at (${key}) must come from a real rendered floor slot (< ${visibleLimit}), never a ghost slot`,
    );
  }
});

test('virtual joystick maintains exact 100% PC-WASD speed parity at rim and far outside maxRadius in all directions', () => {
  const maxRadius = 30;

  // Inside deadzone -> zero movement
  const dz = computeVirtualJoystickVector(1.5, -1.0, maxRadius);
  assert.equal(dz.moveX, 0);
  assert.equal(dz.moveY, 0);
  assert.equal(dz.magnitude, 0);

  // Cardinal & diagonal drags AT maxRadius, AT wheel rim (50px), and FAR outside (120px, 350px)
  // MUST ALL output exact unit magnitude = 1.0 (regression guard for clamped-dx / unclamped-dist bug!)
  const samples: ReadonlyArray<[number, number]> = [
    [0, -30], // up at maxRadius
    [0, -50], // up at wheel rim
    [0, -120], // up dragged far outside
    [0, -350], // up dragged way off-control
    [0, 140], // down dragged far outside
    [110, 0], // right dragged far outside
    [-160, 0], // left dragged far outside
    [120, -120], // diagonal up-right far outside
    [-95, 130], // diagonal down-left far outside
  ];

  for (const [dx, dy] of samples) {
    const res = computeVirtualJoystickVector(dx, dy, maxRadius);
    const outMag = Math.hypot(res.moveX, res.moveY);
    assert.ok(
      Math.abs(outMag - 1.0) < 1e-6,
      `joystick drag (${dx}, ${dy}) must output full speed magnitude 1.0 (got ${outMag.toFixed(4)})`,
    );
    const knobDist = Math.hypot(res.knobX, res.knobY);
    assert.ok(
      knobDist <= maxRadius + 1e-6,
      `visual knob must stay clamped within maxRadius=${maxRadius} (got ${knobDist.toFixed(2)})`,
    );
  }

  // End-to-end physics parity: dragging joystick 150px UP walks the EXACT same distance as holding W on PC!
  const worldWasd = createFarmFuryWorld({ initialPhase: 'playing' });
  const worldJoy = createFarmFuryWorld({ initialPhase: 'playing' });
  const joyUp = computeVirtualJoystickVector(0, -150, maxRadius);

  for (let i = 0; i < 30; i += 1) {
    stepPlayerMovement(worldWasd, { forward: 1, right: 0 }, 0.033);
    stepPlayerMovement(worldJoy, { forward: -joyUp.moveY, right: joyUp.moveX }, 0.033);
  }
  const distWasd = Math.abs(worldWasd.player.z - PLAYER_SPAWN_Z);
  const distJoy = Math.abs(worldJoy.player.z - PLAYER_SPAWN_Z);
  assert.ok(distWasd > 6.5, `expected brisk 1s walk distance, got ${distWasd.toFixed(2)}m`);
  assert.ok(
    Math.abs(distJoy - distWasd) < 1e-4,
    `joystick drag distance (${distJoy.toFixed(4)}m) must match PC WASD (${distWasd.toFixed(4)}m)`,
  );
});

test('1:1 full 10,000-egg floor sync: cleaning eggs removes them permanently and NEVER pops hidden eggs onto the map', () => {
  const world = createFarmFuryWorld({ initialPhase: 'playing' });
  assert.equal(world.eggCount, INITIAL_EGGS);
  assert.equal(world.eggCount, 10000);

  // Snapshot all 10,000 initially visible egg coordinates (slots 0..9999)
  const initialVisibleKeys = new Set<string>();
  for (let i = 0; i < world.eggCount; i += 1) {
    const s = world.groundEggSlots[i];
    initialVisibleKeys.add(`${s.x.toFixed(4)},${s.z.toFixed(4)}`);
  }

  // Walk through the barn cleaning 150 eggs with exact 1:1 visibleSlotLimit === world.eggCount
  const cleanedKeys = new Set<string>();
  for (let step = 0; step < 150; step += 1) {
    stepPlayerMovement(world, { forward: 1, right: 0 }, 0.04);
    const res = collectNearbyEggsWithBasket(
      world,
      BASKET_PICKUP_INTERVAL_SEC,
      undefined,
      world.eggCount,
    );
    if (res.collectedCount > 0) {
      const picked = world.vacuumedEggs[world.vacuumedEggs.length - 1];
      cleanedKeys.add(`${picked.startX.toFixed(4)},${picked.startZ.toFixed(4)}`);
    }
  }

  assert.ok(cleanedKeys.size >= 40, `expected to clean dozens of eggs, cleaned ${cleanedKeys.size}`);
  assert.equal(world.eggCount, INITIAL_EGGS - world.basketCollectedEggs);

  // Every remaining visible egg (0 .. world.eggCount - 1) MUST belong to the original 10,000 set
  // (zero hidden eggs from 10000..19999 popping onto the floor!) and NONE may be in cleanedKeys
  for (let i = 0; i < world.eggCount; i += 1) {
    const s = world.groundEggSlots[i];
    const key = `${s.x.toFixed(4)},${s.z.toFixed(4)}`;
    assert.equal(
      initialVisibleKeys.has(key),
      true,
      `unexpected hidden egg popped onto floor at (${key}) while cleaning`,
    );
    assert.equal(
      cleanedKeys.has(key),
      false,
      `cleaned egg at (${key}) must stay permanently removed from the active floor`,
    );
  }
});

test('Hero gift deploys a 3D Ceiling Vacuum that descends from the roof, progressively sucks real floor eggs upward, and retracts back to the ceiling', () => {
  const world = createFarmFuryWorld({ initialPhase: 'playing' });
  const now = 10_000;

  const res = applyFarmGift(
    world,
    {
      team: 'hero',
      tier: 3,
      viewerId: 'vacuum_hero_1',
      username: 'aspirador_pro',
      avatarUrl: 'https://cdn.example/hero.png',
    },
    now,
  );

  assert.equal(res.appliedEggs, 420);
  assert.equal(world.activeFarmers.length, 1);
  const vac = world.activeFarmers[0];
  // 1. Spawns high in the barn ceiling rafters WITHOUT deducting all 420 eggs instantaneously!
  assert.equal(vac.y, CEILING_VACUUM_START_Y);
  assert.ok(vac.y > 8.0);
  assert.equal(world.eggCount, INITIAL_EGGS, 'hero gift must NOT subtract all eggs immediately');
  assert.equal(vac.pendingEggsToSuck, 420);

  // 2. Smoothly descends to hover height over the egg-covered barn floor
  let t = now;
  const descentSteps = Math.ceil((CEILING_VACUUM_DESCENT_SEC + 0.15) / 0.05);
  for (let i = 0; i < descentSteps; i += 1) {
    t += 50;
    stepFarmFuryWorld(world, 0.05, t);
  }
  assert.ok(
    Math.abs(vac.y - CEILING_VACUUM_HOVER_Y) <= 0.25,
    `expected vacuum to hover near ${CEILING_VACUUM_HOVER_Y}, got ${vac.y}`,
  );

  // 3. Actively and progressively lifts REAL floor eggs upward into the ceiling vacuum nozzle
  let sawUpwardEgg = false;
  let sawIntermediateCount = false;
  const countBeforeHoverLoop = world.eggCount;
  for (let i = 0; i < 30; i += 1) {
    t += 50;
    stepFarmFuryWorld(world, 0.05, t);
    if (world.vacuumedEggs.some((ve) => ve.targetMode === 'farmer' && ve.y > 0.25)) {
      sawUpwardEgg = true;
    }
    if (world.eggCount < INITIAL_EGGS && world.eggCount > INITIAL_EGGS - 420) {
      sawIntermediateCount = true;
    }
  }
  assert.equal(sawUpwardEgg, true, 'expected real floor eggs to lift upward toward the ceiling vacuum nozzle');
  assert.equal(sawIntermediateCount, true, 'expected eggCount to decrease progressively while vacuuming');
  assert.ok(world.eggCount < countBeforeHoverLoop, 'expected eggCount to keep ticking down during suction');
  assert.ok(world.dirtyEggIndices.length > 0, 'expected real floor egg slots to be swap-removed under nozzle');

  // 4. Retracts back up toward the barn ceiling during the final retraction phase after clearing 100% of appliedEggs
  const targetElapsedBeforeDespawn = vac.duration - CEILING_VACUUM_RETRACT_SEC * 0.25;
  while (vac.elapsed < targetElapsedBeforeDespawn && world.activeFarmers.length > 0) {
    t += 50;
    stepFarmFuryWorld(world, 0.05, t);
  }
  assert.equal(world.activeFarmers.length, 1);
  assert.equal(vac.pendingEggsToSuck, 0);
  assert.equal(world.eggCount, INITIAL_EGGS - 420, 'expected 100% of appliedEggs sucked before retraction completes');
  assert.ok(
    vac.y > CEILING_VACUUM_HOVER_Y + 2.5,
    `expected vacuum to retract high toward ceiling before despawn, got y=${vac.y}`,
  );

  // 5. Despawns cleanly once retraction completes
  for (let i = 0; i < 20; i += 1) {
    t += 50;
    stepFarmFuryWorld(world, 0.05, t);
  }
  assert.equal(world.activeFarmers.length, 0);
});

test('strict registered-gift matcher accepts ONLY gifts registered in the game (including 500-coin gifts) and ignores all unregistered gifts', () => {
  const registeredRules = [
    { id: 'global-destroyer-1', selectedGiftId: 5827, selectedGiftName: 'Ice Cream Cone', minDiamonds: 1, active: true },
    { id: 'global-destroyer-3', selectedGiftId: 5657, selectedGiftName: 'Lollipop', minDiamonds: 10, active: true },
    { id: 'global-destroyer-5', selectedGiftId: 14488, selectedGiftName: 'Capybara', minDiamonds: 30, active: true },
    { id: 'global-destroyer-6', selectedGiftId: 5762, selectedGiftName: 'Hand Hearts', minDiamonds: 100, active: true },
    { id: 'global-destroyer-7', selectedGiftId: 6425, selectedGiftName: 'Bowknot', minDiamonds: 200, active: true },
    { id: 'farm-destroyer-6', selectedGiftId: 7168, selectedGiftName: 'Money Gun', minDiamonds: 500, active: true },
    { id: 'global-builder-1', selectedGiftId: 5655, selectedGiftName: 'Rose', minDiamonds: 1, active: true },
    { id: 'global-builder-3', selectedGiftId: 6560, selectedGiftName: 'Tiny Diny', minDiamonds: 10, active: true },
    { id: 'global-builder-5', selectedGiftId: 5879, selectedGiftName: 'Doughnut', minDiamonds: 30, active: true },
    { id: 'global-builder-6', selectedGiftId: 5662, selectedGiftName: 'Confetti', minDiamonds: 100, active: true },
    { id: 'global-builder-7', selectedGiftId: 6042, selectedGiftName: 'Gold Medal', minDiamonds: 200, active: true },
    { id: 'farm-builder-6', selectedGiftId: 9948, selectedGiftName: "You're Amazing", minDiamonds: 500, active: true },
  ];

  // Exact registered gifts (including 500-coin Money Gun and curly-apostrophe You’re Amazing) MUST match
  assert.equal(
    matchRegisteredFarmGiftRule(registeredRules, { giftId: 7168, giftName: 'Money Gun', diamondCount: 500 })?.id,
    'farm-destroyer-6',
  );
  assert.equal(
    matchRegisteredFarmGiftRule(registeredRules, { giftId: 9948, giftName: 'You’re Amazing', diamondCount: 500 })?.id,
    'farm-builder-6',
  );
  assert.equal(
    matchRegisteredFarmGiftRule(registeredRules, { giftId: null, giftName: "You're Amazing", diamondCount: 500 })?.id,
    'farm-builder-6',
  );
  assert.equal(
    matchRegisteredFarmGiftRule(registeredRules, { giftId: 5655, giftName: 'Rose', diamondCount: 1 })?.id,
    'global-builder-1',
  );

  // Unregistered gifts MUST ALL return null (1000-coin Galaxy, 29999-coin Lion, 500-coin unregistered VR Goggles,
  // 5-coin Panda, 20-coin Perfume, substring-similar "Super Rose", or mismatched diamondCount)
  assert.equal(
    matchRegisteredFarmGiftRule(registeredRules, { giftId: 11046, giftName: 'Galaxy', diamondCount: 1000 }),
    null,
  );
  assert.equal(
    matchRegisteredFarmGiftRule(registeredRules, { giftId: 6369, giftName: 'Lion', diamondCount: 29999 }),
    null,
  );
  assert.equal(
    matchRegisteredFarmGiftRule(registeredRules, { giftId: 10667, giftName: 'VR Goggles', diamondCount: 500 }),
    null,
  );
  assert.equal(
    matchRegisteredFarmGiftRule(registeredRules, { giftId: 37, giftName: 'Panda', diamondCount: 5 }),
    null,
  );
  assert.equal(
    matchRegisteredFarmGiftRule(registeredRules, { giftId: 5658, giftName: 'Perfume', diamondCount: 20 }),
    null,
  );
  assert.equal(
    matchRegisteredFarmGiftRule(registeredRules, { giftId: 99999, giftName: 'Super Rose', diamondCount: 1 }),
    null,
  );
  assert.equal(
    matchRegisteredFarmGiftRule(registeredRules, { giftId: 7168, giftName: 'Money Gun', diamondCount: 1000 }),
    null,
  );

  // Swapping Tier 6 Villain to VR Goggles (500 coins) immediately enables VR Goggles and disables Money Gun
  const swappedRules = registeredRules.map((r) =>
    r.id === 'farm-destroyer-6'
      ? { ...r, selectedGiftId: 10667, selectedGiftName: 'VR Goggles' }
      : r,
  );
  assert.equal(
    matchRegisteredFarmGiftRule(swappedRules, { giftId: 10667, giftName: 'VR Goggles', diamondCount: 500 })?.id,
    'farm-destroyer-6',
  );
  assert.equal(
    matchRegisteredFarmGiftRule(swappedRules, { giftId: 7168, giftName: 'Money Gun', diamondCount: 500 }),
    null,
  );
});

test('10->0 hero defense countdown starts at 0 eggs, cancels if ANY villain attacks (gift or likes), and only counts victory after reaching 0 uninterrupted', () => {
  const world = createFarmFuryWorld({ initialPhase: 'playing' });
  world.eggCount = 5;

  // 1. Collect last 5 eggs via 3 shares -> enters hero_countdown (10 -> 0), victory NOT counted yet!
  const shareRes = applyFarmShares(world, 3, undefined, 1000);
  assert.equal(shareRes.winnerTriggered, null);
  assert.equal(world.eggCount, 0);
  assert.equal(world.phase, 'hero_countdown');
  assert.equal(world.winner, null);
  assert.equal(world.heroRoundWins, 0);
  assert.equal(world.victoryCount, 0);
  assert.equal(buildFarmHudSnapshot(world, 1000).heroVictoryCountdownSec, 10);

  // Step 4 seconds -> countdown should read 6 and still NOT be a victory
  let now = 1000;
  for (let i = 0; i < 80; i += 1) {
    now += 50;
    stepFarmFuryWorld(world, 0.05, now);
  }
  assert.equal(world.phase, 'hero_countdown');
  assert.equal(buildFarmHudSnapshot(world, now).heroVictoryCountdownSec, 6);
  assert.equal(world.heroRoundWins, 0);

  // 2. Villain gift arrives at 6s -> MUST IMMEDIATELY CANCEL countdown and return to playing with eggs!
  const interrupt = applyFarmGift(
    world,
    { team: 'villain', tier: 1, viewerId: 'v_save', username: 'vilao_salvador' },
    now + 100,
  );
  assert.equal(interrupt.appliedEggs, 12);
  assert.equal(world.phase, 'playing');
  assert.equal(world.heroVictoryCountdownSec, 0);
  assert.equal(world.eggCount, 12);
  assert.equal(world.heroRoundWins, 0);
  assert.equal(world.victoryCount, 0);

  // 3. Collect those 12 eggs again via Hero vacuum -> restarts a fresh 10s countdown
  applyFarmGift(world, { team: 'hero', tier: 1, viewerId: 'h_clean', username: 'heroi_limpa' }, now + 200);
  now += 200;
  for (let i = 0; i < 160 && world.eggCount > 0; i += 1) {
    now += 50;
    stepFarmFuryWorld(world, 0.05, now);
  }
  assert.equal(world.eggCount, 0);
  assert.equal(world.phase, 'hero_countdown');
  assert.equal(buildFarmHudSnapshot(world, now).heroVictoryCountdownSec, 10);

  // 4. Villain 100 likes arrives during countdown -> ALSO cancels countdown & adds +5 eggs!
  applyFarmLikes(world, 100, undefined, now + 100);
  assert.equal(world.phase, 'playing');
  assert.equal(world.heroVictoryCountdownSec, 0);
  assert.equal(world.eggCount, 5);
  assert.equal(world.heroRoundWins, 0);

  // 5. Collect final 5 eggs via shares and let the full 10 -> 0 countdown finish with NO villain -> NOW counts Hero victory!
  applyFarmShares(world, 3, undefined, now + 200);
  assert.equal(world.phase, 'hero_countdown');
  now += 200;
  for (let i = 0; i < 205 && world.winner === null; i += 1) {
    now += 50;
    stepFarmFuryWorld(world, 0.05, now);
  }
  assert.equal(world.phase, 'victory');
  assert.equal(world.winner, 'hero');
  assert.equal(world.heroRoundWins, 1);
  assert.equal(world.victoryCount, 1);
});

test('Hero ceiling vacuums seek real egg-rich areas, never sweep empty planks, and travel between distant egg patches until quota is met', () => {
  const world = createFarmFuryWorld({ initialPhase: 'playing' });

  // Place player in empty South-East corner and pack ALL 50 remaining eggs into two isolated patches:
  // Patch A (20 eggs) in North-West (-11, -14) and Patch B (30 eggs) in North-East (11, -14)
  world.player.x = 10.0;
  world.player.z = 14.0;
  world.player.yaw = 0;
  world.eggCount = 50;

  // Rebuild slots cleanly into the two isolated patches (slots 0..49 are active eggs)
  const freshSlots = world.groundEggSlots.map((s) => ({ ...s }));
  for (let i = 0; i < 20; i += 1) {
    freshSlots[i] = {
      ...freshSlots[i],
      x: -11.0 + (i % 5) * 0.25,
      z: -14.0 + Math.floor(i / 5) * 0.25,
    };
  }
  for (let i = 20; i < 50; i += 1) {
    const j = i - 20;
    freshSlots[i] = {
      ...freshSlots[i],
      x: 11.0 + (j % 6) * 0.25,
      z: -14.0 + Math.floor(j / 6) * 0.25,
    };
  }
  world.groundEggSlots = freshSlots;

  // findBestEggAreaForVacuum from empty player area MUST identify one of the real egg patches (NEVER empty floor!)
  const bestArea = findBestEggAreaForVacuum(world, world.player.x, world.player.z);
  assert.ok(bestArea !== null);
  assert.ok(
    bestArea.z < -12.0 && (bestArea.x > 9.0 || bestArea.x < -9.0),
    `expected vacuum target inside real egg patch, got (${bestArea.x.toFixed(2)}, ${bestArea.z.toFixed(2)})`,
  );

  // Deploy Tier 2 Hero gift (130 eggs quota > 50 available eggs):
  // Vacuum MUST spawn directly over Patch B (closest egg patch to player) instead of empty floor at (10, 10)
  const nowStart = 10_000;
  applyFarmGift(world, { team: 'hero', tier: 2, viewerId: 'seeker_1', username: 'buscador' }, nowStart);
  assert.equal(world.activeFarmers.length, 1);
  const vac = world.activeFarmers[0];
  assert.ok(
    vac.z < -11.5 && vac.x > 8.5,
    `vacuum must spawn over real Patch B eggs, NOT empty player area (got x=${vac.x.toFixed(2)}, z=${vac.z.toFixed(2)})`,
  );

  // Step until all 50 eggs across BOTH distant patches are sucked, verifying that EVERY vacuumed egg
  // was lifted strictly while the vacuum was physically over that egg's area (never teleported across the barn!)
  let t = nowStart;
  let reachedPatchA = false;
  for (let step = 0; step < 260 && world.eggCount > 0; step += 1) {
    const prevVacLen = world.vacuumedEggs.length;
    t += 50;
    stepFarmFuryWorld(world, 0.05, t);
    if (vac.x < -8.0 && vac.z < -11.5) {
      reachedPatchA = true;
    }
    for (let k = prevVacLen; k < world.vacuumedEggs.length; k += 1) {
      const ve = world.vacuumedEggs[k];
      if (ve.targetMode === 'farmer') {
        const liftDist = Math.hypot(ve.startX - vac.x, ve.startZ - vac.z);
        assert.ok(
          liftDist <= 4.2,
          `vacuum must physically be over the egg area before sucking (liftDist=${liftDist.toFixed(2)}m)`,
        );
      }
    }
  }

  assert.equal(reachedPatchA, true, 'vacuum must travel to distant Patch A after clearing Patch B');
  assert.equal(world.eggCount, 0, 'vacuum must clean both real egg patches completely');
  assert.equal(world.phase, 'hero_countdown', 'clearing all eggs must trigger 10->0 hero defense countdown');

  // Once all eggs are gone, vacuum retracts cleanly within ~1s instead of hovering over empty planks
  for (let i = 0; i < 30; i += 1) {
    t += 50;
    stepFarmFuryWorld(world, 0.05, t);
  }
  assert.equal(world.activeFarmers.length, 0, 'vacuum must retract and despawn once no eggs remain');
});





