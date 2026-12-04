import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeAlignmentGuides,
  computeResizedPercentageBox,
  computeResizedPixelBox,
  convertLeftTopPctToAnchorPct,
  resolveAnchorLeftTopPx,
} from './studioEditorHelpers';

test('computeResizedPixelBox widens LivePix cleanly from right edge while pinning left edge', () => {
  const stageW = 400;
  const stageH = 700;
  const start = resolveAnchorLeftTopPx(200, 100, stageW, stageH, 50, null, 'top');
  assert.equal(start.leftPx, 100);
  assert.equal(start.topPx, 12);

  const widened = computeResizedPixelBox({
    handle: 'e',
    startWidthPx: 200,
    startHeightPx: 100,
    startLeftPx: start.leftPx,
    startTopPx: start.topPx,
    deltaXPx: 60,
    deltaYPx: 0,
    minWidthPx: 40,
    maxWidthPx: 2400,
    minHeightPx: 32,
    maxHeightPx: 1400,
    stageWidthPx: stageW,
    stageHeightPx: stageH,
    preserveVerticalAxis: true,
    startPosYPct: null,
  });
  assert.equal(widened.widthPx, 260);
  assert.equal(widened.heightPx, 100);
  assert.equal(widened.posYPct, null);

  // Verify left edge remained pinned at 100px
  const afterLeft = resolveAnchorLeftTopPx(
    widened.widthPx,
    widened.heightPx,
    stageW,
    stageH,
    widened.posXPct,
    widened.posYPct,
    'top',
  ).leftPx;
  assert.ok(Math.abs(afterLeft - 100) < 1);
});

test('computeResizedPixelBox supports dragging left and top handles smoothly with min bounds', () => {
  const shrunk = computeResizedPixelBox({
    handle: 'nw',
    startWidthPx: 160,
    startHeightPx: 90,
    startLeftPx: 120,
    startTopPx: 200,
    deltaXPx: 200,
    deltaYPx: 150,
    minWidthPx: 40,
    maxWidthPx: 2400,
    minHeightPx: 32,
    maxHeightPx: 1400,
    stageWidthPx: 400,
    stageHeightPx: 700,
    preserveVerticalAxis: false,
    startPosYPct: null,
  });
  assert.equal(shrunk.widthPx, 40);
  assert.equal(shrunk.heightPx, 32);
  assert.notEqual(shrunk.posYPct, null);
});

test('computeResizedPercentageBox resizes floating camera handles cleanly within bounds', () => {
  const resized = computeResizedPercentageBox({
    handle: 'se',
    startWidthPct: 30,
    startHeightPct: 20,
    startLeftPct: 10,
    startTopPct: 10,
    deltaXPct: 15,
    deltaYPct: 10,
    minWidthPct: 15,
    maxWidthPct: 100,
    minHeightPct: 12,
    maxHeightPct: 85,
  });
  assert.equal(resized.widthPct, 45);
  assert.equal(resized.heightPct, 30);
});

test('computeAlignmentGuides snaps smoothly to stage center, margins, and peer elements', () => {
  const centerSnap = computeAlignmentGuides({
    rect: { leftPct: 39.2, topPct: 44.5, widthPct: 20, heightPct: 10 },
    snapThresholdPct: 2,
  });
  assert.equal(centerSnap.snappedLeftPct, 40);
  assert.equal(centerSnap.snappedTopPct, 45);
  assert.equal(centerSnap.activeGuides.length, 2);
  assert.equal(centerSnap.activeGuides[0].label, 'Centro X');
  assert.equal(centerSnap.activeGuides[1].label, 'Centro Y');

  const anchor = convertLeftTopPctToAnchorPct(
    centerSnap.snappedLeftPct,
    centerSnap.snappedTopPct,
    20,
    10,
  );
  assert.equal(anchor.posXPct, 50);
  assert.equal(anchor.posYPct, 50);

  const peerAlign = computeAlignmentGuides({
    rect: { leftPct: 14.5, topPct: 70, widthPct: 20, heightPct: 10 },
    peers: [{ leftPct: 14, topPct: 10, widthPct: 30, heightPct: 20 }],
    snapThresholdPct: 1.5,
  });
  assert.equal(peerAlign.snappedLeftPct, 14);
  assert.ok(peerAlign.activeGuides.some((g) => g.kind === 'peer' && g.axis === 'vertical'));

  // Split camera (0..26% top) lets overlays snap inside the camera center (Y = 13%)
  const insideSplitCamera = computeAlignmentGuides({
    rect: { leftPct: 29.8, topPct: 8.5, widthPct: 40, heightPct: 10 },
    peers: [{ leftPct: 0, topPct: 0, widthPct: 100, heightPct: 26 }],
    snapThresholdPct: 1.8,
  });
  assert.equal(insideSplitCamera.snappedLeftPct, 30);
  assert.equal(insideSplitCamera.snappedTopPct, 8);
  assert.ok(
    insideSplitCamera.activeGuides.some((g) => g.axis === 'vertical' && g.label === 'Centro X'),
  );
  assert.ok(
    insideSplitCamera.activeGuides.some(
      (g) => g.axis === 'horizontal' && g.kind === 'peer' && g.posPct === 13,
    ),
  );
});

