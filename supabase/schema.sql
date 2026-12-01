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
CREATE POLICY "Allow public read quiz_questions"
  ON public.quiz_questions FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Allow public insert quiz_questions" ON public.quiz_questions;
CREATE POLICY "Allow public insert quiz_questions"
  ON public.quiz_questions FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow public update quiz_questions" ON public.quiz_questions;
CREATE POLICY "Allow public update quiz_questions"
  ON public.quiz_questions FOR UPDATE
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow public delete quiz_questions" ON public.quiz_questions;
CREATE POLICY "Allow public delete quiz_questions"
  ON public.quiz_questions FOR DELETE
  TO anon, authenticated
  USING (true);

-- 2. TABELA DE CONTAS DE USUÁRIOS, CONFIGURAÇÕES, TORRE 3D E MÉTRICAS (public.app_accounts)
CREATE TABLE IF NOT EXISTS public.app_accounts (
  id text PRIMARY KEY,
  email text NOT NULL UNIQUE,
  display_name text NOT NULL,
  password_hash text NOT NULL,
  tiktok_open_id text UNIQUE,
  avatar_url text,
  tiktok_binding jsonb,
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  metrics jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at bigint NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_app_accounts_email
  ON public.app_accounts (email);

CREATE INDEX IF NOT EXISTS idx_app_accounts_tiktok_open_id
  ON public.app_accounts (tiktok_open_id);

ALTER TABLE public.app_accounts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Server access app_accounts select" ON public.app_accounts;
CREATE POLICY "Server access app_accounts select"
  ON public.app_accounts FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Server access app_accounts insert" ON public.app_accounts;
CREATE POLICY "Server access app_accounts insert"
  ON public.app_accounts FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "Server access app_accounts update" ON public.app_accounts;
CREATE POLICY "Server access app_accounts update"
  ON public.app_accounts FOR UPDATE
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Server access app_accounts delete" ON public.app_accounts;
CREATE POLICY "Server access app_accounts delete"
  ON public.app_accounts FOR DELETE
  TO anon, authenticated
  USING (true);

-- 3. TABELA DE SESSÕES AUTENTICADAS (public.app_sessions)
CREATE TABLE IF NOT EXISTS public.app_sessions (
  token text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.app_accounts(id) ON DELETE CASCADE,
  created_at bigint NOT NULL,
  expires_at bigint NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_app_sessions_user_id
  ON public.app_sessions (user_id);

CREATE INDEX IF NOT EXISTS idx_app_sessions_expires_at
  ON public.app_sessions (expires_at);

ALTER TABLE public.app_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Server access app_sessions select" ON public.app_sessions;
CREATE POLICY "Server access app_sessions select"
  ON public.app_sessions FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Server access app_sessions insert" ON public.app_sessions;
CREATE POLICY "Server access app_sessions insert"
  ON public.app_sessions FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "Server access app_sessions update" ON public.app_sessions;
CREATE POLICY "Server access app_sessions update"
  ON public.app_sessions FOR UPDATE
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Server access app_sessions delete" ON public.app_sessions;
CREATE POLICY "Server access app_sessions delete"
  ON public.app_sessions FOR DELETE
  TO anon, authenticated
  USING (true);

-- 4. TABELA DE HISTÓRICO DE SESSÕES DE LIVE (public.live_session_history)
CREATE TABLE IF NOT EXISTS public.live_session_history (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.app_accounts(id) ON DELETE CASCADE,
  tiktok_username text NOT NULL,
  started_at bigint NOT NULL,
  ended_at bigint NOT NULL,
  duration_minutes integer NOT NULL DEFAULT 0,
  peak_viewers integer NOT NULL DEFAULT 0,
  rounds_played integer NOT NULL DEFAULT 0,
  heroes_wins integer NOT NULL DEFAULT 0,
  villain_wins integer NOT NULL DEFAULT 0,
  gifts_received integer NOT NULL DEFAULT 0,
  diamonds_earned integer NOT NULL DEFAULT 0,
  likes_received integer NOT NULL DEFAULT 0,
  new_followers integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_live_session_history_user_id
  ON public.live_session_history (user_id, started_at DESC);

ALTER TABLE public.live_session_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Server access live_session_history all" ON public.live_session_history;
CREATE POLICY "Server access live_session_history all"
  ON public.live_session_history FOR ALL
  TO anon, authenticated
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
  followers_count INTEGER NOT NULL DEFAULT 0,
  partnership_type TEXT NOT NULL,
  proposal TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  admin_note TEXT NULL,
  account_id TEXT NULL,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_partnership_requests_created_at
  ON public.partnership_requests (created_at DESC);

ALTER TABLE public.partnership_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Server access partnership_requests all" ON public.partnership_requests;
CREATE POLICY "Server access partnership_requests all"
  ON public.partnership_requests FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- 7. LOGS DE EVENTOS DE CONECTIVIDADE, RECONEXÕES E ERROS DO SISTEMA
CREATE TABLE IF NOT EXISTS public.platform_events (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  severity TEXT NOT NULL,
  message TEXT NOT NULL,
  detail TEXT NULL,
  user_id TEXT NULL,
  user_email TEXT NULL,
  tiktok_username TEXT NULL,
  timestamp BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_platform_events_timestamp
  ON public.platform_events (timestamp DESC);

ALTER TABLE public.platform_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Server access platform_events all" ON public.platform_events;
CREATE POLICY "Server access platform_events all"
  ON public.platform_events FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

