-- ==============================================================================
-- Codit — Roadmap 2026-12 (qualidade): recursos que precisam de banco.
-- 1. saved_messages ............ "Salvar mensagem" sincronizado entre aparelhos.
-- 2. staff_audit_log ........... registro append-only das ações do staff (só o founder lê).
-- 3. moderation_timeouts ....... silenciar temporário (Timeout), sem banir.
-- 4. app_announcements ......... avisos globais e manutenção, segmentados por plataforma.
-- 5. streak_freezes ............ congelamento de sequência (protege 1 dia perdido).
-- 6. lesson_discussions ........ discussão por lição com spoiler e votos de "ajudou".
-- Todas as tabelas com RLS. Nenhum UPDATE direto em colunas protegidas de profiles:
-- o congelamento age num trigger que só roda dentro da RPC de tentativa (GUC já ativo).
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Mensagens salvas
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.saved_messages (
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  message_id UUID NOT NULL REFERENCES public.chat_messages(id) ON DELETE CASCADE,
  conversation_id UUID NOT NULL REFERENCES public.chat_conversations(id) ON DELETE CASCADE,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, message_id),
  CONSTRAINT chk_saved_messages_note CHECK (note IS NULL OR char_length(note) <= 200)
);

CREATE INDEX IF NOT EXISTS idx_saved_messages_user_created
  ON public.saved_messages (user_id, created_at DESC);

ALTER TABLE public.saved_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS saved_messages_select_own ON public.saved_messages;
CREATE POLICY saved_messages_select_own ON public.saved_messages
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() AND public.is_active_chat_member(conversation_id));

DROP POLICY IF EXISTS saved_messages_insert_own ON public.saved_messages;
CREATE POLICY saved_messages_insert_own ON public.saved_messages
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND public.is_active_chat_member(conversation_id)
    AND EXISTS (
      SELECT 1 FROM public.chat_messages m
      WHERE m.id = message_id AND m.conversation_id = saved_messages.conversation_id
    )
  );

DROP POLICY IF EXISTS saved_messages_delete_own ON public.saved_messages;
CREATE POLICY saved_messages_delete_own ON public.saved_messages
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

GRANT SELECT, INSERT, DELETE ON public.saved_messages TO authenticated;

-- ------------------------------------------------------------------------------
-- 2. Log de auditoria do staff (append-only)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.staff_audit_log (
  id BIGSERIAL PRIMARY KEY,
  actor_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action VARCHAR(64) NOT NULL,
  target_table VARCHAR(64) NOT NULL,
  target_id TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_staff_audit_log_created ON public.staff_audit_log (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_staff_audit_log_actor ON public.staff_audit_log (actor_id, created_at DESC);

ALTER TABLE public.staff_audit_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS staff_audit_log_select_founder ON public.staff_audit_log;
CREATE POLICY staff_audit_log_select_founder ON public.staff_audit_log
  FOR SELECT TO authenticated
  USING (public.is_founder());

-- Sem políticas de INSERT/UPDATE/DELETE: só funções SECURITY DEFINER escrevem.
REVOKE ALL ON public.staff_audit_log FROM anon, authenticated;
GRANT SELECT ON public.staff_audit_log TO authenticated;

CREATE OR REPLACE FUNCTION public.write_staff_audit(
  p_action TEXT,
  p_table TEXT,
  p_target TEXT,
  p_details JSONB
)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  INSERT INTO public.staff_audit_log (actor_id, action, target_table, target_id, details)
  VALUES (auth.uid(), left(p_action, 64), left(p_table, 64), p_target, COALESCE(p_details, '{}'::jsonb));
$$;

REVOKE ALL ON FUNCTION public.write_staff_audit(TEXT, TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;

-- Trigger genérico: registra mudanças feitas por staff nas tabelas administrativas.
CREATE OR REPLACE FUNCTION public.audit_staff_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row JSONB;
  v_old JSONB;
  v_target TEXT;
  v_details JSONB;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_staff() THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  v_row := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
  v_old := CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) ELSE NULL END;
  v_target := COALESCE(v_row ->> 'id', v_row ->> 'user_id', v_row ->> 'slug');

  -- Só as colunas que mudaram, sem código-fonte longo.
  IF TG_OP = 'UPDATE' THEN
    SELECT COALESCE(jsonb_object_agg(n.key, jsonb_build_object('from', v_old -> n.key, 'to', n.value)), '{}'::jsonb)
    INTO v_details
    FROM jsonb_each(v_row) n
    WHERE n.value IS DISTINCT FROM v_old -> n.key
      AND n.key NOT IN ('updated_at', 'content_md', 'starter_code', 'solution_code', 'test_cases', 'hints');
  ELSE
    v_details := v_row - ARRAY['content_md', 'starter_code', 'solution_code', 'test_cases', 'hints', 'body'];
  END IF;

  PERFORM public.write_staff_audit(lower(TG_OP), TG_TABLE_NAME, v_target, v_details);
  RETURN COALESCE(NEW, OLD);
END;
$$;

DO $$
DECLARE
  v_table TEXT;
BEGIN
  FOREACH v_table IN ARRAY ARRAY['user_badges', 'badges', 'moderation_reports', 'lessons', 'tracks']
  LOOP
    IF to_regclass('public.' || v_table) IS NOT NULL THEN
      EXECUTE format('DROP TRIGGER IF EXISTS trg_%s_staff_audit ON public.%I', v_table, v_table);
      EXECUTE format(
        'CREATE TRIGGER trg_%s_staff_audit AFTER INSERT OR UPDATE OR DELETE ON public.%I
           FOR EACH ROW EXECUTE FUNCTION public.audit_staff_change()',
        v_table, v_table
      );
    END IF;
  END LOOP;
END
$$;

-- Mudança de papel (admin) vive em profiles: registra só a coluna role.
CREATE OR REPLACE FUNCTION public.audit_profile_role_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role AND auth.uid() IS NOT NULL THEN
    PERFORM public.write_staff_audit(
      'role_change', 'profiles', NEW.id::TEXT,
      jsonb_build_object('from', OLD.role, 'to', NEW.role)
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_role_audit ON public.profiles;
CREATE TRIGGER trg_profiles_role_audit
  AFTER UPDATE OF role ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.audit_profile_role_change();

-- ------------------------------------------------------------------------------
-- 3. Silenciar temporário (Timeout)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.moderation_timeouts (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  until TIMESTAMPTZ NOT NULL,
  reason TEXT NOT NULL,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_moderation_timeouts_reason CHECK (char_length(reason) BETWEEN 3 AND 300)
);

ALTER TABLE public.moderation_timeouts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS moderation_timeouts_select ON public.moderation_timeouts;
CREATE POLICY moderation_timeouts_select ON public.moderation_timeouts
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_staff());

REVOKE ALL ON public.moderation_timeouts FROM anon, authenticated;
GRANT SELECT ON public.moderation_timeouts TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_set_user_timeout(
  p_user_id UUID,
  p_minutes INTEGER,
  p_reason TEXT
)
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_until TIMESTAMPTZ;
  v_target_role TEXT;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Apenas a equipe pode silenciar contas.' USING ERRCODE = '42501';
  END IF;
  IF p_user_id IS NULL OR p_user_id = auth.uid() THEN
    RAISE EXCEPTION 'Escolha outra conta.' USING ERRCODE = '22023';
  END IF;

  SELECT role INTO v_target_role FROM public.profiles WHERE id = p_user_id;
  IF v_target_role IS NULL THEN
    RAISE EXCEPTION 'Conta não encontrada.' USING ERRCODE = 'P0002';
  END IF;
  IF v_target_role IN ('founder', 'admin') THEN
    RAISE EXCEPTION 'Contas da equipe não podem ser silenciadas.' USING ERRCODE = '42501';
  END IF;

  IF p_minutes IS NULL OR p_minutes <= 0 THEN
    DELETE FROM public.moderation_timeouts WHERE user_id = p_user_id;
    PERFORM public.write_staff_audit('timeout_cleared', 'moderation_timeouts', p_user_id::TEXT, '{}'::jsonb);
    RETURN NULL;
  END IF;

  IF p_minutes > 60 * 24 * 28 THEN
    RAISE EXCEPTION 'O limite é de 28 dias.' USING ERRCODE = '22023';
  END IF;
  IF char_length(COALESCE(trim(p_reason), '')) < 3 THEN
    RAISE EXCEPTION 'Informe o motivo.' USING ERRCODE = '22023';
  END IF;

  v_until := NOW() + make_interval(mins => p_minutes);
  INSERT INTO public.moderation_timeouts (user_id, until, reason, created_by)
  VALUES (p_user_id, v_until, left(trim(p_reason), 300), auth.uid())
  ON CONFLICT (user_id) DO UPDATE
    SET until = EXCLUDED.until, reason = EXCLUDED.reason,
        created_by = EXCLUDED.created_by, created_at = NOW();

  PERFORM public.write_staff_audit(
    'timeout_set', 'moderation_timeouts', p_user_id::TEXT,
    jsonb_build_object('minutes', p_minutes, 'reason', left(trim(p_reason), 300))
  );
  RETURN v_until;
END;
$$;

REVOKE ALL ON FUNCTION public.staff_set_user_timeout(UUID, INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_set_user_timeout(UUID, INTEGER, TEXT) TO authenticated;

-- Bloqueia escrita em chat, comentários e discussões enquanto o silêncio durar.
CREATE OR REPLACE FUNCTION public.enforce_moderation_timeout()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_author UUID;
  v_until TIMESTAMPTZ;
BEGIN
  -- IF em vez de CASE: NEW.sender_id só existe em chat_messages.
  IF TG_TABLE_NAME = 'chat_messages' THEN
    v_author := NEW.sender_id;
  ELSE
    v_author := NEW.user_id;
  END IF;
  -- Mensagens de sistema e escrita feita pelo servidor passam.
  IF v_author IS NULL OR auth.uid() IS NULL OR v_author <> auth.uid() THEN
    RETURN NEW;
  END IF;

  SELECT until INTO v_until
  FROM public.moderation_timeouts
  WHERE user_id = v_author AND until > NOW();

  IF v_until IS NOT NULL THEN
    RAISE EXCEPTION 'Sua conta está silenciada até %. Você ainda pode ler e estudar.',
      to_char(v_until AT TIME ZONE 'America/Sao_Paulo', 'DD/MM HH24:MI')
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_chat_messages_timeout ON public.chat_messages;
CREATE TRIGGER trg_chat_messages_timeout
  BEFORE INSERT ON public.chat_messages
  FOR EACH ROW EXECUTE FUNCTION public.enforce_moderation_timeout();

DROP TRIGGER IF EXISTS trg_project_comments_timeout ON public.project_comments;
CREATE TRIGGER trg_project_comments_timeout
  BEFORE INSERT ON public.project_comments
  FOR EACH ROW EXECUTE FUNCTION public.enforce_moderation_timeout();

-- ------------------------------------------------------------------------------
-- 4. Avisos globais
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.app_announcements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(120) NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  tone VARCHAR(16) NOT NULL DEFAULT 'info',
  platforms TEXT[] NOT NULL DEFAULT ARRAY['web', 'desktop', 'android'],
  link_href TEXT,
  starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ends_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_app_announcements_tone CHECK (tone IN ('info', 'warning', 'maintenance', 'success')),
  CONSTRAINT chk_app_announcements_body CHECK (char_length(body) <= 600),
  CONSTRAINT chk_app_announcements_platforms CHECK (
    cardinality(platforms) BETWEEN 1 AND 3
    AND platforms <@ ARRAY['web', 'desktop', 'android']
  ),
  CONSTRAINT chk_app_announcements_link CHECK (link_href IS NULL OR link_href ~ '^(/|https://)'),
  CONSTRAINT chk_app_announcements_window CHECK (ends_at IS NULL OR ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS idx_app_announcements_active
  ON public.app_announcements (is_active, starts_at DESC);

ALTER TABLE public.app_announcements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS app_announcements_select_live ON public.app_announcements;
CREATE POLICY app_announcements_select_live ON public.app_announcements
  FOR SELECT TO anon, authenticated
  USING (
    (is_active AND starts_at <= NOW() AND (ends_at IS NULL OR ends_at > NOW()))
    OR public.is_staff()
  );

DROP POLICY IF EXISTS app_announcements_staff_write ON public.app_announcements;
CREATE POLICY app_announcements_staff_write ON public.app_announcements
  FOR ALL TO authenticated
  USING (public.is_staff())
  WITH CHECK (public.is_staff());

GRANT SELECT ON public.app_announcements TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.app_announcements TO authenticated;

DROP TRIGGER IF EXISTS trg_app_announcements_staff_audit ON public.app_announcements;
CREATE TRIGGER trg_app_announcements_staff_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.app_announcements
  FOR EACH ROW EXECUTE FUNCTION public.audit_staff_change();

-- ------------------------------------------------------------------------------
-- 5. Congelamento de sequência
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.streak_freezes (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  available SMALLINT NOT NULL DEFAULT 1,
  used_total INTEGER NOT NULL DEFAULT 0,
  last_used_on DATE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_streak_freezes_available CHECK (available BETWEEN 0 AND 2)
);

ALTER TABLE public.streak_freezes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS streak_freezes_select_own ON public.streak_freezes;
CREATE POLICY streak_freezes_select_own ON public.streak_freezes
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

REVOKE ALL ON public.streak_freezes FROM anon, authenticated;
GRANT SELECT ON public.streak_freezes TO authenticated;

-- Roda quando a RPC de tentativa atualiza a sequência (com o GUC de perfil ativo).
-- Perdeu exatamente 1 dia e tem congelamento: a sequência continua em vez de zerar.
-- A cada 7 dias de sequência ganha 1 congelamento (máximo 2 guardados).
CREATE OR REPLACE FUNCTION public.apply_streak_freeze()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_available SMALLINT;
BEGIN
  IF NEW.current_streak IS NOT DISTINCT FROM OLD.current_streak
     AND NEW.last_activity_date IS NOT DISTINCT FROM OLD.last_activity_date THEN
    RETURN NEW;
  END IF;

  IF NEW.current_streak = 1
     AND COALESCE(OLD.current_streak, 0) >= 1
     AND OLD.last_activity_date IS NOT NULL
     AND NEW.last_activity_date IS NOT NULL
     AND NEW.last_activity_date - OLD.last_activity_date = 2 THEN
    INSERT INTO public.streak_freezes (user_id) VALUES (NEW.id)
    ON CONFLICT (user_id) DO NOTHING;

    SELECT available INTO v_available
    FROM public.streak_freezes WHERE user_id = NEW.id FOR UPDATE;

    IF v_available > 0 THEN
      UPDATE public.streak_freezes
      SET available = available - 1,
          used_total = used_total + 1,
          last_used_on = NEW.last_activity_date - 1,
          updated_at = NOW()
      WHERE user_id = NEW.id;
      NEW.current_streak := OLD.current_streak + 1;
    END IF;
  END IF;

  IF NEW.current_streak > COALESCE(OLD.current_streak, 0)
     AND NEW.current_streak % 7 = 0 THEN
    INSERT INTO public.streak_freezes (user_id, available) VALUES (NEW.id, 1)
    ON CONFLICT (user_id) DO UPDATE
      SET available = LEAST(public.streak_freezes.available + 1, 2), updated_at = NOW();
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_apply_streak_freeze ON public.profiles;
CREATE TRIGGER trg_profiles_apply_streak_freeze
  BEFORE UPDATE OF current_streak, last_activity_date ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.apply_streak_freeze();

-- ------------------------------------------------------------------------------
-- 6. Discussão por lição
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.lesson_discussions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id UUID NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
  -- FK para profiles: permite embutir o autor na consulta (PostgREST).
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  is_spoiler BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_lesson_discussions_content CHECK (char_length(trim(content)) BETWEEN 2 AND 2000)
);

CREATE INDEX IF NOT EXISTS idx_lesson_discussions_lesson
  ON public.lesson_discussions (lesson_id, created_at DESC);

ALTER TABLE public.lesson_discussions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS lesson_discussions_select ON public.lesson_discussions;
CREATE POLICY lesson_discussions_select ON public.lesson_discussions
  FOR SELECT TO authenticated
  USING (NOT public.are_users_blocked(auth.uid(), user_id));

DROP POLICY IF EXISTS lesson_discussions_insert_own ON public.lesson_discussions;
CREATE POLICY lesson_discussions_insert_own ON public.lesson_discussions
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (SELECT 1 FROM public.lessons l WHERE l.id = lesson_id AND l.is_published)
  );

DROP POLICY IF EXISTS lesson_discussions_delete ON public.lesson_discussions;
CREATE POLICY lesson_discussions_delete ON public.lesson_discussions
  FOR DELETE TO authenticated
  USING (user_id = auth.uid() OR public.is_staff());

GRANT SELECT, INSERT, DELETE ON public.lesson_discussions TO authenticated;

DROP TRIGGER IF EXISTS trg_lesson_discussions_timeout ON public.lesson_discussions;
CREATE TRIGGER trg_lesson_discussions_timeout
  BEFORE INSERT ON public.lesson_discussions
  FOR EACH ROW EXECUTE FUNCTION public.enforce_moderation_timeout();

DROP TRIGGER IF EXISTS trg_lesson_discussions_staff_audit ON public.lesson_discussions;
CREATE TRIGGER trg_lesson_discussions_staff_audit
  AFTER DELETE ON public.lesson_discussions
  FOR EACH ROW EXECUTE FUNCTION public.audit_staff_change();

CREATE TABLE IF NOT EXISTS public.lesson_discussion_votes (
  discussion_id UUID NOT NULL REFERENCES public.lesson_discussions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (discussion_id, user_id)
);

ALTER TABLE public.lesson_discussion_votes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS lesson_discussion_votes_select ON public.lesson_discussion_votes;
CREATE POLICY lesson_discussion_votes_select ON public.lesson_discussion_votes
  FOR SELECT TO authenticated
  USING (TRUE);

DROP POLICY IF EXISTS lesson_discussion_votes_insert_own ON public.lesson_discussion_votes;
CREATE POLICY lesson_discussion_votes_insert_own ON public.lesson_discussion_votes
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND NOT EXISTS (
      SELECT 1 FROM public.lesson_discussions d
      WHERE d.id = discussion_id AND d.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS lesson_discussion_votes_delete_own ON public.lesson_discussion_votes;
CREATE POLICY lesson_discussion_votes_delete_own ON public.lesson_discussion_votes
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

GRANT SELECT, INSERT, DELETE ON public.lesson_discussion_votes TO authenticated;
