-- =============================================================================
-- Codit — Retrospectiva "Seu ano no Codit" (W5)
-- =============================================================================
-- `get_my_year_in_review(p_year, p_tz_offset_minutes)`: só dados do próprio
-- usuário (`auth.uid()`), agregados no fuso do aparelho (deslocamento em
-- minutos, -840..840). Nenhum dado novo é coletado; nada é gravado.
-- Amigos novos e duelos voltam só como contagem (sem nomes de terceiros).
-- =============================================================================

CREATE OR REPLACE FUNCTION public.get_my_year_in_review(
  p_year INTEGER,
  p_tz_offset_minutes INTEGER DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_offset INTERVAL;
  v_start TIMESTAMPTZ;
  v_end TIMESTAMPTZ;
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Entre na sua conta para ver a retrospectiva.' USING ERRCODE = '42501';
  END IF;
  IF p_year IS NULL OR p_year < 2024 OR p_year > EXTRACT(YEAR FROM NOW())::INTEGER THEN
    RAISE EXCEPTION 'Ano inválido.' USING ERRCODE = '22023';
  END IF;

  v_offset := make_interval(mins => LEAST(GREATEST(COALESCE(p_tz_offset_minutes, 0), -840), 840));
  v_start := (make_timestamp(p_year, 1, 1, 0, 0, 0) - v_offset) AT TIME ZONE 'UTC';
  v_end := (make_timestamp(p_year + 1, 1, 1, 0, 0, 0) - v_offset) AT TIME ZONE 'UTC';

  WITH subs AS (
    SELECT
      s.lesson_id,
      s.passed,
      s.xp_earned,
      s.failed_case_ids,
      s.created_at,
      (s.created_at AT TIME ZONE 'UTC') + v_offset AS local_ts
    FROM public.exercise_submissions s
    WHERE s.user_id = v_uid
      AND s.created_at >= v_start
      AND s.created_at < v_end
  ),
  passed_lessons AS (
    SELECT DISTINCT sb.lesson_id FROM subs sb WHERE sb.passed
  ),
  study_days AS (
    SELECT DISTINCT sb.local_ts::DATE AS d FROM subs sb
  ),
  islands AS (
    SELECT sd.d - (ROW_NUMBER() OVER (ORDER BY sd.d))::INTEGER AS grp FROM study_days sd
  ),
  top_language AS (
    SELECT l.language, COUNT(*)::INTEGER AS n
    FROM passed_lessons pl
    JOIN public.lessons l ON l.id = pl.lesson_id
    GROUP BY l.language
    ORDER BY n DESC, l.language
    LIMIT 1
  ),
  busiest_day AS (
    SELECT sb.local_ts::DATE AS d, COUNT(*)::INTEGER AS n
    FROM subs sb GROUP BY 1 ORDER BY n DESC, d LIMIT 1
  ),
  busiest_hour AS (
    SELECT EXTRACT(HOUR FROM sb.local_ts)::INTEGER AS h, COUNT(*)::INTEGER AS n
    FROM subs sb GROUP BY 1 ORDER BY n DESC, h LIMIT 1
  ),
  busiest_weekday AS (
    SELECT EXTRACT(DOW FROM sb.local_ts)::INTEGER AS w, COUNT(*)::INTEGER AS n
    FROM subs sb GROUP BY 1 ORDER BY n DESC, w LIMIT 1
  ),
  failures AS (
    SELECT sb.lesson_id, fc.case_id, COUNT(*)::INTEGER AS n, MIN(sb.created_at) AS first_fail
    FROM subs sb
    CROSS JOIN LATERAL unnest(sb.failed_case_ids) AS fc(case_id)
    WHERE NOT sb.passed
    GROUP BY sb.lesson_id, fc.case_id
  ),
  toughest AS (
    SELECT
      f.n,
      l.title AS lesson_title,
      l.slug AS lesson_slug,
      (
        SELECT tc->>'label'
        FROM jsonb_array_elements(l.test_cases) AS tc
        WHERE tc->>'id' = f.case_id
        LIMIT 1
      ) AS case_label
    FROM failures f
    JOIN public.lessons l ON l.id = f.lesson_id
    WHERE EXISTS (
      SELECT 1 FROM subs p
      WHERE p.lesson_id = f.lesson_id AND p.passed AND p.created_at > f.first_fail
    )
    ORDER BY f.n DESC, f.first_fail
    LIMIT 1
  ),
  certs AS (
    SELECT COUNT(*)::INTEGER AS n,
           COALESCE(jsonb_agg(t.title ORDER BY c.issued_at) FILTER (WHERE t.title IS NOT NULL), '[]'::jsonb) AS titles
    FROM public.track_certificates c
    JOIN public.tracks t ON t.id = c.track_id
    WHERE c.user_id = v_uid AND c.issued_at >= v_start AND c.issued_at < v_end
  )
  SELECT jsonb_build_object(
    'year', p_year,
    'lessons_passed', (SELECT COUNT(*)::INTEGER FROM passed_lessons),
    'submissions', (SELECT COUNT(*)::INTEGER FROM subs),
    'xp', COALESCE((SELECT SUM(sb.xp_earned)::INTEGER FROM subs sb), 0)
      + COALESCE((
        SELECT SUM(dc.xp_bonus)::INTEGER
        FROM public.daily_challenge_completions dc
        WHERE dc.user_id = v_uid
          AND dc.challenge_date >= make_date(p_year, 1, 1)
          AND dc.challenge_date < make_date(p_year + 1, 1, 1)
      ), 0),
    'active_days', (SELECT COUNT(*)::INTEGER FROM study_days),
    'longest_streak', COALESCE((SELECT MAX(x.n) FROM (SELECT COUNT(*)::INTEGER AS n FROM islands GROUP BY grp) AS x), 0),
    'top_language', (SELECT jsonb_build_object('language', tl.language, 'lessons', tl.n) FROM top_language tl),
    'busiest_day', (SELECT jsonb_build_object('date', bd.d, 'submissions', bd.n) FROM busiest_day bd),
    'busiest_hour', (SELECT bh.h FROM busiest_hour bh),
    'busiest_weekday', (SELECT bw.w FROM busiest_weekday bw),
    'toughest_case', (
      SELECT jsonb_build_object(
        'lesson_title', tg.lesson_title,
        'lesson_slug', tg.lesson_slug,
        'case_label', tg.case_label,
        'failures', tg.n
      )
      FROM toughest tg
    ),
    'certificates', (SELECT jsonb_build_object('count', ce.n, 'titles', ce.titles) FROM certs ce),
    'exams_passed', (
      SELECT COUNT(DISTINCT a.track_id)::INTEGER
      FROM public.track_exam_attempts a
      WHERE a.user_id = v_uid AND a.passed AND a.created_at >= v_start AND a.created_at < v_end
    ),
    'duels_won', (
      SELECT COUNT(*)::INTEGER
      FROM public.code_duels d
      WHERE d.winner_id = v_uid AND d.ended_at >= v_start AND d.ended_at < v_end
    ),
    'new_friends', (
      SELECT COUNT(*)::INTEGER
      FROM public.friendships f
      WHERE f.status = 'accepted'
        AND (f.requester_id = v_uid OR f.addressee_id = v_uid)
        AND f.accepted_at >= v_start AND f.accepted_at < v_end
    )
  )
  INTO v_result;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_year_in_review(INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_year_in_review(INTEGER, INTEGER) TO authenticated;
