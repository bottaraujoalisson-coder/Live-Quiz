-- =============================================================================
-- MIGRAÇÃO DE SEGURANÇA — AUDITORIA COMPLETA DE CIBERSEGURANÇA (2026-12-18)
-- Idempotente. Preserva 100% dos dados existentes.
-- Corrige: VULN-13 (idempotência permanente payment_orders), VULN-18 (REVOKE
-- schema/view/functions + search_path em triggers), VULN-26 (pgcrypto schema
-- & índice conflitante de idempotency_key).
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- 1. REVOGAÇÃO GLOBAL DE PRIVILÉGIOS EM TABELAS, VIEWS E SEQUÊNCIAS PARA PUBLIC/ANON/AUTHENTICATED
-- Todo acesso ao banco ocorre exclusivamente via back-end (service_role).
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon, authenticated;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  REVOKE ALL ON FUNCTIONS FROM PUBLIC, anon, authenticated;

GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;

-- 2. PROTEGER VIEW public.v_hour_audit_ledger (VULN-18: security_invoker + REVOKE)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_views
    WHERE schemaname = 'public'
      AND viewname = 'v_hour_audit_ledger'
  ) THEN
    EXECUTE 'REVOKE ALL ON public.v_hour_audit_ledger FROM PUBLIC, anon, authenticated';
    EXECUTE 'GRANT SELECT ON public.v_hour_audit_ledger TO service_role';
    BEGIN
      EXECUTE 'ALTER VIEW public.v_hour_audit_ledger SET (security_invoker = true)';
    EXCEPTION WHEN OTHERS THEN
      -- Compatibilidade com versões antigas do Postgres sem security_invoker
      NULL;
    END;
  END IF;
END
$$;

-- 3. FIXAR search_path EM TRIGGERS FINANCEIROS PARA PREVENIR SEARCH_PATH HIJACKING
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'prevent_partner_ledger_mutation'
  ) THEN
    EXECUTE 'ALTER FUNCTION public.prevent_partner_ledger_mutation() SET search_path = public';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'enforce_partner_wallet_ledger_mutation'
  ) THEN
    EXECUTE 'ALTER FUNCTION public.enforce_partner_wallet_ledger_mutation() SET search_path = public';
  END IF;
END
$$;

-- 4. REMOVER ÍNDICE GLOBAL CONFLITANTE DE IDEMPOTENCY_KEY (MANTER ÍNDICE ESCOPADO POR PARCEIRO)
DROP INDEX IF EXISTS public.idx_partner_withdrawals_idempotency_key;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'partner_withdrawal_requests'
      AND column_name = 'idempotency_key'
  ) THEN
    EXECUTE 'CREATE UNIQUE INDEX IF NOT EXISTS idx_partner_withdrawals_partner_idempotency ON public.partner_withdrawal_requests (partner_user_id, idempotency_key) WHERE idempotency_key IS NOT NULL';
  END IF;
END
$$;

-- 5. TABELA DEDICADA DE IDEMPOTÊNCIA PERMANENTE PARA PEDIDOS DE PAGAMENTO (VULN-13)
-- Impede replay de mp_payment_id mesmo após um usuário ultrapassar 50 pedidos no JSONB.
CREATE TABLE IF NOT EXISTS public.payment_orders (
  order_id text PRIMARY KEY,
  mp_payment_id text UNIQUE,
  user_id text NOT NULL,
  package_id text NOT NULL,
  amount_cents bigint NOT NULL CHECK (amount_cents >= 0),
  duration_seconds integer NOT NULL CHECK (duration_seconds >= 0),
  status text NOT NULL DEFAULT 'pending',
  credited_at bigint,
  revoked_at bigint,
  created_at bigint NOT NULL CHECK (created_at > 0),
  updated_at bigint NOT NULL CHECK (updated_at > 0)
);

CREATE INDEX IF NOT EXISTS idx_payment_orders_user_created
  ON public.payment_orders (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_payment_orders_status
  ON public.payment_orders (status);

ALTER TABLE public.payment_orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role only payment_orders" ON public.payment_orders;
CREATE POLICY "Service role only payment_orders"
  ON public.payment_orders FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

REVOKE ALL ON public.payment_orders FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.payment_orders TO service_role;

-- 6. REFORÇAR rpc_create_sensitive_token / rpc_verify_sensitive_token CONTRA TRUNCAMENTO BCRYPT >72B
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
  v_secret_input text;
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

  -- Pre-hash secrets longer than 72 bytes with SHA-256 hex (64 chars) so bcrypt never truncates entropy
  v_secret_input := CASE
    WHEN octet_length(p_raw_secret) > 72
      THEN encode(extensions.digest(convert_to(p_raw_secret, 'UTF8'), 'sha256'), 'hex')
    ELSE p_raw_secret
  END;

  INSERT INTO public.sensitive_validation_tokens (
    token_type,
    subject_hash,
    secret_hash,
    max_attempts,
    expires_at
  ) VALUES (
    p_token_type,
    p_subject_hash,
    extensions.crypt(v_secret_input, extensions.gen_salt('bf', 10)),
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
  v_secret_input text;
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

  v_secret_input := COALESCE(p_raw_secret, '');
  IF octet_length(v_secret_input) > 72 THEN
    v_secret_input := encode(extensions.digest(convert_to(v_secret_input, 'UTF8'), 'sha256'), 'hex');
  END IF;

  IF extensions.crypt(v_secret_input, v_row.secret_hash) = v_row.secret_hash THEN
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
