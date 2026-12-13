-- =============================================================================
-- LEVEL UP LIVE — SCHEMA COMPLETO SUPABASE POSTGRESQL (FONTE ÚNICA DE DADOS)
-- Cole e execute este script no SQL Editor do seu projeto Supabase:
-- https://supabase.com/dashboard/project/uhrzvwqhfpsfiyzrkenu/sql/new
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. TABELA DE PERGUNTAS DO QUIZ (public.quiz_questions)
CREATE TABLE IF NOT EXISTS public.quiz_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category text NOT NULL,
  question text NOT NULL,
  option_a text NOT NULL,
  option_b text NOT NULL,
  option_c text NOT NULL,
  correct_option smallint NOT NULL CHECK (correct_option IN (0, 1, 2)),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_quiz_questions_category
  ON public.quiz_questions (category);

CREATE INDEX IF NOT EXISTS idx_quiz_questions_created_at
  ON public.quiz_questions (created_at DESC);

ALTER TABLE public.quiz_questions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read quiz_questions" ON public.quiz_questions;
DROP POLICY IF EXISTS "Allow public insert quiz_questions" ON public.quiz_questions;
DROP POLICY IF EXISTS "Allow public update quiz_questions" ON public.quiz_questions;
DROP POLICY IF EXISTS "Allow public delete quiz_questions" ON public.quiz_questions;
DROP POLICY IF EXISTS "Service role only quiz_questions" ON public.quiz_questions;
CREATE POLICY "Service role only quiz_questions"
  ON public.quiz_questions FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 2. TABELA DE CONTAS DE USUÁRIOS, CONFIGURAÇÕES, TORRE 3D E MÉTRICAS (public.app_accounts)
CREATE TABLE IF NOT EXISTS public.app_accounts (
  id text PRIMARY KEY,
  email text NOT NULL UNIQUE CHECK (length(trim(email)) > 0),
  display_name text NOT NULL CHECK (length(trim(display_name)) >= 2),
  password_hash text NOT NULL CHECK (length(password_hash) > 0),
  tiktok_open_id text UNIQUE,
  avatar_url text,
  tiktok_binding jsonb,
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  metrics jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at bigint NOT NULL CHECK (created_at > 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_app_accounts_email
  ON public.app_accounts (email);

CREATE INDEX IF NOT EXISTS idx_app_accounts_tiktok_open_id
  ON public.app_accounts (tiktok_open_id);

CREATE INDEX IF NOT EXISTS idx_app_accounts_created_at_desc
  ON public.app_accounts (created_at DESC);

-- GARANTIA DE UNICIDADE EXCLUSIVA DE VINCULAÇÃO DE PERFIL TIKTOK NO BANCO DE DADOS
CREATE UNIQUE INDEX IF NOT EXISTS idx_app_accounts_unique_tiktok_username
  ON public.app_accounts (
    split_part(id, '::', 1),
    lower(trim(both '@' from COALESCE(tiktok_binding->>'username', '')))
  )
  WHERE tiktok_binding IS NOT NULL
    AND COALESCE(trim(both '@' from (tiktok_binding->>'username')), '') <> ''
    AND lower(trim(both '@' from (tiktok_binding->>'username'))) <> 'tiktok';

ALTER TABLE public.app_accounts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Server access app_accounts select" ON public.app_accounts;
DROP POLICY IF EXISTS "Server access app_accounts insert" ON public.app_accounts;
DROP POLICY IF EXISTS "Server access app_accounts update" ON public.app_accounts;
DROP POLICY IF EXISTS "Server access app_accounts delete" ON public.app_accounts;
DROP POLICY IF EXISTS "Service role only app_accounts" ON public.app_accounts;
CREATE POLICY "Service role only app_accounts"
  ON public.app_accounts FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 3. TABELA DE SESSÕES AUTENTICADAS (public.app_sessions)
CREATE TABLE IF NOT EXISTS public.app_sessions (
  token text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.app_accounts(id) ON DELETE CASCADE,
  created_at bigint NOT NULL CHECK (created_at > 0),
  expires_at bigint NOT NULL CHECK (expires_at >= created_at)
);

CREATE INDEX IF NOT EXISTS idx_app_sessions_user_id
  ON public.app_sessions (user_id);

CREATE INDEX IF NOT EXISTS idx_app_sessions_expires_at
  ON public.app_sessions (expires_at);

CREATE INDEX IF NOT EXISTS idx_app_sessions_user_expires
  ON public.app_sessions (user_id, expires_at DESC);

ALTER TABLE public.app_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Server access app_sessions select" ON public.app_sessions;
DROP POLICY IF EXISTS "Server access app_sessions insert" ON public.app_sessions;
DROP POLICY IF EXISTS "Server access app_sessions update" ON public.app_sessions;
DROP POLICY IF EXISTS "Server access app_sessions delete" ON public.app_sessions;
DROP POLICY IF EXISTS "Service role only app_sessions" ON public.app_sessions;
CREATE POLICY "Service role only app_sessions"
  ON public.app_sessions FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 4. TABELA DE HISTÓRICO DE SESSÕES DE LIVE (public.live_session_history)
CREATE TABLE IF NOT EXISTS public.live_session_history (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.app_accounts(id) ON DELETE CASCADE,
  tiktok_username text NOT NULL,
  started_at bigint NOT NULL,
  ended_at bigint NOT NULL CHECK (ended_at >= started_at),
  duration_minutes integer NOT NULL DEFAULT 0 CHECK (duration_minutes >= 0),
  peak_viewers integer NOT NULL DEFAULT 0 CHECK (peak_viewers >= 0),
  rounds_played integer NOT NULL DEFAULT 0 CHECK (rounds_played >= 0),
  heroes_wins integer NOT NULL DEFAULT 0 CHECK (heroes_wins >= 0),
  villain_wins integer NOT NULL DEFAULT 0 CHECK (villain_wins >= 0),
  gifts_received integer NOT NULL DEFAULT 0 CHECK (gifts_received >= 0),
  diamonds_earned integer NOT NULL DEFAULT 0 CHECK (diamonds_earned >= 0),
  likes_received integer NOT NULL DEFAULT 0 CHECK (likes_received >= 0),
  new_followers integer NOT NULL DEFAULT 0 CHECK (new_followers >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_live_session_history_user_id
  ON public.live_session_history (user_id, started_at DESC);

ALTER TABLE public.live_session_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Server access live_session_history all" ON public.live_session_history;
DROP POLICY IF EXISTS "Service role only live_session_history" ON public.live_session_history;
CREATE POLICY "Service role only live_session_history"
  ON public.live_session_history FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 5. MIGRAÇÃO AUTOMÁTICA DOS REGISTROS JÁ SALVOS EM quiz_questions (__sys_account_v1__ / __sys_session_v1__)
INSERT INTO public.app_accounts (
  id,
  email,
  display_name,
  password_hash,
  tiktok_open_id,
  avatar_url,
  tiktok_binding,
  settings,
  metrics,
  created_at
)
SELECT
  (option_b::jsonb ->> 'id'),
  lower(option_b::jsonb ->> 'email'),
  COALESCE(option_b::jsonb ->> 'displayName', 'Streamer'),
  (option_b::jsonb ->> 'passwordHash'),
  NULLIF(option_b::jsonb ->> 'tiktokOpenId', ''),
  NULLIF(option_b::jsonb ->> 'avatarUrl', ''),
  CASE
    WHEN jsonb_typeof(option_b::jsonb -> 'tiktokBinding') = 'object' THEN (option_b::jsonb -> 'tiktokBinding')
    ELSE NULL
  END,
  COALESCE(option_c::jsonb -> 'settings', '{}'::jsonb),
  COALESCE(option_c::jsonb -> 'metrics', '{}'::jsonb),
  COALESCE((option_b::jsonb ->> 'createdAt')::bigint, (extract(epoch from now()) * 1000)::bigint)
FROM public.quiz_questions
WHERE category = '__sys_account_v1__'
  AND (option_b::jsonb ->> 'id') IS NOT NULL
  AND (option_b::jsonb ->> 'email') IS NOT NULL
ON CONFLICT (id) DO UPDATE SET
  email = EXCLUDED.email,
  display_name = EXCLUDED.display_name,
  password_hash = EXCLUDED.password_hash,
  tiktok_open_id = EXCLUDED.tiktok_open_id,
  avatar_url = EXCLUDED.avatar_url,
  tiktok_binding = EXCLUDED.tiktok_binding,
  settings = EXCLUDED.settings,
  metrics = EXCLUDED.metrics,
  updated_at = now();

INSERT INTO public.app_sessions (
  token,
  user_id,
  created_at,
  expires_at
)
SELECT
  (option_b::jsonb ->> 'token'),
  (option_b::jsonb ->> 'userId'),
  COALESCE((option_b::jsonb ->> 'createdAt')::bigint, (extract(epoch from now()) * 1000)::bigint),
  COALESCE((option_b::jsonb ->> 'expiresAt')::bigint, 0)
FROM public.quiz_questions
WHERE category = '__sys_session_v1__'
  AND (option_b::jsonb ->> 'token') IS NOT NULL
  AND EXISTS (
    SELECT 1
    FROM public.app_accounts a
    WHERE a.id = (public.quiz_questions.option_b::jsonb ->> 'userId')
  )
  ON CONFLICT (token) DO UPDATE SET
  expires_at = EXCLUDED.expires_at;

-- 6. SOLICITAÇÕES DE PARCERIA ("SEJA UM PARCEIRO LEVEL UP LIVE")
CREATE TABLE IF NOT EXISTS public.partnership_requests (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  tiktok_username TEXT NOT NULL,
  email TEXT NOT NULL,
  whatsapp TEXT NOT NULL,
  followers_count INTEGER NOT NULL DEFAULT 0 CHECK (followers_count >= 0),
  partnership_type TEXT NOT NULL,
  proposal TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'reviewing', 'contacted', 'approved', 'rejected')),
  admin_note TEXT NULL,
  account_id TEXT NULL,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_partnership_requests_created_at
  ON public.partnership_requests (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_partnership_requests_status_created
  ON public.partnership_requests (status, created_at DESC);

ALTER TABLE public.partnership_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Server access partnership_requests all" ON public.partnership_requests;
DROP POLICY IF EXISTS "Service role only partnership_requests" ON public.partnership_requests;
CREATE POLICY "Service role only partnership_requests"
  ON public.partnership_requests FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 7. LOGS DE EVENTOS DE CONECTIVIDADE, RECONEXÕES E ERROS DO SISTEMA
CREATE TABLE IF NOT EXISTS public.platform_events (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('info', 'warning', 'error')),
  message TEXT NOT NULL,
  detail TEXT NULL,
  user_id TEXT NULL,
  user_email TEXT NULL,
  tiktok_username TEXT NULL,
  timestamp BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_platform_events_timestamp
  ON public.platform_events (timestamp DESC);

CREATE INDEX IF NOT EXISTS idx_platform_events_category_timestamp
  ON public.platform_events (category, timestamp DESC);

CREATE INDEX IF NOT EXISTS idx_platform_events_user_timestamp
  ON public.platform_events (user_id, timestamp DESC);

ALTER TABLE public.platform_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Server access platform_events all" ON public.platform_events;
DROP POLICY IF EXISTS "Service role only platform_events" ON public.platform_events;
CREATE POLICY "Service role only platform_events"
  ON public.platform_events FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 8. VIEW SQL DE AUDITORIA PERMANENTE DE HORAS (CONSULTA RELACIONAL DO LEDGER JSONB)
CREATE OR REPLACE VIEW public.v_hour_audit_ledger
WITH (security_invoker = true) AS
SELECT
  a.id AS user_id,
  a.email AS user_email,
  a.display_name,
  (entry->>'id') AS audit_id,
  (entry->>'timestamp')::bigint AS timestamp_ms,
  (entry->>'action') AS action,
  COALESCE((entry->>'balanceBeforeSeconds')::bigint, ((entry->>'balanceAfterSeconds')::bigint - (entry->>'deltaSeconds')::bigint)) AS balance_before_seconds,
  (entry->>'deltaSeconds')::bigint AS delta_seconds,
  (entry->>'balanceAfterSeconds')::bigint AS balance_after_seconds,
  (entry->>'actor') AS actor,
  (entry->>'reason') AS reason,
  (entry->>'sessionId') AS session_id,
  (entry->>'orderId') AS order_id
FROM public.app_accounts a,
LATERAL jsonb_array_elements(COALESCE(a.metrics->'__timeWallet'->'auditLogs', '[]'::jsonb)) AS entry;

REVOKE ALL ON public.v_hour_audit_ledger FROM anon, public;
GRANT SELECT ON public.v_hour_audit_ledger TO service_role;

-- =============================================================================
-- 9. SISTEMA DE PARCEIROS (AFILIADOS) — MIGRAÇÃO SEGURA E IDEMPOTENTE
-- =============================================================================

-- 9.1 IDENTIFICAÇÃO DOS PARCEIROS + CÓDIGO EXCLUSIVO DE INDICAÇÃO
CREATE TABLE IF NOT EXISTS public.partners (
  user_id TEXT PRIMARY KEY REFERENCES public.app_accounts(id) ON DELETE CASCADE,
  referral_code TEXT NOT NULL UNIQUE CHECK (referral_code ~ '^[a-z0-9][a-z0-9_-]{3,23}$'),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  commission_rate_bps INTEGER NOT NULL DEFAULT 1000 CHECK (commission_rate_bps BETWEEN 100 AND 5000),
  default_pix_key_type TEXT NULL CHECK (default_pix_key_type IS NULL OR default_pix_key_type IN ('cpf', 'cnpj', 'email', 'phone', 'random')),
  default_pix_key TEXT NULL,
  default_pix_holder_name TEXT NULL,
  default_pix_holder_document TEXT NULL,
  pix_updated_at BIGINT NULL,
  activated_by_admin_id TEXT NULL,
  activated_by_admin_email TEXT NULL,
  activated_at BIGINT NOT NULL CHECK (activated_at > 0),
  deactivated_at BIGINT NULL,
  created_at BIGINT NOT NULL CHECK (created_at > 0),
  updated_at BIGINT NOT NULL CHECK (updated_at > 0)
);

ALTER TABLE public.partners
  ADD COLUMN IF NOT EXISTS default_pix_holder_name TEXT NULL,
  ADD COLUMN IF NOT EXISTS default_pix_holder_document TEXT NULL,
  ADD COLUMN IF NOT EXISTS pix_updated_at BIGINT NULL;

CREATE INDEX IF NOT EXISTS idx_partners_status
  ON public.partners (status, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_partners_referral_code_lower
  ON public.partners (lower(referral_code));

ALTER TABLE public.partners ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role only partners" ON public.partners;
CREATE POLICY "Service role only partners"
  ON public.partners FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 9.2 CARTEIRA FINANCEIRA DO PARCEIRO (CENTAVOS INTEIROS)
CREATE TABLE IF NOT EXISTS public.partner_wallets (
  partner_user_id TEXT PRIMARY KEY REFERENCES public.partners(user_id) ON DELETE CASCADE,
  available_cents BIGINT NOT NULL DEFAULT 0,
  pending_cents BIGINT NOT NULL DEFAULT 0 CHECK (pending_cents >= 0),
  reserved_cents BIGINT NOT NULL DEFAULT 0 CHECK (reserved_cents >= 0),
  total_earned_cents BIGINT NOT NULL DEFAULT 0 CHECK (total_earned_cents >= 0),
  total_withdrawn_cents BIGINT NOT NULL DEFAULT 0 CHECK (total_withdrawn_cents >= 0),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at BIGINT NOT NULL CHECK (created_at > 0),
  updated_at BIGINT NOT NULL CHECK (updated_at > 0)
);

ALTER TABLE public.partner_wallets
  ADD COLUMN IF NOT EXISTS pending_cents BIGINT NOT NULL DEFAULT 0 CHECK (pending_cents >= 0),
  ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1);

ALTER TABLE public.partner_wallets
  DROP CONSTRAINT IF EXISTS partner_wallets_available_cents_check;

ALTER TABLE public.partner_wallets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role only partner_wallets" ON public.partner_wallets;
CREATE POLICY "Service role only partner_wallets"
  ON public.partner_wallets FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 9.3 RELACIONAMENTO PARCEIRO <-> USUÁRIO INDICADO + DATA DE CADASTRO DA INDICAÇÃO
CREATE TABLE IF NOT EXISTS public.partner_referrals (
  id TEXT PRIMARY KEY,
  partner_user_id TEXT NOT NULL REFERENCES public.partners(user_id) ON DELETE RESTRICT,
  referred_user_id TEXT NOT NULL UNIQUE REFERENCES public.app_accounts(id) ON DELETE CASCADE,
  referral_code_used TEXT NOT NULL,
  signup_method TEXT NOT NULL DEFAULT 'email' CHECK (signup_method IN ('email', 'tiktok_oauth')),
  created_at BIGINT NOT NULL CHECK (created_at > 0),
  CHECK (partner_user_id <> referred_user_id)
);

CREATE INDEX IF NOT EXISTS idx_partner_referrals_partner_created
  ON public.partner_referrals (partner_user_id, created_at DESC);

ALTER TABLE public.partner_referrals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role only partner_referrals" ON public.partner_referrals;
CREATE POLICY "Service role only partner_referrals"
  ON public.partner_referrals FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 9.4 HISTÓRICO DE COMISSÕES (PERCENTUAL CONFIGURÁVEL, PADRÃO 10% — IDEMPOTENTE)
CREATE TABLE IF NOT EXISTS public.partner_commissions (
  id TEXT PRIMARY KEY,
  partner_user_id TEXT NOT NULL REFERENCES public.partners(user_id) ON DELETE RESTRICT,
  referred_user_id TEXT NOT NULL,
  order_id TEXT NOT NULL UNIQUE,
  mp_payment_id TEXT NULL UNIQUE,
  package_id TEXT NOT NULL,
  package_name TEXT NOT NULL,
  order_amount_cents BIGINT NOT NULL CHECK (order_amount_cents > 0),
  commission_rate_bps INTEGER NOT NULL DEFAULT 1000 CHECK (commission_rate_bps BETWEEN 100 AND 5000),
  commission_amount_cents BIGINT NOT NULL CHECK (commission_amount_cents >= 0),
  status TEXT NOT NULL DEFAULT 'credited' CHECK (status IN ('pending', 'credited', 'reversed', 'cancelled', 'rejected')),
  created_at BIGINT NOT NULL CHECK (created_at > 0),
  credited_at BIGINT NULL,
  reversed_at BIGINT NULL,
  reversal_reason TEXT NULL CHECK (reversal_reason IS NULL OR reversal_reason IN ('cancelled', 'refunded')),
  updated_at BIGINT NOT NULL DEFAULT 0
);

ALTER TABLE public.partner_commissions
  ADD COLUMN IF NOT EXISTS credited_at BIGINT NULL,
  ADD COLUMN IF NOT EXISTS reversal_reason TEXT NULL CHECK (reversal_reason IS NULL OR reversal_reason IN ('cancelled', 'refunded')),
  ADD COLUMN IF NOT EXISTS updated_at BIGINT NOT NULL DEFAULT 0;

ALTER TABLE public.partner_commissions
  DROP CONSTRAINT IF EXISTS partner_commissions_status_check;

ALTER TABLE public.partner_commissions
  ADD CONSTRAINT partner_commissions_status_check
  CHECK (status IN ('pending', 'credited', 'reversed', 'cancelled', 'rejected'));

CREATE INDEX IF NOT EXISTS idx_partner_commissions_partner_created
  ON public.partner_commissions (partner_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_partner_commissions_referred
  ON public.partner_commissions (referred_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_partner_commissions_status
  ON public.partner_commissions (partner_user_id, status, created_at DESC);

ALTER TABLE public.partner_commissions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role only partner_commissions" ON public.partner_commissions;
CREATE POLICY "Service role only partner_commissions"
  ON public.partner_commissions FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 9.5 HISTÓRICO DE SAQUES (EXCLUSIVAMENTE PIX VIA MERCADO PAGO PAYOUTS · MÍN. R$ 1,00 · 1/DIA BRT)
CREATE TABLE IF NOT EXISTS public.partner_withdrawal_requests (
  id TEXT PRIMARY KEY,
  partner_user_id TEXT NOT NULL REFERENCES public.partners(user_id) ON DELETE RESTRICT,
  amount_cents BIGINT NOT NULL CHECK (amount_cents >= 100),
  pix_key_type TEXT NOT NULL CHECK (pix_key_type IN ('cpf', 'cnpj', 'email', 'phone', 'random')),
  pix_key TEXT NOT NULL CHECK (length(trim(pix_key)) >= 4),
  holder_name TEXT NULL,
  holder_document TEXT NULL,
  request_day_brt TEXT NOT NULL CHECK (request_day_brt ~ '^\d{4}-\d{2}-\d{2}$'),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'processing', 'paid', 'rejected')),
  admin_note TEXT NULL,
  payout_reference TEXT NULL,
  payout_id TEXT NULL,
  payout_transaction_id TEXT NULL,
  idempotency_key TEXT NULL,
  mp_environment TEXT NULL CHECK (mp_environment IS NULL OR mp_environment IN ('test', 'production')),
  mp_status TEXT NULL,
  mp_status_detail TEXT NULL,
  payout_error TEXT NULL,
  processed_by_admin_id TEXT NULL,
  confirmed_by_partner BOOLEAN NOT NULL DEFAULT true,
  confirmed_at BIGINT NULL,
  quota_released_at BIGINT NULL,
  quota_released_reason TEXT NULL,
  created_at BIGINT NOT NULL CHECK (created_at > 0),
  processed_at BIGINT NULL,
  last_synced_at BIGINT NULL
);

ALTER TABLE public.partner_withdrawal_requests
  ADD COLUMN IF NOT EXISTS holder_name TEXT NULL,
  ADD COLUMN IF NOT EXISTS holder_document TEXT NULL,
  ADD COLUMN IF NOT EXISTS payout_id TEXT NULL,
  ADD COLUMN IF NOT EXISTS payout_transaction_id TEXT NULL,
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT NULL,
  ADD COLUMN IF NOT EXISTS mp_environment TEXT NULL CHECK (mp_environment IS NULL OR mp_environment IN ('test', 'production')),
  ADD COLUMN IF NOT EXISTS mp_status TEXT NULL,
  ADD COLUMN IF NOT EXISTS mp_status_detail TEXT NULL,
  ADD COLUMN IF NOT EXISTS payout_error TEXT NULL,
  ADD COLUMN IF NOT EXISTS confirmed_by_partner BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS confirmed_at BIGINT NULL,
  ADD COLUMN IF NOT EXISTS quota_released_at BIGINT NULL,
  ADD COLUMN IF NOT EXISTS quota_released_reason TEXT NULL,
  ADD COLUMN IF NOT EXISTS last_synced_at BIGINT NULL;

ALTER TABLE public.partner_withdrawal_requests
  DROP CONSTRAINT IF EXISTS partner_withdrawal_requests_status_check;

ALTER TABLE public.partner_withdrawal_requests
  ADD CONSTRAINT partner_withdrawal_requests_status_check
  CHECK (status IN ('pending', 'approved', 'processing', 'paid', 'rejected'));

CREATE INDEX IF NOT EXISTS idx_partner_withdrawals_partner_created
  ON public.partner_withdrawal_requests (partner_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_partner_withdrawals_status_created
  ON public.partner_withdrawal_requests (status, created_at DESC);

DROP INDEX IF EXISTS idx_partner_withdrawals_one_per_day;
CREATE UNIQUE INDEX IF NOT EXISTS idx_partner_withdrawals_one_per_day
  ON public.partner_withdrawal_requests (partner_user_id, request_day_brt)
  WHERE status <> 'rejected';

CREATE UNIQUE INDEX IF NOT EXISTS idx_partner_withdrawals_idempotency_key
  ON public.partner_withdrawal_requests (idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_partner_withdrawals_partner_idempotency
  ON public.partner_withdrawal_requests (partner_user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_partner_withdrawals_payout_id
  ON public.partner_withdrawal_requests (payout_id)
  WHERE payout_id IS NOT NULL;

ALTER TABLE public.partner_withdrawal_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role only partner_withdrawal_requests" ON public.partner_withdrawal_requests;
CREATE POLICY "Service role only partner_withdrawal_requests"
  ON public.partner_withdrawal_requests FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 9.6 MOVIMENTAÇÕES FINANCEIRAS IMUTÁVEIS (EXTRATO / LEDGER)
CREATE TABLE IF NOT EXISTS public.partner_wallet_ledger (
  id TEXT PRIMARY KEY,
  partner_user_id TEXT NOT NULL REFERENCES public.partners(user_id) ON DELETE RESTRICT,
  entry_type TEXT NOT NULL CHECK (
    entry_type IN (
      'wallet_created',
      'commission_pending',
      'commission_earned',
      'commission_pending_released',
      'commission_reversal',
      'withdrawal_reserved',
      'withdrawal_paid',
      'withdrawal_refunded'
    )
  ),
  delta_cents BIGINT NOT NULL,
  pending_delta_cents BIGINT NOT NULL DEFAULT 0,
  balance_before_cents BIGINT NOT NULL,
  balance_after_cents BIGINT NOT NULL,
  pending_before_cents BIGINT NOT NULL DEFAULT 0,
  pending_after_cents BIGINT NOT NULL DEFAULT 0,
  reference_type TEXT NOT NULL CHECK (reference_type IN ('wallet', 'order', 'withdrawal', 'admin')),
  reference_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL,
  created_at BIGINT NOT NULL CHECK (created_at > 0)
);

ALTER TABLE public.partner_wallet_ledger
  ADD COLUMN IF NOT EXISTS pending_delta_cents BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pending_before_cents BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pending_after_cents BIGINT NOT NULL DEFAULT 0;

ALTER TABLE public.partner_wallet_ledger
  DROP CONSTRAINT IF EXISTS partner_wallet_ledger_entry_type_check;

ALTER TABLE public.partner_wallet_ledger
  ADD CONSTRAINT partner_wallet_ledger_entry_type_check
  CHECK (
    entry_type IN (
      'wallet_created',
      'commission_pending',
      'commission_earned',
      'commission_pending_released',
      'commission_reversal',
      'withdrawal_reserved',
      'withdrawal_paid',
      'withdrawal_refunded'
    )
  );

CREATE INDEX IF NOT EXISTS idx_partner_wallet_ledger_partner_created
  ON public.partner_wallet_ledger (partner_user_id, created_at DESC);

ALTER TABLE public.partner_wallet_ledger ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role only partner_wallet_ledger" ON public.partner_wallet_ledger;
CREATE POLICY "Service role only partner_wallet_ledger"
  ON public.partner_wallet_ledger FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 9.7 AUDITORIA ADMINISTRATIVA DE PARCEIROS
CREATE TABLE IF NOT EXISTS public.partner_admin_audit_logs (
  id TEXT PRIMARY KEY,
  partner_user_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (
    action IN (
      'partner_activated',
      'partner_reactivated',
      'partner_deactivated',
      'wallet_created',
      'referral_code_updated',
      'commission_rate_updated',
      'global_commission_rate_updated',
      'pix_key_updated',
      'withdrawal_requested',
      'withdrawal_approved',
      'withdrawal_paid',
      'withdrawal_rejected',
      'payout_config_updated',
      'payout_dispatched',
      'payout_synced'
    )
  ),
  admin_user_id TEXT NOT NULL,
  admin_email TEXT NOT NULL,
  detail TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at BIGINT NOT NULL CHECK (created_at > 0)
);

ALTER TABLE public.partner_admin_audit_logs
  DROP CONSTRAINT IF EXISTS partner_admin_audit_logs_action_check;

ALTER TABLE public.partner_admin_audit_logs
  ADD CONSTRAINT partner_admin_audit_logs_action_check
  CHECK (
    action IN (
      'partner_activated',
      'partner_reactivated',
      'partner_deactivated',
      'wallet_created',
      'referral_code_updated',
      'commission_rate_updated',
      'global_commission_rate_updated',
      'pix_key_updated',
      'withdrawal_requested',
      'withdrawal_approved',
      'withdrawal_paid',
      'withdrawal_rejected',
      'payout_config_updated',
      'payout_dispatched',
      'payout_synced'
    )
  );

CREATE INDEX IF NOT EXISTS idx_partner_admin_audit_partner_created
  ON public.partner_admin_audit_logs (partner_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_partner_admin_audit_created
  ON public.partner_admin_audit_logs (created_at DESC);

ALTER TABLE public.partner_admin_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role only partner_admin_audit_logs" ON public.partner_admin_audit_logs;
CREATE POLICY "Service role only partner_admin_audit_logs"
  ON public.partner_admin_audit_logs FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 9.8 CONFIGURAÇÃO GLOBAL DO PROGRAMA DE PARCEIROS (PERCENTUAL PADRÃO INICIAL 10%)
CREATE TABLE IF NOT EXISTS public.partner_program_settings (
  id TEXT PRIMARY KEY DEFAULT 'default' CHECK (id = 'default'),
  default_commission_rate_bps INTEGER NOT NULL DEFAULT 1000 CHECK (default_commission_rate_bps BETWEEN 100 AND 5000),
  updated_by_admin_id TEXT NULL,
  updated_by_admin_email TEXT NULL,
  updated_at BIGINT NOT NULL CHECK (updated_at > 0)
);

INSERT INTO public.partner_program_settings (id, default_commission_rate_bps, updated_at)
VALUES ('default', 1000, (EXTRACT(EPOCH FROM now()) * 1000)::BIGINT)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.partner_program_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role only partner_program_settings" ON public.partner_program_settings;
CREATE POLICY "Service role only partner_program_settings"
  ON public.partner_program_settings FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 9.8B CONFIGURAÇÃO SEGURA BACKEND-ONLY DO MERCADO PAGO PAYOUTS (EXCLUSIVO SAQUES PIX DE PARCEIROS)
CREATE TABLE IF NOT EXISTS public.partner_payout_provider_config (
  id TEXT PRIMARY KEY DEFAULT 'default' CHECK (id = 'default'),
  environment TEXT NOT NULL DEFAULT 'test' CHECK (environment IN ('test', 'production')),
  real_transfers_enabled BOOLEAN NOT NULL DEFAULT false,
  test_access_token_enc TEXT NULL,
  prod_access_token_enc TEXT NULL,
  ed25519_private_key_enc TEXT NULL,
  ed25519_public_key_pem TEXT NULL,
  webhook_secret_enc TEXT NULL,
  webhook_url TEXT NOT NULL DEFAULT '',
  connection_status TEXT NOT NULL DEFAULT 'not_configured',
  payouts_access_verified BOOLEAN NOT NULL DEFAULT false,
  last_tested_at BIGINT NULL,
  last_test_message TEXT NULL,
  updated_by_admin_id TEXT NULL,
  updated_by_admin_email TEXT NULL,
  updated_at BIGINT NOT NULL CHECK (updated_at > 0)
);

INSERT INTO public.partner_payout_provider_config (id, environment, real_transfers_enabled, updated_at)
VALUES ('default', 'test', false, (EXTRACT(EPOCH FROM now()) * 1000)::BIGINT)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.partner_payout_provider_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role only partner_payout_provider_config" ON public.partner_payout_provider_config;
CREATE POLICY "Service role only partner_payout_provider_config"
  ON public.partner_payout_provider_config FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 9.9 TRIGGERS DE INTEGRIDADE FINANCEIRA (LEDGER IMUTÁVEL + BLOQUEIO DE SALDO SEM LANÇAMENTO)
CREATE OR REPLACE FUNCTION public.prevent_partner_ledger_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'O livro-razão financeiro (partner_wallet_ledger) é imutável; alterações ou exclusões são proibidas.';
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_partner_ledger_mutation ON public.partner_wallet_ledger;
CREATE TRIGGER trg_prevent_partner_ledger_mutation
  BEFORE UPDATE OR DELETE ON public.partner_wallet_ledger
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_partner_ledger_mutation();

CREATE OR REPLACE FUNCTION public.enforce_partner_wallet_ledger_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF (
    NEW.available_cents IS DISTINCT FROM OLD.available_cents OR
    NEW.pending_cents IS DISTINCT FROM OLD.pending_cents OR
    NEW.reserved_cents IS DISTINCT FROM OLD.reserved_cents OR
    NEW.total_earned_cents IS DISTINCT FROM OLD.total_earned_cents OR
    NEW.total_withdrawn_cents IS DISTINCT FROM OLD.total_withdrawn_cents
  ) THEN
    IF current_setting('app.partner_ledger_tx', true) IS DISTINCT FROM '1' THEN
      RAISE EXCEPTION 'Alteração direta do saldo da carteira é proibida. Toda mudança deve ocorrer com lançamento correspondente no livro-razão.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_partner_wallet_ledger_mutation ON public.partner_wallets;
CREATE TRIGGER trg_enforce_partner_wallet_ledger_mutation
  BEFORE UPDATE ON public.partner_wallets
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_partner_wallet_ledger_mutation();

-- 9.10 TRANSAÇÃO ATÔMICA DE COMISSÃO COM PROTEÇÃO CONTRA CONCORRÊNCIA (FOR UPDATE)
CREATE OR REPLACE FUNCTION public.rpc_partner_process_payment_commission(
  p_commission_id TEXT,
  p_ledger_id TEXT,
  p_partner_user_id TEXT,
  p_referred_user_id TEXT,
  p_order_id TEXT,
  p_mp_payment_id TEXT,
  p_package_id TEXT,
  p_package_name TEXT,
  p_order_amount_cents BIGINT,
  p_commission_rate_bps INTEGER,
  p_commission_amount_cents BIGINT,
  p_payment_status TEXT,
  p_now_ms BIGINT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_wallet public.partner_wallets%ROWTYPE;
  v_comm public.partner_commissions%ROWTYPE;
  v_comm_found BOOLEAN := false;
  v_dup_mp public.partner_commissions%ROWTYPE;
  v_delta_cents BIGINT := 0;
  v_pending_delta_cents BIGINT := 0;
  v_earned_delta_cents BIGINT := 0;
  v_entry_type TEXT := NULL;
  v_idempotency_key TEXT := NULL;
  v_description TEXT := NULL;
  v_next_available BIGINT;
  v_next_pending BIGINT;
  v_next_total_earned BIGINT;
  v_action TEXT := 'ignored';
  v_rate_label TEXT;
BEGIN
  IF p_order_amount_cents <= 0 OR p_commission_amount_cents < 0 THEN
    RETURN jsonb_build_object('action', 'ignored', 'reason', 'invalid_amount');
  END IF;

  SELECT * INTO v_wallet
  FROM public.partner_wallets
  WHERE partner_user_id = p_partner_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('action', 'not_eligible', 'reason', 'wallet_not_found');
  END IF;

  SELECT * INTO v_comm
  FROM public.partner_commissions
  WHERE order_id = p_order_id
  FOR UPDATE;
  v_comm_found := FOUND;

  IF NOT v_comm_found AND p_mp_payment_id IS NOT NULL AND length(trim(p_mp_payment_id)) > 0 THEN
    SELECT * INTO v_dup_mp
    FROM public.partner_commissions
    WHERE mp_payment_id = trim(p_mp_payment_id)
    LIMIT 1;
    IF FOUND THEN
      RETURN jsonb_build_object(
        'action', 'already_processed',
        'reason', 'duplicate_mp_payment_id',
        'commission', to_jsonb(v_dup_mp),
        'wallet', to_jsonb(v_wallet)
      );
    END IF;
  END IF;

  v_rate_label := replace(trim(to_char((p_commission_rate_bps::numeric / 100.0), 'FM990.##')), '.', ',') || '%';

  IF p_payment_status = 'pending' THEN
    IF v_comm_found THEN
      RETURN jsonb_build_object('action', 'already_processed', 'commission', to_jsonb(v_comm), 'wallet', to_jsonb(v_wallet));
    END IF;

    v_entry_type := 'commission_pending';
    v_idempotency_key := 'commission_pending:' || p_order_id;
    v_delta_cents := 0;
    v_pending_delta_cents := p_commission_amount_cents;
    v_earned_delta_cents := 0;
    v_description := format('Comissão pendente (%s) do pedido %s (%s) aguardando confirmação de pagamento.', v_rate_label, p_order_id, p_package_name);
    v_action := 'pending_recorded';

    INSERT INTO public.partner_commissions (
      id, partner_user_id, referred_user_id, order_id, mp_payment_id,
      package_id, package_name, order_amount_cents, commission_rate_bps,
      commission_amount_cents, status, created_at, credited_at, reversed_at, reversal_reason, updated_at
    ) VALUES (
      p_commission_id, p_partner_user_id, p_referred_user_id, p_order_id, NULLIF(trim(COALESCE(p_mp_payment_id, '')), ''),
      p_package_id, p_package_name, p_order_amount_cents, p_commission_rate_bps,
      p_commission_amount_cents, 'pending', p_now_ms, NULL, NULL, NULL, p_now_ms
    ) RETURNING * INTO v_comm;

  ELSIF p_payment_status = 'approved' THEN
    IF v_comm_found THEN
      IF v_comm.status IN ('credited', 'reversed') THEN
        RETURN jsonb_build_object('action', 'already_processed', 'commission', to_jsonb(v_comm), 'wallet', to_jsonb(v_wallet));
      END IF;

      v_entry_type := 'commission_earned';
      v_idempotency_key := 'commission_earned:' || p_order_id;
      v_delta_cents := v_comm.commission_amount_cents;
      v_pending_delta_cents := CASE WHEN v_comm.status = 'pending' THEN -v_comm.commission_amount_cents ELSE 0 END;
      v_earned_delta_cents := v_comm.commission_amount_cents;
      v_rate_label := replace(trim(to_char((v_comm.commission_rate_bps::numeric / 100.0), 'FM990.##')), '.', ',') || '%';
      v_description := format('Comissão confirmada (%s) do pedido %s (%s).', v_rate_label, p_order_id, v_comm.package_name);
      v_action := 'credited';

      UPDATE public.partner_commissions
      SET status = 'credited',
          mp_payment_id = COALESCE(NULLIF(trim(COALESCE(p_mp_payment_id, '')), ''), mp_payment_id),
          credited_at = p_now_ms,
          updated_at = p_now_ms
      WHERE id = v_comm.id
      RETURNING * INTO v_comm;
    ELSE
      v_entry_type := 'commission_earned';
      v_idempotency_key := 'commission_earned:' || p_order_id;
      v_delta_cents := p_commission_amount_cents;
      v_pending_delta_cents := 0;
      v_earned_delta_cents := p_commission_amount_cents;
      v_description := format('Comissão confirmada (%s) do pedido %s (%s).', v_rate_label, p_order_id, p_package_name);
      v_action := 'credited';

      INSERT INTO public.partner_commissions (
        id, partner_user_id, referred_user_id, order_id, mp_payment_id,
        package_id, package_name, order_amount_cents, commission_rate_bps,
        commission_amount_cents, status, created_at, credited_at, reversed_at, reversal_reason, updated_at
      ) VALUES (
        p_commission_id, p_partner_user_id, p_referred_user_id, p_order_id, NULLIF(trim(COALESCE(p_mp_payment_id, '')), ''),
        p_package_id, p_package_name, p_order_amount_cents, p_commission_rate_bps,
        p_commission_amount_cents, 'credited', p_now_ms, p_now_ms, NULL, NULL, p_now_ms
      ) RETURNING * INTO v_comm;
    END IF;

  ELSIF p_payment_status IN ('cancelled', 'refunded') THEN
    IF NOT v_comm_found THEN
      RETURN jsonb_build_object('action', 'ignored', 'reason', 'no_commission_for_order', 'wallet', to_jsonb(v_wallet));
    END IF;

    IF v_comm.status = 'credited' THEN
      v_entry_type := 'commission_reversal';
      v_idempotency_key := 'commission_reversal:' || p_order_id;
      v_delta_cents := -v_comm.commission_amount_cents;
      v_pending_delta_cents := 0;
      v_earned_delta_cents := -v_comm.commission_amount_cents;
      v_description := format(
        'Ajuste financeiro de estorno (%s) referente ao pedido %s (%s).',
        CASE WHEN p_payment_status = 'refunded' THEN 'reembolso' ELSE 'cancelamento' END,
        p_order_id,
        v_comm.package_name
      );
      v_action := 'reversed';

      UPDATE public.partner_commissions
      SET status = 'reversed',
          reversed_at = p_now_ms,
          reversal_reason = p_payment_status,
          updated_at = p_now_ms
      WHERE id = v_comm.id
      RETURNING * INTO v_comm;

    ELSIF v_comm.status = 'pending' THEN
      v_entry_type := 'commission_pending_released';
      v_idempotency_key := 'commission_pending_released:' || p_order_id;
      v_delta_cents := 0;
      v_pending_delta_cents := -v_comm.commission_amount_cents;
      v_earned_delta_cents := 0;
      v_description := format(
        'Comissão pendente removida por %s do pedido %s (%s).',
        CASE WHEN p_payment_status = 'refunded' THEN 'reembolso' ELSE 'cancelamento' END,
        p_order_id,
        v_comm.package_name
      );
      v_action := 'pending_released';

      UPDATE public.partner_commissions
      SET status = 'cancelled',
          reversed_at = p_now_ms,
          reversal_reason = p_payment_status,
          updated_at = p_now_ms
      WHERE id = v_comm.id
      RETURNING * INTO v_comm;
    ELSE
      RETURN jsonb_build_object('action', 'already_processed', 'commission', to_jsonb(v_comm), 'wallet', to_jsonb(v_wallet));
    END IF;

  ELSIF p_payment_status IN ('rejected', 'expired') THEN
    IF NOT v_comm_found THEN
      RETURN jsonb_build_object('action', 'ignored', 'reason', 'rejected_order_no_commission', 'wallet', to_jsonb(v_wallet));
    END IF;

    IF v_comm.status = 'pending' THEN
      v_entry_type := 'commission_pending_released';
      v_idempotency_key := 'commission_pending_released:' || p_order_id;
      v_delta_cents := 0;
      v_pending_delta_cents := -v_comm.commission_amount_cents;
      v_earned_delta_cents := 0;
      v_description := format(
        'Comissão pendente encerrada por pagamento %s no pedido %s (%s).',
        CASE WHEN p_payment_status = 'expired' THEN 'expirado' ELSE 'recusado' END,
        p_order_id,
        v_comm.package_name
      );
      v_action := 'pending_released';

      UPDATE public.partner_commissions
      SET status = CASE WHEN p_payment_status = 'rejected' THEN 'rejected' ELSE 'cancelled' END,
          updated_at = p_now_ms
      WHERE id = v_comm.id
      RETURNING * INTO v_comm;
    ELSE
      RETURN jsonb_build_object('action', 'already_processed', 'commission', to_jsonb(v_comm), 'wallet', to_jsonb(v_wallet));
    END IF;
  ELSE
    RETURN jsonb_build_object('action', 'ignored', 'reason', 'unsupported_status', 'wallet', to_jsonb(v_wallet));
  END IF;

  v_next_available := v_wallet.available_cents + v_delta_cents;
  v_next_pending := GREATEST(0, v_wallet.pending_cents + v_pending_delta_cents);
  v_next_total_earned := GREATEST(0, v_wallet.total_earned_cents + v_earned_delta_cents);

  INSERT INTO public.partner_wallet_ledger (
    id, partner_user_id, entry_type,
    delta_cents, pending_delta_cents,
    balance_before_cents, balance_after_cents,
    pending_before_cents, pending_after_cents,
    reference_type, reference_id, idempotency_key, description, created_at
  ) VALUES (
    p_ledger_id, p_partner_user_id, v_entry_type,
    v_delta_cents, v_pending_delta_cents,
    v_wallet.available_cents, v_next_available,
    v_wallet.pending_cents, v_next_pending,
    'order', p_order_id, v_idempotency_key, v_description, p_now_ms
  );

  PERFORM set_config('app.partner_ledger_tx', '1', true);

  UPDATE public.partner_wallets
  SET available_cents = v_next_available,
      pending_cents = v_next_pending,
      total_earned_cents = v_next_total_earned,
      version = COALESCE(version, 1) + 1,
      updated_at = p_now_ms
  WHERE partner_user_id = p_partner_user_id
  RETURNING * INTO v_wallet;

  RETURN jsonb_build_object(
    'action', v_action,
    'commission', to_jsonb(v_comm),
    'wallet', to_jsonb(v_wallet)
  );
END;
$$;

-- 9.11 TRANSAÇÃO ATÔMICA DE RESERVA DE SAQUE PIX (EXCLUSIVO PIX · MÍN. R$ 1,00 · 1/DIA BRT · SEM SALDO NEGATIVO)
CREATE OR REPLACE FUNCTION public.rpc_partner_request_withdrawal(
  p_withdrawal_id TEXT,
  p_ledger_id TEXT,
  p_partner_user_id TEXT,
  p_amount_cents BIGINT,
  p_request_day_brt TEXT,
  p_idempotency_key TEXT,
  p_confirmed BOOLEAN,
  p_masked_pix_key TEXT,
  p_now_ms BIGINT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_partner public.partners%ROWTYPE;
  v_wallet public.partner_wallets%ROWTYPE;
  v_existing public.partner_withdrawal_requests%ROWTYPE;
  v_ledger public.partner_wallet_ledger%ROWTYPE;
  v_next_available BIGINT;
  v_next_reserved BIGINT;
  v_amount_brl TEXT;
BEGIN
  IF p_confirmed IS DISTINCT FROM true THEN
    RETURN jsonb_build_object('status', 'error', 'code', 'confirmation_required', 'http_status', 400,
      'message', 'Confirmação explícita obrigatória antes de solicitar o saque PIX.');
  END IF;

  IF p_amount_cents IS NULL OR p_amount_cents < 100 THEN
    RETURN jsonb_build_object('status', 'error', 'code', 'below_minimum', 'http_status', 400,
      'message', 'O valor mínimo para saque via PIX é de R$ 1,00.');
  END IF;

  SELECT * INTO v_partner
  FROM public.partners
  WHERE user_id = p_partner_user_id
  FOR UPDATE;

  IF NOT FOUND OR v_partner.status <> 'active' THEN
    RETURN jsonb_build_object('status', 'error', 'code', 'partner_inactive', 'http_status', 403,
      'message', 'Somente parceiros ativos podem solicitar saque PIX.');
  END IF;

  IF v_partner.default_pix_key_type IS NULL
     OR v_partner.default_pix_key IS NULL
     OR length(trim(v_partner.default_pix_key)) < 4
     OR v_partner.default_pix_holder_name IS NULL
     OR length(trim(v_partner.default_pix_holder_name)) < 2 THEN
    RETURN jsonb_build_object('status', 'error', 'code', 'pix_key_required', 'http_status', 400,
      'message', 'Cadastre uma chave PIX válida e os dados do titular antes de solicitar um saque.');
  END IF;

  SELECT * INTO v_wallet
  FROM public.partner_wallets
  WHERE partner_user_id = p_partner_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'error', 'code', 'wallet_not_found', 'http_status', 404,
      'message', 'Carteira financeira do parceiro não encontrada.');
  END IF;

  -- Idempotent replay protection
  IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN
    SELECT * INTO v_existing
    FROM public.partner_withdrawal_requests
    WHERE partner_user_id = p_partner_user_id
      AND idempotency_key = trim(p_idempotency_key)
    LIMIT 1;
    IF FOUND THEN
      IF v_existing.amount_cents <> p_amount_cents THEN
        RETURN jsonb_build_object('status', 'error', 'code', 'idempotency_mismatch', 'http_status', 409,
          'message', 'Chave de idempotência já utilizada para outro valor de saque.');
      END IF;
      RETURN jsonb_build_object(
        'status', 'idempotent_replay',
        'withdrawal', to_jsonb(v_existing),
        'wallet', to_jsonb(v_wallet)
      );
    END IF;
  END IF;

  -- Check daily BRT quota (pending, approved, processing, or paid all occupy today's quota)
  SELECT * INTO v_existing
  FROM public.partner_withdrawal_requests
  WHERE partner_user_id = p_partner_user_id
    AND request_day_brt = p_request_day_brt
    AND status <> 'rejected'
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object('status', 'error', 'code', 'daily_quota_reached', 'http_status', 409,
      'message', 'É permitido apenas 1 saque por dia (horário oficial de Brasília). Tente novamente amanhã.');
  END IF;

  -- Strictly available balance only (pending_cents NEVER included; never allow negative balance)
  IF v_wallet.available_cents <= 0 OR p_amount_cents > v_wallet.available_cents THEN
    RETURN jsonb_build_object('status', 'error', 'code', 'insufficient_available_balance', 'http_status', 400,
      'message', 'Saldo disponível insuficiente para este valor de saque (saldo pendente não pode ser sacado).');
  END IF;

  v_next_available := v_wallet.available_cents - p_amount_cents;
  v_next_reserved := v_wallet.reserved_cents + p_amount_cents;
  v_amount_brl := 'R$ ' || replace(to_char((p_amount_cents::numeric / 100.0), 'FM999999990D00'), '.', ',');

  INSERT INTO public.partner_withdrawal_requests (
    id, partner_user_id, amount_cents, pix_key_type, pix_key,
    holder_name, holder_document, request_day_brt, status,
    idempotency_key, confirmed_by_partner, confirmed_at, created_at
  ) VALUES (
    p_withdrawal_id, p_partner_user_id, p_amount_cents, v_partner.default_pix_key_type, v_partner.default_pix_key,
    v_partner.default_pix_holder_name, v_partner.default_pix_holder_document, p_request_day_brt, 'pending',
    NULLIF(trim(COALESCE(p_idempotency_key, '')), ''), true, p_now_ms, p_now_ms
  ) RETURNING * INTO v_existing;

  INSERT INTO public.partner_wallet_ledger (
    id, partner_user_id, entry_type,
    delta_cents, pending_delta_cents,
    balance_before_cents, balance_after_cents,
    pending_before_cents, pending_after_cents,
    reference_type, reference_id, idempotency_key, description, created_at
  ) VALUES (
    p_ledger_id, p_partner_user_id, 'withdrawal_reserved',
    -p_amount_cents, 0,
    v_wallet.available_cents, v_next_available,
    v_wallet.pending_cents, v_wallet.pending_cents,
    'withdrawal', p_withdrawal_id, 'withdrawal_reserved:' || p_withdrawal_id,
    format('Reserva para saque PIX %s na chave %s.', v_amount_brl, p_masked_pix_key),
    p_now_ms
  ) RETURNING * INTO v_ledger;

  PERFORM set_config('app.partner_ledger_tx', '1', true);

  UPDATE public.partner_wallets
  SET available_cents = v_next_available,
      reserved_cents = v_next_reserved,
      version = COALESCE(version, 1) + 1,
      updated_at = p_now_ms
  WHERE partner_user_id = p_partner_user_id
  RETURNING * INTO v_wallet;

  RETURN jsonb_build_object(
    'status', 'created',
    'withdrawal', to_jsonb(v_existing),
    'wallet', to_jsonb(v_wallet),
    'ledger', to_jsonb(v_ledger)
  );
EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object('status', 'error', 'code', 'daily_quota_or_idempotency_conflict', 'http_status', 409,
      'message', 'É permitido apenas 1 saque por dia (horário oficial de Brasília) ou solicitação duplicada em andamento.');
END;
$$;

-- 9.12 LIQUIDAÇÃO / PROCESSAMENTO / ESTORNO ATÔMICO DO SAQUE PIX
CREATE OR REPLACE FUNCTION public.rpc_partner_settle_withdrawal(
  p_withdrawal_id TEXT,
  p_ledger_id TEXT,
  p_target_status TEXT,
  p_payout_id TEXT,
  p_transaction_id TEXT,
  p_mp_environment TEXT,
  p_mp_status TEXT,
  p_mp_status_detail TEXT,
  p_error_reason TEXT,
  p_admin_id TEXT,
  p_now_ms BIGINT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_w public.partner_withdrawal_requests%ROWTYPE;
  v_wallet public.partner_wallets%ROWTYPE;
  v_next_available BIGINT;
  v_next_reserved BIGINT;
  v_next_withdrawn BIGINT;
  v_amount_brl TEXT;
BEGIN
  SELECT * INTO v_w
  FROM public.partner_withdrawal_requests
  WHERE id = p_withdrawal_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'error', 'code', 'not_found', 'http_status', 404,
      'message', 'Solicitação de saque não encontrada.');
  END IF;

  SELECT * INTO v_wallet
  FROM public.partner_wallets
  WHERE partner_user_id = v_w.partner_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'error', 'code', 'wallet_not_found', 'http_status', 404,
      'message', 'Carteira do parceiro não encontrada.');
  END IF;

  IF v_w.status IN ('paid', 'rejected') THEN
    UPDATE public.partner_withdrawal_requests
    SET last_synced_at = p_now_ms
    WHERE id = p_withdrawal_id
    RETURNING * INTO v_w;
    RETURN jsonb_build_object('status', 'already_settled', 'withdrawal', to_jsonb(v_w), 'wallet', to_jsonb(v_wallet));
  END IF;

  v_amount_brl := 'R$ ' || replace(to_char((v_w.amount_cents::numeric / 100.0), 'FM999999990D00'), '.', ',');

  IF p_target_status = 'processing' THEN
    UPDATE public.partner_withdrawal_requests
    SET status = 'processing',
        payout_id = COALESCE(NULLIF(trim(COALESCE(p_payout_id, '')), ''), payout_id),
        payout_transaction_id = COALESCE(NULLIF(trim(COALESCE(p_transaction_id, '')), ''), payout_transaction_id),
        payout_reference = COALESCE(NULLIF(trim(COALESCE(p_payout_id, '')), ''), payout_reference),
        mp_environment = COALESCE(NULLIF(trim(COALESCE(p_mp_environment, '')), ''), mp_environment),
        mp_status = p_mp_status,
        mp_status_detail = p_mp_status_detail,
        payout_error = NULL,
        processed_by_admin_id = COALESCE(NULLIF(trim(COALESCE(p_admin_id, '')), ''), processed_by_admin_id),
        last_synced_at = p_now_ms
    WHERE id = p_withdrawal_id
    RETURNING * INTO v_w;
    RETURN jsonb_build_object('status', 'processing', 'withdrawal', to_jsonb(v_w), 'wallet', to_jsonb(v_wallet));
  END IF;

  IF p_target_status = 'paid' THEN
    v_next_reserved := GREATEST(0, v_wallet.reserved_cents - v_w.amount_cents);
    v_next_withdrawn := v_wallet.total_withdrawn_cents + v_w.amount_cents;

    INSERT INTO public.partner_wallet_ledger (
      id, partner_user_id, entry_type,
      delta_cents, pending_delta_cents,
      balance_before_cents, balance_after_cents,
      pending_before_cents, pending_after_cents,
      reference_type, reference_id, idempotency_key, description, created_at
    ) VALUES (
      p_ledger_id, v_w.partner_user_id, 'withdrawal_paid',
      0, 0,
      v_wallet.available_cents, v_wallet.available_cents,
      v_wallet.pending_cents, v_wallet.pending_cents,
      'withdrawal', p_withdrawal_id, 'withdrawal_paid:' || p_withdrawal_id,
      format('Saque PIX %s confirmado pelo Mercado Pago (%s).', v_amount_brl, COALESCE(NULLIF(p_payout_id, ''), p_withdrawal_id)),
      p_now_ms
    ) ON CONFLICT (idempotency_key) DO NOTHING;

    PERFORM set_config('app.partner_ledger_tx', '1', true);

    UPDATE public.partner_wallets
    SET reserved_cents = v_next_reserved,
        total_withdrawn_cents = v_next_withdrawn,
        version = COALESCE(version, 1) + 1,
        updated_at = p_now_ms
    WHERE partner_user_id = v_w.partner_user_id
    RETURNING * INTO v_wallet;

    UPDATE public.partner_withdrawal_requests
    SET status = 'paid',
        payout_id = COALESCE(NULLIF(trim(COALESCE(p_payout_id, '')), ''), payout_id),
        payout_transaction_id = COALESCE(NULLIF(trim(COALESCE(p_transaction_id, '')), ''), payout_transaction_id),
        payout_reference = COALESCE(NULLIF(trim(COALESCE(p_payout_id, '')), ''), payout_reference),
        mp_environment = COALESCE(NULLIF(trim(COALESCE(p_mp_environment, '')), ''), mp_environment),
        mp_status = p_mp_status,
        mp_status_detail = p_mp_status_detail,
        payout_error = NULL,
        processed_at = p_now_ms,
        last_synced_at = p_now_ms
    WHERE id = p_withdrawal_id
    RETURNING * INTO v_w;

    RETURN jsonb_build_object('status', 'paid', 'withdrawal', to_jsonb(v_w), 'wallet', to_jsonb(v_wallet));
  END IF;

  IF p_target_status = 'rejected' THEN
    v_next_reserved := GREATEST(0, v_wallet.reserved_cents - v_w.amount_cents);
    v_next_available := v_wallet.available_cents + v_w.amount_cents;

    INSERT INTO public.partner_wallet_ledger (
      id, partner_user_id, entry_type,
      delta_cents, pending_delta_cents,
      balance_before_cents, balance_after_cents,
      pending_before_cents, pending_after_cents,
      reference_type, reference_id, idempotency_key, description, created_at
    ) VALUES (
      p_ledger_id, v_w.partner_user_id, 'withdrawal_refunded',
      v_w.amount_cents, 0,
      v_wallet.available_cents, v_next_available,
      v_wallet.pending_cents, v_wallet.pending_cents,
      'withdrawal', p_withdrawal_id, 'withdrawal_refunded:' || p_withdrawal_id,
      format('Estorno de saque PIX %s recusado (%s) · cota diária liberada.', v_amount_brl, COALESCE(NULLIF(p_error_reason, ''), COALESCE(p_mp_status, 'recusado'))),
      p_now_ms
    ) ON CONFLICT (idempotency_key) DO NOTHING;

    PERFORM set_config('app.partner_ledger_tx', '1', true);

    UPDATE public.partner_wallets
    SET available_cents = v_next_available,
        reserved_cents = v_next_reserved,
        version = COALESCE(version, 1) + 1,
        updated_at = p_now_ms
    WHERE partner_user_id = v_w.partner_user_id
    RETURNING * INTO v_wallet;

    UPDATE public.partner_withdrawal_requests
    SET status = 'rejected',
        payout_id = COALESCE(NULLIF(trim(COALESCE(p_payout_id, '')), ''), payout_id),
        payout_transaction_id = COALESCE(NULLIF(trim(COALESCE(p_transaction_id, '')), ''), payout_transaction_id),
        mp_environment = COALESCE(NULLIF(trim(COALESCE(p_mp_environment, '')), ''), mp_environment),
        mp_status = p_mp_status,
        mp_status_detail = p_mp_status_detail,
        payout_error = COALESCE(NULLIF(trim(COALESCE(p_error_reason, '')), ''), 'Transferência recusada'),
        quota_released_at = p_now_ms,
        quota_released_reason = COALESCE(NULLIF(trim(COALESCE(p_error_reason, '')), ''), 'Transferência recusada definitivamente'),
        processed_by_admin_id = COALESCE(NULLIF(trim(COALESCE(p_admin_id, '')), ''), processed_by_admin_id),
        processed_at = p_now_ms,
        last_synced_at = p_now_ms
    WHERE id = p_withdrawal_id
    RETURNING * INTO v_w;

    RETURN jsonb_build_object('status', 'rejected', 'withdrawal', to_jsonb(v_w), 'wallet', to_jsonb(v_wallet));
  END IF;

  RETURN jsonb_build_object('status', 'error', 'code', 'unsupported_target', 'http_status', 400,
    'message', 'Status de liquidação inválido.');
END;
$$;

-- 9.13 REVOGAR EXECUÇÃO PÚBLICA DAS FUNÇÕES FINANCEIRAS SECURITY DEFINER (EXCLUSIVO service_role)
REVOKE ALL ON FUNCTION public.rpc_partner_process_payment_commission(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BIGINT, INTEGER, BIGINT, TEXT, BIGINT
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_partner_process_payment_commission(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BIGINT, INTEGER, BIGINT, TEXT, BIGINT
) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_partner_request_withdrawal(
  TEXT, TEXT, TEXT, BIGINT, TEXT, TEXT, BOOLEAN, TEXT, BIGINT
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_partner_request_withdrawal(
  TEXT, TEXT, TEXT, BIGINT, TEXT, TEXT, BOOLEAN, TEXT, BIGINT
) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_partner_settle_withdrawal(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BIGINT
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_partner_settle_withdrawal(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BIGINT
) TO service_role;
