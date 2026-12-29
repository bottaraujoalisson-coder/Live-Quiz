import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FIXED_FOOTER_HEIGHT_PCT,
  FIXED_HEADER_HEIGHT_PCT,
  PLAYABLE_SAFE_BOTTOM_PCT,
  PLAYABLE_SAFE_TOP_PCT,
  applyQuickPresetToElement,
  clampGameLayoutElementRect,
  computeDraggedGameElementRect,
  computeResizedGameElementRect,
  createDefaultStudioGameLayout,
  resetGameLayoutScope,
  resetSingleGameElement,
  resolveGameElementRect,
  sanitizeStudioGameLayoutSettings,
  updateGameElementRect,
} from './gameLayoutHelpers.ts';

test('fixed header and footer safe-zone constants reserve exact 5% top and 5% bottom', () => {
  assert.equal(FIXED_HEADER_HEIGHT_PCT, 5);
  assert.equal(FIXED_FOOTER_HEIGHT_PCT, 5);
  assert.equal(PLAYABLE_SAFE_TOP_PCT, 5);
  assert.equal(PLAYABLE_SAFE_BOTTOM_PCT, 95);
});

test('clampGameLayoutElementRect never allows an element to cross top 5% header or bottom 5% footer', () => {
  const aboveHeader = clampGameLayoutElementRect({
    id: 'scoreboard',
    xPct: -20,
    yPct: 0,
    widthPct: 50,
    heightPct: 12,
    visible: true,
    zIndex: 20,
  });
  assert.equal(aboveHeader.xPct, 0);
  assert.equal(aboveHeader.yPct, 5);
  assert.ok(aboveHeader.yPct + aboveHeader.heightPct <= 95);

  const overFooter = clampGameLayoutElementRect({
    id: 'gifts',
    xPct: 80,
    yPct: 92,
    widthPct: 40,
    heightPct: 20,
    visible: true,
    zIndex: 20,
  });
  assert.equal(overFooter.xPct, 60);
  assert.equal(overFooter.yPct, 75);
  assert.equal(overFooter.yPct + overFooter.heightPct, 95);
});

test('computeDraggedGameElementRect snaps to center X and clamps strictly inside [5%, 95%] Y', () => {
  const start = resolveGameElementRect(createDefaultStudioGameLayout(), 'global', 'ranking');
  const draggedFarUp = computeDraggedGameElementRect({
    startRect: start,
    deltaXPct: 0,
    deltaYPct: -80,
  });
  assert.equal(draggedFarUp.rect.yPct, 5);

  const draggedFarDown = computeDraggedGameElementRect({
    startRect: start,
    deltaXPct: 0,
    deltaYPct: 95,
  });
  assert.equal(draggedFarDown.rect.yPct + draggedFarDown.rect.heightPct, 95);

  const draggedCenterX = computeDraggedGameElementRect({
    startRect: { ...start, xPct: 10, widthPct: 40 },
    deltaXPct: 20.5, // center becomes 50.5 -> snaps to 50 -> xPct = 30
    deltaYPct: 0,
  });
  assert.equal(draggedCenterX.rect.xPct, 30);
  assert.ok(draggedCenterX.guides.some((g) => g.axis === 'x' && g.pct === 50));
});

test('computeResizedGameElementRect enforces min/max bounds and never enters fixed 5% zones', () => {
  const base = resolveGameElementRect(createDefaultStudioGameLayout(), 'global', 'camera');
  const northOvershoot = computeResizedGameElementRect({
    startRect: base,
    handle: 'n',
    deltaXPct: 0,
    deltaYPct: -60,
  });
  assert.ok(northOvershoot.yPct >= 5);

  const southOvershoot = computeResizedGameElementRect({
    startRect: { ...base, yPct: 75, heightPct: 18 },
    handle: 's',
    deltaXPct: 0,
    deltaYPct: 50,
  });
  assert.ok(southOvershoot.yPct + southOvershoot.heightPct <= 95);
});

test('per-game overrides merge onto global layout and reset cleanly without touching global', () => {
  const initial = createDefaultStudioGameLayout();
  const updatedGlobal = updateGameElementRect(initial, 'global', 'scoreboard', {
    xPct: 10,
    yPct: 12,
    widthPct: 80,
  });
  const updatedCommunity = updateGameElementRect(updatedGlobal, 'community', 'scoreboard', {
    yPct: 60,
  });

  const resolvedGlobal = resolveGameElementRect(updatedCommunity, 'global', 'scoreboard');
  const resolvedCommunity = resolveGameElementRect(updatedCommunity, 'community', 'scoreboard');
  const resolvedSpiral = resolveGameElementRect(updatedCommunity, 'spiral', 'scoreboard');

  assert.equal(resolvedGlobal.yPct, 12);
  assert.equal(resolvedCommunity.yPct, 60);
  assert.equal(resolvedCommunity.widthPct, 80);
  assert.equal(resolvedSpiral.yPct, 12);

  const afterResetSingle = resetSingleGameElement(updatedCommunity, 'community', 'scoreboard');
  assert.equal(resolveGameElementRect(afterResetSingle, 'community', 'scoreboard').yPct, 12);

  const afterResetScope = resetGameLayoutScope(updatedCommunity, 'community');
  assert.equal(afterResetScope.byGame.community, undefined);
  assert.equal(resolveGameElementRect(afterResetScope, 'global', 'scoreboard').yPct, 12);
});

test('sanitizeStudioGameLayoutSettings rejects NaN/out-of-bounds payloads safely', () => {
  const sanitized = sanitizeStudioGameLayoutSettings(undefined, {
    enabled: true,
    elements: {
      scoreboard: {
        xPct: Number.NaN,
        yPct: -999,
        widthPct: 500,
        heightPct: 500,
        visible: false,
      },
    },
    byGame: {
      'battle-tiktok': {
        ranking: {
          yPct: 99,
          heightPct: 30,
        },
      },
    },
  });

  assert.equal(sanitized.enabled, true);
  assert.equal(sanitized.lockSafeZones, true);
  assert.equal(sanitized.elements.scoreboard.yPct, 5);
  assert.equal(sanitized.elements.scoreboard.visible, false);
  assert.ok(
    sanitized.elements.scoreboard.yPct + sanitized.elements.scoreboard.heightPct <= 95,
  );
  const bttRanking = resolveGameElementRect(sanitized, 'battle-tiktok', 'ranking');
  assert.ok(bttRanking.yPct >= 5);
  assert.ok(bttRanking.yPct + bttRanking.heightPct <= 95);
});

test('applyQuickPresetToElement positions inside safe bounds', () => {
  const base = resolveGameElementRect(createDefaultStudioGameLayout(), 'global', 'timer');
  const topRect = applyQuickPresetToElement(base, 'top');
  assert.equal(topRect.yPct, 6);
  const bottomRect = applyQuickPresetToElement(base, 'bottom');
  assert.equal(bottomRect.yPct + bottomRect.heightPct, 94);
  const fullW = applyQuickPresetToElement(base, 'full-width');
  assert.equal(fullW.xPct, 3);
  assert.ok(fullW.widthPct <= 90); // respects timer maxWidthPct = 90
});
