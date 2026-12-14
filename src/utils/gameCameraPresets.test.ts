import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BATTLE_ARENA_LAYOUT_SPEC,
  GAME_CAMERA_PRESETS,
  getBattleArenaBand2GridColumns,
  getBattleArenaDuelGridColumns,
  getBattleArenaGridTemplateRows,
  getBattleArenaSubRowFractions,
  getGameCameraPreset,
  resolveGameCameraLayout,
  validateBattleArenaLayoutSpec,
  type GameCameraId,
} from './gameCameraPresets';

test('Battle Arena layout spec has 9 bands summing strictly to 100% with exact blueprint proportions', () => {
  const validation = validateBattleArenaLayoutSpec(BATTLE_ARENA_LAYOUT_SPEC);
  assert.equal(validation.valid, true, validation.errors.join('; '));
  assert.equal(validation.totalHeightPct, 100);

  assert.equal(getBattleArenaGridTemplateRows(), '5% 20% 5% 13% 10% 12% 25% 5% 5%');
  assert.equal(getBattleArenaBand2GridColumns(), '25% 50% 25%');
  assert.equal(getBattleArenaDuelGridColumns(), '37.5% 25% 37.5%');
  assert.equal(getBattleArenaSubRowFractions('coins'), '3fr 10fr');
  assert.equal(getBattleArenaSubRowFractions('likes'), '2fr 8fr');
  assert.equal(getBattleArenaSubRowFractions('daily'), '2fr 10fr');
});

test('Battle Arena predefined camera preset matches exact 50% width x 20% height below 5% controls', () => {
  const preset = getGameCameraPreset('battle-tiktok');
  assert.equal(preset.mode, 'battle-arena-embedded');
  assert.deepEqual(preset.battleEmbeddedRect, {
    topPct: 5,
    heightPct: 20,
    leftColPct: 25,
    widthPct: 50,
    rightColPct: 25,
  });

  const activeLayout = resolveGameCameraLayout('battle-tiktok', true);
  assert.equal(activeLayout.active, true);
  assert.equal(activeLayout.isBattleEmbedded, true);
  assert.equal(activeLayout.isSplitTop, false);
  assert.equal(activeLayout.isPip, false);
  assert.equal(activeLayout.battleEmbeddedRect?.widthPct, 50);
  assert.equal(activeLayout.battleEmbeddedRect?.heightPct, 20);

  const inactiveLayout = resolveGameCameraLayout('battle-tiktok', false);
  assert.equal(inactiveLayout.active, false);
  assert.equal(inactiveLayout.isBattleEmbedded, false);
});

test('Every registered game has a valid predefined camera preset and layout resolution', () => {
  const gameIds: GameCameraId[] = [
    'battle-tiktok',
    'community-tower',
    'tower',
    'cockroach-wedding',
    'abyssal-vault',
    'ranking-arena',
    'ranking',
  ];

  for (const id of gameIds) {
    const preset = GAME_CAMERA_PRESETS[id];
    assert.ok(preset, `Missing preset for ${id}`);
    assert.equal(preset.gameId, id);
    assert.ok(preset.splitHeightPct >= 18 && preset.splitHeightPct <= 45);

    const enabled = resolveGameCameraLayout(id, true);
    assert.equal(enabled.active, true);
    if (preset.mode === 'split-top') {
      assert.equal(enabled.isSplitTop, true);
      assert.equal(enabled.splitHeightPct + enabled.gameHeightPct, 100);
    }

    const disabled = resolveGameCameraLayout(id, false);
    assert.equal(disabled.active, false);
    assert.equal(disabled.isSplitTop, false);
    assert.equal(disabled.gameHeightPct, 100);
  }
});
