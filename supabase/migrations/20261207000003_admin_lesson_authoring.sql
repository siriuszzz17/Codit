-- ==============================================================================
-- Codit — Autoria de lições pela equipe (RPCs restritas a is_staff())
-- ==============================================================================
-- `lessons`/`tracks` seguem somente leitura (publicadas) para alunos. Staff cria e
-- edita lições por RPC `SECURITY DEFINER`, sem política de escrita direta.
-- ==============================================================================

DROP FUNCTION IF EXISTS public.admin_list_lessons(UUID);

CREATE OR REPLACE FUNCTION public.admin_list_lessons(p_track_id UUID DEFAULT NULL)
RETURNS SETOF public.lessons
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Acesso restrito a administradores.' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT l.*
  FROM public.lessons l
  WHERE p_track_id IS NULL OR l.track_id = p_track_id
  ORDER BY l.track_id, l.order_index, l.slug;
END;
$$;

DROP FUNCTION IF EXISTS public.admin_list_tracks();

CREATE OR REPLACE FUNCTION public.admin_list_tracks()
RETURNS SETOF public.tracks
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Acesso restrito a administradores.' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY SELECT t.* FROM public.tracks t ORDER BY t.order_index, t.slug;
END;
$$;

DROP FUNCTION IF EXISTS public.admin_upsert_lesson(
  UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INT, INT, INT, JSONB, JSONB, JSONB, BOOLEAN
);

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
  IF p_language NOT IN ('javascript', 'python') THEN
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

REVOKE ALL ON FUNCTION public.admin_list_lessons(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_list_tracks() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_upsert_lesson(
  UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INT, INT, INT, JSONB, JSONB, JSONB, BOOLEAN
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_lessons(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_tracks() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_upsert_lesson(
  UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INT, INT, INT, JSONB, JSONB, JSONB, BOOLEAN
) TO authenticated;

NOTIFY pgrst, 'reload schema';
