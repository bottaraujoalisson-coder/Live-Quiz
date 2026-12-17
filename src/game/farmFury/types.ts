export type FarmTeam = 'villain' | 'hero';
export type FarmGiftTier = 1 | 2 | 3 | 4 | 5 | 6;
export type FarmMatchPhase = 'title' | 'playing' | 'hero_countdown' | 'paused' | 'victory';
export type FarmWinner = 'villain' | 'hero' | 'draw';
export type FarmCameraMode = 'free' | 'auto';

export const INITIAL_EGGS = 10000;
export const MIN_EGGS = 0;
export const MAX_EGGS = 20000;
export const COMBO_WINDOW_MS = 5000;
export const VICTORY_COUNTDOWN_SECONDS = 10;
export const HERO_DEFENSE_COUNTDOWN_SECONDS = 10;

// Social interaction rules:
// - 100 curtidas -> player 50% slower for 5 seconds + adds 5 eggs (Villain boost)
// - 3 compartilhamentos -> player 50% faster for 5 seconds + removes 5 eggs (Hero boost)
export const LIKES_TRIGGER_THRESHOLD = 100;
export const LIKES_EGG_DELTA = 5;
export const SHARES_TRIGGER_THRESHOLD = 3;
export const SHARES_EGG_DELTA = 5;
export const SPEED_EFFECT_DURATION_SEC = 5;
export const SLOW_SPEED_MULTIPLIER = 0.5;
export const BOOST_SPEED_MULTIPLIER = 1.5;

export const COOP_SHELTER_COUNT = 6;
export const COOP_CHICKEN_COUNT = 12; // 2 resident chickens per coop
export const MAX_ACTIVE_HERO_FARMERS = 8;
export const MAX_POOL_PARTICLES = 240;
export const MAX_GROUND_EGG_INSTANCES = MAX_EGGS;

// Interior barn bounds
export const BARN_HALF_WIDTH = 16.0;
export const BARN_HALF_DEPTH = 20.0;
export const BARN_WALL_HEIGHT = 8.4;
export const BARN_ROOF_PEAK = 11.6;

// Full-barn egg scatter floor perimeter (right up to the walls, excluding solid coop footprints)
export const EGG_FLOOR_MIN_X = -BARN_HALF_WIDTH + 0.55;
export const EGG_FLOOR_MAX_X = BARN_HALF_WIDTH - 0.55;
export const EGG_FLOOR_MIN_Z = -BARN_HALF_DEPTH + 0.55;
export const EGG_FLOOR_MAX_Z = BARN_HALF_DEPTH - 0.55;

export const PLAYER_COLLISION_RADIUS = 0.78;
export const PLAYER_EYE_HEIGHT = 2.15;
export const PLAYER_SPAWN_X = 0;
export const PLAYER_SPAWN_Z = 15.2;

// Fluid 1-by-1 egg-to-vacuum auto-suction tuning
export const BASKET_FORWARD_OFFSET = 1.85;
export const BASKET_PICKUP_RADIUS = 3.6;
export const BASKET_PICKUP_INTERVAL_SEC = 0.085;
export const MAX_BASKET_PICKUPS_PER_TICK = 1;

export type NaturalPlumageKind = 'white' | 'carijo' | 'brown' | 'black';
export type NaturalEggTint = 'white' | 'ivory' | 'cream' | 'tan' | 'brown';

export interface FarmSocialRules {
  likesThreshold: number;
  likesEggs: number;
  likesSlowDurationSec: number;
  shareThreshold: number;
  shareEggs: number;
  shareBoostDurationSec: number;
}

export function createDefaultFarmSocialRules(): FarmSocialRules {
  return {
    likesThreshold: LIKES_TRIGGER_THRESHOLD,
    likesEggs: LIKES_EGG_DELTA,
    likesSlowDurationSec: SPEED_EFFECT_DURATION_SEC,
    shareThreshold: SHARES_TRIGGER_THRESHOLD,
    shareEggs: SHARES_EGG_DELTA,
    shareBoostDurationSec: SPEED_EFFECT_DURATION_SEC,
  };
}

export interface BarnObstacleAABB {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface CoopShelterDef {
  id: number;
  side: -1 | 1; // -1 West wall, +1 East wall
  x: number;
  z: number;
  facingX: number; // +1 facing East into barn, -1 facing West into barn
  exitX: number;
  exitZ: number;
}

export interface WallMountStationDef {
  id: string;
  x: number;
  y: number;
  z: number;
  rotY: number;
}

export interface FarmGiftTierDef {
  id: string;
  globalRuleId: string;
  team: FarmTeam;
  tier: FarmGiftTier;
  name: string;
  coins: number;
  eggImpact: number;
  actionTitle: string;
  actionSubtitle: string;
  badgeColor: string;
  aliases: readonly string[];
}

/**
 * Fixed 6-tier gift table per side for Fúria na Granja:
 * Presente 1:   1 moeda   ->     12 ovos
 * Presente 2:  10 moedas  ->    130 ovos
 * Presente 3:  30 moedas  ->    420 ovos
 * Presente 4: 100 moedas  ->  1.450 ovos
 * Presente 5: 200 moedas  ->  3.000 ovos
 * Presente 6: 500 moedas  -> 10.000 ovos
 * Paired with 100% exclusive Fúria na Granja 3D henhouse animations & pure barn acoustics.
 */
export const VILLAIN_GIFT_TIERS: readonly FarmGiftTierDef[] = [
  {
    id: 'villain-tier-1',
    globalRuleId: 'global-destroyer-1',
    team: 'villain',
    tier: 1,
    name: 'Ice Cream Cone',
    coins: 1,
    eggImpact: 12,
    actionTitle: 'Rajada do Galinheiro',
    actionSubtitle: '2 galinhas saem do ninho e botam ovos',
    badgeColor: '#FF3B5C',
    aliases: ['ice cream cone', 'ice cream', 'icecream', 'sorvete', 'casquinha', 'bombinha'],
  },
  {
    id: 'villain-tier-2',
    globalRuleId: 'global-destroyer-3',
    team: 'villain',
    tier: 2,
    name: 'Lollipop',
    coins: 10,
    eggImpact: 130,
    actionTitle: 'Chuva de Ovos',
    actionSubtitle: '4 galinhas saem em voo rasante pelo celeiro',
    badgeColor: '#FB7185',
    aliases: ['lollipop', 'pirulito', 'tnt', 'balao'],
  },
  {
    id: 'villain-tier-3',
    globalRuleId: 'global-destroyer-5',
    team: 'villain',
    tier: 3,
    name: 'Capybara',
    coins: 30,
    eggImpact: 420,
    actionTitle: 'Esquadrão do Galinheiro',
    actionSubtitle: '6 galinhas saem dos ninhos em revoada',
    badgeColor: '#EC4899',
    aliases: ['capybara', 'capivara', 'barril', 'mega barril', 'perfume'],
  },
  {
    id: 'villain-tier-4',
    globalRuleId: 'global-destroyer-6',
    team: 'villain',
    tier: 4,
    name: 'Hand Hearts',
    coins: 100,
    eggImpact: 1450,
    actionTitle: 'Invasão das Galinhas',
    actionSubtitle: '8 galinhas espalham ovos por todo o celeiro',
    badgeColor: '#EF4444',
    aliases: [
      'hand hearts',
      'coracao nas maos',
      'coração nas mãos',
      'coracao',
      'coração',
      'heart',
      'bomba nuclear',
    ],
  },
  {
    id: 'villain-tier-5',
    globalRuleId: 'global-destroyer-7',
    team: 'villain',
    tier: 5,
    name: 'Bowknot',
    coins: 200,
    eggImpact: 3000,
    actionTitle: 'Fúria Total dos Ninhos',
    actionSubtitle: 'Revoada máxima de 10 galinhas pelo celeiro!',
    badgeColor: '#FFC83D',
    aliases: ['bowknot', 'laco', 'laço'],
  },
  {
    id: 'villain-tier-6',
    globalRuleId: 'farm-destroyer-6',
    team: 'villain',
    tier: 6,
    name: 'Money Gun',
    coins: 500,
    eggImpact: 10000,
    actionTitle: 'Avalanche de Ovos',
    actionSubtitle: 'Todas as 12 galinhas invadem o celeiro com +10.000 ovos!',
    badgeColor: '#F59E0B',
    aliases: ['money gun', 'moneygun', 'pistola de dinheiro'],
  },
] as const;

export const HERO_GIFT_TIERS: readonly FarmGiftTierDef[] = [
  {
    id: 'hero-tier-1',
    globalRuleId: 'global-builder-1',
    team: 'hero',
    tier: 1,
    name: 'Rose',
    coins: 1,
    eggImpact: 12,
    actionTitle: 'Aspirador do Teto',
    actionSubtitle: 'Aspirador desce do teto e suga ovos do chão',
    badgeColor: '#2DE08A',
    aliases: ['rose', 'rosa', 'flor', 'flower', 'gg', 'drone pequeno'],
  },
  {
    id: 'hero-tier-2',
    globalRuleId: 'global-builder-3',
    team: 'hero',
    tier: 2,
    name: 'Tiny Diny',
    coins: 10,
    eggImpact: 130,
    actionTitle: 'Aspirador Rápido',
    actionSubtitle: 'Aspirador desce do teto em alta velocidade',
    badgeColor: '#34D399',
    aliases: ['tiny diny', 'dino', 'dinossauro', 'cafe', 'café', 'coffee'],
  },
  {
    id: 'hero-tier-3',
    globalRuleId: 'global-builder-5',
    team: 'hero',
    tier: 3,
    name: 'Doughnut',
    coins: 30,
    eggImpact: 420,
    actionTitle: 'Aspirador Turbo',
    actionSubtitle: 'Aspirador turbo desce do teto sugando ovos',
    badgeColor: '#22C55E',
    aliases: ['doughnut', 'donut', 'rosquinha', 'chapeu', 'chapéu', 'hat'],
  },
  {
    id: 'hero-tier-4',
    globalRuleId: 'global-builder-6',
    team: 'hero',
    tier: 4,
    name: 'Confetti',
    coins: 100,
    eggImpact: 1450,
    actionTitle: 'Vórtice do Teto',
    actionSubtitle: 'Super aspirador desce do teto com vórtice turbo',
    badgeColor: '#0EA5E9',
    aliases: ['confetti', 'confete', 'coroa', 'crown', 'leao', 'leão'],
  },
  {
    id: 'hero-tier-5',
    globalRuleId: 'global-builder-7',
    team: 'hero',
    tier: 5,
    name: 'Gold Medal',
    coins: 200,
    eggImpact: 3000,
    actionTitle: 'Super Aspirador Dourado',
    actionSubtitle: 'Mega aspirador dourado desce do teto em vórtice máximo!',
    badgeColor: '#FFC83D',
    aliases: ['gold medal', 'medalha de ouro'],
  },
  {
    id: 'hero-tier-6',
    globalRuleId: 'farm-builder-6',
    team: 'hero',
    tier: 6,
    name: "You're Amazing",
    coins: 500,
    eggImpact: 10000,
    actionTitle: 'Mega Vórtice Supremo',
    actionSubtitle: 'Super aspirador supremo desce do teto sugando 10.000 ovos!',
    badgeColor: '#FACC15',
    aliases: ["you're amazing", 'you’re amazing', 'youre amazing'],
  },
] as const;

export const ALL_FARM_GIFT_TIERS: readonly FarmGiftTierDef[] = [
  ...VILLAIN_GIFT_TIERS,
  ...HERO_GIFT_TIERS,
];

export interface FarmDonorIdentity {
  viewerId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  giftName: string;
  tier: FarmGiftTier;
  eggsDelta: number;
  comboMultiplier: number;
  highlightUntilMs: number;
  accentColor: string;
}

export interface FarmRankingEntry {
  viewerId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  totalEggs: number;
  totalGifts: number;
  lastGiftName: string;
  lastActiveAt: number;
}

export interface FarmTeamComboState {
  streak: number;
  multiplier: number;
  lastGiftAtMs: number;
  expiresAtMs: number;
  lastDonorName: string;
}

export interface FarmMaxSessionCombo {
  viewerId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  giftName: string;
  comboCount: number;
}

export type CoopChickenBehaviorState = 'sheltered' | 'exiting_coop' | 'laying' | 'returning_coop';

export interface CoopChicken3D {
  id: number;
  coopId: number;
  bayIndex: number;
  plumageKind: NaturalPlumageKind;
  plumageHex: number;
  accentHex: number;
  homeX: number;
  homeY: number;
  homeZ: number;
  homeYaw: number;
  exitX: number;
  exitZ: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  bank: number;
  scale: number;
  targetScale: number;
  wingPhase: number;
  idlePhase: number;
  behavior: CoopChickenBehaviorState;
  actionTier: FarmGiftTier;
  elapsed: number;
  duration: number;
  swoopCenterX: number;
  swoopCenterY: number;
  swoopCenterZ: number;
  swoopRadiusX: number;
  swoopRadiusZ: number;
  arcDir: 1 | -1;
  layDropTimer: number;
  flashTimer: number;
  donor: FarmDonorIdentity | null;
}

export type HeroFarmerTool = 'wheelbarrow' | 'broom' | 'vacuum' | 'super_vacuum';

export interface ActiveHeroFarmer3D {
  id: number;
  slotIndex: number;
  shirtHex: number;
  hatHex: number;
  tool: HeroFarmerTool;
  tier: FarmGiftTier;
  x: number;
  y: number;
  z: number;
  yaw: number;
  targetX: number;
  targetZ: number;
  speed: number;
  stridePhase: number;
  actionPhase: number;
  elapsed: number;
  duration: number;
  vacuumPulseTimer: number;
  pendingEggsToSuck: number;
  suctionCarry: number;
  suctionRatePerSec: number;
  flashTimer: number;
  donor: FarmDonorIdentity;
}

export interface PlayerFirstPersonState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  pitch: number;
  bobPhase: number;
  isMoving: boolean;
  speed: number;
}

export interface PlayerMoveInput {
  forward: number;
  right: number;
}

export interface HeroFirstPersonState {
  tool: 'basket' | 'wheelbarrow' | 'broom' | 'vacuum' | 'super_vacuum';
  mode: 'idle' | 'collect' | 'sweep' | 'vacuum' | 'super_clean';
  modeTimer: number;
  actionPhase: number;
  suctionActive: boolean;
  recoil: number;
  flashTimer: number;
  basketBounce: number;
  basketEggsVisual: number;
  donor: FarmDonorIdentity | null;
}

export interface GroundEggSlot3D {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  tiltX: number;
  tiltZ: number;
  tint: NaturalEggTint;
}

export interface FallingEgg3D {
  id: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotX: number;
  rotZ: number;
  vRot: number;
  colorHex: number;
  scale: number;
}

export interface VacuumedEgg3D {
  id: number;
  x: number;
  y: number;
  z: number;
  startX: number;
  startY: number;
  startZ: number;
  targetMode: 'player_basket' | 'farmer';
  targetFarmerId: number | null;
  progress: number;
  duration: number;
  colorHex: number;
}

export interface PooledFarmParticle3D {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  life: number;
  maxLife: number;
  size: number;
  colorHex: number;
  kind: 'feather' | 'spark' | 'shell' | 'combo';
}

export interface FloatingEggCallout3D {
  id: number;
  team: FarmTeam;
  worldX: number;
  worldY: number;
  worldZ: number;
  vy: number;
  text: string;
  subtext: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface BarnShockwave3D {
  id: number;
  x: number;
  z: number;
  radius: number;
  maxRadius: number;
  colorHex: number;
  life: number;
  maxLife: number;
}

export interface TopOneTakeoverAlert {
  id: number;
  team: FarmTeam;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  totalEggs: number;
  expiresAtMs: number;
}

export interface FarmActionFeedItem {
  id: number;
  team: FarmTeam;
  tier: FarmGiftTier;
  username: string;
  avatarUrl: string | null;
  giftName: string;
  eggsDelta: number;
  comboMultiplier: number;
  timestamp: number;
}

export interface ProjectedChickenDonorMarker {
  chickenId: number;
  screenX: number;
  screenY: number;
  visible: boolean;
  donor: FarmDonorIdentity;
}

export interface ProjectedFarmerDonorMarker {
  farmerId: number;
  screenX: number;
  screenY: number;
  visible: boolean;
  tool: HeroFarmerTool;
  donor: FarmDonorIdentity;
}

export interface ProjectedCalloutMarker {
  id: number;
  team: FarmTeam;
  screenX: number;
  screenY: number;
  alpha: number;
  text: string;
  subtext: string;
  color: string;
}

export interface FarmFuryWorldState {
  phase: FarmMatchPhase;
  winner: FarmWinner | null;
  winReason: string | null;
  eggCount: number;
  initialEggs: number;
  minEggs: number;
  maxEggs: number;
  roundNumber: number;
  victoryCount: number;
  villainRoundWins: number;
  heroRoundWins: number;
  totalVillainEggs: number;
  totalHeroEggs: number;
  villainInteractionPoints: number;
  heroInteractionPoints: number;
  basketCollectedEggs: number;
  basketPickupTimer: number;
  victoryCountdownSec: number;
  heroVictoryCountdownSec: number;
  // Social interaction accumulators & exact 5s wall-clock speed effect timers
  likesAccumulator: number;
  sharesAccumulator: number;
  slowEffectTimerSec: number;
  speedBoostTimerSec: number;
  maxSessionCombo: FarmMaxSessionCombo | null;
  coopShelters: CoopShelterDef[];
  coopChickens: CoopChicken3D[];
  activeFarmers: ActiveHeroFarmer3D[];
  activeVillainDonor: FarmDonorIdentity | null;
  player: PlayerFirstPersonState;
  hero: HeroFirstPersonState;
  villainCombo: FarmTeamComboState;
  heroCombo: FarmTeamComboState;
  topVillains: FarmRankingEntry[];
  topHeroes: FarmRankingEntry[];
  topOneAlert: TopOneTakeoverAlert | null;
  recentFeed: FarmActionFeedItem[];
  obstacles: BarnObstacleAABB[];
  groundEggSlots: GroundEggSlot3D[];
  dirtyEggIndices: number[];
  fallingEggs: FallingEgg3D[];
  vacuumedEggs: VacuumedEgg3D[];
  particles: PooledFarmParticle3D[];
  particleCursor: number;
  floatingCallouts: FloatingEggCallout3D[];
  shockwaves: BarnShockwave3D[];
  barnPulseHex: number;
  barnPulseIntensity: number;
  lanternSwingImpulse: number;
  victoryConfettiTimer: number;
  cameraMode: FarmCameraMode;
  cameraShakeTrauma: number;
  cameraFovKick: number;
  hitstopTimer: number;
  screenFlashAlpha: number;
  screenFlashColor: string;
  worldTime: number;
  nextEntityId: number;
}

export interface FarmGiftInput {
  team: FarmTeam;
  tier: FarmGiftTier;
  viewerId: string;
  username: string;
  displayName?: string;
  avatarUrl?: string | null;
  giftName?: string;
  repeatCount?: number;
  /** Optional explicit egg impact per unit (for 1:1 parity with CommunityTowerGiftRule.blockAmount) */
  eggDeltaOverride?: number;
  coins?: number;
}

export interface FarmGiftApplyResult {
  team: FarmTeam;
  tier: FarmGiftTier;
  baseEggs: number;
  comboStreak: number;
  comboMultiplier: number;
  appliedEggs: number;
  nextEggCount: number;
  dispatchedChickenCount: number;
  activeFarmerCount: number;
  isComboBoosted: boolean;
  isMajorDonation: boolean;
  newTopOne: TopOneTakeoverAlert | null;
  winnerTriggered: FarmWinner | null;
}

export interface FarmSocialEffectResult {
  kind: 'likes_slow' | 'shares_boost';
  triggeredCount: number;
  appliedEggs: number;
  remainingAccumulator: number;
  effectDurationSec: number;
  nextEggCount: number;
  speedMultiplier: number;
  winnerTriggered: FarmWinner | null;
}

export interface BasketCollectResult {
  collectedCount: number;
  winnerTriggered: FarmWinner | null;
}

export interface FarmHudSnapshot {
  phase: FarmMatchPhase;
  winner: FarmWinner | null;
  winReason: string | null;
  eggCount: number;
  visibleFloorEggs: number;
  progressPct: number;
  heroPct: number;
  villainPct: number;
  villainInteractionPoints: number;
  heroInteractionPoints: number;
  villainInteractionPct: number;
  heroInteractionPct: number;
  victoryCountdownSec: number;
  heroVictoryCountdownSec: number;
  heroVictoryCountdownExactSec: number;
  roundNumber: number;
  victoryCount: number;
  villainRoundWins: number;
  heroRoundWins: number;
  totalVillainEggs: number;
  totalHeroEggs: number;
  basketCollectedEggs: number;
  likesAccumulator: number;
  sharesAccumulator: number;
  slowRemainingSec: number;
  slowDisplay: string;
  speedBoostRemainingSec: number;
  speedBoostDisplay: string;
  playerSpeedMultiplier: number;
  maxSessionCombo: FarmMaxSessionCombo | null;
  activeChickenCount: number;
  shelteredChickenCount: number;
  activeFarmerCount: number;
  cameraMode: FarmCameraMode;
  playerPos: { x: number; z: number; yaw: number };
  villainCombo: {
    streak: number;
    multiplier: number;
    remainingMs: number;
    lastDonorName: string;
  };
  heroCombo: {
    streak: number;
    multiplier: number;
    remainingMs: number;
    lastDonorName: string;
  };
  activeVillainDonor: FarmDonorIdentity | null;
  activeHeroDonor: FarmDonorIdentity | null;
  topVillains: FarmRankingEntry[];
  topHeroes: FarmRankingEntry[];
  topOneAlert: TopOneTakeoverAlert | null;
  recentFeed: FarmActionFeedItem[];
}

export interface SimulatedFarmViewer {
  viewerId: string;
  username: string;
  displayName: string;
  preferredTeam: FarmTeam;
  avatarUrl: string;
}

function buildSvgAvatarDataUri(initials: string, bgA: string, bgB: string, ring: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bgA}"/><stop offset="100%" stop-color="${bgB}"/></linearGradient></defs><circle cx="48" cy="48" r="46" fill="url(#g)" stroke="${ring}" stroke-width="4"/><circle cx="48" cy="36" r="14" fill="rgba(255,255,255,0.22)"/><path d="M22 80c5-15 16-22 26-22s21 7 26 22" fill="rgba(255,255,255,0.18)"/><text x="48" y="57" text-anchor="middle" font-family="Arial,sans-serif" font-weight="900" font-size="30" fill="#FFFFFF">${initials}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const SIMULATED_FARM_VIEWERS: readonly SimulatedFarmViewer[] = [
  {
    viewerId: 'sim_vilao_1',
    username: 'galo_caos',
    displayName: 'Galo do Caos',
    preferredTeam: 'villain',
    avatarUrl: buildSvgAvatarDataUri('GC', '#E11D48', '#991B1B', '#FDE047'),
  },
  {
    viewerId: 'sim_vilao_2',
    username: 'raquel_ovos',
    displayName: 'Raquel Ovos',
    preferredTeam: 'villain',
    avatarUrl: buildSvgAvatarDataUri('RO', '#EA580C', '#9A3412', '#FDBA74'),
  },
  {
    viewerId: 'sim_vilao_3',
    username: 'bruno_penas',
    displayName: 'Bruno Penas',
    preferredTeam: 'villain',
    avatarUrl: buildSvgAvatarDataUri('BP', '#DB2777', '#831843', '#F9A8D4'),
  },
  {
    viewerId: 'sim_vilao_4',
    username: 'dona_chocadeira',
    displayName: 'Dona Chocadeira',
    preferredTeam: 'villain',
    avatarUrl: buildSvgAvatarDataUri('DC', '#DC2626', '#7F1D1D', '#FCA5A5'),
  },
  {
    viewerId: 'sim_heroi_1',
    username: 'chico_turbo',
    displayName: 'Chico Turbo',
    preferredTeam: 'hero',
    avatarUrl: buildSvgAvatarDataUri('CT', '#059669', '#065F46', '#6EE7B7'),
  },
  {
    viewerId: 'sim_heroi_2',
    username: 'mari_colheita',
    displayName: 'Mari Colheita',
    preferredTeam: 'hero',
    avatarUrl: buildSvgAvatarDataUri('MC', '#0284C7', '#075985', '#7DD3FC'),
  },
  {
    viewerId: 'sim_heroi_3',
    username: 'ze_aspirador',
    displayName: 'Zé Aspirador',
    preferredTeam: 'hero',
    avatarUrl: buildSvgAvatarDataUri('ZA', '#16A34A', '#14532D', '#BEF264'),
  },
  {
    viewerId: 'sim_heroi_4',
    username: 'bia_fazenda',
    displayName: 'Bia Fazenda',
    preferredTeam: 'hero',
    avatarUrl: buildSvgAvatarDataUri('BF', '#D97706', '#78350F', '#FDE68A'),
  },
] as const;
