-- ==============================================================================
-- Codit (TCC-Codit) — Épico 1: Registro Auditável de Consentimento LGPD
-- ==============================================================================
-- 1. Cria tabela imutável public.privacy_consents (minimização LGPD: sem IP/PII
--    extra, sem texto integral da política, apenas SELECT pelo próprio dono).
-- 2. Cria RPC SECURITY DEFINER record_privacy_consent(p_version, p_channel, ...)
--    que insere o consentimento (idempotente por usuário/documento/versão) e
--    atualiza profiles.terms_accepted_at e privacy_version com codit.profile_rpc.
-- 3. Atualiza handle_new_user() para registrar consentimento no cadastro por e-mail
--    (inclusive quando confirmação de e-mail adia a sessão).
-- 4. Faz backfill de perfis legados com terms_accepted_at preenchido.
-- 5. Inclui privacy_consents em export_my_account_data() e remove explicitamente
--    em delete_my_account() (Art. 18, VI da LGPD).
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.privacy_consents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL
    CONSTRAINT fk_privacy_consents_user_id
    REFERENCES public.profiles(id) ON DELETE CASCADE,
  document_type VARCHAR(24) NOT NULL DEFAULT 'privacy_and_terms'
    CONSTRAINT chk_privacy_consents_doc_type
    CHECK (document_type IN ('privacy_and_terms', 'privacy', 'terms')),
  document_version VARCHAR(24) NOT NULL
    CONSTRAINT chk_privacy_consents_version
    CHECK (char_length(btrim(document_version)) BETWEEN 1 AND 24),
  channel VARCHAR(32) NOT NULL
    CONSTRAINT chk_privacy_consents_channel
    CHECK (
      channel IN (
        'email_signup',
        'google_oauth',
        'reacceptance',
        'native_app',
        'legacy_migration'
      )
    ),
  app_version VARCHAR(32) NOT NULL DEFAULT '0.1.28'
    CONSTRAINT chk_privacy_consents_app_version
    CHECK (char_length(btrim(app_version)) BETWEEN 1 AND 32),
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_privacy_consents_user_doc_version
    UNIQUE (user_id, document_type, document_version)
);

CREATE INDEX IF NOT EXISTS idx_privacy_consents_user_accepted
  ON public.privacy_consents (user_id, accepted_at DESC);

ALTER TABLE public.privacy_consents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS privacy_consents_select_own ON public.privacy_consents;
CREATE POLICY privacy_consents_select_own
  ON public.privacy_consents
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

REVOKE ALL ON TABLE public.privacy_consents FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.privacy_consents TO authenticated;

-- ==============================================================================
-- RPC única: record_privacy_consent
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.record_privacy_consent(
  p_version TEXT DEFAULT '2026-11',
  p_channel TEXT DEFAULT 'reacceptance',
  p_document_type TEXT DEFAULT 'privacy_and_terms',
  p_app_version TEXT DEFAULT '0.1.28'
)
RETURNS public.privacy_consents
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_now TIMESTAMPTZ := NOW();
  v_version VARCHAR(24);
  v_channel VARCHAR(32);
  v_doc_type VARCHAR(24);
  v_app_version VARCHAR(32);
  v_consent public.privacy_consents%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória para registrar consentimento.'
      USING ERRCODE = '42501';
  END IF;

  v_version := left(btrim(COALESCE(p_version, '')), 24);
  IF v_version = '' THEN
    RAISE EXCEPTION 'Versão da política de privacidade obrigatória.'
      USING ERRCODE = '22023';
  END IF;

  v_channel := lower(btrim(COALESCE(p_channel, '')));
  IF v_channel NOT IN ('email_signup', 'google_oauth', 'reacceptance', 'native_app') THEN
    RAISE EXCEPTION 'Canal de consentimento inválido.'
      USING ERRCODE = '22023';
  END IF;

  v_doc_type := lower(btrim(COALESCE(NULLIF(p_document_type, ''), 'privacy_and_terms')));
  IF v_doc_type NOT IN ('privacy_and_terms', 'privacy', 'terms') THEN
    RAISE EXCEPTION 'Tipo de documento inválido.'
      USING ERRCODE = '22023';
  END IF;

  v_app_version := left(COALESCE(NULLIF(btrim(p_app_version), ''), '0.1.28'), 32);

  PERFORM 1
  FROM public.profiles
  WHERE id = v_actor
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Perfil da conta não encontrado.'
      USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.privacy_consents (
    user_id,
    document_type,
    document_version,
    channel,
    app_version,
    accepted_at
  )
  VALUES (
    v_actor,
    v_doc_type,
    v_version,
    v_channel,
    v_app_version,
    v_now
  )
  ON CONFLICT (user_id, document_type, document_version) DO NOTHING
  RETURNING * INTO v_consent;

  IF v_consent.id IS NULL THEN
    SELECT *
    INTO v_consent
    FROM public.privacy_consents
    WHERE user_id = v_actor
      AND document_type = v_doc_type
      AND document_version = v_version;
  END IF;

  BEGIN
    PERFORM set_config('codit.profile_rpc', '1', true);

    UPDATE public.profiles
    SET
      terms_accepted_at = v_consent.accepted_at,
      privacy_version = v_version,
      updated_at = v_now
    WHERE id = v_actor;

    PERFORM set_config('codit.profile_rpc', '', true);
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('codit.profile_rpc', '', true);
    RAISE;
  END;

  RETURN v_consent;
END;
$$;

REVOKE ALL ON FUNCTION public.record_privacy_consent(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_privacy_consent(TEXT, TEXT, TEXT, TEXT) TO authenticated;

-- Mantém compatibilidade retroativa com accept_privacy_terms delegando para record_privacy_consent
CREATE OR REPLACE FUNCTION public.accept_privacy_terms(
  p_version TEXT DEFAULT '2026-11'
)
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_consent public.privacy_consents%ROWTYPE;
BEGIN
  v_consent := public.record_privacy_consent(
    COALESCE(NULLIF(btrim(p_version), ''), '2026-11'),
    'reacceptance',
    'privacy_and_terms',
    '0.1.28'
  );
  RETURN v_consent.accepted_at;
END;
$$;

REVOKE ALL ON FUNCTION public.accept_privacy_terms(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_privacy_terms(TEXT) TO authenticated;

-- ==============================================================================
-- Atualiza handle_new_user() para registrar consentimento no cadastro por e-mail
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email TEXT;
  v_raw_name TEXT;
  v_fallback_name TEXT;
  v_full_name TEXT;
  v_avatar_url TEXT;
  v_raw_username TEXT;
  v_username VARCHAR(30);
  v_changed_at TIMESTAMPTZ;
  v_terms_accepted_at TIMESTAMPTZ;
  v_privacy_version VARCHAR(24);
  v_app_version VARCHAR(32);
BEGIN
  v_email := lower(COALESCE(NEW.email, ''));
  v_raw_name := NULLIF(
    btrim(
      COALESCE(
        NEW.raw_user_meta_data->>'full_name',
        NEW.raw_user_meta_data->>'name',
        ''
      )
    ),
    ''
  );
  v_fallback_name := NULLIF(btrim(split_part(v_email, '@', 1)), '');
  v_full_name := left(COALESCE(v_raw_name, v_fallback_name, 'Estudante Codit'), 120);

  v_avatar_url := NULLIF(
    btrim(
      COALESCE(
        NEW.raw_user_meta_data->>'avatar_url',
        NEW.raw_user_meta_data->>'picture',
        ''
      )
    ),
    ''
  );

  IF v_avatar_url IS NOT NULL
     AND v_avatar_url !~ '^/icons/octopy-[a-z0-9-]+\.(png|svg|webp)$'
     AND v_avatar_url !~ '^https://([a-z0-9-]+\.supabase\.co|([a-z0-9-]+\.)*googleusercontent\.com|avatars\.githubusercontent\.com)/' THEN
    v_avatar_url := NULL;
  END IF;

  v_raw_username := lower(
    regexp_replace(
      btrim(COALESCE(NEW.raw_user_meta_data->>'username', '')),
      '^@+',
      ''
    )
  );

  IF v_raw_username ~ '^[a-z0-9](?:[a-z0-9._]{1,28}[a-z0-9])$'
     AND v_raw_username !~ '[._]{2}'
     AND NOT public.is_reserved_or_impersonation_username(v_raw_username)
     AND NOT EXISTS (
       SELECT 1
       FROM public.profiles p
       WHERE lower(p.username) = v_raw_username
     ) THEN
    v_username := v_raw_username;
    v_changed_at := NOW();
  ELSE
    v_username := public.generate_unique_username(
      COALESCE(v_raw_name, v_fallback_name, 'codit'),
      NEW.id
    );
    v_changed_at := NULL;
  END IF;

  IF COALESCE(NEW.raw_user_meta_data->>'terms_accepted', '') = 'true' THEN
    v_terms_accepted_at := NOW();
    v_privacy_version := left(
      COALESCE(NULLIF(btrim(NEW.raw_user_meta_data->>'privacy_version'), ''), '2026-11'),
      24
    );
    v_app_version := left(
      COALESCE(NULLIF(btrim(NEW.raw_user_meta_data->>'app_version'), ''), '0.1.28'),
      32
    );
  ELSE
    v_terms_accepted_at := NULL;
    v_privacy_version := NULL;
    v_app_version := '0.1.28';
  END IF;

  INSERT INTO public.profiles (
    id,
    email,
    full_name,
    username,
    username_changed_at,
    avatar_url,
    role,
    terms_accepted_at,
    privacy_version,
    last_seen_at
  )
  VALUES (
    NEW.id,
    v_email,
    v_full_name,
    v_username,
    v_changed_at,
    v_avatar_url,
    'student',
    v_terms_accepted_at,
    v_privacy_version,
    NOW()
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    full_name = CASE
      WHEN btrim(public.profiles.full_name) = '' THEN EXCLUDED.full_name
      ELSE public.profiles.full_name
    END,
    avatar_url = COALESCE(public.profiles.avatar_url, EXCLUDED.avatar_url),
    terms_accepted_at = COALESCE(public.profiles.terms_accepted_at, EXCLUDED.terms_accepted_at),
    privacy_version = COALESCE(public.profiles.privacy_version, EXCLUDED.privacy_version),
    updated_at = NOW();

  IF v_terms_accepted_at IS NOT NULL AND v_privacy_version IS NOT NULL THEN
    INSERT INTO public.privacy_consents (
      user_id,
      document_type,
      document_version,
      channel,
      app_version,
      accepted_at
    )
    VALUES (
      NEW.id,
      'privacy_and_terms',
      v_privacy_version,
      'email_signup',
      v_app_version,
      v_terms_accepted_at
    )
    ON CONFLICT (user_id, document_type, document_version) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

-- ==============================================================================
-- Migração de dados legados: backfill para perfis com terms_accepted_at preenchido
-- ==============================================================================
INSERT INTO public.privacy_consents (
  user_id,
  document_type,
  document_version,
  channel,
  app_version,
  accepted_at
)
SELECT
  p.id,
  'privacy_and_terms',
  left(COALESCE(NULLIF(btrim(p.privacy_version), ''), '2026-11'), 24),
  'legacy_migration',
  'legacy',
  p.terms_accepted_at
FROM public.profiles p
WHERE p.terms_accepted_at IS NOT NULL
ON CONFLICT (user_id, document_type, document_version) DO NOTHING;

-- ==============================================================================
-- Atualiza export_my_account_data() e delete_my_account() para privacy_consents
-- ==============================================================================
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
  v_privacy_consents JSONB;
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
  SELECT COALESCE(jsonb_agg(to_jsonb(pc) ORDER BY pc.accepted_at DESC), '[]'::jsonb) INTO v_privacy_consents FROM public.privacy_consents pc WHERE pc.user_id = v_actor;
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
    'privacy_consents', v_privacy_consents,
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

  DELETE FROM public.privacy_consents WHERE user_id = v_actor;
  DELETE FROM public.push_devices WHERE user_id = v_actor;
  DELETE FROM public.sandbox_projects WHERE user_id = v_actor;
  DELETE FROM public.public_profiles WHERE id = v_actor;
  DELETE FROM public.profiles WHERE id = v_actor;
  DELETE FROM auth.users WHERE id = v_actor;

  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.export_my_account_data() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.export_my_account_data() TO authenticated;

REVOKE ALL ON FUNCTION public.delete_my_account(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_my_account(TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';
