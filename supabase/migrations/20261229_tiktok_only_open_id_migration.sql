-- =============================================================================
-- LEVEL UP LIVE — MIGRAÇÃO: LOGIN EXCLUSIVO TIKTOK OAUTH 2.0 + OPEN_ID IMUTÁVEL
-- + BACKUP DE HORAS + TABELA DE TRANSFERÊNCIA LEGADA + BLOQUEIO DE EDIÇÃO DE @
-- Data: 2026-12-29
--
-- GARANTIA DE SEGURANÇA DE DADOS:
--   - NENHUM registro de usuário ou saldo de horas existente é apagado.
--   - Script 100% idempotente (pode ser re-executado com segurança no SQL Editor).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. QUERY SQL DE BACKUP DAS HORAS ATUAIS (E VIEW ADMINISTRATIVA)
--    Colunas exatas:
--    id_antigo, email, nome, arroba_atual, horas_restantes, plano_ativo,
--    status, data_ultimo_acesso
-- -----------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.v_admin_hours_backup_export AS
WITH latest_sessions AS (
  SELECT
    user_id,
    MAX(created_at) AS last_session_at
  FROM public.app_sessions
  GROUP BY user_id
),
latest_approved_orders AS (
  SELECT
    a.id AS user_id,
    (
      SELECT ord->>'packageName'
      FROM jsonb_array_elements(COALESCE(a.metrics->'wallet'->'orders', '[]'::jsonb)) AS ord
      WHERE ord->>'status' = 'approved'
      ORDER BY COALESCE((ord->>'creditedAt')::bigint, (ord->>'updatedAt')::bigint, 0) DESC
      LIMIT 1
    ) AS last_approved_package
  FROM public.app_accounts a
)
SELECT
  a.id AS id_antigo,
  a.email AS email,
  a.display_name AS nome,
  COALESCE(
    NULLIF(trim(both '@' from COALESCE(a.tiktok_binding->>'username', '')), ''),
    NULLIF(trim(both '@' from COALESCE(a.settings->>'tiktokUsername', '')), ''),
    ''
  ) AS arroba_atual,
  CASE
    WHEN lower(a.email) = 'bottaraujoalisson@gmail.com' THEN 'ILIMITADO'
    ELSE (
      LPAD((GREATEST(0, COALESCE((a.metrics->'timeWallet'->>'availableSeconds')::bigint, 0)) / 3600)::text, 2, '0')
      || ':' ||
      LPAD(((GREATEST(0, COALESCE((a.metrics->'timeWallet'->>'availableSeconds')::bigint, 0)) % 3600) / 60)::text, 2, '0')
      || ':' ||
      LPAD((GREATEST(0, COALESCE((a.metrics->'timeWallet'->>'availableSeconds')::bigint, 0)) % 60)::text, 2, '0')
    )
  END AS horas_restantes,
  CASE
    WHEN lower(a.email) = 'bottaraujoalisson@gmail.com' THEN 'Admin Ilimitado'
    WHEN lo.last_approved_package IS NOT NULL AND length(trim(lo.last_approved_package)) > 0
      THEN lo.last_approved_package
    WHEN COALESCE((a.metrics->'timeWallet'->>'freeTrialGrantedAt')::bigint, 0) > 0
      AND GREATEST(0, COALESCE((a.metrics->'timeWallet'->>'availableSeconds')::bigint, 0)) > 0
      THEN 'Bônus Inicial (1h)'
    WHEN GREATEST(0, COALESCE((a.metrics->'timeWallet'->>'availableSeconds')::bigint, 0)) > 0
      THEN 'Saldo Administrativo / Avulso'
    ELSE 'Sem plano ativo'
  END AS plano_ativo,
  CASE
    WHEN lower(a.email) = 'bottaraujoalisson@gmail.com' THEN 'admin'
    WHEN a.metrics->'timeWallet'->'activeSession' IS NOT NULL
      AND jsonb_typeof(a.metrics->'timeWallet'->'activeSession') = 'object' THEN 'em_live'
    WHEN GREATEST(0, COALESCE((a.metrics->'timeWallet'->>'availableSeconds')::bigint, 0)) > 0 THEN 'ativo'
    ELSE 'sem_saldo'
  END AS status,
  TO_CHAR(
    TO_TIMESTAMP(
      GREATEST(
        COALESCE(ls.last_session_at, 0),
        COALESCE((a.metrics->>'lastLiveAt')::bigint, 0),
        COALESCE(a.created_at, 0)
      ) / 1000.0
    ) AT TIME ZONE 'America/Sao_Paulo',
    'YYYY-MM-DD HH24:MI:SS'
  ) AS data_ultimo_acesso
FROM public.app_accounts a
LEFT JOIN latest_sessions ls ON ls.user_id = a.id
LEFT JOIN latest_approved_orders lo ON lo.user_id = a.id
WHERE a.id NOT LIKE '__t_%'
ORDER BY a.created_at ASC;

REVOKE ALL ON public.v_admin_hours_backup_export FROM anon, authenticated;
GRANT SELECT ON public.v_admin_hours_backup_export TO service_role;

-- Para rodar o backup avulso diretamente no SQL Editor do Supabase antes da migração:
-- SELECT * FROM public.v_admin_hours_backup_export;

-- -----------------------------------------------------------------------------
-- 2. EVOLUÇÃO NÃO-DESTRUTIVA DE public.app_accounts COM tiktok_open_id IMUTÁVEL
-- -----------------------------------------------------------------------------
ALTER TABLE public.app_accounts
  ADD COLUMN IF NOT EXISTS tiktok_union_id text,
  ADD COLUMN IF NOT EXISTS tiktok_username text,
  ADD COLUMN IF NOT EXISTS tiktok_username_synced_at bigint,
  ADD COLUMN IF NOT EXISTS auth_provider text NOT NULL DEFAULT 'legacy_email',
  ADD COLUMN IF NOT EXISTS account_status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS last_login_at bigint;

-- Restrições de domínio sem apagar registros existentes
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'app_accounts_auth_provider_check'
  ) THEN
    ALTER TABLE public.app_accounts
      ADD CONSTRAINT app_accounts_auth_provider_check
      CHECK (auth_provider IN ('legacy_email', 'tiktok_oauth'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'app_accounts_account_status_check'
  ) THEN
    ALTER TABLE public.app_accounts
      ADD CONSTRAINT app_accounts_account_status_check
      CHECK (account_status IN ('active', 'migrated', 'suspended'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'app_accounts_tiktok_oauth_requires_open_id'
  ) THEN
    ALTER TABLE public.app_accounts
      ADD CONSTRAINT app_accounts_tiktok_oauth_requires_open_id
      CHECK (
        auth_provider <> 'tiktok_oauth'
        OR (tiktok_open_id IS NOT NULL AND length(trim(tiktok_open_id)) > 0)
      );
  END IF;
END $$;

-- Backfill não-destrutivo dos campos TikTok a partir das contas já existentes
UPDATE public.app_accounts
SET
  auth_provider = CASE
    WHEN tiktok_open_id IS NOT NULL AND length(trim(tiktok_open_id)) > 0 THEN 'tiktok_oauth'
    ELSE 'legacy_email'
  END,
  tiktok_username = COALESCE(
    NULLIF(trim(both '@' from COALESCE(tiktok_username, '')), ''),
    NULLIF(trim(both '@' from COALESCE(tiktok_binding->>'username', '')), ''),
    NULL
  ),
  last_login_at = COALESCE(last_login_at, created_at)
WHERE auth_provider IS DISTINCT FROM (
  CASE
    WHEN tiktok_open_id IS NOT NULL AND length(trim(tiktok_open_id)) > 0 THEN 'tiktok_oauth'
    ELSE 'legacy_email'
  END
)
OR (tiktok_username IS NULL AND tiktok_binding IS NOT NULL AND COALESCE(tiktok_binding->>'username', '') <> '')
OR last_login_at IS NULL;

-- Índice único garantindo 1 conta por tiktok_open_id
CREATE UNIQUE INDEX IF NOT EXISTS idx_app_accounts_tiktok_open_id_unique
  ON public.app_accounts (tiktok_open_id)
  WHERE tiktok_open_id IS NOT NULL AND length(trim(tiktok_open_id)) > 0;

CREATE INDEX IF NOT EXISTS idx_app_accounts_tiktok_username_lower
  ON public.app_accounts (lower(tiktok_username))
  WHERE tiktok_username IS NOT NULL AND length(trim(tiktok_username)) > 0;

-- -----------------------------------------------------------------------------
-- 3. VÍNCULO POR tiktok_open_id NAS TABELAS CRÍTICAS (PRESERVANDO FKs LEGADAS)
-- -----------------------------------------------------------------------------
ALTER TABLE public.app_sessions
  ADD COLUMN IF NOT EXISTS tiktok_open_id text;

CREATE INDEX IF NOT EXISTS idx_app_sessions_tiktok_open_id
  ON public.app_sessions (tiktok_open_id)
  WHERE tiktok_open_id IS NOT NULL;

UPDATE public.app_sessions s
SET tiktok_open_id = a.tiktok_open_id
FROM public.app_accounts a
WHERE s.user_id = a.id
  AND a.tiktok_open_id IS NOT NULL
  AND s.tiktok_open_id IS DISTINCT FROM a.tiktok_open_id;

ALTER TABLE public.live_session_history
  ADD COLUMN IF NOT EXISTS tiktok_open_id text;

CREATE INDEX IF NOT EXISTS idx_live_session_history_tiktok_open_id
  ON public.live_session_history (tiktok_open_id, started_at DESC)
  WHERE tiktok_open_id IS NOT NULL;

UPDATE public.live_session_history h
SET tiktok_open_id = a.tiktok_open_id
FROM public.app_accounts a
WHERE h.user_id = a.id
  AND a.tiktok_open_id IS NOT NULL
  AND h.tiktok_open_id IS DISTINCT FROM a.tiktok_open_id;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'platform_events'
  ) THEN
    ALTER TABLE public.platform_events
      ADD COLUMN IF NOT EXISTS tiktok_open_id text;

    CREATE INDEX IF NOT EXISTS idx_platform_events_tiktok_open_id
      ON public.platform_events (tiktok_open_id, timestamp DESC)
      WHERE tiktok_open_id IS NOT NULL;

    UPDATE public.platform_events e
    SET tiktok_open_id = a.tiktok_open_id
    FROM public.app_accounts a
    WHERE e.user_id = a.id
      AND a.tiktok_open_id IS NOT NULL
      AND e.tiktok_open_id IS DISTINCT FROM a.tiktok_open_id;
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 4. TABELA DE VÍNCULO E TRANSFERÊNCIA MANUAL DE HORAS (CONTA ANTIGA -> OPEN_ID)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.legacy_hours_transfers (
  id text PRIMARY KEY,
  legacy_account_id text NOT NULL REFERENCES public.app_accounts(id) ON DELETE RESTRICT,
  legacy_email text NOT NULL,
  legacy_display_name text NOT NULL,
  legacy_handle text,
  target_account_id text NOT NULL REFERENCES public.app_accounts(id) ON DELETE RESTRICT,
  target_tiktok_open_id text NOT NULL CHECK (length(trim(target_tiktok_open_id)) > 0),
  transferred_seconds bigint NOT NULL CHECK (transferred_seconds > 0),
  admin_user_id text NOT NULL,
  admin_email text NOT NULL,
  note text,
  transferred_at bigint NOT NULL CHECK (transferred_at > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_legacy_hours_transfers_legacy_id
  ON public.legacy_hours_transfers (legacy_account_id, transferred_at DESC);

CREATE INDEX IF NOT EXISTS idx_legacy_hours_transfers_target_open_id
  ON public.legacy_hours_transfers (target_tiktok_open_id, transferred_at DESC);

ALTER TABLE public.legacy_hours_transfers ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.legacy_hours_transfers FROM anon, authenticated;
DROP POLICY IF EXISTS "Service role only legacy_hours_transfers" ON public.legacy_hours_transfers;
CREATE POLICY "Service role only legacy_hours_transfers"
  ON public.legacy_hours_transfers FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- -----------------------------------------------------------------------------
-- 5. RLS + TRIGGER DE PROTEÇÃO CONTRA EDIÇÃO MANUAL DE tiktok_open_id E @
-- -----------------------------------------------------------------------------
REVOKE ALL ON public.app_accounts FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.guard_tiktok_identity_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- 1. tiktok_open_id é imutável depois de definido (nunca pode ser trocado)
  IF OLD.tiktok_open_id IS NOT NULL
     AND length(trim(OLD.tiktok_open_id)) > 0
     AND NEW.tiktok_open_id IS DISTINCT FROM OLD.tiktok_open_id THEN
    RAISE EXCEPTION 'Operação bloqueada: tiktok_open_id é imutável após autenticação oficial via TikTok.'
      USING ERRCODE = '42501';
  END IF;

  -- 2. Bloqueia qualquer tentativa originada de roles cliente (anon/authenticated) de editar @ ou open_id
  IF current_user NOT IN ('service_role', 'postgres', 'supabase_admin') THEN
    IF NEW.tiktok_username IS DISTINCT FROM OLD.tiktok_username
       OR NEW.tiktok_open_id IS DISTINCT FROM OLD.tiktok_open_id
       OR (NEW.tiktok_binding->>'username') IS DISTINCT FROM (OLD.tiktok_binding->>'username')
       OR (NEW.settings->>'tiktokUsername') IS DISTINCT FROM (OLD.settings->>'tiktokUsername') THEN
      RAISE EXCEPTION 'Operação bloqueada: o @ do TikTok é sincronizado exclusivamente pelo login oficial OAuth e não pode ser editado manualmente.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_tiktok_identity_columns ON public.app_accounts;
CREATE TRIGGER trg_guard_tiktok_identity_columns
  BEFORE UPDATE ON public.app_accounts
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_tiktok_identity_columns();
