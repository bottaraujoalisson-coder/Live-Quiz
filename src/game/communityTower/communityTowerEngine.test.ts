import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOMB_FUSE_AFTER_CONTACT_SEC,
  BOMB_SALVO_TIMING_TABLE,
  BRICKS_PER_DRONE_OR_BOMB,
  BRICK_PLACEMENT_TIMING_TABLE,
  DRONE_BRICK_INTERVAL_SEC,
  MAX_ACTIVE_DRONES,
  PROGRESSIVE_BOMB_TIERS,
  PROGRESSIVE_VEHICLE_TIERS,
  SOCIAL_TIER_BLOCKS,
  SPECIAL_EFFECT_DURATION_SEC,
  TIER_SIZE_STEP_PCT,
  TOWER_STAGES,
  TOP_VICTORY_COUNTDOWN_MS,
  WALL_COLS,
  WALL_ROWS,
  WALL_TOTAL_BLOCKS,
  getBombSalvoTimingForBlocks,
  getBrickPlacementTimingForCount,
  getStageForRow,
  getTierSizeScaleForBricks,
  resolveBombSpriteForBricks,
  resolveVehicleSpriteForBricks,
} from './types.ts';
import {
  createDefaultGiftRules,
  createDefaultSocialRules,
  getInteractionLabelForRule,
  mapGlobalGiftConfigsToTowerRules,
} from './eventManager.ts';
import {
  LIVE_INTERACTION_SLOT_DEFS,
  LIVE_SLOT_COLLAPSE_MS,
  createBoundedEventDeduper,
  createEmptyLiveSlotsMap,
  upsertLiveInteractionSlot,
} from './liveInteractionSlots.ts';
import {
  BRICK_HEIGHT_2D,
  BRICK_WIDTH_2D,
  CAMERA_RISE_START_ROW,
  ENERGY_BOOST_MULTIPLIER,
  ICE_SLOW_MULTIPLIER,
  applyLocalizedBombDamage,
  buildHudSnapshotFromWorld,
  createTower2DWorld,
  deliverHeroBricks,
  enqueueDroneOrder,
  enqueueSplitGiftOrders,
  findNextBuilderTarget,
  getBrickWorldPosition,
  getCellIndex,
  getColumnAtWorldX,
  getColumnStackHeight,
  getColumnSurfaceY,
  getEffectiveBuildSpeedFactor,
  hasFloatingBricks,
  isTopRowComplete,
  processLikesBatchForTower,
  processMemberJoinForTower,
  processNewFollowerForTower,
  processShareForTower,
  recalculateTowerMetrics,
  resetCommunityTowerScoreboard,
  resolveCommunityTowerRound,
  setBuilderControlMode,
  setBuilderManualInput,
  setTowerCameraViewport,
  stepTower2DWorld,
} from './physicsEngine.ts';
import { createDefaultGlobalGiftConfigs } from '../../utils/globalGiftConfig.ts';

test('2D tower grid supports 3,000 uniformly aligned bricks (10 per row x 300 rows) and changes color every 10 rows', () => {
  assert.equal(WALL_ROWS, 300);
  assert.equal(WALL_COLS, 10);
  assert.equal(WALL_TOTAL_BLOCKS, 3000);
  assert.equal(TOWER_STAGES.length, 8);

  const seenCoords = new Set<string>();
  for (let r = 0; r < WALL_ROWS; r += 1) {
    for (let c = 0; c < WALL_COLS; c += 1) {
      const pos = getBrickWorldPosition(r, c);
      const key = `${pos.x}:${pos.y}`;
      assert.equal(seenCoords.has(key), false, `Overlap detected at row ${r} col ${c}`);
      seenCoords.add(key);
      if (c > 0) {
        const prevCol = getBrickWorldPosition(r, c - 1);
        assert.equal(pos.x - prevCol.x, BRICK_WIDTH_2D);
      }
      if (r > 0) {
        const prevRow = getBrickWorldPosition(r - 1, c);
        assert.equal(pos.y - prevRow.y, BRICK_HEIGHT_2D);
      }
    }
  }
  assert.equal(seenCoords.size, 3000);

  for (let band = 0; band < 30; band += 1) {
    const expectedStage: number = band % TOWER_STAGES.length;
    assert.equal(getStageForRow(band * 10).index, expectedStage);
    assert.equal(getStageForRow(band * 10 + 9).index, expectedStage);
  }
  assert.notEqual(getStageForRow(9).primaryColor, getStageForRow(10).primaryColor);
  assert.notEqual(getStageForRow(79).primaryColor, getStageForRow(80).primaryColor);
  assert.notEqual(getStageForRow(289).primaryColor, getStageForRow(290).primaryColor);
});

test('new 7-tier table (12, 63, 130, 270, 420, 1450, 3000), exact brick/bomb timing tables, +12.50% scaling, and 0.04s bomb fuse', () => {
  assert.equal(SOCIAL_TIER_BLOCKS, 5);
  assert.equal(SPECIAL_EFFECT_DURATION_SEC, 5.0);
  assert.equal(DRONE_BRICK_INTERVAL_SEC, 0.02);
  assert.equal(BOMB_FUSE_AFTER_CONTACT_SEC, 0.04);
  assert.equal(TIER_SIZE_STEP_PCT, 0.125);
  assert.equal(BRICKS_PER_DRONE_OR_BOMB, 12);
  assert.equal(ICE_SLOW_MULTIPLIER, 0.5);
  assert.equal(ENERGY_BOOST_MULTIPLIER, 1.5);
  assert.equal(CAMERA_RISE_START_ROW, 5);

  assert.deepEqual(
    BRICK_PLACEMENT_TIMING_TABLE.map((t) => [t.brickCount, t.perBrickSec, t.totalSec]),
    [
      [5, 0.02, 0.1],
      [12, 0.018, 0.22],
      [63, 0.015, 0.95],
      [130, 0.012, 1.56],
      [270, 0.009, 2.43],
      [420, 0.007, 2.94],
      [1450, 0.0045, 6.53],
      [3000, 0.003, 9.0],
    ],
  );
  assert.deepEqual(
    BOMB_SALVO_TIMING_TABLE.map((t) => [t.blockCount, t.totalSec, t.bombsReleased]),
    [
      [5, 0.1, 1],
      [12, 0.22, 3],
      [63, 0.95, 13],
      [130, 1.56, 26],
      [270, 2.43, 54],
      [420, 2.94, 84],
      [1450, 6.53, 290],
      [3000, 9.0, 600],
    ],
  );
  assert.equal(getBrickPlacementTimingForCount(130).perBrickSec, 0.012);
  assert.equal(getBombSalvoTimingForBlocks(130).bombsReleased, 26);
  assert.equal(getBombSalvoTimingForBlocks(3000).totalSec, 9.0);

  const expectedPoints = [12, 63, 130, 270, 420, 1450, 3000];
  assert.deepEqual(
    PROGRESSIVE_BOMB_TIERS.map((b) => [b.categoryLabel, b.coins, b.blockCount]),
    [
      ['Presente 1', 1, 12],
      ['Presente 2', 5, 63],
      ['Presente 3', 10, 130],
      ['Presente 4', 20, 270],
      ['Presente 5', 30, 420],
      ['Presente 6', 100, 1450],
      ['Presente 7', 200, 3000],
    ],
  );
  assert.deepEqual(
    PROGRESSIVE_VEHICLE_TIERS.map((v) => [v.categoryLabel, v.coins, v.blockCount]),
    [
      ['Presente 1', 1, 12],
      ['Presente 2', 5, 63],
      ['Presente 3', 10, 130],
      ['Presente 4', 20, 270],
      ['Presente 5', 30, 420],
      ['Presente 6', 100, 1450],
      ['Presente 7', 200, 3000],
    ],
  );

  // Exact +12.50% size growth per tier: 1.00, 1.125, 1.25, 1.375, 1.50, 1.625, 1.75
  for (let i = 0; i < expectedPoints.length; i += 1) {
    const pts = expectedPoints[i];
    assert.equal(getTierSizeScaleForBricks(pts), 1 + i * 0.125);
    assert.equal(resolveBombSpriteForBricks(pts), 'bomb_small');
    assert.equal(resolveVehicleSpriteForBricks(pts), 'vehicle_drone_small');
  }

  assert.equal(MAX_ACTIVE_DRONES, 48);
  const rules = createDefaultGiftRules();
  const builderRules = rules.filter((r) => r.side === 'builders');
  const destroyerRules = rules.filter((r) => r.side === 'destroyers');
  assert.equal(builderRules.length, 7);
  assert.equal(destroyerRules.length, 7);
  assert.equal(getInteractionLabelForRule(builderRules[0]), 'Drone');
  assert.equal(getInteractionLabelForRule(destroyerRules[0]), 'Bomba');
});

test('autonomous builder builds bricks, NEVER stands inside bricks or floats, and does NOT inflate Construtores score', () => {
  const world = createTower2DWorld(0, 2); // 2 * 10 = 20 initial bricks
  assert.equal(world.activeBlocksCount, 20);
  assert.equal(world.totalBuiltBricks, 0);
  assert.equal(hasFloatingBricks(world), false);

  for (let i = 0; i < 160; i += 1) {
    stepTower2DWorld(world, 0.05);
    const col = getColumnAtWorldX(world.builder.worldX);
    const surfaceY = getColumnSurfaceY(world, col);
    assert.ok(
      world.builder.worldY >= surfaceY - 0.01,
      `Builder feet (${world.builder.worldY}) must NEVER be inside bricks (surfaceY=${surfaceY}) at tick ${i}`,
    );
    assert.equal(hasFloatingBricks(world), false, `Zero floating bricks invariant broken at tick ${i}`);
  }
  assert.ok(world.activeBlocksCount > 20, 'Autonomous builder should advance the tower');
  assert.equal(world.totalBuiltBricks, 0, 'Construtores score MUST remain 0 without live Construtores interactions');
  assert.equal(world.buildersPower, 0);

  const hud = buildHudSnapshotFromWorld(world, false, 100, 5);
  assert.equal(hud.buildersPct, 50);
  assert.equal(hud.destroyersPct, 50);
  assert.equal(hud.likesThreshold, 100);
});

test('zoomed-out camera starts rising right after Row 5 (not Row 10) and keeps builder visible in 16:9 and 9:16', () => {
  const world = createTower2DWorld(0, 2);
  setTowerCameraViewport(world, 1280, 720);
  setBuilderControlMode(world, 'manual');

  // Zoomed out comfortably (< 0.75 on desktop)
  assert.ok(world.camera.zoom <= 0.74, `Camera should be zoomed out (got ${world.camera.zoom})`);

  // Settle camera at row 3 (below row 5)
  for (let i = 0; i < 40; i += 1) {
    stepTower2DWorld(world, 0.05);
  }
  const camYAtRow2 = world.camera.y;

  // Build up to row 8 (between row 5 and row 10!) -> camera MUST ALREADY have risen!
  for (let r = 2; r < 8; r += 1) {
    for (let c = 0; c < WALL_COLS; c += 1) {
      world.cells[getCellIndex(r, c)].status = 'intact';
    }
  }
  recalculateTowerMetrics(world);
  world.builder.col = 5;
  world.builder.worldX = getBrickWorldPosition(8, 5).x;
  world.builder.worldY = getColumnSurfaceY(world, 5);

  for (let i = 0; i < 60; i += 1) {
    stepTower2DWorld(world, 0.05);
  }
  assert.ok(
    world.camera.y > camYAtRow2 + 30,
    `Camera must start rising after Row 5 (row2 camY=${camYAtRow2}, row8 camY=${world.camera.y})`,
  );

  // Verify portrait viewport stays zoomed out and tracks builder visibly
  setTowerCameraViewport(world, 390, 844);
  assert.ok(world.camera.zoom <= 0.58, `Portrait camera should be zoomed out (got ${world.camera.zoom})`);
  for (let i = 0; i < 40; i += 1) {
    stepTower2DWorld(world, 0.05);
  }
  const portraitProjY = 844 * 0.5 - (world.builder.worldY - world.camera.y) * world.camera.zoom;
  assert.ok(portraitProjY > 180 && portraitProjY < 790, `Builder must stay visible in portrait (got y=${portraitProjY})`);
});

test('100 INDIVIDUAL Likes per viewer trigger Destruidores -50% slow (0.5x) for 5s AND -5 blocks (never summed across viewers)', () => {
  const world = createTower2DWorld(0, 6); // 60 bricks
  setBuilderControlMode(world, 'manual');
  const social = createDefaultSocialRules();
  assert.equal(social.likesThreshold, 100);
  assert.equal(social.likesBoostDurationSec, 5);
  assert.equal(social.likesBlocks, 5);

  // Viewer A sends 60 likes, Viewer B sends 60 likes -> 120 combined, but neither reached 100 individually
  assert.equal(processLikesBatchForTower(world, 60, { id: 'viewer-a', name: 'Ana' }, social), 0);
  assert.equal(processLikesBatchForTower(world, 60, { id: 'viewer-b', name: 'Bruno' }, social), 0);
  assert.equal(world.iceSlowTimer, 0);
  assert.equal(world.likesAccumulator, 60);

  // Pre-activate boost so we prove likes immediately clear opposing speed boost!
  world.energyBoostTimer = 4.0;

  // Viewer A sends 45 more likes (105 total) -> triggers -50% slow for 5s AND -5 blocks bomb salvo, remainder 5
  const triggered = processLikesBatchForTower(world, 45, { id: 'viewer-a', name: 'Ana' }, social);
  assert.equal(triggered, 1);
  assert.equal(world.viewerLikesAccumulator['viewer-a'], 5);
  assert.equal(world.viewerLikesAccumulator['viewer-b'], 60);
  assert.equal(world.iceSlowTimer, 5.0);
  assert.equal(world.energyBoostTimer, 0, 'Slow must clear opposing speed boost immediately');
  assert.equal(getEffectiveBuildSpeedFactor(world), 0.5);
  assert.equal(world.activeBombSalvos.length, 1);
  assert.equal(world.activeBombSalvos[0].totalBlocks, 5);
  assert.equal(world.activeBombSalvos[0].bombsTotal, 1);

  for (let i = 0; i < 110; i += 1) {
    stepTower2DWorld(world, 0.05);
  }
  assert.equal(world.activeBlocksCount, 55, '100 Individual Likes must destroy exact -5 blocks');
  assert.equal(world.totalDestroyedBricks, 5);
  assert.equal(world.iceSlowTimer, 0);
  assert.equal(getEffectiveBuildSpeedFactor(world), 1.0);
});

test('5 INDIVIDUAL Shares per viewer trigger Construtores +50% speed (1.5x) for 5s AND +5 blocks, and followers do not alter speed', () => {
  const world = createTower2DWorld(0, 6); // 60 bricks
  setBuilderControlMode(world, 'manual');
  const social = createDefaultSocialRules();
  assert.equal(social.shareThreshold, 5);
  assert.equal(social.shareSlowDurationSec, 5);
  assert.equal(social.shareBlocks, 5);

  // Follower no longer alters speed
  assert.equal(processNewFollowerForTower(world, { id: 'f1', name: 'Marcos' }, social), 0);
  assert.equal(world.energyBoostTimer, 0);
  assert.equal(world.iceSlowTimer, 0);

  // Individual counting check: Viewer A sends 4 shares, Viewer B sends 4 shares (8 combined, 0 triggers!)
  for (let s = 1; s <= 4; s += 1) {
    assert.equal(processShareForTower(world, { id: 'sh-a', name: 'Sharer A' }, social), 0);
    assert.equal(world.viewerSharesAccumulator['sh-a'], s);
    assert.equal(world.energyBoostTimer, 0);
  }
  for (let s = 1; s <= 4; s += 1) {
    assert.equal(processShareForTower(world, { id: 'sh-b', name: 'Sharer B' }, social), 0);
    assert.equal(world.viewerSharesAccumulator['sh-b'], s);
    assert.equal(world.energyBoostTimer, 0);
  }

  // Pre-activate slow so we prove 5th individual share clears opposing slow!
  world.iceSlowTimer = 4.0;

  // Viewer A's 5th individual share triggers +50% speed for 5s AND +5 blocks drone!
  const triggered = processShareForTower(world, { id: 'sh-a', name: 'Sharer A' }, social);
  assert.equal(triggered, 1);
  assert.equal(world.viewerSharesAccumulator['sh-a'], 0);
  assert.equal(world.viewerSharesAccumulator['sh-b'], 4);
  assert.equal(world.energyBoostTimer, 5.0);
  assert.equal(world.iceSlowTimer, 0, 'Speed boost must clear opposing slow immediately');
  assert.equal(getEffectiveBuildSpeedFactor(world), 1.5);
  assert.equal(world.droneQueue.length, 1);
  assert.equal(world.droneQueue[0].team, 'builders');
  assert.equal(world.droneQueue[0].brickCount, 5);

  const hud = buildHudSnapshotFromWorld(world, false, 100, 5);
  assert.equal(hud.shareProgress, 0);
  assert.equal(hud.shareThreshold, 5);

  for (let i = 0; i < 110; i += 1) {
    stepTower2DWorld(world, 0.05);
  }
  assert.equal(world.activeBlocksCount, 65, '5 Individual Shares must add exact +5 blocks');
  assert.equal(world.totalBuiltBricks, 5);
  assert.equal(world.energyBoostTimer, 0);
  assert.equal(getEffectiveBuildSpeedFactor(world), 1.0);
});

test('localized bomb crater destruction carves a U-shaped crater hole with proportional explosion sizeScale', () => {
  const world = createTower2DWorld(0, 8); // 80 intact bricks
  assert.equal(world.activeBlocksCount, 80);

  const destroyed = applyLocalizedBombDamage(world, 12, 7, 5, 5, 'explosion', 1.5);
  assert.equal(destroyed, 12);
  assert.equal(world.activeBlocksCount, 68);
  assert.equal(world.totalDestroyedBricks, 12);
  assert.equal(hasFloatingBricks(world), false);
  assert.equal(world.explosions[0]?.sizeScale, 1.5);

  const centerHeight = getColumnStackHeight(world, 5);
  const farLeftHeight = getColumnStackHeight(world, 0);
  const farRightHeight = getColumnStackHeight(world, 9);
  assert.ok(centerHeight <= 4);
  assert.equal(farLeftHeight, 8);
  assert.equal(farRightHeight, 8);

  const firstTarget = findNextBuilderTarget(world);
  assert.ok(firstTarget);
  assert.equal(firstTarget.isRepair, true);
  assert.equal(firstTarget.col, 5);

  deliverHeroBricks(world, 12, 'bricks_delivery');
  assert.equal(world.activeBlocksCount, 80);
  assert.equal(hasFloatingBricks(world), false);
});

test('simultaneous drones execute together (ZERO queueing), perch directly on top of bricks, and obey BRICK_PLACEMENT_TIMING_TABLE', () => {
  const world = createTower2DWorld(0, 2); // 20 bricks
  setBuilderControlMode(world, 'manual');

  // Send 2 simultaneous builder gifts (12 bricks @ 0.018s = 0.22s + 63 bricks @ 0.015s = 0.95s)
  const d1 = enqueueSplitGiftOrders(world, {
    team: 'builders',
    viewerId: 'u-1',
    viewerName: 'Lucas',
    giftName: 'Rose',
    interactionLabel: 'Drone',
    brickCount: 12,
    effectType: 'bricks_delivery',
  });
  const d2 = enqueueSplitGiftOrders(world, {
    team: 'builders',
    viewerId: 'u-2',
    viewerName: 'Ana',
    giftName: 'Heart Me',
    interactionLabel: 'Drone',
    brickCount: 63,
    effectType: 'bricks_delivery',
  });

  assert.equal(d1.length, 1);
  assert.equal(d2.length, 1);
  assert.equal(d1[0].sizeScale, 1.0);
  assert.equal(d2[0].sizeScale, 1.125);

  // Immediately after 1 tick, BOTH drones must be active at the exact same time (zero queue wait!)
  stepTower2DWorld(world, 0.05);
  const activeVehiclesNow = world.activeDrones.filter((d) => d.kind === 'vehicle');
  assert.equal(activeVehiclesNow.length, 2, 'Both drones must spawn and act simultaneously!');
  assert.equal(activeVehiclesNow[0].brickIntervalSec, 0.018);
  assert.equal(activeVehiclesNow[1].brickIntervalSec, 0.015);
  assert.equal(world.droneQueue.length, 0);

  let maxConcurrentVehicles = activeVehiclesNow.length;
  let sawPerchedDirectlyAboveBrick = false;
  let completedDrones = 0;

  for (let i = 0; i < 80; i += 1) {
    stepTower2DWorld(world, 0.05, {
      onDroneExecuted: (drone) => {
        if (drone.kind === 'vehicle') completedDrones += 1;
      },
    });
    const vehicles = world.activeDrones.filter((d) => d.kind === 'vehicle');
    if (vehicles.length > maxConcurrentVehicles) maxConcurrentVehicles = vehicles.length;

    for (const v of vehicles) {
      if (v.phase === 'executing') {
        const surfaceY = getColumnSurfaceY(world, v.targetCol);
        if (v.y >= surfaceY && v.y - surfaceY < BRICK_HEIGHT_2D * 3.5) {
          sawPerchedDirectlyAboveBrick = true;
        }
      }
    }
    assert.equal(hasFloatingBricks(world), false);
  }

  assert.equal(maxConcurrentVehicles, 2);
  assert.equal(sawPerchedDirectlyAboveBrick, true, 'Drone must perch directly on top of the brick while placing');
  assert.equal(completedDrones, 2);
  assert.equal(world.totalBuiltBricks, 12 + 63);
  assert.equal(world.activeBlocksCount, 20 + 12 + 63);
});

test('simultaneous bomb salvos release exact bomb counts inside BOMB_SALVO_TIMING_TABLE cutoff, fall & detonate fast (0.04s fuse), and NEVER detonate in mid-air', () => {
  const world = createTower2DWorld(0, 20); // 200 bricks
  setBuilderControlMode(world, 'manual');

  const b1 = enqueueSplitGiftOrders(world, {
    team: 'destroyers',
    viewerId: 'd-1',
    viewerName: 'Pedro',
    giftName: 'Ice Cream Cone',
    interactionLabel: 'Bomba',
    brickCount: 12,
    effectType: 'bomb',
  });
  const b2 = enqueueSplitGiftOrders(world, {
    team: 'destroyers',
    viewerId: 'd-2',
    viewerName: 'Bruna',
    giftName: 'Finger Heart',
    interactionLabel: 'Bomba',
    brickCount: 63,
    effectType: 'bomb',
  });

  assert.equal(b1.length, 1);
  assert.equal(b2.length, 1);
  assert.equal(b1[0].sizeScale, 1.0);
  assert.equal(b2[0].sizeScale, 1.125);
  assert.equal(world.activeBombSalvos.length, 2);
  assert.equal(world.activeBombSalvos[0].bombsTotal, 3);
  assert.equal(world.activeBombSalvos[0].totalSec, 0.22);
  assert.equal(world.activeBombSalvos[1].bombsTotal, 13);
  assert.equal(world.activeBombSalvos[1].totalSec, 0.95);

  let detonatedCount = 0;
  let lastReleaseTime = 0;

  for (let i = 0; i < 60; i += 1) {
    if (world.activeBombSalvos.length > 0) {
      lastReleaseTime = world.worldTime + 0.05;
    }
    stepTower2DWorld(world, 0.05, {
      onDroneExecuted: () => {
        detonatedCount += 1;
      },
    });
    assert.equal(hasFloatingBricks(world), false);
  }

  assert.equal(world.activeBombSalvos.length, 0, 'All salvos must finish strictly within totalSec');
  assert.ok(lastReleaseTime <= 1.05, `Bombs must stop releasing after salvo totalSec (last at ${lastReleaseTime.toFixed(2)}s)`);
  assert.equal(detonatedCount, 3 + 13);
  assert.equal(world.totalDestroyedBricks, 12 + 63);
  assert.equal(world.activeBlocksCount, 200 - (12 + 63));
});

test('falling bombs dynamically re-track collapsing columns and NEVER detonate in empty air when tower has 0 bricks', () => {
  const world = createTower2DWorld(0, 20);
  setBuilderControlMode(world, 'manual');

  enqueueDroneOrder(world, {
    team: 'destroyers',
    kind: 'bomb_drop',
    spriteKey: 'bomb_small',
    viewerId: 'bomber-midair',
    viewerName: 'Test Bomber',
    giftName: 'Ice Cream Cone',
    interactionLabel: 'Bomba',
    brickCount: 12,
    preferredCol: 4,
    executionDurationSec: BOMB_FUSE_AFTER_CONTACT_SEC,
  });

  stepTower2DWorld(world, 0.05);
  assert.equal(world.activeDrones.length, 1);

  for (let r = 4; r < 20; r += 1) {
    world.cells[getCellIndex(r, 4)].status = 'destroyed';
  }
  recalculateTowerMetrics(world);
  const expectedNewSurfaceY = getColumnSurfaceY(world, 4);

  let impactY = -1;
  for (let i = 0; i < 40; i += 1) {
    stepTower2DWorld(world, 0.05, {
      onDroneExecuted: (drone) => {
        impactY = drone.y;
      },
    });
  }

  assert.ok(impactY >= 0);
  assert.ok(
    Math.abs(impactY - expectedNewSurfaceY) <= BRICK_HEIGHT_2D * 1.5,
    `Bomb must track lowered column surface (${expectedNewSurfaceY}) instead of exploding in mid-air (got ${impactY})`,
  );
  assert.equal(hasFloatingBricks(world), false);

  // Empty tower check: bombs MUST cancel cleanly without detonating empty air!
  const emptyWorld = createTower2DWorld(0, 0);
  setBuilderControlMode(emptyWorld, 'manual');
  enqueueSplitGiftOrders(emptyWorld, {
    team: 'destroyers',
    viewerId: 'd-air',
    viewerName: 'Empty Air',
    giftName: 'Ice Cream Cone',
    interactionLabel: 'Bomba',
    brickCount: 12,
    effectType: 'bomb',
  });
  let airBlasts = 0;
  for (let i = 0; i < 30; i += 1) {
    stepTower2DWorld(emptyWorld, 0.05, {
      onDroneExecuted: () => {
        airBlasts += 1;
      },
    });
  }
  assert.equal(airBlasts, 0, 'Bombs must NEVER detonate when tower has 0 bricks');
  assert.equal(emptyWorld.totalDestroyedBricks, 0);
});

test('builder descends rapidly when bricks beneath him break at high altitude (row 200 -> ground in <= 1s)', () => {
  const world = createTower2DWorld(0, 0);
  setBuilderControlMode(world, 'manual');
  world.builder.col = 5;
  world.builder.worldX = getBrickWorldPosition(200, 5).x;
  world.builder.worldY = 200 * BRICK_HEIGHT_2D; // 4800 world units high!
  world.builder.onGround = false;

  for (let i = 0; i < 20; i += 1) {
    stepTower2DWorld(world, 0.05);
  }
  assert.equal(world.builder.onGround, true, 'Builder must land rapidly when bricks break beneath him');
  assert.equal(world.builder.worldY, 0);
});

test('manual mode: direction-only steering auto-builds on pass, JUMPS over placed bricks, never floats or clips inside bricks', () => {
  const world = createTower2DWorld(0, 2);
  setBuilderControlMode(world, 'manual');

  world.cells[getCellIndex(2, 6)].status = 'intact';
  recalculateTowerMetrics(world);

  world.builder.col = 4;
  world.builder.worldX = getBrickWorldPosition(2, 4).x;
  world.builder.worldY = getColumnSurfaceY(world, 4);

  setBuilderManualInput(world, 1, 0);
  let sawJump = false;
  for (let i = 0; i < 65; i += 1) {
    stepTower2DWorld(world, 0.04);
    if (world.builder.isJumping || world.builder.state === 'jumping' || world.builder.vy > 0) {
      sawJump = true;
    }
    const curCol = getColumnAtWorldX(world.builder.worldX);
    const surfaceY = getColumnSurfaceY(world, curCol);
    assert.ok(world.builder.worldY >= surfaceY - 0.01);
    assert.equal(hasFloatingBricks(world), false);
  }

  assert.equal(sawJump, true);
  assert.ok(world.activeBlocksCount >= 24);
  assert.equal(world.totalBuiltBricks, 0);

  setBuilderManualInput(world, 0, 0);
  for (let i = 0; i < 40; i += 1) {
    stepTower2DWorld(world, 0.04);
  }
  const restCol = getColumnAtWorldX(world.builder.worldX);
  const restSurface = getColumnSurfaceY(world, restCol);
  assert.equal(world.builder.onGround, true);
  assert.ok(Math.abs(world.builder.worldY - restSurface) < 0.5);
});

test('burst of 20 simultaneous interactions executes all 20 concurrently (no queue lock) and 3,000-block victory triggers cleanly', () => {
  const world = createTower2DWorld(0, 12); // 120 bricks
  setBuilderControlMode(world, 'manual');

  for (let i = 0; i < 20; i += 1) {
    const isBuilder = i % 2 === 0;
    enqueueDroneOrder(world, {
      team: isBuilder ? 'builders' : 'destroyers',
      viewerId: `u-${i}`,
      viewerName: `Viewer ${i}`,
      giftName: isBuilder ? 'Rose' : 'Ice Cream Cone',
      interactionLabel: isBuilder ? 'Drone' : 'Bomba',
      brickCount: 12,
      effectType: isBuilder ? 'bricks_delivery' : 'bomb',
      actionIntensity: 2,
    });
  }

  let executed = 0;
  let maxConcurrent = 0;
  let maxConcurrentVehicles = 0;
  for (let i = 0; i < 360; i += 1) {
    stepTower2DWorld(world, 0.05, {
      onDroneExecuted: () => {
        executed += 1;
      },
    });
    if (world.activeDrones.length > maxConcurrent) {
      maxConcurrent = world.activeDrones.length;
    }
    const activeVehicles = world.activeDrones.filter((d) => d.kind === 'vehicle').length;
    if (activeVehicles > maxConcurrentVehicles) {
      maxConcurrentVehicles = activeVehicles;
    }
    assert.equal(hasFloatingBricks(world), false);
  }
  assert.ok(maxConcurrentVehicles >= 5, `Multiple drones must act simultaneously (got max ${maxConcurrentVehicles})`);
  assert.ok(maxConcurrent >= 10, `Multiple drones and bombs must act simultaneously (got max ${maxConcurrent})`);
  assert.equal(executed, 20);

  processMemberJoinForTower(world, { id: 'm1', name: 'Marina' });
  assert.equal(world.socialFeedCards.length, 1);
  assert.equal(world.socialFeedCards[0].kind, 'member');
  assert.equal(world.socialFeedCards[0].message, 'Entrou na live');

  const globals = createDefaultGlobalGiftConfigs();
  const mapped = mapGlobalGiftConfigsToTowerRules(globals);
  assert.deepEqual(
    mapped.filter((r) => r.side === 'builders').map((r) => r.blockAmount),
    [12, 63, 130, 270, 420, 1450, 3000],
  );
  assert.deepEqual(
    mapped.filter((r) => r.side === 'destroyers').map((r) => r.blockAmount),
    [12, 63, 130, 270, 420, 1450, 3000],
  );

  // Complete all 3,000 bricks -> countdown -> victory
  world.droneQueue = [];
  world.activeDrones = [];
  for (let i = 0; i < WALL_TOTAL_BLOCKS; i += 1) {
    world.cells[i].status = 'intact';
  }
  recalculateTowerMetrics(world);
  assert.equal(world.activeBlocksCount, 3000);
  assert.equal(isTopRowComplete(world), true);
  const hudTop = buildHudSnapshotFromWorld(world, false, 100, 5);
  assert.equal(hudTop.currentRowRangeLabel, 'Linhas 291 a 300 (Topo)');

  stepTower2DWorld(world, 0.05);
  assert.equal(world.matchPhase, 'countdown');
  stepTower2DWorld(world, 0.05);
  assert.ok(world.topCountdownRemainingMs < TOP_VICTORY_COUNTDOWN_MS);

  for (let i = 0; i < 220; i += 1) {
    stepTower2DWorld(world, 0.05);
  }
  assert.equal(world.matchPhase, 'victory');
  assert.equal(world.victoryCount, 1);
});

test('5-slot Torre 3D center interaction manager & bounded FIFO event deduper behave cleanly', () => {
  assert.equal(LIVE_SLOT_COLLAPSE_MS, 3000);
  assert.deepEqual(
    LIVE_INTERACTION_SLOT_DEFS.map((s) => s.category),
    ['follower', 'like', 'gift', 'share', 'member'],
  );

  let slots = createEmptyLiveSlotsMap();
  slots = upsertLiveInteractionSlot(slots, 'share', {
    queueId: 's-1',
    senderNickname: 'Carla',
    repeatCount: 1,
    effectLabel: 'Compartilhou • Lentidão -50% (5s)',
    polarity: 'negative',
  });
  assert.equal(slots.share?.item.queueId, 's-1');

  const deduper = createBoundedEventDeduper(10);
  assert.equal(deduper.markIfNew('evt-1'), true);
  assert.equal(deduper.markIfNew('evt-1'), false);
  for (let i = 2; i <= 15; i += 1) {
    assert.equal(deduper.markIfNew(`evt-${i}`), true);
  }
  assert.equal(deduper.size(), 10);
  assert.equal(deduper.markIfNew('evt-15'), false);
  assert.equal(deduper.markIfNew('evt-1'), true);
});

test('builder clears 3-brick, 5-brick, and 15-brick crater walls cleanly without bouncing stuck in place', () => {
  const scenarios = [
    { name: '3-brick step', heights: [35, 35, 16, 16, 14, 17, 13, 16, 17, 35], startCol: 4, dt: 1 / 60, steps: 240, ice: false },
    { name: '5-brick step', heights: [35, 35, 16, 16, 14, 19, 13, 16, 17, 35], startCol: 4, dt: 1 / 60, steps: 240, ice: false },
    { name: '15-brick spire', heights: [12, 30, 15, 15, 15, 15, 15, 15, 15, 15], startCol: 2, dt: 1 / 60, steps: 240, ice: false },
    { name: '3-brick + iceSlow + 120Hz', heights: [35, 35, 16, 16, 14, 17, 13, 16, 17, 35], startCol: 4, dt: 1 / 120, steps: 720, ice: true },
  ];

  for (const sc of scenarios) {
    const world = createTower2DWorld(0, 0);
    for (let c = 0; c < WALL_COLS; c += 1) {
      for (let r = 0; r < sc.heights[c]; r += 1) {
        world.cells[r * WALL_COLS + c].status = 'intact';
      }
    }
    recalculateTowerMetrics(world);
    world.builder.col = sc.startCol;
    world.builder.worldX = getBrickWorldPosition(0, sc.startCol).x;
    world.builder.worldY = sc.heights[sc.startCol] * BRICK_HEIGHT_2D;
    world.builder.onGround = true;
    if (sc.ice) world.iceSlowTimer = 10;

    const before = world.activeBlocksCount;
    for (let i = 0; i < sc.steps; i += 1) {
      stepTower2DWorld(world, sc.dt);
    }
    assert.ok(
      world.activeBlocksCount >= before + 4,
      `${sc.name}: builder must cross the wall and build (built ${world.activeBlocksCount - before})`,
    );
    assert.notEqual(
      world.builder.col,
      sc.startCol,
      `${sc.name}: builder must leave starting column ${sc.startCol} instead of bouncing in place`,
    );
    assert.equal(hasFloatingBricks(world), false);
  }
});

test('builder speed ability visibly scales brick placement rate and movement (+50% boost vs 1.0x vs -50% slow)', () => {
  const measureAutonomousBuild = (mode: 'normal' | 'boost' | 'slow') => {
    const world = createTower2DWorld(0, 2);
    world.builder.col = 0;
    world.builder.worldX = getBrickWorldPosition(0, 0).x;
    world.builder.worldY = getColumnSurfaceY(world, 0);
    let placed = 0;

    for (let i = 0; i < 180; i += 1) {
      // Keep buff active across the full 3-second measurement window (180 * 1/60s = 3.0s)
      if (mode === 'boost') world.energyBoostTimer = 6.0;
      if (mode === 'slow') world.iceSlowTimer = 6.0;
      stepTower2DWorld(world, 1 / 60, {
        onBrickBuilt: () => {
          placed += 1;
        },
      });
      const col = getColumnAtWorldX(world.builder.worldX);
      const surf = getColumnSurfaceY(world, col);
      assert.ok(world.builder.worldY >= surf - 0.01);
      assert.equal(hasFloatingBricks(world), false);
    }
    return placed;
  };

  const builtSlow = measureAutonomousBuild('slow');
  const builtNormal = measureAutonomousBuild('normal');
  const builtBoost = measureAutonomousBuild('boost');

  assert.ok(
    builtBoost >= Math.round(builtNormal * 1.35),
    `Boosted (1.5x) builder must place ~50% more bricks than normal (got normal=${builtNormal}, boost=${builtBoost})`,
  );
  assert.ok(
    builtSlow <= Math.round(builtNormal * 0.65),
    `Slowed (0.5x) builder must place ~50% fewer bricks than normal (got normal=${builtNormal}, slow=${builtSlow})`,
  );
});

test('cumulative round scoreboard remains 0 during round and increments only on round completion for the winner', () => {
  const world = createTower2DWorld(0, 12);
  assert.equal(world.roundNumber, 1);
  assert.equal(world.buildersRoundWins, 0);
  assert.equal(world.destroyersRoundWins, 0);

  // Mid-round live points accumulate WITHOUT changing round win counters
  enqueueSplitGiftOrders(world, {
    team: 'destroyers',
    viewerId: 'd1',
    viewerName: 'Destruidor',
    giftName: 'Bomba',
    brickCount: 63,
  });
  enqueueSplitGiftOrders(world, {
    team: 'builders',
    viewerId: 'b1',
    viewerName: 'Construtor',
    giftName: 'Drone',
    brickCount: 12,
  });
  for (let i = 0; i < 180; i += 1) {
    stepTower2DWorld(world, 1 / 60);
  }
  assert.equal(world.totalDestroyedBricks, 63);
  assert.equal(world.totalBuiltBricks, 12);
  assert.equal(world.destroyersRoundWins, 0);
  assert.equal(world.buildersRoundWins, 0);

  const hudMid = buildHudSnapshotFromWorld(world, false, 100, 5);
  assert.equal(hudMid.roundNumber, 1);
  assert.equal(hudMid.destroyersRoundWins, 0);
  assert.equal(hudMid.buildersRoundWins, 0);
  assert.equal(hudMid.totalDestroyedBricks, 63);
  assert.equal(hudMid.totalBuiltBricks, 12);

  // Ending round 1 awards +1 ONLY to Destruidores (63 > 12), resets live points, advances to Round 2
  const r1Winner = resolveCommunityTowerRound(world);
  assert.equal(r1Winner, 'destroyers');
  assert.equal(world.destroyersRoundWins, 1);
  assert.equal(world.buildersRoundWins, 0);
  assert.equal(world.roundNumber, 2);
  assert.equal(world.totalDestroyedBricks, 0);
  assert.equal(world.totalBuiltBricks, 0);

  // Round 2: Construtores reach top -> victory increments Construtores round wins to 1
  for (let i = 0; i < WALL_TOTAL_BLOCKS; i += 1) {
    world.cells[i].status = 'intact';
  }
  recalculateTowerMetrics(world);
  stepTower2DWorld(world, 0.05);
  assert.equal(world.matchPhase, 'countdown');
  for (let i = 0; i < 220; i += 1) {
    stepTower2DWorld(world, 0.05);
  }
  assert.equal(world.matchPhase, 'victory');
  assert.equal(world.buildersRoundWins, 1);
  assert.equal(world.destroyersRoundWins, 1);
  assert.equal(world.lastRoundWinner, 'builders');

  // Auto-restart after victory celebration moves to Round 3 keeping cumulative scoreboard
  for (let i = 0; i < 220; i += 1) {
    stepTower2DWorld(world, 0.05);
  }
  assert.equal(world.matchPhase, 'building');
  assert.equal(world.roundNumber, 3);
  assert.equal(world.buildersRoundWins, 1);
  assert.equal(world.destroyersRoundWins, 1);

  resetCommunityTowerScoreboard(world);
  assert.equal(world.roundNumber, 1);
  assert.equal(world.buildersRoundWins, 0);
  assert.equal(world.destroyersRoundWins, 0);
});


