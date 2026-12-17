import {
  ALL_FARM_GIFT_TIERS,
  BARN_HALF_DEPTH,
  BARN_HALF_WIDTH,
  BASKET_FORWARD_OFFSET,
  BASKET_PICKUP_INTERVAL_SEC,
  BASKET_PICKUP_RADIUS,
  BOOST_SPEED_MULTIPLIER,
  COMBO_WINDOW_MS,
  createDefaultFarmSocialRules,
  EGG_FLOOR_MAX_X,
  EGG_FLOOR_MAX_Z,
  EGG_FLOOR_MIN_X,
  EGG_FLOOR_MIN_Z,
  HERO_DEFENSE_COUNTDOWN_SECONDS,
  HERO_GIFT_TIERS,
  INITIAL_EGGS,
  LIKES_EGG_DELTA,
  LIKES_TRIGGER_THRESHOLD,
  MAX_ACTIVE_HERO_FARMERS,
  MAX_BASKET_PICKUPS_PER_TICK,
  MAX_EGGS,
  MAX_GROUND_EGG_INSTANCES,
  MAX_POOL_PARTICLES,
  MIN_EGGS,
  PLAYER_COLLISION_RADIUS,
  PLAYER_EYE_HEIGHT,
  PLAYER_SPAWN_X,
  PLAYER_SPAWN_Z,
  SHARES_EGG_DELTA,
  SHARES_TRIGGER_THRESHOLD,
  SLOW_SPEED_MULTIPLIER,
  SPEED_EFFECT_DURATION_SEC,
  VICTORY_COUNTDOWN_SECONDS,
  VILLAIN_GIFT_TIERS,
  type ActiveHeroFarmer3D,
  type BarnObstacleAABB,
  type BasketCollectResult,
  type CoopChicken3D,
  type CoopShelterDef,
  type FarmDonorIdentity,
  type FarmFuryWorldState,
  type FarmGiftApplyResult,
  type FarmGiftInput,
  type FarmGiftTier,
  type FarmGiftTierDef,
  type FarmHudSnapshot,
  type FarmMatchPhase,
  type FarmRankingEntry,
  type FarmSocialEffectResult,
  type FarmSocialRules,
  type FarmTeam,
  type FarmTeamComboState,
  type FarmWinner,
  type GroundEggSlot3D,
  type HeroFarmerTool,
  type NaturalEggTint,
  type NaturalPlumageKind,
  type PlayerMoveInput,
  type PooledFarmParticle3D,
  type TopOneTakeoverAlert,
  type WallMountStationDef,
} from './types';

/**
 * Strictly natural farm hen plumage breeds: branco, carijó, marrom, preto.
 */
export const NATURAL_CHICKEN_PALETTES: ReadonlyArray<{
  plumageKind: NaturalPlumageKind;
  plumageHex: number;
  accentHex: number;
}> = [
  { plumageKind: 'white', plumageHex: 0xf4efe8, accentHex: 0xd9cfc0 },
  { plumageKind: 'carijo', plumageHex: 0xd8dce2, accentHex: 0x525864 },
  { plumageKind: 'brown', plumageHex: 0x8f532c, accentHex: 0x5c3218 },
  { plumageKind: 'black', plumageHex: 0x25272d, accentHex: 0x3b404c },
];

/**
 * Natural hen eggshell color palette (white, ivory, cream, warm tan, rustic brown).
 */
export const NATURAL_EGG_COLORS: Record<NaturalEggTint, number> = {
  white: 0xf5f0e8,
  ivory: 0xebe0cd,
  cream: 0xdec7a6,
  tan: 0xc6986c,
  brown: 0xa66f46,
};

const NATURAL_EGG_TINT_LIST: readonly NaturalEggTint[] = [
  'white',
  'ivory',
  'cream',
  'tan',
  'brown',
];

export function getNaturalEggColorHex(tint: NaturalEggTint): number {
  return NATURAL_EGG_COLORS[tint];
}

const FARMER_PALETTES: ReadonlyArray<{ shirtHex: number; hatHex: number }> = [
  { shirtHex: 0x10b981, hatHex: 0x065f46 },
  { shirtHex: 0x0ea5e9, hatHex: 0x075985 },
  { shirtHex: 0x22c55e, hatHex: 0x14532d },
  { shirtHex: 0xf59e0b, hatHex: 0x92400e },
  { shirtHex: 0x14b8a6, hatHex: 0x115e59 },
  { shirtHex: 0x3b82f6, hatHex: 0x1e3a8a },
];

function createEmptyComboState(): FarmTeamComboState {
  return {
    streak: 0,
    multiplier: 1,
    lastGiftAtMs: 0,
    expiresAtMs: 0,
    lastDonorName: '',
  };
}

function createParticlePool3D(): PooledFarmParticle3D[] {
  const pool: PooledFarmParticle3D[] = new Array(MAX_POOL_PARTICLES);
  for (let i = 0; i < MAX_POOL_PARTICLES; i += 1) {
    pool[i] = {
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      gravity: 0,
      life: 0,
      maxLife: 1,
      size: 0.12,
      colorHex: 0xffffff,
      kind: 'spark',
    };
  }
  return pool;
}

/**
 * Six wooden poultry coops with straw nests inside each bay:
 * 2 northern coops framed on the portrait opening view + 4 along the West and East walls.
 */
export function buildCoopShelters(): CoopShelterDef[] {
  // 2 front coops framed cleanly inside the narrow 9:16 mobile portrait view (clear of North door ±3.3m)
  // + 4 side coops along West and East walls.
  const layout: ReadonlyArray<{ side: -1 | 1; x: number; z: number; exitX: number }> = [
    { side: -1, x: -6.2, z: -12.6, exitX: -3.9 },
    { side: 1, x: 6.2, z: -12.6, exitX: 3.9 },
    { side: -1, x: -13.4, z: -3.5, exitX: -10.8 },
    { side: 1, x: 13.4, z: -3.5, exitX: 10.8 },
    { side: -1, x: -13.4, z: 7.8, exitX: -10.8 },
    { side: 1, x: 13.4, z: 7.8, exitX: 10.8 },
  ];

  return layout.map((cfg, id) => ({
    id,
    side: cfg.side,
    x: cfg.x,
    z: cfg.z,
    facingX: cfg.side < 0 ? 1 : -1,
    exitX: cfg.exitX,
    exitZ: cfg.z,
  }));
}

/**
 * Twelve resident hens nesting inside the 6 coops (2 per coop) with strictly natural plumage
 * (branco, carijó, marrom, preto). They remain inside their nests until a Villain event occurs.
 */
export function buildCoopChickens(shelters: readonly CoopShelterDef[]): CoopChicken3D[] {
  const chickens: CoopChicken3D[] = [];
  let id = 0;
  for (const coop of shelters) {
    for (let bay = 0; bay < 2; bay += 1) {
      const palette = NATURAL_CHICKEN_PALETTES[id % NATURAL_CHICKEN_PALETTES.length];
      const bayZOffset = bay === 0 ? -1.15 : 1.15;
      // Perched visibly near the straw nest rim so combs and pecking heads read clearly in 9:16
      const homeX = coop.x + coop.facingX * 0.62;
      const homeY = 1.16;
      const homeZ = coop.z + bayZOffset;
      const homeYaw = coop.facingX > 0 ? Math.PI * 0.42 : -Math.PI * 0.42;

      chickens.push({
        id: id++,
        coopId: coop.id,
        bayIndex: bay,
        plumageKind: palette.plumageKind,
        plumageHex: palette.plumageHex,
        accentHex: palette.accentHex,
        homeX,
        homeY,
        homeZ,
        homeYaw,
        exitX: coop.exitX,
        exitZ: homeZ,
        x: homeX,
        y: homeY,
        z: homeZ,
        yaw: homeYaw,
        pitch: 0,
        bank: 0,
        scale: 1.0,
        targetScale: 1.0,
        wingPhase: id * 1.1,
        idlePhase: id * 1.37,
        behavior: 'sheltered',
        actionTier: 1,
        elapsed: 0,
        duration: 3.4,
        swoopCenterX: 0,
        swoopCenterY: 2.6,
        swoopCenterZ: 0,
        swoopRadiusX: 3.8,
        swoopRadiusZ: 3.4,
        arcDir: id % 2 === 0 ? 1 : -1,
        layDropTimer: 0,
        flashTimer: 0,
        donor: null,
      });
    }
  }
  return chickens;
}

/**
 * Wall-mounted feeders ("comedouros na parede") fixed directly onto the North, West, and East barn walls.
 */
export const WALL_FEEDER_STATIONS: readonly WallMountStationDef[] = [
  { id: 'wall-feeder-n-left', x: -5.0, y: 0.92, z: -BARN_HALF_DEPTH + 0.08, rotY: 0 },
  { id: 'wall-feeder-n-right', x: 5.0, y: 0.92, z: -BARN_HALF_DEPTH + 0.08, rotY: 0 },
  { id: 'wall-feeder-w-1', x: -BARN_HALF_WIDTH + 0.08, y: 0.92, z: -8.8, rotY: Math.PI / 2 },
  { id: 'wall-feeder-e-1', x: BARN_HALF_WIDTH - 0.08, y: 0.92, z: -8.8, rotY: -Math.PI / 2 },
  { id: 'wall-feeder-w-2', x: -BARN_HALF_WIDTH + 0.08, y: 0.92, z: 2.2, rotY: Math.PI / 2 },
  { id: 'wall-feeder-e-2', x: BARN_HALF_WIDTH - 0.08, y: 0.92, z: 2.2, rotY: -Math.PI / 2 },
];

/**
 * Wall-mounted waterers ("bebedouros na parede") fixed directly onto the North, West, and East barn walls.
 */
export const WALL_WATERER_STATIONS: readonly WallMountStationDef[] = [
  { id: 'wall-waterer-n-left', x: -7.1, y: 0.92, z: -BARN_HALF_DEPTH + 0.08, rotY: 0 },
  { id: 'wall-waterer-n-right', x: 7.1, y: 0.92, z: -BARN_HALF_DEPTH + 0.08, rotY: 0 },
  { id: 'wall-waterer-w-1', x: -BARN_HALF_WIDTH + 0.08, y: 0.92, z: -12.0, rotY: Math.PI / 2 },
  { id: 'wall-waterer-e-1', x: BARN_HALF_WIDTH - 0.08, y: 0.92, z: -12.0, rotY: -Math.PI / 2 },
  { id: 'wall-waterer-w-2', x: -BARN_HALF_WIDTH + 0.08, y: 0.92, z: 12.6, rotY: Math.PI / 2 },
  { id: 'wall-waterer-e-2', x: BARN_HALF_WIDTH - 0.08, y: 0.92, z: 12.6, rotY: -Math.PI / 2 },
];

/**
 * Solid AABB colliders for the 6 wooden coops (feeders & waterers are mounted flat on the walls).
 */
export function buildBarnObstacles(shelters: readonly CoopShelterDef[]): BarnObstacleAABB[] {
  const obstacles: BarnObstacleAABB[] = [];

  for (const coop of shelters) {
    obstacles.push({
      id: `coop-${coop.id}`,
      minX: coop.x - 1.9,
      maxX: coop.x + 1.9,
      minZ: coop.z - 2.6,
      maxZ: coop.z + 2.6,
    });
  }

  return obstacles;
}

function isInsideAnyObstacle(
  x: number,
  z: number,
  obstacles: readonly BarnObstacleAABB[],
  pad = 0.25,
): boolean {
  for (let i = 0; i < obstacles.length; i += 1) {
    const box = obstacles[i];
    if (
      x >= box.minX - pad &&
      x <= box.maxX + pad &&
      z >= box.minZ - pad &&
      z <= box.maxZ + pad
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Deterministic 20,000 natural oval egg slots distributed organically across the ENTIRE barn floor
 * (from wall to wall, around and between all coops, with zero artificial square/rectangular cutout).
 * Uses the 2D Roberts R2 plastic-constant sequence + organic scatter + coop footprint exclusion.
 */
export function buildGroundEggSlots3D(
  count = MAX_GROUND_EGG_INSTANCES,
  obstacles?: readonly BarnObstacleAABB[],
): GroundEggSlot3D[] {
  const coopBoxes = obstacles ?? buildBarnObstacles(buildCoopShelters());
  const slots: GroundEggSlot3D[] = new Array(count);
  let seed = 91427;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const xSpan = EGG_FLOOR_MAX_X - EGG_FLOOR_MIN_X;
  const zSpan = EGG_FLOOR_MAX_Z - EGG_FLOOR_MIN_Z;

  // 2D Roberts R2 plastic-constant low-discrepancy sequence (zero banding)
  const a1 = 0.7548776662466927;
  const a2 = 0.5698402909980532;

  // Organic scatter pockets spanning the full barn (aisles, wall flanks, corners, alcoves between coops)
  const pockets: ReadonlyArray<{ x: number; z: number; rx: number; rz: number }> = [
    { x: 0.0, z: -15.8, rx: 4.8, rz: 3.0 },
    { x: -13.6, z: -17.2, rx: 1.7, rz: 2.0 },
    { x: 13.6, z: -17.2, rx: 1.7, rz: 2.0 },
    { x: -13.0, z: -9.4, rx: 2.2, rz: 2.5 },
    { x: 13.0, z: -9.4, rx: 2.2, rz: 2.5 },
    { x: -5.4, z: -7.5, rx: 4.4, rz: 4.5 },
    { x: 5.4, z: -7.5, rx: 4.4, rz: 4.5 },
    { x: 0.0, z: -0.6, rx: 6.2, rz: 4.8 },
    { x: -13.1, z: 2.1, rx: 2.1, rz: 2.5 },
    { x: 13.1, z: 2.1, rx: 2.1, rz: 2.5 },
    { x: -5.6, z: 7.4, rx: 4.6, rz: 4.8 },
    { x: 5.6, z: 7.4, rx: 4.6, rz: 4.8 },
    { x: -12.6, z: 14.8, rx: 2.7, rz: 3.8 },
    { x: 12.6, z: 14.8, rx: 2.7, rz: 3.8 },
    { x: 0.0, z: 15.6, rx: 7.4, rz: 3.4 },
  ];

  // Fast occupancy grid (0.21m cells) to avoid heavy egg-on-egg clipping in the primary floor layer
  const occCellSize = 0.21;
  const occCols = Math.ceil((xSpan + 0.5) / occCellSize);
  const occupiedCells = new Set<number>();
  const toOccKey = (px: number, pz: number): number => {
    const gx = Math.floor((px - EGG_FLOOR_MIN_X) / occCellSize);
    const gz = Math.floor((pz - EGG_FLOOR_MIN_Z) / occCellSize);
    return gz * occCols + gx;
  };

  let seq = 0;
  for (let i = 0; i < count; i += 1) {
    let x = 0;
    let z = 0;
    let placed = false;
    const enforceSpacing = i < 10000;

    for (let attempt = 0; attempt < 12; attempt += 1) {
      seq += 1;
      const u = ((0.5 + seq * a1) + (nextRand() - 0.5) * 0.09 + 10) % 1;
      const v = ((0.5 + seq * a2) + (nextRand() - 0.5) * 0.09 + 10) % 1;

      let cx = EGG_FLOOR_MIN_X + u * xSpan;
      let cz = EGG_FLOOR_MIN_Z + v * zSpan;

      // Blend ~30% of eggs into organic wall-to-wall barn pockets so density flows naturally everywhere
      const pocketRoll = nextRand();
      if (pocketRoll < 0.30) {
        const pocket = pockets[(i + attempt * 5) % pockets.length];
        const ang = nextRand() * Math.PI * 2;
        const rad = Math.sqrt(nextRand());
        const px = pocket.x + Math.cos(ang) * pocket.rx * rad;
        const pz = pocket.z + Math.sin(ang) * pocket.rz * rad;
        cx = cx * 0.25 + px * 0.75;
        cz = cz * 0.25 + pz * 0.75;
      } else {
        // Gentle organic wave offset to eliminate any straight boundary lines
        cx += Math.sin(cz * 0.43 + seq * 0.01) * 0.32;
        cz += Math.cos(cx * 0.39 - seq * 0.01) * 0.32;
      }

      cx = Math.max(EGG_FLOOR_MIN_X, Math.min(EGG_FLOOR_MAX_X, cx));
      cz = Math.max(EGG_FLOOR_MIN_Z, Math.min(EGG_FLOOR_MAX_Z, cz));

      if (!isInsideAnyObstacle(cx, cz, coopBoxes, 0.26)) {
        const occKey = toOccKey(cx, cz);
        if (!enforceSpacing || attempt >= 7 || !occupiedCells.has(occKey)) {
          occupiedCells.add(occKey);
          x = cx;
          z = cz;
          placed = true;
          break;
        }
      }
    }

    if (!placed) {
      // Safe fallback along the open barn corridors
      const fallbackPocket = pockets[i % pockets.length];
      x = Math.max(
        EGG_FLOOR_MIN_X,
        Math.min(EGG_FLOOR_MAX_X, fallbackPocket.x + (nextRand() - 0.5) * 2.4),
      );
      z = Math.max(
        EGG_FLOOR_MIN_Z,
        Math.min(EGG_FLOOR_MAX_Z, fallbackPocket.z + (nextRand() - 0.5) * 2.4),
      );
      if (isInsideAnyObstacle(x, z, coopBoxes, 0.26)) {
        x = (nextRand() - 0.5) * 4.2;
        z = (nextRand() - 0.5) * 8.0;
      }
    }

    const stackLayer = i >= 10000 ? Math.min(0.18, ((i - 10000) / 10000) * 0.16 * nextRand()) : 0;

    // Authentic natural eggshell distribution: white, ivory, cream, warm tan, rustic brown
    const r = nextRand();
    const tint: NaturalEggTint =
      r < 0.22
        ? 'white'
        : r < 0.45
          ? 'ivory'
          : r < 0.68
            ? 'cream'
            : r < 0.87
              ? 'tan'
              : 'brown';

    // Rest eggs naturally on their sides on the barn planks (tiltX ≈ 90° ± gentle roll)
    slots[i] = {
      x,
      y: 0.078 + stackLayer,
      z,
      scale: 0.9 + nextRand() * 0.2,
      rotY: nextRand() * Math.PI * 2,
      tiltX: Math.PI * 0.5 + (nextRand() - 0.5) * 0.24,
      tiltZ: (nextRand() - 0.5) * 0.22,
      tint,
    };
  }

  return slots;
}

// ==================== O(1) SPATIAL GRID FOR BASKET EGG COLLECTION ====================
const EGG_GRID_CELL_SIZE = 2.0;
const EGG_GRID_COLS = Math.ceil((BARN_HALF_WIDTH * 2) / EGG_GRID_CELL_SIZE) + 1;
const EGG_GRID_ROWS = Math.ceil((BARN_HALF_DEPTH * 2) / EGG_GRID_CELL_SIZE) + 1;

interface EggSpatialGrid {
  buckets: number[][];
  cellOfSlot: Int32Array;
  posInBucket: Int32Array;
}

const eggSpatialGridCache = new WeakMap<GroundEggSlot3D[], EggSpatialGrid>();

function eggCoordsToCell(x: number, z: number): { cx: number; cz: number; cellId: number } {
  const cx = Math.max(0, Math.min(EGG_GRID_COLS - 1, Math.floor((x + BARN_HALF_WIDTH) / EGG_GRID_CELL_SIZE)));
  const cz = Math.max(0, Math.min(EGG_GRID_ROWS - 1, Math.floor((z + BARN_HALF_DEPTH) / EGG_GRID_CELL_SIZE)));
  return { cx, cz, cellId: cz * EGG_GRID_COLS + cx };
}

function getOrBuildEggSpatialGrid(slots: GroundEggSlot3D[]): EggSpatialGrid {
  let grid = eggSpatialGridCache.get(slots);
  if (grid && grid.cellOfSlot.length === slots.length) {
    return grid;
  }
  const totalCells = EGG_GRID_COLS * EGG_GRID_ROWS;
  const buckets: number[][] = Array.from({ length: totalCells }, () => []);
  const cellOfSlot = new Int32Array(slots.length);
  const posInBucket = new Int32Array(slots.length);

  for (let i = 0; i < slots.length; i += 1) {
    const { cellId } = eggCoordsToCell(slots[i].x, slots[i].z);
    const bucket = buckets[cellId];
    cellOfSlot[i] = cellId;
    posInBucket[i] = bucket.length;
    bucket.push(i);
  }

  grid = { buckets, cellOfSlot, posInBucket };
  eggSpatialGridCache.set(slots, grid);
  return grid;
}

function swapEggGridIndices(grid: EggSpatialGrid, idxA: number, idxB: number): void {
  if (idxA === idxB) return;
  const cellA = grid.cellOfSlot[idxA];
  const posA = grid.posInBucket[idxA];
  const cellB = grid.cellOfSlot[idxB];
  const posB = grid.posInBucket[idxB];

  // After slots[idxA] <-> slots[idxB], the egg formerly at idxB now lives at idxA (still in cellB)
  // and the egg formerly at idxA now lives at idxB (still in cellA).
  grid.buckets[cellA][posA] = idxB;
  grid.buckets[cellB][posB] = idxA;
  grid.cellOfSlot[idxA] = cellB;
  grid.posInBucket[idxA] = posB;
  grid.cellOfSlot[idxB] = cellA;
  grid.posInBucket[idxB] = posA;
}

/**
 * Returns the active speed multiplier for the player character:
 * - 100 curtidas active -> 0.5x (50% slower for 5 seconds)
 * - 3 compartilhamentos active -> 1.5x (50% faster for 5 seconds)
 * - Otherwise -> 1.0x normal speed
 */
export function getPlayerSpeedMultiplier(world: FarmFuryWorldState): number {
  if (world.slowEffectTimerSec > 0) return SLOW_SPEED_MULTIPLIER;
  if (world.speedBoostTimerSec > 0) return BOOST_SPEED_MULTIPLIER;
  return 1.0;
}

/**
 * Resolves first-person player (or Hero Farmer) position against the expanded barn perimeter walls
 * and internal coop AABB colliders (smooth sliding collision).
 */
export function resolveBarnPlayerCollision(
  x: number,
  z: number,
  obstacles: readonly BarnObstacleAABB[],
  radius = PLAYER_COLLISION_RADIUS,
): { x: number; z: number; collided: boolean } {
  let nx = x;
  let nz = z;
  let collided = false;

  const wallMinX = -BARN_HALF_WIDTH + radius + 0.2;
  const wallMaxX = BARN_HALF_WIDTH - radius - 0.2;
  const wallMinZ = -BARN_HALF_DEPTH + radius + 0.2;
  const wallMaxZ = BARN_HALF_DEPTH - radius - 0.2;

  if (nx < wallMinX) {
    nx = wallMinX;
    collided = true;
  } else if (nx > wallMaxX) {
    nx = wallMaxX;
    collided = true;
  }
  if (nz < wallMinZ) {
    nz = wallMinZ;
    collided = true;
  } else if (nz > wallMaxZ) {
    nz = wallMaxZ;
    collided = true;
  }

  for (let i = 0; i < obstacles.length; i += 1) {
    const box = obstacles[i];
    const closestX = Math.max(box.minX, Math.min(nx, box.maxX));
    const closestZ = Math.max(box.minZ, Math.min(nz, box.maxZ));
    const dx = nx - closestX;
    const dz = nz - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq < radius * radius) {
      collided = true;
      if (distSq > 1e-6) {
        const dist = Math.sqrt(distSq);
        const push = radius - dist;
        nx += (dx / dist) * push;
        nz += (dz / dist) * push;
      } else {
        const leftExit = box.minX - radius;
        const rightExit = box.maxX + radius;
        const topExit = box.minZ - radius;
        const botExit = box.maxZ + radius;
        const leftPen = leftExit >= wallMinX ? Math.abs(nx - box.minX) : Number.POSITIVE_INFINITY;
        const rightPen = rightExit <= wallMaxX ? Math.abs(box.maxX - nx) : Number.POSITIVE_INFINITY;
        const topPen = topExit >= wallMinZ ? Math.abs(nz - box.minZ) : Number.POSITIVE_INFINITY;
        const botPen = botExit <= wallMaxZ ? Math.abs(box.maxZ - nz) : Number.POSITIVE_INFINITY;
        const minPen = Math.min(leftPen, rightPen, topPen, botPen);
        if (minPen === leftPen) nx = leftExit;
        else if (minPen === rightPen) nx = rightExit;
        else if (minPen === topPen) nz = topExit;
        else nz = botExit;
      }
    }
  }

  nx = Math.max(wallMinX, Math.min(wallMaxX, nx));
  nz = Math.max(wallMinZ, Math.min(wallMaxZ, nz));

  return { x: nx, z: nz, collided };
}

/**
 * Advances free first-person player locomotion using camera-relative yaw vectors,
 * active speed modifier (0.5x on 100 likes / 1.5x on 3 shares), exponential damping,
 * wall/coop collision, and distance-synced stride bobbing.
 */
export function stepPlayerMovement(
  world: FarmFuryWorldState,
  input: PlayerMoveInput,
  dt: number,
): void {
  const p = world.player;
  if (world.phase !== 'playing' && world.phase !== 'hero_countdown') {
    p.vx = 0;
    p.vz = 0;
    p.isMoving = false;
    return;
  }

  let fwd = Math.max(-1, Math.min(1, input.forward));
  let strafe = Math.max(-1, Math.min(1, input.right));
  const mag = Math.hypot(fwd, strafe);
  if (mag > 1) {
    fwd /= mag;
    strafe /= mag;
  }

  const effectiveSpeed = p.speed * getPlayerSpeedMultiplier(world);
  const sinY = Math.sin(p.yaw);
  const cosY = Math.cos(p.yaw);
  const targetVx = (-sinY * fwd + cosY * strafe) * effectiveSpeed;
  const targetVz = (-cosY * fwd - sinY * strafe) * effectiveSpeed;

  const damp = 1 - Math.exp(-22 * dt);
  p.vx += (targetVx - p.vx) * damp;
  p.vz += (targetVz - p.vz) * damp;

  const prevX = p.x;
  const prevZ = p.z;
  const resolved = resolveBarnPlayerCollision(
    p.x + p.vx * dt,
    p.z + p.vz * dt,
    world.obstacles,
    PLAYER_COLLISION_RADIUS,
  );
  p.x = resolved.x;
  p.z = resolved.z;

  const movedDist = Math.hypot(p.x - prevX, p.z - prevZ);
  p.isMoving = movedDist > 0.002;
  if (p.isMoving) {
    p.bobPhase += movedDist * 2.85;
  }
}

/**
 * Fluid, sequential 1-by-1 egg-to-basket collection across the ENTIRE barn floor:
 * Picks up the single nearest floor egg within the basket's reach at a steady rhythmic cadence
 * and launches it along a smooth parabolic arc right into the 3D basket!
 */
export function collectNearbyEggsWithBasket(
  world: FarmFuryWorldState,
  dt: number = BASKET_PICKUP_INTERVAL_SEC,
  radius = BASKET_PICKUP_RADIUS,
  visibleSlotLimit?: number,
): BasketCollectResult {
  if (
    (world.phase !== 'playing' && world.phase !== 'hero_countdown') ||
    world.eggCount <= world.minEggs
  ) {
    return { collectedCount: 0, winnerTriggered: null };
  }

  world.basketPickupTimer = Math.max(0, world.basketPickupTimer - Math.max(0, dt));
  if (world.basketPickupTimer > 0) {
    return { collectedCount: 0, winnerTriggered: null };
  }

  const p = world.player;
  const forwardX = -Math.sin(p.yaw);
  const forwardZ = -Math.cos(p.yaw);
  const rightX = Math.cos(p.yaw);
  const rightZ = -Math.sin(p.yaw);

  // Strict front-center vacuum suction cone well ahead of the 3D nozzle mouth (~1.55m):
  // every egg starts visible on the floor OUT IN FRONT and gets sucked BACKWARD into the mouth.
  const minForwardDist = Math.max(2.25, BASKET_FORWARD_OFFSET);
  const maxForwardDist = Math.max(6.0, radius + 2.4);
  const maxLateralConeTan = 0.3;
  const maxLateralDist = maxForwardDist * maxLateralConeTan;
  const searchCenterDist = minForwardDist + (maxForwardDist - minForwardDist) * 0.45;
  const searchX = p.x + forwardX * searchCenterDist;
  const searchZ = p.z + forwardZ * searchCenterDist;
  const queryRadius = Math.hypot((maxForwardDist - minForwardDist) * 0.55, maxLateralDist) + 0.4;

  if (
    searchX < EGG_FLOOR_MIN_X - queryRadius ||
    searchX > EGG_FLOOR_MAX_X + queryRadius ||
    searchZ < EGG_FLOOR_MIN_Z - queryRadius ||
    searchZ > EGG_FLOOR_MAX_Z + queryRadius
  ) {
    return { collectedCount: 0, winnerTriggered: null };
  }

  const activeLimit = Math.min(world.groundEggSlots.length, Math.round(world.eggCount));
  if (activeLimit <= 0) {
    return { collectedCount: 0, winnerTriggered: null };
  }
  // Strictly search ONLY inside slots that are actually rendered on screen right now
  // so zero "ghost eggs" can ever be sucked off empty wooden planks!
  const searchLimit =
    typeof visibleSlotLimit === 'number' && Number.isFinite(visibleSlotLimit)
      ? Math.max(0, Math.min(activeLimit, Math.floor(visibleSlotLimit)))
      : activeLimit;
  if (searchLimit <= 0) {
    return { collectedCount: 0, winnerTriggered: null };
  }

  const slots = world.groundEggSlots;
  const grid = getOrBuildEggSpatialGrid(slots);
  const { cx: centerCx, cz: centerCz } = eggCoordsToCell(searchX, searchZ);
  const cellSpan = Math.ceil(queryRadius / EGG_GRID_CELL_SIZE);
  const minCx = Math.max(0, centerCx - cellSpan);
  const maxCx = Math.min(EGG_GRID_COLS - 1, centerCx + cellSpan);
  const minCz = Math.max(0, centerCz - cellSpan);
  const maxCz = Math.min(EGG_GRID_ROWS - 1, centerCz + cellSpan);

  let bestIdx = -1;
  let bestScore = Number.POSITIVE_INFINITY;

  for (let gz = minCz; gz <= maxCz; gz += 1) {
    const rowBase = gz * EGG_GRID_COLS;
    for (let gx = minCx; gx <= maxCx; gx += 1) {
      const bucket = grid.buckets[rowBase + gx];
      for (let b = 0; b < bucket.length; b += 1) {
        const idx = bucket[b];
        if (idx >= searchLimit) continue;
        const slot = slots[idx];
        const relX = slot.x - p.x;
        const relZ = slot.z - p.z;
        const fwdDist = relX * forwardX + relZ * forwardZ;
        if (fwdDist < minForwardDist || fwdDist > maxForwardDist) continue;
        const latDist = Math.abs(relX * rightX + relZ * rightZ);
        if (latDist > fwdDist * maxLateralConeTan) continue;
        const dFwd = fwdDist - 3.1;
        const score = dFwd * dFwd + latDist * latDist * 4.2;
        if (score < bestScore) {
          bestScore = score;
          bestIdx = idx;
        }
      }
    }
  }

  if (bestIdx < 0) {
    return { collectedCount: 0, winnerTriggered: null };
  }

  const pickedSlot = slots[bestIdx];
  const pickedX = pickedSlot.x;
  const pickedY = pickedSlot.y;
  const pickedZ = pickedSlot.z;
  const pickedColorHex = getNaturalEggColorHex(pickedSlot.tint);

  // Swap-remove collected egg cleanly out of the VISIBLE range first so it vanishes
  // immediately from the exact floor spot where the vacuum lifts it!
  const swapSlots = (a: number, b: number) => {
    if (a === b) return;
    const tmp = slots[a];
    slots[a] = slots[b];
    slots[b] = tmp;
    swapEggGridIndices(grid, a, b);
    world.dirtyEggIndices.push(a, b);
  };

  const visibleTailIdx = searchLimit - 1;
  const activeTailIdx = activeLimit - 1;
  swapSlots(bestIdx, visibleTailIdx);
  if (visibleTailIdx !== activeTailIdx) {
    swapSlots(visibleTailIdx, activeTailIdx);
  }

  const collected = Math.min(MAX_BASKET_PICKUPS_PER_TICK, 1);
  world.basketPickupTimer = BASKET_PICKUP_INTERVAL_SEC;
  world.eggCount = Math.max(world.minEggs, world.eggCount - collected);
  world.totalHeroEggs += collected;
  world.basketCollectedEggs += collected;
  world.hero.basketBounce = Math.min(1, world.hero.basketBounce + 0.36);

  if (world.vacuumedEggs.length < 72) {
    world.vacuumedEggs.push({
      id: world.nextEntityId++,
      x: pickedX,
      y: pickedY,
      z: pickedZ,
      startX: pickedX,
      startY: pickedY,
      startZ: pickedZ,
      targetMode: 'player_basket',
      targetFarmerId: null,
      progress: 0,
      duration: 0.28,
      colorHex: pickedColorHex,
    });
  }

  const winnerTriggered = resolveRoundWinner(world);
  return { collectedCount: collected, winnerTriggered };
}

export function getGiftTierDef(team: FarmTeam, tier: FarmGiftTier): FarmGiftTierDef {
  const list = team === 'villain' ? VILLAIN_GIFT_TIERS : HERO_GIFT_TIERS;
  return list.find((item) => item.tier === tier) ?? list[0];
}

/**
 * Sequential combo multiplier within the 5-second window:
 * 1st: x1, 2nd: x1.5, 3rd..4th: x2, 5th+: x3
 */
export function computeComboMultiplier(streak: number): number {
  if (streak >= 5) return 3;
  if (streak >= 3) return 2;
  if (streak >= 2) return 1.5;
  return 1;
}

export function getVillainDispatchCountForTier(tier: FarmGiftTier): number {
  if (tier >= 6) return 12;
  if (tier === 5) return 10;
  if (tier === 4) return 8;
  if (tier === 3) return 6;
  if (tier === 2) return 4;
  return 2;
}

export function getHeroToolForTier(tier: FarmGiftTier): HeroFarmerTool {
  if (tier >= 4) return 'super_vacuum';
  return 'vacuum';
}

export function createFarmFuryWorld(options?: {
  initialPhase?: FarmMatchPhase;
}): FarmFuryWorldState {
  const coopShelters = buildCoopShelters();
  const coopChickens = buildCoopChickens(coopShelters);
  const obstacles = buildBarnObstacles(coopShelters);
  return {
    phase: options?.initialPhase ?? 'title',
    winner: null,
    winReason: null,
    eggCount: INITIAL_EGGS,
    initialEggs: INITIAL_EGGS,
    minEggs: MIN_EGGS,
    maxEggs: MAX_EGGS,
    roundNumber: 1,
    victoryCount: 0,
    villainRoundWins: 0,
    heroRoundWins: 0,
    totalVillainEggs: 0,
    totalHeroEggs: 0,
    villainInteractionPoints: 0,
    heroInteractionPoints: 0,
    basketCollectedEggs: 0,
    basketPickupTimer: 0,
    victoryCountdownSec: 0,
    heroVictoryCountdownSec: 0,
    likesAccumulator: 0,
    sharesAccumulator: 0,
    slowEffectTimerSec: 0,
    speedBoostTimerSec: 0,
    maxSessionCombo: null,
    coopShelters,
    coopChickens,
    activeFarmers: [],
    activeVillainDonor: null,
    player: {
      x: PLAYER_SPAWN_X,
      y: PLAYER_EYE_HEIGHT,
      z: PLAYER_SPAWN_Z,
      vx: 0,
      vz: 0,
      yaw: 0,
      pitch: -0.22,
      bobPhase: 0,
      isMoving: false,
      speed: 8.6,
    },
    hero: {
      tool: 'vacuum',
      mode: 'idle',
      modeTimer: 0,
      actionPhase: 0,
      suctionActive: true,
      recoil: 0,
      flashTimer: 0,
      basketBounce: 0,
      basketEggsVisual: 0,
      donor: null,
    },
    villainCombo: createEmptyComboState(),
    heroCombo: createEmptyComboState(),
    topVillains: [],
    topHeroes: [],
    topOneAlert: null,
    recentFeed: [],
    obstacles,
    groundEggSlots: buildGroundEggSlots3D(MAX_GROUND_EGG_INSTANCES, obstacles),
    dirtyEggIndices: [],
    fallingEggs: [],
    vacuumedEggs: [],
    particles: createParticlePool3D(),
    particleCursor: 0,
    floatingCallouts: [],
    shockwaves: [],
    barnPulseHex: 0xffae4a,
    barnPulseIntensity: 0,
    lanternSwingImpulse: 0,
    victoryConfettiTimer: 0,
    cameraMode: 'free',
    cameraShakeTrauma: 0,
    cameraFovKick: 0,
    hitstopTimer: 0,
    screenFlashAlpha: 0,
    screenFlashColor: '#FDE047',
    worldTime: 0,
    nextEntityId: 100,
  };
}

export function resetFarmFuryWorld(
  world: FarmFuryWorldState,
  options?: { keepScoreboard?: boolean; nextPhase?: FarmMatchPhase },
): void {
  const keepScoreboard = options?.keepScoreboard ?? true;
  const nextPhase = options?.nextPhase ?? 'playing';
  const prevRound = world.roundNumber;
  const prevVictoryCount = world.victoryCount;
  const prevVillainWins = world.villainRoundWins;
  const prevHeroWins = world.heroRoundWins;
  const prevCameraMode = world.cameraMode;
  const prevMaxSessionCombo = world.maxSessionCombo;
  const existingSlots = world.groundEggSlots;

  const fresh = createFarmFuryWorld({
    initialPhase: nextPhase,
  });
  fresh.groundEggSlots = existingSlots;

  Object.assign(world, fresh);
  world.cameraMode = prevCameraMode;

  if (keepScoreboard) {
    world.roundNumber = prevRound + 1;
    world.victoryCount = prevVictoryCount;
    world.villainRoundWins = prevVillainWins;
    world.heroRoundWins = prevHeroWins;
    world.maxSessionCombo = prevMaxSessionCombo;
  }
}

export function resetFarmScoreboard(world: FarmFuryWorldState): void {
  resetFarmFuryWorld(world, {
    keepScoreboard: false,
    nextPhase: world.phase === 'title' ? 'title' : 'playing',
  });
}

export function finishFarmRoundEarly(world: FarmFuryWorldState): FarmWinner {
  const winner: FarmWinner =
    world.eggCount > world.initialEggs
      ? 'villain'
      : world.eggCount < world.initialEggs
        ? 'hero'
        : world.totalVillainEggs >= world.totalHeroEggs
          ? 'villain'
          : 'hero';
  world.phase = 'victory';
  world.winner = winner;
  world.victoryCount += 1;
  if (winner === 'villain') {
    world.villainRoundWins += 1;
    world.winReason = 'Rodada encerrada com vantagem dos Vilões!';
  } else {
    world.heroRoundWins += 1;
    world.winReason = 'Rodada encerrada com vantagem dos Heróis!';
  }
  world.victoryCountdownSec = VICTORY_COUNTDOWN_SECONDS;
  world.heroVictoryCountdownSec = 0;
  world.hitstopTimer = 0;
  return winner;
}

export function resetPlayerPose(world: FarmFuryWorldState): void {
  world.player.x = PLAYER_SPAWN_X;
  world.player.y = PLAYER_EYE_HEIGHT;
  world.player.z = PLAYER_SPAWN_Z;
  world.player.vx = 0;
  world.player.vz = 0;
  world.player.yaw = 0;
  world.player.pitch = -0.22;
}

export function spawnPooledParticle3D(
  world: FarmFuryWorldState,
  spec: Omit<PooledFarmParticle3D, 'active'>,
): void {
  const idx = world.particleCursor % world.particles.length;
  world.particleCursor = (world.particleCursor + 1) % world.particles.length;
  const p = world.particles[idx];
  p.active = true;
  p.x = spec.x;
  p.y = spec.y;
  p.z = spec.z;
  p.vx = spec.vx;
  p.vy = spec.vy;
  p.vz = spec.vz;
  p.gravity = spec.gravity;
  p.life = spec.life;
  p.maxLife = spec.maxLife;
  p.size = spec.size;
  p.colorHex = spec.colorHex;
  p.kind = spec.kind;
}

function spawnBarnShockwave(
  world: FarmFuryWorldState,
  x: number,
  z: number,
  maxRadius: number,
  colorHex: number,
  duration = 0.75,
): void {
  world.shockwaves.push({
    id: world.nextEntityId++,
    x: Math.max(EGG_FLOOR_MIN_X + 1, Math.min(EGG_FLOOR_MAX_X - 1, x)),
    z: Math.max(EGG_FLOOR_MIN_Z + 1, Math.min(EGG_FLOOR_MAX_Z - 1, z)),
    radius: 0.45,
    maxRadius,
    colorHex,
    life: duration,
    maxLife: duration,
  });
  if (world.shockwaves.length > 4) {
    world.shockwaves.shift();
  }
}

/**
 * Lightweight 3D barn ambient reaction for non-gift live engagement (new follower or viewer joining).
 * Keeps eggCount and sheltered hens strictly untouched while making the barn feel alive!
 */
export function triggerBarnAmbientCelebration(
  world: FarmFuryWorldState,
  kind: 'follower' | 'member',
): void {
  if (world.phase === 'paused') return;
  const isFollower = kind === 'follower';
  world.barnPulseHex = isFollower ? 0xfacc15 : 0x38bdf8;
  world.barnPulseIntensity = Math.max(world.barnPulseIntensity, isFollower ? 0.42 : 0.28);
  world.lanternSwingImpulse = Math.max(world.lanternSwingImpulse, isFollower ? 0.24 : 0.12);

  // Subtle warm welcome sparkles near the ajar North barn entrance doorway
  spawnParticleBurst3D(
    world,
    (Math.random() - 0.5) * 3.2,
    2.2,
    -BARN_HALF_DEPTH + 3.2,
    isFollower ? 10 : 6,
    isFollower ? [0xfde047, 0xf59e0b, 0xffffff] : [0x7dd3fc, 0x38bdf8, 0xffffff],
    'spark',
    0.72,
  );
}

function spawnParticleBurst3D(
  world: FarmFuryWorldState,
  x: number,
  y: number,
  z: number,
  count: number,
  colors: readonly number[],
  kind: PooledFarmParticle3D['kind'],
  speedScale = 1,
): void {
  for (let i = 0; i < count; i += 1) {
    const theta = (Math.PI * 2 * i) / Math.max(1, count) + (Math.random() - 0.5) * 0.5;
    const elev = 0.28 + Math.random() * 0.95;
    const speed = (1.8 + Math.random() * 3.4) * speedScale;
    spawnPooledParticle3D(world, {
      x: x + (Math.random() - 0.5) * 0.55,
      y: y + (Math.random() - 0.5) * 0.35,
      z: z + (Math.random() - 0.5) * 0.55,
      vx: Math.cos(theta) * speed,
      vy: elev * speed + 0.9,
      vz: Math.sin(theta) * speed,
      gravity: kind === 'feather' ? 1.8 : kind === 'combo' ? 3.2 : 6.8,
      life: 0.45 + Math.random() * 0.6,
      maxLife: 1.05,
      size: kind === 'feather' ? 0.17 : kind === 'combo' ? 0.16 : 0.11,
      colorHex: colors[i % colors.length],
      kind,
    });
  }
}

function upsertTeamRanking(
  list: FarmRankingEntry[],
  entry: {
    viewerId: string;
    username: string;
    displayName: string;
    avatarUrl: string | null;
    eggsDelta: number;
    giftName: string;
    nowMs: number;
  },
): { updated: FarmRankingEntry[]; newTopOne: FarmRankingEntry | null } {
  const prevTopId = list[0]?.viewerId ?? null;
  const cleanKey = entry.viewerId.trim().toLowerCase() || entry.username.trim().toLowerCase();
  const nextList = list.map((item) => ({ ...item }));
  const existingIdx = nextList.findIndex(
    (item) => item.viewerId.trim().toLowerCase() === cleanKey,
  );

  if (existingIdx >= 0) {
    const existing = nextList[existingIdx];
    existing.totalEggs += entry.eggsDelta;
    existing.totalGifts += 1;
    existing.lastGiftName = entry.giftName;
    existing.lastActiveAt = entry.nowMs;
    if (entry.avatarUrl) existing.avatarUrl = entry.avatarUrl;
    if (entry.displayName) existing.displayName = entry.displayName;
  } else {
    nextList.push({
      viewerId: cleanKey,
      username: entry.username,
      displayName: entry.displayName,
      avatarUrl: entry.avatarUrl,
      totalEggs: entry.eggsDelta,
      totalGifts: 1,
      lastGiftName: entry.giftName,
      lastActiveAt: entry.nowMs,
    });
  }

  nextList.sort((a, b) => {
    if (b.totalEggs !== a.totalEggs) return b.totalEggs - a.totalEggs;
    return b.lastActiveAt - a.lastActiveAt;
  });

  const topCandidate = nextList[0] ?? null;
  const isNewTopOne = Boolean(topCandidate && topCandidate.viewerId !== prevTopId);
  return {
    updated: nextList.slice(0, 12),
    newTopOne: isNewTopOne ? topCandidate : null,
  };
}

export function resolveRoundWinner(world: FarmFuryWorldState): FarmWinner | null {
  if (world.eggCount >= world.maxEggs) {
    world.phase = 'victory';
    world.winner = 'villain';
    world.winReason = `Os Vilões lotaram o celeiro com ${world.maxEggs.toLocaleString('pt-BR')} ovos!`;
    world.villainRoundWins += 1;
    world.victoryCount += 1;
    world.victoryCountdownSec = VICTORY_COUNTDOWN_SECONDS;
    world.heroVictoryCountdownSec = 0;
    world.hitstopTimer = 0;
    return 'villain';
  }
  if (world.eggCount <= world.minEggs) {
    // Do NOT count Hero victory immediately: start a 10 -> 0 countdown first.
    // Victory is only counted if the countdown reaches 0 without any Villain attacking!
    if (world.phase === 'playing') {
      world.phase = 'hero_countdown';
      world.winner = null;
      world.winReason = null;
      world.heroVictoryCountdownSec = HERO_DEFENSE_COUNTDOWN_SECONDS;
    }
    return null;
  }
  return null;
}

function cancelHeroDefenseCountdown(world: FarmFuryWorldState, reason: string): void {
  if (world.phase !== 'hero_countdown') return;
  world.phase = 'playing';
  world.heroVictoryCountdownSec = 0;
  world.winner = null;
  world.winReason = null;
  world.barnPulseHex = 0xff3b5c;
  world.barnPulseIntensity = Math.max(world.barnPulseIntensity, 0.85);
  world.screenFlashAlpha = Math.max(world.screenFlashAlpha, 0.24);
  world.screenFlashColor = '#FF3B5C';

  const forwardX = -Math.sin(world.player.yaw);
  const forwardZ = -Math.cos(world.player.yaw);
  world.floatingCallouts.push({
    id: world.nextEntityId++,
    team: 'villain',
    worldX: Math.max(EGG_FLOOR_MIN_X + 1, Math.min(EGG_FLOOR_MAX_X - 1, world.player.x + forwardX * 4.5)),
    worldY: 2.05,
    worldZ: Math.max(EGG_FLOOR_MIN_Z + 1, Math.min(EGG_FLOOR_MAX_Z - 1, world.player.z + forwardZ * 4.5)),
    vy: 0.3,
    text: 'CONTAGEM CANCELADA!',
    subtext: reason,
    color: '#FF3B5C',
    life: 1.9,
    maxLife: 1.9,
  });
  if (world.floatingCallouts.length > 16) {
    world.floatingCallouts.splice(0, world.floatingCallouts.length - 16);
  }
}

/**
 * 100 Curtidas -> Player character 50% slower for 5 seconds AND adds +5 ovos (Villain side).
 * Accumulates incoming likes and preserves remainder across events.
 */
export function applyFarmLikes(
  world: FarmFuryWorldState,
  likeCount: number,
  donor?: {
    viewerId?: string;
    username?: string;
    displayName?: string;
    avatarUrl?: string | null;
  },
  nowMs: number = Date.now(),
  rules: FarmSocialRules = createDefaultFarmSocialRules(),
): FarmSocialEffectResult {
  if (world.phase === 'paused' || world.phase === 'victory') {
    return {
      kind: 'likes_slow',
      triggeredCount: 0,
      appliedEggs: 0,
      remainingAccumulator: world.likesAccumulator,
      effectDurationSec: world.slowEffectTimerSec,
      nextEggCount: world.eggCount,
      speedMultiplier: getPlayerSpeedMultiplier(world),
      winnerTriggered: null,
    };
  }

  if (!Number.isFinite(likeCount) || likeCount <= 0) {
    return {
      kind: 'likes_slow',
      triggeredCount: 0,
      appliedEggs: 0,
      remainingAccumulator: world.likesAccumulator,
      effectDurationSec: world.slowEffectTimerSec,
      nextEggCount: world.eggCount,
      speedMultiplier: getPlayerSpeedMultiplier(world),
      winnerTriggered: null,
    };
  }

  const safeLikes = Math.max(1, Math.min(10_000, Math.round(likeCount)));
  const threshold = Number.isFinite(rules.likesThreshold)
    ? Math.max(1, Math.min(5_000, Math.round(rules.likesThreshold)))
    : LIKES_TRIGGER_THRESHOLD;
  const eggsPerTrigger = Number.isFinite(rules.likesEggs)
    ? Math.max(0, Math.min(500, Math.round(rules.likesEggs)))
    : LIKES_EGG_DELTA;
  const slowDuration = Number.isFinite(rules.likesSlowDurationSec)
    ? Math.max(1, Math.min(60, rules.likesSlowDurationSec))
    : SPEED_EFFECT_DURATION_SEC;

  if (world.phase === 'title') {
    world.phase = 'playing';
  }

  world.likesAccumulator += safeLikes;
  const triggeredCount = Math.floor(world.likesAccumulator / threshold);
  world.likesAccumulator %= threshold;

  let appliedEggs = 0;
  let winnerTriggered: FarmWinner | null = null;

  if (triggeredCount > 0) {
    appliedEggs = triggeredCount * eggsPerTrigger;
    world.eggCount = Math.min(world.maxEggs, world.eggCount + appliedEggs);
    world.totalVillainEggs += appliedEggs;
    world.villainInteractionPoints += appliedEggs;
    if (world.phase === 'hero_countdown') {
      cancelHeroDefenseCountdown(world, `Vilões adicionaram +${appliedEggs} ovos!`);
    }

    // 50% slower for exact 5 seconds (mutually replaces speed boost, matching Torre da Comunidade)
    world.slowEffectTimerSec = slowDuration;
    world.speedBoostTimerSec = 0;

    // Visual barn feedback: drop natural eggs + frosty slow particles + floating callout
    const forwardX = -Math.sin(world.player.yaw);
    const forwardZ = -Math.cos(world.player.yaw);
    const dropCenterX = Math.max(
      EGG_FLOOR_MIN_X + 1,
      Math.min(EGG_FLOOR_MAX_X - 1, world.player.x + forwardX * 5.2),
    );
    const dropCenterZ = Math.max(
      EGG_FLOOR_MIN_Z + 1,
      Math.min(EGG_FLOOR_MAX_Z - 1, world.player.z + forwardZ * 5.2),
    );

    const dropVisualCount = Math.min(12, appliedEggs);
    for (let i = 0; i < dropVisualCount; i += 1) {
      const tint = NATURAL_EGG_TINT_LIST[i % NATURAL_EGG_TINT_LIST.length];
      world.fallingEggs.push({
        id: world.nextEntityId++,
        x: Math.max(
          EGG_FLOOR_MIN_X,
          Math.min(EGG_FLOOR_MAX_X, dropCenterX + (Math.random() - 0.5) * 3.4),
        ),
        y: 2.8 + Math.random() * 1.1,
        z: Math.max(
          EGG_FLOOR_MIN_Z,
          Math.min(EGG_FLOOR_MAX_Z, dropCenterZ + (Math.random() - 0.5) * 3.4),
        ),
        vx: (Math.random() - 0.5) * 1.4,
        vy: -1.2 - Math.random() * 1.4,
        vz: (Math.random() - 0.5) * 1.4,
        rotX: Math.random() * Math.PI,
        rotZ: Math.random() * Math.PI,
        vRot: (Math.random() - 0.5) * 6,
        colorHex: getNaturalEggColorHex(tint),
        scale: 0.96,
      });
    }
    if (world.fallingEggs.length > 72) {
      world.fallingEggs.splice(0, world.fallingEggs.length - 72);
    }

    spawnParticleBurst3D(
      world,
      dropCenterX,
      1.8,
      dropCenterZ,
      14,
      [0x38b6ff, 0x9ee0ff, 0xff3b5c, 0xffffff],
      'combo',
      0.9,
    );

    world.floatingCallouts = world.floatingCallouts.filter(
      (c) =>
        c.team !== 'villain' &&
        !c.subtext.includes('LENTIDÃO') &&
        !c.subtext.includes('VELOCIDADE'),
    );
    world.floatingCallouts.push({
      id: world.nextEntityId++,
      team: 'villain',
      worldX: dropCenterX,
      worldY: 1.55,
      worldZ: dropCenterZ,
      vy: 0.28,
      text: `+${appliedEggs} OVOS`,
      subtext: `LENTIDÃO -50% · ${slowDuration}s`,
      color: '#9EE0FF',
      life: 1.5,
      maxLife: 1.5,
    });

    world.cameraShakeTrauma = Math.min(1, world.cameraShakeTrauma + 0.18);
    world.screenFlashAlpha = 0.16;
    world.screenFlashColor = '#38B6FF';
    world.barnPulseHex = 0x38b6ff;
    world.barnPulseIntensity = Math.max(world.barnPulseIntensity, 0.72);
    world.lanternSwingImpulse = Math.max(world.lanternSwingImpulse, 0.35);
    spawnBarnShockwave(world, dropCenterX, dropCenterZ, 6.2, 0x38b6ff, 0.78);

    const cleanName = (donor?.username || donor?.displayName || 'comunidade').replace(/^@+/, '');
    world.recentFeed.unshift({
      id: world.nextEntityId++,
      team: 'villain',
      tier: 1,
      username: cleanName,
      avatarUrl: donor?.avatarUrl ?? null,
      giftName: `${threshold * triggeredCount} Curtidas (-50% vel)`,
      eggsDelta: appliedEggs,
      comboMultiplier: 1,
      timestamp: nowMs,
    });
    if (world.recentFeed.length > 8) {
      world.recentFeed.length = 8;
    }

    if (world.phase === 'playing' || world.phase === 'hero_countdown') {
      winnerTriggered = resolveRoundWinner(world);
    }
  }

  return {
    kind: 'likes_slow',
    triggeredCount,
    appliedEggs,
    remainingAccumulator: world.likesAccumulator,
    effectDurationSec: world.slowEffectTimerSec,
    nextEggCount: world.eggCount,
    speedMultiplier: getPlayerSpeedMultiplier(world),
    winnerTriggered,
  };
}

/**
 * 3 Compartilhamentos -> Player character 50% faster for 5 seconds AND removes -5 ovos (Hero side).
 * Accumulates incoming shares and preserves remainder across events.
 */
export function applyFarmShares(
  world: FarmFuryWorldState,
  shareCount: number,
  donor?: {
    viewerId?: string;
    username?: string;
    displayName?: string;
    avatarUrl?: string | null;
  },
  nowMs: number = Date.now(),
  rules: FarmSocialRules = createDefaultFarmSocialRules(),
): FarmSocialEffectResult {
  if (world.phase === 'paused' || world.phase === 'victory') {
    return {
      kind: 'shares_boost',
      triggeredCount: 0,
      appliedEggs: 0,
      remainingAccumulator: world.sharesAccumulator,
      effectDurationSec: world.speedBoostTimerSec,
      nextEggCount: world.eggCount,
      speedMultiplier: getPlayerSpeedMultiplier(world),
      winnerTriggered: null,
    };
  }

  if (!Number.isFinite(shareCount) || shareCount <= 0) {
    return {
      kind: 'shares_boost',
      triggeredCount: 0,
      appliedEggs: 0,
      remainingAccumulator: world.sharesAccumulator,
      effectDurationSec: world.speedBoostTimerSec,
      nextEggCount: world.eggCount,
      speedMultiplier: getPlayerSpeedMultiplier(world),
      winnerTriggered: null,
    };
  }

  const safeShares = Math.max(1, Math.min(1_000, Math.round(shareCount)));
  const threshold = Number.isFinite(rules.shareThreshold)
    ? Math.max(1, Math.min(500, Math.round(rules.shareThreshold)))
    : SHARES_TRIGGER_THRESHOLD;
  const eggsPerTrigger = Number.isFinite(rules.shareEggs)
    ? Math.max(0, Math.min(500, Math.round(rules.shareEggs)))
    : SHARES_EGG_DELTA;
  const boostDuration = Number.isFinite(rules.shareBoostDurationSec)
    ? Math.max(1, Math.min(60, rules.shareBoostDurationSec))
    : SPEED_EFFECT_DURATION_SEC;

  if (world.phase === 'title') {
    world.phase = 'playing';
  }

  world.sharesAccumulator += safeShares;
  const triggeredCount = Math.floor(world.sharesAccumulator / threshold);
  world.sharesAccumulator %= threshold;

  let appliedEggs = 0;
  let winnerTriggered: FarmWinner | null = null;

  if (triggeredCount > 0) {
    appliedEggs = triggeredCount * eggsPerTrigger;
    world.eggCount = Math.max(world.minEggs, world.eggCount - appliedEggs);
    world.totalHeroEggs += appliedEggs;
    world.heroInteractionPoints += appliedEggs;

    // 50% faster for exact 5 seconds (mutually replaces slow effect, matching Torre da Comunidade)
    world.speedBoostTimerSec = boostDuration;
    world.slowEffectTimerSec = 0;

    // Visual barn feedback: pull eggs strictly from IN FRONT of player into basket + emerald speed burst
    const forwardX = -Math.sin(world.player.yaw);
    const forwardZ = -Math.cos(world.player.yaw);
    const rightX = Math.cos(world.player.yaw);
    const rightZ = -Math.sin(world.player.yaw);
    const fxCenterX = Math.max(
      EGG_FLOOR_MIN_X + 1,
      Math.min(EGG_FLOOR_MAX_X - 1, world.player.x + forwardX * 4.2),
    );
    const fxCenterZ = Math.max(
      EGG_FLOOR_MIN_Z + 1,
      Math.min(EGG_FLOOR_MAX_Z - 1, world.player.z + forwardZ * 4.2),
    );

    const visualClearCount = Math.min(10, appliedEggs);
    for (let i = 0; i < visualClearCount; i += 1) {
      const fanNorm = visualClearCount > 1 ? (i / (visualClearCount - 1)) * 2 - 1 : 0;
      const fwdSpread = 2.3 + (i % 3) * 0.85;
      const latSpread = fanNorm * 0.65;
      const sx = Math.max(
        EGG_FLOOR_MIN_X,
        Math.min(EGG_FLOOR_MAX_X, world.player.x + forwardX * fwdSpread + rightX * latSpread),
      );
      const sz = Math.max(
        EGG_FLOOR_MIN_Z,
        Math.min(EGG_FLOOR_MAX_Z, world.player.z + forwardZ * fwdSpread + rightZ * latSpread),
      );
      const tint = NATURAL_EGG_TINT_LIST[i % NATURAL_EGG_TINT_LIST.length];
      world.vacuumedEggs.push({
        id: world.nextEntityId++,
        x: sx,
        y: 0.14,
        z: sz,
        startX: sx,
        startY: 0.14,
        startZ: sz,
        targetMode: 'player_basket',
        targetFarmerId: null,
        progress: 0,
        duration: 0.36 + i * 0.03,
        colorHex: getNaturalEggColorHex(tint),
      });
    }
    if (world.vacuumedEggs.length > 72) {
      world.vacuumedEggs.splice(0, world.vacuumedEggs.length - 72);
    }

    spawnParticleBurst3D(
      world,
      fxCenterX,
      1.6,
      fxCenterZ,
      16,
      [0x2de08a, 0x7cf3b8, 0xffc83d, 0xffffff],
      'combo',
      1.05,
    );

    world.floatingCallouts = world.floatingCallouts.filter(
      (c) =>
        c.team !== 'hero' &&
        !c.subtext.includes('LENTIDÃO') &&
        !c.subtext.includes('VELOCIDADE'),
    );
    world.floatingCallouts.push({
      id: world.nextEntityId++,
      team: 'hero',
      worldX: fxCenterX,
      worldY: 1.55,
      worldZ: fxCenterZ,
      vy: 0.28,
      text: `-${appliedEggs} OVOS`,
      subtext: `VELOCIDADE +50% · ${boostDuration}s`,
      color: '#7CF3B8',
      life: 1.5,
      maxLife: 1.5,
    });

    world.cameraFovKick = Math.min(8.5, world.cameraFovKick + 3.2);
    world.screenFlashAlpha = 0.16;
    world.screenFlashColor = '#2DE08A';
    world.barnPulseHex = 0x2de08a;
    world.barnPulseIntensity = Math.max(world.barnPulseIntensity, 0.72);
    world.lanternSwingImpulse = Math.max(world.lanternSwingImpulse, 0.35);
    spawnBarnShockwave(world, fxCenterX, fxCenterZ, 6.4, 0x2de08a, 0.78);

    const cleanName = (donor?.username || donor?.displayName || 'comunidade').replace(/^@+/, '');
    world.recentFeed.unshift({
      id: world.nextEntityId++,
      team: 'hero',
      tier: 1,
      username: cleanName,
      avatarUrl: donor?.avatarUrl ?? null,
      giftName: `${threshold * triggeredCount} Compart. (+50% vel)`,
      eggsDelta: appliedEggs,
      comboMultiplier: 1,
      timestamp: nowMs,
    });
    if (world.recentFeed.length > 8) {
      world.recentFeed.length = 8;
    }

    if (world.phase === 'playing' || world.phase === 'hero_countdown') {
      winnerTriggered = resolveRoundWinner(world);
    }
  }

  return {
    kind: 'shares_boost',
    triggeredCount,
    appliedEggs,
    remainingAccumulator: world.sharesAccumulator,
    effectDurationSec: world.speedBoostTimerSec,
    nextEggCount: world.eggCount,
    speedMultiplier: getPlayerSpeedMultiplier(world),
    winnerTriggered,
  };
}

/**
 * Dispatches sheltered coop chickens out of their shelters to swoop/dash across the barn
 * laying eggs, then return neatly back into their home coop bays.
 */
function dispatchCoopChickensToLay(
  world: FarmFuryWorldState,
  tier: FarmGiftTier,
  donor: FarmDonorIdentity,
  comboMultiplier: number,
): CoopChicken3D[] {
  const desiredCount = getVillainDispatchCountForTier(tier);
  const speedScale = 1 + (comboMultiplier - 1) * 0.22;

  const candidates = [...world.coopChickens].sort((a, b) => {
    const score = (s: CoopChicken3D['behavior']) =>
      s === 'sheltered' ? 0 : s === 'returning_coop' ? 1 : 2;
    return score(a.behavior) - score(b.behavior);
  });

  const chosen = candidates.slice(0, Math.min(desiredCount, world.coopChickens.length));

  const forwardX = -Math.sin(world.player.yaw);
  const forwardZ = -Math.cos(world.player.yaw);
  const focusX = Math.max(-7.5, Math.min(7.5, world.player.x + forwardX * 8.5));
  const focusZ = Math.max(-13.5, Math.min(9.5, world.player.z + forwardZ * 8.5));

  // Preserve active donor badges on other chickens already in flight; only clear sheltered ones
  for (const c of world.coopChickens) {
    if (c.behavior === 'sheltered') {
      c.donor = null;
    }
  }

  chosen.forEach((chicken, idx) => {
    chicken.behavior = 'exiting_coop';
    chicken.actionTier = tier;
    chicken.elapsed = 0;
    chicken.duration = (3.6 + tier * 0.48 + (idx % 3) * 0.22) / speedScale;
    chicken.layDropTimer = 0.08 + (idx % 3) * 0.06;
    chicken.targetScale =
      tier >= 5 && idx === 0
        ? 1.55
        : tier >= 4 && idx === 0
          ? 1.42
          : tier >= 4
            ? 1.24
            : tier === 3
              ? 1.18
              : tier === 2
                ? 1.12
                : 1.05;
    chicken.swoopCenterX = Math.max(
      -9.5,
      Math.min(9.5, focusX + ((idx % 5) - 2) * 2.3),
    );
    chicken.swoopCenterY = tier >= 4 ? 2.85 : tier === 2 ? 2.15 : 2.5;
    chicken.swoopCenterZ = Math.max(
      -15.0,
      Math.min(11.0, focusZ + (Math.floor(idx / 5) - 0.4) * 3.4),
    );
    chicken.swoopRadiusX = 2.8 + (idx % 3) * 0.9;
    chicken.swoopRadiusZ = 2.4 + (idx % 2) * 0.95;
    chicken.arcDir = idx % 2 === 0 ? 1 : -1;
    chicken.flashTimer = 0.24;
    // Always attach the new donor's avatar pill onto the lead hen of this dispatched wave
    if (idx === 0) {
      chicken.donor = donor;
    }

    spawnParticleBurst3D(
      world,
      chicken.exitX,
      1.35,
      chicken.exitZ,
      4 + tier,
      [0xff3b5c, 0xffc83d, 0xfb923c, 0xffffff],
      'feather',
      0.8 + tier * 0.14,
    );
  });

  return chosen;
}

export const CEILING_VACUUM_START_Y = 8.4;
export const CEILING_VACUUM_HOVER_Y = 0.78;
export const CEILING_VACUUM_DESCENT_SEC = 0.65;
export const CEILING_VACUUM_RETRACT_SEC = 0.72;

const MAX_ACTIVE_VACUUMED_EGGS = 72;

function getCeilingVacuumHoverWindowSec(tier: FarmGiftTier): number {
  switch (tier) {
    case 1:
      return 3.2;
    case 2:
      return 5.0;
    case 3:
      return 6.6;
    case 4:
      return 8.2;
    case 5:
      return 9.8;
    case 6:
      return 11.5;
  }
}

function getCeilingVacuumPrimaryRadius(tier: FarmGiftTier): number {
  if (tier >= 6) return 4.8;
  if (tier >= 4) return 3.8;
  return 2.6;
}

/**
 * Finds the closest REAL active floor egg (idx < activeLimit) strictly within maxRadius of (x, z).
 * Returns null if the area under the vacuum nozzle is empty (zero ghost/teleported eggs!).
 */
function findClosestActiveEggNear(
  world: FarmFuryWorldState,
  x: number,
  z: number,
  maxRadius: number,
): { idx: number; x: number; y: number; z: number; colorHex: number; distSq: number } | null {
  const activeLimit = Math.min(world.groundEggSlots.length, Math.round(world.eggCount));
  if (activeLimit <= world.minEggs || activeLimit <= 0) {
    return null;
  }

  const slots = world.groundEggSlots;
  const grid = getOrBuildEggSpatialGrid(slots);
  const { cx: centerCx, cz: centerCz } = eggCoordsToCell(x, z);
  const cellSpan = Math.ceil(maxRadius / EGG_GRID_CELL_SIZE);
  const minCx = Math.max(0, centerCx - cellSpan);
  const maxCx = Math.min(EGG_GRID_COLS - 1, centerCx + cellSpan);
  const minCz = Math.max(0, centerCz - cellSpan);
  const maxCz = Math.min(EGG_GRID_ROWS - 1, centerCz + cellSpan);
  const maxDistSq = maxRadius * maxRadius;

  let bestIdx = -1;
  let bestDistSq = Number.POSITIVE_INFINITY;

  for (let gz = minCz; gz <= maxCz; gz += 1) {
    const rowBase = gz * EGG_GRID_COLS;
    for (let gx = minCx; gx <= maxCx; gx += 1) {
      const bucket = grid.buckets[rowBase + gx];
      for (let b = 0; b < bucket.length; b += 1) {
        const idx = bucket[b];
        if (idx >= activeLimit) continue;
        const slot = slots[idx];
        const dx = slot.x - x;
        const dz = slot.z - z;
        const dSq = dx * dx + dz * dz;
        if (dSq <= maxDistSq && dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = idx;
        }
      }
    }
  }

  if (bestIdx < 0) {
    return null;
  }

  const pickedSlot = slots[bestIdx];
  return {
    idx: bestIdx,
    x: pickedSlot.x,
    y: pickedSlot.y,
    z: pickedSlot.z,
    colorHex: getNaturalEggColorHex(pickedSlot.tint),
    distSq: bestDistSq,
  };
}

/**
 * Scans the spatial grid to locate a real egg-rich area on the barn floor.
 * Never returns an empty area — skips every empty cell and prefers dense egg patches
 * near (fromX, fromZ) while softly spreading multiple simultaneous vacuums apart.
 */
export function findBestEggAreaForVacuum(
  world: FarmFuryWorldState,
  fromX: number,
  fromZ: number,
  avoidPoints?: ReadonlyArray<{ x: number; z: number }>,
): { x: number; z: number; eggCount: number } | null {
  const activeLimit = Math.min(world.groundEggSlots.length, Math.round(world.eggCount));
  if (activeLimit <= world.minEggs || activeLimit <= 0) {
    return null;
  }

  const slots = world.groundEggSlots;
  const grid = getOrBuildEggSpatialGrid(slots);
  const totalCells = grid.buckets.length;

  let bestScore = Number.NEGATIVE_INFINITY;
  let bestX = 0;
  let bestZ = 0;
  let bestCount = 0;

  for (let cellId = 0; cellId < totalCells; cellId += 1) {
    const bucket = grid.buckets[cellId];
    if (bucket.length === 0) continue;

    let count = 0;
    let sumX = 0;
    let sumZ = 0;
    for (let b = 0; b < bucket.length; b += 1) {
      const idx = bucket[b];
      if (idx >= activeLimit) continue;
      const slot = slots[idx];
      count += 1;
      sumX += slot.x;
      sumZ += slot.z;
    }

    if (count === 0) continue;

    const cx = sumX / count;
    const cz = sumZ / count;
    const dist = Math.hypot(cx - fromX, cz - fromZ);

    let crowdPenalty = 0;
    if (avoidPoints && avoidPoints.length > 0) {
      for (let a = 0; a < avoidPoints.length; a += 1) {
        const ad = Math.hypot(cx - avoidPoints[a].x, cz - avoidPoints[a].z);
        if (ad < 3.4) {
          crowdPenalty += (3.4 - ad) * 3.2;
        }
      }
    }

    // Strongly favor dense nearby egg pockets so vacuums clean area-by-area without crossing empty floor
    const score = Math.min(count, 28) * 1.25 - dist * 1.05 - crowdPenalty;
    if (score > bestScore) {
      bestScore = score;
      bestX = cx;
      bestZ = cz;
      bestCount = count;
    }
  }

  if (bestCount <= 0) {
    return null;
  }

  const resolved = resolveBarnPlayerCollision(
    Math.max(EGG_FLOOR_MIN_X + 0.6, Math.min(EGG_FLOOR_MAX_X - 0.6, bestX)),
    Math.max(EGG_FLOOR_MIN_Z + 0.6, Math.min(EGG_FLOOR_MAX_Z - 0.6, bestZ)),
    world.obstacles,
    0.72,
  );
  return { x: resolved.x, z: resolved.z, eggCount: bestCount };
}

/**
 * Physically lifts & swap-removes ONE real ground egg at `bestIdx` from
 * world.groundEggSlots[0 .. eggCount-1], identical to the main player's progressive vacuum!
 */
function suckRealGroundEggAtIndex(
  world: FarmFuryWorldState,
  bestIdx: number,
): { x: number; y: number; z: number; colorHex: number } | null {
  const activeLimit = Math.min(world.groundEggSlots.length, Math.round(world.eggCount));
  if (activeLimit <= world.minEggs || activeLimit <= 0 || bestIdx < 0 || bestIdx >= activeLimit) {
    return null;
  }

  const slots = world.groundEggSlots;
  const grid = getOrBuildEggSpatialGrid(slots);
  const pickedSlot = slots[bestIdx];
  const result = {
    x: pickedSlot.x,
    y: pickedSlot.y,
    z: pickedSlot.z,
    colorHex: getNaturalEggColorHex(pickedSlot.tint),
  };

  const activeTailIdx = activeLimit - 1;
  if (bestIdx !== activeTailIdx) {
    const tmp = slots[bestIdx];
    slots[bestIdx] = slots[activeTailIdx];
    slots[activeTailIdx] = tmp;
    swapEggGridIndices(grid, bestIdx, activeTailIdx);
    world.dirtyEggIndices.push(bestIdx, activeTailIdx);
  }

  world.eggCount = Math.max(world.minEggs, world.eggCount - 1);
  world.totalHeroEggs += 1;
  return result;
}

function suckRealGroundEggNear(
  world: FarmFuryWorldState,
  x: number,
  z: number,
  primaryRadius: number,
): { x: number; y: number; z: number; colorHex: number } | null {
  const found = findClosestActiveEggNear(world, x, z, primaryRadius);
  if (!found) {
    return null;
  }
  return suckRealGroundEggAtIndex(world, found.idx);
}

function computeCeilingVacuumY(elapsed: number, duration: number, slotIndex: number): number {
  if (elapsed < CEILING_VACUUM_DESCENT_SEC) {
    const t = Math.max(0, Math.min(1, elapsed / CEILING_VACUUM_DESCENT_SEC));
    const easeOut = 1 - Math.pow(1 - t, 3);
    return CEILING_VACUUM_START_Y + (CEILING_VACUUM_HOVER_Y - CEILING_VACUUM_START_Y) * easeOut;
  }
  const remaining = duration - elapsed;
  if (remaining < CEILING_VACUUM_RETRACT_SEC) {
    const t = Math.max(0, Math.min(1, 1 - remaining / CEILING_VACUUM_RETRACT_SEC));
    const easeIn = t * t * t;
    const retractTopY = CEILING_VACUUM_START_Y + 0.6;
    return CEILING_VACUUM_HOVER_Y + (retractTopY - CEILING_VACUUM_HOVER_Y) * easeIn;
  }
  return CEILING_VACUUM_HOVER_Y + Math.sin(elapsed * 3.4 + slotIndex * 1.1) * 0.11;
}

/**
 * Spawns or refreshes an active 3D Ceiling Vacuum actor ("Aspirador do Teto") that descends
 * from the barn roof rafters and progressively vacuums real eggs off the floor for each Hero gift!
 */
function spawnOrUpdateHeroFarmer(
  world: FarmFuryWorldState,
  tier: FarmGiftTier,
  donor: FarmDonorIdentity,
  comboMultiplier: number,
  eggsToSuck: number,
): ActiveHeroFarmer3D {
  const tool = getHeroToolForTier(tier);
  const viewerKey =
    (donor.viewerId ?? '').trim().toLowerCase() ||
    (donor.username ?? '').trim().toLowerCase() ||
    'heroi';

  const forwardX = -Math.sin(world.player.yaw);
  const forwardZ = -Math.cos(world.player.yaw);
  const rightX = Math.cos(world.player.yaw);
  const rightZ = -Math.sin(world.player.yaw);

  const hoverWindowSec = getCeilingVacuumHoverWindowSec(tier);
  const totalDuration = CEILING_VACUUM_DESCENT_SEC + hoverWindowSec + CEILING_VACUUM_RETRACT_SEC;
  const queuedEggs = Math.max(0, Math.round(eggsToSuck));

  const existing = world.activeFarmers.find(
    (f) => (f.donor.viewerId.trim().toLowerCase() || f.donor.username.trim().toLowerCase()) === viewerKey,
  );
  if (existing) {
    existing.tier = Math.max(existing.tier, tier) as FarmGiftTier;
    existing.tool = getHeroToolForTier(existing.tier);
    existing.donor = donor;
    // Keep already-descended vacuum hovering instead of snapping back to the roof
    existing.elapsed =
      existing.y <= CEILING_VACUUM_HOVER_Y + 0.6 ? CEILING_VACUUM_DESCENT_SEC : 0;
    existing.duration = Math.max(
      totalDuration,
      existing.elapsed + hoverWindowSec + CEILING_VACUUM_RETRACT_SEC,
    );
    existing.pendingEggsToSuck += queuedEggs;
    const remainingHoverSec = Math.max(
      1.2,
      existing.duration - CEILING_VACUUM_RETRACT_SEC - existing.elapsed,
    );
    existing.suctionRatePerSec = Math.max(2, existing.pendingEggsToSuck / remainingHoverSec);
    existing.speed = (4.4 + existing.tier * 0.65) * (1 + (comboMultiplier - 1) * 0.2);
    existing.flashTimer = 0.24;

    // Immediately redirect to a real egg-rich area if the current spot is empty
    const primaryRadius = getCeilingVacuumPrimaryRadius(existing.tier);
    if (!findClosestActiveEggNear(world, existing.x, existing.z, primaryRadius)) {
      const otherPoints = world.activeFarmers
        .filter((f) => f.id !== existing.id)
        .map((f) => ({ x: f.targetX, z: f.targetZ }));
      const eggArea = findBestEggAreaForVacuum(world, existing.x, existing.z, otherPoints);
      if (eggArea) {
        existing.targetX = eggArea.x;
        existing.targetZ = eggArea.z;
      }
    }
    return existing;
  }

  let carriedOverEggs = 0;
  if (world.activeFarmers.length >= MAX_ACTIVE_HERO_FARMERS) {
    const evicted = world.activeFarmers.shift();
    if (evicted && evicted.pendingEggsToSuck > 0) {
      carriedOverEggs = evicted.pendingEggsToSuck;
    }
  }

  const usedSlots = new Set(world.activeFarmers.map((f) => f.slotIndex));
  let slotIndex = 0;
  while (usedSlots.has(slotIndex) && slotIndex < MAX_ACTIVE_HERO_FARMERS) {
    slotIndex += 1;
  }
  slotIndex = slotIndex % MAX_ACTIVE_HERO_FARMERS;

  const palette = FARMER_PALETTES[(world.nextEntityId + slotIndex) % FARMER_PALETTES.length];
  const laneOffsets = [-0.95, 0.95, 0.0, -1.9, 1.9, -0.5, 0.5, -2.5];
  const depthOffsets = [3.6, 4.4, 5.2, 4.0, 5.8, 4.8, 3.3, 6.2];
  const laneSpread = laneOffsets[slotIndex % laneOffsets.length];
  const distAhead = depthOffsets[slotIndex % depthOffsets.length];

  const preferredAnchorX = Math.max(
    EGG_FLOOR_MIN_X + 1.2,
    Math.min(EGG_FLOOR_MAX_X - 1.2, world.player.x + forwardX * distAhead + rightX * laneSpread),
  );
  const preferredAnchorZ = Math.max(
    EGG_FLOOR_MIN_Z + 1.2,
    Math.min(EGG_FLOOR_MAX_Z - 1.2, world.player.z + forwardZ * distAhead + rightZ * laneSpread),
  );

  // Locate a REAL egg-rich area in the barn so the ceiling vacuum NEVER descends over empty planks!
  const otherPoints = world.activeFarmers.map((f) => ({ x: f.targetX, z: f.targetZ }));
  const eggCluster = findBestEggAreaForVacuum(world, preferredAnchorX, preferredAnchorZ, otherPoints);

  const clampedSpawn = eggCluster
    ? { x: eggCluster.x, z: eggCluster.z }
    : resolveBarnPlayerCollision(preferredAnchorX, preferredAnchorZ, world.obstacles, 0.85);

  const targetX = clampedSpawn.x;
  const targetZ = clampedSpawn.z;

  const totalPending = queuedEggs + carriedOverEggs;
  const farmer: ActiveHeroFarmer3D = {
    id: world.nextEntityId++,
    slotIndex,
    shirtHex: palette.shirtHex,
    hatHex: palette.hatHex,
    tool,
    tier,
    x: clampedSpawn.x,
    y: CEILING_VACUUM_START_Y,
    z: clampedSpawn.z,
    yaw: Math.atan2(targetX - clampedSpawn.x, targetZ - clampedSpawn.z),
    targetX,
    targetZ,
    speed: (4.4 + tier * 0.65) * (1 + (comboMultiplier - 1) * 0.2),
    stridePhase: slotIndex * 1.4,
    actionPhase: slotIndex * 0.9,
    elapsed: 0,
    duration: totalDuration,
    vacuumPulseTimer: 0.08,
    pendingEggsToSuck: totalPending,
    suctionCarry: 0,
    suctionRatePerSec: Math.max(2, totalPending / Math.max(1.2, hoverWindowSec)),
    flashTimer: 0.25,
    donor,
  };

  world.activeFarmers.push(farmer);
  return farmer;
}

export function applyFarmGift(
  world: FarmFuryWorldState,
  input: FarmGiftInput,
  nowMs: number = Date.now(),
): FarmGiftApplyResult {
  const safeTier = (Math.min(
    6,
    Math.max(1, Number.isFinite(input.tier) ? Math.round(input.tier) : 1),
  )) as FarmGiftTier;

  if (world.phase === 'paused' || world.phase === 'victory') {
    return {
      team: input.team,
      tier: safeTier,
      baseEggs: 0,
      comboStreak: 0,
      comboMultiplier: 1,
      appliedEggs: 0,
      nextEggCount: world.eggCount,
      dispatchedChickenCount: 0,
      activeFarmerCount: world.activeFarmers.length,
      isComboBoosted: false,
      isMajorDonation: false,
      newTopOne: null,
      winnerTriggered: null,
    };
  }

  if (world.phase === 'title') {
    world.phase = 'playing';
  }

  const tierDef = getGiftTierDef(input.team, safeTier);
  const rawRepeat = input.repeatCount ?? 1;
  const repeatCount = Number.isFinite(rawRepeat)
    ? Math.max(1, Math.min(50, Math.round(rawRepeat)))
    : 1;
  const cleanUsername =
    String(input.username ?? input.displayName ?? input.viewerId ?? '')
      .trim()
      .replace(/^@+/, '') || 'espectador';
  const cleanDisplayName = String(input.displayName ?? '').trim() || cleanUsername;
  const cleanViewerId = String(input.viewerId ?? '').trim() || cleanUsername.toLowerCase();
  const giftLabel = String(input.giftName ?? '').trim() || tierDef.name;

  // 5-second sequential combo window -> x1, x1.5, x2, x3
  const combo = input.team === 'villain' ? world.villainCombo : world.heroCombo;
  if (combo.streak > 0 && nowMs <= combo.expiresAtMs) {
    combo.streak += 1;
  } else {
    combo.streak = 1;
  }
  combo.multiplier = computeComboMultiplier(combo.streak);
  combo.lastGiftAtMs = nowMs;
  combo.expiresAtMs = nowMs + COMBO_WINDOW_MS;
  combo.lastDonorName = `@${cleanUsername}`;

  // Track highest combo for the MAIOR COMBO broadcast card (fallback when liveMaxLoveCombo is null)
  const effectiveComboCount = Math.max(repeatCount, combo.streak);
  if (
    !world.maxSessionCombo ||
    effectiveComboCount > world.maxSessionCombo.comboCount
  ) {
    world.maxSessionCombo = {
      viewerId: cleanViewerId,
      username: cleanUsername,
      displayName: cleanDisplayName,
      avatarUrl: input.avatarUrl ?? null,
      giftName: giftLabel,
      comboCount: effectiveComboCount,
    };
  }

  const unitEggImpact =
    typeof input.eggDeltaOverride === 'number' &&
    Number.isFinite(input.eggDeltaOverride) &&
    input.eggDeltaOverride > 0
      ? Math.min(world.maxEggs, Math.round(input.eggDeltaOverride))
      : tierDef.eggImpact;
  const baseEggs = Math.min(world.maxEggs, unitEggImpact * repeatCount);
  const appliedEggs = Math.max(1, Math.min(world.maxEggs, Math.round(baseEggs * combo.multiplier)));
  const isComboBoosted = combo.multiplier >= 1.5;
  const isMajorDonation = safeTier >= 3 || combo.multiplier >= 1.5;

  if (input.team === 'villain') {
    world.eggCount = Math.min(world.maxEggs, world.eggCount + appliedEggs);
    world.totalVillainEggs += appliedEggs;
    world.villainInteractionPoints += baseEggs;
    if (world.phase === 'hero_countdown') {
      cancelHeroDefenseCountdown(world, `@${cleanUsername} invadiu com +${appliedEggs.toLocaleString('pt-BR')} ovos!`);
    }
  } else {
    // Hero gifts do NOT subtract eggs instantaneously — the 3D Ceiling Vacuum descends
    // from the roof and sucks all `appliedEggs` progressively off the barn floor!
    world.heroInteractionPoints += baseEggs;
  }

  const highlightDurationMs = 5800 + safeTier * 1200;
  const donorIdentity: FarmDonorIdentity = {
    viewerId: cleanViewerId,
    username: cleanUsername,
    displayName: cleanDisplayName,
    avatarUrl: input.avatarUrl ?? null,
    giftName: giftLabel,
    tier: safeTier,
    eggsDelta: appliedEggs,
    comboMultiplier: combo.multiplier,
    highlightUntilMs: nowMs + highlightDurationMs,
    accentColor: tierDef.badgeColor,
  };

  let dispatchedChickenCount = 0;

  if (input.team === 'villain') {
    world.activeVillainDonor = donorIdentity;
    const dispatched = dispatchCoopChickensToLay(world, safeTier, donorIdentity, combo.multiplier);
    dispatchedChickenCount = dispatched.length;

    // Initial egg burst + scenario lighting & shockwave reaction (rest of eggs drop continuously mid-flight!)
    const initialBurstEggs = Math.min(16, 3 + safeTier * 2 + (combo.multiplier >= 1.5 ? 4 : 0));
    for (let i = 0; i < initialBurstEggs; i += 1) {
      const origin = dispatched[i % Math.max(1, dispatched.length)];
      const naturalTint = NATURAL_EGG_TINT_LIST[i % NATURAL_EGG_TINT_LIST.length];
      world.fallingEggs.push({
        id: world.nextEntityId++,
        x: Math.max(
          EGG_FLOOR_MIN_X,
          Math.min(EGG_FLOOR_MAX_X, origin.exitX + (Math.random() - 0.5) * 3.2),
        ),
        y: origin.swoopCenterY + 0.15 + Math.random() * 0.75,
        z: Math.max(
          EGG_FLOOR_MIN_Z,
          Math.min(EGG_FLOOR_MAX_Z, origin.exitZ + (Math.random() - 0.5) * 3.0),
        ),
        vx: (Math.random() - 0.5) * 1.8,
        vy: -1.1 - Math.random() * 1.6,
        vz: (Math.random() - 0.5) * 1.6,
        rotX: Math.random() * Math.PI,
        rotZ: Math.random() * Math.PI,
        vRot: (Math.random() - 0.5) * 7,
        colorHex: getNaturalEggColorHex(naturalTint),
        scale: safeTier >= 4 ? 1.15 : 0.94 + Math.random() * 0.2,
      });
    }
    if (world.fallingEggs.length > 72) {
      world.fallingEggs.splice(0, world.fallingEggs.length - 72);
    }

    const leadForFx = dispatched[0];
    world.barnPulseHex = safeTier >= 5 ? 0xffc83d : 0xff3b5c;
    world.barnPulseIntensity = Math.min(1, Math.max(world.barnPulseIntensity, 0.35 + safeTier * 0.14));
    world.lanternSwingImpulse = Math.min(1, Math.max(world.lanternSwingImpulse, 0.2 + safeTier * 0.18));
    if (leadForFx && (safeTier >= 2 || isComboBoosted)) {
      spawnBarnShockwave(
        world,
        leadForFx.swoopCenterX,
        leadForFx.swoopCenterZ,
        4.2 + safeTier * 1.9,
        safeTier >= 5 ? 0xffc83d : 0xff3b5c,
        0.65 + safeTier * 0.08,
      );
    }

    world.floatingCallouts = world.floatingCallouts.filter((c) => c.team !== 'villain');
    const lead = dispatched[0];
    if (lead) {
      world.floatingCallouts.push({
        id: world.nextEntityId++,
        team: 'villain',
        worldX: lead.swoopCenterX,
        worldY: 1.65,
        worldZ: lead.swoopCenterZ,
        vy: 0.28,
        text: `+${appliedEggs.toLocaleString('pt-BR')} OVOS`,
        subtext:
          combo.multiplier > 1
            ? `${tierDef.actionTitle} · COMBO x${combo.multiplier}`
            : tierDef.actionTitle,
        color: '#FF8FA3',
        life: 1.55,
        maxLife: 1.55,
      });
    }
  } else {
    const farmer = spawnOrUpdateHeroFarmer(
      world,
      safeTier,
      donorIdentity,
      combo.multiplier,
      appliedEggs,
    );
    world.hero.donor = donorIdentity;
    world.hero.mode =
      safeTier >= 4
        ? 'super_clean'
        : safeTier === 3
          ? 'vacuum'
          : safeTier === 2
            ? 'sweep'
            : 'collect';
    world.hero.tool = getHeroToolForTier(safeTier);
    world.hero.modeTimer = 2.0 + safeTier * 0.6;
    world.hero.suctionActive = safeTier >= 3;
    world.hero.recoil = Math.min(1, 0.35 + safeTier * 0.14);
    world.hero.flashTimer = 0.16;

    spawnParticleBurst3D(
      world,
      farmer.x,
      Math.min(2.6, Math.max(1.4, farmer.y)),
      farmer.z,
      10 + safeTier * 4,
      [0x2de08a, 0x38b6ff, 0xffc83d, 0xffffff],
      'spark',
      0.95 + safeTier * 0.16,
    );

    world.barnPulseHex = safeTier >= 5 ? 0xfde047 : 0x2de08a;
    world.barnPulseIntensity = Math.min(1, Math.max(world.barnPulseIntensity, 0.35 + safeTier * 0.14));
    world.lanternSwingImpulse = Math.min(1, Math.max(world.lanternSwingImpulse, 0.18 + safeTier * 0.16));
    if (safeTier >= 2 || isComboBoosted) {
      spawnBarnShockwave(
        world,
        farmer.x,
        farmer.z,
        4.5 + safeTier * 1.9,
        safeTier >= 5 ? 0xfde047 : 0x2de08a,
        0.65 + safeTier * 0.08,
      );
    }

    world.floatingCallouts = world.floatingCallouts.filter((c) => c.team !== 'hero');
    world.floatingCallouts.push({
      id: world.nextEntityId++,
      team: 'hero',
      worldX: farmer.x,
      worldY: 1.55,
      worldZ: farmer.z,
      vy: 0.28,
      text: `-${appliedEggs.toLocaleString('pt-BR')} OVOS`,
      subtext:
        combo.multiplier > 1
          ? `${tierDef.actionTitle} · COMBO x${combo.multiplier}`
          : tierDef.actionTitle,
      color: '#7CF3B8',
      life: 1.55,
      maxLife: 1.55,
    });
  }

  if (isComboBoosted) {
    const forwardX = -Math.sin(world.player.yaw);
    const forwardZ = -Math.cos(world.player.yaw);
    const burstCount = combo.multiplier >= 3 ? 28 : combo.multiplier >= 2 ? 18 : 12;
    const comboColors =
      input.team === 'villain'
        ? [0xff3b5c, 0xf59e0b, 0xffc83d, 0xff8fa3]
        : [0x2de08a, 0x38b6ff, 0xffc83d, 0x7cf3b8];
    spawnParticleBurst3D(
      world,
      world.player.x + forwardX * 4.5,
      2.2,
      world.player.z + forwardZ * 4.5,
      burstCount,
      comboColors,
      'combo',
      1.15 + (combo.multiplier - 1) * 0.35,
    );
  }

  if (world.floatingCallouts.length > 16) {
    world.floatingCallouts.splice(0, world.floatingCallouts.length - 16);
  }

  const baseTrauma =
    safeTier >= 6 ? 1.0 : safeTier === 5 ? 0.82 : safeTier === 4 ? 0.62 : safeTier === 3 ? 0.42 : safeTier === 2 ? 0.24 : 0.14;
  const comboBonus = combo.multiplier >= 3 ? 0.42 : combo.multiplier >= 2 ? 0.28 : combo.multiplier >= 1.5 ? 0.18 : 0;
  world.cameraShakeTrauma = Math.min(1, world.cameraShakeTrauma + baseTrauma + comboBonus);
  if (safeTier >= 3 || combo.multiplier >= 1.5) {
    world.cameraFovKick = Math.min(
      8.5,
      world.cameraFovKick + (safeTier >= 4 ? 5.2 : combo.multiplier >= 2 ? 4.0 : 2.5),
    );
    world.screenFlashAlpha = safeTier >= 4 || combo.multiplier >= 3 ? 0.26 : 0.15;
    world.screenFlashColor = input.team === 'villain' ? '#FF3B5C' : '#2DE08A';
    world.hitstopTimer = safeTier >= 4 ? 0.04 : 0.024;
  }

  // Update internal team rankings & detect Top 1 Takeover
  let newTopOne: TopOneTakeoverAlert | null = null;
  if (input.team === 'villain') {
    const res = upsertTeamRanking(world.topVillains, {
      viewerId: input.viewerId,
      username: cleanUsername,
      displayName: cleanDisplayName,
      avatarUrl: input.avatarUrl ?? null,
      eggsDelta: appliedEggs,
      giftName: giftLabel,
      nowMs,
    });
    world.topVillains = res.updated;
    if (res.newTopOne) {
      newTopOne = {
        id: world.nextEntityId++,
        team: 'villain',
        username: res.newTopOne.username,
        displayName: res.newTopOne.displayName,
        avatarUrl: res.newTopOne.avatarUrl,
        totalEggs: res.newTopOne.totalEggs,
        expiresAtMs: nowMs + 4200,
      };
      world.topOneAlert = newTopOne;
    }
  } else {
    const res = upsertTeamRanking(world.topHeroes, {
      viewerId: input.viewerId,
      username: cleanUsername,
      displayName: cleanDisplayName,
      avatarUrl: input.avatarUrl ?? null,
      eggsDelta: appliedEggs,
      giftName: giftLabel,
      nowMs,
    });
    world.topHeroes = res.updated;
    if (res.newTopOne) {
      newTopOne = {
        id: world.nextEntityId++,
        team: 'hero',
        username: res.newTopOne.username,
        displayName: res.newTopOne.displayName,
        avatarUrl: res.newTopOne.avatarUrl,
        totalEggs: res.newTopOne.totalEggs,
        expiresAtMs: nowMs + 4200,
      };
      world.topOneAlert = newTopOne;
    }
  }

  world.recentFeed.unshift({
    id: world.nextEntityId++,
    team: input.team,
    tier: safeTier,
    username: cleanUsername,
    avatarUrl: input.avatarUrl ?? null,
    giftName: giftLabel,
    eggsDelta: appliedEggs,
    comboMultiplier: combo.multiplier,
    timestamp: nowMs,
  });
  if (world.recentFeed.length > 8) {
    world.recentFeed.length = 8;
  }

  let winnerTriggered: FarmWinner | null = null;
  if (world.phase === 'playing' && input.team === 'villain') {
    winnerTriggered = resolveRoundWinner(world);
  }

  return {
    team: input.team,
    tier: safeTier,
    baseEggs,
    comboStreak: combo.streak,
    comboMultiplier: combo.multiplier,
    appliedEggs,
    nextEggCount: world.eggCount,
    dispatchedChickenCount,
    activeFarmerCount: world.activeFarmers.length,
    isComboBoosted,
    isMajorDonation,
    newTopOne,
    winnerTriggered,
  };
}

/**
 * Pure continuous world step — NEVER times out or resets by inactivity.
 * Steps wall-clock 5s speed/slow timers, 10->0 victory countdown, coop chickens,
 * simultaneous 3D Hero farmers, falling/collected eggs, and pooled particles.
 */
export function stepFarmFuryWorld(
  world: FarmFuryWorldState,
  rawDt: number,
  nowMs: number = Date.now(),
): void {
  const dt = Math.max(0, Math.min(rawDt, 0.05));
  const simDt = Math.max(0, Math.min(rawDt, 0.25));
  const clockDt = Math.max(0, Math.min(rawDt, 2.0));
  if (world.phase === 'paused') {
    return;
  }

  world.cameraShakeTrauma = Math.max(0, world.cameraShakeTrauma - dt * 1.65);
  world.cameraFovKick = Math.max(0, world.cameraFovKick - dt * 11);
  world.screenFlashAlpha = Math.max(0, world.screenFlashAlpha - dt * 1.15);
  world.barnPulseIntensity = Math.max(0, world.barnPulseIntensity - dt * 0.85);
  world.lanternSwingImpulse = Math.max(0, world.lanternSwingImpulse - dt * 0.62);

  // Step expanding 3D barn floor shockwaves
  for (let i = world.shockwaves.length - 1; i >= 0; i -= 1) {
    const sw = world.shockwaves[i];
    sw.life -= dt;
    if (sw.life <= 0) {
      world.shockwaves.splice(i, 1);
      continue;
    }
    const progress = 1 - sw.life / Math.max(0.01, sw.maxLife);
    const easeOut = 1 - Math.pow(1 - progress, 2.2);
    sw.radius = 0.45 + (sw.maxRadius - 0.45) * easeOut;
  }

  // Wall-clock 5s timers for 100-Likes slow (-50%) and 3-Shares speed boost (+50%)
  if (world.slowEffectTimerSec > 0) {
    world.slowEffectTimerSec = Math.max(0, world.slowEffectTimerSec - clockDt);
  }
  if (world.speedBoostTimerSec > 0) {
    world.speedBoostTimerSec = Math.max(0, world.speedBoostTimerSec - clockDt);
  }

  // Hero 10 -> 0 Defense Countdown after all eggs reach 0:
  // Only counts Hero Victory if countdown hits 0 with ZERO eggs and NO Villain interrupting!
  if (world.phase === 'hero_countdown') {
    if (world.eggCount > world.minEggs) {
      world.phase = 'playing';
      world.heroVictoryCountdownSec = 0;
    } else {
      world.heroVictoryCountdownSec = Math.max(0, world.heroVictoryCountdownSec - clockDt);
      if (world.heroVictoryCountdownSec <= 0) {
        world.phase = 'victory';
        world.winner = 'hero';
        world.winReason = 'Os Heróis coletaram todos os ovos e resistiram aos 10s sem Vilões!';
        world.heroRoundWins += 1;
        world.victoryCount += 1;
        world.victoryCountdownSec = VICTORY_COUNTDOWN_SECONDS;
        world.hitstopTimer = 0;
      }
    }
  } else if (world.phase === 'victory') {
    world.hitstopTimer = 0;
    world.victoryCountdownSec = Math.max(0, world.victoryCountdownSec - clockDt);
    world.victoryConfettiTimer = Math.max(0, world.victoryConfettiTimer - dt);
    if (world.victoryConfettiTimer <= 0) {
      world.victoryConfettiTimer = 0.42;
      const isVillainWin = world.winner === 'villain';
      const celebrationColors = isVillainWin
        ? [0xff3b5c, 0xffc83d, 0xfb923c, 0xffffff]
        : [0x2de08a, 0xfde047, 0x38bdf8, 0xffffff];
      const fxX = (Math.random() - 0.5) * 10.5;
      const fxZ = world.player.z - 6.5 - Math.random() * 8.0;
      spawnParticleBurst3D(world, fxX, 2.6, fxZ, 12, celebrationColors, 'combo', 1.15);
      world.barnPulseHex = isVillainWin ? 0xff3b5c : 0x2de08a;
      world.barnPulseIntensity = Math.max(world.barnPulseIntensity, 0.52);
    }
    if (world.victoryCountdownSec <= 0) {
      resetFarmFuryWorld(world, { keepScoreboard: true, nextPhase: 'playing' });
      return;
    }
  }

  if (world.villainCombo.streak > 0 && nowMs > world.villainCombo.expiresAtMs) {
    world.villainCombo.streak = 0;
    world.villainCombo.multiplier = 1;
  }
  if (world.heroCombo.streak > 0 && nowMs > world.heroCombo.expiresAtMs) {
    world.heroCombo.streak = 0;
    world.heroCombo.multiplier = 1;
  }

  if (world.topOneAlert && nowMs > world.topOneAlert.expiresAtMs) {
    world.topOneAlert = null;
  }
  if (world.activeVillainDonor && nowMs > world.activeVillainDonor.highlightUntilMs) {
    world.activeVillainDonor = null;
  }
  if (world.hero.donor && nowMs > world.hero.donor.highlightUntilMs) {
    world.hero.donor = null;
  }

  if (world.hitstopTimer > 0) {
    world.hitstopTimer = Math.max(0, world.hitstopTimer - dt);
    return;
  }

  world.worldTime += dt;

  // 1. Step all 12 resident Coop Shelter Chickens
  const villainSpeedBoost = 1 + (world.villainCombo.multiplier - 1) * 0.35;
  for (let i = 0; i < world.coopChickens.length; i += 1) {
    const c = world.coopChickens[i];
    c.flashTimer = Math.max(0, c.flashTimer - dt);
    c.idlePhase += dt * 2.2;

    if (c.behavior === 'sheltered') {
      // Lively ambient coop animation (pecking, gentle shifting & breathing inside the straw nest)
      const shiftX = Math.sin(c.idlePhase * 0.55) * 0.09;
      const shiftZ = Math.cos(c.idlePhase * 0.42) * 0.14;
      const peckHop = Math.max(0, Math.sin(c.idlePhase * 1.9)) * 0.045;
      c.x += (c.homeX + shiftX - c.x) * Math.min(1, dt * 8);
      c.y += (c.homeY + peckHop - c.y) * Math.min(1, dt * 8);
      c.z += (c.homeZ + shiftZ - c.z) * Math.min(1, dt * 8);
      c.yaw = c.homeYaw + Math.sin(c.idlePhase * 0.9) * 0.42;
      c.pitch = Math.sin(c.idlePhase * 1.85) * 0.16;
      c.bank *= 0.88;
      c.scale += (1.0 - c.scale) * Math.min(1, dt * 6);
      c.wingPhase += dt * 2.4;
      continue;
    }

    c.elapsed += dt;
    const t = Math.min(1, c.elapsed / Math.max(0.8, c.duration));
    let nextX = c.x;
    let nextY = c.y;
    let nextZ = c.z;

    if (t < 0.2) {
      c.behavior = 'exiting_coop';
      const u = t / 0.2;
      const ease = u * u * (3 - 2 * u);
      const startOrbitX = c.swoopCenterX + c.swoopRadiusX * c.arcDir;
      const startOrbitZ = c.swoopCenterZ;
      nextX = c.homeX + (startOrbitX - c.homeX) * ease;
      nextY = c.homeY + (c.swoopCenterY - c.homeY) * ease + Math.sin(u * Math.PI) * 0.55;
      nextZ = c.homeZ + (startOrbitZ - c.homeZ) * ease;
      c.scale += (c.targetScale - c.scale) * Math.min(1, dt * 8);
    } else if (t < 0.78) {
      c.behavior = 'laying';
      const u = (t - 0.2) / 0.58;
      const angle = u * Math.PI * 2 * c.arcDir;
      nextX = c.swoopCenterX + Math.cos(angle) * c.swoopRadiusX;
      nextZ = c.swoopCenterZ + Math.sin(angle * 2) * c.swoopRadiusZ * 0.72;
      nextY = c.swoopCenterY + Math.sin(u * Math.PI * 2) * 0.58;
      c.scale += (c.targetScale - c.scale) * Math.min(1, dt * 8);

      // Lay visible falling eggs directly beneath flying Villain chickens + drifting feathers!
      c.layDropTimer -= dt;
      if (c.layDropTimer <= 0 && world.fallingEggs.length < 72) {
        c.layDropTimer = Math.max(0.16, 0.42 - c.actionTier * 0.05);
        const tint =
          NATURAL_EGG_TINT_LIST[(world.nextEntityId + c.id) % NATURAL_EGG_TINT_LIST.length];
        world.fallingEggs.push({
          id: world.nextEntityId++,
          x: Math.max(EGG_FLOOR_MIN_X, Math.min(EGG_FLOOR_MAX_X, nextX)),
          y: Math.max(0.7, nextY - 0.16),
          z: Math.max(EGG_FLOOR_MIN_Z, Math.min(EGG_FLOOR_MAX_Z, nextZ)),
          vx: (Math.random() - 0.5) * 0.9,
          vy: -0.9 - Math.random() * 0.8,
          vz: (Math.random() - 0.5) * 0.9,
          rotX: Math.random() * Math.PI,
          rotZ: Math.random() * Math.PI,
          vRot: (Math.random() - 0.5) * 6,
          colorHex: getNaturalEggColorHex(tint),
          scale: c.actionTier >= 4 ? 1.12 : 0.96,
        });
        spawnPooledParticle3D(world, {
          x: nextX,
          y: nextY + 0.1,
          z: nextZ,
          vx: (Math.random() - 0.5) * 1.4,
          vy: 0.4 + Math.random() * 0.6,
          vz: (Math.random() - 0.5) * 1.4,
          gravity: 1.4,
          life: 0.65,
          maxLife: 0.65,
          size: 0.14,
          colorHex: c.plumageHex,
          kind: 'feather',
        });
      }
    } else {
      c.behavior = 'returning_coop';
      const u = (t - 0.78) / 0.22;
      const ease = u * u * (3 - 2 * u);
      const endOrbitX = c.swoopCenterX + c.swoopRadiusX * c.arcDir;
      const endOrbitZ = c.swoopCenterZ;
      nextX = endOrbitX + (c.homeX - endOrbitX) * ease;
      nextY = c.swoopCenterY + (c.homeY - c.swoopCenterY) * ease + Math.sin(u * Math.PI) * 0.45;
      nextZ = endOrbitZ + (c.homeZ - endOrbitZ) * ease;
      c.scale += (1.0 - c.scale) * Math.min(1, dt * 7);
    }

    nextX = Math.max(-14.6, Math.min(14.6, nextX));
    nextZ = Math.max(-18.6, Math.min(18.2, nextZ));
    nextY = Math.max(0.9, Math.min(6.4, nextY));

    const dx = nextX - c.x;
    const dz = nextZ - c.z;
    c.x = nextX;
    c.y = nextY;
    c.z = nextZ;

    if (Math.abs(dx) + Math.abs(dz) > 0.001) {
      c.yaw = Math.atan2(dx, dz);
    }
    c.bank = Math.max(-0.55, Math.min(0.55, -dx * 2.2));
    c.pitch = Math.cos(t * Math.PI) * 0.2;
    c.wingPhase += dt * (c.actionTier >= 3 ? 28 : 22) * villainSpeedBoost;

    if (t >= 1) {
      c.behavior = 'sheltered';
      c.x = c.homeX;
      c.y = c.homeY;
      c.z = c.homeZ;
      c.yaw = c.homeYaw;
      c.pitch = 0;
      c.bank = 0;
      c.scale = 1.0;
      c.donor = null;
    }
  }

  // 2. Step Multiple Simultaneous 3D Ceiling Vacuums descending from the barn roof,
  // dynamically locating real egg-rich areas, never sweeping empty floor, and sucking until quota is met!
  const heroSpeedBoost = 1 + (world.heroCombo.multiplier - 1) * 0.35;
  for (let i = world.activeFarmers.length - 1; i >= 0; i -= 1) {
    const f = world.activeFarmers[i];
    f.elapsed += simDt;
    f.flashTimer = Math.max(0, f.flashTimer - simDt);
    f.actionPhase += simDt * (f.tier >= 3 ? 18 : 12) * heroSpeedBoost;
    f.y = computeCeilingVacuumY(f.elapsed, f.duration, f.slotIndex);

    const primaryRadius = getCeilingVacuumPrimaryRadius(f.tier);
    const hasWork =
      (world.phase === 'playing' || world.phase === 'hero_countdown') &&
      f.pendingEggsToSuck > 0 &&
      world.eggCount > world.minEggs;

    if (!hasWork) {
      // Quota met or barn already cleared: immediately retract cleanly to ceiling instead of sweeping empty floor!
      f.pendingEggsToSuck = 0;
      f.suctionCarry = 0;
      if (f.elapsed >= CEILING_VACUUM_DESCENT_SEC && f.duration - f.elapsed > CEILING_VACUUM_RETRACT_SEC) {
        f.duration = f.elapsed + CEILING_VACUUM_RETRACT_SEC;
      }
    }

    const remainingTime = f.duration - f.elapsed;
    const isPastDescent = f.elapsed >= CEILING_VACUUM_DESCENT_SEC * 0.82;
    const maxLifetimeSec = getCeilingVacuumHoverWindowSec(f.tier) + CEILING_VACUUM_DESCENT_SEC + CEILING_VACUUM_RETRACT_SEC + 12.0;

    if (hasWork) {
      const otherTargets = world.activeFarmers
        .filter((other) => other.id !== f.id)
        .map((other) => ({ x: other.targetX, z: other.targetZ }));

      let localEgg = findClosestActiveEggNear(world, f.x, f.z, primaryRadius);

      if (localEgg) {
        // Actively over a real egg patch: gently sweep directly over the eggs in this area
        f.targetX = localEgg.x;
        f.targetZ = localEgg.z;
      } else {
        // Current position is empty! Check whether our destination still has real eggs; if not, pick the next egg cluster
        const targetHasEggs = Boolean(findClosestActiveEggNear(world, f.targetX, f.targetZ, primaryRadius));
        if (!targetHasEggs || Math.hypot(f.targetX - f.x, f.targetZ - f.z) < 0.75) {
          const nextArea = findBestEggAreaForVacuum(world, f.x, f.z, otherTargets);
          if (nextArea) {
            f.targetX = nextArea.x;
            f.targetZ = nextArea.z;
          }
        }
      }

      const dx = f.targetX - f.x;
      const dz = f.targetZ - f.z;
      const dist = Math.hypot(dx, dz);

      if (dist > 0.08) {
        // Zip swiftly over empty planks straight to the next egg patch; glide smoothly while actively sucking over eggs
        const transitSpeed = f.tier >= 5 ? 26.0 : f.tier >= 3 ? 22.0 : 19.0;
        const moveSpeed = !isPastDescent
          ? f.speed * 0.45
          : localEgg
            ? Math.max(f.speed, 6.2)
            : Math.max(f.speed * 2.4, transitSpeed);
        const stepDist = Math.min(dist, moveSpeed * simDt);
        const nx = Math.max(
          EGG_FLOOR_MIN_X + 0.45,
          Math.min(EGG_FLOOR_MAX_X - 0.45, f.x + (dx / dist) * stepDist),
        );
        const nz = Math.max(
          EGG_FLOOR_MIN_Z + 0.45,
          Math.min(EGG_FLOOR_MAX_Z - 0.45, f.z + (dz / dist) * stepDist),
        );
        f.x = nx;
        f.z = nz;
        f.stridePhase += stepDist * 3.8;
        const desiredYaw = Math.atan2(dx, dz);
        const diff = Math.atan2(Math.sin(desiredYaw - f.yaw), Math.cos(desiredYaw - f.yaw));
        f.yaw += diff * Math.min(1, simDt * 12);
      }

      // If transiting over a wooden coop roof (~3.45m high), lift smoothly above the coop roof (never clip or get stuck!)
      if (isInsideAnyObstacle(f.x, f.z, world.obstacles, 0.72)) {
        f.y = Math.max(f.y, 4.35);
      }

      // Re-check local eggs after moving into the egg patch so suction begins the instant we arrive
      if (!localEgg && isPastDescent) {
        localEgg = findClosestActiveEggNear(world, f.x, f.z, primaryRadius);
      }

      const hitSafetyTimeout = f.elapsed >= maxLifetimeSec - CEILING_VACUUM_RETRACT_SEC;
      if (hitSafetyTimeout && !localEgg && world.eggCount > world.minEggs) {
        const finalArea = findBestEggAreaForVacuum(world, f.x, f.z);
        if (finalArea) {
          f.x = finalArea.x;
          f.z = finalArea.z;
          f.targetX = finalArea.x;
          f.targetZ = finalArea.z;
          localEgg = findClosestActiveEggNear(world, f.x, f.z, primaryRadius * 1.5);
        }
      }

      // Keep vacuum hovering until its target egg quota is sucked (within generous safety cap)
      if (
        !hitSafetyTimeout &&
        f.pendingEggsToSuck > 0 &&
        world.eggCount > world.minEggs &&
        remainingTime <= CEILING_VACUUM_RETRACT_SEC + 0.15
      ) {
        f.duration = Math.min(maxLifetimeSec, f.elapsed + CEILING_VACUUM_RETRACT_SEC + 0.65);
      }

      const canSuckNow = isPastDescent && (Boolean(localEgg) || hitSafetyTimeout);
      if (!canSuckNow && isPastDescent) {
        // Prime suction nozzle during transit so the very first real egg is lifted instantly on arrival
        f.suctionCarry = Math.min(1.5, f.suctionCarry + Math.max(4, f.suctionRatePerSec) * simDt);
      }
      if (canSuckNow) {
        let eggsToLiftNow = 0;
        if (hitSafetyTimeout) {
          eggsToLiftNow = Math.min(f.pendingEggsToSuck, world.eggCount - world.minEggs);
          f.suctionCarry = 0;
        } else {
          const activeTimeLeft = Math.max(0.12, f.duration - CEILING_VACUUM_RETRACT_SEC - f.elapsed);
          const effectiveRate = Math.max(f.suctionRatePerSec, f.pendingEggsToSuck / activeTimeLeft);
          f.suctionCarry += effectiveRate * simDt;
          eggsToLiftNow = Math.min(
            Math.floor(f.suctionCarry),
            f.pendingEggsToSuck,
            world.eggCount - world.minEggs,
          );
          f.suctionCarry -= eggsToLiftNow;
        }

        if (eggsToLiftNow > 0) {
          const maxVisualSpawnsThisTick = f.tier >= 4 ? 4 : f.tier >= 2 ? 3 : 2;
          let visualSpawned = 0;
          const visualStride = Math.max(1, Math.floor(eggsToLiftNow / maxVisualSpawnsThisTick));

          for (let k = 0; k < eggsToLiftNow; k += 1) {
            let picked = suckRealGroundEggNear(world, f.x, f.z, primaryRadius);
            if (!picked && hitSafetyTimeout) {
              const fallbackArea = findBestEggAreaForVacuum(world, f.x, f.z);
              if (fallbackArea) {
                f.x = fallbackArea.x;
                f.z = fallbackArea.z;
                picked = suckRealGroundEggNear(world, f.x, f.z, primaryRadius * 1.8);
              }
            }
            if (!picked) {
              // This area is now completely clean! Immediately retarget the next egg-rich area and stop sucking until we arrive.
              const nextArea = findBestEggAreaForVacuum(world, f.x, f.z, otherTargets);
              if (nextArea) {
                f.targetX = nextArea.x;
                f.targetZ = nextArea.z;
              } else {
                f.pendingEggsToSuck = 0;
              }
              break;
            }
            f.pendingEggsToSuck = Math.max(0, f.pendingEggsToSuck - 1);

            const shouldSpawnVisual =
              visualSpawned < maxVisualSpawnsThisTick &&
              (k % visualStride === 0 || k === eggsToLiftNow - 1) &&
              world.vacuumedEggs.length < MAX_ACTIVE_VACUUMED_EGGS;
            if (shouldSpawnVisual) {
              visualSpawned += 1;
              world.vacuumedEggs.push({
                id: world.nextEntityId++,
                x: picked.x,
                y: picked.y,
                z: picked.z,
                startX: picked.x,
                startY: picked.y,
                startZ: picked.z,
                targetMode: 'farmer',
                targetFarmerId: f.id,
                progress: 0,
                duration: Math.max(0.28, 0.44 - f.tier * 0.028),
                colorHex: picked.colorHex,
              });
            }
          }

          f.vacuumPulseTimer -= simDt;
          if (f.vacuumPulseTimer <= 0) {
            f.vacuumPulseTimer = Math.max(0.08, 0.22 - f.tier * 0.025);
            spawnPooledParticle3D(world, {
              x: f.x + (Math.random() - 0.5) * 0.85,
              y: 0.22,
              z: f.z + (Math.random() - 0.5) * 0.85,
              vx: (Math.random() - 0.5) * 0.55,
              vy: 2.3 + Math.random() * 1.1,
              vz: (Math.random() - 0.5) * 0.55,
              gravity: 0.3,
              life: 0.42,
              maxLife: 0.42,
              size: 0.11,
              colorHex: f.tier >= 4 ? 0xfde047 : 0x2de08a,
              kind: 'spark',
            });
          }

          if (f.pendingEggsToSuck <= 0 && f.duration - f.elapsed > CEILING_VACUUM_RETRACT_SEC) {
            f.duration = f.elapsed + CEILING_VACUUM_RETRACT_SEC;
          }

          if (world.eggCount <= world.minEggs) {
            resolveRoundWinner(world);
          }
        }
      }
    }

    if (f.elapsed >= f.duration) {
      world.activeFarmers.splice(i, 1);
    }
  }

  // 3. Step First-Person Hero Basket / Tool State
  const h = world.hero;
  if (h.modeTimer > 0) {
    h.modeTimer = Math.max(0, h.modeTimer - dt);
    if (h.modeTimer === 0) {
      h.mode = 'idle';
      h.tool = 'vacuum';
      h.suctionActive = true;
    }
  }
  h.flashTimer = Math.max(0, h.flashTimer - dt);
  h.recoil = Math.max(0, h.recoil - dt * 3.2);
  h.basketBounce = Math.max(0, h.basketBounce - dt * 4.5);
  h.actionPhase += dt * (h.mode === 'idle' ? 2.2 : h.suctionActive ? 16 : 11) * heroSpeedBoost;

  // 4. Step 3D falling eggs across the full barn floor
  for (let i = world.fallingEggs.length - 1; i >= 0; i -= 1) {
    const egg = world.fallingEggs[i];
    egg.vy -= 11.5 * dt;
    egg.x = Math.max(EGG_FLOOR_MIN_X, Math.min(EGG_FLOOR_MAX_X, egg.x + egg.vx * dt));
    egg.y += egg.vy * dt;
    egg.z = Math.max(EGG_FLOOR_MIN_Z, Math.min(EGG_FLOOR_MAX_Z, egg.z + egg.vz * dt));
    egg.rotX += egg.vRot * dt;
    egg.rotZ += egg.vRot * 0.7 * dt;
    if (egg.y <= 0.14) {
      spawnParticleBurst3D(
        world,
        egg.x,
        0.18,
        egg.z,
        3,
        [egg.colorHex, 0xf5f0e8, 0xd8c3a5],
        'shell',
        0.44,
      );
      world.fallingEggs.splice(i, 1);
    }
  }

  // 5. Step 3D vacuumed eggs getting sucked strictly from IN FRONT into the Player's Egg Vacuum Nozzle or a Hero Farmer
  const forwardX = -Math.sin(world.player.yaw);
  const forwardZ = -Math.cos(world.player.yaw);
  const rightX = Math.cos(world.player.yaw);
  const rightZ = -Math.sin(world.player.yaw);
  const nozzleTargetX = world.player.x + forwardX * 1.48 + rightX * 0.14;
  const nozzleTargetY = world.player.y - 0.52;
  const nozzleTargetZ = world.player.z + forwardZ * 1.48 + rightZ * 0.14;

  for (let i = world.vacuumedEggs.length - 1; i >= 0; i -= 1) {
    const ve = world.vacuumedEggs[i];
    ve.progress += simDt / Math.max(0.14, ve.duration);
    const t = Math.min(1, ve.progress);
    // Strong accelerating suction curve (lifts off, then rockets straight into the nozzle)
    const suctionEase = Math.pow(t, 2.1);

    let destX = nozzleTargetX;
    let destY = nozzleTargetY;
    let destZ = nozzleTargetZ;
    let isPlayerVacuum = true;

    if (ve.targetMode === 'farmer' && ve.targetFarmerId !== null) {
      isPlayerVacuum = false;
      const targetFarmer = world.activeFarmers.find((f) => f.id === ve.targetFarmerId);
      if (targetFarmer) {
        destX = targetFarmer.x;
        destY = Math.max(0.58, targetFarmer.y + 0.08);
        destZ = targetFarmer.z;
      }
    }

    if (isPlayerVacuum) {
      // Camera-forward-locked suction path: even while sprinting forward at full speed,
      // every egg is strictly pulled from dead-ahead on the floor into the vacuum intake nozzle!
      const rawRelX = ve.startX - world.player.x;
      const rawRelZ = ve.startZ - world.player.z;
      const startFwd = Math.max(2.1, rawRelX * forwardX + rawRelZ * forwardZ);
      const startLat = Math.max(-0.9, Math.min(0.9, rawRelX * rightX + rawRelZ * rightZ));

      const targetFwd = 1.48;
      const targetLat = 0.14;
      const spiral = Math.sin(t * Math.PI * 2.5) * (1 - suctionEase) * 0.11;
      const curFwd = startFwd + (targetFwd - startFwd) * suctionEase;
      const curLat = startLat + (targetLat - startLat) * suctionEase + spiral;
      const liftY = Math.sin(t * Math.PI) * 0.18;

      ve.x = world.player.x + forwardX * curFwd + rightX * curLat;
      ve.y = ve.startY + (destY - ve.startY) * suctionEase + liftY;
      ve.z = world.player.z + forwardZ * curFwd + rightZ * curLat;
    } else {
      // Upward helical vortex suction straight off the floor into the descending Ceiling Vacuum nozzle!
      const spiralRadius = (1 - suctionEase) * 0.28;
      const spiralAngle = t * Math.PI * 3.8 + ve.id * 0.9;
      ve.x = ve.startX + (destX - ve.startX) * suctionEase + Math.cos(spiralAngle) * spiralRadius;
      ve.y = ve.startY + (destY - ve.startY) * Math.pow(t, 1.55);
      ve.z = ve.startZ + (destZ - ve.startZ) * suctionEase + Math.sin(spiralAngle) * spiralRadius;
    }

    if (ve.progress >= 1) {
      if (isPlayerVacuum) {
        world.hero.basketEggsVisual = Math.min(12, world.hero.basketEggsVisual + 1);
      }
      spawnPooledParticle3D(world, {
        x: destX,
        y: destY + 0.04,
        z: destZ,
        vx: (Math.random() - 0.5) * 0.85,
        vy: 0.45 + Math.random() * 0.55,
        vz: (Math.random() - 0.5) * 0.85,
        gravity: 2.6,
        life: 0.26,
        maxLife: 0.26,
        size: 0.095,
        colorHex: isPlayerVacuum ? 0x34d399 : ve.colorHex,
        kind: 'spark',
      });
      world.vacuumedEggs.splice(i, 1);
    }
  }

  // 6. Step pooled 3D particles in-place (zero GC)
  for (let i = 0; i < world.particles.length; i += 1) {
    const p = world.particles[i];
    if (!p.active) continue;
    p.life -= dt;
    if (p.life <= 0) {
      p.active = false;
      continue;
    }
    p.vy -= p.gravity * dt;
    p.x += p.vx * dt;
    p.y = Math.max(0.05, p.y + p.vy * dt);
    p.z += p.vz * dt;
  }

  // 7. Step 3D floating callouts
  for (let i = world.floatingCallouts.length - 1; i >= 0; i -= 1) {
    const c = world.floatingCallouts[i];
    c.life -= dt;
    c.worldY += c.vy * dt;
    c.vy *= 0.95;
    if (c.life <= 0) {
      world.floatingCallouts.splice(i, 1);
    }
  }
}

export interface FarmRegisteredGiftRuleLike {
  id: string;
  selectedGiftId?: number | null;
  selectedGiftName?: string | null;
  label?: string | null;
  minDiamonds: number;
  active?: boolean;
}

function normalizeExactGiftName(value: string | null | undefined): string {
  return String(value ?? '')
    .trim()
    .replace(/[\u2018\u2019\u02BC`´]/g, "'")
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/**
 * Strictly matches an incoming TikTok Live gift ONLY against the gifts currently registered
 * in Fúria na Granja's configured gift cards (6 Villain + 6 Hero).
 * Any unregistered gift (wrong ID, wrong name, or wrong coin value) returns null and is ignored!
 */
export function matchRegisteredFarmGiftRule<T extends FarmRegisteredGiftRuleLike>(
  rules: readonly T[],
  gift: { giftId?: number | null; giftName?: string | null; diamondCount?: number | null },
): T | null {
  const activeRules = rules.filter((r) => r.active !== false);
  if (activeRules.length === 0) return null;

  const incomingId =
    typeof gift.giftId === 'number' && Number.isFinite(gift.giftId) && gift.giftId > 0
      ? Math.trunc(gift.giftId)
      : null;
  const incomingDiamonds =
    typeof gift.diamondCount === 'number' && Number.isFinite(gift.diamondCount) && gift.diamondCount > 0
      ? Math.round(gift.diamondCount)
      : null;
  const incomingName = normalizeExactGiftName(gift.giftName);

  // 1. Exact registered TikTok gift ID match (with coin-tier sanity check when diamondCount is provided)
  if (incomingId !== null) {
    const byId = activeRules.find(
      (r) =>
        typeof r.selectedGiftId === 'number' &&
        Math.trunc(r.selectedGiftId) === incomingId &&
        (incomingDiamonds === null || Math.round(r.minDiamonds) === incomingDiamonds),
    );
    if (byId) return byId;
  }

  // 2. Exact registered gift name match + exact coin-tier match (zero substring/alias/fallback guesses!)
  if (incomingName) {
    const byExactName = activeRules.find((r) => {
      const ruleName = normalizeExactGiftName(r.selectedGiftName || r.label);
      if (!ruleName || ruleName !== incomingName) return false;
      if (incomingDiamonds !== null && Math.round(r.minDiamonds) !== incomingDiamonds) {
        return false;
      }
      return true;
    });
    if (byExactName) return byExactName;
  }

  return null;
}

/**
 * Maps an incoming TikTok Live gift onto one of the 12 Farm Fury actions (legacy helper for tests).
 */
export function matchTikTokGiftToFarmAction(
  giftName: string,
  unitCoins: number,
  fallbackToggleIndex = 0,
): FarmGiftTierDef {
  const normalized = giftName
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (normalized) {
    const tokens = normalized.split(/[^a-z0-9]+/).filter(Boolean);
    for (const def of ALL_FARM_GIFT_TIERS) {
      for (const alias of def.aliases) {
        const cleanAlias = alias
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
        if (normalized === cleanAlias) {
          return def;
        }
      }
    }
    for (const def of ALL_FARM_GIFT_TIERS) {
      for (const alias of def.aliases) {
        const cleanAlias = alias
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
        if (tokens.includes(cleanAlias)) {
          return def;
        }
      }
    }
    let bestMatch: { def: FarmGiftTierDef; len: number } | null = null;
    for (const def of ALL_FARM_GIFT_TIERS) {
      for (const alias of def.aliases) {
        const cleanAlias = alias
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
        if (cleanAlias.length >= 4 && normalized.includes(cleanAlias)) {
          if (!bestMatch || cleanAlias.length > bestMatch.len) {
            bestMatch = { def, len: cleanAlias.length };
          }
        }
      }
    }
    if (bestMatch) {
      return bestMatch.def;
    }
  }

  const tier: FarmGiftTier =
    unitCoins >= 500
      ? 6
      : unitCoins >= 200
        ? 5
        : unitCoins >= 100
          ? 4
          : unitCoins >= 30
            ? 3
            : unitCoins >= 10
              ? 2
              : 1;
  const team: FarmTeam = fallbackToggleIndex % 2 === 0 ? 'villain' : 'hero';
  return getGiftTierDef(team, tier);
}

export function buildFarmHudSnapshot(
  world: FarmFuryWorldState,
  nowMs: number = Date.now(),
): FarmHudSnapshot {
  const eggCount = Math.max(world.minEggs, Math.min(world.maxEggs, Math.round(world.eggCount)));
  const progressPct = Math.max(
    0,
    Math.min(100, ((eggCount - world.minEggs) / (world.maxEggs - world.minEggs)) * 100),
  );

  let activeChickenCount = 0;
  let shelteredChickenCount = 0;
  for (const c of world.coopChickens) {
    if (c.behavior === 'sheltered') shelteredChickenCount += 1;
    else activeChickenCount += 1;
  }

  const villainPct = Math.round(progressPct);
  const heroPct = Math.max(0, Math.min(100, 100 - villainPct));

  const villainInteractionPoints = Math.max(0, Math.round(world.villainInteractionPoints));
  const heroInteractionPoints = Math.max(0, Math.round(world.heroInteractionPoints));
  const baseline = Math.max(1, world.initialEggs);
  const villainInteractionPct =
    villainInteractionPoints <= 0
      ? 0
      : Math.min(100, Math.round((villainInteractionPoints / baseline) * 100));
  const heroInteractionPct =
    heroInteractionPoints <= 0
      ? 0
      : Math.min(100, Math.round((heroInteractionPoints / baseline) * 100));

  return {
    phase: world.phase,
    winner: world.winner,
    winReason: world.winReason,
    eggCount,
    visibleFloorEggs: Math.min(world.groundEggSlots.length, eggCount),
    progressPct,
    heroPct,
    villainPct,
    villainInteractionPoints,
    heroInteractionPoints,
    villainInteractionPct,
    heroInteractionPct,
    victoryCountdownSec: Math.max(0, Math.ceil(world.victoryCountdownSec)),
    heroVictoryCountdownSec:
      world.phase === 'hero_countdown' ? Math.max(0, Math.ceil(world.heroVictoryCountdownSec)) : 0,
    heroVictoryCountdownExactSec:
      world.phase === 'hero_countdown' ? Math.max(0, world.heroVictoryCountdownSec) : 0,
    roundNumber: world.roundNumber,
    victoryCount: world.victoryCount,
    villainRoundWins: world.villainRoundWins,
    heroRoundWins: world.heroRoundWins,
    totalVillainEggs: Math.round(world.totalVillainEggs),
    totalHeroEggs: Math.round(world.totalHeroEggs),
    basketCollectedEggs: world.basketCollectedEggs,
    likesAccumulator: world.likesAccumulator,
    sharesAccumulator: world.sharesAccumulator,
    slowRemainingSec: Math.ceil(world.slowEffectTimerSec),
    slowDisplay: world.slowEffectTimerSec > 0 ? world.slowEffectTimerSec.toFixed(1) : '0.0',
    speedBoostRemainingSec: Math.ceil(world.speedBoostTimerSec),
    speedBoostDisplay: world.speedBoostTimerSec > 0 ? world.speedBoostTimerSec.toFixed(1) : '0.0',
    playerSpeedMultiplier: getPlayerSpeedMultiplier(world),
    maxSessionCombo: world.maxSessionCombo ? { ...world.maxSessionCombo } : null,
    activeChickenCount,
    shelteredChickenCount,
    activeFarmerCount: world.activeFarmers.length,
    cameraMode: world.cameraMode,
    playerPos: {
      x: Number(world.player.x.toFixed(2)),
      z: Number(world.player.z.toFixed(2)),
      yaw: Number(world.player.yaw.toFixed(2)),
    },
    villainCombo: {
      streak: world.villainCombo.streak,
      multiplier: world.villainCombo.multiplier,
      remainingMs: Math.max(0, world.villainCombo.expiresAtMs - nowMs),
      lastDonorName: world.villainCombo.lastDonorName,
    },
    heroCombo: {
      streak: world.heroCombo.streak,
      multiplier: world.heroCombo.multiplier,
      remainingMs: Math.max(0, world.heroCombo.expiresAtMs - nowMs),
      lastDonorName: world.heroCombo.lastDonorName,
    },
    activeVillainDonor: world.activeVillainDonor ? { ...world.activeVillainDonor } : null,
    activeHeroDonor: world.hero.donor ? { ...world.hero.donor } : null,
    topVillains: world.topVillains.slice(0, 5).map((r) => ({ ...r })),
    topHeroes: world.topHeroes.slice(0, 5).map((r) => ({ ...r })),
    topOneAlert: world.topOneAlert ? { ...world.topOneAlert } : null,
    recentFeed: world.recentFeed.slice(0, 5).map((f) => ({ ...f })),
  };
}
