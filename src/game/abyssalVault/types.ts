export type VaultLanguage = 'pt' | 'en';

export type VaultControlMode = 'autopilot' | 'captain';

export type VaultScreenState = 'title' | 'playing' | 'paused' | 'gameover';

export type VaultExpeditionPhase = 'boarding' | 'descent' | 'decision' | 'podium';

export type VaultBiomeId = 'turquesa' | 'crepusculo' | 'bioluminescente' | 'fossa';

export type VaultDiverRankId =
  | 'grumete'
  | 'mergulhador'
  | 'explorador'
  | 'capitao_abissal'
  | 'lenda_fossas';

export type VaultDiverStatus = 'aboard' | 'ejected' | 'imploded';

export type VaultRouteChoice = 'safe' | 'treasure';

export type VaultGiftTier = 'entry' | 'low' | 'medium' | 'high';

export type VaultGiftActionId =
  | 'quick_weld'
  | 'lantern_fish'
  | 'sonar_scan'
  | 'armored_capsule'
  | 'tidal_wave'
  | 'titanium_shield'
  | 'invoke_leviathan';

export type VaultHazardOutcome = 'low' | 'extreme' | 'treasure_chest';

export interface VaultPlayerProfile {
  userId: string;
  username: string;
  nickname: string;
  avatarUrl: string | null;
  totalSavedGold: number;
  engineerPoints: number;
  roundsPlayed: number;
  goldenHelmetRoundsLeft: number;
  rankId: VaultDiverRankId;
  colorSeed: number;
}

export interface VaultCrewMember {
  userId: string;
  username: string;
  nickname: string;
  avatarUrl: string | null;
  rankId: VaultDiverRankId;
  colorSeed: number;
  status: VaultDiverStatus;
  boardedAtDepth: number;
  lateEntryPenalty: number;
  hasGoldenHelmet: boolean;
  hasArmoredCapsule: boolean;
  currentGold: number;
  ejectedAtDepth: number | null;
  courageBonusAwarded: number;
  tauntText: string | null;
  tauntUntil: number;
  joinedAt: number;
  lastActivityAt: number;
}

export interface VaultEscapePod {
  id: string;
  userId: string;
  username: string;
  avatarUrl: string | null;
  goldSaved: number;
  courageBonus: number;
  fromDepth: number;
  createdAt: number;
  durationMs: number;
  side: -1 | 1;
}

export interface VaultBannerAlert {
  id: string;
  kind: 'gift' | 'share' | 'oxygen' | 'sonar' | 'leviathan' | 'shield' | 'route' | 'weld' | 'info';
  title: string;
  subtitle: string;
  username?: string;
  avatarUrl?: string | null;
  accent: 'gold' | 'cyan' | 'emerald' | 'rose' | 'purple';
  createdAt: number;
  expiresAt: number;
}

export interface VaultBifurcationState {
  active: boolean;
  depthLevel: number;
  leftVotes: number;
  rightVotes: number;
  votedUserIds: string[];
  chosenRoute: VaultRouteChoice | null;
  leftLabel: string;
  rightLabel: string;
}

export interface VaultSonarState {
  active: boolean;
  revealedOutcome: VaultHazardOutcome | null;
  revealedByUsername: string | null;
  expiresAt: number;
}

export interface VaultPodiumSummary {
  outcome: 'implosion' | 'victory_1000m' | 'all_ejected';
  finalDepthMeters: number;
  topExtractions: Array<{
    userId: string;
    username: string;
    avatarUrl: string | null;
    gold: number;
    courageBonus: number;
    rankId: VaultDiverRankId;
  }>;
  bravest: {
    userId: string;
    username: string;
    avatarUrl: string | null;
    gold: number;
    courageBonus: number;
    depthMeters: number;
  } | null;
  biggestSink: {
    userId: string;
    username: string;
    avatarUrl: string | null;
    lostGold: number;
    depthMeters: number;
  } | null;
  sessionTop: Array<{
    userId: string;
    username: string;
    avatarUrl: string | null;
    totalSavedGold: number;
    engineerPoints: number;
    rankId: VaultDiverRankId;
  }>;
}

export interface VaultGiftPresetConfig {
  entryAction: 'quick_weld' | 'lantern_fish';
  mediumAction: 'armored_capsule' | 'tidal_wave';
  highAction: 'titanium_shield' | 'invoke_leviathan';
  entryGiftName: string;
  lowGiftName: string;
  mediumGiftName: string;
  highGiftName: string;
}

export interface VaultSettings {
  language: VaultLanguage;
  controlMode: VaultControlMode;
  likesGoal: number;
  boardingDurationSec: number;
  descentDurationSec: number;
  decisionDurationSec: number;
  podiumDurationSec: number;
  soundEnabled: boolean;
  cleanLiveMode: boolean;
  autoFillDemoBots: boolean;
  giftPreset: VaultGiftPresetConfig;
}

export interface VaultState {
  screenState: VaultScreenState;
  roundNumber: number;
  phase: VaultExpeditionPhase;
  phaseStartedAt: number;
  phaseEndsAt: number;
  pausedRemainingMs: number | null;
  depthLevel: number;
  depthMeters: number;
  biome: VaultBiomeId;
  hull: number;
  lastHullDamage: number;
  previousHull: number;
  baseGold: number;
  multiplier: number;
  nextLevelRiskDeltaPct: number;
  nextLevelRewardMult: number;
  shieldActiveForNextDescent: boolean;
  leviathanActive: boolean;
  leviathanSender: { username: string; avatarUrl: string | null } | null;
  oxygenBubbleActive: boolean;
  abyssalTensionActive: boolean;
  likesProgress: number;
  likesGoal: number;
  likeContributors: string[];
  bifurcation: VaultBifurcationState;
  sonar: VaultSonarState;
  crew: VaultCrewMember[];
  nextBoardingQueue: Array<{ userId: string; username: string; nickname: string; avatarUrl: string | null }>;
  escapePods: VaultEscapePod[];
  banners: VaultBannerAlert[];
  podium: VaultPodiumSummary | null;
  profiles: Record<string, VaultPlayerProfile>;
  lastGiftAtByTier: Record<VaultGiftTier, number>;
  lastCommentAtByUser: Record<string, number>;
  pendingNextOutcome: VaultHazardOutcome;
  implodedAt: number | null;
  bestSessionExtraction: number;
  totalExpeditionsCompleted: number;
}

export interface VaultIncomingUser {
  userId: string;
  username: string;
  nickname?: string;
  avatarUrl?: string | null;
  isSubscriber?: boolean;
}
