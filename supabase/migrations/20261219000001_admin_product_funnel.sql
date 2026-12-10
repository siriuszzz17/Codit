-- Funil de ativação e retenção para o painel de saúde do admin.
-- Derivado das tabelas que já existem (profiles, exercise_submissions,
-- track_exam_attempts): nenhum evento novo é coletado no cliente e nada sai
-- por usuário, só contagens agregadas da coorte de cadastro na janela.
--
-- Definições (contadas sobre a coorte "cadastros nos últimos p_days dias"):
--   first_attempt  enviou ao menos uma tentativa de lição
--   first_pass     teve ao menos uma tentativa aprovada
--   returned_d1    tentou uma lição 1 dia ou mais depois do cadastro
--   returned_d7    tentou uma lição 7 dias ou mais depois do cadastro
--   exam_done      fez ao menos uma prova de trilha
-- eligible_d1 / eligible_d7: quantos da coorte já têm idade para o retorno ser
-- medido (cadastro há 1 / 7 dias ou mais). A taxa certa é returned / eligible.
CREATE OR REPLACE FUNCTION public.admin_product_funnel(p_days INTEGER DEFAULT 30)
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

  RETURN (
    WITH cohort AS (
      SELECT p.id, p.created_at
      FROM public.profiles p
      WHERE p.created_at >= v_since
    ),
    activity AS (
      SELECT
        c.id,
        c.created_at,
        EXISTS (SELECT 1 FROM public.exercise_submissions s WHERE s.user_id = c.id) AS attempted,
        EXISTS (
          SELECT 1 FROM public.exercise_submissions s WHERE s.user_id = c.id AND s.passed
        ) AS passed,
        EXISTS (
          SELECT 1 FROM public.exercise_submissions s
          WHERE s.user_id = c.id AND s.created_at >= c.created_at + INTERVAL '1 day'
        ) AS back_d1,
        EXISTS (
          SELECT 1 FROM public.exercise_submissions s
          WHERE s.user_id = c.id AND s.created_at >= c.created_at + INTERVAL '7 days'
        ) AS back_d7,
        EXISTS (SELECT 1 FROM public.track_exam_attempts e WHERE e.user_id = c.id) AS examined
      FROM cohort c
    )
    SELECT jsonb_build_object(
      'since', v_since,
      'signups', count(*),
      'first_attempt', count(*) FILTER (WHERE attempted),
      'first_pass', count(*) FILTER (WHERE passed),
      'eligible_d1', count(*) FILTER (WHERE created_at <= NOW() - INTERVAL '1 day'),
      'returned_d1', count(*) FILTER (
        WHERE back_d1 AND created_at <= NOW() - INTERVAL '1 day'
      ),
      'eligible_d7', count(*) FILTER (WHERE created_at <= NOW() - INTERVAL '7 days'),
      'returned_d7', count(*) FILTER (
        WHERE back_d7 AND created_at <= NOW() - INTERVAL '7 days'
      ),
      'exam_done', count(*) FILTER (WHERE examined)
    )
    FROM activity
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_product_funnel(INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_product_funnel(INTEGER) TO authenticated;
