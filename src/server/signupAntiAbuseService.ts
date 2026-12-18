import {
  computeSensitiveHash,
  normalizeDeviceFingerprint,
  normalizeEmailForAntiAbuse,
  verifyRecaptchaEnterprise,
  type AuthValidationFlow,
  type DeviceEmailRiskResult,
} from '../../supabase/functions/validate-signup/core.ts';
import {
  extractDomainCandidates,
  isInStaticDisposableBlocklist,
} from '../../supabase/functions/validate-signup/disposableDomains.ts';
import { getServerSupabaseClient } from './quizDatabase.ts';

export interface AuthAntiAbuseInput {
  email: string;
  clientIp: string;
  deviceFingerprint?: unknown;
  recaptchaToken?: unknown;
  userAgent?: string;
  flow: AuthValidationFlow;
  scope?: string;
}

export type AuthAntiAbuseDecision =
  | {
      ok: true;
      emailHash: string;
      deviceFingerprintHash: string | null;
      ipHash: string;
      eligibleForFreeLive: boolean;
      deviceOtherAccounts: number;
      trustStatus: 'trusted' | 'suspicious' | 'challenged';
      riskFlags: string[];
      recaptchaScore: number | null;
    }
  | {
      ok: false;
      statusCode: number;
      code: string;
      error: string;
      challengeRequired?: boolean;
      challengeType?: string | null;
    };

function getServerHashPepper(scope = 'prod'): string {
  const configured = (
    process.env.SIGNUP_HASH_PEPPER ||
    process.env.AUTH_SECRET ||
    ''
  ).trim();
  if (!configured) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error(
        'Configuração de segurança ausente: defina SIGNUP_HASH_PEPPER (ou AUTH_SECRET) em produção.',
      );
    }
    const devFallback = 'leveluplive-dev-pepper';
    return scope && scope !== 'prod' ? `${devFallback}::scope:${scope}` : devFallback;
  }
  return scope && scope !== 'prod' ? `${configured}::scope:${scope}` : configured;
}

function readIntEnv(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return fallback;
  return parsed;
}

function readFloatEnv(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseFloat(raw);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return fallback;
  return parsed;
}

function isRecaptchaConfigured(): boolean {
  return Boolean(
    process.env.RECAPTCHA_ENTERPRISE_PROJECT_ID?.trim() &&
      process.env.RECAPTCHA_ENTERPRISE_SITE_KEY?.trim() &&
      (process.env.RECAPTCHA_ENTERPRISE_API_KEY?.trim() ||
        process.env.RECAPTCHA_ENTERPRISE_ACCESS_TOKEN?.trim()),
  );
}

/**
 * Executa validação anti-abuso server-side antes de persistir novos cadastros ou concluir logins:
 * 1. Normaliza e calcula `email_hash`, `device_fingerprint_hash` e `ip_hash` com HMAC-SHA-256 + pepper.
 * 2. Bloqueia domínios descartáveis (blocklist em memória + `public.disposable_email_domains`).
 * 3. Valida conjuntamente `email_hash` + `device_fingerprint_hash` via `rpc_evaluate_device_email_risk`
 *    para detectar múltiplas contas no mesmo dispositivo (bloqueio ou desafio CAPTCHA/MFA).
 */
export async function evaluateAuthAntiAbuseAsync(
  input: AuthAntiAbuseInput,
): Promise<AuthAntiAbuseDecision> {
  const scope = input.scope || 'prod';
  const pepper = getServerHashPepper(scope);
  const ipHash = await computeSensitiveHash('ip', input.clientIp || 'unknown', pepper);

  const normalized = normalizeEmailForAntiAbuse(input.email);
  if (!normalized.ok) {
    return {
      ok: false,
      statusCode: 400,
      code: 'INVALID_EMAIL',
      error: normalized.error,
    };
  }

  const emailHash = await computeSensitiveHash('email', normalized.data.canonicalEmail, pepper);
  const rawFp = normalizeDeviceFingerprint(input.deviceFingerprint);
  const requireFp = (process.env.REQUIRE_DEVICE_FINGERPRINT || '').toLowerCase() === 'true';

  if (requireFp && !rawFp) {
    return {
      ok: false,
      statusCode: 400,
      code: 'MISSING_DEVICE_FINGERPRINT',
      error: 'Identificador de dispositivo ausente. Recarregue a página e tente novamente.',
    };
  }

  const deviceFingerprintHash = rawFp
    ? await computeSensitiveHash('device', rawFp, pepper)
    : null;

  const supabase = getServerSupabaseClient();

  // 1. Bloqueio de e-mail descartável no cadastro (blocklist estática + tabela dinâmica no Postgres)
  if (input.flow === 'signup') {
    const domain = normalized.data.domain;
    let isDisposable = isInStaticDisposableBlocklist(domain);
    if (!isDisposable && supabase) {
      try {
        const { data } = await supabase.rpc('rpc_is_disposable_email_domain', {
          p_candidates: extractDomainCandidates(domain),
        });
        isDisposable = Boolean(data);
      } catch {
        // Mantém resultado estático se a RPC estiver indisponível
      }
    }

    if (isDisposable) {
      if (scope === 'prod') {
        await recordAuditBestEffort({
          emailHash,
          deviceFingerprintHash,
          ipHash,
          flow: input.flow,
          decision: 'blocked',
          reasonCode: 'DISPOSABLE_EMAIL_BLOCKED',
          recaptchaScore: null,
          recaptchaReasons: [],
        });
      }
      return {
        ok: false,
        statusCode: 403,
        code: 'DISPOSABLE_EMAIL_BLOCKED',
        error: 'E-mails temporários ou descartáveis não são permitidos para o cadastro.',
      };
    }
  }

  // 2. Avaliação conjunta `email_hash` + `device_fingerprint_hash` no PostgreSQL
  const challengeThreshold = readIntEnv('DEVICE_CHALLENGE_ACCOUNT_THRESHOLD', 1, 1, 20);
  const blockThreshold = readIntEnv('DEVICE_BLOCK_ACCOUNT_THRESHOLD', 2, 1, 50);

  let risk: DeviceEmailRiskResult = {
    action: 'allow',
    reasonCode: 'OK',
    emailAlreadyClaimed: false,
    isKnownPair: false,
    deviceOtherAccounts: 0,
    challengeType: null,
  };

  // Always evaluate email_hash + optional device_fingerprint_hash so EMAIL_HASH_ALREADY_USED
  // cannot be bypassed simply by omitting deviceFingerprint!
  if (supabase) {
    try {
      const { data, error } = await supabase.rpc('rpc_evaluate_device_email_risk', {
        p_email_hash: emailHash,
        p_device_fingerprint_hash: deviceFingerprintHash,
        p_flow: input.flow,
        p_challenge_threshold: challengeThreshold,
        p_block_threshold: blockThreshold,
      });

      if (error) {
        const msg = `${error.code ?? ''} ${error.message ?? ''}`.toLowerCase();
        const isMissingRpc =
          error.code === '42883' ||
          error.code === 'PGRST202' ||
          msg.includes('does not exist') ||
          msg.includes('could not find the function');
        if (!isMissingRpc && process.env.NODE_ENV === 'production') {
          return {
            ok: false,
            statusCode: 503,
            code: 'ANTI_ABUSE_UNAVAILABLE',
            error: 'Não foi possível validar a segurança do cadastro no momento. Tente novamente.',
          };
        }
      } else if (data && typeof data === 'object') {
        const row = data as {
          action: 'allow' | 'challenge' | 'block';
          reason_code: string;
          email_already_claimed: boolean;
          is_known_pair: boolean;
          device_other_accounts: number;
          challenge_type: string | null;
        };
        risk = {
          action: row.action,
          reasonCode: String(row.reason_code || 'OK'),
          emailAlreadyClaimed: Boolean(row.email_already_claimed),
          isKnownPair: Boolean(row.is_known_pair),
          deviceOtherAccounts: Number(row.device_other_accounts || 0),
          challengeType: typeof row.challenge_type === 'string' ? row.challenge_type : null,
        };
      }
    } catch {
      if (process.env.NODE_ENV === 'production') {
        return {
          ok: false,
          statusCode: 503,
          code: 'ANTI_ABUSE_UNAVAILABLE',
          error: 'Não foi possível validar a segurança do cadastro no momento. Tente novamente.',
        };
      }
    }
  }

  if (risk.action === 'block') {
    const isDuplicateEmail = risk.reasonCode === 'EMAIL_HASH_ALREADY_USED';
    await recordAuditBestEffort({
      emailHash,
      deviceFingerprintHash,
      ipHash,
      flow: input.flow,
      decision: 'blocked',
      reasonCode: risk.reasonCode,
      recaptchaScore: null,
      recaptchaReasons: [],
    });
    return {
      ok: false,
      statusCode: isDuplicateEmail ? 409 : 403,
      code: risk.reasonCode,
      error: isDuplicateEmail
        ? 'Este e-mail já possui cadastro ou já utilizou o benefício de live grátis.'
        : 'Múltiplas contas detectadas neste dispositivo. Operação bloqueada por segurança.',
    };
  }

  // 3. Caso suspeito (`challenge`): exige verificação reCAPTCHA Enterprise de alto score (ou MFA)
  let recaptchaScore: number | null = null;
  const rawRecaptchaToken =
    typeof input.recaptchaToken === 'string' ? input.recaptchaToken.trim() : '';

  if (risk.action === 'challenge') {
    if (!rawRecaptchaToken || !isRecaptchaConfigured()) {
      await recordAuditBestEffort({
        emailHash,
        deviceFingerprintHash,
        ipHash,
        flow: input.flow,
        decision: 'challenged',
        reasonCode: 'ADDITIONAL_CHALLENGE_REQUIRED',
        recaptchaScore: null,
        recaptchaReasons: [],
      });
      return {
        ok: false,
        statusCode: 403,
        code: 'ADDITIONAL_CHALLENGE_REQUIRED',
        challengeRequired: true,
        challengeType: risk.challengeType || 'recaptcha_high_score_or_mfa',
        error:
          'Detectamos outra conta vinculada a este dispositivo. Conclua a verificação adicional de segurança (CAPTCHA/MFA) para continuar.',
      };
    }

    const challengeMinScore = readFloatEnv('RECAPTCHA_CHALLENGE_MIN_SCORE', 0.75, 0, 1);
    const assessment = await verifyRecaptchaEnterprise({
      token: rawRecaptchaToken,
      expectedAction: input.flow === 'login' ? 'LOGIN' : process.env.RECAPTCHA_EXPECTED_ACTION || 'SIGNUP',
      clientIp: input.clientIp || 'unknown',
      userAgent: input.userAgent || '',
      minScoreOverride: challengeMinScore,
      config: {
        recaptchaProjectId: (process.env.RECAPTCHA_ENTERPRISE_PROJECT_ID || '').trim(),
        recaptchaSiteKey: (process.env.RECAPTCHA_ENTERPRISE_SITE_KEY || '').trim(),
        recaptchaApiKey: (process.env.RECAPTCHA_ENTERPRISE_API_KEY || '').trim() || undefined,
        recaptchaAccessToken: (process.env.RECAPTCHA_ENTERPRISE_ACCESS_TOKEN || '').trim() || undefined,
        recaptchaMinScore: readFloatEnv('RECAPTCHA_MIN_SCORE', 0.5, 0, 1),
        recaptchaTimeoutMs: readIntEnv('RECAPTCHA_TIMEOUT_MS', 5000, 1000, 15000),
      },
    });

    if (!assessment.ok || assessment.score === null) {
      await recordAuditBestEffort({
        emailHash,
        deviceFingerprintHash,
        ipHash,
        flow: input.flow,
        decision: 'challenged',
        reasonCode: assessment.errorCode || 'ADDITIONAL_CHALLENGE_FAILED',
        recaptchaScore: assessment.score,
        recaptchaReasons: assessment.reasons,
      });
      return {
        ok: false,
        statusCode: 403,
        code: 'ADDITIONAL_CHALLENGE_REQUIRED',
        challengeRequired: true,
        challengeType: risk.challengeType || 'recaptcha_high_score_or_mfa',
        error: 'Verificação adicional de segurança não aprovada para este dispositivo.',
      };
    }
    recaptchaScore = assessment.score;
  }

  const riskFlags =
    risk.deviceOtherAccounts > 0 ? [`multi_account_device:${risk.deviceOtherAccounts}`] : [];
  const trustStatus: 'trusted' | 'suspicious' | 'challenged' =
    risk.action === 'challenge'
      ? 'challenged'
      : risk.deviceOtherAccounts > 0
        ? 'suspicious'
        : 'trusted';

  return {
    ok: true,
    emailHash,
    deviceFingerprintHash,
    ipHash,
    eligibleForFreeLive: input.flow === 'signup' && risk.deviceOtherAccounts === 0,
    deviceOtherAccounts: risk.deviceOtherAccounts,
    trustStatus,
    riskFlags,
    recaptchaScore,
  };
}

/**
 * Registra o vínculo seguro (somente hashes) em `user_devices`, `signup_email_fingerprints`,
 * `app_accounts.device_fingerprint_hash` e `signup_validation_audit` após cadastro/login bem-sucedido.
 */
export async function recordAuthDeviceBindingAsync(params: {
  userId: string;
  flow: AuthValidationFlow;
  emailHash: string;
  deviceFingerprintHash: string | null;
  ipHash: string;
  trustStatus: 'trusted' | 'suspicious' | 'challenged';
  riskFlags: string[];
  recaptchaScore: number | null;
  eligibleForFreeLive?: boolean;
  scope?: string;
}): Promise<void> {
  if (params.scope && params.scope !== 'prod') return;
  const supabase = getServerSupabaseClient();
  if (!supabase) return;

  try {
    if (params.flow === 'signup') {
      await supabase.from('signup_email_fingerprints').upsert(
        {
          email_hash: params.emailHash,
          account_id: params.userId,
          device_fingerprint_hash: params.deviceFingerprintHash,
          free_live_claimed: params.eligibleForFreeLive ?? true,
          last_recaptcha_score: params.recaptchaScore,
          last_seen_at: new Date().toISOString(),
        },
        { onConflict: 'email_hash' },
      );
    }

    if (params.deviceFingerprintHash) {
      if (params.flow === 'signup') {
        await supabase
          .from('app_accounts')
          .update({ device_fingerprint_hash: params.deviceFingerprintHash })
          .eq('id', params.userId);
      }

      const { data: existing } = await supabase
        .from('user_devices')
        .select('id, signup_count, login_count')
        .eq('device_fingerprint_hash', params.deviceFingerprintHash)
        .eq('email_hash', params.emailHash)
        .maybeSingle();

      if (existing?.id) {
        await supabase
          .from('user_devices')
          .update({
            user_id: params.userId,
            last_ip_hash: params.ipHash,
            trust_status: params.trustStatus,
            risk_flags: params.riskFlags,
            signup_count:
              params.flow === 'signup'
                ? Number(existing.signup_count ?? 0) + 1
                : existing.signup_count,
            login_count:
              params.flow === 'login'
                ? Number(existing.login_count ?? 0) + 1
                : existing.login_count,
            last_seen_at: new Date().toISOString(),
          })
          .eq('id', existing.id);
      } else {
        await supabase.from('user_devices').insert({
          device_fingerprint_hash: params.deviceFingerprintHash,
          email_hash: params.emailHash,
          user_id: params.userId,
          trust_status: params.trustStatus,
          risk_flags: params.riskFlags,
          last_ip_hash: params.ipHash,
          signup_count: params.flow === 'signup' ? 1 : 0,
          login_count: params.flow === 'login' ? 1 : 0,
        });
      }
    }

    await recordAuditBestEffort({
      emailHash: params.emailHash,
      deviceFingerprintHash: params.deviceFingerprintHash,
      ipHash: params.ipHash,
      flow: params.flow,
      decision: 'allowed',
      reasonCode: params.flow === 'signup' ? 'ACCOUNT_REGISTERED' : 'ACCOUNT_LOGGED_IN',
      recaptchaScore: params.recaptchaScore,
      recaptchaReasons: [],
    });
  } catch {
    // Registro de telemetria/vínculo não deve interromper sessão já autenticada
  }
}

async function recordAuditBestEffort(entry: {
  emailHash: string | null;
  deviceFingerprintHash: string | null;
  ipHash: string;
  flow: AuthValidationFlow;
  decision: 'allowed' | 'challenged' | 'blocked' | 'error';
  reasonCode: string;
  recaptchaScore: number | null;
  recaptchaReasons: string[];
}): Promise<void> {
  const supabase = getServerSupabaseClient();
  if (!supabase) return;
  try {
    await supabase.from('signup_validation_audit').insert({
      email_hash: entry.emailHash,
      device_fingerprint_hash: entry.deviceFingerprintHash,
      ip_hash: entry.ipHash,
      flow: entry.flow,
      decision: entry.decision,
      reason_code: entry.reasonCode,
      recaptcha_score: entry.recaptchaScore,
      recaptcha_reasons: entry.recaptchaReasons,
      mode: 'backend_api',
    });
  } catch {
    // Best effort
  }
}
