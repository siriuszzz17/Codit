-- ==============================================================================
-- Codit — Mensagem fixada por conversa
-- ==============================================================================
-- Membros ativos fixam/desafixam por RPC `SECURITY DEFINER`; não há UPDATE direto
-- em `chat_conversations`. O texto-resumo é copiado no momento da fixação e é
-- limpo automaticamente se a mensagem for apagada.
-- ==============================================================================

ALTER TABLE public.chat_conversations
  ADD COLUMN IF NOT EXISTS pinned_message_id UUID
    CONSTRAINT fk_chat_conversations_pinned_message REFERENCES public.chat_messages(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS pinned_preview TEXT,
  ADD COLUMN IF NOT EXISTS pinned_by UUID
    CONSTRAINT fk_chat_conversations_pinned_by REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS pinned_at TIMESTAMPTZ;

ALTER TABLE public.chat_conversations
  DROP CONSTRAINT IF EXISTS chk_chat_conversations_pinned_preview;
ALTER TABLE public.chat_conversations
  ADD CONSTRAINT chk_chat_conversations_pinned_preview
  CHECK (pinned_preview IS NULL OR char_length(pinned_preview) <= 160);

DROP FUNCTION IF EXISTS public.set_chat_pinned_message(UUID, UUID);

CREATE OR REPLACE FUNCTION public.set_chat_pinned_message(
  p_conversation_id UUID,
  p_message_id UUID DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_type TEXT;
  v_content TEXT;
  v_preview TEXT;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_chat_member(p_conversation_id) THEN
    RAISE EXCEPTION 'Você não participa desta conversa.' USING ERRCODE = '42501';
  END IF;

  IF p_message_id IS NULL THEN
    UPDATE public.chat_conversations
    SET pinned_message_id = NULL, pinned_preview = NULL, pinned_by = NULL, pinned_at = NULL
    WHERE id = p_conversation_id;
    RETURN;
  END IF;

  SELECT m.message_type, m.content
  INTO v_type, v_content
  FROM public.chat_messages m
  WHERE m.id = p_message_id
    AND m.conversation_id = p_conversation_id
    AND m.deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Mensagem não encontrada nesta conversa.' USING ERRCODE = 'P0002';
  END IF;

  v_preview := CASE v_type
    WHEN 'image' THEN 'Imagem'
    WHEN 'file' THEN 'Arquivo'
    WHEN 'audio' THEN 'Mensagem de voz'
    WHEN 'project_share' THEN 'Projeto compartilhado'
    ELSE left(regexp_replace(COALESCE(v_content, ''), '\s+', ' ', 'g'), 160)
  END;

  UPDATE public.chat_conversations
  SET pinned_message_id = p_message_id,
      pinned_preview = v_preview,
      pinned_by = v_uid,
      pinned_at = NOW()
  WHERE id = p_conversation_id;
END;
$$;

REVOKE ALL ON FUNCTION public.set_chat_pinned_message(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_chat_pinned_message(UUID, UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.clear_pin_on_message_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL THEN
    UPDATE public.chat_conversations
    SET pinned_message_id = NULL, pinned_preview = NULL, pinned_by = NULL, pinned_at = NULL
    WHERE id = NEW.conversation_id AND pinned_message_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_chat_messages_clear_pin ON public.chat_messages;
CREATE TRIGGER trg_chat_messages_clear_pin
  AFTER UPDATE OF deleted_at ON public.chat_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.clear_pin_on_message_delete();

NOTIFY pgrst, 'reload schema';
