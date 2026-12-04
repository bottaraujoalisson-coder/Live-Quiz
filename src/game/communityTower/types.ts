export const WALL_ROWS = 30;
export const WALL_COLS = 10;
export const WALL_TOTAL_BLOCKS = WALL_ROWS * WALL_COLS;
export const ROWS_PER_TIER = 5;
export const TOP_VICTORY_COUNTDOWN_SECONDS = 10;
export const TOP_VICTORY_COUNTDOWN_MS = TOP_VICTORY_COUNTDOWN_SECONDS * 1000;
export const VICTORY_AUTO_RESTART_MS = 10_000;

export type BlockType =
  | 'wood'
  | 'stone'
  | 'brick'
  | 'metal'
  | 'reinforced'
  | 'special';

export interface BlockTypeSpec {
  type: BlockType;
  tierIndex: number;
  rowRangeLabel: string;
  label: string;
  shortLabel: string;
  baseHp: number;
  mass: number;
  primaryColor: string;
  secondaryColor: string;
  borderColor: string;
  accentColor: string;
}

export const WALL_TIER_ORDER: readonly BlockType[] = [
  'wood',
  'stone',
  'brick',
  'metal',
  'reinforced',
  'special',
] as const;

export const BLOCK_SPECS: Record<BlockType, BlockTypeSpec> = {
  wood: {
    type: 'wood',
    tierIndex: 0,
    rowRangeLabel: 'Linhas 1–5',
    label: 'Madeira',
    shortLabel: 'Madeira',
    baseHp: 60,
    mass: 1.0,
    primaryColor: '#D97706',
    secondaryColor: '#92400E',
    borderColor: '#F59E0B',
    accentColor: '#FDE68A',
  },
  stone: {
    type: 'stone',
    tierIndex: 1,
    rowRangeLabel: 'Linhas 6–10',
    label: 'Pedra',
    shortLabel: 'Pedra',
    baseHp: 95,
    mass: 1.6,
    primaryColor: '#64748B',
    secondaryColor: '#334155',
    borderColor: '#94A3B8',
    accentColor: '#E2E8F0',
  },
  brick: {
    type: 'brick',
    tierIndex: 2,
    rowRangeLabel: 'Linhas 11–15',
    label: 'Tijolo',
    shortLabel: 'Tijolo',
    baseHp: 135,
    mass: 2.0,
    primaryColor: '#C2410C',
    secondaryColor: '#7C2D12',
    borderColor: '#FB923C',
    accentColor: '#FFEDD5',
  },
  metal: {
    type: 'metal',
    tierIndex: 3,
    rowRangeLabel: 'Linhas 16–20',
    label: 'Aço',
    shortLabel: 'Aço',
    baseHp: 185,
    mass: 2.5,
    primaryColor: '#0284C7',
    secondaryColor: '#1E293B',
    borderColor: '#38BDF8',
    accentColor: '#E0F2FE',
  },
  reinforced: {
    type: 'reinforced',
    tierIndex: 4,
    rowRangeLabel: 'Linhas 21–25',
    label: 'Titânio',
    shortLabel: 'Titânio',
    baseHp: 245,
    mass: 3.1,
    primaryColor: '#5B21B6',
    secondaryColor: '#1E1B4B',
    borderColor: '#A855F7',
    accentColor: '#22D3EE',
  },
  special: {
    type: 'special',
    tierIndex: 5,
    rowRangeLabel: 'Linhas 26–30',
    label: 'Cristal Dourado',
    shortLabel: 'Cristal',
    baseHp: 310,
    mass: 3.6,
    primaryColor: '#F59E0B',
    secondaryColor: '#7C3AED',
    borderColor: '#FDE047',
    accentColor: '#FEF08A',
  },
};

/**
 * Deterministically selects the block material tier for any wall row (0..29).
 * Changes visually every 5 rows across all 30 rows of the wall.
 */
export function getWallBlockTypeForRow(row: number): BlockType {
  const safeRow = Math.max(0, Math.min(WALL_ROWS - 1, Math.floor(row)));
  const tierIndex = Math.min(
    WALL_TIER_ORDER.length - 1,
    Math.floor(safeRow / ROWS_PER_TIER),
  );
  return WALL_TIER_ORDER[tierIndex];
}

export interface TowerBlock {
  id: string;
  type: BlockType;
  x: number;
  y: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
  angle: number;
  angularVelocity: number;
  hp: number;
  maxHp: number;
  mass: number;
  gridCol: number;
  gridRow: number;
  isDislodged: boolean;
  isSettled: boolean;
  hitFlashTimer: number;
  shieldTimer: number;
  ownerId: string;
  ownerName: string;
  ownerAvatar: string;
  createdAt: number;
}

export type DestructionHazardType =
  | 'bomb'
  | 'mega_tnt'
  | 'bomb_rain'
  | 'meteor'
  | 'lightning'
  | 'tornado'
  | 'creeper';

export interface ActiveHazard {
  id: string;
  type: DestructionHazardType;
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetX: number;
  targetY: number;
  radius: number;
  angle: number;
  angularVelocity: number;
  fuseTimer: number;
  maxFuseTimer: number;
  telegraphTimer: number;
  activeDuration: number;
  detonated: boolean;
  ownerId: string;
  ownerName: string;
  ownerAvatar: string;
  walkPhase: number;
}

export interface PendingBlockBuildOrder {
  ownerId: string;
  ownerName: string;
  ownerAvatar: string;
  boostSpeed?: boolean;
}

export interface ActiveBuildTarget {
  col: number;
  row: number;
  x: number;
  y: number;
  blockType: BlockType;
  ownerId: string;
  ownerName: string;
  ownerAvatar: string;
  strikeStarted: boolean;
  strikeCommitted: boolean;
}

export interface BuilderCharacter {
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetX: number;
  targetY: number;
  facing: 1 | -1;
  state: 'walking' | 'placing' | 'reacting' | 'celebrating';
  walkPhase: number;
  hammerSwingPhase: number;
  reactionTimer: number;
  scaleX: number;
  scaleY: number;
  carryingBlockType: BlockType;
  speechBubble: string | null;
  speechTimer: number;
}

export interface ArenaParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  gravityScale: number;
  shape: 'circle' | 'square' | 'spark' | 'smoke';
  rotation: number;
  angularVelocity: number;
}

export interface ShockwaveRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  alpha: number;
  lineWidth: number;
}

export interface LightningBoltSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface ActiveLightningEffect {
  id: string;
  segments: LightningBoltSegment[];
  alpha: number;
  color: string;
}

export interface FloatingArenaNotice {
  id: string;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export type WallInteractionSide = 'builders' | 'destroyers';

export interface CommunityTowerGiftRule {
  id: string;
  side: WallInteractionSide;
  label: string;
  giftNameMatcher: string;
  selectedGiftId: number | null;
  selectedGiftName: string | null;
  selectedGiftImageUrl: string | null;
  minDiamonds: number;
  requiredQuantity: number;
  /** Number of blocks queued (builders) or hazard intensity (destroyers) */
  blockAmount: number;
  hazardType?: DestructionHazardType;
}

export interface CommunityTowerSocialRules {
  likesThreshold: number;
  likesBlocks: number;
  shareBlocks: number;
  followBlocks: number;
}

export interface ActiveInteractionCallout {
  id: string;
  side: WallInteractionSide;
  viewerName: string;
  viewerAvatar: string;
  actionLabel: string;
  message: string;
  iconUrl?: string | null;
  timestamp: number;
}

export type WallMatchPhase = 'building' | 'countdown' | 'victory';

export interface CommunityTowerSettings {
  soundEnabled: boolean;
  aspectMode: '16:9' | '9:16';
  buildSpeedMultiplier: number;
}

export interface CommunityTowerHudSnapshot {
  isPaused: boolean;
  matchPhase: WallMatchPhase;
  activeBlocksCount: number;
  completedRows: number;
  highestRowBuilt: number;
  currentTierType: BlockType;
  currentTierLabel: string;
  topCountdownRemainingMs: number;
  topCountdownDisplaySec: number;
  victoryCelebrationRemainingMs: number;
  victoryCelebrationDisplaySec: number;
  victoryCount: number;
  buildBoostRemainingSec: number;
  shieldRemainingSec: number;
  buildersPower: number;
  destroyersPower: number;
  buildersPct: number;
  destroyersPct: number;
  activeCallout: ActiveInteractionCallout | null;
}
