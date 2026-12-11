-- Funil por lição para o painel de saúde (W7.5).
-- Para cada lição com tentativas na janela: quantas pessoas tentaram, quantas
-- passaram, mediana de tentativas por pessoa e quantas "pararam aqui" (não
-- concluíram a lição e não fazem nenhuma tentativa há 7 dias ou mais). Só
-- contagens agregadas; nada por usuário sai do banco.
CREATE OR REPLACE FUNCTION public.admin_lesson_dropoff(p_days INTEGER DEFAULT 30)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_since TIMESTAMPTZ;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Acesso restrito à equipe.' USING ERRCODE = '42501';
  END IF;

  v_since := NOW() - make_interval(days => LEAST(GREATEST(COALESCE(p_days, 30), 1), 365));

  RETURN COALESCE((
    WITH per_user AS (
      SELECT s.user_id, s.lesson_id,
             COUNT(*) AS attempts,
             BOOL_OR(s.passed) AS passed
      FROM public.exercise_submissions s
      WHERE s.created_at >= v_since
      GROUP BY s.user_id, s.lesson_id
    ),
    last_seen AS (
      SELECT s.user_id, MAX(s.created_at) AS last_at
      FROM public.exercise_submissions s
      WHERE s.user_id IN (SELECT user_id FROM per_user)
      GROUP BY s.user_id
    ),
    agg AS (
      SELECT pu.lesson_id,
             COUNT(*) AS tried,
             COUNT(*) FILTER (WHERE pu.passed) AS passed,
             COALESCE(percentile_cont(0.5) WITHIN GROUP (ORDER BY pu.attempts), 0) AS median_attempts,
             COUNT(*) FILTER (
               WHERE NOT pu.passed
                 AND ls.last_at < NOW() - INTERVAL '7 days'
                 AND NOT EXISTS (
                   SELECT 1 FROM public.user_lesson_progress lp
                   WHERE lp.user_id = pu.user_id AND lp.lesson_id = pu.lesson_id AND lp.status = 'completed'
                 )
             ) AS stopped
      FROM per_user pu
      JOIN last_seen ls ON ls.user_id = pu.user_id
      GROUP BY pu.lesson_id
    )
    SELECT jsonb_agg(jsonb_build_object(
      'lesson_id', l.id,
      'lesson_title', l.title,
      'lesson_order', l.order_index,
      'track_id', t.id,
      'track_title', t.title,
      'tried', a.tried,
      'passed', a.passed,
      'median_attempts', ROUND(a.median_attempts::NUMERIC, 1),
      'stopped', a.stopped
    ) ORDER BY t.order_index, l.order_index)
    FROM agg a
    JOIN public.lessons l ON l.id = a.lesson_id
    JOIN public.tracks t ON t.id = l.track_id
  ), '[]'::JSONB);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_lesson_dropoff(INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_lesson_dropoff(INTEGER) TO authenticated;
