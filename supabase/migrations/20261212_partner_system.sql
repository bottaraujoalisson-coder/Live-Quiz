-- =============================================================================
-- MIGRAÇÃO SEGURA: SISTEMA DE PARCEIROS (AFILIADOS) — LEVEL UP LIVE
-- Idempotente (IF NOT EXISTS / OR REPLACE). Preserva 100% dos dados existentes.
-- =============================================================================

-- 1. IDENTIFICAÇÃO DOS PARCEIROS + CÓDIGO EXCLUSIVO DE INDICAÇÃO
CREATE TABLE IF NOT EXISTS public.partners (
  user_id TEXT PRIMARY KEY REFERENCES public.app_accounts(id) ON DELETE CASCADE,
  referral_code TEXT NOT NULL UNIQUE CHECK (referral_code ~ '^[a-z0-9][a-z0-9_-]{3,23}$'),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  commission_rate_bps INTEGER NOT NULL DEFAULT 1000 CHECK (commission_rate_bps BETWEEN 100 AND 5000),
  default_pix_key_type TEXT NULL CHECK (default_pix_key_type IS NULL OR default_pix_key_type IN ('cpf', 'cnpj', 'email', 'phone', 'random')),
  default_pix_key TEXT NULL,
  activated_by_admin_id TEXT NULL,
  activated_by_admin_email TEXT NULL,
  activated_at BIGINT NOT NULL CHECK (activated_at > 0),
  deactivated_at BIGINT NULL,
  created_at BIGINT NOT NULL CHECK (created_at > 0),
  updated_at BIGINT NOT NULL CHECK (updated_at > 0)
);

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

-- 2. CARTEIRA FINANCEIRA DO PARCEIRO (EM CENTAVOS INTEIROS)
CREATE TABLE IF NOT EXISTS public.partner_wallets (
  partner_user_id TEXT PRIMARY KEY REFERENCES public.partners(user_id) ON DELETE CASCADE,
  available_cents BIGINT NOT NULL DEFAULT 0 CHECK (available_cents >= 0),
  reserved_cents BIGINT NOT NULL DEFAULT 0 CHECK (reserved_cents >= 0),
  total_earned_cents BIGINT NOT NULL DEFAULT 0 CHECK (total_earned_cents >= 0),
  total_withdrawn_cents BIGINT NOT NULL DEFAULT 0 CHECK (total_withdrawn_cents >= 0),
  created_at BIGINT NOT NULL CHECK (created_at > 0),
  updated_at BIGINT NOT NULL CHECK (updated_at > 0)
);

ALTER TABLE public.partner_wallets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role only partner_wallets" ON public.partner_wallets;
CREATE POLICY "Service role only partner_wallets"
  ON public.partner_wallets FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 3. RELACIONAMENTO PARCEIRO <-> USUÁRIO INDICADO + DATA DE CADASTRO DA INDICAÇÃO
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

-- 4. HISTÓRICO DE COMISSÕES (10% SOBRE COMPRAS ELEGÍVEIS — IDEMPOTENTE POR ORDER_ID)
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
  status TEXT NOT NULL DEFAULT 'credited' CHECK (status IN ('credited', 'reversed')),
  created_at BIGINT NOT NULL CHECK (created_at > 0),
  reversed_at BIGINT NULL
);

CREATE INDEX IF NOT EXISTS idx_partner_commissions_partner_created
  ON public.partner_commissions (partner_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_partner_commissions_referred
  ON public.partner_commissions (referred_user_id, created_at DESC);

ALTER TABLE public.partner_commissions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role only partner_commissions" ON public.partner_commissions;
CREATE POLICY "Service role only partner_commissions"
  ON public.partner_commissions FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 5. HISTÓRICO DE SAQUES (EXCLUSIVAMENTE PIX · MÍNIMO R$ 1,00 · SEM MÁXIMO · 1/DIA BRT)
CREATE TABLE IF NOT EXISTS public.partner_withdrawal_requests (
  id TEXT PRIMARY KEY,
  partner_user_id TEXT NOT NULL REFERENCES public.partners(user_id) ON DELETE RESTRICT,
  amount_cents BIGINT NOT NULL CHECK (amount_cents >= 100),
  pix_key_type TEXT NOT NULL CHECK (pix_key_type IN ('cpf', 'cnpj', 'email', 'phone', 'random')),
  pix_key TEXT NOT NULL CHECK (length(trim(pix_key)) >= 4),
  request_day_brt TEXT NOT NULL CHECK (request_day_brt ~ '^\d{4}-\d{2}-\d{2}$'),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'paid', 'rejected')),
  admin_note TEXT NULL,
  payout_reference TEXT NULL,
  processed_by_admin_id TEXT NULL,
  created_at BIGINT NOT NULL CHECK (created_at > 0),
  processed_at BIGINT NULL
);

CREATE INDEX IF NOT EXISTS idx_partner_withdrawals_partner_created
  ON public.partner_withdrawal_requests (partner_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_partner_withdrawals_status_created
  ON public.partner_withdrawal_requests (status, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_partner_withdrawals_one_per_day
  ON public.partner_withdrawal_requests (partner_user_id, request_day_brt)
  WHERE status IN ('pending', 'approved', 'paid');

ALTER TABLE public.partner_withdrawal_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role only partner_withdrawal_requests" ON public.partner_withdrawal_requests;
CREATE POLICY "Service role only partner_withdrawal_requests"
  ON public.partner_withdrawal_requests FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 6. MOVIMENTAÇÕES FINANCEIRAS IMUTÁVEIS (EXTRATO / LEDGER DA CARTEIRA)
CREATE TABLE IF NOT EXISTS public.partner_wallet_ledger (
  id TEXT PRIMARY KEY,
  partner_user_id TEXT NOT NULL REFERENCES public.partners(user_id) ON DELETE RESTRICT,
  entry_type TEXT NOT NULL CHECK (
    entry_type IN (
      'wallet_created',
      'commission_earned',
      'commission_reversal',
      'withdrawal_reserved',
      'withdrawal_paid',
      'withdrawal_refunded'
    )
  ),
  delta_cents BIGINT NOT NULL,
  balance_before_cents BIGINT NOT NULL,
  balance_after_cents BIGINT NOT NULL,
  reference_type TEXT NOT NULL CHECK (reference_type IN ('wallet', 'order', 'withdrawal', 'admin')),
  reference_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL,
  created_at BIGINT NOT NULL CHECK (created_at > 0)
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

-- 7. AUDITORIA ADMINISTRATIVA DO SISTEMA DE PARCEIROS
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
      'withdrawal_approved',
      'withdrawal_paid',
      'withdrawal_rejected'
    )
  ),
  admin_user_id TEXT NOT NULL,
  admin_email TEXT NOT NULL,
  detail TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at BIGINT NOT NULL CHECK (created_at > 0)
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
