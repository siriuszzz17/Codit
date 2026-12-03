-- =============================================================================
-- Migration: 20261203000004_add_code_runner_rate_limits.sql
-- Objetivo:
--   1. Permitir runtime_target = 'client_sql_wasm' em sandbox_projects e learning_lesson_attempts.
--   2. Criar tabela persistente public.code_runner_rate_limits com RLS estrito
--      e RPC SECURITY DEFINER consume_code_runner_rate_limit (acesso exclusivo service_role).
-- =============================================================================

-- 1. Ampliar constraints de runtime_target para incluir SQL WASM client-side
ALTER TABLE public.sandbox_projects
  DROP CONSTRAINT IF EXISTS chk_sandbox_projects_runtime;

ALTER TABLE public.sandbox_projects
  ADD CONSTRAINT chk_sandbox_projects_runtime CHECK (
    runtime_target IN (
      'client_iframe',
      'client_pyodide',
      'client_sql_wasm',
      'remote_judge0',
      'remote_piston'
    )
  );

ALTER TABLE public.learning_lesson_attempts
  DROP CONSTRAINT IF EXISTS chk_learning_attempts_runtime;

ALTER TABLE public.learning_lesson_attempts
  ADD CONSTRAINT chk_learning_attempts_runtime CHECK (
    runtime_target IN (
      'client_iframe',
      'client_pyodide',
      'client_sql_wasm',
      'remote_judge0',
      'remote_piston'
    )
  );

-- 2. Rate limit persistente para Edge Function code-runner
CREATE TABLE IF NOT EXISTS public.code_runner_rate_limits (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  window_started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  request_count INTEGER NOT NULL DEFAULT 0,
  last_request_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.code_runner_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.code_runner_rate_limits FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.consume_code_runner_rate_limit(
  p_user_id UUID,
  p_max_requests INTEGER DEFAULT 10,
  p_window_seconds INTEGER DEFAULT 60,
  p_cooldown_seconds INTEGER DEFAULT 3
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_row public.code_runner_rate_limits%ROWTYPE;
  v_elapsed_last DOUBLE PRECISION;
  v_elapsed_window DOUBLE PRECISION;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND current_user NOT IN ('postgres', 'supabase_admin') THEN
    RAISE EXCEPTION 'Acesso negado.' USING ERRCODE = '42501';
  END IF;

  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object('allowed', FALSE, 'retry_after_seconds', p_cooldown_seconds);
  END IF;

  SELECT *
  INTO v_row
  FROM public.code_runner_rate_limits
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.code_runner_rate_limits (user_id, window_started_at, request_count, last_request_at)
    VALUES (p_user_id, v_now, 1, v_now);
    RETURN jsonb_build_object('allowed', TRUE, 'retry_after_seconds', 0);
  END IF;

  v_elapsed_last := EXTRACT(EPOCH FROM (v_now - v_row.last_request_at));
  IF v_elapsed_last < p_cooldown_seconds THEN
    RETURN jsonb_build_object(
      'allowed', FALSE,
      'retry_after_seconds', GREATEST(1, CEIL(p_cooldown_seconds - v_elapsed_last)::INTEGER)
    );
  END IF;

  v_elapsed_window := EXTRACT(EPOCH FROM (v_now - v_row.window_started_at));
  IF v_elapsed_window >= p_window_seconds THEN
    UPDATE public.code_runner_rate_limits
    SET window_started_at = v_now, request_count = 1, last_request_at = v_now
    WHERE user_id = p_user_id;
    RETURN jsonb_build_object('allowed', TRUE, 'retry_after_seconds', 0);
  END IF;

  IF v_row.request_count >= p_max_requests THEN
    RETURN jsonb_build_object(
      'allowed', FALSE,
      'retry_after_seconds', GREATEST(1, CEIL(p_window_seconds - v_elapsed_window)::INTEGER)
    );
  END IF;

  UPDATE public.code_runner_rate_limits
  SET request_count = v_row.request_count + 1, last_request_at = v_now
  WHERE user_id = p_user_id;

  RETURN jsonb_build_object('allowed', TRUE, 'retry_after_seconds', 0);
END;
$$;

REVOKE ALL ON FUNCTION public.consume_code_runner_rate_limit(UUID, INTEGER, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
