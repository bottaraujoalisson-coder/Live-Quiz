-- =============================================================================
-- MIGRAÇÃO DE SEGURANÇA PRÉ-PRODUÇÃO: RLS SERVICE_ROLE + REVOGAÇÃO DE RPCs
-- Idempotente. Preserva 100% dos dados existentes.
-- Todo acesso ao banco ocorre exclusivamente pelo back-end autenticado (service_role).
-- =============================================================================

-- 1. RESTRINGIR RLS DE public.quiz_questions APENAS A service_role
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

-- 2. RESTRINGIR RLS DE public.app_accounts APENAS A service_role (CONTÉM EMAIL, HASH E CARTEIRA)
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

-- 3. RESTRINGIR RLS DE public.app_sessions APENAS A service_role (CONTÉM TOKENS DE SESSÃO)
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

-- 4. RESTRINGIR RLS DE public.live_session_history APENAS A service_role
ALTER TABLE public.live_session_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Server access live_session_history all" ON public.live_session_history;
DROP POLICY IF EXISTS "Service role only live_session_history" ON public.live_session_history;

CREATE POLICY "Service role only live_session_history"
  ON public.live_session_history FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 5. RESTRINGIR RLS DE public.partnership_requests APENAS A service_role (CONTÉM PII)
ALTER TABLE public.partnership_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Server access partnership_requests all" ON public.partnership_requests;
DROP POLICY IF EXISTS "Service role only partnership_requests" ON public.partnership_requests;

CREATE POLICY "Service role only partnership_requests"
  ON public.partnership_requests FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 6. RESTRINGIR RLS DE public.platform_events APENAS A service_role (LOGS INTERNOS E EMAILS)
ALTER TABLE public.platform_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Server access platform_events all" ON public.platform_events;
DROP POLICY IF EXISTS "Service role only platform_events" ON public.platform_events;

CREATE POLICY "Service role only platform_events"
  ON public.platform_events FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 7. REVOGAR EXECUÇÃO PÚBLICA/ANON/AUTHENTICATED DAS FUNÇÕES FINANCEIRAS SECURITY DEFINER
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
