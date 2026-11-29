import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiMetricsTracker, redactSensitiveFields } from './observability.ts';

test('redactSensitiveFields redacts passwords, tokens, secrets, and cookies recursively', () => {
  const clean = redactSensitiveFields({
    email: 'user@example.com',
    password: 'MySecretPassword',
    token: 'abc123',
    nested: {
      clientSecret: 'xyz',
      authorization: 'Bearer 123',
      safeField: 'ok',
    },
  }) as Record<string, unknown>;

  assert.equal(clean.email, 'user@example.com');
  assert.equal(clean.password, '[REDACTED]');
  assert.equal(clean.token, '[REDACTED]');
  const nested = clean.nested as Record<string, unknown>;
  assert.equal(nested.clientSecret, '[REDACTED]');
  assert.equal(nested.authorization, '[REDACTED]');
  assert.equal(nested.safeField, 'ok');
});

test('ApiMetricsTracker tracks counts, status buckets, and bounded percentile latencies', () => {
  const tracker = new ApiMetricsTracker(20);
  for (let i = 1; i <= 25; i++) {
    tracker.record(i === 25 ? 500 : i === 24 ? 404 : 200, i * 2);
  }
  const summary = tracker.getSummary();
  assert.equal(summary.totalRequests, 25);
  assert.equal(summary.error4xx, 1);
  assert.equal(summary.error5xx, 1);
  assert.equal(summary.sampleCount, 20);
  assert.ok(summary.p50Ms > 0);
  assert.ok(summary.p95Ms >= summary.p50Ms);
  assert.ok(summary.p99Ms >= summary.p95Ms);
});
