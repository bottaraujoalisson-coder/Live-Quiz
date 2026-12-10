import assert from 'node:assert/strict';
import test from 'node:test';
import { applyLiveStatsDeltaToTracker } from './accountStore.ts';
import {
  isSyntheticTestAccountRecord,
  parseDbRowToAccount,
  serializeAccountToDbRow,
  type StoredUserAccount,
} from './supabaseAccountRepository.ts';
import {
  createDefaultAccountSettings,
  createDefaultPerformanceMetrics,
} from '../utils/authHelpers.ts';

test('applyLiveStatsDeltaToTracker accumulates diamonds, gifts, likes and handles reconnect resets', () => {
  const step1 = applyLiveStatsDeltaToTracker(undefined, {
    sessionId: 'sess_1',
    tiktokUsername: 'cantandocomfe',
    diamondCount: 150,
    giftCount: 12,
    likeCount: 500,
    followCount: 4,
    viewerCount: 45,
    now: 1000,
  });
  assert.equal(step1.deltaDiamonds, 150);
  assert.equal(step1.deltaGifts, 12);
  assert.equal(step1.deltaLikes, 500);
  assert.equal(step1.next.peakViewers, 45);

  // Monotonic growth in same session
  const step2 = applyLiveStatsDeltaToTracker(step1.next, {
    sessionId: 'sess_1',
    tiktokUsername: 'cantandocomfe',
    diamondCount: 400,
    giftCount: 20,
    likeCount: 1200,
    followCount: 7,
    viewerCount: 82,
    now: 2000,
  });
  assert.equal(step2.deltaDiamonds, 250);
  assert.equal(step2.deltaGifts, 8);
  assert.equal(step2.deltaLikes, 700);
  assert.equal(step2.deltaFollowers, 3);
  assert.equal(step2.next.totalSessionDiamonds, 400);
  assert.equal(step2.next.peakViewers, 82);

  // Reconnect resets manager counters to lower values — should count new diamonds without losing total
  const step3 = applyLiveStatsDeltaToTracker(step2.next, {
    sessionId: 'sess_1',
    tiktokUsername: 'cantandocomfe',
    diamondCount: 55,
    giftCount: 3,
    likeCount: 100,
    followCount: 1,
    viewerCount: 60,
    now: 3000,
  });
  assert.equal(step3.deltaDiamonds, 55);
  assert.equal(step3.next.totalSessionDiamonds, 455);
  assert.equal(step3.next.peakViewers, 82);
});

test('serializeAccountToDbRow and parseDbRowToAccount preserve real live and diamond counts', () => {
  const user: StoredUserAccount = {
    id: 'usr_real_1',
    email: 'streamer@gmail.com',
    displayName: 'Streamer Real',
    passwordHash: 'scrypt2:abc:def',
    createdAt: 1700000000000,
    tiktokBinding: { username: 'cantandocomfe', boundAt: 1700000000000, unlockAt: 1700000000000 },
    settings: createDefaultAccountSettings(),
    metrics: {
      ...createDefaultPerformanceMetrics(),
      totalSessions: 17,
      totalLiveMinutes: 420,
      totalGiftsReceived: 320,
      totalDiamondsEarned: 15480,
      totalLikesReceived: 98500,
      totalNewFollowers: 240,
      peakViewers: 312,
      totalTowerVictories: 9,
      lastLiveAt: 1796000000000,
    },
  };

  const dbRow = serializeAccountToDbRow(user, 'prod');
  assert.equal(dbRow.metrics.totalSessions, 17);
  assert.equal(dbRow.metrics.totalDiamondsEarned, 15480);
  assert.equal(dbRow.metrics.totalLikesReceived, 98500);
  assert.equal(dbRow.metrics.totalGiftsReceived, 320);
  assert.equal(dbRow.metrics.peakViewers, 312);

  const hydrated = parseDbRowToAccount(dbRow as unknown as Record<string, unknown>, 'prod');
  assert.ok(hydrated);
  assert.equal(hydrated.metrics.totalSessions, 17);
  assert.equal(hydrated.metrics.totalDiamondsEarned, 15480);
  assert.equal(hydrated.metrics.totalLikesReceived, 98500);
  assert.equal(hydrated.metrics.totalGiftsReceived, 320);
  assert.equal(hydrated.metrics.totalLiveMinutes, 420);
  assert.equal(hydrated.metrics.peakViewers, 312);
  assert.equal(hydrated.metrics.lastLiveAt, 1796000000000);
});

test('isSyntheticTestAccountRecord detects QA/E2E accounts and preserves real customer emails', () => {
  assert.equal(
    isSyntheticTestAccountRecord({
      id: 'usr_1',
      email: 'e2e_weekly_1796847155917@levelup.test',
      displayName: 'Streamer E2E',
    }),
    true,
  );
  assert.equal(
    isSyntheticTestAccountRecord({
      id: 'usr_2',
      email: 'fw_verify_1796829802987@leveluplive.com.br',
      displayName: 'Espectador VIP',
    }),
    true,
  );
  assert.equal(
    isSyntheticTestAccountRecord({
      id: 'usr_3',
      email: 'qa_btt_1796833687073@leveluplive.test',
      displayName: 'QA Tester',
    }),
    true,
  );
  assert.equal(
    isSyntheticTestAccountRecord({
      id: 'usr_real',
      email: 'bottaraujoalisson@gmail.com',
      displayName: 'Alisson',
    }),
    false,
  );
  assert.equal(
    isSyntheticTestAccountRecord({
      id: 'usr_real2',
      email: 'andreluizpires19099@gmail.com',
      displayName: 'André Top Live',
    }),
    false,
  );
});
