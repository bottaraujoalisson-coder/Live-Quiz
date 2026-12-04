import {
  BLOCK_SPECS,
  TOP_VICTORY_COUNTDOWN_MS,
  VICTORY_AUTO_RESTART_MS,
  WALL_COLS,
  WALL_ROWS,
  WALL_TOTAL_BLOCKS,
  getWallBlockTypeForRow,
  type ActiveBuildTarget,
  type ActiveHazard,
  type ActiveLightningEffect,
  type ArenaParticle,
  type BlockType,
  type BuilderCharacter,
  type DestructionHazardType,
  type FloatingArenaNotice,
  type PendingBlockBuildOrder,
  type ShockwaveRing,
  type TowerBlock,
  type WallMatchPhase,
} from './types';

export const ARENA_WIDTH = 1280;
export const ARENA_HEIGHT = 720;
export const GROUND_Y = 635;
export const TOWER_COLS = WALL_COLS;
export const TOWER_ROWS = WALL_ROWS;
export const BLOCK_WIDTH = 52;
export const BLOCK_HEIGHT = 30;
export const FOUNDATION_WIDTH = TOWER_COLS * BLOCK_WIDTH + 40;
export const FOUNDATION_LEFT = Math.round((ARENA_WIDTH - FOUNDATION_WIDTH) / 2);
export const FOUNDATION_RIGHT = FOUNDATION_LEFT + FOUNDATION_WIDTH;
export const TOWER_BASE_X =
  FOUNDATION_LEFT + (FOUNDATION_WIDTH - TOWER_COLS * BLOCK_WIDTH) / 2 + BLOCK_WIDTH / 2;
export const GRAVITY = 980;
export const MAX_PARTICLES = 220;
export const MAX_BLOCKS = WALL_TOTAL_BLOCKS + 40;

const BUILDER_ARRIVAL_X_TOLERANCE = 5.5;
const BUILDER_ARRIVAL_Y_TOLERANCE = 9.0;
const BASE_BUILDER_WALK_SPEED = 240;
const HAMMER_STRIKE_DURATION_SEC = 0.24;

export interface ExplosionImpactReport {
  destroyedBlocks: TowerBlock[];
  damagedCount: number;
  dislodgedCount: number;
  epicenterX: number;
  epicenterY: number;
  hazardType: DestructionHazardType;
  ownerId: string;
  ownerName: string;
  ownerAvatar: string;
}

export interface PhysicsWorldState {
  blocks: TowerBlock[];
  hazards: ActiveHazard[];
  particles: ArenaParticle[];
  shockwaves: ShockwaveRing[];
  lightnings: ActiveLightningEffect[];
  floatingNotices: FloatingArenaNotice[];
  builder: BuilderCharacter;
  activeBuildTarget: ActiveBuildTarget | null;
  pendingBuildQueue: PendingBlockBuildOrder[];
  cameraY: number;
  targetCameraY: number;
  cameraShakeTrauma: number;
  hitstopTimer: number;
  skyFlashAlpha: number;
  skyFlashColor: string;
  shieldRemainingSec: number;
  buildBoostRemainingSec: number;
  matchPhase: WallMatchPhase;
  topCountdownRemainingMs: number;
  victoryCelebrationRemainingMs: number;
  victoryCount: number;
  activeWallBlocksCount: number;
  completedRows: number;
  highestRowBuilt: number;
  nextBlockSeq: number;
}

export function getSlotCoordinates(col: number, row: number): { x: number; y: number } {
  const safeCol = Math.max(0, Math.min(WALL_COLS - 1, Math.floor(col)));
  const safeRow = Math.max(0, Math.min(WALL_ROWS - 1, Math.floor(row)));
  const x = TOWER_BASE_X + safeCol * BLOCK_WIDTH;
  const y = GROUND_Y - BLOCK_HEIGHT / 2 - safeRow * BLOCK_HEIGHT;
  return { x, y };
}

export function getBuilderStandPositionForSlot(col: number, row: number): { x: number; y: number } {
  const slot = getSlotCoordinates(col, row);
  return {
    x: slot.x,
    y: slot.y - BLOCK_HEIGHT * 0.62,
  };
}

export function createInitialBuilder(): BuilderCharacter {
  const startPos = getBuilderStandPositionForSlot(0, 0);
  return {
    x: startPos.x,
    y: startPos.y,
    vx: 0,
    vy: 0,
    targetX: startPos.x,
    targetY: startPos.y,
    facing: 1,
    state: 'walking',
    walkPhase: 0,
    hammerSwingPhase: 0,
    reactionTimer: 0,
    scaleX: 1,
    scaleY: 1,
    carryingBlockType: getWallBlockTypeForRow(0),
    speechBubble: null,
    speechTimer: 0,
  };
}

export function createPhysicsWorld(initialVictoryCount = 0): PhysicsWorldState {
  const world: PhysicsWorldState = {
    blocks: [],
    hazards: [],
    particles: [],
    shockwaves: [],
    lightnings: [],
    floatingNotices: [],
    builder: createInitialBuilder(),
    activeBuildTarget: null,
    pendingBuildQueue: [],
    cameraY: 0,
    targetCameraY: 0,
    cameraShakeTrauma: 0,
    hitstopTimer: 0,
    skyFlashAlpha: 0,
    skyFlashColor: '#F97316',
    shieldRemainingSec: 0,
    buildBoostRemainingSec: 0,
    matchPhase: 'building',
    topCountdownRemainingMs: TOP_VICTORY_COUNTDOWN_MS,
    victoryCelebrationRemainingMs: VICTORY_AUTO_RESTART_MS,
    victoryCount: Math.max(0, Math.floor(initialVictoryCount)),
    activeWallBlocksCount: 0,
    completedRows: 0,
    highestRowBuilt: 0,
    nextBlockSeq: 1,
  };

  // Start cleanly at the first ground slot (col 0, row 0) so the builder begins constructing smoothly
  recalculateWallMetrics(world);
  return world;
}

/**
 * Scans the fixed 30×10 wall bottom-up in a serpentine mason sweep:
 * even rows left-to-right (0..9), odd rows right-to-left (9..0).
 * Repairs any lower-row craters before climbing higher. Returns null when all 300 slots are filled.
 */
export function findNextConstructionSlot(
  blocks: TowerBlock[],
): { col: number; row: number } | null {
  const occupied = new Set<string>();
  for (const b of blocks) {
    if (
      !b.isDislodged &&
      b.gridRow >= 0 &&
      b.gridRow < WALL_ROWS &&
      b.gridCol >= 0 &&
      b.gridCol < WALL_COLS
    ) {
      occupied.add(`${b.gridCol}:${b.gridRow}`);
    }
  }

  for (let row = 0; row < WALL_ROWS; row += 1) {
    const isEvenRow = row % 2 === 0;
    for (let step = 0; step < WALL_COLS; step += 1) {
      const col = isEvenRow ? step : WALL_COLS - 1 - step;
      if (!occupied.has(`${col}:${row}`)) {
        return { col, row };
      }
    }
  }

  return null;
}

export function isWallTopReached(blocks: TowerBlock[]): boolean {
  let topRowCount = 0;
  let intactTotal = 0;
  for (const b of blocks) {
    if (
      !b.isDislodged &&
      b.gridRow >= 0 &&
      b.gridRow < WALL_ROWS &&
      b.gridCol >= 0 &&
      b.gridCol < WALL_COLS
    ) {
      intactTotal += 1;
      if (b.gridRow === WALL_ROWS - 1) {
        topRowCount += 1;
      }
    }
  }
  return intactTotal >= WALL_TOTAL_BLOCKS && topRowCount >= WALL_COLS;
}

export function enqueueBuilderBlocks(
  world: PhysicsWorldState,
  count: number,
  owner: {
    ownerId: string;
    ownerName: string;
    ownerAvatar: string;
    boostSpeed?: boolean;
  },
): void {
  const safeCount = Math.max(1, Math.min(60, Math.round(count)));
  for (let i = 0; i < safeCount; i += 1) {
    if (world.pendingBuildQueue.length >= 160) break;
    world.pendingBuildQueue.push({
      ownerId: owner.ownerId,
      ownerName: owner.ownerName,
      ownerAvatar: owner.ownerAvatar,
      boostSpeed: owner.boostSpeed,
    });
  }
  if (owner.boostSpeed) {
    world.buildBoostRemainingSec = Math.max(world.buildBoostRemainingSec, 6);
  }
}

export function placeBlockAtSlot(
  world: PhysicsWorldState,
  col: number,
  row: number,
  options: {
    ownerId: string;
    ownerName: string;
    ownerAvatar: string;
    durabilityMultiplier?: number;
    silent?: boolean;
  },
): TowerBlock | null {
  const safeCol = Math.max(0, Math.min(WALL_COLS - 1, Math.floor(col)));
  const safeRow = Math.max(0, Math.min(WALL_ROWS - 1, Math.floor(row)));

  // Avoid duplicate structural blocks on the exact same slot
  const alreadyOccupied = world.blocks.some(
    (b) => !b.isDislodged && b.gridCol === safeCol && b.gridRow === safeRow,
  );
  if (alreadyOccupied) return null;

  const blockType: BlockType = getWallBlockTypeForRow(safeRow);
  const spec = BLOCK_SPECS[blockType];
  const mult = Math.max(0.5, Math.min(3, options.durabilityMultiplier ?? 1));
  const maxHp = Math.round(spec.baseHp * mult);
  const coords = getSlotCoordinates(safeCol, safeRow);

  // Prune dislodged debris if near cap
  if (world.blocks.length >= MAX_BLOCKS) {
    const dislodgedIdx = world.blocks.findIndex((b) => b.isDislodged);
    if (dislodgedIdx >= 0) {
      world.blocks.splice(dislodgedIdx, 1);
    }
  }

  const block: TowerBlock = {
    id: `blk_${world.nextBlockSeq++}`,
    type: blockType,
    x: coords.x,
    y: coords.y,
    vx: 0,
    vy: 0,
    width: BLOCK_WIDTH - 2,
    height: BLOCK_HEIGHT - 2,
    angle: 0,
    angularVelocity: 0,
    hp: maxHp,
    maxHp,
    mass: spec.mass,
    gridCol: safeCol,
    gridRow: safeRow,
    isDislodged: false,
    isSettled: true,
    hitFlashTimer: options.silent ? 0 : 0.16,
    shieldTimer: world.shieldRemainingSec > 0 ? 5 : 0,
    ownerId: options.ownerId,
    ownerName: options.ownerName,
    ownerAvatar: options.ownerAvatar,
    createdAt: Date.now(),
  };

  world.blocks.push(block);

  if (!options.silent) {
    spawnBlockPlacementParticles(world, block.x, block.y, spec.accentColor);
  }

  recalculateWallMetrics(world);
  return block;
}

export function spawnBlockPlacementParticles(
  world: PhysicsWorldState,
  x: number,
  y: number,
  color: string,
): void {
  for (let i = 0; i < 6; i += 1) {
    if (world.particles.length >= MAX_PARTICLES) world.particles.shift();
    const angle = -Math.PI + Math.random() * Math.PI;
    const speed = 45 + Math.random() * 85;
    world.particles.push({
      x: x + (Math.random() - 0.5) * 24,
      y: y + (Math.random() - 0.5) * 12,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 22,
      size: 2.8 + Math.random() * 2.5,
      color,
      alpha: 1,
      life: 0.3 + Math.random() * 0.2,
      maxLife: 0.5,
      gravityScale: 0.35,
      shape: 'spark',
      rotation: Math.random() * Math.PI * 2,
      angularVelocity: (Math.random() - 0.5) * 8,
    });
  }
}

export function recalculateWallMetrics(world: PhysicsWorldState): {
  activeWallBlocksCount: number;
  completedRows: number;
  highestRowBuilt: number;
} {
  const rowCounts = new Array<number>(WALL_ROWS).fill(0);
  let activeWallBlocksCount = 0;
  let highestRowIndex = -1;

  for (const b of world.blocks) {
    if (
      !b.isDislodged &&
      b.gridRow >= 0 &&
      b.gridRow < WALL_ROWS &&
      b.gridCol >= 0 &&
      b.gridCol < WALL_COLS
    ) {
      activeWallBlocksCount += 1;
      rowCounts[b.gridRow] += 1;
      if (b.gridRow > highestRowIndex) {
        highestRowIndex = b.gridRow;
      }
    }
  }

  let completedRows = 0;
  for (let r = 0; r < WALL_ROWS; r += 1) {
    if (rowCounts[r] >= WALL_COLS) {
      completedRows += 1;
    }
  }

  const highestRowBuilt = highestRowIndex + 1;
  world.activeWallBlocksCount = activeWallBlocksCount;
  world.completedRows = completedRows;
  world.highestRowBuilt = highestRowBuilt;

  // Track vertical camera smoothly toward the builder's active construction row
  const trackedPixelHeight = Math.max(
    highestRowBuilt * BLOCK_HEIGHT,
    Math.max(0, GROUND_Y - world.builder.y),
  );
  world.targetCameraY = Math.max(0, trackedPixelHeight - 230);

  return { activeWallBlocksCount, completedRows, highestRowBuilt };
}

export function spawnHazardInWorld(
  world: PhysicsWorldState,
  type: DestructionHazardType,
  owner: {
    ownerId: string;
    ownerName: string;
    ownerAvatar: string;
  },
): ActiveHazard[] {
  const created: ActiveHazard[] = [];

  const activeBlocks = world.blocks.filter(
    (b) => !b.isDislodged && b.gridRow >= 0 && b.gridRow < WALL_ROWS,
  );
  // Aim near the upper rows so destroyers directly threaten progress & top countdown
  let topBlock: TowerBlock | null = null;
  if (activeBlocks.length > 0) {
    const sortedTop = [...activeBlocks].sort((a, b) => b.gridRow - a.gridRow);
    const topBand = sortedTop.slice(0, Math.min(20, sortedTop.length));
    topBlock = topBand[Math.floor(Math.random() * topBand.length)] ?? sortedTop[0];
  }

  const defaultTargetX = topBlock
    ? topBlock.x + (Math.random() - 0.5) * 90
    : FOUNDATION_LEFT + FOUNDATION_WIDTH * (0.25 + Math.random() * 0.5);
  const clampedTargetX = Math.max(
    FOUNDATION_LEFT + 28,
    Math.min(FOUNDATION_RIGHT - 28, defaultTargetX),
  );
  const targetY = topBlock ? topBlock.y : GROUND_Y - BLOCK_HEIGHT;

  if (type === 'bomb_rain') {
    const count = 6;
    for (let i = 0; i < count; i += 1) {
      const colX =
        FOUNDATION_LEFT +
        36 +
        ((FOUNDATION_WIDTH - 72) * i) / Math.max(1, count - 1) +
        (Math.random() - 0.5) * 18;
      const h: ActiveHazard = {
        id: `haz_${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${i}`,
        type: 'bomb',
        x: colX,
        y: -50 - world.cameraY - i * 42,
        vx: (Math.random() - 0.5) * 28,
        vy: 165 + Math.random() * 55,
        targetX: colX,
        targetY,
        radius: 17,
        angle: 0,
        angularVelocity: (Math.random() - 0.5) * 4,
        fuseTimer: 1.4 + i * 0.16,
        maxFuseTimer: 1.9,
        telegraphTimer: 0,
        activeDuration: 0,
        detonated: false,
        ownerId: owner.ownerId,
        ownerName: owner.ownerName,
        ownerAvatar: owner.ownerAvatar,
        walkPhase: 0,
      };
      world.hazards.push(h);
      created.push(h);
    }
    return created;
  }

  if (type === 'meteor') {
    const startX = Math.random() < 0.5 ? 90 : ARENA_WIDTH - 90;
    const startY = -100 - world.cameraY;
    const dx = clampedTargetX - startX;
    const dy = targetY - startY;
    const dist = Math.max(1, Math.hypot(dx, dy));
    const speed = 780;
    const h: ActiveHazard = {
      id: `haz_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type: 'meteor',
      x: startX,
      y: startY,
      vx: (dx / dist) * speed,
      vy: (dy / dist) * speed,
      targetX: clampedTargetX,
      targetY,
      radius: 34,
      angle: Math.atan2(dy, dx),
      angularVelocity: 3.5,
      fuseTimer: 3.0,
      maxFuseTimer: 3.0,
      telegraphTimer: 0.55,
      activeDuration: 0,
      detonated: false,
      ownerId: owner.ownerId,
      ownerName: owner.ownerName,
      ownerAvatar: owner.ownerAvatar,
      walkPhase: 0,
    };
    world.hazards.push(h);
    created.push(h);
    return created;
  }

  if (type === 'creeper') {
    const fromLeft = Math.random() < 0.5;
    const spawnX = fromLeft ? FOUNDATION_LEFT - 100 : FOUNDATION_RIGHT + 100;
    const h: ActiveHazard = {
      id: `haz_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type: 'creeper',
      x: spawnX,
      y: GROUND_Y - 26,
      vx: fromLeft ? 115 : -115,
      vy: 0,
      targetX: (FOUNDATION_LEFT + FOUNDATION_RIGHT) / 2,
      targetY: GROUND_Y - 26,
      radius: 22,
      angle: 0,
      angularVelocity: 0,
      fuseTimer: 1.15,
      maxFuseTimer: 1.15,
      telegraphTimer: 0,
      activeDuration: 0,
      detonated: false,
      ownerId: owner.ownerId,
      ownerName: owner.ownerName,
      ownerAvatar: owner.ownerAvatar,
      walkPhase: 0,
    };
    world.hazards.push(h);
    created.push(h);
    return created;
  }

  if (type === 'tornado') {
    const fromLeft = Math.random() < 0.5;
    const h: ActiveHazard = {
      id: `haz_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type: 'tornado',
      x: fromLeft ? FOUNDATION_LEFT - 40 : FOUNDATION_RIGHT + 40,
      y: GROUND_Y,
      vx: fromLeft ? 125 : -125,
      vy: 0,
      targetX: fromLeft ? FOUNDATION_RIGHT + 40 : FOUNDATION_LEFT - 40,
      targetY: GROUND_Y,
      radius: 130,
      angle: 0,
      angularVelocity: 8,
      fuseTimer: 4.2,
      maxFuseTimer: 4.2,
      telegraphTimer: 0,
      activeDuration: 4.2,
      detonated: false,
      ownerId: owner.ownerId,
      ownerName: owner.ownerName,
      ownerAvatar: owner.ownerAvatar,
      walkPhase: 0,
    };
    world.hazards.push(h);
    created.push(h);
    return created;
  }

  if (type === 'lightning') {
    const h: ActiveHazard = {
      id: `haz_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type: 'lightning',
      x: clampedTargetX,
      y: targetY,
      vx: 0,
      vy: 0,
      targetX: clampedTargetX,
      targetY,
      radius: 120,
      angle: 0,
      angularVelocity: 0,
      fuseTimer: 0.32,
      maxFuseTimer: 0.32,
      telegraphTimer: 0.32,
      activeDuration: 0,
      detonated: false,
      ownerId: owner.ownerId,
      ownerName: owner.ownerName,
      ownerAvatar: owner.ownerAvatar,
      walkPhase: 0,
    };
    world.hazards.push(h);
    created.push(h);
    return created;
  }

  const isMega = type === 'mega_tnt';
  const h: ActiveHazard = {
    id: `haz_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    type: isMega ? 'mega_tnt' : 'bomb',
    x: clampedTargetX,
    y: -50 - world.cameraY,
    vx: (Math.random() - 0.5) * 26,
    vy: 175,
    targetX: clampedTargetX,
    targetY,
    radius: isMega ? 26 : 18,
    angle: 0,
    angularVelocity: (Math.random() - 0.5) * 3,
    fuseTimer: isMega ? 1.65 : 1.45,
    maxFuseTimer: isMega ? 1.65 : 1.45,
    telegraphTimer: 0,
    activeDuration: 0,
    detonated: false,
    ownerId: owner.ownerId,
    ownerName: owner.ownerName,
    ownerAvatar: owner.ownerAvatar,
    walkPhase: 0,
  };
  world.hazards.push(h);
  created.push(h);
  return created;
}

export function applyExplosionToWorld(
  world: PhysicsWorldState,
  params: {
    x: number;
    y: number;
    radius: number;
    maxDamage: number;
    force: number;
    hazardType: DestructionHazardType;
    ownerId: string;
    ownerName: string;
    ownerAvatar: string;
    forceMultiplier?: number;
  },
): ExplosionImpactReport {
  const forceMult = Math.max(0.5, Math.min(3, params.forceMultiplier ?? 1));
  const effectiveRadius = params.radius * (0.88 + forceMult * 0.12);
  const effectiveForce = params.force * forceMult;
  const effectiveDamage = params.maxDamage * forceMult;

  const destroyedBlocks: TowerBlock[] = [];
  let damagedCount = 0;
  let dislodgedCount = 0;
  const survivingBlocks: TowerBlock[] = [];

  for (const block of world.blocks) {
    const dx = block.x - params.x;
    const dy = block.y - params.y;
    const dist = Math.hypot(dx, dy);

    if (dist <= effectiveRadius) {
      const falloff = Math.max(0.18, 1 - Math.pow(dist / effectiveRadius, 1.1));
      const shieldMitigation =
        block.shieldTimer > 0 || world.shieldRemainingSec > 0 ? 0.45 : 1.0;
      const damage = Math.round(effectiveDamage * falloff * shieldMitigation);

      block.hp -= damage;
      block.hitFlashTimer = 0.16;
      damagedCount += 1;

      if (block.hp <= 0) {
        destroyedBlocks.push(block);
        spawnBlockDestructionDebris(world, block, params.x, params.y, effectiveForce);
        continue;
      }

      const dirX = dist > 1 ? dx / dist : (Math.random() - 0.5) * 2;
      const dirY = dist > 1 ? dy / dist : -1;
      const impulse = (effectiveForce * falloff * shieldMitigation) / Math.max(0.8, block.mass);
      if (impulse > 125) {
        block.isDislodged = true;
        block.isSettled = false;
        block.vx += dirX * impulse + (Math.random() - 0.5) * 55;
        block.vy += Math.min(-70, dirY * impulse - 125);
        block.angularVelocity += (dirX >= 0 ? 1 : -1) * (2.5 + Math.random() * 5);
        dislodgedCount += 1;
      }
    }

    survivingBlocks.push(block);
  }

  world.blocks = survivingBlocks;

  const isMega = params.hazardType === 'mega_tnt' || params.hazardType === 'meteor';
  spawnExplosionVisuals(
    world,
    params.x,
    params.y,
    effectiveRadius,
    params.hazardType === 'lightning'
      ? '#38BDF8'
      : params.hazardType === 'meteor'
        ? '#F97316'
        : '#EF4444',
  );

  world.cameraShakeTrauma = Math.min(1, world.cameraShakeTrauma + (isMega ? 0.8 : 0.45));
  world.hitstopTimer = Math.max(world.hitstopTimer, isMega ? 0.05 : 0.028);
  world.skyFlashAlpha = isMega ? 0.36 : 0.2;
  world.skyFlashColor =
    params.hazardType === 'lightning'
      ? '#38BDF8'
      : params.hazardType === 'meteor'
        ? '#FB923C'
        : '#EF4444';

  const builderDist = Math.hypot(world.builder.x - params.x, world.builder.y - params.y);
  if (builderDist <= effectiveRadius * 1.35 && world.matchPhase !== 'victory') {
    const knockDir = world.builder.x >= params.x ? 1 : -1;
    world.builder.state = 'reacting';
    world.builder.reactionTimer = 0.65;
    world.builder.vx = knockDir * (isMega ? 180 : 115);
    world.builder.vy = isMega ? -210 : -145;
    world.builder.scaleX = 0.8;
    world.builder.scaleY = 1.24;
    world.builder.speechBubble = isMega ? 'MEGA IMPACTO!' : 'Segurem a parede!';
    world.builder.speechTimer = 2.0;
    // Clear active target so builder cleanly re-evaluates lowest broken slot after recovering
    world.activeBuildTarget = null;
  }

  recalculateWallMetrics(world);

  // If the wall was in top countdown and destroyers broke the top, cancel countdown immediately!
  if (world.matchPhase === 'countdown' && !isWallTopReached(world.blocks)) {
    world.matchPhase = 'building';
    world.topCountdownRemainingMs = TOP_VICTORY_COUNTDOWN_MS;
    world.builder.speechBubble = 'Topo atingido! Reconstruindo!';
    world.builder.speechTimer = 2.2;
  }

  return {
    destroyedBlocks,
    damagedCount,
    dislodgedCount,
    epicenterX: params.x,
    epicenterY: params.y,
    hazardType: params.hazardType,
    ownerId: params.ownerId,
    ownerName: params.ownerName,
    ownerAvatar: params.ownerAvatar,
  };
}

export function spawnBlockDestructionDebris(
  world: PhysicsWorldState,
  block: TowerBlock,
  blastX: number,
  blastY: number,
  blastForce: number,
): void {
  const spec = BLOCK_SPECS[block.type];
  const dx = block.x - blastX;
  const dy = block.y - blastY;

  for (let i = 0; i < 5; i += 1) {
    if (world.particles.length >= MAX_PARTICLES) world.particles.shift();
    const spreadAngle = Math.atan2(dy, dx) + (Math.random() - 0.5) * 1.4;
    const speed = (110 + Math.random() * 220) * Math.min(1.7, blastForce / 280);
    world.particles.push({
      x: block.x + (Math.random() - 0.5) * block.width * 0.65,
      y: block.y + (Math.random() - 0.5) * block.height * 0.65,
      vx: Math.cos(spreadAngle) * speed,
      vy: Math.sin(spreadAngle) * speed - 90,
      size: 4.5 + Math.random() * 5,
      color: i % 2 === 0 ? spec.primaryColor : spec.borderColor,
      alpha: 1,
      life: 0.6 + Math.random() * 0.4,
      maxLife: 1.0,
      gravityScale: 1.0,
      shape: 'square',
      rotation: Math.random() * Math.PI * 2,
      angularVelocity: (Math.random() - 0.5) * 14,
    });
  }
}

export function spawnExplosionVisuals(
  world: PhysicsWorldState,
  x: number,
  y: number,
  radius: number,
  primaryColor: string,
): void {
  world.shockwaves.push({
    x,
    y,
    radius: 10,
    maxRadius: radius * 1.2,
    color: primaryColor,
    alpha: 0.95,
    lineWidth: radius > 160 ? 6 : 4,
  });

  const fireColors = [primaryColor, '#F97316', '#FACC15', '#FEF08A'];
  const fireCount = radius > 160 ? 22 : 14;
  for (let i = 0; i < fireCount; i += 1) {
    if (world.particles.length >= MAX_PARTICLES) world.particles.shift();
    const angle = Math.random() * Math.PI * 2;
    const speed = 65 + Math.random() * (radius * 1.5);
    world.particles.push({
      x: x + (Math.random() - 0.5) * 16,
      y: y + (Math.random() - 0.5) * 16,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 45,
      size: 4 + Math.random() * 6,
      color: fireColors[i % fireColors.length],
      alpha: 1,
      life: 0.35 + Math.random() * 0.38,
      maxLife: 0.75,
      gravityScale: 0.35,
      shape: i % 3 === 0 ? 'spark' : 'circle',
      rotation: angle,
      angularVelocity: (Math.random() - 0.5) * 10,
    });
  }

  const smokeCount = radius > 160 ? 10 : 6;
  for (let i = 0; i < smokeCount; i += 1) {
    if (world.particles.length >= MAX_PARTICLES) world.particles.shift();
    const angle = Math.random() * Math.PI * 2;
    const speed = 22 + Math.random() * 65;
    world.particles.push({
      x: x + (Math.random() - 0.5) * 28,
      y: y + (Math.random() - 0.5) * 20,
      vx: Math.cos(angle) * speed,
      vy: -38 - Math.random() * 60,
      size: 12 + Math.random() * 16,
      color: '#334155',
      alpha: 0.6,
      life: 0.7 + Math.random() * 0.45,
      maxLife: 1.15,
      gravityScale: -0.1,
      shape: 'smoke',
      rotation: Math.random() * Math.PI * 2,
      angularVelocity: (Math.random() - 0.5) * 2,
    });
  }
}

export function createLightningBoltEffect(
  world: PhysicsWorldState,
  targetX: number,
  targetY: number,
): void {
  const segments: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  let currX = targetX + (Math.random() - 0.5) * 72;
  let currY = -80 - world.cameraY;
  const steps = 10;
  const dy = (targetY - currY) / steps;

  for (let i = 0; i < steps; i += 1) {
    const nextY = currY + dy;
    const nextX =
      i === steps - 1
        ? targetX
        : currX + (targetX - currX) * 0.25 + (Math.random() - 0.5) * 54;
    segments.push({ x1: currX, y1: currY, x2: nextX, y2: nextY });
    currX = nextX;
    currY = nextY;
  }

  world.lightnings.push({
    id: `lgt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    segments,
    alpha: 1,
    color: '#38BDF8',
  });
}

function selectNextActiveBuildTarget(world: PhysicsWorldState): ActiveBuildTarget | null {
  const slot = findNextConstructionSlot(world.blocks);
  if (!slot) return null;

  const queuedOrder = world.pendingBuildQueue.shift();
  const standPos = getBuilderStandPositionForSlot(slot.col, slot.row);
  const blockType = getWallBlockTypeForRow(slot.row);

  return {
    col: slot.col,
    row: slot.row,
    x: standPos.x,
    y: standPos.y,
    blockType,
    ownerId: queuedOrder?.ownerId ?? 'community_builder',
    ownerName: queuedOrder?.ownerName ?? 'Comunidade',
    ownerAvatar: queuedOrder?.ownerAvatar ?? '',
    strikeStarted: false,
    strikeCommitted: false,
  };
}

export interface StepPhysicsOptions {
  buildSpeedMultiplier?: number;
  explosionForceMultiplier?: number;
  onBlockPlaced?: (block: TowerBlock) => void;
  onExplosionImpact?: (report: ExplosionImpactReport) => void;
  onTopCountdownStarted?: () => void;
  onVictory?: (victoryCount: number) => void;
}

export function stepPhysicsWorld(
  world: PhysicsWorldState,
  rawDt: number,
  options: StepPhysicsOptions = {},
): void {
  const dt = Math.min(0.05, Math.max(0.001, rawDt));
  const explosionForceMultiplier = options.explosionForceMultiplier ?? 1.0;
  const baseSpeedMult = Math.max(0.5, Math.min(3.5, options.buildSpeedMultiplier ?? 1.25));

  world.cameraShakeTrauma = Math.max(0, world.cameraShakeTrauma - dt * 1.45);
  world.skyFlashAlpha = Math.max(0, world.skyFlashAlpha - dt * 1.8);
  world.shieldRemainingSec = Math.max(0, world.shieldRemainingSec - dt);
  world.buildBoostRemainingSec = Math.max(0, world.buildBoostRemainingSec - dt);
  world.cameraY += (world.targetCameraY - world.cameraY) * Math.min(1, dt * 4.8);

  if (world.hitstopTimer > 0) {
    world.hitstopTimer = Math.max(0, world.hitstopTimer - dt);
    return;
  }

  // Victory celebration auto-restart timer (mirrors Spiral Tower 3D's 10s victory modal)
  if (world.matchPhase === 'victory') {
    world.builder.state = 'celebrating';
    world.victoryCelebrationRemainingMs = Math.max(
      0,
      world.victoryCelebrationRemainingMs - dt * 1000,
    );
    stepVisualEffectsOnly(world, dt);
    return;
  }

  // 1. Update active hazards
  for (let i = world.hazards.length - 1; i >= 0; i -= 1) {
    const h = world.hazards[i];

    if (h.telegraphTimer > 0) {
      h.telegraphTimer = Math.max(0, h.telegraphTimer - dt);
      if (h.type === 'lightning' && h.telegraphTimer <= 0 && !h.detonated) {
        h.detonated = true;
        createLightningBoltEffect(world, h.targetX, h.targetY);
        const report = applyExplosionToWorld(world, {
          x: h.targetX,
          y: h.targetY,
          radius: 115,
          maxDamage: 240,
          force: 350,
          hazardType: 'lightning',
          ownerId: h.ownerId,
          ownerName: h.ownerName,
          ownerAvatar: h.ownerAvatar,
          forceMultiplier: explosionForceMultiplier,
        });
        options.onExplosionImpact?.(report);
        world.hazards.splice(i, 1);
      }
      continue;
    }

    if (h.type === 'tornado') {
      h.x += h.vx * dt;
      h.angle += h.angularVelocity * dt;
      h.activeDuration -= dt;

      for (const b of world.blocks) {
        const dx = h.x - b.x;
        const dy = h.y - 160 - b.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= h.radius * 1.25) {
          const pull = (1 - dist / (h.radius * 1.25)) * explosionForceMultiplier;
          if (pull > 0.35) {
            b.isDislodged = true;
            b.isSettled = false;
            b.vx += (Math.sign(dx) * 165 + Math.sin(h.angle * 3 + b.y) * 230) * pull * dt * 4;
            b.vy -= (300 / Math.max(1, b.mass)) * pull * dt * 4;
            b.angularVelocity += (Math.random() - 0.5) * 8 * dt;
          }
        }
      }

      if (
        h.activeDuration <= 0 ||
        h.x < FOUNDATION_LEFT - 140 ||
        h.x > FOUNDATION_RIGHT + 140
      ) {
        world.hazards.splice(i, 1);
      }
      continue;
    }

    if (h.type === 'creeper') {
      h.walkPhase += dt * 10;
      const goalX = (FOUNDATION_LEFT + FOUNDATION_RIGHT) / 2;
      if (Math.abs(goalX - h.x) > 36) {
        h.vx = Math.sign(goalX - h.x) * 115;
        h.x += h.vx * dt;
      } else {
        h.vx = 0;
        h.fuseTimer -= dt;
        if (h.fuseTimer <= 0 && !h.detonated) {
          h.detonated = true;
          const report = applyExplosionToWorld(world, {
            x: h.x,
            y: h.y - 10,
            radius: 140,
            maxDamage: 260,
            force: 410,
            hazardType: 'creeper',
            ownerId: h.ownerId,
            ownerName: h.ownerName,
            ownerAvatar: h.ownerAvatar,
            forceMultiplier: explosionForceMultiplier,
          });
          options.onExplosionImpact?.(report);
          world.hazards.splice(i, 1);
        }
      }
      continue;
    }

    if (h.type === 'meteor') {
      h.x += h.vx * dt;
      h.y += h.vy * dt;
      h.angle += h.angularVelocity * dt;

      if (world.particles.length < MAX_PARTICLES) {
        world.particles.push({
          x: h.x + (Math.random() - 0.5) * 14,
          y: h.y + (Math.random() - 0.5) * 14,
          vx: -h.vx * 0.15 + (Math.random() - 0.5) * 35,
          vy: -h.vy * 0.15 - 25,
          size: 6 + Math.random() * 5,
          color: Math.random() < 0.5 ? '#F97316' : '#FACC15',
          alpha: 0.9,
          life: 0.28,
          maxLife: 0.28,
          gravityScale: 0,
          shape: 'circle',
          rotation: 0,
          angularVelocity: 0,
        });
      }

      let hitBlock = false;
      for (const b of world.blocks) {
        if (
          !b.isDislodged &&
          Math.abs(h.x - b.x) <= b.width * 0.55 + h.radius * 0.5 &&
          Math.abs(h.y - b.y) <= b.height * 0.55 + h.radius * 0.5
        ) {
          hitBlock = true;
          break;
        }
      }

      if ((hitBlock || h.y >= GROUND_Y - h.radius * 0.5) && !h.detonated) {
        h.detonated = true;
        const report = applyExplosionToWorld(world, {
          x: h.x,
          y: Math.min(GROUND_Y - 12, h.y),
          radius: 195,
          maxDamage: 380,
          force: 580,
          hazardType: 'meteor',
          ownerId: h.ownerId,
          ownerName: h.ownerName,
          ownerAvatar: h.ownerAvatar,
          forceMultiplier: explosionForceMultiplier,
        });
        options.onExplosionImpact?.(report);
        world.hazards.splice(i, 1);
      }
      continue;
    }

    // Bomb / Mega TNT
    h.vy += GRAVITY * 0.85 * dt;
    h.x += h.vx * dt;
    h.y += h.vy * dt;
    h.angle += h.angularVelocity * dt;
    h.fuseTimer -= dt;

    if (h.y + h.radius >= GROUND_Y && h.x >= FOUNDATION_LEFT && h.x <= FOUNDATION_RIGHT) {
      h.y = GROUND_Y - h.radius;
      h.vy = -h.vy * 0.25;
      h.vx *= 0.82;
    } else {
      for (const b of world.blocks) {
        if (
          !b.isDislodged &&
          Math.abs(h.x - b.x) <= b.width * 0.5 + h.radius * 0.6 &&
          h.y + h.radius >= b.y - b.height * 0.5 &&
          h.y < b.y
        ) {
          h.y = b.y - b.height * 0.5 - h.radius;
          h.vy = -Math.abs(h.vy) * 0.22;
          h.vx *= 0.82;
          break;
        }
      }
    }

    if (h.fuseTimer <= 0 && !h.detonated) {
      h.detonated = true;
      const isMega = h.type === 'mega_tnt';
      const report = applyExplosionToWorld(world, {
        x: h.x,
        y: h.y,
        radius: isMega ? 175 : 105,
        maxDamage: isMega ? 340 : 170,
        force: isMega ? 520 : 320,
        hazardType: h.type,
        ownerId: h.ownerId,
        ownerName: h.ownerName,
        ownerAvatar: h.ownerAvatar,
        forceMultiplier: explosionForceMultiplier,
      });
      options.onExplosionImpact?.(report);
      world.hazards.splice(i, 1);
    }
  }

  // 2. Step blocks (structural masonry stays locked cleanly on its 30x10 grid; dislodged blocks tumble off)
  for (let i = world.blocks.length - 1; i >= 0; i -= 1) {
    const b = world.blocks[i];
    if (b.hitFlashTimer > 0) b.hitFlashTimer = Math.max(0, b.hitFlashTimer - dt);
    if (b.shieldTimer > 0) b.shieldTimer = Math.max(0, b.shieldTimer - dt);

    if (!b.isDislodged) {
      b.vx = 0;
      b.vy = 0;
      b.angle = 0;
      continue;
    }

    b.vy += GRAVITY * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.angle += b.angularVelocity * dt;

    if (b.y > GROUND_Y + 200 || b.x < -200 || b.x > ARENA_WIDTH + 200) {
      world.blocks.splice(i, 1);
    }
  }

  // 3. Synchronized Builder Movement + Arrival-Gated Block Placement + Hammer Animation
  const builder = world.builder;
  builder.scaleX += (1 - builder.scaleX) * Math.min(1, dt * 12);
  builder.scaleY += (1 - builder.scaleY) * Math.min(1, dt * 12);
  if (builder.speechTimer > 0) {
    builder.speechTimer = Math.max(0, builder.speechTimer - dt);
    if (builder.speechTimer <= 0) builder.speechBubble = null;
  }

  if (builder.reactionTimer > 0) {
    builder.reactionTimer = Math.max(0, builder.reactionTimer - dt);
    builder.vy += GRAVITY * 0.75 * dt;
    builder.x += builder.vx * dt;
    builder.y += builder.vy * dt;
    builder.x = Math.max(FOUNDATION_LEFT + 18, Math.min(FOUNDATION_RIGHT - 18, builder.x));
    if (builder.y > GROUND_Y - 24) {
      builder.y = GROUND_Y - 24;
      builder.vy = 0;
    }
  } else if (world.matchPhase === 'building') {
    // Ensure active target is valid & still empty
    if (world.activeBuildTarget) {
      const targetOccupied = world.blocks.some(
        (b) =>
          !b.isDislodged &&
          b.gridCol === world.activeBuildTarget!.col &&
          b.gridRow === world.activeBuildTarget!.row,
      );
      if (targetOccupied) {
        world.activeBuildTarget = null;
      }
    }

    if (!world.activeBuildTarget) {
      world.activeBuildTarget = selectNextActiveBuildTarget(world);
    }

    const target = world.activeBuildTarget;
    if (target) {
      builder.targetX = target.x;
      builder.targetY = target.y;
      builder.carryingBlockType = target.blockType;

      const queueBoost = world.pendingBuildQueue.length > 0 ? 1.75 : 1.0;
      const turboBoost = world.buildBoostRemainingSec > 0 ? 1.45 : 1.0;
      const speed = BASE_BUILDER_WALK_SPEED * baseSpeedMult * queueBoost * turboBoost;

      const dx = target.x - builder.x;
      const dy = target.y - builder.y;

      if (!target.strikeStarted) {
        if (Math.abs(dx) > BUILDER_ARRIVAL_X_TOLERANCE) {
          builder.facing = dx >= 0 ? 1 : -1;
          builder.state = 'walking';
          const stepX = Math.sign(dx) * Math.min(Math.abs(dx), speed * dt);
          builder.x += stepX;
          builder.walkPhase += Math.abs(stepX) * 0.16;
        } else {
          builder.x = target.x;
        }

        if (Math.abs(dy) > BUILDER_ARRIVAL_Y_TOLERANCE) {
          const stepY = Math.sign(dy) * Math.min(Math.abs(dy), speed * 1.15 * dt);
          builder.y += stepY;
        } else {
          builder.y = target.y;
        }

        // ONLY start hammer swing & place block once builder physically reaches the exact slot!
        if (
          Math.abs(target.x - builder.x) <= BUILDER_ARRIVAL_X_TOLERANCE &&
          Math.abs(target.y - builder.y) <= BUILDER_ARRIVAL_Y_TOLERANCE
        ) {
          builder.x = target.x;
          builder.y = target.y;
          builder.state = 'placing';
          builder.hammerSwingPhase = 1.0;
          target.strikeStarted = true;
          target.strikeCommitted = false;
        }
      } else {
        // Hammer swing in progress at the exact slot position
        builder.state = 'placing';
        const swingRate = (1 / HAMMER_STRIKE_DURATION_SEC) * queueBoost * turboBoost;
        builder.hammerSwingPhase = Math.max(0, builder.hammerSwingPhase - dt * swingRate);

        // Commit block placement right at hammer impact (halfway through swing)
        if (!target.strikeCommitted && builder.hammerSwingPhase <= 0.5) {
          target.strikeCommitted = true;
          builder.scaleX = 1.16;
          builder.scaleY = 0.86;
          const placed = placeBlockAtSlot(world, target.col, target.row, {
            ownerId: target.ownerId,
            ownerName: target.ownerName,
            ownerAvatar: target.ownerAvatar,
          });
          if (placed) {
            options.onBlockPlaced?.(placed);
          }
        }

        // Finish swing & advance to next wall slot
        if (builder.hammerSwingPhase <= 0) {
          world.activeBuildTarget = null;
        }
      }
    }
  }

  // 4. Evaluate Top Wall Reach -> Automatic 10s Countdown -> Victory
  recalculateWallMetrics(world);
  const topReached = isWallTopReached(world.blocks);

  if (world.matchPhase === 'building' && topReached) {
    world.matchPhase = 'countdown';
    world.topCountdownRemainingMs = TOP_VICTORY_COUNTDOWN_MS;
    world.activeBuildTarget = null;
    world.builder.state = 'celebrating';
    world.builder.speechBubble = 'TOPO ALCANÇADO! DEFENDA 10s!';
    world.builder.speechTimer = 3.0;
    options.onTopCountdownStarted?.();
  } else if (world.matchPhase === 'countdown') {
    if (!topReached) {
      // Wall lost blocks at the top during countdown -> resume building immediately
      world.matchPhase = 'building';
      world.topCountdownRemainingMs = TOP_VICTORY_COUNTDOWN_MS;
    } else {
      world.builder.state = 'celebrating';
      world.topCountdownRemainingMs = Math.max(0, world.topCountdownRemainingMs - dt * 1000);
      if (world.topCountdownRemainingMs <= 0) {
        world.matchPhase = 'victory';
        world.victoryCount += 1;
        world.victoryCelebrationRemainingMs = VICTORY_AUTO_RESTART_MS;
        world.builder.speechBubble = 'VITÓRIA DA PAREDE!';
        world.builder.speechTimer = 4.0;
        options.onVictory?.(world.victoryCount);
      }
    }
  }

  stepVisualEffectsOnly(world, dt);
}

function stepVisualEffectsOnly(world: PhysicsWorldState, dt: number): void {
  for (let i = world.particles.length - 1; i >= 0; i -= 1) {
    const p = world.particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      world.particles.splice(i, 1);
      continue;
    }
    p.vy += GRAVITY * p.gravityScale * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rotation += p.angularVelocity * dt;
    p.alpha = Math.max(0, p.life / p.maxLife);
  }

  for (let i = world.shockwaves.length - 1; i >= 0; i -= 1) {
    const sw = world.shockwaves[i];
    sw.radius += (sw.maxRadius - sw.radius) * Math.min(1, dt * 11) + 115 * dt;
    sw.alpha = Math.max(0, 1 - sw.radius / sw.maxRadius);
    if (sw.radius >= sw.maxRadius || sw.alpha <= 0.02) {
      world.shockwaves.splice(i, 1);
    }
  }

  for (let i = world.lightnings.length - 1; i >= 0; i -= 1) {
    const l = world.lightnings[i];
    l.alpha -= dt * 3.2;
    if (l.alpha <= 0) {
      world.lightnings.splice(i, 1);
    }
  }

  for (let i = world.floatingNotices.length - 1; i >= 0; i -= 1) {
    const fn = world.floatingNotices[i];
    fn.life -= dt;
    fn.y += fn.vy * dt;
    if (fn.life <= 0) {
      world.floatingNotices.splice(i, 1);
    }
  }
}
