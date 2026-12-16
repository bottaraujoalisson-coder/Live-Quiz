import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { TikTokLiveManager } from './tiktokManager.ts';
import { serializeAccountToDbRow, type StoredUserAccount } from './supabaseAccountRepository.ts';
import {
  createDefaultAccountSettings,
  createDefaultPerformanceMetrics,
} from '../utils/authHelpers.ts';
import { QUIZ_BANK_500 } from '../data/quizQuestions500.ts';

test('Bandwidth Benchmark: measures Service-Initiated, WebSocket Responses, and HTTP Responses payloads', () => {
  // 1. Service-Initiated (Supabase heartbeat upserts, TikTok metadata, Gift image proxy, Edge TTS prewarm, Quiz pool sync)
  const sampleOrders = Array.from({ length: 8 }, (_, i) => ({
    id: `ord_pix_${i}`,
    mpPaymentId: `99887766${i}`,
    packageId: 'plan_12h',
    packageName: '12 horas',
    hours: 12,
    durationSeconds: 43200,
    credits: 12,
    priceCents: 2868,
    amountBrl: 28.68,
    method: 'pix' as const,
    status: (i === 0 ? 'pending' : 'approved') as 'pending' | 'approved',
    qrCode:
      '00020126580014br.gov.bcb.pix0136123e4567-e89b-12d3-a456-426614174000520400005303986540528.685802BR5925LEVEL UP LIVE PAGAMENTOS6009SAO PAULO62070503***6304ABCD',
    qrCodeBase64: 'iVBORw0KGgoAAAANSUhEUgAAAMgAAADICAYAAACtWK6e'.repeat(120),
    createdAt: Date.now() - i * 86400000,
    updatedAt: Date.now() - i * 86400000,
    creditedAt: i === 0 ? null : Date.now() - i * 86400000,
  }));

  const defaultSettings = createDefaultAccountSettings();
  const defaultMetrics = createDefaultPerformanceMetrics();

  const storedAccount: StoredUserAccount = {
    id: 'acc_bench_streamer_01',
    email: 'bench@leveluplive.test',
    displayName: 'Streamer Benchmark',
    passwordHash:
      'scrypt$16384$8$1$benchsalt1234567890$benchhash123456789012345678901234567890',
    createdAt: Date.now() - 86400000,
    tiktokOpenId: 'tt_open_id_12345',
    avatarUrl: 'https://p16-sign-va.tiktokcdn.com/tos-maliva-avt-0068/avatar.jpeg',
    tiktokBinding: null,
    settings: {
      ...defaultSettings,
      tiktokUsername: 'streamer_bench',
      broadcastTitle: 'QUIZ + TORRE DA COMUNIDADE AO VIVO',
      selectedGiftIds: [5655, 6267, 5827, 5487, 700, 6369],
      towerGiftRules: Array.from({ length: 45 }, (_, i) => ({
        id: `rule_${i + 1}`,
        stepDelta: i % 3 === 0 ? -5 : 5,
        giftNameMatcher: `Presente Oficial #${i + 1}`,
        selectedGiftId: 5000 + i,
        selectedGiftName: `Presente Oficial #${i + 1}`,
        selectedGiftImageUrl: 'https://p16-webcast.tiktokcdn.com/rose.png',
        minDiamonds: 1,
        requiredQuantity: 1,
      })),
    },
    metrics: {
      ...defaultMetrics,
      wallet: {
        balance: 24,
        totalPurchasedCredits: 72,
        totalSpentBrl: 180,
        orders: sampleOrders,
      },
      timeWallet: {
        ...defaultMetrics.timeWallet!,
        availableSeconds: 41250,
        totalGrantedSeconds: 172800,
        totalUsedSeconds: 131550,
        auditLogs: Array.from({ length: 40 }, (_, i) => ({
          id: `led_${i}`,
          action: 'credit_purchase' as const,
          deltaSeconds: 43200,
          balanceAfterSeconds: 43200 * ((i % 3) + 1),
          timestamp: Date.now() - i * 43200000,
          reason: `Compra aprovada Plano 12h #${i}`,
        })),
      },
    },
  };

  const serializedDbRow = serializeAccountToDbRow(storedAccount, 'prod');
  const accountRowBytes = Buffer.byteLength(JSON.stringify(serializedDbRow), 'utf8');
  const quizPoolBytes = Buffer.byteLength(JSON.stringify(QUIZ_BANK_500), 'utf8');

  // Verify historical non-pending orders have qrCodeBase64 stripped while pending order keeps it
  assert.ok(serializedDbRow.metrics.wallet?.orders[0]?.qrCodeBase64, 'Pending order keeps qrCodeBase64');
  assert.equal(
    serializedDbRow.metrics.wallet?.orders[1]?.qrCodeBase64,
    undefined,
    'Approved historical orders strip bulky qrCodeBase64',
  );

  // 2. Real TikTokLiveManager WebSocket workload
  let wsMessagesSent = 0;
  let wsRawBytesSent = 0;
  let wsDeflatedBytesSent = 0;

  const manager = new TikTokLiveManager((msg) => {
    wsMessagesSent += 1;
    const jsonStr = JSON.stringify(msg);
    const rawLen = Buffer.byteLength(jsonStr, 'utf8');
    wsRawBytesSent += rawLen;
    wsDeflatedBytesSent +=
      rawLen >= 512 ? zlib.deflateRawSync(Buffer.from(jsonStr, 'utf8')).length : rawLen;
  });

  try {
    manager.loadQuestionsFromDatabase(
      QUIZ_BANK_500.map((q, idx) => ({
        id: `db-q-${idx + 1}`,
        category: q.category,
        question: q.question,
        options: [...q.options] as [string, string, string],
        correctOption: q.correctOption,
        source: 'supabase' as const,
      })),
    );

    const internal = manager as unknown as {
      epoch: number;
      connection: unknown;
      state: {
        status: string;
        roomMetadata: Record<string, unknown> | null;
      };
      attachListeners: (conn: unknown, epoch: number, username: string) => void;
    };
    const handlers = new Map<string, (p: unknown) => void>();
    const fakeConn = {
      on(ev: string, cb: (p: unknown) => void) {
        handlers.set(ev, cb);
        return this;
      },
    };
    internal.connection = fakeConn;
    internal.state.status = 'connected';
    internal.attachListeners(fakeConn, internal.epoch, 'streamer_bench');

    for (let i = 1; i <= 250; i++) {
      const uid = (i % 50) + 1;
      handlers.get('like')?.({
        common: {
          msgId: `lk-${i}`,
          createTime: String(Date.now()),
          roomId: '739111222333',
          displayText: { key: 'pm_mt_msg_viewer', defaultPattern: '{0:user} curtiu a LIVE' },
        },
        user: {
          userId: `uid-${uid}`,
          uniqueId: `viewer_user_${uid}`,
          nickname: `Viewer Fan #${uid}`,
          profilePictureUrl:
            'https://p16-sign-va.tiktokcdn.com/tos-maliva-avt-0068/viewer_avatar_hd.jpeg',
          followInfo: { followStatus: 1, followerCount: 540, followingCount: 120 },
          badges: [
            {
              type: 'privilege',
              name: 'Subscriber Level 10',
              url: 'https://p16-webcast.tiktokcdn.com/badge.png',
            },
          ],
          extra: 'protobuf_padding_metadata_'.repeat(25),
        },
        count: 15,
        total: i * 15,
      });
    }
    for (let i = 1; i <= 100; i++) {
      const uid = (i % 40) + 1;
      handlers.get('chat')?.({
        common: { msgId: `ch-${i}`, createTime: String(Date.now()), roomId: '739111222333' },
        user: {
          userId: `uid-${uid}`,
          uniqueId: `viewer_user_${uid}`,
          nickname: `Viewer Fan #${uid}`,
          profilePictureUrl:
            'https://p16-sign-va.tiktokcdn.com/tos-maliva-avt-0068/viewer_avatar_hd.jpeg',
          extra: 'protobuf_padding_metadata_'.repeat(25),
        },
        content: i % 2 === 0 ? 'A' : 'B',
      });
    }
    for (let i = 1; i <= 50; i++) {
      const uid = (i % 25) + 1;
      handlers.get('gift')?.({
        common: { msgId: `gf-${i}`, createTime: String(Date.now()), roomId: '739111222333' },
        user: {
          userId: `uid-${uid}`,
          uniqueId: `viewer_user_${uid}`,
          nickname: `Viewer Fan #${uid}`,
          profilePictureUrl:
            'https://p16-sign-va.tiktokcdn.com/tos-maliva-avt-0068/viewer_avatar_hd.jpeg',
          extra: 'protobuf_padding_metadata_'.repeat(25),
        },
        giftId: 5655,
        groupId: `grp-${i}`,
        repeatCount: 1,
        repeatEnd: 1,
        gift: {
          id: 5655,
          name: 'Rose',
          type: 1,
          diamondCount: 1,
          icon: 'https://p16-webcast.tiktokcdn.com/rose.png',
        },
      });
    }
    for (let i = 1; i <= 30; i++) {
      handlers.get('roomUser')?.({
        total: 340,
        ranks: Array.from({ length: 10 }, (_, r) => ({
          rank: r + 1,
          score: 100 - r * 5,
          user: {
            userId: `uid-${r + 1}`,
            uniqueId: `viewer_user_${r + 1}`,
            nickname: `Viewer Fan #${r + 1}`,
          },
        })),
      });
    }

    const snap = manager.getSnapshot();
    const fullSnapshotBytes = Buffer.byteLength(
      JSON.stringify({ type: 'snapshot', payload: snap }),
      'utf8',
    );
    const singleEventBytes = Buffer.byteLength(JSON.stringify(snap.events[0] ?? {}), 'utf8');

    const jpgPath = 'src/assets/images/community_tower_cover_1796330517615.jpg';
    const webpPath = 'src/assets/images/community-tower-cover-1000.webp';
    const coverBytes = fs.existsSync(webpPath)
      ? fs.statSync(webpPath).size
      : fs.existsSync(jpgPath)
        ? fs.statSync(jpgPath).size
        : 0;

    console.log(
      'BANDWIDTH_BENCHMARK_JSON:' +
        JSON.stringify({
          accountRowBytes,
          quizPoolBytes,
          singleEventBytes,
          fullSnapshotBytes,
          wsMessagesSent,
          wsRawBytesSent,
          wsDeflatedBytesSent,
          coverBytes,
        }),
    );

    assert.ok(wsMessagesSent > 0);
    assert.ok(singleEventBytes < 500, 'LiveEventItem without raw protobuf payload must be < 500 bytes');
    assert.ok(coverBytes < 150_000, 'Optimized WebP cover must be < 150 KB');

    // Verify lite snapshot omits events & availableGifts for ultra-light polling/idle checks
    const liteSnap = manager.getSnapshot({ omitAvailableGifts: true, maxEvents: 0 });
    assert.equal(liteSnap.events.length, 0, 'Lite snapshot must omit events array');
    assert.equal(
      liteSnap.roomMetadata?.availableGifts?.length ?? 0,
      0,
      'Lite snapshot must omit bulky availableGifts catalog',
    );
    const wireSnap = manager.getSnapshot({ maxEvents: 45 });
    assert.ok(
      wireSnap.events.length <= 45,
      `Wire snapshot must bound events to <= 45 (got ${wireSnap.events.length})`,
    );
  } finally {
    manager.pauseBattery(true);
  }
});
