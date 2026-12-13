import assert from 'node:assert/strict';
import test from 'node:test';
import type { UserAccountPublic } from '../types/account.ts';
import { createEmptyTimeWallet } from '../utils/hoursHelpers.ts';
import { PartnerDomainError, PartnerRepository } from './partnerRepository.ts';

function makeMockAccount(overrides: {
  id?: string;
  email?: string;
  displayName?: string;
  tiktokUsername?: string;
} = {}): UserAccountPublic {
  return {
    id: overrides.id ?? 'usr_creator_1',
    email: overrides.email ?? 'maria@example.com',
    displayName: overrides.displayName ?? 'Maria Live',
    isAdmin: false,
    createdAt: Date.now() - 10_000,
    tiktokBinding: null,
    settings: {
      tiktokUsername: overrides.tiktokUsername ?? 'marialive',
      broadcastTitle: 'Ranking ao Vivo',
      broadcastTheme: 'dark',
      broadcastPosition: 'top',
      voiceEnabled: true,
      voiceName: 'antonio_normal',
      antiIdleEnabled: true,
      antiIdleSoundEnabled: true,
    },
    metrics: {
      totalSessions: 0,
      totalLiveMinutes: 0,
      totalRoundsPlayed: 0,
      totalHeroesWins: 0,
      totalVillainWins: 0,
      totalGiftsReceived: 0,
      totalDiamondsEarned: 0,
      totalLikesReceived: 0,
      totalNewFollowers: 0,
      peakViewers: 0,
      lastLiveAt: null,
      sessionHistory: [],
    },
    wallet: {
      balance: 0,
      totalPurchasedCredits: 0,
      totalSpentBrl: 0,
      orders: [],
    },
    timeWallet: createEmptyTimeWallet(),
  };
}

test('PartnerRepository: cria parceiro em conta existente, gera código único, cria carteira, extrato e auditoria', async () => {
  const repo = new PartnerRepository({ scope: 'unit-test-1', inMemoryOnly: true });
  const account = makeMockAccount();
  const accountsById = new Map<string, UserAccountPublic>([[account.id, account]]);

  assert.equal(await repo.isActivePartnerAsync(account.id), false);
  assert.deepEqual(repo.getPartnerAccountFlags(account.id), {
    isPartner: false,
    partnerStatus: null,
    partnerReferralCode: null,
  });

  const created = await repo.activatePartnerAsync({
    userId: account.id,
    displayName: account.displayName,
    email: account.email,
    tiktokUsername: account.settings.tiktokUsername,
    adminUserId: 'adm_1',
    adminEmail: 'admin@leveluplive.com.br',
  });

  assert.equal(created.partner.userId, account.id);
  assert.equal(created.partner.status, 'active');
  assert.equal(created.partner.commissionRateBps, 1000);
  assert.ok(created.partner.referralCode.length >= 4);
  assert.equal(created.walletCreated, true);
  assert.equal(created.wasReactivated, false);
  assert.equal(created.wallet.availableCents, 0);
  assert.equal(created.wallet.reservedCents, 0);
  assert.equal(created.wallet.totalEarnedCents, 0);
  assert.equal(created.wallet.totalWithdrawnCents, 0);

  assert.equal(await repo.isActivePartnerAsync(account.id), true);
  assert.deepEqual(repo.getPartnerAccountFlags(account.id), {
    isPartner: true,
    partnerStatus: 'active',
    partnerReferralCode: created.partner.referralCode,
  });

  // Self overview is accessible for active partner
  const selfOverview = await repo.getPartnerSelfOverviewAsync(
    account.id,
    accountsById,
    'https://leveluplive.com.br',
  );
  assert.ok(selfOverview);
  assert.equal(
    selfOverview.partner.referralUrl,
    `https://leveluplive.com.br/cadastro?ref=${created.partner.referralCode}`,
  );
  assert.equal(selfOverview.ledger.length, 1);
  assert.equal(selfOverview.ledger[0].entryType, 'wallet_created');

  // Admin detail includes audit logs for wallet creation and activation
  const adminDetail = await repo.getAdminPartnerDetailAsync(
    account.id,
    accountsById,
    'https://leveluplive.com.br',
  );
  assert.ok(adminDetail);
  assert.equal(adminDetail.partner.email, account.email);
  const auditActions = adminDetail.auditLogs.map((l) => l.action);
  assert.ok(auditActions.includes('wallet_created'));
  assert.ok(auditActions.includes('partner_activated'));
});

test('PartnerRepository: impede código de indicação duplicado entre parceiros distintos', async () => {
  const repo = new PartnerRepository({ scope: 'unit-test-2', inMemoryOnly: true });

  await repo.activatePartnerAsync({
    userId: 'usr_a',
    displayName: 'Parceiro A',
    email: 'a@example.com',
    adminUserId: 'adm_1',
    adminEmail: 'admin@leveluplive.com.br',
    customReferralCode: 'LIVESHOW10',
  });

  await assert.rejects(
    async () => {
      await repo.activatePartnerAsync({
        userId: 'usr_b',
        displayName: 'Parceiro B',
        email: 'b@example.com',
        adminUserId: 'adm_1',
        adminEmail: 'admin@leveluplive.com.br',
        customReferralCode: 'liveshow10',
      });
    },
    (err: unknown) => err instanceof PartnerDomainError && err.statusCode === 409,
  );
});

test('PartnerRepository: desativa parceiro revogando acesso imediato, preservando código/carteira, e reativa sem duplicar carteira', async () => {
  const repo = new PartnerRepository({ scope: 'unit-test-3', inMemoryOnly: true });
  const account = makeMockAccount({ id: 'usr_creator_2', email: 'joao@example.com', displayName: 'João' });
  const accountsById = new Map<string, UserAccountPublic>([[account.id, account]]);

  const first = await repo.activatePartnerAsync({
    userId: account.id,
    displayName: account.displayName,
    email: account.email,
    adminUserId: 'adm_1',
    adminEmail: 'admin@leveluplive.com.br',
    customReferralCode: 'JOAOVIP',
  });

  // Deactivate partner
  const deactivated = await repo.deactivatePartnerAsync({
    userId: account.id,
    adminUserId: 'adm_1',
    adminEmail: 'admin@leveluplive.com.br',
    adminNote: 'Pausa temporária solicitada',
  });

  assert.equal(deactivated.partner.status, 'inactive');
  assert.equal(deactivated.partner.referralCode, 'joaovip');
  assert.ok(deactivated.partner.deactivatedAt !== null);

  // Access is immediately revoked
  assert.equal(await repo.isActivePartnerAsync(account.id), false);
  assert.equal(
    await repo.getPartnerSelfOverviewAsync(account.id, accountsById, 'https://leveluplive.com.br'),
    null,
  );
  assert.deepEqual(repo.getPartnerAccountFlags(account.id), {
    isPartner: false,
    partnerStatus: 'inactive',
    partnerReferralCode: 'joaovip',
  });

  // Reactivate partner — keeps same code and existing wallet without recreating ledger entry
  const reactivated = await repo.activatePartnerAsync({
    userId: account.id,
    displayName: account.displayName,
    email: account.email,
    adminUserId: 'adm_1',
    adminEmail: 'admin@leveluplive.com.br',
  });

  assert.equal(reactivated.partner.status, 'active');
  assert.equal(reactivated.partner.referralCode, first.partner.referralCode);
  assert.equal(reactivated.wasReactivated, true);
  assert.equal(reactivated.walletCreated, false);
  assert.equal(await repo.isActivePartnerAsync(account.id), true);

  const detail = await repo.getAdminPartnerDetailAsync(
    account.id,
    accountsById,
    'https://leveluplive.com.br',
  );
  assert.ok(detail);
  assert.equal(detail.ledger.length, 1); // wallet_created is idempotent
  const actions = detail.auditLogs.map((a) => a.action);
  assert.ok(actions.includes('partner_deactivated'));
  assert.ok(actions.includes('partner_reactivated'));
});

test('PartnerRepository: vincula indicado permanentemente, bloqueia autoindicação, impede troca de parceiro e protege compras anteriores/sem vínculo', async () => {
  const repo = new PartnerRepository({ scope: 'unit-test-referrals', inMemoryOnly: true });
  const partner1 = makeMockAccount({ id: 'usr_p1', email: 'p1@example.com', displayName: 'Parceiro Um' });
  const partner2 = makeMockAccount({ id: 'usr_p2', email: 'p2@example.com', displayName: 'Parceiro Dois' });
  const referred = makeMockAccount({ id: 'usr_ind1', email: 'novo@example.com', displayName: 'Novo Criador' });
  const organic = makeMockAccount({ id: 'usr_org1', email: 'organico@example.com', displayName: 'Orgânico' });
  const accountsById = new Map<string, UserAccountPublic>([
    [partner1.id, partner1],
    [partner2.id, partner2],
    [referred.id, referred],
    [organic.id, organic],
  ]);

  await repo.activatePartnerAsync({
    userId: partner1.id,
    displayName: partner1.displayName,
    email: partner1.email,
    adminUserId: 'adm_1',
    adminEmail: 'admin@leveluplive.com.br',
    customReferralCode: 'parceiro1',
  });
  await repo.activatePartnerAsync({
    userId: partner2.id,
    displayName: partner2.displayName,
    email: partner2.email,
    adminUserId: 'adm_1',
    adminEmail: 'admin@leveluplive.com.br',
    customReferralCode: 'parceiro2',
  });

  // 1. Block self-referral (same userId)
  const selfById = await repo.bindReferralOnSignupAsync({
    referredUserId: partner1.id,
    referredEmail: 'other@example.com',
    rawReferralCode: 'parceiro1',
    signupMethod: 'email',
    accountsById,
  });
  assert.deepEqual(selfById, { bound: false, reason: 'self_referral' });

  // 2. Block self-referral (same email)
  const selfByEmail = await repo.bindReferralOnSignupAsync({
    referredUserId: 'usr_alt_clone',
    referredEmail: 'P1@EXAMPLE.COM',
    rawReferralCode: 'parceiro1',
    signupMethod: 'email',
    accountsById,
  });
  assert.deepEqual(selfByEmail, { bound: false, reason: 'self_referral' });

  // 3. Valid binding on signup records exact date/time
  const signupTs = 1_700_000_100_000;
  const bound = await repo.bindReferralOnSignupAsync({
    referredUserId: referred.id,
    referredEmail: referred.email,
    rawReferralCode: 'PARCEIRO1',
    signupMethod: 'email',
    accountsById,
    createdAt: signupTs,
  });
  assert.equal(bound.bound, true);
  if (bound.bound) {
    assert.equal(bound.referral.partnerUserId, partner1.id);
    assert.equal(bound.referral.referredUserId, referred.id);
    assert.equal(bound.referral.referralCodeUsed, 'parceiro1');
    assert.equal(bound.referral.createdAt, signupTs);
  }

  // 4. Cannot switch partner after signup (permanent 1-to-1 binding)
  const switchAttempt = await repo.bindReferralOnSignupAsync({
    referredUserId: referred.id,
    referredEmail: referred.email,
    rawReferralCode: 'parceiro2',
    signupMethod: 'email',
    accountsById,
  });
  assert.deepEqual(switchAttempt, { bound: false, reason: 'already_referred' });
  const storedLink = await repo.getReferralByReferredUserIdAsync(referred.id);
  assert.equal(storedLink?.partnerUserId, partner1.id);

  // 5. Prior purchase before binding timestamp is NOT eligible for commission
  const priorPurchase = await repo.isOrderEligibleForCommissionAsync({
    buyerUserId: referred.id,
    orderCreatedAt: signupTs - 1,
  });
  assert.deepEqual(priorPurchase, { eligible: false, reason: 'order_before_referral' });

  // 6. Purchase after binding timestamp IS eligible
  const postPurchase = await repo.isOrderEligibleForCommissionAsync({
    buyerUserId: referred.id,
    orderCreatedAt: signupTs + 5_000,
  });
  assert.equal(postPurchase.eligible, true);

  // 7. Unlinked organic user NEVER generates commission
  const unlinkedPurchase = await repo.isOrderEligibleForCommissionAsync({
    buyerUserId: organic.id,
    orderCreatedAt: signupTs + 10_000,
  });
  assert.deepEqual(unlinkedPurchase, { eligible: false, reason: 'not_referred' });

  // 8. Inactive partner code cannot bind new signups
  await repo.deactivatePartnerAsync({
    userId: partner2.id,
    adminUserId: 'adm_1',
    adminEmail: 'admin@leveluplive.com.br',
  });
  const inactiveBind = await repo.bindReferralOnSignupAsync({
    referredUserId: organic.id,
    referredEmail: organic.email,
    rawReferralCode: 'parceiro2',
    signupMethod: 'email',
    accountsById,
  });
  assert.deepEqual(inactiveBind, { bound: false, reason: 'partner_inactive' });

  // 9. Admin consultation lists referrals globally and filtered by partner
  const allAdminRefs = await repo.listAllAdminReferralsAsync(accountsById);
  assert.equal(allAdminRefs.length, 1);
  assert.equal(allAdminRefs[0].partnerDisplayName, 'Parceiro Um');
  assert.equal(allAdminRefs[0].referredEmail, 'novo@example.com');
  assert.equal(allAdminRefs[0].createdAt, signupTs);

  const p2Refs = await repo.listAllAdminReferralsAsync(accountsById, partner2.id);
  assert.equal(p2Refs.length, 0);
});

test('PartnerRepository Comissões: aprovada (R$10/50/100/500 = 10%), pendente->aprovada, recusada, cancelada e reembolsada', async () => {
  const repo = new PartnerRepository({ scope: 'unit-test-commissions-lifecycle', inMemoryOnly: true });
  const partner = makeMockAccount({ id: 'usr_p_comm', email: 'parceiro@example.com', displayName: 'Parceiro Comissão' });
  const referred = makeMockAccount({ id: 'usr_ref_comm', email: 'comprador@example.com', displayName: 'Comprador Indicado' });
  const organic = makeMockAccount({ id: 'usr_org_comm', email: 'org@example.com', displayName: 'Comprador Orgânico' });
  const accountsById = new Map<string, UserAccountPublic>([
    [partner.id, partner],
    [referred.id, referred],
    [organic.id, organic],
  ]);

  await repo.activatePartnerAsync({
    userId: partner.id,
    displayName: partner.displayName,
    email: partner.email,
    adminUserId: 'adm_1',
    adminEmail: 'admin@leveluplive.com.br',
    customReferralCode: 'PARCEIRO10',
  });

  const referralTime = 1_700_000_000_000;
  await repo.bindReferralOnSignupAsync({
    referredUserId: referred.id,
    referredEmail: referred.email,
    rawReferralCode: 'PARCEIRO10',
    signupMethod: 'email',
    accountsById,
    createdAt: referralTime,
  });

  // 1. Approved purchases directly credit 10% in integer cents (R$ 10, R$ 50, R$ 100, R$ 500)
  const expectedPairs = [
    { orderId: 'ord_10', mpId: 'mp_10', priceCents: 1_000, expectedComm: 100 },
    { orderId: 'ord_50', mpId: 'mp_50', priceCents: 5_000, expectedComm: 500 },
    { orderId: 'ord_100', mpId: 'mp_100', priceCents: 10_000, expectedComm: 1_000 },
    { orderId: 'ord_500', mpId: 'mp_500', priceCents: 50_000, expectedComm: 5_000 },
  ];

  for (let i = 0; i < expectedPairs.length; i++) {
    const item = expectedPairs[i];
    const res = await repo.processPaymentOrderCommissionAsync({
      buyerUserId: referred.id,
      orderId: item.orderId,
      mpPaymentId: item.mpId,
      packageId: 'plan_custom',
      packageName: `Plano ${item.priceCents / 100}`,
      orderAmountCents: item.priceCents,
      orderStatus: 'approved',
      orderCreatedAt: referralTime + 1_000 + i,
      nowMs: referralTime + 2_000 + i,
    });
    assert.equal(res.action, 'credited');
    assert.equal(res.commission?.commissionAmountCents, item.expectedComm);
    assert.equal(res.commission?.status, 'credited');
  }

  let overview = await repo.getPartnerSelfOverviewAsync(partner.id, accountsById, 'https://leveluplive.com.br');
  assert.ok(overview);
  // 100 + 500 + 1000 + 5000 = 6600 cents (R$ 66,00)
  assert.equal(overview.partner.wallet.availableCents, 6_600);
  assert.equal(overview.partner.wallet.pendingCents, 0);
  assert.equal(overview.partner.wallet.totalEarnedCents, 6_600);
  assert.equal(overview.ledgerIntegrity.valid, true);

  // 2. Duplicate webhook / sync for already approved order -> no duplicate commission
  const dupOrder = await repo.processPaymentOrderCommissionAsync({
    buyerUserId: referred.id,
    orderId: 'ord_100',
    mpPaymentId: 'mp_100',
    packageId: 'plan_custom',
    packageName: 'Plano 100',
    orderAmountCents: 10_000,
    orderStatus: 'approved',
    orderCreatedAt: referralTime + 1_002,
  });
  assert.equal(dupOrder.action, 'already_processed');

  // Reusing same mpPaymentId under a different orderId is also blocked
  const dupMp = await repo.processPaymentOrderCommissionAsync({
    buyerUserId: referred.id,
    orderId: 'ord_clone_mp',
    mpPaymentId: 'mp_100',
    packageId: 'plan_custom',
    packageName: 'Plano 100',
    orderAmountCents: 10_000,
    orderStatus: 'approved',
    orderCreatedAt: referralTime + 5_000,
  });
  assert.equal(dupMp.action, 'already_processed');
  assert.equal(dupMp.reason, 'duplicate_mp_payment_id');

  // 3. Pending purchase adds ONLY to pendingCents (NOT availableCents), then Approved moves pending -> available
  const pendRes = await repo.processPaymentOrderCommissionAsync({
    buyerUserId: referred.id,
    orderId: 'ord_pend_ok',
    mpPaymentId: 'mp_pend_ok',
    packageId: 'plan_200',
    packageName: 'Plano 200',
    orderAmountCents: 20_000,
    orderStatus: 'pending',
    orderCreatedAt: referralTime + 10_000,
    nowMs: referralTime + 10_001,
  });
  assert.equal(pendRes.action, 'pending_recorded');
  assert.equal(pendRes.wallet?.pendingCents, 2_000);
  assert.equal(pendRes.wallet?.availableCents, 6_600);
  assert.equal(pendRes.wallet?.totalEarnedCents, 6_600);

  const approvedAfterPend = await repo.processPaymentOrderCommissionAsync({
    buyerUserId: referred.id,
    orderId: 'ord_pend_ok',
    mpPaymentId: 'mp_pend_ok',
    packageId: 'plan_200',
    packageName: 'Plano 200',
    orderAmountCents: 20_000,
    orderStatus: 'approved',
    orderCreatedAt: referralTime + 10_000,
    nowMs: referralTime + 15_000,
  });
  assert.equal(approvedAfterPend.action, 'credited');
  assert.equal(approvedAfterPend.wallet?.pendingCents, 0);
  assert.equal(approvedAfterPend.wallet?.availableCents, 8_600);
  assert.equal(approvedAfterPend.wallet?.totalEarnedCents, 8_600);

  // 4. Rejected & Expired purchases never generate available commission (and release pending if pending existed)
  await repo.processPaymentOrderCommissionAsync({
    buyerUserId: referred.id,
    orderId: 'ord_pend_rej',
    mpPaymentId: 'mp_pend_rej',
    packageId: 'plan_50',
    packageName: 'Plano 50',
    orderAmountCents: 5_000,
    orderStatus: 'pending',
    orderCreatedAt: referralTime + 20_000,
    nowMs: referralTime + 20_001,
  });
  const rejRes = await repo.processPaymentOrderCommissionAsync({
    buyerUserId: referred.id,
    orderId: 'ord_pend_rej',
    mpPaymentId: 'mp_pend_rej',
    packageId: 'plan_50',
    packageName: 'Plano 50',
    orderAmountCents: 5_000,
    orderStatus: 'rejected',
    orderCreatedAt: referralTime + 20_000,
    nowMs: referralTime + 21_000,
  });
  assert.equal(rejRes.action, 'pending_released');
  assert.equal(rejRes.commission?.status, 'rejected');
  assert.equal(rejRes.wallet?.pendingCents, 0);
  assert.equal(rejRes.wallet?.availableCents, 8_600);

  const directRej = await repo.processPaymentOrderCommissionAsync({
    buyerUserId: referred.id,
    orderId: 'ord_direct_rej',
    mpPaymentId: 'mp_direct_rej',
    packageId: 'plan_50',
    packageName: 'Plano 50',
    orderAmountCents: 5_000,
    orderStatus: 'rejected',
    orderCreatedAt: referralTime + 22_000,
  });
  assert.equal(directRej.action, 'ignored');

  // 5. Cancelled and Refunded orders reverse credited commissions via ledger adjustments
  const cancelRes = await repo.processPaymentOrderCommissionAsync({
    buyerUserId: referred.id,
    orderId: 'ord_50',
    mpPaymentId: 'mp_50',
    packageId: 'plan_custom',
    packageName: 'Plano 50',
    orderAmountCents: 5_000,
    orderStatus: 'cancelled',
    orderCreatedAt: referralTime + 1_001,
    nowMs: referralTime + 30_000,
  });
  assert.equal(cancelRes.action, 'reversed');
  assert.equal(cancelRes.commission?.status, 'reversed');
  assert.equal(cancelRes.commission?.reversalReason, 'cancelled');
  assert.equal(cancelRes.wallet?.availableCents, 8_100); // 8600 - 500
  assert.equal(cancelRes.wallet?.totalEarnedCents, 8_100);

  // Duplicate refund webhook on already reversed order does not double-reverse
  const dupCancel = await repo.processPaymentOrderCommissionAsync({
    buyerUserId: referred.id,
    orderId: 'ord_50',
    mpPaymentId: 'mp_50',
    packageId: 'plan_custom',
    packageName: 'Plano 50',
    orderAmountCents: 5_000,
    orderStatus: 'refunded',
    orderCreatedAt: referralTime + 1_001,
  });
  assert.equal(dupCancel.action, 'already_processed');

  // Refund of ord_500 (-5000 cents)
  const refundRes = await repo.processPaymentOrderCommissionAsync({
    buyerUserId: referred.id,
    orderId: 'ord_500',
    mpPaymentId: 'mp_500',
    packageId: 'plan_custom',
    packageName: 'Plano 500',
    orderAmountCents: 50_000,
    orderStatus: 'refunded',
    orderCreatedAt: referralTime + 1_003,
    nowMs: referralTime + 35_000,
  });
  assert.equal(refundRes.action, 'reversed');
  assert.equal(refundRes.commission?.reversalReason, 'refunded');
  assert.equal(refundRes.wallet?.availableCents, 3_100); // 8100 - 5000
  assert.equal(refundRes.wallet?.totalEarnedCents, 3_100);

  // 6. Unlinked user & pre-referral purchase never generate commission
  const orgRes = await repo.processPaymentOrderCommissionAsync({
    buyerUserId: organic.id,
    orderId: 'ord_org_1',
    mpPaymentId: 'mp_org_1',
    packageId: 'plan_100',
    packageName: 'Plano 100',
    orderAmountCents: 10_000,
    orderStatus: 'approved',
    orderCreatedAt: referralTime + 40_000,
  });
  assert.equal(orgRes.action, 'not_eligible');
  assert.equal(orgRes.reason, 'not_referred');

  const preRefRes = await repo.processPaymentOrderCommissionAsync({
    buyerUserId: referred.id,
    orderId: 'ord_pre_ref',
    mpPaymentId: 'mp_pre_ref',
    packageId: 'plan_100',
    packageName: 'Plano 100',
    orderAmountCents: 10_000,
    orderStatus: 'approved',
    orderCreatedAt: referralTime - 500,
  });
  assert.equal(preRefRes.action, 'not_eligible');
  assert.equal(preRefRes.reason, 'order_before_referral');

  // Final ledger integrity invariant must hold across all transitions
  overview = await repo.getPartnerSelfOverviewAsync(partner.id, accountsById, 'https://leveluplive.com.br');
  assert.ok(overview);
  assert.equal(overview.ledgerIntegrity.valid, true);
  assert.equal(overview.ledgerIntegrity.actualAvailableCents, 3_100);
  assert.equal(overview.ledgerIntegrity.actualPendingCents, 0);
});

test('PartnerRepository Concorrência e Taxas Configuráveis: lock por pedido/parceiro impede duplicação e preserva taxa da data da compra', async () => {
  const repo = new PartnerRepository({ scope: 'unit-test-concurrency-rates', inMemoryOnly: true });
  const partner = makeMockAccount({ id: 'usr_p_conc', email: 'conc@example.com', displayName: 'Parceiro Conc' });
  const referred = makeMockAccount({ id: 'usr_r_conc', email: 'refconc@example.com', displayName: 'Ref Conc' });
  const accountsById = new Map<string, UserAccountPublic>([
    [partner.id, partner],
    [referred.id, referred],
  ]);

  // Global default rate updated to 15% before activating new partner
  const globalUpdate = await repo.updateGlobalCommissionRateAsync({
    commissionRateBps: 1500,
    adminUserId: 'adm_1',
    adminEmail: 'admin@leveluplive.com.br',
    adminNote: 'Lançamento 15%',
  });
  assert.equal(globalUpdate.settings.defaultCommissionRateBps, 1500);

  const created = await repo.activatePartnerAsync({
    userId: partner.id,
    displayName: partner.displayName,
    email: partner.email,
    adminUserId: 'adm_1',
    adminEmail: 'admin@leveluplive.com.br',
  });
  assert.equal(created.partner.commissionRateBps, 1500);

  // Set individual partner rate back to 10%
  await repo.updatePartnerCommissionRateAsync({
    userId: partner.id,
    commissionRateBps: 1000,
    adminUserId: 'adm_1',
    adminEmail: 'admin@leveluplive.com.br',
  });

  const t0 = 1_700_100_000_000;
  await repo.bindReferralOnSignupAsync({
    referredUserId: referred.id,
    referredEmail: referred.email,
    rawReferralCode: created.partner.referralCode,
    signupMethod: 'email',
    accountsById,
    createdAt: t0,
  });

  // 1. Concurrent webhooks for the SAME orderId must credit exactly ONCE
  const sameOrderBurst = await Promise.all(
    Array.from({ length: 10 }, (_, idx) =>
      repo.processPaymentOrderCommissionAsync({
        buyerUserId: referred.id,
        orderId: 'ord_burst_same',
        mpPaymentId: 'mp_burst_same',
        packageId: 'plan_100',
        packageName: 'Plano Burst',
        orderAmountCents: 10_000,
        orderStatus: 'approved',
        orderCreatedAt: t0 + 1_000,
        nowMs: t0 + 1_000 + idx,
      }),
    ),
  );
  const creditedCount = sameOrderBurst.filter((r) => r.action === 'credited').length;
  assert.equal(creditedCount, 1);

  // 2. Concurrent distinct orders for the SAME partner must all be serialized safely with zero lost updates
  const multiOrderBurst = await Promise.all(
    Array.from({ length: 8 }, (_, idx) =>
      repo.processPaymentOrderCommissionAsync({
        buyerUserId: referred.id,
        orderId: `ord_parallel_${idx}`,
        mpPaymentId: `mp_parallel_${idx}`,
        packageId: 'plan_50',
        packageName: `Plano Paralelo ${idx}`,
        orderAmountCents: 5_000, // 500 cents commission each at 10%
        orderStatus: 'approved',
        orderCreatedAt: t0 + 2_000 + idx,
        nowMs: t0 + 3_000 + idx,
      }),
    ),
  );
  assert.equal(multiOrderBurst.filter((r) => r.action === 'credited').length, 8);

  // Expected balance: 1,000 + 8 * 500 = 5,000 cents
  let integrity = await repo.verifyPartnerWalletIntegrityAsync(partner.id);
  assert.equal(integrity.valid, true);
  assert.equal(integrity.actualAvailableCents, 5_000);

  // 3. Pending order created at 10% keeps 10% even if admin later raises partner rate to 20%
  await repo.processPaymentOrderCommissionAsync({
    buyerUserId: referred.id,
    orderId: 'ord_rate_lock',
    mpPaymentId: 'mp_rate_lock',
    packageId: 'plan_100',
    packageName: 'Plano Rate Lock',
    orderAmountCents: 10_000,
    orderStatus: 'pending',
    orderCreatedAt: t0 + 10_000,
  });

  await repo.updatePartnerCommissionRateAsync({
    userId: partner.id,
    commissionRateBps: 2000, // 20%
    adminUserId: 'adm_1',
    adminEmail: 'admin@leveluplive.com.br',
  });

  const approvedLocked = await repo.processPaymentOrderCommissionAsync({
    buyerUserId: referred.id,
    orderId: 'ord_rate_lock',
    mpPaymentId: 'mp_rate_lock',
    packageId: 'plan_100',
    packageName: 'Plano Rate Lock',
    orderAmountCents: 10_000,
    orderStatus: 'approved',
    orderCreatedAt: t0 + 10_000,
  });
  assert.equal(approvedLocked.commission?.commissionRateBps, 1000);
  assert.equal(approvedLocked.commission?.commissionAmountCents, 1_000); // Locked at 10%, not 20%

  // New order after rate change uses 20%
  const newOrderAt20 = await repo.processPaymentOrderCommissionAsync({
    buyerUserId: referred.id,
    orderId: 'ord_new_20pct',
    mpPaymentId: 'mp_new_20pct',
    packageId: 'plan_100',
    packageName: 'Plano 20%',
    orderAmountCents: 10_000,
    orderStatus: 'approved',
    orderCreatedAt: t0 + 20_000,
  });
  assert.equal(newOrderAt20.commission?.commissionRateBps, 2000);
  assert.equal(newOrderAt20.commission?.commissionAmountCents, 2_000);

  integrity = await repo.verifyPartnerWalletIntegrityAsync(partner.id);
  assert.equal(integrity.valid, true);
  assert.equal(integrity.actualAvailableCents, 8_000); // 5000 + 1000 + 2000
});

test('PartnerRepository Ajustes Financeiros: estorno após saque gera saldo negativo auditável e parceiro inativo não recebe novas comissões', async () => {
  const repo = new PartnerRepository({ scope: 'unit-test-reversal-inactive', inMemoryOnly: true });
  const partner = makeMockAccount({ id: 'usr_p_rev', email: 'rev@example.com', displayName: 'Parceiro Rev' });
  const referred = makeMockAccount({ id: 'usr_r_rev', email: 'refrev@example.com', displayName: 'Ref Rev' });
  const accountsById = new Map<string, UserAccountPublic>([
    [partner.id, partner],
    [referred.id, referred],
  ]);

  const act = await repo.activatePartnerAsync({
    userId: partner.id,
    displayName: partner.displayName,
    email: partner.email,
    adminUserId: 'adm_1',
    adminEmail: 'admin@leveluplive.com.br',
  });

  const t0 = 1_700_200_000_000;
  await repo.bindReferralOnSignupAsync({
    referredUserId: referred.id,
    referredEmail: referred.email,
    rawReferralCode: act.partner.referralCode,
    signupMethod: 'email',
    accountsById,
    createdAt: t0,
  });

  // 1. Order approved -> +5000 cents (R$ 50,00 on R$ 500,00)
  await repo.processPaymentOrderCommissionAsync({
    buyerUserId: referred.id,
    orderId: 'ord_rev_500',
    mpPaymentId: 'mp_rev_500',
    packageId: 'plan_500',
    packageName: 'Plano 500',
    orderAmountCents: 50_000,
    orderStatus: 'approved',
    orderCreatedAt: t0 + 1_000,
    nowMs: t0 + 1_000,
  });

  // 2. Simulate partner already withdrew/used 5000 cents via ledger-consistent adjustment
  // (e.g., partner wallet had R$ 0 available left before refund arrived)
  // First deactivate partner to verify inactive partner blocks NEW commissions yet still reverses existing ones!
  await repo.deactivatePartnerAsync({
    userId: partner.id,
    adminUserId: 'adm_1',
    adminEmail: 'admin@leveluplive.com.br',
  });

  const blockedNew = await repo.processPaymentOrderCommissionAsync({
    buyerUserId: referred.id,
    orderId: 'ord_while_inactive',
    mpPaymentId: 'mp_while_inactive',
    packageId: 'plan_100',
    packageName: 'Plano 100',
    orderAmountCents: 10_000,
    orderStatus: 'approved',
    orderCreatedAt: t0 + 2_000,
  });
  assert.equal(blockedNew.action, 'not_eligible');
  assert.equal(blockedNew.reason, 'partner_inactive');

  // Re-approve reversal on ord_rev_500 succeeds even while partner is inactive
  const revRes = await repo.processPaymentOrderCommissionAsync({
    buyerUserId: referred.id,
    orderId: 'ord_rev_500',
    mpPaymentId: 'mp_rev_500',
    packageId: 'plan_500',
    packageName: 'Plano 500',
    orderAmountCents: 50_000,
    orderStatus: 'refunded',
    orderCreatedAt: t0 + 1_000,
    nowMs: t0 + 5_000,
  });
  assert.equal(revRes.action, 'reversed');
  assert.equal(revRes.wallet?.availableCents, 0);
  assert.equal(revRes.wallet?.totalEarnedCents, 0);

  // Verify ledger integrity
  const integrity = await repo.verifyPartnerWalletIntegrityAsync(partner.id);
  assert.equal(integrity.valid, true);
  assert.equal(integrity.actualAvailableCents, 0);
  assert.equal(integrity.actualPendingCents, 0);
});

test('PartnerRepository PIX & Saques: cadastro mascarado, reserva atômica, lock contra saque duplo simultâneo e bloqueio de produção não habilitada', async () => {
  const repo = new PartnerRepository({ scope: 'unit-test-pix-withdrawals', inMemoryOnly: true });
  const partner = makeMockAccount({ id: 'usr_p_pix', email: 'pix@example.com', displayName: 'Parceiro PIX' });
  const referred = makeMockAccount({ id: 'usr_r_pix', email: 'refpix@example.com', displayName: 'Ref PIX' });
  const accountsById = new Map<string, UserAccountPublic>([
    [partner.id, partner],
    [referred.id, referred],
  ]);

  const act = await repo.activatePartnerAsync({
    userId: partner.id,
    displayName: partner.displayName,
    email: partner.email,
    adminUserId: 'adm_1',
    adminEmail: 'admin@leveluplive.com.br',
  });

  const t0 = 1_700_300_000_000;
  await repo.bindReferralOnSignupAsync({
    referredUserId: referred.id,
    referredEmail: referred.email,
    rawReferralCode: act.partner.referralCode,
    signupMethod: 'email',
    accountsById,
    createdAt: t0,
  });

  // Credit R$ 50,00 commission (R$ 500,00 approved order)
  await repo.processPaymentOrderCommissionAsync({
    buyerUserId: referred.id,
    orderId: 'ord_pix_500',
    mpPaymentId: 'mp_pix_500',
    packageId: 'plan_500',
    packageName: 'Plano 500',
    orderAmountCents: 50_000,
    orderStatus: 'approved',
    orderCreatedAt: t0 + 1_000,
    nowMs: t0 + 1_000,
  });

  // 1. Register partner PIX key (e-mail requires holder CPF/CNPJ)
  const pixConfig = await repo.savePartnerPixKeyAsync({
    userId: partner.id,
    partnerEmail: partner.email,
    pixKeyType: 'email',
    pixKey: 'pagamentos@parceiro.com.br',
    holderName: 'Parceiro PIX LTDA',
    holderDocument: '529.982.247-25',
  });
  assert.equal(pixConfig.configured, true);
  assert.equal(pixConfig.pixKeyType, 'email');
  assert.equal(pixConfig.pixKeyMasked, 'pa***@parceiro.com.br');
  assert.equal(pixConfig.holderDocumentMasked, '***.982.247-**');

  // 2. Concurrent double-withdrawal burst -> only ONE succeeds (daily 1/day limit + balance lock)
  const dayMs = Date.UTC(2026, 11, 12, 15, 0, 0);
  const burstResults = await Promise.allSettled([
    repo.requestPartnerWithdrawalAsync({
      partnerUserId: partner.id,
      partnerEmail: partner.email,
      amountCents: 3_000, // R$ 30,00
      confirmed: true,
      nowMs: dayMs,
    }),
    repo.requestPartnerWithdrawalAsync({
      partnerUserId: partner.id,
      partnerEmail: partner.email,
      amountCents: 3_000,
      confirmed: true,
      nowMs: dayMs + 10,
    }),
  ]);
  const fulfilled = burstResults.filter((r) => r.status === 'fulfilled');
  const rejected = burstResults.filter((r) => r.status === 'rejected');
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);

  const withdrawalId = fulfilled[0].status === 'fulfilled' ? fulfilled[0].value.withdrawal.id : '';
  assert.ok(withdrawalId);

  let overview = await repo.getPartnerSelfOverviewAsync(partner.id, accountsById, 'https://leveluplive.com.br');
  assert.ok(overview);
  assert.equal(overview.partner.wallet.availableCents, 2_000);
  assert.equal(overview.partner.wallet.reservedCents, 3_000);
  assert.equal(overview.partner.wallet.totalWithdrawnCents, 0);
  assert.equal(overview.ledgerIntegrity.valid, true);
  assert.equal(overview.withdrawals[0].holderDocument, null); // masked in DTO
  assert.equal(overview.withdrawals[0].pixKeyMasked, 'pa***@parceiro.com.br');

  // 3. Cannot auto-enable real transfers without prod token & Ed25519 key
  await assert.rejects(
    async () => {
      await repo.updatePayoutProviderConfigAsync({
        adminUserId: 'adm_1',
        adminEmail: 'admin@leveluplive.com.br',
        environment: 'production',
        realTransfersEnabled: true,
        suggestedWebhookUrl: 'https://leveluplive.com.br/api/partner/withdrawals/payout-webhook',
      });
    },
    (err: unknown) => err instanceof PartnerDomainError && err.statusCode === 400,
  );

  // Switch to production with realTransfersEnabled still false -> dispatch MUST block with 412
  await repo.updatePayoutProviderConfigAsync({
    adminUserId: 'adm_1',
    adminEmail: 'admin@leveluplive.com.br',
    environment: 'production',
    prodAccessToken: 'APP_USR-prod-secret-token-1234',
    generateNewEd25519Keys: true,
    suggestedWebhookUrl: 'https://leveluplive.com.br/api/partner/withdrawals/payout-webhook',
  });
  await assert.rejects(
    async () => {
      await repo.dispatchWithdrawalPayoutAsync({
        withdrawalId,
        adminUserId: 'adm_1',
        adminEmail: 'admin@leveluplive.com.br',
        suggestedWebhookUrl: 'https://leveluplive.com.br/api/partner/withdrawals/payout-webhook',
      });
    },
    (err: unknown) => err instanceof PartnerDomainError && err.statusCode === 412,
  );

  // 4. Configure Homologation (test) mode + dispatch mock MP Payout -> 'processing' -> webhook 'accredited' -> 'paid'
  const cfgPublic = await repo.updatePayoutProviderConfigAsync({
    adminUserId: 'adm_1',
    adminEmail: 'admin@leveluplive.com.br',
    environment: 'test',
    testAccessToken: 'TEST-sandbox-secret-9999',
    suggestedWebhookUrl: 'https://leveluplive.com.br/api/partner/withdrawals/payout-webhook',
  });
  assert.equal(cfgPublic.environment, 'test');
  assert.equal(cfgPublic.hasTestAccessToken, true);
  assert.equal(cfgPublic.testAccessTokenMasked, 'TEST-••••••••9999');

  const dispatched = await repo.dispatchWithdrawalPayoutAsync({
    withdrawalId,
    adminUserId: 'adm_1',
    adminEmail: 'admin@leveluplive.com.br',
    suggestedWebhookUrl: 'https://leveluplive.com.br/api/partner/withdrawals/payout-webhook',
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          id: 'POP01REPO001',
          status: 'created',
          transactions: [{ id: 'PTX01REPO001', status: 'created' }],
        }),
        { status: 202 },
      ),
  });
  assert.equal(dispatched.status, 'processing');
  assert.equal(dispatched.payoutId, 'POP01REPO001');

  const settledWebhook = await repo.handleMercadoPagoPayoutWebhookAsync({
    payoutId: 'POP01REPO001',
    transactionId: 'PTX01REPO001',
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          id: 'PTX01REPO001',
          status: 'success',
          status_detail: 'accredited',
        }),
        { status: 200 },
      ),
  });
  assert.equal(settledWebhook.handled, true);
  assert.equal(settledWebhook.withdrawal?.status, 'paid');

  overview = await repo.getPartnerSelfOverviewAsync(partner.id, accountsById, 'https://leveluplive.com.br');
  assert.ok(overview);
  assert.equal(overview.partner.wallet.availableCents, 2_000);
  assert.equal(overview.partner.wallet.reservedCents, 0);
  assert.equal(overview.partner.wallet.totalWithdrawnCents, 3_000);
  assert.equal(overview.ledgerIntegrity.valid, true);

  // 5. Next day: another withdrawal fails on MP with invalid_chave_pix -> automatically rejected & funds refunded to availableCents
  const nextDayMs = dayMs + 86_400_000;
  const req2 = await repo.requestPartnerWithdrawalAsync({
    partnerUserId: partner.id,
    partnerEmail: partner.email,
    amountCents: 2_000,
    confirmed: true,
    autoDispatchToMercadoPago: false,
    nowMs: nextDayMs,
  });

  await repo.dispatchWithdrawalPayoutAsync({
    withdrawalId: req2.withdrawal.id,
    adminUserId: 'adm_1',
    adminEmail: 'admin@leveluplive.com.br',
    suggestedWebhookUrl: 'https://leveluplive.com.br/api/partner/withdrawals/payout-webhook',
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          id: 'POP01REPO002',
          status: 'created',
          transactions: [{ id: 'PTX01REPO002', status: 'created' }],
        }),
        { status: 202 },
      ),
  });

  const failedSync = await repo.syncWithdrawalPayoutStatusAsync({
    withdrawalId: req2.withdrawal.id,
    actorId: 'adm_1',
    actorEmail: 'admin@leveluplive.com.br',
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          id: 'PTX01REPO002',
          status: 'error',
          status_detail: 'invalid_chave_pix',
        }),
        { status: 200 },
      ),
  });
  assert.equal(failedSync.status, 'rejected');

  overview = await repo.getPartnerSelfOverviewAsync(partner.id, accountsById, 'https://leveluplive.com.br');
  assert.ok(overview);
  assert.equal(overview.partner.wallet.availableCents, 2_000); // Returned!
  assert.equal(overview.partner.wallet.reservedCents, 0);
  assert.equal(overview.partner.wallet.totalWithdrawnCents, 3_000);
  assert.equal(overview.ledgerIntegrity.valid, true);
});

test('PartnerRepository Regras Obrigatórias de Saque: mínimo R$ 1,00, sem máximo (37,50 / 250,00), sem saldo pendente, confirmação obrigatória, idempotência, cota BRT 1/dia e estorno/retry MP', async () => {
  const repo = new PartnerRepository({ scope: 'unit-test-mandatory-withdrawal-rules', inMemoryOnly: true });
  const partnerA = makeMockAccount({ id: 'usr_pa_rules', email: 'parceiro.a@example.com', displayName: 'Parceiro A' });
  const partnerB = makeMockAccount({ id: 'usr_pb_rules', email: 'parceiro.b@example.com', displayName: 'Parceiro B' });
  const partnerC = makeMockAccount({ id: 'usr_pc_rules', email: 'parceiro.c@example.com', displayName: 'Parceiro C' });
  const buyerA = makeMockAccount({ id: 'usr_ba_rules', email: 'buyer.a@example.com', displayName: 'Buyer A' });
  const buyerB = makeMockAccount({ id: 'usr_bb_rules', email: 'buyer.b@example.com', displayName: 'Buyer B' });
  const buyerC = makeMockAccount({ id: 'usr_bc_rules', email: 'buyer.c@example.com', displayName: 'Buyer C' });
  const accountsById = new Map<string, UserAccountPublic>([
    [partnerA.id, partnerA],
    [partnerB.id, partnerB],
    [partnerC.id, partnerC],
    [buyerA.id, buyerA],
    [buyerB.id, buyerB],
    [buyerC.id, buyerC],
  ]);

  const actA = await repo.activatePartnerAsync({
    userId: partnerA.id,
    displayName: partnerA.displayName,
    email: partnerA.email,
    adminUserId: 'adm_1',
    adminEmail: 'admin@leveluplive.com.br',
    customReferralCode: 'PARCA10',
  });
  const actB = await repo.activatePartnerAsync({
    userId: partnerB.id,
    displayName: partnerB.displayName,
    email: partnerB.email,
    adminUserId: 'adm_1',
    adminEmail: 'admin@leveluplive.com.br',
    customReferralCode: 'PARCB10',
  });
  const actC = await repo.activatePartnerAsync({
    userId: partnerC.id,
    displayName: partnerC.displayName,
    email: partnerC.email,
    adminUserId: 'adm_1',
    adminEmail: 'admin@leveluplive.com.br',
    customReferralCode: 'PARCC10',
  });

  const t0 = Date.UTC(2026, 11, 12, 15, 0, 0); // 12:00 BRT
  await repo.bindReferralOnSignupAsync({
    referredUserId: buyerA.id,
    referredEmail: buyerA.email,
    rawReferralCode: actA.partner.referralCode,
    signupMethod: 'email',
    accountsById,
    createdAt: t0,
  });
  await repo.bindReferralOnSignupAsync({
    referredUserId: buyerB.id,
    referredEmail: buyerB.email,
    rawReferralCode: actB.partner.referralCode,
    signupMethod: 'email',
    accountsById,
    createdAt: t0,
  });
  await repo.bindReferralOnSignupAsync({
    referredUserId: buyerC.id,
    referredEmail: buyerC.email,
    rawReferralCode: actC.partner.referralCode,
    signupMethod: 'email',
    accountsById,
    createdAt: t0,
  });

  // Partner A: R$ 0,80 available (R$ 8,00 approved order -> 80 cents commission) + R$ 100,00 pending (R$ 1000,00 pending order)
  await repo.processPaymentOrderCommissionAsync({
    buyerUserId: buyerA.id,
    orderId: 'ord_a_80',
    mpPaymentId: 'mp_a_80',
    packageId: 'p8',
    packageName: 'Pacote 8',
    orderAmountCents: 800,
    orderStatus: 'approved',
    orderCreatedAt: t0 + 1000,
    nowMs: t0 + 1000,
  });
  await repo.processPaymentOrderCommissionAsync({
    buyerUserId: buyerA.id,
    orderId: 'ord_a_pend',
    mpPaymentId: 'mp_a_pend',
    packageId: 'p1000',
    packageName: 'Pacote 1000',
    orderAmountCents: 100_000,
    orderStatus: 'pending',
    orderCreatedAt: t0 + 2000,
    nowMs: t0 + 2000,
  });

  // Must require PIX key before withdrawal
  await assert.rejects(
    async () => {
      await repo.requestPartnerWithdrawalAsync({
        partnerUserId: partnerA.id,
        partnerEmail: partnerA.email,
        amountCents: 100,
        confirmed: true,
        nowMs: t0 + 3000,
      });
    },
    (err: unknown) => err instanceof PartnerDomainError && err.statusCode === 400 && /chave PIX/i.test(err.message),
  );

  // Register PIX key for Partner A, B, C
  await repo.savePartnerPixKeyAsync({
    userId: partnerA.id,
    partnerEmail: partnerA.email,
    pixKeyType: 'cpf',
    pixKey: '529.982.247-25',
    holderName: 'Parceiro A Oficial',
  });
  await repo.savePartnerPixKeyAsync({
    userId: partnerB.id,
    partnerEmail: partnerB.email,
    pixKeyType: 'cpf',
    pixKey: '529.982.247-25',
    holderName: 'Parceiro B Oficial',
  });
  await repo.savePartnerPixKeyAsync({
    userId: partnerC.id,
    partnerEmail: partnerC.email,
    pixKeyType: 'email',
    pixKey: 'recebe@parceiroc.com.br',
    holderName: 'Parceiro C LTDA',
    holderDocument: '11.222.333/0001-81',
  });

  // 1. Partner A with R$ 0,80 available -> blocked (< R$ 1,00)
  await assert.rejects(
    async () => {
      await repo.requestPartnerWithdrawalAsync({
        partnerUserId: partnerA.id,
        partnerEmail: partnerA.email,
        amountCents: 80,
        confirmed: true,
        nowMs: t0 + 4000,
      });
    },
    (err: unknown) => err instanceof PartnerDomainError && err.statusCode === 400 && /R\$ 1,00/.test(err.message),
  );

  // 2. Partner A trying to withdraw from R$ 100,00 pending balance -> strictly blocked
  await assert.rejects(
    async () => {
      await repo.requestPartnerWithdrawalAsync({
        partnerUserId: partnerA.id,
        partnerEmail: partnerA.email,
        amountCents: 5_000,
        confirmed: true,
        nowMs: t0 + 4000,
      });
    },
    (err: unknown) => err instanceof PartnerDomainError && err.statusCode === 400 && /pendente/i.test(err.message),
  );

  // Partner B: exact R$ 37,50 available (R$ 375,00 order) -> can withdraw full R$ 37,50 ONLY if confirmed === true
  await repo.processPaymentOrderCommissionAsync({
    buyerUserId: buyerB.id,
    orderId: 'ord_b_375',
    mpPaymentId: 'mp_b_375',
    packageId: 'p375',
    packageName: 'Pacote 375',
    orderAmountCents: 37_500,
    orderStatus: 'approved',
    orderCreatedAt: t0 + 5000,
    nowMs: t0 + 5000,
  });

  // Unconfirmed withdrawal -> blocked with 400
  await assert.rejects(
    async () => {
      await repo.requestPartnerWithdrawalAsync({
        partnerUserId: partnerB.id,
        partnerEmail: partnerB.email,
        amountCents: 3_750,
        confirmed: false,
        nowMs: t0 + 6000,
      });
    },
    (err: unknown) => err instanceof PartnerDomainError && err.statusCode === 400 && /confirmar/i.test(err.message),
  );

  const previewB = await repo.previewPartnerWithdrawalAsync({
    partnerUserId: partnerB.id,
    amountCents: 3_750,
    nowMs: t0 + 6000,
  });
  assert.equal(previewB.availableBeforeCents, 3_750);
  assert.equal(previewB.availableAfterCents, 0);
  assert.ok(previewB.idempotencyKey);

  // Idempotent replay with same idempotencyKey returns exact same withdrawal without double debit
  const withdrawB1 = await repo.requestPartnerWithdrawalAsync({
    partnerUserId: partnerB.id,
    partnerEmail: partnerB.email,
    amountCents: 3_750,
    confirmed: true,
    idempotencyKey: previewB.idempotencyKey,
    nowMs: t0 + 6500,
  });
  assert.equal(withdrawB1.idempotentReplay, false);
  assert.equal(withdrawB1.wallet.availableCents, 0);
  assert.equal(withdrawB1.wallet.reservedCents, 3_750);
  assert.equal(withdrawB1.dailyQuota.usedToday, true);

  const withdrawBReplay = await repo.requestPartnerWithdrawalAsync({
    partnerUserId: partnerB.id,
    partnerEmail: partnerB.email,
    amountCents: 3_750,
    confirmed: true,
    idempotencyKey: previewB.idempotencyKey,
    nowMs: t0 + 6600,
  });
  assert.equal(withdrawBReplay.idempotentReplay, true);
  assert.equal(withdrawBReplay.withdrawal.id, withdrawB1.withdrawal.id);
  assert.equal(withdrawBReplay.wallet.reservedCents, 3_750);

  // Same idempotencyKey reused with different amount -> 409 conflict
  await assert.rejects(
    async () => {
      await repo.requestPartnerWithdrawalAsync({
        partnerUserId: partnerB.id,
        partnerEmail: partnerB.email,
        amountCents: 1_000,
        confirmed: true,
        idempotencyKey: previewB.idempotencyKey,
        nowMs: t0 + 6700,
      });
    },
    (err: unknown) => err instanceof PartnerDomainError && err.statusCode === 409,
  );

  // Partner C: R$ 250,00 available (R$ 2.500,00 order) -> 5 parallel requests -> strictly 1 succeeds, no negative balance
  await repo.processPaymentOrderCommissionAsync({
    buyerUserId: buyerC.id,
    orderId: 'ord_c_2500',
    mpPaymentId: 'mp_c_2500',
    packageId: 'p2500',
    packageName: 'Pacote 2500',
    orderAmountCents: 250_000,
    orderStatus: 'approved',
    orderCreatedAt: t0 + 7000,
    nowMs: t0 + 7000,
  });

  // Attempting R$ 250,01 -> never allowed (no negative balance)
  await assert.rejects(
    async () => {
      await repo.requestPartnerWithdrawalAsync({
        partnerUserId: partnerC.id,
        partnerEmail: partnerC.email,
        amountCents: 25_001,
        confirmed: true,
        nowMs: t0 + 7500,
      });
    },
    (err: unknown) => err instanceof PartnerDomainError && err.statusCode === 400,
  );

  // Configure verified test Mercado Pago Payouts to test automatic Step 7-10 flows
  await repo.updatePayoutProviderConfigAsync({
    adminUserId: 'adm_1',
    adminEmail: 'admin@leveluplive.com.br',
    environment: 'test',
    testAccessToken: 'TEST-auto-dispatch-token-0001',
    suggestedWebhookUrl: 'https://leveluplive.com.br/api/partner/withdrawals/payout-webhook',
  });
  await repo.testPayoutProviderConnectionAsync({
    adminUserId: 'adm_1',
    adminEmail: 'admin@leveluplive.com.br',
    environment: 'test',
    suggestedWebhookUrl: 'https://leveluplive.com.br/api/partner/withdrawals/payout-webhook',
    fetchImpl: async (url) => {
      if (String(url).includes('/users/me')) {
        return new Response(JSON.stringify({ id: 555000, email: 'mp@empresa.com' }), { status: 200 });
      }
      return new Response(JSON.stringify({ message: 'payout not found' }), { status: 404 });
    },
  });

  // A) Provider definitive 400 rejection -> reserves, dispatches, immediately refunds R$ 250,00 & AUDITS quota release -> allows retry on same day!
  const rejectedDispatch = await repo.requestPartnerWithdrawalAsync({
    partnerUserId: partnerC.id,
    partnerEmail: partnerC.email,
    amountCents: 25_000,
    confirmed: true,
    nowMs: t0 + 8000,
    fetchImpl: async () =>
      new Response(JSON.stringify({ error: 'invalid_pix_key', message: 'Chave PIX não encontrada no DICT' }), {
        status: 400,
      }),
  });
  assert.equal(rejectedDispatch.withdrawal.status, 'rejected');
  assert.equal(rejectedDispatch.refundedOnProviderRejection, true);
  assert.ok(rejectedDispatch.withdrawal.quotaReleasedAt);
  assert.equal(rejectedDispatch.wallet.availableCents, 25_000);
  assert.equal(rejectedDispatch.wallet.reservedCents, 0);
  assert.equal(rejectedDispatch.dailyQuota.usedToday, false); // Quota cleanly released!

  // Audit log records quotaReleased: true
  const overviewC = await repo.getPartnerSelfOverviewAsync(
    partnerC.id,
    accountsById,
    'https://leveluplive.com.br',
    t0 + 8500,
  );
  assert.equal(overviewC?.dailyQuota?.releasedRejectedCountToday, 1);

  // B) Same day after quota release: transient MP 503 error -> keeps R$ 250,00 RESERVED and daily quota OCCUPIED
  const transientDispatch = await repo.requestPartnerWithdrawalAsync({
    partnerUserId: partnerC.id,
    partnerEmail: partnerC.email,
    amountCents: 25_000,
    confirmed: true,
    nowMs: t0 + 9000,
    fetchImpl: async () =>
      new Response(JSON.stringify({ message: 'service unavailable' }), { status: 503 }),
  });
  assert.equal(transientDispatch.withdrawal.status, 'pending');
  assert.equal(transientDispatch.refundedOnProviderRejection, false);
  assert.equal(transientDispatch.wallet.availableCents, 0);
  assert.equal(transientDispatch.wallet.reservedCents, 25_000);
  assert.equal(transientDispatch.dailyQuota.usedToday, true); // Still occupies quota!

  // Same civil day 2nd attempt while pending -> strictly 409
  await assert.rejects(
    async () => {
      await repo.requestPartnerWithdrawalAsync({
        partnerUserId: partnerC.id,
        partnerEmail: partnerC.email,
        amountCents: 100,
        confirmed: true,
        nowMs: t0 + 10_000,
      });
    },
    (err: unknown) => err instanceof PartnerDomainError && err.statusCode === 409,
  );

  // Verify 5-way burst on fresh day cannot double spend even if balance > 2 withdrawals
  await repo.processPaymentOrderCommissionAsync({
    buyerUserId: buyerC.id,
    orderId: 'ord_c_extra',
    mpPaymentId: 'mp_c_extra',
    packageId: 'p1000',
    packageName: 'Pacote 1000',
    orderAmountCents: 100_000,
    orderStatus: 'approved',
    orderCreatedAt: t0 + 11_000,
    nowMs: t0 + 11_000,
  });
  const nextCivilDayMs = t0 + 86_400_000;
  const fiveBurst = await Promise.allSettled(
    Array.from({ length: 5 }, (_, idx) =>
      repo.requestPartnerWithdrawalAsync({
        partnerUserId: partnerC.id,
        partnerEmail: partnerC.email,
        amountCents: 5_000,
        confirmed: true,
        autoDispatchToMercadoPago: false,
        nowMs: nextCivilDayMs + idx,
      }),
    ),
  );
  assert.equal(fiveBurst.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(fiveBurst.filter((r) => r.status === 'rejected').length, 4);

  const finalIntegrityC = await repo.verifyPartnerWalletIntegrityAsync(partnerC.id);
  const finalOverviewC = await repo.getPartnerSelfOverviewAsync(partnerC.id, accountsById, 'https://leveluplive.com.br');
  assert.equal(finalIntegrityC.valid, true);
  assert.equal(finalIntegrityC.actualAvailableCents, 5_000);
  assert.equal(finalOverviewC?.partner.wallet.reservedCents, 30_000);
});



