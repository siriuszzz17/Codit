-- ==============================================================================
-- Codit — Estudar junto (W4): sessões de estudo 1:1 a partir de uma DM
-- ==============================================================================
-- 1. Tabela `public.study_sessions` (host, convidado, lição, conversa, status).
-- 2. RLS: só os dois participantes leem; escrita apenas pelas RPCs abaixo.
-- 3. RPCs `SECURITY DEFINER` (`search_path = ''`): create/accept/end/get.
--    O convite vira mensagem `system` na DM (cartão com link) + notificação.
-- 4. Canal privado `codit:study:<sessionId>` (broadcast + presence) autorizado
--    em `realtime.messages` só para participantes de sessão aberta e sem bloqueio.
--    O canal transporta apenas estado (digitando/rodando/placar), nunca código.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.study_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  host_id UUID NOT NULL
    CONSTRAINT fk_study_sessions_host REFERENCES public.profiles(id) ON DELETE CASCADE,
  guest_id UUID NOT NULL
    CONSTRAINT fk_study_sessions_guest REFERENCES public.profiles(id) ON DELETE CASCADE,
  lesson_id UUID NOT NULL
    CONSTRAINT fk_study_sessions_lesson REFERENCES public.lessons(id) ON DELETE CASCADE,
  conversation_id UUID NOT NULL
    CONSTRAINT fk_study_sessions_conversation REFERENCES public.chat_conversations(id) ON DELETE CASCADE,
  status VARCHAR(8) NOT NULL DEFAULT 'invited'
    CONSTRAINT chk_study_sessions_status CHECK (status IN ('invited', 'active', 'ended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  accepted_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  ended_by UUID,
  CONSTRAINT chk_study_sessions_distinct CHECK (host_id <> guest_id)
);

CREATE INDEX IF NOT EXISTS idx_study_sessions_host ON public.study_sessions (host_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_study_sessions_guest ON public.study_sessions (guest_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_study_sessions_open_conversation
  ON public.study_sessions (conversation_id)
  WHERE status <> 'ended';

ALTER TABLE public.study_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS study_sessions_select_participant ON public.study_sessions;
CREATE POLICY study_sessions_select_participant ON public.study_sessions
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) IN (host_id, guest_id));

REVOKE ALL ON TABLE public.study_sessions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.study_sessions TO authenticated;

-- ------------------------------------------------------------------------------
-- Helpers
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public._study_users_blocked(p_a UUID, p_b UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_blocks b
    WHERE (b.blocker_id = p_a AND b.blocked_id = p_b)
       OR (b.blocker_id = p_b AND b.blocked_id = p_a)
  );
$$;

REVOKE ALL ON FUNCTION public._study_users_blocked(UUID, UUID) FROM PUBLIC, anon, authenticated;

-- Convite vence em 2h; estudo em andamento, em 6h.
CREATE OR REPLACE FUNCTION public._expire_study_sessions(p_user_id UUID)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  UPDATE public.study_sessions
  SET status = 'ended', ended_at = NOW()
  WHERE p_user_id IN (host_id, guest_id)
    AND (
      (status = 'invited' AND created_at < NOW() - INTERVAL '2 hours')
      OR (status = 'active' AND COALESCE(accepted_at, created_at) < NOW() - INTERVAL '6 hours')
    );
$$;

REVOKE ALL ON FUNCTION public._expire_study_sessions(UUID) FROM PUBLIC, anon, authenticated;

-- Usada pela política do canal Realtime: participante de sessão aberta, sem bloqueio.
CREATE OR REPLACE FUNCTION public.is_study_session_participant(p_session_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.study_sessions s
    WHERE s.id = p_session_id
      AND auth.uid() IN (s.host_id, s.guest_id)
      AND s.status IN ('invited', 'active')
      AND NOT public._study_users_blocked(s.host_id, s.guest_id)
  );
$$;

REVOKE ALL ON FUNCTION public.is_study_session_participant(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_study_session_participant(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public._study_session_json(p_session_id UUID, p_viewer UUID)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'id', s.id,
    'status', s.status,
    'role', CASE WHEN s.host_id = p_viewer THEN 'host' ELSE 'guest' END,
    'host_id', s.host_id,
    'guest_id', s.guest_id,
    'lesson_id', s.lesson_id,
    'lesson_slug', l.slug,
    'lesson_title', l.title,
    'conversation_id', s.conversation_id,
    'created_at', s.created_at,
    'accepted_at', s.accepted_at,
    'ended_at', s.ended_at,
    'partner', (
      SELECT jsonb_build_object(
        'id', pp.id,
        'username', pp.username,
        'full_name', pp.full_name,
        'avatar_url', pp.avatar_url,
        'avatar_path', to_jsonb(pp)->'avatar_path'
      )
      FROM public.public_profiles pp
      WHERE pp.id = CASE WHEN s.host_id = p_viewer THEN s.guest_id ELSE s.host_id END
    )
  )
  FROM public.study_sessions s
  JOIN public.lessons l ON l.id = s.lesson_id
  WHERE s.id = p_session_id;
$$;

REVOKE ALL ON FUNCTION public._study_session_json(UUID, UUID) FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------------------------
-- RPCs
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_study_session(p_conversation_id UUID, p_lesson_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_kind TEXT;
  v_guest UUID;
  v_slug TEXT;
  v_title TEXT;
  v_id UUID;
  v_username TEXT;
  v_link TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Entre na sua conta para estudar junto.' USING ERRCODE = '42501';
  END IF;

  SELECT c.kind INTO v_kind FROM public.chat_conversations c WHERE c.id = p_conversation_id;
  IF v_kind IS NULL OR NOT public.is_active_chat_member(p_conversation_id, v_uid) THEN
    RAISE EXCEPTION 'Conversa não encontrada.' USING ERRCODE = 'P0002';
  END IF;
  IF v_kind <> 'direct' THEN
    RAISE EXCEPTION 'Estudar junto funciona em conversas a dois.' USING ERRCODE = '22023';
  END IF;

  SELECT m.user_id INTO v_guest
  FROM public.chat_conversation_members m
  WHERE m.conversation_id = p_conversation_id
    AND m.user_id <> v_uid
    AND m.left_at IS NULL
  LIMIT 1;
  IF v_guest IS NULL THEN
    RAISE EXCEPTION 'A outra pessoa não está mais nesta conversa.' USING ERRCODE = 'P0002';
  END IF;
  IF public._study_users_blocked(v_uid, v_guest) THEN
    RAISE EXCEPTION 'Não é possível estudar junto por causa de um bloqueio.' USING ERRCODE = '42501';
  END IF;
  IF NOT public.is_friend_with_current_user(v_guest) THEN
    RAISE EXCEPTION 'Você só pode estudar junto com amigos.' USING ERRCODE = '42501';
  END IF;

  SELECT l.slug, l.title INTO v_slug, v_title
  FROM public.lessons l
  JOIN public.tracks t ON t.id = l.track_id
  WHERE l.id = p_lesson_id AND l.is_published AND t.is_published AND t.classroom_id IS NULL;
  IF v_slug IS NULL THEN
    RAISE EXCEPTION 'Escolha uma lição pública para estudar junto.' USING ERRCODE = '22023';
  END IF;

  IF (
    SELECT count(*) FROM public.study_sessions s
    WHERE s.host_id = v_uid AND s.created_at > NOW() - INTERVAL '1 hour'
  ) >= 20 THEN
    RAISE EXCEPTION 'Muitos convites em pouco tempo. Tente de novo mais tarde.' USING ERRCODE = '22023';
  END IF;

  PERFORM public._expire_study_sessions(v_uid);

  -- Uma sessão aberta por conversa: a nova substitui a anterior.
  UPDATE public.study_sessions
  SET status = 'ended', ended_at = NOW(), ended_by = v_uid
  WHERE conversation_id = p_conversation_id AND status <> 'ended';

  INSERT INTO public.study_sessions (host_id, guest_id, lesson_id, conversation_id)
  VALUES (v_uid, v_guest, p_lesson_id, p_conversation_id)
  RETURNING id INTO v_id;

  v_link := '/trilhas/licao?slug=' || v_slug || '&estudo=' || v_id::TEXT;

  INSERT INTO public.chat_messages (conversation_id, sender_id, message_type, content, metadata_json)
  VALUES (
    p_conversation_id,
    v_uid,
    'system',
    left('Convite para estudar junto: ' || v_title, 2000),
    jsonb_build_object(
      'study_session_id', v_id,
      'lesson_slug', v_slug,
      'lesson_title', left(v_title, 160)
    )
  );

  SELECT p.username INTO v_username FROM public.profiles p WHERE p.id = v_uid;

  PERFORM public.enqueue_user_notification(
    v_guest,
    v_uid,
    'message',
    'messages',
    left('@' || COALESCE(v_username, 'amigo') || ' chamou você para estudar junto', 140),
    left('Lição: ' || v_title, 240),
    left(v_link, 200),
    'study:' || v_id::TEXT
  );

  RETURN public._study_session_json(v_id, v_uid);
END;
$$;

REVOKE ALL ON FUNCTION public.create_study_session(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_study_session(UUID, UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.accept_study_session(p_session_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_session public.study_sessions%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Entre na sua conta para estudar junto.' USING ERRCODE = '42501';
  END IF;

  PERFORM public._expire_study_sessions(v_uid);

  SELECT * INTO v_session FROM public.study_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND OR v_uid NOT IN (v_session.host_id, v_session.guest_id) THEN
    RAISE EXCEPTION 'Estudo não encontrado.' USING ERRCODE = 'P0002';
  END IF;
  IF public._study_users_blocked(v_session.host_id, v_session.guest_id) THEN
    RAISE EXCEPTION 'Não é possível estudar junto por causa de um bloqueio.' USING ERRCODE = '42501';
  END IF;
  IF v_session.status = 'ended' THEN
    RAISE EXCEPTION 'Este estudo já terminou.' USING ERRCODE = '22023';
  END IF;

  -- Só o convidado ativa; o anfitrião abrir o link é idempotente.
  IF v_session.status = 'invited' AND v_uid = v_session.guest_id THEN
    UPDATE public.study_sessions
    SET status = 'active', accepted_at = NOW()
    WHERE id = p_session_id;
  END IF;

  RETURN public._study_session_json(p_session_id, v_uid);
END;
$$;

REVOKE ALL ON FUNCTION public.accept_study_session(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_study_session(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.end_study_session(p_session_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Entre na sua conta.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.study_sessions s
    WHERE s.id = p_session_id AND v_uid IN (s.host_id, s.guest_id)
  ) THEN
    RAISE EXCEPTION 'Estudo não encontrado.' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.study_sessions
  SET status = 'ended', ended_at = NOW(), ended_by = v_uid
  WHERE id = p_session_id AND status <> 'ended';
END;
$$;

REVOKE ALL ON FUNCTION public.end_study_session(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.end_study_session(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_study_session(p_session_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Entre na sua conta.' USING ERRCODE = '42501';
  END IF;

  PERFORM public._expire_study_sessions(v_uid);

  IF NOT EXISTS (
    SELECT 1 FROM public.study_sessions s
    WHERE s.id = p_session_id AND v_uid IN (s.host_id, s.guest_id)
  ) THEN
    RAISE EXCEPTION 'Estudo não encontrado.' USING ERRCODE = 'P0002';
  END IF;

  RETURN public._study_session_json(p_session_id, v_uid);
END;
$$;

REVOKE ALL ON FUNCTION public.get_study_session(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_study_session(UUID) TO authenticated;

-- ------------------------------------------------------------------------------
-- Canal privado `codit:study:<sessionId>` (broadcast + presence)
-- ------------------------------------------------------------------------------

DO $$
BEGIN
  IF to_regclass('realtime.messages') IS NOT NULL THEN
    DROP POLICY IF EXISTS codit_realtime_study_select ON realtime.messages;
    CREATE POLICY codit_realtime_study_select
      ON realtime.messages
      FOR SELECT
      TO authenticated
      USING (
        extension IN ('broadcast', 'presence')
        AND split_part(realtime.topic(), ':', 1) = 'codit'
        AND split_part(realtime.topic(), ':', 2) = 'study'
        AND split_part(realtime.topic(), ':', 4) = ''
        AND public.is_study_session_participant(public.try_parse_uuid(split_part(realtime.topic(), ':', 3)))
      );

    DROP POLICY IF EXISTS codit_realtime_study_insert ON realtime.messages;
    CREATE POLICY codit_realtime_study_insert
      ON realtime.messages
      FOR INSERT
      TO authenticated
      WITH CHECK (
        extension IN ('broadcast', 'presence')
        AND split_part(realtime.topic(), ':', 1) = 'codit'
        AND split_part(realtime.topic(), ':', 2) = 'study'
        AND split_part(realtime.topic(), ':', 4) = ''
        AND public.is_study_session_participant(public.try_parse_uuid(split_part(realtime.topic(), ':', 3)))
      );
  END IF;
END
$$;

NOTIFY pgrst, 'reload schema';
