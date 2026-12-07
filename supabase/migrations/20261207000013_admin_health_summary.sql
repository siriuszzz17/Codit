-- Painel de saúde do admin: resumo agregado (sem dados pessoais) de erros do cliente,
-- chamadas, dispositivos de push e execuções de lição na janela informada.
CREATE OR REPLACE FUNCTION public.admin_health_summary(p_hours INTEGER DEFAULT 24)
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

  v_since := NOW() - make_interval(hours => LEAST(GREATEST(COALESCE(p_hours, 24), 1), 24 * 30));

  RETURN jsonb_build_object(
    'since', v_since,
    'errors', jsonb_build_object(
      'total', (SELECT count(*) FROM public.client_error_logs WHERE created_at >= v_since),
      'affected_users', (
        SELECT count(DISTINCT user_id) FROM public.client_error_logs WHERE created_at >= v_since
      ),
      'by_source', COALESCE((
        SELECT jsonb_agg(jsonb_build_object('source', source, 'count', n) ORDER BY n DESC)
        FROM (
          SELECT source, count(*) AS n
          FROM public.client_error_logs
          WHERE created_at >= v_since
          GROUP BY source
        ) s
      ), '[]'::jsonb),
      'top', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'error_type', error_type,
            'message', message,
            'route', route,
            'count', n,
            'last_at', last_at
          ) ORDER BY n DESC
        )
        FROM (
          SELECT error_type, message, min(route) AS route, count(*) AS n, max(created_at) AS last_at
          FROM public.client_error_logs
          WHERE created_at >= v_since
          GROUP BY error_type, message
          ORDER BY count(*) DESC
          LIMIT 10
        ) t
      ), '[]'::jsonb)
    ),
    'calls', jsonb_build_object(
      'by_status', COALESCE((
        SELECT jsonb_object_agg(status, n)
        FROM (
          SELECT status, count(*) AS n
          FROM public.call_sessions
          WHERE started_at >= v_since
          GROUP BY status
        ) c
      ), '{}'::jsonb),
      'end_reasons', COALESCE((
        SELECT jsonb_agg(jsonb_build_object('reason', reason, 'count', n) ORDER BY n DESC)
        FROM (
          SELECT COALESCE(end_reason, 'sem motivo') AS reason, count(*) AS n
          FROM public.call_sessions
          WHERE started_at >= v_since AND status IN ('ended', 'missed', 'cancelled')
          GROUP BY 1
          ORDER BY 2 DESC
          LIMIT 8
        ) r
      ), '[]'::jsonb)
    ),
    'push', jsonb_build_object(
      'devices', (SELECT count(*) FROM public.push_devices),
      'active_7d', (
        SELECT count(*) FROM public.push_devices WHERE last_seen_at >= NOW() - INTERVAL '7 days'
      ),
      'notifications', (SELECT count(*) FROM public.notifications WHERE created_at >= v_since)
    ),
    'lessons', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object('runtime', runtime_target, 'total', total, 'passed', passed)
        ORDER BY total DESC
      )
      FROM (
        SELECT runtime_target, count(*) AS total, count(*) FILTER (WHERE passed) AS passed
        FROM public.learning_lesson_attempts
        WHERE created_at >= v_since
        GROUP BY runtime_target
      ) l
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_health_summary(INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_health_summary(INTEGER) TO authenticated;
