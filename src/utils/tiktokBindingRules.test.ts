import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateConnectionButtonPermissions,
  evaluateTikTokBindingPermissions,
  extractBoundTikTokHandle,
  resolveAccountBoundHandle,
} from './tiktokBindingRules.ts';

test('extractBoundTikTokHandle treats empty strings and default placeholder as unbound (blank)', () => {
  assert.equal(extractBoundTikTokHandle(''), null);
  assert.equal(extractBoundTikTokHandle('   '), null);
  assert.equal(extractBoundTikTokHandle(null), null);
  assert.equal(extractBoundTikTokHandle(undefined), null);
  assert.equal(extractBoundTikTokHandle('aladdin_ofc'), null);
  assert.equal(extractBoundTikTokHandle('@aladdin_ofc'), null);
  assert.equal(extractBoundTikTokHandle('tiktok'), null);
  assert.equal(extractBoundTikTokHandle('@meu_canal.live'), 'meu_canal.live');
  assert.equal(extractBoundTikTokHandle('  @Streamer_BR  '), 'Streamer_BR');
});

test('resolveAccountBoundHandle returns null when only placeholder exists and prefers real binding', () => {
  assert.equal(
    resolveAccountBoundHandle({
      tiktokBinding: null,
      tiktokUsername: undefined,
      settingsTikTokUsername: 'aladdin_ofc',
    }),
    null,
  );
  assert.equal(
    resolveAccountBoundHandle({
      tiktokBinding: { username: '', boundAt: 1, unlockAt: 1, source: 'tiktok_oauth' },
      tiktokUsername: undefined,
      settingsTikTokUsername: '',
    }),
    null,
  );
  assert.equal(
    resolveAccountBoundHandle({
      tiktokBinding: { username: 'canal_real', boundAt: 1, unlockAt: 1, source: 'manual' },
      tiktokUsername: 'canal_real',
      settingsTikTokUsername: 'aladdin_ofc',
    }),
    'canal_real',
  );
});

test('regular user permissions enforce blank unbound -> permanent lock -> progressive Sync then Start', () => {
  // Step 1: Unbound regular user
  const unboundPerms = evaluateTikTokBindingPermissions({ boundHandle: null, isAdmin: false });
  assert.equal(unboundPerms.hasBoundHandle, false);
  assert.equal(unboundPerms.canEditHandle, true);
  assert.equal(unboundPerms.isLockedForUser, false);
  assert.equal(unboundPerms.requiresConfirmationModal, true);
  assert.equal(unboundPerms.requiresSyncVerification, true);

  const step1EmptyBtns = evaluateConnectionButtonPermissions({
    isAdmin: false,
    boundHandle: null,
    draftInput: '',
    isVerifiedForTarget: false,
    availableSeconds: 3600,
    browserOnline: true,
    checkingStatus: false,
    isConnecting: false,
    isConnected: false,
  });
  assert.equal(step1EmptyBtns.canBindDraft, false);
  assert.equal(step1EmptyBtns.canSyncLive, false);
  assert.equal(step1EmptyBtns.canStartLive, false);

  // Typing a valid draft enables ONLY Vincular @ — Sync and Start stay locked
  const step1DraftBtns = evaluateConnectionButtonPermissions({
    isAdmin: false,
    boundHandle: null,
    draftInput: '@streamer_novo',
    isVerifiedForTarget: false,
    availableSeconds: 3600,
    browserOnline: true,
    checkingStatus: false,
    isConnecting: false,
    isConnected: false,
  });
  assert.equal(step1DraftBtns.canBindDraft, true);
  assert.equal(step1DraftBtns.canSyncLive, false);
  assert.equal(step1DraftBtns.canStartLive, false);

  // Step 2: After binding @, input is permanently locked, Sync unlocks, Start stays locked
  const boundPerms = evaluateTikTokBindingPermissions({
    boundHandle: 'streamer_novo',
    isAdmin: false,
  });
  assert.equal(boundPerms.hasBoundHandle, true);
  assert.equal(boundPerms.canEditHandle, false);
  assert.equal(boundPerms.isLockedForUser, true);

  const step2Btns = evaluateConnectionButtonPermissions({
    isAdmin: false,
    boundHandle: 'streamer_novo',
    draftInput: 'streamer_novo',
    isVerifiedForTarget: false,
    availableSeconds: 3600,
    browserOnline: true,
    checkingStatus: false,
    isConnecting: false,
    isConnected: false,
  });
  assert.equal(step2Btns.canBindDraft, false);
  assert.equal(step2Btns.canSyncLive, true);
  assert.equal(step2Btns.canStartLive, false);

  // Step 3: After live sync succeeds, Start Live unlocks
  const step3Btns = evaluateConnectionButtonPermissions({
    isAdmin: false,
    boundHandle: 'streamer_novo',
    draftInput: 'streamer_novo',
    isVerifiedForTarget: true,
    availableSeconds: 3600,
    browserOnline: true,
    checkingStatus: false,
    isConnecting: false,
    isConnected: false,
  });
  assert.equal(step3Btns.canSyncLive, true);
  assert.equal(step3Btns.canStartLive, true);

  // With 0 hours available, Start Live remains blocked even when synced
  const step3ZeroHoursBtns = evaluateConnectionButtonPermissions({
    isAdmin: false,
    boundHandle: 'streamer_novo',
    draftInput: 'streamer_novo',
    isVerifiedForTarget: true,
    availableSeconds: 0,
    browserOnline: true,
    checkingStatus: false,
    isConnecting: false,
    isConnected: false,
  });
  assert.equal(step3ZeroHoursBtns.canStartLive, false);
});

test('admin has unlimited @ edits, no confirmation modal, and no sync verification required', () => {
  const adminPerms = evaluateTikTokBindingPermissions({
    boundHandle: 'canal_admin',
    isAdmin: true,
  });
  assert.equal(adminPerms.canEditHandle, true);
  assert.equal(adminPerms.isLockedForUser, false);
  assert.equal(adminPerms.requiresConfirmationModal, false);
  assert.equal(adminPerms.requiresSyncVerification, false);

  // Even without sync verification and with 0 wallet seconds, admin can immediately sync and start any typed @
  const adminBtns = evaluateConnectionButtonPermissions({
    isAdmin: true,
    boundHandle: 'canal_admin',
    draftInput: '@qualquer_outro_perfil',
    isVerifiedForTarget: false,
    availableSeconds: 0,
    browserOnline: true,
    checkingStatus: false,
    isConnecting: false,
    isConnected: false,
  });
  assert.equal(adminBtns.targetHandle, 'qualquer_outro_perfil');
  assert.equal(adminBtns.canBindDraft, true);
  assert.equal(adminBtns.canSyncLive, true);
  assert.equal(adminBtns.canStartLive, true);
});
