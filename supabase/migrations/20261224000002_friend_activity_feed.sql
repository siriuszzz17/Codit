-- =============================================================================
-- Codit — Feed de conquistas dos amigos com aplausos (W5, opt-in)
-- =============================================================================
-- * `activity_events`: conquistas de quem ligou `profile_sharing_prefs.friend_feed_enabled`.
--   Preenchida só por triggers (certificado, trilha concluída, mini prova aprovada,
--   emblema, sequência de 7/30/100 dias). `payload` guarda só dados de catálogo
--   (título da trilha, nome do emblema, nota da prova, dias): nada de e-mail,
--   código do aluno ou horário além de `created_at`.
-- * Desligar a opção apaga os eventos já gravados (e os aplausos, em cascata).
-- * `activity_applause`: um aplauso por pessoa e evento; notifica o autor
--   (categoria `applause`, preferência `achievements`) uma única vez por pessoa.
-- * `get_friend_activity_feed`: só amigos aceitos, sem bloqueio, com opt-in ativo.
-- * Retenção: 180 dias em `purge_expired_operational_data()`.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.activity_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL
    CONSTRAINT fk_activity_events_user REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind VARCHAR(20) NOT NULL
    CONSTRAINT chk_activity_events_kind CHECK (
      kind IN ('certificate', 'track_completed', 'exam_passed', 'streak_milestone', 'badge')
    ),
  dedupe_key VARCHAR(120) NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT chk_activity_events_payload CHECK (
      jsonb_typeof(payload) = 'object' AND pg_column_size(payload) <= 2048
    ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_activity_events_user_dedupe UNIQUE (user_id, dedupe_key)
);

CREATE INDEX IF NOT EXISTS idx_activity_events_user_created
  ON public.activity_events (user_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_activity_events_created
  ON public.activity_events (created_at);

ALTER TABLE public.activity_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS activity_events_select_own ON public.activity_events;
CREATE POLICY activity_events_select_own ON public.activity_events
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

REVOKE ALL ON TABLE public.activity_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.activity_events TO authenticated;

CREATE TABLE IF NOT EXISTS public.activity_applause (
  event_id UUID NOT NULL
    CONSTRAINT fk_activity_applause_event REFERENCES public.activity_events(id) ON DELETE CASCADE,
  user_id UUID NOT NULL
    CONSTRAINT fk_activity_applause_user REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT pk_activity_applause PRIMARY KEY (event_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_activity_applause_user ON public.activity_applause (user_id);

ALTER TABLE public.activity_applause ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS activity_applause_select_own ON public.activity_applause;
CREATE POLICY activity_applause_select_own ON public.activity_applause
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

REVOKE ALL ON TABLE public.activity_applause FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.activity_applause TO authenticated;

-- Categoria nova de notificação.
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS chk_notifications_category;
ALTER TABLE public.notifications ADD CONSTRAINT chk_notifications_category CHECK (
  category IN (
    'message', 'voice_call', 'project_like', 'project_comment',
    'friend_request', 'friend_accepted', 'group_invite', 'classroom', 'achievement', 'duel',
    'applause'
  )
);

-- -----------------------------------------------------------------------------
-- Gravação (interna): só com opt-in, nunca derruba a ação que disparou.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._record_activity_event(
  p_user_id UUID,
  p_kind TEXT,
  p_dedupe_key TEXT,
  p_payload JSONB
)
RETURNS VOID
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_user_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profile_sharing_prefs sp
    WHERE sp.user_id = p_user_id AND sp.friend_feed_enabled
  ) THEN
    RETURN;
  END IF;

  INSERT INTO public.activity_events (user_id, kind, dedupe_key, payload)
  VALUES (p_user_id, p_kind, left(p_dedupe_key, 120), COALESCE(p_payload, '{}'::jsonb))
  ON CONFLICT (user_id, dedupe_key) DO NOTHING;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'activity event skipped: %', SQLERRM;
END;
$$;

REVOKE ALL ON FUNCTION public._record_activity_event(UUID, TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._activity_track_payload(p_track_id UUID)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'track_id', t.id,
    'track_slug', t.slug,
    'track_title', left(t.title, 120),
    'language', t.language
  )
  FROM public.tracks t
  WHERE t.id = p_track_id;
$$;

REVOKE ALL ON FUNCTION public._activity_track_payload(UUID) FROM PUBLIC, anon, authenticated;

-- Certificado emitido.
CREATE OR REPLACE FUNCTION public.on_track_certificate_activity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM public._record_activity_event(
    NEW.user_id,
    'certificate',
    'certificate:' || NEW.track_id,
    COALESCE(public._activity_track_payload(NEW.track_id), '{}'::jsonb)
      || jsonb_build_object('code', NEW.code, 'lessons', NEW.lessons_completed)
  );
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.on_track_certificate_activity() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_track_certificates_activity ON public.track_certificates;
CREATE TRIGGER trg_track_certificates_activity
  AFTER INSERT ON public.track_certificates
  FOR EACH ROW EXECUTE FUNCTION public.on_track_certificate_activity();

-- Trilha pública concluída (todas as lições publicadas).
CREATE OR REPLACE FUNCTION public.on_lesson_progress_activity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_track_id UUID;
  v_total INTEGER;
  v_done INTEGER;
BEGIN
  IF NEW.status <> 'completed'
     OR (TG_OP = 'UPDATE' AND OLD.status = 'completed') THEN
    RETURN NULL;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.profile_sharing_prefs sp
    WHERE sp.user_id = NEW.user_id AND sp.friend_feed_enabled
  ) THEN
    RETURN NULL;
  END IF;

  SELECT t.id INTO v_track_id
  FROM public.lessons l
  JOIN public.tracks t ON t.id = l.track_id
  WHERE l.id = NEW.lesson_id AND t.is_published AND t.classroom_id IS NULL;
  IF v_track_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT COUNT(*) INTO v_total
  FROM public.lessons l WHERE l.track_id = v_track_id AND l.is_published;
  SELECT COUNT(*) INTO v_done
  FROM public.lessons l
  JOIN public.user_lesson_progress p ON p.lesson_id = l.id AND p.user_id = NEW.user_id
  WHERE l.track_id = v_track_id AND l.is_published AND p.status = 'completed';

  IF v_total > 0 AND v_done >= v_total THEN
    PERFORM public._record_activity_event(
      NEW.user_id,
      'track_completed',
      'track:' || v_track_id,
      COALESCE(public._activity_track_payload(v_track_id), '{}'::jsonb)
        || jsonb_build_object('lessons', v_total)
    );
  END IF;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.on_lesson_progress_activity() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_user_lesson_progress_activity ON public.user_lesson_progress;
CREATE TRIGGER trg_user_lesson_progress_activity
  AFTER INSERT OR UPDATE OF status ON public.user_lesson_progress
  FOR EACH ROW EXECUTE FUNCTION public.on_lesson_progress_activity();

-- Mini prova aprovada.
CREATE OR REPLACE FUNCTION public.on_track_exam_activity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.passed THEN
    PERFORM public._record_activity_event(
      NEW.user_id,
      'exam_passed',
      'exam:' || NEW.track_id,
      COALESCE(public._activity_track_payload(NEW.track_id), '{}'::jsonb)
        || jsonb_build_object('score', NEW.score, 'total', NEW.total)
    );
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.on_track_exam_activity() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_track_exam_attempts_activity ON public.track_exam_attempts;
CREATE TRIGGER trg_track_exam_attempts_activity
  AFTER INSERT ON public.track_exam_attempts
  FOR EACH ROW EXECUTE FUNCTION public.on_track_exam_activity();

-- Emblema recebido.
CREATE OR REPLACE FUNCTION public.on_user_badge_activity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM public._record_activity_event(
    NEW.user_id,
    'badge',
    'badge:' || NEW.badge_id,
    COALESCE((
      SELECT jsonb_build_object(
        'badge_id', b.id,
        'badge_slug', b.slug,
        'badge_name', left(b.name, 80),
        'icon_key', b.icon_key,
        'color', b.color
      )
      FROM public.badges b WHERE b.id = NEW.badge_id
    ), '{}'::jsonb)
  );
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.on_user_badge_activity() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_user_badges_activity ON public.user_badges;
CREATE TRIGGER trg_user_badges_activity
  AFTER INSERT ON public.user_badges
  FOR EACH ROW EXECUTE FUNCTION public.on_user_badge_activity();

-- Marcos de sequência (7, 30, 100). Um evento por marco e dia.
CREATE OR REPLACE FUNCTION public.on_profile_streak_activity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.current_streak IN (7, 30, 100)
     AND NEW.current_streak > COALESCE(OLD.current_streak, 0) THEN
    PERFORM public._record_activity_event(
      NEW.id,
      'streak_milestone',
      'streak:' || NEW.current_streak || ':' || CURRENT_DATE,
      jsonb_build_object('days', NEW.current_streak)
    );
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.on_profile_streak_activity() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_profiles_streak_activity ON public.profiles;
CREATE TRIGGER trg_profiles_streak_activity
  AFTER UPDATE OF current_streak ON public.profiles
  FOR EACH ROW
  WHEN (NEW.current_streak IS DISTINCT FROM OLD.current_streak)
  EXECUTE FUNCTION public.on_profile_streak_activity();

-- Desligar a opção apaga o que já foi compartilhado.
CREATE OR REPLACE FUNCTION public.on_profile_sharing_feed_disabled()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  DELETE FROM public.activity_events e WHERE e.user_id = NEW.user_id;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.on_profile_sharing_feed_disabled() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_profile_sharing_feed_disabled ON public.profile_sharing_prefs;
CREATE TRIGGER trg_profile_sharing_feed_disabled
  AFTER UPDATE OF friend_feed_enabled ON public.profile_sharing_prefs
  FOR EACH ROW
  WHEN (OLD.friend_feed_enabled AND NOT NEW.friend_feed_enabled)
  EXECUTE FUNCTION public.on_profile_sharing_feed_disabled();

-- -----------------------------------------------------------------------------
-- Leitura do feed e aplausos
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._activity_event_summary(p_kind TEXT, p_payload JSONB)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT left(CASE p_kind
    WHEN 'certificate' THEN 'Certificado de ' || COALESCE(p_payload->>'track_title', 'uma trilha')
    WHEN 'track_completed' THEN 'Trilha concluída: ' || COALESCE(p_payload->>'track_title', 'uma trilha')
    WHEN 'exam_passed' THEN 'Mini prova aprovada: ' || COALESCE(p_payload->>'track_title', 'uma trilha')
    WHEN 'streak_milestone' THEN COALESCE(p_payload->>'days', '?') || ' dias seguidos'
    WHEN 'badge' THEN 'Emblema ' || COALESCE(p_payload->>'badge_name', 'novo')
    ELSE 'Conquista no Codit'
  END, 240);
$$;

REVOKE ALL ON FUNCTION public._activity_event_summary(TEXT, JSONB) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_friend_activity_feed(
  p_limit INTEGER DEFAULT 20,
  p_before TIMESTAMPTZ DEFAULT NULL,
  p_before_id UUID DEFAULT NULL
)
RETURNS TABLE (
  event_id UUID,
  user_id UUID,
  kind TEXT,
  payload JSONB,
  created_at TIMESTAMPTZ,
  username TEXT,
  full_name TEXT,
  avatar_url TEXT,
  avatar_path TEXT,
  applause_count INTEGER,
  applauded_by_me BOOLEAN
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH me AS (
    SELECT auth.uid() AS id
  ),
  friends AS (
    SELECT CASE WHEN f.requester_id = me.id THEN f.addressee_id ELSE f.requester_id END AS friend_id
    FROM public.friendships f
    CROSS JOIN me
    WHERE me.id IS NOT NULL
      AND f.status = 'accepted'
      AND (f.requester_id = me.id OR f.addressee_id = me.id)
  )
  SELECT
    e.id,
    e.user_id,
    e.kind::TEXT,
    e.payload,
    e.created_at,
    pp.username::TEXT,
    pp.full_name::TEXT,
    pp.avatar_url::TEXT,
    pp.avatar_path::TEXT,
    (SELECT COUNT(*)::INTEGER FROM public.activity_applause a WHERE a.event_id = e.id),
    EXISTS (
      SELECT 1 FROM public.activity_applause a
      WHERE a.event_id = e.id AND a.user_id = me.id
    )
  FROM public.activity_events e
  JOIN friends fr ON fr.friend_id = e.user_id
  JOIN public.profile_sharing_prefs sp ON sp.user_id = e.user_id AND sp.friend_feed_enabled
  JOIN public.public_profiles pp ON pp.id = e.user_id
  CROSS JOIN me
  WHERE NOT EXISTS (
      SELECT 1 FROM public.user_blocks b
      WHERE (b.blocker_id = me.id AND b.blocked_id = e.user_id)
         OR (b.blocker_id = e.user_id AND b.blocked_id = me.id)
    )
    AND e.created_at > NOW() - INTERVAL '180 days'
    AND (
      p_before IS NULL
      OR e.created_at < p_before
      OR (p_before_id IS NOT NULL AND e.created_at = p_before AND e.id < p_before_id)
    )
  ORDER BY e.created_at DESC, e.id DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 50);
$$;

REVOKE ALL ON FUNCTION public.get_friend_activity_feed(INTEGER, TIMESTAMPTZ, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_friend_activity_feed(INTEGER, TIMESTAMPTZ, UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_activity_applause(
  p_event_id UUID,
  p_applaud BOOLEAN DEFAULT TRUE
)
RETURNS JSONB
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_owner UUID;
  v_kind TEXT;
  v_payload JSONB;
  v_inserted INTEGER := 0;
  v_count INTEGER;
  v_username TEXT;
  v_key TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Entre na sua conta para aplaudir.' USING ERRCODE = '42501';
  END IF;

  SELECT e.user_id, e.kind, e.payload
  INTO v_owner, v_kind, v_payload
  FROM public.activity_events e
  JOIN public.profile_sharing_prefs sp ON sp.user_id = e.user_id AND sp.friend_feed_enabled
  WHERE e.id = p_event_id;

  IF v_owner IS NULL
     OR v_owner = v_uid
     OR NOT EXISTS (
       SELECT 1 FROM public.friendships f
       WHERE f.status = 'accepted'
         AND LEAST(f.requester_id, f.addressee_id) = LEAST(v_owner, v_uid)
         AND GREATEST(f.requester_id, f.addressee_id) = GREATEST(v_owner, v_uid)
     )
     OR EXISTS (
       SELECT 1 FROM public.user_blocks b
       WHERE (b.blocker_id = v_owner AND b.blocked_id = v_uid)
          OR (b.blocker_id = v_uid AND b.blocked_id = v_owner)
     ) THEN
    RAISE EXCEPTION 'Esta conquista não está disponível.' USING ERRCODE = 'P0002';
  END IF;

  IF COALESCE(p_applaud, TRUE) THEN
    INSERT INTO public.activity_applause (event_id, user_id)
    VALUES (p_event_id, v_uid)
    ON CONFLICT (event_id, user_id) DO NOTHING;
    GET DIAGNOSTICS v_inserted = ROW_COUNT;

    -- Uma notificação por pessoa e conquista: tirar e pôr o aplauso não repete o aviso.
    v_key := 'applause:' || p_event_id || ':' || v_uid;
    IF v_inserted > 0 AND NOT EXISTS (
      SELECT 1 FROM public.notifications n
      WHERE n.recipient_id = v_owner AND n.entity_key = v_key
    ) THEN
      SELECT pp.username INTO v_username FROM public.public_profiles pp WHERE pp.id = v_uid;
      PERFORM public.enqueue_user_notification(
        v_owner,
        v_uid,
        'applause',
        'achievements',
        left('@' || COALESCE(v_username, 'alguém') || ' aplaudiu sua conquista', 140),
        public._activity_event_summary(v_kind, v_payload),
        '/comunidade?aba=amigos',
        v_key
      );
    END IF;
  ELSE
    DELETE FROM public.activity_applause a
    WHERE a.event_id = p_event_id AND a.user_id = v_uid;
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_count FROM public.activity_applause a WHERE a.event_id = p_event_id;

  RETURN jsonb_build_object(
    'applauded', COALESCE(p_applaud, TRUE),
    'applause_count', v_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.set_activity_applause(UUID, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_activity_applause(UUID, BOOLEAN) TO authenticated;

-- -----------------------------------------------------------------------------
-- Retenção: eventos com mais de 180 dias saem no job diário existente.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.purge_expired_operational_data()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_cutoff TIMESTAMPTZ := NOW() - INTERVAL '90 days';
  v_error_events INTEGER := 0;
  v_client_errors INTEGER := 0;
  v_notifications INTEGER := 0;
  v_call_sessions INTEGER := 0;
  v_ai_usage INTEGER := 0;
  v_activity_events INTEGER := 0;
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

  DELETE FROM public.activity_events WHERE created_at < NOW() - INTERVAL '180 days';
  GET DIAGNOSTICS v_activity_events = ROW_COUNT;

  DELETE FROM public.error_event_rate_limits
  WHERE window_start < NOW() - INTERVAL '1 hour';

  RETURN jsonb_build_object(
    'error_events', v_error_events,
    'client_error_logs', v_client_errors,
    'notifications', v_notifications,
    'call_sessions', v_call_sessions,
    'ai_usage_events', v_ai_usage,
    'activity_events', v_activity_events
  );
END;
$$;

REVOKE ALL ON FUNCTION public.purge_expired_operational_data() FROM PUBLIC, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Exportação LGPD: preferências, conquistas e aplausos dados (sem reescrever a anterior).
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regprocedure('public.export_my_account_data_before_activity_feed()') IS NULL
     AND to_regprocedure('public.export_my_account_data()') IS NOT NULL THEN
    ALTER FUNCTION public.export_my_account_data() RENAME TO export_my_account_data_before_activity_feed;
    REVOKE ALL ON FUNCTION public.export_my_account_data_before_activity_feed() FROM PUBLIC, anon, authenticated;

    EXECUTE $fn$
      CREATE FUNCTION public.export_my_account_data()
      RETURNS JSONB
      LANGUAGE sql
      SECURITY DEFINER
      SET search_path = public, auth
      AS $body$
        SELECT public.export_my_account_data_before_activity_feed() || jsonb_build_object(
          'profile_sharing_prefs', (
            SELECT jsonb_build_object(
              'friend_feed_enabled', sp.friend_feed_enabled,
              'heatmap_visibility', sp.heatmap_visibility,
              'updated_at', sp.updated_at
            )
            FROM public.profile_sharing_prefs sp WHERE sp.user_id = auth.uid()
          ),
          'activity_events', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
              'kind', e.kind, 'payload', e.payload, 'created_at', e.created_at
            ) ORDER BY e.created_at)
            FROM public.activity_events e WHERE e.user_id = auth.uid()
          ), '[]'::jsonb),
          'activity_applause_given', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
              'event_id', a.event_id, 'created_at', a.created_at
            ) ORDER BY a.created_at)
            FROM public.activity_applause a WHERE a.user_id = auth.uid()
          ), '[]'::jsonb)
        );
      $body$
    $fn$;

    REVOKE ALL ON FUNCTION public.export_my_account_data() FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.export_my_account_data() TO authenticated;
  END IF;
END
$$;
