-- =============================================================================
-- MIGRAÇÃO INCREMENTAL: CHAVE PIX DOS PARCEIROS + MERCADO PAGO PAYOUTS (EXCLUSIVO PIX)
-- =============================================================================

ALTER TABLE public.partners
  ADD COLUMN IF NOT EXISTS default_pix_holder_name TEXT NULL,
  ADD COLUMN IF NOT EXISTS default_pix_holder_document TEXT NULL,
  ADD COLUMN IF NOT EXISTS pix_updated_at BIGINT NULL;

ALTER TABLE public.partner_withdrawal_requests
  ADD COLUMN IF NOT EXISTS holder_name TEXT NULL,
  ADD COLUMN IF NOT EXISTS holder_document TEXT NULL,
  ADD COLUMN IF NOT EXISTS payout_id TEXT NULL,
  ADD COLUMN IF NOT EXISTS payout_transaction_id TEXT NULL,
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT NULL,
  ADD COLUMN IF NOT EXISTS mp_environment TEXT NULL,
  ADD COLUMN IF NOT EXISTS mp_status TEXT NULL,
  ADD COLUMN IF NOT EXISTS mp_status_detail TEXT NULL,
  ADD COLUMN IF NOT EXISTS payout_error TEXT NULL,
  ADD COLUMN IF NOT EXISTS last_synced_at BIGINT NULL;

ALTER TABLE public.partner_withdrawal_requests
  DROP CONSTRAINT IF EXISTS partner_withdrawal_requests_mp_environment_check;

ALTER TABLE public.partner_withdrawal_requests
  ADD CONSTRAINT partner_withdrawal_requests_mp_environment_check
  CHECK (mp_environment IS NULL OR mp_environment IN ('test', 'production'));

ALTER TABLE public.partner_withdrawal_requests
  DROP CONSTRAINT IF EXISTS partner_withdrawal_requests_status_check;

ALTER TABLE public.partner_withdrawal_requests
  ADD CONSTRAINT partner_withdrawal_requests_status_check
  CHECK (status IN ('pending', 'approved', 'processing', 'paid', 'rejected'));

DROP INDEX IF EXISTS idx_partner_withdrawals_one_per_day;
CREATE UNIQUE INDEX IF NOT EXISTS idx_partner_withdrawals_one_per_day
  ON public.partner_withdrawal_requests (partner_user_id, request_day_brt)
  WHERE status IN ('pending', 'approved', 'processing', 'paid');

CREATE UNIQUE INDEX IF NOT EXISTS idx_partner_withdrawals_idempotency_key
  ON public.partner_withdrawal_requests (idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_partner_withdrawals_payout_id
  ON public.partner_withdrawal_requests (payout_id)
  WHERE payout_id IS NOT NULL;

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
