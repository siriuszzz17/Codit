-- ==============================================================================
-- Codit (TCC-Codit) — Épico 3: Edição Colaborativa em Tempo Real no Estúdio
-- ==============================================================================
-- 1. Tabela `public.sandbox_project_collaborators` (convites explícitos a amigos)
-- 2. Função `public.can_collaborate_on_project` (anti-enumeração + bloqueio bilateral)
-- 3. RPCs SECURITY DEFINER:
--    - `invite_project_collaborator` (limite 4 colaboradores + amigos + sem bloqueio)
--    - `respond_project_collaborator_invite` (aceitar / recusar)
--    - `remove_project_collaborator` (dono remove ou colaborador sai)
-- 4. Trigger em `public.user_blocks` revogando colaborações em caso de bloqueio
-- 5. Política SELECT em `public.sandbox_projects` para colaboradores aceitos
-- 6. Extensão das políticas RLS de `realtime.messages` para `codit:collab:<projectId>`
-- ==============================================================================

-- 1. Tabela de colaboradores de projetos do Estúdio
CREATE TABLE IF NOT EXISTS public.sandbox_project_collaborators (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL
    CONSTRAINT fk_sandbox_project_collaborators_project_id
      REFERENCES public.sandbox_projects(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL
    CONSTRAINT fk_sandbox_project_collaborators_owner_id
      REFERENCES public.profiles(id) ON DELETE CASCADE,
  collaborator_id UUID NOT NULL
    CONSTRAINT fk_sandbox_project_collaborators_collaborator_id
      REFERENCES public.profiles(id) ON DELETE CASCADE,
  status VARCHAR(16) NOT NULL DEFAULT 'pending'
    CONSTRAINT chk_sandbox_project_collaborators_status
      CHECK (status IN ('pending', 'accepted', 'declined', 'revoked')),
  role VARCHAR(16) NOT NULL DEFAULT 'editor'
    CONSTRAINT chk_sandbox_project_collaborators_role
      CHECK (role IN ('editor')),
  invited_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  responded_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_sandbox_project_collaborators_project_user
    UNIQUE (project_id, collaborator_id),
  CONSTRAINT chk_sandbox_project_collaborators_no_self
    CHECK (owner_id <> collaborator_id)
);

CREATE INDEX IF NOT EXISTS idx_sandbox_project_collaborators_project_status
  ON public.sandbox_project_collaborators (project_id, status);

CREATE INDEX IF NOT EXISTS idx_sandbox_project_collaborators_user_status
  ON public.sandbox_project_collaborators (collaborator_id, status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_sandbox_project_collaborators_owner_status
  ON public.sandbox_project_collaborators (owner_id, status);

-- Escrita bloqueada diretamente; toda mutação ocorre via RPCs SECURITY DEFINER.
REVOKE ALL ON TABLE public.sandbox_project_collaborators FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.sandbox_project_collaborators TO authenticated;

ALTER TABLE public.sandbox_project_collaborators ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS sandbox_project_collaborators_select_participants
  ON public.sandbox_project_collaborators;
CREATE POLICY sandbox_project_collaborators_select_participants
  ON public.sandbox_project_collaborators
  FOR SELECT
  TO authenticated
  USING (
    auth.uid() IN (owner_id, collaborator_id)
    AND NOT public.are_users_blocked(owner_id, collaborator_id)
  );

-- 2. Função de autorização (usada em RLS de sandbox_projects e realtime.messages)
CREATE OR REPLACE FUNCTION public.can_collaborate_on_project(
  p_project_id UUID,
  p_user_id UUID DEFAULT auth.uid()
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    p_project_id IS NOT NULL
    AND p_user_id IS NOT NULL
    AND (
      COALESCE(auth.role(), '') = 'service_role'
      OR (
        COALESCE(auth.role(), '') = ''
        AND session_user IN ('postgres', 'supabase_admin')
      )
      OR (
        auth.uid() IS NOT NULL
        AND p_user_id = auth.uid()
      )
    )
    AND EXISTS (
      SELECT 1
      FROM public.sandbox_projects sp
      WHERE sp.id = p_project_id
        AND sp.deleted_at IS NULL
        AND (
          sp.user_id = p_user_id
          OR EXISTS (
            SELECT 1
            FROM public.sandbox_project_collaborators c
            WHERE c.project_id = sp.id
              AND c.owner_id = sp.user_id
              AND c.collaborator_id = p_user_id
              AND c.status = 'accepted'
              AND c.revoked_at IS NULL
              AND public.are_users_friends(sp.user_id, p_user_id)
              AND NOT public.are_users_blocked(sp.user_id, p_user_id)
          )
        )
    );
$$;

REVOKE ALL ON FUNCTION public.can_collaborate_on_project(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_collaborate_on_project(UUID, UUID) TO authenticated;

-- 3. RPC: Convidar amigo aceito para colaborar em projeto
CREATE OR REPLACE FUNCTION public.invite_project_collaborator(
  p_project_id UUID,
  p_friend_id UUID
)
RETURNS public.sandbox_project_collaborators
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_owner_id UUID;
  v_project_title TEXT;
  v_active_count INTEGER;
  v_actor_username TEXT;
  v_row public.sandbox_project_collaborators;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória para convidar colaboradores.'
      USING ERRCODE = '42501';
  END IF;

  IF p_project_id IS NULL OR p_friend_id IS NULL OR p_friend_id = v_actor THEN
    RAISE EXCEPTION 'Selecione um projeto e um amigo válidos.'
      USING ERRCODE = '22023';
  END IF;

  SELECT sp.user_id, sp.title
  INTO v_owner_id, v_project_title
  FROM public.sandbox_projects sp
  WHERE sp.id = p_project_id
    AND sp.deleted_at IS NULL
  FOR UPDATE;

  IF v_owner_id IS NULL THEN
    RAISE EXCEPTION 'Projeto não encontrado.'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_owner_id <> v_actor THEN
    RAISE EXCEPTION 'Somente o dono do projeto pode convidar colaboradores.'
      USING ERRCODE = '42501';
  END IF;

  IF public.are_users_blocked(v_actor, p_friend_id) THEN
    RAISE EXCEPTION 'COLLAB_USER_BLOCKED'
      USING ERRCODE = 'P0001',
            DETAIL = 'Não é possível convidar este usuário devido a um bloqueio ativo.';
  END IF;

  IF NOT public.are_users_friends(v_actor, p_friend_id) THEN
    RAISE EXCEPTION 'COLLAB_NOT_FRIENDS'
      USING ERRCODE = 'P0001',
            DETAIL = 'Apenas amigos aceitos podem ser convidados para editar o projeto.';
  END IF;

  SELECT COUNT(*)::INTEGER
  INTO v_active_count
  FROM public.sandbox_project_collaborators c
  WHERE c.project_id = p_project_id
    AND c.status IN ('pending', 'accepted')
    AND c.revoked_at IS NULL
    AND c.collaborator_id <> p_friend_id;

  IF v_active_count >= 4 THEN
    RAISE EXCEPTION 'COLLAB_LIMIT_EXCEEDED'
      USING ERRCODE = 'P0001',
            DETAIL = 'Cada projeto permite no máximo 4 colaboradores convidados (5 pessoas com você).';
  END IF;

  INSERT INTO public.sandbox_project_collaborators (
    project_id,
    owner_id,
    collaborator_id,
    status,
    role,
    invited_at,
    responded_at,
    revoked_at,
    updated_at
  )
  VALUES (
    p_project_id,
    v_actor,
    p_friend_id,
    'pending',
    'editor',
    NOW(),
    NULL,
    NULL,
    NOW()
  )
  ON CONFLICT (project_id, collaborator_id)
  DO UPDATE SET
    owner_id = v_actor,
    status = CASE
      WHEN public.sandbox_project_collaborators.status = 'accepted'
        AND public.sandbox_project_collaborators.revoked_at IS NULL
      THEN 'accepted'
      ELSE 'pending'
    END,
    invited_at = CASE
      WHEN public.sandbox_project_collaborators.status = 'accepted'
        AND public.sandbox_project_collaborators.revoked_at IS NULL
      THEN public.sandbox_project_collaborators.invited_at
      ELSE NOW()
    END,
    responded_at = CASE
      WHEN public.sandbox_project_collaborators.status = 'accepted'
        AND public.sandbox_project_collaborators.revoked_at IS NULL
      THEN public.sandbox_project_collaborators.responded_at
      ELSE NULL
    END,
    revoked_at = NULL,
    updated_at = NOW()
  RETURNING * INTO v_row;

  -- Notificação interna opcional (não bloqueia convite em caso de preferência silenciada)
  IF v_row.status = 'pending' THEN
    BEGIN
      SELECT p.username
      INTO v_actor_username
      FROM public.public_profiles p
      WHERE p.id = v_actor;

      INSERT INTO public.notifications (
        recipient_id,
        actor_id,
        category,
        title,
        body,
        link_href,
        entity_key
      )
      VALUES (
        p_friend_id,
        v_actor,
        'group_invite',
        left(format('@%s convidou você para editar um projeto', COALESCE(v_actor_username, 'colega')), 140),
        left(format('Projeto "%s" no Estúdio Codit.', COALESCE(v_project_title, 'Sem título')), 240),
        '/projetos?projeto=' || p_project_id::TEXT,
        'project_collab:' || p_project_id::TEXT
      )
      ON CONFLICT (recipient_id, entity_key) WHERE entity_key IS NOT NULL
      DO UPDATE SET
        title = EXCLUDED.title,
        body = EXCLUDED.body,
        read_at = NULL,
        created_at = NOW();
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END IF;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.invite_project_collaborator(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.invite_project_collaborator(UUID, UUID) TO authenticated;

-- 4. RPC: Aceitar ou recusar convite de colaboração
CREATE OR REPLACE FUNCTION public.respond_project_collaborator_invite(
  p_project_id UUID,
  p_accept BOOLEAN
)
RETURNS public.sandbox_project_collaborators
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_row public.sandbox_project_collaborators;
  v_project_active BOOLEAN;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória para responder ao convite.'
      USING ERRCODE = '42501';
  END IF;

  IF p_project_id IS NULL THEN
    RAISE EXCEPTION 'Projeto inválido.'
      USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_row
  FROM public.sandbox_project_collaborators c
  WHERE c.project_id = p_project_id
    AND c.collaborator_id = v_actor
  FOR UPDATE;

  IF v_row.id IS NULL OR v_row.status <> 'pending' OR v_row.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'Convite pendente não encontrado para este projeto.'
      USING ERRCODE = 'P0002';
  END IF;

  IF COALESCE(p_accept, FALSE) THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.sandbox_projects sp
      WHERE sp.id = p_project_id
        AND sp.user_id = v_row.owner_id
        AND sp.deleted_at IS NULL
    )
    INTO v_project_active;

    IF NOT v_project_active THEN
      RAISE EXCEPTION 'Este projeto não está mais disponível.'
        USING ERRCODE = 'P0002';
    END IF;

    IF public.are_users_blocked(v_row.owner_id, v_actor) THEN
      RAISE EXCEPTION 'COLLAB_USER_BLOCKED'
        USING ERRCODE = 'P0001',
              DETAIL = 'Não é possível aceitar o convite devido a um bloqueio ativo.';
    END IF;

    IF NOT public.are_users_friends(v_row.owner_id, v_actor) THEN
      RAISE EXCEPTION 'COLLAB_NOT_FRIENDS'
        USING ERRCODE = 'P0001',
              DETAIL = 'Vocês precisam ser amigos aceitos para colaborar neste projeto.';
    END IF;
  END IF;

  UPDATE public.sandbox_project_collaborators
  SET
    status = CASE WHEN COALESCE(p_accept, FALSE) THEN 'accepted' ELSE 'declined' END,
    responded_at = NOW(),
    updated_at = NOW()
  WHERE id = v_row.id
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.respond_project_collaborator_invite(UUID, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_project_collaborator_invite(UUID, BOOLEAN) TO authenticated;

-- 5. RPC: Remover colaborador (dono) ou sair do projeto (colaborador)
CREATE OR REPLACE FUNCTION public.remove_project_collaborator(
  p_project_id UUID,
  p_target_user_id UUID DEFAULT auth.uid()
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_target UUID := COALESCE(p_target_user_id, auth.uid());
  v_owner_id UUID;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.'
      USING ERRCODE = '42501';
  END IF;

  IF p_project_id IS NULL OR v_target IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT sp.user_id
  INTO v_owner_id
  FROM public.sandbox_projects sp
  WHERE sp.id = p_project_id;

  IF v_owner_id IS NULL THEN
    RETURN FALSE;
  END IF;

  IF v_target <> v_actor AND v_owner_id <> v_actor THEN
    RAISE EXCEPTION 'Apenas o dono do projeto pode remover outros colaboradores.'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.sandbox_project_collaborators
  SET
    status = 'revoked',
    revoked_at = NOW(),
    updated_at = NOW()
  WHERE project_id = p_project_id
    AND collaborator_id = v_target
    AND status IN ('pending', 'accepted')
    AND revoked_at IS NULL;

  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.remove_project_collaborator(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_project_collaborator(UUID, UUID) TO authenticated;

-- 6. Trigger: revogar colaborações automaticamente quando houver bloqueio bilateral
CREATE OR REPLACE FUNCTION public.on_user_block_revoke_project_collab()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.sandbox_project_collaborators
  SET
    status = 'revoked',
    revoked_at = NOW(),
    updated_at = NOW()
  WHERE status IN ('pending', 'accepted')
    AND revoked_at IS NULL
    AND (
      (owner_id = NEW.blocker_id AND collaborator_id = NEW.blocked_id)
      OR (owner_id = NEW.blocked_id AND collaborator_id = NEW.blocker_id)
    );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_user_blocks_revoke_project_collab ON public.user_blocks;
CREATE TRIGGER trg_user_blocks_revoke_project_collab
  AFTER INSERT ON public.user_blocks
  FOR EACH ROW
  EXECUTE FUNCTION public.on_user_block_revoke_project_collab();

-- 7. Política SELECT em sandbox_projects para colaboradores aceitos (nunca UPDATE/DELETE)
DROP POLICY IF EXISTS sandbox_projects_select_accepted_collaborator
  ON public.sandbox_projects;
CREATE POLICY sandbox_projects_select_accepted_collaborator
  ON public.sandbox_projects
  FOR SELECT
  TO authenticated
  USING (
    deleted_at IS NULL
    AND public.can_collaborate_on_project(id, auth.uid())
  );

-- 8. Políticas RLS em realtime.messages para o canal privado `codit:collab:<projectId>`
DO $$
BEGIN
  IF to_regclass('realtime.messages') IS NOT NULL THEN
    DROP POLICY IF EXISTS codit_realtime_messages_select_authenticated ON realtime.messages;
    CREATE POLICY codit_realtime_messages_select_authenticated
      ON realtime.messages
      FOR SELECT
      TO authenticated
      USING (
        extension IN ('broadcast', 'presence')
        AND split_part(realtime.topic(), ':', 4) = ''
        AND (
          (
            split_part(realtime.topic(), ':', 1) = 'codit'
            AND split_part(realtime.topic(), ':', 2) IN ('user-inbox', 'notifications')
            AND split_part(realtime.topic(), ':', 3) = auth.uid()::TEXT
          )
          OR (
            split_part(realtime.topic(), ':', 1) = 'codit'
            AND split_part(realtime.topic(), ':', 2) IN ('call', 'conv')
            AND public.is_active_chat_member(
              public.try_parse_uuid(split_part(realtime.topic(), ':', 3)),
              auth.uid()
            )
          )
          OR (
            split_part(realtime.topic(), ':', 1) = 'codit'
            AND split_part(realtime.topic(), ':', 2) = 'collab'
            AND public.can_collaborate_on_project(
              public.try_parse_uuid(split_part(realtime.topic(), ':', 3)),
              auth.uid()
            )
          )
        )
      );

    DROP POLICY IF EXISTS codit_realtime_messages_insert_authenticated ON realtime.messages;
    CREATE POLICY codit_realtime_messages_insert_authenticated
      ON realtime.messages
      FOR INSERT
      TO authenticated
      WITH CHECK (
        extension IN ('broadcast', 'presence')
        AND split_part(realtime.topic(), ':', 4) = ''
        AND split_part(realtime.topic(), ':', 1) = 'codit'
        AND (
          (
            split_part(realtime.topic(), ':', 2) IN ('call', 'conv')
            AND public.is_active_chat_member(
              public.try_parse_uuid(split_part(realtime.topic(), ':', 3)),
              auth.uid()
            )
          )
          OR (
            split_part(realtime.topic(), ':', 2) = 'collab'
            AND public.can_collaborate_on_project(
              public.try_parse_uuid(split_part(realtime.topic(), ':', 3)),
              auth.uid()
            )
          )
        )
      );
  END IF;
END
$$;

NOTIFY pgrst, 'reload schema';
