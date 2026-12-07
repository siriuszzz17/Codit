-- Notificações de turma: nova trilha atribuída e lembrete diário de prazo (pg_cron).
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS chk_notifications_category;
ALTER TABLE public.notifications ADD CONSTRAINT chk_notifications_category CHECK (
  category IN (
    'message',
    'voice_call',
    'project_like',
    'project_comment',
    'friend_request',
    'friend_accepted',
    'group_invite',
    'classroom'
  )
);

-- Aviso aos alunos quando o professor atribui uma trilha.
CREATE OR REPLACE FUNCTION public.notify_on_classroom_assignment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner UUID;
  v_classroom TEXT;
  v_track TEXT;
  v_member UUID;
BEGIN
  SELECT c.owner_id, c.name INTO v_owner, v_classroom
  FROM public.classrooms c WHERE c.id = NEW.classroom_id;
  SELECT t.title INTO v_track FROM public.tracks t WHERE t.id = NEW.track_id;

  FOR v_member IN
    SELECT m.user_id FROM public.classroom_members m
    WHERE m.classroom_id = NEW.classroom_id AND m.user_id <> v_owner
  LOOP
    PERFORM public.enqueue_user_notification(
      v_member,
      v_owner,
      'classroom',
      'classrooms',
      left('Nova trilha em "' || left(COALESCE(v_classroom, 'Turma'), 60) || '": ' || COALESCE(v_track, 'Trilha'), 140),
      CASE WHEN NEW.due_date IS NOT NULL
        THEN 'Entrega até ' || to_char(NEW.due_date, 'DD/MM/YYYY') || '.'
        ELSE 'Toque para ver a turma.'
      END,
      '/turmas',
      'cls_assign:' || NEW.id::TEXT
    );
  END LOOP;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_on_classroom_assignment() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_classroom_assignment_notify ON public.classroom_assignments;
CREATE TRIGGER trg_classroom_assignment_notify
  AFTER INSERT ON public.classroom_assignments
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_on_classroom_assignment();

-- Lembrete para alunos com a trilha incompleta, no dia anterior e no dia do prazo
-- (fuso de São Paulo). Retorna quantos lembretes foram enfileirados.
CREATE OR REPLACE FUNCTION public.notify_classroom_due_reminders()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_today DATE := (NOW() AT TIME ZONE 'America/Sao_Paulo')::DATE;
  v_row RECORD;
  v_count INTEGER := 0;
BEGIN
  FOR v_row IN
    SELECT
      a.id AS assignment_id,
      a.due_date,
      c.owner_id,
      c.name AS classroom_name,
      t.title AS track_title,
      m.user_id
    FROM public.classroom_assignments a
    JOIN public.classrooms c ON c.id = a.classroom_id
    JOIN public.tracks t ON t.id = a.track_id
    JOIN public.classroom_members m ON m.classroom_id = a.classroom_id AND m.user_id <> c.owner_id
    WHERE a.due_date IN (v_today, v_today + 1)
      AND EXISTS (
        SELECT 1 FROM public.lessons l
        WHERE l.track_id = a.track_id AND l.is_published
          AND NOT EXISTS (
            SELECT 1 FROM public.user_lesson_progress up
            WHERE up.user_id = m.user_id AND up.lesson_id = l.id AND up.status = 'completed'
          )
      )
  LOOP
    PERFORM public.enqueue_user_notification(
      v_row.user_id,
      v_row.owner_id,
      'classroom',
      'classrooms',
      left(
        CASE WHEN v_row.due_date = v_today THEN 'Prazo hoje: ' ELSE 'Prazo amanhã: ' END
          || COALESCE(v_row.track_title, 'Trilha'),
        140
      ),
      left('Turma "' || COALESCE(v_row.classroom_name, 'Turma') || '". Termine as lições que faltam.', 240),
      '/turmas',
      'cls_due:' || v_row.assignment_id::TEXT || ':' || v_row.user_id::TEXT || ':' || (v_row.due_date - v_today)::TEXT
    );
    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_classroom_due_reminders() FROM PUBLIC, anon, authenticated;

-- 12:00 UTC = 09:00 em São Paulo.
SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'codit-classroom-due-reminders';
SELECT cron.schedule(
  'codit-classroom-due-reminders',
  '0 12 * * *',
  'SELECT public.notify_classroom_due_reminders()'
);
