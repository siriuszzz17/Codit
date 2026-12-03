-- ==============================================================================
-- Codit (TCC-Codit) — Épico 5: Mensagens de voz no chat
-- ==============================================================================
-- 1. Acrescenta message_type 'audio' em public.chat_messages (constraint, RLS
--    de INSERT e trigger on_chat_message_inserted para preview e Realtime).
-- 2. Atualiza bucket privado chat-attachments (limite 5 MB) com MIME types de
--    áudio compatíveis entre Chrome, Firefox, Safari e Android WebView.
-- 3. Atualiza política chat_attachments_insert_member para aceitar extensões
--    de áudio e cria chat_attachments_delete_own para remoção ao apagar mensagem.
-- ==============================================================================

-- 1. Constraint e política de INSERT em public.chat_messages
ALTER TABLE public.chat_messages
  DROP CONSTRAINT IF EXISTS chk_chat_messages_type;

ALTER TABLE public.chat_messages
  ADD CONSTRAINT chk_chat_messages_type CHECK (
    message_type IN ('text', 'system', 'code', 'image', 'file', 'audio', 'project_share')
  );

DROP POLICY IF EXISTS chat_messages_insert_member ON public.chat_messages;
CREATE POLICY chat_messages_insert_member
  ON public.chat_messages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = sender_id
    AND message_type IN ('text', 'code', 'image', 'file', 'audio', 'project_share')
    AND edited_at IS NULL
    AND public.can_send_chat_message(conversation_id)
    AND public.is_valid_reply_target(conversation_id, reply_to_message_id)
  );

-- 2. Trigger de inserção de mensagem: preview '[Áudio]' e broadcast privado
CREATE OR REPLACE FUNCTION public.on_chat_message_inserted()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_preview TEXT;
  v_conv_kind VARCHAR(16);
  v_conv_title TEXT;
  v_sender_name TEXT;
  v_sender_username TEXT;
  v_sender_avatar TEXT;
  v_recipient_id UUID;
  v_payload JSONB;
BEGIN
  v_preview := CASE NEW.message_type
    WHEN 'code' THEN '[Código] ' || left(btrim(NEW.content), 140)
    WHEN 'image' THEN '[Imagem] ' || left(btrim(NEW.content), 140)
    WHEN 'file' THEN '[Arquivo] ' || left(btrim(NEW.content), 140)
    WHEN 'audio' THEN '[Áudio] ' || left(btrim(NEW.content), 140)
    WHEN 'project_share' THEN '[Projeto] ' || left(btrim(NEW.content), 140)
    ELSE left(btrim(NEW.content), 160)
  END;

  UPDATE public.chat_conversations
  SET
    last_message_at = NEW.created_at,
    last_message_preview = left(v_preview, 160),
    updated_at = NOW()
  WHERE id = NEW.conversation_id;

  IF NEW.message_type IN ('text', 'code', 'image', 'file', 'audio', 'project_share') THEN
    BEGIN
      PERFORM set_config('codit.chat_rpc', '1', true);

      UPDATE public.chat_conversation_members
      SET last_read_at = GREATEST(last_read_at, NEW.created_at)
      WHERE conversation_id = NEW.conversation_id
        AND user_id = NEW.sender_id
        AND left_at IS NULL;

      PERFORM set_config('codit.chat_rpc', '', true);
    EXCEPTION WHEN OTHERS THEN
      PERFORM set_config('codit.chat_rpc', '', true);
      RAISE;
    END;

    IF NEW.deleted_at IS NULL
       AND to_regprocedure('realtime.send(jsonb,text,text,boolean)') IS NOT NULL THEN
      BEGIN
        SELECT c.kind, c.title
        INTO v_conv_kind, v_conv_title
        FROM public.chat_conversations c
        WHERE c.id = NEW.conversation_id;

        SELECT
          COALESCE(NULLIF(btrim(p.full_name), ''), '@' || p.username, 'Estudante Codit'),
          COALESCE(p.username, 'codit'),
          p.avatar_url
        INTO v_sender_name, v_sender_username, v_sender_avatar
        FROM public.public_profiles p
        WHERE p.id = NEW.sender_id;

        v_payload := jsonb_build_object(
          'conversationId', NEW.conversation_id,
          'conversationTitle', CASE
            WHEN v_conv_kind = 'group' THEN COALESCE(NULLIF(btrim(v_conv_title), ''), 'Grupo Codit')
            ELSE COALESCE(v_sender_name, 'Estudante Codit')
          END,
          'isGroup', COALESCE(v_conv_kind = 'group', FALSE),
          'senderId', NEW.sender_id,
          'senderName', COALESCE(v_sender_name, 'Estudante Codit'),
          'senderUsername', COALESCE(v_sender_username, 'codit'),
          'senderAvatarUrl', v_sender_avatar,
          'preview', left(v_preview, 140),
          'sentAt', NEW.created_at
        );

        FOR v_recipient_id IN
          SELECT m.user_id
          FROM public.chat_conversation_members m
          WHERE m.conversation_id = NEW.conversation_id
            AND m.left_at IS NULL
            AND m.user_id <> NEW.sender_id
            AND NOT public.are_users_blocked(NEW.sender_id, m.user_id)
        LOOP
          PERFORM realtime.send(
            v_payload,
            'message:notify',
            'codit:user-inbox:' || v_recipient_id::TEXT,
            TRUE
          );
        END LOOP;
      EXCEPTION WHEN OTHERS THEN
        NULL;
      END;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 3. Bucket privado chat-attachments com MIME types de áudio (limite 5 MB)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'storage'
      AND table_name = 'buckets'
  ) THEN
    INSERT INTO storage.buckets (
      id,
      name,
      public,
      file_size_limit,
      allowed_mime_types
    )
    VALUES (
      'chat-attachments',
      'chat-attachments',
      FALSE,
      5242880,
      ARRAY[
        'image/png',
        'image/jpeg',
        'image/webp',
        'image/gif',
        'text/plain',
        'text/markdown',
        'application/pdf',
        'application/zip',
        'application/x-zip-compressed',
        'application/json',
        'text/csv',
        'audio/webm',
        'audio/mp4',
        'audio/ogg',
        'audio/mpeg',
        'audio/wav'
      ]
    )
    ON CONFLICT (id) DO UPDATE SET
      public = FALSE,
      file_size_limit = 5242880,
      allowed_mime_types = ARRAY[
        'image/png',
        'image/jpeg',
        'image/webp',
        'image/gif',
        'text/plain',
        'text/markdown',
        'application/pdf',
        'application/zip',
        'application/x-zip-compressed',
        'application/json',
        'text/csv',
        'audio/webm',
        'audio/mp4',
        'audio/ogg',
        'audio/mpeg',
        'audio/wav'
      ];
  END IF;
END;
$$;

-- 4. Políticas RLS em storage.objects para chat-attachments (INSERT + DELETE próprio)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'storage'
      AND table_name = 'objects'
  ) THEN
    EXECUTE 'DROP POLICY IF EXISTS chat_attachments_insert_member ON storage.objects';
    EXECUTE $pol$
      CREATE POLICY chat_attachments_insert_member
        ON storage.objects
        FOR INSERT
        TO authenticated
        WITH CHECK (
          bucket_id = 'chat-attachments'
          AND array_length(storage.foldername(name), 1) = 2
          AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
          AND (storage.foldername(name))[2] = auth.uid()::text
          AND lower(name) ~ '\.(png|jpe?g|webp|gif|txt|md|pdf|zip|json|csv|webm|m4a|mp4|ogg|mp3|wav)$'
          AND (
            metadata->>'size' IS NULL
            OR (
              (metadata->>'size') ~ '^[0-9]+$'
              AND (metadata->>'size')::bigint BETWEEN 1 AND 5242880
            )
          )
          AND public.can_send_chat_message(((storage.foldername(name))[1])::uuid)
        )
    $pol$;

    EXECUTE 'DROP POLICY IF EXISTS chat_attachments_delete_own ON storage.objects';
    EXECUTE $pol$
      CREATE POLICY chat_attachments_delete_own
        ON storage.objects
        FOR DELETE
        TO authenticated
        USING (
          bucket_id = 'chat-attachments'
          AND array_length(storage.foldername(name), 1) = 2
          AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
          AND (storage.foldername(name))[2] = auth.uid()::text
        )
    $pol$;
  END IF;
END;
$$;

NOTIFY pgrst, 'reload schema';
