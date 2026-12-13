import assert from 'node:assert/strict';
import test from 'node:test';
import {
  detectCardBrandFromBin,
  formatCardNumberDisplay,
  formatCpfDisplay,
  formatExpiryDisplay,
  parseExpiryMonthYear,
  passesLuhnCheck,
  validateCardFormInputs,
} from './mercadoPagoCardHelpers.ts';

test('formatCardNumberDisplay, formatExpiryDisplay, and formatCpfDisplay format inputs cleanly', () => {
  assert.equal(formatCardNumberDisplay('5480832801033311'), '5480 8328 0103 3311');
  assert.equal(formatExpiryDisplay('1130'), '11/30');
  assert.equal(formatCpfDisplay('12345678909'), '123.456.789-09');
});

test('detectCardBrandFromBin identifies Mastercard test card and other major Brazilian brands', () => {
  assert.deepEqual(detectCardBrandFromBin('5480 8328 0103 3311'), {
    id: 'master',
    label: 'Mastercard',
  });
  assert.deepEqual(detectCardBrandFromBin('4111 1111 1111 1111'), {
    id: 'visa',
    label: 'Visa',
  });
  assert.deepEqual(detectCardBrandFromBin('6363 6800 0000 0000'), {
    id: 'elo',
    label: 'Elo',
  });
  assert.deepEqual(detectCardBrandFromBin('3714 4963 5398 431'), {
    id: 'amex',
    label: 'American Express',
  });
});

test('passesLuhnCheck and parseExpiryMonthYear validate Mercado Pago test card data', () => {
  assert.equal(passesLuhnCheck('5480 8328 0103 3311'), true);
  assert.equal(passesLuhnCheck('5480 8328 0103 3312'), false);
  assert.equal(passesLuhnCheck('1234'), false);

  const refDate = new Date('2026-12-12T12:00:00Z');
  assert.deepEqual(parseExpiryMonthYear('11/30', refDate), {
    valid: true,
    month: '11',
    year: '2030',
  });
  assert.equal(parseExpiryMonthYear('13/30', refDate).valid, false);
  assert.equal(parseExpiryMonthYear('01/25', refDate).valid, false);
});

test('validateCardFormInputs accepts Mercado Pago APRO test card and rejects invalid/empty inputs', () => {
  const refDate = new Date('2026-12-12T12:00:00Z');
  const valid = validateCardFormInputs(
    {
      cardNumber: '5480 8328 0103 3311',
      cardholderName: 'APRO',
      expiry: '11/30',
      securityCode: '123',
      payerCpf: '123.456.789-09',
    },
    refDate,
  );
  assert.equal(valid.valid, true);
  assert.equal(valid.error, null);
  assert.equal(valid.cleanCardNumber, '5480832801033311');
  assert.equal(valid.cleanCardholderName, 'APRO');
  assert.equal(valid.expirationMonth, '11');
  assert.equal(valid.expirationYear, '2030');
  assert.equal(valid.cleanSecurityCode, '123');
  assert.equal(valid.cleanCpf, '12345678909');

  const empty = validateCardFormInputs(
    {
      cardNumber: '',
      cardholderName: '',
      expiry: '',
      securityCode: '',
      payerCpf: '',
    },
    refDate,
  );
  assert.equal(empty.valid, false);
  assert.ok(empty.error);
});
