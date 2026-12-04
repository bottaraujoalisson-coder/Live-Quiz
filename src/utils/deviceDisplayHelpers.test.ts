import assert from 'node:assert/strict';
import test from 'node:test';
import {
  normalizeDeviceDisplayMetrics,
  resolvePreviewTargetResolution,
  resolveStageFrameBox,
} from './deviceDisplayHelpers';

test('normalizeDeviceDisplayMetrics detects portrait and landscape orientations accurately', () => {
  const phone = normalizeDeviceDisplayMetrics({
    innerWidth: 390,
    innerHeight: 844,
    screenWidth: 390,
    screenHeight: 844,
    devicePixelRatio: 3,
  });
  assert.equal(phone.viewportWidth, 390);
  assert.equal(phone.viewportHeight, 844);
  assert.equal(phone.orientation, 'portrait');
  assert.equal(phone.devicePixelRatio, 3);

  const desktop = normalizeDeviceDisplayMetrics({
    innerWidth: 1440,
    innerHeight: 900,
    screenWidth: 1920,
    screenHeight: 1080,
  });
  assert.equal(desktop.orientation, 'landscape');
  assert.equal(desktop.viewportWidth, 1440);
  assert.equal(desktop.viewportHeight, 900);
});

test('resolvePreviewTargetResolution applies user device resolution in device mode and honors 9:16 / 16:9 overrides', () => {
  const phone = normalizeDeviceDisplayMetrics({ innerWidth: 412, innerHeight: 915 });
  const deviceTarget = resolvePreviewTargetResolution('device', phone);
  assert.equal(deviceTarget.widthPx, 412);
  assert.equal(deviceTarget.heightPx, 915);
  assert.equal(deviceTarget.orientation, 'portrait');
  assert.equal(deviceTarget.aspect, '9:16');
  assert.equal(deviceTarget.referenceCssWidth, 412);

  const widescreen = resolvePreviewTargetResolution('16:9', phone);
  assert.equal(widescreen.widthPx, 1920);
  assert.equal(widescreen.heightPx, 1080);
  assert.equal(widescreen.orientation, 'landscape');
  assert.equal(widescreen.aspect, '16:9');
});

test('resolveStageFrameBox scales responsively without exceeding available width or height', () => {
  const desktopFrame = resolveStageFrameBox(680, 400, 16 / 9);
  assert.equal(desktopFrame.widthPx, 680);
  assert.ok(desktopFrame.heightPx <= 400);

  const portraitFrame = resolveStageFrameBox(320, 500, 390 / 844);
  assert.ok(portraitFrame.widthPx <= 320);
  assert.ok(portraitFrame.heightPx <= 500);
});
