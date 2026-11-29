import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TowerAudioController,
  computeCountdownTickFrequency,
  computeFootstepPitch,
  computeStepClimbFrequency,
  shouldTriggerFootstep,
} from './spiralTowerAudio';

test('computeStepClimbFrequency returns a consistent standardized harmonic frequency across all platforms', () => {
  const f1 = computeStepClimbFrequency(1);
  const f2 = computeStepClimbFrequency(2);
  const f154 = computeStepClimbFrequency(154);
  assert.equal(f1, 523.25);
  assert.equal(f2, f1, 'Platform step sound must stay standardized across steps');
  assert.equal(f154, f1, 'Platform step sound must stay uniform at higher steps');
});

test('computeFootstepPitch alternates subtly and uniformly between left and right steps', () => {
  const left = computeFootstepPitch(0);
  const right = computeFootstepPitch(1);
  assert.ok(left < 1.0 && right > 1.0, `Expected left < 1.0 and right > 1.0, got ${left}, ${right}`);
  assert.ok(Math.abs(right - left) <= 0.05, 'Pitch variation must stay standardized and subtle');
});

test('computeCountdownTickFrequency escalates cleanly during final 3 seconds', () => {
  const t10 = computeCountdownTickFrequency(10);
  const t4 = computeCountdownTickFrequency(4);
  const t3 = computeCountdownTickFrequency(3);
  const t2 = computeCountdownTickFrequency(2);
  const t1 = computeCountdownTickFrequency(1);
  assert.equal(t10, t4);
  assert.ok(t3 > t4 && t2 > t3 && t1 > t2, 'Final 3..2..1 countdown ticks must escalate in pitch');
});

test('shouldTriggerFootstep enforces anti-spam minimum interval', () => {
  assert.equal(shouldTriggerFootstep(1000, 900, 200), false);
  assert.equal(shouldTriggerFootstep(1200, 1000, 200), true);
  assert.equal(shouldTriggerFootstep(1500, 1200, 200), true);
});

test('TowerAudioController respects mute state, throttles footsteps, and handles all game SFX safely without AudioContext', () => {
  const audio = new TowerAudioController(false);
  assert.equal(audio.isMuted(), false);

  assert.equal(audio.playJump(), true);
  assert.equal(audio.getLastSoundPlayed(), 'jump');

  assert.equal(audio.playLand(2, true), true);
  assert.equal(audio.getLastSoundPlayed(), 'step_climb');

  assert.equal(audio.playLand(2, false), true);
  assert.equal(audio.getLastSoundPlayed(), 'land');

  assert.equal(audio.playFootstep(1000), true);
  assert.equal(audio.playFootstep(1050), false, 'Rapid footstep within 200ms should be throttled');
  assert.equal(audio.playFootstep(1250), true);

  assert.equal(audio.playHeroGift(5), true);
  assert.equal(audio.getLastSoundPlayed(), 'gift_hero');

  assert.equal(audio.playVillainGift(10), true);
  assert.equal(audio.getLastSoundPlayed(), 'gift_villain');

  assert.equal(audio.playSummitReach(), true);
  assert.equal(audio.getLastSoundPlayed(), 'summit_reach');

  assert.equal(audio.playCountdownTick(3), true);
  assert.equal(audio.getLastSoundPlayed(), 'countdown_tick');

  assert.equal(audio.playVictory(), true);
  assert.equal(audio.getLastSoundPlayed(), 'victory');

  assert.equal(audio.playRoundFinish('hero'), true);
  assert.equal(audio.getLastSoundPlayed(), 'round_finish');

  assert.equal(audio.playMatchStart(), true);
  assert.equal(audio.getLastSoundPlayed(), 'match_start');

  assert.equal(audio.playShieldActivate(), true);
  assert.equal(audio.getLastSoundPlayed(), 'shield_activate');

  assert.equal(audio.playShieldBlock(), true);
  assert.equal(audio.getLastSoundPlayed(), 'shield_block');

  // Muted controller suppresses all playback cleanly
  audio.setMuted(true);
  assert.equal(audio.isMuted(), true);
  const countBeforeMute = audio.getPlayedCount();
  assert.equal(audio.playJump(), false);
  assert.equal(audio.playHeroGift(3), false);
  assert.equal(audio.playShieldActivate(), false);
  assert.equal(audio.playShieldBlock(), false);
  assert.equal(audio.playVictory(), false);
  assert.equal(audio.getPlayedCount(), countBeforeMute);
});

test('TowerAudioController manages upbeat background music lifecycle cleanly across start, mute, unmute, and stop', () => {
  const audio = new TowerAudioController(false);
  assert.equal(audio.isBgmPlaying(), false);

  assert.equal(audio.startBgm(), true);
  assert.equal(audio.isBgmPlaying(), true);

  audio.setMuted(true);
  assert.equal(audio.isBgmPlaying(), false, 'Muting must pause background music');

  audio.setMuted(false);
  assert.equal(audio.isBgmPlaying(), true, 'Unmuting must resume desired background music');

  audio.stopBgm();
  assert.equal(audio.isBgmPlaying(), false, 'Stopping BGM must turn it off cleanly');
});

test('TowerAudioController supports independent BGM mute without silencing game SFX', () => {
  const audio = new TowerAudioController(false);
  audio.setBgmMuted(false);
  assert.equal(audio.isBgmMuted(), false);
  assert.equal(audio.startBgm(), true);
  assert.equal(audio.isBgmPlaying(), true);

  // Mute ONLY background music
  const mutedAfterToggle = audio.toggleBgmMute();
  assert.equal(mutedAfterToggle, true);
  assert.equal(audio.isBgmMuted(), true);
  assert.equal(audio.isBgmPlaying(), false, 'BGM must stop playing when bgmMuted is true');
  assert.equal(audio.startBgm(), false, 'startBgm returns false while bgmMuted is true');

  // Master SFX remain unmuted and play normally
  assert.equal(audio.isMuted(), false);
  assert.equal(audio.playJump(), true);
  assert.equal(audio.playLand(3, true), true);
  assert.equal(audio.playHeroGift(5), true);

  // Unmuting BGM resumes desired background music immediately
  audio.setBgmMuted(false);
  assert.equal(audio.isBgmMuted(), false);
  assert.equal(audio.isBgmPlaying(), true);
});

