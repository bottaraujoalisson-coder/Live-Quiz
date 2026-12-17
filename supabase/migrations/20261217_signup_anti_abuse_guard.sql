-- =============================================================================
-- MIGRAÇÃO: PROTEÇÃO ANTI-ABUSO DE CADASTROS / BENEFÍCIO DE LIVE GRÁTIS
-- Inclui:
--   1. Tabela `public.disposable_email_domains` populada (+ triggers em
--      `public.app_accounts` e `auth.users`).
--   2. Armazenamento de hashes com `pgcrypto` (HMAC-SHA-256 + bcrypt/gen_salt)
--      para e-mails normalizados, fingerprints, tokens de convite e OTPs.
--   3. Tabela `public.user_devices` + coluna `device_fingerprint_hash` em
--      `public.app_accounts` + RPC de validação conjunta (email_hash + device).
--   4. Rate limiting atômico por IP (`public.signup_ip_rate_limits`) e
--      auditoria sem PII (`public.signup_validation_audit`).
-- Idempotente. RLS estrito para `service_role`.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- 1. BLACKLIST DE DOMÍNIOS DE E-MAIL DESCARTÁVEL (public.disposable_email_domains)
CREATE TABLE IF NOT EXISTS public.disposable_email_domains (
  domain text PRIMARY KEY CHECK (domain = lower(trim(domain)) AND length(domain) >= 3),
  source text NOT NULL DEFAULT 'seed',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_disposable_email_domains_active
  ON public.disposable_email_domains (domain)
  WHERE active = true;

ALTER TABLE public.disposable_email_domains ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role only disposable_email_domains" ON public.disposable_email_domains;
CREATE POLICY "Service role only disposable_email_domains"
  ON public.disposable_email_domains FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

INSERT INTO public.disposable_email_domains (domain, source) VALUES
  ('10minutemail.com', 'seed'),
  ('10minutemail.net', 'seed'),
  ('10minutemail.org', 'seed'),
  ('10minutemail.co.za', 'seed'),
  ('10minemail.com', 'seed'),
  ('10mail.org', 'seed'),
  ('20minutemail.com', 'seed'),
  ('20minutemail.it', 'seed'),
  ('33mail.com', 'seed'),
  ('anonaddy.me', 'seed'),
  ('anonbox.net', 'seed'),
  ('binkmail.com', 'seed'),
  ('bobmail.info', 'seed'),
  ('burnermail.io', 'seed'),
  ('byom.de', 'seed'),
  ('chammy.info', 'seed'),
  ('crazymailing.com', 'seed'),
  ('deadaddress.com', 'seed'),
  ('despam.it', 'seed'),
  ('discard.email', 'seed'),
  ('discardmail.com', 'seed'),
  ('discardmail.de', 'seed'),
  ('dispomail.eu', 'seed'),
  ('disposable.com', 'seed'),
  ('disposableaddress.com', 'seed'),
  ('disposableemailaddresses.com', 'seed'),
  ('disposableinbox.com', 'seed'),
  ('dispostable.com', 'seed'),
  ('dodgeit.com', 'seed'),
  ('dodgit.com', 'seed'),
  ('dontreg.com', 'seed'),
  ('dropmail.me', 'seed'),
  ('dump-email.info', 'seed'),
  ('dumpmail.de', 'seed'),
  ('e4ward.com', 'seed'),
  ('email-fake.com', 'seed'),
  ('emailfake.com', 'seed'),
  ('emailigo.de', 'seed'),
  ('emailondeck.com', 'seed'),
  ('emailtemporanea.com', 'seed'),
  ('emailtemporario.com.br', 'seed'),
  ('emailthe.net', 'seed'),
  ('emltmp.com', 'seed'),
  ('fakemail.net', 'seed'),
  ('fakemailgenerator.com', 'seed'),
  ('fakeinbox.com', 'seed'),
  ('fakeinformation.com', 'seed'),
  ('filzmail.com', 'seed'),
  ('fivemail.de', 'seed'),
  ('frapmail.com', 'seed'),
  ('garbagemail.org', 'seed'),
  ('getairmail.com', 'seed'),
  ('getnada.com', 'seed'),
  ('getonemail.com', 'seed'),
  ('gishpuppy.com', 'seed'),
  ('grr.la', 'seed'),
  ('guerrillamail.biz', 'seed'),
  ('guerrillamail.com', 'seed'),
  ('guerrillamail.de', 'seed'),
  ('guerrillamail.info', 'seed'),
  ('guerrillamail.net', 'seed'),
  ('guerrillamail.org', 'seed'),
  ('guerrillamailblock.com', 'seed'),
  ('harakirimail.com', 'seed'),
  ('hatespam.org', 'seed'),
  ('hidemail.de', 'seed'),
  ('hmamail.com', 'seed'),
  ('imgof.com', 'seed'),
  ('inboxalias.com', 'seed'),
  ('inboxbear.com', 'seed'),
  ('inboxkitten.com', 'seed'),
  ('incognitomail.com', 'seed'),
  ('incognitomail.net', 'seed'),
  ('incognitomail.org', 'seed'),
  ('instant-mail.de', 'seed'),
  ('instantemailaddress.com', 'seed'),
  ('jetable.com', 'seed'),
  ('jetable.fr.nf', 'seed'),
  ('jetable.net', 'seed'),
  ('jetable.org', 'seed'),
  ('junk1e.com', 'seed'),
  ('kasmail.com', 'seed'),
  ('klzlk.com', 'seed'),
  ('koszmail.pl', 'seed'),
  ('kurzepost.de', 'seed'),
  ('lifebyfood.com', 'seed'),
  ('linshi-email.com', 'seed'),
  ('litedrop.com', 'seed'),
  ('mail-temporaire.fr', 'seed'),
  ('mail.tm', 'seed'),
  ('mail.gw', 'seed'),
  ('mailcatch.com', 'seed'),
  ('maildrop.cc', 'seed'),
  ('maileater.com', 'seed'),
  ('mailexpire.com', 'seed'),
  ('mailforspam.com', 'seed'),
  ('mailfreeonline.com', 'seed'),
  ('mailimate.com', 'seed'),
  ('mailin8r.com', 'seed'),
  ('mailinator.com', 'seed'),
  ('mailinator.net', 'seed'),
  ('mailinator.org', 'seed'),
  ('mailinator2.com', 'seed'),
  ('mailincubator.com', 'seed'),
  ('mailismagic.com', 'seed'),
  ('mailme.lv', 'seed'),
  ('mailmetrash.com', 'seed'),
  ('mailmoat.com', 'seed'),
  ('mailnator.com', 'seed'),
  ('mailnesia.com', 'seed'),
  ('mailnull.com', 'seed'),
  ('mailpoof.com', 'seed'),
  ('mailsac.com', 'seed'),
  ('mailscrap.com', 'seed'),
  ('mailshell.com', 'seed'),
  ('mailsiphon.com', 'seed'),
  ('mailtemp.info', 'seed'),
  ('mailtothis.com', 'seed'),
  ('mailzilla.com', 'seed'),
  ('meltmail.com', 'seed'),
  ('mintemail.com', 'seed'),
  ('minutemail.com', 'seed'),
  ('moakt.cc', 'seed'),
  ('moakt.co', 'seed'),
  ('moakt.com', 'seed'),
  ('moakt.ws', 'seed'),
  ('mohmal.com', 'seed'),
  ('mohmal.im', 'seed'),
  ('mohmal.in', 'seed'),
  ('mohmal.tech', 'seed'),
  ('mt2014.com', 'seed'),
  ('mt2015.com', 'seed'),
  ('mytemp.email', 'seed'),
  ('mytrashmail.com', 'seed'),
  ('nada.email', 'seed'),
  ('nada.ltd', 'seed'),
  ('neomailbox.com', 'seed'),
  ('nervmich.net', 'seed'),
  ('no-spam.ws', 'seed'),
  ('nobulk.com', 'seed'),
  ('noclickemail.com', 'seed'),
  ('nogmailspam.info', 'seed'),
  ('nomail.xl.cx', 'seed'),
  ('nomail2me.com', 'seed'),
  ('nospam.ze.tc', 'seed'),
  ('nospamfor.us', 'seed'),
  ('nowmymail.com', 'seed'),
  ('objectmail.com', 'seed'),
  ('obobbo.com', 'seed'),
  ('oneoffemail.com', 'seed'),
  ('onewaymail.com', 'seed'),
  ('owlpic.com', 'seed'),
  ('pokemail.net', 'seed'),
  ('proxymail.eu', 'seed'),
  ('putthisinyourspamdatabase.com', 'seed'),
  ('quickinbox.com', 'seed'),
  ('rcpt.at', 'seed'),
  ('recode.me', 'seed'),
  ('recursor.net', 'seed'),
  ('rhyta.com', 'seed'),
  ('rmqkr.net', 'seed'),
  ('rtrtr.com', 'seed'),
  ('s0ny.net', 'seed'),
  ('safe-mail.net', 'seed'),
  ('safetymail.info', 'seed'),
  ('sandelf.de', 'seed'),
  ('saynotospams.com', 'seed'),
  ('selfdestructingmail.com', 'seed'),
  ('sendspamhere.com', 'seed'),
  ('sharklasers.com', 'seed'),
  ('shieldemail.com', 'seed'),
  ('shiftmail.com', 'seed'),
  ('shortmail.net', 'seed'),
  ('sibmail.com', 'seed'),
  ('skeefmail.com', 'seed'),
  ('slaskpost.se', 'seed'),
  ('slopsbox.com', 'seed'),
  ('smashmail.de', 'seed'),
  ('smellfear.com', 'seed'),
  ('snakemail.com', 'seed'),
  ('sneakemail.com', 'seed'),
  ('sogetthis.com', 'seed'),
  ('soodonims.com', 'seed'),
  ('spam.la', 'seed'),
  ('spam4.me', 'seed'),
  ('spamavert.com', 'seed'),
  ('spambob.com', 'seed'),
  ('spambog.com', 'seed'),
  ('spambog.de', 'seed'),
  ('spambog.ru', 'seed'),
  ('spambox.us', 'seed'),
  ('spamcero.com', 'seed'),
  ('spamcorptastic.com', 'seed'),
  ('spamcowboy.com', 'seed'),
  ('spamday.com', 'seed'),
  ('spamex.com', 'seed'),
  ('spamfree24.org', 'seed'),
  ('spamgourmet.com', 'seed'),
  ('spamherelots.com', 'seed'),
  ('spamhereplease.com', 'seed'),
  ('spamhole.com', 'seed'),
  ('spamify.com', 'seed'),
  ('spaminator.de', 'seed'),
  ('spamkill.info', 'seed'),
  ('spaml.com', 'seed'),
  ('spammotel.com', 'seed'),
  ('spamobox.com', 'seed'),
  ('spamoff.de', 'seed'),
  ('spamslicer.com', 'seed'),
  ('spamspot.com', 'seed'),
  ('spamthis.co.uk', 'seed'),
  ('spamtrail.com', 'seed'),
  ('speed.1s.fr', 'seed'),
  ('supergreatmail.com', 'seed'),
  ('supermailer.jp', 'seed'),
  ('suremail.info', 'seed'),
  ('teleworm.us', 'seed'),
  ('temp-mail.io', 'seed'),
  ('temp-mail.org', 'seed'),
  ('temp-mail.ru', 'seed'),
  ('tempail.com', 'seed'),
  ('tempalias.com', 'seed'),
  ('tempe-mail.com', 'seed'),
  ('tempemail.biz', 'seed'),
  ('tempemail.co.za', 'seed'),
  ('tempemail.com', 'seed'),
  ('tempemail.net', 'seed'),
  ('tempinbox.co.uk', 'seed'),
  ('tempinbox.com', 'seed'),
  ('tempmail.com', 'seed'),
  ('tempmail.de', 'seed'),
  ('tempmail.dev', 'seed'),
  ('tempmail.eu', 'seed'),
  ('tempmail.it', 'seed'),
  ('tempmail.net', 'seed'),
  ('tempmail.org', 'seed'),
  ('tempmail.plus', 'seed'),
  ('tempmail.us', 'seed'),
  ('tempmail2.com', 'seed'),
  ('tempmailaddress.com', 'seed'),
  ('tempmailer.com', 'seed'),
  ('tempmailer.de', 'seed'),
  ('tempmailo.com', 'seed'),
  ('tempomail.fr', 'seed'),
  ('temporaryemail.net', 'seed'),
  ('temporaryemail.us', 'seed'),
  ('temporaryforwarding.com', 'seed'),
  ('temporaryinbox.com', 'seed'),
  ('temporarymailaddress.com', 'seed'),
  ('tempr.email', 'seed'),
  ('thankyou2010.com', 'seed'),
  ('thisisnotmyrealemail.com', 'seed'),
  ('throwawayemailaddress.com', 'seed'),
  ('throwawaymail.com', 'seed'),
  ('tmail.ws', 'seed'),
  ('tmailinator.com', 'seed'),
  ('tmpmail.net', 'seed'),
  ('tmpmail.org', 'seed'),
  ('trash-amil.com', 'seed'),
  ('trash-mail.at', 'seed'),
  ('trash-mail.com', 'seed'),
  ('trash-mail.de', 'seed'),
  ('trash2009.com', 'seed'),
  ('trashdevil.com', 'seed'),
  ('trashdevil.de', 'seed'),
  ('trashemail.de', 'seed'),
  ('trashmail.at', 'seed'),
  ('trashmail.com', 'seed'),
  ('trashmail.de', 'seed'),
  ('trashmail.me', 'seed'),
  ('trashmail.net', 'seed'),
  ('trashmail.org', 'seed'),
  ('trashmail.ws', 'seed'),
  ('trashmailer.com', 'seed'),
  ('trashymail.com', 'seed'),
  ('trashymail.net', 'seed'),
  ('trbvm.com', 'seed'),
  ('turual.com', 'seed'),
  ('twinmail.de', 'seed'),
  ('tyldd.com', 'seed'),
  ('uggsrock.com', 'seed'),
  ('upliftnow.com', 'seed'),
  ('uplipht.com', 'seed'),
  ('venompen.com', 'seed'),
  ('veryrealemail.com', 'seed'),
  ('viditag.com', 'seed'),
  ('viewcastmedia.com', 'seed'),
  ('vomoto.com', 'seed'),
  ('wegwerfadresse.de', 'seed'),
  ('wegwerfemail.com', 'seed'),
  ('wegwerfemail.de', 'seed'),
  ('wegwerfmail.de', 'seed'),
  ('wegwerfmail.net', 'seed'),
  ('wegwerfmail.org', 'seed'),
  ('wh4f.org', 'seed'),
  ('whyspam.me', 'seed'),
  ('willselfdestruct.com', 'seed'),
  ('wuzup.net', 'seed'),
  ('wuzupmail.net', 'seed'),
  ('yopmail.com', 'seed'),
  ('yopmail.fr', 'seed'),
  ('yopmail.net', 'seed'),
  ('yuurok.com', 'seed'),
  ('zehnminuten.de', 'seed'),
  ('zehnminutenmail.de', 'seed'),
  ('zippymail.info', 'seed'),
  ('zoaxe.com', 'seed'),
  ('zoemail.org', 'seed')
ON CONFLICT (domain) DO NOTHING;

-- 2. FUNÇÃO E TRIGGERS POSTGRESQL PARA BLOQUEIO DE E-MAIL DESCARTÁVEL NO CADASTRO
CREATE OR REPLACE FUNCTION public.fn_reject_disposable_email_domain()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email text;
  v_domain text;
  v_labels text[];
  v_candidates text[] := ARRAY[]::text[];
  v_len integer;
  v_i integer;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.email IS NOT DISTINCT FROM OLD.email THEN
    RETURN NEW;
  END IF;

  v_email := lower(trim(COALESCE(NEW.email, '')));
  IF v_email = '' OR position('@' IN v_email) = 0 THEN
    RETURN NEW;
  END IF;

  v_domain := trim(both '.' FROM lower(trim(split_part(v_email, '@', 2))));
  IF v_domain = '' THEN
    RETURN NEW;
  END IF;

  v_labels := string_to_array(v_domain, '.');
  v_len := COALESCE(array_length(v_labels, 1), 0);

  IF v_len < 2 THEN
    v_candidates := ARRAY[v_domain];
  ELSE
    FOR v_i IN 1..(v_len - 1) LOOP
      v_candidates := array_append(
        v_candidates,
        array_to_string(v_labels[v_i:v_len], '.')
      );
    END LOOP;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.disposable_email_domains d
    WHERE d.active = true
      AND d.domain = ANY(v_candidates)
  ) THEN
    RAISE EXCEPTION 'E-mails temporários ou descartáveis não são permitidos (%).', v_domain
      USING ERRCODE = 'check_violation',
            HINT = 'DISPOSABLE_EMAIL_BLOCKED';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_reject_disposable_email_domain()
  FROM PUBLIC, anon, authenticated;

-- Trigger na tabela de contas da aplicação (public.app_accounts)
DROP TRIGGER IF EXISTS trg_app_accounts_reject_disposable_email ON public.app_accounts;
CREATE TRIGGER trg_app_accounts_reject_disposable_email
  BEFORE INSERT OR UPDATE OF email ON public.app_accounts
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_reject_disposable_email_domain();

-- Trigger na tabela nativa do Supabase Auth (auth.users)
DROP TRIGGER IF EXISTS trg_auth_users_reject_disposable_email ON auth.users;
CREATE TRIGGER trg_auth_users_reject_disposable_email
  BEFORE INSERT OR UPDATE OF email ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_reject_disposable_email_domain();

-- 3. COLUNA `device_fingerprint_hash` EM `public.app_accounts`
ALTER TABLE public.app_accounts
  ADD COLUMN IF NOT EXISTS device_fingerprint_hash text NULL;

ALTER TABLE public.app_accounts
  DROP CONSTRAINT IF EXISTS chk_app_accounts_device_fingerprint_hash;
ALTER TABLE public.app_accounts
  ADD CONSTRAINT chk_app_accounts_device_fingerprint_hash
  CHECK (device_fingerprint_hash IS NULL OR device_fingerprint_hash ~ '^[0-9a-f]{64}$');

CREATE INDEX IF NOT EXISTS idx_app_accounts_device_fingerprint_hash
  ON public.app_accounts (device_fingerprint_hash)
  WHERE device_fingerprint_hash IS NOT NULL;

-- 4. IDENTIFICAÇÃO ANONIMIZADA DE E-MAILS NORMALIZADOS (APENAS HASH — SEM PII)
CREATE TABLE IF NOT EXISTS public.signup_email_fingerprints (
  email_hash text PRIMARY KEY CHECK (email_hash ~ '^[0-9a-f]{64}$'),
  account_id text NULL,
  device_fingerprint_hash text NULL CHECK (device_fingerprint_hash IS NULL OR device_fingerprint_hash ~ '^[0-9a-f]{64}$'),
  free_live_claimed boolean NOT NULL DEFAULT true,
  last_recaptcha_score numeric(3, 2) NULL CHECK (last_recaptcha_score >= 0 AND last_recaptcha_score <= 1),
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_signup_email_fingerprints_account_id
  ON public.signup_email_fingerprints (account_id)
  WHERE account_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_signup_email_fingerprints_device_hash
  ON public.signup_email_fingerprints (device_fingerprint_hash)
  WHERE device_fingerprint_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_signup_email_fingerprints_first_seen
  ON public.signup_email_fingerprints (first_seen_at DESC);

ALTER TABLE public.signup_email_fingerprints ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role only signup_email_fingerprints" ON public.signup_email_fingerprints;
CREATE POLICY "Service role only signup_email_fingerprints"
  ON public.signup_email_fingerprints FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 5. TABELA DE DISPOSITIVOS ASSOCIADOS A USUÁRIOS (public.user_devices)
-- Armazena exclusivamente hashes criptográficos (device_fingerprint_hash, email_hash, last_ip_hash)
CREATE TABLE IF NOT EXISTS public.user_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  device_fingerprint_hash text NOT NULL CHECK (device_fingerprint_hash ~ '^[0-9a-f]{64}$'),
  email_hash text NOT NULL CHECK (email_hash ~ '^[0-9a-f]{64}$'),
  user_id text NULL,
  trust_status text NOT NULL DEFAULT 'trusted' CHECK (trust_status IN ('trusted', 'suspicious', 'challenged', 'blocked')),
  risk_flags text[] NOT NULL DEFAULT ARRAY[]::text[],
  last_ip_hash text NULL CHECK (last_ip_hash IS NULL OR last_ip_hash ~ '^[0-9a-f]{64}$'),
  signup_count integer NOT NULL DEFAULT 1 CHECK (signup_count >= 0),
  login_count integer NOT NULL DEFAULT 0 CHECK (login_count >= 0),
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_user_devices_device_email UNIQUE (device_fingerprint_hash, email_hash)
);

CREATE INDEX IF NOT EXISTS idx_user_devices_fingerprint_hash
  ON public.user_devices (device_fingerprint_hash, last_seen_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_devices_email_hash
  ON public.user_devices (email_hash, last_seen_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_devices_user_id
  ON public.user_devices (user_id)
  WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_user_devices_blocked
  ON public.user_devices (device_fingerprint_hash)
  WHERE trust_status = 'blocked';

ALTER TABLE public.user_devices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role only user_devices" ON public.user_devices;
CREATE POLICY "Service role only user_devices"
  ON public.user_devices FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 6. ARMAZENAMENTO SEGURO DE DADOS SENSÍVEIS ADICIONAIS (CONVITES, OTP, MFA) VIA pgcrypto
-- Nunca armazena o segredo em texto plano — apenas bcrypt com salt aleatório (`gen_salt('bf', 10)`).
CREATE TABLE IF NOT EXISTS public.sensitive_validation_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_type text NOT NULL CHECK (token_type IN ('invite', 'otp', 'mfa_challenge', 'custom_identifier')),
  subject_hash text NOT NULL CHECK (subject_hash ~ '^[0-9a-f]{64}$'),
  secret_hash text NOT NULL CHECK (length(secret_hash) >= 40),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts integer NOT NULL DEFAULT 5 CHECK (max_attempts >= 1),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sensitive_validation_tokens_subject
  ON public.sensitive_validation_tokens (subject_hash, token_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_sensitive_validation_tokens_active
  ON public.sensitive_validation_tokens (expires_at)
  WHERE consumed_at IS NULL;

ALTER TABLE public.sensitive_validation_tokens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role only sensitive_validation_tokens" ON public.sensitive_validation_tokens;
CREATE POLICY "Service role only sensitive_validation_tokens"
  ON public.sensitive_validation_tokens FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 7. CONTROLE DISTRIBUÍDO DE RATE LIMIT POR IP (APENAS IP HASH — SEM PII)
CREATE TABLE IF NOT EXISTS public.signup_ip_rate_limits (
  ip_hash text PRIMARY KEY CHECK (ip_hash ~ '^[0-9a-f]{64}$'),
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  window_started_at timestamptz NOT NULL DEFAULT now(),
  blocked_until timestamptz NULL,
  total_blocks integer NOT NULL DEFAULT 0 CHECK (total_blocks >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_signup_ip_rate_limits_blocked_until
  ON public.signup_ip_rate_limits (blocked_until)
  WHERE blocked_until IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_signup_ip_rate_limits_updated_at
  ON public.signup_ip_rate_limits (updated_at DESC);

ALTER TABLE public.signup_ip_rate_limits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role only signup_ip_rate_limits" ON public.signup_ip_rate_limits;
CREATE POLICY "Service role only signup_ip_rate_limits"
  ON public.signup_ip_rate_limits FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 8. AUDITORIA DE SEGURANÇA (ZERO PII EM TEXTO PURO)
CREATE TABLE IF NOT EXISTS public.signup_validation_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email_hash text NULL CHECK (email_hash IS NULL OR email_hash ~ '^[0-9a-f]{64}$'),
  device_fingerprint_hash text NULL CHECK (device_fingerprint_hash IS NULL OR device_fingerprint_hash ~ '^[0-9a-f]{64}$'),
  ip_hash text NOT NULL CHECK (ip_hash ~ '^[0-9a-f]{64}$'),
  flow text NOT NULL DEFAULT 'signup' CHECK (flow IN ('signup', 'login')),
  decision text NOT NULL CHECK (decision IN ('allowed', 'challenged', 'blocked', 'error')),
  reason_code text NOT NULL,
  recaptcha_score numeric(3, 2) NULL CHECK (recaptcha_score IS NULL OR (recaptcha_score >= 0 AND recaptcha_score <= 1)),
  recaptcha_reasons text[] NOT NULL DEFAULT ARRAY[]::text[],
  mode text NOT NULL DEFAULT 'validate_only',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_signup_validation_audit_created_at
  ON public.signup_validation_audit (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_signup_validation_audit_ip_hash
  ON public.signup_validation_audit (ip_hash, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_signup_validation_audit_email_hash
  ON public.signup_validation_audit (email_hash, created_at DESC)
  WHERE email_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_signup_validation_audit_device_hash
  ON public.signup_validation_audit (device_fingerprint_hash, created_at DESC)
  WHERE device_fingerprint_hash IS NOT NULL;

ALTER TABLE public.signup_validation_audit ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role only signup_validation_audit" ON public.signup_validation_audit;
CREATE POLICY "Service role only signup_validation_audit"
  ON public.signup_validation_audit FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 9. RPCs DE SEGURANÇA (EXCLUSIVO service_role)

-- 9.1 Rate Limit Atômico por IP
CREATE OR REPLACE FUNCTION public.rpc_check_and_increment_signup_rate_limit(
  p_ip_hash TEXT,
  p_max_attempts INTEGER DEFAULT 5,
  p_window_seconds INTEGER DEFAULT 900,
  p_block_seconds INTEGER DEFAULT 1800
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now timestamptz := now();
  v_row public.signup_ip_rate_limits%ROWTYPE;
  v_window_end timestamptz;
  v_next_count integer;
  v_blocked_until timestamptz;
  v_retry_after integer;
BEGIN
  IF p_ip_hash IS NULL OR p_ip_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Invalid ip_hash format';
  END IF;

  IF p_max_attempts < 1 OR p_window_seconds < 1 OR p_block_seconds < 1 THEN
    RAISE EXCEPTION 'Rate limit parameters must be positive integers';
  END IF;

  INSERT INTO public.signup_ip_rate_limits (ip_hash, attempt_count, window_started_at, updated_at)
  VALUES (p_ip_hash, 0, v_now, v_now)
  ON CONFLICT (ip_hash) DO NOTHING;

  SELECT *
  INTO v_row
  FROM public.signup_ip_rate_limits
  WHERE ip_hash = p_ip_hash
  FOR UPDATE;

  IF v_row.blocked_until IS NOT NULL AND v_row.blocked_until > v_now THEN
    v_retry_after := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_row.blocked_until - v_now)))::integer);
    RETURN jsonb_build_object(
      'allowed', false,
      'attempts', v_row.attempt_count,
      'remaining', 0,
      'retry_after_seconds', v_retry_after,
      'reset_at', v_row.blocked_until
    );
  END IF;

  v_window_end := v_row.window_started_at + make_interval(secs => p_window_seconds);

  IF v_window_end <= v_now OR (v_row.blocked_until IS NOT NULL AND v_row.blocked_until <= v_now) THEN
    UPDATE public.signup_ip_rate_limits
    SET attempt_count = 1,
        window_started_at = v_now,
        blocked_until = NULL,
        updated_at = v_now
    WHERE ip_hash = p_ip_hash;

    RETURN jsonb_build_object(
      'allowed', true,
      'attempts', 1,
      'remaining', GREATEST(0, p_max_attempts - 1),
      'retry_after_seconds', 0,
      'reset_at', v_now + make_interval(secs => p_window_seconds)
    );
  END IF;

  v_next_count := v_row.attempt_count + 1;

  IF v_next_count > p_max_attempts THEN
    v_blocked_until := v_now + make_interval(secs => p_block_seconds);

    UPDATE public.signup_ip_rate_limits
    SET attempt_count = v_next_count,
        blocked_until = v_blocked_until,
        total_blocks = v_row.total_blocks + 1,
        updated_at = v_now
    WHERE ip_hash = p_ip_hash;

    RETURN jsonb_build_object(
      'allowed', false,
      'attempts', v_next_count,
      'remaining', 0,
      'retry_after_seconds', p_block_seconds,
      'reset_at', v_blocked_until
    );
  END IF;

  UPDATE public.signup_ip_rate_limits
  SET attempt_count = v_next_count,
      updated_at = v_now
  WHERE ip_hash = p_ip_hash;

  RETURN jsonb_build_object(
    'allowed', true,
    'attempts', v_next_count,
    'remaining', GREATEST(0, p_max_attempts - v_next_count),
    'retry_after_seconds', 0,
    'reset_at', v_window_end
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_check_and_increment_signup_rate_limit(TEXT, INTEGER, INTEGER, INTEGER)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_check_and_increment_signup_rate_limit(TEXT, INTEGER, INTEGER, INTEGER)
  TO service_role;

-- 9.2 Verificação de Domínio Descartável (exato + subdomínios)
CREATE OR REPLACE FUNCTION public.rpc_is_disposable_email_domain(
  p_candidates TEXT[]
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.disposable_email_domains d
    WHERE d.active = true
      AND d.domain = ANY(p_candidates)
  );
$$;

REVOKE ALL ON FUNCTION public.rpc_is_disposable_email_domain(TEXT[])
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_is_disposable_email_domain(TEXT[])
  TO service_role;

-- 9.3 Validação Conjunta `email_hash` + `device_fingerprint_hash` (multi-conta / desafio / bloqueio)
CREATE OR REPLACE FUNCTION public.rpc_evaluate_device_email_risk(
  p_email_hash TEXT,
  p_device_fingerprint_hash TEXT,
  p_flow TEXT DEFAULT 'signup',
  p_challenge_threshold INTEGER DEFAULT 1,
  p_block_threshold INTEGER DEFAULT 2
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email_claimed boolean := false;
  v_device_blocked boolean := false;
  v_is_known_pair boolean := false;
  v_other_accounts integer := 0;
BEGIN
  IF p_email_hash IS NULL OR p_email_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Invalid email_hash format';
  END IF;

  IF p_device_fingerprint_hash IS NOT NULL AND p_device_fingerprint_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Invalid device_fingerprint_hash format';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.signup_email_fingerprints f
    WHERE f.email_hash = p_email_hash
  ) INTO v_email_claimed;

  IF p_device_fingerprint_hash IS NULL THEN
    IF p_flow = 'signup' AND v_email_claimed THEN
      RETURN jsonb_build_object(
        'action', 'block',
        'reason_code', 'EMAIL_HASH_ALREADY_USED',
        'email_already_claimed', true,
        'is_known_pair', false,
        'device_other_accounts', 0,
        'challenge_type', NULL
      );
    END IF;

    RETURN jsonb_build_object(
      'action', 'allow',
      'reason_code', 'OK',
      'email_already_claimed', v_email_claimed,
      'is_known_pair', false,
      'device_other_accounts', 0,
      'challenge_type', NULL
    );
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.user_devices ud
    WHERE ud.device_fingerprint_hash = p_device_fingerprint_hash
      AND ud.trust_status = 'blocked'
  ) INTO v_device_blocked;

  IF v_device_blocked THEN
    RETURN jsonb_build_object(
      'action', 'block',
      'reason_code', 'DEVICE_BLOCKED',
      'email_already_claimed', v_email_claimed,
      'is_known_pair', false,
      'device_other_accounts', 0,
      'challenge_type', NULL
    );
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.user_devices ud
    WHERE ud.device_fingerprint_hash = p_device_fingerprint_hash
      AND ud.email_hash = p_email_hash
  ) INTO v_is_known_pair;

  SELECT COUNT(DISTINCT ud.email_hash)::integer
  INTO v_other_accounts
  FROM public.user_devices ud
  WHERE ud.device_fingerprint_hash = p_device_fingerprint_hash
    AND ud.email_hash <> p_email_hash;

  -- Fluxo de cadastro
  IF p_flow = 'signup' THEN
    IF v_email_claimed THEN
      RETURN jsonb_build_object(
        'action', 'block',
        'reason_code', 'EMAIL_HASH_ALREADY_USED',
        'email_already_claimed', true,
        'is_known_pair', v_is_known_pair,
        'device_other_accounts', v_other_accounts,
        'challenge_type', NULL
      );
    END IF;

    IF v_other_accounts >= GREATEST(1, p_block_threshold) THEN
      RETURN jsonb_build_object(
        'action', 'block',
        'reason_code', 'DEVICE_MULTI_ACCOUNT_BLOCKED',
        'email_already_claimed', false,
        'is_known_pair', v_is_known_pair,
        'device_other_accounts', v_other_accounts,
        'challenge_type', NULL
      );
    END IF;

    IF v_other_accounts >= GREATEST(1, p_challenge_threshold) THEN
      RETURN jsonb_build_object(
        'action', 'challenge',
        'reason_code', 'DEVICE_MULTI_ACCOUNT_CHALLENGE',
        'email_already_claimed', false,
        'is_known_pair', v_is_known_pair,
        'device_other_accounts', v_other_accounts,
        'challenge_type', 'recaptcha_high_score_or_mfa'
      );
    END IF;

    RETURN jsonb_build_object(
      'action', 'allow',
      'reason_code', 'OK',
      'email_already_claimed', false,
      'is_known_pair', v_is_known_pair,
      'device_other_accounts', v_other_accounts,
      'challenge_type', NULL
    );
  END IF;

  -- Fluxo de login
  IF v_is_known_pair THEN
    RETURN jsonb_build_object(
      'action', 'allow',
      'reason_code', 'KNOWN_DEVICE_LOGIN',
      'email_already_claimed', v_email_claimed,
      'is_known_pair', true,
      'device_other_accounts', v_other_accounts,
      'challenge_type', NULL
    );
  END IF;

  IF v_other_accounts >= GREATEST(1, p_block_threshold) THEN
    RETURN jsonb_build_object(
      'action', 'challenge',
      'reason_code', 'LOGIN_MULTI_ACCOUNT_DEVICE_CHALLENGE',
      'email_already_claimed', v_email_claimed,
      'is_known_pair', false,
      'device_other_accounts', v_other_accounts,
      'challenge_type', 'recaptcha_or_mfa'
    );
  END IF;

  RETURN jsonb_build_object(
    'action', 'allow',
    'reason_code', 'NEW_DEVICE_LOGIN',
    'email_already_claimed', v_email_claimed,
    'is_known_pair', false,
    'device_other_accounts', v_other_accounts,
    'challenge_type', NULL
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_evaluate_device_email_risk(TEXT, TEXT, TEXT, INTEGER, INTEGER)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_evaluate_device_email_risk(TEXT, TEXT, TEXT, INTEGER, INTEGER)
  TO service_role;

-- 9.4 Helpers pgcrypto (HMAC-SHA-256 com salt + bcrypt/gen_salt para convites, OTPs e MFA)
CREATE OR REPLACE FUNCTION public.rpc_pgcrypto_sha256_salted(
  p_value TEXT,
  p_salt TEXT
)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  IF p_value IS NULL OR length(trim(p_value)) = 0 THEN
    RAISE EXCEPTION 'Value must not be empty';
  END IF;
  IF p_salt IS NULL OR length(trim(p_salt)) < 8 THEN
    RAISE EXCEPTION 'Salt/pepper must have at least 8 characters';
  END IF;
  RETURN encode(
    extensions.hmac(convert_to(p_value, 'UTF8'), convert_to(p_salt, 'UTF8'), 'sha256'),
    'hex'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_pgcrypto_sha256_salted(TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_pgcrypto_sha256_salted(TEXT, TEXT)
  TO service_role;

CREATE OR REPLACE FUNCTION public.rpc_create_sensitive_token(
  p_token_type TEXT,
  p_subject_hash TEXT,
  p_raw_secret TEXT,
  p_ttl_seconds INTEGER DEFAULT 600,
  p_max_attempts INTEGER DEFAULT 5
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF p_subject_hash IS NULL OR p_subject_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Invalid subject_hash format';
  END IF;
  IF p_raw_secret IS NULL OR length(p_raw_secret) < 4 THEN
    RAISE EXCEPTION 'Secret value is too short';
  END IF;
  IF p_ttl_seconds < 30 OR p_ttl_seconds > 2592000 THEN
    RAISE EXCEPTION 'TTL out of range';
  END IF;

  INSERT INTO public.sensitive_validation_tokens (
    token_type,
    subject_hash,
    secret_hash,
    max_attempts,
    expires_at
  ) VALUES (
    p_token_type,
    p_subject_hash,
    extensions.crypt(p_raw_secret, extensions.gen_salt('bf', 10)),
    GREATEST(1, LEAST(p_max_attempts, 20)),
    now() + make_interval(secs => p_ttl_seconds)
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_create_sensitive_token(TEXT, TEXT, TEXT, INTEGER, INTEGER)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_create_sensitive_token(TEXT, TEXT, TEXT, INTEGER, INTEGER)
  TO service_role;

CREATE OR REPLACE FUNCTION public.rpc_verify_sensitive_token(
  p_token_id UUID,
  p_raw_secret TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_row public.sensitive_validation_tokens%ROWTYPE;
  v_now timestamptz := now();
BEGIN
  SELECT *
  INTO v_row
  FROM public.sensitive_validation_tokens
  WHERE id = p_token_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'NOT_FOUND');
  END IF;

  IF v_row.consumed_at IS NOT NULL THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'ALREADY_CONSUMED');
  END IF;

  IF v_row.expires_at <= v_now THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'EXPIRED');
  END IF;

  IF v_row.attempts >= v_row.max_attempts THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'MAX_ATTEMPTS_EXCEEDED');
  END IF;

  IF extensions.crypt(COALESCE(p_raw_secret, ''), v_row.secret_hash) = v_row.secret_hash THEN
    UPDATE public.sensitive_validation_tokens
    SET consumed_at = v_now,
        attempts = v_row.attempts + 1
    WHERE id = p_token_id;

    RETURN jsonb_build_object(
      'valid', true,
      'reason', 'VERIFIED',
      'token_type', v_row.token_type,
      'subject_hash', v_row.subject_hash
    );
  END IF;

  UPDATE public.sensitive_validation_tokens
  SET attempts = v_row.attempts + 1
  WHERE id = p_token_id;

  RETURN jsonb_build_object(
    'valid', false,
    'reason', 'INVALID_SECRET',
    'attempts_remaining', GREATEST(0, v_row.max_attempts - (v_row.attempts + 1))
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_verify_sensitive_token(UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_verify_sensitive_token(UUID, TEXT)
  TO service_role;
