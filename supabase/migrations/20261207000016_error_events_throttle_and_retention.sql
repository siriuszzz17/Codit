-- Limite de inserção em public.error_events e public.client_error_logs e
-- retenção de 90 dias (LGPD) para dados operacionais: error_events,
-- client_error_logs, notifications, call_sessions e ai_usage_events.
--
-- error_events aceita INSERT de authenticated (o de anon foi revogado em
-- 20261128000001). Sem limite, uma conta podia encher a tabela. O gatilho
-- abaixo descarta em silêncio (RETURN NULL) o excesso por janela de 1 minuto,
-- para não gerar erro que o próprio reporter tentaria registrar de novo.

CREATE TABLE IF NOT EXISTS public.error_event_rate_limits (
  bucket_key TEXT NOT NULL,
  window_start TIMESTAMPTZ NOT NULL,
  hits INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket_key, window_start)
);

ALTER TABLE public.error_event_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.error_event_rate_limits FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.error_event_rate_limits TO service_role;

CREATE OR REPLACE FUNCTION public.throttle_error_event_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT := COALESCE(auth.role(), '');
  v_uid UUID := auth.uid();
  v_key TEXT;
  v_limit INTEGER := 30;
  v_hits INTEGER;
BEGIN
  -- Backend (service_role, cron, migrações) não sofre limite.
  IF v_role NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;

  IF v_uid IS NOT NULL THEN
    v_key := TG_TABLE_NAME || ':u:' || v_uid::text;
  ELSE
    -- Defesa extra caso o INSERT de anon volte a ser concedido.
    v_key := TG_TABLE_NAME || ':anon';
    v_limit := 60;
  END IF;

  INSERT INTO public.error_event_rate_limits AS r (bucket_key, window_start, hits)
  VALUES (v_key, date_trunc('minute', NOW()), 1)
  ON CONFLICT (bucket_key, window_start)
  DO UPDATE SET hits = r.hits + 1
  RETURNING r.hits INTO v_hits;

  IF v_hits > v_limit THEN
    RETURN NULL;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.throttle_error_event_insert() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_error_events_throttle ON public.error_events;
CREATE TRIGGER trg_error_events_throttle
  BEFORE INSERT ON public.error_events
  FOR EACH ROW
  EXECUTE FUNCTION public.throttle_error_event_insert();

DROP TRIGGER IF EXISTS trg_client_error_logs_throttle ON public.client_error_logs;
CREATE TRIGGER trg_client_error_logs_throttle
  BEFORE INSERT ON public.client_error_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.throttle_error_event_insert();

CREATE INDEX IF NOT EXISTS idx_notifications_created
  ON public.notifications (created_at);
CREATE INDEX IF NOT EXISTS idx_call_sessions_started
  ON public.call_sessions (started_at);

CREATE OR REPLACE FUNCTION public.purge_expired_operational_data()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cutoff TIMESTAMPTZ := NOW() - INTERVAL '90 days';
  v_error_events INTEGER := 0;
  v_client_errors INTEGER := 0;
  v_notifications INTEGER := 0;
  v_call_sessions INTEGER := 0;
  v_ai_usage INTEGER := 0;
BEGIN
  DELETE FROM public.error_events WHERE created_at < v_cutoff;
  GET DIAGNOSTICS v_error_events = ROW_COUNT;

  DELETE FROM public.client_error_logs WHERE created_at < v_cutoff;
  GET DIAGNOSTICS v_client_errors = ROW_COUNT;

  DELETE FROM public.notifications WHERE created_at < v_cutoff;
  GET DIAGNOSTICS v_notifications = ROW_COUNT;

  DELETE FROM public.call_sessions
  WHERE started_at < v_cutoff
    AND status NOT IN ('ringing', 'active');
  GET DIAGNOSTICS v_call_sessions = ROW_COUNT;

  DELETE FROM public.ai_usage_events WHERE created_at < v_cutoff;
  GET DIAGNOSTICS v_ai_usage = ROW_COUNT;

  DELETE FROM public.error_event_rate_limits
  WHERE window_start < NOW() - INTERVAL '1 hour';

  RETURN jsonb_build_object(
    'error_events', v_error_events,
    'client_error_logs', v_client_errors,
    'notifications', v_notifications,
    'call_sessions', v_call_sessions,
    'ai_usage_events', v_ai_usage
  );
END;
$$;

REVOKE ALL ON FUNCTION public.purge_expired_operational_data() FROM PUBLIC, anon, authenticated;

CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;

-- 06:30 UTC = 03:30 em São Paulo (fora do horário de uso).
SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'codit-purge-operational-data';
SELECT cron.schedule(
  'codit-purge-operational-data',
  '30 6 * * *',
  'SELECT public.purge_expired_operational_data()'
);
