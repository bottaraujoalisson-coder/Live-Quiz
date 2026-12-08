import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FIXED_GIFT_CATEGORIES,
  REMOVED_GIFT_COIN_TIERS,
  REMOVED_GIFT_POINT_VALUES,
  TOTAL_INTERACTION_OPTIONS_PER_SIDE,
  createDefaultGlobalGiftConfigs,
  getEffectiveBrickDelta,
  getFixedPointsForCoins,
  hydrateGlobalGiftConfigsFromCatalog,
  isGiftAllowedForCategoryCoins,
  sanitizeGlobalGiftConfigs,
  validateAndApplyGiftSwapToGlobalConfig,
} from './globalGiftConfig.ts';
import {
  filterGiftCatalogByExactCoins,
  mergeGiftCatalogWithOfficialFallback,
} from './giftCatalogHelpers.ts';
import {
  COMMUNITY_TOWER_GIFTS_PER_SIDE,
  COMMUNITY_TOWER_OPTIONS_PER_SIDE,
  createDefaultGiftRules,
  matchGiftRuleForLiveEvent,
  resolveTowerGiftRules,
  validateAndApplyGiftSwapToCommunityRule,
} from '../game/communityTower/eventManager.ts';

test('1 & 5: fixed interaction options structure and exact gift scoring table (1, 10, 30, 100, 200 coins -> 12, 130, 420, 1450, 3000 points; 63 and 270 removed)', () => {
  assert.equal(TOTAL_INTERACTION_OPTIONS_PER_SIDE, 6);
  assert.equal(COMMUNITY_TOWER_OPTIONS_PER_SIDE, 6);
  assert.equal(COMMUNITY_TOWER_GIFTS_PER_SIDE, 5);
  assert.deepEqual([...REMOVED_GIFT_COIN_TIERS], [5, 20]);
  assert.deepEqual([...REMOVED_GIFT_POINT_VALUES], [63, 270]);

  assert.deepEqual(
    FIXED_GIFT_CATEGORIES.map((c) => [c.label, c.coins, c.points]),
    [
      ['Presente 1', 1, 12],
      ['Presente 2', 10, 130],
      ['Presente 3', 30, 420],
      ['Presente 4', 100, 1450],
      ['Presente 5', 200, 3000],
    ],
  );

  // Verify fixed score lookup (5 coins / 63 pts and 20 coins / 270 pts MUST return null)
  assert.equal(getFixedPointsForCoins(1), 12);
  assert.equal(getFixedPointsForCoins(5), null);
  assert.equal(getFixedPointsForCoins(10), 130);
  assert.equal(getFixedPointsForCoins(20), null);
  assert.equal(getFixedPointsForCoins(30), 420);
  assert.equal(getFixedPointsForCoins(100), 1450);
  assert.equal(getFixedPointsForCoins(200), 3000);
  assert.equal(getFixedPointsForCoins(500), null);

  const defaults = createDefaultGlobalGiftConfigs();
  const builders = defaults.filter((g) => g.team === 'builders');
  const destroyers = defaults.filter((g) => g.team === 'destroyers');

  assert.equal(builders.length, 5, 'Must have 5 fixed Builder gift categories (+ 1 Compartilhamentos = 6 options)');
  assert.equal(destroyers.length, 5, 'Must have 5 fixed Destroyer gift categories (+ 1 Curtidas = 6 options)');

  assert.deepEqual(
    builders.map((g) => [g.categoryLabel, g.minDiamonds, getEffectiveBrickDelta(g)]),
    [
      ['Presente 1', 1, 12],
      ['Presente 2', 10, 130],
      ['Presente 3', 30, 420],
      ['Presente 4', 100, 1450],
      ['Presente 5', 200, 3000],
    ],
  );

  assert.deepEqual(
    destroyers.map((g) => [g.categoryLabel, g.minDiamonds, getEffectiveBrickDelta(g)]),
    [
      ['Presente 1', 1, 12],
      ['Presente 2', 10, 130],
      ['Presente 3', 30, 420],
      ['Presente 4', 100, 1450],
      ['Presente 5', 200, 3000],
    ],
  );

  for (const item of defaults) {
    assert.ok(item.giftId !== null && item.giftId > 0, `Expected authentic giftId for ${item.name}`);
    assert.ok(
      item.imageUrl && item.imageUrl.startsWith('http'),
      `Expected valid TikTok gift icon URL for ${item.name}`,
    );
    assert.notEqual(item.minDiamonds, 5);
    assert.notEqual(item.minDiamonds, 20);
    assert.notEqual(getEffectiveBrickDelta(item), 63);
    assert.notEqual(getEffectiveBrickDelta(item), 270);
  }
});

test('6, 7 & 8: allows swapping a gift for another of the exact same coin value (1, 10, 30, 100, 200), blocks swaps from different coin tiers, and keeps fixed score immutable', () => {
  const catalog = mergeGiftCatalogWithOfficialFallback([]);
  const defaults = createDefaultGlobalGiftConfigs();

  // Verify every active coin tier (1, 10, 30, 100, 200) has multiple valid official gifts in catalog
  for (const spec of FIXED_GIFT_CATEGORIES) {
    const tierGifts = filterGiftCatalogByExactCoins(catalog, spec.coins);
    assert.ok(
      tierGifts.length >= 2,
      `Expected at least 2 official gifts in catalog for ${spec.coins} coin(s), found ${tierGifts.length}`,
    );
    for (const g of tierGifts) {
      assert.equal(g.diamond_count, spec.coins);
      assert.equal(isGiftAllowedForCategoryCoins(g, spec.coins), true);
    }
  }

  // Swap Presente 1 (1 coin, currently Rose) for TikTok (1 coin) -> allowed and keeps 12 points
  const tiktokGift1Coin = catalog.find((g) => g.name === 'TikTok' && g.diamond_count === 1);
  assert.ok(tiktokGift1Coin);
  const validSwap = validateAndApplyGiftSwapToGlobalConfig(
    defaults,
    'global-builder-1',
    tiktokGift1Coin,
  );
  assert.equal(validSwap.ok, true);
  const swappedItem = validSwap.nextConfigs.find((g) => g.id === 'global-builder-1');
  assert.equal(swappedItem?.name, 'TikTok');
  assert.equal(swappedItem?.giftId, tiktokGift1Coin.id);
  assert.equal(swappedItem?.minDiamonds, 1, 'Coin tier must remain locked at 1');
  assert.equal(swappedItem?.bricksBuilt, 12, 'Fixed points must remain locked at 12 after gift swap');

  // Swap Presente 4 (100 coins, 1450 pts -> stable id global-builder-6) for another 100-coin gift -> allowed and keeps 1450 points
  const gift100Coins = catalog.find((g) => g.name === 'Game Controller' && g.diamond_count === 100);
  assert.ok(gift100Coins);
  const validSwap100 = validateAndApplyGiftSwapToGlobalConfig(
    defaults,
    'global-builder-6',
    gift100Coins,
  );
  assert.equal(validSwap100.ok, true);
  assert.equal(
    validSwap100.nextConfigs.find((g) => g.id === 'global-builder-6')?.bricksBuilt,
    1450,
  );

  // Attempt to swap Presente 1 (1 coin) for Panda (5 coins - removed tier) -> MUST BE BLOCKED
  const pandaGift5Coins = catalog.find((g) => g.name === 'Panda' && g.diamond_count === 5);
  assert.ok(pandaGift5Coins);
  const blockedSwap = validateAndApplyGiftSwapToGlobalConfig(
    defaults,
    'global-builder-1',
    pandaGift5Coins,
  );
  assert.equal(blockedSwap.ok, false);
  assert.ok(blockedSwap.error?.includes('1 moeda'));

  // On CommunityTower rule level: Attempt to swap Presente 2 (10 coins, 130 pts -> stable id global-builder-3) for Doughnut (30 coins) -> BLOCKED
  const rules = createDefaultGiftRules();
  const rule10Coins = rules.find((r) => r.id === 'global-builder-3');
  assert.ok(rule10Coins);
  assert.equal(rule10Coins.minDiamonds, 10);
  assert.equal(rule10Coins.blockAmount, 130);

  const doughnut30Coins = catalog.find((g) => g.name === 'Doughnut' && g.diamond_count === 30);
  assert.ok(doughnut30Coins);
  const blockedRuleSwap = validateAndApplyGiftSwapToCommunityRule(rule10Coins, doughnut30Coins);
  assert.equal(blockedRuleSwap.ok, false);

  // Swap Presente 2 (10 coins, 130 pts) for another 10-coin gift -> ALLOWED and keeps 130 points
  const alt10CoinGift = catalog.find(
    (g) => g.diamond_count === 10 && g.name !== rule10Coins.selectedGiftName,
  );
  assert.ok(alt10CoinGift);
  const allowedRuleSwap = validateAndApplyGiftSwapToCommunityRule(rule10Coins, alt10CoinGift);
  assert.equal(allowedRuleSwap.ok, true);
  assert.equal(allowedRuleSwap.nextRule.selectedGiftName, alt10CoinGift.name);
  assert.equal(allowedRuleSwap.nextRule.minDiamonds, 10);
  assert.equal(allowedRuleSwap.nextRule.blockAmount, 130);
  assert.equal(allowedRuleSwap.nextRule.brickCount, 130);
});

test('sanitizeGlobalGiftConfigs strips removed 63/270 legacy slots and resolveTowerGiftRules ignores 5-coin and 20-coin live events', () => {
  const catalog = mergeGiftCatalogWithOfficialFallback([]);

  const tamperedAndLegacyInput = [
    {
      id: 'global-builder-1',
      name: 'Galaxy', // 1000 coins - illegal for Presente 1 (1 coin)
      giftId: 5879,
      imageUrl: 'https://example.com/galaxy.png',
      minDiamonds: 1000,
      requiredQuantity: 2,
      team: 'destroyers', // tampered team
      bricksBuilt: 9999, // tampered score
      bricksDestroyed: 9999,
      effectType: 'turbo_bricks',
      droneSpeed: 2.0,
      entryAnimation: 'spiral',
      executionDurationSec: 2.0,
      actionIntensity: 8,
      active: false, // tampered active
    },
    {
      id: 'global-builder-2', // Legacy 63-pt / 5-coin slot -> MUST be stripped cleanly
      name: 'Panda',
      giftId: 37,
      imageUrl: 'https://example.com/panda.png',
      minDiamonds: 5,
      requiredQuantity: 1,
      team: 'builders',
      bricksBuilt: 63,
      bricksDestroyed: 0,
      effectType: 'bricks_delivery',
      droneSpeed: 1.2,
      entryAnimation: 'swoop',
      executionDurationSec: 2.0,
      actionIntensity: 5,
      active: true,
    },
    {
      id: 'global-destroyer-4', // Legacy 270-pt / 20-coin slot -> MUST be stripped cleanly
      name: 'Perfume',
      giftId: 5658,
      imageUrl: 'https://example.com/perfume.png',
      minDiamonds: 20,
      requiredQuantity: 1,
      team: 'destroyers',
      bricksBuilt: 0,
      bricksDestroyed: 270,
      effectType: 'bomb',
      droneSpeed: 1.4,
      entryAnimation: 'swoop',
      executionDurationSec: 2.0,
      actionIntensity: 6,
      active: true,
    },
    {
      id: 'global-builder-3', // Valid 10-coin / 130-pt slot
      name: 'Rosa',
      giftId: 8913,
      imageUrl: 'https://example.com/rosa.png',
      minDiamonds: 999, // tampered coin count
      requiredQuantity: 1,
      team: 'builders',
      bricksBuilt: 777, // tampered score
      bricksDestroyed: 0,
      effectType: 'bricks_delivery',
      droneSpeed: 1.2,
      entryAnimation: 'swoop',
      executionDurationSec: 2.0,
      actionIntensity: 5,
      active: true,
    },
  ];

  const sanitized = sanitizeGlobalGiftConfigs(tamperedAndLegacyInput);
  assert.equal(sanitized.length, 10, 'Always enforces exactly 10 fixed categories (5 builders + 5 destroyers)');
  assert.equal(sanitized.some((g) => g.id === 'global-builder-2' || g.id === 'global-builder-4'), false);
  assert.equal(sanitized.some((g) => g.id === 'global-destroyer-2' || g.id === 'global-destroyer-4'), false);
  assert.equal(sanitized.some((g) => g.minDiamonds === 5 || g.minDiamonds === 20), false);
  assert.equal(sanitized.some((g) => getEffectiveBrickDelta(g) === 63 || getEffectiveBrickDelta(g) === 270), false);

  const b1 = sanitized.find((g) => g.id === 'global-builder-1')!;
  assert.equal(b1.name, 'Rose');
  assert.equal(b1.giftId, 5655);
  assert.equal(b1.team, 'builders');
  assert.equal(b1.minDiamonds, 1);
  assert.equal(b1.bricksBuilt, 12);
  assert.equal(b1.active, true);
  assert.equal(b1.requiredQuantity, 2);

  const b3 = sanitized.find((g) => g.id === 'global-builder-3')!;
  assert.equal(b3.minDiamonds, 10);
  assert.equal(b3.bricksBuilt, 130);

  const hydrated = hydrateGlobalGiftConfigsFromCatalog(sanitized, catalog);
  assert.equal(hydrated.length, 10);
  assert.equal(hydrated.find((g) => g.id === 'global-builder-3')?.bricksBuilt, 130);

  const resolved = resolveTowerGiftRules(
    hydrated,
    [
      {
        ...createDefaultGiftRules()[0],
        id: 'global-builder-1',
        selectedGiftName: 'TikTok', // 1 coin -> valid!
        selectedGiftId: 5828,
        minDiamonds: 500, // tampered
        blockAmount: 999, // tampered
        brickCount: 999, // tampered
      },
      {
        ...createDefaultGiftRules()[1],
        id: 'global-builder-3',
        selectedGiftName: 'Lion', // 29999 coins -> invalid for 10-coin slot!
        selectedGiftId: 5880,
        blockAmount: 500,
        brickCount: 500,
      },
    ],
    true,
  );

  assert.equal(resolved.length, 10);

  const r1 = resolved.find((r) => r.id === 'global-builder-1')!;
  assert.equal(r1.selectedGiftName, 'TikTok', 'Same-coin local gift swap is accepted');
  assert.equal(r1.minDiamonds, 1, 'Coin tier stays locked at 1');
  assert.equal(r1.blockAmount, 12, 'Fixed points stay locked at 12');

  const r3 = resolved.find((r) => r.id === 'global-builder-3')!;
  assert.notEqual(r3.selectedGiftName, 'Lion', 'Out-of-tier Lion local override is rejected');
  assert.equal(r3.minDiamonds, 10);
  assert.equal(r3.blockAmount, 130);

  // Active gifts match cleanly
  assert.equal(matchGiftRuleForLiveEvent(resolved, { giftName: 'TikTok', diamondCount: 1 })?.blockAmount, 12);

  // Removed 5-coin (63 pt) and 20-coin (270 pt) gifts MUST NEVER match or be processed
  assert.equal(matchGiftRuleForLiveEvent(resolved, { giftName: 'Finger Heart', diamondCount: 5 }), null);
  assert.equal(matchGiftRuleForLiveEvent(resolved, { giftName: 'Panda', diamondCount: 5 }), null);
  assert.equal(matchGiftRuleForLiveEvent(resolved, { giftName: 'Perfume', diamondCount: 20 }), null);
  assert.equal(matchGiftRuleForLiveEvent(resolved, { giftName: 'Singing Mic', diamondCount: 20 }), null);
});
