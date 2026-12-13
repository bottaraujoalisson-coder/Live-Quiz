import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import {
  formatMercadoPagoIsoOffset,
  verifyMercadoPagoWebhookSignature,
} from '../server/mercadoPagoService.ts';
import {
  BASE_HOURLY_RATE_CENTS,
  CREDIT_PACKAGES,
  applyPaymentUpdateToWallet,
  buildExternalReference,
  buildOrdersExternalReference,
  createDefaultCreditWallet,
  formatCurrencyBrl,
  getCreditPackageById,
  getPaymentMethodLabelPtBr,
  isSafeMercadoPagoCheckoutUrl,
  isValidMercadoPagoPaymentId,
  normalizeMercadoPagoStatus,
  parseExternalReference,
  sanitizeCreditWallet,
  validatePaidAmountForPackage,
} from './paymentsHelpers.ts';

test('CREDIT_PACKAGES enforces the exact 6 paid duration plans, hourly rates, and discounts against R$ 2,99/h reference', () => {
  assert.equal(BASE_HOURLY_RATE_CENTS, 299);
  assert.equal(CREDIT_PACKAGES.length, 6);

  const expected = [
    {
      id: 'plan_1h',
      hours: 1,
      priceCents: 299,
      priceBrl: 2.99,
      hourlyRateCents: 299,
      hourlyRateBrl: 2.99,
      discountPercent: 0,
      discountLabel: '0%',
    },
    {
      id: 'plan_3h',
      hours: 3,
      priceCents: 852,
      priceBrl: 8.52,
      hourlyRateCents: 284,
      hourlyRateBrl: 2.84,
      discountPercent: 5,
      discountLabel: '5%',
    },
    {
      id: 'plan_6h',
      hours: 6,
      priceCents: 1614,
      priceBrl: 16.14,
      hourlyRateCents: 269,
      hourlyRateBrl: 2.69,
      discountPercent: 10,
      discountLabel: '10%',
    },
    {
      id: 'plan_12h',
      hours: 12,
      priceCents: 2868,
      priceBrl: 28.68,
      hourlyRateCents: 239,
      hourlyRateBrl: 2.39,
      discountPercent: 20,
      discountLabel: '20%',
    },
    {
      id: 'plan_24h',
      hours: 24,
      priceCents: 5016,
      priceBrl: 50.16,
      hourlyRateCents: 209,
      hourlyRateBrl: 2.09,
      discountPercent: 30,
      discountLabel: '30%',
    },
    {
      id: 'plan_48h',
      hours: 48,
      priceCents: 8592,
      priceBrl: 85.92,
      hourlyRateCents: 179,
      hourlyRateBrl: 1.79,
      discountPercent: 40,
      discountLabel: '40%',
    },
  ];

  for (const exp of expected) {
    const pkg = getCreditPackageById(exp.id);
    assert.ok(pkg, `Expected plan ${exp.id} to exist`);
    assert.equal(pkg.hours, exp.hours);
    assert.equal(pkg.durationSeconds, exp.hours * 3600);
    assert.equal(pkg.priceCents, exp.priceCents);
    assert.equal(pkg.priceBrl, exp.priceBrl);
    assert.equal(pkg.hourlyRateCents, exp.hourlyRateCents);
    assert.equal(pkg.hourlyRateBrl, exp.hourlyRateBrl);
    assert.equal(pkg.discountPercent, exp.discountPercent);
    assert.equal(pkg.discountLabel, exp.discountLabel);
  }

  // Legacy packages and free plans must be rejected
  assert.equal(getCreditPackageById('plan_2h'), null);
  assert.equal(getCreditPackageById('plan_4h'), null);
  assert.equal(getCreditPackageById('plan_8h'), null);
  assert.equal(getCreditPackageById('plan_16h'), null);
  assert.equal(getCreditPackageById('pack_starter'), null);
  assert.equal(getCreditPackageById('pack_streamer'), null);
  assert.equal(getCreditPackageById('pack_arena'), null);
  assert.equal(getCreditPackageById('pack_pro'), null);
  assert.equal(getCreditPackageById('free_plan'), null);
  assert.equal(getCreditPackageById('hacked_free_pack'), null);
});

test('validatePaidAmountForPackage uses exact integer cents to reject underpayment and floating-point tampering', () => {
  const plan12h = getCreditPackageById('plan_12h')!;
  assert.equal(validatePaidAmountForPackage(plan12h, 28.68), true);
  assert.equal(validatePaidAmountForPackage(plan12h, 28.67), false);
  assert.equal(validatePaidAmountForPackage(plan12h, 0), false);
  assert.equal(validatePaidAmountForPackage(plan12h, -5), false);
});

test('buildExternalReference and parseExternalReference round-trip safely for Payments and Orders APIs', () => {
  const ref = buildExternalReference('usr_123', 'plan_6h', 'ord_abc99');
  assert.equal(ref, 'lvlup:usr_123:plan_6h:ord_abc99');
  assert.deepEqual(parseExternalReference(ref), {
    userId: 'usr_123',
    packageId: 'plan_6h',
    orderId: 'ord_abc99',
  });
  const ordRef = buildOrdersExternalReference('usr_123', 'plan_6h', 'ord_abc99');
  assert.ok(ordRef.length <= 64);
  assert.deepEqual(parseExternalReference(ordRef), {
    userId: 'usr_123',
    packageId: 'plan_6h',
    orderId: 'ord_abc99',
  });

  const uuidUser = 'usr_12345678-abcd-ef01-2345-6789abcdef01';
  const ttUser = 'usr_tt_ffffffff-ffff-ffff-ffff-ffffffffffff';
  const fullOrder = 'ord_1765557375000_a1b2c3d4';
  const uuidOrdRef = buildOrdersExternalReference(uuidUser, 'plan_48h', fullOrder);
  const ttOrdRef = buildOrdersExternalReference(ttUser, 'plan_12h', fullOrder);
  assert.ok(uuidOrdRef.length <= 64, `expected <= 64 chars, got ${uuidOrdRef.length}`);
  assert.ok(ttOrdRef.length <= 64, `expected <= 64 chars, got ${ttOrdRef.length}`);
  assert.deepEqual(parseExternalReference(uuidOrdRef), {
    userId: uuidUser,
    packageId: 'plan_48h',
    orderId: fullOrder,
  });
  assert.deepEqual(parseExternalReference(ttOrdRef), {
    userId: ttUser,
    packageId: 'plan_12h',
    orderId: fullOrder,
  });
  assert.deepEqual(parseExternalReference('lvlup__usr_123__plan_6h__ord_abc99'), {
    userId: 'usr_123',
    packageId: 'plan_6h',
    orderId: 'ord_abc99',
  });
  assert.equal(parseExternalReference('invalid:ref'), null);
  assert.equal(parseExternalReference(''), null);
});

test('isSafeMercadoPagoCheckoutUrl enforces HTTPS and allowlisted Mercado Pago domains', () => {
  assert.equal(
    isSafeMercadoPagoCheckoutUrl(
      'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=12345',
    ),
    true,
  );
  assert.equal(
    isSafeMercadoPagoCheckoutUrl('https://sandbox.mercadopago.com/checkout/v1/redirect?pref_id=1'),
    true,
  );
  assert.equal(isSafeMercadoPagoCheckoutUrl('http://www.mercadopago.com.br/checkout'), false);
  assert.equal(isSafeMercadoPagoCheckoutUrl('javascript:alert(1)'), false);
  assert.equal(isSafeMercadoPagoCheckoutUrl('https://evil-mercadopago.com.br/phish'), false);
});

test('isValidMercadoPagoPaymentId accepts numeric and Mercado Pago Orders API IDs only', () => {
  assert.equal(isValidMercadoPagoPaymentId('12345678901'), true);
  assert.equal(isValidMercadoPagoPaymentId('ORDTST01M9NH8PFB5NTM77P075KGKHJB'), true);
  assert.equal(isValidMercadoPagoPaymentId('PAY01M9NH8PFQ1MB57ADRK9HX377N'), true);
  assert.equal(isValidMercadoPagoPaymentId('../admin'), false);
  assert.equal(isValidMercadoPagoPaymentId('123?foo=bar'), false);
  assert.equal(isValidMercadoPagoPaymentId(''), false);
});

test('normalizeMercadoPagoStatus maps Mercado Pago states accurately', () => {
  assert.equal(normalizeMercadoPagoStatus('approved'), 'approved');
  assert.equal(normalizeMercadoPagoStatus('accredited'), 'approved');
  assert.equal(normalizeMercadoPagoStatus('processed'), 'approved');
  assert.equal(normalizeMercadoPagoStatus('in_process'), 'pending');
  assert.equal(normalizeMercadoPagoStatus('action_required'), 'pending');
  assert.equal(normalizeMercadoPagoStatus('rejected'), 'rejected');
  assert.equal(normalizeMercadoPagoStatus('failed'), 'rejected');
  assert.equal(normalizeMercadoPagoStatus('cancelled'), 'cancelled');
  assert.equal(normalizeMercadoPagoStatus('refunded'), 'refunded');
});

test('applyPaymentUpdateToWallet credits canonical plan hours strictly once (idempotent across retries)', () => {
  const initial = createDefaultCreditWallet();
  const plan12h = getCreditPackageById('plan_12h')!;

  // 1. Pending PIX order created — balance stays 0
  const pendingRes = applyPaymentUpdateToWallet(
    initial,
    {
      id: 'ord_1',
      mpPaymentId: '99887766',
      packageId: plan12h.id,
      packageName: plan12h.name,
      hours: plan12h.hours,
      durationSeconds: plan12h.durationSeconds,
      credits: plan12h.hours,
      priceCents: plan12h.priceCents,
      amountBrl: plan12h.priceBrl,
      method: 'pix',
      status: 'pending',
      createdAt: 1_700_000_000_000,
      updatedAt: 1_700_000_000_000,
      creditedAt: null,
    },
    1_700_000_000_000,
  );
  assert.equal(pendingRes.newlyCredited, false);
  assert.equal(pendingRes.wallet.balance, 0);
  assert.equal(pendingRes.wallet.orders.length, 1);

  // 2. Payment approved via webhook — credited +12 hours and R$ 28,68 exactly
  const approvedRes = applyPaymentUpdateToWallet(
    pendingRes.wallet,
    {
      ...pendingRes.order,
      status: 'approved',
    },
    1_700_000_060_000,
  );
  assert.equal(approvedRes.newlyCredited, true);
  assert.equal(approvedRes.wallet.balance, 12);
  assert.equal(approvedRes.wallet.totalPurchasedCredits, 12);
  assert.equal(approvedRes.wallet.totalSpentBrl, 28.68);
  assert.equal(approvedRes.order.creditedAt, 1_700_000_060_000);

  // 3. Duplicate webhook / manual sync arrives for same approved order — NO double credit!
  const duplicateRes = applyPaymentUpdateToWallet(
    approvedRes.wallet,
    {
      ...approvedRes.order,
      status: 'approved',
    },
    1_700_000_120_000,
  );
  assert.equal(duplicateRes.newlyCredited, false);
  assert.equal(duplicateRes.wallet.balance, 12);
  assert.equal(duplicateRes.wallet.totalPurchasedCredits, 12);
  assert.equal(duplicateRes.wallet.totalSpentBrl, 28.68);
  assert.equal(duplicateRes.wallet.orders.length, 1);
});

test('formatCurrencyBrl formats Brazilian Reais cleanly for all plan prices', () => {
  assert.ok(formatCurrencyBrl(2.99).includes('2,99'));
  assert.ok(formatCurrencyBrl(8.52).includes('8,52'));
  assert.ok(formatCurrencyBrl(16.14).includes('16,14'));
  assert.ok(formatCurrencyBrl(28.68).includes('28,68'));
  assert.ok(formatCurrencyBrl(50.16).includes('50,16'));
  assert.ok(formatCurrencyBrl(85.92).includes('85,92'));
  assert.ok(formatCurrencyBrl(1.79).includes('1,79'));
});

test('sanitizeCreditWallet preserves credit_card orders and metadata cleanly', () => {
  const plan6h = getCreditPackageById('plan_6h')!;
  const wallet = sanitizeCreditWallet({
    balance: 6,
    totalPurchasedCredits: 6,
    totalSpentBrl: 16.14,
    orders: [
      {
        id: 'ord_card_1',
        mpPaymentId: '99887755',
        packageId: plan6h.id,
        packageName: plan6h.name,
        hours: plan6h.hours,
        durationSeconds: plan6h.durationSeconds,
        credits: plan6h.hours,
        priceCents: plan6h.priceCents,
        amountBrl: plan6h.priceBrl,
        method: 'credit_card',
        paymentMethodId: 'master',
        cardLastFour: '3311',
        installments: 1,
        statusDetail: 'accredited',
        status: 'approved',
        createdAt: 1_700_000_000_000,
        updatedAt: 1_700_000_000_000,
        creditedAt: 1_700_000_000_000,
      },
    ],
  });
  assert.equal(wallet.orders.length, 1);
  assert.equal(wallet.orders[0].method, 'credit_card');
  assert.equal(wallet.orders[0].paymentMethodId, 'master');
  assert.equal(wallet.orders[0].cardLastFour, '3311');
  assert.equal(wallet.orders[0].installments, 1);
  assert.equal(getPaymentMethodLabelPtBr(wallet.orders[0].method), 'Cartão de Crédito');
  assert.equal(getPaymentMethodLabelPtBr('pix'), 'PIX');
});

test('formatMercadoPagoIsoOffset outputs explicit -03:00 numeric timezone offset without literal Z', () => {
  const formatted = formatMercadoPagoIsoOffset(Date.UTC(2026, 11, 13, 15, 30, 45, 123));
  assert.equal(formatted, '2026-12-13T12:30:45.123-03:00');
  assert.match(formatted, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}-03:00$/);
  assert.equal(formatted.endsWith('Z'), false);
});

test('verifyMercadoPagoWebhookSignature validates HMAC-SHA256 with and without x-request-id and rejects tampering', () => {
  const prevSecret = process.env.MERCADOPAGO_WEBHOOK_SECRET;
  process.env.MERCADOPAGO_WEBHOOK_SECRET = 'whsec_test_production_audit_123';
  try {
    const ts = '1734100000';
    const dataId = 'ORD01M9NH8PFB5NTM77P075KGKHJB';
    const reqId = 'req-abc-123';
    const manifestWithReqId = `id:${dataId.toLowerCase()};request-id:${reqId};ts:${ts};`;
    const sigWithReqId = crypto
      .createHmac('sha256', process.env.MERCADOPAGO_WEBHOOK_SECRET)
      .update(manifestWithReqId)
      .digest('hex');

    assert.equal(
      verifyMercadoPagoWebhookSignature({
        xSignature: `ts=${ts},v1=${sigWithReqId}`,
        xRequestId: reqId,
        dataId,
      }),
      true,
    );

    // Without x-request-id header: omits request-id part per Mercado Pago docs
    const manifestNoReqId = `id:${dataId.toLowerCase()};ts:${ts};`;
    const sigNoReqId = crypto
      .createHmac('sha256', process.env.MERCADOPAGO_WEBHOOK_SECRET)
      .update(manifestNoReqId)
      .digest('hex');
    assert.equal(
      verifyMercadoPagoWebhookSignature({
        xSignature: `ts=${ts},v1=${sigNoReqId}`,
        xRequestId: undefined,
        dataId,
      }),
      true,
    );

    // Tampered dataId or invalid signature must be rejected
    assert.equal(
      verifyMercadoPagoWebhookSignature({
        xSignature: `ts=${ts},v1=${sigWithReqId}`,
        xRequestId: reqId,
        dataId: '99999999999',
      }),
      false,
    );
    assert.equal(
      verifyMercadoPagoWebhookSignature({
        xSignature: undefined,
        xRequestId: reqId,
        dataId,
      }),
      false,
    );
  } finally {
    if (prevSecret === undefined) delete process.env.MERCADOPAGO_WEBHOOK_SECRET;
    else process.env.MERCADOPAGO_WEBHOOK_SECRET = prevSecret;
  }
});
