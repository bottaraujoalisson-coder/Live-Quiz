import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BASE_HOURLY_RATE_CENTS,
  CREDIT_PACKAGES,
  applyPaymentUpdateToWallet,
  buildExternalReference,
  createDefaultCreditWallet,
  formatCurrencyBrl,
  getCreditPackageById,
  isSafeMercadoPagoCheckoutUrl,
  isValidMercadoPagoPaymentId,
  normalizeMercadoPagoStatus,
  parseExternalReference,
  validatePaidAmountForPackage,
} from './paymentsHelpers.ts';

test('CREDIT_PACKAGES enforces the exact 5 paid duration plans, hourly rates, and discounts against R$ 3,00/h reference', () => {
  assert.equal(BASE_HOURLY_RATE_CENTS, 300);
  assert.equal(CREDIT_PACKAGES.length, 5);

  const expected = [
    {
      id: 'plan_1h',
      hours: 1,
      priceCents: 300,
      priceBrl: 3.0,
      hourlyRateCents: 300,
      hourlyRateBrl: 3.0,
      discountPercent: 0,
      discountLabel: 'Sem desconto',
    },
    {
      id: 'plan_2h',
      hours: 2,
      priceCents: 500,
      priceBrl: 5.0,
      hourlyRateCents: 250,
      hourlyRateBrl: 2.5,
      discountPercent: 16.7,
      discountLabel: '16,7%',
    },
    {
      id: 'plan_4h',
      hours: 4,
      priceCents: 900,
      priceBrl: 9.0,
      hourlyRateCents: 225,
      hourlyRateBrl: 2.25,
      discountPercent: 25,
      discountLabel: '25%',
    },
    {
      id: 'plan_8h',
      hours: 8,
      priceCents: 1680,
      priceBrl: 16.8,
      hourlyRateCents: 210,
      hourlyRateBrl: 2.1,
      discountPercent: 30,
      discountLabel: '30%',
    },
    {
      id: 'plan_16h',
      hours: 16,
      priceCents: 3000,
      priceBrl: 30.0,
      hourlyRateCents: 188,
      hourlyRateBrl: 1.88,
      discountPercent: 37.5,
      discountLabel: '37,5%',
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
  assert.equal(getCreditPackageById('pack_starter'), null);
  assert.equal(getCreditPackageById('pack_streamer'), null);
  assert.equal(getCreditPackageById('pack_arena'), null);
  assert.equal(getCreditPackageById('pack_pro'), null);
  assert.equal(getCreditPackageById('free_plan'), null);
  assert.equal(getCreditPackageById('hacked_free_pack'), null);
});

test('validatePaidAmountForPackage uses exact integer cents to reject underpayment and floating-point tampering', () => {
  const plan8h = getCreditPackageById('plan_8h')!;
  assert.equal(validatePaidAmountForPackage(plan8h, 16.8), true);
  assert.equal(validatePaidAmountForPackage(plan8h, 16.79), false);
  assert.equal(validatePaidAmountForPackage(plan8h, 0), false);
  assert.equal(validatePaidAmountForPackage(plan8h, -5), false);
});

test('buildExternalReference and parseExternalReference round-trip safely', () => {
  const ref = buildExternalReference('usr_123', 'plan_4h', 'ord_abc99');
  assert.equal(ref, 'lvlup:usr_123:plan_4h:ord_abc99');
  assert.deepEqual(parseExternalReference(ref), {
    userId: 'usr_123',
    packageId: 'plan_4h',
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

test('isValidMercadoPagoPaymentId accepts only numeric IDs', () => {
  assert.equal(isValidMercadoPagoPaymentId('12345678901'), true);
  assert.equal(isValidMercadoPagoPaymentId('../admin'), false);
  assert.equal(isValidMercadoPagoPaymentId('123?foo=bar'), false);
  assert.equal(isValidMercadoPagoPaymentId(''), false);
});

test('normalizeMercadoPagoStatus maps Mercado Pago states accurately', () => {
  assert.equal(normalizeMercadoPagoStatus('approved'), 'approved');
  assert.equal(normalizeMercadoPagoStatus('accredited'), 'approved');
  assert.equal(normalizeMercadoPagoStatus('in_process'), 'pending');
  assert.equal(normalizeMercadoPagoStatus('rejected'), 'rejected');
  assert.equal(normalizeMercadoPagoStatus('cancelled'), 'cancelled');
  assert.equal(normalizeMercadoPagoStatus('refunded'), 'refunded');
});

test('applyPaymentUpdateToWallet credits canonical plan hours strictly once (idempotent across retries)', () => {
  const initial = createDefaultCreditWallet();
  const plan8h = getCreditPackageById('plan_8h')!;

  // 1. Pending PIX order created — balance stays 0
  const pendingRes = applyPaymentUpdateToWallet(
    initial,
    {
      id: 'ord_1',
      mpPaymentId: '99887766',
      packageId: plan8h.id,
      packageName: plan8h.name,
      hours: plan8h.hours,
      durationSeconds: plan8h.durationSeconds,
      credits: plan8h.hours,
      priceCents: plan8h.priceCents,
      amountBrl: plan8h.priceBrl,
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

  // 2. Payment approved via webhook — credited +8 hours and R$ 16,80 exactly
  const approvedRes = applyPaymentUpdateToWallet(
    pendingRes.wallet,
    {
      ...pendingRes.order,
      status: 'approved',
    },
    1_700_000_060_000,
  );
  assert.equal(approvedRes.newlyCredited, true);
  assert.equal(approvedRes.wallet.balance, 8);
  assert.equal(approvedRes.wallet.totalPurchasedCredits, 8);
  assert.equal(approvedRes.wallet.totalSpentBrl, 16.8);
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
  assert.equal(duplicateRes.wallet.balance, 8);
  assert.equal(duplicateRes.wallet.totalPurchasedCredits, 8);
  assert.equal(duplicateRes.wallet.totalSpentBrl, 16.8);
  assert.equal(duplicateRes.wallet.orders.length, 1);
});

test('formatCurrencyBrl formats Brazilian Reais cleanly for all plan prices', () => {
  assert.ok(formatCurrencyBrl(3.0).includes('3,00'));
  assert.ok(formatCurrencyBrl(16.8).includes('16,80'));
  assert.ok(formatCurrencyBrl(1.88).includes('1,88'));
});
