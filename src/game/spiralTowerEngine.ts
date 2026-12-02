export type SpiralTowerMatchState =
  | 'SUBINDO'
  | 'SALTANDO'
  | 'CAINDO'
  | 'NO_TOPO'
  | 'CONTAGEM_REGRESSIVA'
  | 'VITORIA'
  | 'REINICIANDO';

export type CharacterAnimState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'jump_prepare'
  | 'jump'
  | 'land'
  | 'fall'
  | 'slip'
  | 'pushed_forward'
  | 'pushed_back'
  | 'victory';

export type GiftEffectType =
  | 'impulso'
  | 'superpulo'
  | 'foguete'
  | 'protecao'
  | 'turbo'
  | 'coco'
  | 'escorregao'
  | 'vento'
  | 'peso'
  | 'tropeco'
  | 'tempestade'
  | 'cafe_magico'
  | 'presente_live'
  | 'novo_seguidor'
  | 'compartilhar_live'
  | 'curtir_live'
  | 'entrar_live';

export type GiftEffectPolarity = 'positive' | 'negative';
export type GiftBannerPolarity = 'positive' | 'negative' | 'neutral';

export type TowerScreenAspect = '16:9' | '9:16';
export type TowerControlDevice = 'desktop' | 'mobile';

export interface ManualControlInput {
  moveX: number; // -1 (left) to +1 (right) relative to fixed camera view
  moveZ: number; // -1 (backward) to +1 (forward) relative to fixed camera view
  jumpPressed: boolean;
  cameraYawOffset: number;
  cameraPitchOffset: number;
  cameraZoom: number;
}

export interface SpiralTowerConfig {
  totalSteps: number;
  spiralRadius: number;
  angularStepRad: number;
  stepHeightDelta: number;
  platformWidth: number;
  platformDepth: number;
  platformThickness: number;
  summitRadius: number;
  jumpDistance: number;
  difficultyMultiplier: number;
  gravity: number;
  summitCountdownSec: number;
  victoryCelebrationSec: number;
}

export interface SpiralStepData {
  stepNumber: number; // 1 to 1000
  index: number; // 0 to 999
  angleRad: number;
  x: number;
  y: number; // Top surface height
  z: number;
  rotationY: number;
  width: number;
  depth: number;
  thickness: number;
  isSummit: boolean;
  isMilestone: boolean;
  colliderRadius: number;
}

export const MAX_TOWER_GIFTS_PER_SIDE = 6;

export interface GiftEffectRule {
  id: string;
  effectType: GiftEffectType;
  label: string;
  description: string;
  stepDelta: number; // Positive integer (1..1000) — climbs (+stepDelta) for Hero, descends (-stepDelta) for Villain
  stepDeltaLabel: string;
  polarity: GiftEffectPolarity;
  giftNameMatcher: string;
  selectedGiftId?: number | null;
  selectedGiftName?: string | null;
  selectedGiftImageUrl?: string | null;
  secondaryGiftId?: number | null;
  secondaryGiftName?: string | null;
  secondaryGiftImageUrl?: string | null;
  minDiamonds: number;
  requiredQuantity: number;
  intensity: number;
  durationSec: number;
  enabled: boolean;
}

export interface IncomingTikTokGiftPayload {
  eventId: string;
  senderUniqueId: string;
  senderNickname: string;
  senderAvatarUrl: string | null;
  giftId?: number;
  giftName: string;
  giftImageUrl: string | null;
  giftType?: number; // 1 = streakable TikTok combo gift; 0/other = instant single gift
  groupId?: string; // TikTok streak combo identifier when available
  groupCount?: number; // TikTok bundle multiplier per tap (e.g. 5x, 10x, 99x)
  repeatCount: number;
  repeatEnd?: boolean;
  diamondCount: number; // Total diamonds reported on the packet (or unit * repeatCount * groupCount)
  unitDiamonds?: number; // Unit diamond value per gift
  serverDeltaCount?: number; // Exact incremental units pre-verified by the server
  serverDeltaDiamonds?: number; // Exact incremental diamonds pre-verified by the server
  timestamp: number;
}

export interface QueuedGiftAction {
  queueId: string;
  eventId: string;
  ruleId?: string;
  senderUniqueId: string;
  senderNickname: string;
  senderAvatarUrl: string | null;
  giftName: string;
  giftImageUrl: string | null;
  repeatCount: number;
  diamondCount: number;
  effectType: GiftEffectType;
  effectLabel: string;
  polarity: GiftBannerPolarity;
  stepDelta: number;
  intensity: number;
  durationSec: number;
  stacks: number;
  isActionGift?: boolean;
  powerCredited?: boolean;
  createdAt: number;
}

export interface GiftComboStreakRecord {
  lastRepeatCount: number;
  lastTimestampMs: number;
  ended: boolean;
}

export type GiftComboTrackerState = Record<string, GiftComboStreakRecord>;

export interface GiftComboDeltaResult {
  deltaCount: number;
  deltaDiamonds: number;
  cumulativeCount: number;
  unitDiamonds: number;
  comboKey: string;
  isNewCombo: boolean;
  nextTracker: GiftComboTrackerState;
}

export interface ActiveGiftEffect {
  id: string;
  effectType: GiftEffectType;
  label: string;
  polarity: GiftEffectPolarity;
  senderNickname: string;
  giftName: string;
  intensity: number;
  startedAtMs: number;
  expiresAtMs: number;
  remainingSec: number;
}

export type CharacterAirAnimStyle = 'jump_fly' | 'helicopter';

export interface CharacterPhysicsState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotationY: number;
  currentStep: number; // 1..1000 (last grounded / active platform)
  targetStep: number; // 1..1000
  phaseOnStep: number;
  jumpElapsedSec: number;
  jumpDurationSec: number;
  jumpStartX: number;
  jumpStartY: number;
  jumpStartZ: number;
  jumpTargetX: number;
  jumpTargetY: number;
  jumpTargetZ: number;
  jumpApexHeight: number;
  willMissJump: boolean;
  fallRecoveryStep: number;
  grounded: boolean;
  coyoteTimeRemainingSec: number;
  jumpBufferRemainingSec: number;
  landTimerRemainingSec: number;
  flightActive: boolean; // true during fluid gift push/boost along the spiral
  pushDirection: 1 | -1; // +1 pushed forward/up, -1 pushed backward/down
  pushStartStepFloat: number;
  pushCurrentStepFloat: number;
  jumpLaunchYaw: number; // locked heading at jump takeoff so jumps move in a straight line (never curving)
  isSomersaultJump: boolean; // true ONLY when movement + jump are active at takeoff ("mortal")
  somersaultDir: 1 | -1; // +1 forward somersault, -1 backward somersault
  airAnimStyle: CharacterAirAnimStyle; // alternates automatically between 'jump_fly' and 'helicopter'
  jumpCycleCount: number; // increments on every jump/flight movement
  animState: CharacterAnimState;
  climbSpeedStepsPerSec: number;
  lateralDriftOffset: number;
}

export type TowerRoundWinner = 'hero' | 'villain' | null;

export const NEW_FOLLOWER_STEP_DELTA = 20;
export const FOLLOWER_SHIELD_DURATION_MS = 0;

export const VICTORY_CELEBRATION_SEC = 10;

export const SHARE_SPEED_THRESHOLD = 5;
export const SHARE_STEP_DELTA = 10;
export const SHARE_SPEED_MULTIPLIER = 1.5;
export const SHARE_SPEED_DURATION_MS = 10000;

export const LIKE_SPEED_THRESHOLD = 100;
export const LIKE_STEP_DELTA = 10;
export const LIKE_SPEED_MULTIPLIER = 0.5;
export const LIKE_SPEED_DURATION_MS = 10000;

export type SpeedModifierMode = 'normal' | 'boost' | 'slow';
export type SpeedModifierSource = 'share' | 'like' | null;

export interface SpeedModifierState {
  active: boolean;
  multiplier: number;
  mode: SpeedModifierMode;
  source: SpeedModifierSource;
  remainingMs: number;
  remainingSec: number;
  durationMs: number;
  triggeredByNickname: string;
  triggeredByAvatarUrl: string | null;
  activatedAtSimMs: number;
}

export interface FollowerShieldState {
  active: boolean;
  protectorUniqueId: string;
  protectorNickname: string;
  protectorAvatarUrl: string | null;
  remainingMs: number;
  remainingSec: number;
  durationMs: number;
  activatedAtSimMs: number;
}

export interface BlockedVillainNotice {
  id: string;
  villainNickname: string;
  villainAvatarUrl: string | null;
  giftName: string;
  giftImageUrl: string | null;
  repeatCount: number;
  protectorNickname: string;
  protectorAvatarUrl: string | null;
  createdAt: number;
}

export interface TowerPowerBarSnapshot {
  heroPower: number;
  villainPower: number;
  totalPower: number;
  heroPct: number;
  villainPct: number;
  leader: 'hero' | 'villain' | 'tie';
}

export interface SpiralTowerSimulationState {
  config: SpiralTowerConfig;
  matchState: SpiralTowerMatchState;
  character: CharacterPhysicsState;
  manualInput: ManualControlInput;
  visitedSteps: number[]; // Platforms stepped on during the current match (colored); unvisited stay cement gray
  victories: number;
  roundNumber: number;
  roundHeroPower: number; // Total steps (casas) contributed by Hero actions during current round
  roundVillainPower: number; // Total steps (casas) contributed by Villain actions during current round
  heroRoundWins: number; // Cumulative rounds won by Hero
  villainRoundWins: number; // Cumulative rounds won by Villain
  lastRoundWinner: TowerRoundWinner;
  currentRunId: number;
  lastScoredRunId: number;
  countdownRemainingMs: number;
  countdownDisplaySec: number;
  autoPlayEnabled: boolean;
  victoryCelebrationRemainingMs: number;
  victoryCelebrationDisplaySec: number;
  followerShield: FollowerShieldState;
  speedModifier: SpeedModifierState;
  lastBlockedVillain: BlockedVillainNotice | null;
  activeEffects: ActiveGiftEffect[];
  giftQueue: QueuedGiftAction[];
  lastBannerGift: QueuedGiftAction | null;
  simTimeMs: number;
}

/**
 * Wide platforms (4.2m width x 2.85m depth) arranged along a gently curving 28.0m radius spiral
 * (angularStepRad = 0.161 rad ≈ 9.2° per step) with a generous ~1.65m jumpable gap and 0.68m rise per step
 * so platforms never look bunched together.
 */
export const DEFAULT_SPIRAL_TOWER_CONFIG: SpiralTowerConfig = {
  totalSteps: 2000,
  spiralRadius: 28.0,
  angularStepRad: 0.161,
  stepHeightDelta: 0.68,
  platformWidth: 4.2,
  platformDepth: 2.85,
  platformThickness: 0.42,
  summitRadius: 6.4,
  jumpDistance: 4.5,
  difficultyMultiplier: 1.0,
  gravity: 22.0,
  summitCountdownSec: 10,
  victoryCelebrationSec: VICTORY_CELEBRATION_SEC,
};

export const DEFAULT_MANUAL_CONTROL_INPUT: ManualControlInput = {
  moveX: 0,
  moveZ: 0,
  jumpPressed: false,
  cameraYawOffset: 0,
  cameraPitchOffset: 0,
  cameraZoom: 1.0,
};

export function formatStepDeltaLabel(polarity: GiftEffectPolarity, stepDelta: number): string {
  const safe = Math.max(
    1,
    Math.min(DEFAULT_SPIRAL_TOWER_CONFIG.totalSteps, Math.round(stepDelta || 1)),
  );
  const formatted = safe.toLocaleString('pt-BR');
  const unit = safe === 1 ? 'degrau' : 'degraus';
  return polarity === 'positive' ? `Subir +${formatted} ${unit}` : `Descer -${formatted} ${unit}`;
}

export const DEFAULT_GIFT_EFFECT_RULES: GiftEffectRule[] = [
  {
    id: 'rule-impulso',
    effectType: 'impulso',
    label: 'Subir #1',
    description: 'Empurra o personagem para cima na torre.',
    stepDelta: 15,
    stepDeltaLabel: 'Subir +15 degraus',
    polarity: 'positive',
    giftNameMatcher: 'Rose, TikTok',
    selectedGiftId: 5655,
    selectedGiftName: 'Rose',
    selectedGiftImageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/eba3a9bb85c33e017f3648eaf88d7189~tplv-obj.webp',
    secondaryGiftId: 5269,
    secondaryGiftName: 'TikTok',
    secondaryGiftImageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/802a21ae29f9fae5abe3693de9f874bd~tplv-obj.webp',
    minDiamonds: 1,
    requiredQuantity: 1,
    intensity: 1.0,
    durationSec: 0,
    enabled: true,
  },
  {
    id: 'rule-superpulo',
    effectType: 'superpulo',
    label: 'Subir #2',
    description: 'Empurra o personagem para cima na torre.',
    stepDelta: 40,
    stepDeltaLabel: 'Subir +40 degraus',
    polarity: 'positive',
    giftNameMatcher: 'Finger Heart, Coração com os dedos, Panda',
    selectedGiftId: 5487,
    selectedGiftName: 'Finger Heart',
    selectedGiftImageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/a4c4dc437fd3a6632aba149769491f49.png~tplv-obj.webp',
    secondaryGiftId: 37,
    secondaryGiftName: 'Panda',
    secondaryGiftImageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/77259f70262b6632b9926a4a7ed12391~tplv-obj.png',
    minDiamonds: 5,
    requiredQuantity: 1,
    intensity: 1.0,
    durationSec: 0,
    enabled: true,
  },
  {
    id: 'rule-turbo',
    effectType: 'turbo',
    label: 'Subir #3',
    description: 'Empurra o personagem para cima na torre.',
    stepDelta: 90,
    stepDeltaLabel: 'Subir +90 degraus',
    polarity: 'positive',
    giftNameMatcher: 'Tiny Diny, Dino, Dinossauro, Lollipop, Pirulito',
    selectedGiftId: 6560,
    selectedGiftName: 'Tiny Diny',
    selectedGiftImageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/3851a489dea62b3a9fe99f61de5470ae~tplv-obj.webp',
    secondaryGiftId: 5657,
    secondaryGiftName: 'Lollipop',
    secondaryGiftImageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/7d055532898d2060101306de62b89882~tplv-obj.png',
    minDiamonds: 10,
    requiredQuantity: 1,
    intensity: 1.0,
    durationSec: 0,
    enabled: true,
  },
  {
    id: 'rule-protecao',
    effectType: 'protecao',
    label: 'Subir #4',
    description: 'Empurra o personagem para cima na torre.',
    stepDelta: 280,
    stepDeltaLabel: 'Subir +280 degraus',
    polarity: 'positive',
    giftNameMatcher: 'Capybara, Capivara, Bouquet, Buquê',
    selectedGiftId: 14488,
    selectedGiftName: 'Capybara',
    selectedGiftImageUrl:
      'https://p16-webcast.tiktokcdn.com/img/alisg/webcast-sg/resource/6703facdac34caefbd0617a6321afe9b.png~tplv-obj.webp',
    secondaryGiftId: 5660,
    secondaryGiftName: 'Bouquet',
    secondaryGiftImageUrl:
      'https://p16-webcast.tiktokcdn.com/img/alisg/webcast-sg/resource/f1b0b043890f33ba610f2b30fffad49f.png~tplv-obj.webp',
    minDiamonds: 30,
    requiredQuantity: 1,
    intensity: 1.0,
    durationSec: 0,
    enabled: true,
  },
  {
    id: 'rule-foguete',
    effectType: 'foguete',
    label: 'Subir #5',
    description: 'Empurra o personagem para cima na torre.',
    stepDelta: 960,
    stepDeltaLabel: 'Subir +960 degraus',
    polarity: 'positive',
    giftNameMatcher: 'Cap, Boné, Little Crown, Coroa',
    selectedGiftId: 6104,
    selectedGiftName: 'Cap',
    selectedGiftImageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/6c2ab2da19249ea570a2ece5e3377f04~tplv-obj.webp',
    secondaryGiftId: 6097,
    secondaryGiftName: 'Little Crown',
    secondaryGiftImageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/cf3db11b94a975417043b53401d0afe1~tplv-obj.png',
    minDiamonds: 99,
    requiredQuantity: 1,
    intensity: 1.0,
    durationSec: 0,
    enabled: true,
  },
  {
    id: 'rule-coco',
    effectType: 'coco',
    label: 'Subir #6',
    description: 'Empurra o personagem para cima na torre.',
    stepDelta: 2000,
    stepDeltaLabel: 'Subir +2.000 degraus',
    polarity: 'positive',
    giftNameMatcher: 'Coconut, Hearts, Corações',
    selectedGiftId: 5794,
    selectedGiftName: 'Coconut',
    selectedGiftImageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/eb0923dbab5251f4c2e0496b11b55c4f~tplv-obj.webp',
    secondaryGiftId: 5586,
    secondaryGiftName: 'Hearts',
    secondaryGiftImageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/934b5a10dee8376df5870a61d2ea5cb6.png~tplv-obj.png',
    minDiamonds: 199,
    requiredQuantity: 1,
    intensity: 1.0,
    durationSec: 0,
    enabled: true,
  },
  {
    id: 'rule-escorregao',
    effectType: 'escorregao',
    label: 'Descer #1',
    description: 'Empurra o personagem para baixo na torre.',
    stepDelta: 15,
    stepDeltaLabel: 'Descer -15 degraus',
    polarity: 'negative',
    giftNameMatcher: 'GG, Heart Me',
    selectedGiftId: 6064,
    selectedGiftName: 'GG',
    selectedGiftImageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/3f02fa9594bd1495ff4e8aa5ae265eef~tplv-obj.webp',
    secondaryGiftId: 7934,
    secondaryGiftName: 'Heart Me',
    secondaryGiftImageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/d56945782445b0b8c8658ed44f894c7b~tplv-obj.webp',
    minDiamonds: 1,
    requiredQuantity: 1,
    intensity: 1.0,
    durationSec: 0,
    enabled: true,
  },
  {
    id: 'rule-peso',
    effectType: 'peso',
    label: 'Descer #2',
    description: 'Empurra o personagem para baixo na torre.',
    stepDelta: 40,
    stepDeltaLabel: 'Descer -40 degraus',
    polarity: 'negative',
    giftNameMatcher: 'Coconut Drink, Água de Coco, Mic, Microfone',
    selectedGiftId: 835936,
    selectedGiftName: 'Coconut Drink',
    selectedGiftImageUrl:
      'https://p16-webcast.tiktokcdn.com/img/alisg/webcast-sg/resource/ce27ad017f987240dc447e65ae866f4f.png~tplv-obj.webp',
    secondaryGiftId: 5650,
    secondaryGiftName: 'Mic',
    secondaryGiftImageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/8d4381b7d2272ffc14227c3705832e24~tplv-obj.png',
    minDiamonds: 5,
    requiredQuantity: 1,
    intensity: 1.0,
    durationSec: 0,
    enabled: true,
  },
  {
    id: 'rule-tropeco',
    effectType: 'tropeco',
    label: 'Descer #3',
    description: 'Empurra o personagem para baixo na torre.',
    stepDelta: 90,
    stepDeltaLabel: 'Descer -90 degraus',
    polarity: 'negative',
    giftNameMatcher: 'Rosa, Gamepad, Controle',
    selectedGiftId: 8913,
    selectedGiftName: 'Rosa',
    selectedGiftImageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/eb77ead5c3abb6da6034d3cf6cfeb438~tplv-obj.webp',
    secondaryGiftId: 6052,
    secondaryGiftName: 'Gamepad',
    secondaryGiftImageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/8ebe28a907bb6237fa3b11a97deffe96~tplv-obj.png',
    minDiamonds: 10,
    requiredQuantity: 1,
    intensity: 1.0,
    durationSec: 0,
    enabled: true,
  },
  {
    id: 'rule-vento',
    effectType: 'vento',
    label: 'Descer #4',
    description: 'Empurra o personagem para baixo na torre.',
    stepDelta: 280,
    stepDeltaLabel: 'Descer -280 degraus',
    polarity: 'negative',
    giftNameMatcher: 'Doughnut, Donut, Rosquinha, Mirror, Espelho',
    selectedGiftId: 5879,
    selectedGiftName: 'Doughnut',
    selectedGiftImageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/4e7ad6bdf0a1d860c538f38026d4e812~tplv-obj.webp',
    secondaryGiftId: 6070,
    secondaryGiftName: 'Mirror',
    secondaryGiftImageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/840b3d6e362053e4eb83af0ca7228762~tplv-obj.png',
    minDiamonds: 30,
    requiredQuantity: 1,
    intensity: 1.0,
    durationSec: 0,
    enabled: true,
  },
  {
    id: 'rule-tempestade',
    effectType: 'tempestade',
    label: 'Descer #5',
    description: 'Empurra o personagem para baixo na torre.',
    stepDelta: 960,
    stepDeltaLabel: 'Descer -960 degraus',
    polarity: 'negative',
    giftNameMatcher: 'Hat and Mustache, Chapéu, Cowboy, Paper Crane, Origami',
    selectedGiftId: 6427,
    selectedGiftName: 'Hat and Mustache',
    selectedGiftImageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/2f1e4f3f5c728ffbfa35705b480fdc92~tplv-obj.webp',
    secondaryGiftId: 5659,
    secondaryGiftName: 'Paper Crane',
    secondaryGiftImageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/0f158a08f7886189cdabf496e8a07c21~tplv-obj.png',
    minDiamonds: 99,
    requiredQuantity: 1,
    intensity: 1.0,
    durationSec: 0,
    enabled: true,
  },
  {
    id: 'rule-cafe-magico',
    effectType: 'cafe_magico',
    label: 'Descer #6',
    description: 'Empurra o personagem para baixo na torre.',
    stepDelta: 2000,
    stepDeltaLabel: 'Descer -2.000 degraus',
    polarity: 'negative',
    giftNameMatcher: 'Coffee Magic, Café Mágico, Lock and Key, Cadeado',
    selectedGiftId: 11177,
    selectedGiftName: 'Coffee Magic',
    selectedGiftImageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/resource/0cb623f44c34f77fe14c2e11bfe4ee62.png~tplv-obj.webp',
    secondaryGiftId: 5880,
    secondaryGiftName: 'Lock and Key',
    secondaryGiftImageUrl:
      'https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/2c9cec686b98281f7319b1a02ba2864a~tplv-obj.png',
    minDiamonds: 199,
    requiredQuantity: 1,
    intensity: 1.0,
    durationSec: 0,
    enabled: true,
  },
];

/**
 * Generates the mathematical coordinates, rotations, dimensions, and collision areas
 * for all 1,000 individual floating spiral platforms (with NO central pillar).
 */
export function generateSpiralTowerSteps(
  config: SpiralTowerConfig = DEFAULT_SPIRAL_TOWER_CONFIG,
): SpiralStepData[] {
  const total = Math.max(1, Math.floor(config.totalSteps));
  const steps: SpiralStepData[] = new Array(total);

  // Match the normal jumpable edge gap (~1.65m) when stepping from Step 999 onto the wider Step 1,000 summit platform
  const normalChordDist = 2 * config.spiralRadius * Math.sin(config.angularStepRad * 0.5);
  const normalEdgeGap = Math.max(1.4, normalChordDist - config.platformDepth);
  const summitChordDist = config.platformDepth * 0.5 + normalEdgeGap + config.summitRadius;
  const summitDeltaAngle =
    config.spiralRadius > 0
      ? 2 * Math.asin(Math.min(0.95, summitChordDist / (2 * config.spiralRadius)))
      : config.angularStepRad;

  for (let i = 0; i < total; i++) {
    const stepNumber = i + 1;
    const isSummit = stepNumber === total;
    const isMilestone = isSummit || stepNumber === 1 || stepNumber % 50 === 0;
    const angleRad =
      isSummit && i > 0
        ? (i - 1) * config.angularStepRad + summitDeltaAngle
        : i * config.angularStepRad;
    const radius = config.spiralRadius;

    const x = Math.cos(angleRad) * radius;
    const z = Math.sin(angleRad) * radius;
    const y = i * config.stepHeightDelta;

    // Tangent rotation so each platform (including Step 1,000) faces forward along the spiral path
    const rotationY = -angleRad;
    const width = isSummit ? config.summitRadius * 2 : config.platformWidth;
    const depth = isSummit ? config.summitRadius * 2 : config.platformDepth;
    const thickness = isSummit ? config.platformThickness * 1.6 : config.platformThickness;
    const colliderRadius = isSummit
      ? config.summitRadius
      : Math.max(config.platformWidth, config.platformDepth) * 0.58;

    steps[i] = {
      stepNumber,
      index: i,
      angleRad,
      x,
      y,
      z,
      rotationY,
      width,
      depth,
      thickness,
      isSummit,
      isMilestone,
      colliderRadius,
    };
  }

  return steps;
}

export interface SpiralTowerValidationResult {
  valid: boolean;
  totalSteps: number;
  firstStepNumber: number;
  lastStepNumber: number;
  hasSummitPlatform: boolean;
  minEdgeGapMeters: number;
  errors: string[];
}

export function validateSpiralTowerSteps(
  steps: SpiralStepData[],
  config: SpiralTowerConfig = DEFAULT_SPIRAL_TOWER_CONFIG,
): SpiralTowerValidationResult {
  const errors: string[] = [];
  const expectedTotal = Math.max(1, Math.floor(config.totalSteps));

  if (steps.length !== expectedTotal) {
    errors.push(
      `Quantidade de degraus inválida: esperado ${expectedTotal}, encontrado ${steps.length}.`,
    );
  }

  let minEdgeGapMeters = Number.POSITIVE_INFINITY;

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    const expectedNum = i + 1;
    if (step.stepNumber !== expectedNum) {
      errors.push(
        `Numeração incorreta no índice ${i}: esperado ${expectedNum}, obtido ${step.stepNumber}.`,
      );
      break;
    }

    if (i > 0) {
      const prev = steps[i - 1];
      const dx = step.x - prev.x;
      const dz = step.z - prev.z;
      const chordDist = Math.hypot(dx, dz);
      const edgeGap = step.isSummit
        ? chordDist - (prev.depth * 0.5 + step.colliderRadius)
        : chordDist - config.platformDepth;
      if (edgeGap < minEdgeGapMeters) {
        minEdgeGapMeters = edgeGap;
      }
      if (step.isSummit && edgeGap > 2.4) {
        errors.push(
          `Plataforma ${expectedTotal.toLocaleString('pt-BR')} muito distante do degrau ${prev.stepNumber} (${edgeGap.toFixed(2)}m).`,
        );
      }
      if (step.y <= prev.y) {
        errors.push(`Altura do degrau ${step.stepNumber} não é estritamente crescente.`);
        break;
      }
    }
  }

  if (!Number.isFinite(minEdgeGapMeters)) {
    minEdgeGapMeters = 0;
  }

  if (minEdgeGapMeters <= 0.15) {
    errors.push(
      `Espaço insuficiente entre degraus (${minEdgeGapMeters.toFixed(2)}m): os degraus não podem formar rampa contínua.`,
    );
  }

  const lastStep = steps[steps.length - 1];
  const hasSummitPlatform = Boolean(
    lastStep &&
      lastStep.stepNumber === expectedTotal &&
      lastStep.isSummit &&
      lastStep.colliderRadius >= config.summitRadius,
  );
  if (!hasSummitPlatform) {
    errors.push(
      `O degrau ${expectedTotal.toLocaleString('pt-BR')} não possui a plataforma final especial configurada.`,
    );
  }

  return {
    valid: errors.length === 0,
    totalSteps: steps.length,
    firstStepNumber: steps[0]?.stepNumber ?? 0,
    lastStepNumber: lastStep?.stepNumber ?? 0,
    hasSummitPlatform,
    minEdgeGapMeters,
    errors,
  };
}

export function getActiveStepColliders(
  steps: SpiralStepData[],
  currentStepNumber: number,
  windowBehind = 12,
  windowAhead = 18,
): SpiralStepData[] {
  if (steps.length === 0) return [];
  const centerIdx = Math.max(0, Math.min(steps.length - 1, currentStepNumber - 1));
  const startIdx = Math.max(0, centerIdx - windowBehind);
  const endIdx = Math.min(steps.length - 1, centerIdx + windowAhead);

  const active: SpiralStepData[] = [];
  for (let i = startIdx; i <= endIdx; i++) {
    active.push(steps[i]);
  }
  if (startIdx > 0) {
    active.unshift(steps[0]);
  }
  if (endIdx < steps.length - 1) {
    active.push(steps[steps.length - 1]);
  }
  return active;
}

/**
 * Computes a distinct, vibrant HSL color for each individual platform (0..999)
 * using the golden-angle hue ratio so adjacent steps always have clearly different colors.
 */
export function getDistinctStepColorHsl(stepIndex: number): { h: number; s: number; l: number } {
  const GOLDEN_ANGLE_NORM = 0.618033988749895;
  const h = (0.03 + stepIndex * GOLDEN_ANGLE_NORM) % 1;
  const s = 0.94 + ((stepIndex * 37) % 7) * 0.01;
  const l = 0.36 + ((stepIndex * 53) % 7) * 0.012;
  return { h, s, l };
}

export interface HeroGroundShadowState {
  visible: boolean;
  shadowY: number;
  scale: number;
  opacity: number;
}

/**
 * Projects a grounded contact shadow straight down onto the highest nearby platform surface
 * directly beneath `(charX, charZ)` (ignoring platforms above the character's feet).
 */
export function resolveHeroGroundShadowState(
  charX: number,
  charY: number,
  charZ: number,
  currentStepNumber: number,
  steps: SpiralStepData[],
): HeroGroundShadowState {
  if (steps.length === 0) {
    return { visible: false, shadowY: charY, scale: 1, opacity: 0 };
  }
  const nearby = getActiveStepColliders(steps, currentStepNumber, 6, 8);
  let bestStepY = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < nearby.length; i++) {
    const step = nearby[i];
    if (step.y > charY + 0.15) continue;
    if (isPointOverPlatformSurface(charX, charZ, step, 0.04) && step.y > bestStepY) {
      bestStepY = step.y;
    }
  }
  if (!Number.isFinite(bestStepY)) {
    return { visible: false, shadowY: charY, scale: 0.5, opacity: 0 };
  }
  const heightAbove = Math.max(0, charY - bestStepY);
  if (heightAbove > 4.2) {
    return { visible: false, shadowY: bestStepY + 0.022, scale: 0.4, opacity: 0 };
  }
  const t = Math.min(1, heightAbove / 4.2);
  const scale = 1.0 - t * 0.52;
  const opacity = (1 - t * 0.82) * 0.54;
  return {
    visible: opacity > 0.04,
    shadowY: bestStepY + 0.022,
    scale,
    opacity,
  };
}

/**
 * Evaluates a smooth 3D point strictly along the spiral arc for a continuous `stepFloat` (1..totalSteps).
 * Used so gift-driven pushes glide/hop naturally along the spiral steps instead of teleporting across empty space.
 */
export function evaluateSpiralArcPoint(
  steps: SpiralStepData[],
  stepFloat: number,
  config: SpiralTowerConfig,
): { x: number; y: number; z: number; yaw: number } {
  const total = steps.length;
  const clamped = Math.max(1, Math.min(total, stepFloat));
  const idx0 = Math.max(0, Math.min(total - 1, Math.floor(clamped) - 1));
  const idx1 = Math.min(total - 1, idx0 + 1);
  const frac = clamped - Math.floor(clamped);
  const s0 = steps[idx0];
  const s1 = steps[idx1];

  if (idx0 === idx1) {
    return {
      x: s0.x,
      y: s0.y,
      z: s0.z,
      yaw: getSpiralForwardYaw(steps, s0.stepNumber),
    };
  }

  const angle = s0.angleRad + (s1.angleRad - s0.angleRad) * frac;
  const x = Math.cos(angle) * config.spiralRadius;
  const z = Math.sin(angle) * config.spiralRadius;
  const y = s0.y + (s1.y - s0.y) * frac;
  const tangentX = -Math.sin(angle);
  const tangentZ = Math.cos(angle);
  const yaw = Math.atan2(tangentX, tangentZ);
  return { x, y, z, yaw };
}

/**
 * Checks whether horizontal coordinates `(charX, charZ)` lie within a platform's exact Three.js oriented box surface.
 * Three.js Y-rotation by `R = step.rotationY` maps local `(lx, lz)` to world:
 *   dx =  lx * cos(R) + lz * sin(R)
 *   dz = -lx * sin(R) + lz * cos(R)
 * Therefore the exact inverse transform into local platform space is:
 *   localX = dx * cos(R) - dz * sin(R)
 *   localZ = dx * sin(R) + dz * cos(R)
 */
export function isPointOverPlatformSurface(
  charX: number,
  charZ: number,
  step: SpiralStepData,
  footMargin = 0.12,
): boolean {
  const dx = charX - step.x;
  const dz = charZ - step.z;
  if (step.isSummit) {
    return Math.hypot(dx, dz) <= step.colliderRadius + footMargin;
  }
  const cosR = Math.cos(step.rotationY);
  const sinR = Math.sin(step.rotationY);
  const localX = dx * cosR - dz * sinR;
  const localZ = dx * sinR + dz * cosR;
  return (
    Math.abs(localX) <= step.width * 0.5 + footMargin &&
    Math.abs(localZ) <= step.depth * 0.5 + footMargin
  );
}

/**
 * Checks whether a 3D point (character feet) is physically supported on a given step platform collider.
 */
export function isCharacterOnStepPlatform(
  charX: number,
  charY: number,
  charZ: number,
  step: SpiralStepData,
  verticalTolerance = 0.35,
): boolean {
  if (Math.abs(charY - step.y) > verticalTolerance) {
    return false;
  }
  return isPointOverPlatformSurface(charX, charZ, step, 0.12);
}

export function normalizeGiftSearchText(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

export interface CatalogGiftReference {
  id: number;
  name: string;
  diamond_count: number;
  imageUrl: string | null;
}

/**
 * Hydrates missing official TikTok gift icons onto rules using the real fetched
 * catalog without overwriting any custom gift already picked by the user.
 */
export function hydrateDefaultRuleIconsFromCatalog(
  rules: GiftEffectRule[],
  catalog: CatalogGiftReference[],
): GiftEffectRule[] {
  const withImages = catalog.filter((g) => Boolean(g.imageUrl));
  if (withImages.length === 0) return rules;

  const usedIds = new Set<number>();
  for (const r of rules) {
    if (typeof r.selectedGiftId === 'number' && r.selectedGiftId > 0 && r.selectedGiftImageUrl) {
      usedIds.add(r.selectedGiftId);
    }
    if (typeof r.secondaryGiftId === 'number' && r.secondaryGiftId > 0 && r.secondaryGiftImageUrl) {
      usedIds.add(r.secondaryGiftId);
    }
  }

  return rules.map((rule) => {
    let nextRule = { ...rule };

    // Hydrate secondary gift icon if secondaryGiftId exists in catalog
    if (typeof nextRule.secondaryGiftId === 'number' && nextRule.secondaryGiftId > 0) {
      const secById = withImages.find((g) => g.id === nextRule.secondaryGiftId);
      if (secById) {
        usedIds.add(secById.id);
        nextRule = {
          ...nextRule,
          secondaryGiftName: nextRule.secondaryGiftName || secById.name,
          secondaryGiftImageUrl: secById.imageUrl,
        };
      }
    } else {
      const defRule = DEFAULT_GIFT_EFFECT_RULES.find((d) => d.id === nextRule.id);
      if (defRule?.secondaryGiftId) {
        nextRule = {
          ...nextRule,
          secondaryGiftId: defRule.secondaryGiftId,
          secondaryGiftName: defRule.secondaryGiftName,
          secondaryGiftImageUrl: defRule.secondaryGiftImageUrl,
        };
      }
    }

    // Keep already-bound official primary icon intact (or refresh image URL if ID exists in catalog)
    if (typeof nextRule.selectedGiftId === 'number' && nextRule.selectedGiftId > 0) {
      const exactById = withImages.find((g) => g.id === nextRule.selectedGiftId);
      if (exactById) {
        usedIds.add(exactById.id);
        return {
          ...nextRule,
          selectedGiftName: nextRule.selectedGiftName || exactById.name,
          selectedGiftImageUrl: exactById.imageUrl,
        };
      }
      if (nextRule.selectedGiftImageUrl) return nextRule;
    }

    if (nextRule.selectedGiftImageUrl) return nextRule;

    const tokens = nextRule.giftNameMatcher
      .split(',')
      .map((t) => normalizeGiftSearchText(t))
      .filter(Boolean);

    // 1. Exact name match against tokens
    let matched = withImages.find(
      (g) => !usedIds.has(g.id) && tokens.some((tok) => normalizeGiftSearchText(g.name) === tok),
    );

    // 2. Partial name match against tokens
    if (!matched) {
      matched = withImages.find(
        (g) =>
          !usedIds.has(g.id) &&
          tokens.some((tok) => {
            const norm = normalizeGiftSearchText(g.name);
            return tok.length >= 3 && (norm.includes(tok) || tok.includes(norm));
          }),
      );
    }

    // 3. Closest unused official gift by diamond value so every default slot has a crisp official icon
    if (!matched) {
      const unused = withImages.filter((g) => !usedIds.has(g.id));
      const pool = unused.length > 0 ? unused : withImages;
      matched = [...pool].sort(
        (a, b) =>
          Math.abs(a.diamond_count - nextRule.minDiamonds) -
          Math.abs(b.diamond_count - nextRule.minDiamonds),
      )[0];
    }

    if (!matched) return nextRule;
    usedIds.add(matched.id);

    return {
      ...nextRule,
      selectedGiftId: matched.id,
      selectedGiftName: matched.name,
      selectedGiftImageUrl: matched.imageUrl,
    };
  });
}

const GIFT_COMBO_STALE_WINDOW_MS = 20_000;
const GIFT_OUT_OF_ORDER_WINDOW_MS = 1_500;
const GIFT_MISSING_END_SINGLE_WINDOW_MS = 2_500;

function sanitizeComboGroupId(rawGroupId?: string): string | undefined {
  if (typeof rawGroupId !== 'string') return undefined;
  const trimmed = rawGroupId.trim();
  // Protobuf int64 defaults to "0" when no real TikTok combo group exists — NEVER treat "0" as a shared group!
  if (!trimmed || trimmed === '0' || /^0+$/.test(trimmed)) return undefined;
  return trimmed;
}

/**
 * Resolves the exact incremental gift quantity (`deltaCount`) and value (`deltaDiamonds`)
 * for TikTok LIVE streakable combos (`giftType === 1`) and non-streakable gifts.
 *
 * Prevents ALL classic TikTok LIVE accounting bugs:
 * 1) Double-counting when repeatCount increments (1 -> 2 -> 5 -> 5 repeatEnd:true) or duplicate repeatEnd:true frames arrive.
 * 2) Dropping combos when TikTok omits the final repeatEnd:true packet.
 * 3) Multiplying counts when combo packets arrive out of order (3 -> 2 -> 5 must equal 5, never 8).
 * 4) Ignoring `groupCount` bundle multipliers (total units = repeatCount * groupCount).
 * 5) Dropping consecutive 1x gifts when TikTok omits `repeatEnd: true` on an earlier single gift.
 * 6) Dropping consecutive non-streakable gifts (`giftType !== 1`) when `repeatEnd` defaults to false.
 * 7) Cross-user/cross-gift collisions when protobuf `groupId` defaults to `"0"`.
 */
export function resolveGiftComboDelta(
  tracker: GiftComboTrackerState,
  payload: Pick<
    IncomingTikTokGiftPayload,
    | 'senderUniqueId'
    | 'giftId'
    | 'giftName'
    | 'giftType'
    | 'groupId'
    | 'groupCount'
    | 'repeatCount'
    | 'repeatEnd'
    | 'diamondCount'
    | 'unitDiamonds'
    | 'timestamp'
  >,
  fallbackUnitDiamonds = 1,
): GiftComboDeltaResult {
  const safeRepeat = Math.max(1, Math.floor(Number(payload.repeatCount) || 1));
  const safeGroupCount = Math.max(1, Math.floor(Number(payload.groupCount) || 1));
  const effectiveUnits = safeRepeat * safeGroupCount;
  const safeTimestamp = Number.isFinite(payload.timestamp) ? payload.timestamp : Date.now();
  const explicitUnit = Math.max(0, Math.round(Number(payload.unitDiamonds) || 0));
  const derivedUnit =
    explicitUnit > 0
      ? explicitUnit
      : payload.diamondCount > 0
        ? Math.max(1, Math.round(payload.diamondCount / effectiveUnits))
        : Math.max(0, Math.round(fallbackUnitDiamonds));

  const senderKey = normalizeGiftSearchText(payload.senderUniqueId || 'anon') || 'anon';
  const giftIdentity =
    typeof payload.giftId === 'number' && payload.giftId > 0
      ? `id:${payload.giftId}`
      : `name:${normalizeGiftSearchText(payload.giftName || 'gift')}`;
  const validGroupId = sanitizeComboGroupId(payload.groupId);
  // Always scope combo key by sender + gift so two users or gifts can NEVER collide even if groupIds overlap
  const comboKey = validGroupId
    ? `${senderKey}|${giftIdentity}|grp:${validGroupId}`
    : `${senderKey}|${giftIdentity}`;

  // Prune stale streaks (> 20s since last packet) so memory stays bounded
  const nextTracker: GiftComboTrackerState = {};
  for (const [key, rec] of Object.entries(tracker)) {
    if (safeTimestamp - rec.lastTimestampMs <= GIFT_COMBO_STALE_WINDOW_MS) {
      nextTracker[key] = rec;
    }
  }

  // Only treat as streakable when giftType === 1, OR when giftType is omitted and repeatEnd === false / valid groupId exists.
  // Explicit non-streakable gifts (giftType === 0, 2, 4, ...) are ALWAYS counted independently in full.
  const hasExplicitNonStreakType =
    typeof payload.giftType === 'number' && Number.isFinite(payload.giftType) && payload.giftType !== 1;
  const isStreakable =
    !hasExplicitNonStreakType &&
    (payload.giftType === 1 || payload.repeatEnd === false || Boolean(validGroupId));

  if (!isStreakable) {
    const totalDiamonds =
      explicitUnit > 0
        ? explicitUnit * effectiveUnits
        : payload.diamondCount > 0
          ? Math.round(payload.diamondCount)
          : derivedUnit * effectiveUnits;
    return {
      deltaCount: effectiveUnits,
      deltaDiamonds: totalDiamonds,
      cumulativeCount: effectiveUnits,
      unitDiamonds: derivedUnit,
      comboKey,
      isNewCombo: true,
      nextTracker,
    };
  }

  const prev = nextTracker[comboKey];
  const elapsedMs = prev ? Math.max(0, safeTimestamp - prev.lastTimestampMs) : Number.POSITIVE_INFINITY;
  const incomingEnded = payload.repeatEnd === true;

  let deltaCount = 0;
  let cumulativeCount = effectiveUnits;
  let isNewCombo = false;
  let nextEnded = incomingEnded;

  if (validGroupId) {
    // Same TikTok groupId ALWAYS represents a single monotonic combo (never regresses on out-of-order frames)
    if (!prev) {
      deltaCount = effectiveUnits;
      cumulativeCount = effectiveUnits;
      isNewCombo = true;
      nextEnded = incomingEnded;
    } else if (effectiveUnits > prev.lastRepeatCount) {
      deltaCount = effectiveUnits - prev.lastRepeatCount;
      cumulativeCount = effectiveUnits;
      isNewCombo = false;
      nextEnded = prev.ended || incomingEnded;
    } else {
      // Duplicate, closing repeatEnd:true at same count, or delayed out-of-order lower frame
      deltaCount = 0;
      cumulativeCount = prev.lastRepeatCount;
      isNewCombo = false;
      nextEnded = prev.ended || incomingEnded;
    }
  } else if (!prev || prev.ended) {
    // No groupId and either first packet or previous combo already cleanly closed
    deltaCount = effectiveUnits;
    cumulativeCount = effectiveUnits;
    isNewCombo = true;
    nextEnded = incomingEnded;
  } else if (effectiveUnits > prev.lastRepeatCount) {
    // Active combo without groupId stepping forward
    deltaCount = effectiveUnits - prev.lastRepeatCount;
    cumulativeCount = effectiveUnits;
    isNewCombo = false;
    nextEnded = incomingEnded;
  } else if (effectiveUnits === prev.lastRepeatCount) {
    if (incomingEnded) {
      // Closing confirmation frame for this active combo
      deltaCount = 0;
      cumulativeCount = prev.lastRepeatCount;
      isNewCombo = false;
      nextEnded = true;
    } else if (effectiveUnits === 1 && elapsedMs > GIFT_MISSING_END_SINGLE_WINDOW_MS) {
      // TikTok omitted repeatEnd:true on an earlier 1x gift; >2.5s later the user sent a brand-new 1x gift
      deltaCount = 1;
      cumulativeCount = 1;
      isNewCombo = true;
      nextEnded = false;
    } else {
      // Duplicate / heartbeat frame at the same repeat count
      deltaCount = 0;
      cumulativeCount = prev.lastRepeatCount;
      isNewCombo = false;
      nextEnded = false;
    }
  } else if (elapsedMs <= GIFT_OUT_OF_ORDER_WINDOW_MS) {
    // Delayed out-of-order lower frame from the same active combo (e.g. 3 -> 2 -> 5): ignore without regressing!
    deltaCount = 0;
    cumulativeCount = prev.lastRepeatCount;
    isNewCombo = false;
    nextEnded = false;
  } else {
    // Previous combo ended silently without repeatEnd:true and user started a brand-new combo
    deltaCount = effectiveUnits;
    cumulativeCount = effectiveUnits;
    isNewCombo = true;
    nextEnded = incomingEnded;
  }

  nextTracker[comboKey] = {
    lastRepeatCount: cumulativeCount,
    lastTimestampMs: Math.max(prev && !isNewCombo ? prev.lastTimestampMs : 0, safeTimestamp),
    ended: nextEnded,
  };

  return {
    deltaCount,
    deltaDiamonds: derivedUnit * deltaCount,
    cumulativeCount,
    unitDiamonds: derivedUnit,
    comboKey,
    isNewCombo,
    nextTracker,
  };
}

/**
 * Finds the configured rule matching an incoming TikTok gift (by official ID, exact selected name,
 * or fallback alias tokens when no explicit official ID is supplied) WITHOUT rejecting partial combo quantities.
 */
export function findMatchingGiftRule(
  gift: Pick<IncomingTikTokGiftPayload, 'giftId' | 'giftName'>,
  rules: GiftEffectRule[],
): GiftEffectRule | null {
  const cleanGiftName = normalizeGiftSearchText(gift.giftName);
  const enabledRules = rules.filter((r) => r.enabled);
  if (enabledRules.length === 0) return null;

  const hasExplicitGiftId = typeof gift.giftId === 'number' && gift.giftId > 0;

  // 1. Exact official TikTok giftId match (highest priority — checks both 1st and 2nd gift in slot)
  if (hasExplicitGiftId) {
    const byId = enabledRules.find(
      (r) => r.selectedGiftId === gift.giftId || r.secondaryGiftId === gift.giftId,
    );
    if (byId) return byId;
  }

  // 2. Exact match against configured primary or secondary catalog gift name
  if (cleanGiftName) {
    const exactSelectedName = enabledRules.find(
      (r) =>
        (r.selectedGiftName && normalizeGiftSearchText(r.selectedGiftName) === cleanGiftName) ||
        (r.secondaryGiftName && normalizeGiftSearchText(r.secondaryGiftName) === cleanGiftName),
    );
    if (exactSelectedName) return exactSelectedName;
  }

  // 3. Fallback matcher tokens for unpinned rules, or when incoming payload has no numeric giftId.
  //    Always prefer exact token equality across all candidate rules first, then longest substring
  //    token match so "Coconut" (+2000 Hero) and "Coconut Drink" (-40 Villain) never collide.
  const candidateRules = hasExplicitGiftId
    ? enabledRules.filter((r) => !r.selectedGiftId && !r.secondaryGiftId)
    : enabledRules;

  if (cleanGiftName) {
    for (const rule of candidateRules) {
      const tokens = rule.giftNameMatcher
        .split(',')
        .map((t) => normalizeGiftSearchText(t))
        .filter(Boolean);
      if (tokens.some((token) => cleanGiftName === token)) {
        return rule;
      }
    }

    let bestPartialRule: GiftEffectRule | null = null;
    let bestPartialLen = 0;
    for (const rule of candidateRules) {
      const tokens = rule.giftNameMatcher
        .split(',')
        .map((t) => normalizeGiftSearchText(t))
        .filter(Boolean);
      for (const token of tokens) {
        if (token.length >= 3 && cleanGiftName.includes(token) && token.length > bestPartialLen) {
          bestPartialLen = token.length;
          bestPartialRule = rule;
        }
      }
    }
    if (bestPartialRule) return bestPartialRule;
  }

  return null;
}

/**
 * Accumulates incremental gift counts toward `rule.requiredQuantity` so partial combo packets
 * (e.g. 1 + 1 + 1 toward req=3) never get discarded, and large combos trigger accurately without
 * losing remainders or truncating at an arbitrary stack limit.
 */
export function accumulateGiftRuleTrigger(
  progressByRule: Record<string, number>,
  rule: Pick<GiftEffectRule, 'id' | 'requiredQuantity'>,
  deltaCount: number,
): {
  triggers: number;
  remainder: number;
  nextProgressByRule: Record<string, number>;
} {
  const safeDelta = Math.max(0, Math.floor(deltaCount));
  const reqQty = Math.max(1, Math.floor(rule.requiredQuantity || 1));
  const prevCarry = Math.max(0, Math.floor(progressByRule[rule.id] ?? 0));
  const total = prevCarry + safeDelta;
  const triggers = Math.floor(total / reqQty);
  const remainder = total % reqQty;

  return {
    triggers,
    remainder,
    nextProgressByRule: {
      ...progressByRule,
      [rule.id]: remainder,
    },
  };
}

/**
 * Accumulates an individual profile's event count (e.g., 3 shares or 100 likes)
 * independently from other viewers, returning exact trigger count and modulo carryover.
 */
export function accumulateProfileRuleTrigger(
  progressByProfile: Record<string, number>,
  profileKey: string,
  deltaCount: number,
  threshold: number,
): {
  triggers: number;
  remainder: number;
  nextProgressByProfile: Record<string, number>;
} {
  const safeThreshold = Math.max(1, Math.floor(threshold));
  const safeDelta = Math.max(0, Math.floor(deltaCount));
  const cleanKey = normalizeGiftSearchText(profileKey) || 'espectador';
  const prevCarry = Math.max(0, Math.floor(progressByProfile[cleanKey] ?? 0));
  const total = prevCarry + safeDelta;
  const triggers = Math.floor(total / safeThreshold);
  const remainder = total % safeThreshold;

  return {
    triggers,
    remainder,
    nextProgressByProfile: {
      ...progressByProfile,
      [cleanKey]: remainder,
    },
  };
}

/**
 * Enqueues a gift action or coalesces it into the tail queued action if the same sender & rule
 * already has a pending combo chunk waiting in queue — keeping rapid combos buttery-smooth.
 */
export function enqueueOrCoalesceGiftAction(
  queue: QueuedGiftAction[],
  action: QueuedGiftAction,
): QueuedGiftAction[] {
  if (queue.length === 0) return [action];
  const last = queue[queue.length - 1];
  const sameRule =
    (Boolean(action.ruleId) && last.ruleId === action.ruleId) ||
    (!action.ruleId &&
      last.effectType === action.effectType &&
      last.polarity === action.polarity);
  const sameSender =
    normalizeGiftSearchText(last.senderUniqueId) ===
    normalizeGiftSearchText(action.senderUniqueId);
  const withinComboCoalesceWindow = Math.abs(action.createdAt - last.createdAt) <= 6000;

  if (sameRule && sameSender && withinComboCoalesceWindow) {
    const mergedStacks = last.stacks + action.stacks;
    const mergedRepeat = last.repeatCount + action.repeatCount;
    const mergedDiamonds = last.diamondCount + action.diamondCount;
    const mergedStepTotal = Math.max(1, Math.round((last.stepDelta || 1) * mergedStacks));
    const merged: QueuedGiftAction = {
      ...last,
      repeatCount: mergedRepeat,
      diamondCount: mergedDiamonds,
      stacks: mergedStacks,
      effectLabel:
        last.effectType === 'compartilhar_live'
          ? `Compartilhou ${mergedRepeat}× · ${formatStepDeltaLabel('positive', mergedStepTotal)}`
          : last.effectType === 'curtir_live'
            ? `${mergedRepeat} curtidas · ${formatStepDeltaLabel('negative', mergedStepTotal)}`
            : last.effectType === 'novo_seguidor'
              ? `Novo seguidor`
              : last.polarity === 'neutral'
                ? `Enviou ${last.giftName} ×${mergedRepeat}`
                : formatStepDeltaLabel(last.polarity, mergedStepTotal),
      createdAt: action.createdAt,
    };
    return [...queue.slice(0, -1), merged];
  }

  return [...queue, action];
}

export function matchTikTokGiftToRule(
  gift: Pick<IncomingTikTokGiftPayload, 'giftId' | 'giftName' | 'diamondCount' | 'repeatCount'>,
  rules: GiftEffectRule[],
): { rule: GiftEffectRule; stacks: number } | null {
  const rule = findMatchingGiftRule(gift, rules);
  if (!rule) return null;
  const reqQty = Math.max(1, rule.requiredQuantity);
  if (gift.repeatCount < reqQty) {
    return null;
  }
  const stacks = Math.max(1, Math.floor(gift.repeatCount / reqQty));
  return { rule, stacks };
}

/**
 * Computes the TRUE straight forward tangent yaw of the current platform (`stepNumber`).
 * Unlike aiming directly at `stepNumber + 1`, this goes straight ahead off the platform's front edge
 * so jumping straight forward NEVER auto-curves inward along the spiral.
 */
export function getStepTangentYaw(steps: SpiralStepData[], stepNumber: number): number {
  if (steps.length === 0) return 0;
  const idx = Math.max(0, Math.min(steps.length - 1, stepNumber - 1));
  const cur = steps[idx];
  const tangentX = -Math.sin(cur.angleRad);
  const tangentZ = Math.cos(cur.angleRad);
  return Math.atan2(tangentX, tangentZ);
}

/**
 * Computes the spiral forward yaw angle from `stepNumber` toward `stepNumber + 1`.
 */
export function getSpiralForwardYaw(steps: SpiralStepData[], stepNumber: number): number {
  return getStepTangentYaw(steps, stepNumber);
}

/**
 * Smoothly interpolates an angle in radians toward `targetRad` along the shortest arc.
 */
export function dampAngleRadians(
  currentRad: number,
  targetRad: number,
  lambda: number,
  dt: number,
): number {
  let diff = ((targetRad - currentRad + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return currentRad + diff * (1 - Math.exp(-lambda * dt));
}

/**
 * Computes normalized Hero vs. Villain round tug-of-war power bar percentages.
 * Returns 50/50 when both sides are 0; otherwise returns exact integer percentages summing to 100.
 */
export function computeTowerPowerBar(
  heroPower: number,
  villainPower: number,
): TowerPowerBarSnapshot {
  const safeHero = Number.isFinite(heroPower) ? Math.max(0, Math.round(heroPower)) : 0;
  const safeVillain = Number.isFinite(villainPower) ? Math.max(0, Math.round(villainPower)) : 0;
  const totalPower = safeHero + safeVillain;
  if (totalPower <= 0) {
    return {
      heroPower: 0,
      villainPower: 0,
      totalPower: 0,
      heroPct: 50,
      villainPct: 50,
      leader: 'tie',
    };
  }
  const heroPct = Math.round((safeHero / totalPower) * 100);
  const villainPct = 100 - heroPct;
  const leader: 'hero' | 'villain' | 'tie' =
    safeHero > safeVillain ? 'hero' : safeVillain > safeHero ? 'villain' : 'tie';
  return {
    heroPower: safeHero,
    villainPower: safeVillain,
    totalPower,
    heroPct,
    villainPct,
    leader,
  };
}

export function createNormalSpeedModifier(): SpeedModifierState {
  return {
    active: false,
    multiplier: 1.0,
    mode: 'normal',
    source: null,
    remainingMs: 0,
    remainingSec: 0,
    durationMs: 0,
    triggeredByNickname: '',
    triggeredByAvatarUrl: null,
    activatedAtSimMs: 0,
  };
}

/**
 * Applies a character movement speed modifier (+50% for 5s on 3 shares; -50% for 10s on 100 likes).
 * Most recent activation ALWAYS prevails, overwriting any currently active modifier and resetting timer.
 */
export function applySpeedModifier(
  state: SpiralTowerSimulationState,
  params: {
    source: 'share' | 'like';
    nickname: string;
    avatarUrl?: string | null;
    multiplier?: number;
    durationMs?: number;
  },
): SpiralTowerSimulationState {
  const isBoost = params.source === 'share';
  const multiplier =
    typeof params.multiplier === 'number' && Number.isFinite(params.multiplier)
      ? Math.max(0.2, Math.min(2.5, params.multiplier))
      : isBoost
        ? SHARE_SPEED_MULTIPLIER
        : LIKE_SPEED_MULTIPLIER;
  const durationMs =
    typeof params.durationMs === 'number' && Number.isFinite(params.durationMs)
      ? Math.max(1000, Math.round(params.durationMs))
      : isBoost
        ? SHARE_SPEED_DURATION_MS
        : LIKE_SPEED_DURATION_MS;
  const cleanNickname = (params.nickname || 'Espectador').trim();

  return {
    ...state,
    speedModifier: {
      active: true,
      multiplier,
      mode: multiplier >= 1 ? 'boost' : 'slow',
      source: params.source,
      remainingMs: durationMs,
      remainingSec: Math.ceil(durationMs / 1000),
      durationMs,
      triggeredByNickname: cleanNickname,
      triggeredByAvatarUrl: params.avatarUrl ?? null,
      activatedAtSimMs: state.simTimeMs,
    },
  };
}

export function createInactiveFollowerShield(): FollowerShieldState {
  return {
    active: false,
    protectorUniqueId: '',
    protectorNickname: '',
    protectorAvatarUrl: null,
    remainingMs: 0,
    remainingSec: 0,
    durationMs: FOLLOWER_SHIELD_DURATION_MS,
    activatedAtSimMs: 0,
  };
}

/**
 * Activates or refreshes the 5-second new-follower shield against Villain gifts.
 * Strictly NON-CUMULATIVE: always sets remaining duration to `durationMs` (5s) and
 * overwrites the active protector with the most recent follower.
 */
export function activateFollowerShield(
  state: SpiralTowerSimulationState,
  follower: {
    uniqueId: string;
    nickname: string;
    avatarUrl?: string | null;
  },
  durationMs = FOLLOWER_SHIELD_DURATION_MS,
): SpiralTowerSimulationState {
  const safeDuration = Math.max(1000, Math.round(durationMs));
  const cleanNickname = (follower.nickname || follower.uniqueId || 'Novo seguidor').trim();
  const cleanUniqueId = (follower.uniqueId || cleanNickname || 'seguidor').trim();

  return {
    ...state,
    followerShield: {
      active: true,
      protectorUniqueId: cleanUniqueId,
      protectorNickname: cleanNickname,
      protectorAvatarUrl: follower.avatarUrl ?? null,
      remainingMs: safeDuration,
      remainingSec: Math.ceil(safeDuration / 1000),
      durationMs: safeDuration,
      activatedAtSimMs: state.simTimeMs,
    },
  };
}

export function createInitialSimulationState(
  steps: SpiralStepData[],
  config: SpiralTowerConfig = DEFAULT_SPIRAL_TOWER_CONFIG,
  initialVictories = 0,
  initialScoreboard?: { heroRoundWins?: number; villainRoundWins?: number },
): SpiralTowerSimulationState {
  const step1 = steps[0] ?? {
    stepNumber: 1,
    index: 0,
    angleRad: 0,
    x: config.spiralRadius,
    y: 0,
    z: 0,
    rotationY: 0,
    width: config.platformWidth,
    depth: config.platformDepth,
    thickness: config.platformThickness,
    isSummit: false,
    isMilestone: true,
    colliderRadius: 2.0,
  };
  const initialFacingYaw = getSpiralForwardYaw(steps, 1);
  const safeHeroWins = Math.max(0, Math.floor(initialScoreboard?.heroRoundWins ?? 0));
  const safeVillainWins = Math.max(0, Math.floor(initialScoreboard?.villainRoundWins ?? 0));

  return {
    config,
    matchState: 'SUBINDO',
    character: {
      x: step1.x,
      y: step1.y,
      z: step1.z,
      vx: 0,
      vy: 0,
      vz: 0,
      rotationY: initialFacingYaw,
      currentStep: 1,
      targetStep: 1,
      phaseOnStep: 0,
      jumpElapsedSec: 0,
      jumpDurationSec: 0.45,
      jumpStartX: step1.x,
      jumpStartY: step1.y,
      jumpStartZ: step1.z,
      jumpTargetX: step1.x,
      jumpTargetY: step1.y,
      jumpTargetZ: step1.z,
      jumpApexHeight: 1.5,
      willMissJump: false,
      fallRecoveryStep: 1,
      grounded: true,
      coyoteTimeRemainingSec: 0.12,
      jumpBufferRemainingSec: 0,
      landTimerRemainingSec: 0,
      flightActive: false,
      pushDirection: 1,
      pushStartStepFloat: 1,
      pushCurrentStepFloat: 1,
      jumpLaunchYaw: initialFacingYaw,
      isSomersaultJump: false,
      somersaultDir: 1,
      airAnimStyle: 'jump_fly',
      jumpCycleCount: 0,
      animState: 'idle',
      climbSpeedStepsPerSec: 0,
      lateralDriftOffset: 0,
    },
    manualInput: { ...DEFAULT_MANUAL_CONTROL_INPUT },
    visitedSteps: [1],
    victories: Math.max(0, Math.floor(initialVictories)),
    roundNumber: 1,
    roundHeroPower: 0,
    roundVillainPower: 0,
    heroRoundWins: safeHeroWins,
    villainRoundWins: safeVillainWins,
    lastRoundWinner: null,
    currentRunId: 1,
    lastScoredRunId: 0,
    countdownRemainingMs: config.summitCountdownSec * 1000,
    countdownDisplaySec: config.summitCountdownSec,
    autoPlayEnabled: false,
    victoryCelebrationRemainingMs: (config.victoryCelebrationSec ?? VICTORY_CELEBRATION_SEC) * 1000,
    victoryCelebrationDisplaySec: config.victoryCelebrationSec ?? VICTORY_CELEBRATION_SEC,
    followerShield: createInactiveFollowerShield(),
    speedModifier: createNormalSpeedModifier(),
    lastBlockedVillain: null,
    activeEffects: [],
    giftQueue: [],
    lastBannerGift: null,
    simTimeMs: 0,
  };
}

export function restartSpiralTowerMatch(
  state: SpiralTowerSimulationState,
  steps: SpiralStepData[],
): SpiralTowerSimulationState {
  const fresh = createInitialSimulationState(steps, state.config, state.victories, {
    heroRoundWins: state.heroRoundWins,
    villainRoundWins: state.villainRoundWins,
  });
  return {
    ...fresh,
    matchState: 'SUBINDO',
    victories: state.victories,
    roundNumber: state.roundNumber + 1,
    roundHeroPower: 0,
    roundVillainPower: 0,
    heroRoundWins: state.heroRoundWins,
    villainRoundWins: state.villainRoundWins,
    lastRoundWinner: state.lastRoundWinner,
    currentRunId: state.currentRunId + 1,
    lastScoredRunId: state.lastScoredRunId,
    autoPlayEnabled: state.autoPlayEnabled,
    victoryCelebrationRemainingMs: (state.config.victoryCelebrationSec ?? VICTORY_CELEBRATION_SEC) * 1000,
    victoryCelebrationDisplaySec: state.config.victoryCelebrationSec ?? VICTORY_CELEBRATION_SEC,
    giftQueue: [],
    simTimeMs: state.simTimeMs,
  };
}

/**
 * Resolves the active round, awards +1 to the winning side (Hero or Villain) on the cumulative
 * round scoreboard, resets the current round power bar to 0x0, increments roundNumber, and
 * resets the climber to Step 1 for the next round.
 */
export function resolveSpiralTowerRound(
  state: SpiralTowerSimulationState,
  steps: SpiralStepData[],
  forcedWinner?: 'hero' | 'villain',
): SpiralTowerSimulationState {
  let heroRoundWins = state.heroRoundWins;
  let villainRoundWins = state.villainRoundWins;
  let lastRoundWinner: TowerRoundWinner = state.lastRoundWinner;
  const alreadyScoredThisRun = state.lastScoredRunId === state.currentRunId;

  if (!alreadyScoredThisRun) {
    let winner: TowerRoundWinner = forcedWinner ?? null;
    if (!winner) {
      if (state.matchState === 'VITORIA') {
        winner = 'hero';
      } else if (state.roundVillainPower > state.roundHeroPower) {
        winner = 'villain';
      } else if (state.roundHeroPower > state.roundVillainPower) {
        winner = 'hero';
      }
    }

    if (winner === 'hero') {
      heroRoundWins += 1;
      lastRoundWinner = 'hero';
    } else if (winner === 'villain') {
      villainRoundWins += 1;
      lastRoundWinner = 'villain';
    }
  }

  const fresh = createInitialSimulationState(steps, state.config, state.victories, {
    heroRoundWins,
    villainRoundWins,
  });
  return {
    ...fresh,
    matchState: 'SUBINDO',
    victories: state.victories,
    roundNumber: state.roundNumber + 1,
    roundHeroPower: 0,
    roundVillainPower: 0,
    heroRoundWins,
    villainRoundWins,
    lastRoundWinner,
    currentRunId: state.currentRunId + 1,
    lastScoredRunId: state.currentRunId,
    autoPlayEnabled: state.autoPlayEnabled,
    victoryCelebrationRemainingMs: (state.config.victoryCelebrationSec ?? VICTORY_CELEBRATION_SEC) * 1000,
    victoryCelebrationDisplaySec: state.config.victoryCelebrationSec ?? VICTORY_CELEBRATION_SEC,
    giftQueue: [],
    simTimeMs: state.simTimeMs,
  };
}

export function resetSpiralTowerScoreboard(
  state: SpiralTowerSimulationState,
): SpiralTowerSimulationState {
  return {
    ...state,
    roundNumber: 1,
    roundHeroPower: 0,
    roundVillainPower: 0,
    heroRoundWins: 0,
    villainRoundWins: 0,
    lastRoundWinner: null,
  };
}

/**
 * Advances the 3D Spiral Tower physics & state machine by `dtSec` seconds.
 * Implements TRUE 3D PLATFORMER PHYSICS:
 * - Free 3D position (x, y, z) and velocity (vx, vy, vz) with acceleration, friction, air control, and gravity
 * - Jumping without directional input jumps vertically in place and lands at the exact same spot
 * - Moving with Joystick / Directional Keys walks/runs freely across the wide platforms and steers jumps in 3D
 * - Real surface collision detection lands the character at their exact touchdown coordinates (never robotic center-snapping)
 * - Falling off a platform respawns the character back onto the SAME platform where they fell from
 * - Real TikTok LIVE gift effects launch the character up (+degraus) or drop them down (-degraus)
 * - Step 1,000 summit landing -> 10s stabilization countdown (10 -> 0) -> Cancel on fall -> Idempotent +1 Victory
 */
export function stepSpiralTowerSimulation(
  state: SpiralTowerSimulationState,
  steps: SpiralStepData[],
  rawDtSec: number,
  inputOverride?: Partial<ManualControlInput>,
): SpiralTowerSimulationState {
  const dt = Math.max(0.001, Math.min(rawDtSec, 0.05));
  const nowMs = state.simTimeMs + dt * 1000;
  const totalSteps = steps.length;
  const summitStep = steps[totalSteps - 1];

  const manualInput: ManualControlInput = inputOverride
    ? { ...state.manualInput, ...inputOverride }
    : state.manualInput;

  const autoPlayEnabled = Boolean(state.autoPlayEnabled);
  let effectiveMoveX = Math.max(-1, Math.min(1, manualInput.moveX || 0));
  let effectiveMoveZ = Math.max(-1, Math.min(1, manualInput.moveZ || 0));
  let effectiveJumpPressed = Boolean(manualInput.jumpPressed);

  // Automatic Play Mode ("Jogo Automático"): character climbs step-by-step like a real human player,
  // walking smoothly on the platform and turning smoothly in mid-air while jumping toward the next platform
  // without falling off or snapping robotically, while reacting identically to all viewer interactions!
  if (autoPlayEnabled && !inputOverride) {
    const curStepNum = state.character.currentStep;
    const isAtSummit =
      curStepNum >= totalSteps ||
      state.matchState === 'NO_TOPO' ||
      state.matchState === 'CONTAGEM_REGRESSIVA' ||
      state.matchState === 'VITORIA';

    if (isAtSummit) {
      effectiveMoveX = 0;
      effectiveMoveZ = 0;
      effectiveJumpPressed = false;
    } else if (!state.character.flightActive) {
      const curStepData = steps[Math.max(0, curStepNum - 1)];
      const nextStepData = steps[Math.min(totalSteps - 1, curStepNum)];
      const stepTangentYaw = getStepTangentYaw(steps, curStepNum);
      const stepFwdX = Math.sin(stepTangentYaw);
      const stepFwdZ = Math.cos(stepTangentYaw);
      const stepRightX = -stepFwdZ;
      const stepRightZ = stepFwdX;

      const dxFromCur = state.character.x - curStepData.x;
      const dzFromCur = state.character.z - curStepData.z;
      const lateralOffset = dxFromCur * stepRightX + dzFromCur * stepRightZ;

      const activeBasisYaw = state.character.grounded
        ? stepTangentYaw
        : state.character.jumpLaunchYaw;
      const basisFwdX = Math.sin(activeBasisYaw);
      const basisFwdZ = Math.cos(activeBasisYaw);
      const basisRightX = -basisFwdZ;
      const basisRightZ = basisFwdX;

      if (state.character.grounded) {
        // Stay centered in the exact middle of the platform and leap fluidly from center to center
        const shouldTriggerJump = state.character.landTimerRemainingSec <= 0.02;

        effectiveMoveX = Math.max(-0.35, Math.min(0.35, -lateralOffset * 1.4));
        effectiveMoveZ = 1.0;

        if (shouldTriggerJump) {
          effectiveJumpPressed = true;
        }
      } else {
        // Airborne: steer smoothly in mid-air toward the exact center of the next platform
        const toNextX = nextStepData.x - state.character.x;
        const toNextZ = nextStepData.z - state.character.z;
        const distToNext = Math.max(0.001, Math.hypot(toNextX, toNextZ));
        const unitNextX = toNextX / distToNext;
        const unitNextZ = toNextZ / distToNext;

        effectiveMoveX = unitNextX * basisRightX + unitNextZ * basisRightZ;
        effectiveMoveZ = unitNextX * basisFwdX + unitNextZ * basisFwdZ;
      }
    }
  }

  const moveX = effectiveMoveX;
  const moveZ = effectiveMoveZ;
  const rawMag = Math.hypot(moveX, moveZ);
  const normMoveX = rawMag > 1 ? moveX / rawMag : moveX;
  const normMoveZ = rawMag > 1 ? moveZ / rawMag : moveZ;
  const moveMagnitude = Math.min(1, rawMag);

  // 1. Follower shield protection is disabled: new followers push -20 steps (Vilão).
  //    Share (5x per profile -> +50% speed for 10s) & Likes (100x per profile -> -50% speed for 10s),
  //    where the most recent trigger prevails.
  const followerShield: FollowerShieldState = createInactiveFollowerShield();
  let speedModifier: SpeedModifierState = state.speedModifier ?? createNormalSpeedModifier();
  if (speedModifier.active) {
    const nextRemainingMs = Math.max(0, speedModifier.remainingMs - dt * 1000);
    if (nextRemainingMs <= 0) {
      speedModifier = createNormalSpeedModifier();
    } else {
      speedModifier = {
        ...speedModifier,
        remainingMs: nextRemainingMs,
        remainingSec: Math.ceil(nextRemainingMs / 1000),
      };
    }
  }

  // Prune expired timed effects (no RPG side effects — actions strictly climb or descend)
  const activeEffects: ActiveGiftEffect[] = [];

  // 2. Pop at most 1 queued action when in active play states — strictly Climb (Herói) or Descend (Vilão)
  let giftQueue = state.giftQueue;
  let lastBannerGift = state.lastBannerGift;
  const lastBlockedVillain = null;
  let pendingGiftClimbSteps = 0;
  let pendingGiftDropSteps = 0;
  let visitedSteps = state.visitedSteps;

  const markStepVisited = (stepNumber: number, isReturningDownward = false) => {
    const safeStep = Math.max(1, Math.min(totalSteps, Math.floor(stepNumber)));
    if (isReturningDownward) {
      // When returning to an earlier platform (manual backtrack or Villain push-back),
      // strip the color from all higher platforms (> safeStep) so they revert to cement gray
      // as if the character had never passed there.
      const pruned = visitedSteps.filter((s) => s <= safeStep);
      visitedSteps = pruned.includes(safeStep) ? pruned : [...pruned, safeStep];
      return;
    }
    if (!visitedSteps.includes(safeStep)) {
      visitedSteps = [...visitedSteps, safeStep];
    }
  };

  const markStepRangeVisited = (fromStep: number, toStep: number) => {
    const start = Math.max(1, Math.min(totalSteps, Math.floor(fromStep)));
    const end = Math.max(start, Math.min(totalSteps, Math.floor(toStep)));
    const existing = new Set(visitedSteps);
    const toAdd: number[] = [];
    for (let s = start; s <= end; s++) {
      if (!existing.has(s)) {
        toAdd.push(s);
      }
    }
    if (toAdd.length > 0) {
      visitedSteps = [...visitedSteps, ...toAdd];
    }
  };

  const canConsumeGift =
    giftQueue.length > 0 &&
    state.matchState !== 'VITORIA' &&
    state.matchState !== 'REINICIANDO' &&
    !state.character.flightActive;

  let roundHeroPower = state.roundHeroPower;
  let roundVillainPower = state.roundVillainPower;
  let heroRoundWins = state.heroRoundWins;
  let villainRoundWins = state.villainRoundWins;
  let lastRoundWinner = state.lastRoundWinner;

  if (canConsumeGift) {
    const [nextGift, ...restQueue] = giftQueue;
    giftQueue = restQueue;

    if (!lastBannerGift || nextGift.createdAt > lastBannerGift.createdAt) {
      lastBannerGift = nextGift;
    }
    const effectiveDelta = Math.max(1, Math.round((nextGift.stepDelta || 1) * nextGift.stacks));
    const giftPowerValue = nextGift.powerCredited ? 0 : effectiveDelta;
    if (nextGift.polarity === 'positive') {
      pendingGiftClimbSteps += effectiveDelta;
      roundHeroPower += giftPowerValue;
    } else {
      pendingGiftDropSteps += effectiveDelta;
      roundVillainPower += giftPowerValue;
    }
  }

  const speedMultiplier = speedModifier.active ? speedModifier.multiplier : 1.0;
  const jumpVelocityMultiplier = 1.0;
  const isSlipping = false;
  const hasProtection = false;

  let matchState = state.matchState;
  const char: CharacterPhysicsState = {
    ...state.character,
    airAnimStyle: state.character.airAnimStyle ?? 'jump_fly',
    jumpCycleCount: state.character.jumpCycleCount ?? 0,
    coyoteTimeRemainingSec: Math.max(0, state.character.coyoteTimeRemainingSec - dt),
    jumpBufferRemainingSec: Math.max(0, state.character.jumpBufferRemainingSec - dt),
    landTimerRemainingSec: Math.max(0, state.character.landTimerRemainingSec - dt),
  };

  // Helper to automatically alternate character aerial animation between:
  // 1) flight/jump ('jump_fly')
  // 2) helicopter spin on own vertical axis ('helicopter')
  // 3) back to flight/jump ('jump_fly'), repeating automatically.
  const advanceCharacterAirAnimCycle = () => {
    const nextCycle = (char.jumpCycleCount || 0) + 1;
    char.jumpCycleCount = nextCycle;
    char.airAnimStyle = nextCycle % 2 === 1 ? 'jump_fly' : 'helicopter';
  };

  if (effectiveJumpPressed) {
    char.jumpBufferRemainingSec = 0.18;
  }

  let victories = state.victories;
  let lastScoredRunId = state.lastScoredRunId;
  let countdownRemainingMs = state.countdownRemainingMs;
  let countdownDisplaySec = state.countdownDisplaySec;
  const celebTotalMs = (state.config.victoryCelebrationSec ?? VICTORY_CELEBRATION_SEC) * 1000;
  let victoryCelebrationRemainingMs =
    typeof state.victoryCelebrationRemainingMs === 'number'
      ? state.victoryCelebrationRemainingMs
      : celebTotalMs;
  let victoryCelebrationDisplaySec =
    typeof state.victoryCelebrationDisplaySec === 'number'
      ? state.victoryCelebrationDisplaySec
      : Math.ceil(victoryCelebrationRemainingMs / 1000);

  // Helper for fluid, natural spiral push UP (+N steps) when positive gifts arrive (NO teleportation)
  const startGiftPushForward = (targetStepNum: number) => {
    const clampedTarget = Math.max(1, Math.min(totalSteps, targetStepNum));
    const startStepFloat = char.currentStep;
    const stepDiff = Math.max(1, clampedTarget - startStepFloat);
    const toStep = steps[clampedTarget - 1];

    advanceCharacterAirAnimCycle();
    matchState = 'SALTANDO';
    char.grounded = false;
    char.flightActive = true;
    char.isSomersaultJump = false;
    char.pushDirection = 1;
    char.pushStartStepFloat = startStepFloat;
    char.pushCurrentStepFloat = startStepFloat;
    char.targetStep = clampedTarget;
    char.jumpElapsedSec = 0;
    char.jumpBufferRemainingSec = 0;

    // Fluid natural duration so the player watches the character being pushed step-by-step along the spiral
    char.jumpDurationSec =
      stepDiff <= 6
        ? Math.max(0.55, stepDiff * 0.34)
        : Math.min(3.4, 1.15 + Math.sqrt(stepDiff) * 0.34);

    char.jumpStartX = char.x;
    char.jumpStartY = char.y;
    char.jumpStartZ = char.z;
    char.jumpTargetX = toStep.x;
    char.jumpTargetY = toStep.y;
    char.jumpTargetZ = toStep.z;
    char.jumpApexHeight = stepDiff <= 12 ? 1.05 : 1.75;
    char.animState = 'pushed_forward';
  };

  // Helper for fluid, natural spiral push BACKWARD (-N steps) when negative gifts arrive (NO teleportation)
  const triggerNegativeGiftDrop = (dropSteps: number) => {
    const safeDrop = Math.max(1, Math.floor(dropSteps));
    const startStepFloat = char.currentStep;
    const recoveryStepNum = Math.max(1, char.currentStep - safeDrop);
    const recoveryStep = steps[recoveryStepNum - 1];
    const stepDiff = Math.max(1, startStepFloat - recoveryStepNum);

    advanceCharacterAirAnimCycle();
    matchState = 'CAINDO';
    char.grounded = false;
    char.flightActive = true;
    char.isSomersaultJump = false;
    char.pushDirection = -1;
    char.pushStartStepFloat = startStepFloat;
    char.pushCurrentStepFloat = startStepFloat;
    char.targetStep = recoveryStepNum;
    char.fallRecoveryStep = recoveryStepNum;
    char.jumpElapsedSec = 0;
    char.jumpBufferRemainingSec = 0;

    char.jumpDurationSec =
      stepDiff <= 5
        ? Math.max(0.58, stepDiff * 0.36)
        : Math.min(3.0, 1.05 + Math.sqrt(stepDiff) * 0.36);

    char.jumpStartX = char.x;
    char.jumpStartY = char.y;
    char.jumpStartZ = char.z;
    char.jumpTargetX = recoveryStep.x;
    char.jumpTargetY = recoveryStep.y;
    char.jumpTargetZ = recoveryStep.z;
    char.jumpApexHeight = 0.72;
    char.animState = 'pushed_back';
    countdownRemainingMs = state.config.summitCountdownSec * 1000;
    countdownDisplaySec = state.config.summitCountdownSec;
  };

  if (
    pendingGiftDropSteps > 0 &&
    !hasProtection &&
    matchState !== 'VITORIA' &&
    matchState !== 'REINICIANDO'
  ) {
    if (char.currentStep > 1) {
      triggerNegativeGiftDrop(pendingGiftDropSteps);
    } else {
      char.animState = 'slip';
    }
  } else if (
    pendingGiftClimbSteps > 0 &&
    matchState !== 'VITORIA' &&
    matchState !== 'REINICIANDO' &&
    char.currentStep < totalSteps
  ) {
    startGiftPushForward(Math.min(totalSteps, char.currentStep + pendingGiftClimbSteps));
  }

  // 3. State Machine & Real 3D Platformer Physics Execution
  if (matchState === 'VITORIA') {
    char.grounded = true;
    char.flightActive = false;
    char.animState = 'victory';
    char.vx = 0;
    char.vy = 0;
    char.vz = 0;
    char.climbSpeedStepsPerSec = 0;

    // Only auto-restart after 10 seconds when Automatic Play Mode ("Jogo Automático") is active.
    // In Manual Mode, keep the Victory Summary modal open until the user starts the next match manually.
    if (autoPlayEnabled) {
      victoryCelebrationRemainingMs = Math.max(0, victoryCelebrationRemainingMs - dt * 1000);
      victoryCelebrationDisplaySec = Math.ceil(victoryCelebrationRemainingMs / 1000);
      if (victoryCelebrationRemainingMs <= 0) {
        const reset = restartSpiralTowerMatch(
          {
            ...state,
            victories,
            heroRoundWins,
            villainRoundWins,
            lastRoundWinner,
            lastScoredRunId,
            autoPlayEnabled,
          },
          steps,
        );
        return {
          ...reset,
          simTimeMs: nowMs,
        };
      }
    }
  } else if (matchState === 'REINICIANDO') {
    const reset = restartSpiralTowerMatch(state, steps);
    return {
      ...reset,
      simTimeMs: nowMs,
    };
  } else if (char.flightActive && (matchState === 'SALTANDO' || matchState === 'CAINDO')) {
    // Fluid, natural spiral push motion (being physically propelled forward or shoved backward along the platforms)
    const prevX = char.x;
    const prevY = char.y;
    const prevZ = char.z;

    char.jumpElapsedSec += dt;
    const rawT = Math.min(1, char.jumpElapsedSec / Math.max(0.08, char.jumpDurationSec));
    // Strong physical push impulse that smoothly decelerates as the character regains footing
    const easedT =
      char.pushDirection === -1
        ? 1 - Math.pow(1 - rawT, 2.2)
        : rawT < 0.25
          ? 2.2 * rawT * rawT + 0.35 * rawT
          : 1 - Math.pow(1 - rawT, 2.05) * 0.92;
    const clampedEase = Math.max(0, Math.min(1, easedT));

    const totalStepDelta = Math.abs(char.targetStep - char.pushStartStepFloat);
    const nextStepFloat =
      char.pushStartStepFloat + (char.targetStep - char.pushStartStepFloat) * clampedEase;
    char.pushCurrentStepFloat = nextStepFloat;

    const arcPt = evaluateSpiralArcPoint(steps, nextStepFloat, state.config);

    // Smoothly blend initial off-center offset on the starting platform into the spiral path
    const startOffsetBlend = Math.max(0, 1 - rawT * 4.5);
    const startCenter = steps[Math.max(0, Math.round(char.pushStartStepFloat) - 1)];
    const initDx = (char.jumpStartX - startCenter.x) * startOffsetBlend;
    const initDz = (char.jumpStartZ - startCenter.z) * startOffsetBlend;

    const frac = nextStepFloat - Math.floor(nextStepFloat);
    let hopOffsetY = 0;
    let radialKnockOffset = 0;

    if (char.pushDirection === 1) {
      // Pushed UP forward: energetic rhythmic hops over each step for <= 12 steps, or smooth spiral jet-lift for huge boosts
      if (totalStepDelta <= 12) {
        hopOffsetY = Math.sin(Math.PI * frac) * char.jumpApexHeight;
      } else {
        hopOffsetY =
          Math.sin(Math.PI * rawT) * char.jumpApexHeight + Math.sin(Math.PI * frac) * 0.28;
      }
      char.animState = 'pushed_forward';
    } else {
      // Pushed DOWN backward: physical shove stumbling/bouncing backward step-by-step down the spiral
      hopOffsetY = Math.sin(Math.PI * frac) * char.jumpApexHeight;
      radialKnockOffset = Math.sin(Math.PI * rawT) * 0.38;
      char.animState = 'pushed_back';
    }

    const radialAngle = Math.atan2(arcPt.z, arcPt.x);
    char.x = arcPt.x + initDx + Math.cos(radialAngle) * radialKnockOffset;
    char.z = arcPt.z + initDz + Math.sin(radialAngle) * radialKnockOffset;
    char.y = arcPt.y + hopOffsetY;

    // Derive real physical velocity for expressive character limb & body lean reactions
    char.vx = (char.x - prevX) / dt;
    char.vy = (char.y - prevY) / dt;
    char.vz = (char.z - prevZ) / dt;

    // Continuously update currentStep as the character physically passes each platform (no sudden jump or uncolored holes)
    const prevStepped = char.currentStep;
    const steppedFloor = Math.max(1, Math.min(totalSteps, Math.round(nextStepFloat)));
    const wentDownDuringPush = char.pushDirection === -1 || steppedFloor < prevStepped;
    char.currentStep = steppedFloor;
    if (wentDownDuringPush) {
      markStepVisited(steppedFloor, true);
    } else if (steppedFloor > prevStepped) {
      markStepRangeVisited(prevStepped, steppedFloor);
    } else {
      markStepVisited(steppedFloor, false);
    }

    // Keep character facing forward along the spiral (so backward push clearly looks like being shoved backward!)
    char.rotationY = dampAngleRadians(char.rotationY, arcPt.yaw, 12.0, dt);

    if (rawT >= 1) {
      const targetStepData = steps[char.targetStep - 1];
      const prevFinalStep = char.currentStep;
      const finalWentDown =
        char.pushDirection === -1 || targetStepData.stepNumber < prevFinalStep;
      char.currentStep = targetStepData.stepNumber;
      if (finalWentDown) {
        markStepVisited(targetStepData.stepNumber, true);
      } else {
        markStepRangeVisited(prevFinalStep, targetStepData.stepNumber);
      }
      char.targetStep = targetStepData.stepNumber;
      char.fallRecoveryStep = targetStepData.stepNumber;
      char.pushCurrentStepFloat = targetStepData.stepNumber;
      char.x = targetStepData.x;
      char.y = targetStepData.y;
      char.z = targetStepData.z;
      char.vx = 0;
      char.vy = 0;
      char.vz = 0;
      char.grounded = true;
      char.flightActive = false;
      char.coyoteTimeRemainingSec = 0.18;
      char.landTimerRemainingSec = autoPlayEnabled ? 0.035 : 0.16;
      char.animState = 'land';
      char.rotationY = getSpiralForwardYaw(steps, targetStepData.stepNumber);

      if (char.currentStep >= totalSteps) {
        matchState = 'NO_TOPO';
        countdownRemainingMs = state.config.summitCountdownSec * 1000;
        countdownDisplaySec = state.config.summitCountdownSec;
      } else {
        matchState = 'SUBINDO';
      }
    }
  } else {
    // --- NATURAL 3D PLATFORMER PHYSICS ---
    // While grounded, movement aligns with the current platform's straight tangent (fixed camera angle).
    // While airborne, heading uses `jumpLaunchYaw` as the reference frame while allowing human mid-air steering & turning!
    const activeBasisYaw = char.grounded
      ? getStepTangentYaw(steps, char.currentStep)
      : char.jumpLaunchYaw;
    const fwdX = Math.sin(activeBasisYaw);
    const fwdZ = Math.cos(activeBasisYaw);
    const rightX = -fwdZ;
    const rightZ = fwdX;

    const maxRunSpeed = 5.85 * speedMultiplier;
    const targetVx = (fwdX * normMoveZ + rightX * normMoveX) * maxRunSpeed;
    const targetVz = (fwdZ * normMoveZ + rightZ * normMoveX) * maxRunSpeed;

    if (char.grounded) {
      char.coyoteTimeRemainingSec = 0.18;
      char.jumpLaunchYaw = activeBasisYaw;
      const groundResponse = isSlipping ? 4.5 : moveMagnitude > 0.05 ? 20.0 : 15.5;
      const blend = 1 - Math.exp(-groundResponse * dt);
      char.vx += (targetVx - char.vx) * blend;
      char.vz += (targetVz - char.vz) * blend;
      if (moveMagnitude <= 0.05 && Math.hypot(char.vx, char.vz) < 0.08) {
        char.vx = 0;
        char.vz = 0;
      }
    } else {
      // Controlled mid-air steering and deceleration when releasing controls mid-jump
      if (moveMagnitude > 0.08) {
        const airSteerBlend = 1 - Math.exp(-(autoPlayEnabled ? 5.2 : 3.8) * dt);
        char.vx += (targetVx - char.vx) * airSteerBlend;
        char.vz += (targetVz - char.vz) * airSteerBlend;
      } else {
        const airBrake = 1 - Math.exp(-2.4 * dt);
        char.vx *= 1 - airBrake;
        char.vz *= 1 - airBrake;
      }
    }

    // Smoothly turn character toward their desired/actual horizontal travel direction:
    // - In Auto-Play while grounded: keep facing along the platform's forward tangent (zero side-wobble).
    // - In Auto-Play while airborne: turn smoothly in mid-air toward the next platform's tangent yaw!
    const horizSpeed = Math.hypot(char.vx, char.vz);
    if (autoPlayEnabled && !inputOverride) {
      if (char.grounded) {
        const platformYaw = getStepTangentYaw(steps, char.currentStep);
        char.rotationY = dampAngleRadians(char.rotationY, platformYaw, 8.5, dt);
      } else {
        const nextPlatformNum = Math.min(totalSteps, char.currentStep + 1);
        const nextPlatformYaw = getStepTangentYaw(steps, nextPlatformNum);
        char.rotationY = dampAngleRadians(char.rotationY, nextPlatformYaw, 6.5, dt);
      }
    } else if (char.grounded && moveMagnitude > 0.06 && Math.hypot(targetVx, targetVz) > 0.1) {
      const desiredYaw = Math.atan2(targetVx, targetVz);
      char.rotationY = dampAngleRadians(char.rotationY, desiredYaw, 14.0, dt);
    } else if (!char.grounded && moveMagnitude > 0.06 && Math.hypot(targetVx, targetVz) > 0.1) {
      const desiredAirYaw = Math.atan2(targetVx, targetVz);
      char.rotationY = dampAngleRadians(char.rotationY, desiredAirYaw, 8.5, dt);
    } else if (horizSpeed > 0.25) {
      const velYaw = Math.atan2(char.vx, char.vz);
      char.rotationY = dampAngleRadians(char.rotationY, velYaw, 9.5, dt);
    }

    // Manual / Auto Jump Execution (from Ground or Coyote Time)
    const canJumpNow = char.grounded || char.coyoteTimeRemainingSec > 0;
    const wantsJump = char.jumpBufferRemainingSec > 0;

    if (canJumpNow && wantsJump) {
      const launchStep = steps[Math.max(0, char.currentStep - 1)];
      advanceCharacterAirAnimCycle();
      char.grounded = false;
      char.coyoteTimeRemainingSec = 0;
      char.jumpBufferRemainingSec = 0;
      char.jumpLaunchYaw = getStepTangentYaw(steps, char.currentStep);
      char.jumpElapsedSec = 0;
      // Anchor takeoff height to the platform surface even if triggered via coyote time
      // so a jump NEVER launches from below the platform ("pulo muito baixo")
      char.y = Math.max(char.y, launchStep.y);

      if (moveMagnitude > 0.08) {
        // Movement button + Jump button active together -> full 360° Somersault ("Mortal") or Helicopter Spin!
        char.isSomersaultJump = true;
        char.somersaultDir = normMoveZ < -0.15 ? -1 : 1;
        char.jumpDurationSec = 0.54;
        char.vy = 9.35 * jumpVelocityMultiplier;

        const dirMag = Math.max(0.01, Math.hypot(targetVx, targetVz));
        const dirUnitX = targetVx / dirMag;
        const dirUnitZ = targetVz / dirMag;

        if (autoPlayEnabled && !inputOverride && char.currentStep < totalSteps) {
          // Human-like jump trajectory toward the next platform along the spiral curve,
          // turning smoothly in mid-air without ever snapping rotation at takeoff!
          const nextStepData = steps[Math.min(totalSteps - 1, char.currentStep)];
          const toNextX = nextStepData.x - char.x;
          const toNextZ = nextStepData.z - char.z;
          const distToNextCenter = Math.hypot(toNextX, toNextZ);
          const unitNextX = distToNextCenter > 0.001 ? toNextX / distToNextCenter : dirUnitX;
          const unitNextZ = distToNextCenter > 0.001 ? toNextZ / distToNextCenter : dirUnitZ;
          const autoTravelDist = Math.max(2.6, Math.min(4.75, distToNextCenter * 0.96));
          const autoJumpSpeed = autoTravelDist / 0.765;

          char.vx = unitNextX * autoJumpSpeed;
          char.vz = unitNextZ * autoJumpSpeed;
        } else {
          // Compute how far forward/backward the character already is on the takeoff platform
          // along the jump direction so jumping from the front edge never overshoots ("passa da plataforma direto")
          // and jumping from the center/back always reaches the next platform comfortably
          const offsetFromStepCenter =
            (char.x - launchStep.x) * dirUnitX + (char.z - launchStep.z) * dirUnitZ;

          // Ideal air time from y=0 to y=+0.68m with vy=9.35, g=22 is ~0.765s.
          const jumpReachScale =
            speedMultiplier >= 1
              ? Math.min(1.16, 1 + (speedMultiplier - 1) * 0.32)
              : Math.max(0.84, 1 - (1 - speedMultiplier) * 0.32);
          const desiredTravel = Math.max(2.6, Math.min(4.85, 4.35 - offsetFromStepCenter * 0.85));
          const calibratedJumpSpeed = (desiredTravel / 0.765) * moveMagnitude * jumpReachScale;

          char.vx = dirUnitX * calibratedJumpSpeed;
          char.vz = dirUnitZ * calibratedJumpSpeed;
        }
        // NOTE: Do NOT snap `char.rotationY = Math.atan2(char.vx, char.vz)` instantaneously at takeoff!
        // Allowing `dampAngleRadians` to turn the character while airborne produces a natural mid-air turn!
      } else {
        // Jump button ONLY (without movement active) -> simple vertical jump (or helicopter spin on alternate jump)
        char.isSomersaultJump = false;
        char.somersaultDir = 1;
        char.jumpDurationSec = 0.58;
        char.vy = 9.1 * jumpVelocityMultiplier;
      }

      if (matchState !== 'CONTAGEM_REGRESSIVA' && matchState !== 'NO_TOPO') {
        matchState = 'SALTANDO';
      }
      char.animState = 'jump';
    }

    const prevX = char.x;
    const prevY = char.y;
    const prevZ = char.z;

    // Integrate horizontal position
    char.x += char.vx * dt;
    char.z += char.vz * dt;

    if (char.grounded) {
      const curStep = steps[char.currentStep - 1];
      char.y = curStep.y;
      char.vy = 0;
      char.isSomersaultJump = false;
      char.jumpElapsedSec = 0;

      // In Automatic Play Mode, keep the character strictly at the exact center of the platform
      if (autoPlayEnabled && !inputOverride && char.currentStep < totalSteps) {
        char.x = curStep.x;
        char.z = curStep.z;
        char.lateralDriftOffset = 0;
      }

      // Exact OBB surface check matching the visible slab edge cleanly (zero invisible lateral barrier)
      const stillOnCurrentPlatform = isPointOverPlatformSurface(char.x, char.z, curStep, 0.06);
      if (!stillOnCurrentPlatform) {
        char.grounded = false;
        char.isSomersaultJump = false;
        char.fallRecoveryStep = char.currentStep;
        if (matchState !== 'CONTAGEM_REGRESSIVA' && matchState !== 'NO_TOPO') {
          matchState = 'CAINDO';
        }
      }
    } else {
      // Airborne: advance jump clock, integrate gravity & vertical position
      char.jumpElapsedSec += dt;
      char.vy -= state.config.gravity * dt;
      char.y += char.vy * dt;

      // In Automatic Play Mode, smoothly guide the mid-air jump trajectory along the spiral centerline
      // so the character curves naturally in the air and lands directly in the exact middle of the next platform!
      if (autoPlayEnabled && !inputOverride && char.currentStep < totalSteps) {
        const nextStepData = steps[Math.min(totalSteps - 1, char.currentStep)];
        const g = state.config.gravity;
        const dyToNext = nextStepData.y - char.y;
        const disc = Math.max(0, char.vy * char.vy - 2 * g * dyToNext);
        const tRem = Math.max(0.035, (char.vy + Math.sqrt(disc)) / g);
        const desiredVx = (nextStepData.x - char.x) / tRem;
        const desiredVz = (nextStepData.z - char.z) / tRem;
        const guideBlend = 1 - Math.exp(-16.0 * dt);
        char.vx += (desiredVx - char.vx) * guideBlend;
        char.vz += (desiredVz - char.vz) * guideBlend;
      }

      // Check underside head-bonk when ascending under a solid platform (only if platform is well above takeoff feet)
      if (char.vy > 0) {
        const curBaseY = steps[Math.max(0, char.currentStep - 1)].y;
        const overheadColliders = getActiveStepColliders(steps, char.currentStep, 2, 6);
        const charHeadHeight = 1.45;
        for (let i = 0; i < overheadColliders.length; i++) {
          const step = overheadColliders[i];
          const bottomY = step.y - step.thickness;
          // Only bonk against platforms whose underside is genuinely overhead (> 1.45m above current step)
          if (bottomY <= curBaseY + charHeadHeight + 0.1) continue;
          if (
            prevY + charHeadHeight <= bottomY + 0.06 &&
            char.y + charHeadHeight > bottomY &&
            isPointOverPlatformSurface(char.x, char.z, step, 0.02)
          ) {
            char.y = bottomY - charHeadHeight;
            char.vy = 0;
            break;
          }
        }
      }

      // Swept vertical + horizontal landing collision against all visible nearby platforms when descending (vy <= 0)
      if (char.vy <= 0) {
        const nearbyColliders = getActiveStepColliders(steps, char.currentStep, 8, 8);
        let landedPlatform: SpiralStepData | null = null;
        let landedX = char.x;
        let landedZ = char.z;

        for (let i = 0; i < nearbyColliders.length; i++) {
          const step = nearbyColliders[i];
          // Continuous swept vertical segment check
          const crossedTopSurface = prevY >= step.y - 0.14 && char.y <= step.y + 0.06;
          if (!crossedTopSurface) continue;

          // Prevent stepping off a lateral edge from immediately re-snapping onto the same platform
          // (only allow re-landing on currentStep when descending from a genuine upward jump!)
          const justWalkedOffSameEdge =
            step.stepNumber === char.currentStep && prevY <= step.y + 0.03 && char.vy > -1.4;
          if (justWalkedOffSameEdge) continue;

          // Interpolate exact (x, z) at the height of `step.y` so fast frames never skip over a platform
          const dyTotal = prevY - char.y;
          const tCross =
            dyTotal > 0.0001
              ? Math.max(0, Math.min(1, (prevY - step.y) / dyTotal))
              : 1;
          const crossX = prevX + (char.x - prevX) * tCross;
          const crossZ = prevZ + (char.z - prevZ) * tCross;

          // Landing margin (0.05) is strictly <= grounded margin (0.06) so lateral edges NEVER trap or brake the character
          const landingMargin = step.stepNumber === char.currentStep ? 0.05 : 0.14;
          const hitAtCross = isPointOverPlatformSurface(crossX, crossZ, step, landingMargin);
          const hitAtEnd = isPointOverPlatformSurface(char.x, char.z, step, landingMargin);

          if (hitAtCross || hitAtEnd) {
            if (!landedPlatform || step.y > landedPlatform.y) {
              landedPlatform = step;
              landedX = hitAtCross ? crossX : char.x;
              landedZ = hitAtCross ? crossZ : char.z;
            }
          }
        }

        if (landedPlatform) {
          if (autoPlayEnabled && !inputOverride && landedPlatform.stepNumber < totalSteps) {
            // In Automatic Play Mode: touch down right at the exact center of the platform and keep
            // fluid forward running momentum (no robotic stop-and-pause on the platform!)
            const landYaw = getStepTangentYaw(steps, landedPlatform.stepNumber);
            const landFwdX = Math.sin(landYaw);
            const landFwdZ = Math.cos(landYaw);
            const carryRunSpeed = 5.45 * speedMultiplier;
            char.x = landedPlatform.x;
            char.z = landedPlatform.z;
            char.y = landedPlatform.y;
            char.vy = 0;
            char.vx = landFwdX * carryRunSpeed;
            char.vz = landFwdZ * carryRunSpeed;
            char.grounded = true;
            char.isSomersaultJump = false;
            char.jumpElapsedSec = 0;
            char.coyoteTimeRemainingSec = 0.18;
            char.landTimerRemainingSec = 0.025;
            char.lateralDriftOffset = 0;
            const wentBackToLowerPlatform = landedPlatform.stepNumber < char.currentStep;
            char.currentStep = landedPlatform.stepNumber;
            markStepVisited(landedPlatform.stepNumber, wentBackToLowerPlatform);
            char.targetStep = landedPlatform.stepNumber;
            char.fallRecoveryStep = landedPlatform.stepNumber;
            char.animState = 'run';
          } else {
            // Physically land at the exact (x, z) spot where the character touched the platform
            // and absorb landing inertia so the character doesn't slide off the far edge
            char.x = landedX;
            char.z = landedZ;
            char.y = landedPlatform.y;
            char.vy = 0;
            char.vx *= 0.26;
            char.vz *= 0.26;
            char.grounded = true;
            char.isSomersaultJump = false;
            char.jumpElapsedSec = 0;
            char.coyoteTimeRemainingSec = 0.18;
            char.landTimerRemainingSec = 0.16;
            const wentBackToLowerPlatform = landedPlatform.stepNumber < char.currentStep;
            char.currentStep = landedPlatform.stepNumber;
            markStepVisited(landedPlatform.stepNumber, wentBackToLowerPlatform);
            char.targetStep = landedPlatform.stepNumber;
            char.fallRecoveryStep = landedPlatform.stepNumber;
            char.animState = 'land';
          }

          if (char.currentStep >= totalSteps) {
            if (matchState !== 'CONTAGEM_REGRESSIVA') {
              matchState = 'NO_TOPO';
              countdownRemainingMs = state.config.summitCountdownSec * 1000;
              countdownDisplaySec = state.config.summitCountdownSec;
            }
          } else {
            matchState = 'SUBINDO';
          }
        }
      }

      // Check if the character fell off the platform into the void below:
      // Respawn cleanly back onto the platform they fell from
      if (!char.grounded) {
        const fellFromPlatform = steps[Math.max(0, char.currentStep - 1)];
        if (char.y < fellFromPlatform.y - 3.0) {
          char.currentStep = fellFromPlatform.stepNumber;
          char.targetStep = fellFromPlatform.stepNumber;
          char.fallRecoveryStep = fellFromPlatform.stepNumber;
          char.x = fellFromPlatform.x;
          char.y = fellFromPlatform.y;
          char.z = fellFromPlatform.z;
          char.vx = 0;
          char.vy = 0;
          char.vz = 0;
          char.grounded = true;
          char.isSomersaultJump = false;
          char.jumpElapsedSec = 0;
          char.coyoteTimeRemainingSec = 0.12;
          char.landTimerRemainingSec = 0.16;
          char.rotationY = getSpiralForwardYaw(steps, fellFromPlatform.stepNumber);
          char.animState = 'land';
          if (char.currentStep < totalSteps) {
            matchState = 'SUBINDO';
          }
        } else if (char.vy < -1.8 && char.y < fellFromPlatform.y - 0.15) {
          if (matchState !== 'CONTAGEM_REGRESSIVA' && matchState !== 'NO_TOPO') {
            matchState = 'CAINDO';
          }
          char.animState = 'fall';
        } else {
          char.animState = 'jump';
        }
      }
    }

    // Update grounded animation state (idle / walk / run / land / slip)
    const updatedHorizSpeed = Math.hypot(char.vx, char.vz);
    char.climbSpeedStepsPerSec = Number((updatedHorizSpeed / 3.2).toFixed(2));

    if (char.grounded) {
      if (isSlipping && updatedHorizSpeed > 0.2) {
        char.animState = 'slip';
      } else if (char.landTimerRemainingSec > 0 && updatedHorizSpeed < 1.0) {
        char.animState = 'land';
      } else if (updatedHorizSpeed > 3.6) {
        char.animState = 'run';
      } else if (updatedHorizSpeed > 0.22) {
        char.animState = 'walk';
      } else {
        char.animState = 'idle';
      }
    }

    // Handle Step 1,000 Summit 10-Second Countdown
    if (
      char.currentStep === totalSteps &&
      (matchState === 'NO_TOPO' ||
        matchState === 'CONTAGEM_REGRESSIVA' ||
        (char.grounded && matchState === 'SUBINDO'))
    ) {
      const onSummitArea = isPointOverPlatformSurface(char.x, char.z, summitStep, 0.35);
      if (!onSummitArea && char.y < summitStep.y - 0.5) {
        // Fell off the summit edge before countdown finished -> cancel & reset countdown!
        matchState = 'CAINDO';
        countdownRemainingMs = state.config.summitCountdownSec * 1000;
        countdownDisplaySec = state.config.summitCountdownSec;
      } else {
        matchState = 'CONTAGEM_REGRESSIVA';
        countdownRemainingMs = Math.max(0, countdownRemainingMs - dt * 1000);
        countdownDisplaySec = Math.ceil(countdownRemainingMs / 1000);

        if (countdownRemainingMs <= 0) {
          countdownRemainingMs = 0;
          countdownDisplaySec = 0;
          matchState = 'VITORIA';
          victoryCelebrationRemainingMs = celebTotalMs;
          victoryCelebrationDisplaySec = Math.ceil(celebTotalMs / 1000);
          char.animState = 'victory';
          char.vx = 0;
          char.vy = 0;
          char.vz = 0;
          if (lastScoredRunId !== state.currentRunId) {
            victories += 1;
            if (roundVillainPower > roundHeroPower) {
              villainRoundWins += 1;
              lastRoundWinner = 'villain';
            } else {
              heroRoundWins += 1;
              lastRoundWinner = 'hero';
            }
            lastScoredRunId = state.currentRunId;
          }
        }
      }
    }
  }

  const nextManualInput: ManualControlInput = {
    ...manualInput,
    jumpPressed: false,
  };

  return {
    ...state,
    matchState,
    character: char,
    manualInput: nextManualInput,
    visitedSteps,
    victories,
    roundHeroPower,
    roundVillainPower,
    heroRoundWins,
    villainRoundWins,
    lastRoundWinner,
    lastScoredRunId,
    countdownRemainingMs,
    countdownDisplaySec,
    autoPlayEnabled,
    victoryCelebrationRemainingMs,
    victoryCelebrationDisplaySec,
    followerShield,
    speedModifier,
    lastBlockedVillain,
    activeEffects,
    giftQueue,
    lastBannerGift,
    simTimeMs: nowMs,
  };
}

export interface InvisibleTouchpadVectorResult {
  moveX: number;
  moveZ: number;
  originX: number;
  originY: number;
}

/**
 * Pure floating-origin analog touchpad vector calculation for invisible mobile controls.
 * Uses touch-down position as origin, applies a small deadzone to avoid jitter, normalizes
 * into [-1, 1], and gently pulls the origin along when dragging far so direction reversals
 * remain effortless without any visible joystick UI on screen.
 */
export function computeInvisibleTouchpadMoveVector(params: {
  originX: number;
  originY: number;
  clientX: number;
  clientY: number;
  maxRadiusPx?: number;
  deadzonePx?: number;
}): InvisibleTouchpadVectorResult {
  const maxRadius = Math.max(24, params.maxRadiusPx ?? 48);
  const deadzone = Math.max(0, Math.min(maxRadius * 0.4, params.deadzonePx ?? 5));

  let originX = params.originX;
  let originY = params.originY;
  let dx = params.clientX - originX;
  let dy = params.clientY - originY;
  let dist = Math.hypot(dx, dy);

  // Soft-follow origin when thumb drags past 1.35x maxRadius so quick reversals feel instantaneous
  const followLimit = maxRadius * 1.35;
  if (dist > followLimit && dist > 0.0001) {
    const excess = dist - followLimit;
    originX += (dx / dist) * excess;
    originY += (dy / dist) * excess;
    dx = params.clientX - originX;
    dy = params.clientY - originY;
    dist = Math.hypot(dx, dy);
  }

  if (dist <= deadzone) {
    return { moveX: 0, moveZ: 0, originX, originY };
  }

  const clampedDist = Math.min(maxRadius, dist);
  const effectiveMag = (clampedDist - deadzone) / Math.max(1, maxRadius - deadzone);
  const angle = Math.atan2(dy, dx);
  const moveX = Math.cos(angle) * effectiveMag;
  const moveZ = -Math.sin(angle) * effectiveMag;

  return {
    moveX: Math.max(-1, Math.min(1, moveX)),
    moveZ: Math.max(-1, Math.min(1, moveZ)),
    originX,
    originY,
  };
}

/**
 * Determines whether the invisible bottom-half mobile touchpad overlay should capture
 * touch input. Must be disabled during VITORIA / REINICIANDO modals, Auto-Play, desktop
 * mode, or when the Live Gate blocks gameplay so it never intercepts modal buttons.
 */
export function shouldEnableInvisibleMobileTouchpad(params: {
  controlDevice: TowerControlDevice;
  autoPlayEnabled: boolean;
  liveGateBlocked: boolean;
  matchState: SpiralTowerMatchState;
}): boolean {
  return (
    params.controlDevice === 'mobile' &&
    !params.autoPlayEnabled &&
    !params.liveGateBlocked &&
    params.matchState !== 'VITORIA' &&
    params.matchState !== 'REINICIANDO'
  );
}
