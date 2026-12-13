import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_GIFT_EFFECT_RULES,
  DEFAULT_SPIRAL_TOWER_CONFIG,
  FOLLOWER_SHIELD_DURATION_MS,
  MAX_TOWER_GIFTS_PER_SIDE,
  accumulateGiftRuleTrigger,
  activateFollowerShield,
  computeInvisibleTouchpadMoveVector,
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
  shouldEnableInvisibleMobileTouchpad,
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
  // Rose defaults to 1x to trigger +15 steps
  const roseMatch = matchTikTokGiftToRule(
    { giftId: 5655, giftName: 'Rose', diamondCount: 1, repeatCount: 1 },
    DEFAULT_GIFT_EFFECT_RULES,
  );
  assert.ok(roseMatch);
  assert.equal(roseMatch.rule.effectType, 'impulso');
  assert.equal(roseMatch.rule.polarity, 'positive');
  assert.equal(roseMatch.rule.requiredQuantity, 1);
  assert.equal(roseMatch.rule.stepDelta, 15);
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

test('Round power bar accumulates Hero vs Villain total step deltas (casas) and round scoreboard updates cleanly per round', () => {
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
    effectLabel: 'Subir +15 degraus',
    polarity: 'positive',
    stepDelta: 15,
    intensity: 1,
    durationSec: 0,
    stacks: 1,
    createdAt: Date.now(),
  });
  state = stepSpiralTowerSimulation(state, steps, 0.02);
  assert.equal(state.roundHeroPower, 15);
  assert.equal(state.roundVillainPower, 0);

  for (let i = 0; i < 300; i++) {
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
    effectLabel: 'Descer -40 degraus',
    polarity: 'negative',
    stepDelta: 40,
    intensity: 1,
    durationSec: 0,
    stacks: 1,
    createdAt: Date.now(),
  });
  state = stepSpiralTowerSimulation(state, steps, 0.02);
  assert.equal(state.roundHeroPower, 15);
  assert.equal(state.roundVillainPower, 40);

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

test('DEFAULT_GIFT_EFFECT_RULES pins 12 official TikTok gifts (6 Villain + 6 Hero) scaled for 2,000 steps with 1x Rose/GG +/-15 and increasing higher-tier yield', () => {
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
      { id: 6064, name: 'GG', qty: 1, coins: 1, stepDelta: 15 },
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
      { id: 5655, name: 'Rose', qty: 1, coins: 1, stepDelta: 15 },
      { id: 5487, name: 'Finger Heart', qty: 1, coins: 5, stepDelta: 40 },
      { id: 6560, name: 'Tiny Diny', qty: 1, coins: 10, stepDelta: 90 },
      { id: 14488, name: 'Capybara', qty: 1, coins: 30, stepDelta: 280 },
      { id: 6104, name: 'Cap', qty: 1, coins: 99, stepDelta: 960 },
      { id: 5794, name: 'Coconut', qty: 1, coins: 199, stepDelta: 2000 },
    ],
  );

  // Verify step magnitudes increase monotonically across all 6 tiers,
  // and higher-cost gift tiers (5..199 coins) strictly increase steps-per-coin efficiency
  for (const side of [villains, heroes]) {
    let prevSteps = 0;
    let prevHigherYield = 0;
    side.forEach((rule, idx) => {
      assert.ok(rule.stepDelta > prevSteps, `${rule.selectedGiftName} stepDelta must increase`);
      prevSteps = rule.stepDelta;
      if (idx >= 1) {
        const totalCoins = rule.minDiamonds * rule.requiredQuantity;
        const stepsPerCoin = rule.stepDelta / totalCoins;
        assert.ok(
          stepsPerCoin > prevHigherYield,
          `${rule.selectedGiftName} yield (${stepsPerCoin.toFixed(2)}/coin) must exceed previous tier (${prevHigherYield.toFixed(2)}/coin)`,
        );
        prevHigherYield = stepsPerCoin;
      }
    });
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

test('Follower push-back rule is retired; 5 shares/profile boosts speed +50% for 10s and 100 likes/profile slows speed -50% for 10s with most recent prevailing', () => {
  const store = useSpiralTowerStore.getState();
  store.setAutoPlayEnabled(false);
  store.restartMatch();
  store.setCharacterStepDirect(40);
  assert.equal(useSpiralTowerStore.getState().currentStep, 40);

  // 1. Follower push-back rule is retired -> ingestTikTokFollowerEvent returns null and does not move character
  const followAction = store.ingestTikTokFollowerEvent({
    eventId: 'evt-follow-retired-1',
    uniqueId: 'seg_ana',
    nickname: 'Ana',
    avatarUrl: 'https://p16-sign-va.tiktokcdn.com/avatar-ana.jpeg',
    timestamp: Date.now(),
  });
  assert.equal(followAction, null, 'Follow rule is retired and must not enqueue any action');
  assert.equal(useSpiralTowerStore.getState().currentStep, 40);

  // 2. 1x Villain Slot 1 gift (Ice Cream Cone) pushes character down -15 steps (40 -> 25)
  store.ingestTikTokGiftEvent({
    eventId: 'evt-unblocked-villain-1',
    senderUniqueId: 'vilao_x',
    senderNickname: 'Vilão X',
    senderAvatarUrl: null,
    giftId: 5827,
    giftName: 'Ice Cream Cone',
    giftImageUrl: null,
    repeatCount: 1,
    diamondCount: 1,
    timestamp: Date.now() + 100,
  });
  for (let i = 0; i < 200; i++) {
    store.tickSimulation(0.02);
    const cur = useSpiralTowerStore.getState();
    if (!cur.character.flightActive && cur.currentStep === 25) break;
  }
  let updated = useSpiralTowerStore.getState();
  assert.equal(updated.currentStep, 25, '1x Ice Cream Cone Villain gift must push character down -15 steps (40 -> 25)');

  // 3. Per-profile sharing: 4 shares from Carlos + 1 share from Maria must NOT combine to trigger (threshold is 5 per profile)
  for (let s = 1; s <= 4; s++) {
    assert.equal(
      store.ingestTikTokShareEvent({
        eventId: `evt-share-c${s}`,
        uniqueId: 'comp_carlos',
        nickname: 'Carlos',
        avatarUrl: 'https://p16-sign-va.tiktokcdn.com/avatar-carlos.jpeg',
        timestamp: Date.now() + 200 + s * 5,
      }),
      null,
    );
  }
  assert.equal(
    store.ingestTikTokShareEvent({
      eventId: 'evt-share-m1',
      uniqueId: 'comp_maria',
      nickname: 'Maria',
      timestamp: Date.now() + 225,
    }),
    null,
  );
  assert.equal(useSpiralTowerStore.getState().speedModifier.active, false);

  // 5th share from Carlos advances the Hero +10 platforms (25 -> 35) with NO speed modifier!
  const shareTrigger = store.ingestTikTokShareEvent({
    eventId: 'evt-share-c5',
    uniqueId: 'comp_carlos',
    nickname: 'Carlos',
    avatarUrl: 'https://p16-sign-va.tiktokcdn.com/avatar-carlos.jpeg',
    timestamp: Date.now() + 230,
  });
  assert.ok(shareTrigger);
  assert.equal(shareTrigger.stepDelta, 10);
  assert.equal(shareTrigger.polarity, 'positive');
  assert.equal(shareTrigger.effectType, 'compartilhar_live');
  assert.equal(shareTrigger.isActionGift, true);

  for (let i = 0; i < 200; i++) {
    store.tickSimulation(0.02);
    const cur = useSpiralTowerStore.getState();
    if (!cur.character.flightActive && cur.currentStep === 35) break;
  }
  updated = useSpiralTowerStore.getState();
  assert.equal(updated.currentStep, 35, '5x shares per profile must advance character +10 platforms (25 -> 35)');
  assert.equal(updated.speedModifier.active, false, 'Shares must not activate legacy speed modifier');

  // 4. Per-profile likes: 60 from user1 + 50 from user2 must NOT trigger; next 45 from user1 -> total 105 (1 trigger + 5 carryover)!
  assert.equal(
    store.ingestTikTokLikeEvent({
      eventId: 'evt-like-u1-a',
      uniqueId: 'curtidor_1',
      nickname: 'Curtidor1',
      likeCount: 60,
      timestamp: Date.now() + 300,
    }),
    null,
  );
  assert.equal(
    store.ingestTikTokLikeEvent({
      eventId: 'evt-like-u2-a',
      uniqueId: 'curtidor_2',
      nickname: 'Curtidor2',
      likeCount: 50,
      timestamp: Date.now() + 310,
    }),
    null,
  );
  assert.equal(useSpiralTowerStore.getState().currentStep, 35);

  const likeTrigger = store.ingestTikTokLikeEvent({
    eventId: 'evt-like-u1-b',
    uniqueId: 'curtidor_1',
    nickname: 'Curtidor1',
    likeCount: 45,
    timestamp: Date.now() + 320,
  });
  assert.ok(likeTrigger);
  assert.equal(likeTrigger.effectType, 'curtir_live');
  assert.equal(likeTrigger.polarity, 'negative');
  assert.equal(likeTrigger.stepDelta, 10);
  assert.equal(likeTrigger.isActionGift, true);

  for (let i = 0; i < 200; i++) {
    store.tickSimulation(0.02);
    const cur = useSpiralTowerStore.getState();
    if (!cur.character.flightActive && cur.currentStep === 25) break;
  }
  updated = useSpiralTowerStore.getState();
  assert.equal(updated.currentStep, 25, '100 likes per profile must return character -10 platforms (35 -> 25)');
  assert.equal(updated.speedModifier.active, false, 'Likes must not activate legacy speed modifier');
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

  // 1. Send a non-action gift (e.g. "TikTok Universe" not mapped to any Hero or Villain slot)
  store.ingestTikTokGiftEvent({
    eventId: 'evt-non-action-1',
    senderUniqueId: 'viewer_1',
    senderNickname: 'LucasLive',
    senderAvatarUrl: 'https://p16-sign-va.tiktokcdn.com/lucas.jpeg',
    giftId: 99991,
    giftName: 'TikTok Universe',
    giftImageUrl: 'https://p16-webcast.tiktokcdn.com/universe.webp',
    repeatCount: 3,
    diamondCount: 3,
    timestamp: Date.now(),
  });

  for (let i = 0; i < 30; i++) {
    store.tickSimulation(0.02);
  }

  let updated = useSpiralTowerStore.getState();
  assert.ok(updated.lastBannerGift, 'Non-action gift must appear on screen in lastBannerGift');
  assert.equal(updated.lastBannerGift?.giftName, 'TikTok Universe');
  assert.equal(updated.lastBannerGift?.senderNickname, 'LucasLive');
  assert.equal(updated.lastBannerGift?.polarity, 'neutral');
  assert.equal(updated.lastBannerGift?.isActionGift, false);
  assert.equal(updated.currentStep, 1, 'Non-action gift must NOT make the character climb or descend');

  // 2. Send a configured Hero action gift (1x "Rose" -> +15 steps)
  store.ingestTikTokGiftEvent({
    eventId: 'evt-action-hero-1',
    senderUniqueId: 'viewer_2',
    senderNickname: 'HeroSender',
    senderAvatarUrl: 'https://p16-sign-va.tiktokcdn.com/hero.jpeg',
    giftId: 5655,
    giftName: 'Rose',
    giftImageUrl: null,
    repeatCount: 1,
    diamondCount: 1,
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
  assert.equal(updated.currentStep, 16, 'Configured Hero action gift (1x Rose) must move the character up +15 steps');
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

test('Hero upward gift flight colors every traversed step continuously without gray gaps and tickSimulationFrame advances multi-substep frames cleanly', () => {
  const store = useSpiralTowerStore.getState();
  store.restartMatch();

  // Trigger a large +90 step Hero gift boost (Doughnut — Hero Slot 3)
  store.ingestTikTokGiftEvent({
    eventId: 'evt-flight-continuous-90',
    senderUniqueId: 'hero_builder',
    senderNickname: 'HeroBuilder',
    senderAvatarUrl: null,
    giftId: 5879,
    giftName: 'Doughnut',
    giftImageUrl: null,
    repeatCount: 1,
    diamondCount: 30,
    timestamp: Date.now(),
  });

  // Simulate frame drops (e.g., 80ms = ~4 substeps per frame) via tickSimulationFrame
  for (let frame = 0; frame < 60; frame++) {
    store.tickSimulationFrame(0.08);
    const cur = useSpiralTowerStore.getState();
    if (!cur.character.flightActive && cur.currentStep === 91) break;
  }

  const finalState = useSpiralTowerStore.getState();
  assert.equal(finalState.currentStep, 91, 'Hero +90 flight via tickSimulationFrame must land cleanly on Step 91');
  assert.equal(finalState.character.flightActive, false);

  const visitedSet = new Set(finalState.visitedSteps);
  for (let stepNum = 1; stepNum <= 91; stepNum++) {
    assert.equal(
      visitedSet.has(stepNum),
      true,
      `Traversed Step ${stepNum} must be marked visited during Hero flight (no gray gaps)`,
    );
  }
});

test('Automatic Play Mode climbs platforms autonomously like a human player without falling, turns smoothly mid-air, and auto-restarts after 10s only when Auto-Play is active', () => {
  const store = useSpiralTowerStore.getState();
  store.restartMatch();
  store.setAutoPlayEnabled(true);
  assert.equal(useSpiralTowerStore.getState().autoPlayEnabled, true);
  assert.equal(useSpiralTowerStore.getState().currentStep, 1);

  // 1. Without any manual input, Auto-Play walks and jumps across 15+ platforms automatically with ZERO falls (CAINDO)
  // and turns smoothly in mid-air without any single-frame robotic snap (> 0.45 rad per 40ms frame).
  let prevRotY = useSpiralTowerStore.getState().character.rotationY;
  let sawMidAirTurn = false;
  for (let i = 0; i < 650; i++) {
    store.tickSimulationFrame(0.04);
    const cur = useSpiralTowerStore.getState();
    assert.notEqual(
      cur.matchState,
      'CAINDO',
      `Auto-Play character must never fall off platforms while climbing (step ${cur.currentStep} at frame ${i})`,
    );
    const rotDelta = Math.abs(
      Math.atan2(
        Math.sin(cur.character.rotationY - prevRotY),
        Math.cos(cur.character.rotationY - prevRotY),
      ),
    );
    assert.ok(
      rotDelta < 0.45,
      `Character rotation must turn smoothly without robotic snapping (delta=${rotDelta.toFixed(3)} rad)`,
    );
    if (!cur.character.grounded && rotDelta > 0.005) {
      sawMidAirTurn = true;
    }
    prevRotY = cur.character.rotationY;
    if (cur.currentStep >= 15) break;
  }
  const climbedStep = useSpiralTowerStore.getState().currentStep;
  assert.ok(
    climbedStep >= 15,
    `Auto-play character must climb 15+ spiral platforms smoothly without falling (reached Step ${climbedStep})`,
  );
  assert.equal(
    sawMidAirTurn,
    true,
    'Auto-play character must turn smoothly in mid-air while jumping toward the next platform',
  );

  // 2. While Auto-Play is active, viewer interactions (e.g., 1x Rose +15 steps) work identically
  const stepBeforeGift = useSpiralTowerStore.getState().currentStep;
  store.ingestTikTokGiftEvent({
    eventId: 'evt-autoplay-rose-1',
    senderUniqueId: 'auto_fan',
    senderNickname: 'AutoFan',
    senderAvatarUrl: null,
    giftId: 5655,
    giftName: 'Rose',
    giftImageUrl: null,
    repeatCount: 1,
    diamondCount: 1,
    timestamp: Date.now(),
  });
  for (let i = 0; i < 120; i++) {
    store.tickSimulationFrame(0.04);
    const cur = useSpiralTowerStore.getState();
    if (!cur.character.flightActive && cur.currentStep >= stepBeforeGift + 15) break;
  }
  assert.ok(
    useSpiralTowerStore.getState().currentStep >= stepBeforeGift + 15,
    'Auto-play character must react to Hero gifts identically',
  );

  // 3. Reaching Platform 2,000 in Auto-Play holds on the summit for the 10s victory countdown,
  // celebrates victory for 10 seconds, and automatically restarts the next match at Step 1!
  const prevVictories = useSpiralTowerStore.getState().victories;
  store.setCharacterStepDirect(2000);
  store.tickSimulationFrame(0.1);
  assert.equal(useSpiralTowerStore.getState().matchState, 'CONTAGEM_REGRESSIVA');

  // Advance 10 seconds to complete summit countdown -> enters VITORIA with 10s celebration timer
  for (let i = 0; i < 52; i++) {
    store.tickSimulationFrame(0.2);
  }
  let vState = useSpiralTowerStore.getState();
  assert.equal(vState.matchState, 'VITORIA');
  assert.equal(vState.victories, prevVictories + 1);
  assert.ok(
    vState.victoryCelebrationDisplaySec >= 9 && vState.victoryCelebrationDisplaySec <= 10,
    `Victory celebration must start at 10s (got ${vState.victoryCelebrationDisplaySec}s)`,
  );

  // Advance 5 seconds into celebration -> still in VITORIA with ~5s remaining
  for (let i = 0; i < 25; i++) {
    store.tickSimulationFrame(0.2);
  }
  vState = useSpiralTowerStore.getState();
  assert.equal(vState.matchState, 'VITORIA', 'Victory celebration must last the full 10 seconds');
  assert.ok(vState.victoryCelebrationDisplaySec >= 4 && vState.victoryCelebrationDisplaySec <= 6);

  // Advance remaining 5.5 seconds -> automatically starts the next match at Step 1 and keeps climbing!
  for (let i = 0; i < 30; i++) {
    store.tickSimulationFrame(0.2);
  }
  const nextMatchState = useSpiralTowerStore.getState();
  assert.notEqual(nextMatchState.matchState, 'VITORIA', 'Must automatically start the next match after 10s celebration');
  assert.equal(nextMatchState.victories, prevVictories + 1, 'Victories count must persist across automatic match restart');
  assert.equal(nextMatchState.autoPlayEnabled, true, 'Auto-Play mode must remain active in the next match');
  assert.ok(nextMatchState.currentStep >= 1 && nextMatchState.currentStep < 20);

  // 4. Switching back to Manual Mode in settings stops automatic climbing AND keeps Victory modal open until user manually starts next match!
  store.setAutoPlayEnabled(false);
  store.restartMatch();
  for (let i = 0; i < 40; i++) {
    store.tickSimulationFrame(0.04);
  }
  assert.equal(useSpiralTowerStore.getState().autoPlayEnabled, false);
  assert.equal(useSpiralTowerStore.getState().currentStep, 1, 'Manual mode must wait for user input at Step 1');

  // Win in Manual Mode -> verify it does NOT auto-restart after 15 seconds until restartMatch() is invoked manually
  store.setCharacterStepDirect(2000);
  for (let i = 0; i < 55; i++) {
    store.tickSimulationFrame(0.2);
  }
  assert.equal(useSpiralTowerStore.getState().matchState, 'VITORIA');
  for (let i = 0; i < 75; i++) {
    store.tickSimulationFrame(0.2); // 15 seconds elapsed in Manual Mode
  }
  assert.equal(
    useSpiralTowerStore.getState().matchState,
    'VITORIA',
    'In Manual Mode, Victory Summary modal must stay open after 10s until user starts next match manually',
  );
  store.restartMatch();
  assert.equal(useSpiralTowerStore.getState().matchState, 'SUBINDO');
  assert.equal(useSpiralTowerStore.getState().currentStep, 1);
});

test('Every gift slot holds 2 official TikTok gifts of the same coin value and matches either gift, and Auto-Play keeps the character centered on the middle of platforms', () => {
  const store = useSpiralTowerStore.getState();
  store.resetGiftRulesToDefault();
  store.restartMatch();

  const rules = useSpiralTowerStore.getState().giftRules;
  assert.equal(rules.length, 12);

  for (const r of rules) {
    assert.ok(r.selectedGiftId && r.selectedGiftId > 0, `Rule ${r.id} must have a primary gift ID`);
    assert.ok(r.secondaryGiftId && r.secondaryGiftId > 0, `Rule ${r.id} must have a secondary gift ID`);
    assert.notEqual(r.selectedGiftId, r.secondaryGiftId, `Rule ${r.id} must have 2 distinct gifts`);
    assert.ok(r.selectedGiftImageUrl?.startsWith('https://'), `Rule ${r.id} must have primary icon URL`);
    assert.ok(r.secondaryGiftImageUrl?.startsWith('https://'), `Rule ${r.id} must have secondary icon URL`);
  }

  // Send the 2nd gift of Hero Slot 1 (TikTok, id 5269, 1 coin -> +15 steps)
  store.ingestTikTokGiftEvent({
    eventId: 'evt-secondary-hero-tiktok',
    senderUniqueId: 'fan_sec_1',
    senderNickname: 'FanSec1',
    senderAvatarUrl: null,
    giftId: 5269,
    giftName: 'TikTok',
    giftImageUrl: null,
    repeatCount: 1,
    diamondCount: 1,
    timestamp: Date.now(),
  });
  for (let i = 0; i < 120; i++) {
    store.tickSimulationFrame(0.04);
    const cur = useSpiralTowerStore.getState();
    if (!cur.character.flightActive && cur.currentStep === 16) break;
  }
  assert.equal(useSpiralTowerStore.getState().currentStep, 16, 'Secondary gift TikTok (5269) must climb +15 steps to Step 16');

  // Send the 2nd gift of Villain Slot 1 (Heart Me, id 7934, 1 coin -> -15 steps)
  store.ingestTikTokGiftEvent({
    eventId: 'evt-secondary-villain-heartme',
    senderUniqueId: 'fan_sec_2',
    senderNickname: 'FanSec2',
    senderAvatarUrl: null,
    giftId: 7934,
    giftName: 'Heart Me',
    giftImageUrl: null,
    repeatCount: 1,
    diamondCount: 1,
    timestamp: Date.now() + 100,
  });
  for (let i = 0; i < 120; i++) {
    store.tickSimulationFrame(0.04);
    const cur = useSpiralTowerStore.getState();
    if (!cur.character.flightActive && cur.currentStep === 1) break;
  }
  assert.equal(useSpiralTowerStore.getState().currentStep, 1, 'Secondary gift Heart Me (7934) must descend -15 steps back to Step 1');

  // Verify centered Auto-Play: character stays centered on the platform middle line while grounded
  store.setAutoPlayEnabled(true);
  const steps = useSpiralTowerStore.getState().steps;
  for (let i = 0; i < 200; i++) {
    store.tickSimulationFrame(0.03);
    const cur = useSpiralTowerStore.getState();
    if (cur.character.grounded) {
      const stepData = steps[cur.currentStep - 1];
      const distFromPlatformCenter = Math.hypot(
        cur.character.x - stepData.x,
        cur.character.z - stepData.z,
      );
      assert.ok(
        distFromPlatformCenter < 0.35,
        `In Auto-Play, grounded character must stay at the middle of platform ${cur.currentStep} (dist=${distFromPlatformCenter.toFixed(3)}m)`,
      );
    }
  }
  store.setAutoPlayEnabled(false);
});

test('Live activity feed displays member joins, gifts, likes, shares, and new followers with the most recent event ALWAYS first regardless of time or quantity', () => {
  const store = useSpiralTowerStore.getState();
  store.restartMatch();
  const baseTs = Date.now();

  // 1. Viewer enters the live
  store.ingestTikTokMemberEvent({
    eventId: 'evt-live-member-1',
    uniqueId: 'viewer_join_1',
    nickname: 'BrunoEntrou',
    avatarUrl: null,
    timestamp: baseTs + 10,
  });
  assert.equal(useSpiralTowerStore.getState().lastBannerGift?.effectType, 'entrar_live');
  assert.equal(useSpiralTowerStore.getState().lastBannerGift?.senderNickname, 'BrunoEntrou');
  assert.equal(useSpiralTowerStore.getState().recentProcessedGifts[0]?.senderNickname, 'BrunoEntrou');

  // 2. High-value gift arrives (199 coins Coconut) -> immediately becomes first (#1)
  store.ingestTikTokGiftEvent({
    eventId: 'evt-live-gift-big',
    senderUniqueId: 'vip_gifter',
    senderNickname: 'VipGifter',
    senderAvatarUrl: null,
    giftId: 5794,
    giftName: 'Coconut',
    giftImageUrl: null,
    repeatCount: 1,
    diamondCount: 199,
    timestamp: baseTs + 20,
  });
  assert.equal(useSpiralTowerStore.getState().lastBannerGift?.senderNickname, 'VipGifter');
  assert.equal(useSpiralTowerStore.getState().recentProcessedGifts[0]?.senderNickname, 'VipGifter');

  // 3. Even 1 single like arrives right after -> immediately becomes first (#1), independent of quantity or ongoing flight time!
  store.ingestTikTokLikeEvent({
    eventId: 'evt-live-like-single',
    uniqueId: 'curtidor_fast',
    nickname: 'CurtidorFast',
    avatarUrl: null,
    likeCount: 1,
    timestamp: baseTs + 30,
  });
  assert.equal(useSpiralTowerStore.getState().lastBannerGift?.effectType, 'curtir_live');
  assert.equal(useSpiralTowerStore.getState().lastBannerGift?.senderNickname, 'CurtidorFast');
  assert.equal(useSpiralTowerStore.getState().recentProcessedGifts[0]?.senderNickname, 'CurtidorFast');

  // 4. 1 single share arrives -> immediately becomes first (#1)
  store.ingestTikTokShareEvent({
    eventId: 'evt-live-share-single',
    uniqueId: 'sharer_fast',
    nickname: 'SharerFast',
    avatarUrl: null,
    timestamp: baseTs + 40,
  });
  assert.equal(useSpiralTowerStore.getState().lastBannerGift?.effectType, 'compartilhar_live');
  assert.equal(useSpiralTowerStore.getState().lastBannerGift?.senderNickname, 'SharerFast');
  assert.equal(useSpiralTowerStore.getState().recentProcessedGifts[0]?.senderNickname, 'SharerFast');

  // 5. New follower arrives -> immediately becomes first (#1) without changing currentStep
  store.ingestTikTokFollowerEvent({
    eventId: 'evt-live-follower-new',
    uniqueId: 'follower_fast',
    nickname: 'NovoSeguidorTop',
    avatarUrl: null,
    timestamp: baseTs + 50,
  });
  const afterFollow = useSpiralTowerStore.getState();
  assert.equal(afterFollow.lastBannerGift?.effectType, 'novo_seguidor');
  assert.equal(afterFollow.lastBannerGift?.senderNickname, 'NovoSeguidorTop');
  assert.equal(afterFollow.recentProcessedGifts[0]?.senderNickname, 'NovoSeguidorTop');
  assert.equal(afterFollow.recentProcessedGifts[1]?.senderNickname, 'SharerFast');
  assert.equal(afterFollow.recentProcessedGifts[2]?.senderNickname, 'CurtidorFast');
  assert.equal(afterFollow.recentProcessedGifts[3]?.senderNickname, 'VipGifter');
  assert.equal(afterFollow.recentProcessedGifts[4]?.senderNickname, 'BrunoEntrou');

  // Dedicated per-category interaction slots (Seguidores, Curtidas, Presentes, Compartilhamentos, Entrou na Live)
  assert.equal(afterFollow.liveInteractionSlots.follower?.item.senderNickname, 'NovoSeguidorTop');
  assert.equal(afterFollow.liveInteractionSlots.share?.item.senderNickname, 'SharerFast');
  assert.equal(afterFollow.liveInteractionSlots.like?.item.senderNickname, 'CurtidorFast');
  assert.equal(afterFollow.liveInteractionSlots.gift?.item.senderNickname, 'VipGifter');
  assert.equal(afterFollow.liveInteractionSlots.member?.item.senderNickname, 'BrunoEntrou');
});

test('Hero and Villain power bars credit exact total steps (casas) ONLY when thresholds are met (100 likes = +10 Villain, 5 shares = +10 Hero, gifts = total casas) without double-counting', () => {
  const store = useSpiralTowerStore.getState();
  store.setLiveGateBlocked(false);
  store.resetRoundScoreboard();
  store.restartMatch();

  const initial = useSpiralTowerStore.getState();
  assert.equal(initial.roundHeroPower, 0);
  assert.equal(initial.roundVillainPower, 0);

  // 1a. 50 likes (below 100 threshold) -> MUST NOT add any points to Villain yet
  store.ingestTikTokLikeEvent({
    eventId: 'evt-partial-50-likes',
    uniqueId: 'fan_100_likes',
    nickname: 'Fan100Likes',
    avatarUrl: null,
    likeCount: 50,
    timestamp: Date.now(),
  });
  let cur = useSpiralTowerStore.getState();
  assert.equal(
    cur.roundVillainPower,
    0,
    'Partial likes below 100 must NOT add points to Villain power bar',
  );

  // 1b. Another 50 likes from same profile (reaches 100 likes -> -10 casas) -> adds exact +10 casas to Villain!
  store.ingestTikTokLikeEvent({
    eventId: 'evt-complete-100-likes',
    uniqueId: 'fan_100_likes',
    nickname: 'Fan100Likes',
    avatarUrl: null,
    likeCount: 50,
    timestamp: Date.now() + 50,
  });
  cur = useSpiralTowerStore.getState();
  assert.equal(
    cur.roundVillainPower,
    10,
    'Reaching 100 likes must add exact total steps down (+10 casas) to Villain power bar',
  );
  assert.equal(cur.roundHeroPower, 0);

  // 2a. 4 shares (below 5 threshold) -> MUST NOT add any points to Hero yet
  for (let i = 1; i <= 4; i++) {
    store.ingestTikTokShareEvent({
      eventId: `evt-partial-share-${i}`,
      uniqueId: 'hero_sharer',
      nickname: 'HeroSharer',
      avatarUrl: null,
      timestamp: Date.now() + 100 + i,
    });
  }
  cur = useSpiralTowerStore.getState();
  assert.equal(
    cur.roundHeroPower,
    0,
    'Partial shares below 5 must NOT add points to Hero power bar',
  );

  // 2b. 5th share from same profile (reaches 5 shares -> +10 casas) -> adds exact +10 casas to Hero!
  store.ingestTikTokShareEvent({
    eventId: 'evt-complete-share-5',
    uniqueId: 'hero_sharer',
    nickname: 'HeroSharer',
    avatarUrl: null,
    timestamp: Date.now() + 120,
  });
  cur = useSpiralTowerStore.getState();
  assert.equal(
    cur.roundHeroPower,
    10,
    'Reaching 5 shares must add exact total steps up (+10 casas) to Hero power bar',
  );

  // Run simulation ticks to consume queued actions -> must NOT double-count!
  for (let i = 0; i < 60; i++) {
    store.tickSimulation(0.02);
  }
  cur = useSpiralTowerStore.getState();
  assert.equal(cur.roundVillainPower, 10, 'Queue consumption must NOT double-count Villain points');
  assert.equal(cur.roundHeroPower, 10, 'Queue consumption must NOT double-count Hero points');

  // 3. Hero gift Confetti (+280 casas, repeatCount 1) -> Hero power becomes 10 + 280 = 290
  store.ingestTikTokGiftEvent({
    eventId: 'evt-exact-confetti-hero',
    senderUniqueId: 'hero_confetti',
    senderNickname: 'HeroConfetti',
    senderAvatarUrl: null,
    giftId: 5662,
    giftName: 'Confetti',
    giftImageUrl: null,
    repeatCount: 1,
    diamondCount: 100,
    timestamp: Date.now() + 200,
  });
  cur = useSpiralTowerStore.getState();
  assert.equal(
    cur.roundHeroPower,
    290,
    'Confetti Hero gift (+280 casas) must add exact +280 to Hero power bar',
  );
  assert.equal(cur.roundVillainPower, 10);

  // 4. Hero gift combo: 3x Rose (+15 casas each = +45 casas total) -> Hero power becomes 290 + 45 = 335
  store.ingestTikTokGiftEvent({
    eventId: 'evt-exact-3x-rose-hero',
    senderUniqueId: 'hero_roses',
    senderNickname: 'HeroRoses',
    senderAvatarUrl: null,
    giftId: 5655,
    giftName: 'Rose',
    giftImageUrl: null,
    repeatCount: 3,
    diamondCount: 3,
    timestamp: Date.now() + 300,
  });
  cur = useSpiralTowerStore.getState();
  assert.equal(
    cur.roundHeroPower,
    335,
    '3x Rose (+15 casas each) must add exact +45 casas to Hero power bar',
  );

  // 5. Villain gift Hand Hearts (-280 casas, repeatCount 1) -> Villain power becomes 10 + 280 = 290
  store.ingestTikTokGiftEvent({
    eventId: 'evt-exact-handhearts-villain',
    senderUniqueId: 'villain_fan',
    senderNickname: 'VillainFan',
    senderAvatarUrl: null,
    giftId: 5762,
    giftName: 'Hand Hearts',
    giftImageUrl: null,
    repeatCount: 1,
    diamondCount: 100,
    timestamp: Date.now() + 400,
  });
  cur = useSpiralTowerStore.getState();
  assert.equal(cur.roundVillainPower, 290, 'Hand Hearts Villain gift (-280 casas) must add exact +280 to Villain power bar');

  // Tick simulation again -> zero double counting
  for (let i = 0; i < 60; i++) {
    store.tickSimulation(0.02);
  }
  cur = useSpiralTowerStore.getState();
  assert.equal(cur.roundHeroPower, 335);
  assert.equal(cur.roundVillainPower, 290);
});

test('computeInvisibleTouchpadMoveVector respects deadzone, clamps normalized vector, and soft-follows origin on wide drags', () => {
  // Within deadzone -> zero vector
  const dead = computeInvisibleTouchpadMoveVector({
    originX: 100,
    originY: 400,
    clientX: 102,
    clientY: 398,
    maxRadiusPx: 50,
    deadzonePx: 5,
  });
  assert.equal(dead.moveX, 0);
  assert.equal(dead.moveZ, 0);

  // Drag straight up -> moveZ = +1, moveX = 0
  const forward = computeInvisibleTouchpadMoveVector({
    originX: 100,
    originY: 400,
    clientX: 100,
    clientY: 350,
    maxRadiusPx: 50,
    deadzonePx: 5,
  });
  assert.ok(Math.abs(forward.moveX) < 1e-6);
  assert.ok(Math.abs(forward.moveZ - 1) < 1e-6);

  // Drag far right past follow limit (50 * 1.35 = 67.5) -> origin shifts right and moveX stays clamped at +1
  const farRight = computeInvisibleTouchpadMoveVector({
    originX: 100,
    originY: 400,
    clientX: 200,
    clientY: 400,
    maxRadiusPx: 50,
    deadzonePx: 5,
  });
  assert.ok(Math.abs(farRight.moveX - 1) < 1e-6);
  assert.ok(farRight.originX > 100, 'Origin must soft-follow wide drags for instant direction reversals');
});

test('Character automatically alternates between flight/jump (jump_fly) and helicopter spin on own axis (helicopter) across consecutive movement cycles', () => {
  const steps = generateSpiralTowerSteps(DEFAULT_SPIRAL_TOWER_CONFIG);
  let state = createInitialSimulationState(steps, DEFAULT_SPIRAL_TOWER_CONFIG, 0);

  // Cycle 1: First jump -> airAnimStyle must be 'jump_fly'
  state = stepSpiralTowerSimulation(state, steps, 0.02, {
    moveX: 0,
    moveZ: 1,
    jumpPressed: true,
  });
  assert.equal(state.character.grounded, false);
  assert.equal(state.character.jumpCycleCount, 1);
  assert.equal(state.character.airAnimStyle, 'jump_fly', '1st movement cycle must use jump_fly animation');

  for (let i = 0; i < 65; i++) {
    state = stepSpiralTowerSimulation(state, steps, 0.02, { moveX: 0, moveZ: 1 });
    if (state.character.grounded) break;
  }
  assert.equal(state.character.grounded, true);

  // Cycle 2: Second jump -> airAnimStyle must automatically alternate to 'helicopter'
  state = stepSpiralTowerSimulation(state, steps, 0.02, {
    moveX: 0,
    moveZ: 1,
    jumpPressed: true,
  });
  assert.equal(state.character.grounded, false);
  assert.equal(state.character.jumpCycleCount, 2);
  assert.equal(state.character.airAnimStyle, 'helicopter', '2nd movement cycle must alternate to helicopter spin animation');

  for (let i = 0; i < 65; i++) {
    state = stepSpiralTowerSimulation(state, steps, 0.02, { moveX: 0, moveZ: 1 });
    if (state.character.grounded) break;
  }
  assert.equal(state.character.grounded, true);

  // Cycle 3: Third jump -> airAnimStyle must return to 'jump_fly'
  state = stepSpiralTowerSimulation(state, steps, 0.02, {
    moveX: 0,
    moveZ: 1,
    jumpPressed: true,
  });
  assert.equal(state.character.grounded, false);
  assert.equal(state.character.jumpCycleCount, 3);
  assert.equal(state.character.airAnimStyle, 'jump_fly', '3rd movement cycle must return to jump_fly animation');
});

test('Mandatory Live-Only Gate blocks movement, jump, unpause, and simulation frames until liveGateBlocked is cleared', () => {
  const store = useSpiralTowerStore.getState();
  store.setLiveGateBlocked(false);
  store.restartMatch();
  const initialZ = useSpiralTowerStore.getState().character.z;

  // Enable mandatory live gate (not live yet)
  store.setLiveGateBlocked(true);
  assert.equal(useSpiralTowerStore.getState().liveGateBlocked, true);
  assert.equal(useSpiralTowerStore.getState().isPaused, true);

  // Manual controls, unpause, and simulation frames must all be blocked
  store.setPaused(false);
  assert.equal(useSpiralTowerStore.getState().isPaused, true);

  store.setManualMoveVector(0, 1);
  store.triggerManualJump();
  store.tickSimulation(0.1);
  const blockedState = useSpiralTowerStore.getState();
  assert.equal(blockedState.manualInput.moveZ, 0);
  assert.equal(blockedState.character.grounded, true);
  assert.equal(blockedState.character.z, initialZ);

  // Once live is confirmed and match started, controls unlock cleanly
  store.setLiveGateBlocked(false);
  assert.equal(useSpiralTowerStore.getState().liveGateBlocked, false);
  assert.equal(useSpiralTowerStore.getState().isPaused, false);
  store.setManualMoveVector(0, 1);
  assert.equal(useSpiralTowerStore.getState().manualInput.moveZ, 1);
});

test('Invisible mobile touchpad disables automatically on VITORIA and REINICIANDO so it never blocks the Victory restart button', () => {
  // Active play states on mobile manual mode -> touchpad enabled
  for (const activeState of ['SUBINDO', 'SALTANDO', 'CAINDO', 'NO_TOPO', 'CONTAGEM_REGRESSIVA'] as const) {
    assert.equal(
      shouldEnableInvisibleMobileTouchpad({
        controlDevice: 'mobile',
        autoPlayEnabled: false,
        liveGateBlocked: false,
        matchState: activeState,
      }),
      true,
      `Mobile touchpad must stay enabled during ${activeState}`,
    );
  }

  // Victory / Restarting / AutoPlay / LiveGate / Desktop -> touchpad MUST be disabled
  assert.equal(
    shouldEnableInvisibleMobileTouchpad({
      controlDevice: 'mobile',
      autoPlayEnabled: false,
      liveGateBlocked: false,
      matchState: 'VITORIA',
    }),
    false,
    'Mobile touchpad must disable during VITORIA so INICIAR PROXIMA PARTIDA is clickable',
  );
  assert.equal(
    shouldEnableInvisibleMobileTouchpad({
      controlDevice: 'mobile',
      autoPlayEnabled: false,
      liveGateBlocked: false,
      matchState: 'REINICIANDO',
    }),
    false,
  );
  assert.equal(
    shouldEnableInvisibleMobileTouchpad({
      controlDevice: 'mobile',
      autoPlayEnabled: true,
      liveGateBlocked: false,
      matchState: 'SUBINDO',
    }),
    false,
  );
  assert.equal(
    shouldEnableInvisibleMobileTouchpad({
      controlDevice: 'mobile',
      autoPlayEnabled: false,
      liveGateBlocked: true,
      matchState: 'SUBINDO',
    }),
    false,
  );
  assert.equal(
    shouldEnableInvisibleMobileTouchpad({
      controlDevice: 'desktop',
      autoPlayEnabled: false,
      liveGateBlocked: false,
      matchState: 'SUBINDO',
    }),
    false,
  );
});

test('Winning on final platform (Step 2000) and calling restartMatch clears held inputs and resumes responsive gameplay at Step 1', () => {
  const store = useSpiralTowerStore.getState();
  store.setLiveGateBlocked(false);
  store.setAutoPlayEnabled(false);
  store.restartMatch();

  const initialVictories = useSpiralTowerStore.getState().victories;
  const initialRound = useSpiralTowerStore.getState().roundNumber;

  // Reach final summit platform (2000) while manual input is held
  store.setCharacterStepDirect(2000);
  store.setManualMoveVector(0.7, 0.9);
  store.triggerManualJump();

  // Complete 10s summit countdown to enter VITORIA
  store.setManualMoveVector(0, 0);
  for (let i = 0; i < 60; i++) {
    store.tickSimulationFrame(0.2);
  }
  const victoryState = useSpiralTowerStore.getState();
  assert.equal(victoryState.matchState, 'VITORIA');
  assert.equal(victoryState.currentStep, 2000);
  assert.equal(victoryState.victories, initialVictories + 1);

  // Simulate lingering held input right before clicking "INICIAR PRÓXIMA PARTIDA"
  store.setManualMoveVector(0.85, -0.6);
  store.triggerManualJump();
  store.restartMatch();

  const restarted = useSpiralTowerStore.getState();
  assert.equal(restarted.matchState, 'SUBINDO');
  assert.equal(restarted.currentStep, 1);
  assert.deepEqual(restarted.visitedSteps, [1]);
  assert.equal(restarted.victories, initialVictories + 1);
  assert.equal(restarted.roundNumber, initialRound + 1);
  assert.equal(restarted.manualInput.moveX, 0);
  assert.equal(restarted.manualInput.moveZ, 0);
  assert.equal(restarted.manualInput.jumpPressed, false);
  assert.equal(restarted.isPaused, false);

  // Verify the new match responds immediately to movement & jump (never frozen)
  const step1Z = restarted.character.z;
  store.setManualMoveVector(0, 1);
  store.triggerManualJump();
  store.tickSimulationFrame(0.08);
  const moved = useSpiralTowerStore.getState();
  assert.equal(moved.character.grounded, false, 'Character must jump cleanly on restarted match');
  assert.notEqual(moved.character.z, step1Z, 'Character must move freely on restarted match');
  store.setManualMoveVector(0, 0);
});
