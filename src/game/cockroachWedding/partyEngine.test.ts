import test from 'node:test';
import assert from 'node:assert/strict';
import { PARTY_CONFIG } from './partyConfig.ts';
import {
  DANCE_RINGS,
  DEFAULT_PARTY_SETTINGS,
  MAX_NOTIFICATIONS,
  NOTIFICATION_TTL_MS,
  SPEECH_BUBBLE_TTL_MS,
  STANDARD_ACCESSORIES,
  STANDARD_OUTFITS,
  VIP_SPOTLIGHT_TTL_MS,
  applyCommentToParty,
  applyGiftToParty,
  applyJoinToParty,
  applyLikeToParty,
  applyOutfitChangeToParty,
  applyPartyEventTrigger,
  applySocialToParty,
  clearDemoGuestsFromParty,
  createInitialPartyState,
  pruneExpiredPartyItems,
  sanitizeCommentText,
  seedInitialDemoCrowd,
} from './partyEngine.ts';
import type { PartySettings } from './types.ts';

function makeSettings(overrides: Partial<PartySettings> = {}): PartySettings {
  return {
    ...DEFAULT_PARTY_SETTINGS,
    ...overrides,
  };
}

test('wardrobe offers at least 12 standard outfits and 11+ combinable standard accessories (12+ total with crown)', () => {
  assert.ok(STANDARD_OUTFITS.length >= 12);
  assert.ok(STANDARD_ACCESSORIES.length >= 11);
});

test('onGift spawns a new guest on Ring 1+ with gift card and swaps outfit+accessory on second gift', () => {
  const settings = makeSettings({ vipThreshold: 50 });
  let state = createInitialPartyState();

  state = applyGiftToParty(
    state,
    { userId: 'u1', username: 'Ana', giftName: 'Rosa', coins: 1, repeatCount: 2 },
    settings,
    1000,
    () => 0.0,
  );

  assert.equal(state.guests.length, 1);
  assert.equal(state.guests[0].userId, 'u1');
  assert.equal(state.guests[0].isVip, false);
  assert.equal(state.guests[0].ringIndex, 1);
  assert.ok(state.guests[0].danceStyle >= 0 && state.guests[0].danceStyle <= 3);
  assert.equal(state.guests[0].beamTriggerAt, 1000);
  assert.equal(state.notifications[0].actionText, 'Mandou Rosa ×2 🎁');

  const firstOutfit = state.guests[0].outfitId;

  state = applyGiftToParty(
    state,
    { userId: 'u1', username: 'Ana', giftName: 'Café', coins: 5, repeatCount: 1 },
    settings,
    2000,
    () => 0.4,
  );

  assert.equal(state.guests.length, 1);
  assert.notEqual(state.guests[0].outfitId, firstOutfit);
  assert.equal(state.guests[0].totalCoins, 6);
  assert.equal(state.guests[0].beamTriggerAt, 2000);
  assert.equal(state.notifications[0].actionText, 'Mandou Café ×1 🎁');
});

test('high-value gift promotes guest to VIP front row (Ring 0), activates VIP spotlight, and large gift triggers couple kiss + petals + hearts', () => {
  const settings = makeSettings({ vipThreshold: 50 });
  let state = createInitialPartyState();

  // First joins as regular guest
  state = applyGiftToParty(
    state,
    { userId: 'u_vip', username: 'ReiBarata', giftName: 'Rosa', coins: 1 },
    settings,
    1000,
  );
  assert.equal(state.guests[0].ringIndex, 1);
  assert.equal(state.guests[0].isVip, false);
  assert.equal(state.vipSpotlight, null);

  // Sends large VIP gift (>= 100 coins)
  state = applyGiftToParty(
    state,
    { userId: 'u_vip', username: 'ReiBarata', giftName: 'Aliança Real', coins: 150 },
    settings,
    3000,
  );

  assert.equal(state.guests[0].isVip, true);
  assert.equal(state.guests[0].vipRank, 1);
  assert.equal(state.guests[0].skin, 'vip');
  assert.equal(state.guests[0].ringIndex, 0);
  assert.equal(state.notifications[0].actionText, 'Virou VIP #1 👑');
  assert.ok(state.vipSpotlight);
  assert.equal(state.vipSpotlight?.userId, 'u_vip');
  assert.equal(state.vipSpotlight?.tier, 'large');
  assert.equal(state.vipSpotlight?.expiresAt, 3000 + PARTY_CONFIG.LARGE_GIFT_CELEBRATION_MS);
  assert.ok(state.coupleKissUntil > 3000, 'Large gift must trigger couple kiss moment');
  assert.ok(state.fxQueue.some((fx) => fx.kind === 'petals'));
  assert.ok(state.fxQueue.some((fx) => fx.kind === 'hearts'));
  assert.ok(state.fxQueue.some((fx) => fx.kind === 'cake_cut'));
});

test('onComment attaches bubble, filters URLs/profanity/spam, truncates at 80 chars, and queues overflow beyond 8 simultaneous', () => {
  let state = createInitialPartyState();
  const strictSettings = makeSettings({ allowCommentJoin: false });

  // Comment from non-present user is ignored when allowCommentJoin is false
  state = applyCommentToParty(
    state,
    { userId: 'stranger', username: 'Curioso', text: 'posso entrar?' },
    strictSettings,
    1000,
  );
  assert.equal(state.guests.length, 0);

  // Filter validation
  assert.equal(sanitizeCommentText('acesse https://spam.com agora'), '');
  assert.equal(sanitizeCommentText('vai se foder'), '');
  assert.equal(sanitizeCommentText('aaaaaaaaaa'), '');
  const longClean = sanitizeCommentText('A'.repeat(2) + ' ' + 'festa maravilhosa '.repeat(8));
  assert.ok(longClean && longClean.length <= PARTY_CONFIG.SPEECH_MAX_CHARS);

  // Enable allowCommentJoin -> spawns user AND displays bubble with duration proportional to length (2–4s)
  const openSettings = makeSettings({ allowCommentJoin: true });
  state = applyCommentToParty(
    state,
    { userId: 'stranger', username: 'Curioso', text: 'vim só pelo bolo 🎂' },
    openSettings,
    2000,
  );
  assert.equal(state.guests.length, 1);
  assert.equal(state.guests[0].speechBubble?.text, 'vim só pelo bolo 🎂');
  const ttl = (state.guests[0].speechBubble?.expiresAt ?? 0) - 2000;
  assert.ok(
    ttl >= PARTY_CONFIG.SPEECH_MIN_DURATION_MS && ttl <= PARTY_CONFIG.SPEECH_MAX_DURATION_MS,
  );

  // Queue overflow beyond 8 simultaneous bubbles
  let crowdState = seedInitialDemoCrowd(openSettings, 1000, 14);
  // Clear seeded bubbles first
  crowdState = pruneExpiredPartyItems(crowdState, 10000);
  for (let i = 0; i < 11; i += 1) {
    const g = crowdState.guests[i];
    crowdState = applyCommentToParty(
      crowdState,
      { userId: g.userId, username: g.username, text: `Mensagem festiva #${i}` },
      openSettings,
      11000 + i * 50,
    );
  }
  const activeCount = crowdState.guests.filter((g) => g.speechBubble !== null).length;
  assert.equal(activeCount, PARTY_CONFIG.SPEECH_MAX_SIMULTANEOUS);
  assert.equal(crowdState.speechQueue.length, 3);

  // When first 8 expire, queued bubbles drain automatically
  const afterDrain = pruneExpiredPartyItems(crowdState, 16000);
  const drainedActive = afterDrain.guests.filter((g) => g.speechBubble !== null).length;
  assert.equal(drainedActive, 3);
  assert.equal(afterDrain.speechQueue.length, 0);
});

test('maxGuests evicts oldest non-VIP guest while protecting VIPs and queues notifications beyond 3 without dropping', () => {
  const settings = makeSettings({ maxGuests: 5, vipThreshold: 50 });
  let state = createInitialPartyState();

  // Add 1 VIP first (oldest timestamp) + 4 regular guests
  state = applyGiftToParty(
    state,
    { userId: 'vip1', username: 'VipAntigo', giftName: 'Coroa', coins: 100 },
    settings,
    1000,
  );
  for (let i = 1; i <= 4; i += 1) {
    state = applyJoinToParty(
      state,
      { userId: `reg_${i}`, username: `Guest${i}` },
      settings,
      1000 + i * 100,
    );
  }
  assert.equal(state.guests.length, 5);
  assert.equal(state.notifications.length, MAX_NOTIFICATIONS);
  assert.ok(state.notificationQueue.length >= 2, 'Overflow notifications must wait in queue');

  // Adding a 6th guest must evict reg_1 (oldest non-VIP), NOT vip1
  state = applyJoinToParty(
    state,
    { userId: 'reg_5', username: 'Guest5' },
    settings,
    2000,
  );
  assert.equal(state.guests.length, 5);
  assert.ok(state.guests.some((g) => g.userId === 'vip1'), 'VIP must remain protected');
  assert.ok(!state.guests.some((g) => g.userId === 'reg_1'), 'Oldest non-VIP must be evicted');
  assert.ok(state.guests.some((g) => g.userId === 'reg_5'), 'New guest must be present');

  // After current 3 cards expire, queued cards enter smoothly
  const drained = pruneExpiredPartyItems(state, 2000 + NOTIFICATION_TTL_MS + 50);
  assert.ok(drained.notifications.length > 0, 'Queued notifications must drain into visible stack');
});

test('concentric dance rings support up to 500 guests with unique non-overlapping slots facing the center couple', () => {
  const settings = makeSettings({ maxGuests: 500, vipThreshold: 50 });
  const state = seedInitialDemoCrowd(settings, 10000, 500);

  assert.equal(state.guests.length, 500);
  const slotKeys = new Set(state.guests.map((g) => `${g.ringIndex}:${g.slotIndex}`));
  assert.equal(slotKeys.size, 500, 'Every guest out of 500 must occupy a unique concentric slot');

  for (const g of state.guests) {
    const distFromCenter = Math.hypot(g.worldX, g.worldZ);
    const expectedRadius = DANCE_RINGS[g.ringIndex].radius;
    assert.ok(
      Math.abs(distFromCenter - expectedRadius) < 1e-6,
      'Guest sits on exact concentric circle radius',
    );
    const expectedFacing = Math.atan2(-g.worldX, -g.worldZ);
    assert.ok(Math.abs(g.facingAngle - expectedFacing) < 1e-6, 'Guest faces center couple');
  }
});

test('likes and gifts charge Energia da festa and trigger Hora do Casório (10s) at 100%', () => {
  let state = createInitialPartyState();
  assert.equal(state.partyEnergy, 0);

  state = applyLikeToParty(state, { likeCount: 400 }, 1000);
  assert.ok(state.partyEnergy > 0 && state.partyEnergy < 100);
  assert.equal(state.horaCasorioUntil, 0);

  state = applyLikeToParty(state, { likeCount: 1200 }, 1500);
  state = applyLikeToParty(state, { likeCount: 1200 }, 2000);
  state = applyLikeToParty(state, { likeCount: 1200 }, 2500);
  assert.equal(state.partyEnergy, 0, 'Energy resets after triggering Hora do Casório');
  assert.ok(state.horaCasorioUntil >= 2000 + PARTY_CONFIG.HORA_CASORIO_DURATION_MS);
  assert.ok(state.fxQueue.some((fx) => fx.kind === 'hora_casorio'));
});

test('reaching 50 guests triggers a crowd milestone applause cue', () => {
  const settings = makeSettings({ maxGuests: 100 });
  let state = seedInitialDemoCrowd(settings, 1000, 49);
  assert.equal(state.lastMilestoneReached, 0);

  state = applyJoinToParty(state, { userId: 'guest_50', username: 'Cinquenta' }, settings, 2000);
  assert.equal(state.guests.length, 50);
  assert.equal(state.lastMilestoneReached, 50);
  assert.ok(state.fxQueue.some((fx) => fx.kind === 'milestone' && fx.milestoneCount === 50));
});

test('pruneExpiredPartyItems clears expired bubbles, notifications, and VIP spotlight', () => {
  const settings = makeSettings({ vipThreshold: 50 });
  let state = createInitialPartyState();

  state = applyGiftToParty(
    state,
    { userId: 'u1', username: 'VIP', giftName: 'Coroa', coins: 99 },
    settings,
    1000,
  );
  state = applyCommentToParty(
    state,
    { userId: 'u1', username: 'VIP', text: 'oi festa!' },
    settings,
    1000,
  );
  state = applyPartyEventTrigger(state, 'confetti', 1000);

  const afterAllExpired = pruneExpiredPartyItems(
    state,
    1000 + Math.max(NOTIFICATION_TTL_MS, SPEECH_BUBBLE_TTL_MS, VIP_SPOTLIGHT_TTL_MS) + 100,
  );
  assert.equal(afterAllExpired.notifications.length, 0);
  assert.equal(afterAllExpired.vipSpotlight, null);
  assert.equal(afterAllExpired.guests[0].speechBubble, null);
});

test('Top Gifter (King/Queen) dynamically transfers when another guest sends more coins', () => {
  const settings = makeSettings({ vipThreshold: 50 });
  let state = createInitialPartyState();

  state = applyGiftToParty(
    state,
    { userId: 'u1', username: 'Rei1', giftName: 'Coroa', coins: 99 },
    settings,
    1000,
  );
  assert.equal(state.topGifterUserId, 'u1');
  assert.equal(state.guests.find((g) => g.userId === 'u1')?.isTopGifter, true);

  state = applyGiftToParty(
    state,
    { userId: 'u2', username: 'Rainha2', giftName: 'Carroça Real', coins: 250 },
    settings,
    2000,
  );
  assert.equal(state.topGifterUserId, 'u2');
  assert.equal(state.guests.find((g) => g.userId === 'u1')?.isTopGifter, false);
  assert.equal(state.guests.find((g) => g.userId === 'u2')?.isTopGifter, true);
});

test('bouquet throw assigns catcher, banner, and fx target; vip_celebration triggers fireworks and spotlight', () => {
  const settings = makeSettings({ vipThreshold: 50 });
  let state = seedInitialDemoCrowd(settings, 10000, 6);
  const chosen = state.guests[2];

  state = applyPartyEventTrigger(state, 'bouquet', 20000, { userId: chosen.userId });
  assert.equal(state.bouquetBanner?.username, chosen.username);
  assert.equal(state.guests.find((g) => g.userId === chosen.userId)?.hasBouquetUntil, 30000);
  const bouquetCue = state.fxQueue[state.fxQueue.length - 1];
  assert.equal(bouquetCue.kind, 'bouquet');
  assert.equal(bouquetCue.targetUserId, chosen.userId);
  assert.ok(
    state.notifications[0].actionText.includes('pegou o buquê') ||
      state.notifications[0].actionText.includes('Pegou o buquê'),
  );

  state = applyPartyEventTrigger(state, 'vip_celebration', 25000);
  assert.ok(state.vipSpotlight);
  assert.ok(state.fxQueue.some((fx) => fx.kind === 'fireworks'));
});

test('newly joined/gifted guests walk in from outside while seeded crowd starts on slots', () => {
  const settings = makeSettings();
  const seeded = seedInitialDemoCrowd(settings, 1000, 10);
  assert.ok(seeded.guests.every((g) => g.shouldWalkIn === false));

  let state = createInitialPartyState();
  state = applyJoinToParty(state, { userId: 'walker1', username: 'Caminhante' }, settings, 2000);
  assert.equal(state.guests[0].shouldWalkIn, true);
  assert.equal(state.notifications[0].actionText, 'Entrou na roda');

  state = applyGiftToParty(
    state,
    { userId: 'walker2', username: 'Presenteador', giftName: 'Rosa', coins: 5 },
    settings,
    3000,
  );
  assert.equal(state.guests.find((g) => g.userId === 'walker2')?.shouldWalkIn, true);
});

test('applyOutfitChangeToParty swaps outfit by username, auto-joins new guests, and ignores blank names', () => {
  const settings = makeSettings();
  let state = createInitialPartyState();
  state = applyJoinToParty(state, { userId: 'ana_id', username: 'AnaLive' }, settings, 1000, () => 0.0);
  const originalOutfit = state.guests[0].outfitId;

  // Case-insensitive match by username
  const updated = applyOutfitChangeToParty(state, 'analive', settings, 2000, () => 0.45);
  assert.notEqual(updated.guests[0].outfitId, originalOutfit);
  assert.equal(updated.notifications[0].actionText, 'Trocou de roupa');
  assert.equal(updated.fxQueue[updated.fxQueue.length - 1].kind, 'outfit');

  // Unknown name auto-joins and dresses the new guest
  const autoJoined = applyOutfitChangeToParty(updated, 'CarlosNovo', settings, 3000);
  assert.equal(autoJoined.guests.length, 2);
  assert.ok(autoJoined.guests.some((g) => g.username === 'CarlosNovo'));
  assert.equal(autoJoined.notifications[0].actionText, 'Trocou de roupa');

  // Blank name returns state unchanged
  const unchanged = applyOutfitChangeToParty(autoJoined, '   ', settings, 4000);
  assert.equal(unchanged, autoJoined);
});

test('applySocialToParty joins followers/sharers, awards energy, and throttles rapid duplicate social spam', () => {
  const settings = makeSettings();
  let state = createInitialPartyState();

  state = applySocialToParty(
    state,
    { userId: 'soc_1', username: 'SeguidorFiel', action: 'follow' },
    settings,
    1000,
  );
  assert.equal(state.guests.length, 1);
  assert.equal(state.partyEnergy, 4);
  assert.ok(state.notifications[0].actionText.includes('seguir'));

  // Rapid duplicate follow within cooldown is ignored
  const spamFollow = applySocialToParty(
    state,
    { userId: 'soc_1', username: 'SeguidorFiel', action: 'follow' },
    settings,
    5000,
  );
  assert.equal(spamFollow, state);

  // Share from same user works and boosts energy by +6
  state = applySocialToParty(
    state,
    { userId: 'soc_1', username: 'SeguidorFiel', action: 'share' },
    settings,
    6000,
  );
  assert.equal(state.partyEnergy, 10);
  assert.ok(state.notifications[0].actionText.includes('Compartilhou'));
});

test('clearDemoGuestsFromParty strips seeded demo guests and notifications while preserving real TikTok viewers', () => {
  const settings = makeSettings({ vipThreshold: 50 });
  let state = seedInitialDemoCrowd(settings, 1000, 12);
  state = applyGiftToParty(
    state,
    { userId: 'tiktok_real_1', username: 'ViewerReal', giftName: 'Leão', coins: 300 },
    settings,
    2000,
  );
  assert.equal(state.guests.length, 13);

  const cleaned = clearDemoGuestsFromParty(state);
  assert.equal(cleaned.guests.length, 1);
  assert.equal(cleaned.guests[0].userId, 'tiktok_real_1');
  assert.equal(cleaned.topGifterUserId, 'tiktok_real_1');
  assert.equal(cleaned.guests[0].vipRank, 1);
  assert.ok(cleaned.notifications.every((n) => !n.userId.startsWith('demo_')));

  // Idempotent when no demo guests remain
  assert.equal(clearDemoGuestsFromParty(cleaned), cleaned);
});

test('supports over 150 simultaneous VIPs cleanly in ranks without capping', () => {
  const settings = makeSettings({ maxGuests: 500, vipThreshold: 10 });
  let state = createInitialPartyState();
  for (let i = 0; i < 150; i += 1) {
    state = applyGiftToParty(
      state,
      {
        userId: `vip_${i}`,
        username: `VipUser${i}`,
        giftName: 'Coroa',
        coins: 20 + i,
      },
      settings,
      1000 + i * 10,
    );
  }
  const vips = state.guests.filter((g) => g.isVip);
  assert.equal(vips.length, 150);
  assert.equal(state.topGifterUserId, 'vip_149');
});

test('production defaults boot with autoDemo disabled and zero guests on the dance floor', () => {
  assert.equal(DEFAULT_PARTY_SETTINGS.autoDemo, false);
  const initial = createInitialPartyState();
  assert.equal(initial.guests.length, 0);
  assert.equal(initial.notifications.length, 0);
  assert.equal(initial.vipSpotlight, null);
});


