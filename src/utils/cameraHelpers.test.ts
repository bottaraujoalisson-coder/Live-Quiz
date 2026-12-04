import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildVideoConstraints,
  classifyCameraError,
  clampCameraPipSizePct,
  getCameraPipCornerClass,
  getCameraSplitPercentages,
  isCameraPipPosition,
  pickNextVideoDeviceId,
  shouldDefaultMirror,
  toggleFacingMode,
} from './cameraHelpers.ts';

describe('cameraHelpers', () => {
  it('calculates clean top/bottom percentages so live camera stays on top and game stays on bottom', () => {
    const towerStd = getCameraSplitPercentages('standard', 'tower');
    assert.equal(towerStd.topPct + towerStd.bottomPct, 100);
    assert.ok(towerStd.topPct >= 30 && towerStd.bottomPct >= 50);

    const quizStd = getCameraSplitPercentages('standard', 'quiz');
    assert.equal(quizStd.topPct + quizStd.bottomPct, 100);
    assert.ok(quizStd.bottomPct >= 60);

    for (const preset of ['compact', 'standard', 'balanced'] as const) {
      for (const ctx of ['tower', 'quiz'] as const) {
        const res = getCameraSplitPercentages(preset, ctx);
        assert.equal(res.topPct + res.bottomPct, 100);
      }
    }
  });

  it('defaults mirror ON for front camera and OFF for rear camera', () => {
    assert.equal(shouldDefaultMirror('user'), true);
    assert.equal(shouldDefaultMirror('environment'), false);
    assert.equal(toggleFacingMode('user'), 'environment');
    assert.equal(toggleFacingMode('environment'), 'user');
  });

  it('handles split and PiP camera positioning helpers safely', () => {
    assert.equal(isCameraPipPosition('top'), false);
    assert.equal(isCameraPipPosition('bottom'), false);
    assert.equal(isCameraPipPosition('pip-top-right'), true);
    assert.equal(isCameraPipPosition('pip-bottom-left'), true);
    assert.equal(clampCameraPipSizePct(10), 20);
    assert.equal(clampCameraPipSizePct(80), 50);
    assert.equal(clampCameraPipSizePct(34), 34);
    assert.ok(getCameraPipCornerClass('pip-top-left').includes('left-2.5'));
    assert.ok(getCameraPipCornerClass('pip-bottom-right').includes('right-2.5'));
  });

  it('builds exact deviceId constraints when a specific webcam is selected', () => {
    const specific = buildVideoConstraints('user', 'cam-usb-2');
    assert.deepEqual(specific.deviceId, { exact: 'cam-usb-2' });
    assert.equal('facingMode' in specific, false);

    const byFacing = buildVideoConstraints('environment', null);
    assert.deepEqual(byFacing.facingMode, { ideal: 'environment' });
  });

  it('cycles through multiple camera devices cleanly', () => {
    const devices = [{ deviceId: 'cam-1' }, { deviceId: 'cam-2' }, { deviceId: 'cam-3' }];
    assert.equal(pickNextVideoDeviceId(devices, null), 'cam-2');
    assert.equal(pickNextVideoDeviceId(devices, 'cam-1'), 'cam-2');
    assert.equal(pickNextVideoDeviceId(devices, 'cam-2'), 'cam-3');
    assert.equal(pickNextVideoDeviceId(devices, 'cam-3'), 'cam-1');
    assert.equal(pickNextVideoDeviceId([{ deviceId: 'only-1' }], 'only-1'), null);
  });

  it('classifies browser camera errors into clear Portuguese guidance', () => {
    assert.match(classifyCameraError({ name: 'NotAllowedError' }), /Permissão de câmera negada/i);
    assert.match(classifyCameraError({ name: 'NotFoundError' }), /Nenhuma câmera foi encontrada/i);
    assert.match(classifyCameraError({ name: 'NotReadableError' }), /já está em uso/i);
    assert.match(classifyCameraError(new Error('unknown')), /Não foi possível iniciar a câmera/i);
  });
});
