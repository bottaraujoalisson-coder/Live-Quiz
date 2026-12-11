import test from 'node:test';
import assert from 'node:assert/strict';
import {
  shouldAcceptMirrorEnvelope,
  type LiveMirrorEnvelope,
} from './useLiveMirrorSync.ts';

test('shouldAcceptMirrorEnvelope accepts initial valid envelope for matching game and account', () => {
  const incoming: LiveMirrorEnvelope = {
    gameId: 'cockroach-wedding',
    accountId: 'acc-1',
    username: 'levelup',
    version: 1,
    updatedAt: 10_000,
    source: 'broadcast-channel',
    state: { guests: [] },
  };
  assert.equal(
    shouldAcceptMirrorEnvelope(null, incoming, {
      gameId: 'cockroach-wedding',
      accountId: 'acc-1',
      username: 'levelup',
    }),
    true,
  );
});

test('shouldAcceptMirrorEnvelope rejects envelopes for a different game or different account', () => {
  const wrongGame: LiveMirrorEnvelope = {
    gameId: 'battle-tiktok',
    accountId: 'acc-1',
    version: 2,
    updatedAt: 10_500,
    state: { round: 2 },
  };
  assert.equal(
    shouldAcceptMirrorEnvelope(null, wrongGame, {
      gameId: 'cockroach-wedding',
      accountId: 'acc-1',
    }),
    false,
  );

  const wrongAccount: LiveMirrorEnvelope = {
    gameId: 'cockroach-wedding',
    accountId: 'acc-2',
    version: 2,
    updatedAt: 10_500,
    state: { guests: [] },
  };
  assert.equal(
    shouldAcceptMirrorEnvelope(null, wrongAccount, {
      gameId: 'cockroach-wedding',
      accountId: 'acc-1',
    }),
    false,
  );
});

test('shouldAcceptMirrorEnvelope enforces last-write-wins and rejects stale frames', () => {
  const current: LiveMirrorEnvelope = {
    gameId: 'community-tower',
    accountId: 'acc-1',
    version: 10,
    updatedAt: 20_000,
    source: 'broadcast-channel',
    state: { blocks: 120 },
  };
  const stalePoll: LiveMirrorEnvelope = {
    gameId: 'community-tower',
    accountId: 'acc-1',
    version: 9,
    updatedAt: 19_000,
    source: 'server-poll',
    state: { blocks: 80 },
  };
  const newerSse: LiveMirrorEnvelope = {
    gameId: 'community-tower',
    accountId: 'acc-1',
    version: 11,
    updatedAt: 20_250,
    source: 'server-sse',
    state: { blocks: 135 },
  };

  assert.equal(
    shouldAcceptMirrorEnvelope(current, stalePoll, {
      gameId: 'community-tower',
      accountId: 'acc-1',
    }),
    false,
  );
  assert.equal(
    shouldAcceptMirrorEnvelope(current, newerSse, {
      gameId: 'community-tower',
      accountId: 'acc-1',
    }),
    true,
  );
});
