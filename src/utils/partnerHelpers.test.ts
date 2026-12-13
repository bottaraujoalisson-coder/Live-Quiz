import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PARTNER_COMMISSION_BPS,
  MIN_PARTNER_WITHDRAWAL_CENTS,
  buildPartnerReferralUrl,
  calculatePartnerCommissionCents,
  computeWithdrawalConfirmationPreview,
  computeWithdrawalDailyQuota,
  extractReferralCodeFromCookieHeader,
  formatCentsBrl,
  formatCommissionRatePercent,
  generateUniquePartnerReferralCode,
  getBrazilCivilDateKey,
  isValidCnpj,
  isValidCpf,
  isValidPartnerReferralCode,
  mapPartnerPixTypeToMercadoPago,
  maskEmailForPartnerView,
  maskPartnerPixKey,
  maskSecretTokenPreview,
  maskTaxDocument,
  normalizePartnerReferralCode,
  parseBrlCurrencyInputToCents,
  parseCommissionRateInputToBps,
  sanitizeMercadoPagoDescription,
  sanitizeMercadoPagoReference,
  validatePartnerPixKey,
  validatePartnerPixRegistration,
  validateWithdrawalEligibility,
  verifyPartnerWalletLedgerIntegrity,
} from './partnerHelpers.ts';

test('calculatePartnerCommissionCents computes exact 10% and custom rates in integer cents without float drift', () => {
  assert.equal(DEFAULT_PARTNER_COMMISSION_BPS, 1000);
  // Explicit specification examples at 10%
  assert.equal(calculatePartnerCommissionCents(1_000), 100); // R$ 10,00 -> R$ 1,00
  assert.equal(calculatePartnerCommissionCents(5_000), 500); // R$ 50,00 -> R$ 5,00
  assert.equal(calculatePartnerCommissionCents(10_000), 1_000); // R$ 100,00 -> R$ 10,00
  assert.equal(calculatePartnerCommissionCents(50_000), 5_000); // R$ 500,00 -> R$ 50,00
  // Odd-cent plans
  assert.equal(calculatePartnerCommissionCents(299), 30); // R$ 2,99 -> R$ 0,30
  assert.equal(calculatePartnerCommissionCents(1614), 161); // R$ 16,14 -> R$ 1,61
  assert.equal(calculatePartnerCommissionCents(8592), 859); // R$ 85,92 -> R$ 8,59
  // Custom rates (12.5% = 1250 bps, 20% = 2000 bps)
  assert.equal(calculatePartnerCommissionCents(10_000, 1250), 1_250);
  assert.equal(calculatePartnerCommissionCents(10_000, 2000), 2_000);
  assert.equal(calculatePartnerCommissionCents(0), 0);
  assert.equal(calculatePartnerCommissionCents(-500), 0);
});

test('parseCommissionRateInputToBps and formatCommissionRatePercent enforce bounds (1%..50%) and pt-BR display', () => {
  assert.equal(formatCommissionRatePercent(1000), '10%');
  assert.equal(formatCommissionRatePercent(1250), '12,5%');
  assert.equal(formatCommissionRatePercent(1525), '15,25%');

  assert.deepEqual(parseCommissionRateInputToBps({ commissionRatePercent: '10' }), { ok: true, bps: 1000 });
  assert.deepEqual(parseCommissionRateInputToBps({ commissionRatePercent: '12,5' }), { ok: true, bps: 1250 });
  assert.deepEqual(parseCommissionRateInputToBps({ commissionRateBps: 2000 }), { ok: true, bps: 2000 });
  assert.equal(parseCommissionRateInputToBps({ commissionRatePercent: '0.5' }).ok, false);
  assert.equal(parseCommissionRateInputToBps({ commissionRatePercent: '51' }).ok, false);
  assert.equal(parseCommissionRateInputToBps({ commissionRatePercent: 'abc' }).ok, false);
});

test('verifyPartnerWalletLedgerIntegrity validates exact wallet/ledger parity', () => {
  const valid = verifyPartnerWalletLedgerIntegrity(
    { availableCents: 900, pendingCents: 500 },
    [
      { deltaCents: 0, pendingDeltaCents: 0 },
      { deltaCents: 1000, pendingDeltaCents: 0 },
      { deltaCents: 0, pendingDeltaCents: 500 },
      { deltaCents: -100, pendingDeltaCents: 0 },
    ],
  );
  assert.equal(valid.valid, true);
  assert.equal(valid.expectedAvailableCents, 900);
  assert.equal(valid.expectedPendingCents, 500);

  const tampered = verifyPartnerWalletLedgerIntegrity(
    { availableCents: 9999, pendingCents: 500 },
    [{ deltaCents: 1000, pendingDeltaCents: 500 }],
  );
  assert.equal(tampered.valid, false);
});

test('normalizePartnerReferralCode and isValidPartnerReferralCode sanitize accents and block invalid codes', () => {
  assert.equal(normalizePartnerReferralCode('João Live!'), 'joaolive');
  assert.equal(isValidPartnerReferralCode('joaolive'), true);
  assert.equal(isValidPartnerReferralCode('joao-123'), true);
  assert.equal(isValidPartnerReferralCode('ab'), false); // too short
  assert.equal(isValidPartnerReferralCode('-invalido'), false); // leading hyphen
  assert.equal(isValidPartnerReferralCode('has space'), false);
});

test('generateUniquePartnerReferralCode always produces valid unique codes without collisions', () => {
  const existing = new Set<string>();
  const code1 = generateUniquePartnerReferralCode({
    displayName: 'Maria Gamer',
    tiktokUsername: '@maria_gamer',
    email: 'maria@example.com',
    userId: 'usr_1',
    existingCodes: existing,
  });
  assert.equal(isValidPartnerReferralCode(code1), true);
  existing.add(code1);

  // Same name/handle, same userId -> collision must resolve to a different unique code
  const code2 = generateUniquePartnerReferralCode({
    displayName: 'Maria Gamer',
    tiktokUsername: '@maria_gamer',
    email: 'maria@example.com',
    userId: 'usr_1',
    existingCodes: existing,
  });
  assert.equal(isValidPartnerReferralCode(code2), true);
  assert.notEqual(code1, code2);
});

test('buildPartnerReferralUrl builds clean /cadastro?ref= public referral link', () => {
  assert.equal(
    buildPartnerReferralUrl('https://leveluplive.com.br/', 'alisson-9f2a'),
    'https://leveluplive.com.br/cadastro?ref=alisson-9f2a',
  );
});

test('extractReferralCodeFromCookieHeader safely parses valid referral cookie fallback', () => {
  assert.equal(
    extractReferralCodeFromCookieHeader('tlq_vault=abc; lvl_ref_code=Maria_99; theme=dark'),
    'maria_99',
  );
  assert.equal(extractReferralCodeFromCookieHeader('lvl_ref_code=x'), '');
  assert.equal(extractReferralCodeFromCookieHeader(undefined), '');
});

test('maskEmailForPartnerView protects referred user email privacy', () => {
  assert.equal(maskEmailForPartnerView('jogador@gmail.com'), 'jo***@gmail.com');
  assert.equal(maskEmailForPartnerView('a@x.com'), 'a***@x.com');
  assert.equal(maskEmailForPartnerView(''), '—');
});

test('validatePartnerPixKey validates CPF, CNPJ, email, phone, and random PIX keys', () => {
  assert.deepEqual(validatePartnerPixKey('cpf', '123.456.789-09'), {
    ok: true,
    normalizedKey: '12345678909',
  });
  assert.equal(validatePartnerPixKey('cpf', '111.111.111-11').ok, false);
  assert.deepEqual(validatePartnerPixKey('email', 'Parceiro@Exemplo.COM'), {
    ok: true,
    normalizedKey: 'parceiro@exemplo.com',
  });
  assert.deepEqual(validatePartnerPixKey('phone', '(18) 99743-2487'), {
    ok: true,
    normalizedKey: '+5518997432487',
  });
  assert.equal(validatePartnerPixKey('random', 'abc').ok, false);
  assert.equal(
    validatePartnerPixKey('random', '550e8400-e29b-41d4-a716-446655440000').ok,
    true,
  );
});

test('validateWithdrawalEligibility enforces R$ 1,00 minimum, no maximum, 1/day limit, active status, and own balance', () => {
  assert.equal(MIN_PARTNER_WITHDRAWAL_CENTS, 100);
  // Below R$ 1,00 -> blocked
  assert.equal(
    validateWithdrawalEligibility({
      partnerStatus: 'active',
      amountCents: 99,
      availableCents: 5000,
      hasWithdrawalToday: false,
    }).ok,
    false,
  );
  // Exact R$ 1,00 -> allowed
  assert.equal(
    validateWithdrawalEligibility({
      partnerStatus: 'active',
      amountCents: 100,
      availableCents: 100,
      hasWithdrawalToday: false,
    }).ok,
    true,
  );
  // Large amount (R$ 50.000,00) -> no maximum limit
  assert.equal(
    validateWithdrawalEligibility({
      partnerStatus: 'active',
      amountCents: 5_000_000,
      availableCents: 5_000_000,
      hasWithdrawalToday: false,
    }).ok,
    true,
  );
  // Second withdrawal on same day -> blocked
  assert.equal(
    validateWithdrawalEligibility({
      partnerStatus: 'active',
      amountCents: 500,
      availableCents: 5000,
      hasWithdrawalToday: true,
    }).ok,
    false,
  );
  // Inactive partner -> blocked
  assert.equal(
    validateWithdrawalEligibility({
      partnerStatus: 'inactive',
      amountCents: 500,
      availableCents: 5000,
      hasWithdrawalToday: false,
    }).ok,
    false,
  );
  // Insufficient balance -> blocked
  assert.equal(
    validateWithdrawalEligibility({
      partnerStatus: 'active',
      amountCents: 501,
      availableCents: 500,
      hasWithdrawalToday: false,
    }).ok,
    false,
  );
});

test('getBrazilCivilDateKey flips cleanly at midnight BRT (03:00 UTC)', () => {
  const beforeMidnightBrt = Date.UTC(2026, 11, 12, 2, 59, 0); // 2026-12-11 23:59 BRT
  const afterMidnightBrt = Date.UTC(2026, 11, 12, 3, 1, 0); // 2026-12-12 00:01 BRT
  assert.equal(getBrazilCivilDateKey(beforeMidnightBrt), '2026-12-11');
  assert.equal(getBrazilCivilDateKey(afterMidnightBrt), '2026-12-12');
  assert.match(formatCentsBrl(1250), /12,50/);
});

test('isValidCpf, isValidCnpj & validatePartnerPixRegistration enforce holder name and document rules', () => {
  assert.equal(isValidCpf('52998224725'), true);
  assert.equal(isValidCpf('52998224726'), false);
  assert.equal(isValidCnpj('11222333000181'), true);
  assert.equal(isValidCnpj('11222333000182'), false);

  // Email key requires CPF or CNPJ holder document
  const missingDoc = validatePartnerPixRegistration({
    pixKeyType: 'email',
    pixKey: 'contato@parceiro.com.br',
    holderName: 'Maria Silva',
    holderDocument: '',
  });
  assert.equal(missingDoc.ok, false);

  const validEmailPix = validatePartnerPixRegistration({
    pixKeyType: 'email',
    pixKey: 'Contato@Parceiro.com.br',
    holderName: 'Maria Silva',
    holderDocument: '529.982.247-25',
  });
  assert.equal(validEmailPix.ok, true);
  if (validEmailPix.ok) {
    assert.equal(validEmailPix.normalizedKey, 'contato@parceiro.com.br');
    assert.equal(validEmailPix.normalizedHolderDocument, '52998224725');
  }

  // CPF key auto-fills holder document when omitted and rejects mismatched document
  const cpfAutoDoc = validatePartnerPixRegistration({
    pixKeyType: 'cpf',
    pixKey: '529.982.247-25',
    holderName: 'Maria Silva',
    holderDocument: '',
  });
  assert.equal(cpfAutoDoc.ok, true);
  if (cpfAutoDoc.ok) {
    assert.equal(cpfAutoDoc.normalizedHolderDocument, '52998224725');
  }

  const cpfMismatch = validatePartnerPixRegistration({
    pixKeyType: 'cpf',
    pixKey: '529.982.247-25',
    holderName: 'Maria Silva',
    holderDocument: '123.456.789-09',
  });
  assert.equal(cpfMismatch.ok, false);
});

test('masking, Mercado Pago PIX enum mapping, reference sanitization & BRL currency parsing', () => {
  assert.equal(maskPartnerPixKey('cpf', '52998224725'), '***.982.247-**');
  assert.equal(maskPartnerPixKey('cnpj', '11222333000181'), '**.***.333/0001-**');
  assert.equal(maskPartnerPixKey('email', 'financeiro@empresa.com'), 'fi***@empresa.com');
  assert.equal(maskPartnerPixKey('phone', '+5511987654321'), '+55 (11) 9****-4321');
  assert.equal(
    maskPartnerPixKey('random', '550e8400-e29b-41d4-a716-446655440000'),
    '550e****-****-****-****-****0000',
  );
  assert.equal(maskTaxDocument('52998224725'), '***.982.247-**');
  assert.equal(maskSecretTokenPreview('APP_USR-1234567890-xyz99'), 'APP_USR-••••••••yz99');

  assert.equal(mapPartnerPixTypeToMercadoPago('random'), 'PIX_CODE');
  assert.equal(mapPartnerPixTypeToMercadoPago('phone'), 'PHONE');
  assert.equal(mapPartnerPixTypeToMercadoPago('email'), 'EMAIL');
  assert.equal(mapPartnerPixTypeToMercadoPago('cpf'), 'CPF');
  assert.equal(mapPartnerPixTypeToMercadoPago('cnpj'), 'CNPJ');

  assert.equal(sanitizeMercadoPagoReference('pwd_123!@#'), 'pwd_123');
  assert.equal(sanitizeMercadoPagoDescription('Saque PIX: R$ 50,00!'), 'Saque PIX R 50 00');

  assert.deepEqual(parseBrlCurrencyInputToCents('25,50'), { ok: true, cents: 2550 });
  assert.deepEqual(parseBrlCurrencyInputToCents('R$ 1.250,75'), { ok: true, cents: 125075 });
  assert.deepEqual(parseBrlCurrencyInputToCents('100.00'), { ok: true, cents: 10000 });
  assert.equal(parseBrlCurrencyInputToCents('0').ok, false);
});

test('validateWithdrawalEligibility enforces all withdrawal boundaries (0,80 blocked; 37,50 & 250,00 full available allowed; pending excluded; PIX key required)', () => {
  // R$ 0,80 (80 cents) -> strictly blocked
  const subMin = validateWithdrawalEligibility({
    partnerStatus: 'active',
    amountCents: 80,
    availableCents: 80,
    pendingCents: 0,
    hasWithdrawalToday: false,
    hasRegisteredPixKey: true,
  });
  assert.equal(subMin.ok, false);

  // R$ 37,50 available -> can request exact full R$ 37,50
  assert.equal(
    validateWithdrawalEligibility({
      partnerStatus: 'active',
      amountCents: 3_750,
      availableCents: 3_750,
      pendingCents: 5_000,
      hasWithdrawalToday: false,
      hasRegisteredPixKey: true,
    }).ok,
    true,
  );

  // R$ 250,00 available -> can request exact full R$ 250,00 (no cap)
  assert.equal(
    validateWithdrawalEligibility({
      partnerStatus: 'active',
      amountCents: 25_000,
      availableCents: 25_000,
      pendingCents: 0,
      hasWithdrawalToday: false,
      hasRegisteredPixKey: true,
    }).ok,
    true,
  );

  // Cannot use pending balance (available=0, pending=100,00) -> blocked with pending-balance guidance
  const pendingBlocked = validateWithdrawalEligibility({
    partnerStatus: 'active',
    amountCents: 10_000,
    availableCents: 0,
    pendingCents: 10_000,
    hasWithdrawalToday: false,
    hasRegisteredPixKey: true,
  });
  assert.equal(pendingBlocked.ok, false);
  if (!pendingBlocked.ok) {
    assert.match(pendingBlocked.error, /saldo pendente/i);
  }

  // Missing registered PIX key -> blocked
  const missingPix = validateWithdrawalEligibility({
    partnerStatus: 'active',
    amountCents: 1_000,
    availableCents: 5_000,
    hasWithdrawalToday: false,
    hasRegisteredPixKey: false,
  });
  assert.equal(missingPix.ok, false);
  if (!missingPix.ok) {
    assert.match(missingPix.error, /chave PIX/i);
  }
});

test('computeWithdrawalDailyQuota & computeWithdrawalConfirmationPreview track BRT daily quota, rejection release, and post-withdrawal balance', () => {
  const dayMs = Date.UTC(2026, 11, 12, 16, 0, 0); // 2026-12-12 13:00 BRT
  const freeQuota = computeWithdrawalDailyQuota({
    withdrawals: [
      { id: 'pwd_old', requestDayBrt: '2026-12-11', status: 'paid' },
    ],
    nowMs: dayMs,
  });
  assert.equal(freeQuota.usedToday, false);
  assert.equal(freeQuota.remainingToday, 1);
  assert.equal(freeQuota.requestDayBrt, '2026-12-12');

  // Pending / processing still occupies daily quota
  const pendingQuota = computeWithdrawalDailyQuota({
    withdrawals: [
      { id: 'pwd_today_proc', requestDayBrt: '2026-12-12', status: 'processing' },
    ],
    nowMs: dayMs,
  });
  assert.equal(pendingQuota.usedToday, true);
  assert.equal(pendingQuota.remainingToday, 0);
  assert.equal(pendingQuota.blockingWithdrawalStatus, 'processing');

  // Definitively rejected releases daily quota cleanly with audit metadata
  const releasedQuota = computeWithdrawalDailyQuota({
    withdrawals: [
      {
        id: 'pwd_today_rej',
        requestDayBrt: '2026-12-12',
        status: 'rejected',
        quotaReleasedAt: dayMs + 60_000,
        quotaReleasedReason: 'Chave PIX inválida no destino',
      },
    ],
    nowMs: dayMs + 120_000,
  });
  assert.equal(releasedQuota.usedToday, false);
  assert.equal(releasedQuota.remainingToday, 1);
  assert.equal(releasedQuota.releasedRejectedCountToday, 1);
  assert.equal(releasedQuota.lastQuotaReleasedReason, 'Chave PIX inválida no destino');

  // Confirmation preview computes exact before/after balance without negative risk
  const preview = computeWithdrawalConfirmationPreview({
    partnerStatus: 'active',
    amountCents: 3_750,
    availableCents: 3_750,
    pendingCents: 2_000,
    reservedCents: 0,
    pixKeyType: 'cpf',
    pixKeyMasked: '***.982.247-**',
    holderName: 'Parceiro Teste',
    holderDocumentMasked: '***.982.247-**',
    withdrawals: [],
    idempotencyKey: 'idem-preview-1',
    nowMs: dayMs,
  });
  assert.equal(preview.ok, true);
  if (preview.ok) {
    assert.equal(preview.preview.availableBeforeCents, 3_750);
    assert.equal(preview.preview.availableAfterCents, 0);
    assert.equal(preview.preview.reservedAfterCents, 3_750);
    assert.equal(preview.preview.pendingCents, 2_000);
    assert.equal(preview.preview.idempotencyKey, 'idem-preview-1');
  }
});


