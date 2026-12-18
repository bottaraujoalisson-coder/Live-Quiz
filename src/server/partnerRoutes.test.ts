import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import express from 'express';
import type { UserAccountPublic } from '../types/account.ts';
import type { AccountStore } from './accountStore.ts';
import { PartnerRepository } from './partnerRepository.ts';
import { registerPartnerRoutes } from './partnerRoutes.ts';
import type { PlatformDataRepository } from './platformDataRepository.ts';
import { createSignedOAuthState, verifySignedOAuthState } from './tiktokOAuth.ts';

function makeAccount(id: string, email: string, displayName: string, isAdmin = false): UserAccountPublic {
  return {
    id,
    email,
    displayName,
    role: isAdmin ? 'admin' : 'creator',
    isAdmin,
    emailVerified: true,
    createdAt: Date.now() - 60_000,
    tiktokUsername: displayName.toLowerCase().replace(/\s+/g, ''),
    timeWallet: {
      availableSeconds: 3600,
      freeBonusClaimed: true,
      totalPurchasedSeconds: 0,
      totalUsedSeconds: 0,
      updatedAt: Date.now(),
    },
    settings: {
      tiktokUsername: displayName.toLowerCase().replace(/\s+/g, ''),
      broadcastTheme: 'dark',
      broadcastPosition: 'top',
      broadcastTitle: 'Ranking ao Vivo',
      voiceEnabled: true,
      voiceName: 'antonio_normal',
      antiIdleEnabled: true,
      antiIdleSoundEnabled: true,
      defaultGameTab: 'tower',
      broadcastFormat: '9:16',
    },
    metrics: {
      totalSessions: 0,
      totalDiamondsEarned: 0,
      totalLikesReceived: 0,
      totalGiftsReceived: 0,
    },
  } as unknown as UserAccountPublic;
}

test('Partner HTTP routes: enforces 401/403 RBAC and full admin create -> activate -> partner access -> deactivate -> reactivate lifecycle', async () => {
  const app = express();
  app.use(express.json());

  const adminUser = makeAccount('usr_admin_1', 'admin@leveluplive.com.br', 'Admin Master', true);
  const regularUser = makeAccount('usr_user_1', 'criador@example.com', 'Criador Silva', false);
  const allAccounts = [adminUser, regularUser];

  const partnerRepo = new PartnerRepository({ scope: 'http-route-test', inMemoryOnly: true });
  const recordedEvents: Array<{ title: string; detail: string }> = [];

  const mockAccountStore = {
    getAdminAuditSnapshotAsync: async () => ({
      accounts: allAccounts,
      sessions: [],
    }),
  } as unknown as AccountStore;

  const mockPlatformDataRepo = {
    recordSystemEventAsync: async (evt: { title: string; detail: string }) => {
      recordedEvents.push(evt);
    },
  } as unknown as PlatformDataRepository;

  const resolveAccount = (req: express.Request): UserAccountPublic | null => {
    const auth = req.headers.authorization || '';
    if (auth === 'Bearer token_admin') return adminUser;
    if (auth === 'Bearer token_user') return regularUser;
    return null;
  };

  registerPartnerRoutes({
    app,
    accountStore: mockAccountStore,
    partnerRepo,
    platformDataRepo: mockPlatformDataRepo,
    requireAuthenticatedAccountAsync: async (req, res) => {
      const acc = resolveAccount(req);
      if (!acc) {
        res.status(401).json({ ok: false, error: 'Não autenticado' });
        return null;
      }
      return acc;
    },
    requireAdminAccountAsync: async (req, res) => {
      const acc = resolveAccount(req);
      if (!acc) {
        res.status(401).json({ ok: false, error: 'Não autenticado' });
        return null;
      }
      if (!acc.isAdmin) {
        res.status(403).json({ ok: false, error: 'Acesso não autorizado.' });
        return null;
      }
      return acc;
    },
    isTrustedMutationOrigin: () => true,
    checkMutationRateLimit: () => true,
    resolveOrigin: () => 'https://leveluplive.com.br',
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // 1. Unauthenticated requests -> 401
    const unauthPartner = await fetch(`${baseUrl}/api/partner/overview`);
    assert.equal(unauthPartner.status, 401);
    const unauthAdmin = await fetch(`${baseUrl}/api/admin/partners`);
    assert.equal(unauthAdmin.status, 401);

    // 2. Common user cannot access partner panel or admin partner routes -> 403
    const userPartnerBefore = await fetch(`${baseUrl}/api/partner/overview`, {
      headers: { Authorization: 'Bearer token_user' },
    });
    assert.equal(userPartnerBefore.status, 403);

    const userAdminAttempt = await fetch(`${baseUrl}/api/admin/partners`, {
      headers: { Authorization: 'Bearer token_user' },
    });
    assert.equal(userAdminAttempt.status, 403);

    const userSelfPromote = await fetch(
      `${baseUrl}/api/admin/partners/${regularUser.id}/activate`,
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer token_user',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      },
    );
    assert.equal(userSelfPromote.status, 403);

    // 3. Admin promotes existing regular user to partner -> 200 (no new user created)
    const activateRes = await fetch(
      `${baseUrl}/api/admin/partners/${regularUser.id}/activate`,
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer token_admin',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      },
    );
    assert.equal(activateRes.status, 200);
    const activateBody = (await activateRes.json()) as {
      ok: boolean;
      walletCreated: boolean;
      wasReactivated: boolean;
      account: UserAccountPublic;
      detail: { partner: { referralCode: string; referralUrl: string; status: string } };
    };
    assert.equal(activateBody.ok, true);
    assert.equal(activateBody.walletCreated, true);
    assert.equal(activateBody.wasReactivated, false);
    assert.equal(activateBody.account.id, regularUser.id);
    assert.equal(activateBody.account.isPartner, true);
    assert.equal(activateBody.detail.partner.status, 'active');
    assert.equal(allAccounts.length, 2); // No duplicate user account created

    const originalCode = activateBody.detail.partner.referralCode;
    assert.ok(originalCode.length >= 4);

    // 4. Newly activated partner can now access /api/partner/overview -> 200
    const partnerOverviewRes = await fetch(`${baseUrl}/api/partner/overview`, {
      headers: { Authorization: 'Bearer token_user' },
    });
    assert.equal(partnerOverviewRes.status, 200);
    const overviewBody = (await partnerOverviewRes.json()) as {
      ok: boolean;
      partner: { referralCode: string; referralUrl: string; wallet: { availableCents: number } };
      ledger: Array<{ entryType: string }>;
    };
    assert.equal(overviewBody.ok, true);
    assert.equal(overviewBody.partner.referralCode, originalCode);
    assert.equal(overviewBody.partner.referralUrl, `https://leveluplive.com.br/cadastro?ref=${originalCode}`);
    assert.equal(overviewBody.partner.wallet.availableCents, 0);
    assert.equal(overviewBody.ledger.length, 1);
    assert.equal(overviewBody.ledger[0].entryType, 'wallet_created');

    // 4b. Public referral preview validates active partner code without leaking private fields
    const previewRes = await fetch(
      `${baseUrl}/api/partner/referral-preview?ref=${encodeURIComponent(originalCode)}`,
    );
    assert.equal(previewRes.status, 200);
    const previewBody = (await previewRes.json()) as Record<string, unknown>;
    assert.equal(previewBody.valid, true);
    assert.equal(previewBody.partnerDisplayName, regularUser.displayName);
    assert.equal('email' in previewBody, false);
    assert.equal('userId' in previewBody, false);

    // 4c. Bind a referred user and verify Admin referrals consultation endpoint
    const referredUser = makeAccount('usr_referred_1', 'indicado@example.com', 'Indicado Novo', false);
    allAccounts.push(referredUser);
    const bindRes = await partnerRepo.bindReferralOnSignupAsync({
      referredUserId: referredUser.id,
      referredEmail: referredUser.email,
      rawReferralCode: originalCode,
      signupMethod: 'email',
      accountsById: new Map(allAccounts.map((a) => [a.id, a])),
    });
    assert.equal(bindRes.bound, true);

    // Common user cannot access admin referrals list -> 403
    const userAdminRefsAttempt = await fetch(`${baseUrl}/api/admin/partners/referrals`, {
      headers: { Authorization: 'Bearer token_user' },
    });
    assert.equal(userAdminRefsAttempt.status, 403);

    // Admin fetches all referrals and filters by partner -> 200
    const adminRefsRes = await fetch(
      `${baseUrl}/api/admin/partners/referrals?partnerUserId=${encodeURIComponent(regularUser.id)}`,
      { headers: { Authorization: 'Bearer token_admin' } },
    );
    assert.equal(adminRefsRes.status, 200);
    const adminRefsBody = (await adminRefsRes.json()) as {
      ok: boolean;
      referrals: Array<{ referredEmail: string; partnerDisplayName: string; referralCodeUsed: string }>;
    };
    assert.equal(adminRefsBody.ok, true);
    assert.equal(adminRefsBody.referrals.length, 1);
    assert.equal(adminRefsBody.referrals[0].referredEmail, 'indicado@example.com');
    assert.equal(adminRefsBody.referrals[0].referralCodeUsed, originalCode);

    // Partner sees masked email in their own overview
    const partnerWithRefRes = await fetch(`${baseUrl}/api/partner/overview`, {
      headers: { Authorization: 'Bearer token_user' },
    });
    const partnerWithRefBody = (await partnerWithRefRes.json()) as {
      referrals: Array<{ referredEmailMasked: string; referredEmail?: string }>;
    };
    assert.equal(partnerWithRefBody.referrals.length, 1);
    assert.equal(partnerWithRefBody.referrals[0].referredEmailMasked, 'in***@example.com');
    assert.equal(partnerWithRefBody.referrals[0].referredEmail, undefined);

    // 5. Admin inspects partner profile -> 200
    const adminDetailRes = await fetch(`${baseUrl}/api/admin/partners/${regularUser.id}`, {
      headers: { Authorization: 'Bearer token_admin' },
    });
    assert.equal(adminDetailRes.status, 200);
    const adminDetailBody = (await adminDetailRes.json()) as {
      ok: boolean;
      detail: { partner: { referralCode: string }; auditLogs: Array<{ action: string }> };
    };
    assert.equal(adminDetailBody.detail.partner.referralCode, originalCode);
    assert.ok(adminDetailBody.detail.auditLogs.length >= 2);

    // 6. Admin removes partner condition -> partner loses access immediately (403)
    const deactivateRes = await fetch(
      `${baseUrl}/api/admin/partners/${regularUser.id}/deactivate`,
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer token_admin',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ adminNote: 'Teste de desativação' }),
      },
    );
    assert.equal(deactivateRes.status, 200);
    const deactivateBody = (await deactivateRes.json()) as {
      ok: boolean;
      account: UserAccountPublic;
      detail: { partner: { status: string; referralCode: string } };
    };
    assert.equal(deactivateBody.account.isPartner, false);
    assert.equal(deactivateBody.account.partnerStatus, 'inactive');
    assert.equal(deactivateBody.detail.partner.referralCode, originalCode);

    const partnerAfterRevoke = await fetch(`${baseUrl}/api/partner/overview`, {
      headers: { Authorization: 'Bearer token_user' },
    });
    assert.equal(partnerAfterRevoke.status, 403);

    // Inactive partner referral preview returns valid: false
    const inactivePreviewRes = await fetch(
      `${baseUrl}/api/partner/referral-preview?ref=${encodeURIComponent(originalCode)}`,
    );
    const inactivePreviewBody = (await inactivePreviewRes.json()) as { valid: boolean };
    assert.equal(inactivePreviewBody.valid, false);

    // 7. Admin reactivates partner -> preserves code and restores 200 access
    const reactivateRes = await fetch(
      `${baseUrl}/api/admin/partners/${regularUser.id}/activate`,
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer token_admin',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      },
    );
    assert.equal(reactivateRes.status, 200);
    const reactivateBody = (await reactivateRes.json()) as {
      ok: boolean;
      wasReactivated: boolean;
      walletCreated: boolean;
      detail: { partner: { referralCode: string; status: string } };
    };
    assert.equal(reactivateBody.wasReactivated, true);
    assert.equal(reactivateBody.walletCreated, false);
    assert.equal(reactivateBody.detail.partner.referralCode, originalCode);
    assert.equal(reactivateBody.detail.partner.status, 'active');

    const partnerAfterReactivate = await fetch(`${baseUrl}/api/partner/overview`, {
      headers: { Authorization: 'Bearer token_user' },
    });
    assert.equal(partnerAfterReactivate.status, 200);

    // 8. Admin commission settings (global + individual partner) & RBAC checks
    const userSettingsAttempt = await fetch(`${baseUrl}/api/admin/partners/settings`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer token_user',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ commissionRatePercent: '15' }),
    });
    assert.equal(userSettingsAttempt.status, 403);

    const invalidGlobalRateRes = await fetch(`${baseUrl}/api/admin/partners/settings`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer token_admin',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ commissionRatePercent: '80' }), // above 50% cap
    });
    assert.equal(invalidGlobalRateRes.status, 400);

    const updateGlobalRateRes = await fetch(`${baseUrl}/api/admin/partners/settings`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer token_admin',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        commissionRatePercent: '12,5',
        applyToExistingPartners: true,
        adminNote: 'Campanha especial',
      }),
    });
    assert.equal(updateGlobalRateRes.status, 200);
    const updateGlobalBody = (await updateGlobalRateRes.json()) as {
      ok: boolean;
      settings: { defaultCommissionRateBps: number };
      updatedPartnersCount: number;
    };
    assert.equal(updateGlobalBody.settings.defaultCommissionRateBps, 1250);
    assert.equal(updateGlobalBody.updatedPartnersCount, 1);

    const updateIndividualRateRes = await fetch(
      `${baseUrl}/api/admin/partners/${regularUser.id}/commission-rate`,
      {
        method: 'PATCH',
        headers: {
          Authorization: 'Bearer token_admin',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ commissionRatePercent: '20', adminNote: 'Parceiro VIP' }),
      },
    );
    assert.equal(updateIndividualRateRes.status, 200);
    const updateIndBody = (await updateIndividualRateRes.json()) as {
      ok: boolean;
      previousRateBps: number;
      partner: { commissionRateBps: number };
      detail: { ledgerIntegrity: { valid: boolean } };
    };
    assert.equal(updateIndBody.previousRateBps, 1250);
    assert.equal(updateIndBody.partner.commissionRateBps, 2000);
    assert.equal(updateIndBody.detail.ledgerIntegrity.valid, true);

    // Simulate an approved purchase for referredUser -> partner earns 20% on R$ 100,00 = R$ 20,00 (2000 cents)
    await partnerRepo.processPaymentOrderCommissionAsync({
      buyerUserId: referredUser.id,
      orderId: 'ord_route_test_1',
      mpPaymentId: 'mp_route_test_1',
      packageId: 'plan_100',
      packageName: 'Pacote Teste 100',
      orderAmountCents: 10_000,
      orderStatus: 'approved',
      orderCreatedAt: Date.now() + 5_000,
    });

    const overviewWithCommission = await fetch(`${baseUrl}/api/partner/overview`, {
      headers: { Authorization: 'Bearer token_user' },
    });
    assert.equal(overviewWithCommission.status, 200);
    const overviewCommBody = (await overviewWithCommission.json()) as {
      partner: {
        commissionRateBps: number;
        wallet: { availableCents: number; pendingCents: number; totalEarnedCents: number };
      };
      commissions: Array<{ commissionAmountCents: number; status: string }>;
      ledgerIntegrity: { valid: boolean };
    };
    assert.equal(overviewCommBody.partner.commissionRateBps, 2000);
    assert.equal(overviewCommBody.partner.wallet.availableCents, 2_000);
    assert.equal(overviewCommBody.partner.wallet.pendingCents, 0);
    assert.equal(overviewCommBody.partner.wallet.totalEarnedCents, 2_000);
    assert.equal(overviewCommBody.commissions.length, 1);
    assert.equal(overviewCommBody.commissions[0].status, 'credited');
    assert.equal(overviewCommBody.ledgerIntegrity.valid, true);

    assert.ok(recordedEvents.length >= 4);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('TikTok OAuth signed state safely preserves referralCode and rejects tampering', () => {
  const secret = 'test-oauth-secret-key';
  const now = 1_700_000_000_000;
  const state = createSignedOAuthState(
    'https://leveluplive.com.br/auth/tiktok/callback',
    secret,
    now,
    'Parceiro_VIP',
  );
  const verified = verifySignedOAuthState(state, secret, now + 1_000);
  assert.equal(verified.ok, true);
  if (verified.ok) {
    assert.equal(verified.referralCode, 'parceiro_vip');
  }

  // Tampering referral code in state invalidates HMAC signature
  const tampered = state.replace('parceiro_vip', 'outro_codigo');
  const tamperedCheck = verifySignedOAuthState(tampered, secret, now + 1_000);
  assert.equal(tamperedCheck.ok, false);
});

test('Partner PIX & MP Payouts HTTP routes: PIX registration, withdrawal, secret masking, homologation test, dispatch & webhook', async () => {
  const app = express();
  app.use(express.json());

  const adminUser = makeAccount('usr_admin_pix', 'admin@leveluplive.com.br', 'Admin PIX', true);
  const partnerUser = makeAccount('usr_partner_pix', 'parceiro@example.com', 'Parceiro PIX', false);
  const buyerUser = makeAccount('usr_buyer_pix', 'comprador@example.com', 'Comprador PIX', false);
  const allAccounts = [adminUser, partnerUser, buyerUser];
  const accountsById = new Map(allAccounts.map((a) => [a.id, a]));

  const partnerRepo = new PartnerRepository({ scope: 'http-pix-payout-test', inMemoryOnly: true });
  const mockAccountStore = {
    getAdminAuditSnapshotAsync: async () => ({
      accounts: allAccounts,
      sessions: [],
    }),
  } as unknown as AccountStore;
  const mockPlatformDataRepo = {
    recordSystemEventAsync: async () => {},
  } as unknown as PlatformDataRepository;

  const resolveAccount = (req: express.Request): UserAccountPublic | null => {
    const auth = req.headers.authorization || '';
    if (auth === 'Bearer token_admin') return adminUser;
    if (auth === 'Bearer token_partner') return partnerUser;
    return null;
  };

  let mpMode: 'forbidden' | 'sandbox_ok' = 'forbidden';
  let payoutTxStatus: 'created' | 'accredited' = 'created';

  const mockPayoutFetch = async (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const s = String(url);
    if (s.includes('/users/me')) {
      return new Response(JSON.stringify({ id: 555000, email: 'mp-sandbox@empresa.com' }), {
        status: 200,
      });
    }
    if (s.includes('/v1/payouts/POP0000')) {
      if (mpMode === 'forbidden') {
        return new Response(JSON.stringify({ message: 'payouts forbidden' }), { status: 403 });
      }
      return new Response(JSON.stringify({ message: 'not_found' }), { status: 404 });
    }
    if (init?.method === 'POST' && s.endsWith('/v1/payouts')) {
      return new Response(
        JSON.stringify({
          id: 'POP01ROUTE100',
          status: 'created',
          transactions: [{ id: 'PTX01ROUTE100', status: 'created' }],
        }),
        { status: 202 },
      );
    }
    if (s.includes('/v1/payouts/POP01ROUTE100/transactions/PTX01ROUTE100')) {
      return new Response(
        JSON.stringify({
          id: 'PTX01ROUTE100',
          status: payoutTxStatus === 'accredited' ? 'success' : 'created',
          status_detail: payoutTxStatus === 'accredited' ? 'accredited' : 'in_progress',
        }),
        { status: 200 },
      );
    }
    return new Response(JSON.stringify({ message: 'not_found' }), { status: 404 });
  };

  registerPartnerRoutes({
    app,
    accountStore: mockAccountStore,
    partnerRepo,
    platformDataRepo: mockPlatformDataRepo,
    requireAuthenticatedAccountAsync: async (req, res) => {
      const acc = resolveAccount(req);
      if (!acc) {
        res.status(401).json({ ok: false, error: 'Não autenticado' });
        return null;
      }
      return acc;
    },
    requireAdminAccountAsync: async (req, res) => {
      const acc = resolveAccount(req);
      if (!acc) {
        res.status(401).json({ ok: false, error: 'Não autenticado' });
        return null;
      }
      if (!acc.isAdmin) {
        res.status(403).json({ ok: false, error: 'Acesso não autorizado.' });
        return null;
      }
      return acc;
    },
    isTrustedMutationOrigin: () => true,
    checkMutationRateLimit: () => true,
    resolveOrigin: () => 'https://leveluplive.com.br',
    payoutFetchImpl: mockPayoutFetch,
  });

  await partnerRepo.activatePartnerAsync({
    userId: partnerUser.id,
    displayName: partnerUser.displayName,
    email: partnerUser.email,
    adminUserId: adminUser.id,
    adminEmail: adminUser.email,
    customReferralCode: 'PIXVIP10',
  });
  await partnerRepo.bindReferralOnSignupAsync({
    referredUserId: buyerUser.id,
    referredEmail: buyerUser.email,
    rawReferralCode: 'PIXVIP10',
    signupMethod: 'email',
    accountsById,
    createdAt: 1_700_000_000_000,
  });
  // R$ 200,00 approved order -> R$ 20,00 (2000 cents) commission
  await partnerRepo.processPaymentOrderCommissionAsync({
    buyerUserId: buyerUser.id,
    orderId: 'ord_pix_route_1',
    mpPaymentId: 'mp_pix_route_1',
    packageId: 'plan_200',
    packageName: 'Pacote 200',
    orderAmountCents: 20_000,
    orderStatus: 'approved',
    orderCreatedAt: 1_700_000_010_000,
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // 1. Partner registers CPF PIX key via PUT /api/partner/pix-key
    const savePixRes = await fetch(`${baseUrl}/api/partner/pix-key`, {
      method: 'PUT',
      headers: {
        Authorization: 'Bearer token_partner',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        pixKeyType: 'cpf',
        pixKey: '529.982.247-25',
        holderName: 'Parceiro PIX Oficial',
      }),
    });
    assert.equal(savePixRes.status, 200);
    const savePixBody = (await savePixRes.json()) as {
      ok: boolean;
      pixConfig: { pixKeyMasked: string; holderDocumentMasked: string };
    };
    assert.equal(savePixBody.pixConfig.pixKeyMasked, '***.982.247-**');
    assert.equal(savePixBody.pixConfig.holderDocumentMasked, '***.982.247-**');

    // 2. Partner requests R$ 15,00 withdrawal
    const reqWithdrawRes = await fetch(`${baseUrl}/api/partner/withdrawals`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token_partner',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ amountBrl: '15,00', confirmed: true }),
    });
    assert.equal(reqWithdrawRes.status, 200);
    const reqWithdrawBody = (await reqWithdrawRes.json()) as {
      ok: boolean;
      withdrawal: { id: string; amountCents: number; status: string; pixKeyMasked: string };
      wallet: { availableCents: number; reservedCents: number };
    };
    assert.equal(reqWithdrawBody.withdrawal.amountCents, 1_500);
    assert.equal(reqWithdrawBody.withdrawal.status, 'pending');
    assert.equal(reqWithdrawBody.withdrawal.pixKeyMasked, '***.982.247-**');
    assert.equal(reqWithdrawBody.wallet.availableCents, 500);
    assert.equal(reqWithdrawBody.wallet.reservedCents, 1_500);

    const withdrawalId = reqWithdrawBody.withdrawal.id;

    // 3. Partner cannot access admin MP Payouts config -> 403
    const partnerCfgForbidden = await fetch(`${baseUrl}/api/admin/partners/payouts-config`, {
      headers: { Authorization: 'Bearer token_partner' },
    });
    assert.equal(partnerCfgForbidden.status, 403);

    // 4. Admin saves test token + generates Ed25519 keys -> response NEVER contains raw token or private key
    const saveCfgRes = await fetch(`${baseUrl}/api/admin/partners/payouts-config`, {
      method: 'PUT',
      headers: {
        Authorization: 'Bearer token_admin',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        environment: 'test',
        testAccessToken: 'TEST-998877665544-secret',
        generateNewEd25519Keys: true,
      }),
    });
    assert.equal(saveCfgRes.status, 200);
    const rawCfgText = await saveCfgRes.text();
    assert.equal(rawCfgText.includes('TEST-998877665544-secret'), false);
    assert.equal(rawCfgText.includes('PRIVATE KEY'), false);

    const saveCfgJson = JSON.parse(rawCfgText) as {
      ok: boolean;
      config: {
        hasTestAccessToken: boolean;
        testAccessTokenMasked: string;
        realTransfersEnabled: boolean;
        ed25519PublicKeyPem: string;
      };
    };
    assert.equal(saveCfgJson.config.hasTestAccessToken, true);
    assert.equal(saveCfgJson.config.realTransfersEnabled, false);
    assert.ok(saveCfgJson.config.ed25519PublicKeyPem.includes('BEGIN PUBLIC KEY'));

    // 5. Admin runs homologation connection test (first 403 payouts_forbidden, then connected_sandbox)
    const test403Res = await fetch(`${baseUrl}/api/admin/partners/payouts-config/test-connection`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token_admin',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ environment: 'test' }),
    });
    assert.equal(test403Res.status, 200);
    const test403Body = (await test403Res.json()) as {
      ok: boolean;
      result: { connectionStatus: string; payoutsAccessVerified: boolean };
    };
    assert.equal(test403Body.ok, false);
    assert.equal(test403Body.result.connectionStatus, 'payouts_forbidden');
    assert.equal(test403Body.result.payoutsAccessVerified, false);

    mpMode = 'sandbox_ok';
    const testOkRes = await fetch(`${baseUrl}/api/admin/partners/payouts-config/test-connection`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token_admin',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ environment: 'test' }),
    });
    assert.equal(testOkRes.status, 200);
    const testOkBody = (await testOkRes.json()) as {
      ok: boolean;
      result: { connectionStatus: string; payoutsAccessVerified: boolean };
    };
    assert.equal(testOkBody.ok, true);
    assert.equal(testOkBody.result.connectionStatus, 'connected_sandbox');
    assert.equal(testOkBody.result.payoutsAccessVerified, true);

    // 6. Admin dispatches withdrawal via MP Payouts -> processing
    const dispatchRes = await fetch(
      `${baseUrl}/api/admin/partners/withdrawals/${withdrawalId}/payout`,
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer token_admin',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      },
    );
    assert.equal(dispatchRes.status, 200);
    const dispatchBody = (await dispatchRes.json()) as {
      ok: boolean;
      withdrawal: { status: string; payoutId: string };
    };
    assert.equal(dispatchBody.withdrawal.status, 'processing');
    assert.equal(dispatchBody.withdrawal.payoutId, 'POP01ROUTE100');

    // 7. Mercado Pago webhook settles payout after verifying MP API GET -> paid
    payoutTxStatus = 'accredited';
    const webhookRes = await fetch(`${baseUrl}/api/partner/withdrawals/payout-webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        payout: { id: 'POP01ROUTE100' },
        transaction: { id: 'PTX01ROUTE100' },
      }),
    });
    assert.equal(webhookRes.status, 200);
    const webhookBody = (await webhookRes.json()) as {
      ok: boolean;
      handled: boolean;
      withdrawal?: unknown;
    };
    assert.equal(webhookBody.ok, true);
    assert.equal(webhookBody.handled, true);
    // Security (VULN-26): unauthenticated webhook response must NEVER expose withdrawal PII object
    assert.equal(webhookBody.withdrawal, undefined);

    // Confirm withdrawal status via authenticated partner overview
    const finalOverview = await fetch(`${baseUrl}/api/partner/overview`, {
      headers: { Authorization: 'Bearer token_partner' },
    });
    const finalJson = (await finalOverview.json()) as {
      partner: { wallet: { availableCents: number; reservedCents: number; totalWithdrawnCents: number } };
      withdrawals: Array<{ status: string }>;
      ledgerIntegrity: { valid: boolean };
    };
    assert.equal(finalJson.withdrawals[0]?.status, 'paid');
    assert.equal(finalJson.partner.wallet.availableCents, 500);
    assert.equal(finalJson.partner.wallet.reservedCents, 0);
    assert.equal(finalJson.partner.wallet.totalWithdrawnCents, 1_500);
    assert.equal(finalJson.ledgerIntegrity.valid, true);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Partner withdrawal HTTP routes enforce auth, PIX-only, R$ 1,00 minimum, pending exclusion, confirmation, idempotency, 1/day quota, and concurrent HTTP bursts', async () => {
  const app = express();
  app.use(express.json());

  const adminUser = makeAccount('adm_rules_1', 'admin@leveluplive.com.br', 'Admin', true);
  const partnerUser = makeAccount('ptr_rules_1', 'parceiro.rules@example.com', 'Parceiro Regras', false);
  const partner2User = makeAccount('ptr_rules_2', 'parceiro.rules2@example.com', 'Parceiro Regras 2', false);
  const nonPartnerUser = makeAccount('non_ptr_1', 'comum@example.com', 'Usuario Comum', false);
  const buyerUser = makeAccount('buyer_rules_1', 'buyer.rules@example.com', 'Comprador Regras', false);
  const buyer2User = makeAccount('buyer_rules_2', 'buyer.rules2@example.com', 'Comprador Regras 2', false);

  const allAccounts = [adminUser, partnerUser, partner2User, nonPartnerUser, buyerUser, buyer2User];
  const accountsById = new Map<string, UserAccountPublic>(allAccounts.map((a) => [a.id, a]));

  const partnerRepo = new PartnerRepository({
    scope: 'route-test-withdrawal-rules',
    inMemoryOnly: true,
  });

  const mockAccountStore = {
    getAdminAuditSnapshotAsync: async () => ({
      accounts: allAccounts,
      sessions: [],
    }),
  } as unknown as AccountStore;

  const mockPlatformDataRepo = {
    recordSystemEventAsync: async () => undefined,
  } as unknown as PlatformDataRepository;

  const resolveAccount = (req: express.Request): UserAccountPublic | null => {
    const auth = req.headers.authorization || '';
    if (auth === 'Bearer token_partner1') return partnerUser;
    if (auth === 'Bearer token_partner2') return partner2User;
    if (auth === 'Bearer token_nonpartner') return nonPartnerUser;
    if (auth === 'Bearer token_admin') return adminUser;
    return null;
  };

  registerPartnerRoutes({
    app,
    accountStore: mockAccountStore,
    partnerRepo,
    platformDataRepo: mockPlatformDataRepo,
    requireAuthenticatedAccountAsync: async (req, res) => {
      const acc = resolveAccount(req);
      if (!acc) {
        res.status(401).json({ ok: false, error: 'Não autenticado' });
        return null;
      }
      return acc;
    },
    requireAdminAccountAsync: async (req, res) => {
      const acc = resolveAccount(req);
      if (!acc) {
        res.status(401).json({ ok: false, error: 'Não autenticado' });
        return null;
      }
      if (!acc.isAdmin) {
        res.status(403).json({ ok: false, error: 'Acesso não autorizado.' });
        return null;
      }
      return acc;
    },
    isTrustedMutationOrigin: () => true,
    checkMutationRateLimit: () => true,
    resolveOrigin: () => 'https://leveluplive.com.br',
  });

  await partnerRepo.activatePartnerAsync({
    userId: partnerUser.id,
    displayName: partnerUser.displayName,
    email: partnerUser.email,
    adminUserId: adminUser.id,
    adminEmail: adminUser.email,
    customReferralCode: 'RULES10',
  });
  await partnerRepo.activatePartnerAsync({
    userId: partner2User.id,
    displayName: partner2User.displayName,
    email: partner2User.email,
    adminUserId: adminUser.id,
    adminEmail: adminUser.email,
    customReferralCode: 'RULES20',
  });
  await partnerRepo.bindReferralOnSignupAsync({
    referredUserId: buyerUser.id,
    referredEmail: buyerUser.email,
    rawReferralCode: 'RULES10',
    signupMethod: 'email',
    accountsById,
  });
  await partnerRepo.bindReferralOnSignupAsync({
    referredUserId: buyer2User.id,
    referredEmail: buyer2User.email,
    rawReferralCode: 'RULES20',
    signupMethod: 'email',
    accountsById,
  });

  // Partner 1: R$ 250,00 available + R$ 100,00 pending
  await partnerRepo.processPaymentOrderCommissionAsync({
    buyerUserId: buyerUser.id,
    orderId: 'ord_r1_2500',
    mpPaymentId: 'mp_r1_2500',
    packageId: 'p2500',
    packageName: 'Pacote 2500',
    orderAmountCents: 250_000,
    orderStatus: 'approved',
    orderCreatedAt: Date.now(),
  });
  await partnerRepo.processPaymentOrderCommissionAsync({
    buyerUserId: buyerUser.id,
    orderId: 'ord_r1_pend',
    mpPaymentId: 'mp_r1_pend',
    packageId: 'p1000',
    packageName: 'Pacote 1000',
    orderAmountCents: 100_000,
    orderStatus: 'pending',
    orderCreatedAt: Date.now(),
  });

  // Partner 2: R$ 37,50 available
  await partnerRepo.processPaymentOrderCommissionAsync({
    buyerUserId: buyer2User.id,
    orderId: 'ord_r2_375',
    mpPaymentId: 'mp_r2_375',
    packageId: 'p375',
    packageName: 'Pacote 375',
    orderAmountCents: 37_500,
    orderStatus: 'approved',
    orderCreatedAt: Date.now(),
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // 1. Unauthenticated -> 401; non-partner -> 403
    const unauthRes = await fetch(`${baseUrl}/api/partner/withdrawals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amountBrl: '10,00', confirmed: true }),
    });
    assert.equal(unauthRes.status, 401);

    const nonPartnerRes = await fetch(`${baseUrl}/api/partner/withdrawals`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token_nonpartner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ amountBrl: '10,00', confirmed: true }),
    });
    assert.equal(nonPartnerRes.status, 403);

    // 2. Partner 1 without PIX key -> preview & request fail with 400
    const noPixRes = await fetch(`${baseUrl}/api/partner/withdrawals/preview`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token_partner1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ amountBrl: '50,00' }),
    });
    assert.equal(noPixRes.status, 400);

    // Register PIX keys for Partner 1 & Partner 2
    await fetch(`${baseUrl}/api/partner/pix-key`, {
      method: 'PUT',
      headers: { Authorization: 'Bearer token_partner1', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pixKeyType: 'cpf',
        pixKey: '529.982.247-25',
        holderName: 'Parceiro 1 Oficial',
      }),
    });
    await fetch(`${baseUrl}/api/partner/pix-key`, {
      method: 'PUT',
      headers: { Authorization: 'Bearer token_partner2', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pixKeyType: 'cpf',
        pixKey: '529.982.247-25',
        holderName: 'Parceiro 2 Oficial',
      }),
    });

    // 3. Reject non-PIX modality (TED / DOC) -> 400
    const tedRes = await fetch(`${baseUrl}/api/partner/withdrawals`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token_partner1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ amountBrl: '10,00', transferMethod: 'ted', confirmed: true }),
    });
    assert.equal(tedRes.status, 400);

    // 4. Reject sub-minimum R$ 0,80 -> 400
    const subMinRes = await fetch(`${baseUrl}/api/partner/withdrawals`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token_partner1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ amountBrl: '0,80', confirmed: true }),
    });
    assert.equal(subMinRes.status, 400);

    // 5. Reject missing explicit partner confirmation -> 400
    const unconfirmedRes = await fetch(`${baseUrl}/api/partner/withdrawals`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token_partner1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ amountBrl: '250,00' }),
    });
    assert.equal(unconfirmedRes.status, 400);

    // 6. Reject trying to include pending R$ 100,00 (asking R$ 300,00) -> 400
    const pendingRes = await fetch(`${baseUrl}/api/partner/withdrawals/preview`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token_partner1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ amountBrl: '300,00' }),
    });
    assert.equal(pendingRes.status, 400);
    const pendingJson = (await pendingRes.json()) as { error: string };
    assert.match(pendingJson.error, /pendente/i);

    // 7. Partner 2 previews & confirms exact full R$ 37,50 + tests idempotent replay
    const previewP2Res = await fetch(`${baseUrl}/api/partner/withdrawals/preview`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token_partner2', 'Content-Type': 'application/json' },
      body: JSON.stringify({ amountBrl: '37,50' }),
    });
    assert.equal(previewP2Res.status, 200);
    const previewP2 = (await previewP2Res.json()) as {
      ok: boolean;
      preview: {
        amountCents: number;
        availableBeforeCents: number;
        availableAfterCents: number;
        idempotencyKey: string;
      };
    };
    assert.equal(previewP2.preview.amountCents, 3_750);
    assert.equal(previewP2.preview.availableBeforeCents, 3_750);
    assert.equal(previewP2.preview.availableAfterCents, 0);

    const confirmP2Res = await fetch(`${baseUrl}/api/partner/withdrawals`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token_partner2', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amountCents: previewP2.preview.amountCents,
        confirmed: true,
        idempotencyKey: previewP2.preview.idempotencyKey,
      }),
    });
    assert.equal(confirmP2Res.status, 200);
    const confirmP2Json = (await confirmP2Res.json()) as {
      idempotentReplay: boolean;
      withdrawal: { id: string; amountCents: number; confirmedByPartner: boolean };
      wallet: { availableCents: number; reservedCents: number; pendingCents: number };
      dailyQuota: { usedToday: boolean; remainingToday: number };
    };
    assert.equal(confirmP2Json.idempotentReplay, false);
    assert.equal(confirmP2Json.withdrawal.confirmedByPartner, true);
    assert.equal(confirmP2Json.wallet.availableCents, 0);
    assert.equal(confirmP2Json.wallet.reservedCents, 3_750);
    assert.equal(confirmP2Json.dailyQuota.usedToday, true);

    // Replay same idempotencyKey -> 200 idempotentReplay: true (no 409, no double reserve)
    const replayP2Res = await fetch(`${baseUrl}/api/partner/withdrawals`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token_partner2', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amountCents: 3_750,
        confirmed: true,
        idempotencyKey: previewP2.preview.idempotencyKey,
      }),
    });
    assert.equal(replayP2Res.status, 200);
    const replayP2Json = (await replayP2Res.json()) as { idempotentReplay: boolean; withdrawal: { id: string } };
    assert.equal(replayP2Json.idempotentReplay, true);
    assert.equal(replayP2Json.withdrawal.id, confirmP2Json.withdrawal.id);

    // 8. Partner 1 launches 4 concurrent full R$ 250,00 HTTP requests -> strictly 1 returns 200, others 400/409
    const burst = await Promise.all(
      Array.from({ length: 4 }, () =>
        fetch(`${baseUrl}/api/partner/withdrawals`, {
          method: 'POST',
          headers: { Authorization: 'Bearer token_partner1', 'Content-Type': 'application/json' },
          body: JSON.stringify({ amountBrl: '250,00', confirmed: true }),
        }),
      ),
    );
    const okResponses = burst.filter((r) => r.status === 200);
    const rejectedResponses = burst.filter((r) => r.status === 409 || r.status === 400);
    assert.equal(okResponses.length, 1);
    assert.equal(rejectedResponses.length, 3);

    const overview1 = await fetch(`${baseUrl}/api/partner/overview`, {
      headers: { Authorization: 'Bearer token_partner1' },
    });
    const overview1Json = (await overview1.json()) as {
      partner: { wallet: { availableCents: number; reservedCents: number; pendingCents: number } };
      dailyQuota: { usedToday: boolean; remainingToday: number };
      ledgerIntegrity: { valid: boolean };
    };
    assert.equal(overview1Json.partner.wallet.availableCents, 0);
    assert.equal(overview1Json.partner.wallet.reservedCents, 25_000);
    assert.equal(overview1Json.partner.wallet.pendingCents, 10_000);
    assert.equal(overview1Json.dailyQuota.usedToday, true);
    assert.equal(overview1Json.dailyQuota.remainingToday, 0);
    assert.equal(overview1Json.ledgerIntegrity.valid, true);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});


