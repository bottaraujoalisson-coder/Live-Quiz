// ============================================================================
// FESTA DAS BARATAS — PARÂMETROS CONFIGURÁVEIS CENTRAIS
// Ajuste estes valores para calibrar desempenho, formação da roda,
// limites de HUD, tempos de câmera, tiers de presente e energia da festa.
// ============================================================================

export const PARTY_CONFIG = {
  /** Capacidade máxima absoluta suportada pelo motor instanciado (GPU). */
  MAX_GUESTS_HARD_CAP: 500,
  /** Capacidade padrão inicial (pode ser ajustada no Painel de Controle). */
  DEFAULT_MAX_GUESTS: 300,
  /** Número inicial de baratas ao abrir no modo demonstração. */
  INITIAL_DEMO_CROWD: 36,

  /** Formação da Roda (anéis concêntricos: r_k = RING_R0 + k * RING_SPACING). */
  RING_R0: 3.25,
  RING_SPACING: 0.92,
  /** Largura ocupada por cada barata no perímetro do anel (capacidade = floor(2πr / width)). */
  COCKROACH_WIDTH_M: 0.86,
  /** Duração da caminhada de entrada da borda até a vaga (ms). */
  ARRIVAL_WALK_MS: 2400,

  /** Avisos ao vivo no topo (cards). */
  NOTIFICATION_MAX_VISIBLE: 3,
  NOTIFICATION_DURATION_MS: 3500,
  NOTIFICATION_QUEUE_LIMIT: 60,

  /** Balões de fala sobre as baratas. */
  SPEECH_MAX_SIMULTANEOUS: 8,
  SPEECH_MAX_CHARS: 80,
  SPEECH_MIN_DURATION_MS: 2200,
  SPEECH_MAX_DURATION_MS: 4200,
  SPEECH_QUEUE_LIMIT: 40,
  /** Janela de bloqueio para comentários idênticos do mesmo usuário (ms). */
  SPEECH_SPAM_COOLDOWN_MS: 4500,

  /** Crachás (nametags) completos vs. marcadores simples para distantes. */
  FULL_NAMETAG_MAX: 60,

  /** Música e ritmo. */
  DEFAULT_BPM: 128,
  /** Intervalo entre "olas" (ondas) automáticas percorrendo a roda (ms). */
  WAVE_INTERVAL_MS: 18000,
  WAVE_DURATION_MS: 4200,

  /** Tiers de presentes (em moedas/diamantes). */
  GIFT_TIER_MEDIUM_COINS: 20,
  GIFT_TIER_LARGE_COINS: 100,
  /** Duração do destaque de presente grande (beijo + buquê + corte do bolo + pétalas). */
  LARGE_GIFT_CELEBRATION_MS: 5200,

  /** Barra de "Energia da Festa" -> "Hora do Casório". */
  PARTY_ENERGY_MAX: 100,
  ENERGY_PER_LIKE: 0.45,
  ENERGY_PER_COMMENT: 1.5,
  ENERGY_PER_COIN: 1.8,
  HORA_CASORIO_DURATION_MS: 10000,

  /** Marcos de lotação da roda que disparam aplausos. */
  CROWD_MILESTONES: [50, 100, 200, 300, 500] as readonly number[],

  /** Qualidade adaptativa e limites de GPU. */
  QUALITY: {
    MAX_PIXEL_RATIO: 2,
    MEDIUM_PIXEL_RATIO: 1.35,
    LOW_PIXEL_RATIO: 1.0,
    FPS_DOWNGRADE_THRESHOLD: 40,
    FPS_UPGRADE_THRESHOLD: 54,
    MAX_DYNAMIC_LIGHTS: 4,
    SHADOW_MAP_SIZE: 512,
    LOD_SIMPLIFIED_DIST: 13.2,
    ENABLE_SELECTIVE_BLOOM: true,
    BLOOM_THRESHOLD: 0.92,
    BLOOM_STRENGTH: 0.34,
    BLOOM_RADIUS: 0.32,
  },

  /** Tempos do ciclo de câmera de cinema (segundos). */
  CAMERA: {
    TRANSITION_SEC: 1.75,
    SHOT_DURATIONS_SEC: {
      orbit: 12.5,
      band: 6.2,
      crowd: 12.0,
      couple: 8.0,
      focus: 4.2,
    },
    GIFT_FOCUS_SEC: 4.5,
    HORA_CASORIO_SEC: 10.0,
  },
} as const;

export type QualityTier = 'high' | 'medium' | 'low';

export interface RingSpec {
  readonly index: number;
  readonly radius: number;
  readonly capacity: number;
  readonly phaseOffset: number;
}

/**
 * Gera dinamicamente anéis concêntricos de dentro para fora:
 *   r_k = R0 + k * spacing
 *   capacity = floor(2π * r_k / cockroachWidth)
 * Garante cobertura total até pelo menos `minTotalSlots` (padrão 540 para suportar 500 baratas com folga).
 */
export function buildConcentricRings(
  minTotalSlots = PARTY_CONFIG.MAX_GUESTS_HARD_CAP + 40,
  r0 = PARTY_CONFIG.RING_R0,
  spacing = PARTY_CONFIG.RING_SPACING,
  cockroachWidth = PARTY_CONFIG.COCKROACH_WIDTH_M
): RingSpec[] {
  const rings: RingSpec[] = [];
  let total = 0;
  let k = 0;
  while (total < minTotalSlots && k < 28) {
    const radius = Number((r0 + k * spacing).toFixed(3));
    const capacity = Math.max(12, Math.floor((2 * Math.PI * radius) / cockroachWidth));
    rings.push({
      index: k,
      radius,
      capacity,
      // Alterna meio passo entre anéis para efeito de arquibancada (ninguém fica perfeitamente atrás do outro)
      phaseOffset: k % 2 === 0 ? 0 : Math.PI / capacity,
    });
    total += capacity;
    k += 1;
  }
  return rings;
}
