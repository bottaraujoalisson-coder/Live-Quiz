import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from '@supabase/supabase-js';
import {
  handleValidateSignupRequest,
  InMemoryIpRateLimiter,
  type DeviceEmailRiskResult,
  type RateLimitResult,
  type SignupGuardConfig,
  type SignupGuardStore,
} from './core.ts';

function readIntEnv(name: string, fallback: number, min: number, max: number): number {
  const raw = Deno.env.get(name);
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return fallback;
  return parsed;
}

function readFloatEnv(name: string, fallback: number, min: number, max: number): number {
  const raw = Deno.env.get(name);
  if (!raw) return fallback;
  const parsed = Number.parseFloat(raw);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return fallback;
  return parsed;
}

function buildConfigFromEnv(): SignupGuardConfig {
  const allowedOriginsRaw = (
    Deno.env.get('SIGNUP_ALLOWED_ORIGINS') ?? 'https://leveluplive.com.br,https://www.leveluplive.com.br'
  ).trim();
  const allowedOrigins = allowedOriginsRaw
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return {
    hashPepper: (Deno.env.get('SIGNUP_HASH_PEPPER') ?? '').trim(),
    validationSigningSecret: (Deno.env.get('SIGNUP_VALIDATION_SECRET') ?? '').trim() || undefined,
    validationProofTtlSeconds: readIntEnv('SIGNUP_VALIDATION_PROOF_TTL_SECONDS', 300, 30, 3600),
    recaptchaProjectId: (Deno.env.get('RECAPTCHA_ENTERPRISE_PROJECT_ID') ?? '').trim(),
    recaptchaSiteKey: (Deno.env.get('RECAPTCHA_ENTERPRISE_SITE_KEY') ?? '').trim(),
    recaptchaApiKey: (Deno.env.get('RECAPTCHA_ENTERPRISE_API_KEY') ?? '').trim() || undefined,
    recaptchaAccessToken:
      (Deno.env.get('RECAPTCHA_ENTERPRISE_ACCESS_TOKEN') ?? '').trim() || undefined,
    recaptchaExpectedAction: (Deno.env.get('RECAPTCHA_EXPECTED_ACTION') ?? 'SIGNUP').trim(),
    recaptchaMinScore: readFloatEnv('RECAPTCHA_MIN_SCORE', 0.5, 0, 1),
    recaptchaChallengeMinScore: readFloatEnv('RECAPTCHA_CHALLENGE_MIN_SCORE', 0.75, 0, 1),
    recaptchaTimeoutMs: readIntEnv('RECAPTCHA_TIMEOUT_MS', 5000, 1000, 15000),
    requireDeviceFingerprint:
      (Deno.env.get('REQUIRE_DEVICE_FINGERPRINT') ?? 'false').toLowerCase() === 'true',
    deviceChallengeAccountThreshold: readIntEnv('DEVICE_CHALLENGE_ACCOUNT_THRESHOLD', 1, 1, 20),
    deviceBlockAccountThreshold: readIntEnv('DEVICE_BLOCK_ACCOUNT_THRESHOLD', 2, 1, 50),
    rateLimitMaxAttempts: readIntEnv('SIGNUP_RATE_LIMIT_MAX_ATTEMPTS', 5, 1, 100),
    rateLimitWindowSeconds: readIntEnv('SIGNUP_RATE_LIMIT_WINDOW_SECONDS', 900, 60, 86400),
    rateLimitBlockSeconds: readIntEnv('SIGNUP_RATE_LIMIT_BLOCK_SECONDS', 1800, 60, 604800),
    rateLimitFailClosed:
      (Deno.env.get('SIGNUP_RATE_LIMIT_FAIL_CLOSED') ?? 'true').toLowerCase() === 'true',
    allowedOrigins,
    maxBodyBytes: 16 * 1024,
  };
}

function createSupabaseStore(): SignupGuardStore {
  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error('SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY são obrigatórias na Edge Function.');
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  return {
    async checkRateLimit(ipHash, params): Promise<RateLimitResult> {
      const { data, error } = await supabase.rpc('rpc_check_and_increment_signup_rate_limit', {
        p_ip_hash: ipHash,
        p_max_attempts: params.maxAttempts,
        p_window_seconds: params.windowSeconds,
        p_block_seconds: params.blockSeconds,
      });

      if (error || !data || typeof data !== 'object') {
        throw new Error(error?.message ?? 'Falha na RPC de rate limit');
      }

      const row = data as {
        allowed: boolean;
        attempts: number;
        remaining: number;
        retry_after_seconds: number;
        reset_at: string;
      };

      return {
        allowed: Boolean(row.allowed),
        attempts: Number(row.attempts ?? 0),
        remaining: Number(row.remaining ?? 0),
        retryAfterSeconds: Number(row.retry_after_seconds ?? 0),
        resetAt: String(row.reset_at ?? new Date().toISOString()),
      };
    },

    async isDisposableDomainInDb(domainCandidates: string[]): Promise<boolean> {
      if (domainCandidates.length === 0) return false;
      const { data, error } = await supabase.rpc('rpc_is_disposable_email_domain', {
        p_candidates: domainCandidates,
      });
      if (error) {
        throw new Error(error.message);
      }
      return Boolean(data);
    },

    async hasClaimedEmailHash(emailHash: string): Promise<boolean> {
      const { data, error } = await supabase
        .from('signup_email_fingerprints')
        .select('email_hash')
        .eq('email_hash', emailHash)
        .maybeSingle();

      if (error) {
        throw new Error(error.message);
      }
      return Boolean(data?.email_hash);
    },

    async evaluateDeviceEmailRisk(params): Promise<DeviceEmailRiskResult> {
      const { data, error } = await supabase.rpc('rpc_evaluate_device_email_risk', {
        p_email_hash: params.emailHash,
        p_device_fingerprint_hash: params.deviceFingerprintHash,
        p_flow: params.flow,
        p_challenge_threshold: params.challengeThreshold,
        p_block_threshold: params.blockThreshold,
      });

      if (error || !data || typeof data !== 'object') {
        throw new Error(error?.message ?? 'Falha na RPC de avaliação de risco por dispositivo');
      }

      const row = data as {
        action: 'allow' | 'challenge' | 'block';
        reason_code: string;
        email_already_claimed: boolean;
        is_known_pair: boolean;
        device_other_accounts: number;
        challenge_type: string | null;
      };

      return {
        action: row.action,
        reasonCode: String(row.reason_code ?? 'OK'),
        emailAlreadyClaimed: Boolean(row.email_already_claimed),
        isKnownPair: Boolean(row.is_known_pair),
        deviceOtherAccounts: Number(row.device_other_accounts ?? 0),
        challengeType: typeof row.challenge_type === 'string' ? row.challenge_type : null,
      };
    },

    async upsertUserDevice(input): Promise<void> {
      const { data: existing } = await supabase
        .from('user_devices')
        .select('id, signup_count, login_count')
        .eq('device_fingerprint_hash', input.deviceFingerprintHash)
        .eq('email_hash', input.emailHash)
        .maybeSingle();

      if (existing?.id) {
        await supabase
          .from('user_devices')
          .update({
            ...(input.userId ? { user_id: input.userId } : {}),
            last_ip_hash: input.ipHash,
            trust_status: input.trustStatus,
            risk_flags: input.riskFlags,
            signup_count:
              input.flow === 'signup' ? Number(existing.signup_count ?? 0) + 1 : existing.signup_count,
            login_count:
              input.flow === 'login' ? Number(existing.login_count ?? 0) + 1 : existing.login_count,
            last_seen_at: new Date().toISOString(),
          })
          .eq('id', existing.id);
        return;
      }

      await supabase.from('user_devices').insert({
        device_fingerprint_hash: input.deviceFingerprintHash,
        email_hash: input.emailHash,
        user_id: input.userId,
        trust_status: input.trustStatus,
        risk_flags: input.riskFlags,
        last_ip_hash: input.ipHash,
        signup_count: input.flow === 'signup' ? 1 : 0,
        login_count: input.flow === 'login' ? 1 : 0,
      });
    },

    async reserveEmailHash(emailHash, recaptchaScore, deviceFingerprintHash, metadata) {
      const { error } = await supabase.from('signup_email_fingerprints').insert({
        email_hash: emailHash,
        device_fingerprint_hash: deviceFingerprintHash,
        free_live_claimed: true,
        last_recaptcha_score: recaptchaScore,
        metadata,
      });

      if (!error) return { ok: true };
      if (error.code === '23505') {
        return { ok: false, conflict: true };
      }
      return { ok: false, conflict: false, error: error.message };
    },

    async releaseEmailHash(emailHash: string): Promise<void> {
      await supabase
        .from('signup_email_fingerprints')
        .delete()
        .eq('email_hash', emailHash)
        .is('account_id', null);
    },

    async attachAccountToEmailHash(emailHash: string, accountId: string): Promise<void> {
      await supabase
        .from('signup_email_fingerprints')
        .update({
          account_id: accountId,
          last_seen_at: new Date().toISOString(),
        })
        .eq('email_hash', emailHash);
    },

    async createUser(input) {
      const { data, error } = await supabase.auth.admin.createUser({
        email: input.email,
        password: input.password,
        email_confirm: false,
        user_metadata: {
          ...(input.displayName ? { display_name: input.displayName } : {}),
        },
        app_metadata: {
          email_hash: input.emailHash,
          ...(input.deviceFingerprintHash
            ? { device_fingerprint_hash: input.deviceFingerprintHash }
            : {}),
          free_live_eligible: input.eligibleForFreeLive,
          signup_recaptcha_score: input.recaptchaScore,
        },
      });

      if (error || !data?.user?.id) {
        const msg = error?.message ?? 'Erro ao criar usuário.';
        const isDuplicate = /already\s+been\s+registered|already\s+exists/i.test(msg);
        return {
          ok: false,
          statusCode: isDuplicate ? 409 : 400,
          errorCode: isDuplicate ? 'USER_ALREADY_EXISTS' : 'USER_CREATION_FAILED',
          errorMessage: isDuplicate
            ? 'Já existe uma conta cadastrada com este e-mail.'
            : 'Não foi possível concluir a criação da conta.',
        };
      }

      return { ok: true, userId: data.user.id };
    },

    async writeAuditLog(entry): Promise<void> {
      await supabase.from('signup_validation_audit').insert({
        email_hash: entry.emailHash,
        device_fingerprint_hash: entry.deviceFingerprintHash,
        ip_hash: entry.ipHash,
        flow: entry.flow,
        decision: entry.decision,
        reason_code: entry.reasonCode,
        recaptcha_score: entry.recaptchaScore,
        recaptcha_reasons: entry.recaptchaReasons,
        mode: entry.mode,
      });
    },
  };
}

const memoryFallbackLimiter = new InMemoryIpRateLimiter();
const store = createSupabaseStore();

Deno.serve(async (req: Request): Promise<Response> => {
  const config = buildConfigFromEnv();
  return handleValidateSignupRequest(req, {
    store,
    config,
    memoryFallbackLimiter,
  });
});
