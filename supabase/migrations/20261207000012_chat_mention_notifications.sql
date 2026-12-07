-- Notifica participantes mencionados com @usuario em grupos (categoria 'message',
-- preferência 'messages'; a notificação também dispara o push via webhook existente).
CREATE OR REPLACE FUNCTION public.notify_on_chat_mention()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_kind VARCHAR(16);
  v_title TEXT;
  v_actor_name TEXT;
  v_recipient UUID;
BEGIN
  IF NEW.message_type IS DISTINCT FROM 'text'
     OR NEW.deleted_at IS NOT NULL
     OR position('@' IN COALESCE(NEW.content, '')) = 0 THEN
    RETURN NEW;
  END IF;

  SELECT c.kind, c.title INTO v_kind, v_title
  FROM public.chat_conversations c
  WHERE c.id = NEW.conversation_id;

  -- Em conversas diretas a mensagem já notifica o outro participante.
  IF v_kind IS DISTINCT FROM 'group' THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(NULLIF(btrim(p.full_name), ''), '@' || p.username, 'Alguém')
  INTO v_actor_name
  FROM public.profiles p
  WHERE p.id = NEW.sender_id;

  FOR v_recipient IN
    SELECT DISTINCT m.user_id
    FROM (
      SELECT lower(rtrim(match[2], '.')) AS username
      FROM regexp_matches(NEW.content, '(^|\s)@([A-Za-z0-9_.]+)', 'g') AS match
      LIMIT 10
    ) mentioned
    JOIN public.profiles p ON lower(p.username) = mentioned.username
    JOIN public.chat_conversation_members m
      ON m.user_id = p.id
     AND m.conversation_id = NEW.conversation_id
     AND m.left_at IS NULL
    WHERE p.id <> NEW.sender_id
    LIMIT 5
  LOOP
    PERFORM public.enqueue_user_notification(
      v_recipient,
      NEW.sender_id,
      'message',
      'messages',
      left(
        COALESCE(v_actor_name, 'Alguém') || ' mencionou você em "' || left(COALESCE(v_title, 'Grupo Codit'), 60) || '"',
        140
      ),
      left(btrim(NEW.content), 200),
      '/mensagens?c=' || NEW.conversation_id::TEXT,
      'mention:' || NEW.id::TEXT
    );
  END LOOP;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_on_chat_mention() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_chat_message_mention_notify ON public.chat_messages;
CREATE TRIGGER trg_chat_message_mention_notify
  AFTER INSERT ON public.chat_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_on_chat_mention();
