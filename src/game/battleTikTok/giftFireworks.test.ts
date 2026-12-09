import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GIFT_FIREWORK_MAX_EVENT_AGE_MS,
  createGiftFireworkInstance,
  shouldTriggerGiftFireworkForLiveEvent,
} from './giftFireworks';

test('shouldTriggerGiftFireworkForLiveEvent rejects historical gifts sent before opening the game', () => {
  const mountedAt = 1_700_000_010_000;
  const now = mountedAt + 500;
  const oldGiftTs = mountedAt - 5_000;
  assert.equal(shouldTriggerGiftFireworkForLiveEvent(oldGiftTs, mountedAt, now), false);
});

test('shouldTriggerGiftFireworkForLiveEvent rejects stale buffered gifts older than max age', () => {
  const mountedAt = 1_700_000_000_000;
  const now = mountedAt + 30_000;
  const staleGiftTs = now - GIFT_FIREWORK_MAX_EVENT_AGE_MS - 1_000;
  assert.equal(shouldTriggerGiftFireworkForLiveEvent(staleGiftTs, mountedAt, now), false);
});

test('shouldTriggerGiftFireworkForLiveEvent accepts genuinely new real-time gifts after game open', () => {
  const mountedAt = 1_700_000_000_000;
  const giftTs = mountedAt + 2_500;
  const now = giftTs + 120;
  assert.equal(shouldTriggerGiftFireworkForLiveEvent(giftTs, mountedAt, now), true);
});

test('createGiftFireworkInstance generates independent fireworks with sender info and sparks', () => {
  const a = createGiftFireworkInstance(
    {
      userKey: 'alice',
      nickname: 'Alice',
      avatarUrl: 'https://example.com/a.jpg',
      giftName: 'Rosa',
      coins: 10,
      comboCount: 3,
    },
    1_700_000_000_000,
  );
  const b = createGiftFireworkInstance(
    {
      userKey: 'bob',
      nickname: 'Bob',
      avatarUrl: 'https://example.com/b.jpg',
      giftName: 'Leão',
      coins: 1200,
      comboCount: 1,
    },
    1_700_000_000_050,
  );

  assert.notEqual(a.id, b.id);
  assert.equal(a.nickname, 'Alice');
  assert.equal(b.nickname, 'Bob');
  assert.equal(b.theme, 'gold');
  assert.ok(a.sparks.length >= 20);
  assert.ok(b.trailParticles.length >= 5);
});
