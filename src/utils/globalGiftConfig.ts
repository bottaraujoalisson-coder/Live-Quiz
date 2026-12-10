import { OFFICIAL_TIKTOK_GIFTS_FALLBACK, type NormalizedTikTokGift } from './giftCatalogHelpers.ts';

export type GlobalGiftTeam = 'builders' | 'destroyers';

export type GlobalGiftEffectType =
  | 'bricks_delivery'
  | 'turbo_bricks'
  | 'shield_bricks'
  | 'bomb'
  | 'cluster_bomb'
  | 'lightning'
  | 'mega_tnt'
  | 'meteor'
  | 'shockwave';

export type GlobalGiftEntryAnimation = 'swoop' | 'dive' | 'spiral' | 'portal' | 'rapid';

export interface FixedGiftCategorySpec {
  categoryIndex: number; // 1..5
  label: string;         // 'Presente 1' .. 'Presente 5'
  coins: number;         // 1, 10, 30, 100, 200
  points: number;        // 12, 130, 420, 1450, 3000
}

/**
 * Authoritative fixed TikTok gift categories and scores (never calculated by a variable multiplier).
 * Plus 1 normal interaction per side (Curtidas / Compartilhamentos) = 6 options per side.
 */
export const FIXED_GIFT_CATEGORIES: readonly FixedGiftCategorySpec[] = [
  { categoryIndex: 1, label: 'Presente 1', coins: 1, points: 12 },
  { categoryIndex: 2, label: 'Presente 2', coins: 10, points: 130 },
  { categoryIndex: 3, label: 'Presente 3', coins: 30, points: 420 },
  { categoryIndex: 4, label: 'Presente 4', coins: 100, points: 1450 },
  { categoryIndex: 5, label: 'Presente 5', coins: 200, points: 3000 },
] as const;

export const REMOVED_GIFT_COIN_TIERS: readonly number[] = [5, 20] as const;
export const REMOVED_GIFT_POINT_VALUES: readonly number[] = [63, 270] as const;

export const TOTAL_INTERACTION_OPTIONS_PER_SIDE = 6; // 1 social (Curtidas/Compartilhamentos) + 5 categorias de presentes

export interface GlobalGiftConfigItem {
  id: string;
  categoryIndex?: number;
  categoryLabel?: string;
  name: string;
  imageUrl: string | null;
  giftId: number | null;
  giftNameMatcher: string;
  minDiamonds: number;
  requiredQuantity: number;
  team: GlobalGiftTeam;
  bricksBuilt: number;
  bricksDestroyed: number;
  effectType: GlobalGiftEffectType;
  droneSpeed: number;
  entryAnimation: GlobalGiftEntryAnimation;
  executionDurationSec: number;
  actionIntensity: number;
  active: boolean;
}

export const GLOBAL_GIFT_EFFECT_LABELS: Record<GlobalGiftEffectType, string> = {
  bricks_delivery: 'Entrega de Tijolos',
  turbo_bricks: 'Entrega Rápida',
  shield_bricks: 'Tijolos Reforçados',
  bomb: 'Bomba Localizada',
  cluster_bomb: 'Bomba Múltipla',
  lightning: 'Raio Destruidor',
  mega_tnt: 'Mega TNT',
  meteor: 'Asteroide',
  shockwave: 'Onda de Choque',
};

export const GLOBAL_GIFT_ANIMATION_LABELS: Record<GlobalGiftEntryAnimation, string> = {
  swoop: 'Voo Rasante',
  dive: 'Mergulho Direto',
  spiral: 'Espiral Aérea',
  portal: 'Aparição Rápida',
  rapid: 'Arrancada Rápida',
};

const VALID_EFFECT_TYPES = new Set<GlobalGiftEffectType>([
  'bricks_delivery',
  'turbo_bricks',
  'shield_bricks',
  'bomb',
  'cluster_bomb',
  'lightning',
  'mega_tnt',
  'meteor',
  'shockwave',
]);

const VALID_ANIMATIONS = new Set<GlobalGiftEntryAnimation>([
  'swoop',
  'dive',
  'spiral',
  'portal',
  'rapid',
]);

const LEGACY_PLACEHOLDER_NAMES = new Set([
  'drone pequeno',
  'drone cargueiro',
  'helicóptero pequeno',
  'helicoptero pequeno',
  'helicóptero tático',
  'helicoptero tatico',
  'helicóptero cargueiro',
  'helicoptero cargueiro',
  'avião cargueiro',
  'aviao cargueiro',
  'dirigível gigante',
  'dirigivel gigante',
  'bombinha',
  'dinamite',
  'tnt',
  'barril',
  'barril explosivo',
  'mega barril',
  'bomba nuclear',
  'asteroide',
]);

const RULE_SLOT_TO_CATEGORY_INDEX: Record<number, number> = {
  1: 0, // 1 moeda -> 12 pontos
  3: 1, // 10 moedas -> 130 pontos
  5: 2, // 30 moedas -> 420 pontos
  6: 3, // 100 moedas -> 1.450 pontos
  7: 4, // 200 moedas -> 3.000 pontos
};

export function getFixedCategorySpecForRuleId(id: string): FixedGiftCategorySpec | null {
  const match = /^global-(?:builder|destroyer)-([1-7])$/.exec((id || '').trim());
  if (!match) return null;
  const mappedIdx = RULE_SLOT_TO_CATEGORY_INDEX[Number(match[1])];
  if (mappedIdx === undefined) return null;
  return FIXED_GIFT_CATEGORIES[mappedIdx] ?? null;
}

export function getFixedPointsForCoins(coins: number): number | null {
  const safeCoins = Math.round(Number(coins));
  const spec = FIXED_GIFT_CATEGORIES.find((c) => c.coins === safeCoins);
  return spec ? spec.points : null;
}

export function isGiftAllowedForCategoryCoins(
  gift: { diamond_count: number } | null | undefined,
  categoryCoins: number,
): boolean {
  if (!gift || typeof gift.diamond_count !== 'number' || !Number.isFinite(gift.diamond_count)) {
    return false;
  }
  return Math.round(gift.diamond_count) === Math.round(categoryCoins);
}

function findOfficialGift(id: number, fallbackName: string, expectedCoins: number): {
  id: number;
  name: string;
  diamond_count: number;
  imageUrl: string | null;
} {
  const byId = OFFICIAL_TIKTOK_GIFTS_FALLBACK.find((g) => g.id === id);
  if (byId) return byId;
  const byName = OFFICIAL_TIKTOK_GIFTS_FALLBACK.find(
    (g) => g.name.toLowerCase() === fallbackName.toLowerCase() && g.diamond_count === expectedCoins,
  );
  if (byName) return byName;
  return { id, name: fallbackName, diamond_count: expectedCoins, imageUrl: null };
}

/**
 * 10 fixed official TikTok global gift categories (5 Construtores + 5 Destruidores)
 * paired with authentic TikTok gift IDs, locked coin tiers, and fixed scores:
 * Presente 1: 1 moeda    -> 12 pontos    (12,00 pts/moeda)
 * Presente 2: 10 moedas  -> 130 pontos   (13,00 pts/moeda)
 * Presente 3: 30 moedas  -> 420 pontos   (14,00 pts/moeda)
 * Presente 4: 100 moedas -> 1.450 pontos (14,50 pts/moeda)
 * Presente 5: 200 moedas -> 3.000 pontos (15,00 pts/moeda)
 */
export function createDefaultGlobalGiftConfigs(): GlobalGiftConfigItem[] {
  const rose = findOfficialGift(5655, 'Rose', 1);
  const tinyDiny = findOfficialGift(6560, 'Tiny Diny', 10);
  const doughnut = findOfficialGift(5879, 'Doughnut', 30);
  const confetti = findOfficialGift(5662, 'Confetti', 100);
  const goldMedal = findOfficialGift(6042, 'Gold Medal', 200);

  const iceCream = findOfficialGift(5827, 'Ice Cream Cone', 1);
  const lollipop = findOfficialGift(5657, 'Lollipop', 10);
  const capybara = findOfficialGift(14488, 'Capybara', 30);
  const handHearts = findOfficialGift(5762, 'Hand Hearts', 100);
  const bowknot = findOfficialGift(6425, 'Bowknot', 200);

  return [
    // CONSTRUTORES (Presentes 1..5: 12, 130, 420, 1.450, 3.000 pontos)
    {
      id: 'global-builder-1',
      categoryIndex: 1,
      categoryLabel: 'Presente 1',
      name: rose.name,
      imageUrl: rose.imageUrl,
      giftId: rose.id,
      giftNameMatcher: 'rose,rosa,drone pequeno',
      minDiamonds: 1,
      requiredQuantity: 1,
      team: 'builders',
      bricksBuilt: 12,
      bricksDestroyed: 0,
      effectType: 'bricks_delivery',
      droneSpeed: 1.45,
      entryAnimation: 'swoop',
      executionDurationSec: 1.4,
      actionIntensity: 2,
      active: true,
    },
    {
      id: 'global-builder-3',
      categoryIndex: 2,
      categoryLabel: 'Presente 2',
      name: tinyDiny.name,
      imageUrl: tinyDiny.imageUrl,
      giftId: tinyDiny.id,
      giftNameMatcher: 'tiny diny,dino,dinossauro,helicóptero pequeno',
      minDiamonds: 10,
      requiredQuantity: 1,
      team: 'builders',
      bricksBuilt: 130,
      bricksDestroyed: 0,
      effectType: 'bricks_delivery',
      droneSpeed: 1.25,
      entryAnimation: 'rapid',
      executionDurationSec: 1.9,
      actionIntensity: 5,
      active: true,
    },
    {
      id: 'global-builder-5',
      categoryIndex: 3,
      categoryLabel: 'Presente 3',
      name: doughnut.name,
      imageUrl: doughnut.imageUrl,
      giftId: doughnut.id,
      giftNameMatcher: 'doughnut,donut,rosquinha,helicóptero cargueiro',
      minDiamonds: 30,
      requiredQuantity: 1,
      team: 'builders',
      bricksBuilt: 420,
      bricksDestroyed: 0,
      effectType: 'bricks_delivery',
      droneSpeed: 1.15,
      entryAnimation: 'spiral',
      executionDurationSec: 2.3,
      actionIntensity: 7,
      active: true,
    },
    {
      id: 'global-builder-6',
      categoryIndex: 4,
      categoryLabel: 'Presente 4',
      name: confetti.name,
      imageUrl: confetti.imageUrl,
      giftId: confetti.id,
      giftNameMatcher: 'confetti,confete,avião cargueiro',
      minDiamonds: 100,
      requiredQuantity: 1,
      team: 'builders',
      bricksBuilt: 1450,
      bricksDestroyed: 0,
      effectType: 'bricks_delivery',
      droneSpeed: 1.05,
      entryAnimation: 'portal',
      executionDurationSec: 2.7,
      actionIntensity: 9,
      active: true,
    },
    {
      id: 'global-builder-7',
      categoryIndex: 5,
      categoryLabel: 'Presente 5',
      name: goldMedal.name,
      imageUrl: goldMedal.imageUrl,
      giftId: goldMedal.id,
      giftNameMatcher: 'gold medal,medalha de ouro,dirigível gigante',
      minDiamonds: 200,
      requiredQuantity: 1,
      team: 'builders',
      bricksBuilt: 3000,
      bricksDestroyed: 0,
      effectType: 'bricks_delivery',
      droneSpeed: 0.9,
      entryAnimation: 'portal',
      executionDurationSec: 3.2,
      actionIntensity: 10,
      active: true,
    },

    // DESTRUIDORES (Presentes 1..5: 12, 130, 420, 1.450, 3.000 pontos)
    {
      id: 'global-destroyer-1',
      categoryIndex: 1,
      categoryLabel: 'Presente 1',
      name: iceCream.name,
      imageUrl: iceCream.imageUrl,
      giftId: iceCream.id,
      giftNameMatcher: 'ice cream cone,ice cream,sorvete,casquinha,bombinha',
      minDiamonds: 1,
      requiredQuantity: 1,
      team: 'destroyers',
      bricksBuilt: 0,
      bricksDestroyed: 12,
      effectType: 'bomb',
      droneSpeed: 1.45,
      entryAnimation: 'dive',
      executionDurationSec: 1.0,
      actionIntensity: 2,
      active: true,
    },
    {
      id: 'global-destroyer-3',
      categoryIndex: 2,
      categoryLabel: 'Presente 2',
      name: lollipop.name,
      imageUrl: lollipop.imageUrl,
      giftId: lollipop.id,
      giftNameMatcher: 'lollipop,pirulito,tnt',
      minDiamonds: 10,
      requiredQuantity: 1,
      team: 'destroyers',
      bricksBuilt: 0,
      bricksDestroyed: 130,
      effectType: 'cluster_bomb',
      droneSpeed: 1.25,
      entryAnimation: 'rapid',
      executionDurationSec: 1.0,
      actionIntensity: 5,
      active: true,
    },
    {
      id: 'global-destroyer-5',
      categoryIndex: 3,
      categoryLabel: 'Presente 3',
      name: capybara.name,
      imageUrl: capybara.imageUrl,
      giftId: capybara.id,
      giftNameMatcher: 'capybara,capivara,barril,mega barril',
      minDiamonds: 30,
      requiredQuantity: 1,
      team: 'destroyers',
      bricksBuilt: 0,
      bricksDestroyed: 420,
      effectType: 'shockwave',
      droneSpeed: 1.15,
      entryAnimation: 'spiral',
      executionDurationSec: 1.0,
      actionIntensity: 7,
      active: true,
    },
    {
      id: 'global-destroyer-6',
      categoryIndex: 4,
      categoryLabel: 'Presente 4',
      name: handHearts.name,
      imageUrl: handHearts.imageUrl,
      giftId: handHearts.id,
      giftNameMatcher: 'hand hearts,coração nas mãos,bomba nuclear',
      minDiamonds: 100,
      requiredQuantity: 1,
      team: 'destroyers',
      bricksBuilt: 0,
      bricksDestroyed: 1450,
      effectType: 'mega_tnt',
      droneSpeed: 1.0,
      entryAnimation: 'portal',
      executionDurationSec: 1.0,
      actionIntensity: 9,
      active: true,
    },
    {
      id: 'global-destroyer-7',
      categoryIndex: 5,
      categoryLabel: 'Presente 5',
      name: bowknot.name,
      imageUrl: bowknot.imageUrl,
      giftId: bowknot.id,
      giftNameMatcher: 'bowknot,laço,asteroide',
      minDiamonds: 200,
      requiredQuantity: 1,
      team: 'destroyers',
      bricksBuilt: 0,
      bricksDestroyed: 3000,
      effectType: 'meteor',
      droneSpeed: 0.9,
      entryAnimation: 'portal',
      executionDurationSec: 1.0,
      actionIntensity: 10,
      active: true,
    },
  ];
}

function clampNum(value: unknown, min: number, max: number, fallback: number, decimals = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  const clamped = Math.max(min, Math.min(max, value));
  if (decimals <= 0) return Math.round(clamped);
  const mult = 10 ** decimals;
  return Math.round(clamped * mult) / mult;
}

/**
 * Validates and applies a gift selection to a fixed category slot.
 * Strictly blocks any gift whose diamond_count does NOT match the category's fixed coin tier,
 * and keeps the category's fixed points and coin tier immutable.
 */
export function validateAndApplyGiftSwapToGlobalConfig(
  configs: GlobalGiftConfigItem[],
  targetId: string,
  gift: NormalizedTikTokGift,
):
  | { ok: true; nextConfigs: GlobalGiftConfigItem[]; category: FixedGiftCategorySpec }
  | { ok: false; nextConfigs: GlobalGiftConfigItem[]; error: string } {
  const spec = getFixedCategorySpecForRuleId(targetId);
  const target = configs.find((c) => c.id === targetId);
  if (!spec || !target) {
    return {
      ok: false,
      nextConfigs: configs,
      error: 'Categoria de presente fixa não encontrada.',
    };
  }

  if (!isGiftAllowedForCategoryCoins(gift, spec.coins)) {
    return {
      ok: false,
      nextConfigs: configs,
      error: `Esta categoria (${spec.label}) aceita exclusivamente presentes de ${spec.coins} ${
        spec.coins === 1 ? 'moeda' : 'moedas'
      } (${spec.points.toLocaleString('pt-BR')} pontos fixos).`,
    };
  }

  const nextConfigs = configs.map((item) => {
    if (item.id !== targetId) return item;
    return {
      ...item,
      categoryIndex: spec.categoryIndex,
      categoryLabel: spec.label,
      giftId: gift.id,
      name: gift.name,
      imageUrl: gift.imageUrl || null,
      giftNameMatcher: gift.name.trim().toLowerCase(),
      minDiamonds: spec.coins,
      bricksBuilt: item.team === 'builders' ? spec.points : 0,
      bricksDestroyed: item.team === 'destroyers' ? spec.points : 0,
      active: true,
    };
  });

  return { ok: true, nextConfigs, category: spec };
}

/**
 * Sanitizes incoming/persisted global gift configurations against the fixed 7-category structure.
 * - Cannot add or remove categories (always returns the 7 Construtores + 7 Destruidores categories).
 * - Cannot alter the coin value (`minDiamonds`) of any category.
 * - Cannot alter the fixed score (`bricksBuilt` / `bricksDestroyed`) of any category.
 * - Rejects any gift assignment from a higher or lower coin tier and falls back to the category's valid gift.
 */
export function sanitizeGlobalGiftConfigs(raw: unknown): GlobalGiftConfigItem[] {
  const defaults = createDefaultGlobalGiftConfigs();
  if (!Array.isArray(raw) || raw.length === 0) {
    return defaults;
  }

  const rawById = new Map<string, Record<string, unknown>>();
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const rawId = typeof obj.id === 'string' ? obj.id.trim() : '';
    if (rawId && !rawById.has(rawId)) {
      rawById.set(rawId, obj);
    }
  }

  return defaults.map((fallbackItem) => {
    const spec = getFixedCategorySpecForRuleId(fallbackItem.id)!;
    const obj = rawById.get(fallbackItem.id);
    if (!obj) {
      return fallbackItem;
    }

    const rawEffect = obj.effectType as GlobalGiftEffectType;
    const effectType: GlobalGiftEffectType = VALID_EFFECT_TYPES.has(rawEffect)
      ? rawEffect
      : fallbackItem.effectType;

    const rawAnim = obj.entryAnimation as GlobalGiftEntryAnimation;
    const entryAnimation: GlobalGiftEntryAnimation = VALID_ANIMATIONS.has(rawAnim)
      ? rawAnim
      : fallbackItem.entryAnimation;

    const rawName = typeof obj.name === 'string' ? obj.name.trim().slice(0, 60) : '';
    const rawImage =
      typeof obj.imageUrl === 'string' &&
      (obj.imageUrl.startsWith('https://') || obj.imageUrl.startsWith('/'))
        ? obj.imageUrl.slice(0, 500)
        : null;
    const rawGiftId =
      typeof obj.giftId === 'number' && Number.isFinite(obj.giftId) && obj.giftId > 0
        ? Math.trunc(obj.giftId)
        : null;

    const isLegacyPlaceholder =
      rawGiftId === null && (!rawName || LEGACY_PLACEHOLDER_NAMES.has(rawName.toLowerCase()));

    // Verify that any selected gift strictly belongs to this category's exact coin tier (spec.coins)
    const knownById =
      rawGiftId !== null ? OFFICIAL_TIKTOK_GIFTS_FALLBACK.find((g) => g.id === rawGiftId) : null;
    const knownByName =
      !knownById && rawName
        ? OFFICIAL_TIKTOK_GIFTS_FALLBACK.find(
            (g) => g.name.toLowerCase() === rawName.toLowerCase(),
          )
        : null;
    const knownGift = knownById ?? knownByName;

    const rawDiamondsMatchesTier =
      obj.minDiamonds === undefined ||
      (typeof obj.minDiamonds === 'number' && Math.round(obj.minDiamonds) === spec.coins);

    const giftMatchesLockedTier = knownGift
      ? Math.round(knownGift.diamond_count) === spec.coins
      : rawDiamondsMatchesTier && !isLegacyPlaceholder;

    const resolvedName = giftMatchesLockedTier
      ? knownGift?.name || rawName || fallbackItem.name
      : fallbackItem.name;
    const resolvedGiftId = giftMatchesLockedTier
      ? (knownGift?.id ?? rawGiftId ?? fallbackItem.giftId)
      : fallbackItem.giftId;
    const resolvedImage = giftMatchesLockedTier
      ? rawImage || knownGift?.imageUrl || fallbackItem.imageUrl
      : fallbackItem.imageUrl;
    const resolvedMatcher =
      giftMatchesLockedTier && typeof obj.giftNameMatcher === 'string' && obj.giftNameMatcher.trim()
        ? obj.giftNameMatcher.trim().slice(0, 120)
        : resolvedName.toLowerCase();

    return {
      id: fallbackItem.id,
      categoryIndex: spec.categoryIndex,
      categoryLabel: spec.label,
      name: resolvedName,
      imageUrl: resolvedImage,
      giftId: resolvedGiftId,
      giftNameMatcher: resolvedMatcher,
      minDiamonds: spec.coins,
      requiredQuantity: clampNum(obj.requiredQuantity, 1, 999, fallbackItem.requiredQuantity, 0),
      team: fallbackItem.team,
      bricksBuilt: fallbackItem.team === 'builders' ? spec.points : 0,
      bricksDestroyed: fallbackItem.team === 'destroyers' ? spec.points : 0,
      effectType,
      droneSpeed: clampNum(obj.droneSpeed, 0.5, 3.0, fallbackItem.droneSpeed, 2),
      entryAnimation,
      executionDurationSec: clampNum(
        obj.executionDurationSec,
        0.5,
        8.0,
        fallbackItem.executionDurationSec,
        1,
      ),
      actionIntensity: clampNum(obj.actionIntensity, 1, 10, fallbackItem.actionIntensity, 0),
      active: true,
    };
  });
}

export function hydrateGlobalGiftConfigsFromCatalog(
  configs: GlobalGiftConfigItem[],
  catalog: NormalizedTikTokGift[],
): GlobalGiftConfigItem[] {
  const sanitized = sanitizeGlobalGiftConfigs(configs);
  if (!catalog || catalog.length === 0) return sanitized;

  const defaults = createDefaultGlobalGiftConfigs();

  return sanitized.map((cfg) => {
    const spec = getFixedCategorySpecForRuleId(cfg.id);
    const requiredCoins = spec?.coins ?? cfg.minDiamonds;
    const fixedPoints = spec?.points ?? getEffectiveBrickDelta(cfg);

    if (cfg.giftId !== null) {
      const byId = catalog.find((g) => g.id === cfg.giftId);
      if (byId) {
        if (isGiftAllowedForCategoryCoins(byId, requiredCoins)) {
          return {
            ...cfg,
            name: cfg.name || byId.name,
            imageUrl: byId.imageUrl || cfg.imageUrl,
            minDiamonds: requiredCoins,
            bricksBuilt: cfg.team === 'builders' ? fixedPoints : 0,
            bricksDestroyed: cfg.team === 'destroyers' ? fixedPoints : 0,
          };
        }
        // Catalog indicates this gift ID belongs to a different coin tier -> revert to default
        const fallback = defaults.find((d) => d.id === cfg.id);
        if (fallback) return fallback;
      }
    }

    const sameTierCatalog = catalog.filter((g) => isGiftAllowedForCategoryCoins(g, requiredCoins));
    const keywords = [
      cfg.name.trim().toLowerCase(),
      ...cfg.giftNameMatcher
        .split(',')
        .map((k) => k.trim().toLowerCase())
        .filter(Boolean),
    ];
    const exactMatched = sameTierCatalog.find((g) => {
      const lower = g.name.toLowerCase();
      return keywords.some((kw) => kw && lower === kw);
    });
    const matched =
      exactMatched ??
      sameTierCatalog.find((g) => {
        const lower = g.name.toLowerCase();
        return keywords.some((kw) => kw && lower.includes(kw));
      });
    if (matched) {
      return {
        ...cfg,
        giftId: matched.id,
        imageUrl: cfg.imageUrl || matched.imageUrl || null,
        minDiamonds: requiredCoins,
        bricksBuilt: cfg.team === 'builders' ? fixedPoints : 0,
        bricksDestroyed: cfg.team === 'destroyers' ? fixedPoints : 0,
      };
    }
    return cfg;
  });
}

export function getEffectiveBrickDelta(cfg: GlobalGiftConfigItem): number {
  const spec = getFixedCategorySpecForRuleId(cfg.id);
  if (spec) return spec.points;
  return cfg.team === 'builders'
    ? Math.max(1, Math.round(cfg.bricksBuilt))
    : Math.max(1, Math.round(cfg.bricksDestroyed));
}

export type ConfigurableGiftGameId =
  | 'community'
  | 'spiral'
  | 'community-tower'
  | 'spiral-tower';

export type DefaultGameGiftsMap = Partial<Record<ConfigurableGiftGameId, GlobalGiftConfigItem[]>>;

let runtimeDefaultGameGifts: DefaultGameGiftsMap = {};

/**
 * Sanitizes a list of 14 gift rules allowing admin-customized gift selections for each category
 * (including any official TikTok gift from the catalog).
 */
export function sanitizeAdminGameGiftConfigs(raw: unknown): GlobalGiftConfigItem[] {
  const defaults = createDefaultGlobalGiftConfigs();
  if (!Array.isArray(raw) || raw.length === 0) {
    return defaults;
  }

  const rawById = new Map<string, Record<string, unknown>>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const rawId = typeof obj.id === 'string' ? obj.id.trim() : '';
    if (rawId && !rawById.has(rawId)) {
      rawById.set(rawId, obj);
    }
  }

  return defaults.map((fallbackItem) => {
    const spec = getFixedCategorySpecForRuleId(fallbackItem.id)!;
    const obj = rawById.get(fallbackItem.id);
    if (!obj) return fallbackItem;

    const rawName = typeof obj.name === 'string' ? obj.name.trim().slice(0, 60) : '';
    const rawGiftId =
      typeof obj.giftId === 'number' && Number.isFinite(obj.giftId) && obj.giftId > 0
        ? Math.trunc(obj.giftId)
        : null;
    const knownById =
      rawGiftId !== null ? OFFICIAL_TIKTOK_GIFTS_FALLBACK.find((g) => g.id === rawGiftId) : null;
    const knownByName =
      !knownById && rawName
        ? OFFICIAL_TIKTOK_GIFTS_FALLBACK.find(
            (g) => g.name.toLowerCase() === rawName.toLowerCase(),
          )
        : null;
    const knownGift = knownById ?? knownByName;

    const resolvedName = knownGift?.name || rawName || fallbackItem.name;
    const resolvedGiftId = knownGift?.id ?? rawGiftId ?? fallbackItem.giftId;
    const rawImage =
      typeof obj.imageUrl === 'string' &&
      (obj.imageUrl.startsWith('https://') || obj.imageUrl.startsWith('/'))
        ? obj.imageUrl.slice(0, 500)
        : null;
    const resolvedImage = knownGift?.imageUrl || rawImage || fallbackItem.imageUrl;
    const resolvedCoins = knownGift
      ? Math.max(1, Math.round(knownGift.diamond_count))
      : clampNum(obj.minDiamonds, 1, 100_000, spec.coins, 0);

    return {
      ...fallbackItem,
      name: resolvedName,
      giftId: resolvedGiftId,
      imageUrl: resolvedImage,
      giftNameMatcher: resolvedName.toLowerCase(),
      minDiamonds: resolvedCoins,
      requiredQuantity: clampNum(obj.requiredQuantity, 1, 999, fallbackItem.requiredQuantity, 0),
    };
  });
}

export function sanitizeDefaultGameGiftsMap(raw: unknown): DefaultGameGiftsMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const obj = raw as Record<string, unknown>;
  const out: DefaultGameGiftsMap = {};
  const rawCommunity = Array.isArray(obj['community-tower'])
    ? obj['community-tower']
    : Array.isArray(obj.community)
      ? obj.community
      : null;
  if (rawCommunity && rawCommunity.length > 0) {
    const sanitized = sanitizeAdminGameGiftConfigs(rawCommunity);
    out.community = sanitized;
    out['community-tower'] = sanitized;
  }
  const rawSpiral = Array.isArray(obj['spiral-tower'])
    ? obj['spiral-tower']
    : Array.isArray(obj.spiral)
      ? obj.spiral
      : null;
  if (rawSpiral && rawSpiral.length > 0) {
    const sanitized = sanitizeAdminGameGiftConfigs(rawSpiral);
    out.spiral = sanitized;
    out['spiral-tower'] = sanitized;
  }
  return out;
}

export function setRuntimeDefaultGameGifts(map: unknown): DefaultGameGiftsMap {
  runtimeDefaultGameGifts = sanitizeDefaultGameGiftsMap(map);
  return runtimeDefaultGameGifts;
}

export function getRuntimeDefaultGameGifts(): DefaultGameGiftsMap {
  const communityList =
    runtimeDefaultGameGifts['community-tower'] ?? runtimeDefaultGameGifts.community;
  const spiralList =
    runtimeDefaultGameGifts['spiral-tower'] ?? runtimeDefaultGameGifts.spiral;
  return {
    ...(communityList
      ? {
          community: communityList.map((g) => ({ ...g })),
          'community-tower': communityList.map((g) => ({ ...g })),
        }
      : {}),
    ...(spiralList
      ? {
          spiral: spiralList.map((g) => ({ ...g })),
          'spiral-tower': spiralList.map((g) => ({ ...g })),
        }
      : {}),
  };
}

export function getDefaultGiftConfigsForGame(
  gameId: ConfigurableGiftGameId = 'community',
): GlobalGiftConfigItem[] {
  const canonicalKey =
    gameId === 'spiral' || gameId === 'spiral-tower' ? 'spiral' : 'community';
  const configured =
    runtimeDefaultGameGifts[gameId] ?? runtimeDefaultGameGifts[canonicalKey];
  if (configured && configured.length > 0) {
    return configured.map((item) => ({ ...item }));
  }
  return createDefaultGlobalGiftConfigs();
}
