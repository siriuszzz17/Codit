-- Endurecimento pós-auditoria (2026-12-06):
-- 1. refresh_user_discord_badges_cache deixa de ser executável por anon/authenticated.
-- 2. join_classroom limita 10 códigos inválidos por hora por usuário (retorna NULL para código inválido).
-- 3. is_staff exige sessão aal2 quando o usuário tem um fator MFA verificado.
-- 4. admin_upsert_lesson aceita lições HTML/CSS (language = 'html').

REVOKE ALL ON FUNCTION public.refresh_user_discord_badges_cache(UUID) FROM PUBLIC, anon, authenticated;

CREATE SCHEMA IF NOT EXISTS codit_internal;
REVOKE ALL ON SCHEMA codit_internal FROM PUBLIC, anon, authenticated;
CREATE TABLE IF NOT EXISTS codit_internal.classroom_join_failures (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_classroom_join_failures_user_time
  ON codit_internal.classroom_join_failures (user_id, attempted_at DESC);
REVOKE ALL ON codit_internal.classroom_join_failures FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.join_classroom(p_code TEXT)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_classroom public.classrooms%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Entre na sua conta para entrar em uma turma.' USING ERRCODE = '42501';
  END IF;

  IF (
    SELECT count(*) FROM codit_internal.classroom_join_failures
    WHERE user_id = v_uid AND attempted_at > now() - interval '1 hour'
  ) >= 10 THEN
    RAISE EXCEPTION 'Muitas tentativas com código inválido. Tente novamente em 1 hora.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_classroom FROM public.classrooms
  WHERE invite_code = upper(btrim(COALESCE(p_code, '')));

  IF NOT FOUND THEN
    -- Retorna NULL em vez de erro para que a falha fique registrada (um RAISE desfaria o INSERT).
    INSERT INTO codit_internal.classroom_join_failures (user_id) VALUES (v_uid);
    DELETE FROM codit_internal.classroom_join_failures
    WHERE user_id = v_uid AND attempted_at < now() - interval '1 day';
    RETURN NULL;
  END IF;
  IF v_classroom.owner_id = v_uid THEN
    RAISE EXCEPTION 'Você já é o professor desta turma.' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM public.classroom_members WHERE classroom_id = v_classroom.id) >= 100 THEN
    RAISE EXCEPTION 'Esta turma atingiu o limite de 100 alunos.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.classroom_members (classroom_id, user_id)
  VALUES (v_classroom.id, v_uid)
  ON CONFLICT DO NOTHING;

  RETURN v_classroom.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT (
    public.is_founder() OR (
      auth.uid() IS NOT NULL AND EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = auth.uid()
          AND p.role = 'admin'
      )
    )
  ) AND (
    COALESCE(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
    OR NOT EXISTS (
      SELECT 1 FROM auth.mfa_factors f
      WHERE f.user_id = auth.uid() AND f.status = 'verified'
    )
  );
$$;

REVOKE ALL ON FUNCTION public.is_staff() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_staff() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_upsert_lesson(
  p_id UUID,
  p_track_id UUID,
  p_slug TEXT,
  p_title TEXT,
  p_summary TEXT,
  p_content_md TEXT,
  p_starter_code TEXT,
  p_solution_code TEXT,
  p_language TEXT,
  p_order_index INT,
  p_xp_reward INT,
  p_estimated_minutes INT,
  p_hints JSONB,
  p_test_cases JSONB,
  p_assertions JSONB,
  p_is_published BOOLEAN
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_slug TEXT := lower(btrim(COALESCE(p_slug, '')));
  v_title TEXT := btrim(COALESCE(p_title, ''));
  v_id UUID;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Acesso restrito a administradores.' USING ERRCODE = '42501';
  END IF;

  IF v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' OR char_length(v_slug) > 100 THEN
    RAISE EXCEPTION 'Slug inválido: use letras minúsculas, números e hífens (até 100).' USING ERRCODE = '22023';
  END IF;
  IF char_length(v_title) = 0 OR char_length(v_title) > 160 THEN
    RAISE EXCEPTION 'O título deve ter entre 1 e 160 caracteres.' USING ERRCODE = '22023';
  END IF;
  IF p_language NOT IN ('javascript', 'python', 'typescript', 'sql', 'html') THEN
    RAISE EXCEPTION 'Linguagem inválida para lições.' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tracks WHERE id = p_track_id) THEN
    RAISE EXCEPTION 'Trilha não encontrada.' USING ERRCODE = 'P0002';
  END IF;
  IF COALESCE(p_order_index, -1) < 0 OR COALESCE(p_xp_reward, 0) NOT BETWEEN 1 AND 1000
     OR COALESCE(p_estimated_minutes, 0) NOT BETWEEN 1 AND 240 THEN
    RAISE EXCEPTION 'Ordem, XP (1-1000) ou minutos (1-240) inválidos.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p_hints) IS DISTINCT FROM 'array'
     OR jsonb_typeof(p_test_cases) IS DISTINCT FROM 'array'
     OR jsonb_typeof(p_assertions) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Dicas, casos de teste e asserções devem ser listas JSON.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_hints) > 10
     OR jsonb_array_length(p_test_cases) > 30
     OR jsonb_array_length(p_assertions) > 30 THEN
    RAISE EXCEPTION 'Limite de itens excedido (dicas 10, testes 30, asserções 30).' USING ERRCODE = '22023';
  END IF;
  IF COALESCE(p_is_published, FALSE)
     AND jsonb_array_length(p_test_cases) + jsonb_array_length(p_assertions) = 0 THEN
    RAISE EXCEPTION 'Publique somente lições com ao menos um caso de teste ou asserção.' USING ERRCODE = '22023';
  END IF;
  IF char_length(COALESCE(p_content_md, '')) > 30000
     OR char_length(COALESCE(p_starter_code, '')) > 20000
     OR char_length(COALESCE(p_solution_code, '')) > 20000
     OR char_length(COALESCE(p_summary, '')) > 600 THEN
    RAISE EXCEPTION 'Algum campo excede o tamanho máximo permitido.' USING ERRCODE = '22023';
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.lessons (
      track_id, slug, title, summary, content_md, starter_code, solution_code, language,
      order_index, xp_reward, estimated_minutes, hints, test_cases, assertions_json, is_published
    ) VALUES (
      p_track_id, v_slug, v_title, COALESCE(p_summary, ''), COALESCE(p_content_md, ''),
      COALESCE(p_starter_code, ''), COALESCE(p_solution_code, ''), p_language,
      p_order_index, p_xp_reward, p_estimated_minutes, p_hints, p_test_cases, p_assertions,
      COALESCE(p_is_published, FALSE)
    )
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.lessons SET
      track_id = p_track_id,
      slug = v_slug,
      title = v_title,
      summary = COALESCE(p_summary, ''),
      content_md = COALESCE(p_content_md, ''),
      starter_code = COALESCE(p_starter_code, ''),
      solution_code = COALESCE(p_solution_code, ''),
      language = p_language,
      order_index = p_order_index,
      xp_reward = p_xp_reward,
      estimated_minutes = p_estimated_minutes,
      hints = p_hints,
      test_cases = p_test_cases,
      assertions_json = p_assertions,
      is_published = COALESCE(p_is_published, FALSE),
      updated_at = NOW()
    WHERE id = p_id
    RETURNING id INTO v_id;

    IF v_id IS NULL THEN
      RAISE EXCEPTION 'Lição não encontrada.' USING ERRCODE = 'P0002';
    END IF;
  END IF;

  RETURN v_id;
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'Já existe uma lição com este slug.' USING ERRCODE = '22023';
END;
$$;
