import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeWallForcePercentages,
  createDefaultGiftRules,
  matchGiftRuleForLiveEvent,
} from './eventManager';
import {
  applyExplosionToWorld,
  createPhysicsWorld,
  enqueueBuilderBlocks,
  findNextConstructionSlot,
  getBuilderStandPositionForSlot,
  isWallTopReached,
  placeBlockAtSlot,
  stepPhysicsWorld,
} from './physicsEngine';
import {
  ROWS_PER_TIER,
  TOP_VICTORY_COUNTDOWN_MS,
  WALL_COLS,
  WALL_ROWS,
  WALL_TOTAL_BLOCKS,
  getWallBlockTypeForRow,
} from './types';

test('wall structure has fixed 30 rows x 10 columns = 300 positions and changes block material every 5 rows', () => {
  assert.equal(WALL_ROWS, 30);
  assert.equal(WALL_COLS, 10);
  assert.equal(WALL_TOTAL_BLOCKS, 300);
  assert.equal(ROWS_PER_TIER, 5);

  const expectedTiers = ['wood', 'stone', 'brick', 'metal', 'reinforced', 'special'];
  for (let row = 0; row < WALL_ROWS; row += 1) {
    const tierIndex = Math.floor(row / 5);
    assert.equal(
      getWallBlockTypeForRow(row),
      expectedTiers[tierIndex],
      `Row ${row} should use tier ${expectedTiers[tierIndex]}`,
    );
  }
});

test('block is ONLY placed when builder physically arrives at the target slot and swings hammer', () => {
  const world = createPhysicsWorld(0);
  // Move builder far to the right of slot (0,0)
  const targetSlotPos = getBuilderStandPositionForSlot(0, 0);
  world.builder.x = targetSlotPos.x + 260;
  world.builder.y = targetSlotPos.y;

  // Step a single short frame: builder is still far from (0,0), so NO block may be placed yet
  stepPhysicsWorld(world, 0.05, { buildSpeedMultiplier: 1.0 });
  assert.equal(world.blocks.length, 0, 'Block must NOT be placed before builder arrives at slot');
  assert.equal(world.builder.state, 'walking');
  assert.ok(world.activeBuildTarget !== null);
  assert.equal(world.activeBuildTarget.col, 0);
  assert.equal(world.activeBuildTarget.row, 0);

  // Advance frames until builder arrives, swings hammer, and places block (0,0)
  let placedCol = -1;
  let placedRow = -1;
  let sawHammerSwing = false;
  for (let i = 0; i < 80 && world.blocks.length === 0; i += 1) {
    stepPhysicsWorld(world, 0.04, {
      buildSpeedMultiplier: 1.0,
      onBlockPlaced: (blk) => {
        placedCol = blk.gridCol;
        placedRow = blk.gridRow;
      },
    });
    if (world.builder.hammerSwingPhase > 0) {
      sawHammerSwing = true;
    }
  }

  assert.equal(world.blocks.length, 1, 'Block must be placed once builder arrives and strikes');
  assert.equal(placedCol, 0);
  assert.equal(placedRow, 0);
  assert.equal(sawHammerSwing, true, 'Builder must trigger hammer swing animation when placing');
  assert.ok(
    Math.abs(world.builder.x - targetSlotPos.x) <= 8,
    'Builder must be positioned at the exact slot when block spawns',
  );
});

test('findNextConstructionSlot sweeps serpentine across 10 columns and fills all 300 slots', () => {
  const world = createPhysicsWorld(0);

  // Fill row 0 left-to-right (0..9)
  for (let col = 0; col < WALL_COLS; col += 1) {
    const slot = findNextConstructionSlot(world.blocks);
    assert.deepEqual(slot, { col, row: 0 });
    placeBlockAtSlot(world, slot!.col, slot!.row, {
      ownerId: 'u1',
      ownerName: 'Construtor',
      ownerAvatar: '',
      silent: true,
    });
  }

  // Row 1 should start at col 9 (serpentine right-to-left)
  const row1First = findNextConstructionSlot(world.blocks);
  assert.deepEqual(row1First, { col: WALL_COLS - 1, row: 1 });
});

test('reaching row 30 starts 10s top countdown, destruction cancels it, and surviving awards victory', () => {
  const world = createPhysicsWorld(0);

  // Fill all 300 slots
  for (let row = 0; row < WALL_ROWS; row += 1) {
    for (let col = 0; col < WALL_COLS; col += 1) {
      placeBlockAtSlot(world, col, row, {
        ownerId: 'u1',
        ownerName: 'Comunidade',
        ownerAvatar: '',
        silent: true,
      });
    }
  }

  assert.equal(world.blocks.length, WALL_TOTAL_BLOCKS);
  assert.equal(isWallTopReached(world.blocks), true);

  let countdownStarted = false;
  stepPhysicsWorld(world, 0.05, {
    onTopCountdownStarted: () => {
      countdownStarted = true;
    },
  });
  assert.equal(countdownStarted, true);
  assert.equal(world.matchPhase, 'countdown');
  assert.equal(world.topCountdownRemainingMs, TOP_VICTORY_COUNTDOWN_MS);

  // Step 3 seconds into countdown
  for (let i = 0; i < 60; i += 1) {
    stepPhysicsWorld(world, 0.05);
  }
  assert.equal(world.matchPhase, 'countdown');
  assert.ok(world.topCountdownRemainingMs < 7500 && world.topCountdownRemainingMs > 6500);

  // Destroyer blasts top row -> countdown MUST cancel and return to building
  const topBlock = world.blocks.find((b) => b.gridRow === WALL_ROWS - 1 && b.gridCol === 5)!;
  applyExplosionToWorld(world, {
    x: topBlock.x,
    y: topBlock.y,
    radius: 160,
    maxDamage: 900,
    force: 450,
    hazardType: 'mega_tnt',
    ownerId: 'u_dest',
    ownerName: 'Destruidor',
    ownerAvatar: '',
  });
  assert.equal(world.matchPhase, 'building', 'Breaking top wall during countdown must cancel countdown');
  assert.equal(world.topCountdownRemainingMs, TOP_VICTORY_COUNTDOWN_MS);

  // Rebuild all missing slots to re-trigger top countdown
  let nextSlot = findNextConstructionSlot(world.blocks);
  while (nextSlot) {
    placeBlockAtSlot(world, nextSlot.col, nextSlot.row, {
      ownerId: 'u_fix',
      ownerName: 'Construtor',
      ownerAvatar: '',
      silent: true,
    });
    nextSlot = findNextConstructionSlot(world.blocks);
  }

  // Trigger countdown start and let full 10 seconds elapse uninterrupted
  let victoryCalls = 0;
  for (let i = 0; i < 210; i += 1) {
    stepPhysicsWorld(world, 0.05, {
      onVictory: () => {
        victoryCalls += 1;
      },
    });
  }

  assert.equal(world.matchPhase, 'victory');
  assert.equal(world.victoryCount, 1);
  assert.equal(victoryCalls, 1);
});

test('enqueueBuilderBlocks queues live builder orders and gift matching routes Construtores vs Destruidores', () => {
  const world = createPhysicsWorld(0);
  enqueueBuilderBlocks(world, 5, {
    ownerId: 'u_live',
    ownerName: 'Ana',
    ownerAvatar: '',
    boostSpeed: true,
  });
  assert.equal(world.pendingBuildQueue.length, 5);
  assert.ok(world.buildBoostRemainingSec > 0);

  const rules = createDefaultGiftRules();
  const builderMatch = matchGiftRuleForLiveEvent(rules, { giftName: 'Rose' });
  assert.equal(builderMatch?.side, 'builders');

  const destroyerMatch = matchGiftRuleForLiveEvent(rules, { giftName: 'Lion' });
  assert.equal(destroyerMatch?.side, 'destroyers');
  assert.equal(destroyerMatch?.hazardType, 'meteor');

  assert.deepEqual(computeWallForcePercentages(0, 0), {
    buildersPct: 50,
    destroyersPct: 50,
  });
  assert.deepEqual(computeWallForcePercentages(1000, 10), {
    buildersPct: 92,
    destroyersPct: 8,
  });
});
