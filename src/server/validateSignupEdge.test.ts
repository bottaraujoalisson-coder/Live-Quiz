import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeSensitiveHash,
  extractClientIp,
  handleValidateSignupRequest,
  InMemoryIpRateLimiter,
  normalizeEmailForAntiAbuse,
  type CreateUserInput,
  type CreateUserResult,
  type DeviceEmailRiskResult,
  type SignupAuditEntry,
  type SignupGuardConfig,
  type SignupGuardStore,
  type UpsertUserDeviceInput,
} from '../../supabase/functions/validate-signup/core.ts';
import {
  DISPOSABLE_EMAIL_DOMAINS,
  extractDomainCandidates,
  isInStaticDisposableBlocklist,
} from '../../supabase/functions/validate-signup/disposableDomains.ts';

function createMockStore(options?: {
  dynamicDisposableDomains?: string[];
  failRateLimitRpc?: boolean;
  failCreateUser?: boolean;
  blockedDeviceHashes?: string[];
}) {
  const rateLimiter = new InMemoryIpRateLimiter();
  const claimedHashes = new Map<
    string,
    { accountId: string | null; score: number; deviceFingerprintHash: string | null }
  >();
  const userDevices = new Map<string, UpsertUserDeviceInput>();
  const dynamicDisposable = new Set(options?.dynamicDisposableDomains ?? []);
  const blockedDevices = new Set(options?.blockedDeviceHashes ?? []);
  const auditLogs: SignupAuditEntry[] = [];
  const createdUsers: CreateUserInput[] = [];
  let userSeq = 0;

  const store: SignupGuardStore = {
    async checkRateLimit(ipHash, params) {
      if (options?.failRateLimitRpc) {
        throw new Error('DB RPC offline');
      }
      return rateLimiter.check(ipHash, params);
    },
    async isDisposableDomainInDb(candidates) {
      return candidates.some((c) => dynamicDisposable.has(c));
    },
    async hasClaimedEmailHash(emailHash) {
      return claimedHashes.has(emailHash);
    },
    async evaluateDeviceEmailRisk(params): Promise<DeviceEmailRiskResult> {
      const emailAlreadyClaimed = claimedHashes.has(params.emailHash);
      if (!params.deviceFingerprintHash) {
        if (params.flow === 'signup' && emailAlreadyClaimed) {
          return {
            action: 'block',
            reasonCode: 'EMAIL_HASH_ALREADY_USED',
            emailAlreadyClaimed: true,
            isKnownPair: false,
            deviceOtherAccounts: 0,
            challengeType: null,
          };
        }
        return {
          action: 'allow',
          reasonCode: 'OK',
          emailAlreadyClaimed,
          isKnownPair: false,
          deviceOtherAccounts: 0,
          challengeType: null,
        };
      }

      if (blockedDevices.has(params.deviceFingerprintHash)) {
        return {
          action: 'block',
          reasonCode: 'DEVICE_BLOCKED',
          emailAlreadyClaimed,
          isKnownPair: false,
          deviceOtherAccounts: 0,
          challengeType: null,
        };
      }

      const otherEmails = new Set<string>();
      let isKnownPair = false;
      for (const dev of userDevices.values()) {
        if (dev.deviceFingerprintHash === params.deviceFingerprintHash) {
          if (dev.emailHash === params.emailHash) {
            isKnownPair = true;
          } else {
            otherEmails.add(dev.emailHash);
          }
        }
      }
      const deviceOtherAccounts = otherEmails.size;

      if (params.flow === 'signup') {
        if (emailAlreadyClaimed) {
          return {
            action: 'block',
            reasonCode: 'EMAIL_HASH_ALREADY_USED',
            emailAlreadyClaimed: true,
            isKnownPair,
            deviceOtherAccounts,
            challengeType: null,
          };
        }
        if (deviceOtherAccounts >= params.blockThreshold) {
          return {
            action: 'block',
            reasonCode: 'DEVICE_MULTI_ACCOUNT_BLOCKED',
            emailAlreadyClaimed: false,
            isKnownPair,
            deviceOtherAccounts,
            challengeType: null,
          };
        }
        if (deviceOtherAccounts >= params.challengeThreshold) {
          return {
            action: 'challenge',
            reasonCode: 'DEVICE_MULTI_ACCOUNT_CHALLENGE',
            emailAlreadyClaimed: false,
            isKnownPair,
            deviceOtherAccounts,
            challengeType: 'recaptcha_high_score_or_mfa',
          };
        }
        return {
          action: 'allow',
          reasonCode: 'OK',
          emailAlreadyClaimed: false,
          isKnownPair,
          deviceOtherAccounts,
          challengeType: null,
        };
      }

      if (isKnownPair) {
        return {
          action: 'allow',
          reasonCode: 'KNOWN_DEVICE_LOGIN',
          emailAlreadyClaimed,
          isKnownPair: true,
          deviceOtherAccounts,
          challengeType: null,
        };
      }
      if (deviceOtherAccounts >= params.blockThreshold) {
        return {
          action: 'challenge',
          reasonCode: 'LOGIN_MULTI_ACCOUNT_DEVICE_CHALLENGE',
          emailAlreadyClaimed,
          isKnownPair: false,
          deviceOtherAccounts,
          challengeType: 'recaptcha_or_mfa',
        };
      }
      return {
        action: 'allow',
        reasonCode: 'NEW_DEVICE_LOGIN',
        emailAlreadyClaimed,
        isKnownPair: false,
        deviceOtherAccounts,
        challengeType: null,
      };
    },
    async upsertUserDevice(input) {
      userDevices.set(`${input.deviceFingerprintHash}::${input.emailHash}`, input);
    },
    async reserveEmailHash(emailHash, score, deviceFingerprintHash) {
      if (claimedHashes.has(emailHash)) {
        return { ok: false, conflict: true };
      }
      claimedHashes.set(emailHash, { accountId: null, score, deviceFingerprintHash });
      return { ok: true };
    },
    async releaseEmailHash(emailHash) {
      const existing = claimedHashes.get(emailHash);
      if (existing && existing.accountId === null) {
        claimedHashes.delete(emailHash);
      }
    },
    async attachAccountToEmailHash(emailHash, accountId) {
      const existing = claimedHashes.get(emailHash);
      if (existing) {
        existing.accountId = accountId;
      }
    },
    async createUser(input): Promise<CreateUserResult> {
      if (options?.failCreateUser) {
        return {
          ok: false,
          statusCode: 500,
          errorCode: 'AUTH_PROVIDER_DOWN',
          errorMessage: 'Falha simulada no Auth',
        };
      }
      createdUsers.push(input);
      userSeq += 1;
      return { ok: true, userId: `auth_usr_${userSeq}` };
    },
    async writeAuditLog(entry) {
      auditLogs.push(entry);
    },
  };

  return { store, claimedHashes, userDevices, auditLogs, createdUsers };
}

function createMockRecaptchaFetch(responsePayload: {
  httpStatus?: number;
  valid?: boolean;
  invalidReason?: string;
  action?: string;
  score?: number;
  reasons?: string[];
  throwNetworkError?: boolean;
}) {
  const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
  const fetchFn: typeof fetch = async (input, init) => {
    const url =
      typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    calls.push({ url, body });

    if (responsePayload.throwNetworkError) {
      throw new Error('ECONNRESET');
    }

    return new Response(
      JSON.stringify({
        tokenProperties: {
          valid: responsePayload.valid ?? true,
          invalidReason: responsePayload.invalidReason,
          action: responsePayload.action ?? 'SIGNUP',
        },
        riskAnalysis: {
          score: responsePayload.score ?? 0.9,
          reasons: responsePayload.reasons ?? [],
        },
      }),
      {
        status: responsePayload.httpStatus ?? 200,
        headers: { 'Content-Type': 'application/json' },
      },
    );
  };
  return { fetchFn, calls };
}

function createConfig(overrides?: Partial<SignupGuardConfig>): SignupGuardConfig {
  return {
    hashPepper: 'test-pepper-secret-2026',
    validationSigningSecret: 'test-validation-signing-secret',
    validationProofTtlSeconds: 300,
    recaptchaProjectId: 'levelup-live-prod',
    recaptchaSiteKey: '6LeSiteKeyTest123456',
    recaptchaApiKey: 'AIzaTestKey123456',
    recaptchaExpectedAction: 'SIGNUP',
    recaptchaMinScore: 0.5,
    recaptchaChallengeMinScore: 0.75,
    recaptchaTimeoutMs: 5000,
    requireDeviceFingerprint: false,
    deviceChallengeAccountThreshold: 1,
    deviceBlockAccountThreshold: 2,
    rateLimitMaxAttempts: 10,
    rateLimitWindowSeconds: 900,
    rateLimitBlockSeconds: 1800,
    rateLimitFailClosed: false,
    allowedOrigins: ['https://leveluplive.com.br'],
    maxBodyBytes: 16 * 1024,
    ...overrides,
  };
}

function buildRequest(body: Record<string, unknown>, headers?: Record<string, string>): Request {
  return new Request('https://project.supabase.co/functions/v1/validate-signup', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'cf-connecting-ip': '203.0.113.42',
      'user-agent': 'Mozilla/5.0 TestBrowser',
      origin: 'https://leveluplive.com.br',
      ...(headers ?? {}),
    },
    body: JSON.stringify(body),
  });
}

test('Email normalization removes dots, spaces, +tags, lowercases, and produces identical anti-abuse hashes', async () => {
  const a = normalizeEmailForAntiAbuse('  J.o.a.o.Silva +free2 @GMAIL.COM ');
  const b = normalizeEmailForAntiAbuse('joaosilva@googlemail.com');

  assert.equal(a.ok, true);
  assert.equal(b.ok, true);
  if (!a.ok || !b.ok) return;

  assert.equal(a.data.canonicalEmail, 'joaosilva@gmail.com');
  assert.equal(b.data.canonicalEmail, 'joaosilva@gmail.com');
  assert.equal(a.data.sanitizedEmail, 'j.o.a.o.silva+free2@gmail.com');
  assert.equal(a.data.domain, 'gmail.com');

  const hashA = await computeSensitiveHash('email', a.data.canonicalEmail, 'pepper-1');
  const hashB = await computeSensitiveHash('email', b.data.canonicalEmail, 'pepper-1');
  assert.equal(hashA, hashB);
  assert.match(hashA, /^[0-9a-f]{64}$/);
});

test('Disposable blocklist is populated and detects exact domains and subdomains', () => {
  assert.ok(DISPOSABLE_EMAIL_DOMAINS.size >= 200, 'blocklist should be well populated');
  assert.equal(isInStaticDisposableBlocklist('mailinator.com'), true);
  assert.equal(isInStaticDisposableBlocklist('sub.vip.mailinator.com'), true);
  assert.equal(isInStaticDisposableBlocklist('emailtemporario.com.br'), true);
  assert.equal(isInStaticDisposableBlocklist('gmail.com'), false);
  assert.deepEqual(extractDomainCandidates('a.b.yopmail.com'), [
    'a.b.yopmail.com',
    'b.yopmail.com',
    'yopmail.com',
  ]);
});

test('Client IP extraction prefers Cloudflare/edge headers and ignores spoofed garbage', () => {
  const h1 = new Headers({
    'cf-connecting-ip': '198.51.100.7',
    'x-forwarded-for': '10.0.0.1, 10.0.0.2',
  });
  assert.equal(extractClientIp(h1), '198.51.100.7');

  const h2 = new Headers({ 'x-forwarded-for': 'not-an-ip' });
  assert.equal(extractClientIp(h2), 'unknown');
});

test('Blocks temporary emails (static & dynamic DB blocklist) BEFORE calling reCAPTCHA Enterprise', async () => {
  const { store, auditLogs } = createMockStore({
    dynamicDisposableDomains: ['temp-novo-2026.xyz'],
  });
  const recaptcha = createMockRecaptchaFetch({ score: 0.95 });
  const config = createConfig({ fetchFn: recaptcha.fetchFn });

  const resStatic = await handleValidateSignupRequest(
    buildRequest({
      email: 'abuse.user@sub.10minutemail.com',
      recaptchaToken: 'valid-token-1234567890',
    }),
    { store, config },
  );
  assert.equal(resStatic.status, 403);
  assert.equal(((await resStatic.json()) as { code: string }).code, 'DISPOSABLE_EMAIL_BLOCKED');

  const resDynamic = await handleValidateSignupRequest(
    buildRequest(
      {
        email: 'abuse2@temp-novo-2026.xyz',
        recaptchaToken: 'valid-token-1234567890',
      },
      { 'cf-connecting-ip': '203.0.113.43' },
    ),
    { store, config },
  );
  assert.equal(resDynamic.status, 403);
  assert.equal(((await resDynamic.json()) as { code: string }).code, 'DISPOSABLE_EMAIL_BLOCKED');

  assert.equal(recaptcha.calls.length, 0);
  assert.equal(auditLogs.length, 2);
});

test('Validates reCAPTCHA Enterprise token, action, low score, and fail-closed outage handling', async () => {
  const { store } = createMockStore();

  const lowScoreFetch = createMockRecaptchaFetch({
    valid: true,
    action: 'SIGNUP',
    score: 0.2,
    reasons: ['AUTOMATION'],
  });
  const resLow = await handleValidateSignupRequest(
    buildRequest({ email: 'bot.account@gmail.com', recaptchaToken: 'token-low-score-1234' }),
    { store, config: createConfig({ fetchFn: lowScoreFetch.fetchFn }) },
  );
  assert.equal(resLow.status, 403);
  assert.equal(((await resLow.json()) as { code: string }).code, 'RECAPTCHA_LOW_SCORE');

  const wrongActionFetch = createMockRecaptchaFetch({
    valid: true,
    action: 'LOGIN',
    score: 0.9,
  });
  const resMismatch = await handleValidateSignupRequest(
    buildRequest(
      { email: 'user2@gmail.com', recaptchaToken: 'token-wrong-action-1234' },
      { 'cf-connecting-ip': '203.0.113.44' },
    ),
    { store, config: createConfig({ fetchFn: wrongActionFetch.fetchFn }) },
  );
  assert.equal(resMismatch.status, 403);
  assert.equal(((await resMismatch.json()) as { code: string }).code, 'RECAPTCHA_ACTION_MISMATCH');

  const outageFetch = createMockRecaptchaFetch({ throwNetworkError: true });
  const resOutage = await handleValidateSignupRequest(
    buildRequest(
      { email: 'user3@gmail.com', recaptchaToken: 'token-outage-123456' },
      { 'cf-connecting-ip': '203.0.113.45' },
    ),
    { store, config: createConfig({ fetchFn: outageFetch.fetchFn }) },
  );
  assert.equal(resOutage.status, 503);
  assert.equal(((await resOutage.json()) as { code: string }).code, 'RECAPTCHA_UNAVAILABLE');
});

test('Applies IP rate limiting before external calls and returns 429 with Retry-After headers', async () => {
  const { store } = createMockStore();
  const recaptcha = createMockRecaptchaFetch({ valid: true, action: 'SIGNUP', score: 0.9 });
  const config = createConfig({
    rateLimitMaxAttempts: 2,
    rateLimitBlockSeconds: 1200,
    fetchFn: recaptcha.fetchFn,
  });

  const r1 = await handleValidateSignupRequest(
    buildRequest({ email: 'first@gmail.com', recaptchaToken: 'valid-token-1234567890' }),
    { store, config },
  );
  assert.equal(r1.status, 200);

  const r2 = await handleValidateSignupRequest(
    buildRequest({ email: 'second@gmail.com', recaptchaToken: 'valid-token-1234567890' }),
    { store, config },
  );
  assert.equal(r2.status, 200);

  const r3 = await handleValidateSignupRequest(
    buildRequest({ email: 'third@gmail.com', recaptchaToken: 'valid-token-1234567890' }),
    { store, config },
  );
  assert.equal(r3.status, 429);
  assert.equal(r3.headers.get('Retry-After'), '1200');
  assert.equal(recaptcha.calls.length, 2);
});

test('Joint email_hash + device_fingerprint_hash validation: 1st account allowed, 2nd triggers challenge/no free live, 3rd blocked', async () => {
  const { store, userDevices, auditLogs } = createMockStore();
  const rawDeviceFp = 'fp_client_abc1234567890abcdef';

  // 1st account on device: allowed with free live benefit (score 0.85 >= 0.5)
  const r1 = await handleValidateSignupRequest(
    buildRequest({
      email: 'conta1@gmail.com',
      recaptchaToken: 'valid-token-account-1',
      deviceFingerprint: rawDeviceFp,
      mode: 'create_user',
      password: 'StrongPassword#2026',
    }),
    {
      store,
      config: createConfig({
        fetchFn: createMockRecaptchaFetch({ score: 0.85 }).fetchFn,
      }),
    },
  );
  assert.equal(r1.status, 201);
  const b1 = (await r1.json()) as { eligibleForFreeLive: boolean; deviceFingerprintHash: string };
  assert.equal(b1.eligibleForFreeLive, true);
  assert.match(b1.deviceFingerprintHash, /^[0-9a-f]{64}$/);
  assert.equal(userDevices.size, 1);

  // 2nd account on SAME device with score 0.60 (< challenge threshold 0.75): triggers ADDITIONAL_CHALLENGE_REQUIRED
  const r2Challenge = await handleValidateSignupRequest(
    buildRequest({
      email: 'conta2@outlook.com',
      recaptchaToken: 'valid-token-account-2-low',
      deviceFingerprint: rawDeviceFp,
      mode: 'create_user',
      password: 'StrongPassword#2026',
    }),
    {
      store,
      config: createConfig({
        fetchFn: createMockRecaptchaFetch({ score: 0.6 }).fetchFn,
      }),
    },
  );
  assert.equal(r2Challenge.status, 403);
  const b2c = (await r2Challenge.json()) as {
    code: string;
    challengeRequired: boolean;
    challengeType: string;
  };
  assert.equal(b2c.code, 'ADDITIONAL_CHALLENGE_REQUIRED');
  assert.equal(b2c.challengeRequired, true);
  assert.equal(b2c.challengeType, 'recaptcha_high_score_or_mfa');

  // 2nd account retries and passes high-score challenge (0.92 >= 0.75): allowed, but NOT eligible for free live!
  const r2Pass = await handleValidateSignupRequest(
    buildRequest({
      email: 'conta2@outlook.com',
      recaptchaToken: 'valid-token-account-2-high',
      deviceFingerprint: rawDeviceFp,
      mode: 'create_user',
      password: 'StrongPassword#2026',
    }),
    {
      store,
      config: createConfig({
        fetchFn: createMockRecaptchaFetch({ score: 0.92 }).fetchFn,
      }),
    },
  );
  assert.equal(r2Pass.status, 201);
  const b2p = (await r2Pass.json()) as {
    eligibleForFreeLive: boolean;
    deviceOtherAccounts: number;
  };
  assert.equal(b2p.eligibleForFreeLive, false);
  assert.equal(b2p.deviceOtherAccounts, 1);

  // 3rd account on SAME device (deviceOtherAccounts = 2 >= block threshold 2): BLOCKED immediately before reCAPTCHA!
  const r3Fetch = createMockRecaptchaFetch({ score: 0.99 });
  const r3Blocked = await handleValidateSignupRequest(
    buildRequest({
      email: 'conta3@icloud.com',
      recaptchaToken: 'valid-token-account-3',
      deviceFingerprint: rawDeviceFp,
      mode: 'create_user',
      password: 'StrongPassword#2026',
    }),
    {
      store,
      config: createConfig({ fetchFn: r3Fetch.fetchFn }),
    },
  );
  assert.equal(r3Blocked.status, 403);
  assert.equal(
    ((await r3Blocked.json()) as { code: string }).code,
    'DEVICE_MULTI_ACCOUNT_BLOCKED',
  );
  assert.equal(r3Fetch.calls.length, 0);

  // Privacy check: zero raw email, zero raw IP, zero raw device fingerprint in persisted state
  const serialized = JSON.stringify({
    devices: [...userDevices.values()],
    auditLogs,
  });
  assert.equal(serialized.includes(rawDeviceFp), false);
  assert.equal(serialized.includes('conta1@gmail.com'), false);
  assert.equal(serialized.includes('203.0.113.42'), false);
});

test('Rolls back email hash reservation if Auth user creation fails', async () => {
  const { store, claimedHashes } = createMockStore({ failCreateUser: true });
  const recaptcha = createMockRecaptchaFetch({ valid: true, action: 'SIGNUP', score: 0.9 });
  const config = createConfig({ fetchFn: recaptcha.fetchFn });

  const res = await handleValidateSignupRequest(
    buildRequest({
      email: 'rollback.user@outlook.com',
      recaptchaToken: 'valid-enterprise-token-333',
      mode: 'create_user',
      password: 'StrongPassword#2026',
    }),
    { store, config },
  );
  assert.equal(res.status, 500);
  assert.equal(claimedHashes.size, 0);
});

test('Validate-only mode returns signed validation proof token when signing secret is configured', async () => {
  const { store } = createMockStore();
  const recaptcha = createMockRecaptchaFetch({ valid: true, action: 'SIGNUP', score: 0.92 });
  const config = createConfig({ fetchFn: recaptcha.fetchFn });

  const res = await handleValidateSignupRequest(
    buildRequest({
      email: 'streamer.valido@outlook.com',
      recaptchaToken: 'valid-enterprise-token-444',
      deviceFingerprint: 'fp_client_unique_999888777',
      mode: 'validate_only',
    }),
    { store, config },
  );
  assert.equal(res.status, 200);
  const body = (await res.json()) as {
    ok: boolean;
    mode: string;
    emailHash: string;
    deviceFingerprintHash: string;
    eligibleForFreeLive: boolean;
    validationToken: string;
  };
  assert.equal(body.ok, true);
  assert.equal(body.mode, 'validate_only');
  assert.equal(body.eligibleForFreeLive, true);
  assert.match(body.deviceFingerprintHash, /^[0-9a-f]{64}$/);
  assert.match(body.validationToken, /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
});
