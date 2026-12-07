import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FIXED_GIFT_CATEGORIES,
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

test('1 & 5: fixed interaction options structure and exact gift scoring table (1, 5, 10, 20, 30, 100, 200 coins -> 12, 63, 130, 270, 420, 1450, 3000 points)', () => {
  assert.equal(TOTAL_INTERACTION_OPTIONS_PER_SIDE, 8);
  assert.equal(COMMUNITY_TOWER_OPTIONS_PER_SIDE, 8);
  assert.equal(COMMUNITY_TOWER_GIFTS_PER_SIDE, 7);

  assert.deepEqual(
    FIXED_GIFT_CATEGORIES.map((c) => [c.label, c.coins, c.points]),
    [
      ['Presente 1', 1, 12],
      ['Presente 2', 5, 63],
      ['Presente 3', 10, 130],
      ['Presente 4', 20, 270],
      ['Presente 5', 30, 420],
      ['Presente 6', 100, 1450],
      ['Presente 7', 200, 3000],
    ],
  );

  // Verify fixed score lookup
  assert.equal(getFixedPointsForCoins(1), 12);
  assert.equal(getFixedPointsForCoins(5), 63);
  assert.equal(getFixedPointsForCoins(10), 130);
  assert.equal(getFixedPointsForCoins(20), 270);
  assert.equal(getFixedPointsForCoins(30), 420);
  assert.equal(getFixedPointsForCoins(100), 1450);
  assert.equal(getFixedPointsForCoins(200), 3000);
  assert.equal(getFixedPointsForCoins(500), null);

  const defaults = createDefaultGlobalGiftConfigs();
  const builders = defaults.filter((g) => g.team === 'builders');
  const destroyers = defaults.filter((g) => g.team === 'destroyers');

  assert.equal(builders.length, 7, 'Must have 7 fixed Builder gift categories (+ 1 Curtidas = 8 options)');
  assert.equal(destroyers.length, 7, 'Must have 7 fixed Destroyer gift categories (+ 1 Compartilhamentos = 8 options)');

  assert.deepEqual(
    builders.map((g) => [g.categoryLabel, g.minDiamonds, getEffectiveBrickDelta(g)]),
    [
      ['Presente 1', 1, 12],
      ['Presente 2', 5, 63],
      ['Presente 3', 10, 130],
      ['Presente 4', 20, 270],
      ['Presente 5', 30, 420],
      ['Presente 6', 100, 1450],
      ['Presente 7', 200, 3000],
    ],
  );

  assert.deepEqual(
    destroyers.map((g) => [g.categoryLabel, g.minDiamonds, getEffectiveBrickDelta(g)]),
    [
      ['Presente 1', 1, 12],
      ['Presente 2', 5, 63],
      ['Presente 3', 10, 130],
      ['Presente 4', 20, 270],
      ['Presente 5', 30, 420],
      ['Presente 6', 100, 1450],
      ['Presente 7', 200, 3000],
    ],
  );

  for (const item of defaults) {
    assert.ok(item.giftId !== null && item.giftId > 0, `Expected authentic giftId for ${item.name}`);
    assert.ok(
      item.imageUrl && item.imageUrl.startsWith('http'),
      `Expected valid TikTok gift icon URL for ${item.name}`,
    );
  }
});

test('6, 7 & 8: allows swapping a gift for another of the exact same coin value (including 100 and 200), blocks swaps from different coin tiers, and keeps fixed score immutable', () => {
  const catalog = mergeGiftCatalogWithOfficialFallback([]);
  const defaults = createDefaultGlobalGiftConfigs();

  // Verify every coin tier (1, 5, 10, 20, 30, 100, 200) has multiple valid official gifts in catalog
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

  // Swap Presente 6 (100 coins, 1450 pts) for another 100-coin gift -> allowed and keeps 1450 points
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

  // Attempt to swap Presente 1 (1 coin) for Panda (5 coins) -> MUST BE BLOCKED
  const pandaGift5Coins = catalog.find((g) => g.name === 'Panda' && g.diamond_count === 5);
  assert.ok(pandaGift5Coins);
  const blockedSwap = validateAndApplyGiftSwapToGlobalConfig(
    defaults,
    'global-builder-1',
    pandaGift5Coins,
  );
  assert.equal(blockedSwap.ok, false);
  assert.ok(blockedSwap.error?.includes('1 moeda'));

  // On CommunityTower rule level: Attempt to swap Presente 4 (20 coins, 270 pts) for Doughnut (30 coins) -> BLOCKED
  const rules = createDefaultGiftRules();
  const rule20Coins = rules.find((r) => r.id === 'global-builder-4');
  assert.ok(rule20Coins);
  assert.equal(rule20Coins.minDiamonds, 20);
  assert.equal(rule20Coins.blockAmount, 270);

  const doughnut30Coins = catalog.find((g) => g.name === 'Doughnut' && g.diamond_count === 30);
  assert.ok(doughnut30Coins);
  const blockedRuleSwap = validateAndApplyGiftSwapToCommunityRule(rule20Coins, doughnut30Coins);
  assert.equal(blockedRuleSwap.ok, false);

  // Swap Presente 4 (20 coins, 270 pts) for Singing Mic (20 coins) -> ALLOWED and keeps 270 points
  const singingMic20Coins = catalog.find((g) => g.name === 'Singing Mic' && g.diamond_count === 20);
  assert.ok(singingMic20Coins);
  const allowedRuleSwap = validateAndApplyGiftSwapToCommunityRule(rule20Coins, singingMic20Coins);
  assert.equal(allowedRuleSwap.ok, true);
  assert.equal(allowedRuleSwap.nextRule.selectedGiftName, 'Singing Mic');
  assert.equal(allowedRuleSwap.nextRule.minDiamonds, 20);
  assert.equal(allowedRuleSwap.nextRule.blockAmount, 270);
  assert.equal(allowedRuleSwap.nextRule.brickCount, 270);
});

test('sanitizeGlobalGiftConfigs and resolveTowerGiftRules strictly reject tampered coin tiers, tampered scores, or out-of-tier gift overrides', () => {
  const catalog = mergeGiftCatalogWithOfficialFallback([]);

  const tamperedInput = [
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
      id: 'global-builder-2',
      name: 'Panda', // 5 coins - valid for Presente 2 (5 coins)!
      giftId: 5830,
      imageUrl: 'https://example.com/panda.png',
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

  const sanitized = sanitizeGlobalGiftConfigs(tamperedInput);
  assert.equal(sanitized.length, 14, 'Always enforces all 14 fixed categories (7 builders + 7 destroyers)');

  const b1 = sanitized.find((g) => g.id === 'global-builder-1')!;
  assert.equal(b1.name, 'Rose');
  assert.equal(b1.giftId, 5655);
  assert.equal(b1.team, 'builders');
  assert.equal(b1.minDiamonds, 1);
  assert.equal(b1.bricksBuilt, 12);
  assert.equal(b1.active, true);
  assert.equal(b1.requiredQuantity, 2);

  const b2 = sanitized.find((g) => g.id === 'global-builder-2')!;
  assert.equal(b2.name, 'Panda');
  assert.equal(b2.giftId, 37);
  assert.equal(b2.minDiamonds, 5);
  assert.equal(b2.bricksBuilt, 63);

  const hydrated = hydrateGlobalGiftConfigsFromCatalog(sanitized, catalog);
  assert.equal(hydrated.find((g) => g.id === 'global-builder-2')?.name, 'Panda');
  assert.equal(hydrated.find((g) => g.id === 'global-builder-2')?.bricksBuilt, 63);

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
        id: 'global-builder-2',
        selectedGiftName: 'Lion', // 29999 coins -> invalid for 5-coin slot!
        selectedGiftId: 5880,
        blockAmount: 500,
        brickCount: 500,
      },
    ],
    true,
  );

  const r1 = resolved.find((r) => r.id === 'global-builder-1')!;
  assert.equal(r1.selectedGiftName, 'TikTok', 'Same-coin local gift swap is accepted');
  assert.equal(r1.minDiamonds, 1, 'Coin tier stays locked at 1');
  assert.equal(r1.blockAmount, 12, 'Fixed points stay locked at 12');

  const r2 = resolved.find((r) => r.id === 'global-builder-2')!;
  assert.equal(r2.selectedGiftName, 'Panda', 'Out-of-tier Lion local override is rejected');
  assert.equal(r2.minDiamonds, 5);
  assert.equal(r2.blockAmount, 63);

  assert.equal(matchGiftRuleForLiveEvent(resolved, { giftName: 'TikTok' })?.blockAmount, 12);
  assert.equal(matchGiftRuleForLiveEvent(resolved, { giftName: 'Panda' })?.blockAmount, 63);
});
