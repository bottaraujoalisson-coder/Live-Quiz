import type { NormalizedTikTokGift } from '../../utils/giftCatalogHelpers';
import type {
  CommunityTowerGiftRule,
  CommunityTowerSettings,
  CommunityTowerSocialRules,
  DestructionHazardType,
} from './types';

export const COMMUNITY_TOWER_GIFTS_PER_SIDE = 4;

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
    buildSpeedMultiplier: 1.25,
  };
}

export function createDefaultSocialRules(): CommunityTowerSocialRules {
  return {
    likesThreshold: 50,
    likesBlocks: 4,
    shareBlocks: 5,
    followBlocks: 6,
  };
}

export function createDefaultGiftRules(): CommunityTowerGiftRule[] {
  return [
    // CONSTRUTORES (4 presentes)
    {
      id: 'ct-builder-1',
      side: 'builders',
      label: 'Presente Construtor 1',
      giftNameMatcher: 'rose,rosa',
      selectedGiftId: null,
      selectedGiftName: 'Rosa',
      selectedGiftImageUrl: null,
      minDiamonds: 1,
      requiredQuantity: 1,
      blockAmount: 4,
    },
    {
      id: 'ct-builder-2',
      side: 'builders',
      label: 'Presente Construtor 2',
      giftNameMatcher: 'finger heart,coração,heart',
      selectedGiftId: null,
      selectedGiftName: 'Coração',
      selectedGiftImageUrl: null,
      minDiamonds: 5,
      requiredQuantity: 1,
      blockAmount: 10,
    },
    {
      id: 'ct-builder-3',
      side: 'builders',
      label: 'Presente Construtor 3',
      giftNameMatcher: 'doughnut,donut,rosquinha',
      selectedGiftId: null,
      selectedGiftName: 'Rosquinha',
      selectedGiftImageUrl: null,
      minDiamonds: 30,
      requiredQuantity: 1,
      blockAmount: 20,
    },
    {
      id: 'ct-builder-4',
      side: 'builders',
      label: 'Presente Construtor 4',
      giftNameMatcher: 'galaxy,galáxia,corgi',
      selectedGiftId: null,
      selectedGiftName: 'Galáxia',
      selectedGiftImageUrl: null,
      minDiamonds: 100,
      requiredQuantity: 1,
      blockAmount: 40,
    },
    // DESTRUIDORES (4 presentes)
    {
      id: 'ct-destroyer-1',
      side: 'destroyers',
      label: 'Bomba',
      giftNameMatcher: 'tiktok,gg,ice cream,sorvete',
      selectedGiftId: null,
      selectedGiftName: 'Sorvete',
      selectedGiftImageUrl: null,
      minDiamonds: 1,
      requiredQuantity: 1,
      blockAmount: 1,
      hazardType: 'bomb',
    },
    {
      id: 'ct-destroyer-2',
      side: 'destroyers',
      label: 'Raio',
      giftNameMatcher: 'perfume,sunglasses,óculos',
      selectedGiftId: null,
      selectedGiftName: 'Perfume',
      selectedGiftImageUrl: null,
      minDiamonds: 20,
      requiredQuantity: 1,
      blockAmount: 2,
      hazardType: 'lightning',
    },
    {
      id: 'ct-destroyer-3',
      side: 'destroyers',
      label: 'Mega TNT',
      giftNameMatcher: 'hand heart,coração com as mãos,confetti',
      selectedGiftId: null,
      selectedGiftName: 'Coração Mãos',
      selectedGiftImageUrl: null,
      minDiamonds: 100,
      requiredQuantity: 1,
      blockAmount: 3,
      hazardType: 'mega_tnt',
    },
    {
      id: 'ct-destroyer-4',
      side: 'destroyers',
      label: 'Meteoro',
      giftNameMatcher: 'lion,leão,universe,universo',
      selectedGiftId: null,
      selectedGiftName: 'Leão',
      selectedGiftImageUrl: null,
      minDiamonds: 500,
      requiredQuantity: 1,
      blockAmount: 4,
      hazardType: 'meteor',
    },
  ];
}

export function hydrateCommunityGiftRulesFromCatalog(
  rules: CommunityTowerGiftRule[],
  catalog: NormalizedTikTokGift[],
): CommunityTowerGiftRule[] {
  if (!catalog || catalog.length === 0) return rules;
  return rules.map((rule) => {
    if (rule.selectedGiftId != null) {
      const byId = catalog.find((g) => g.id === rule.selectedGiftId);
      if (byId) {
        return {
          ...rule,
          selectedGiftName: byId.name,
          selectedGiftImageUrl: byId.imageUrl || rule.selectedGiftImageUrl,
          minDiamonds: byId.diamond_count || rule.minDiamonds,
        };
      }
    }
    const keywords = rule.giftNameMatcher
      .split(',')
      .map((k) => k.trim().toLowerCase())
      .filter(Boolean);
    const matched = catalog.find((g) => {
      const lower = g.name.toLowerCase();
      return keywords.some((kw) => lower === kw || lower.includes(kw));
    });
    if (matched) {
      return {
        ...rule,
        selectedGiftId: matched.id,
        selectedGiftName: matched.name,
        selectedGiftImageUrl: matched.imageUrl || rule.selectedGiftImageUrl,
        minDiamonds: matched.diamond_count || rule.minDiamonds,
      };
    }
    return rule;
  });
}

export function matchGiftRuleForLiveEvent(
  rules: CommunityTowerGiftRule[],
  gift: { giftId?: number | null; giftName?: string | null; diamondCount?: number | null },
): CommunityTowerGiftRule | null {
  const incomingId = typeof gift.giftId === 'number' && gift.giftId > 0 ? gift.giftId : null;
  const incomingName = (gift.giftName || '').trim().toLowerCase();

  // 1. Exact selected gift ID match
  if (incomingId !== null) {
    const exactId = rules.find((r) => r.selectedGiftId === incomingId);
    if (exactId) return exactId;
  }

  // 2. Selected gift name or keyword matcher
  if (incomingName) {
    const byName = rules.find((r) => {
      const sel = (r.selectedGiftName || '').trim().toLowerCase();
      if (sel && (incomingName === sel || incomingName.includes(sel))) return true;
      const keywords = r.giftNameMatcher
        .split(',')
        .map((k) => k.trim().toLowerCase())
        .filter(Boolean);
      return keywords.some((kw) => incomingName === kw || incomingName.includes(kw));
    });
    if (byName) return byName;
  }

  return null;
}

export function getHazardLabelPtBr(hazardType?: DestructionHazardType): string {
  switch (hazardType) {
    case 'mega_tnt':
      return 'Mega TNT';
    case 'meteor':
      return 'Meteoro';
    case 'lightning':
      return 'Raio';
    case 'bomb_rain':
      return 'Chuva de Bombas';
    case 'tornado':
      return 'Tornado';
    case 'creeper':
      return 'Explosivo';
    default:
      return 'Bomba';
  }
}
