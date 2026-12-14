import type { CameraPosition } from './cameraHelpers';

export type GameCameraId =
  | 'battle-tiktok'
  | 'community-tower'
  | 'tower'
  | 'cockroach-wedding'
  | 'abyssal-vault'
  | 'ranking-arena'
  | 'ranking';

export type GameCameraLayoutMode = 'battle-arena-embedded' | 'split-top' | 'pip-top-right';

export interface BattleEmbeddedCameraRect {
  /** Vertical offset from top of 9:16 stage (Band 1 controls = 5%) */
  topPct: number;
  /** Vertical height of Band 2 (Camera & Emblems = 20%, totaling 25% with Band 1) */
  heightPct: number;
  /** Left emblems column width (25%) */
  leftColPct: number;
  /** Center camera column width (50%) */
  widthPct: number;
  /** Right emblems column width (25%) */
  rightColPct: number;
}

export interface GameCameraPreset {
  gameId: GameCameraId;
  label: string;
  shortSpec: string;
  mode: GameCameraLayoutMode;
  position: CameraPosition;
  splitHeightPct: number;
  pipWidthPct: number;
  pipHeightPct: number | null;
  battleEmbeddedRect?: BattleEmbeddedCameraRect;
  defaultMirrored: boolean;
}

export interface BattleArenaLayoutSpec {
  readonly bands: {
    readonly topControls: number;
    readonly cameraAndEmblems: number;
    readonly scoreboardAndTimer: number;
    readonly arenaCoins: number;
    readonly arenaLikes: number;
    readonly topDaily: number;
    readonly top5Rankings: number;
    readonly liveInteractions: number;
    readonly footer: number;
  };
  readonly band2Cols: readonly [number, number, number];
  readonly band2SideRows: readonly [number, number];
  readonly band3Cols: readonly [number, number, number, number];
  readonly arenaCoinsSubRows: { readonly titlePct: number; readonly cardPct: number };
  readonly arenaLikesSubRows: { readonly titlePct: number; readonly cardPct: number };
  readonly arenaDuelCols: readonly [number, number, number];
  readonly topDailySubRows: { readonly titlePct: number; readonly emblemsPct: number };
  readonly topDailyCols: readonly [number, number, number, number];
  readonly top5Cols: readonly [number, number];
  readonly top5Rows: readonly [number, number, number, number, number];
  readonly interactionsColCount: 3;
}

export const BATTLE_ARENA_LAYOUT_SPEC: BattleArenaLayoutSpec = {
  bands: {
    topControls: 5,
    cameraAndEmblems: 20,
    scoreboardAndTimer: 5,
    arenaCoins: 13,
    arenaLikes: 10,
    topDaily: 12,
    top5Rankings: 25,
    liveInteractions: 5,
    footer: 5,
  },
  band2Cols: [25, 50, 25],
  band2SideRows: [50, 50],
  band3Cols: [25, 25, 25, 25],
  arenaCoinsSubRows: { titlePct: 3, cardPct: 10 },
  arenaLikesSubRows: { titlePct: 2, cardPct: 8 },
  arenaDuelCols: [37.5, 25, 37.5],
  topDailySubRows: { titlePct: 2, emblemsPct: 10 },
  topDailyCols: [25, 25, 25, 25],
  top5Cols: [50, 50],
  top5Rows: [20, 20, 20, 20, 20],
  interactionsColCount: 3,
} as const;

export const GAME_CAMERA_PRESETS: Readonly<Record<GameCameraId, GameCameraPreset>> = {
  'battle-tiktok': {
    gameId: 'battle-tiktok',
    label: 'Battle Arena (50% × 20% Topo Central)',
    shortSpec: '50% larg × 20% alt · Centro superior',
    mode: 'battle-arena-embedded',
    position: 'top',
    splitHeightPct: 20,
    pipWidthPct: 50,
    pipHeightPct: 20,
    battleEmbeddedRect: {
      topPct: 5,
      heightPct: 20,
      leftColPct: 25,
      widthPct: 50,
      rightColPct: 25,
    },
    defaultMirrored: true,
  },
  'community-tower': {
    gameId: 'community-tower',
    label: 'Torre da Comunidade (Topo 28%)',
    shortSpec: 'Topo dividido · 28% da tela',
    mode: 'split-top',
    position: 'top',
    splitHeightPct: 28,
    pipWidthPct: 30,
    pipHeightPct: null,
    defaultMirrored: true,
  },
  tower: {
    gameId: 'tower',
    label: 'Torre Espiral (Topo 32%)',
    shortSpec: 'Topo dividido · 32% da tela',
    mode: 'split-top',
    position: 'top',
    splitHeightPct: 32,
    pipWidthPct: 30,
    pipHeightPct: null,
    defaultMirrored: true,
  },
  'cockroach-wedding': {
    gameId: 'cockroach-wedding',
    label: 'Festa das Baratas (Topo 24%)',
    shortSpec: 'Topo dividido · 24% da tela',
    mode: 'split-top',
    position: 'top',
    splitHeightPct: 24,
    pipWidthPct: 32,
    pipHeightPct: 20,
    defaultMirrored: true,
  },
  'abyssal-vault': {
    gameId: 'abyssal-vault',
    label: 'Abismo do Ouro (Topo 24%)',
    shortSpec: 'Topo dividido · 24% da tela',
    mode: 'split-top',
    position: 'top',
    splitHeightPct: 24,
    pipWidthPct: 32,
    pipHeightPct: 20,
    defaultMirrored: true,
  },
  'ranking-arena': {
    gameId: 'ranking-arena',
    label: 'Arena dos Rankings (Topo 28%)',
    shortSpec: 'Topo dividido · 28% da tela',
    mode: 'split-top',
    position: 'top',
    splitHeightPct: 28,
    pipWidthPct: 30,
    pipHeightPct: null,
    defaultMirrored: true,
  },
  ranking: {
    gameId: 'ranking',
    label: 'Quiz Heróis × Vilão (Topo 32%)',
    shortSpec: 'Topo dividido · 32% da tela',
    mode: 'split-top',
    position: 'top',
    splitHeightPct: 32,
    pipWidthPct: 30,
    pipHeightPct: null,
    defaultMirrored: true,
  },
};

export function getGameCameraPreset(gameId: GameCameraId): GameCameraPreset {
  return GAME_CAMERA_PRESETS[gameId];
}

export interface ResolvedGameCameraLayout {
  preset: GameCameraPreset;
  active: boolean;
  mode: GameCameraLayoutMode;
  isSplitTop: boolean;
  isPip: boolean;
  isBattleEmbedded: boolean;
  splitHeightPct: number;
  gameHeightPct: number;
  pipWidthPct: number;
  pipHeightPct: number | null;
  battleEmbeddedRect: BattleEmbeddedCameraRect | null;
}

export function resolveGameCameraLayout(
  gameId: GameCameraId,
  cameraEnabled: boolean,
): ResolvedGameCameraLayout {
  const preset = getGameCameraPreset(gameId);
  const active = Boolean(cameraEnabled);
  const isSplitTop = active && preset.mode === 'split-top';
  const isPip = active && preset.mode === 'pip-top-right';
  const isBattleEmbedded = active && preset.mode === 'battle-arena-embedded';

  return {
    preset,
    active,
    mode: preset.mode,
    isSplitTop,
    isPip,
    isBattleEmbedded,
    splitHeightPct: preset.splitHeightPct,
    gameHeightPct: isSplitTop ? Math.max(40, 100 - preset.splitHeightPct) : 100,
    pipWidthPct: preset.pipWidthPct,
    pipHeightPct: preset.pipHeightPct,
    battleEmbeddedRect: preset.battleEmbeddedRect ?? null,
  };
}

export function getBattleArenaGridTemplateRows(): string {
  const b = BATTLE_ARENA_LAYOUT_SPEC.bands;
  return `${b.topControls}% ${b.cameraAndEmblems}% ${b.scoreboardAndTimer}% ${b.arenaCoins}% ${b.arenaLikes}% ${b.topDaily}% ${b.top5Rankings}% ${b.liveInteractions}% ${b.footer}%`;
}

export function getBattleArenaBand2GridColumns(): string {
  const [left, center, right] = BATTLE_ARENA_LAYOUT_SPEC.band2Cols;
  return `${left}% ${center}% ${right}%`;
}

export function getBattleArenaDuelGridColumns(): string {
  const [left, center, right] = BATTLE_ARENA_LAYOUT_SPEC.arenaDuelCols;
  return `${left}% ${center}% ${right}%`;
}

export function getBattleArenaSubRowFractions(kind: 'coins' | 'likes' | 'daily'): string {
  if (kind === 'coins') {
    const { titlePct, cardPct } = BATTLE_ARENA_LAYOUT_SPEC.arenaCoinsSubRows;
    return `${titlePct}fr ${cardPct}fr`;
  }
  if (kind === 'likes') {
    const { titlePct, cardPct } = BATTLE_ARENA_LAYOUT_SPEC.arenaLikesSubRows;
    return `${titlePct}fr ${cardPct}fr`;
  }
  const { titlePct, emblemsPct } = BATTLE_ARENA_LAYOUT_SPEC.topDailySubRows;
  return `${titlePct}fr ${emblemsPct}fr`;
}

export function validateBattleArenaLayoutSpec(spec: BattleArenaLayoutSpec): {
  valid: boolean;
  totalHeightPct: number;
  errors: string[];
} {
  const errors: string[] = [];
  const bandValues = Object.values(spec.bands);
  const totalHeightPct = bandValues.reduce((acc, v) => acc + v, 0);

  if (bandValues.length !== 9) {
    errors.push(`Expected 9 vertical bands, got ${bandValues.length}`);
  }
  if (totalHeightPct !== 100) {
    errors.push(`Bands must sum to 100%, got ${totalHeightPct}%`);
  }
  if (spec.bands.topControls + spec.bands.cameraAndEmblems !== 25) {
    errors.push('Top controls + camera/emblems must total 25%');
  }
  if (spec.band2Cols.reduce((a, b) => a + b, 0) !== 100) {
    errors.push('Band 2 columns must sum to 100%');
  }
  if (spec.band2SideRows.reduce((a, b) => a + b, 0) !== 100) {
    errors.push('Band 2 side rows must sum to 100%');
  }
  if (spec.band3Cols.reduce((a, b) => a + b, 0) !== 100) {
    errors.push('Band 3 columns must sum to 100%');
  }
  if (spec.arenaCoinsSubRows.titlePct + spec.arenaCoinsSubRows.cardPct !== spec.bands.arenaCoins) {
    errors.push('Arena Moedas sub-rows must equal Arena Moedas band height (13%)');
  }
  if (spec.arenaLikesSubRows.titlePct + spec.arenaLikesSubRows.cardPct !== spec.bands.arenaLikes) {
    errors.push('Arena Curtidas sub-rows must equal Arena Curtidas band height (10%)');
  }
  if (spec.arenaDuelCols.reduce((a, b) => a + b, 0) !== 100) {
    errors.push('Arena duel columns must sum to 100%');
  }
  if (spec.topDailySubRows.titlePct + spec.topDailySubRows.emblemsPct !== spec.bands.topDaily) {
    errors.push('Top Diário sub-rows must equal Top Diário band height (12%)');
  }
  if (spec.topDailyCols.reduce((a, b) => a + b, 0) !== 100) {
    errors.push('Top Diário columns must sum to 100%');
  }
  if (spec.top5Cols.reduce((a, b) => a + b, 0) !== 100) {
    errors.push('Top 5 columns must sum to 100%');
  }
  if (spec.top5Rows.reduce((a, b) => a + b, 0) !== 100) {
    errors.push('Top 5 internal rows must sum to 100%');
  }

  return {
    valid: errors.length === 0,
    totalHeightPct,
    errors,
  };
}
