/**
 * Pure engine & event bus for the interactive Gift Fireworks Spectacle (🎆).
 * - Each gift sent becomes an independent rising projectile (the gift itself, no separate rocket).
 * - Leaves a luminous trail + sparkling particles during ascent.
 * - Explodes at its target sky height into realistic firework particles and reveals the sender's profile photo at the exact center.
 */

export type FireworkColorTheme = 'gold' | 'crimson' | 'cyan' | 'violet' | 'emerald';

export interface FireworkSparkVector {
  id: number;
  dxPx: number;
  dyPx: number;
  sizePx: number;
  color: string;
  glowColor: string;
  delayMs: number;
  durationMs: number;
  ring: 'inner' | 'outer' | 'crackle';
}

export interface FireworkTrailParticle {
  id: number;
  offsetX: number;
  offsetY: number;
  delayMs: number;
  sizePx: number;
  color: string;
}

export interface GiftFireworkPayload {
  userKey?: string;
  nickname: string;
  avatarUrl?: string | null;
  giftName: string;
  giftImageUrl?: string | null;
  coins: number;
  comboCount?: number;
}

export interface GiftFireworkInstance {
  id: string;
  userKey?: string;
  nickname: string;
  avatarUrl: string | null;
  giftName: string;
  giftImageUrl: string | null;
  coins: number;
  comboCount: number;
  startXPct: number;
  targetXPct: number;
  targetYPct: number;
  ascentDurationMs: number;
  explosionDurationMs: number;
  totalDurationMs: number;
  theme: FireworkColorTheme;
  primaryColor: string;
  secondaryColor: string;
  coreGlowColor: string;
  sparks: FireworkSparkVector[];
  trailParticles: FireworkTrailParticle[];
  createdAt: number;
}

export const FIREWORK_ASCENT_MS = 680;
export const FIREWORK_EXPLOSION_MS = 2150;
export const FIREWORK_TOTAL_MS = FIREWORK_ASCENT_MS + FIREWORK_EXPLOSION_MS;
export const MAX_CONCURRENT_FIREWORKS = 14;

const THEME_PALETTES: Record<
  FireworkColorTheme,
  {
    primary: string;
    secondary: string;
    accent: string;
    coreGlow: string;
  }
> = {
  gold: {
    primary: '#FDE047',
    secondary: '#FB923C',
    accent: '#FFFBEB',
    coreGlow: 'rgba(250, 204, 21, 0.92)',
  },
  crimson: {
    primary: '#FF2A54',
    secondary: '#FDA4AF',
    accent: '#FFE4E6',
    coreGlow: 'rgba(255, 42, 84, 0.92)',
  },
  cyan: {
    primary: '#00E5FF',
    secondary: '#38BDF8',
    accent: '#E0F2FE',
    coreGlow: 'rgba(0, 229, 255, 0.92)',
  },
  violet: {
    primary: '#C084FC',
    secondary: '#F472B6',
    accent: '#FAF5FF',
    coreGlow: 'rgba(192, 132, 252, 0.92)',
  },
  emerald: {
    primary: '#22FF88',
    secondary: '#FACC15',
    accent: '#ECFDF5',
    coreGlow: 'rgba(34, 255, 136, 0.92)',
  },
};

const THEME_ROTATION: readonly FireworkColorTheme[] = [
  'gold',
  'crimson',
  'cyan',
  'violet',
  'emerald',
];

// Horizontal lanes (in % of stage width) to distribute concurrent gifts across the sky without colliding
const HORIZONTAL_LANES_PCT = [24, 74, 48, 33, 65, 20, 79, 41, 58, 28, 70, 52] as const;
// Sky apex heights (in % from top of stage) where each gift explodes
const APEX_HEIGHTS_PCT = [24, 30, 20, 34, 26, 22, 32, 28] as const;

let sequenceCounter = 0;

export function selectFireworkTheme(coins: number, seqIndex: number): FireworkColorTheme {
  if (coins >= 500) return 'gold';
  if (coins >= 100) return seqIndex % 2 === 0 ? 'crimson' : 'gold';
  return THEME_ROTATION[Math.abs(seqIndex) % THEME_ROTATION.length];
}

export function buildFireworkSparks(
  theme: FireworkColorTheme,
  coins: number,
  seed: number,
): FireworkSparkVector[] {
  const palette = THEME_PALETTES[theme];
  const isMega = coins >= 100;
  const outerCount = isMega ? 16 : 14;
  const innerCount = isMega ? 10 : 8;
  const outerRadius = isMega ? 108 : 92;
  const innerRadius = isMega ? 58 : 48;
  const sparks: FireworkSparkVector[] = [];

  // Outer bursting crown ring with realistic gravity droop (+14px on Y)
  for (let i = 0; i < outerCount; i++) {
    const angle = (Math.PI * 2 * i) / outerCount + ((seed % 7) * 0.05);
    const jitter = 0.88 + ((i * 13 + seed) % 25) / 100;
    const dist = outerRadius * jitter;
    const dxPx = Math.round(Math.cos(angle) * dist);
    const dyPx = Math.round(Math.sin(angle) * dist + 14);
    const colorPick =
      i % 3 === 0 ? palette.accent : i % 2 === 0 ? palette.primary : palette.secondary;

    sparks.push({
      id: i + 1,
      dxPx,
      dyPx,
      sizePx: i % 2 === 0 ? 6 : 5,
      color: colorPick,
      glowColor: palette.coreGlow,
      delayMs: (i % 4) * 18,
      durationMs: 1250 + (i % 3) * 140,
      ring: 'outer',
    });
  }

  // Inner high-velocity star ring
  for (let j = 0; j < innerCount; j++) {
    const angle = (Math.PI * 2 * j) / innerCount + Math.PI / innerCount;
    const dist = innerRadius * (0.9 + ((j * 7 + seed) % 20) / 100);
    const dxPx = Math.round(Math.cos(angle) * dist);
    const dyPx = Math.round(Math.sin(angle) * dist + 6);

    sparks.push({
      id: outerCount + j + 1,
      dxPx,
      dyPx,
      sizePx: 4,
      color: j % 2 === 0 ? palette.accent : palette.primary,
      glowColor: palette.coreGlow,
      delayMs: 12 + (j % 3) * 15,
      durationMs: 980 + (j % 2) * 120,
      ring: 'inner',
    });
  }

  return sparks;
}

export function buildFireworkTrailParticles(theme: FireworkColorTheme): FireworkTrailParticle[] {
  const palette = THEME_PALETTES[theme];
  return Array.from({ length: 7 }, (_, idx) => ({
    id: idx + 1,
    offsetX: (idx % 2 === 0 ? -1 : 1) * (2 + (idx % 3) * 2),
    offsetY: 14 + idx * 11,
    delayMs: idx * 35,
    sizePx: Math.max(3, 6 - Math.floor(idx / 2)),
    color: idx % 2 === 0 ? palette.primary : palette.accent,
  }));
}

export function createGiftFireworkInstance(
  payload: GiftFireworkPayload,
  nowMs: number = Date.now(),
): GiftFireworkInstance {
  const seq = sequenceCounter++;
  const safeCoins = Math.max(1, Math.round(Number(payload.coins) || 1));
  const safeCombo = Math.max(1, Math.round(Number(payload.comboCount) || 1));
  const theme = selectFireworkTheme(safeCoins, seq);
  const palette = THEME_PALETTES[theme];

  const lanePct = HORIZONTAL_LANES_PCT[seq % HORIZONTAL_LANES_PCT.length];
  const driftPct = ((seq % 3) - 1) * 2;
  const targetXPct = Math.max(16, Math.min(84, lanePct + driftPct));
  const startXPct = Math.max(18, Math.min(82, lanePct));
  const targetYPct = APEX_HEIGHTS_PCT[seq % APEX_HEIGHTS_PCT.length];

  return {
    id: `fw-${nowMs}-${seq}`,
    userKey: payload.userKey?.trim() || undefined,
    nickname: payload.nickname?.trim() || 'Espectador',
    avatarUrl: payload.avatarUrl?.trim() || null,
    giftName: payload.giftName?.trim() || 'Presente',
    giftImageUrl: payload.giftImageUrl?.trim() || null,
    coins: safeCoins,
    comboCount: safeCombo,
    startXPct,
    targetXPct,
    targetYPct,
    ascentDurationMs: FIREWORK_ASCENT_MS,
    explosionDurationMs: FIREWORK_EXPLOSION_MS,
    totalDurationMs: FIREWORK_TOTAL_MS,
    theme,
    primaryColor: palette.primary,
    secondaryColor: palette.secondary,
    coreGlowColor: palette.coreGlow,
    sparks: buildFireworkSparks(theme, safeCoins, seq),
    trailParticles: buildFireworkTrailParticles(theme),
    createdAt: nowMs,
  };
}

export const GIFT_FIREWORK_DOM_EVENT = 'levelup:gift-firework';
export const GIFT_FIREWORK_MAX_EVENT_AGE_MS = 12_000;
export const GIFT_FIREWORK_MOUNT_GRACE_MS = 1_500;

/**
 * Guards against replaying buffered/historical gift events when the user opens a game
 * or reconnects to an ongoing live session. Only genuinely new real-time gifts arriving
 * after the view mounted (and within the freshness window) should launch fireworks.
 */
export function shouldTriggerGiftFireworkForLiveEvent(
  eventTimestampMs: number | undefined | null,
  viewMountedAtMs: number,
  nowMs: number = Date.now(),
): boolean {
  if (typeof eventTimestampMs !== 'number' || !Number.isFinite(eventTimestampMs) || eventTimestampMs <= 0) {
    return true;
  }
  if (eventTimestampMs < viewMountedAtMs - GIFT_FIREWORK_MOUNT_GRACE_MS) {
    return false;
  }
  if (nowMs - eventTimestampMs > GIFT_FIREWORK_MAX_EVENT_AGE_MS) {
    return false;
  }
  return true;
}

export function emitPlatformGiftFirework(payload: GiftFireworkPayload): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(
      new CustomEvent<GiftFireworkPayload>(GIFT_FIREWORK_DOM_EVENT, {
        detail: payload,
      }),
    );
  } catch {
    // ignore environments without CustomEvent
  }
}
