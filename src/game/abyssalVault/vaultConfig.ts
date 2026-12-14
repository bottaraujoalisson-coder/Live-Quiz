import type {
  VaultBiomeId,
  VaultDiverRankId,
  VaultGiftPresetConfig,
  VaultLanguage,
  VaultSettings,
} from './types.ts';

export interface VaultDepthSpec {
  level: number;
  meters: number;
  baseGold: number;
  biome: VaultBiomeId;
  minDamage: number;
  maxDamage: number;
  hasBifurcation: boolean;
}

export const VAULT_DEPTH_SPECS: readonly VaultDepthSpec[] = [
  { level: 1, meters: 100, baseGold: 100, biome: 'turquesa', minDamage: 8, maxDamage: 14, hasBifurcation: false },
  { level: 2, meters: 200, baseGold: 200, biome: 'turquesa', minDamage: 10, maxDamage: 16, hasBifurcation: false },
  { level: 3, meters: 300, baseGold: 400, biome: 'turquesa', minDamage: 11, maxDamage: 17, hasBifurcation: true },
  { level: 4, meters: 400, baseGold: 750, biome: 'crepusculo', minDamage: 14, maxDamage: 24, hasBifurcation: false },
  { level: 5, meters: 500, baseGold: 1300, biome: 'crepusculo', minDamage: 16, maxDamage: 26, hasBifurcation: false },
  { level: 6, meters: 600, baseGold: 2200, biome: 'crepusculo', minDamage: 17, maxDamage: 28, hasBifurcation: true },
  { level: 7, meters: 700, baseGold: 3800, biome: 'bioluminescente', minDamage: 22, maxDamage: 36, hasBifurcation: false },
  { level: 8, meters: 800, baseGold: 6500, biome: 'bioluminescente', minDamage: 25, maxDamage: 40, hasBifurcation: true },
  { level: 9, meters: 900, baseGold: 11000, biome: 'bioluminescente', minDamage: 28, maxDamage: 42, hasBifurcation: false },
  { level: 10, meters: 1000, baseGold: 18000, biome: 'fossa', minDamage: 30, maxDamage: 45, hasBifurcation: false },
] as const;

export const VAULT_MAX_RENDERED_DIVERS = 30;
export const VAULT_MAX_LOGICAL_CREW = 2000;
export const VAULT_COMMENT_COOLDOWN_MS = 900;

export const VAULT_GIFT_COOLDOWNS_MS = {
  entry: 800,
  low: 5000,
  medium: 6000,
  high: 9000,
} as const;

export const VAULT_BIOME_PALETTES: Record<
  VaultBiomeId,
  {
    namePt: string;
    nameEn: string;
    topColor: string;
    midColor: string;
    bottomColor: string;
    accentHex: string;
    glowRgba: string;
  }
> = {
  turquesa: {
    namePt: 'Zona Turquesa',
    nameEn: 'Turquoise Zone',
    topColor: '#0c5b75',
    midColor: '#073c57',
    bottomColor: '#042338',
    accentHex: '#22d3ee',
    glowRgba: 'rgba(34, 211, 238, 0.28)',
  },
  crepusculo: {
    namePt: 'Zona Crepúsculo',
    nameEn: 'Twilight Zone',
    topColor: '#092c4e',
    midColor: '#071b38',
    bottomColor: '#040e22',
    accentHex: '#38bdf8',
    glowRgba: 'rgba(56, 189, 248, 0.25)',
  },
  bioluminescente: {
    namePt: 'Zona Bioluminescente',
    nameEn: 'Bioluminescent Zone',
    topColor: '#13163e',
    midColor: '#0e0c2b',
    bottomColor: '#070618',
    accentHex: '#c084fc',
    glowRgba: 'rgba(192, 132, 252, 0.28)',
  },
  fossa: {
    namePt: 'Fossa do Cofre',
    nameEn: 'Vault Trench',
    topColor: '#231312',
    midColor: '#170a09',
    bottomColor: '#090405',
    accentHex: '#fbbf24',
    glowRgba: 'rgba(251, 191, 36, 0.34)',
  },
};

export interface VaultRankSpec {
  id: VaultDiverRankId;
  minGold: number;
  labelPt: string;
  labelEn: string;
  ringColor: string;
  badgeColor: string;
}

export const VAULT_DIVER_RANKS: readonly VaultRankSpec[] = [
  { id: 'grumete', minGold: 0, labelPt: 'Grumete', labelEn: 'Deckhand', ringColor: '#94a3b8', badgeColor: '#64748b' },
  { id: 'mergulhador', minGold: 1500, labelPt: 'Mergulhador', labelEn: 'Diver', ringColor: '#38bdf8', badgeColor: '#0284c7' },
  { id: 'explorador', minGold: 5000, labelPt: 'Explorador', labelEn: 'Explorer', ringColor: '#34d399', badgeColor: '#059669' },
  { id: 'capitao_abissal', minGold: 15000, labelPt: 'Capitão Abissal', labelEn: 'Abyss Captain', ringColor: '#c084fc', badgeColor: '#9333ea' },
  { id: 'lenda_fossas', minGold: 40000, labelPt: 'Lenda das Fossas', labelEn: 'Trench Legend', ringColor: '#fbbf24', badgeColor: '#d97706' },
] as const;

export function resolveDiverRank(totalSavedGold: number): VaultRankSpec {
  let current = VAULT_DIVER_RANKS[0];
  for (const rank of VAULT_DIVER_RANKS) {
    if (totalSavedGold >= rank.minGold) {
      current = rank;
    }
  }
  return current;
}

export const DEFAULT_VAULT_GIFT_PRESET: VaultGiftPresetConfig = {
  entryAction: 'quick_weld',
  mediumAction: 'armored_capsule',
  highAction: 'invoke_leviathan',
  entryGiftName: 'Rose',
  lowGiftName: 'Tiny Diny / Sonar',
  mediumGiftName: 'Confetti / Cápsula',
  highGiftName: 'Whale / Leviatã',
};

export const DEFAULT_VAULT_SETTINGS: VaultSettings = {
  language: 'pt',
  controlMode: 'autopilot',
  likesGoal: 100,
  boardingDurationSec: 15,
  descentDurationSec: 4,
  decisionDurationSec: 8,
  podiumDurationSec: 10,
  soundEnabled: true,
  cleanLiveMode: false,
  autoFillDemoBots: true,
  giftPreset: DEFAULT_VAULT_GIFT_PRESET,
};

export const VAULT_DEMO_HANDLES: readonly { username: string; nickname: string }[] = [
  { username: 'marina_sub', nickname: 'Marina' },
  { username: 'lucas_abismo', nickname: 'Lucas' },
  { username: 'kaio_ouro', nickname: 'Kaio' },
  { username: 'bia_mergulho', nickname: 'Bia' },
  { username: 'rafa_sonar', nickname: 'Rafa' },
  { username: 'luna_coral', nickname: 'Luna' },
  { username: 'pedro_escafandro', nickname: 'Pedro' },
  { username: 'nina_turquesa', nickname: 'Nina' },
  { username: 'thiago_cofre', nickname: 'Thiago' },
  { username: 'sofia_fossa', nickname: 'Sofia' },
  { username: 'guilherme_xp', nickname: 'Gui' },
  { username: 'clara_mar', nickname: 'Clara' },
  { username: 'enzo_turbo', nickname: 'Enzo' },
  { username: 'amanda_live', nickname: 'Amanda' },
  { username: 'mateus_pro', nickname: 'Mateus' },
  { username: 'helena_vip', nickname: 'Helena' },
  { username: 'bruno_gold', nickname: 'Bruno' },
  { username: 'yuri_depth', nickname: 'Yuri' },
  { username: 'camila_sea', nickname: 'Camila' },
  { username: 'leo_kraken', nickname: 'Leo' },
  { username: 'dani_tide', nickname: 'Dani' },
  { username: 'igor_vault', nickname: 'Igor' },
  { username: 'lara_spark', nickname: 'Lara' },
  { username: 'felipe_dive', nickname: 'Felipe' },
  { username: 'vitoria_reef', nickname: 'Vitória' },
  { username: 'caio_radar', nickname: 'Caio' },
  { username: 'mel_waves', nickname: 'Mel' },
  { username: 'otavio_max', nickname: 'Otávio' },
  { username: 'ester_pearl', nickname: 'Ester' },
  { username: 'diego_helm', nickname: 'Diego' },
  { username: 'paula_nova', nickname: 'Paula' },
  { username: 'renan_core', nickname: 'Renan' },
  { username: 'julia_crest', nickname: 'Júlia' },
  { username: 'artur_deep', nickname: 'Artur' },
  { username: 'carol_glow', nickname: 'Carol' },
  { username: 'alex_triton', nickname: 'Alex' },
];

export const VAULT_TAUNT_LINES: Record<VaultLanguage, readonly string[]> = {
  pt: ['VAMO DESCER!', 'SEM MEDO!', 'ATÉ OS 1.000m!', 'SEGURA O CASCO!', 'EU CONFIO!'],
  en: ['GO DEEPER!', 'NO FEAR!', 'TO 1,000m!', 'HOLD THE HULL!', 'ALL IN!'],
};

export interface VaultCopy {
  title: string;
  subtitle: string;
  startBtn: string;
  boardingTitle: string;
  boardingHint: string;
  descentTitle: string;
  decisionTitle: string;
  decisionHint: string;
  podiumTitle: string;
  hullLabel: string;
  goldLabel: string;
  likesRepairLabel: string;
  commandLegend: string;
  top3Title: string;
  bravestLabel: string;
  sunkMostLabel: string;
  nextRestartLabel: string;
  routeLeftLabel: string;
  routeRightLabel: string;
  abyssalTensionLabel: string;
  shieldLabel: string;
  sonarTitle: string;
  pausedTitle: string;
  resumeBtn: string;
  restartBtn: string;
}

export const VAULT_COPY: Record<VaultLanguage, VaultCopy> = {
  pt: {
    title: 'Abismo do Ouro',
    subtitle: 'Quanto mais fundo, maior o ouro. Você sai agora ou arrisca tudo?',
    startBtn: 'Iniciar Expedição',
    boardingTitle: 'FASE DE EMBARQUE',
    boardingHint: 'Comente ENTRAR ou 1 para embarcar no batiscafo',
    descentTitle: 'MERGULHANDO',
    decisionTitle: 'JANELA DE DECISÃO',
    decisionHint: 'Comente SAIR ou 2 para ejetar com 100% do ouro',
    podiumTitle: 'FIM DA EXPEDIÇÃO',
    hullLabel: 'CASCO',
    goldLabel: 'OURO',
    likesRepairLabel: 'REPARO POR CURTIDAS',
    commandLegend: 'ENTRAR (1) · SAIR (2) · ESQ / DIR · CURTIR REPARA · PRESENTES',
    top3Title: 'TOP 3 SESSÃO',
    bravestLabel: 'Maior Corajoso (+20%)',
    sunkMostLabel: 'Afundou com Mais Ouro',
    nextRestartLabel: 'Próxima expedição em',
    routeLeftLabel: 'ESQ · Túnel Seguro (+30% Ouro)',
    routeRightLabel: 'DIR · Fenda do Tesouro (+100% Ouro)',
    abyssalTensionLabel: 'TENSÃO ABISSAL',
    shieldLabel: 'ESCUDO ATIVO',
    sonarTitle: 'SONAR DO PRÓXIMO NÍVEL',
    pausedTitle: 'Expedição Pausada',
    resumeBtn: 'Retomar',
    restartBtn: 'Nova Expedição',
  },
  en: {
    title: 'Abyssal Vault',
    subtitle: 'The deeper you dive, the richer the gold. Eject now or risk it all?',
    startBtn: 'Start Expedition',
    boardingTitle: 'BOARDING PHASE',
    boardingHint: 'Comment ENTRAR or 1 to board the bathyscaphe',
    descentTitle: 'DIVING DEEPER',
    decisionTitle: 'DECISION WINDOW',
    decisionHint: 'Comment SAIR or 2 to eject with 100% of your gold',
    podiumTitle: 'EXPEDITION COMPLETE',
    hullLabel: 'HULL',
    goldLabel: 'GOLD',
    likesRepairLabel: 'LIKES REPAIR',
    commandLegend: 'ENTRAR (1) · SAIR (2) · ESQ / DIR · LIKES REPAIR · GIFTS',
    top3Title: 'SESSION TOP 3',
    bravestLabel: 'Bravest Escape (+20%)',
    sunkMostLabel: 'Sank with Most Gold',
    nextRestartLabel: 'Next dive in',
    routeLeftLabel: 'ESQ · Safe Tunnel (+30% Gold)',
    routeRightLabel: 'DIR · Treasure Rift (+100% Gold)',
    abyssalTensionLabel: 'ABYSSAL TENSION',
    shieldLabel: 'SHIELD ACTIVE',
    sonarTitle: 'NEXT DEPTH SONAR',
    pausedTitle: 'Expedition Paused',
    resumeBtn: 'Resume',
    restartBtn: 'New Expedition',
  },
};
