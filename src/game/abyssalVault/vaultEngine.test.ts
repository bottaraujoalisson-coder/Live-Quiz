import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_VAULT_SETTINGS } from './vaultConfig.ts';
import {
  applyChatMessage,
  applyFollowOrSubEvent,
  applyLikesBatch,
  applyShareEvent,
  applyVaultGift,
  boardCrewMember,
  createInitialVaultState,
  ejectCrewMember,
  parseVaultChatCommand,
  performDescentStep,
  tickVaultState,
  triggerGoldenOxygenBubble,
} from './vaultEngine.ts';

test('parseVaultChatCommand handles accents, prefixes, numbers, and case variants', () => {
  assert.equal(parseVaultChatCommand('ENTRAR'), 'join');
  assert.equal(parseVaultChatCommand('!entrar agora'), 'join');
  assert.equal(parseVaultChatCommand('1'), 'join');
  assert.equal(parseVaultChatCommand('SAIR'), 'eject');
  assert.equal(parseVaultChatCommand('2'), 'eject');
  assert.equal(parseVaultChatCommand('ESQ'), 'vote_left');
  assert.equal(parseVaultChatCommand('direita'), 'vote_right');
  assert.equal(parseVaultChatCommand('descer!'), 'taunt');
  assert.equal(parseVaultChatCommand('oi pessoal'), null);
});

test('boarding allows free entry during boarding and late entry up to 200m with penalty, queueing after 200m', () => {
  let state = createInitialVaultState(DEFAULT_VAULT_SETTINGS, 1000, true);
  state = boardCrewMember(state, { userId: 'u1', username: 'marina' }, 1100).state;
  assert.equal(state.crew.length, 1);
  assert.equal(state.crew[0].lateEntryPenalty, 1.0);

  // Dive to depth 2 (200m)
  state = performDescentStep(state, DEFAULT_VAULT_SETTINGS, 2000, () => 0.2);
  state = performDescentStep(state, DEFAULT_VAULT_SETTINGS, 3000, () => 0.2);
  assert.equal(state.depthLevel, 2);

  // Late entry at 200m gets 0.75 penalty
  const lateRes = boardCrewMember(state, { userId: 'u2', username: 'lucas' }, 3100);
  state = lateRes.state;
  assert.equal(lateRes.boarded, true);
  assert.equal(state.crew[1].lateEntryPenalty, 0.75);

  // Dive to depth 3 (300m) -> subsequent entries are queued for next round
  state = performDescentStep(state, DEFAULT_VAULT_SETTINGS, 4000, () => 0.2);
  assert.equal(state.depthLevel, 3);
  const queuedRes = boardCrewMember(state, { userId: 'u3', username: 'kaio' }, 4100);
  assert.equal(queuedRes.boarded, false);
  assert.equal(queuedRes.queued, true);
  assert.equal(queuedRes.state.nextBoardingQueue.length, 1);
});

test('ejection saves 100% of current gold and awards +20% courage bonus on subsequent implosion', () => {
  let state = createInitialVaultState(DEFAULT_VAULT_SETTINGS, 1000, true);
  state = boardCrewMember(state, { userId: 'u1', username: 'marina' }, 1100).state;
  state = boardCrewMember(state, { userId: 'u2', username: 'lucas' }, 1200).state;

  // Dive to depth 2 (200m -> 200 base gold)
  state = performDescentStep(state, DEFAULT_VAULT_SETTINGS, 2000, () => 0.2);
  state = performDescentStep(state, DEFAULT_VAULT_SETTINGS, 3000, () => 0.2);
  assert.equal(state.crew[0].currentGold, 200);

  // Marina ejects at 200m
  const ejectRes = ejectCrewMember(state, 'u1', DEFAULT_VAULT_SETTINGS, 3200);
  state = ejectRes.state;
  assert.equal(ejectRes.ejected, true);
  assert.equal(ejectRes.goldSaved, 200);
  assert.equal(state.escapePods.length, 1);

  // Force hull low and implode on next descent while Lucas stays aboard
  state = { ...state, hull: 15, depthLevel: 9 };
  state = performDescentStep(state, DEFAULT_VAULT_SETTINGS, 5000, () => 0.9);
  assert.equal(state.phase, 'podium');
  assert.equal(state.podium?.outcome, 'implosion');
  assert.equal(state.podium?.bravest?.userId, 'u1');
  assert.equal(state.podium?.bravest?.courageBonus, 40);
  assert.equal(state.podium?.biggestSink?.userId, 'u2');
  assert.equal(state.profiles.u1.totalSavedGold, 240);
  assert.equal(state.profiles.u2.totalSavedGold, 0);
});

test('collective likes weld repairs +8% hull and awards engineer points even after ejection', () => {
  let state = createInitialVaultState(DEFAULT_VAULT_SETTINGS, 1000, true);
  state = boardCrewMember(state, { userId: 'u1', username: 'marina' }, 1100).state;
  state = boardCrewMember(state, { userId: 'u2', username: 'lucas' }, 1150).state;
  state = performDescentStep(state, DEFAULT_VAULT_SETTINGS, 2000, () => 0.2);
  state = ejectCrewMember(state, 'u1', DEFAULT_VAULT_SETTINGS, 2100).state;
  state = { ...state, hull: 60 };

  state = applyLikesBatch(state, { userId: 'u1', username: 'marina' }, 110, DEFAULT_VAULT_SETTINGS, 2500);
  assert.equal(state.hull, 68);
  assert.equal(state.likesProgress, 10);
  assert.equal(state.profiles.u1.engineerPoints, 25);
});

test('gifts, shares, follows, and golden oxygen bubbles modify risk, shield, and rewards accurately', () => {
  let state = createInitialVaultState(DEFAULT_VAULT_SETTINGS, 1000, true);
  state = boardCrewMember(state, { userId: 'u1', username: 'marina' }, 1100).state;

  // Share reduces next damage by -10%
  state = applyShareEvent(state, { userId: 'u1', username: 'marina' }, DEFAULT_VAULT_SETTINGS, 1200);
  assert.equal(state.nextLevelRiskDeltaPct, -10);

  // Follow grants golden helmet (+10% gold)
  state = applyFollowOrSubEvent(state, { userId: 'u1', username: 'marina' }, 'follow', DEFAULT_VAULT_SETTINGS, 1300);
  assert.equal(state.crew[0].hasGoldenHelmet, true);

  // Sonar reveals pending outcome
  const sonarRes = applyVaultGift(state, { userId: 'u1', username: 'marina' }, 'low', DEFAULT_VAULT_SETTINGS, 'sonar_scan', 2000);
  state = sonarRes.state;
  assert.equal(state.sonar.active, true);

  // Titanium shield absorbs 100% of next descent damage
  const shieldRes = applyVaultGift(state, { userId: 'u1', username: 'marina' }, 'high', DEFAULT_VAULT_SETTINGS, 'titanium_shield', 12000);
  state = shieldRes.state;
  assert.equal(state.shieldActiveForNextDescent, true);

  state = { ...state, hull: 50 };
  state = triggerGoldenOxygenBubble(state, DEFAULT_VAULT_SETTINGS, 12500);
  assert.equal(state.hull, 65);
  assert.equal(state.nextLevelRewardMult, 2);

  state = performDescentStep(state, DEFAULT_VAULT_SETTINGS, 13000, () => 0.5);
  assert.equal(state.hull, 65);
  assert.equal(state.lastHullDamage, 0);
});

test('reaching depth 10 (1000m) with intact hull awards 2x Epic Victory bonus and promotes diver rank', () => {
  let state = createInitialVaultState(DEFAULT_VAULT_SETTINGS, 1000, true);
  state = boardCrewMember(state, { userId: 'u1', username: 'marina' }, 1100).state;
  state = { ...state, hull: 80, depthLevel: 9 };

  state = performDescentStep(state, DEFAULT_VAULT_SETTINGS, 2000, () => 0.1);
  assert.equal(state.phase, 'podium');
  assert.equal(state.podium?.outcome, 'victory_1000m');
  assert.equal(state.profiles.u1.totalSavedGold, 36000);
  assert.equal(state.profiles.u1.rankId, 'capitao_abissal');
});

test('bifurcation vote counts ESQ vs DIR and tickVaultState auto-restarts after podium', () => {
  let state = createInitialVaultState(DEFAULT_VAULT_SETTINGS, 1000, true);
  state = boardCrewMember(state, { userId: 'u1', username: 'marina' }, 1100).state;
  state = { ...state, hull: 95, depthLevel: 2 };

  // Depth 3 opens bifurcation
  state = performDescentStep(state, DEFAULT_VAULT_SETTINGS, 2000, () => 0.1);
  assert.equal(state.bifurcation.active, true);

  state = applyChatMessage(state, { userId: 'u1', username: 'marina' }, 'DIR', DEFAULT_VAULT_SETTINGS, 2500);
  assert.equal(state.bifurcation.rightVotes, 1);

  // Force podium and tick beyond podiumEndsAt -> auto-restarts round 2
  state = { ...state, phase: 'podium', screenState: 'gameover', phaseEndsAt: 3000 };
  state = tickVaultState(state, DEFAULT_VAULT_SETTINGS, 4000);
  assert.equal(state.roundNumber, 2);
  assert.equal(state.phase, 'boarding');
  assert.equal(state.screenState, 'playing');
});
