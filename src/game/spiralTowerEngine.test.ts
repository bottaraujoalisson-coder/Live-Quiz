import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_GIFT_EFFECT_RULES,
  DEFAULT_SPIRAL_TOWER_CONFIG,
  FOLLOWER_SHIELD_DURATION_MS,
  MAX_TOWER_GIFTS_PER_SIDE,
  accumulateGiftRuleTrigger,
  activateFollowerShield,
  computeTowerPowerBar,
  createInitialSimulationState,
  enqueueOrCoalesceGiftAction,
  generateSpiralTowerSteps,
  getActiveStepColliders,
  getDistinctStepColorHsl,
  hydrateDefaultRuleIconsFromCatalog,
  isCharacterOnStepPlatform,
  isPointOverPlatformSurface,
  matchTikTokGiftToRule,
  resetSpiralTowerScoreboard,
  resolveGiftComboDelta,
  resolveHeroGroundShadowState,
  resolveSpiralTowerRound,
  restartSpiralTowerMatch,
  stepSpiralTowerSimulation,
  validateSpiralTowerSteps,
  type GiftComboTrackerState,
} from './spiralTowerEngine';
import { useSpiralTowerStore } from './useSpiralTowerStore';

test('Spiral Tower generates and validates strictly 2,000 wide floating platforms with generous separation and summit platform', () => {
  const steps = generateSpiralTowerSteps(DEFAULT_SPIRAL_TOWER_CONFIG);
  const validation = validateSpiralTowerSteps(steps, DEFAULT_SPIRAL_TOWER_CONFIG);

  assert.equal(validation.valid, true, `Validation errors: ${validation.errors.join('; ')}`);
  assert.equal(steps.length, 2000);
  assert.equal(steps[0].stepNumber, 1);
  assert.equal(steps[1999].stepNumber, 2000);
  assert.equal(steps[1999].isSummit, true);
  assert.ok(DEFAULT_SPIRAL_TOWER_CONFIG.platformWidth >= 4.0, 'Platform width must be wide (>= 4.0m)');
  assert.ok(DEFAULT_SPIRAL_TOWER_CONFIG.angularStepRad <= 0.175, 'Spiral curvature must be gentle (<= 0.175 rad/step)');
  assert.ok(
    DEFAULT_SPIRAL_TOWER_CONFIG.stepHeightDelta >= 0.64 && DEFAULT_SPIRAL_TOWER_CONFIG.stepHeightDelta <= 0.78,
    'Vertical rise per step must have clear separation (0.64m..0.78m)',
  );
  assert.ok(
    validation.minEdgeGapMeters >= 1.4 && validation.minEdgeGapMeters <= 2.1,
    `Horizontal jump gap must be well separated yet clearly jumpable (1.4m..2.1m, got ${validation.minEdgeGapMeters.toFixed(2)}m)`,
  );
});

test('Active step colliders return localized window plus base (1) and summit (2,000)', () => {
  const steps = generateSpiralTowerSteps(DEFAULT_SPIRAL_TOWER_CONFIG);
  const colliders = getActiveStepColliders(steps, 1000, 10, 15);

  assert.ok(colliders.some((c) => c.stepNumber === 1));
  assert.ok(colliders.some((c) => c.stepNumber === 1000));
  assert.ok(colliders.some((c) => c.stepNumber === 2000));
  assert.ok(colliders.length < 40);
});

test('Pressing Jump without directional input jumps vertically in place under real gravity and lands at the exact same spot on Step 1', () => {
  const steps = generateSpiralTowerSteps(DEFAULT_SPIRAL_TOWER_CONFIG);
  let state = createInitialSimulationState(steps, DEFAULT_SPIRAL_TOWER_CONFIG, 0);

  const startX = state.character.x;
  const startZ = state.character.z;

  // Trigger Jump with moveX = 0, moveZ = 0
  state = stepSpiralTowerSimulation(state, steps, 0.02, {
    moveX: 0,
    moveZ: 0,
    jumpPressed: true,
  });

  assert.equal(state.character.grounded, false, 'Character must leave the ground on jump');
  assert.ok(state.character.vy > 8, 'Character must have upward vertical velocity');

  let maxAirY = state.character.y;
  for (let i = 0; i < 60; i++) {
    state = stepSpiralTowerSimulation(state, steps, 0.02, { moveX: 0, moveZ: 0 });
    if (state.character.y > maxAirY) {
      maxAirY = state.character.y;
    }
  }

  assert.ok(maxAirY > 1.5, 'Vertical jump in place must rise under upward velocity');
  assert.equal(state.character.grounded, true, 'Character must land back on platform');
  assert.equal(
    state.character.currentStep,
    1,
    'Jumping without directional movement must stay on the same platform (Step 1)',
  );
  assert.ok(Math.abs(state.character.x - startX) < 0.05, 'X coordinate must remain in place');
  assert.ok(Math.abs(state.character.z - startZ) < 0.05, 'Z coordinate must remain in place');
});

test('Moving forward with directional input and jumping carries character across gap to land naturally on Step 2 without overshooting from center or front edge', () => {
  const steps = generateSpiralTowerSteps(DEFAULT_SPIRAL_TOWER_CONFIG);

  // Case 1: Instant simultaneous Forward + Jump from the exact center of Step 1
  let stateCenter = createInitialSimulationState(steps, DEFAULT_SPIRAL_TOWER_CONFIG, 0);
  stateCenter = stepSpiralTowerSimulation(stateCenter, steps, 0.02, {
    moveX: 0,
    moveZ: 1,
    jumpPressed: true,
  });
  for (let i = 0; i < 60; i++) {
    stateCenter = stepSpiralTowerSimulation(stateCenter, steps, 0.02, { moveX: 0, moveZ: 1 });
    if (stateCenter.character.grounded && stateCenter.character.currentStep === 2) {
      break;
    }
  }
  assert.equal(stateCenter.character.currentStep, 2, 'Center jump must land on Step 2');
  assert.equal(stateCenter.character.grounded, true);

  // Case 2: Running forward to the front edge of Step 1 first, then pressing Jump (must NOT overshoot Step 2!)
  let stateEdge = createInitialSimulationState(steps, DEFAULT_SPIRAL_TOWER_CONFIG, 0);
  // Run forward for 0.22s (~1.2m toward front edge of Step 1)
  for (let i = 0; i < 11; i++) {
    stateEdge = stepSpiralTowerSimulation(stateEdge, steps, 0.02, { moveX: 0, moveZ: 1 });
  }
  assert.equal(stateEdge.character.currentStep, 1);
  assert.equal(stateEdge.character.grounded, true);

  // Trigger Jump near the front edge while still holding Forward
  stateEdge = stepSpiralTowerSimulation(stateEdge, steps, 0.02, {
    moveX: 0,
    moveZ: 1,
    jumpPressed: true,
  });
  for (let i = 0; i < 60; i++) {
    stateEdge = stepSpiralTowerSimulation(stateEdge, steps, 0.02, { moveX: 0, moveZ: 1 });
    if (stateEdge.character.grounded && stateEdge.character.currentStep === 2) {
      break;
    }
  }
  assert.equal(
    stateEdge.character.currentStep,
    2,
    'Front-edge jump must land cleanly on Step 2 without overshooting past it',
  );
  assert.equal(stateEdge.character.grounded, true);
});

test('Falling off a platform edge recovers the character cleanly back onto the platform they fell from', () => {
  const steps = generateSpiralTowerSteps(DEFAULT_SPIRAL_TOWER_CONFIG);
  let state = createInitialSimulationState(steps, DEFAULT_SPIRAL_TOWER_CONFIG, 0);

  // Place character on Step 5
  const step5 = steps[4];
  state.character.currentStep = 5;
  state.character.targetStep = 5;
  state.character.fallRecoveryStep = 5;
  state.visitedSteps = [1, 2, 3, 4, 5];
  state.character.x = step5.x;
  state.character.y = step5.y;
  state.character.z = step5.z;
  state.character.grounded = true;

  // Walk sideways off the right edge of Step 5 (moveX = 1) without jumping
  let sawAirborneFall = false;
  for (let i = 0; i < 90; i++) {
    state = stepSpiralTowerSimulation(state, steps, 0.02, { moveX: 1, moveZ: 0 });
    if (!state.character.grounded && state.character.y < step5.y - 0.5) {
      sawAirborneFall = true;
    }
    if (sawAirborneFall && state.character.grounded) {
      break;
    }
  }

  assert.equal(sawAirborneFall, true, 'Character must physically fall off the edge of Step 5');
  assert.equal(state.character.grounded, true, 'Character must respawn cleanly on the platform');
  assert.equal(
    state.character.currentStep,
    5,
    'Falling off Step 5 must recover the character cleanly onto Step 5',
  );
  assert.equal(state.character.y, step5.y);
});

test('TikTok gift matching maps real gift names, quantities, and positive/negative climb/descend stepDelta without Rose/Rosa collision', () => {
  // Rose requires 5x to trigger +30 steps
  assert.equal(
    matchTikTokGiftToRule(
      { giftId: 5655, giftName: 'Rose', diamondCount: 1, repeatCount: 1 },
      DEFAULT_GIFT_EFFECT_RULES,
    ),
    null,
  );
  const roseMatch = matchTikTokGiftToRule(
    { giftId: 5655, giftName: 'Rose', diamondCount: 5, repeatCount: 5 },
    DEFAULT_GIFT_EFFECT_RULES,
  );
  assert.ok(roseMatch);
  assert.equal(roseMatch.rule.effectType, 'impulso');
  assert.equal(roseMatch.rule.polarity, 'positive');
  assert.equal(roseMatch.rule.requiredQuantity, 5);
  assert.equal(roseMatch.rule.stepDelta, 30);
  assert.equal(roseMatch.stacks, 1);

  const capCombo = matchTikTokGiftToRule(
    { giftId: 6104, giftName: 'Cap', diamondCount: 99, repeatCount: 3 },
    DEFAULT_GIFT_EFFECT_RULES,
  );
  assert.ok(capCombo);
  assert.equal(capCombo.rule.effectType, 'foguete');
  assert.equal(capCombo.rule.polarity, 'positive');
  assert.equal(capCombo.rule.stepDelta, 960);
  assert.equal(capCombo.stacks, 3);

  // Villain Rosa (id 8913) must match Villain -90 and NOT Hero Rose
  const rosaVillain = matchTikTokGiftToRule(
    { giftName: 'Rosa', diamondCount: 10, repeatCount: 1 },
    DEFAULT_GIFT_EFFECT_RULES,
  );
  assert.ok(rosaVillain);
  assert.equal(rosaVillain.rule.effectType, 'tropeco');
  assert.equal(rosaVillain.rule.polarity, 'negative');
  assert.equal(rosaVillain.rule.stepDelta, 90);

  const doughnutDebuff = matchTikTokGiftToRule(
    { giftId: 5879, giftName: 'Doughnut', diamondCount: 30, repeatCount: 1 },
    DEFAULT_GIFT_EFFECT_RULES,
  );
  assert.ok(doughnutDebuff);
  assert.equal(doughnutDebuff.rule.effectType, 'vento');
  assert.equal(doughnutDebuff.rule.polarity, 'negative');
  assert.equal(doughnutDebuff.rule.stepDelta, 280);
});

test('Step 2,000 summit triggers 10-second countdown, awards exactly +1 victory at 0, and preserves wins on restart', () => {
  const steps = generateSpiralTowerSteps(DEFAULT_SPIRAL_TOWER_CONFIG);
  let state = createInitialSimulationState(steps, DEFAULT_SPIRAL_TOWER_CONFIG, 0);

  const summit = steps[1999];
  state.character.currentStep = 2000;
  state.character.x = summit.x;
  state.character.y = summit.y;
  state.character.z = summit.z;
  state.matchState = 'NO_TOPO';

  assert.equal(isCharacterOnStepPlatform(summit.x, summit.y, summit.z, summit), true);

  state = stepSpiralTowerSimulation(state, steps, 0.05);
  assert.equal(state.matchState, 'CONTAGEM_REGRESSIVA');
  assert.equal(state.countdownDisplaySec, 10);
  assert.equal(state.victories, 0);

  for (let i = 0; i < 100; i++) {
    state = stepSpiralTowerSimulation(state, steps, 0.05);
  }
  assert.equal(state.matchState, 'CONTAGEM_REGRESSIVA');
  assert.equal(state.victories, 0);
  assert.ok(state.countdownDisplaySec <= 5 && state.countdownDisplaySec >= 4);

  for (let i = 0; i < 105; i++) {
    state = stepSpiralTowerSimulation(state, steps, 0.05);
  }
  assert.equal(state.matchState, 'VITORIA');
  assert.equal(state.countdownDisplaySec, 0);
  assert.equal(state.victories, 1);

  for (let i = 0; i < 20; i++) {
    state = stepSpiralTowerSimulation(state, steps, 0.05);
  }
  assert.equal(state.victories, 1);

  state = restartSpiralTowerMatch(state, steps);
  assert.equal(state.character.currentStep, 1);
  assert.equal(state.matchState, 'SUBINDO');
  assert.equal(state.victories, 1);

  state.character.currentStep = 2000;
  state.character.x = summit.x;
  state.character.y = summit.y;
  state.character.z = summit.z;
  state.matchState = 'NO_TOPO';
  for (let i = 0; i < 210; i++) {
    state = stepSpiralTowerSimulation(state, steps, 0.05);
  }
  assert.equal(state.matchState, 'VITORIA');
  assert.equal(state.victories, 2);
});

test('Falling off Step 2,000 during the 10-second countdown cancels the countdown and prevents victory', () => {
  const steps = generateSpiralTowerSteps(DEFAULT_SPIRAL_TOWER_CONFIG);
  let state = createInitialSimulationState(steps, DEFAULT_SPIRAL_TOWER_CONFIG, 3);
  const summit = steps[1999];

  state.character.currentStep = 2000;
  state.character.x = summit.x;
  state.character.y = summit.y;
  state.character.z = summit.z;
  state.matchState = 'NO_TOPO';

  for (let i = 0; i < 80; i++) {
    state = stepSpiralTowerSimulation(state, steps, 0.05);
  }
  assert.equal(state.matchState, 'CONTAGEM_REGRESSIVA');
  assert.equal(state.victories, 3);

  state.giftQueue.push({
    queueId: 'q-wind-1',
    eventId: 'evt-wind-1',
    senderUniqueId: 'viewer1',
    senderNickname: 'Viewer Um',
    senderAvatarUrl: null,
    giftName: 'Vento',
    giftImageUrl: null,
    repeatCount: 1,
    diamondCount: 5,
    effectType: 'vento',
    effectLabel: 'Descer -6 degraus',
    polarity: 'negative',
    stepDelta: 6,
    intensity: 1.8,
    durationSec: 0,
    stacks: 1,
    createdAt: Date.now(),
  });

  state = stepSpiralTowerSimulation(state, steps, 0.05);
  assert.equal(state.matchState, 'CAINDO');
  assert.equal(state.victories, 3, 'Victory must not be awarded when knocked off during countdown');
  assert.equal(state.countdownDisplaySec, 10, 'Countdown must reset when cancelled by fall');
});

test('Platform OBB collision matches exact Three.js Y-rotation mesh corners at all spiral angles (zero fake or invisible steps)', () => {
  const steps = generateSpiralTowerSteps(DEFAULT_SPIRAL_TOWER_CONFIG);
  const sampleIndices = [0, 3, 5, 9, 14, 21, 50, 123];

  for (const idx of sampleIndices) {
    const step = steps[idx];
    const cosR = Math.cos(step.rotationY);
    const sinR = Math.sin(step.rotationY);

    // Transform an interior corner near the edge of the Three.js BoxGeometry into world space:
    // Three.js Y-rotation maps local (lx, lz) -> world (lx*cosR + lz*sinR, -lx*sinR + lz*cosR)
    const lxIn = step.width * 0.45;
    const lzIn = step.depth * 0.45;
    const worldInX = step.x + (lxIn * cosR + lzIn * sinR);
    const worldInZ = step.z + (-lxIn * sinR + lzIn * cosR);

    assert.equal(
      isPointOverPlatformSurface(worldInX, worldInZ, step),
      true,
      `Step ${step.stepNumber} interior visual corner must be solid (not a fake step)`,
    );

    // Point clearly outside the visual box along the local X axis must NOT be solid (not an invisible step)
    const lxOut = step.width * 0.5 + 0.35;
    const lzOut = 0;
    const worldOutX = step.x + (lxOut * cosR + lzOut * sinR);
    const worldOutZ = step.z + (-lxOut * sinR + lzOut * cosR);

    assert.equal(
      isPointOverPlatformSurface(worldOutX, worldOutZ, step),
      false,
      `Step ${step.stepNumber} outside visual edge must be empty air (not an invisible step)`,
    );
  }
});

test('Positive and negative gifts push the character fluidly along the spiral step-by-step without teleporting', () => {
  const steps = generateSpiralTowerSteps(DEFAULT_SPIRAL_TOWER_CONFIG);
  let state = createInitialSimulationState(steps, DEFAULT_SPIRAL_TOWER_CONFIG, 0);

  // Queue a Superpulo (+10 steps) positive gift
  state.giftQueue.push({
    queueId: 'q-push-up',
    eventId: 'evt-push-up',
    senderUniqueId: 'fan1',
    senderNickname: 'Fan Um',
    senderAvatarUrl: null,
    giftName: 'Coração',
    giftImageUrl: null,
    repeatCount: 1,
    diamondCount: 5,
    effectType: 'superpulo',
    effectLabel: 'Subir +10 degraus',
    polarity: 'positive',
    stepDelta: 10,
    intensity: 2.0,
    durationSec: 0,
    stacks: 1,
    createdAt: Date.now(),
  });

  const seenUpSteps = new Set<number>();
  let sawPushedForwardAnim = false;
  let minRadiusDuringPush = Number.POSITIVE_INFINITY;

  for (let i = 0; i < 160; i++) {
    state = stepSpiralTowerSimulation(state, steps, 0.02);
    seenUpSteps.add(state.character.currentStep);
    if (state.character.animState === 'pushed_forward') {
      sawPushedForwardAnim = true;
      const r = Math.hypot(state.character.x, state.character.z);
      if (r < minRadiusDuringPush) minRadiusDuringPush = r;
    }
    if (!state.character.flightActive && state.character.currentStep === 11) {
      break;
    }
  }

  assert.equal(sawPushedForwardAnim, true, 'Positive gift must play pushed_forward animation');
  assert.equal(state.character.currentStep, 11, 'Superpulo must advance from Step 1 to Step 11');
  assert.ok(seenUpSteps.size >= 8, `Character must pass smoothly through intermediate steps (saw ${seenUpSteps.size})`);
  assert.ok(
    minRadiusDuringPush > DEFAULT_SPIRAL_TOWER_CONFIG.spiralRadius - 1.5,
    `Push must follow spiral circumference instead of teleporting across empty center (minR=${minRadiusDuringPush.toFixed(2)})`,
  );

  // Now queue a Vento (-6 steps) negative gift from Step 11 -> Step 5
  state.giftQueue.push({
    queueId: 'q-push-down',
    eventId: 'evt-push-down',
    senderUniqueId: 'rival1',
    senderNickname: 'Rival Um',
    senderAvatarUrl: null,
    giftName: 'Vento',
    giftImageUrl: null,
    repeatCount: 1,
    diamondCount: 5,
    effectType: 'vento',
    effectLabel: 'Descer -6 degraus',
    polarity: 'negative',
    stepDelta: 6,
    intensity: 1.8,
    durationSec: 0,
    stacks: 1,
    createdAt: Date.now(),
  });

  const seenDownSteps = new Set<number>();
  let sawPushedBackAnim = false;

  for (let i = 0; i < 160; i++) {
    state = stepSpiralTowerSimulation(state, steps, 0.02);
    seenDownSteps.add(state.character.currentStep);
    if (state.character.animState === 'pushed_back') {
      sawPushedBackAnim = true;
    }
    if (!state.character.flightActive && state.character.currentStep === 5) {
      break;
    }
  }

  assert.equal(sawPushedBackAnim, true, 'Negative gift must play pushed_back animation');
  assert.equal(state.character.currentStep, 5, 'Vento must push character smoothly down from Step 11 to Step 5');
  assert.ok(seenDownSteps.size >= 5, `Negative push must descend step-by-step (saw ${seenDownSteps.size})`);
});

test('Every adjacent platform has a distinctly different color hue across all 1,000 steps', () => {
  for (let i = 0; i < 999; i++) {
    const c1 = getDistinctStepColorHsl(i);
    const c2 = getDistinctStepColorHsl(i + 1);
    const rawDiff = Math.abs(c1.h - c2.h);
    const circularDiff = Math.min(rawDiff, 1 - rawDiff);
    assert.ok(
      circularDiff > 0.3,
      `Steps ${i + 1} and ${i + 2} must have clearly distinct hues (diff=${circularDiff.toFixed(3)})`,
    );
  }
});

test('Forward jump follows a strictly straight ballistic line along the platform tangent without curving toward the next step', () => {
  const steps = generateSpiralTowerSteps(DEFAULT_SPIRAL_TOWER_CONFIG);
  let state = createInitialSimulationState(steps, DEFAULT_SPIRAL_TOWER_CONFIG, 0);

  const step1 = steps[0]; // angleRad = 0 -> tangent is strictly along +Z (x = 18.0 stays constant)
  const step2 = steps[1]; // curves inward to x = 17.30

  // Jump straight forward (moveZ = 1, moveX = 0)
  state = stepSpiralTowerSimulation(state, steps, 0.02, {
    moveX: 0,
    moveZ: 1,
    jumpPressed: true,
  });

  assert.equal(state.character.grounded, false, 'Character must be airborne after jump');

  let maxLateralDeviation = 0;
  for (let i = 0; i < 60; i++) {
    state = stepSpiralTowerSimulation(state, steps, 0.02, { moveX: 0, moveZ: 1 });
    const dxFromStraightLine = Math.abs(state.character.x - step1.x);
    if (dxFromStraightLine > maxLateralDeviation) {
      maxLateralDeviation = dxFromStraightLine;
    }
    if (state.character.grounded) {
      break;
    }
  }

  assert.equal(state.character.grounded, true, 'Character must land cleanly on Step 2');
  assert.equal(state.character.currentStep, 2, 'Straight forward jump must still reach wide Step 2');
  assert.ok(
    maxLateralDeviation < 0.001,
    `Straight jump must NOT curve inward toward Step 2 center (step1.x=${step1.x.toFixed(3)}, step2.x=${step2.x.toFixed(3)}, maxDeviation=${maxLateralDeviation.toFixed(5)})`,
  );
});

test('Official TikTok catalog gifts bind to Hero (6) and Villain (6) rules with exact giftId & requiredQuantity (e.g. 5x)', () => {
  assert.equal(MAX_TOWER_GIFTS_PER_SIDE, 6);

  const catalog = [
    { id: 5655, name: 'Rose', diamond_count: 1, imageUrl: 'https://p16-webcast.tiktokcdn.com/rose.webp' },
    { id: 5269, name: 'TikTok', diamond_count: 1, imageUrl: 'https://p16-webcast.tiktokcdn.com/tiktok.webp' },
    { id: 9072, name: 'TikTok Universe', diamond_count: 44999, imageUrl: 'https://p16-webcast.tiktokcdn.com/uni.webp' },
    { id: 6784, name: 'Cake Slice', diamond_count: 1, imageUrl: 'https://p16-webcast.tiktokcdn.com/cake.webp' },
    { id: 8582, name: 'TikTok Stars', diamond_count: 39999, imageUrl: 'https://p16-webcast.tiktokcdn.com/stars.webp' },
    { id: 1001, name: 'Ice Cream', diamond_count: 1, imageUrl: 'https://p16-webcast.tiktokcdn.com/ice.webp' },
    { id: 1002, name: 'Ghost', diamond_count: 5, imageUrl: 'https://p16-webcast.tiktokcdn.com/ghost.webp' },
    { id: 1003, name: 'Panda', diamond_count: 5, imageUrl: 'https://p16-webcast.tiktokcdn.com/panda.webp' },
    { id: 1004, name: 'Bomb', diamond_count: 10, imageUrl: 'https://p16-webcast.tiktokcdn.com/bomb.webp' },
    { id: 1005, name: 'Dragon', diamond_count: 20, imageUrl: 'https://p16-webcast.tiktokcdn.com/dragon.webp' },
  ];

  const hydrated = hydrateDefaultRuleIconsFromCatalog(DEFAULT_GIFT_EFFECT_RULES, catalog);
  const heroRules = hydrated.filter((r) => r.polarity === 'positive');
  const villainRules = hydrated.filter((r) => r.polarity === 'negative');
  assert.equal(heroRules.length, 6);
  assert.equal(villainRules.length, 6);
  assert.ok(hydrated.every((r) => Boolean(r.selectedGiftImageUrl)), 'All 12 default slots must receive official catalog icons');

  // Customize a Villain rule with requiredQuantity = 5x and exact unique catalog giftId = 7777
  const customRules = hydrated.map((r) =>
    r.id === 'rule-vento'
      ? {
          ...r,
          selectedGiftId: 7777,
          selectedGiftName: 'Perfume',
          selectedGiftImageUrl: 'https://p16-webcast.tiktokcdn.com/perfume.webp',
          giftNameMatcher: 'Perfume',
          requiredQuantity: 5,
        }
      : r,
  );

  // Sending 4x Perfume does not meet 5x threshold (and must NOT fall through to another rule)
  const tooFew = matchTikTokGiftToRule(
    { giftId: 7777, giftName: 'Perfume', diamondCount: 80, repeatCount: 4 },
    customRules,
  );
  assert.equal(tooFew, null);

  // Sending 5x Perfume triggers Villain rule with 1 stack
  const exactFive = matchTikTokGiftToRule(
    { giftId: 7777, giftName: 'Perfume', diamondCount: 100, repeatCount: 5 },
    customRules,
  );
  assert.ok(exactFive);
  assert.equal(exactFive.rule.id, 'rule-vento');
  assert.equal(exactFive.rule.polarity, 'negative');
  assert.equal(exactFive.stacks, 1);

  // Sending 10x Perfume triggers Villain rule with 2 stacks
  const tenUnits = matchTikTokGiftToRule(
    { giftId: 7777, giftName: 'Perfume', diamondCount: 200, repeatCount: 10 },
    customRules,
  );
  assert.ok(tenUnits);
  assert.equal(tenUnits.stacks, 2);
});

test('Platforms start unvisited (cement) except Step 1, turn visited only when stepped on, and reset on match restart', () => {
  const steps = generateSpiralTowerSteps(DEFAULT_SPIRAL_TOWER_CONFIG);
  let state = createInitialSimulationState(steps, DEFAULT_SPIRAL_TOWER_CONFIG, 0);

  assert.deepEqual(state.visitedSteps, [1], 'Only Step 1 starts visited/colored');

  // Jump forward onto Step 2
  state = stepSpiralTowerSimulation(state, steps, 0.02, {
    moveX: 0,
    moveZ: 1,
    jumpPressed: true,
  });
  for (let i = 0; i < 60; i++) {
    state = stepSpiralTowerSimulation(state, steps, 0.02, { moveX: 0, moveZ: 1 });
    if (state.character.grounded && state.character.currentStep === 2) {
      break;
    }
  }

  assert.equal(state.character.currentStep, 2);
  assert.ok(state.visitedSteps.includes(1));
  assert.ok(state.visitedSteps.includes(2), 'Step 2 must be marked visited once character steps on it');
  assert.equal(state.visitedSteps.includes(3), false, 'Step 3 must remain unvisited/concrete');

  // Restart match -> resets visitedSteps back to [1]
  state = restartSpiralTowerMatch(state, steps);
  assert.deepEqual(state.visitedSteps, [1], 'Match restart must reset all platforms above Step 1 back to concrete');
});

test('Walking sideways toward both left and right lateral platform edges encounters zero invisible barrier or edge re-snap', () => {
  const steps = generateSpiralTowerSteps(DEFAULT_SPIRAL_TOWER_CONFIG);

  for (const dir of [-1, 1] as const) {
    let state = createInitialSimulationState(steps, DEFAULT_SPIRAL_TOWER_CONFIG, 0);
    const step1 = steps[0];
    let leftGroundFrame = -1;
    let reSnappedAfterLeaving = false;

    for (let i = 0; i < 60; i++) {
      const prevGrounded = state.character.grounded;
      state = stepSpiralTowerSimulation(state, steps, 0.02, { moveX: dir, moveZ: 0 });
      if (prevGrounded && !state.character.grounded && leftGroundFrame === -1) {
        leftGroundFrame = i;
      }
      // In the first 8 frames after walking off the lateral edge, character must keep falling freely (never re-snap onto Step 1)
      if (leftGroundFrame !== -1 && i > leftGroundFrame && i <= leftGroundFrame + 8) {
        if (state.character.grounded && state.character.y === step1.y) {
          reSnappedAfterLeaving = true;
        }
      }
    }

    assert.ok(leftGroundFrame > 0 && leftGroundFrame < 45, `Character must smoothly walk off lateral edge (dir=${dir})`);
    assert.equal(
      reSnappedAfterLeaving,
      false,
      `Character must not hit an invisible lateral barrier or re-snap after crossing edge (dir=${dir})`,
    );
  }
});

test('Custom user-defined stepDelta climbs and descends by the exact configured number of steps', () => {
  const steps = generateSpiralTowerSteps(DEFAULT_SPIRAL_TOWER_CONFIG);
  let state = createInitialSimulationState(steps, DEFAULT_SPIRAL_TOWER_CONFIG, 0);

  // Hero gift configured to climb +12 steps
  state.giftQueue.push({
    queueId: 'q-custom-up',
    eventId: 'evt-custom-up',
    senderUniqueId: 'hero1',
    senderNickname: 'Hero',
    senderAvatarUrl: null,
    giftName: 'Rosa',
    giftImageUrl: null,
    repeatCount: 5,
    diamondCount: 5,
    effectType: 'impulso',
    effectLabel: 'Subir +12 degraus',
    polarity: 'positive',
    stepDelta: 12,
    intensity: 1,
    durationSec: 0,
    stacks: 1,
    createdAt: Date.now(),
  });

  for (let i = 0; i < 200; i++) {
    state = stepSpiralTowerSimulation(state, steps, 0.02);
    if (!state.character.flightActive && state.character.currentStep === 13) break;
  }
  assert.equal(state.character.currentStep, 13, 'Custom +12 climb from Step 1 must reach Step 13');
  assert.ok(state.visitedSteps.includes(13));

  // Villain gift configured to descend -7 steps
  state.giftQueue.push({
    queueId: 'q-custom-down',
    eventId: 'evt-custom-down',
    senderUniqueId: 'villain1',
    senderNickname: 'Villain',
    senderAvatarUrl: null,
    giftName: 'Gelo',
    giftImageUrl: null,
    repeatCount: 3,
    diamondCount: 15,
    effectType: 'escorregao',
    effectLabel: 'Descer -7 degraus',
    polarity: 'negative',
    stepDelta: 7,
    intensity: 1,
    durationSec: 0,
    stacks: 1,
    createdAt: Date.now(),
  });

  for (let i = 0; i < 200; i++) {
    state = stepSpiralTowerSimulation(state, steps, 0.02);
    if (!state.character.flightActive && state.character.currentStep === 6) break;
  }
  assert.equal(state.character.currentStep, 6, 'Custom -7 descend from Step 13 must reach Step 6');
});

test('computeTowerPowerBar computes balanced 50/50 at 0x0 and exact Hero vs Villain value shares', () => {
  const neutral = computeTowerPowerBar(0, 0);
  assert.equal(neutral.heroPct, 50);
  assert.equal(neutral.villainPct, 50);
  assert.equal(neutral.leader, 'tie');

  const heroLeads = computeTowerPowerBar(300, 100);
  assert.equal(heroLeads.heroPct, 75);
  assert.equal(heroLeads.villainPct, 25);
  assert.equal(heroLeads.totalPower, 400);
  assert.equal(heroLeads.leader, 'hero');

  const villainLeads = computeTowerPowerBar(100, 900);
  assert.equal(villainLeads.heroPct, 10);
  assert.equal(villainLeads.villainPct, 90);
  assert.equal(villainLeads.leader, 'villain');
});

test('Round power bar accumulates Hero vs Villain gift values and round scoreboard updates cleanly per round', () => {
  const steps = generateSpiralTowerSteps(DEFAULT_SPIRAL_TOWER_CONFIG);
  let state = createInitialSimulationState(steps, DEFAULT_SPIRAL_TOWER_CONFIG, 0);

  state.giftQueue.push({
    queueId: 'q-r1-hero',
    eventId: 'evt-r1-hero',
    senderUniqueId: 'h1',
    senderNickname: 'HeroFan',
    senderAvatarUrl: null,
    giftName: 'Coração',
    giftImageUrl: null,
    repeatCount: 1,
    diamondCount: 50,
    effectType: 'superpulo',
    effectLabel: 'Subir +5 degraus',
    polarity: 'positive',
    stepDelta: 5,
    intensity: 1,
    durationSec: 0,
    stacks: 1,
    createdAt: Date.now(),
  });
  state = stepSpiralTowerSimulation(state, steps, 0.02);
  assert.equal(state.roundHeroPower, 50);
  assert.equal(state.roundVillainPower, 0);

  for (let i = 0; i < 120; i++) {
    state = stepSpiralTowerSimulation(state, steps, 0.02);
    if (!state.character.flightActive) break;
  }

  state.giftQueue.push({
    queueId: 'q-r1-villain',
    eventId: 'evt-r1-villain',
    senderUniqueId: 'v1',
    senderNickname: 'VillainFan',
    senderAvatarUrl: null,
    giftName: 'Tempestade',
    giftImageUrl: null,
    repeatCount: 1,
    diamondCount: 150,
    effectType: 'tempestade',
    effectLabel: 'Descer -5 degraus',
    polarity: 'negative',
    stepDelta: 5,
    intensity: 1,
    durationSec: 0,
    stacks: 1,
    createdAt: Date.now(),
  });
  state = stepSpiralTowerSimulation(state, steps, 0.02);
  assert.equal(state.roundHeroPower, 50);
  assert.equal(state.roundVillainPower, 150);

  state = resolveSpiralTowerRound(state, steps);
  assert.equal(state.villainRoundWins, 1);
  assert.equal(state.heroRoundWins, 0);
  assert.equal(state.lastRoundWinner, 'villain');
  assert.equal(state.roundNumber, 2);
  assert.equal(state.roundHeroPower, 0);
  assert.equal(state.roundVillainPower, 0);
  assert.equal(state.character.currentStep, 1);

  const summit = steps[1999];
  state.character.currentStep = 2000;
  state.character.x = summit.x;
  state.character.y = summit.y;
  state.character.z = summit.z;
  state.matchState = 'NO_TOPO';
  for (let i = 0; i < 220; i++) {
    state = stepSpiralTowerSimulation(state, steps, 0.05);
  }
  assert.equal(state.matchState, 'VITORIA');
  assert.equal(state.heroRoundWins, 1);
  assert.equal(state.villainRoundWins, 1);
  assert.equal(state.lastRoundWinner, 'hero');

  state = resetSpiralTowerScoreboard(state);
  assert.equal(state.heroRoundWins, 0);
  assert.equal(state.villainRoundWins, 0);
  assert.equal(state.roundNumber, 1);
  assert.equal(state.roundHeroPower, 0);
  assert.equal(state.roundVillainPower, 0);
});

test('resolveGiftComboDelta tracks streakable TikTok combos incrementally without double-counting or dropping packets', () => {
  let tracker: GiftComboTrackerState = {};
  const baseTs = 1_700_000_000_000;

  // Packet 1: repeatCount 1 (in progress)
  const p1 = resolveGiftComboDelta(tracker, {
    senderUniqueId: 'viewer_combo',
    giftId: 5655,
    giftName: 'Rose',
    giftType: 1,
    groupId: 'grp-100',
    repeatCount: 1,
    repeatEnd: false,
    diamondCount: 1,
    unitDiamonds: 1,
    timestamp: baseTs,
  });
  tracker = p1.nextTracker;
  assert.equal(p1.deltaCount, 1);
  assert.equal(p1.deltaDiamonds, 1);

  // Packet 2: repeatCount jumps to 4 (in progress) -> delta must be strictly +3
  const p2 = resolveGiftComboDelta(tracker, {
    senderUniqueId: 'viewer_combo',
    giftId: 5655,
    giftName: 'Rose',
    giftType: 1,
    groupId: 'grp-100',
    repeatCount: 4,
    repeatEnd: false,
    diamondCount: 4,
    unitDiamonds: 1,
    timestamp: baseTs + 400,
  });
  tracker = p2.nextTracker;
  assert.equal(p2.deltaCount, 3);
  assert.equal(p2.deltaDiamonds, 3);

  // Packet 3: final packet repeatEnd: true at same repeatCount 4 -> delta must be 0 (NO double-count!)
  const p3 = resolveGiftComboDelta(tracker, {
    senderUniqueId: 'viewer_combo',
    giftId: 5655,
    giftName: 'Rose',
    giftType: 1,
    groupId: 'grp-100',
    repeatCount: 4,
    repeatEnd: true,
    diamondCount: 4,
    unitDiamonds: 1,
    timestamp: baseTs + 900,
  });
  tracker = p3.nextTracker;
  assert.equal(p3.deltaCount, 0);
  assert.equal(p3.deltaDiamonds, 0);

  // Packet 4: brand-new combo from same user starts cleanly at delta 2
  const p4 = resolveGiftComboDelta(tracker, {
    senderUniqueId: 'viewer_combo',
    giftId: 5655,
    giftName: 'Rose',
    giftType: 1,
    groupId: 'grp-101',
    repeatCount: 2,
    repeatEnd: true,
    diamondCount: 2,
    unitDiamonds: 1,
    timestamp: baseTs + 2000,
  });
  assert.equal(p4.deltaCount, 2);
  assert.equal(p4.deltaDiamonds, 2);
  assert.equal(p1.deltaCount + p2.deltaCount + p3.deltaCount + p4.deltaCount, 6);
});

test('accumulateGiftRuleTrigger carries over partial combo remainders and never caps large combos at 10 stacks', () => {
  const rule = { id: 'rule-rose', requiredQuantity: 3 };
  let progress: Record<string, number> = {};

  // Send 2 Roses -> 0 triggers yet, 2 carried over
  const a1 = accumulateGiftRuleTrigger(progress, rule, 2);
  progress = a1.nextProgressByRule;
  assert.equal(a1.triggers, 0);
  assert.equal(a1.remainder, 2);

  // Send 2 more Roses -> 4 total -> 1 trigger + 1 carried over
  const a2 = accumulateGiftRuleTrigger(progress, rule, 2);
  progress = a2.nextProgressByRule;
  assert.equal(a2.triggers, 1);
  assert.equal(a2.remainder, 1);

  // Send 2 more Roses -> 3 total -> 1 trigger + 0 remainder
  const a3 = accumulateGiftRuleTrigger(progress, rule, 2);
  progress = a3.nextProgressByRule;
  assert.equal(a3.triggers, 1);
  assert.equal(a3.remainder, 0);

  // Large 45x combo on requiredQuantity=1 must produce exact 45 triggers (no arbitrary cap at 10)
  const bigRule = { id: 'rule-big', requiredQuantity: 1 };
  const aBig = accumulateGiftRuleTrigger({}, bigRule, 45);
  assert.equal(aBig.triggers, 45);
  assert.equal(aBig.remainder, 0);
});

test('enqueueOrCoalesceGiftAction merges rapid back-to-back combo chunks from the same sender and rule', () => {
  const now = Date.now();
  const q1 = enqueueOrCoalesceGiftAction([], {
    queueId: 'q-1',
    eventId: 'e-1',
    ruleId: 'rule-turbo',
    senderUniqueId: 'fan_maria',
    senderNickname: 'Maria',
    senderAvatarUrl: null,
    giftName: 'Rose',
    giftImageUrl: null,
    repeatCount: 2,
    diamondCount: 2,
    effectType: 'turbo',
    effectLabel: 'Subir +2 degraus',
    polarity: 'positive',
    stepDelta: 1,
    intensity: 1,
    durationSec: 0,
    stacks: 2,
    createdAt: now,
  });

  const q2 = enqueueOrCoalesceGiftAction(q1, {
    queueId: 'q-2',
    eventId: 'e-2',
    ruleId: 'rule-turbo',
    senderUniqueId: 'fan_maria',
    senderNickname: 'Maria',
    senderAvatarUrl: null,
    giftName: 'Rose',
    giftImageUrl: null,
    repeatCount: 3,
    diamondCount: 3,
    effectType: 'turbo',
    effectLabel: 'Subir +3 degraus',
    polarity: 'positive',
    stepDelta: 1,
    intensity: 1,
    durationSec: 0,
    stacks: 3,
    createdAt: now + 350,
  });

  assert.equal(q2.length, 1, 'Same sender & rule combo chunks should coalesce into one smooth action');
  assert.equal(q2[0].stacks, 5);
  assert.equal(q2[0].repeatCount, 5);
  assert.equal(q2[0].diamondCount, 5);
  assert.equal(q2[0].effectLabel, 'Subir +5 degraus');
});

test('DEFAULT_GIFT_EFFECT_RULES pins 12 official TikTok gifts (6 Villain + 6 Hero) scaled for 2,000 steps with strictly increasing steps-per-coin yield', () => {
  const villains = DEFAULT_GIFT_EFFECT_RULES.filter((r) => r.polarity === 'negative');
  const heroes = DEFAULT_GIFT_EFFECT_RULES.filter((r) => r.polarity === 'positive');

  assert.equal(villains.length, 6);
  assert.equal(heroes.length, 6);

  assert.deepEqual(
    villains.map((r) => ({
      id: r.selectedGiftId,
      name: r.selectedGiftName,
      qty: r.requiredQuantity,
      coins: r.minDiamonds,
      stepDelta: r.stepDelta,
    })),
    [
      { id: 6064, name: 'GG', qty: 5, coins: 1, stepDelta: 30 },
      { id: 835936, name: 'Coconut Drink', qty: 1, coins: 5, stepDelta: 40 },
      { id: 8913, name: 'Rosa', qty: 1, coins: 10, stepDelta: 90 },
      { id: 5879, name: 'Doughnut', qty: 1, coins: 30, stepDelta: 280 },
      { id: 6427, name: 'Hat and Mustache', qty: 1, coins: 99, stepDelta: 960 },
      { id: 11177, name: 'Coffee Magic', qty: 1, coins: 199, stepDelta: 2000 },
    ],
  );

  assert.deepEqual(
    heroes.map((r) => ({
      id: r.selectedGiftId,
      name: r.selectedGiftName,
      qty: r.requiredQuantity,
      coins: r.minDiamonds,
      stepDelta: r.stepDelta,
    })),
    [
      { id: 5655, name: 'Rose', qty: 5, coins: 1, stepDelta: 30 },
      { id: 5487, name: 'Finger Heart', qty: 1, coins: 5, stepDelta: 40 },
      { id: 6560, name: 'Tiny Diny', qty: 1, coins: 10, stepDelta: 90 },
      { id: 14488, name: 'Capybara', qty: 1, coins: 30, stepDelta: 280 },
      { id: 6104, name: 'Cap', qty: 1, coins: 99, stepDelta: 960 },
      { id: 5794, name: 'Coconut', qty: 1, coins: 199, stepDelta: 2000 },
    ],
  );

  // Verify strictly increasing steps-per-coin efficiency across every tier on both sides
  for (const side of [villains, heroes]) {
    let prevYield = 0;
    for (const rule of side) {
      const totalCoins = rule.minDiamonds * rule.requiredQuantity;
      const stepsPerCoin = rule.stepDelta / totalCoins;
      assert.ok(
        stepsPerCoin > prevYield,
        `${rule.selectedGiftName} yield (${stepsPerCoin.toFixed(2)}/coin) must be strictly greater than previous tier (${prevYield.toFixed(2)}/coin)`,
      );
      prevYield = stepsPerCoin;
    }
  }

  assert.ok(
    DEFAULT_GIFT_EFFECT_RULES.every(
      (r) => typeof r.selectedGiftImageUrl === 'string' && r.selectedGiftImageUrl.startsWith('https://'),
    ),
    'All 12 default gifts must have valid official image URLs',
  );

  // Critical collision check: Coconut (+2,000 Hero) vs Coconut Drink (-40 Villain) must NEVER collide
  const cocoById = matchTikTokGiftToRule(
    { giftId: 5794, giftName: 'Coconut', diamondCount: 199, repeatCount: 1 },
    DEFAULT_GIFT_EFFECT_RULES,
  );
  assert.equal(cocoById?.rule.id, 'rule-coco');
  assert.equal(cocoById?.rule.polarity, 'positive');
  assert.equal(cocoById?.rule.stepDelta, 2000);

  const cocoByName = matchTikTokGiftToRule(
    { giftName: 'Coconut', diamondCount: 199, repeatCount: 1 },
    DEFAULT_GIFT_EFFECT_RULES,
  );
  assert.equal(cocoByName?.rule.id, 'rule-coco');

  const cocoDrinkByName = matchTikTokGiftToRule(
    { giftName: 'Coconut Drink', diamondCount: 5, repeatCount: 1 },
    DEFAULT_GIFT_EFFECT_RULES,
  );
  assert.equal(cocoDrinkByName?.rule.id, 'rule-peso');
  assert.equal(cocoDrinkByName?.rule.polarity, 'negative');
  assert.equal(cocoDrinkByName?.rule.stepDelta, 40);

  const coffeeMagic = matchTikTokGiftToRule(
    { giftId: 11177, giftName: 'Coffee Magic', diamondCount: 199, repeatCount: 1 },
    DEFAULT_GIFT_EFFECT_RULES,
  );
  assert.equal(coffeeMagic?.rule.id, 'rule-cafe-magico');
  assert.equal(coffeeMagic?.rule.polarity, 'negative');
  assert.equal(coffeeMagic?.rule.stepDelta, 2000);
});

test('Returning downward to a previous platform strips the color of higher platforms (both manual backtrack and Villain push-back)', () => {
  const steps = generateSpiralTowerSteps(DEFAULT_SPIRAL_TOWER_CONFIG);
  let state = createInitialSimulationState(steps, DEFAULT_SPIRAL_TOWER_CONFIG, 0);

  // Climb from Step 1 -> Step 2 manually
  state = stepSpiralTowerSimulation(state, steps, 0.02, {
    moveX: 0,
    moveZ: 1,
    jumpPressed: true,
  });
  for (let i = 0; i < 60; i++) {
    state = stepSpiralTowerSimulation(state, steps, 0.02, { moveX: 0, moveZ: 1 });
    if (state.character.grounded && state.character.currentStep === 2) break;
  }
  assert.equal(state.character.currentStep, 2);
  assert.ok(state.visitedSteps.includes(2), 'Step 2 should be colored after stepping on it');

  // Jump backward from Step 2 -> Step 1
  state = stepSpiralTowerSimulation(state, steps, 0.02, {
    moveX: 0,
    moveZ: -1,
    jumpPressed: true,
  });
  for (let i = 0; i < 80; i++) {
    state = stepSpiralTowerSimulation(state, steps, 0.02, { moveX: 0, moveZ: -1 });
    if (state.character.grounded && state.character.currentStep === 1) break;
  }
  assert.equal(state.character.currentStep, 1);
  assert.equal(
    state.visitedSteps.includes(2),
    false,
    'Returning back to Step 1 must remove the color from Step 2 as if never passed',
  );
  assert.ok(state.visitedSteps.includes(1));

  // Push up to Step 11 via Hero gift -> Steps 1..11 become colored
  state.giftQueue.push({
    queueId: 'q-up-10',
    eventId: 'evt-up-10',
    senderUniqueId: 'h1',
    senderNickname: 'Hero',
    senderAvatarUrl: null,
    giftName: 'Rose',
    giftImageUrl: null,
    repeatCount: 1,
    diamondCount: 1,
    effectType: 'impulso',
    effectLabel: 'Subir +10 degraus',
    polarity: 'positive',
    stepDelta: 10,
    intensity: 1,
    durationSec: 0,
    stacks: 1,
    createdAt: Date.now(),
  });
  for (let i = 0; i < 200; i++) {
    state = stepSpiralTowerSimulation(state, steps, 0.02);
    if (!state.character.flightActive && state.character.currentStep === 11) break;
  }
  assert.equal(state.character.currentStep, 11);
  assert.ok(state.visitedSteps.includes(11));
  assert.ok(state.visitedSteps.includes(8));

  // Villain pushes back -5 steps to Step 6 -> Steps 7..11 must all lose their color!
  state.giftQueue.push({
    queueId: 'q-down-5',
    eventId: 'evt-down-5',
    senderUniqueId: 'v1',
    senderNickname: 'Villain',
    senderAvatarUrl: null,
    giftName: 'GG',
    giftImageUrl: null,
    repeatCount: 1,
    diamondCount: 1,
    effectType: 'escorregao',
    effectLabel: 'Descer -5 degraus',
    polarity: 'negative',
    stepDelta: 5,
    intensity: 1,
    durationSec: 0,
    stacks: 1,
    createdAt: Date.now(),
  });
  for (let i = 0; i < 200; i++) {
    state = stepSpiralTowerSimulation(state, steps, 0.02);
    if (!state.character.flightActive && state.character.currentStep === 6) break;
  }
  assert.equal(state.character.currentStep, 6);
  assert.ok(state.visitedSteps.includes(6), 'Current platform (Step 6) stays colored');
  for (let s = 7; s <= 11; s++) {
    assert.equal(
      state.visitedSteps.includes(s),
      false,
      `Higher platform Step ${s} must lose its color when pushed back to Step 6`,
    );
  }
});

test('New follower pushes character down -20 steps (no shield protection) and live share boosts character up +20 steps', () => {
  const store = useSpiralTowerStore.getState();
  store.restartMatch();
  store.setCharacterStepDirect(60);
  assert.equal(useSpiralTowerStore.getState().currentStep, 60);

  // 1. New follower arrives -> Villain action (-20 steps), NO follower shield activated!
  const followAction = store.ingestTikTokFollowerEvent({
    eventId: 'evt-follow-villain-1',
    uniqueId: 'seg_ana',
    nickname: 'Ana',
    avatarUrl: 'https://p16-sign-va.tiktokcdn.com/avatar-ana.jpeg',
    timestamp: Date.now(),
  });
  assert.ok(followAction);
  assert.equal(followAction.polarity, 'negative');
  assert.equal(followAction.stepDelta, 20);
  assert.equal(followAction.effectType, 'novo_seguidor');

  // Duplicate eventId must be ignored
  assert.equal(
    store.ingestTikTokFollowerEvent({
      eventId: 'evt-follow-villain-1',
      uniqueId: 'seg_ana',
      nickname: 'Ana',
      avatarUrl: 'https://p16-sign-va.tiktokcdn.com/avatar-ana.jpeg',
      timestamp: Date.now() + 50,
    }),
    null,
  );

  for (let i = 0; i < 160; i++) {
    store.tickSimulation(0.02);
    const cur = useSpiralTowerStore.getState();
    if (!cur.character.flightActive && cur.currentStep === 40) break;
  }

  let updated = useSpiralTowerStore.getState();
  assert.equal(updated.followerShield.active, false, 'Old follower shield protection must be disabled');
  assert.equal(updated.currentStep, 40, 'New follower must push character down strictly -20 steps (60 -> 40)');
  assert.equal(updated.lastBannerGift?.senderNickname, 'Ana');
  assert.equal(updated.lastBannerGift?.senderAvatarUrl, 'https://p16-sign-va.tiktokcdn.com/avatar-ana.jpeg');

  // 2. Subsequent Villain gift (5x GG -> -30 steps: 40 -> 10) works immediately (NEVER blocked by any shield!)
  store.ingestTikTokGiftEvent({
    eventId: 'evt-unblocked-villain-1',
    senderUniqueId: 'vilao_x',
    senderNickname: 'Vilão X',
    senderAvatarUrl: null,
    giftId: 6064,
    giftName: 'GG',
    giftImageUrl: null,
    repeatCount: 5,
    diamondCount: 5,
    timestamp: Date.now() + 100,
  });
  for (let i = 0; i < 200; i++) {
    store.tickSimulation(0.02);
    const cur = useSpiralTowerStore.getState();
    if (!cur.character.flightActive && cur.currentStep === 10) break;
  }
  updated = useSpiralTowerStore.getState();
  assert.equal(updated.currentStep, 10, '5x GG Villain gift must push character down -30 steps (40 -> 10) immediately');
  assert.equal(updated.lastBlockedVillain, null);

  // 3. Viewer shares the live -> Hero boost (+20 steps: 10 -> 30)
  const shareAction = store.ingestTikTokShareEvent({
    eventId: 'evt-share-hero-1',
    uniqueId: 'comp_carlos',
    nickname: 'Carlos',
    avatarUrl: 'https://p16-sign-va.tiktokcdn.com/avatar-carlos.jpeg',
    timestamp: Date.now() + 200,
  });
  assert.ok(shareAction);
  assert.equal(shareAction.polarity, 'positive');
  assert.equal(shareAction.stepDelta, 20);
  assert.equal(shareAction.effectType, 'compartilhar_live');

  // Duplicate share eventId must be ignored
  assert.equal(
    store.ingestTikTokShareEvent({
      eventId: 'evt-share-hero-1',
      uniqueId: 'comp_carlos',
      nickname: 'Carlos',
      avatarUrl: 'https://p16-sign-va.tiktokcdn.com/avatar-carlos.jpeg',
      timestamp: Date.now() + 250,
    }),
    null,
  );

  for (let i = 0; i < 160; i++) {
    store.tickSimulation(0.02);
    const cur = useSpiralTowerStore.getState();
    if (!cur.character.flightActive && cur.currentStep === 30) break;
  }

  updated = useSpiralTowerStore.getState();
  assert.equal(updated.currentStep, 30, 'Live share must boost character up strictly +20 steps (10 -> 30)');
  assert.equal(updated.lastBannerGift?.senderNickname, 'Carlos');
  assert.equal(updated.lastBannerGift?.senderAvatarUrl, 'https://p16-sign-va.tiktokcdn.com/avatar-carlos.jpeg');
});

test('resolveGiftComboDelta ignores protobuf default groupId "0" and never drops consecutive non-streakable gifts', () => {
  let tracker: GiftComboTrackerState = {};
  const baseTs = 1_700_000_000_000;

  // User A sends streakable Rose with groupId="0"
  const a1 = resolveGiftComboDelta(tracker, {
    senderUniqueId: 'user_a',
    giftId: 5655,
    giftName: 'Rose',
    giftType: 1,
    groupId: '0',
    repeatCount: 5,
    repeatEnd: false,
    diamondCount: 5,
    unitDiamonds: 1,
    timestamp: baseTs,
  });
  tracker = a1.nextTracker;
  assert.equal(a1.deltaCount, 5);

  // User B sends streakable Rose also with groupId="0" at repeatCount=1 -> MUST NOT collide with User A!
  const b1 = resolveGiftComboDelta(tracker, {
    senderUniqueId: 'user_b',
    giftId: 5655,
    giftName: 'Rose',
    giftType: 1,
    groupId: '0',
    repeatCount: 1,
    repeatEnd: false,
    diamondCount: 1,
    unitDiamonds: 1,
    timestamp: baseTs + 100,
  });
  tracker = b1.nextTracker;
  assert.equal(b1.deltaCount, 1, 'Protobuf default groupId "0" must never collide across different users');

  // Same user sends two consecutive non-streakable Lions (giftType: 0) even if repeatEnd is false
  const lion1 = resolveGiftComboDelta(tracker, {
    senderUniqueId: 'vip_fan',
    giftId: 6369,
    giftName: 'Lion',
    giftType: 0,
    groupId: '0',
    repeatCount: 1,
    repeatEnd: false,
    diamondCount: 29999,
    unitDiamonds: 29999,
    timestamp: baseTs + 200,
  });
  tracker = lion1.nextTracker;
  assert.equal(lion1.deltaCount, 1);

  const lion2 = resolveGiftComboDelta(tracker, {
    senderUniqueId: 'vip_fan',
    giftId: 6369,
    giftName: 'Lion',
    giftType: 0,
    groupId: '0',
    repeatCount: 1,
    repeatEnd: false,
    diamondCount: 29999,
    unitDiamonds: 29999,
    timestamp: baseTs + 600,
  });
  assert.equal(lion2.deltaCount, 1, 'Consecutive non-streakable gifts must never be dropped as duplicate combo packets');
  assert.equal(lion2.deltaDiamonds, 29999);
});

test('Character performs a somersault (mortal) jump ONLY when both directional movement and jump are active, and a simple jump when stationary', () => {
  const steps = generateSpiralTowerSteps(DEFAULT_SPIRAL_TOWER_CONFIG);
  let state = createInitialSimulationState(steps, DEFAULT_SPIRAL_TOWER_CONFIG, 0);

  // 1. Stationary jump (jumpPressed: true, moveX: 0, moveZ: 0) -> simple jump (isSomersaultJump === false)
  state = stepSpiralTowerSimulation(state, steps, 0.02, {
    moveX: 0,
    moveZ: 0,
    jumpPressed: true,
  });
  assert.equal(state.character.grounded, false, 'Character must be airborne after stationary jump');
  assert.equal(
    state.character.isSomersaultJump,
    false,
    'Stationary jump without movement must be a simple jump (NOT a somersault/mortal)',
  );

  // Land back on Step 1
  for (let i = 0; i < 65; i++) {
    state = stepSpiralTowerSimulation(state, steps, 0.02, { moveX: 0, moveZ: 0 });
    if (state.character.grounded) break;
  }
  assert.equal(state.character.grounded, true);
  assert.equal(state.character.isSomersaultJump, false);

  // 2. Moving + Jump (moveZ: 1, jumpPressed: true) -> somersault ("mortal") jump (isSomersaultJump === true)
  state = stepSpiralTowerSimulation(state, steps, 0.02, {
    moveX: 0,
    moveZ: 1,
    jumpPressed: true,
  });
  assert.equal(state.character.grounded, false, 'Character must be airborne after moving jump');
  assert.equal(
    state.character.isSomersaultJump,
    true,
    'Jumping while moving must activate the 360° somersault (mortal)',
  );
  assert.equal(state.character.somersaultDir, 1, 'Forward moving jump must spin forward (+1)');

  // Land on Step 2 -> isSomersaultJump must reset to false
  for (let i = 0; i < 65; i++) {
    state = stepSpiralTowerSimulation(state, steps, 0.02, { moveX: 0, moveZ: 1 });
    if (state.character.grounded) break;
  }
  assert.equal(state.character.grounded, true);
  assert.equal(state.character.currentStep, 2);
  assert.equal(state.character.isSomersaultJump, false, 'Landing must reset isSomersaultJump to false');

  // 3. Backward moving + Jump (moveZ: -1, jumpPressed: true) -> backward somersault (somersaultDir === -1)
  state = stepSpiralTowerSimulation(state, steps, 0.02, {
    moveX: 0,
    moveZ: -1,
    jumpPressed: true,
  });
  assert.equal(state.character.isSomersaultJump, true);
  assert.equal(state.character.somersaultDir, -1, 'Backward moving jump must spin backward (-1)');

  // 4. Queued social/villain actions preserve user profile photo URLs cleanly on lastBannerGift
  state.giftQueue.push({
    queueId: 'q-photo-villain',
    eventId: 'evt-photo-villain',
    senderUniqueId: 'villain_photo',
    senderNickname: 'VilaoFoto',
    senderAvatarUrl: 'https://p16-sign-va.tiktokcdn.com/avatar-vilao.jpeg',
    giftName: 'GG',
    giftImageUrl: 'https://p16-webcast.tiktokcdn.com/gg.webp',
    repeatCount: 1,
    diamondCount: 1,
    effectType: 'escorregao',
    effectLabel: 'Descer -10 degraus',
    polarity: 'negative',
    stepDelta: 10,
    intensity: 1,
    durationSec: 0,
    stacks: 1,
    createdAt: Date.now(),
  });
  state = stepSpiralTowerSimulation(state, steps, 0.02);
  assert.equal(
    state.lastBannerGift?.senderAvatarUrl,
    'https://p16-sign-va.tiktokcdn.com/avatar-vilao.jpeg',
  );
  assert.equal(state.lastBlockedVillain, null);
});

test('Any gift sent in the live appears in lastBannerGift, but ONLY configured action gifts move the character up or down', () => {
  const store = useSpiralTowerStore.getState();
  store.restartMatch();

  // 1. Send a non-action gift (e.g. "TikTok Universe" / "Ice Cream" not mapped to any Hero or Villain slot)
  store.ingestTikTokGiftEvent({
    eventId: 'evt-non-action-1',
    senderUniqueId: 'viewer_1',
    senderNickname: 'LucasLive',
    senderAvatarUrl: 'https://p16-sign-va.tiktokcdn.com/lucas.jpeg',
    giftId: 99991,
    giftName: 'Ice Cream Cone',
    giftImageUrl: 'https://p16-webcast.tiktokcdn.com/icecream.webp',
    repeatCount: 3,
    diamondCount: 3,
    timestamp: Date.now(),
  });

  for (let i = 0; i < 30; i++) {
    store.tickSimulation(0.02);
  }

  let updated = useSpiralTowerStore.getState();
  assert.ok(updated.lastBannerGift, 'Non-action gift must appear on screen in lastBannerGift');
  assert.equal(updated.lastBannerGift?.giftName, 'Ice Cream Cone');
  assert.equal(updated.lastBannerGift?.senderNickname, 'LucasLive');
  assert.equal(updated.lastBannerGift?.polarity, 'neutral');
  assert.equal(updated.lastBannerGift?.isActionGift, false);
  assert.equal(updated.currentStep, 1, 'Non-action gift must NOT make the character climb or descend');

  // 2. Send a configured Hero action gift (5x "Rose" -> +30 steps)
  store.ingestTikTokGiftEvent({
    eventId: 'evt-action-hero-1',
    senderUniqueId: 'viewer_2',
    senderNickname: 'HeroSender',
    senderAvatarUrl: 'https://p16-sign-va.tiktokcdn.com/hero.jpeg',
    giftId: 5655,
    giftName: 'Rose',
    giftImageUrl: null,
    repeatCount: 5,
    diamondCount: 5,
    timestamp: Date.now() + 100,
  });

  for (let i = 0; i < 200; i++) {
    store.tickSimulation(0.02);
    if (!useSpiralTowerStore.getState().character.flightActive && i > 5) break;
  }

  updated = useSpiralTowerStore.getState();
  assert.equal(updated.lastBannerGift?.giftName, 'Rose');
  assert.equal(updated.lastBannerGift?.polarity, 'positive');
  assert.equal(updated.lastBannerGift?.isActionGift, true);
  assert.equal(updated.currentStep, 31, 'Configured Hero action gift (5x Rose) must move the character up +30 steps');
});

test('Platform 2,000 sits along the spiral circumference ahead of Step 1,999, is directly jumpable, and boosts smoothly onto the summit', () => {
  const steps = generateSpiralTowerSteps(DEFAULT_SPIRAL_TOWER_CONFIG);
  const step1999 = steps[1998];
  const step2000 = steps[1999];

  // 1. Positioned on the same spiral circumference ahead of Step 1,999 (never hidden at 0,0)
  const summitRadiusFromOrigin = Math.hypot(step2000.x, step2000.z);
  assert.ok(
    Math.abs(summitRadiusFromOrigin - DEFAULT_SPIRAL_TOWER_CONFIG.spiralRadius) < 0.05,
    `Platform 2,000 must sit on spiralRadius (${DEFAULT_SPIRAL_TOWER_CONFIG.spiralRadius}m), got ${summitRadiusFromOrigin.toFixed(2)}m`,
  );
  assert.ok(
    step2000.angleRad > step1999.angleRad,
    'Platform 2,000 must continue forward along the spiral ahead of Step 1,999',
  );
  const edgeGap = Math.hypot(step2000.x - step1999.x, step2000.z - step1999.z) - (step1999.depth * 0.5 + step2000.colliderRadius);
  assert.ok(
    edgeGap >= 1.4 && edgeGap <= 2.1,
    `Edge gap from Step 1,999 to Step 2,000 must match normal jumpable separation (got ${edgeGap.toFixed(2)}m)`,
  );

  // 2. Manual straight jump from Step 1,999 lands cleanly on Platform 2,000
  let state = createInitialSimulationState(steps, DEFAULT_SPIRAL_TOWER_CONFIG, 0);
  state.character.currentStep = 1999;
  state.character.targetStep = 1999;
  state.character.fallRecoveryStep = 1999;
  state.character.x = step1999.x;
  state.character.y = step1999.y;
  state.character.z = step1999.z;
  state.character.grounded = true;
  state.visitedSteps = [1, 1999];

  state = stepSpiralTowerSimulation(state, steps, 0.02, {
    moveX: 0,
    moveZ: 1,
    jumpPressed: true,
  });
  for (let i = 0; i < 70; i++) {
    state = stepSpiralTowerSimulation(state, steps, 0.02, { moveX: 0, moveZ: 1 });
    if (state.character.grounded && state.character.currentStep === 2000) break;
  }
  assert.equal(state.character.currentStep, 2000, 'Straight forward jump from Step 1,999 must land on Step 2,000');
  assert.equal(state.character.grounded, true);
  assert.ok(state.visitedSteps.includes(2000), 'Step 2,000 must become visited upon landing');
  assert.equal(state.matchState, 'CONTAGEM_REGRESSIVA', 'Landing on Step 2,000 must start the 10s countdown');

  // 3. Positive gift boost from Step 1,980 -> 2,000 glides strictly along the spiral circumference
  let boostState = createInitialSimulationState(steps, DEFAULT_SPIRAL_TOWER_CONFIG, 0);
  const step1980 = steps[1979];
  boostState.character.currentStep = 1980;
  boostState.character.targetStep = 1980;
  boostState.character.fallRecoveryStep = 1980;
  boostState.character.x = step1980.x;
  boostState.character.y = step1980.y;
  boostState.character.z = step1980.z;
  boostState.character.grounded = true;
  boostState.giftQueue.push({
    queueId: 'q-summit-boost',
    eventId: 'evt-summit-boost',
    senderUniqueId: 'fan_top',
    senderNickname: 'FanTop',
    senderAvatarUrl: null,
    giftName: 'Rose',
    giftImageUrl: null,
    repeatCount: 5,
    diamondCount: 5,
    effectType: 'impulso',
    effectLabel: 'Subir +30 degraus',
    polarity: 'positive',
    stepDelta: 30,
    intensity: 1,
    durationSec: 0,
    stacks: 1,
    createdAt: Date.now(),
  });

  let minRadius = Number.POSITIVE_INFINITY;
  for (let i = 0; i < 200; i++) {
    boostState = stepSpiralTowerSimulation(boostState, steps, 0.02);
    const r = Math.hypot(boostState.character.x, boostState.character.z);
    if (r < minRadius) minRadius = r;
    if (!boostState.character.flightActive && boostState.character.currentStep === 2000) break;
  }
  assert.equal(boostState.character.currentStep, 2000);
  assert.ok(
    minRadius > DEFAULT_SPIRAL_TOWER_CONFIG.spiralRadius - 1.5,
    `Boost to Step 2,000 must follow spiral circumference (minR=${minRadius.toFixed(2)})`,
  );
});

test('resolveHeroGroundShadowState tracks platform top below hero, fades/shrinks with jump altitude, and hides over empty void', () => {
  const steps = generateSpiralTowerSteps(DEFAULT_SPIRAL_TOWER_CONFIG);
  const step1 = steps[0];

  const groundedShadow = resolveHeroGroundShadowState(step1.x, step1.y, step1.z, 1, steps);
  assert.equal(groundedShadow.visible, true);
  assert.ok(Math.abs(groundedShadow.shadowY - (step1.y + 0.022)) < 0.001);
  assert.ok(groundedShadow.scale > 0.95);
  assert.ok(groundedShadow.opacity > 0.45);

  const highJumpShadow = resolveHeroGroundShadowState(step1.x, step1.y + 2.1, step1.z, 1, steps);
  assert.equal(highJumpShadow.visible, true);
  assert.ok(Math.abs(highJumpShadow.shadowY - (step1.y + 0.022)) < 0.001);
  assert.ok(highJumpShadow.scale < groundedShadow.scale, 'Shadow disc must shrink as character rises');
  assert.ok(highJumpShadow.opacity < groundedShadow.opacity, 'Shadow must soften as character rises');

  const voidShadow = resolveHeroGroundShadowState(step1.x + 12, step1.y + 0.5, step1.z + 12, 1, steps);
  assert.equal(voidShadow.visible, false, 'Shadow must hide when hero is over open void');
});

test('resolveGiftComboDelta handles out-of-order packets (3 -> 2 -> 5 = 5), groupCount bundles, and dropped repeatEnd recovery', () => {
  let tracker: GiftComboTrackerState = {};
  const baseTs = 1_750_000_000_000;

  // 1. Out-of-order packets WITH groupId: 3 -> 2 -> 5 -> 5(end) -> duplicate 5(end) MUST sum to strictly 5 (never 8!)
  const o1 = resolveGiftComboDelta(tracker, {
    senderUniqueId: 'fan_ooo',
    giftId: 5655,
    giftName: 'Rose',
    giftType: 1,
    groupId: 'grp-ooo-1',
    repeatCount: 3,
    repeatEnd: false,
    diamondCount: 3,
    unitDiamonds: 1,
    timestamp: baseTs,
  });
  tracker = o1.nextTracker;
  assert.equal(o1.deltaCount, 3);
  assert.equal(o1.cumulativeCount, 3);
  assert.equal(o1.isNewCombo, true);

  const o2 = resolveGiftComboDelta(tracker, {
    senderUniqueId: 'fan_ooo',
    giftId: 5655,
    giftName: 'Rose',
    giftType: 1,
    groupId: 'grp-ooo-1',
    repeatCount: 2, // delayed lower packet!
    repeatEnd: false,
    diamondCount: 2,
    unitDiamonds: 1,
    timestamp: baseTs + 120,
  });
  tracker = o2.nextTracker;
  assert.equal(o2.deltaCount, 0, 'Delayed lower packet in same groupId must NOT trigger a new combo');
  assert.equal(o2.cumulativeCount, 3, 'Cumulative count must never regress on out-of-order packet');

  const o3 = resolveGiftComboDelta(tracker, {
    senderUniqueId: 'fan_ooo',
    giftId: 5655,
    giftName: 'Rose',
    giftType: 1,
    groupId: 'grp-ooo-1',
    repeatCount: 5,
    repeatEnd: false,
    diamondCount: 5,
    unitDiamonds: 1,
    timestamp: baseTs + 260,
  });
  tracker = o3.nextTracker;
  assert.equal(o3.deltaCount, 2, 'Jump from 3 -> 5 after ignored 2 must add strictly +2');

  const o4 = resolveGiftComboDelta(tracker, {
    senderUniqueId: 'fan_ooo',
    giftId: 5655,
    giftName: 'Rose',
    giftType: 1,
    groupId: 'grp-ooo-1',
    repeatCount: 5,
    repeatEnd: true,
    diamondCount: 5,
    unitDiamonds: 1,
    timestamp: baseTs + 450,
  });
  tracker = o4.nextTracker;
  assert.equal(o4.deltaCount, 0);

  const o5 = resolveGiftComboDelta(tracker, {
    senderUniqueId: 'fan_ooo',
    giftId: 5655,
    giftName: 'Rose',
    giftType: 1,
    groupId: 'grp-ooo-1',
    repeatCount: 5,
    repeatEnd: true,
    diamondCount: 5,
    unitDiamonds: 1,
    timestamp: baseTs + 600,
  });
  tracker = o5.nextTracker;
  assert.equal(o5.deltaCount, 0, 'Duplicate repeatEnd:true packet must never double-count');
  assert.equal(o1.deltaCount + o2.deltaCount + o3.deltaCount + o4.deltaCount + o5.deltaCount, 5);

  // 2. Batch bundle gift (groupCount = 10): repeatCount 1 -> 2 equals 10 + 10 = 20 units and 20 * 5 = 100 diamonds
  const b1 = resolveGiftComboDelta(tracker, {
    senderUniqueId: 'fan_bundle',
    giftId: 5827,
    giftName: 'Ice Cream Cone',
    giftType: 1,
    groupId: 'grp-bundle-1',
    groupCount: 10,
    repeatCount: 1,
    repeatEnd: false,
    diamondCount: 50,
    unitDiamonds: 5,
    timestamp: baseTs + 1000,
  });
  tracker = b1.nextTracker;
  assert.equal(b1.deltaCount, 10);
  assert.equal(b1.deltaDiamonds, 50);
  assert.equal(b1.cumulativeCount, 10);

  const b2 = resolveGiftComboDelta(tracker, {
    senderUniqueId: 'fan_bundle',
    giftId: 5827,
    giftName: 'Ice Cream Cone',
    giftType: 1,
    groupId: 'grp-bundle-1',
    groupCount: 10,
    repeatCount: 2,
    repeatEnd: true,
    diamondCount: 100,
    unitDiamonds: 5,
    timestamp: baseTs + 1400,
  });
  tracker = b2.nextTracker;
  assert.equal(b2.deltaCount, 10);
  assert.equal(b2.deltaDiamonds, 50);
  assert.equal(b2.cumulativeCount, 20);

  // 3. No groupId + missing repeatEnd:true on a 1x gift -> sending another 1x gift >2.5s later MUST count (+1)
  const s1 = resolveGiftComboDelta(tracker, {
    senderUniqueId: 'fan_single',
    giftId: 5655,
    giftName: 'Rose',
    giftType: 1,
    repeatCount: 1,
    repeatEnd: false,
    diamondCount: 1,
    unitDiamonds: 1,
    timestamp: baseTs + 2000,
  });
  tracker = s1.nextTracker;
  assert.equal(s1.deltaCount, 1);

  const s2 = resolveGiftComboDelta(tracker, {
    senderUniqueId: 'fan_single',
    giftId: 5655,
    giftName: 'Rose',
    giftType: 1,
    repeatCount: 1,
    repeatEnd: false,
    diamondCount: 1,
    unitDiamonds: 1,
    timestamp: baseTs + 5200, // 3.2s later (>2.5s window)
  });
  tracker = s2.nextTracker;
  assert.equal(s2.deltaCount, 1, 'New 1x gift >2.5s after an unclosed 1x gift must not be dropped');
  assert.equal(s2.isNewCombo, true);
});

test('useSpiralTowerStore honors serverDeltaCount and serverDeltaDiamonds directly for 100% server-client parity', () => {
  const store = useSpiralTowerStore.getState();
  store.restartMatch();

  // Server sends incremental delta of +2 Roses out of a 5x combo (repeatCount: 5, serverDeltaCount: 2)
  const queued = store.ingestTikTokGiftEvent({
    eventId: 'evt-server-delta-1',
    senderUniqueId: 'parity_user',
    senderNickname: 'Parity User',
    senderAvatarUrl: null,
    giftId: 5655,
    giftName: 'Rose',
    giftImageUrl: null,
    giftType: 1,
    groupId: 'grp-parity',
    repeatCount: 5,
    repeatEnd: false,
    diamondCount: 5,
    unitDiamonds: 1,
    serverDeltaCount: 2,
    serverDeltaDiamonds: 2,
    timestamp: Date.now(),
  });

  assert.ok(queued);
  assert.equal(queued.repeatCount, 2, 'Store must apply exact serverDeltaCount (+2), not cumulative repeatCount (5)');
  assert.equal(queued.diamondCount, 2);
});




