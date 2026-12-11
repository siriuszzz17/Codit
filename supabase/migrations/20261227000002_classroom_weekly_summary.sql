-- ==============================================================================
-- Codit — Resumo semanal da turma (só dono ou staff)
-- ==============================================================================
-- Janela móvel de 7 dias (agora − 7 d … agora) comparada com os 7 dias anteriores.
-- Escopo: lições das trilhas atribuídas à turma + trilha privada da turma (o mesmo
-- recorte de get_classroom_progress; o professor não vê o que o aluno estuda fora
-- da turma). Devolve só @usuário e nome, nunca e-mail.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.get_classroom_weekly_summary(p_classroom_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_classroom public.classrooms%ROWTYPE;
  v_now TIMESTAMPTZ := now();
  v_week_start TIMESTAMPTZ := now() - INTERVAL '7 days';
  v_prev_start TIMESTAMPTZ := now() - INTERVAL '14 days';
  v_result JSONB;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Entre na sua conta para ver o resumo.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_classroom FROM public.classrooms c WHERE c.id = p_classroom_id;
  IF NOT FOUND OR NOT (v_classroom.owner_id = auth.uid() OR public.is_staff()) THEN
    RAISE EXCEPTION 'Somente o professor pode ver o resumo da turma.' USING ERRCODE = '42501';
  END IF;

  WITH members AS (
    SELECT m.user_id FROM public.classroom_members m WHERE m.classroom_id = p_classroom_id
  ),
  scoped AS (
    SELECT l.id, l.title, l.test_cases
    FROM public.lessons l
    WHERE l.is_published
      AND (
        l.track_id IN (SELECT a.track_id FROM public.classroom_assignments a WHERE a.classroom_id = p_classroom_id)
        OR l.track_id IN (SELECT t.id FROM public.tracks t WHERE t.classroom_id = p_classroom_id)
      )
  ),
  subs AS (
    SELECT s.user_id, s.lesson_id, s.passed, s.failed_case_ids, s.created_at
    FROM public.exercise_submissions s
    JOIN members mb ON mb.user_id = s.user_id
    WHERE s.lesson_id IN (SELECT sc.id FROM scoped sc)
      AND s.created_at >= v_prev_start
  ),
  completions AS (
    SELECT up.user_id, up.completed_at
    FROM public.user_lesson_progress up
    JOIN members mb ON mb.user_id = up.user_id
    WHERE up.status = 'completed'
      AND up.completed_at >= v_prev_start
      AND up.lesson_id IN (SELECT sc.id FROM scoped sc)
  ),
  last_seen AS (
    SELECT mb.user_id, (
      SELECT max(s.created_at) FROM public.exercise_submissions s
      WHERE s.user_id = mb.user_id AND s.lesson_id IN (SELECT sc.id FROM scoped sc)
    ) AS last_activity
    FROM members mb
  ),
  fails AS (
    SELECT su.user_id, su.lesson_id, su.failed_case_ids
    FROM subs su
    WHERE NOT su.passed AND su.created_at >= v_week_start
  ),
  fail_cases AS (
    SELECT DISTINCT ON (x.lesson_id) x.lesson_id, x.case_id, x.total
    FROM (
      SELECT f.lesson_id, c.case_id, count(*) AS total
      FROM fails f, unnest(f.failed_case_ids) AS c(case_id)
      GROUP BY f.lesson_id, c.case_id
    ) AS x
    ORDER BY x.lesson_id, x.total DESC, x.case_id
  ),
  hardest AS (
    SELECT
      f.lesson_id,
      count(*)::INTEGER AS failed_attempts,
      count(DISTINCT f.user_id)::INTEGER AS students
    FROM fails f
    GROUP BY f.lesson_id
    ORDER BY count(*) DESC, f.lesson_id
    LIMIT 5
  ),
  per_student AS (
    SELECT
      mb.user_id,
      (SELECT count(*) FROM completions co WHERE co.user_id = mb.user_id AND co.completed_at >= v_week_start)::INTEGER AS this_week,
      (SELECT count(*) FROM completions co WHERE co.user_id = mb.user_id AND co.completed_at < v_week_start)::INTEGER AS prev_week
    FROM members mb
  )
  SELECT jsonb_build_object(
    'classroom_id', v_classroom.id,
    'classroom_name', v_classroom.name,
    'window_start', v_week_start,
    'window_end', v_now,
    'has_scope', EXISTS (SELECT 1 FROM scoped),
    'total_students', (SELECT count(*) FROM members)::INTEGER,
    'active_students', (SELECT count(DISTINCT su.user_id) FROM subs su WHERE su.created_at >= v_week_start)::INTEGER,
    'active_students_prev', (SELECT count(DISTINCT su.user_id) FROM subs su WHERE su.created_at < v_week_start)::INTEGER,
    'lessons_completed', (SELECT count(*) FROM completions co WHERE co.completed_at >= v_week_start)::INTEGER,
    'lessons_completed_prev', (SELECT count(*) FROM completions co WHERE co.completed_at < v_week_start)::INTEGER,
    'inactive_students', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'user_id', ls.user_id,
        'username', pr.username,
        'full_name', pr.full_name,
        'last_activity', ls.last_activity
      ) ORDER BY ls.last_activity ASC NULLS FIRST, pr.username)
      FROM last_seen ls
      JOIN public.profiles pr ON pr.id = ls.user_id
      WHERE ls.last_activity IS NULL OR ls.last_activity < v_week_start
    ), '[]'::jsonb),
    'hardest_lessons', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'lesson_id', h.lesson_id,
        'title', sc.title,
        'failed_attempts', h.failed_attempts,
        'students', h.students,
        'top_case_label', (
          SELECT tc ->> 'label'
          FROM jsonb_array_elements(
            CASE WHEN jsonb_typeof(sc.test_cases) = 'array' THEN sc.test_cases ELSE '[]'::jsonb END
          ) AS tc
          WHERE tc ->> 'id' = fc.case_id
          LIMIT 1
        ),
        'top_case_failures', COALESCE(fc.total, 0)
      ) ORDER BY h.failed_attempts DESC, sc.title)
      FROM hardest h
      JOIN scoped sc ON sc.id = h.lesson_id
      LEFT JOIN fail_cases fc ON fc.lesson_id = h.lesson_id
    ), '[]'::jsonb),
    'highlights', COALESCE((
      SELECT jsonb_agg(row_data ORDER BY ord)
      FROM (
        SELECT
          jsonb_build_object(
            'user_id', ps.user_id,
            'username', pr.username,
            'full_name', pr.full_name,
            'completed', ps.this_week,
            'completed_prev', ps.prev_week
          ) AS row_data,
          row_number() OVER (ORDER BY ps.this_week DESC, ps.this_week - ps.prev_week DESC, pr.username) AS ord
        FROM per_student ps
        JOIN public.profiles pr ON pr.id = ps.user_id
        WHERE ps.this_week > 0
        ORDER BY ps.this_week DESC, ps.this_week - ps.prev_week DESC, pr.username
        LIMIT 3
      ) AS top
    ), '[]'::jsonb)
  ) INTO v_result;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_classroom_weekly_summary(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_classroom_weekly_summary(UUID) TO authenticated;

NOTIFY pgrst, 'reload schema';
