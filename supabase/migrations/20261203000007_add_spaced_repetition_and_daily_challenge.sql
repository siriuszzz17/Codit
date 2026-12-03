-- ==============================================================================
-- Codit (TCC-Codit) — Épico 4: Revisão Espaçada e Desafios Diários nas Trilhas
-- ==============================================================================
-- 1. Tabela public.lesson_reviews com RLS estrita ao dono (somente SELECT direto;
--    escrita apenas via RPC SECURITY DEFINER).
-- 2. Tabela public.daily_challenge_completions com PK (user_id, challenge_date)
--    impedindo crédito duplo de XP diário.
-- 3. RPC public.schedule_lesson_review (algoritmo SM-2 adaptado) invocada também
--    automaticamente por public.record_lesson_attempt.
-- 4. RPCs public.get_daily_challenge e public.complete_daily_challenge com
--    seleção determinística por data UTC + nível do aluno, bônus de XP diário,
--    streak e novos badges (daily_challenger, daily_streak_7, memory_keeper),
--    respeitando prevent_profile_role_escalation via codit.profile_rpc.
-- 5. Extensão de public.get_learning_retention_analytics com taxa de retenção
--    por lição a partir de lesson_reviews.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Tabela public.lesson_reviews
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.lesson_reviews (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  lesson_id UUID NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
  next_review_at TIMESTAMPTZ NOT NULL,
  interval_days INTEGER NOT NULL DEFAULT 1,
  ease_factor NUMERIC(4, 2) NOT NULL DEFAULT 2.50,
  repetitions INTEGER NOT NULL DEFAULT 0,
  lapses INTEGER NOT NULL DEFAULT 0,
  reviews_total INTEGER NOT NULL DEFAULT 0,
  reviews_passed INTEGER NOT NULL DEFAULT 0,
  last_quality SMALLINT NOT NULL DEFAULT 0,
  last_reviewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, lesson_id),
  CONSTRAINT chk_lesson_reviews_interval_days CHECK (interval_days >= 0 AND interval_days <= 365),
  CONSTRAINT chk_lesson_reviews_ease_factor CHECK (ease_factor >= 1.30 AND ease_factor <= 2.80),
  CONSTRAINT chk_lesson_reviews_repetitions CHECK (repetitions >= 0),
  CONSTRAINT chk_lesson_reviews_lapses CHECK (lapses >= 0),
  CONSTRAINT chk_lesson_reviews_totals CHECK (reviews_total >= 0 AND reviews_passed >= 0 AND reviews_passed <= reviews_total),
  CONSTRAINT chk_lesson_reviews_quality CHECK (last_quality BETWEEN 0 AND 5)
);

CREATE INDEX IF NOT EXISTS idx_lesson_reviews_user_due
  ON public.lesson_reviews (user_id, next_review_at ASC);

CREATE INDEX IF NOT EXISTS idx_lesson_reviews_lesson
  ON public.lesson_reviews (lesson_id);

ALTER TABLE public.lesson_reviews ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS lesson_reviews_select_own ON public.lesson_reviews;
CREATE POLICY lesson_reviews_select_own
  ON public.lesson_reviews
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

REVOKE ALL ON TABLE public.lesson_reviews FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.lesson_reviews TO authenticated;

-- ------------------------------------------------------------------------------
-- 2. Tabela public.daily_challenge_completions
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.daily_challenge_completions (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  challenge_date DATE NOT NULL,
  lesson_id UUID NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
  xp_bonus INTEGER NOT NULL DEFAULT 25,
  hint_level_used SMALLINT NOT NULL DEFAULT 0,
  completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, challenge_date),
  CONSTRAINT chk_daily_challenge_xp_bonus CHECK (xp_bonus >= 0 AND xp_bonus <= 100),
  CONSTRAINT chk_daily_challenge_hint_level CHECK (hint_level_used BETWEEN 0 AND 3)
);

CREATE INDEX IF NOT EXISTS idx_daily_challenge_completions_user_date
  ON public.daily_challenge_completions (user_id, challenge_date DESC);

ALTER TABLE public.daily_challenge_completions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS daily_challenge_completions_select_own ON public.daily_challenge_completions;
CREATE POLICY daily_challenge_completions_select_own
  ON public.daily_challenge_completions
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

REVOKE ALL ON TABLE public.daily_challenge_completions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.daily_challenge_completions TO authenticated;

-- ------------------------------------------------------------------------------
-- 3. Helper interno de agendamento SM-2 adaptado + RPC schedule_lesson_review
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._upsert_lesson_review_internal(
  p_user_id UUID,
  p_lesson_id UUID,
  p_passed BOOLEAN,
  p_hint_level_used SMALLINT DEFAULT 0,
  p_reviewed_at TIMESTAMPTZ DEFAULT NOW()
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := COALESCE(p_reviewed_at, NOW());
  v_hint SMALLINT := LEAST(GREATEST(COALESCE(p_hint_level_used, 0), 0), 3);
  v_existing public.lesson_reviews%ROWTYPE;
  v_has_existing BOOLEAN := FALSE;
  v_quality SMALLINT;
  v_ease NUMERIC(4, 2);
  v_interval INTEGER;
  v_repetitions INTEGER;
  v_lapses INTEGER;
  v_reviews_total INTEGER;
  v_reviews_passed INTEGER;
  v_next_review_at TIMESTAMPTZ;
BEGIN
  SELECT *
  INTO v_existing
  FROM public.lesson_reviews
  WHERE user_id = p_user_id
    AND lesson_id = p_lesson_id
  FOR UPDATE;

  v_has_existing := FOUND;

  v_ease := COALESCE(v_existing.ease_factor, 2.50);
  v_interval := COALESCE(v_existing.interval_days, 0);
  v_repetitions := COALESCE(v_existing.repetitions, 0);
  v_lapses := COALESCE(v_existing.lapses, 0);
  v_reviews_total := COALESCE(v_existing.reviews_total, 0) + 1;
  v_reviews_passed := COALESCE(v_existing.reviews_passed, 0) + CASE WHEN COALESCE(p_passed, FALSE) THEN 1 ELSE 0 END;

  IF NOT COALESCE(p_passed, FALSE) THEN
    -- Erro: reinicia sequência de revisões e agenda antes (+12h)
    v_quality := 1;
    v_repetitions := 0;
    v_lapses := v_lapses + 1;
    v_interval := 1;
    v_ease := GREATEST(1.30, ROUND((v_ease - 0.20)::NUMERIC, 2));
    v_next_review_at := v_now + INTERVAL '12 hours';
  ELSIF v_hint >= 3 THEN
    -- Acerto com dica nível 3: conta como acerto fraco
    v_quality := 3;
    IF v_repetitions = 0 THEN
      v_repetitions := 1;
      v_interval := 1;
    ELSE
      v_interval := LEAST(365, GREATEST(1, ROUND(GREATEST(v_interval, 1) * 1.2)::INTEGER));
    END IF;
    v_ease := GREATEST(1.30, ROUND((v_ease - 0.14)::NUMERIC, 2));
    v_next_review_at := v_now + make_interval(days => v_interval);
  ELSIF v_hint > 0 THEN
    -- Acerto com dica nível 1 ou 2
    v_quality := 4;
    v_repetitions := v_repetitions + 1;
    IF v_repetitions = 1 THEN
      v_interval := 1;
    ELSIF v_repetitions = 2 THEN
      v_interval := 4;
    ELSE
      v_interval := LEAST(365, GREATEST(1, ROUND(GREATEST(v_interval, 1) * v_ease)::INTEGER));
    END IF;
    v_next_review_at := v_now + make_interval(days => v_interval);
  ELSE
    -- Acerto sem dica: agenda depois e eleva facilidade
    v_quality := 5;
    v_repetitions := v_repetitions + 1;
    IF v_repetitions = 1 THEN
      v_interval := 2;
    ELSIF v_repetitions = 2 THEN
      v_interval := 6;
    ELSE
      v_interval := LEAST(365, GREATEST(2, ROUND(GREATEST(v_interval, 2) * v_ease)::INTEGER));
    END IF;
    v_ease := LEAST(2.80, ROUND((v_ease + 0.10)::NUMERIC, 2));
    v_next_review_at := v_now + make_interval(days => v_interval);
  END IF;

  IF v_has_existing THEN
    UPDATE public.lesson_reviews
    SET
      next_review_at = v_next_review_at,
      interval_days = v_interval,
      ease_factor = v_ease,
      repetitions = v_repetitions,
      lapses = v_lapses,
      reviews_total = v_reviews_total,
      reviews_passed = v_reviews_passed,
      last_quality = v_quality,
      last_reviewed_at = v_now,
      updated_at = v_now
    WHERE user_id = p_user_id
      AND lesson_id = p_lesson_id;
  ELSE
    INSERT INTO public.lesson_reviews (
      user_id,
      lesson_id,
      next_review_at,
      interval_days,
      ease_factor,
      repetitions,
      lapses,
      reviews_total,
      reviews_passed,
      last_quality,
      last_reviewed_at,
      created_at,
      updated_at
    )
    VALUES (
      p_user_id,
      p_lesson_id,
      v_next_review_at,
      v_interval,
      v_ease,
      v_repetitions,
      v_lapses,
      v_reviews_total,
      v_reviews_passed,
      v_quality,
      v_now,
      v_now,
      v_now
    );
  END IF;

  RETURN jsonb_build_object(
    'lesson_id', p_lesson_id,
    'next_review_at', v_next_review_at,
    'interval_days', v_interval,
    'ease_factor', v_ease,
    'repetitions', v_repetitions,
    'lapses', v_lapses,
    'reviews_total', v_reviews_total,
    'reviews_passed', v_reviews_passed,
    'last_quality', v_quality,
    'last_reviewed_at', v_now
  );
END;
$$;

REVOKE ALL ON FUNCTION public._upsert_lesson_review_internal(UUID, UUID, BOOLEAN, SMALLINT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.schedule_lesson_review(
  p_lesson_id UUID,
  p_passed BOOLEAN,
  p_hint_level_used SMALLINT DEFAULT 0,
  p_reviewed_at TIMESTAMPTZ DEFAULT NOW()
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_lesson_exists BOOLEAN := FALSE;
  v_review JSONB;
  v_profile public.profiles%ROWTYPE;
  v_badges TEXT[] := '{}';
  v_new_badges TEXT[] := '{}';
  v_total_passed_reviews INTEGER := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória para agendar revisão.'
      USING ERRCODE = '42501';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.lessons l
    WHERE l.id = p_lesson_id
      AND l.is_published = TRUE
  )
  INTO v_lesson_exists;

  IF NOT v_lesson_exists THEN
    RAISE EXCEPTION 'Lição não encontrada ou não publicada.'
      USING ERRCODE = 'P0002';
  END IF;

  v_review := public._upsert_lesson_review_internal(
    v_user_id,
    p_lesson_id,
    COALESCE(p_passed, FALSE),
    COALESCE(p_hint_level_used, 0::SMALLINT),
    COALESCE(p_reviewed_at, NOW())
  );

  -- Badge de retenção: memory_keeper após 5 revisões aprovadas
  IF COALESCE(p_passed, FALSE) THEN
    SELECT COALESCE(SUM(lr.reviews_passed), 0)::INTEGER
    INTO v_total_passed_reviews
    FROM public.lesson_reviews lr
    WHERE lr.user_id = v_user_id;

    IF v_total_passed_reviews >= 5 THEN
      SELECT *
      INTO v_profile
      FROM public.profiles
      WHERE id = v_user_id
      FOR UPDATE;

      IF FOUND THEN
        v_badges := COALESCE(v_profile.badges, '{}');
        IF NOT ('memory_keeper' = ANY(v_badges)) THEN
          v_badges := array_append(v_badges, 'memory_keeper');
          v_new_badges := array_append(v_new_badges, 'memory_keeper');
          BEGIN
            PERFORM set_config('codit.profile_rpc', '1', true);
            UPDATE public.profiles
            SET badges = v_badges, updated_at = NOW()
            WHERE id = v_user_id;
            PERFORM set_config('codit.profile_rpc', '', true);
          EXCEPTION WHEN OTHERS THEN
            PERFORM set_config('codit.profile_rpc', '', true);
            RAISE;
          END;
        END IF;
      END IF;
    END IF;
  END IF;

  RETURN v_review || jsonb_build_object('newly_unlocked_badges', to_jsonb(v_new_badges));
END;
$$;

REVOKE ALL ON FUNCTION public.schedule_lesson_review(UUID, BOOLEAN, SMALLINT, TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.schedule_lesson_review(UUID, BOOLEAN, SMALLINT, TIMESTAMPTZ) TO authenticated;

-- ------------------------------------------------------------------------------
-- 4. Atualizar record_lesson_attempt para agendar revisão automaticamente
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_lesson_attempt(
  p_lesson_id UUID,
  p_code TEXT,
  p_passed BOOLEAN,
  p_passed_cases INTEGER,
  p_total_cases INTEGER,
  p_execution_ms INTEGER DEFAULT 0,
  p_hint_level_used SMALLINT DEFAULT 0,
  p_failed_case_ids TEXT[] DEFAULT '{}'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_lesson public.lessons%ROWTYPE;
  v_track public.tracks%ROWTYPE;
  v_progress public.user_lesson_progress%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_already_completed BOOLEAN := FALSE;
  v_effective_hint SMALLINT := LEAST(GREATEST(COALESCE(p_hint_level_used, 0), 0), 3);
  v_xp_earned INTEGER := 0;
  v_new_status VARCHAR(20);
  v_completed_at TIMESTAMPTZ;
  v_attempts_count INTEGER := 1;
  v_new_xp_total INTEGER := 0;
  v_new_streak INTEGER := 0;
  v_today DATE := (NOW() AT TIME ZONE 'UTC')::DATE;
  v_badges TEXT[] := '{}';
  v_new_badges TEXT[] := '{}';
  v_total_in_track INTEGER := 0;
  v_completed_in_track INTEGER := 0;
  v_track_badge TEXT;
  v_clean_failed_ids TEXT[] := COALESCE(p_failed_case_ids, '{}');
  v_expected_cases INTEGER := 0;
  v_review JSONB;
  v_total_passed_reviews INTEGER := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória para registrar tentativa.'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_lesson
  FROM public.lessons
  WHERE id = p_lesson_id
    AND is_published = TRUE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lição não encontrada ou não publicada.'
      USING ERRCODE = 'P0002';
  END IF;

  IF jsonb_typeof(v_lesson.test_cases) = 'array' THEN
    v_expected_cases := jsonb_array_length(v_lesson.test_cases);
  END IF;

  IF COALESCE(p_passed, FALSE) THEN
    IF (v_expected_cases > 0 AND (
         COALESCE(p_total_cases, 0) <> v_expected_cases
         OR COALESCE(p_passed_cases, 0) <> v_expected_cases
       ))
       OR COALESCE(cardinality(v_clean_failed_ids), 0) > 0
       OR char_length(btrim(COALESCE(p_code, ''))) < 10 THEN
      RAISE EXCEPTION 'Submissão inconsistente para conclusão da lição.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  SELECT *
  INTO v_track
  FROM public.tracks
  WHERE id = v_lesson.track_id;

  SELECT *
  INTO v_profile
  FROM public.profiles
  WHERE id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Perfil do usuário não encontrado.'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT *
  INTO v_progress
  FROM public.user_lesson_progress
  WHERE user_id = v_user_id
    AND lesson_id = p_lesson_id
  FOR UPDATE;

  IF FOUND AND v_progress.status = 'completed' THEN
    v_already_completed := TRUE;
  END IF;

  IF p_passed AND NOT v_already_completed THEN
    IF v_effective_hint >= 3 THEN
      v_xp_earned := GREATEST(1, FLOOR(v_lesson.xp_reward * 0.5)::INTEGER);
    ELSE
      v_xp_earned := v_lesson.xp_reward;
    END IF;
  END IF;

  INSERT INTO public.exercise_submissions (
    user_id,
    lesson_id,
    code,
    passed,
    passed_cases,
    total_cases,
    execution_ms,
    hint_level_used,
    xp_earned,
    failed_case_ids
  )
  VALUES (
    v_user_id,
    p_lesson_id,
    LEFT(COALESCE(p_code, ''), 50000),
    COALESCE(p_passed, FALSE),
    GREATEST(COALESCE(p_passed_cases, 0), 0),
    GREATEST(COALESCE(p_total_cases, 0), 0),
    GREATEST(COALESCE(p_execution_ms, 0), 0),
    v_effective_hint,
    v_xp_earned,
    v_clean_failed_ids
  );

  IF v_already_completed OR p_passed THEN
    v_new_status := 'completed';
    v_completed_at := COALESCE(v_progress.completed_at, NOW());
  ELSE
    v_new_status := 'in_progress';
    v_completed_at := NULL;
  END IF;

  IF v_progress.user_id IS NOT NULL THEN
    v_attempts_count := v_progress.attempts_count + 1;
    UPDATE public.user_lesson_progress
    SET
      status = v_new_status,
      best_code = CASE
        WHEN p_passed OR v_progress.best_code IS NULL THEN LEFT(COALESCE(p_code, ''), 50000)
        ELSE v_progress.best_code
      END,
      attempts_count = v_attempts_count,
      max_hint_level_used = GREATEST(v_progress.max_hint_level_used, v_effective_hint),
      xp_awarded = GREATEST(v_progress.xp_awarded, v_xp_earned),
      completed_at = v_completed_at,
      last_attempt_at = NOW(),
      updated_at = NOW()
    WHERE user_id = v_user_id
      AND lesson_id = p_lesson_id;
  ELSE
    v_attempts_count := 1;
    INSERT INTO public.user_lesson_progress (
      user_id,
      lesson_id,
      status,
      best_code,
      attempts_count,
      max_hint_level_used,
      xp_awarded,
      completed_at,
      last_attempt_at
    )
    VALUES (
      v_user_id,
      p_lesson_id,
      v_new_status,
      LEFT(COALESCE(p_code, ''), 50000),
      1,
      v_effective_hint,
      v_xp_earned,
      v_completed_at,
      NOW()
    );
  END IF;

  -- Agenda próxima revisão espaçada com base na tentativa atual
  v_review := public._upsert_lesson_review_internal(
    v_user_id,
    p_lesson_id,
    COALESCE(p_passed, FALSE),
    v_effective_hint,
    NOW()
  );

  v_new_xp_total := COALESCE(v_profile.xp_total, 0) + v_xp_earned;
  v_new_streak := COALESCE(v_profile.current_streak, 0);
  v_badges := COALESCE(v_profile.badges, '{}');

  IF p_passed AND NOT v_already_completed THEN
    IF v_profile.last_activity_date IS NULL THEN
      v_new_streak := 1;
    ELSIF v_profile.last_activity_date = v_today THEN
      v_new_streak := GREATEST(v_new_streak, 1);
    ELSIF v_profile.last_activity_date = (v_today - INTERVAL '1 day')::DATE THEN
      v_new_streak := v_new_streak + 1;
    ELSE
      v_new_streak := 1;
    END IF;

    IF NOT ('first_lesson' = ANY(v_badges)) THEN
      v_badges := array_append(v_badges, 'first_lesson');
      v_new_badges := array_append(v_new_badges, 'first_lesson');
    END IF;

    IF v_effective_hint = 0 AND NOT ('no_hint_solver' = ANY(v_badges)) THEN
      v_badges := array_append(v_badges, 'no_hint_solver');
      v_new_badges := array_append(v_new_badges, 'no_hint_solver');
    END IF;

    IF v_new_streak >= 3 AND NOT ('streak_3' = ANY(v_badges)) THEN
      v_badges := array_append(v_badges, 'streak_3');
      v_new_badges := array_append(v_new_badges, 'streak_3');
    END IF;

    IF v_new_streak >= 7 AND NOT ('daily_streak_7' = ANY(v_badges)) THEN
      v_badges := array_append(v_badges, 'daily_streak_7');
      v_new_badges := array_append(v_new_badges, 'daily_streak_7');
    END IF;

    SELECT COUNT(*)
    INTO v_total_in_track
    FROM public.lessons
    WHERE track_id = v_lesson.track_id
      AND is_published = TRUE;

    SELECT COUNT(*)
    INTO v_completed_in_track
    FROM public.user_lesson_progress ulp
    JOIN public.lessons l ON l.id = ulp.lesson_id
    WHERE ulp.user_id = v_user_id
      AND ulp.status = 'completed'
      AND l.track_id = v_lesson.track_id
      AND l.is_published = TRUE;

    v_track_badge := CASE
      WHEN v_track.slug IN ('fundamentos-python', 'python-na-pratica') THEN 'python_fundamentals_complete'
      ELSE 'js_fundamentals_complete'
    END;

    IF v_total_in_track > 0
      AND v_completed_in_track >= v_total_in_track
      AND NOT (v_track_badge = ANY(v_badges))
    THEN
      v_badges := array_append(v_badges, v_track_badge);
      v_new_badges := array_append(v_new_badges, v_track_badge);
    END IF;
  END IF;

  IF p_passed THEN
    SELECT COALESCE(SUM(lr.reviews_passed), 0)::INTEGER
    INTO v_total_passed_reviews
    FROM public.lesson_reviews lr
    WHERE lr.user_id = v_user_id;

    IF v_total_passed_reviews >= 5 AND NOT ('memory_keeper' = ANY(v_badges)) THEN
      v_badges := array_append(v_badges, 'memory_keeper');
      v_new_badges := array_append(v_new_badges, 'memory_keeper');
    END IF;
  END IF;

  IF (p_passed AND NOT v_already_completed) OR cardinality(v_new_badges) > 0 THEN
    BEGIN
      PERFORM set_config('codit.profile_rpc', '1', true);

      UPDATE public.profiles
      SET
        xp_total = v_new_xp_total,
        current_streak = v_new_streak,
        last_activity_date = CASE
          WHEN p_passed AND NOT v_already_completed THEN v_today
          ELSE last_activity_date
        END,
        badges = v_badges,
        updated_at = NOW()
      WHERE id = v_user_id;

      PERFORM set_config('codit.profile_rpc', '', true);
    EXCEPTION WHEN OTHERS THEN
      PERFORM set_config('codit.profile_rpc', '', true);
      RAISE;
    END;
  END IF;

  RETURN jsonb_build_object(
    'status', v_new_status,
    'already_completed', v_already_completed,
    'xp_earned', v_xp_earned,
    'xp_total', v_new_xp_total,
    'current_streak', v_new_streak,
    'badges', to_jsonb(v_badges),
    'newly_unlocked_badges', to_jsonb(v_new_badges),
    'attempts_count', v_attempts_count,
    'completed_at', v_completed_at,
    'review', v_review
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_lesson_attempt(UUID, TEXT, BOOLEAN, INTEGER, INTEGER, INTEGER, SMALLINT, TEXT[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_lesson_attempt(UUID, TEXT, BOOLEAN, INTEGER, INTEGER, INTEGER, SMALLINT, TEXT[]) TO authenticated;

-- ------------------------------------------------------------------------------
-- 5. Seleção determinística e conclusão do Desafio Diário
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._pick_daily_challenge_lesson_id(
  p_user_id UUID,
  p_date DATE
)
RETURNS TABLE (
  lesson_id UUID,
  user_level VARCHAR(20)
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_completed_count INTEGER := 0;
  v_level VARCHAR(20) := 'beginner';
  v_pool UUID[];
  v_pool_size INTEGER := 0;
  v_index INTEGER := 1;
BEGIN
  SELECT COUNT(*)::INTEGER
  INTO v_completed_count
  FROM public.user_lesson_progress ulp
  WHERE ulp.user_id = p_user_id
    AND ulp.status = 'completed';

  IF v_completed_count >= 4 THEN
    v_level := 'intermediate';
  ELSE
    v_level := 'beginner';
  END IF;

  SELECT array_agg(l.id ORDER BY t.order_index ASC, l.order_index ASC, l.id ASC)
  INTO v_pool
  FROM public.lessons l
  JOIN public.tracks t ON t.id = l.track_id
  WHERE l.is_published = TRUE
    AND t.is_published = TRUE
    AND (
      (v_level = 'beginner' AND COALESCE(l.difficulty, 'beginner') = 'beginner')
      OR (v_level = 'intermediate' AND COALESCE(l.difficulty, 'beginner') IN ('intermediate', 'advanced'))
    );

  IF v_pool IS NULL OR cardinality(v_pool) = 0 THEN
    SELECT array_agg(l.id ORDER BY t.order_index ASC, l.order_index ASC, l.id ASC)
    INTO v_pool
    FROM public.lessons l
    JOIN public.tracks t ON t.id = l.track_id
    WHERE l.is_published = TRUE
      AND t.is_published = TRUE;
  END IF;

  v_pool_size := COALESCE(cardinality(v_pool), 0);
  IF v_pool_size = 0 THEN
    RETURN;
  END IF;

  v_index := (ABS(hashtext(p_date::TEXT || ':' || v_level)) % v_pool_size) + 1;

  lesson_id := v_pool[v_index];
  user_level := v_level;
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public._pick_daily_challenge_lesson_id(UUID, DATE) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_daily_challenge(
  p_date DATE DEFAULT (NOW() AT TIME ZONE 'UTC')::DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_date DATE := COALESCE(p_date, (NOW() AT TIME ZONE 'UTC')::DATE);
  v_picked RECORD;
  v_lesson public.lessons%ROWTYPE;
  v_track public.tracks%ROWTYPE;
  v_completion public.daily_challenge_completions%ROWTYPE;
  v_completed_today BOOLEAN := FALSE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória para obter o desafio diário.'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_picked
  FROM public._pick_daily_challenge_lesson_id(v_user_id, v_date)
  LIMIT 1;

  IF v_picked.lesson_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT *
  INTO v_lesson
  FROM public.lessons
  WHERE id = v_picked.lesson_id;

  SELECT *
  INTO v_track
  FROM public.tracks
  WHERE id = v_lesson.track_id;

  SELECT *
  INTO v_completion
  FROM public.daily_challenge_completions
  WHERE user_id = v_user_id
    AND challenge_date = v_date;

  v_completed_today := FOUND;

  RETURN jsonb_build_object(
    'challenge_date', v_date,
    'user_level', v_picked.user_level,
    'xp_bonus', 25,
    'completed_today', v_completed_today,
    'completed_at', CASE WHEN v_completed_today THEN v_completion.completed_at ELSE NULL END,
    'xp_awarded_today', CASE WHEN v_completed_today THEN v_completion.xp_bonus ELSE 0 END,
    'track_title', v_track.title,
    'track_slug', v_track.slug,
    'lesson', jsonb_build_object(
      'id', v_lesson.id,
      'track_id', v_lesson.track_id,
      'slug', v_lesson.slug,
      'title', v_lesson.title,
      'summary', v_lesson.summary,
      'content_md', v_lesson.content_md,
      'starter_code', v_lesson.starter_code,
      'language', v_lesson.language,
      'difficulty', COALESCE(v_lesson.difficulty, 'beginner'),
      'order_index', v_lesson.order_index,
      'xp_reward', v_lesson.xp_reward,
      'test_cases', v_lesson.test_cases,
      'is_published', v_lesson.is_published,
      'created_at', v_lesson.created_at,
      'updated_at', v_lesson.updated_at
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_daily_challenge(DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_daily_challenge(DATE) TO authenticated;

CREATE OR REPLACE FUNCTION public.complete_daily_challenge(
  p_lesson_id UUID,
  p_code TEXT,
  p_passed BOOLEAN,
  p_passed_cases INTEGER,
  p_total_cases INTEGER,
  p_execution_ms INTEGER DEFAULT 0,
  p_hint_level_used SMALLINT DEFAULT 0,
  p_failed_case_ids TEXT[] DEFAULT '{}'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_today DATE := (NOW() AT TIME ZONE 'UTC')::DATE;
  v_picked RECORD;
  v_lesson public.lessons%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_effective_hint SMALLINT := LEAST(GREATEST(COALESCE(p_hint_level_used, 0), 0), 3);
  v_clean_failed_ids TEXT[] := COALESCE(p_failed_case_ids, '{}');
  v_expected_cases INTEGER := 0;
  v_bonus_xp INTEGER := 0;
  v_inserted_date DATE;
  v_already_claimed BOOLEAN := FALSE;
  v_new_xp_total INTEGER := 0;
  v_new_streak INTEGER := 0;
  v_badges TEXT[] := '{}';
  v_new_badges TEXT[] := '{}';
  v_review JSONB;
  v_total_passed_reviews INTEGER := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória para concluir o desafio diário.'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_picked
  FROM public._pick_daily_challenge_lesson_id(v_user_id, v_today)
  LIMIT 1;

  IF v_picked.lesson_id IS NULL OR v_picked.lesson_id <> p_lesson_id THEN
    RAISE EXCEPTION 'Esta lição não corresponde ao desafio diário de hoje.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_lesson
  FROM public.lessons
  WHERE id = p_lesson_id
    AND is_published = TRUE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lição não encontrada ou não publicada.'
      USING ERRCODE = 'P0002';
  END IF;

  IF jsonb_typeof(v_lesson.test_cases) = 'array' THEN
    v_expected_cases := jsonb_array_length(v_lesson.test_cases);
  END IF;

  IF COALESCE(p_passed, FALSE) THEN
    IF (v_expected_cases > 0 AND (
         COALESCE(p_total_cases, 0) <> v_expected_cases
         OR COALESCE(p_passed_cases, 0) <> v_expected_cases
       ))
       OR COALESCE(cardinality(v_clean_failed_ids), 0) > 0
       OR char_length(btrim(COALESCE(p_code, ''))) < 10 THEN
      RAISE EXCEPTION 'Submissão inconsistente para conclusão do desafio diário.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  SELECT *
  INTO v_profile
  FROM public.profiles
  WHERE id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Perfil do usuário não encontrado.'
      USING ERRCODE = 'P0002';
  END IF;

  -- Atualiza agenda de revisão espaçada mesmo em erro ou repetição
  v_review := public._upsert_lesson_review_internal(
    v_user_id,
    p_lesson_id,
    COALESCE(p_passed, FALSE),
    v_effective_hint,
    NOW()
  );

  v_new_xp_total := COALESCE(v_profile.xp_total, 0);
  v_new_streak := COALESCE(v_profile.current_streak, 0);
  v_badges := COALESCE(v_profile.badges, '{}');

  IF NOT COALESCE(p_passed, FALSE) THEN
    RETURN jsonb_build_object(
      'passed', FALSE,
      'challenge_date', v_today,
      'already_claimed', FALSE,
      'xp_earned', 0,
      'xp_total', v_new_xp_total,
      'current_streak', v_new_streak,
      'badges', to_jsonb(v_badges),
      'newly_unlocked_badges', to_jsonb(v_new_badges),
      'review', v_review
    );
  END IF;

  -- Bônus diário fixo: 25 XP (ou 15 XP se dica nível 3), limitado a 1x por dia UTC
  v_bonus_xp := CASE WHEN v_effective_hint >= 3 THEN 15 ELSE 25 END;

  INSERT INTO public.daily_challenge_completions (
    user_id,
    challenge_date,
    lesson_id,
    xp_bonus,
    hint_level_used
  )
  VALUES (
    v_user_id,
    v_today,
    p_lesson_id,
    v_bonus_xp,
    v_effective_hint
  )
  ON CONFLICT (user_id, challenge_date) DO NOTHING
  RETURNING challenge_date INTO v_inserted_date;

  IF v_inserted_date IS NULL THEN
    v_already_claimed := TRUE;
    v_bonus_xp := 0;
  ELSE
    v_new_xp_total := v_new_xp_total + v_bonus_xp;

    IF v_profile.last_activity_date IS NULL THEN
      v_new_streak := 1;
    ELSIF v_profile.last_activity_date = v_today THEN
      v_new_streak := GREATEST(v_new_streak, 1);
    ELSIF v_profile.last_activity_date = (v_today - INTERVAL '1 day')::DATE THEN
      v_new_streak := v_new_streak + 1;
    ELSE
      v_new_streak := 1;
    END IF;

    IF NOT ('daily_challenger' = ANY(v_badges)) THEN
      v_badges := array_append(v_badges, 'daily_challenger');
      v_new_badges := array_append(v_new_badges, 'daily_challenger');
    END IF;

    IF v_new_streak >= 3 AND NOT ('streak_3' = ANY(v_badges)) THEN
      v_badges := array_append(v_badges, 'streak_3');
      v_new_badges := array_append(v_new_badges, 'streak_3');
    END IF;

    IF v_new_streak >= 7 AND NOT ('daily_streak_7' = ANY(v_badges)) THEN
      v_badges := array_append(v_badges, 'daily_streak_7');
      v_new_badges := array_append(v_new_badges, 'daily_streak_7');
    END IF;

    SELECT COALESCE(SUM(lr.reviews_passed), 0)::INTEGER
    INTO v_total_passed_reviews
    FROM public.lesson_reviews lr
    WHERE lr.user_id = v_user_id;

    IF v_total_passed_reviews >= 5 AND NOT ('memory_keeper' = ANY(v_badges)) THEN
      v_badges := array_append(v_badges, 'memory_keeper');
      v_new_badges := array_append(v_new_badges, 'memory_keeper');
    END IF;

    BEGIN
      PERFORM set_config('codit.profile_rpc', '1', true);

      UPDATE public.profiles
      SET
        xp_total = v_new_xp_total,
        current_streak = v_new_streak,
        last_activity_date = v_today,
        badges = v_badges,
        updated_at = NOW()
      WHERE id = v_user_id;

      PERFORM set_config('codit.profile_rpc', '', true);
    EXCEPTION WHEN OTHERS THEN
      PERFORM set_config('codit.profile_rpc', '', true);
      RAISE;
    END;
  END IF;

  RETURN jsonb_build_object(
    'passed', TRUE,
    'challenge_date', v_today,
    'already_claimed', v_already_claimed,
    'xp_earned', v_bonus_xp,
    'xp_total', v_new_xp_total,
    'current_streak', v_new_streak,
    'badges', to_jsonb(v_badges),
    'newly_unlocked_badges', to_jsonb(v_new_badges),
    'review', v_review
  );
END;
$$;

REVOKE ALL ON FUNCTION public.complete_daily_challenge(UUID, TEXT, BOOLEAN, INTEGER, INTEGER, INTEGER, SMALLINT, TEXT[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_daily_challenge(UUID, TEXT, BOOLEAN, INTEGER, INTEGER, INTEGER, SMALLINT, TEXT[]) TO authenticated;

-- ------------------------------------------------------------------------------
-- 6. Estender get_learning_retention_analytics com taxa de retenção por lição
-- ------------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.get_learning_retention_analytics(TEXT);

CREATE OR REPLACE FUNCTION public.get_learning_retention_analytics(
  p_track_slug TEXT DEFAULT NULL
)
RETURNS TABLE (
  track_slug VARCHAR(80),
  track_title VARCHAR(140),
  lesson_id UUID,
  lesson_slug VARCHAR(100),
  lesson_title VARCHAR(160),
  order_index INTEGER,
  total_learners BIGINT,
  completed_learners BIGINT,
  completion_rate NUMERIC(5, 2),
  total_attempts BIGINT,
  avg_attempts_to_pass NUMERIC(6, 2),
  avg_duration_seconds NUMERIC(8, 2),
  avg_hint_level NUMERIC(4, 2),
  max_hint_level_used SMALLINT,
  top_failed_assertion_id VARCHAR(80),
  top_failed_assertion_label VARCHAR(180),
  top_failed_assertion_count BIGINT,
  review_total_count BIGINT,
  review_passed_count BIGINT,
  retention_rate NUMERIC(5, 2),
  due_reviews_count BIGINT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_is_admin BOOLEAN := FALSE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATION_REQUIRED' USING ERRCODE = '42501';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = v_uid
      AND p.role = 'admin'
  )
  INTO v_is_admin;

  RETURN QUERY
  WITH scoped_attempts AS (
    SELECT a.*
    FROM public.learning_lesson_attempts a
    WHERE v_is_admin OR a.user_id = v_uid
  ),
  scoped_reviews AS (
    SELECT r.*
    FROM public.lesson_reviews r
    WHERE v_is_admin OR r.user_id = v_uid
  ),
  per_user_lesson AS (
    SELECT
      sa.lesson_id,
      sa.user_id,
      COUNT(*)::BIGINT AS attempts_count,
      BOOL_OR(sa.passed) AS has_passed
    FROM scoped_attempts sa
    GROUP BY sa.lesson_id, sa.user_id
  ),
  lesson_stats AS (
    SELECT
      pul.lesson_id,
      COUNT(*)::BIGINT AS total_learners,
      COUNT(*) FILTER (WHERE pul.has_passed)::BIGINT AS completed_learners,
      COALESCE(
        ROUND(
          AVG(pul.attempts_count) FILTER (WHERE pul.has_passed)::NUMERIC,
          2
        ),
        0::NUMERIC
      ) AS avg_attempts_to_pass
    FROM per_user_lesson pul
    GROUP BY pul.lesson_id
  ),
  attempt_averages AS (
    SELECT
      sa.lesson_id,
      COUNT(*)::BIGINT AS total_attempts,
      COALESCE(ROUND(AVG(sa.duration_seconds)::NUMERIC, 2), 0::NUMERIC) AS avg_duration_seconds,
      COALESCE(ROUND(AVG(sa.hint_level_used)::NUMERIC, 2), 0::NUMERIC) AS avg_hint_level,
      COALESCE(MAX(sa.hint_level_used), 0::SMALLINT) AS max_hint_level_used
    FROM scoped_attempts sa
    GROUP BY sa.lesson_id
  ),
  failed_assertions AS (
    SELECT
      sa.lesson_id,
      sa.failed_assertion_id::VARCHAR(80) AS failed_assertion_id,
      MAX(sa.failed_assertion_label)::VARCHAR(180) AS failed_assertion_label,
      COUNT(*)::BIGINT AS fail_count,
      ROW_NUMBER() OVER (
        PARTITION BY sa.lesson_id
        ORDER BY COUNT(*) DESC, sa.failed_assertion_id ASC
      ) AS rn
    FROM scoped_attempts sa
    WHERE sa.passed = FALSE
      AND sa.failed_assertion_id IS NOT NULL
    GROUP BY sa.lesson_id, sa.failed_assertion_id
  ),
  review_stats AS (
    SELECT
      sr.lesson_id,
      COALESCE(SUM(sr.reviews_total), 0)::BIGINT AS review_total_count,
      COALESCE(SUM(sr.reviews_passed), 0)::BIGINT AS review_passed_count,
      COUNT(*) FILTER (WHERE sr.next_review_at <= NOW())::BIGINT AS due_reviews_count
    FROM scoped_reviews sr
    GROUP BY sr.lesson_id
  )
  SELECT
    t.slug::VARCHAR(80) AS track_slug,
    t.title::VARCHAR(140) AS track_title,
    l.id AS lesson_id,
    l.slug::VARCHAR(100) AS lesson_slug,
    l.title::VARCHAR(160) AS lesson_title,
    l.order_index::INTEGER,
    COALESCE(ls.total_learners, 0::BIGINT) AS total_learners,
    COALESCE(ls.completed_learners, 0::BIGINT) AS completed_learners,
    CASE
      WHEN COALESCE(ls.total_learners, 0) > 0 THEN
        ROUND((ls.completed_learners::NUMERIC / ls.total_learners::NUMERIC) * 100, 2)
      ELSE 0::NUMERIC(5, 2)
    END AS completion_rate,
    COALESCE(aa.total_attempts, 0::BIGINT) AS total_attempts,
    COALESCE(ls.avg_attempts_to_pass, 0::NUMERIC(6, 2)) AS avg_attempts_to_pass,
    COALESCE(aa.avg_duration_seconds, 0::NUMERIC(8, 2)) AS avg_duration_seconds,
    COALESCE(aa.avg_hint_level, 0::NUMERIC(4, 2)) AS avg_hint_level,
    COALESCE(aa.max_hint_level_used, 0::SMALLINT) AS max_hint_level_used,
    fa.failed_assertion_id::VARCHAR(80) AS top_failed_assertion_id,
    fa.failed_assertion_label::VARCHAR(180) AS top_failed_assertion_label,
    COALESCE(fa.fail_count, 0::BIGINT) AS top_failed_assertion_count,
    COALESCE(rs.review_total_count, 0::BIGINT) AS review_total_count,
    COALESCE(rs.review_passed_count, 0::BIGINT) AS review_passed_count,
    CASE
      WHEN COALESCE(rs.review_total_count, 0) > 0 THEN
        ROUND((rs.review_passed_count::NUMERIC / rs.review_total_count::NUMERIC) * 100, 2)
      ELSE 0::NUMERIC(5, 2)
    END AS retention_rate,
    COALESCE(rs.due_reviews_count, 0::BIGINT) AS due_reviews_count
  FROM public.lessons l
  INNER JOIN public.tracks t ON t.id = l.track_id
  LEFT JOIN lesson_stats ls ON ls.lesson_id = l.id
  LEFT JOIN attempt_averages aa ON aa.lesson_id = l.id
  LEFT JOIN failed_assertions fa ON fa.lesson_id = l.id AND fa.rn = 1
  LEFT JOIN review_stats rs ON rs.lesson_id = l.id
  WHERE t.is_published = TRUE
    AND l.is_published = TRUE
    AND (p_track_slug IS NULL OR t.slug = p_track_slug)
  ORDER BY t.order_index ASC, l.order_index ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_learning_retention_analytics(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_learning_retention_analytics(TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';
