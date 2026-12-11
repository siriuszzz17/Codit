-- Lembrete de estudo por push, do servidor (W7.4).
--
-- A pessoa liga o lembrete no painel de notificações; o cliente grava horário e
-- fuso (`set_study_reminder_prefs`). A cada 15 min o pg_cron chama
-- `send_study_reminders()`, que escolhe quem tem sequência viva (último estudo
-- ontem, UTC), ainda não estudou hoje, passou do horário local (até 2 h de
-- tolerância) e não recebeu hoje. O envio é `enqueue_user_notification`: a linha
-- em `notifications` dispara o `send-push` pelo mesmo webhook que o banco já usa
-- (Vault `codit_push_webhook_*`), sem segredo novo. Regra espelhada em
-- `src/modules/gamification/study-reminder.ts`.

CREATE TABLE IF NOT EXISTS public.study_reminder_prefs (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  local_time TIME NOT NULL DEFAULT '19:00',
  tz_offset_minutes SMALLINT NOT NULL DEFAULT 0,
  last_sent_on DATE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_study_reminder_tz CHECK (tz_offset_minutes BETWEEN -840 AND 840)
);

ALTER TABLE public.study_reminder_prefs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.study_reminder_prefs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.study_reminder_prefs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.study_reminder_prefs TO service_role;

DROP POLICY IF EXISTS study_reminder_prefs_select_own ON public.study_reminder_prefs;
CREATE POLICY study_reminder_prefs_select_own
  ON public.study_reminder_prefs FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.set_study_reminder_prefs(
  p_enabled BOOLEAN,
  p_local_time TEXT,
  p_tz_offset_minutes INTEGER
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_time TIME;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.' USING ERRCODE = '42501';
  END IF;
  IF p_local_time IS NULL OR p_local_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN
    RAISE EXCEPTION 'Horário inválido.' USING ERRCODE = '22023';
  END IF;
  IF p_tz_offset_minutes IS NULL OR p_tz_offset_minutes NOT BETWEEN -840 AND 840 THEN
    RAISE EXCEPTION 'Fuso inválido.' USING ERRCODE = '22023';
  END IF;
  v_time := p_local_time::TIME;

  INSERT INTO public.study_reminder_prefs (user_id, enabled, local_time, tz_offset_minutes)
  VALUES (v_uid, COALESCE(p_enabled, FALSE), v_time, p_tz_offset_minutes)
  ON CONFLICT (user_id) DO UPDATE SET
    enabled = EXCLUDED.enabled,
    local_time = EXCLUDED.local_time,
    tz_offset_minutes = EXCLUDED.tz_offset_minutes,
    updated_at = NOW();
END;
$$;

REVOKE ALL ON FUNCTION public.set_study_reminder_prefs(BOOLEAN, TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_study_reminder_prefs(BOOLEAN, TEXT, INTEGER) TO authenticated;

CREATE OR REPLACE FUNCTION public.send_study_reminders()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now TIMESTAMP := NOW() AT TIME ZONE 'UTC';
  v_yesterday DATE := (NOW() AT TIME ZONE 'UTC')::DATE - 1;
  v_row RECORD;
  v_local TIMESTAMP;
  v_local_date DATE;
  v_local_min INTEGER;
  v_target_min INTEGER;
  v_count INTEGER := 0;
BEGIN
  FOR v_row IN
    SELECT r.user_id, r.local_time, r.tz_offset_minutes, r.last_sent_on, p.current_streak
    FROM public.study_reminder_prefs r
    JOIN public.profiles p ON p.id = r.user_id
    WHERE r.enabled
      AND p.current_streak > 0
      AND p.last_activity_date = v_yesterday
  LOOP
    v_local := v_now + make_interval(mins => v_row.tz_offset_minutes);
    v_local_date := v_local::DATE;
    v_local_min := EXTRACT(HOUR FROM v_local)::INTEGER * 60 + EXTRACT(MINUTE FROM v_local)::INTEGER;
    v_target_min := EXTRACT(HOUR FROM v_row.local_time)::INTEGER * 60 + EXTRACT(MINUTE FROM v_row.local_time)::INTEGER;

    IF (v_row.last_sent_on IS NULL OR v_row.last_sent_on < v_local_date)
       AND v_local_min >= v_target_min
       AND v_local_min < v_target_min + 120 THEN
      -- Sub-bloco por linha: um erro numa pessoa não impede o lembrete das outras.
      BEGIN
      PERFORM public.enqueue_user_notification(
        v_row.user_id,
        NULL,
        'streak',
        'streaks',
        'Proteja sua sequência de ' || v_row.current_streak || CASE WHEN v_row.current_streak = 1 THEN ' dia' ELSE ' dias' END,
        'Complete uma lição hoje no Codit para manter sua sequência ativa.',
        '/trilhas',
        'study-reminder:' || v_local_date::TEXT
      );
      UPDATE public.study_reminder_prefs SET last_sent_on = v_local_date WHERE user_id = v_row.user_id;
      v_count := v_count + 1;
      EXCEPTION WHEN OTHERS THEN
        CONTINUE;
      END;
    END IF;
  END LOOP;

  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.send_study_reminders() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.send_study_reminders() TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'codit-study-reminders';
    PERFORM cron.schedule(
      'codit-study-reminders',
      '*/15 * * * *',
      'SELECT public.send_study_reminders()'
    );
  END IF;
END
$$;
