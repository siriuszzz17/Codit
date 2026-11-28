-- ==============================================================================
-- Codit (TCC-Codit) — Hardening da Auditoria de Segurança (v0.1.18+)
-- ==============================================================================
-- 1. Bloqueia forja direta de xp_total, current_streak, badges, email e LGPD em profiles.
-- 2. Restringe avatar_url a presets locais ou hosts HTTPS confiáveis.
-- 3. Revoga SELECT amplo de public.lessons, ocultando solution_code e hints.
-- 4. Fecha bypasses de user_blocks em sandbox_projects, notify_incoming_call e notifications.
-- 5. Revoga INSERT anônimo em error_events e impõe limites de bytes em JSONB/arrays.
-- 6. Endurece chat-attachments (sender_id = auth.uid()), delete_my_account e export_my_account_data.
-- 7. Cria rate-limit persistente no banco para lesson-ai-tutor e endurece record_lesson_attempt.
-- ==============================================================================

-- 1. Proteção de colunas sensíveis em public.profiles + CHECK em avatar_url
CREATE OR REPLACE FUNCTION public.prevent_profile_role_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_is_privileged BOOLEAN;
  v_is_internal_rpc BOOLEAN;
BEGIN
  v_is_privileged := (
    COALESCE(auth.role(), '') = 'service_role'
    OR current_user IN ('postgres', 'supabase_admin')
  );
  v_is_internal_rpc := (
    COALESCE(current_setting('codit.profile_rpc', true), '') = '1'
  );

  IF NEW.role IS DISTINCT FROM OLD.role AND NOT v_is_privileged THEN
    RAISE EXCEPTION 'Alteração direta do campo role não permitida.'
      USING ERRCODE = 'P0001';
  END IF;

  IF NOT v_is_privileged AND NOT v_is_internal_rpc THEN
    IF NEW.email IS DISTINCT FROM OLD.email
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
       OR NEW.xp_total IS DISTINCT FROM OLD.xp_total
       OR NEW.current_streak IS DISTINCT FROM OLD.current_streak
       OR NEW.last_activity_date IS DISTINCT FROM OLD.last_activity_date
       OR NEW.badges IS DISTINCT FROM OLD.badges
       OR NEW.terms_accepted_at IS DISTINCT FROM OLD.terms_accepted_at
       OR NEW.privacy_version IS DISTINCT FROM OLD.privacy_version THEN
      RAISE EXCEPTION 'Alteração direta de campos protegidos do perfil não permitida.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- Higieniza avatar_url fora da allowlist antes de aplicar constraint
UPDATE public.profiles
SET avatar_url = NULL
WHERE avatar_url IS NOT NULL
  AND avatar_url !~ '^/icons/octopy-[a-z0-9-]+\.(png|svg|webp)$'
  AND avatar_url !~ '^https://([a-z0-9-]+\.supabase\.co|lh3\.googleusercontent\.com|avatars\.githubusercontent\.com)/';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_profiles_avatar_url_trusted'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT chk_profiles_avatar_url_trusted
      CHECK (
        avatar_url IS NULL
        OR avatar_url ~ '^/icons/octopy-[a-z0-9-]+\.(png|svg|webp)$'
        OR avatar_url ~ '^https://([a-z0-9-]+\.supabase\.co|lh3\.googleusercontent\.com|avatars\.githubusercontent\.com)/'
      );
  END IF;
END
$$;

-- 2. Ocultar solution_code e hints de public.lessons (GRANT SELECT por coluna)
DO $$
DECLARE
  v_public_cols TEXT;
BEGIN
  SELECT string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position)
  INTO v_public_cols
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'lessons'
    AND column_name NOT IN ('solution_code', 'hints', 'static_hints');

  IF v_public_cols IS NOT NULL THEN
    REVOKE SELECT ON TABLE public.lessons FROM anon, authenticated;
    EXECUTE format('GRANT SELECT (%s) ON TABLE public.lessons TO anon, authenticated', v_public_cols);
  END IF;
END
$$;

-- 3. Fechar bypasses de bloqueio bilateral (user_blocks)
DROP POLICY IF EXISTS sandbox_projects_select_public_portfolio ON public.sandbox_projects;
CREATE POLICY sandbox_projects_select_public_portfolio
  ON public.sandbox_projects
  FOR SELECT
  TO anon, authenticated
  USING (
    visibility = 'public_portfolio'
    AND deleted_at IS NULL
    AND (
      auth.uid() IS NULL
      OR NOT public.are_users_blocked(auth.uid(), user_id)
    )
  );

CREATE OR REPLACE FUNCTION public.notify_incoming_call(
  p_conversation_id UUID,
  p_call_id UUID DEFAULT NULL,
  p_has_video BOOLEAN DEFAULT FALSE
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_call_id UUID := COALESCE(p_call_id, gen_random_uuid());
  v_conv_kind VARCHAR(16);
  v_conv_title TEXT;
  v_caller_name TEXT;
  v_caller_username TEXT;
  v_caller_avatar TEXT;
  v_recipient_id UUID;
  v_notice JSONB;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória para iniciar chamadas.'
      USING ERRCODE = '42501';
  END IF;

  IF p_conversation_id IS NULL OR NOT public.can_send_chat_message(p_conversation_id) THEN
    RAISE EXCEPTION 'Você não tem permissão para chamar nesta conversa.'
      USING ERRCODE = '42501';
  END IF;

  SELECT c.kind, c.title
  INTO v_conv_kind, v_conv_title
  FROM public.chat_conversations c
  WHERE c.id = p_conversation_id;

  IF v_conv_kind IS NULL THEN
    RAISE EXCEPTION 'Conversa não encontrada.'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT
    COALESCE(NULLIF(btrim(p.full_name), ''), '@' || p.username, 'Estudante Codit'),
    COALESCE(p.username, 'codit'),
    p.avatar_url
  INTO v_caller_name, v_caller_username, v_caller_avatar
  FROM public.public_profiles p
  WHERE p.id = v_caller;

  v_notice := jsonb_build_object(
    'callId', v_call_id,
    'conversationId', p_conversation_id,
    'conversationTitle', CASE
      WHEN v_conv_kind = 'group' THEN COALESCE(NULLIF(btrim(v_conv_title), ''), 'Grupo Codit')
      ELSE COALESCE(v_caller_name, 'Estudante Codit')
    END,
    'isGroup', v_conv_kind = 'group',
    'callerId', v_caller,
    'callerName', COALESCE(v_caller_name, 'Estudante Codit'),
    'callerUsername', COALESCE(v_caller_username, 'codit'),
    'callerAvatarUrl', v_caller_avatar,
    'hasVideo', COALESCE(p_has_video, FALSE),
    'timeoutSeconds', 60,
    'sentAt', NOW()
  );

  IF to_regprocedure('realtime.send(jsonb,text,text,boolean)') IS NOT NULL THEN
    FOR v_recipient_id IN
      SELECT m.user_id
      FROM public.chat_conversation_members m
      WHERE m.conversation_id = p_conversation_id
        AND m.left_at IS NULL
        AND m.user_id <> v_caller
        AND NOT public.are_users_blocked(v_caller, m.user_id)
    LOOP
      BEGIN
        PERFORM realtime.send(
          v_notice,
          'call:incoming',
          'codit:user-inbox:' || v_recipient_id::TEXT,
          TRUE
        );
      EXCEPTION WHEN OTHERS THEN
        NULL;
      END;
    END LOOP;
  END IF;

  RETURN v_call_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.enqueue_user_notification(
  p_recipient_id UUID,
  p_actor_id UUID,
  p_category VARCHAR(24),
  p_pref_key TEXT,
  p_title VARCHAR(140),
  p_body VARCHAR(240) DEFAULT NULL,
  p_link_href VARCHAR(200) DEFAULT NULL,
  p_entity_key VARCHAR(120) DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_title VARCHAR(140);
  v_body VARCHAR(240);
  v_link VARCHAR(200);
  v_key VARCHAR(120);
BEGIN
  IF p_recipient_id IS NULL OR (p_actor_id IS NOT NULL AND p_actor_id = p_recipient_id) THEN
    RETURN;
  END IF;

  IF p_actor_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.user_blocks b
    WHERE (b.blocker_id = p_recipient_id AND b.blocked_id = p_actor_id)
       OR (b.blocker_id = p_actor_id AND b.blocked_id = p_recipient_id)
  ) THEN
    RETURN;
  END IF;

  IF NOT public.is_notification_category_enabled(p_recipient_id, p_pref_key) THEN
    RETURN;
  END IF;

  v_title := left(COALESCE(NULLIF(btrim(p_title), ''), 'Nova notificação no Codit'), 140);
  v_body := NULLIF(left(btrim(COALESCE(p_body, '')), 240), '');
  v_link := CASE
    WHEN p_link_href IS NOT NULL AND left(btrim(p_link_href), 1) = '/'
      THEN left(btrim(p_link_href), 200)
    ELSE NULL
  END;
  v_key := NULLIF(left(btrim(COALESCE(p_entity_key, '')), 120), '');

  PERFORM set_config('codit.internal_notify_write', 'on', true);

  INSERT INTO public.notifications (
    recipient_id,
    actor_id,
    category,
    title,
    body,
    link_href,
    entity_key,
    read_at,
    created_at
  )
  VALUES (
    p_recipient_id,
    p_actor_id,
    p_category,
    v_title,
    v_body,
    v_link,
    v_key,
    NULL,
    NOW()
  )
  ON CONFLICT (recipient_id, entity_key) WHERE entity_key IS NOT NULL
  DO UPDATE SET
    actor_id = EXCLUDED.actor_id,
    title = EXCLUDED.title,
    body = EXCLUDED.body,
    link_href = EXCLUDED.link_href,
    read_at = NULL,
    created_at = NOW();

  PERFORM set_config('codit.internal_notify_write', 'off', true);

  DELETE FROM public.notifications
  WHERE id IN (
    SELECT n.id
    FROM public.notifications n
    WHERE n.recipient_id = p_recipient_id
    ORDER BY n.created_at DESC, n.id DESC
    OFFSET 60
  );
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('codit.internal_notify_write', 'off', true);
  RAISE;
END;
$$;

REVOKE ALL ON FUNCTION public.enqueue_user_notification(UUID, UUID, VARCHAR, TEXT, VARCHAR, VARCHAR, VARCHAR, VARCHAR) FROM PUBLIC, anon, authenticated;

-- 4. Revogar INSERT anônimo em error_events + limites de bytes em JSONB e arrays
DROP POLICY IF EXISTS error_events_insert_anon ON public.error_events;
REVOKE INSERT ON TABLE public.error_events FROM anon;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_error_events_context_size'
      AND conrelid = 'public.error_events'::regclass
  ) THEN
    ALTER TABLE public.error_events
      ADD CONSTRAINT chk_error_events_context_size
      CHECK (octet_length(context_json::text) <= 4096) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_client_error_logs_metadata_size'
      AND conrelid = 'public.client_error_logs'::regclass
  ) THEN
    ALTER TABLE public.client_error_logs
      ADD CONSTRAINT chk_client_error_logs_metadata_size
      CHECK (octet_length(metadata::text) <= 4096) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_chat_messages_metadata_size'
      AND conrelid = 'public.chat_messages'::regclass
  ) THEN
    ALTER TABLE public.chat_messages
      ADD CONSTRAINT chk_chat_messages_metadata_size
      CHECK (octet_length(metadata_json::text) <= 4096) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_exercise_submissions_failed_ids_limit'
      AND conrelid = 'public.exercise_submissions'::regclass
  ) THEN
    ALTER TABLE public.exercise_submissions
      ADD CONSTRAINT chk_exercise_submissions_failed_ids_limit
      CHECK (
        cardinality(failed_case_ids) <= 32
        AND octet_length(array_to_string(failed_case_ids, ',')) <= 2048
      ) NOT VALID;
  END IF;
END
$$;

-- 5. Hardening de chat-attachments (pasta do remetente) e LGPD (exportação/exclusão)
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
          AND public.can_send_chat_message(((storage.foldername(name))[1])::uuid)
        )
    $pol$;
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.accept_privacy_terms(
  p_version TEXT DEFAULT '2026-11'
)
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_now TIMESTAMPTZ := NOW();
  v_version VARCHAR(24);
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.'
      USING ERRCODE = '42501';
  END IF;

  v_version := left(COALESCE(NULLIF(btrim(p_version), ''), '2026-11'), 24);

  BEGIN
    PERFORM set_config('codit.profile_rpc', '1', true);

    UPDATE public.profiles
    SET
      terms_accepted_at = COALESCE(terms_accepted_at, v_now),
      privacy_version = v_version,
      updated_at = v_now
    WHERE id = v_actor;

    PERFORM set_config('codit.profile_rpc', '', true);
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('codit.profile_rpc', '', true);
    RAISE;
  END;

  RETURN v_now;
END;
$$;

CREATE OR REPLACE FUNCTION public.export_my_account_data()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_profile JSONB;
  v_projects JSONB;
  v_project_versions JSONB;
  v_friendships JSONB;
  v_blocks JSONB;
  v_reports JSONB;
  v_messages JSONB;
  v_reactions JSONB;
  v_notifications JSONB;
  v_lesson_progress JSONB;
  v_submissions JSONB;
  v_learning_attempts JSONB;
  v_error_logs JSONB;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória para exportar dados.'
      USING ERRCODE = '42501';
  END IF;

  SELECT to_jsonb(p) INTO v_profile FROM public.profiles p WHERE p.id = v_actor;
  SELECT COALESCE(jsonb_agg(to_jsonb(sp) ORDER BY sp.updated_at DESC), '[]'::jsonb) INTO v_projects FROM public.sandbox_projects sp WHERE sp.user_id = v_actor;
  SELECT COALESCE(jsonb_agg(to_jsonb(spv) ORDER BY spv.created_at DESC), '[]'::jsonb) INTO v_project_versions FROM public.sandbox_project_versions spv WHERE spv.user_id = v_actor;
  SELECT COALESCE(jsonb_agg(to_jsonb(f) ORDER BY f.created_at DESC), '[]'::jsonb) INTO v_friendships FROM public.friendships f WHERE f.requester_id = v_actor OR f.addressee_id = v_actor;
  SELECT COALESCE(jsonb_agg(to_jsonb(b) ORDER BY b.created_at DESC), '[]'::jsonb) INTO v_blocks FROM public.user_blocks b WHERE b.blocker_id = v_actor;
  SELECT COALESCE(jsonb_agg(to_jsonb(r) ORDER BY r.created_at DESC), '[]'::jsonb) INTO v_reports FROM public.moderation_reports r WHERE r.reporter_id = v_actor;
  SELECT COALESCE(jsonb_agg(to_jsonb(m) ORDER BY m.created_at DESC), '[]'::jsonb) INTO v_messages FROM public.chat_messages m WHERE m.sender_id = v_actor AND m.deleted_at IS NULL;
  SELECT COALESCE(jsonb_agg(to_jsonb(rx) ORDER BY rx.created_at DESC), '[]'::jsonb) INTO v_reactions FROM public.chat_message_reactions rx WHERE rx.user_id = v_actor;
  SELECT COALESCE(jsonb_agg(to_jsonb(n) ORDER BY n.created_at DESC), '[]'::jsonb) INTO v_notifications FROM public.notifications n WHERE n.recipient_id = v_actor;
  SELECT COALESCE(jsonb_agg(to_jsonb(lp) ORDER BY lp.updated_at DESC), '[]'::jsonb) INTO v_lesson_progress FROM public.user_lesson_progress lp WHERE lp.user_id = v_actor;
  SELECT COALESCE(jsonb_agg(to_jsonb(es) ORDER BY es.created_at DESC), '[]'::jsonb) INTO v_submissions FROM public.exercise_submissions es WHERE es.user_id = v_actor;
  SELECT COALESCE(jsonb_agg(to_jsonb(la) ORDER BY la.created_at DESC), '[]'::jsonb) INTO v_learning_attempts FROM public.learning_lesson_attempts la WHERE la.user_id = v_actor;
  SELECT COALESCE(jsonb_agg(to_jsonb(cel) ORDER BY cel.created_at DESC), '[]'::jsonb) INTO v_error_logs FROM public.client_error_logs cel WHERE cel.user_id = v_actor;

  RETURN jsonb_build_object(
    'exported_at', NOW(),
    'schema_version', '2026-11',
    'profile', COALESCE(v_profile, '{}'::jsonb),
    'sandbox_projects', v_projects,
    'sandbox_project_versions', v_project_versions,
    'friendships', v_friendships,
    'user_blocks', v_blocks,
    'moderation_reports', v_reports,
    'chat_messages', v_messages,
    'chat_message_reactions', v_reactions,
    'notifications', v_notifications,
    'lesson_progress', v_lesson_progress,
    'exercise_submissions', v_submissions,
    'learning_lesson_attempts', v_learning_attempts,
    'client_error_logs', v_error_logs
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_my_account(
  p_confirm_username TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_expected_username TEXT;
  v_normalized_input TEXT;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória para excluir conta.'
      USING ERRCODE = '42501';
  END IF;

  SELECT lower(p.username)
  INTO v_expected_username
  FROM public.profiles p
  WHERE p.id = v_actor;

  IF v_expected_username IS NULL THEN
    RAISE EXCEPTION 'Perfil da conta não encontrado.'
      USING ERRCODE = 'P0001';
  END IF;

  v_normalized_input := lower(
    regexp_replace(btrim(COALESCE(p_confirm_username, '')), '^@+', '')
  );

  IF v_normalized_input <> v_expected_username THEN
    RAISE EXCEPTION 'CONFIRM_USERNAME_MISMATCH'
      USING ERRCODE = 'P0001',
            DETAIL = 'O @usuário digitado não corresponde à sua conta.';
  END IF;

  IF to_regclass('storage.objects') IS NOT NULL THEN
    BEGIN
      DELETE FROM storage.objects
      WHERE bucket_id = 'chat-attachments'
        AND (
          owner_id = v_actor::text
          OR (storage.foldername(name))[2] = v_actor::text
        );
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END IF;

  DELETE FROM public.push_devices WHERE user_id = v_actor;
  DELETE FROM public.sandbox_projects WHERE user_id = v_actor;
  DELETE FROM public.public_profiles WHERE id = v_actor;
  DELETE FROM public.profiles WHERE id = v_actor;
  DELETE FROM auth.users WHERE id = v_actor;

  RETURN TRUE;
END;
$$;

-- 6. Endurecer record_lesson_attempt (validação de casos + flag codit.profile_rpc)
CREATE OR REPLACE FUNCTION public.record_lesson_attempt(
  p_lesson_id UUID,
  p_code TEXT,
  p_passed BOOLEAN,
  p_passed_cases INTEGER,
  p_total_cases INTEGER,
  p_execution_ms INTEGER DEFAULT 0,
  p_hint_level_used SMALLINT DEFAULT 0,
  p_failed_case_ids TEXT[] DEFAULT '{}'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_lesson public.lessons%ROWTYPE;
  v_track public.tracks%ROWTYPE;
  v_progress public.user_lesson_progress%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_already_completed BOOLEAN := FALSE;
  v_effective_hint SMALLINT := LEAST(GREATEST(COALESCE(p_hint_level_used, 0), 0), 3);
  v_xp_earned INTEGER := 0;
  v_new_status VARCHAR(20);
  v_completed_at TIMESTAMPTZ;
  v_attempts_count INTEGER := 1;
  v_new_xp_total INTEGER := 0;
  v_new_streak INTEGER := 0;
  v_today DATE := (NOW() AT TIME ZONE 'UTC')::DATE;
  v_badges TEXT[] := '{}';
  v_new_badges TEXT[] := '{}';
  v_total_in_track INTEGER := 0;
  v_completed_in_track INTEGER := 0;
  v_track_badge TEXT;
  v_clean_failed_ids TEXT[] := (COALESCE(p_failed_case_ids, '{}'::TEXT[]))[1:32];
  v_expected_cases INTEGER := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória para registrar tentativa.'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_lesson
  FROM public.lessons
  WHERE id = p_lesson_id
    AND is_published = TRUE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lição não encontrada ou não publicada.'
      USING ERRCODE = 'P0002';
  END IF;

  v_expected_cases := COALESCE(jsonb_array_length(v_lesson.test_cases), 0);
  IF COALESCE(p_passed, FALSE) THEN
    IF (v_expected_cases > 0 AND (
         COALESCE(p_total_cases, 0) <> v_expected_cases
         OR COALESCE(p_passed_cases, 0) <> v_expected_cases
       ))
       OR COALESCE(cardinality(v_clean_failed_ids), 0) > 0
       OR char_length(btrim(COALESCE(p_code, ''))) < 10 THEN
      RAISE EXCEPTION 'Submissão inconsistente para conclusão da lição.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  SELECT *
  INTO v_track
  FROM public.tracks
  WHERE id = v_lesson.track_id;

  SELECT *
  INTO v_profile
  FROM public.profiles
  WHERE id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Perfil do usuário não encontrado.'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT *
  INTO v_progress
  FROM public.user_lesson_progress
  WHERE user_id = v_user_id
    AND lesson_id = p_lesson_id
  FOR UPDATE;

  IF FOUND AND v_progress.status = 'completed' THEN
    v_already_completed := TRUE;
  END IF;

  IF p_passed AND NOT v_already_completed THEN
    IF v_effective_hint >= 3 THEN
      v_xp_earned := GREATEST(1, FLOOR(v_lesson.xp_reward * 0.5)::INTEGER);
    ELSE
      v_xp_earned := v_lesson.xp_reward;
    END IF;
  END IF;

  INSERT INTO public.exercise_submissions (
    user_id,
    lesson_id,
    code,
    passed,
    passed_cases,
    total_cases,
    execution_ms,
    hint_level_used,
    xp_earned,
    failed_case_ids
  )
  VALUES (
    v_user_id,
    p_lesson_id,
    LEFT(COALESCE(p_code, ''), 50000),
    COALESCE(p_passed, FALSE),
    GREATEST(COALESCE(p_passed_cases, 0), 0),
    GREATEST(COALESCE(p_total_cases, 0), 0),
    GREATEST(COALESCE(p_execution_ms, 0), 0),
    v_effective_hint,
    v_xp_earned,
    v_clean_failed_ids
  );

  IF v_already_completed OR p_passed THEN
    v_new_status := 'completed';
    v_completed_at := COALESCE(v_progress.completed_at, NOW());
  ELSE
    v_new_status := 'in_progress';
    v_completed_at := NULL;
  END IF;

  IF v_progress.user_id IS NOT NULL THEN
    v_attempts_count := v_progress.attempts_count + 1;
    UPDATE public.user_lesson_progress
    SET
      status = v_new_status,
      best_code = CASE
        WHEN p_passed OR v_progress.best_code IS NULL THEN LEFT(COALESCE(p_code, ''), 50000)
        ELSE v_progress.best_code
      END,
      attempts_count = v_attempts_count,
      max_hint_level_used = GREATEST(v_progress.max_hint_level_used, v_effective_hint),
      xp_awarded = GREATEST(v_progress.xp_awarded, v_xp_earned),
      completed_at = v_completed_at,
      last_attempt_at = NOW(),
      updated_at = NOW()
    WHERE user_id = v_user_id
      AND lesson_id = p_lesson_id;
  ELSE
    v_attempts_count := 1;
    INSERT INTO public.user_lesson_progress (
      user_id,
      lesson_id,
      status,
      best_code,
      attempts_count,
      max_hint_level_used,
      xp_awarded,
      completed_at,
      last_attempt_at
    )
    VALUES (
      v_user_id,
      p_lesson_id,
      v_new_status,
      LEFT(COALESCE(p_code, ''), 50000),
      1,
      v_effective_hint,
      v_xp_earned,
      v_completed_at,
      NOW()
    );
  END IF;

  v_new_xp_total := COALESCE(v_profile.xp_total, 0) + v_xp_earned;
  v_new_streak := COALESCE(v_profile.current_streak, 0);
  v_badges := COALESCE(v_profile.badges, '{}');

  IF p_passed AND NOT v_already_completed THEN
    IF v_profile.last_activity_date IS NULL THEN
      v_new_streak := 1;
    ELSIF v_profile.last_activity_date = v_today THEN
      v_new_streak := GREATEST(v_new_streak, 1);
    ELSIF v_profile.last_activity_date = (v_today - INTERVAL '1 day')::DATE THEN
      v_new_streak := v_new_streak + 1;
    ELSE
      v_new_streak := 1;
    END IF;

    IF NOT ('first_lesson' = ANY(v_badges)) THEN
      v_badges := array_append(v_badges, 'first_lesson');
      v_new_badges := array_append(v_new_badges, 'first_lesson');
    END IF;

    IF v_effective_hint = 0 AND NOT ('no_hint_solver' = ANY(v_badges)) THEN
      v_badges := array_append(v_badges, 'no_hint_solver');
      v_new_badges := array_append(v_new_badges, 'no_hint_solver');
    END IF;

    IF v_new_streak >= 3 AND NOT ('streak_3' = ANY(v_badges)) THEN
      v_badges := array_append(v_badges, 'streak_3');
      v_new_badges := array_append(v_new_badges, 'streak_3');
    END IF;

    SELECT COUNT(*)
    INTO v_total_in_track
    FROM public.lessons
    WHERE track_id = v_lesson.track_id
      AND is_published = TRUE;

    SELECT COUNT(*)
    INTO v_completed_in_track
    FROM public.user_lesson_progress ulp
    JOIN public.lessons l ON l.id = ulp.lesson_id
    WHERE ulp.user_id = v_user_id
      AND ulp.status = 'completed'
      AND l.track_id = v_lesson.track_id
      AND l.is_published = TRUE;

    v_track_badge := CASE
      WHEN v_track.slug IN ('fundamentos-python', 'python-na-pratica') THEN 'python_fundamentals_complete'
      ELSE 'js_fundamentals_complete'
    END;

    IF v_total_in_track > 0
      AND v_completed_in_track >= v_total_in_track
      AND NOT (v_track_badge = ANY(v_badges))
    THEN
      v_badges := array_append(v_badges, v_track_badge);
      v_new_badges := array_append(v_new_badges, v_track_badge);
    END IF;

    BEGIN
      PERFORM set_config('codit.profile_rpc', '1', true);

      UPDATE public.profiles
      SET
        xp_total = v_new_xp_total,
        current_streak = v_new_streak,
        last_activity_date = v_today,
        badges = v_badges,
        updated_at = NOW()
      WHERE id = v_user_id;

      PERFORM set_config('codit.profile_rpc', '', true);
    EXCEPTION WHEN OTHERS THEN
      PERFORM set_config('codit.profile_rpc', '', true);
      RAISE;
    END;
  END IF;

  RETURN jsonb_build_object(
    'status', v_new_status,
    'already_completed', v_already_completed,
    'xp_earned', v_xp_earned,
    'xp_total', v_new_xp_total,
    'current_streak', v_new_streak,
    'badges', to_jsonb(v_badges),
    'newly_unlocked_badges', to_jsonb(v_new_badges),
    'attempts_count', v_attempts_count,
    'completed_at', v_completed_at
  );
END;
$$;

-- 7. Rate limit persistente no banco para Edge Function lesson-ai-tutor
CREATE TABLE IF NOT EXISTS public.ai_tutor_rate_limits (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  window_started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  request_count INTEGER NOT NULL DEFAULT 0,
  last_request_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.ai_tutor_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ai_tutor_rate_limits FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.consume_ai_tutor_rate_limit(
  p_user_id UUID,
  p_max_requests INTEGER DEFAULT 6,
  p_window_seconds INTEGER DEFAULT 60,
  p_cooldown_seconds INTEGER DEFAULT 4
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_row public.ai_tutor_rate_limits%ROWTYPE;
  v_elapsed_last DOUBLE PRECISION;
  v_elapsed_window DOUBLE PRECISION;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND current_user NOT IN ('postgres', 'supabase_admin') THEN
    RAISE EXCEPTION 'Acesso negado.' USING ERRCODE = '42501';
  END IF;

  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object('allowed', FALSE, 'retry_after_seconds', p_cooldown_seconds);
  END IF;

  SELECT *
  INTO v_row
  FROM public.ai_tutor_rate_limits
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.ai_tutor_rate_limits (user_id, window_started_at, request_count, last_request_at)
    VALUES (p_user_id, v_now, 1, v_now);
    RETURN jsonb_build_object('allowed', TRUE, 'retry_after_seconds', 0);
  END IF;

  v_elapsed_last := EXTRACT(EPOCH FROM (v_now - v_row.last_request_at));
  IF v_elapsed_last < p_cooldown_seconds THEN
    RETURN jsonb_build_object(
      'allowed', FALSE,
      'retry_after_seconds', GREATEST(1, CEIL(p_cooldown_seconds - v_elapsed_last)::INTEGER)
    );
  END IF;

  v_elapsed_window := EXTRACT(EPOCH FROM (v_now - v_row.window_started_at));
  IF v_elapsed_window >= p_window_seconds THEN
    UPDATE public.ai_tutor_rate_limits
    SET window_started_at = v_now, request_count = 1, last_request_at = v_now
    WHERE user_id = p_user_id;
    RETURN jsonb_build_object('allowed', TRUE, 'retry_after_seconds', 0);
  END IF;

  IF v_row.request_count >= p_max_requests THEN
    RETURN jsonb_build_object(
      'allowed', FALSE,
      'retry_after_seconds', GREATEST(1, CEIL(p_window_seconds - v_elapsed_window)::INTEGER)
    );
  END IF;

  UPDATE public.ai_tutor_rate_limits
  SET request_count = v_row.request_count + 1, last_request_at = v_now
  WHERE user_id = p_user_id;

  RETURN jsonb_build_object('allowed', TRUE, 'retry_after_seconds', 0);
END;
$$;

REVOKE ALL ON FUNCTION public.consume_ai_tutor_rate_limit(UUID, INTEGER, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
