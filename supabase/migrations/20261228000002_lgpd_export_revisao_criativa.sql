-- Integração da revisão criativa: exportação LGPD das tabelas novas com dados
-- pessoais (sessões de estudo, dupla de sequência, liga, lembrete, quiz ao vivo).
-- `activity_events`, `activity_applause` e `profile_sharing_prefs` já entram pela
-- migração 20261224000002. A exclusão de conta (`delete_my_account`) apaga a linha de
-- `profiles`, e todas estas tabelas referenciam `profiles(id)` com ON DELETE CASCADE.

DO $$
BEGIN
  IF to_regprocedure('public.export_my_account_data_before_revisao_criativa()') IS NULL
     AND to_regprocedure('public.export_my_account_data()') IS NOT NULL THEN
    ALTER FUNCTION public.export_my_account_data() RENAME TO export_my_account_data_before_revisao_criativa;
    REVOKE ALL ON FUNCTION public.export_my_account_data_before_revisao_criativa() FROM PUBLIC, anon, authenticated;

    EXECUTE $fn$
      CREATE FUNCTION public.export_my_account_data()
      RETURNS JSONB
      LANGUAGE sql
      SECURITY DEFINER
      SET search_path = public, auth
      AS $body$
        SELECT public.export_my_account_data_before_revisao_criativa() || jsonb_build_object(
          'study_sessions', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
              'id', s.id, 'role', CASE WHEN s.host_id = auth.uid() THEN 'host' ELSE 'guest' END,
              'lesson_id', s.lesson_id, 'status', s.status,
              'created_at', s.created_at, 'accepted_at', s.accepted_at, 'ended_at', s.ended_at
            ) ORDER BY s.created_at)
            FROM public.study_sessions s WHERE s.host_id = auth.uid() OR s.guest_id = auth.uid()
          ), '[]'::jsonb),
          'streak_pairs', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
              'id', p.id, 'status', p.status, 'current_streak', p.current_streak,
              'best_streak', p.best_streak, 'last_both_date', p.last_both_date,
              'created_at', p.created_at, 'accepted_at', p.accepted_at
            ) ORDER BY p.created_at)
            FROM public.streak_pairs p WHERE p.user_a = auth.uid() OR p.user_b = auth.uid()
          ), '[]'::jsonb),
          'league_members', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
              'week_start', m.week_start, 'tier', m.tier,
              'entry_outcome', m.entry_outcome, 'joined_at', m.joined_at
            ) ORDER BY m.week_start)
            FROM public.league_members m WHERE m.user_id = auth.uid()
          ), '[]'::jsonb),
          'study_reminder_prefs', (
            SELECT jsonb_build_object(
              'enabled', r.enabled, 'local_time', r.local_time,
              'tz_offset_minutes', r.tz_offset_minutes, 'updated_at', r.updated_at
            )
            FROM public.study_reminder_prefs r WHERE r.user_id = auth.uid()
          ),
          'live_quizzes_hosted', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
              'id', q.id, 'title', q.title, 'status', q.status, 'created_at', q.created_at
            ) ORDER BY q.created_at)
            FROM public.live_quizzes q WHERE q.host_id = auth.uid()
          ), '[]'::jsonb),
          'live_quiz_players', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
              'quiz_id', lp.quiz_id, 'display_name', lp.display_name,
              'score', lp.score, 'joined_at', lp.joined_at
            ) ORDER BY lp.joined_at)
            FROM public.live_quiz_players lp WHERE lp.user_id = auth.uid()
          ), '[]'::jsonb),
          'live_quiz_answers', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
              'quiz_id', la.quiz_id, 'question_index', la.question_index,
              'choice', la.choice, 'correct', la.correct, 'points', la.points,
              'answered_at', la.answered_at
            ) ORDER BY la.answered_at)
            FROM public.live_quiz_answers la WHERE la.user_id = auth.uid()
          ), '[]'::jsonb)
        );
      $body$
    $fn$;

    REVOKE ALL ON FUNCTION public.export_my_account_data() FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.export_my_account_data() TO authenticated;
  END IF;
END
$$;
