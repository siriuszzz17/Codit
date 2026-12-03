-- ==============================================================================
-- Codit (TCC-Codit) — Chat B1–B5: Respostas, Edição, Recibos de Leitura e Anexos
-- ==============================================================================
-- B1: reply_to_message_id em chat_messages validado na mesma conversa (RLS/helper).
-- B2: edited_at + RPC edit_chat_message (autor, texto, janela 15 min, bloqueio bilateral).
-- B4: send_read_receipts em profiles/public_profiles para privacidade de "visto" em DM.
-- B5: message_type 'file' + allowlist segura (txt, md, pdf, zip, json, csv) e limite 5 MB
--     no bucket privado chat-attachments e na política de INSERT em storage.objects.
-- ==============================================================================

-- ==============================================================================
-- 1. B1 + B2 + B5: Colunas e constraints em public.chat_messages
-- ==============================================================================
ALTER TABLE public.chat_messages
  ADD COLUMN IF NOT EXISTS reply_to_message_id UUID
    CONSTRAINT fk_chat_messages_reply_to_message_id
    REFERENCES public.chat_messages(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_chat_messages_reply_to
  ON public.chat_messages (reply_to_message_id)
  WHERE reply_to_message_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_chat_messages_conv_created_id_desc
  ON public.chat_messages (conversation_id, created_at DESC, id DESC)
  WHERE deleted_at IS NULL;

ALTER TABLE public.chat_messages
  DROP CONSTRAINT IF EXISTS chk_chat_messages_type;

ALTER TABLE public.chat_messages
  ADD CONSTRAINT chk_chat_messages_type CHECK (
    message_type IN ('text', 'system', 'code', 'image', 'file', 'project_share')
  );

-- Helper para validar se a mensagem respondida pertence à mesma conversa
CREATE OR REPLACE FUNCTION public.is_valid_reply_target(
  p_conversation_id UUID,
  p_reply_to_message_id UUID
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    p_reply_to_message_id IS NULL
    OR (
      p_conversation_id IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.chat_messages m
        WHERE m.id = p_reply_to_message_id
          AND m.conversation_id = p_conversation_id
      )
    );
$$;

REVOKE EXECUTE ON FUNCTION public.is_valid_reply_target(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_valid_reply_target(UUID, UUID) TO authenticated;

-- Atualiza política de INSERT para incluir 'file' e validar reply_to_message_id na mesma conversa
DROP POLICY IF EXISTS chat_messages_insert_member ON public.chat_messages;
CREATE POLICY chat_messages_insert_member
  ON public.chat_messages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = sender_id
    AND message_type IN ('text', 'code', 'image', 'file', 'project_share')
    AND edited_at IS NULL
    AND public.can_send_chat_message(conversation_id)
    AND public.is_valid_reply_target(conversation_id, reply_to_message_id)
  );

-- Atualiza guarda de UPDATE: mantém UPDATE direto bloqueado para edição (só libera soft-delete ou RPC edit_chat_message)
CREATE OR REPLACE FUNCTION public.guard_chat_message_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_is_edit_rpc BOOLEAN := COALESCE(current_setting('codit.chat_edit_rpc', true), '') = '1';
BEGIN
  IF NEW.conversation_id IS DISTINCT FROM OLD.conversation_id
     OR NEW.sender_id IS DISTINCT FROM OLD.sender_id
     OR NEW.message_type IS DISTINCT FROM OLD.message_type
     OR NEW.reply_to_message_id IS DISTINCT FROM OLD.reply_to_message_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Metadados imutáveis da mensagem não podem ser alterados.'
      USING ERRCODE = 'P0001';
  END IF;

  IF OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NULL THEN
    RAISE EXCEPTION 'Não é permitido restaurar uma mensagem excluída.'
      USING ERRCODE = 'P0001';
  END IF;

  IF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
    NEW.content := '[Mensagem removida]';
    NEW.metadata_json := '{}'::jsonb;
    RETURN NEW;
  END IF;

  IF OLD.deleted_at IS NOT NULL
     AND NEW.deleted_at IS NOT NULL
     AND NEW.content = '[Mensagem removida]'
     AND (
       COALESCE(auth.role(), '') = 'service_role'
       OR current_user IN ('postgres', 'supabase_admin')
     ) THEN
    RETURN NEW;
  END IF;

  IF v_is_edit_rpc
     AND OLD.deleted_at IS NULL
     AND NEW.deleted_at IS NULL
     AND OLD.message_type = 'text'
     AND NEW.metadata_json IS NOT DISTINCT FROM OLD.metadata_json THEN
    RETURN NEW;
  END IF;

  IF NEW.content IS DISTINCT FROM OLD.content
     OR NEW.edited_at IS DISTINCT FROM OLD.edited_at
     OR NEW.metadata_json IS DISTINCT FROM OLD.metadata_json THEN
    RAISE EXCEPTION 'Conteúdo da mensagem não pode ser alterado.'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

-- RPC B2: editar mensagem de texto própria dentro de 15 minutos, respeitando bloqueio bilateral
CREATE OR REPLACE FUNCTION public.edit_chat_message(
  p_message_id UUID,
  p_content TEXT
)
RETURNS public.chat_messages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_clean TEXT;
  v_msg public.chat_messages%ROWTYPE;
  v_updated public.chat_messages%ROWTYPE;
  v_latest_id UUID;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória para editar mensagens.'
      USING ERRCODE = '42501';
  END IF;

  IF p_message_id IS NULL THEN
    RAISE EXCEPTION 'Identificador da mensagem inválido.'
      USING ERRCODE = '22023';
  END IF;

  v_clean := btrim(COALESCE(p_content, ''));
  IF char_length(v_clean) < 1 OR char_length(v_clean) > 2000 THEN
    RAISE EXCEPTION 'A mensagem deve ter entre 1 e 2000 caracteres.'
      USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_msg
  FROM public.chat_messages m
  WHERE m.id = p_message_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Mensagem não encontrada.'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_msg.sender_id <> v_actor THEN
    RAISE EXCEPTION 'Apenas o autor pode editar esta mensagem.'
      USING ERRCODE = '42501';
  END IF;

  IF v_msg.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Não é possível editar uma mensagem removida.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_msg.message_type <> 'text' THEN
    RAISE EXCEPTION 'Apenas mensagens de texto podem ser editadas.'
      USING ERRCODE = 'P0001';
  END IF;

  IF NOW() - v_msg.created_at > INTERVAL '15 minutes' THEN
    RAISE EXCEPTION 'EDIT_WINDOW_EXPIRED'
      USING ERRCODE = 'P0001',
            DETAIL = 'Mensagens só podem ser editadas em até 15 minutos após o envio.';
  END IF;

  -- Valida participação ativa, amizade em DM e bloqueio bilateral
  IF NOT public.can_send_chat_message(v_msg.conversation_id) THEN
    RAISE EXCEPTION 'Você não tem permissão para editar mensagens nesta conversa.'
      USING ERRCODE = '42501';
  END IF;

  BEGIN
    PERFORM set_config('codit.chat_edit_rpc', '1', true);

    UPDATE public.chat_messages
    SET
      content = v_clean,
      edited_at = NOW(),
      updated_at = NOW()
    WHERE id = v_msg.id
    RETURNING * INTO v_updated;

    PERFORM set_config('codit.chat_edit_rpc', '', true);
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('codit.chat_edit_rpc', '', true);
    RAISE;
  END;

  -- Atualiza preview da conversa se for a última mensagem visível
  SELECT m.id
  INTO v_latest_id
  FROM public.chat_messages m
  WHERE m.conversation_id = v_msg.conversation_id
    AND m.deleted_at IS NULL
  ORDER BY m.created_at DESC, m.id DESC
  LIMIT 1;

  IF v_latest_id = v_updated.id THEN
    UPDATE public.chat_conversations
    SET
      last_message_preview = left(v_clean, 160),
      updated_at = NOW()
    WHERE id = v_msg.conversation_id;
  END IF;

  RETURN v_updated;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.edit_chat_message(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.edit_chat_message(UUID, TEXT) TO authenticated;

-- Atualiza trigger de inserção de mensagem para tratar preview e leitura de 'file'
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
    WHEN 'project_share' THEN '[Projeto] ' || left(btrim(NEW.content), 140)
    ELSE left(btrim(NEW.content), 160)
  END;

  UPDATE public.chat_conversations
  SET
    last_message_at = NEW.created_at,
    last_message_preview = left(v_preview, 160),
    updated_at = NOW()
  WHERE id = NEW.conversation_id;

  IF NEW.message_type IN ('text', 'code', 'image', 'file', 'project_share') THEN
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

-- ==============================================================================
-- 2. B4: Preferência de recibo de leitura ("visto" em DM)
-- ==============================================================================
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS send_read_receipts BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE public.public_profiles
  ADD COLUMN IF NOT EXISTS send_read_receipts BOOLEAN NOT NULL DEFAULT TRUE;

CREATE OR REPLACE FUNCTION public.sync_public_profile()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.public_profiles (
    id,
    username,
    full_name,
    avatar_url,
    bio,
    github_username,
    headline,
    location,
    website_url,
    linkedin_url,
    banner_preset,
    accent_theme,
    avatar_frame,
    octopy_companion,
    skills,
    xp_total,
    current_streak,
    badges,
    last_seen_at,
    send_read_receipts,
    created_at,
    updated_at
  )
  VALUES (
    NEW.id,
    NEW.username,
    NEW.full_name,
    NEW.avatar_url,
    NEW.bio,
    NEW.github_username,
    NEW.headline,
    NEW.location,
    NEW.website_url,
    NEW.linkedin_url,
    COALESCE(NEW.banner_preset, 'nebula'),
    COALESCE(NEW.accent_theme, 'violet'),
    COALESCE(NEW.avatar_frame, 'glow'),
    COALESCE(NEW.octopy_companion, 'coding'),
    COALESCE(NEW.skills, '{}'),
    COALESCE(NEW.xp_total, 0),
    COALESCE(NEW.current_streak, 0),
    COALESCE(NEW.badges, '{}'),
    NEW.last_seen_at,
    COALESCE(NEW.send_read_receipts, TRUE),
    NEW.created_at,
    NEW.updated_at
  )
  ON CONFLICT (id) DO UPDATE SET
    username = EXCLUDED.username,
    full_name = EXCLUDED.full_name,
    avatar_url = EXCLUDED.avatar_url,
    bio = EXCLUDED.bio,
    github_username = EXCLUDED.github_username,
    headline = EXCLUDED.headline,
    location = EXCLUDED.location,
    website_url = EXCLUDED.website_url,
    linkedin_url = EXCLUDED.linkedin_url,
    banner_preset = EXCLUDED.banner_preset,
    accent_theme = EXCLUDED.accent_theme,
    avatar_frame = EXCLUDED.avatar_frame,
    octopy_companion = EXCLUDED.octopy_companion,
    skills = EXCLUDED.skills,
    xp_total = EXCLUDED.xp_total,
    current_streak = EXCLUDED.current_streak,
    badges = EXCLUDED.badges,
    last_seen_at = EXCLUDED.last_seen_at,
    send_read_receipts = EXCLUDED.send_read_receipts,
    updated_at = EXCLUDED.updated_at;

  RETURN NEW;
END;
$$;

-- ==============================================================================
-- 3. B5: Bucket chat-attachments com allowlist de arquivos seguros (5 MB)
-- ==============================================================================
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
        'text/csv'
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
        'text/csv'
      ];
  END IF;
END;
$$;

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
          AND lower(name) ~ '\.(png|jpe?g|webp|gif|txt|md|pdf|zip|json|csv)$'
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
  END IF;
END;
$$;

NOTIFY pgrst, 'reload schema';
