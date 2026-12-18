import type express from 'express';
import type { UserAccountPublic } from '../types/account.ts';
import type { AccountStore } from './accountStore.ts';
import type { PlatformDataRepository } from './platformDataRepository.ts';
import { PartnerDomainError, type PartnerRepository } from './partnerRepository.ts';
import type { PartnerPixKeyType, MercadoPagoPayoutEnvironment } from '../types/partner.ts';
import type { FetchLike } from './mercadoPagoPayoutsService.ts';
import {
  formatCentsBrl,
  formatCommissionRatePercent,
  parseBrlCurrencyInputToCents,
  parseCommissionRateInputToBps,
} from '../utils/partnerHelpers.ts';

export interface RegisterPartnerRoutesDeps {
  app: express.Express;
  accountStore: AccountStore;
  partnerRepo: PartnerRepository;
  platformDataRepo: PlatformDataRepository;
  requireAuthenticatedAccountAsync: (
    req: express.Request,
    res: express.Response,
  ) => Promise<UserAccountPublic | null>;
  requireAdminAccountAsync: (
    req: express.Request,
    res: express.Response,
  ) => Promise<UserAccountPublic | null>;
  isTrustedMutationOrigin: (req: express.Request) => boolean;
  checkMutationRateLimit: (ip: string) => boolean;
  resolveOrigin: (req: express.Request) => string;
  payoutFetchImpl?: FetchLike;
}

export function registerPartnerRoutes(deps: RegisterPartnerRoutesDeps): void {
  const {
    app,
    accountStore,
    partnerRepo,
    platformDataRepo,
    requireAuthenticatedAccountAsync,
    requireAdminAccountAsync,
    isTrustedMutationOrigin,
    checkMutationRateLimit,
    resolveOrigin,
  } = deps;

  const buildAccountsMapAsync = async (): Promise<Map<string, UserAccountPublic>> => {
    if (typeof accountStore.getPublicAccountsMapAsync === 'function') {
      return accountStore.getPublicAccountsMapAsync();
    }
    const snapshot = await accountStore.getAdminAuditSnapshotAsync();
    const map = new Map<string, UserAccountPublic>();
    for (const acc of snapshot.accounts) {
      map.set(acc.id, acc);
    }
    return map;
  };

  const requirePartnerAccountAsync = async (
    req: express.Request,
    res: express.Response,
  ): Promise<UserAccountPublic | null> => {
    const account = await requireAuthenticatedAccountAsync(req, res);
    if (!account) return null;
    const active = await partnerRepo.isActivePartnerAsync(account.id);
    if (!active) {
      res.status(403).json({
        ok: false,
        error: 'Acesso exclusivo para parceiros ativos da plataforma.',
      });
      return null;
    }
    return account;
  };

  // =========================================================================
  // PUBLIC REFERRAL CODE VALIDATION PREVIEW (/api/partner/referral-preview)
  // =========================================================================
  app.get('/api/partner/referral-preview', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkMutationRateLimit(clientIp)) {
      res.status(429).json({ ok: false, error: 'Muitas consultas. Aguarde um instante.' });
      return;
    }

    const rawCode = typeof req.query.ref === 'string' ? req.query.ref : '';
    const accountsById = await buildAccountsMapAsync();
    const preview = await partnerRepo.getReferralPreviewByCodeAsync(rawCode, accountsById);

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      ...preview,
    });
  });

  // =========================================================================
  // PARTNER-ONLY ROUTES (/api/partner/*)
  // =========================================================================
  app.get('/api/partner/overview', async (req, res) => {
    const partnerAccount = await requirePartnerAccountAsync(req, res);
    if (!partnerAccount) return;

    const accountsById = await buildAccountsMapAsync();
    const overview = await partnerRepo.getPartnerSelfOverviewAsync(
      partnerAccount.id,
      accountsById,
      resolveOrigin(req),
    );
    if (!overview) {
      res.status(403).json({
        ok: false,
        error: 'Acesso exclusivo para parceiros ativos da plataforma.',
      });
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json(overview);
  });

  app.get('/api/partner/referrals', async (req, res) => {
    const partnerAccount = await requirePartnerAccountAsync(req, res);
    if (!partnerAccount) return;

    const accountsById = await buildAccountsMapAsync();
    const overview = await partnerRepo.getPartnerSelfOverviewAsync(
      partnerAccount.id,
      accountsById,
      resolveOrigin(req),
    );
    if (!overview) {
      res.status(403).json({ ok: false, error: 'Acesso exclusivo para parceiros ativos.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, referrals: overview.referrals });
  });

  app.get('/api/partner/commissions', async (req, res) => {
    const partnerAccount = await requirePartnerAccountAsync(req, res);
    if (!partnerAccount) return;

    const accountsById = await buildAccountsMapAsync();
    const overview = await partnerRepo.getPartnerSelfOverviewAsync(
      partnerAccount.id,
      accountsById,
      resolveOrigin(req),
    );
    if (!overview) {
      res.status(403).json({ ok: false, error: 'Acesso exclusivo para parceiros ativos.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, commissions: overview.commissions });
  });

  app.get('/api/partner/withdrawals', async (req, res) => {
    const partnerAccount = await requirePartnerAccountAsync(req, res);
    if (!partnerAccount) return;

    const accountsById = await buildAccountsMapAsync();
    const overview = await partnerRepo.getPartnerSelfOverviewAsync(
      partnerAccount.id,
      accountsById,
      resolveOrigin(req),
    );
    if (!overview) {
      res.status(403).json({ ok: false, error: 'Acesso exclusivo para parceiros ativos.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, withdrawals: overview.withdrawals });
  });

  app.get('/api/partner/ledger', async (req, res) => {
    const partnerAccount = await requirePartnerAccountAsync(req, res);
    if (!partnerAccount) return;

    const accountsById = await buildAccountsMapAsync();
    const overview = await partnerRepo.getPartnerSelfOverviewAsync(
      partnerAccount.id,
      accountsById,
      resolveOrigin(req),
    );
    if (!overview) {
      res.status(403).json({ ok: false, error: 'Acesso exclusivo para parceiros ativos.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, ledger: overview.ledger });
  });

  app.put('/api/partner/pix-key', async (req, res) => {
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da requisição não autorizada.' });
      return;
    }
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkMutationRateLimit(clientIp)) {
      res.status(429).json({ ok: false, error: 'Muitas requisições. Aguarde um instante.' });
      return;
    }

    const partnerAccount = await requirePartnerAccountAsync(req, res);
    if (!partnerAccount) return;

    const pixKeyType = String(req.body?.pixKeyType || '').trim() as PartnerPixKeyType;
    const pixKey = String(req.body?.pixKey || '');
    const holderName = String(req.body?.holderName || '');
    const holderDocument =
      typeof req.body?.holderDocument === 'string' ? req.body.holderDocument : null;

    try {
      const pixConfig = await partnerRepo.savePartnerPixKeyAsync({
        userId: partnerAccount.id,
        partnerEmail: partnerAccount.email,
        pixKeyType,
        pixKey,
        holderName,
        holderDocument,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, pixConfig });
    } catch (err) {
      if (err instanceof PartnerDomainError) {
        res.status(err.statusCode).json({ ok: false, error: err.message });
        return;
      }
      res.status(500).json({ ok: false, error: 'Não foi possível salvar a chave PIX.' });
    }
  });

  const parseWithdrawalAmountFromBody = (
    body: Record<string, unknown> | undefined,
  ): { ok: true; amountCents: number } | { ok: false; error: string } => {
    const rawModality = body?.transferMethod ?? body?.modality ?? body?.method;
    if (typeof rawModality === 'string' && rawModality.trim() && rawModality.trim().toLowerCase() !== 'pix') {
      return {
        ok: false,
        error: 'Saques de parceiros são permitidos exclusivamente via PIX.',
      };
    }
    if (
      typeof body?.amountCents === 'number' &&
      Number.isInteger(body.amountCents) &&
      body.amountCents > 0
    ) {
      return { ok: true, amountCents: body.amountCents };
    }
    if (body?.amountBrl !== undefined || body?.amount !== undefined) {
      const parsedAmount = parseBrlCurrencyInputToCents(
        (body?.amountBrl ?? body?.amount) as string | number,
      );
      if (parsedAmount.ok) {
        return { ok: true, amountCents: parsedAmount.cents };
      }
      return { ok: false, error: parsedAmount.error };
    }
    return {
      ok: false,
      error: 'Informe um valor de saque PIX válido em reais (mínimo R$ 1,00).',
    };
  };

  app.post('/api/partner/withdrawals/preview', async (req, res) => {
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da requisição não autorizada.' });
      return;
    }
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkMutationRateLimit(clientIp)) {
      res.status(429).json({ ok: false, error: 'Muitas requisições. Aguarde um instante.' });
      return;
    }

    const partnerAccount = await requirePartnerAccountAsync(req, res);
    if (!partnerAccount) return;

    const parsed = parseWithdrawalAmountFromBody(
      (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>,
    );
    if (!parsed.ok) {
      res.status(400).json({ ok: false, error: parsed.error });
      return;
    }

    try {
      const preview = await partnerRepo.previewPartnerWithdrawalAsync({
        partnerUserId: partnerAccount.id,
        amountCents: parsed.amountCents,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, preview });
    } catch (err) {
      if (err instanceof PartnerDomainError) {
        res.status(err.statusCode).json({ ok: false, error: err.message });
        return;
      }
      res.status(500).json({ ok: false, error: 'Não foi possível validar a solicitação de saque PIX.' });
    }
  });

  app.post('/api/partner/withdrawals', async (req, res) => {
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da requisição não autorizada.' });
      return;
    }
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkMutationRateLimit(clientIp)) {
      res.status(429).json({ ok: false, error: 'Muitas requisições. Aguarde um instante.' });
      return;
    }

    const partnerAccount = await requirePartnerAccountAsync(req, res);
    if (!partnerAccount) return;

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const parsed = parseWithdrawalAmountFromBody(body);
    if (!parsed.ok) {
      res.status(400).json({ ok: false, error: parsed.error });
      return;
    }

    if (body.confirmed !== true) {
      res.status(400).json({
        ok: false,
        error: 'É obrigatório confirmar os dados do saque PIX antes de concluir a solicitação.',
      });
      return;
    }

    const idempotencyKey =
      typeof body.idempotencyKey === 'string' && body.idempotencyKey.trim()
        ? body.idempotencyKey.trim()
        : req.get('x-idempotency-key') || undefined;

    try {
      const result = await partnerRepo.requestPartnerWithdrawalAsync({
        partnerUserId: partnerAccount.id,
        partnerEmail: partnerAccount.email,
        amountCents: parsed.amountCents,
        confirmed: true,
        idempotencyKey,
        suggestedWebhookUrl: `${resolveOrigin(req)}/api/partner/withdrawals/payout-webhook`,
        fetchImpl: deps.payoutFetchImpl,
      });

      if (!result.idempotentReplay) {
        await platformDataRepo.recordSystemEventAsync({
          severity: 'info',
          category: 'admin_action',
          message: 'Solicitação de saque PIX de parceiro',
          detail: `${partnerAccount.displayName} (${partnerAccount.email}) confirmou saque PIX de ${formatCentsBrl(result.withdrawal.amountCents)} (${result.withdrawal.pixKeyMasked || result.withdrawal.pixKey}).`,
          userId: partnerAccount.id,
          userEmail: partnerAccount.email,
        });
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        withdrawal: result.withdrawal,
        wallet: result.wallet,
        ledgerEntry: result.ledgerEntry,
        idempotentReplay: Boolean(result.idempotentReplay),
        refundedOnProviderRejection: Boolean(result.refundedOnProviderRejection),
        dailyQuota: result.dailyQuota,
      });
    } catch (err) {
      if (err instanceof PartnerDomainError) {
        res.status(err.statusCode).json({ ok: false, error: err.message });
        return;
      }
      res.status(500).json({ ok: false, error: 'Falha ao solicitar saque PIX.' });
    }
  });

  app.post('/api/partner/withdrawals/payout-webhook', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkMutationRateLimit(clientIp)) {
      res.status(429).json({ ok: false, error: 'Rate limit exceeded.' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const payoutObj =
      body.payout && typeof body.payout === 'object'
        ? (body.payout as Record<string, unknown>)
        : null;
    const dataObj =
      body.data && typeof body.data === 'object'
        ? (body.data as Record<string, unknown>)
        : null;
    const txObj =
      body.transaction && typeof body.transaction === 'object'
        ? (body.transaction as Record<string, unknown>)
        : null;
    const firstPayoutTx =
      payoutObj && Array.isArray(payoutObj.transactions) && payoutObj.transactions[0] && typeof payoutObj.transactions[0] === 'object'
        ? (payoutObj.transactions[0] as Record<string, unknown>)
        : null;

    const payoutId =
      (payoutObj && typeof payoutObj.id === 'string' && payoutObj.id) ||
      (typeof body.payout_id === 'string' && body.payout_id) ||
      (dataObj && typeof dataObj.id === 'string' && dataObj.id) ||
      (typeof body.id === 'string' && body.id) ||
      null;

    const transactionId =
      (txObj && typeof txObj.id === 'string' && txObj.id) ||
      (firstPayoutTx && typeof firstPayoutTx.id === 'string' && firstPayoutTx.id) ||
      (typeof body.transaction_id === 'string' && body.transaction_id) ||
      null;

    const externalReference =
      (payoutObj && typeof payoutObj.external_reference === 'string' && payoutObj.external_reference) ||
      (firstPayoutTx && typeof firstPayoutTx.external_reference === 'string' && firstPayoutTx.external_reference) ||
      (typeof body.external_reference === 'string' && body.external_reference) ||
      null;

    const queryDataId =
      typeof req.query['data.id'] === 'string'
        ? req.query['data.id']
        : typeof req.query.id === 'string'
          ? req.query.id
          : '';

    try {
      const result = await partnerRepo.handleMercadoPagoPayoutWebhookAsync({
        payoutId,
        transactionId,
        externalReference,
        xSignature: req.get('x-signature') || '',
        xRequestId: req.get('x-request-id') || '',
        dataId: queryDataId,
        fetchImpl: deps.payoutFetchImpl,
      });

      res.setHeader('Cache-Control', 'no-store');
      if (
        !result.handled &&
        (result.reason === 'mp_api_lookup_failed' || result.reason === 'mp_api_batch_lookup_failed')
      ) {
        res.status(503).json({ ok: false, retryable: true });
        return;
      }
      // Never return internal withdrawal PII, PIX details, or existence oracle reasons on public webhook
      res.status(200).json({ ok: true, handled: result.handled });
    } catch (err) {
      if (err instanceof PartnerDomainError) {
        res.status(err.statusCode).json({ ok: false, error: err.message });
        return;
      }
      res.status(500).json({ ok: false, error: 'Webhook processing error.' });
    }
  });

  // =========================================================================
  // ADMIN PARTNER MANAGEMENT ROUTES (/api/admin/partners/*)
  // =========================================================================
  app.get('/api/admin/partners', async (req, res) => {
    const admin = await requireAdminAccountAsync(req, res);
    if (!admin) return;

    const accountsById = await buildAccountsMapAsync();
    const [partners, auditLogs, programSettings] = await Promise.all([
      partnerRepo.listAdminPartnersAsync(accountsById, resolveOrigin(req)),
      partnerRepo.listAdminAuditLogsAsync(accountsById, 120),
      partnerRepo.getProgramSettingsAsync(),
    ]);
    const storage = partnerRepo.getStorageStatus();

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      partners,
      auditLogs,
      programSettings,
      dedicatedTablesReady: storage.dedicatedTablesReady,
    });
  });

  app.get('/api/admin/partners/settings', async (req, res) => {
    const admin = await requireAdminAccountAsync(req, res);
    if (!admin) return;

    const settings = await partnerRepo.getProgramSettingsAsync();
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, settings });
  });

  app.patch('/api/admin/partners/settings', async (req, res) => {
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da requisição não autorizada.' });
      return;
    }
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkMutationRateLimit(clientIp)) {
      res.status(429).json({ ok: false, error: 'Muitas requisições. Aguarde um instante.' });
      return;
    }

    const admin = await requireAdminAccountAsync(req, res);
    if (!admin) return;

    const parsedRate = parseCommissionRateInputToBps({
      commissionRateBps: req.body?.commissionRateBps,
      commissionRatePercent: req.body?.commissionRatePercent,
    });
    if (!parsedRate.ok) {
      res.status(400).json({ ok: false, error: parsedRate.error });
      return;
    }

    const applyToExistingPartners = Boolean(req.body?.applyToExistingPartners);
    const adminNote = typeof req.body?.adminNote === 'string' ? req.body.adminNote : null;

    try {
      const result = await partnerRepo.updateGlobalCommissionRateAsync({
        commissionRateBps: parsedRate.bps,
        applyToExistingPartners,
        adminUserId: admin.id,
        adminEmail: admin.email,
        adminNote,
      });

      await platformDataRepo.recordSystemEventAsync({
        severity: 'info',
        category: 'admin_action',
        message: 'Percentual padrão de comissão atualizado',
        detail: `Percentual padrão alterado para ${formatCommissionRatePercent(result.settings.defaultCommissionRateBps)}${applyToExistingPartners ? ` (aplicado a ${result.updatedPartnersCount} parceiro(s))` : ''} por ${admin.email}.`,
        userEmail: admin.email,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        settings: result.settings,
        updatedPartnersCount: result.updatedPartnersCount,
      });
    } catch (err) {
      if (err instanceof PartnerDomainError) {
        res.status(err.statusCode).json({ ok: false, error: err.message });
        return;
      }
      res.status(500).json({ ok: false, error: 'Falha ao atualizar percentual padrão de comissão.' });
    }
  });

  app.get('/api/admin/partners/audit-logs', async (req, res) => {
    const admin = await requireAdminAccountAsync(req, res);
    if (!admin) return;

    const accountsById = await buildAccountsMapAsync();
    const rawLimit = Number(req.query.limit);
    const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(rawLimit, 300)) : 120;
    const auditLogs = await partnerRepo.listAdminAuditLogsAsync(accountsById, limit);

    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, auditLogs });
  });

  app.get('/api/admin/partners/referrals', async (req, res) => {
    const admin = await requireAdminAccountAsync(req, res);
    if (!admin) return;

    const partnerUserId =
      typeof req.query.partnerUserId === 'string' ? req.query.partnerUserId.trim() : null;
    const accountsById = await buildAccountsMapAsync();
    const referrals = await partnerRepo.listAllAdminReferralsAsync(
      accountsById,
      partnerUserId || null,
    );

    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, referrals });
  });

  app.get('/api/admin/partners/withdrawals', async (req, res) => {
    const admin = await requireAdminAccountAsync(req, res);
    if (!admin) return;

    const accountsById = await buildAccountsMapAsync();
    const withdrawals = await partnerRepo.listAdminWithdrawalsAsync(accountsById);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, withdrawals });
  });

  app.get('/api/admin/partners/payouts-config', async (req, res) => {
    const admin = await requireAdminAccountAsync(req, res);
    if (!admin) return;

    const suggestedWebhookUrl = `${resolveOrigin(req)}/api/partner/withdrawals/payout-webhook`;
    const config = await partnerRepo.getPayoutProviderConfigPublicAsync(suggestedWebhookUrl);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, config });
  });

  app.put('/api/admin/partners/payouts-config', async (req, res) => {
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da requisição não autorizada.' });
      return;
    }
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkMutationRateLimit(clientIp)) {
      res.status(429).json({ ok: false, error: 'Muitas requisições. Aguarde um instante.' });
      return;
    }

    const admin = await requireAdminAccountAsync(req, res);
    if (!admin) return;

    const suggestedWebhookUrl = `${resolveOrigin(req)}/api/partner/withdrawals/payout-webhook`;
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;

    try {
      const config = await partnerRepo.updatePayoutProviderConfigAsync({
        adminUserId: admin.id,
        adminEmail: admin.email,
        environment:
          body.environment === 'production' || body.environment === 'test'
            ? (body.environment as MercadoPagoPayoutEnvironment)
            : undefined,
        realTransfersEnabled:
          typeof body.realTransfersEnabled === 'boolean' ? body.realTransfersEnabled : undefined,
        testAccessToken:
          typeof body.testAccessToken === 'string' ? body.testAccessToken : undefined,
        prodAccessToken:
          typeof body.prodAccessToken === 'string' ? body.prodAccessToken : undefined,
        clearTestAccessToken: Boolean(body.clearTestAccessToken),
        clearProdAccessToken: Boolean(body.clearProdAccessToken),
        ed25519PrivateKeyPem:
          typeof body.ed25519PrivateKeyPem === 'string' ? body.ed25519PrivateKeyPem : undefined,
        generateNewEd25519Keys: Boolean(body.generateNewEd25519Keys),
        webhookSecret:
          typeof body.webhookSecret === 'string' ? body.webhookSecret : undefined,
        clearWebhookSecret: Boolean(body.clearWebhookSecret),
        webhookUrl: typeof body.webhookUrl === 'string' ? body.webhookUrl : undefined,
        suggestedWebhookUrl,
      });

      await platformDataRepo.recordSystemEventAsync({
        severity: config.realTransfersEnabled ? 'warning' : 'info',
        category: 'admin_action',
        message: 'Configuração Mercado Pago Payouts atualizada',
        detail: `Ambiente: ${config.environment === 'production' ? 'Produção' : 'Homologação'} · Transferências reais: ${config.realTransfersEnabled ? 'ATIVAS' : 'desativadas'} (por ${admin.email}).`,
        userId: admin.id,
        userEmail: admin.email,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, config });
    } catch (err) {
      if (err instanceof PartnerDomainError) {
        res.status(err.statusCode).json({ ok: false, error: err.message });
        return;
      }
      res.status(500).json({ ok: false, error: 'Falha ao atualizar configurações do Mercado Pago Payouts.' });
    }
  });

  app.post('/api/admin/partners/payouts-config/test-connection', async (req, res) => {
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da requisição não autorizada.' });
      return;
    }
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkMutationRateLimit(clientIp)) {
      res.status(429).json({ ok: false, error: 'Muitas requisições. Aguarde um instante.' });
      return;
    }

    const admin = await requireAdminAccountAsync(req, res);
    if (!admin) return;

    const suggestedWebhookUrl = `${resolveOrigin(req)}/api/partner/withdrawals/payout-webhook`;
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;

    try {
      const outcome = await partnerRepo.testPayoutProviderConnectionAsync({
        adminUserId: admin.id,
        adminEmail: admin.email,
        environment:
          body.environment === 'production' || body.environment === 'test'
            ? (body.environment as MercadoPagoPayoutEnvironment)
            : undefined,
        runSandboxPayoutTest: Boolean(body.runSandboxPayoutTest),
        suggestedWebhookUrl,
        fetchImpl: deps.payoutFetchImpl,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: outcome.result.ok,
        result: outcome.result,
        config: outcome.config,
      });
    } catch (err) {
      if (err instanceof PartnerDomainError) {
        res.status(err.statusCode).json({ ok: false, error: err.message });
        return;
      }
      res.status(500).json({ ok: false, error: 'Falha ao testar conexão Mercado Pago Payouts.' });
    }
  });

  app.post('/api/admin/partners/withdrawals/:withdrawalId/payout', async (req, res) => {
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da requisição não autorizada.' });
      return;
    }
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkMutationRateLimit(clientIp)) {
      res.status(429).json({ ok: false, error: 'Muitas requisições. Aguarde um instante.' });
      return;
    }

    const admin = await requireAdminAccountAsync(req, res);
    if (!admin) return;

    const withdrawalId = String(req.params.withdrawalId || '').trim();
    if (!withdrawalId) {
      res.status(400).json({ ok: false, error: 'ID do saque inválido.' });
      return;
    }

    const suggestedWebhookUrl = `${resolveOrigin(req)}/api/partner/withdrawals/payout-webhook`;
    try {
      const withdrawal = await partnerRepo.dispatchWithdrawalPayoutAsync({
        withdrawalId,
        adminUserId: admin.id,
        adminEmail: admin.email,
        suggestedWebhookUrl,
        fetchImpl: deps.payoutFetchImpl,
      });

      await platformDataRepo.recordSystemEventAsync({
        severity: 'info',
        category: 'admin_action',
        message: 'Payout PIX enviado ao Mercado Pago',
        detail: `Saque ${withdrawal.id} (${formatCentsBrl(withdrawal.amountCents)}) enviado via MP Payouts (${withdrawal.mpEnvironment === 'production' ? 'Produção' : 'Homologação'}) · ID ${withdrawal.payoutId || '-'} por ${admin.email}.`,
        userId: withdrawal.partnerUserId,
        userEmail: admin.email,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, withdrawal });
    } catch (err) {
      if (err instanceof PartnerDomainError) {
        res.status(err.statusCode).json({ ok: false, error: err.message });
        return;
      }
      res.status(500).json({ ok: false, error: 'Falha ao enviar pagamento PIX via Mercado Pago Payouts.' });
    }
  });

  app.post('/api/admin/partners/withdrawals/:withdrawalId/sync', async (req, res) => {
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da requisição não autorizada.' });
      return;
    }
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkMutationRateLimit(clientIp)) {
      res.status(429).json({ ok: false, error: 'Muitas requisições. Aguarde um instante.' });
      return;
    }

    const admin = await requireAdminAccountAsync(req, res);
    if (!admin) return;

    const withdrawalId = String(req.params.withdrawalId || '').trim();
    if (!withdrawalId) {
      res.status(400).json({ ok: false, error: 'ID do saque inválido.' });
      return;
    }

    try {
      const withdrawal = await partnerRepo.syncWithdrawalPayoutStatusAsync({
        withdrawalId,
        actorId: admin.id,
        actorEmail: admin.email,
        fetchImpl: deps.payoutFetchImpl,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, withdrawal });
    } catch (err) {
      if (err instanceof PartnerDomainError) {
        res.status(err.statusCode).json({ ok: false, error: err.message });
        return;
      }
      res.status(500).json({ ok: false, error: 'Falha ao consultar status do Payout no Mercado Pago.' });
    }
  });

  app.post('/api/admin/partners/withdrawals/:withdrawalId/reject', async (req, res) => {
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da requisição não autorizada.' });
      return;
    }
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkMutationRateLimit(clientIp)) {
      res.status(429).json({ ok: false, error: 'Muitas requisições. Aguarde um instante.' });
      return;
    }

    const admin = await requireAdminAccountAsync(req, res);
    if (!admin) return;

    const withdrawalId = String(req.params.withdrawalId || '').trim();
    if (!withdrawalId) {
      res.status(400).json({ ok: false, error: 'ID do saque inválido.' });
      return;
    }

    const adminNote = typeof req.body?.adminNote === 'string' ? req.body.adminNote : null;
    try {
      const withdrawal = await partnerRepo.rejectWithdrawalAsync({
        withdrawalId,
        adminUserId: admin.id,
        adminEmail: admin.email,
        adminNote,
      });

      await platformDataRepo.recordSystemEventAsync({
        severity: 'warning',
        category: 'admin_action',
        message: 'Saque PIX de parceiro recusado/estornado',
        detail: `Saque ${withdrawal.id} (${formatCentsBrl(withdrawal.amountCents)}) estornado ao saldo disponível por ${admin.email}.`,
        userId: withdrawal.partnerUserId,
        userEmail: admin.email,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, withdrawal });
    } catch (err) {
      if (err instanceof PartnerDomainError) {
        res.status(err.statusCode).json({ ok: false, error: err.message });
        return;
      }
      res.status(500).json({ ok: false, error: 'Falha ao recusar saque PIX.' });
    }
  });

  app.patch('/api/admin/partners/:userId/commission-rate', async (req, res) => {
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da requisição não autorizada.' });
      return;
    }
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkMutationRateLimit(clientIp)) {
      res.status(429).json({ ok: false, error: 'Muitas requisições. Aguarde um instante.' });
      return;
    }

    const admin = await requireAdminAccountAsync(req, res);
    if (!admin) return;

    const userId = String(req.params.userId || '').trim();
    if (!userId) {
      res.status(400).json({ ok: false, error: 'ID do usuário inválido.' });
      return;
    }

    const parsedRate = parseCommissionRateInputToBps({
      commissionRateBps: req.body?.commissionRateBps,
      commissionRatePercent: req.body?.commissionRatePercent,
    });
    if (!parsedRate.ok) {
      res.status(400).json({ ok: false, error: parsedRate.error });
      return;
    }

    const adminNote = typeof req.body?.adminNote === 'string' ? req.body.adminNote : null;
    const accountsById = await buildAccountsMapAsync();
    const targetAccount = accountsById.get(userId);

    try {
      const result = await partnerRepo.updatePartnerCommissionRateAsync({
        userId,
        commissionRateBps: parsedRate.bps,
        adminUserId: admin.id,
        adminEmail: admin.email,
        adminNote,
      });

      const detail = await partnerRepo.getAdminPartnerDetailAsync(
        userId,
        accountsById,
        resolveOrigin(req),
      );

      await platformDataRepo.recordSystemEventAsync({
        severity: 'info',
        category: 'admin_action',
        message: 'Percentual de comissão do parceiro alterado',
        detail: `${targetAccount?.displayName || userId} (${targetAccount?.email || '-'}): comissão alterada de ${formatCommissionRatePercent(result.previousRateBps)} para ${formatCommissionRatePercent(result.partner.commissionRateBps)} por ${admin.email}.`,
        userId,
        userEmail: admin.email,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        previousRateBps: result.previousRateBps,
        partner: result.partner,
        detail,
      });
    } catch (err) {
      if (err instanceof PartnerDomainError) {
        res.status(err.statusCode).json({ ok: false, error: err.message });
        return;
      }
      res.status(500).json({ ok: false, error: 'Falha ao atualizar percentual de comissão do parceiro.' });
    }
  });

  app.get('/api/admin/partners/:userId', async (req, res) => {
    const admin = await requireAdminAccountAsync(req, res);
    if (!admin) return;

    const userId = String(req.params.userId || '').trim();
    if (!userId) {
      res.status(400).json({ ok: false, error: 'ID do usuário inválido.' });
      return;
    }

    const accountsById = await buildAccountsMapAsync();
    const detail = await partnerRepo.getAdminPartnerDetailAsync(
      userId,
      accountsById,
      resolveOrigin(req),
    );
    if (!detail) {
      res.status(404).json({ ok: false, error: 'Este usuário não possui perfil de parceiro.' });
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, detail });
  });

  app.post('/api/admin/partners/:userId/activate', async (req, res) => {
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da requisição não autorizada.' });
      return;
    }
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkMutationRateLimit(clientIp)) {
      res.status(429).json({ ok: false, error: 'Muitas requisições. Aguarde um instante.' });
      return;
    }

    const admin = await requireAdminAccountAsync(req, res);
    if (!admin) return;

    const userId = String(req.params.userId || '').trim();
    if (!userId) {
      res.status(400).json({ ok: false, error: 'ID do usuário inválido.' });
      return;
    }

    const accountsById = await buildAccountsMapAsync();
    const targetAccount = accountsById.get(userId);
    if (!targetAccount) {
      res.status(404).json({ ok: false, error: 'Usuário não encontrado na plataforma.' });
      return;
    }

    const customReferralCode =
      typeof req.body?.referralCode === 'string' ? req.body.referralCode : null;
    const adminNote = typeof req.body?.adminNote === 'string' ? req.body.adminNote : null;

    try {
      const result = await partnerRepo.activatePartnerAsync({
        userId: targetAccount.id,
        displayName: targetAccount.displayName,
        email: targetAccount.email,
        tiktokUsername:
          targetAccount.settings?.tiktokUsername || targetAccount.tiktokBinding?.username || null,
        adminUserId: admin.id,
        adminEmail: admin.email,
        customReferralCode,
        adminNote,
      });

      const detail = await partnerRepo.getAdminPartnerDetailAsync(
        targetAccount.id,
        accountsById,
        resolveOrigin(req),
      );

      await platformDataRepo.recordSystemEventAsync({
        severity: 'info',
        category: 'admin_action',
        message: result.wasReactivated ? 'Parceiro reativado' : 'Novo parceiro ativado',
        detail: `${targetAccount.displayName} (${targetAccount.email}) ativado como parceiro com código ${result.partner.referralCode} por ${admin.email}.`,
        userId: targetAccount.id,
        userEmail: admin.email,
      });

      const flags = partnerRepo.getPartnerAccountFlags(targetAccount.id);
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        wasReactivated: result.wasReactivated,
        walletCreated: result.walletCreated,
        detail,
        account: {
          ...targetAccount,
          ...flags,
        },
      });
    } catch (err) {
      if (err instanceof PartnerDomainError) {
        res.status(err.statusCode).json({ ok: false, error: err.message });
        return;
      }
      res.status(500).json({ ok: false, error: 'Falha ao ativar parceiro. Tente novamente.' });
    }
  });

  app.post('/api/admin/partners/:userId/deactivate', async (req, res) => {
    if (!isTrustedMutationOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Origem da requisição não autorizada.' });
      return;
    }
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkMutationRateLimit(clientIp)) {
      res.status(429).json({ ok: false, error: 'Muitas requisições. Aguarde um instante.' });
      return;
    }

    const admin = await requireAdminAccountAsync(req, res);
    if (!admin) return;

    const userId = String(req.params.userId || '').trim();
    if (!userId) {
      res.status(400).json({ ok: false, error: 'ID do usuário inválido.' });
      return;
    }

    const accountsById = await buildAccountsMapAsync();
    const targetAccount = accountsById.get(userId);
    const adminNote = typeof req.body?.adminNote === 'string' ? req.body.adminNote : null;

    try {
      const result = await partnerRepo.deactivatePartnerAsync({
        userId,
        adminUserId: admin.id,
        adminEmail: admin.email,
        adminNote,
      });

      const detail = await partnerRepo.getAdminPartnerDetailAsync(
        userId,
        accountsById,
        resolveOrigin(req),
      );

      await platformDataRepo.recordSystemEventAsync({
        severity: 'warning',
        category: 'admin_action',
        message: 'Condição de parceiro removida',
        detail: `${targetAccount?.displayName || userId} (${targetAccount?.email || '-'}) teve a condição de parceiro desativada (código ${result.partner.referralCode} e carteira preservados) por ${admin.email}.`,
        userId,
        userEmail: admin.email,
      });

      const flags = partnerRepo.getPartnerAccountFlags(userId);
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        detail,
        account: targetAccount
          ? {
              ...targetAccount,
              ...flags,
            }
          : null,
      });
    } catch (err) {
      if (err instanceof PartnerDomainError) {
        res.status(err.statusCode).json({ ok: false, error: err.message });
        return;
      }
      res.status(500).json({ ok: false, error: 'Falha ao remover condição de parceiro.' });
    }
  });
}
