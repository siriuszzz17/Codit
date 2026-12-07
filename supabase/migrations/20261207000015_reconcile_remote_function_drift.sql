-- Reconcilia funções cujo corpo no banco remoto divergiu da última versão
-- versionada (aplicação parcial de 20261123000003 e edição manual de
-- get_learning_analytics_summary, que passou a devolver o formato de
-- get_learning_retention_analytics e quebrava o card de progresso em /trilhas).
-- Idempotente: apenas CREATE OR REPLACE com as definições atuais do repositório.

-- Origem: 20261123000003_fix_grants_rls_and_username_cooldown.sql
CREATE OR REPLACE FUNCTION public.normalize_profile_username()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_normalized TEXT;
  v_is_privileged BOOLEAN;
  v_next_allowed TIMESTAMPTZ;
BEGIN
  v_is_privileged := (
    COALESCE(auth.role(), '') = 'service_role'
    OR current_user IN ('postgres', 'supabase_admin')
  );

  IF TG_OP = 'INSERT' THEN
    IF NEW.username IS NULL OR btrim(NEW.username) = '' THEN
      NEW.username := public.generate_unique_username(
        COALESCE(
          NULLIF(btrim(NEW.full_name), ''),
          NULLIF(split_part(COALESCE(NEW.email, ''), '@', 1), ''),
          'codit'
        ),
        NEW.id
      );
      NEW.username_changed_at := NULL;
      RETURN NEW;
    END IF;

    v_normalized := lower(regexp_replace(btrim(NEW.username), '^@+', ''));
    IF v_normalized !~ '^[a-z0-9](?:[a-z0-9._]{1,28}[a-z0-9])$'
       OR v_normalized ~ '[._]{2}' THEN
      RAISE EXCEPTION 'Formato inválido para @usuário.'
        USING ERRCODE = '23514';
    END IF;

    IF public.is_reserved_or_impersonation_username(v_normalized) THEN
      RAISE EXCEPTION 'Este @usuário é reservado ou protegido contra impersonação no Codit.'
        USING ERRCODE = '23514';
    END IF;

    NEW.username := v_normalized;
    IF NOT v_is_privileged THEN
      NEW.username_changed_at := NOW();
    END IF;
    RETURN NEW;
  END IF;

  -- TG_OP = 'UPDATE': cliente nunca pode zerar/retrodatar username_changed_at
  IF NOT v_is_privileged THEN
    NEW.username_changed_at := OLD.username_changed_at;
  END IF;

  IF NEW.username IS NULL OR btrim(NEW.username) = '' THEN
    NEW.username := OLD.username;
    RETURN NEW;
  END IF;

  v_normalized := lower(regexp_replace(btrim(NEW.username), '^@+', ''));

  IF v_normalized = lower(OLD.username) THEN
    NEW.username := OLD.username;
    RETURN NEW;
  END IF;

  IF v_normalized !~ '^[a-z0-9](?:[a-z0-9._]{1,28}[a-z0-9])$'
     OR v_normalized ~ '[._]{2}' THEN
    RAISE EXCEPTION 'Formato inválido para @usuário.'
      USING ERRCODE = '23514';
  END IF;

  IF public.is_reserved_or_impersonation_username(v_normalized) THEN
    RAISE EXCEPTION 'Este @usuário é reservado ou protegido contra impersonação no Codit.'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.username_changed_at IS NOT NULL
     AND (OLD.username_changed_at + INTERVAL '30 days') > NOW()
     AND NOT v_is_privileged THEN
    v_next_allowed := OLD.username_changed_at + INTERVAL '30 days';
    RAISE EXCEPTION 'USERNAME_COOLDOWN_ACTIVE:%',
      to_char(v_next_allowed AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
      USING ERRCODE = 'P0001',
            DETAIL = 'Intervalo mínimo de 30 dias entre alterações de @usuário.',
            HINT = 'Aguarde a data liberada para alterar seu @usuário novamente.';
  END IF;

  NEW.username := v_normalized;
  NEW.username_changed_at := NOW();
  RETURN NEW;
END;
$$;

-- Origem: 20261123000003_fix_grants_rls_and_username_cooldown.sql
CREATE OR REPLACE FUNCTION public.generate_unique_username(
  p_seed TEXT,
  p_exclude_id UUID DEFAULT NULL
)
RETURNS VARCHAR(30)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean TEXT;
  v_base TEXT;
  v_candidate VARCHAR(30);
  v_suffix TEXT;
  v_attempt INTEGER := 0;
BEGIN
  v_clean := lower(
    translate(
      COALESCE(p_seed, ''),
      'áàãâäéèêëíìîïóòõôöúùûüçñýÿÁÀÃÂÄÉÈÊËÍÌÎÏÓÒÕÔÖÚÙÛÜÇÑÝ',
      'aaaaaeeeeiiiiooooouuuucnyyaaaaaeeeeiiiiooooouuuucny'
    )
  );
  v_clean := regexp_replace(v_clean, '^@+', '');
  v_clean := regexp_replace(v_clean, '[^a-z0-9._]+', '_', 'g');
  v_clean := regexp_replace(v_clean, '[._]{2,}', '_', 'g');
  v_clean := btrim(v_clean, '._');

  IF v_clean IS NULL OR v_clean = '' THEN
    v_clean := 'codit';
  END IF;

  IF char_length(v_clean) < 3 THEN
    v_clean := v_clean || '_dev';
  END IF;

  IF public.is_reserved_or_impersonation_username(v_clean) THEN
    v_clean := v_clean || '_dev';
  END IF;

  v_base := btrim(left(v_clean, 30), '._');
  IF v_base IS NULL OR char_length(v_base) < 3 OR v_base ~ '[._]{2}' THEN
    v_base := 'codit';
  END IF;

  v_candidate := v_base;

  LOOP
    EXIT WHEN NOT EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE lower(p.username) = lower(v_candidate)
        AND (p_exclude_id IS NULL OR p.id <> p_exclude_id)
    )
    AND v_candidate ~ '^[a-z0-9](?:[a-z0-9._]{1,28}[a-z0-9])$'
    AND v_candidate !~ '[._]{2}'
    AND NOT public.is_reserved_or_impersonation_username(v_candidate);

    v_attempt := v_attempt + 1;
    IF v_attempt > 25 THEN
      v_suffix := substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
      v_candidate := 'codit_' || v_suffix;
    ELSE
      v_suffix := substr(replace(gen_random_uuid()::text, '-', ''), 1, 5);
      v_candidate := COALESCE(NULLIF(btrim(left(v_base, 24), '._'), ''), 'codit') || '_' || v_suffix;
    END IF;
  END LOOP;

  RETURN v_candidate;
END;
$$;

-- Origem: 20261123000003_fix_grants_rls_and_username_cooldown.sql
CREATE OR REPLACE FUNCTION public.guard_friendship_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.requester_id IS DISTINCT FROM OLD.requester_id
     OR NEW.addressee_id IS DISTINCT FROM OLD.addressee_id THEN
    RAISE EXCEPTION 'Não é permitido alterar os participantes de uma amizade.'
      USING ERRCODE = 'P0001';
  END IF;

  IF OLD.status = 'accepted' AND NEW.status <> 'accepted' THEN
    RAISE EXCEPTION 'Não é permitido reverter uma amizade aceita para pendente.'
      USING ERRCODE = 'P0001';
  END IF;

  IF NEW.status = 'accepted' THEN
    NEW.accepted_at := COALESCE(OLD.accepted_at, NOW());
  END IF;

  RETURN NEW;
END;
$$;

-- Origem: 20261126000007_add_observability_and_learning_analytics.sql
CREATE OR REPLACE FUNCTION public.get_learning_analytics_summary()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_total_attempts INTEGER := 0;
  v_passed_attempts INTEGER := 0;
  v_total_execution_ms BIGINT := 0;
  v_avg_execution_ms INTEGER := 0;
  v_max_hint_level INTEGER := 0;
  v_total_lessons INTEGER := 0;
  v_completed_lessons INTEGER := 0;
  v_completion_rate INTEGER := 0;
  v_lessons_breakdown JSONB := '[]'::jsonb;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.'
      USING ERRCODE = '42501';
  END IF;

  SELECT
    COUNT(*)::INTEGER,
    COUNT(*) FILTER (WHERE es.passed)::INTEGER,
    COALESCE(SUM(es.execution_ms), 0)::BIGINT,
    COALESCE(ROUND(AVG(es.execution_ms)), 0)::INTEGER,
    COALESCE(MAX(es.hint_level_used), 0)::INTEGER
  INTO
    v_total_attempts,
    v_passed_attempts,
    v_total_execution_ms,
    v_avg_execution_ms,
    v_max_hint_level
  FROM public.exercise_submissions es
  WHERE es.user_id = v_actor;

  SELECT COUNT(*)::INTEGER
  INTO v_total_lessons
  FROM public.lessons l
  WHERE l.is_published = TRUE;

  SELECT COUNT(*)::INTEGER
  INTO v_completed_lessons
  FROM public.user_lesson_progress ulp
  WHERE ulp.user_id = v_actor
    AND ulp.status = 'completed';

  IF v_total_lessons > 0 THEN
    v_completion_rate := LEAST(100, ROUND((v_completed_lessons::NUMERIC / v_total_lessons::NUMERIC) * 100)::INTEGER);
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'lesson_id', l.id,
        'slug', l.slug,
        'title', l.title,
        'status', COALESCE(ulp.status, 'not_started'),
        'attempts_count', COALESCE(ulp.attempts_count, 0),
        'max_hint_level_used', COALESCE(ulp.max_hint_level_used, 0),
        'total_execution_ms', COALESCE(sub_agg.total_ms, 0)
      )
      ORDER BY l.order_index ASC
    ),
    '[]'::jsonb
  )
  INTO v_lessons_breakdown
  FROM public.lessons l
  LEFT JOIN public.user_lesson_progress ulp
    ON ulp.lesson_id = l.id AND ulp.user_id = v_actor
  LEFT JOIN (
    SELECT
      es.lesson_id,
      COALESCE(SUM(es.execution_ms), 0)::BIGINT AS total_ms
    FROM public.exercise_submissions es
    WHERE es.user_id = v_actor
    GROUP BY es.lesson_id
  ) sub_agg ON sub_agg.lesson_id = l.id
  WHERE l.is_published = TRUE;

  RETURN jsonb_build_object(
    'total_attempts', v_total_attempts,
    'passed_attempts', v_passed_attempts,
    'total_execution_ms', v_total_execution_ms,
    'avg_execution_ms', v_avg_execution_ms,
    'max_hint_level_used', v_max_hint_level,
    'total_lessons', v_total_lessons,
    'completed_lessons', v_completed_lessons,
    'completion_rate_percent', v_completion_rate,
    'lessons', v_lessons_breakdown
  );
END;
$$;
