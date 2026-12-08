import {
  BOMB_FUSE_AFTER_CONTACT_SEC,
  DRONE_BRICK_INTERVAL_SEC,
  MAX_ACTIVE_DRONES,
  SOCIAL_TIER_BLOCKS,
  SPECIAL_EFFECT_DURATION_SEC,
  TOWER_STAGES,
  TOP_VICTORY_COUNTDOWN_MS,
  VICTORY_AUTO_RESTART_MS,
  WALL_COLS,
  WALL_ROWS,
  WALL_TOTAL_BLOCKS,
  getBombSalvoTimingForBlocks,
  getBrickPlacementTimingForCount,
  getStageForRow,
  getTierSizeScaleForBricks,
  resolveBombSpriteForBricks,
  resolveVehicleSpriteForBricks,
  type ActiveBombSalvo2D,
  type ActiveDrone2D,
  type BuildSpark2D,
  type BuilderCharacter2D,
  type BuilderControlMode,
  type Camera2DState,
  type CommunityTowerHudSnapshot,
  type CommunityTowerSocialRules,
  type CommunityTowerSpriteKey,
  type CraterZone2D,
  type DroneQueueOrder,
  type ExplosionEffect2D,
  type FallingBrick2D,
  type FloatingCallout2D,
  type SocialFeedCard,
  type TowerBrickCell,
  type TowerStageSpec,
  type VehicleDroppedBrick2D,
  type WallInteractionSide,
  type WallMatchPhase,
} from './types.ts';
import { computeWallForcePercentages } from './eventManager.ts';
import type {
  GlobalGiftEffectType,
  GlobalGiftEntryAnimation,
} from '../../utils/globalGiftConfig.ts';

// 2D World Pixel-Art Grid Dimensions (10 per row x 300 rows = 3.000 exact)
export const BRICK_WIDTH_2D = 62;
export const BRICK_HEIGHT_2D = 24;
export const TOWER_STEP_X = BRICK_WIDTH_2D;
export const TOWER_STEP_Y = BRICK_HEIGHT_2D;
export const TOWER_BASE_Y = 0;
export const TOWER_WORLD_WIDTH = WALL_COLS * TOWER_STEP_X;  // 620 world units (10 per row)
export const TOWER_WORLD_HEIGHT = WALL_ROWS * TOWER_STEP_Y; // 7200 world units (300 rows)

export const MAX_FALLING_DEBRIS = 160;
export const MAX_DROPPED_BRICKS = 110;
export const MAX_BUILD_SPARKS = 190;
export const MAX_EXPLOSIONS = 30;
export const MAX_CRATERS = 18;
export const MAX_FLOATING_CALLOUTS = 24;
export const MAX_SOCIAL_CARDS = 24;
export const SOCIAL_CARD_TTL_SEC = 4.0;
export const GRAVITY_2D = -960;
export const BUILDER_GRAVITY_2D = -1380;
export const BUILDER_BASE_WALK_SPEED = 185;

// Exact ±50% speed modifiers for 5 seconds (100 Curtidas Individuais = -50%, 5 Compartilhamentos Individuais = +50%)
export const ICE_SLOW_MULTIPLIER = 0.5;
export const ENERGY_BOOST_MULTIPLIER = 1.5;
export const CAMERA_RISE_START_ROW = 5;

export interface Tower2DWorldState {
  cells: TowerBrickCell[];
  stages: readonly TowerStageSpec[];
  gridVersion: number;
  builder: BuilderCharacter2D;
  camera: Camera2DState;
  droneQueue: DroneQueueOrder[];
  activeDrones: ActiveDrone2D[];
  activeBombSalvos: ActiveBombSalvo2D[];
  droppedBricks: VehicleDroppedBrick2D[];
  buildSparks: BuildSpark2D[];
  floatingCallouts: FloatingCallout2D[];
  fallingDebris: FallingBrick2D[];
  explosions: ExplosionEffect2D[];
  craters: CraterZone2D[];
  pendingBuildCredits: number;
  activeBlocksCount: number;
  damagedBricksCount: number;
  queuedRepairCount: number;
  completedRows: number;
  highestRowBuilt: number;
  currentStageIndex: number;
  matchPhase: WallMatchPhase;
  topCountdownRemainingMs: number;
  victoryCelebrationRemainingMs: number;
  victoryCount: number;
  roundNumber: number;
  buildersRoundWins: number;
  destroyersRoundWins: number;
  lastRoundWinner: WallInteractionSide | null;
  currentRunId: number;
  lastScoredRunId: number;
  energyBoostTimer: number;
  energyBoostDurationSec: number;
  iceSlowTimer: number;
  iceSlowDurationSec: number;
  buildersPower: number;
  destroyersPower: number;
  totalBuiltBricks: number;
  totalDestroyedBricks: number;
  likesAccumulator: number;
  viewerLikesAccumulator: Record<string, number>;
  shareAccumulator: number;
  viewerSharesAccumulator: Record<string, number>;
  followAccumulator: number;
  socialFeedCards: SocialFeedCard[];
  cameraShakeTrauma: number;
  skyFlashAlpha: number;
  skyFlashColor: string;
  worldTime: number;
  nextEntityId: number;
}

export type Tower3DWorldState = Tower2DWorldState;

export interface StepTowerWorldCallbacks {
  buildSpeedMultiplier?: number;
  onBrickBuilt?: (row: number, col: number, isRepair: boolean) => void;
  onDroneExecuted?: (drone: ActiveDrone2D, bricksAffected: number) => void;
  onPowerupActivated?: (kind: 'ice' | 'energy') => void;
  onVictoryTriggered?: (victoryCount: number) => void;
  onAutoRestarted?: () => void;
}

export function getCellIndex(row: number, col: number): number {
  const safeRow = Math.max(0, Math.min(WALL_ROWS - 1, Math.floor(row)));
  const safeCol = Math.max(0, Math.min(WALL_COLS - 1, Math.floor(col)));
  return safeRow * WALL_COLS + safeCol;
}

/**
 * Exact uniform 2D world position of the center of brick (row, col).
 * Y is world-up: row 0 spans y = [0, 24], row 219 spans y = [5256, 5280].
 * X is centered around 0: col 0..9 spans across TOWER_WORLD_WIDTH.
 */
export function getBrickWorldPosition(row: number, col: number): {
  x: number;
  y: number;
} {
  const safeRow = Math.max(0, Math.min(WALL_ROWS - 1, row));
  const safeCol = Math.max(0, Math.min(WALL_COLS - 1, col));
  const x = (safeCol - (WALL_COLS - 1) / 2) * TOWER_STEP_X;
  const y = TOWER_BASE_Y + TOWER_STEP_Y * 0.5 + safeRow * TOWER_STEP_Y;
  return { x, y };
}

export function isCellSolid(world: Tower2DWorldState, row: number, col: number): boolean {
  if (row < 0 || row >= WALL_ROWS || col < 0 || col >= WALL_COLS) return false;
  const st = world.cells[row * WALL_COLS + col].status;
  return st === 'intact' || st === 'rebuilding';
}

export function getColumnAtWorldX(worldX: number): number {
  const raw = Math.round(worldX / TOWER_STEP_X + (WALL_COLS - 1) / 2);
  return Math.max(0, Math.min(WALL_COLS - 1, raw));
}

/**
 * Exact height (in brick rows, 0..WALL_ROWS) of the contiguous grounded stack in `col`.
 * Because floating bricks are impossible, this equals the highest solid row + 1.
 */
export function getColumnStackHeight(world: Tower2DWorldState, col: number): number {
  const safeCol = Math.max(0, Math.min(WALL_COLS - 1, Math.floor(col)));
  for (let row = WALL_ROWS - 1; row >= 0; row -= 1) {
    if (isCellSolid(world, row, safeCol)) {
      return row + 1;
    }
  }
  return 0;
}

/**
 * Exact world-Y of the solid TOP surface on column `col` where the builder's feet must rest.
 * Returns 0 (top of plinth) when column `col` has 0 bricks, or `stackHeight * BRICK_HEIGHT_2D`.
 */
export function getColumnSurfaceY(world: Tower2DWorldState, col: number): number {
  return TOWER_BASE_Y + getColumnStackHeight(world, col) * TOWER_STEP_Y;
}

export function getMinColumnStackHeight(world: Tower2DWorldState): number {
  let minH = WALL_ROWS;
  for (let col = 0; col < WALL_COLS; col += 1) {
    const h = getColumnStackHeight(world, col);
    if (h < minH) minH = h;
  }
  return minH;
}

/**
 * Structural invariant verifier: returns true if ANY solid brick lacks a solid brick directly below it.
 * Must ALWAYS be false across all builds, vehicle drops, and top-only bomb destructions.
 */
export function hasFloatingBricks(world: Tower2DWorldState): boolean {
  for (let row = 1; row < WALL_ROWS; row += 1) {
    for (let col = 0; col < WALL_COLS; col += 1) {
      if (isCellSolid(world, row, col) && !isCellSolid(world, row - 1, col)) {
        return true;
      }
    }
  }
  return false;
}

function createInitialCells(initialBuiltRows: number): TowerBrickCell[] {
  const cells: TowerBrickCell[] = new Array(WALL_TOTAL_BLOCKS);
  const now = Date.now();
  for (let row = 0; row < WALL_ROWS; row += 1) {
    for (let col = 0; col < WALL_COLS; col += 1) {
      const idx = row * WALL_COLS + col;
      const isInitialBrick = row < initialBuiltRows;
      cells[idx] = {
        row,
        col,
        status: isInitialBrick ? 'intact' : 'empty',
        rebuildProgress: isInitialBrick ? 1 : 0,
        ownerId: isInitialBrick ? 'foundation' : '',
        ownerName: isInitialBrick ? 'Base' : '',
        ownerAvatar: '',
        updatedAt: now,
      };
    }
  }
  return cells;
}

function getVerticalHudSafeInsets(
  _viewportWidth: number,
  viewportHeight: number,
): {
  topHudSafePx: number;
  bottomHudSafePx: number;
  div4TopPx: number;
  div4BottomPx: number;
  gameBandTopPx: number;
  gameBandBottomPx: number;
} {
  const safeH = Math.max(120, viewportHeight);
  // 5% top margin | Area 1 (5..23%, 18%): Placar e Combo | Area 2 (23..38%, 15%): Rankings
  // Area 3 (38..48%, 10%): 6% Live Cards + 4% Habilidades Ativadas
  // Area 4 (48..70%, 22%): 6% Espaço Superior (48..54%) + 10% Boneco e Jogo centralizados na Linha 2 (54..64%) + 6% Espaço Inferior (64..70%)
  // Area 5 (70..95%, 25%): Presentes | Margin Bottom (95..100%, 5%)
  const div4TopPx = safeH * 0.48;
  const div4BottomPx = safeH * 0.70;
  const gameBandTopPx = safeH * 0.54;
  const gameBandBottomPx = safeH * 0.64;
  const topHudSafePx = safeH * 0.38;
  const bottomHudSafePx = safeH - div4BottomPx;
  return {
    topHudSafePx,
    bottomHudSafePx,
    div4TopPx,
    div4BottomPx,
    gameBandTopPx,
    gameBandBottomPx,
  };
}

/**
 * Dynamic zoomed-out 2D camera positioning the Boneco + Jogo centered horizontally and vertically
 * inside Area 4's 2nd row (54%..64% of viewport height, midpoint at 59%),
 * preserving 6% clear sky above (48%..54%) and 6% lower spacing below (64%..70%).
 */
function computeCameraTargetForBuilder(
  _builderWorldX: number,
  builderWorldY: number,
  highestRowBuilt: number,
  viewportWidth: number,
  viewportHeight: number,
): { targetX: number; targetY: number; zoom: number } {
  const safeW = Math.max(200, viewportWidth);
  const safeH = Math.max(120, viewportHeight);
  const isNarrowPortrait = safeW < 620;
  const { div4TopPx, div4BottomPx, gameBandTopPx, gameBandBottomPx } = getVerticalHudSafeInsets(
    safeW,
    safeH,
  );
  const div4Height = Math.max(80, div4BottomPx - div4TopPx);

  // Adaptive mobile zoom fitting all 10 columns + foundation plinth cleanly on any screen width (320px..430px+)
  const rawZoom = isNarrowPortrait
    ? Math.min((safeW * 0.92) / (TOWER_WORLD_WIDTH + 24), div4Height / 215)
    : Math.min((safeW * 0.68) / TOWER_WORLD_WIDTH, div4Height / 225);
  const zoom = isNarrowPortrait
    ? Math.max(0.28, Math.min(0.58, rawZoom))
    : Math.max(0.42, Math.min(0.7, rawZoom));

  // Keep the playable tower perfectly centered horizontally (50% of screen width)
  const targetX = 0;

  // Track builder altitude blended softly with active frontier
  const frontierRow = Math.max(0, Math.min(WALL_ROWS - 1, highestRowBuilt));
  const frontierY = getBrickWorldPosition(frontierRow, 0).y;
  const verticalGap = Math.abs(frontierY - builderWorldY);
  const focusY =
    verticalGap < 180
      ? builderWorldY * 0.8 + frontierY * 0.2
      : builderWorldY;

  // Position tower base (worldY = 0) at gameBandBottomPx (64%) so the 2 initial rows (60.5%..64%)
  // and the standing Boneco (55.5%..60.5%) sit centered together inside Linha 2 [54%..64%] (midpoint ~59.5%):
  const minCamY = (gameBandBottomPx - safeH * 0.5) / zoom;
  const maxCamY = TOWER_WORLD_HEIGHT + div4Height / zoom;
  const startScrollWorldY = 2 * TOWER_STEP_Y;
  const riseOffsetY = Math.max(0, focusY - startScrollWorldY);
  const desiredY = minCamY + riseOffsetY;

  let targetY = Math.max(minCamY, Math.min(maxCamY, desiredY));

  // Hard visibility guarantee: builder feet stay strictly inside Area 4 Linha 2 [54%..64%]
  const minAllowedBuilderScreenY = gameBandTopPx + 14;
  const maxAllowedBuilderScreenY = gameBandBottomPx;
  const projectedBuilderY = safeH * 0.5 - (builderWorldY - targetY) * zoom;
  if (projectedBuilderY < minAllowedBuilderScreenY) {
    targetY += (minAllowedBuilderScreenY - projectedBuilderY) / zoom;
  } else if (projectedBuilderY > maxAllowedBuilderScreenY) {
    targetY -= (projectedBuilderY - maxAllowedBuilderScreenY) / zoom;
  }

  return { targetX, targetY, zoom };
}

export function setTowerCameraViewport(
  world: Tower2DWorldState,
  viewportWidth: number,
  viewportHeight: number,
): void {
  world.camera.viewportWidth = Math.max(200, viewportWidth);
  world.camera.viewportHeight = Math.max(120, viewportHeight);
  const nextTarget = computeCameraTargetForBuilder(
    world.builder.worldX,
    world.builder.worldY,
    world.highestRowBuilt,
    world.camera.viewportWidth,
    world.camera.viewportHeight,
  );
  world.camera.zoom = nextTarget.zoom;
  world.camera.targetX = nextTarget.targetX;
  world.camera.targetY = nextTarget.targetY;
}

export function createTower2DWorld(
  initialVictoryCount = 0,
  initialBuiltRows = 2,
): Tower2DWorldState {
  const clampedStartRows = Math.max(0, Math.min(WALL_ROWS, Math.floor(initialBuiltRows)));
  const cells = createInitialCells(clampedStartRows);
  const startRow = Math.min(WALL_ROWS - 1, clampedStartRows);
  const startCol = Math.floor(WALL_COLS / 2);
  const startPos = getBrickWorldPosition(startRow, startCol);
  const startFeetY = TOWER_BASE_Y + clampedStartRows * TOWER_STEP_Y;
  const defaultW = 960;
  const defaultH = 540;
  const initialCam = computeCameraTargetForBuilder(
    startPos.x,
    startFeetY,
    clampedStartRows,
    defaultW,
    defaultH,
  );

  const world: Tower2DWorldState = {
    cells,
    stages: TOWER_STAGES,
    gridVersion: 1,
    builder: {
      row: startRow,
      col: startCol,
      worldX: startPos.x,
      worldY: startFeetY,
      vy: 0,
      onGround: true,
      isJumping: false,
      jumpRequested: false,
      targetRow: startRow,
      targetCol: startCol,
      facing: 1,
      state: 'idle',
      walkPhase: 0,
      hammerSwingPhase: 0,
      vx: 0,
      visualFacing: 1,
      landingSquash: 0,
      swingBlend: 0,
      moveCooldown: 0,
      buildCooldown: 0,
      controlMode: 'auto',
      manualInputX: 0,
      manualInputY: 0,
      manualActionQueued: false,
      focusMode: 'climb',
    },
    camera: {
      x: initialCam.targetX,
      y: initialCam.targetY,
      targetX: initialCam.targetX,
      targetY: initialCam.targetY,
      zoom: initialCam.zoom,
      viewportWidth: defaultW,
      viewportHeight: defaultH,
      shakeOffsetX: 0,
      shakeOffsetY: 0,
    },
    droneQueue: [],
    activeDrones: [],
    activeBombSalvos: [],
    droppedBricks: [],
    buildSparks: [],
    floatingCallouts: [],
    fallingDebris: [],
    explosions: [],
    craters: [],
    pendingBuildCredits: 0,
    activeBlocksCount: 0,
    damagedBricksCount: 0,
    queuedRepairCount: 0,
    completedRows: 0,
    highestRowBuilt: clampedStartRows,
    currentStageIndex: 0,
    matchPhase: 'building',
    topCountdownRemainingMs: TOP_VICTORY_COUNTDOWN_MS,
    victoryCelebrationRemainingMs: 0,
    victoryCount: Math.max(0, Math.floor(initialVictoryCount)),
    roundNumber: 1,
    buildersRoundWins: 0,
    destroyersRoundWins: 0,
    lastRoundWinner: null,
    currentRunId: 1,
    lastScoredRunId: 0,
    energyBoostTimer: 0,
    energyBoostDurationSec: SPECIAL_EFFECT_DURATION_SEC,
    iceSlowTimer: 0,
    iceSlowDurationSec: SPECIAL_EFFECT_DURATION_SEC,
    buildersPower: 0,
    destroyersPower: 0,
    totalBuiltBricks: 0,
    totalDestroyedBricks: 0,
    likesAccumulator: 0,
    viewerLikesAccumulator: {},
    shareAccumulator: 0,
    viewerSharesAccumulator: {},
    followAccumulator: 0,
    socialFeedCards: [],
    cameraShakeTrauma: 0,
    skyFlashAlpha: 0,
    skyFlashColor: '#FF8A2B',
    worldTime: 0,
    nextEntityId: 1,
  };

  recalculateTowerMetrics(world);
  return world;
}

export const createTower3DWorld = createTower2DWorld;

export function resetTower2DWorld(
  world: Tower2DWorldState,
  preserveVictories = true,
  initialBuiltRows = 2,
  incrementRound = false,
): void {
  const preservedVictories = preserveVictories ? world.victoryCount : 0;
  const preservedBuildersWins = preserveVictories ? world.buildersRoundWins : 0;
  const preservedDestroyersWins = preserveVictories ? world.destroyersRoundWins : 0;
  const preservedLastRoundWinner = preserveVictories ? world.lastRoundWinner : null;
  const nextRoundNumber = preserveVictories
    ? incrementRound
      ? world.roundNumber + 1
      : world.roundNumber
    : 1;
  const nextRunId = world.currentRunId + 1;
  const preservedLastScoredRunId = preserveVictories ? world.lastScoredRunId : 0;
  const preservedMode = world.builder.controlMode;
  const preservedW = world.camera.viewportWidth;
  const preservedH = world.camera.viewportHeight;
  const fresh = createTower2DWorld(preservedVictories, initialBuiltRows);
  fresh.roundNumber = nextRoundNumber;
  fresh.buildersRoundWins = preservedBuildersWins;
  fresh.destroyersRoundWins = preservedDestroyersWins;
  fresh.lastRoundWinner = preservedLastRoundWinner;
  fresh.currentRunId = nextRunId;
  fresh.lastScoredRunId = preservedLastScoredRunId;
  fresh.builder.controlMode = preservedMode;
  setTowerCameraViewport(fresh, preservedW, preservedH);
  fresh.camera.x = fresh.camera.targetX;
  fresh.camera.y = fresh.camera.targetY;
  Object.assign(world, fresh);
}

export const resetTower3DWorld = resetTower2DWorld;

/**
 * Ends the active round, awards +1 point on the cumulative round scoreboard ONLY to the winning side
 * (Destruidores or Construtores), resets the live round power & bricks for the next round, and increments roundNumber.
 */
export function resolveCommunityTowerRound(
  world: Tower2DWorldState,
  forcedWinner?: WallInteractionSide,
  initialBuiltRows = 2,
): WallInteractionSide | null {
  let winner: WallInteractionSide | null = world.lastRoundWinner;
  if (world.lastScoredRunId !== world.currentRunId) {
    winner = forcedWinner ?? null;
    if (!winner) {
      if (world.totalDestroyedBricks > world.totalBuiltBricks) {
        winner = 'destroyers';
      } else if (
        world.totalBuiltBricks > world.totalDestroyedBricks ||
        world.matchPhase === 'victory'
      ) {
        winner = 'builders';
      }
    }
    if (winner === 'builders') {
      world.buildersRoundWins += 1;
      world.lastRoundWinner = 'builders';
    } else if (winner === 'destroyers') {
      world.destroyersRoundWins += 1;
      world.lastRoundWinner = 'destroyers';
    }
    world.lastScoredRunId = world.currentRunId;
  }
  resetTower2DWorld(world, true, initialBuiltRows, true);
  return winner;
}

export function resetCommunityTowerScoreboard(world: Tower2DWorldState): void {
  world.roundNumber = 1;
  world.buildersRoundWins = 0;
  world.destroyersRoundWins = 0;
  world.lastRoundWinner = null;
  world.totalBuiltBricks = 0;
  world.totalDestroyedBricks = 0;
  world.buildersPower = 0;
  world.destroyersPower = 0;
  world.lastScoredRunId = 0;
}

export function recalculateTowerMetrics(world: Tower2DWorldState): void {
  let intact = 0;
  let damaged = 0;
  let queued = 0;
  let completedRows = 0;
  let highestRowBuilt = 0;

  for (let row = 0; row < WALL_ROWS; row += 1) {
    let rowIntact = 0;
    let rowAnyIntact = false;
    for (let col = 0; col < WALL_COLS; col += 1) {
      const status = world.cells[row * WALL_COLS + col].status;
      if (status === 'intact') {
        intact += 1;
        rowIntact += 1;
        rowAnyIntact = true;
      } else if (status === 'destroyed') {
        damaged += 1;
      } else if (status === 'queued_repair') {
        queued += 1;
      }
    }
    if (rowIntact === WALL_COLS) {
      completedRows += 1;
    }
    if (rowAnyIntact) {
      highestRowBuilt = row + 1;
    }
  }

  world.activeBlocksCount = intact;
  world.damagedBricksCount = damaged;
  world.queuedRepairCount = queued;
  world.completedRows = completedRows;
  world.highestRowBuilt = highestRowBuilt;

  const activeRowIndex = Math.max(0, Math.min(WALL_ROWS - 1, highestRowBuilt - 1));
  world.currentStageIndex = getStageForRow(activeRowIndex, world.stages).index;
}

export function isTopRowComplete(world: Tower2DWorldState): boolean {
  const topRow = WALL_ROWS - 1;
  for (let col = 0; col < WALL_COLS; col += 1) {
    if (world.cells[topRow * WALL_COLS + col].status !== 'intact') {
      return false;
    }
  }
  return true;
}

export function getEffectiveBuildSpeedFactor(
  world: Tower2DWorldState,
  baseMultiplier = 1.0,
): number {
  let factor = Math.max(0.4, Math.min(2.5, baseMultiplier));
  if (world.energyBoostTimer > 0) {
    factor *= ENERGY_BOOST_MULTIPLIER;
  }
  if (world.iceSlowTimer > 0) {
    factor *= ICE_SLOW_MULTIPLIER;
  }
  return factor;
}

export function emitBuildSparks(
  world: Tower2DWorldState,
  x: number,
  y: number,
  colorHex: string,
  count = 5,
): void {
  for (let i = 0; i < count; i += 1) {
    if (world.buildSparks.length >= MAX_BUILD_SPARKS) {
      world.buildSparks.shift();
    }
    const angle = Math.random() * Math.PI * 2;
    const speed = 35 + Math.random() * 115;
    world.buildSparks.push({
      id: `spk-${world.nextEntityId++}`,
      x: x + (Math.random() - 0.5) * 14,
      y: y + (Math.random() - 0.5) * 10,
      vx: Math.cos(angle) * speed,
      vy: Math.abs(Math.sin(angle)) * speed * 0.85 + 32,
      colorHex: i % 3 === 0 ? '#FFFFFF' : colorHex,
      life: 0.32 + Math.random() * 0.28,
      maxLife: 0.6,
      size: 2.5 + Math.random() * 2.5,
    });
  }
}

export function emitFloatingCallout(
  world: Tower2DWorldState,
  x: number,
  y: number,
  text: string,
  colorHex: string,
  scale = 1.0,
): void {
  if (world.floatingCallouts.length >= MAX_FLOATING_CALLOUTS) {
    world.floatingCallouts.shift();
  }
  world.floatingCallouts.push({
    id: `call-${world.nextEntityId++}`,
    x,
    y,
    text,
    colorHex,
    age: 0,
    duration: 1.55,
    scale,
  });
}

export interface EnqueueDroneOrderInput {
  team: WallInteractionSide;
  kind?: ActiveDrone2D['kind'];
  spriteKey?: CommunityTowerSpriteKey;
  viewerId: string;
  viewerName: string;
  viewerAvatar?: string;
  giftName: string;
  interactionLabel?: string;
  giftImageUrl?: string | null;
  brickCount: number;
  effectType?: GlobalGiftEffectType;
  droneSpeed?: number;
  entryAnimation?: GlobalGiftEntryAnimation;
  executionDurationSec?: number;
  actionIntensity?: number;
  sourceKind?: DroneQueueOrder['sourceKind'];
  preferredCol?: number;
}

function computeOrderPriority(input: EnqueueDroneOrderInput): number {
  if (input.kind === 'ice_bomb' || input.kind === 'energy_capsule') return 30;
  if (input.brickCount >= 1200) return 100;
  if (input.brickCount >= 580) return 90;
  if (input.brickCount >= 280) return 75;
  if (input.brickCount >= 135) return 60;
  if (input.brickCount >= 65) return 45;
  return 35;
}

function pushMemberJoinCard(
  world: Tower2DWorldState,
  viewer: { name: string; avatar?: string },
): void {
  const card: SocialFeedCard = {
    id: `soc-${world.nextEntityId++}`,
    kind: 'member',
    viewerName: viewer.name || 'Visitante',
    viewerAvatar: viewer.avatar || '',
    message: 'Entrou na live',
    remainingSec: SOCIAL_CARD_TTL_SEC,
    createdAt: Date.now(),
  };
  world.socialFeedCards.unshift(card);
  if (world.socialFeedCards.length > MAX_SOCIAL_CARDS) {
    world.socialFeedCards.length = MAX_SOCIAL_CARDS;
  }
}

export function enqueueDroneOrder(
  world: Tower2DWorldState,
  input: EnqueueDroneOrderInput,
): DroneQueueOrder {
  const defaultEffect: GlobalGiftEffectType =
    input.team === 'builders' ? 'bricks_delivery' : 'bomb';
  const effectType = input.effectType ?? defaultEffect;
  const kind: ActiveDrone2D['kind'] =
    input.kind ?? (input.team === 'builders' ? 'vehicle' : 'bomb_drop');

  const spriteKey: CommunityTowerSpriteKey =
    input.spriteKey ??
    (kind === 'ice_bomb'
      ? 'ice_bomb'
      : kind === 'energy_capsule'
        ? 'energy_capsule'
        : input.team === 'builders'
          ? resolveVehicleSpriteForBricks(input.brickCount)
          : resolveBombSpriteForBricks(input.brickCount, effectType));

  const brickCount =
    kind === 'ice_bomb' || kind === 'energy_capsule'
      ? Math.max(0, Math.round(input.brickCount))
      : Math.max(1, Math.round(input.brickCount));

  const sizeScale =
    kind === 'ice_bomb' || kind === 'energy_capsule'
      ? 1.0
      : getTierSizeScaleForBricks(brickCount);

  const order: DroneQueueOrder = {
    id: `drn-${world.nextEntityId++}`,
    team: input.team,
    kind,
    spriteKey,
    viewerId: input.viewerId || 'viewer',
    viewerName: input.viewerName || 'Comunidade',
    viewerAvatar: input.viewerAvatar || '',
    giftName: input.giftName || (input.team === 'builders' ? 'Drone' : 'Bomba'),
    interactionLabel: input.interactionLabel || (input.team === 'builders' ? 'Drone' : 'Bomba'),
    giftImageUrl: input.giftImageUrl ?? null,
    brickCount,
    sizeScale,
    effectType,
    droneSpeed: Math.max(0.5, Math.min(3.0, input.droneSpeed ?? 1.25)),
    entryAnimation: input.entryAnimation ?? (input.team === 'builders' ? 'swoop' : 'dive'),
    executionDurationSec: Math.max(0.2, Math.min(8.0, input.executionDurationSec ?? 1.0)),
    actionIntensity: Math.max(1, Math.min(10, Math.round(input.actionIntensity ?? 4))),
    priority: computeOrderPriority(input),
    enqueuedAt: world.worldTime,
    sourceKind: input.sourceKind ?? 'gift',
    preferredCol:
      typeof input.preferredCol === 'number'
        ? Math.max(0, Math.min(WALL_COLS - 1, Math.floor(input.preferredCol)))
        : undefined,
  };

  // No queueing delay: append and launch immediately on next step (concurrent execution!)
  world.droneQueue.push(order);

  return order;
}

/**
 * Spawns concurrent interactions (ZERO queueing delay):
 * - Construtores (`team === 'builders'`): 1 Drone scaled +12.50% per gift tier (`1.00 .. 1.75`),
 *   placing bricks sequentially using `BRICK_PLACEMENT_TIMING_TABLE`.
 * - Destruidores (`team === 'destroyers'`): timed `ActiveBombSalvo2D` releasing exact `bombsReleased`
 *   bombs strictly within `totalSec` per `BOMB_SALVO_TIMING_TABLE` (stopping cleanly at `totalSec`).
 */
export function enqueueSplitGiftOrders(
  world: Tower2DWorldState,
  input: EnqueueDroneOrderInput,
): DroneQueueOrder[] {
  const totalBricks = Math.max(1, Math.round(input.brickCount));
  const isBuilder = input.team === 'builders';

  if (isBuilder) {
    const singleDroneOrder = enqueueDroneOrder(world, {
      ...input,
      kind: 'vehicle',
      spriteKey: resolveVehicleSpriteForBricks(totalBricks),
      interactionLabel: 'Drone',
      brickCount: totalBricks,
    });
    return [singleDroneOrder];
  }

  const salvoTiming = getBombSalvoTimingForBlocks(totalBricks);
  const sizeScale = getTierSizeScaleForBricks(totalBricks);
  const effectType = input.effectType ?? 'bomb';
  const actionIntensity = Math.max(1, Math.min(10, Math.round(input.actionIntensity ?? 4)));
  const preferredCol =
    typeof input.preferredCol === 'number'
      ? Math.max(0, Math.min(WALL_COLS - 1, Math.floor(input.preferredCol)))
      : undefined;

  const salvoId = `salvo-${world.nextEntityId++}`;
  world.activeBombSalvos.push({
    id: salvoId,
    viewerId: input.viewerId || 'viewer',
    viewerName: input.viewerName || 'Comunidade',
    viewerAvatar: input.viewerAvatar || '',
    giftName: input.giftName || 'Bomba',
    giftImageUrl: input.giftImageUrl ?? null,
    totalBlocks: totalBricks,
    blocksRemaining: totalBricks,
    bombsTotal: salvoTiming.bombsReleased,
    bombsReleased: 0,
    totalSec: salvoTiming.totalSec,
    elapsedSec: 0,
    sizeScale,
    actionIntensity,
    effectType,
    preferredCol,
  });

  // Return descriptor order for callers without pushing a duplicate into world.droneQueue
  return [
    {
      id: salvoId,
      team: 'destroyers',
      kind: 'bomb_drop',
      spriteKey: resolveBombSpriteForBricks(totalBricks, effectType),
      viewerId: input.viewerId || 'viewer',
      viewerName: input.viewerName || 'Comunidade',
      viewerAvatar: input.viewerAvatar || '',
      giftName: input.giftName || 'Bomba',
      interactionLabel: 'Bomba',
      giftImageUrl: input.giftImageUrl ?? null,
      brickCount: totalBricks,
      sizeScale,
      effectType,
      droneSpeed: Math.max(0.5, Math.min(3.0, input.droneSpeed ?? 1.25)),
      entryAnimation: input.entryAnimation ?? 'dive',
      executionDurationSec: salvoTiming.totalSec,
      actionIntensity,
      priority: computeOrderPriority(input),
      enqueuedAt: world.worldTime,
      sourceKind: input.sourceKind ?? 'gift',
      preferredCol,
    },
  ];
}

function triggerIceSlowFeedback(world: Tower2DWorldState, slowDuration: number): void {
  world.iceSlowDurationSec = slowDuration;
  world.iceSlowTimer = slowDuration;
  // Clear opposing speed boost so -50% slow is immediately unmistakable
  world.energyBoostTimer = 0;
  const fxX = world.builder.worldX;
  const fxY = world.builder.worldY + 42;
  if (world.explosions.length < MAX_EXPLOSIONS) {
    world.explosions.push({
      id: `exp-${world.nextEntityId++}`,
      kind: 'ice',
      x: fxX,
      y: fxY,
      age: 0,
      duration: 1.0,
      intensity: 6,
      sizeScale: 1.0,
      colorHex: '#38BDF8',
      seed: (world.nextEntityId * 137) % 997,
    });
  }
  emitBuildSparks(world, fxX, fxY, '#7DD3FC', 10);
  emitFloatingCallout(
    world,
    fxX,
    fxY + 24,
    `LENTIDÃO -50% • ${Math.round(slowDuration)}s`,
    '#BAE6FD',
    1.1,
  );
}

function triggerEnergyBoostFeedback(world: Tower2DWorldState, boostDuration: number): void {
  world.energyBoostDurationSec = boostDuration;
  world.energyBoostTimer = boostDuration;
  // Clear opposing slow effect and trim builder cooldown so +50% boost is felt immediately
  world.iceSlowTimer = 0;
  world.builder.buildCooldown = Math.min(world.builder.buildCooldown, 0.06);
  const fxX = world.builder.worldX;
  const fxY = world.builder.worldY + 42;
  if (world.explosions.length < MAX_EXPLOSIONS) {
    world.explosions.push({
      id: `exp-${world.nextEntityId++}`,
      kind: 'energy',
      x: fxX,
      y: fxY,
      age: 0,
      duration: 1.0,
      intensity: 6,
      sizeScale: 1.0,
      colorHex: '#22D3EE',
      seed: (world.nextEntityId * 137) % 997,
    });
  }
  emitBuildSparks(world, fxX, fxY, '#22D3EE', 10);
  emitFloatingCallout(
    world,
    fxX,
    fxY + 24,
    `VELOCIDADE +50% • ${Math.round(boostDuration)}s`,
    '#67F3FF',
    1.1,
  );
}

/**
 * Curtidas INDIVIDUAIS por espectador (100) -> Destruidores Velocidade -50% (5s) + -5 blocos:
 * Contagem isolada por espectador (nunca soma curtidas de pessoas diferentes).
 */
export function processLikesBatchForTower(
  world: Tower2DWorldState,
  likeDelta: number,
  viewer: { id: string; name: string; avatar?: string },
  socialRules: CommunityTowerSocialRules,
): number {
  const safeLikes = Math.max(0, Math.floor(likeDelta));
  if (safeLikes <= 0) return 0;

  const threshold = Math.max(1, Math.round(socialRules.likesThreshold || 100));
  const slowDuration = Math.max(
    1,
    Number(socialRules.likesBoostDurationSec || SPECIAL_EFFECT_DURATION_SEC),
  );
  const penaltyBlocks = Math.max(0, Math.round(socialRules.likesBlocks ?? SOCIAL_TIER_BLOCKS));

  const viewerKey = (viewer.id || viewer.name || 'viewer').trim().toLowerCase() || 'viewer';
  const prevCount = world.viewerLikesAccumulator[viewerKey] ?? 0;
  let nextCount = prevCount + safeLikes;
  let batchesTriggered = 0;

  while (nextCount >= threshold) {
    nextCount -= threshold;
    batchesTriggered += 1;
    triggerIceSlowFeedback(world, slowDuration);
    if (penaltyBlocks > 0) {
      enqueueSplitGiftOrders(world, {
        team: 'destroyers',
        viewerId: viewer.id || 'liker',
        viewerName: viewer.name || 'Comunidade',
        viewerAvatar: viewer.avatar,
        giftName: `${threshold} Curtidas`,
        interactionLabel: `-${penaltyBlocks} blocos`,
        brickCount: penaltyBlocks,
        effectType: 'bomb',
        actionIntensity: 2,
        sourceKind: 'likes',
      });
    }
  }

  world.viewerLikesAccumulator[viewerKey] = nextCount;
  world.likesAccumulator = nextCount;

  return batchesTriggered;
}

/**
 * Compartilhamentos INDIVIDUAIS por espectador (5) -> Construtores / Herói Velocidade +50% (5s) + +5 blocos:
 * Contagem sempre isolada por espectador (nunca soma compartilhamentos de pessoas diferentes).
 */
export function processShareForTower(
  world: Tower2DWorldState,
  viewer: { id: string; name: string; avatar?: string },
  socialRules?: CommunityTowerSocialRules,
  shareDelta = 1,
): number {
  const safeShares = Math.max(1, Math.floor(shareDelta));
  const threshold = Math.max(1, Math.round(socialRules?.shareThreshold ?? 5));
  const boostDuration = Math.max(
    1,
    Number(socialRules?.shareSlowDurationSec ?? SPECIAL_EFFECT_DURATION_SEC),
  );
  const bonusBlocks = Math.max(0, Math.round(socialRules?.shareBlocks ?? SOCIAL_TIER_BLOCKS));

  const viewerKey = (viewer.id || viewer.name || 'viewer').trim().toLowerCase() || 'viewer';
  const prevCount = world.viewerSharesAccumulator[viewerKey] ?? 0;
  let nextCount = prevCount + safeShares;
  let triggered = 0;

  while (nextCount >= threshold) {
    nextCount -= threshold;
    triggered += 1;
    triggerEnergyBoostFeedback(world, boostDuration);
    if (bonusBlocks > 0) {
      enqueueSplitGiftOrders(world, {
        team: 'builders',
        viewerId: viewer.id || 'sharer',
        viewerName: viewer.name || 'Comunidade',
        viewerAvatar: viewer.avatar,
        giftName: `${threshold} Compartilhamentos`,
        interactionLabel: `+${bonusBlocks} blocos`,
        brickCount: bonusBlocks,
        effectType: 'bricks_delivery',
        actionIntensity: 2,
        sourceKind: 'share',
      });
    }
  }

  world.viewerSharesAccumulator[viewerKey] = nextCount;
  world.shareAccumulator = nextCount;
  world.followAccumulator = nextCount;

  return triggered;
}

/**
 * Legado: seguidores não alteram mais velocidade da torre (substituído por 5 Compartilhamentos).
 */
export function processNewFollowerForTower(
  _world: Tower2DWorldState,
  _viewer: { id: string; name: string; avatar?: string },
  _socialRules?: CommunityTowerSocialRules,
): number {
  return 0;
}

/**
 * Espectador Entrou na Live -> Aparece exclusivamente no card central estilo Torre Espiral 3D.
 */
export function processMemberJoinForTower(
  world: Tower2DWorldState,
  viewer: { id: string; name: string; avatar?: string },
): void {
  pushMemberJoinCard(world, viewer);
}

/**
 * Localized Bomb Crater Destruction:
 * Where the bomb lands (`impactCol`, `impactRow`), carves a localized parabolic crater (buraco/cratera)
 * into the impact zone rather than wiping out the entire horizontal row!
 * Within each column touched by the crater, bricks are removed from the column's top surface downward
 * so craters open deep into the wall while keeping `hasFloatingBricks(world) === false`.
 * Uses fast O(WALL_COLS + targetCount) column-top popping instead of sorting 2,200 cells on every blast!
 */
export function applyLocalizedBombDamage(
  world: Tower2DWorldState,
  exactBrickCount: number,
  impactRow: number,
  impactCol: number,
  intensity = 5,
  explosionKind: 'explosion' | 'ice' = 'explosion',
  sizeScale?: number,
): number {
  const targetCount = Math.max(1, Math.round(exactBrickCount));
  const resolvedScale = sizeScale ?? getTierSizeScaleForBricks(targetCount);
  const safeImpactCol = Math.max(0, Math.min(WALL_COLS - 1, Math.round(impactCol)));

  // Track top intact row and current depth carved in each column (O(10))
  const colCurrRow = new Array<number>(WALL_COLS).fill(-1);
  const colDepthCarved = new Array<number>(WALL_COLS).fill(0);
  for (let c = 0; c < WALL_COLS; c += 1) {
    colCurrRow[c] = getColumnStackHeight(world, c) - 1;
  }

  const initialTopImpactRow =
    colCurrRow[safeImpactCol] >= 0
      ? colCurrRow[safeImpactCol]
      : Math.max(0, Math.min(WALL_ROWS - 1, world.highestRowBuilt - 1, impactRow));

  const toDestroy: TowerBrickCell[] = [];
  for (let step = 0; step < targetCount; step += 1) {
    let bestCol = -1;
    let bestScore = Infinity;
    let bestRow = -1;

    for (let c = 0; c < WALL_COLS; c += 1) {
      const r = colCurrRow[c];
      if (r < 0) continue;
      const dx = Math.abs(c - safeImpactCol);
      const depth = colDepthCarved[c];
      const score = dx * 1.55 + depth * 0.68;
      if (
        score < bestScore - 1e-6 ||
        (Math.abs(score - bestScore) <= 1e-6 &&
          (r > bestRow || (r === bestRow && dx < Math.abs(bestCol - safeImpactCol))))
      ) {
        bestScore = score;
        bestCol = c;
        bestRow = r;
      }
    }

    if (bestCol < 0) break;
    const cell = world.cells[bestRow * WALL_COLS + bestCol];
    toDestroy.push(cell);
    colCurrRow[bestCol] -= 1;
    colDepthCarved[bestCol] += 1;
  }

  const topImpactRow =
    toDestroy.length > 0 && colCurrRow[safeImpactCol] < initialTopImpactRow
      ? initialTopImpactRow
      : toDestroy.length > 0
        ? toDestroy[0].row
        : initialTopImpactRow;
  const visualImpactRow = Math.max(
    0,
    Math.min(topImpactRow, Math.round(Number.isFinite(impactRow) ? impactRow : topImpactRow)),
  );
  const impactPos = getBrickWorldPosition(visualImpactRow, safeImpactCol);
  const clampedIntensity = Math.max(1, Math.min(10, intensity));

  // Always credit Destruidores score strictly according to the live item sent
  world.totalDestroyedBricks += targetCount;
  world.destroyersPower += targetCount;

  // Spawn proportional explosion scaled by +12.50% per gift tier (`sizeScale`)
  const canSpawnExplosion =
    world.explosions.length < 22 &&
    !world.explosions.some(
      (ex) => ex.age < 0.08 && Math.abs(ex.x - impactPos.x) < 28 && Math.abs(ex.y - impactPos.y) < 28,
    );
  if (canSpawnExplosion) {
    world.explosions.push({
      id: `exp-${world.nextEntityId++}`,
      kind: explosionKind,
      x: impactPos.x,
      y: impactPos.y,
      age: 0,
      duration: explosionKind === 'ice' ? 1.05 : 0.92 + clampedIntensity * 0.06,
      intensity: clampedIntensity,
      sizeScale: resolvedScale,
      colorHex:
        explosionKind === 'ice'
          ? '#67E8F9'
          : clampedIntensity >= 8
            ? '#FF6B1A'
            : '#FB923C',
      seed: (world.nextEntityId * 251 + topImpactRow * 31 + safeImpactCol * 17) % 10000,
    });
  }
  emitFloatingCallout(
    world,
    impactPos.x,
    impactPos.y + 34,
    explosionKind === 'ice'
      ? `LENTIDÃO • ${Math.round(world.iceSlowDurationSec || SPECIAL_EFFECT_DURATION_SEC)}s`
      : `-${targetCount.toLocaleString('pt-BR')}`,
    explosionKind === 'ice' ? '#BAE6FD' : '#FB7185',
    clampedIntensity >= 8 ? 1.25 : 1.05,
  );
  world.skyFlashAlpha = Math.min(0.28, 0.08 + clampedIntensity * 0.02);
  world.skyFlashColor =
    explosionKind === 'ice'
      ? '#7DD3FC'
      : clampedIntensity >= 9
        ? '#FEF08A'
        : '#FF6B1A';
  world.cameraShakeTrauma = Math.min(0.65, world.cameraShakeTrauma + 0.16 + clampedIntensity * 0.03);

  if (toDestroy.length === 0) {
    return 0;
  }

  const now = Date.now();
  let minCraterRow = topImpactRow;
  let maxColSpread = 0;

  for (let i = 0; i < toDestroy.length; i += 1) {
    const cell = toDestroy[i];
    cell.status = 'destroyed';
    cell.rebuildProgress = 0;
    cell.updatedAt = now;
    if (cell.row < minCraterRow) minCraterRow = cell.row;
    const colDist = Math.abs(cell.col - safeImpactCol);
    if (colDist > maxColSpread) maxColSpread = colDist;

    // Limit debris emission per blast so waves of bombs stay silky smooth
    if (i < 4 && world.fallingDebris.length < 75) {
      const pos = getBrickWorldPosition(cell.row, cell.col);
      const stage = getStageForRow(cell.row, world.stages);
      const angle = (cell.col - safeImpactCol) * 0.32 + (Math.random() - 0.5) * 1.15;
      const push = 95 + clampedIntensity * 18 + Math.random() * 95;
      world.fallingDebris.push({
        id: `deb-${world.nextEntityId++}`,
        x: pos.x,
        y: pos.y,
        vx: Math.sin(angle) * push,
        vy: 155 + Math.random() * 195,
        rot: 0,
        vrot: (Math.random() - 0.5) * 10,
        colorHex: stage.primaryColor,
        stageIndex: stage.index,
        life: 1.4 + Math.random() * 0.6,
        maxLife: 2.0,
      });
    }
  }

  // Record a localized CraterZone2D for scorched crater cavity, ember & smoke rendering
  const craterFloorPos = getBrickWorldPosition(
    Math.max(0, Math.round((topImpactRow + minCraterRow) * 0.5)),
    safeImpactCol,
  );
  if (world.craters.length >= MAX_CRATERS) {
    world.craters.shift();
  }
  world.craters.push({
    id: `crt-${world.nextEntityId++}`,
    row: topImpactRow,
    col: safeImpactCol,
    centerCol: safeImpactCol,
    topRow: topImpactRow,
    bottomRow: minCraterRow,
    x: craterFloorPos.x,
    y: craterFloorPos.y,
    radiusCols: Math.max(1, maxColSpread + 0.8),
    depthRows: Math.max(1, topImpactRow - minCraterRow + 1),
    age: 0,
    maxAge: 5.5,
    intensity: clampedIntensity,
  });

  // Emit glowing crater rim sparks (bounded count for multi-bomb performance)
  emitBuildSparks(world, impactPos.x, impactPos.y - 6, '#FF6B1A', 5);

  world.gridVersion += 1;
  recalculateTowerMetrics(world);

  // Immediately release builder to gravity if bricks beneath him were cleared into a crater (never floats!)
  const builderCol = getColumnAtWorldX(world.builder.worldX);
  const newSurfaceY = getColumnSurfaceY(world, builderCol);
  if (world.builder.worldY > newSurfaceY + 1) {
    world.builder.onGround = false;
    if (world.builder.worldY - newSurfaceY > BRICK_HEIGHT_2D * 2.2) {
      world.builder.isJumping = false;
      world.builder.state = 'descending';
    }
  }

  if (world.matchPhase === 'countdown' && !isTopRowComplete(world)) {
    world.matchPhase = 'building';
    world.topCountdownRemainingMs = TOP_VICTORY_COUNTDOWN_MS;
  }

  return toDestroy.length;
}

/**
 * Finds the next grounded cell (row, col) for a builder drone, optionally avoiding cells
 * already claimed by other concurrent drones so multiple drones co-construct side-by-side naturally!
 */
function peekNextGroundedBuildCell(
  world: Tower2DWorldState,
  reservedKeys?: Set<number>,
): { row: number; col: number; foundEmpty: boolean } {
  let firstFallback: { row: number; col: number } | null = null;
  for (let row = 0; row < WALL_ROWS; row += 1) {
    const reverseRow = row % 2 === 1;
    for (let step = 0; step < WALL_COLS; step += 1) {
      const col = reverseRow ? WALL_COLS - 1 - step : step;
      const idx = row * WALL_COLS + col;
      const cell = world.cells[idx];
      if (cell.status === 'intact' || cell.status === 'rebuilding') continue;
      if (row > 0 && !isCellSolid(world, row - 1, col)) continue;
      if (!firstFallback) {
        firstFallback = { row, col };
      }
      if (!reservedKeys || !reservedKeys.has(idx)) {
        return { row, col, foundEmpty: true };
      }
    }
  }
  if (firstFallback) {
    return { ...firstFallback, foundEmpty: true };
  }
  const topRow = Math.max(0, Math.min(WALL_ROWS - 1, world.highestRowBuilt - 1));
  return { row: topRow, col: Math.floor(WALL_COLS / 2), foundEmpty: false };
}

/**
 * Places a single grounded brick directly beneath a hovering Drone (no air dropping!)
 * and credits 1 point to Construtores live score.
 */
function placeDroneSingleBrickAt(
  world: Tower2DWorldState,
  row: number,
  col: number,
  viewer: { id?: string; name?: string; avatar?: string },
): boolean {
  world.totalBuiltBricks += 1;
  world.buildersPower += 1;

  if (row < 0 || row >= WALL_ROWS || col < 0 || col >= WALL_COLS) {
    return false;
  }
  const cell = world.cells[row * WALL_COLS + col];
  if (
    cell.status === 'intact' ||
    cell.status === 'rebuilding' ||
    (row > 0 && !isCellSolid(world, row - 1, col))
  ) {
    return false;
  }

  cell.status = 'rebuilding';
  cell.rebuildProgress = 0.28;
  cell.ownerId = viewer.id || 'drone';
  cell.ownerName = viewer.name || 'Drone';
  cell.ownerAvatar = viewer.avatar || '';
  cell.updatedAt = Date.now();

  const targetPos = getBrickWorldPosition(row, col);
  const stage = getStageForRow(row, world.stages);
  emitBuildSparks(world, targetPos.x, targetPos.y + 8, stage.borderColor, 4);

  world.gridVersion += 1;
  recalculateTowerMetrics(world);

  // Ensure builder hops cleanly ON TOP of any brick placed underneath his feet
  const builderCol = getColumnAtWorldX(world.builder.worldX);
  const newSurfaceY = getColumnSurfaceY(world, builderCol);
  if (world.builder.worldY < newSurfaceY) {
    world.builder.worldY = newSurfaceY;
    world.builder.vy = Math.max(world.builder.vy, 165);
    world.builder.onGround = false;
    world.builder.isJumping = true;
  }
  world.builder.row = Math.max(
    0,
    Math.min(WALL_ROWS - 1, Math.round(world.builder.worldY / TOWER_STEP_Y)),
  );

  return true;
}

/**
 * Construtores single Drone & Cápsula de Energia directly co-construct strictly bottom-up
 * in serpentine row order (ZERO floating bricks guaranteed!) and credit Construtores live score.
 */
export function placeVehicleBricksOnTower(
  world: Tower2DWorldState,
  count: number,
  viewer?: { id?: string; name?: string; avatar?: string },
  instantIntact = false,
  origin?: { x: number; y: number },
  creditToScore = true,
): number {
  const safeCount = Math.max(0, Math.round(count));
  if (safeCount <= 0) return 0;

  let applied = 0;
  const placedCells: Array<{ row: number; col: number }> = [];
  const now = Date.now();
  const ownerId = viewer?.id || 'vehicle';
  const ownerName = viewer?.name || 'Veículo Construtor';
  const ownerAvatar = viewer?.avatar || '';

  // Strictly bottom-up grounded serpentine scan: even rows fill 0->9, odd rows fill 9->0.
  // A brick at (row, col) is ONLY placed if row === 0 OR (row - 1, col) is ALREADY solid.
  for (let row = 0; row < WALL_ROWS && applied < safeCount; row += 1) {
    const reverseRow = row % 2 === 1;
    for (let step = 0; step < WALL_COLS && applied < safeCount; step += 1) {
      const col = reverseRow ? WALL_COLS - 1 - step : step;
      const cell = world.cells[row * WALL_COLS + col];
      if (cell.status === 'intact' || cell.status === 'rebuilding') continue;
      if (row > 0 && !isCellSolid(world, row - 1, col)) continue;

      cell.status = instantIntact ? 'intact' : 'rebuilding';
      cell.rebuildProgress = instantIntact ? 1 : 0.18;
      cell.ownerId = ownerId;
      cell.ownerName = ownerName;
      cell.ownerAvatar = ownerAvatar;
      cell.updatedAt = now;
      placedCells.push({ row, col });
      applied += 1;
    }
  }

  if (creditToScore) {
    world.totalBuiltBricks += safeCount;
    world.buildersPower += safeCount;
  }

  if (applied > 0) {
    const sampleStep = Math.max(1, Math.ceil(placedCells.length / 6));
    for (let idx = 0; idx < placedCells.length; idx += sampleStep) {
      const targetCell = placedCells[idx];
      const targetPos = getBrickWorldPosition(targetCell.row, targetCell.col);
      const stage = getStageForRow(targetCell.row, world.stages);
      if (origin && world.droppedBricks.length < 70) {
        world.droppedBricks.push({
          id: `drop-${world.nextEntityId++}`,
          startX: origin.x + (Math.random() - 0.5) * 6,
          startY: origin.y - 10,
          targetX: targetPos.x,
          targetY: targetPos.y,
          row: targetCell.row,
          col: targetCell.col,
          stageIndex: stage.index,
          age: 0,
          duration: 0.25 + Math.random() * 0.08,
        });
      }
      emitBuildSparks(world, targetPos.x, targetPos.y, stage.borderColor, 2);
    }

    world.gridVersion += 1;
    recalculateTowerMetrics(world);

    // Ensure builder immediately hops ON TOP of any brick placed underneath his feet (NEVER inside!)
    const builderCol = getColumnAtWorldX(world.builder.worldX);
    const newSurfaceY = getColumnSurfaceY(world, builderCol);
    if (world.builder.worldY < newSurfaceY) {
      world.builder.worldY = newSurfaceY;
      world.builder.vy = Math.max(world.builder.vy, 165);
      world.builder.onGround = false;
      world.builder.isJumping = true;
    }
    world.builder.row = Math.max(0, Math.min(WALL_ROWS - 1, Math.round(world.builder.worldY / TOWER_STEP_Y)));
  }

  return applied;
}

/**
 * Direct delivery helper used by Construtores interactions and unit tests.
 */
export function deliverHeroBricks(
  world: Tower2DWorldState,
  brickCount: number,
  _effectType?: GlobalGiftEffectType,
): number {
  return placeVehicleBricksOnTower(world, brickCount, undefined, true, undefined, true);
}

/**
 * Strict bottom-up grounded target selector: always returns the lowest incomplete row
 * whose supporting brick below is already solid (ZERO floating bricks).
 */
export function findNextBuilderTarget(
  world: Tower2DWorldState,
): { row: number; col: number; isRepair: boolean } | null {
  for (let row = 0; row < WALL_ROWS; row += 1) {
    let bestCol = -1;
    let bestDist = Infinity;
    let bestIsRepair = false;
    for (let col = 0; col < WALL_COLS; col += 1) {
      const cell = world.cells[row * WALL_COLS + col];
      if (cell.status === 'intact' || cell.status === 'rebuilding') continue;
      if (row > 0 && !isCellSolid(world, row - 1, col)) continue;
      const dist = Math.abs(col - world.builder.col);
      if (dist < bestDist) {
        bestDist = dist;
        bestCol = col;
        bestIsRepair = cell.status === 'destroyed' || cell.status === 'queued_repair';
      }
    }
    if (bestCol !== -1) {
      return { row, col: bestCol, isRepair: bestIsRepair };
    }
  }

  return null;
}

export function setBuilderControlMode(
  world: Tower2DWorldState,
  mode: BuilderControlMode,
): void {
  world.builder.controlMode = mode;
  world.builder.manualInputX = 0;
  world.builder.manualInputY = 0;
  world.builder.manualActionQueued = false;
  world.builder.jumpRequested = false;
  world.builder.moveCooldown = 0;
  world.builder.buildCooldown = 0;
}

export function setBuilderManualInput(
  world: Tower2DWorldState,
  dx: number,
  dy: number,
): void {
  world.builder.manualInputX = Math.max(-1, Math.min(1, Math.round(dx)));
  world.builder.manualInputY = Math.max(-1, Math.min(1, Math.round(dy)));
  if (world.builder.manualInputY > 0) {
    world.builder.jumpRequested = true;
  }
}

export function stepBuilderManualMove(
  world: Tower2DWorldState,
  dx: number,
  dy: number,
): void {
  const b = world.builder;
  const stepX = Math.max(-1, Math.min(1, Math.round(dx)));
  const stepY = Math.max(-1, Math.min(1, Math.round(dy)));
  if (stepX === 0 && stepY === 0) return;

  if (stepY > 0) {
    b.jumpRequested = true;
  }
  if (stepX !== 0) {
    b.facing = stepX > 0 ? 1 : -1;
    const nextCol = Math.max(0, Math.min(WALL_COLS - 1, b.col + stepX));
    const nextSurfaceY = getColumnSurfaceY(world, nextCol);
    if (nextSurfaceY > b.worldY + 2 && b.onGround) {
      const deltaH = Math.min(180, nextSurfaceY - b.worldY);
      b.vy = Math.max(335, Math.sqrt(2 * Math.abs(BUILDER_GRAVITY_2D) * (deltaH + 24)));
      b.onGround = false;
      b.isJumping = true;
      b.state = 'jumping';
    }
    b.col = nextCol;
    b.targetCol = nextCol;
    b.worldX = getBrickWorldPosition(0, nextCol).x;
    if (b.worldY < nextSurfaceY) {
      b.worldY = nextSurfaceY;
    }
    b.walkPhase += 0.9;
  }
}

export function triggerBuilderManualAction(world: Tower2DWorldState): boolean {
  world.builder.jumpRequested = true;
  return true;
}

export interface PlayableBombFieldBounds {
  minCol: number;
  maxCol: number;
  minVisibleRow: number;
  maxVisibleRow: number;
  playableCols: number[];
}

/**
 * Computes the exact playable bomb field bounds inside the tower and current viewport,
 * including ALL columns (0..WALL_COLS-1, left and right edges included) and visible built rows
 * so bombs distribute proportionally and adapt dynamically whenever viewport or tower dimensions change.
 */
export function getPlayableBombFieldBounds(world: Tower2DWorldState): PlayableBombFieldBounds {
  const playableCols: number[] = [];
  let maxStackRow = 0;

  for (let c = 0; c < WALL_COLS; c += 1) {
    const h = getColumnStackHeight(world, c);
    if (h > 0) {
      playableCols.push(c);
      if (h - 1 > maxStackRow) {
        maxStackRow = h - 1;
      }
    }
  }

  const safeW = Math.max(200, world.camera.viewportWidth || 960);
  const safeH = Math.max(120, world.camera.viewportHeight || 540);
  const safeZoom = Math.max(0.2, world.camera.zoom || 0.5);
  const { topHudSafePx, div4BottomPx } = getVerticalHudSafeInsets(safeW, safeH);

  // Convert visible game area boundaries (below Divisão 2 Rankings down to rodapé of Divisão 4) into world-Y bounds
  const worldTopY = world.camera.y + (safeH * 0.5 - topHudSafePx) / safeZoom;
  const worldBottomY = world.camera.y - (div4BottomPx - safeH * 0.5) / safeZoom;

  const rawMinRow = Math.floor((worldBottomY - TOWER_BASE_Y) / TOWER_STEP_Y);
  const rawMaxRow = Math.floor((worldTopY - TOWER_BASE_Y) / TOWER_STEP_Y);

  const clampedMaxBuiltRow = Math.max(0, Math.min(WALL_ROWS - 1, maxStackRow));
  const minVisibleRow = Math.max(0, Math.min(clampedMaxBuiltRow, rawMinRow));
  const maxVisibleRow = Math.max(minVisibleRow, Math.min(clampedMaxBuiltRow, rawMaxRow));

  return {
    minCol: playableCols.length > 0 ? playableCols[0] : 0,
    maxCol: playableCols.length > 0 ? playableCols[playableCols.length - 1] : WALL_COLS - 1,
    minVisibleRow,
    maxVisibleRow,
    playableCols,
  };
}

/**
 * Uniform 2D bomb drop target selector across the ENTIRE playable field —
 * covers all columns (0..WALL_COLS-1, explicitly including left/right edges) and all visible rows
 * (including all 4 corners: top-left, top-right, bottom-left, bottom-right) with equal probability,
 * strictly clamped inside playable bounds so bombs never land outside the playable area.
 */
export function chooseImpactTargetForVillain(
  world: Tower2DWorldState,
  rng: () => number = Math.random,
): { row: number; col: number } {
  const safeUnitRand = () => {
    const v = rng();
    if (!Number.isFinite(v)) return 0;
    return Math.max(0, Math.min(0.999999999, v));
  };

  const bounds = getPlayableBombFieldBounds(world);
  if (bounds.playableCols.length === 0) {
    const fallbackCol = Math.floor(safeUnitRand() * WALL_COLS);
    return {
      row: 0,
      col: Math.max(0, Math.min(WALL_COLS - 1, fallbackCol)),
    };
  }

  const colIdx = Math.floor(safeUnitRand() * bounds.playableCols.length);
  const col = bounds.playableCols[Math.max(0, Math.min(bounds.playableCols.length - 1, colIdx))];
  const colTopRow = Math.max(0, Math.min(WALL_ROWS - 1, getColumnStackHeight(world, col) - 1));
  const minRow = Math.max(0, Math.min(colTopRow, bounds.minVisibleRow));
  const maxRow = Math.max(minRow, Math.min(colTopRow, bounds.maxVisibleRow));
  const rowSpan = maxRow - minRow + 1;
  const row = minRow + Math.floor(safeUnitRand() * rowSpan);

  return {
    row: Math.max(0, Math.min(colTopRow, row)),
    col: Math.max(0, Math.min(WALL_COLS - 1, col)),
  };
}

/**
 * Low perch height directly ON TOP of the brick slot so the Drone sits right over the brick
 * like a second builder character laying each brick in sequence (never dropping bricks from high in the air).
 */
function getDronePerchClearance(sizeScale = 1.0): number {
  return BRICK_HEIGHT_2D * 0.5 + 11 * sizeScale;
}

function getCinematicDurationsForOrder(order: DroneQueueOrder): {
  enterDuration: number;
  executeDuration: number;
  departDuration: number;
} {
  if (order.kind === 'ice_bomb' || order.kind === 'energy_capsule') {
    return { enterDuration: 0.75, executeDuration: 0.65, departDuration: 0.4 };
  }

  // Construtores Drone: tempo exato por tijolo conforme BRICK_PLACEMENT_TIMING_TABLE
  if (order.kind === 'vehicle') {
    const timing = getBrickPlacementTimingForCount(order.brickCount);
    return {
      enterDuration: Math.min(0.28, Math.max(0.08, timing.totalSec * 0.22)),
      executeDuration: timing.totalSec,
      departDuration: 0.34,
    };
  }

  // Destruidores Bomb: queda rápida até o tijolo e detonação imediata ao contato
  return {
    enterDuration: 0.11,
    executeDuration: BOMB_FUSE_AFTER_CONTACT_SEC,
    departDuration: 0.08,
  };
}

function spawnActiveDroneFromOrder(
  world: Tower2DWorldState,
  order: DroneQueueOrder,
  spawnSlotIndex = 0,
): ActiveDrone2D {
  const isHero = order.team === 'builders';
  const isVehicle = order.kind === 'vehicle';
  const formationSlot = (world.nextEntityId + spawnSlotIndex) % MAX_ACTIVE_DRONES;
  const brickTiming = isVehicle ? getBrickPlacementTimingForCount(order.brickCount) : null;

  // Collect already-targeted cells of active drones so simultaneous drones pick adjacent columns naturally
  const reservedKeys = new Set<number>();
  if (isVehicle) {
    for (const active of world.activeDrones) {
      if (active.kind === 'vehicle' && active.phase !== 'departing') {
        reservedKeys.add(active.targetRow * WALL_COLS + active.targetCol);
      }
    }
  }

  let target: { row: number; col: number };
  if (isVehicle) {
    const nextSlot = peekNextGroundedBuildCell(world, reservedKeys);
    target = { row: nextSlot.row, col: nextSlot.col };
  } else if (isHero) {
    target = {
      row: Math.max(0, Math.min(WALL_ROWS - 1, world.highestRowBuilt)),
      col: order.preferredCol ?? (formationSlot % WALL_COLS),
    };
  } else if (order.preferredCol !== undefined && getColumnStackHeight(world, order.preferredCol) > 0) {
    const safeCol = Math.max(0, Math.min(WALL_COLS - 1, Math.round(order.preferredCol)));
    const h = getColumnStackHeight(world, safeCol);
    const maxColRow = Math.max(0, Math.min(WALL_ROWS - 1, h - 1));
    const safeRow =
      order.preferredRow !== undefined
        ? Math.max(0, Math.min(maxColRow, Math.round(order.preferredRow)))
        : maxColRow;
    target = { row: safeRow, col: safeCol };
  } else {
    target = chooseImpactTargetForVillain(world);
  }

  const tPos = getBrickWorldPosition(target.row, target.col);
  const sideSign = isHero ? -1 : 1;
  const perchClearance = getDronePerchClearance(order.sizeScale);
  const laneAltOffset = ((formationSlot % 4) - 1.5) * 12;

  // Enter smoothly from slightly outside the tower edge for drones; keep bomb drop startX strictly inside playable field bounds
  const droneEntrySide = formationSlot % 2 === 0 ? -1 : 1;
  const playableHalfW = TOWER_WORLD_WIDTH * 0.48;
  const bombStartJitterX = (Math.random() - 0.5) * (BRICK_WIDTH_2D * 0.6);
  const startX = isVehicle
    ? droneEntrySide * (TOWER_WORLD_WIDTH * 0.56)
    : order.kind === 'ice_bomb'
      ? Math.max(-playableHalfW, Math.min(playableHalfW, tPos.x + sideSign * 110))
      : Math.max(-playableHalfW, Math.min(playableHalfW, tPos.x + bombStartJitterX));

  const startY =
    order.kind === 'ice_bomb' || order.kind === 'bomb_drop'
      ? tPos.y + 135 + (formationSlot % 4) * 16
      : tPos.y + perchClearance + 42 + Math.abs(laneAltOffset);

  const targetX = tPos.x;
  const targetY =
    order.kind === 'vehicle'
      ? tPos.y + perchClearance
      : order.kind === 'energy_capsule'
        ? tPos.y + 72
        : getColumnStackHeight(world, target.col) > 0
          ? tPos.y + BRICK_HEIGHT_2D * 0.5 + 8 * order.sizeScale
          : 12 * order.sizeScale;

  const exitX = -droneEntrySide * (TOWER_WORLD_WIDTH * 0.64);
  const exitY = tPos.y + perchClearance + 64 + Math.abs(laneAltOffset) * 0.5;

  const { enterDuration, executeDuration, departDuration } = getCinematicDurationsForOrder(order);

  // ZERO stagger delay: simultaneous events launch immediately together!
  const spawnDelaySec = 0;

  return {
    id: order.id,
    team: order.team,
    kind: order.kind,
    spriteKey: order.spriteKey,
    viewerId: order.viewerId,
    viewerName: order.viewerName,
    viewerAvatar: order.viewerAvatar,
    giftName: order.giftName,
    interactionLabel: order.interactionLabel,
    giftImageUrl: order.giftImageUrl,
    brickCount: order.brickCount,
    bricksAppliedSoFar: 0,
    sizeScale: order.sizeScale,
    brickIntervalSec: brickTiming ? brickTiming.perBrickSec : DRONE_BRICK_INTERVAL_SEC,
    brickPlaceTimer: 0,
    effectType: order.effectType,
    droneSpeed: order.droneSpeed,
    entryAnimation: order.entryAnimation,
    executionDurationSec: order.executionDurationSec,
    actionIntensity: order.actionIntensity,
    phase: 'entering',
    phaseTime: 0,
    spawnDelaySec,
    formationSlot,
    enterDuration,
    executeDuration,
    departDuration,
    startX,
    startY,
    targetX,
    targetY,
    exitX,
    exitY,
    x: startX,
    y: startY,
    facing: startX <= targetX ? 1 : -1,
    tiltRad: 0,
    targetRow: target.row,
    targetCol: target.col,
    actionExecuted: false,
  };
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - (1 - c) ** 3;
}

function easeInOutSine(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return -(Math.cos(Math.PI * c) - 1) / 2;
}

function easeGravityDrop(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 0.25 * c + 0.75 * c * c;
}

function refreshBombSurfaceTarget(world: Tower2DWorldState, d: ActiveDrone2D): void {
  let stackH = getColumnStackHeight(world, d.targetCol);
  if (stackH <= 0 && world.activeBlocksCount > 0) {
    const nextTarget = chooseImpactTargetForVillain(world);
    d.targetCol = nextTarget.col;
    d.targetRow = nextTarget.row;
    stackH = getColumnStackHeight(world, d.targetCol);
  }
  const topRow = stackH > 0 ? Math.max(0, Math.min(WALL_ROWS - 1, stackH - 1)) : 0;
  const clampedRow = Math.max(0, Math.min(topRow, d.targetRow));
  const pos = getBrickWorldPosition(clampedRow, d.targetCol);
  d.targetRow = clampedRow;
  d.targetX = pos.x;
  d.targetY =
    stackH > 0
      ? pos.y + BRICK_HEIGHT_2D * 0.5 + 8 * d.sizeScale
      : 12 * d.sizeScale;
}

function stepBombSalvos(
  world: Tower2DWorldState,
  dt: number,
  callbacks?: StepTowerWorldCallbacks,
): void {
  for (let i = world.activeBombSalvos.length - 1; i >= 0; i -= 1) {
    const salvo = world.activeBombSalvos[i];

    // Strict cutoff: once the salvo's time window expires, ZERO additional bombs can be released!
    if (salvo.elapsedSec > salvo.totalSec + 1e-6) {
      world.activeBombSalvos.splice(i, 1);
      continue;
    }

    const nextElapsed = salvo.elapsedSec + dt;
    const cappedTime = Math.min(nextElapsed, salvo.totalSec);
    const targetReleased =
      cappedTime >= salvo.totalSec - 1e-6
        ? salvo.bombsTotal
        : Math.min(
            salvo.bombsTotal,
            Math.max(
              1,
              Math.floor((cappedTime / Math.max(0.01, salvo.totalSec)) * (salvo.bombsTotal - 1)) + 1,
            ),
          );

    const toReleaseNow = Math.max(0, targetReleased - salvo.bombsReleased);
    for (let k = 0; k < toReleaseNow; k += 1) {
      const remainingBombs = Math.max(1, salvo.bombsTotal - salvo.bombsReleased);
      const bombDamage = Math.max(
        1,
        Math.min(salvo.blocksRemaining, Math.ceil(salvo.blocksRemaining / remainingBombs)),
      );
      salvo.bombsReleased += 1;
      salvo.blocksRemaining = Math.max(0, salvo.blocksRemaining - bombDamage);

      // Never release or detonate bombs into empty air when no solid bricks remain
      if (world.activeBlocksCount <= 0) {
        continue;
      }

      const target =
        salvo.preferredCol !== undefined && getColumnStackHeight(world, salvo.preferredCol) > 0
          ? {
              row: Math.max(0, getColumnStackHeight(world, salvo.preferredCol) - 1),
              col: salvo.preferredCol,
            }
          : chooseImpactTargetForVillain(world);

      if (world.activeDrones.length < MAX_ACTIVE_DRONES) {
        const order: DroneQueueOrder = {
          id: `${salvo.id}-b-${salvo.bombsReleased}`,
          team: 'destroyers',
          kind: 'bomb_drop',
          spriteKey: resolveBombSpriteForBricks(salvo.totalBlocks, salvo.effectType),
          viewerId: salvo.viewerId,
          viewerName: salvo.viewerName,
          viewerAvatar: salvo.viewerAvatar,
          giftName: salvo.giftName,
          interactionLabel: 'Bomba',
          giftImageUrl: salvo.giftImageUrl,
          brickCount: bombDamage,
          sizeScale: salvo.sizeScale,
          effectType: salvo.effectType,
          droneSpeed: 1.5,
          entryAnimation: 'dive',
          executionDurationSec: BOMB_FUSE_AFTER_CONTACT_SEC,
          actionIntensity: salvo.actionIntensity,
          priority: 60,
          enqueuedAt: world.worldTime,
          sourceKind: 'gift',
          preferredCol: target.col,
          preferredRow: target.row,
        };
        const spawned = spawnActiveDroneFromOrder(world, order, salvo.bombsReleased);
        world.activeDrones.push(spawned);
      } else {
        // High-rate mega-salvos stay exact inside totalSec without stalling or exploding air
        const affected = applyLocalizedBombDamage(
          world,
          bombDamage,
          target.row,
          target.col,
          salvo.actionIntensity,
          'explosion',
          salvo.sizeScale,
        );
        if (salvo.bombsReleased % 6 === 1 || salvo.bombsReleased === salvo.bombsTotal) {
          callbacks?.onDroneExecuted?.(
            {
              id: `${salvo.id}-b-${salvo.bombsReleased}`,
              team: 'destroyers',
              kind: 'bomb_drop',
              spriteKey: resolveBombSpriteForBricks(salvo.totalBlocks, salvo.effectType),
              viewerId: salvo.viewerId,
              viewerName: salvo.viewerName,
              viewerAvatar: salvo.viewerAvatar,
              giftName: salvo.giftName,
              interactionLabel: 'Bomba',
              giftImageUrl: salvo.giftImageUrl,
              brickCount: bombDamage,
              bricksAppliedSoFar: bombDamage,
              sizeScale: salvo.sizeScale,
              brickIntervalSec: DRONE_BRICK_INTERVAL_SEC,
              brickPlaceTimer: 0,
              effectType: salvo.effectType,
              droneSpeed: 1.5,
              entryAnimation: 'dive',
              executionDurationSec: BOMB_FUSE_AFTER_CONTACT_SEC,
              actionIntensity: salvo.actionIntensity,
              phase: 'executing',
              phaseTime: 0,
              spawnDelaySec: 0,
              formationSlot: salvo.bombsReleased % MAX_ACTIVE_DRONES,
              enterDuration: 0,
              executeDuration: 0,
              departDuration: 0,
              startX: 0,
              startY: 0,
              targetX: 0,
              targetY: 0,
              exitX: 0,
              exitY: 0,
              x: 0,
              y: 0,
              facing: 1,
              tiltRad: 0,
              targetRow: target.row,
              targetCol: target.col,
              actionExecuted: true,
            },
            affected,
          );
        }
      }
    }

    salvo.elapsedSec = nextElapsed;
    if (salvo.elapsedSec >= salvo.totalSec - 1e-6 || salvo.bombsReleased >= salvo.bombsTotal) {
      world.activeBombSalvos.splice(i, 1);
    }
  }
}

function stepDrones(
  world: Tower2DWorldState,
  dt: number,
  callbacks?: StepTowerWorldCallbacks,
): void {
  // ZERO queueing: spawn ALL incoming drones & bombs immediately so simultaneous gifts run together!
  let spawnedThisTick = 0;
  while (world.activeDrones.length < MAX_ACTIVE_DRONES && world.droneQueue.length > 0) {
    const candidate = world.droneQueue.shift()!;
    const activeDrone = spawnActiveDroneFromOrder(world, candidate, spawnedThisTick);
    world.activeDrones.push(activeDrone);
    spawnedThisTick += 1;
  }

  const activeCount = world.activeDrones.length;
  const sparkChanceScale = activeCount > 6 ? 0.28 : 0.85;

  // Track cells reserved by other active drones during this tick so concurrent drones spread cleanly
  const reservedBuildCells = new Set<number>();
  for (const ad of world.activeDrones) {
    if (ad.kind === 'vehicle' && ad.phase !== 'departing') {
      reservedBuildCells.add(ad.targetRow * WALL_COLS + ad.targetCol);
    }
  }

  for (let i = world.activeDrones.length - 1; i >= 0; i -= 1) {
    const d = world.activeDrones[i];

    if (d.spawnDelaySec > 0) {
      d.spawnDelaySec = Math.max(0, d.spawnDelaySec - dt);
      if (d.kind === 'bomb_drop') {
        refreshBombSurfaceTarget(world, d);
      }
      continue;
    }

    d.phaseTime += dt;

    if (
      world.buildSparks.length < MAX_BUILD_SPARKS - 12 &&
      Math.random() < (d.kind === 'bomb_drop' ? 0.36 : 0.22) * sparkChanceScale
    ) {
      const trailColor =
        d.kind === 'ice_bomb'
          ? '#7DD3FC'
          : d.kind === 'energy_capsule'
            ? '#67F3FF'
            : d.team === 'builders'
              ? '#38BDF8'
              : '#FF6B1A';
      emitBuildSparks(world, d.x - d.facing * 8, d.y + 2, trailColor, 1);
    }

    if (d.phase === 'entering') {
      if (d.kind === 'bomb_drop') {
        refreshBombSurfaceTarget(world, d);
        if (world.activeBlocksCount <= 0 || getColumnStackHeight(world, d.targetCol) <= 0) {
          // No solid bricks remain — cancel falling bomb instead of exploding empty air
          world.activeDrones.splice(i, 1);
          continue;
        }
      } else if (d.kind === 'vehicle') {
        // Keep targeting a valid grounded brick slot right on the wall frontier
        const curIdx = d.targetRow * WALL_COLS + d.targetCol;
        const curCell = world.cells[curIdx];
        const stillValid =
          curCell &&
          curCell.status !== 'intact' &&
          curCell.status !== 'rebuilding' &&
          (d.targetRow === 0 || isCellSolid(world, d.targetRow - 1, d.targetCol));
        if (!stillValid) {
          reservedBuildCells.delete(curIdx);
          const nextSlot = peekNextGroundedBuildCell(world, reservedBuildCells);
          d.targetRow = nextSlot.row;
          d.targetCol = nextSlot.col;
          reservedBuildCells.add(d.targetRow * WALL_COLS + d.targetCol);
        }
        const slotPos = getBrickWorldPosition(d.targetRow, d.targetCol);
        d.targetX = slotPos.x;
        d.targetY = slotPos.y + getDronePerchClearance(d.sizeScale);
      }

      const prevX = d.x;
      const prevY = d.y;
      if (d.kind === 'bomb_drop') {
        const rawP = Math.min(1, d.phaseTime / Math.max(0.04, d.enterDuration));
        const horizP = easeInOutSine(rawP);
        const vertP = easeGravityDrop(rawP);
        d.x = d.startX + (d.targetX - d.startX) * horizP;
        const interpY = d.startY + (d.targetY - d.startY) * vertP;
        const dropFollowY = d.y - 1900 * dt;
        d.y = Math.max(d.targetY, Math.min(interpY, Math.max(dropFollowY, d.targetY)));
        const vx = (d.x - prevX) / Math.max(0.004, dt);
        const vy = (d.y - prevY) / Math.max(0.004, dt);
        d.facing = vx >= -1 ? 1 : -1;
        d.tiltRad = Math.max(-0.26, Math.min(0.26, (d.targetX - d.x) * 0.0035 - vy * 0.00035));

        if (d.phaseTime >= d.enterDuration && d.y <= d.targetY + 6) {
          d.phase = 'executing';
          d.phaseTime = 0;
          d.brickPlaceTimer = 0;
          d.x = d.targetX;
          d.y = d.targetY;
          d.tiltRad = 0;
        }
      } else {
        const rawP = Math.min(1, d.phaseTime / d.enterDuration);
        const horizP = easeOutCubic(rawP);
        const vertP = easeInOutSine(rawP);
        const entryEndX = d.targetX;
        const spiralOffset =
          d.entryAnimation === 'spiral' ? Math.sin(horizP * Math.PI * 2.0) * (1 - horizP) * 28 : 0;
        const flightArc = Math.sin(horizP * Math.PI) * 10;

        d.x = d.startX + (entryEndX - d.startX) * horizP + spiralOffset;
        d.y = d.startY + (d.targetY - d.startY) * vertP + flightArc;
        const vx = (d.x - prevX) / Math.max(0.004, dt);
        d.facing = vx >= -1 ? 1 : -1;
        d.tiltRad = Math.max(-0.16, Math.min(0.16, vx * 0.00075));

        if (d.phaseTime >= d.enterDuration) {
          d.phase = 'executing';
          d.phaseTime = 0;
          d.brickPlaceTimer = 0;
          d.x = entryEndX;
          d.y = d.targetY;
          d.tiltRad = 0;
        }
      }
    } else if (d.phase === 'executing') {
      if (d.kind === 'vehicle') {
        // Perched directly ON TOP of each brick, laying bricks strictly per BRICK_PLACEMENT_TIMING_TABLE
        const perchClearance = getDronePerchClearance(d.sizeScale);
        const curIdx = d.targetRow * WALL_COLS + d.targetCol;
        const curCell = world.cells[curIdx];
        const curValid =
          curCell &&
          curCell.status !== 'intact' &&
          curCell.status !== 'rebuilding' &&
          (d.targetRow === 0 || isCellSolid(world, d.targetRow - 1, d.targetCol));

        if (!curValid) {
          reservedBuildCells.delete(curIdx);
          const nextSlot = peekNextGroundedBuildCell(world, reservedBuildCells);
          d.targetRow = nextSlot.row;
          d.targetCol = nextSlot.col;
          reservedBuildCells.add(d.targetRow * WALL_COLS + d.targetCol);
        }

        const slotPos = getBrickWorldPosition(d.targetRow, d.targetCol);
        const gentleBob = Math.sin(d.phaseTime * 7.5 + d.formationSlot) * 2.2;
        const desiredX = slotPos.x;
        const desiredY = slotPos.y + perchClearance + gentleBob;

        const prevX = d.x;
        const smooth = 1 - Math.exp(-16 * dt);
        d.x += (desiredX - d.x) * smooth;
        d.y += (desiredY - d.y) * smooth;
        const dx = d.x - prevX;
        if (Math.abs(desiredX - prevX) > 1.5) {
          d.facing = desiredX >= prevX ? 1 : -1;
        } else {
          d.facing = d.targetRow % 2 === 0 ? 1 : -1;
        }
        d.tiltRad = Math.max(-0.14, Math.min(0.14, (dx / Math.max(0.004, dt)) * 0.00065));

        const brickInterval = Math.max(0.0015, d.brickIntervalSec || DRONE_BRICK_INTERVAL_SEC);
        d.brickPlaceTimer += dt;
        while (
          d.brickPlaceTimer >= brickInterval - 1e-6 &&
          d.bricksAppliedSoFar < d.brickCount
        ) {
          d.brickPlaceTimer = Math.max(0, d.brickPlaceTimer - brickInterval);

          // Ensure current target cell is still unbuilt & grounded right before placing
          const placeIdx = d.targetRow * WALL_COLS + d.targetCol;
          const placeCell = world.cells[placeIdx];
          const canPlaceHere =
            placeCell &&
            placeCell.status !== 'intact' &&
            placeCell.status !== 'rebuilding' &&
            (d.targetRow === 0 || isCellSolid(world, d.targetRow - 1, d.targetCol));

          let placeRow = d.targetRow;
          let placeCol = d.targetCol;
          if (!canPlaceHere) {
            reservedBuildCells.delete(placeIdx);
            const refreshed = peekNextGroundedBuildCell(world, reservedBuildCells);
            placeRow = refreshed.row;
            placeCol = refreshed.col;
          } else {
            reservedBuildCells.delete(placeIdx);
          }

          placeDroneSingleBrickAt(world, placeRow, placeCol, {
            id: d.viewerId,
            name: d.viewerName,
            avatar: d.viewerAvatar,
          });
          d.bricksAppliedSoFar += 1;

          // Immediately select the next adjacent grounded brick so the drone glides smoothly onto it
          if (d.bricksAppliedSoFar < d.brickCount) {
            const nextSlot = peekNextGroundedBuildCell(world, reservedBuildCells);
            d.targetRow = nextSlot.row;
            d.targetCol = nextSlot.col;
            reservedBuildCells.add(d.targetRow * WALL_COLS + d.targetCol);
          }
        }

        if (d.bricksAppliedSoFar >= d.brickCount) {
          reservedBuildCells.delete(d.targetRow * WALL_COLS + d.targetCol);
          if (!d.actionExecuted) {
            d.actionExecuted = true;
            emitFloatingCallout(
              world,
              d.x,
              d.y + 22,
              `+${d.brickCount.toLocaleString('pt-BR')}`,
              '#34D399',
              d.brickCount >= 420 ? 1.25 : 1.05,
            );
            callbacks?.onDroneExecuted?.(d, d.bricksAppliedSoFar);
          }
          d.targetX = d.x;
          d.targetY = d.y;
          d.exitX = (d.facing >= 0 ? 1 : -1) * (TOWER_WORLD_WIDTH * 0.64);
          d.exitY = d.y + 56;
          d.phase = 'departing';
          d.phaseTime = 0;
        }
      } else if (d.kind === 'bomb_drop') {
        refreshBombSurfaceTarget(world, d);
        if (world.activeBlocksCount <= 0 || getColumnStackHeight(world, d.targetCol) <= 0) {
          // Tower has zero bricks left — remove bomb cleanly instead of exploding in air
          world.activeDrones.splice(i, 1);
          continue;
        }
        if (d.y > d.targetY + BRICK_HEIGHT_2D * 0.75) {
          // Bricks beneath were broken by an earlier bomb: resume fast drop to solid brick surface!
          d.phase = 'entering';
          d.phaseTime = d.enterDuration;
          continue;
        }

        const fuseP = Math.min(1, d.phaseTime / Math.max(0.01, d.executeDuration));
        const trembleAmp = 0.8 + fuseP * 2.0;
        d.x = d.targetX + Math.sin(d.phaseTime * 44 + d.formationSlot) * trembleAmp;
        d.y = d.targetY;
        d.tiltRad = Math.sin(d.phaseTime * 40 + d.formationSlot) * 0.14 * fuseP;
        if (d.phaseTime >= d.executeDuration - 1e-6) {
          if (!d.actionExecuted) {
            d.actionExecuted = true;
            const affected = applyLocalizedBombDamage(
              world,
              d.brickCount,
              d.targetRow,
              d.targetCol,
              d.actionIntensity,
              'explosion',
              d.sizeScale,
            );
            callbacks?.onDroneExecuted?.(d, affected);
          }
          world.activeDrones.splice(i, 1);
          continue;
        }
      } else if (d.kind === 'ice_bomb') {
        d.x = d.targetX + Math.sin(d.phaseTime * 42) * 2.5;
        d.y = d.targetY + Math.cos(d.phaseTime * 38) * 2;
        if (!d.actionExecuted && d.phaseTime >= d.executeDuration * 0.35) {
          d.actionExecuted = true;
          if (world.iceSlowTimer <= 0) {
            world.iceSlowTimer = world.iceSlowDurationSec || SPECIAL_EFFECT_DURATION_SEC;
          }
          const affected =
            d.brickCount > 0
              ? applyLocalizedBombDamage(
                  world,
                  d.brickCount,
                  d.targetRow,
                  d.targetCol,
                  d.actionIntensity,
                  'ice',
                  d.sizeScale,
                )
              : 0;
          if (d.brickCount <= 0) {
            if (world.explosions.length < MAX_EXPLOSIONS) {
              world.explosions.push({
                id: `exp-${world.nextEntityId++}`,
                kind: 'ice',
                x: d.x,
                y: d.y,
                age: 0,
                duration: 1.05,
                intensity: 6,
                sizeScale: 1.0,
                colorHex: '#38BDF8',
                seed: (world.nextEntityId * 137) % 997,
              });
            }
            emitFloatingCallout(
              world,
              d.x,
              d.y + 26,
              `LENTIDÃO -50% • ${Math.round(world.iceSlowDurationSec || SPECIAL_EFFECT_DURATION_SEC)}s`,
              '#BAE6FD',
              1.1,
            );
          }
          emitBuildSparks(world, d.x, d.y, '#7DD3FC', 10);
          callbacks?.onPowerupActivated?.('ice');
          callbacks?.onDroneExecuted?.(d, affected);
        }
        if (d.phaseTime >= d.executeDuration) {
          world.activeDrones.splice(i, 1);
          continue;
        }
      } else {
        d.y = d.targetY + Math.sin(d.phaseTime * 8) * 6;
        if (!d.actionExecuted && d.phaseTime >= d.executeDuration * 0.35) {
          d.actionExecuted = true;
          if (world.energyBoostTimer <= 0) {
            world.energyBoostTimer = world.energyBoostDurationSec || SPECIAL_EFFECT_DURATION_SEC;
          }
          const builtCount =
            d.brickCount > 0
              ? placeVehicleBricksOnTower(
                  world,
                  d.brickCount,
                  { id: d.viewerId, name: d.viewerName, avatar: d.viewerAvatar },
                  false,
                  { x: d.x, y: d.y },
                  true,
                )
              : 0;
          if (world.explosions.length < MAX_EXPLOSIONS) {
            world.explosions.push({
              id: `exp-${world.nextEntityId++}`,
              kind: 'energy',
              x: d.x,
              y: d.y,
              age: 0,
              duration: 1.05,
              intensity: 6,
              sizeScale: 1.0,
              colorHex: '#22D3EE',
              seed: (world.nextEntityId * 137) % 997,
            });
          }
          emitBuildSparks(world, d.x, d.y, '#22D3EE', 10);
          emitFloatingCallout(
            world,
            d.x,
            d.y + 26,
            `VELOCIDADE +50% • ${Math.round(world.energyBoostDurationSec || SPECIAL_EFFECT_DURATION_SEC)}s`,
            '#67F3FF',
            1.1,
          );
          callbacks?.onPowerupActivated?.('energy');
          callbacks?.onDroneExecuted?.(d, builtCount);
        }
        if (d.phaseTime >= d.executeDuration) {
          d.phase = 'departing';
          d.phaseTime = 0;
        }
      }
    } else {
      const p = easeInOutSine(d.phaseTime / d.departDuration);
      const prevX = d.x;
      d.x = d.targetX + (d.exitX - d.targetX) * p;
      d.y = d.targetY + (d.exitY - d.targetY) * p;
      d.facing = d.x >= prevX ? 1 : -1;
      d.tiltRad = Math.max(-0.16, Math.min(0.16, ((d.x - prevX) / Math.max(0.004, dt)) * 0.0007));
      if (d.phaseTime >= d.departDuration) {
        world.activeDrones.splice(i, 1);
      }
    }
  }
}

/**
 * Builder character places or repairs a single grounded brick (ZERO floating bricks!).
 * Immediately hops builder onto the TOP of the newly placed brick so he is NEVER inside it.
 * Does NOT increment totalBuiltBricks / buildersPower (live-only scoring!).
 */
function commitBrickBuildAt(
  world: Tower2DWorldState,
  row: number,
  col: number,
  callbacks?: StepTowerWorldCallbacks,
): boolean {
  if (row < 0 || row >= WALL_ROWS || col < 0 || col >= WALL_COLS) return false;
  // Strictly enforce zero floating bricks: row === 0 OR brick directly underneath is solid!
  if (row > 0 && !isCellSolid(world, row - 1, col)) return false;

  const cell = world.cells[getCellIndex(row, col)];
  if (cell.status === 'intact' || cell.status === 'rebuilding') {
    return false;
  }

  const isRepair = cell.status === 'destroyed' || cell.status === 'queued_repair';
  cell.status = 'rebuilding';
  cell.rebuildProgress = 0.2;
  cell.updatedAt = Date.now();
  world.builder.hammerSwingPhase = 0.01;
  world.gridVersion += 1;

  const pos = getBrickWorldPosition(row, col);
  const stage = getStageForRow(row, world.stages);
  emitBuildSparks(world, pos.x, pos.y + 4, stage.borderColor, 7);

  recalculateTowerMetrics(world);

  // Immediately hop the builder ON TOP of the newly placed brick (NEVER inside!)
  const newTopY = TOWER_BASE_Y + (row + 1) * TOWER_STEP_Y;
  const builderCol = getColumnAtWorldX(world.builder.worldX);
  if (builderCol === col && world.builder.worldY < newTopY) {
    world.builder.worldY = newTopY;
    world.builder.vy = Math.max(world.builder.vy, 175);
    world.builder.onGround = false;
    world.builder.isJumping = true;
    world.builder.state = 'jumping';
  }

  callbacks?.onBrickBuilt?.(row, col, isRepair);
  return true;
}

function tryManualAutoBuildAtColumn(
  world: Tower2DWorldState,
  col: number,
  callbacks?: StepTowerWorldCallbacks,
): boolean {
  if (world.matchPhase === 'victory') return false;
  const h = getColumnStackHeight(world, col);
  if (h >= WALL_ROWS) return false;
  const topSlot = world.cells[getCellIndex(h, col)];
  const isCraterSlot = topSlot.status === 'destroyed' || topSlot.status === 'queued_repair';
  const minH = getMinColumnStackHeight(world);
  // Allow building either inside a damaged bomb crater or along the lowest incomplete row
  if (!isCraterSlot && h > minH) return false;
  return commitBrickBuildAt(world, h, col, callbacks);
}

function stepRebuildingCells(world: Tower2DWorldState, dt: number): void {
  let changed = false;
  for (let i = 0; i < WALL_TOTAL_BLOCKS; i += 1) {
    const cell = world.cells[i];
    if (cell.status === 'rebuilding') {
      cell.rebuildProgress = Math.min(1, cell.rebuildProgress + dt * 4.5);
      changed = true;
      if (cell.rebuildProgress >= 1) {
        cell.status = 'intact';
        cell.rebuildProgress = 1;
      }
    }
  }
  if (changed) {
    world.gridVersion += 1;
    recalculateTowerMetrics(world);
  }
}

function stepBuilderSubstep(
  world: Tower2DWorldState,
  subDt: number,
  realSubDt: number,
  callbacks?: StepTowerWorldCallbacks,
): void {
  const b = world.builder;

  const prevWorldX = b.worldX;
  const wasOnGround = b.onGround;
  const prevVy = b.vy;

  if (b.hammerSwingPhase > 0) {
    // Smooth expressive pickaxe swing: crisp anticipation -> fast strike -> natural follow-through
    b.hammerSwingPhase += subDt * 3.5;
    if (b.hammerSwingPhase >= 1) {
      b.hammerSwingPhase = 0;
    }
  }

  // Smooth spring blend between casual shoulder-carry pickaxe and active hammering stance
  const swingTarget = b.hammerSwingPhase > 0 ? 1 : 0;
  const swingLerp = Math.min(1, subDt * (swingTarget > b.swingBlend ? 22 : 10));
  b.swingBlend += (swingTarget - b.swingBlend) * swingLerp;

  // Exponential decay of landing squash-and-stretch impulse
  b.landingSquash = Math.max(0, b.landingSquash * Math.exp(-subDt * 13));

  b.moveCooldown = Math.max(0, b.moveCooldown - subDt);
  b.buildCooldown = Math.max(0, b.buildCooldown - subDt);

  const minWorldX = getBrickWorldPosition(0, 0).x;
  const maxWorldX = getBrickWorldPosition(0, WALL_COLS - 1).x;

  let moveDir: -1 | 0 | 1 = 0;
  let autoTarget: { row: number; col: number; isRepair: boolean } | null = null;

  if (world.matchPhase === 'victory') {
    b.state = 'celebrating';
    b.walkPhase += subDt * 6;
  } else if (b.controlMode === 'manual') {
    moveDir = b.manualInputX > 0 ? 1 : b.manualInputX < 0 ? -1 : 0;
    if ((b.jumpRequested || b.manualInputY > 0) && b.onGround) {
      b.vy = 345;
      b.onGround = false;
      b.isJumping = true;
      b.jumpRequested = false;
      b.state = 'jumping';
    } else {
      b.jumpRequested = false;
    }
  } else {
    // MODO AUTOMÁTICO: caminha sobre os blocos, pula blocos colocados e constrói de baixo para cima
    autoTarget = findNextBuilderTarget(world);
    if (!autoTarget) {
      b.state = 'celebrating';
      b.walkPhase += subDt * 6;
    } else {
      b.focusMode = autoTarget.isRepair ? 'repair' : 'climb';
      b.targetRow = autoTarget.row;
      b.targetCol = autoTarget.col;
      const targetPosX = getBrickWorldPosition(autoTarget.row, autoTarget.col).x;
      const dx = targetPosX - b.worldX;
      if (Math.abs(dx) > 4) {
        moveDir = dx > 0 ? 1 : -1;
      } else {
        b.worldX = targetPosX;
        moveDir = 0;
        if (b.onGround && b.buildCooldown <= 0) {
          if (commitBrickBuildAt(world, autoTarget.row, autoTarget.col, callbacks)) {
            b.buildCooldown = 0.24;
          }
        }
      }
    }
  }

  // Horizontal movement + automatic JUMP whenever approaching a taller placed brick!
  if (moveDir !== 0) {
    b.facing = moveDir;
    const walkSpeed = BUILDER_BASE_WALK_SPEED;
    const prevCol = getColumnAtWorldX(b.worldX);
    let proposedX = Math.max(minWorldX, Math.min(maxWorldX, b.worldX + moveDir * walkSpeed * subDt));

    // Prevent overshooting target in Auto mode
    if (autoTarget) {
      const targetPosX = getBrickWorldPosition(autoTarget.row, autoTarget.col).x;
      if ((moveDir > 0 && proposedX > targetPosX) || (moveDir < 0 && proposedX < targetPosX)) {
        proposedX = targetPosX;
      }
    }

    // Check leading foot column for a taller placed brick obstacle
    const leadX = Math.max(minWorldX, Math.min(maxWorldX, proposedX + moveDir * (TOWER_STEP_X * 0.34)));
    const aheadCol = getColumnAtWorldX(leadX);
    const aheadSurfaceY = getColumnSurfaceY(world, aheadCol);

    if (aheadSurfaceY > b.worldY + 2) {
      // Placed brick ahead! Jump up cleanly over/onto any placed brick height!
      if (b.onGround) {
        const deltaH = Math.min(WALL_ROWS * TOWER_STEP_Y, Math.max(0, aheadSurfaceY - b.worldY));
        b.vy = Math.max(345, Math.sqrt(2 * Math.abs(BUILDER_GRAVITY_2D) * (deltaH + 36)));
        b.onGround = false;
        b.isJumping = true;
        b.state = 'jumping';
      }
      // Do not clip sideways through the brick wall while feet are still below its top lip
      if (b.worldY >= aheadSurfaceY - 6) {
        b.worldX = proposedX;
      } else {
        const brickCenterX = getBrickWorldPosition(0, aheadCol).x;
        const wallEdgeX = brickCenterX - moveDir * (TOWER_STEP_X * 0.52);
        b.worldX =
          moveDir > 0
            ? Math.max(b.worldX, Math.min(proposedX, wallEdgeX))
            : Math.min(b.worldX, Math.max(proposedX, wallEdgeX));
      }
    } else {
      b.worldX = proposedX;
    }

    const stepDist = Math.abs(b.worldX - prevWorldX);
    b.walkPhase += Math.max(subDt * 6.5, stepDist * 0.145);

    // MODO MANUAL: adiciona bloco automaticamente onde o personagem passar (sem botão de construir!)
    if (b.controlMode === 'manual' && b.buildCooldown <= 0) {
      const currCol = getColumnAtWorldX(b.worldX);
      const prevSurfY = getColumnSurfaceY(world, prevCol);
      const currSurfY = getColumnSurfaceY(world, currCol);
      let built = false;
      if (b.worldY <= prevSurfY + TOWER_STEP_Y * 1.6) {
        built = tryManualAutoBuildAtColumn(world, prevCol, callbacks);
      }
      if (!built && b.worldY <= currSurfY + TOWER_STEP_Y * 1.6) {
        built = tryManualAutoBuildAtColumn(world, currCol, callbacks);
      }
      if (built) {
        b.buildCooldown = 0.08;
      }
    }
  }

  // Vertical gravity & solid landing on top of the current column (NEVER inside a brick, NEVER floating!)
  const currCol = getColumnAtWorldX(b.worldX);
  const surfaceY = getColumnSurfaceY(world, currCol);

  if (!b.onGround || b.worldY > surfaceY + 0.5) {
    b.onGround = false;
    const heightAboveSurface = Math.max(0, b.worldY - surfaceY);
    const isHighFreeFall =
      b.vy <= 0 &&
      (!b.isJumping || b.vy < -280) &&
      heightAboveSurface > BRICK_HEIGHT_2D * 2.8;
    const fallGravity = isHighFreeFall
      ? BUILDER_GRAVITY_2D * 3.2
      : BUILDER_GRAVITY_2D;
    const fallDt = isHighFreeFall ? Math.max(subDt, realSubDt) : subDt;
    b.vy += fallGravity * fallDt;
    if (isHighFreeFall) {
      // Descida rápida quando os blocos abaixo foram quebrados (sem flutuar lentamente de paraquedas!)
      const minFastDropVy = -Math.min(18000, Math.max(1100, heightAboveSurface * 4.2));
      if (b.vy > minFastDropVy) {
        b.vy = minFastDropVy;
      }
    }
    b.worldY += b.vy * fallDt;

    if (b.worldY <= surfaceY) {
      b.worldY = surfaceY;
      // Trigger juicy proportional landing squash based on downward impact velocity
      if (!wasOnGround && prevVy < -60) {
        const impactStrength = Math.min(1, Math.max(0.28, Math.abs(prevVy) / 560));
        b.landingSquash = Math.max(b.landingSquash, impactStrength);
      }
      b.vy = 0;
      b.onGround = true;
      b.isJumping = false;
    }
  } else {
    // Hard anti-clip guarantee: feet ALWAYS rest strictly ON TOP of bricks/plinth
    b.worldY = surfaceY;
    b.vy = 0;
    b.onGround = true;
    b.isJumping = false;
  }

  // Smooth horizontal velocity & fluid 3D-style turnaround interpolation
  const instantVx = subDt > 0.0001 ? (b.worldX - prevWorldX) / subDt : 0;
  b.vx += (instantVx - b.vx) * Math.min(1, subDt * 14);
  b.visualFacing += (b.facing - b.visualFacing) * Math.min(1, subDt * 16);
  if (Math.abs(b.visualFacing) < 0.08) {
    b.visualFacing = b.facing >= 0 ? 0.08 : -0.08;
  }

  b.col = currCol;
  b.row = Math.max(0, Math.min(WALL_ROWS - 1, Math.round(b.worldY / TOWER_STEP_Y)));

  if (world.matchPhase !== 'victory') {
    if (!b.onGround) {
      const dropDist = b.worldY - surfaceY;
      b.state = b.vy < -140 && dropDist > BRICK_HEIGHT_2D * 2.4 ? 'descending' : 'jumping';
    } else if (b.hammerSwingPhase > 0) {
      b.state = 'building';
    } else if (moveDir !== 0) {
      b.state = 'walking';
    } else {
      b.state = 'idle';
    }
  }
}

function stepBuilder(
  world: Tower2DWorldState,
  dt: number,
  baseSpeedMultiplier: number,
  callbacks?: StepTowerWorldCallbacks,
): void {
  const effectiveSpeed = getEffectiveBuildSpeedFactor(world, baseSpeedMultiplier);
  const totalBuilderDt = dt * effectiveSpeed;
  const substeps = Math.max(1, Math.min(8, Math.ceil(totalBuilderDt / 0.018)));
  const subDt = totalBuilderDt / substeps;
  const realSubDt = dt / substeps;
  for (let s = 0; s < substeps; s += 1) {
    stepBuilderSubstep(world, subDt, realSubDt, callbacks);
  }
}

function stepDynamicCamera2D(world: Tower2DWorldState, dt: number): void {
  const cam = world.camera;
  const next = computeCameraTargetForBuilder(
    world.builder.worldX,
    world.builder.worldY,
    world.highestRowBuilt,
    cam.viewportWidth,
    cam.viewportHeight,
  );
  cam.zoom = next.zoom;
  cam.targetX = next.targetX;
  cam.targetY = next.targetY;

  const smooth = 1 - Math.exp(-7.2 * dt);
  cam.x += (cam.targetX - cam.x) * smooth;
  cam.y += (cam.targetY - cam.y) * smooth;

  if (world.cameraShakeTrauma > 0) {
    const shakeMag = world.cameraShakeTrauma * world.cameraShakeTrauma * 18;
    cam.shakeOffsetX = Math.sin(world.worldTime * 48) * shakeMag;
    cam.shakeOffsetY = Math.cos(world.worldTime * 57) * shakeMag;
  } else {
    cam.shakeOffsetX = 0;
    cam.shakeOffsetY = 0;
  }
}

function stepDebrisAndExplosions(world: Tower2DWorldState, dt: number): void {
  for (let i = world.craters.length - 1; i >= 0; i -= 1) {
    const cr = world.craters[i];
    cr.age += dt;
    if (cr.age >= cr.maxAge) {
      world.craters.splice(i, 1);
    }
  }

  for (let i = world.droppedBricks.length - 1; i >= 0; i -= 1) {
    const db = world.droppedBricks[i];
    db.age += dt;
    if (db.age >= db.duration) {
      world.droppedBricks.splice(i, 1);
    }
  }

  for (let i = world.buildSparks.length - 1; i >= 0; i -= 1) {
    const sp = world.buildSparks[i];
    sp.vy += GRAVITY_2D * 0.3 * dt;
    sp.x += sp.vx * dt;
    sp.y += sp.vy * dt;
    sp.life -= dt;
    if (sp.life <= 0) {
      world.buildSparks.splice(i, 1);
    }
  }

  for (let i = world.floatingCallouts.length - 1; i >= 0; i -= 1) {
    const fc = world.floatingCallouts[i];
    fc.age += dt;
    fc.y += 38 * dt;
    if (fc.age >= fc.duration) {
      world.floatingCallouts.splice(i, 1);
    }
  }

  for (let i = world.fallingDebris.length - 1; i >= 0; i -= 1) {
    const deb = world.fallingDebris[i];
    deb.vy += GRAVITY_2D * dt;
    deb.x += deb.vx * dt;
    deb.y += deb.vy * dt;
    deb.rot += deb.vrot * dt;
    deb.life -= dt;

    if (deb.y < 8) {
      deb.y = 8;
      deb.vy = Math.abs(deb.vy) * 0.25;
      deb.vx *= 0.72;
    }

    if (deb.life <= 0) {
      world.fallingDebris.splice(i, 1);
    }
  }

  for (let i = world.explosions.length - 1; i >= 0; i -= 1) {
    const exp = world.explosions[i];
    exp.age += dt;
    if (exp.age >= exp.duration) {
      world.explosions.splice(i, 1);
    }
  }
}

function stepCardTimelines(world: Tower2DWorldState, dt: number): void {
  for (let i = world.socialFeedCards.length - 1; i >= 0; i -= 1) {
    world.socialFeedCards[i].remainingSec -= dt;
    if (world.socialFeedCards[i].remainingSec <= 0) {
      world.socialFeedCards.splice(i, 1);
    }
  }
}

export function stepTower2DWorld(
  world: Tower2DWorldState,
  dt: number,
  callbacks?: StepTowerWorldCallbacks,
): void {
  const safeDt = Math.max(0.001, Math.min(0.05, dt));
  world.worldTime += safeDt;
  world.cameraShakeTrauma = Math.max(0, world.cameraShakeTrauma - safeDt * 1.9);
  world.skyFlashAlpha = Math.max(0, world.skyFlashAlpha - safeDt * 1.6);
  world.energyBoostTimer = Math.max(0, world.energyBoostTimer - safeDt);
  world.iceSlowTimer = Math.max(0, world.iceSlowTimer - safeDt);

  const effectiveSpeed = getEffectiveBuildSpeedFactor(
    world,
    callbacks?.buildSpeedMultiplier ?? 1.0,
  );
  stepCardTimelines(world, safeDt);
  stepBombSalvos(world, safeDt, callbacks);
  stepDrones(world, safeDt, callbacks);
  stepRebuildingCells(world, safeDt * Math.max(0.5, effectiveSpeed));
  stepBuilder(world, safeDt, callbacks?.buildSpeedMultiplier ?? 1.0, callbacks);
  stepDynamicCamera2D(world, safeDt);
  stepDebrisAndExplosions(world, safeDt);

  if (world.matchPhase === 'building') {
    if (isTopRowComplete(world)) {
      world.matchPhase = 'countdown';
      world.topCountdownRemainingMs = TOP_VICTORY_COUNTDOWN_MS;
    }
  } else if (world.matchPhase === 'countdown') {
    if (!isTopRowComplete(world)) {
      world.matchPhase = 'building';
      world.topCountdownRemainingMs = TOP_VICTORY_COUNTDOWN_MS;
    } else {
      world.topCountdownRemainingMs = Math.max(0, world.topCountdownRemainingMs - safeDt * 1000);
      if (world.topCountdownRemainingMs <= 0) {
        world.matchPhase = 'victory';
        if (world.lastScoredRunId !== world.currentRunId) {
          world.victoryCount += 1;
          const winner: WallInteractionSide =
            world.totalDestroyedBricks > world.totalBuiltBricks ? 'destroyers' : 'builders';
          if (winner === 'destroyers') {
            world.destroyersRoundWins += 1;
          } else {
            world.buildersRoundWins += 1;
          }
          world.lastRoundWinner = winner;
          world.lastScoredRunId = world.currentRunId;
        }
        world.victoryCelebrationRemainingMs = VICTORY_AUTO_RESTART_MS;
        callbacks?.onVictoryTriggered?.(world.victoryCount);
      }
    }
  } else if (world.matchPhase === 'victory') {
    world.victoryCelebrationRemainingMs = Math.max(
      0,
      world.victoryCelebrationRemainingMs - safeDt * 1000,
    );
    if (world.victoryCelebrationRemainingMs <= 0) {
      resetTower2DWorld(world, true, 2, true);
      callbacks?.onAutoRestarted?.();
    }
  }
}

export const stepTower3DWorld = stepTower2DWorld;

export function buildHudSnapshotFromWorld(
  world: Tower2DWorldState,
  isPaused: boolean,
  likesThreshold = 100,
  shareThreshold = 5,
): CommunityTowerHudSnapshot {
  const { buildersPct, destroyersPct } = computeWallForcePercentages(
    world.buildersPower,
    world.destroyersPower,
  );
  const stage = world.stages[world.currentStageIndex] ?? TOWER_STAGES[0];
  const activeRowZero = Math.max(0, Math.min(WALL_ROWS - 1, world.highestRowBuilt - 1));
  const bandStartRow = Math.floor(activeRowZero / 10) * 10 + 1;
  const bandEndRow = Math.min(WALL_ROWS, bandStartRow + 9);
  const currentRowRangeLabel =
    bandEndRow >= WALL_ROWS
      ? `Linhas ${bandStartRow} a ${bandEndRow} (Topo)`
      : `Linhas ${bandStartRow} a ${bandEndRow}`;

  return {
    isPaused,
    matchPhase: world.matchPhase,
    activeBlocksCount: world.activeBlocksCount,
    destroyedBricksCount: world.damagedBricksCount,
    queuedRepairCount: world.queuedRepairCount,
    pendingBuildCredits: world.pendingBuildCredits,
    completedRows: world.completedRows,
    highestRowBuilt: world.highestRowBuilt,
    currentColorBandLabel: stage.label,
    currentRowRangeLabel,
    topCountdownRemainingMs: world.topCountdownRemainingMs,
    topCountdownDisplaySec: Math.ceil(world.topCountdownRemainingMs / 1000),
    victoryCelebrationRemainingMs: world.victoryCelebrationRemainingMs,
    victoryCelebrationDisplaySec: Math.ceil(world.victoryCelebrationRemainingMs / 1000),
    victoryCount: world.victoryCount,
    roundNumber: world.roundNumber,
    buildersRoundWins: world.buildersRoundWins,
    destroyersRoundWins: world.destroyersRoundWins,
    lastRoundWinner: world.lastRoundWinner,
    energyBoostRemainingSec: Math.ceil(world.energyBoostTimer),
    energyBoostDisplay: world.energyBoostTimer > 0 ? world.energyBoostTimer.toFixed(1) : '0.0',
    iceSlowRemainingSec: Math.ceil(world.iceSlowTimer),
    iceSlowDisplay: world.iceSlowTimer > 0 ? world.iceSlowTimer.toFixed(1) : '0.0',
    effectiveBuildSpeedFactor: Number(getEffectiveBuildSpeedFactor(world).toFixed(2)),
    buildersPower: world.buildersPower,
    destroyersPower: world.destroyersPower,
    buildersPct,
    destroyersPct,
    totalBuiltBricks: world.totalBuiltBricks,
    totalDestroyedBricks: world.totalDestroyedBricks,
    builderControlMode: world.builder.controlMode,
    builderFocusMode: world.builder.focusMode,
    builderRow: world.builder.row + 1,
    builderCol: world.builder.col + 1,
    cameraX: Math.round(world.camera.x),
    cameraY: Math.round(world.camera.y),
    activeDronesCount: world.activeDrones.length,
    queuedDronesCount: world.droneQueue.length,
    nextQueuedDrones: world.droneQueue.slice(0, 4).map((d) => ({
      id: d.id,
      team: d.team,
      spriteKey: d.spriteKey,
      viewerName: d.viewerName,
      viewerAvatar: d.viewerAvatar,
      giftName: d.giftName,
      brickCount: d.brickCount,
      priority: d.priority,
    })),
    likesProgress: world.likesAccumulator,
    likesThreshold,
    shareProgress: world.shareAccumulator,
    shareThreshold,
    followProgress: world.shareAccumulator,
    followThreshold: shareThreshold,
    socialFeedCards: [...world.socialFeedCards],
  };
}
