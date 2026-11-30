import assert from 'node:assert/strict';
import test from 'node:test';
import {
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
} from './paymentsHelpers.ts';

test('getCreditPackageById resolves server-side packages and rejects unknown IDs', () => {
  assert.ok(CREDIT_PACKAGES.length >= 4);
  const starter = getCreditPackageById('pack_starter');
  assert.ok(starter);
  assert.equal(starter.credits, 100);
  assert.equal(starter.priceBrl, 14.9);
  assert.equal(getCreditPackageById('hacked_free_pack'), null);
});

test('buildExternalReference and parseExternalReference round-trip safely', () => {
  const ref = buildExternalReference('usr_123', 'pack_streamer', 'ord_abc99');
  assert.equal(ref, 'lvlup:usr_123:pack_streamer:ord_abc99');
  assert.deepEqual(parseExternalReference(ref), {
    userId: 'usr_123',
    packageId: 'pack_streamer',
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

test('applyPaymentUpdateToWallet credits balance strictly once (idempotent across retries)', () => {
  const initial = createDefaultCreditWallet();

  // 1. Pending PIX order created — balance stays 0
  const pendingRes = applyPaymentUpdateToWallet(
    initial,
    {
      id: 'ord_1',
      mpPaymentId: '99887766',
      packageId: 'pack_streamer',
      packageName: 'Pacote Streamer',
      credits: 350,
      amountBrl: 39.9,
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

  // 2. Payment approved via webhook — balance credited +350
  const approvedRes = applyPaymentUpdateToWallet(
    pendingRes.wallet,
    {
      ...pendingRes.order,
      status: 'approved',
    },
    1_700_000_060_000,
  );
  assert.equal(approvedRes.newlyCredited, true);
  assert.equal(approvedRes.wallet.balance, 350);
  assert.equal(approvedRes.wallet.totalPurchasedCredits, 350);
  assert.equal(approvedRes.wallet.totalSpentBrl, 39.9);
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
  assert.equal(duplicateRes.wallet.balance, 350);
  assert.equal(duplicateRes.wallet.totalPurchasedCredits, 350);
  assert.equal(duplicateRes.wallet.orders.length, 1);
});

test('formatCurrencyBrl formats Brazilian Reais cleanly', () => {
  const formatted = formatCurrencyBrl(39.9);
  assert.ok(formatted.includes('39,90'));
});
