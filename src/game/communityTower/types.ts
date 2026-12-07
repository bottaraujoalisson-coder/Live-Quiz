import type {
  GlobalGiftEffectType,
  GlobalGiftEntryAnimation,
} from '../../utils/globalGiftConfig.ts';

export const WALL_ROWS = 300;
export const WALL_COLS = 10;
export const WALL_TOTAL_BLOCKS = WALL_ROWS * WALL_COLS; // 3.000 exatos (10 por fileira × 300 fileiras)
export const BRICKS_PER_DRONE_OR_BOMB = 12; // Base Presente 1 = 12 pontos (cada presente gera 1 Drone ou 1 Salva de Bombas proporcional)
export const MAX_ACTIVE_DRONES = 48; // Execução simultânea sem fila para múltiplos drones e bombas
export const DRONE_BRICK_INTERVAL_SEC = 0.02; // Tempo base por tijolo (0,020s para 5 blocos até 0,003s para 3.000 blocos)
export const BOMB_FUSE_AFTER_CONTACT_SEC = 0.04; // Detonação imediata ao tocar no tijolo (sem estourar no ar e respeitando a tabela de tempo)
export const TIER_SIZE_STEP_PCT = 0.125; // +12,50% no tamanho do drone, da bomba e da explosão por faixa de presente
export const TOP_VICTORY_COUNTDOWN_SECONDS = 10;
export const TOP_VICTORY_COUNTDOWN_MS = TOP_VICTORY_COUNTDOWN_SECONDS * 1000;
export const VICTORY_AUTO_RESTART_MS = 10_000;
export const SPECIAL_EFFECT_DURATION_SEC = 5.0; // Exatos 5 segundos (Velocidade +50% / Lentidão -50%)
export const SOCIAL_TIER_BLOCKS = 5; // 100 Curtidas Individuais = -5 blocos (-50% velocidade) | 5 Compartilhamentos Individuais = +5 blocos (+50% velocidade)

export interface BrickPlacementTimingSpec {
  brickCount: number;
  perBrickSec: number;
  totalSec: number;
}

export interface BombSalvoTimingSpec {
  blockCount: number;
  totalSec: number;
  bombsReleased: number;
}

/**
 * Tabela Oficial de Tempo de Colocação de Tijolos (Construtores):
 * - 5 tijolos -> 0,020 s/tijolo -> 0,10 s total
 * - 12 tijolos -> 0,018 s/tijolo -> 0,22 s total
 * - 63 tijolos -> 0,015 s/tijolo -> 0,95 s total
 * - 130 tijolos -> 0,012 s/tijolo -> 1,56 s total
 * - 270 tijolos -> 0,009 s/tijolo -> 2,43 s total
 * - 420 tijolos -> 0,007 s/tijolo -> 2,94 s total
 * - 1.450 tijolos -> 0,0045 s/tijolo -> 6,53 s total
 * - 3.000 tijolos -> 0,003 s/tijolo -> 9,00 s total
 */
export const BRICK_PLACEMENT_TIMING_TABLE: readonly BrickPlacementTimingSpec[] = [
  { brickCount: 5, perBrickSec: 0.02, totalSec: 0.1 },
  { brickCount: 12, perBrickSec: 0.018, totalSec: 0.22 },
  { brickCount: 63, perBrickSec: 0.015, totalSec: 0.95 },
  { brickCount: 130, perBrickSec: 0.012, totalSec: 1.56 },
  { brickCount: 270, perBrickSec: 0.009, totalSec: 2.43 },
  { brickCount: 420, perBrickSec: 0.007, totalSec: 2.94 },
  { brickCount: 1450, perBrickSec: 0.0045, totalSec: 6.53 },
  { brickCount: 3000, perBrickSec: 0.003, totalSec: 9.0 },
] as const;

/**
 * Tabela Oficial de Tempo e Quantidade de Bombas (Destruidores — 1 bomba a cada 5 blocos):
 * - 5 blocos -> 0,10 s total -> 1 bomba solta
 * - 12 blocos -> 0,22 s total -> 3 bombas soltas
 * - 63 blocos -> 0,95 s total -> 13 bombas soltas
 * - 130 blocos -> 1,56 s total -> 26 bombas soltas
 * - 270 blocos -> 2,43 s total -> 54 bombas soltas
 * - 420 blocos -> 2,94 s total -> 84 bombas soltas
 * - 1.450 blocos -> 6,53 s total -> 290 bombas soltas
 * - 3.000 blocos -> 9,00 s total -> 600 bombas soltas
 */
export const BOMB_SALVO_TIMING_TABLE: readonly BombSalvoTimingSpec[] = [
  { blockCount: 5, totalSec: 0.1, bombsReleased: 1 },
  { blockCount: 12, totalSec: 0.22, bombsReleased: 3 },
  { blockCount: 63, totalSec: 0.95, bombsReleased: 13 },
  { blockCount: 130, totalSec: 1.56, bombsReleased: 26 },
  { blockCount: 270, totalSec: 2.43, bombsReleased: 54 },
  { blockCount: 420, totalSec: 2.94, bombsReleased: 84 },
  { blockCount: 1450, totalSec: 6.53, bombsReleased: 290 },
  { blockCount: 3000, totalSec: 9.0, bombsReleased: 600 },
] as const;

export function getBrickPlacementTimingForCount(brickCount: number): BrickPlacementTimingSpec {
  const n = Math.max(1, Math.round(brickCount));
  for (let i = BRICK_PLACEMENT_TIMING_TABLE.length - 1; i >= 0; i -= 1) {
    const row = BRICK_PLACEMENT_TIMING_TABLE[i];
    if (n >= row.brickCount) {
      if (n === row.brickCount) return row;
      return {
        brickCount: n,
        perBrickSec: row.perBrickSec,
        totalSec: Number((n * row.perBrickSec).toFixed(2)),
      };
    }
  }
  const base = BRICK_PLACEMENT_TIMING_TABLE[0];
  return {
    brickCount: n,
    perBrickSec: base.perBrickSec,
    totalSec: Number((n * base.perBrickSec).toFixed(2)),
  };
}

export function getBombSalvoTimingForBlocks(blockCount: number): BombSalvoTimingSpec {
  const n = Math.max(1, Math.round(blockCount));
  for (let i = BOMB_SALVO_TIMING_TABLE.length - 1; i >= 0; i -= 1) {
    const row = BOMB_SALVO_TIMING_TABLE[i];
    if (n >= row.blockCount) {
      if (n === row.blockCount) return row;
      const perBrickSec = BRICK_PLACEMENT_TIMING_TABLE[i]?.perBrickSec ?? 0.015;
      return {
        blockCount: n,
        totalSec: Number((n * perBrickSec).toFixed(2)),
        bombsReleased: Math.max(1, Math.ceil(n / 5)),
      };
    }
  }
  return {
    blockCount: n,
    totalSec: Number((n * 0.02).toFixed(2)),
    bombsReleased: Math.max(1, Math.ceil(n / 5)),
  };
}

export type CommunityTowerSpriteKey =
  | 'background'
  | 'builder'
  | 'brick'
  | 'ice_bomb'
  | 'energy_capsule'
  | 'bomb_small'
  | 'bomb_dynamite'
  | 'bomb_tnt'
  | 'bomb_barrel'
  | 'bomb_nuclear'
  | 'bomb_asteroid'
  | 'vehicle_drone_small'
  | 'vehicle_drone_cargo'
  | 'vehicle_heli_small'
  | 'vehicle_heli_cargo'
  | 'vehicle_plane_cargo'
  | 'vehicle_airship_giant';

export interface BombTierSpec {
  id: string;
  tierIndex: number; // 1..7
  categoryLabel: string;
  label: string;
  coins: number;
  blockCount: number;
  spriteKey: CommunityTowerSpriteKey;
  intensity: number;
  sizeScale: number;
}

export interface VehicleTierSpec {
  id: string;
  tierIndex: number; // 1..7
  categoryLabel: string;
  label: string;
  coins: number;
  blockCount: number;
  spriteKey: CommunityTowerSpriteKey;
  intensity: number;
  sizeScale: number;
}

export const PROGRESSIVE_BOMB_TIERS: readonly BombTierSpec[] = [
  { id: 'global-destroyer-1', tierIndex: 1, categoryLabel: 'Presente 1', label: 'Bomba', coins: 1, blockCount: 12, spriteKey: 'bomb_small', intensity: 2, sizeScale: 1.0 },
  { id: 'global-destroyer-2', tierIndex: 2, categoryLabel: 'Presente 2', label: 'Bomba', coins: 5, blockCount: 63, spriteKey: 'bomb_small', intensity: 3, sizeScale: 1.125 },
  { id: 'global-destroyer-3', tierIndex: 3, categoryLabel: 'Presente 3', label: 'Bomba', coins: 10, blockCount: 130, spriteKey: 'bomb_small', intensity: 5, sizeScale: 1.25 },
  { id: 'global-destroyer-4', tierIndex: 4, categoryLabel: 'Presente 4', label: 'Bomba', coins: 20, blockCount: 270, spriteKey: 'bomb_small', intensity: 6, sizeScale: 1.375 },
  { id: 'global-destroyer-5', tierIndex: 5, categoryLabel: 'Presente 5', label: 'Bomba', coins: 30, blockCount: 420, spriteKey: 'bomb_small', intensity: 7, sizeScale: 1.5 },
  { id: 'global-destroyer-6', tierIndex: 6, categoryLabel: 'Presente 6', label: 'Bomba', coins: 100, blockCount: 1450, spriteKey: 'bomb_small', intensity: 9, sizeScale: 1.625 },
  { id: 'global-destroyer-7', tierIndex: 7, categoryLabel: 'Presente 7', label: 'Bomba', coins: 200, blockCount: 3000, spriteKey: 'bomb_small', intensity: 10, sizeScale: 1.75 },
] as const;

export const PROGRESSIVE_VEHICLE_TIERS: readonly VehicleTierSpec[] = [
  { id: 'global-builder-1', tierIndex: 1, categoryLabel: 'Presente 1', label: 'Drone', coins: 1, blockCount: 12, spriteKey: 'vehicle_drone_small', intensity: 2, sizeScale: 1.0 },
  { id: 'global-builder-2', tierIndex: 2, categoryLabel: 'Presente 2', label: 'Drone', coins: 5, blockCount: 63, spriteKey: 'vehicle_drone_small', intensity: 3, sizeScale: 1.125 },
  { id: 'global-builder-3', tierIndex: 3, categoryLabel: 'Presente 3', label: 'Drone', coins: 10, blockCount: 130, spriteKey: 'vehicle_drone_small', intensity: 5, sizeScale: 1.25 },
  { id: 'global-builder-4', tierIndex: 4, categoryLabel: 'Presente 4', label: 'Drone', coins: 20, blockCount: 270, spriteKey: 'vehicle_drone_small', intensity: 6, sizeScale: 1.375 },
  { id: 'global-builder-5', tierIndex: 5, categoryLabel: 'Presente 5', label: 'Drone', coins: 30, blockCount: 420, spriteKey: 'vehicle_drone_small', intensity: 7, sizeScale: 1.5 },
  { id: 'global-builder-6', tierIndex: 6, categoryLabel: 'Presente 6', label: 'Drone', coins: 100, blockCount: 1450, spriteKey: 'vehicle_drone_small', intensity: 9, sizeScale: 1.625 },
  { id: 'global-builder-7', tierIndex: 7, categoryLabel: 'Presente 7', label: 'Drone', coins: 200, blockCount: 3000, spriteKey: 'vehicle_drone_small', intensity: 10, sizeScale: 1.75 },
] as const;

/**
 * Resolves the 1..7 gift tier index from a gift's fixed point count.
 */
export function getTierIndexForBricks(brickCount: number): number {
  const n = Math.max(1, Math.round(brickCount));
  if (n >= 3000) return 7;
  if (n >= 1450) return 6;
  if (n >= 420) return 5;
  if (n >= 270) return 4;
  if (n >= 130) return 3;
  if (n >= 63) return 2;
  return 1;
}

/**
 * Exact +12.50% size growth per higher gift tier:
 * Tier 1 = 1.000, Tier 2 = 1.125, Tier 3 = 1.250, Tier 4 = 1.375,
 * Tier 5 = 1.500, Tier 6 = 1.625, Tier 7 = 1.750.
 */
export function getTierSizeScaleForBricks(brickCount: number): number {
  const tierIdx = getTierIndexForBricks(brickCount);
  return 1 + (tierIdx - 1) * TIER_SIZE_STEP_PCT;
}

export function resolveVehicleSpriteForBricks(_brickCount: number): CommunityTowerSpriteKey {
  return 'vehicle_drone_small';
}

export function resolveBombSpriteForBricks(
  _brickCount: number,
  _effectType?: GlobalGiftEffectType,
): CommunityTowerSpriteKey {
  return 'bomb_small';
}

export type BlockType =
  | 'wood'
  | 'stone'
  | 'brick'
  | 'metal'
  | 'emerald'
  | 'reinforced'
  | 'magenta'
  | 'special';

export interface TowerStageSpec {
  index: number;
  blockType: BlockType;
  startRow: number; // 0-indexed inclusive
  endRow: number;   // 0-indexed inclusive
  rowRangeLabel: string;
  label: string;
  primaryColor: string;
  secondaryColor: string;
  borderColor: string;
  accentColor: string;
  glowColor: string;
  tintAlpha: number;
  baseHp: number;
}

/**
 * 8 vibrant, luminous nighttime color bands cycling every 10 rows across all 220 rows.
 * High-saturation pixel-art pigments engineered to pop dramatically against the midnight sky.
 */
export const TOWER_STAGES: readonly TowerStageSpec[] = [
  {
    index: 0,
    blockType: 'wood',
    startRow: 0,
    endRow: 9,
    rowRangeLabel: 'Linhas 1 a 10',
    label: 'Laranja Solar',
    primaryColor: '#FF6B1A',
    secondaryColor: '#9A2E06',
    borderColor: '#FF9A44',
    accentColor: '#FFF3C4',
    glowColor: 'rgba(255, 138, 43, 0.4)',
    tintAlpha: 0,
    baseHp: 80,
  },
  {
    index: 1,
    blockType: 'stone',
    startRow: 10,
    endRow: 19,
    rowRangeLabel: 'Linhas 11 a 20',
    label: 'Ciano Elétrico',
    primaryColor: '#06D6F2',
    secondaryColor: '#0B6488',
    borderColor: '#67F3FF',
    accentColor: '#E6FCFF',
    glowColor: 'rgba(6, 214, 242, 0.44)',
    tintAlpha: 0.14,
    baseHp: 115,
  },
  {
    index: 2,
    blockType: 'emerald',
    startRow: 20,
    endRow: 29,
    rowRangeLabel: 'Linhas 21 a 30',
    label: 'Esmeralda Neon',
    primaryColor: '#10E88A',
    secondaryColor: '#066B44',
    borderColor: '#63FFB8',
    accentColor: '#DCFFE8',
    glowColor: 'rgba(16, 232, 138, 0.42)',
    tintAlpha: 0.18,
    baseHp: 150,
  },
  {
    index: 3,
    blockType: 'magenta',
    startRow: 30,
    endRow: 39,
    rowRangeLabel: 'Linhas 31 a 40',
    label: 'Magenta Rubi',
    primaryColor: '#F43F9E',
    secondaryColor: '#8B1052',
    borderColor: '#FF80C6',
    accentColor: '#FFE4F4',
    glowColor: 'rgba(244, 63, 158, 0.44)',
    tintAlpha: 0.22,
    baseHp: 190,
  },
  {
    index: 4,
    blockType: 'reinforced',
    startRow: 40,
    endRow: 49,
    rowRangeLabel: 'Linhas 41 a 50',
    label: 'Violeta Estelar',
    primaryColor: '#A855F7',
    secondaryColor: '#4C1D95',
    borderColor: '#D8B4FE',
    accentColor: '#F5EEFF',
    glowColor: 'rgba(168, 85, 247, 0.46)',
    tintAlpha: 0.26,
    baseHp: 235,
  },
  {
    index: 5,
    blockType: 'metal',
    startRow: 50,
    endRow: 59,
    rowRangeLabel: 'Linhas 51 a 60',
    label: 'Azul Safira',
    primaryColor: '#3B82F6',
    secondaryColor: '#1E3A8A',
    borderColor: '#93C5FD',
    accentColor: '#EFF6FF',
    glowColor: 'rgba(59, 130, 246, 0.46)',
    tintAlpha: 0.3,
    baseHp: 280,
  },
  {
    index: 6,
    blockType: 'brick',
    startRow: 60,
    endRow: 69,
    rowRangeLabel: 'Linhas 61 a 70',
    label: 'Coral Carmesim',
    primaryColor: '#FF4757',
    secondaryColor: '#881337',
    borderColor: '#FFA4B0',
    accentColor: '#FFF1F2',
    glowColor: 'rgba(255, 71, 87, 0.48)',
    tintAlpha: 0.34,
    baseHp: 325,
  },
  {
    index: 7,
    blockType: 'special',
    startRow: 70,
    endRow: 79,
    rowRangeLabel: 'Linhas 71 a 80',
    label: 'Ouro Imperial',
    primaryColor: '#FACC15',
    secondaryColor: '#92400E',
    borderColor: '#FEF08A',
    accentColor: '#FEFCE8',
    glowColor: 'rgba(250, 204, 21, 0.54)',
    tintAlpha: 0.38,
    baseHp: 380,
  },
] as const;

export const BLOCK_SPECS: Record<BlockType, TowerStageSpec> = {
  wood: TOWER_STAGES[0],
  stone: TOWER_STAGES[1],
  emerald: TOWER_STAGES[2],
  magenta: TOWER_STAGES[3],
  reinforced: TOWER_STAGES[4],
  metal: TOWER_STAGES[5],
  brick: TOWER_STAGES[6],
  special: TOWER_STAGES[7],
};

export function getStageForRow(
  row: number,
  stages: readonly TowerStageSpec[] = TOWER_STAGES,
): TowerStageSpec {
  const safeRow = Math.max(0, Math.min(WALL_ROWS - 1, Math.floor(row)));
  const bandIdx = Math.floor(safeRow / 10) % stages.length;
  return stages[bandIdx] ?? stages[0];
}

export function getWallBlockTypeForRow(row: number): BlockType {
  return getStageForRow(row).blockType;
}

export type BrickCellStatus =
  | 'empty'
  | 'intact'
  | 'destroyed'
  | 'queued_repair'
  | 'rebuilding';

export interface TowerBrickCell {
  row: number;
  col: number;
  status: BrickCellStatus;
  rebuildProgress: number; // 0..1 when rebuilding
  ownerId: string;
  ownerName: string;
  ownerAvatar: string;
  updatedAt: number;
}

export type WallInteractionSide = 'builders' | 'destroyers';

export type DestructionHazardType =
  | 'bomb'
  | 'cluster_bomb'
  | 'mega_tnt'
  | 'bomb_rain'
  | 'meteor'
  | 'lightning'
  | 'shockwave'
  | 'tornado'
  | 'creeper';

export interface CommunityTowerGiftRule {
  id: string;
  globalId?: string;
  categoryIndex?: number;
  categoryLabel?: string;
  side: WallInteractionSide;
  label: string;
  giftNameMatcher: string;
  selectedGiftId: number | null;
  selectedGiftName: string | null;
  selectedGiftImageUrl: string | null;
  minDiamonds: number;
  requiredQuantity: number;
  /** Exact fixed score built (builders) or destroyed (destroyers) */
  blockAmount: number;
  brickCount: number;
  effectType: GlobalGiftEffectType;
  droneSpeed: number;
  entryAnimation: GlobalGiftEntryAnimation;
  executionDurationSec: number;
  actionIntensity: number;
  active: boolean;
  hazardType?: DestructionHazardType;
  isLocalOverride?: boolean;
}

export interface CommunityTowerSocialRules {
  likesThreshold: number;        // 100 curtidas individuais -> Destruidores Velocidade -50% e -5 blocos
  likesBlocks: number;           // 5 (-5 blocos para Destruidores)
  likesBoostDurationSec: number; // Duração interna da habilidade (5 segundos)
  shareThreshold: number;        // 5 compartilhamentos individuais -> Construtores Velocidade +50% e +5 blocos
  shareSlowDurationSec: number;  // Duração interna da habilidade (5 segundos)
  shareBlocks: number;           // 5 (+5 blocos para Construtores)
  followThreshold: number;       // Alias legado mantido sincronizado (5)
  followSlowDurationSec: number; // Exatos 5 segundos
  followBlocks: number;          // 0
}

export type DroneFlightPhase = 'entering' | 'executing' | 'departing';

export type AirborneKind = 'vehicle' | 'bomb_drop' | 'ice_bomb' | 'energy_capsule';

export interface DroneQueueOrder {
  id: string;
  team: WallInteractionSide;
  kind: AirborneKind;
  spriteKey: CommunityTowerSpriteKey;
  viewerId: string;
  viewerName: string;
  viewerAvatar: string;
  giftName: string;
  interactionLabel: string;
  giftImageUrl: string | null;
  brickCount: number;
  sizeScale: number; // 1.00 .. 1.75 (+12.50% por faixa de presente)
  effectType: GlobalGiftEffectType;
  droneSpeed: number;
  entryAnimation: GlobalGiftEntryAnimation;
  executionDurationSec: number;
  actionIntensity: number;
  priority: number;
  enqueuedAt: number;
  sourceKind: 'gift' | 'likes' | 'follow' | 'share' | 'manual_test';
  preferredCol?: number;
}

export interface ActiveDrone2D {
  id: string;
  team: WallInteractionSide;
  kind: AirborneKind;
  spriteKey: CommunityTowerSpriteKey;
  viewerId: string;
  viewerName: string;
  viewerAvatar: string;
  giftName: string;
  interactionLabel: string;
  giftImageUrl: string | null;
  brickCount: number;
  bricksAppliedSoFar: number;
  sizeScale: number;       // 1.00 .. 1.75 (+12.50% por faixa de presente)
  brickIntervalSec: number; // Tempo exato por tijolo conforme a tabela oficial
  brickPlaceTimer: number; // Acumulador de tempo para colocar tijolos no ritmo da tabela
  effectType: GlobalGiftEffectType;
  droneSpeed: number;
  entryAnimation: GlobalGiftEntryAnimation;
  executionDurationSec: number;
  actionIntensity: number;
  phase: DroneFlightPhase;
  phaseTime: number;
  spawnDelaySec: number;
  formationSlot: number;
  enterDuration: number;
  executeDuration: number;
  departDuration: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  exitX: number;
  exitY: number;
  x: number;
  y: number;
  facing: 1 | -1;
  tiltRad: number;
  targetRow: number;
  targetCol: number;
  actionExecuted: boolean;
}

export interface ActiveBombSalvo2D {
  id: string;
  viewerId: string;
  viewerName: string;
  viewerAvatar: string;
  giftName: string;
  giftImageUrl: string | null;
  totalBlocks: number;
  blocksRemaining: number;
  bombsTotal: number;
  bombsReleased: number;
  totalSec: number;
  elapsedSec: number;
  sizeScale: number;
  actionIntensity: number;
  effectType: GlobalGiftEffectType;
  preferredCol?: number;
}

export type ActiveDrone3D = ActiveDrone2D;

/** Physical pixel-art brick parcel arcing from a Construtores vehicle directly into its tower cell */
export interface VehicleDroppedBrick2D {
  id: string;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  row: number;
  col: number;
  stageIndex: number;
  age: number;
  duration: number;
}

/** Crisp pixel spark / luminous glow particle emitted by thrusters, fuses, bricks, or hammer strikes */
export interface BuildSpark2D {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  colorHex: string;
  life: number;
  maxLife: number;
  size: number;
}

/** Persistent localized bomb crater impact zone for rendering scorched crater cavities, embers & smoke */
export interface CraterZone2D {
  id: string;
  row: number;
  col: number;
  centerCol: number;
  topRow: number;
  bottomRow: number;
  x: number;
  y: number;
  radiusCols: number;
  depthRows: number;
  age: number;
  maxAge: number;
  intensity: number;
}

/** Rising floating callout (+45, -135, LENTIDÃO • 5s, TURBO • 5s) rendered directly in world space */
export interface FloatingCallout2D {
  id: string;
  x: number;
  y: number;
  text: string;
  colorHex: string;
  age: number;
  duration: number;
  scale: number;
}

export interface FallingBrick2D {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  colorHex: string;
  stageIndex: number;
  life: number;
  maxLife: number;
}

export type FallingBrick3D = FallingBrick2D;

export interface ExplosionEffect2D {
  id: string;
  kind: 'explosion' | 'ice' | 'energy';
  x: number;
  y: number;
  age: number;
  duration: number;
  intensity: number;
  sizeScale: number; // +12.50% por faixa de presente
  colorHex: string;
  seed: number;
}

export type ExplosionEffect3D = ExplosionEffect2D;

export type BuilderControlMode = 'auto' | 'manual';

export type BuilderState =
  | 'idle'
  | 'walking'
  | 'jumping'
  | 'building'
  | 'repairing'
  | 'descending'
  | 'celebrating';

export interface BuilderCharacter2D {
  row: number;
  col: number;
  /** Exact 2D world-space X (center) and Y (FEET resting strictly ON TOP of bricks/ground) */
  worldX: number;
  worldY: number;
  vy: number;
  onGround: boolean;
  isJumping: boolean;
  jumpRequested: boolean;
  targetRow: number;
  targetCol: number;
  facing: 1 | -1;
  state: BuilderState;
  walkPhase: number;
  hammerSwingPhase: number;
  moveCooldown: number;
  buildCooldown: number;
  controlMode: BuilderControlMode;
  manualInputX: number; // -1, 0, 1
  manualInputY: number; // -1, 0, 1 (used as jump request when > 0)
  manualActionQueued: boolean;
  focusMode: 'repair' | 'climb';
}

export type BuilderCharacter3D = BuilderCharacter2D;

export interface Camera2DState {
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  zoom: number;
  viewportWidth: number;
  viewportHeight: number;
  shakeOffsetX: number;
  shakeOffsetY: number;
}

/**
 * Center live feed card strictly for viewers joining ("Entrou na live"),
 * matching the Torre Espiral 3D member-join card design.
 */
export interface SocialFeedCard {
  id: string;
  kind: 'member';
  viewerName: string;
  viewerAvatar: string;
  message: string;
  remainingSec: number;
  createdAt: number;
}

export type WallMatchPhase = 'building' | 'countdown' | 'victory';

export interface CommunityTowerSettings {
  soundEnabled: boolean;
  aspectMode: '16:9' | '9:16';
  buildSpeedMultiplier: number;
  builderControlMode: BuilderControlMode;
}

export interface DroneQueuePreviewItem {
  id: string;
  team: WallInteractionSide;
  spriteKey: CommunityTowerSpriteKey;
  viewerName: string;
  viewerAvatar: string;
  giftName: string;
  brickCount: number;
  priority: number;
}

export interface CommunityTowerHudSnapshot {
  isPaused: boolean;
  matchPhase: WallMatchPhase;
  activeBlocksCount: number;
  destroyedBricksCount: number;
  queuedRepairCount: number;
  pendingBuildCredits: number;
  completedRows: number;
  highestRowBuilt: number;
  currentColorBandLabel: string;
  currentRowRangeLabel: string;
  topCountdownRemainingMs: number;
  topCountdownDisplaySec: number;
  victoryCelebrationRemainingMs: number;
  victoryCelebrationDisplaySec: number;
  victoryCount: number;
  roundNumber: number;
  buildersRoundWins: number;
  destroyersRoundWins: number;
  lastRoundWinner: WallInteractionSide | null;
  energyBoostRemainingSec: number;
  energyBoostDisplay: string;
  iceSlowRemainingSec: number;
  iceSlowDisplay: string;
  effectiveBuildSpeedFactor: number;
  buildersPower: number;
  destroyersPower: number;
  buildersPct: number;
  destroyersPct: number;
  totalBuiltBricks: number;
  totalDestroyedBricks: number;
  builderControlMode: BuilderControlMode;
  builderFocusMode: 'repair' | 'climb';
  builderRow: number;
  builderCol: number;
  cameraX: number;
  cameraY: number;
  activeDronesCount: number;
  queuedDronesCount: number;
  nextQueuedDrones: DroneQueuePreviewItem[];
  likesProgress: number;
  likesThreshold: number;
  shareProgress: number;
  shareThreshold: number;
  followProgress: number;
  followThreshold: number;
  socialFeedCards: SocialFeedCard[];
}
