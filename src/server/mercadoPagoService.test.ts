import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { getCreditPackageById } from '../utils/paymentsHelpers.ts';
import {
  MERCADOPAGO_STATEMENT_DESCRIPTOR,
  MercadoPagoWebhookDeduplicator,
  buildMercadoPagoCardOrdersPayload,
  buildMercadoPagoCardPayload,
  buildMercadoPagoItem,
  buildMercadoPagoPaymentHeaders,
  buildMercadoPagoPixOrdersPayload,
  buildMercadoPagoPixPayload,
  extractMercadoPagoErrorMessage,
  formatMercadoPagoRegistrationDate,
  sanitizeMercadoPagoDeviceId,
  sanitizeMercadoPagoPhone,
  verifyMercadoPagoWebhookSignature,
} from './mercadoPagoService.ts';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

test('buildMercadoPagoPaymentHeaders generates UUID X-Idempotency-Key and forwards sanitized X-meli-session-id', () => {
  const headers = buildMercadoPagoPaymentHeaders({
    accessToken: 'TEST-token-123',
    deviceId: 'mp_device_session_abc123456',
  });

  assert.equal(headers.Authorization, 'Bearer TEST-token-123');
  assert.equal(headers['Content-Type'], 'application/json');
  assert.match(headers['X-Idempotency-Key'], UUID_REGEX);
  assert.equal(headers['X-meli-session-id'], 'mp_device_session_abc123456');

  // Preserves valid caller-supplied UUID idempotency key
  const customUuid = '550e8400-e29b-41d4-a716-446655440000';
  const withCustomKey = buildMercadoPagoPaymentHeaders({
    accessToken: 'TEST-token-123',
    idempotencyKey: customUuid,
  });
  assert.equal(withCustomKey['X-Idempotency-Key'], customUuid);
  assert.equal(withCustomKey['X-meli-session-id'], undefined);

  // Strips header-injection or invalid deviceId values
  assert.equal(sanitizeMercadoPagoDeviceId('abc\r\nX-Injected: 1'), undefined);
  assert.equal(sanitizeMercadoPagoDeviceId('x'), undefined);
  const injectedHeaders = buildMercadoPagoPaymentHeaders({
    accessToken: 'TEST-token-123',
    deviceId: 'bad\r\nheader',
  });
  assert.equal(injectedHeaders['X-meli-session-id'], undefined);
});

test('buildMercadoPagoItem fills every Mercado Pago quality field for catalog plans', () => {
  const pkg = getCreditPackageById('plan_6h');
  assert.ok(pkg);
  const item = buildMercadoPagoItem(pkg);

  assert.equal(item.id, 'plan_6h');
  assert.ok(item.title.includes('Level Up Live'));
  assert.ok(item.description.length > 10);
  assert.equal(item.category_id, 'entertainment');
  assert.equal(item.quantity, 1);
  assert.equal(item.unit_price, 5.35);
});

test('sanitizeMercadoPagoPhone handles formatted BR numbers, +55 prefix, and structured objects', () => {
  assert.deepEqual(sanitizeMercadoPagoPhone('(11) 99876-5432'), {
    area_code: '11',
    number: '998765432',
  });
  assert.deepEqual(sanitizeMercadoPagoPhone('+55 21 98765-4321'), {
    area_code: '21',
    number: '987654321',
  });
  assert.deepEqual(sanitizeMercadoPagoPhone({ area_code: '41', number: '3322-1100' }), {
    area_code: '41',
    number: '33221100',
  });
  assert.equal(sanitizeMercadoPagoPhone('123'), undefined);
});

const ISO_OFFSET_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}-03:00$/;

test('formatMercadoPagoRegistrationDate formats numeric epoch ms and ISO strings as ISO 8601 -03:00', () => {
  const fromEpoch = formatMercadoPagoRegistrationDate(Date.UTC(2025, 4, 10, 15, 30, 0));
  assert.equal(fromEpoch, '2025-05-10T12:30:00.000-03:00');

  const fromIso = formatMercadoPagoRegistrationDate('2024-01-15T14:30:00.000Z');
  assert.equal(fromIso, '2024-01-15T11:30:00.000-03:00');

  assert.equal(formatMercadoPagoRegistrationDate(0), undefined);
  assert.equal(formatMercadoPagoRegistrationDate(NaN), undefined);
  assert.equal(formatMercadoPagoRegistrationDate('not-a-date'), undefined);
  assert.equal(formatMercadoPagoRegistrationDate(null), undefined);

  assert.equal(MERCADOPAGO_STATEMENT_DESCRIPTOR, 'LEVELUPLIVE');
  assert.ok(MERCADOPAGO_STATEMENT_DESCRIPTOR.length <= 13);
  assert.match(MERCADOPAGO_STATEMENT_DESCRIPTOR, /^[A-Z0-9]+$/);
});

test('buildMercadoPagoPixPayload includes full payer, additional_info.items, statement_descriptor, external_reference, and HTTPS notification_url', () => {
  const pkg = getCreditPackageById('plan_3h');
  assert.ok(pkg);
  const accountCreatedAt = Date.UTC(2025, 2, 1, 18, 0, 0);

  const payload = buildMercadoPagoPixPayload({
    userId: 'usr_abc123',
    userEmail: 'fallback@example.com',
    userDisplayName: 'Maria Fallback',
    userCreatedAt: accountCreatedAt,
    pkg,
    orderId: 'ord_999',
    expiresDate: '2026-12-13T12:00:00.000-03:00',
    notificationUrl: 'https://leveluplive.com.br/api/payments/webhook',
    payer: {
      firstName: 'Ana',
      lastName: 'Oliveira',
      email: 'ana@leveluplive.com.br',
      phone: { area_code: '11', number: '988887777' },
      cpf: '123.456.789-09',
    },
  });

  assert.equal(payload.payment_method_id, 'pix');
  assert.equal(payload.transaction_amount, 2.82);
  assert.equal(payload.statement_descriptor, 'LEVELUPLIVE');
  assert.equal(payload.external_reference, 'lvlup:usr_abc123:plan_3h:ord_999');
  assert.equal(payload.notification_url, 'https://leveluplive.com.br/api/payments/webhook');

  const payer = payload.payer as Record<string, unknown>;
  assert.equal(payer.first_name, 'Ana');
  assert.equal(payer.last_name, 'Oliveira');
  assert.equal(payer.email, 'ana@leveluplive.com.br');
  assert.deepEqual(payer.phone, { area_code: '11', number: '988887777' });
  assert.deepEqual(payer.identification, { type: 'CPF', number: '12345678909' });
  assert.equal(payer.registration_date, undefined);

  const additional = payload.additional_info as { items: Array<Record<string, unknown>>; payer: Record<string, unknown> };
  assert.equal(additional.items.length, 1);
  assert.equal(additional.items[0].id, 'plan_3h');
  assert.equal(additional.items[0].category_id, 'entertainment');
  assert.equal(additional.items[0].quantity, 1);
  assert.equal(additional.items[0].unit_price, 2.82);
  assert.deepEqual(additional.payer.phone, { area_code: '11', number: '988887777' });
  assert.equal(additional.payer.registration_date, '2025-03-01T15:00:00.000-03:00');
  assert.match(String(additional.payer.registration_date), ISO_OFFSET_REGEX);

  // Orders API fallback payload sticks strictly to officially supported /v1/orders properties
  const ordersPayload = buildMercadoPagoPixOrdersPayload({
    userId: 'usr_abc123',
    userEmail: 'fallback@example.com',
    userDisplayName: 'Maria Fallback',
    userCreatedAt: accountCreatedAt,
    pkg,
    orderId: 'ord_999',
    payer: {
      firstName: 'Ana',
      lastName: 'Oliveira',
      email: 'ana@leveluplive.com.br',
      phone: { area_code: '11', number: '988887777' },
      cpf: '12345678909',
    },
  });
  assert.equal(ordersPayload.total_amount, '2.82');
  assert.ok(Array.isArray(ordersPayload.items) && ordersPayload.items.length === 1);
  assert.equal(ordersPayload.statement_descriptor, undefined);
  assert.equal(ordersPayload.additional_info, undefined);
  const ordersPayer = ordersPayload.payer as Record<string, unknown>;
  assert.equal(ordersPayer.registration_date, undefined);
  const ordersTx = ordersPayload.transactions as {
    payments: Array<{ payment_method: Record<string, unknown> }>;
  };
  assert.equal(ordersTx.payments[0].payment_method.statement_descriptor, undefined);
});

test('buildMercadoPagoCardPayload retains statement_descriptor + registration_date while /v1/orders keeps strictly supported schema', () => {
  const pkg = getCreditPackageById('plan_12h');
  assert.ok(pkg);
  const accountCreatedAt = Date.UTC(2025, 0, 20, 12, 15, 30);

  const payload = buildMercadoPagoCardPayload({
    userId: 'usr_card1',
    userEmail: 'user@example.com',
    userDisplayName: 'Carlos Souza',
    userCreatedAt: accountCreatedAt,
    pkg,
    orderId: 'ord_card1',
    cardToken: 'tok_abcdef1234567890',
    paymentMethodId: 'master',
    issuerId: '24',
    installments: 2,
    payerCpf: '12345678909',
    notificationUrl: 'https://leveluplive.com.br/api/payments/webhook',
    payer: {
      firstName: 'Carlos',
      lastName: 'Souza',
      email: 'carlos@leveluplive.com.br',
      phone: '(11) 97777-6666',
      cpf: '12345678909',
    },
    cleanToken: 'tok_abcdef1234567890',
    cleanCpf: '12345678909',
    safeInstallments: 2,
    cleanMethodId: 'master',
  });

  assert.equal(payload.token, 'tok_abcdef1234567890');
  assert.equal(payload.installments, 2);
  assert.equal(payload.payment_method_id, 'master');
  assert.equal(payload.issuer_id, '24');
  assert.equal(payload.statement_descriptor, 'LEVELUPLIVE');
  assert.equal(payload.notification_url, 'https://leveluplive.com.br/api/payments/webhook');
  const additional = payload.additional_info as {
    items: Array<Record<string, unknown>>;
    payer: Record<string, unknown>;
  };
  assert.equal(additional.items[0].id, 'plan_12h');
  assert.equal(additional.items[0].unit_price, 10.1);
  assert.equal(additional.payer.registration_date, '2025-01-20T09:15:30.000-03:00');
  assert.match(String(additional.payer.registration_date), ISO_OFFSET_REGEX);

  const ordersPayload = buildMercadoPagoCardOrdersPayload(
    {
      userId: 'usr_card1',
      userEmail: 'user@example.com',
      userDisplayName: 'Carlos Souza',
      userCreatedAt: accountCreatedAt,
      pkg,
      orderId: 'ord_card1',
      cardToken: 'tok_abcdef1234567890',
      installments: 2,
      payerCpf: '12345678909',
    },
    {
      cleanToken: 'tok_abcdef1234567890',
      cleanCpf: '12345678909',
      safeInstallments: 2,
      cleanMethodId: 'master',
    },
  );
  assert.equal(ordersPayload.total_amount, '10.10');
  assert.ok(Array.isArray(ordersPayload.items) && ordersPayload.items.length === 1);
  assert.equal(ordersPayload.statement_descriptor, undefined);
  assert.equal(ordersPayload.additional_info, undefined);
  const ordersPayer = ordersPayload.payer as Record<string, unknown>;
  assert.equal(ordersPayer.registration_date, undefined);
  const ordersTx = ordersPayload.transactions as {
    payments: Array<{ payment_method: Record<string, unknown> }>;
  };
  assert.equal(ordersTx.payments[0].payment_method.statement_descriptor, undefined);
  assert.equal(ordersTx.payments[0].payment_method.id, 'master');
  assert.equal(ordersTx.payments[0].payment_method.type, 'credit_card');
});

test('extractMercadoPagoErrorMessage exposes exact rejected property details from errors/details and cause', () => {
  const ordersErr = extractMercadoPagoErrorMessage(
    {
      errors: [
        {
          code: 'unsupported_properties',
          message: 'Properties not supported',
          details: ['additional_info.payer', 'transactions.payments[0].payment_method.statement_descriptor'],
        },
      ],
    },
    'Erro padrão',
  );
  assert.equal(
    ordersErr,
    'Properties not supported [additional_info.payer, transactions.payments[0].payment_method.statement_descriptor]',
  );

  const paymentsErr = extractMercadoPagoErrorMessage(
    {
      message: 'Invalid parameters',
      cause: [{ code: 4002, description: 'payer.identification.number invalid' }],
    },
    'Erro padrão',
  );
  assert.equal(paymentsErr, 'Invalid parameters [payer.identification.number invalid]');
  assert.equal(extractMercadoPagoErrorMessage(null, 'Fallback msg'), 'Fallback msg');
});

test('verifyMercadoPagoWebhookSignature validates HMAC-SHA256 signatures strictly when secret is set', () => {
  const prevSecret = process.env.MERCADOPAGO_WEBHOOK_SECRET;
  process.env.MERCADOPAGO_WEBHOOK_SECRET = 'test_webhook_secret_hmac_key';
  try {
    const dataId = '123456789';
    const xRequestId = 'req-uuid-1';
    const ts = String(Math.floor(Date.now() / 1000));
    const manifest = `id:${dataId};request-id:${xRequestId};ts:${ts};`;
    const validV1 = crypto
      .createHmac('sha256', process.env.MERCADOPAGO_WEBHOOK_SECRET)
      .update(manifest)
      .digest('hex');

    assert.equal(
      verifyMercadoPagoWebhookSignature({
        xSignature: `ts=${ts},v1=${validV1}`,
        xRequestId,
        dataId,
      }),
      true,
    );
    assert.equal(
      verifyMercadoPagoWebhookSignature({
        xSignature: `ts=${ts},v1=${'0'.repeat(64)}`,
        xRequestId,
        dataId,
      }),
      false,
    );
    assert.equal(
      verifyMercadoPagoWebhookSignature({
        xSignature: undefined,
        xRequestId,
        dataId,
      }),
      false,
    );
  } finally {
    if (prevSecret === undefined) {
      delete process.env.MERCADOPAGO_WEBHOOK_SECRET;
    } else {
      process.env.MERCADOPAGO_WEBHOOK_SECRET = prevSecret;
    }
  }
});

test('MercadoPagoWebhookDeduplicator deduplicates replayed/concurrent events and unlocks transient failures', () => {
  const dedup = new MercadoPagoWebhookDeduplicator({ ttlMs: 5000, maxEntries: 10 });
  const t0 = 1_000_000;

  assert.equal(dedup.begin('req:1:999', t0), 'process');
  // Concurrent duplicate while in-flight
  assert.equal(dedup.begin('req:1:999', t0 + 10), 'duplicate');
  // Completed delivery remains deduplicated within TTL
  dedup.complete('req:1:999', t0 + 20);
  assert.equal(dedup.begin('req:1:999', t0 + 1000), 'duplicate');
  // After TTL expires, key can be processed again
  assert.equal(dedup.begin('req:1:999', t0 + 6000), 'process');

  // Transient error releases key immediately so Mercado Pago retry succeeds
  dedup.releaseRetryable('req:1:999');
  assert.equal(dedup.begin('req:1:999', t0 + 6010), 'process');
});
