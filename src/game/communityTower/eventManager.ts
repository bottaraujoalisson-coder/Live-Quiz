import {
  OFFICIAL_TIKTOK_GIFTS_FALLBACK,
  type NormalizedTikTokGift,
} from '../../utils/giftCatalogHelpers.ts';
import {
  REMOVED_GIFT_COIN_TIERS,
  REMOVED_GIFT_POINT_VALUES,
  createDefaultGlobalGiftConfigs,
  getEffectiveBrickDelta,
  getFixedCategorySpecForRuleId,
  isGiftAllowedForCategoryCoins,
  sanitizeGlobalGiftConfigs,
  type GlobalGiftConfigItem,
  type GlobalGiftEffectType,
} from '../../utils/globalGiftConfig.ts';
import {
  SOCIAL_TIER_BLOCKS,
  SPECIAL_EFFECT_DURATION_SEC,
  type CommunityTowerGiftRule,
  type CommunityTowerSettings,
  type CommunityTowerSocialRules,
  type DestructionHazardType,
} from './types.ts';

export const COMMUNITY_TOWER_GIFTS_PER_SIDE = 5;
export const COMMUNITY_TOWER_OPTIONS_PER_SIDE = 6; // 1 social + 5 presentes

export function computeWallForcePercentages(
  buildersPower: number,
  destroyersPower: number,
): { buildersPct: number; destroyersPct: number } {
  const b = Math.max(0, Math.round(buildersPower));
  const d = Math.max(0, Math.round(destroyersPower));
  const total = b + d;
  if (total <= 0) {
    return { buildersPct: 50, destroyersPct: 50 };
  }
  const rawDestroyers = Math.round((d / total) * 100);
  const clampedDestroyers =
    d > 0 && b > 0 ? Math.min(92, Math.max(8, rawDestroyers)) : rawDestroyers;
  return {
    destroyersPct: clampedDestroyers,
    buildersPct: 100 - clampedDestroyers,
  };
}

export function createDefaultCommunityTowerSettings(): CommunityTowerSettings {
  return {
    soundEnabled: true,
    aspectMode: '16:9',
    buildSpeedMultiplier: 1.0,
    builderControlMode: 'auto',
  };
}

export function createDefaultSocialRules(): CommunityTowerSocialRules {
  return {
    likesThreshold: 100, // 100 curtidas individuais -> Destruidores Velocidade -50% e -5 blocos
    likesBlocks: SOCIAL_TIER_BLOCKS, // -5 blocos
    likesBoostDurationSec: SPECIAL_EFFECT_DURATION_SEC, // Exatos 5 segundos
    shareThreshold: 5, // 5 compartilhamentos individuais -> Construtores Velocidade +50% e +5 blocos
    shareSlowDurationSec: SPECIAL_EFFECT_DURATION_SEC, // Exatos 5 segundos
    shareBlocks: SOCIAL_TIER_BLOCKS, // +5 blocos
    followThreshold: 5, // Mantido para compatibilidade legada
    followSlowDurationSec: SPECIAL_EFFECT_DURATION_SEC, // Exatos 5 segundos
    followBlocks: 0,
  };
}

function effectToHazardType(effect: GlobalGiftEffectType): DestructionHazardType {
  switch (effect) {
    case 'cluster_bomb':
      return 'cluster_bomb';
    case 'lightning':
      return 'lightning';
    case 'mega_tnt':
      return 'mega_tnt';
    case 'meteor':
      return 'meteor';
    case 'shockwave':
      return 'shockwave';
    default:
      return 'bomb';
  }
}

export function getInteractionLabelForRule(rule: CommunityTowerGiftRule): string {
  return rule.side === 'builders' ? 'Drone' : 'Bomba';
}

function isOverrideGiftValidForCategory(
  override: Partial<CommunityTowerGiftRule>,
  requiredCoins: number,
): boolean {
  if (typeof override.selectedGiftId === 'number' && override.selectedGiftId > 0) {
    const knownById = OFFICIAL_TIKTOK_GIFTS_FALLBACK.find((g) => g.id === override.selectedGiftId);
    if (knownById) {
      return Math.round(knownById.diamond_count) === Math.round(requiredCoins);
    }
  }
  if (typeof override.selectedGiftName === 'string' && override.selectedGiftName.trim()) {
    const knownByName = OFFICIAL_TIKTOK_GIFTS_FALLBACK.find(
      (g) => g.name.toLowerCase() === override.selectedGiftName!.trim().toLowerCase(),
    );
    if (knownByName) {
      return Math.round(knownByName.diamond_count) === Math.round(requiredCoins);
    }
  }
  if (
    override.minDiamonds !== undefined &&
    Math.round(Number(override.minDiamonds)) !== Math.round(requiredCoins)
  ) {
    return false;
  }
  return true;
}

export function validateAndApplyGiftSwapToCommunityRule(
  rule: CommunityTowerGiftRule,
  gift: NormalizedTikTokGift,
):
  | {
      ok: true;
      overridePatch: Partial<CommunityTowerGiftRule>;
      nextRule: CommunityTowerGiftRule;
    }
  | { ok: false; error: string } {
  const spec = getFixedCategorySpecForRuleId(rule.id);
  const requiredCoins = spec?.coins ?? rule.minDiamonds;
  const fixedPoints = spec?.points ?? rule.blockAmount;

  if (!isGiftAllowedForCategoryCoins(gift, requiredCoins)) {
    return {
      ok: false,
      error: `Esta categoria (${spec?.label || rule.label}) aceita exclusivamente presentes de ${requiredCoins} ${
        requiredCoins === 1 ? 'moeda' : 'moedas'
      } (${fixedPoints.toLocaleString('pt-BR')} pontos fixos).`,
    };
  }

  const overridePatch: Partial<CommunityTowerGiftRule> = {
    selectedGiftId: gift.id,
    selectedGiftName: gift.name,
    selectedGiftImageUrl: gift.imageUrl || null,
    giftNameMatcher: gift.name.trim().toLowerCase(),
    minDiamonds: requiredCoins,
    blockAmount: fixedPoints,
    brickCount: fixedPoints,
  };

  return {
    ok: true,
    overridePatch,
    nextRule: {
      ...rule,
      ...overridePatch,
      label: gift.name,
      isLocalOverride: true,
    },
  };
}

export function mapGlobalGiftConfigsToTowerRules(
  globalConfigs: GlobalGiftConfigItem[],
  localOverrides?: Record<string, Partial<CommunityTowerGiftRule>>,
): CommunityTowerGiftRule[] {
  const source = sanitizeGlobalGiftConfigs(
    Array.isArray(globalConfigs) && globalConfigs.length > 0
      ? globalConfigs
      : createDefaultGlobalGiftConfigs(),
  );

  return source.map((cfg) => {
    const spec = getFixedCategorySpecForRuleId(cfg.id);
    const fixedCoins = spec?.coins ?? cfg.minDiamonds;
    const fixedPoints = spec?.points ?? getEffectiveBrickDelta(cfg);

    const baseRule: CommunityTowerGiftRule = {
      id: cfg.id,
      globalId: cfg.id,
      categoryIndex: spec?.categoryIndex,
      categoryLabel: spec?.label,
      side: cfg.team,
      label: cfg.name,
      giftNameMatcher: cfg.giftNameMatcher,
      selectedGiftId: cfg.giftId,
      selectedGiftName: cfg.name,
      selectedGiftImageUrl: cfg.imageUrl,
      minDiamonds: fixedCoins,
      requiredQuantity: 1,
      blockAmount: fixedPoints,
      brickCount: fixedPoints,
      effectType: cfg.effectType,
      droneSpeed: cfg.droneSpeed,
      entryAnimation: cfg.entryAnimation,
      executionDurationSec: cfg.executionDurationSec,
      actionIntensity: cfg.actionIntensity,
      active: true,
      hazardType: cfg.team === 'destroyers' ? effectToHazardType(cfg.effectType) : undefined,
      isLocalOverride: false,
    };

    const override = localOverrides?.[cfg.id];
    if (!override) return baseRule;

    // Only accept a local gift swap if it belongs to the exact same coin tier
    const validSwap = isOverrideGiftValidForCategory(override, fixedCoins);
    const selectedGiftId = validSwap
      ? (override.selectedGiftId ?? baseRule.selectedGiftId)
      : baseRule.selectedGiftId;
    const selectedGiftName = validSwap
      ? (override.selectedGiftName || baseRule.selectedGiftName)
      : baseRule.selectedGiftName;
    const selectedGiftImageUrl = validSwap
      ? (override.selectedGiftImageUrl ?? baseRule.selectedGiftImageUrl)
      : baseRule.selectedGiftImageUrl;
    const giftNameMatcher = validSwap
      ? (override.giftNameMatcher || (selectedGiftName || '').toLowerCase() || baseRule.giftNameMatcher)
      : baseRule.giftNameMatcher;

    return {
      ...baseRule,
      label: selectedGiftName || baseRule.label,
      selectedGiftId,
      selectedGiftName,
      selectedGiftImageUrl,
      giftNameMatcher,
      // Strictly lock coin tier, score, team, and active state to the fixed table
      side: baseRule.side,
      minDiamonds: fixedCoins,
      requiredQuantity: 1,
      blockAmount: fixedPoints,
      brickCount: fixedPoints,
      active: true,
      isLocalOverride: validSwap && Boolean(override.selectedGiftId || override.selectedGiftName),
    };
  });
}

export function resolveTowerGiftRules(
  globalConfigs: GlobalGiftConfigItem[],
  localRules: CommunityTowerGiftRule[] | null,
  useLocalOverrides: boolean,
): CommunityTowerGiftRule[] {
  const fromGlobal = mapGlobalGiftConfigsToTowerRules(globalConfigs);
  if (!useLocalOverrides || !Array.isArray(localRules) || localRules.length === 0) {
    return fromGlobal;
  }

  return fromGlobal.map((base) => {
    const localMatch = localRules.find((r) => r.id === base.id);
    if (!localMatch) return base;
    const validSwap = isOverrideGiftValidForCategory(localMatch, base.minDiamonds);
    if (!validSwap) return base;

    return {
      ...base,
      label: localMatch.selectedGiftName || localMatch.label || base.label,
      selectedGiftId: localMatch.selectedGiftId ?? base.selectedGiftId,
      selectedGiftName: localMatch.selectedGiftName || base.selectedGiftName,
      selectedGiftImageUrl: localMatch.selectedGiftImageUrl ?? base.selectedGiftImageUrl,
      giftNameMatcher: localMatch.giftNameMatcher || base.giftNameMatcher,
      // Strictly lock coin tier and fixed points
      minDiamonds: base.minDiamonds,
      requiredQuantity: 1,
      blockAmount: base.blockAmount,
      brickCount: base.brickCount,
      active: true,
      isLocalOverride: true,
    };
  });
}

export function createDefaultGiftRules(): CommunityTowerGiftRule[] {
  return mapGlobalGiftConfigsToTowerRules(createDefaultGlobalGiftConfigs());
}

export function hydrateCommunityGiftRulesFromCatalog(
  rules: CommunityTowerGiftRule[],
  catalog: NormalizedTikTokGift[],
): CommunityTowerGiftRule[] {
  if (!catalog || catalog.length === 0) return rules;
  const defaultRules = createDefaultGiftRules();

  return rules.map((rule) => {
    const spec = getFixedCategorySpecForRuleId(rule.id);
    const requiredCoins = spec?.coins ?? rule.minDiamonds;
    const fixedPoints = spec?.points ?? rule.blockAmount;

    if (rule.selectedGiftId != null) {
      const byId = catalog.find((g) => g.id === rule.selectedGiftId);
      if (byId) {
        if (isGiftAllowedForCategoryCoins(byId, requiredCoins)) {
          return {
            ...rule,
            selectedGiftName: rule.selectedGiftName || byId.name,
            selectedGiftImageUrl: byId.imageUrl || rule.selectedGiftImageUrl,
            minDiamonds: requiredCoins,
            blockAmount: fixedPoints,
            brickCount: fixedPoints,
          };
        }
        const fallback = defaultRules.find((d) => d.id === rule.id);
        if (fallback) return fallback;
      }
    }

    const sameTierCatalog = catalog.filter((g) => isGiftAllowedForCategoryCoins(g, requiredCoins));
    const keywords = [
      (rule.selectedGiftName || '').trim().toLowerCase(),
      ...rule.giftNameMatcher
        .split(',')
        .map((k) => k.trim().toLowerCase())
        .filter(Boolean),
    ].filter(Boolean);

    const exactMatched = sameTierCatalog.find((g) => {
      const lower = g.name.toLowerCase();
      return keywords.some((kw) => lower === kw);
    });
    const matched =
      exactMatched ??
      sameTierCatalog.find((g) => {
        const lower = g.name.toLowerCase();
        return keywords.some((kw) => lower.includes(kw));
      });
    if (matched) {
      return {
        ...rule,
        selectedGiftId: matched.id,
        selectedGiftName: rule.selectedGiftName || matched.name,
        selectedGiftImageUrl: rule.selectedGiftImageUrl || matched.imageUrl || null,
        minDiamonds: requiredCoins,
        blockAmount: fixedPoints,
        brickCount: fixedPoints,
      };
    }
    return {
      ...rule,
      minDiamonds: requiredCoins,
      blockAmount: fixedPoints,
      brickCount: fixedPoints,
    };
  });
}

export function matchGiftRuleForLiveEvent(
  rules: CommunityTowerGiftRule[],
  gift: { giftId?: number | null; giftName?: string | null; diamondCount?: number | null },
): CommunityTowerGiftRule | null {
  const incomingDiamonds =
    typeof gift.diamondCount === 'number' && Number.isFinite(gift.diamondCount)
      ? Math.round(gift.diamondCount)
      : null;
  if (incomingDiamonds !== null && REMOVED_GIFT_COIN_TIERS.includes(incomingDiamonds)) {
    return null;
  }

  const activeRules = rules.filter(
    (r) =>
      r.active !== false &&
      !REMOVED_GIFT_POINT_VALUES.includes(Math.round(r.blockAmount)) &&
      !REMOVED_GIFT_COIN_TIERS.includes(Math.round(r.minDiamonds)),
  );
  const incomingId = typeof gift.giftId === 'number' && gift.giftId > 0 ? gift.giftId : null;
  const incomingName = (gift.giftName || '').trim().toLowerCase();

  if (incomingId !== null) {
    const exactId = activeRules.find((r) => r.selectedGiftId === incomingId);
    if (exactId) return exactId;
  }

  if (incomingName) {
    // Prefer exact match first, then substring match
    const exactName = activeRules.find((r) => {
      const sel = (r.selectedGiftName || '').trim().toLowerCase();
      if (sel && incomingName === sel) return true;
      const keywords = r.giftNameMatcher
        .split(',')
        .map((k) => k.trim().toLowerCase())
        .filter(Boolean);
      return keywords.some((kw) => incomingName === kw);
    });
    if (exactName) return exactName;

    const partialName = activeRules.find((r) => {
      const sel = (r.selectedGiftName || '').trim().toLowerCase();
      if (sel && incomingName.includes(sel)) return true;
      const keywords = r.giftNameMatcher
        .split(',')
        .map((k) => k.trim().toLowerCase())
        .filter(Boolean);
      return keywords.some((kw) => incomingName.includes(kw));
    });
    if (partialName) return partialName;
  }

  return null;
}

export function getHazardLabelPtBr(_hazardType?: DestructionHazardType): string {
  return 'Bomba';
}
