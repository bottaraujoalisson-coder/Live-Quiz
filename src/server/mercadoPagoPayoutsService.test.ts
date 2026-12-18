import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import {
  buildMercadoPagoPixPayoutRequestBody,
  createMercadoPagoPixPayout,
  decryptServerSecret,
  deriveEd25519PublicKeyFromPrivatePem,
  encryptServerSecret,
  generateEd25519KeyPairPem,
  mapMercadoPagoTransactionToWithdrawalState,
  signMercadoPagoPayoutPayload,
  testMercadoPagoPayoutsConnection,
  verifyMercadoPagoPayoutWebhookSignature,
  type FetchLike,
} from './mercadoPagoPayoutsService.ts';

test('encryptServerSecret & decryptServerSecret roundtrip AES-256-GCM and reject tampering', () => {
  const secret = 'APP_USR-1234567890-abcdef-secret';
  const encrypted = encryptServerSecret(secret, 'seed-test-key-v1');
  assert.ok(encrypted && (encrypted.startsWith('enc_v2:') || encrypted.startsWith('enc_v1:')));
  assert.notEqual(encrypted, secret);

  const decrypted = decryptServerSecret(encrypted, 'seed-test-key-v1');
  assert.equal(decrypted, secret);

  // Tampered auth tag / ciphertext must fail safely (return null)
  const tampered = encrypted.slice(0, -4) + 'AAAA';
  assert.equal(decryptServerSecret(tampered, 'seed-test-key-v1'), null);
});

test('Ed25519 keygen and signMercadoPagoPayoutPayload produce valid verifiable Base64 signatures', () => {
  const { privateKeyPem, publicKeyPem } = generateEd25519KeyPairPem();
  assert.equal(deriveEd25519PublicKeyFromPrivatePem(privateKeyPem), publicKeyPem);

  const rawBody = JSON.stringify({
    external_reference: 'pwd_test_1',
    total_amount: 25,
    transactions: [{ type: 'pix', pix: { type: 'CPF', chave: '52998224725' } }],
  });

  const sigB64 = signMercadoPagoPayoutPayload(rawBody, privateKeyPem);
  const verified = crypto.verify(
    null,
    Buffer.from(rawBody, 'utf8'),
    publicKeyPem,
    Buffer.from(sigB64, 'base64'),
  );
  assert.equal(verified, true);
});

test('buildMercadoPagoPixPayoutRequestBody builds official MP Payouts PIX schema (chave + PIX_CODE + non-localhost notification_url)', () => {
  const localhostBody = buildMercadoPagoPixPayoutRequestBody({
    withdrawalId: 'pwd_12345',
    amountCents: 2550,
    pixKeyType: 'random',
    pixKey: '550e8400-e29b-41d4-a716-446655440000',
    description: 'Saque parceiro João: R$ 25,50!',
    notificationUrl: 'http://localhost:3000/api/partner/withdrawals/payout-webhook',
  });

  assert.equal(localhostBody.external_reference, 'pwd_12345');
  assert.equal(localhostBody.description, 'Saque parceiro Joao R 25 50');
  assert.equal(localhostBody.transactions.length, 1);
  assert.equal(localhostBody.transactions[0].type, 'pix');
  assert.deepEqual(localhostBody.transactions[0].pix, {
    type: 'PIX_CODE',
    chave: '550e8400-e29b-41d4-a716-446655440000',
  });
  assert.deepEqual(localhostBody.transactions[0].amount, {
    currency: 'BRL',
    value: 25.5,
  });
  assert.equal(localhostBody.transactions[0].description, 'Comissao parceiro Level Up Live PIX');
  assert.equal(localhostBody.config, undefined);

  const prodBody = buildMercadoPagoPixPayoutRequestBody({
    withdrawalId: 'pwd_prod_1',
    amountCents: 10000,
    pixKeyType: 'email',
    pixKey: 'parceiro@dominio.com',
    description: 'Comissao parceiro 100',
    notificationUrl: 'https://leveluplive.com.br/api/partner/withdrawals/payout-webhook',
  });
  assert.deepEqual(prodBody.config, {
    notification_url: 'https://leveluplive.com.br/api/partner/withdrawals/payout-webhook',
  });
  assert.deepEqual(prodBody.transactions[0].pix, {
    type: 'EMAIL',
    chave: 'parceiro@dominio.com',
  });
});

test('createMercadoPagoPixPayout enforces Ed25519 in production and sends required headers', async () => {
  // Missing Ed25519 key in production -> rejected before network call
  const missingSigRes = await createMercadoPagoPixPayout({
    withdrawalId: 'pwd_1',
    idempotencyKey: '550e8400-e29b-41d4-a716-446655440000',
    amountCents: 5000,
    pixKeyType: 'cpf',
    pixKey: '52998224725',
    description: 'Comissao parceiro',
    environment: 'production',
    accessToken: 'APP_USR-prod-token',
    ed25519PrivateKeyPem: null,
  });
  assert.equal(missingSigRes.ok, false);
  if (!missingSigRes.ok) {
    assert.equal(missingSigRes.statusCode, 412);
  }

  // Test production call with valid Ed25519 key
  const { privateKeyPem, publicKeyPem } = generateEd25519KeyPairPem();
  let capturedUrl = '';
  let capturedHeaders: Record<string, string> = {};
  let capturedRawBody = '';

  const mockFetch: FetchLike = async (url, init) => {
    capturedUrl = String(url);
    capturedHeaders = Object.fromEntries(new Headers(init?.headers).entries());
    capturedRawBody = String(init?.body || '');
    return new Response(
      JSON.stringify({
        id: 'POP01K000TEST123',
        status: 'created',
        external_reference: 'pwd_1',
        transactions: [{ id: 'PTX01K000TX999', status: 'created' }],
      }),
      { status: 202, headers: { 'Content-Type': 'application/json' } },
    );
  };

  const okRes = await createMercadoPagoPixPayout({
    withdrawalId: 'pwd_1',
    idempotencyKey: '550e8400-e29b-41d4-a716-446655440000',
    amountCents: 5000,
    pixKeyType: 'cpf',
    pixKey: '52998224725',
    description: 'Comissao parceiro',
    notificationUrl: 'https://leveluplive.com.br/api/partner/withdrawals/payout-webhook',
    environment: 'production',
    accessToken: 'APP_USR-prod-token',
    ed25519PrivateKeyPem: privateKeyPem,
    fetchImpl: mockFetch,
  });

  assert.equal(okRes.ok, true);
  if (okRes.ok) {
    assert.equal(okRes.payoutId, 'POP01K000TEST123');
    assert.equal(okRes.transactionId, 'PTX01K000TX999');
    assert.equal(okRes.status, 'created');
  }
  assert.equal(capturedUrl, 'https://api.mercadopago.com/v1/payouts');
  assert.equal(capturedHeaders['x-test-token'], 'false');
  assert.equal(capturedHeaders['x-enforce-signature'], 'true');
  assert.equal(capturedHeaders['x-idempotency-key'], '550e8400-e29b-41d4-a716-446655440000');
  assert.ok(capturedHeaders['x-signature']);

  const verifiedSig = crypto.verify(
    null,
    Buffer.from(capturedRawBody, 'utf8'),
    publicKeyPem,
    Buffer.from(capturedHeaders['x-signature'], 'base64'),
  );
  assert.equal(verifiedSig, true);
});

test('testMercadoPagoPayoutsConnection detects 401, 403 payouts_forbidden, and working homologation access', async () => {
  // 1. 401 invalid credentials
  const invalidFetch: FetchLike = async () =>
    new Response(JSON.stringify({ message: 'invalid_token' }), { status: 401 });
  const r401 = await testMercadoPagoPayoutsConnection({
    environment: 'test',
    accessToken: 'TEST-bad-token',
    fetchImpl: invalidFetch,
  });
  assert.equal(r401.ok, false);
  assert.equal(r401.connectionStatus, 'invalid_credentials');

  // 2. 403 payouts_forbidden (/users/me passes, /v1/payouts probe returns 403)
  const forbiddenFetch: FetchLike = async (url) => {
    const s = String(url);
    if (s.includes('/users/me')) {
      return new Response(JSON.stringify({ id: 999111, email: 'conta@exemplo.com' }), {
        status: 200,
      });
    }
    return new Response(JSON.stringify({ error: 'forbidden' }), { status: 403 });
  };
  const r403 = await testMercadoPagoPayoutsConnection({
    environment: 'test',
    accessToken: 'TEST-no-payouts',
    fetchImpl: forbiddenFetch,
  });
  assert.equal(r403.ok, false);
  assert.equal(r403.connectionStatus, 'payouts_forbidden');
  assert.equal(r403.payoutsAccessVerified, false);

  // 3. Connected sandbox + optional sandbox payout dispatch
  const okSandboxFetch: FetchLike = async (url, init) => {
    const s = String(url);
    if (s.includes('/users/me')) {
      return new Response(JSON.stringify({ id: 777, email: 'sandbox@exemplo.com' }), {
        status: 200,
      });
    }
    if (init?.method === 'POST' && s.endsWith('/v1/payouts')) {
      return new Response(
        JSON.stringify({
          id: 'POP01SANDBOX001',
          status: 'created',
          transactions: [{ id: 'PTX01SANDBOXTX', status: 'created' }],
        }),
        { status: 202 },
      );
    }
    if (s.includes('/v1/payouts/POP01SANDBOX001')) {
      return new Response(
        JSON.stringify({
          id: 'POP01SANDBOX001',
          status: 'processed',
          transactions: [{ id: 'PTX01SANDBOXTX', status: 'success', status_detail: 'accredited' }],
        }),
        { status: 200 },
      );
    }
    // Probe GET non-existent payout -> 404 proves API access granted
    return new Response(JSON.stringify({ message: 'not_found' }), { status: 404 });
  };

  const rOk = await testMercadoPagoPayoutsConnection({
    environment: 'test',
    accessToken: 'TEST-valid-payouts',
    runSandboxPayoutTest: true,
    fetchImpl: okSandboxFetch,
  });
  assert.equal(rOk.ok, true);
  assert.equal(rOk.connectionStatus, 'connected_sandbox');
  assert.equal(rOk.payoutsAccessVerified, true);
  assert.equal(rOk.sandboxPayoutId, 'POP01SANDBOX001');
  assert.equal(rOk.sandboxStatus, 'processed');
});

test('mapMercadoPagoTransactionToWithdrawalState handles MP in_progress vs accredited vs errors accurately', () => {
  assert.deepEqual(mapMercadoPagoTransactionToWithdrawalState('success', 'in_progress'), {
    withdrawalStatus: 'processing',
    failureMessage: null,
  });
  assert.deepEqual(mapMercadoPagoTransactionToWithdrawalState('success', 'accredited'), {
    withdrawalStatus: 'paid',
    failureMessage: null,
  });
  assert.deepEqual(mapMercadoPagoTransactionToWithdrawalState('processed', null), {
    withdrawalStatus: 'paid',
    failureMessage: null,
  });
  const failed = mapMercadoPagoTransactionToWithdrawalState('error', 'invalid_chave_pix');
  assert.equal(failed.withdrawalStatus, 'rejected');
  assert.match(failed.failureMessage || '', /Chave PIX/i);
});

test('verifyMercadoPagoPayoutWebhookSignature validates HMAC-SHA256 signature and rejects wrong secret', () => {
  const secret = 'mp_webhook_secret_123';
  const ts = Math.floor(Date.now() / 1000);
  const requestId = 'req_abc_1';
  const dataId = 'POP01K123';
  const manifest = `id:${dataId.toLowerCase()};request-id:${requestId};ts:${ts};`;
  const v1 = crypto.createHmac('sha256', secret).update(manifest).digest('hex');

  assert.equal(
    verifyMercadoPagoPayoutWebhookSignature({
      webhookSecret: secret,
      xSignature: `ts=${ts},v1=${v1}`,
      xRequestId: requestId,
      dataId,
    }),
    true,
  );
  assert.equal(
    verifyMercadoPagoPayoutWebhookSignature({
      webhookSecret: 'wrong_secret',
      xSignature: `ts=${ts},v1=${v1}`,
      xRequestId: requestId,
      dataId,
    }),
    false,
  );
});
