-- ==============================================================================
-- Codit (TCC-Codit) — Épico 2: Personalização Completa do Perfil
-- ==============================================================================
-- 1. Cria bucket público-leitura `profile-media` (PNG/JPEG/WebP, máx. 3 MB;
--    avatar limitado a 2 MB via política RLS de Storage) com isolamento estrito
--    por pasta `<user_id>/...` (INSERT/UPDATE/DELETE apenas do próprio dono).
-- 2. Adiciona colunas `avatar_path`, `banner_path`, `background_path`,
--    `background_preset`, `background_opacity` (0..1) e `profile_font` (enum
--    fechado) em `public.profiles` e espelha em `public.public_profiles`.
-- 3. Protege as 6 colunas em `prevent_profile_role_escalation()` contra UPDATE
--    direto — alterações somente via RPC SECURITY DEFINER
--    `update_profile_customization(...)`.
-- 4. Atualiza `sync_public_profile()`, `export_my_account_data()` e
--    `delete_my_account()` (removendo mídia do bucket `profile-media`).
-- ==============================================================================

-- 1. Bucket público-leitura `profile-media`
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
      'profile-media',
      'profile-media',
      TRUE,
      3145728,
      ARRAY[
        'image/png',
        'image/jpeg',
        'image/webp'
      ]
    )
    ON CONFLICT (id) DO UPDATE SET
      public = TRUE,
      file_size_limit = 3145728,
      allowed_mime_types = ARRAY[
        'image/png',
        'image/jpeg',
        'image/webp'
      ];
  END IF;
END;
$$;

-- 2. Políticas RLS em storage.objects para `profile-media`
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'storage'
      AND table_name = 'objects'
  ) THEN
    EXECUTE 'DROP POLICY IF EXISTS profile_media_select_public ON storage.objects';
    EXECUTE $pol$
      CREATE POLICY profile_media_select_public
        ON storage.objects
        FOR SELECT
        TO public
        USING (bucket_id = 'profile-media')
    $pol$;

    EXECUTE 'DROP POLICY IF EXISTS profile_media_insert_own ON storage.objects';
    EXECUTE $pol$
      CREATE POLICY profile_media_insert_own
        ON storage.objects
        FOR INSERT
        TO authenticated
        WITH CHECK (
          bucket_id = 'profile-media'
          AND array_length(storage.foldername(name), 1) = 1
          AND (storage.foldername(name))[1] = auth.uid()::text
          AND name !~ '\.\.'
          AND lower(name) ~ ('^' || lower(auth.uid()::text) || '/(avatar|banner|background)-[a-z0-9-]+\.(png|jpe?g|webp)$')
          AND (
            metadata->>'mimetype' IS NULL
            OR lower(metadata->>'mimetype') IN ('image/png', 'image/jpeg', 'image/webp')
          )
          AND (
            metadata->>'size' IS NULL
            OR (
              (metadata->>'size') ~ '^[0-9]+$'
              AND (
                (
                  lower(name) ~ ('^' || lower(auth.uid()::text) || '/avatar-')
                  AND (metadata->>'size')::bigint BETWEEN 1 AND 2097152
                )
                OR (
                  lower(name) ~ ('^' || lower(auth.uid()::text) || '/(banner|background)-')
                  AND (metadata->>'size')::bigint BETWEEN 1 AND 3145728
                )
              )
            )
          )
        )
    $pol$;

    EXECUTE 'DROP POLICY IF EXISTS profile_media_update_own ON storage.objects';
    EXECUTE $pol$
      CREATE POLICY profile_media_update_own
        ON storage.objects
        FOR UPDATE
        TO authenticated
        USING (
          bucket_id = 'profile-media'
          AND array_length(storage.foldername(name), 1) = 1
          AND (storage.foldername(name))[1] = auth.uid()::text
        )
        WITH CHECK (
          bucket_id = 'profile-media'
          AND array_length(storage.foldername(name), 1) = 1
          AND (storage.foldername(name))[1] = auth.uid()::text
          AND name !~ '\.\.'
          AND lower(name) ~ ('^' || lower(auth.uid()::text) || '/(avatar|banner|background)-[a-z0-9-]+\.(png|jpe?g|webp)$')
        )
    $pol$;

    EXECUTE 'DROP POLICY IF EXISTS profile_media_delete_own ON storage.objects';
    EXECUTE $pol$
      CREATE POLICY profile_media_delete_own
        ON storage.objects
        FOR DELETE
        TO authenticated
        USING (
          bucket_id = 'profile-media'
          AND array_length(storage.foldername(name), 1) = 1
          AND (storage.foldername(name))[1] = auth.uid()::text
        )
    $pol$;
  END IF;
END;
$$;

-- 3. Novas colunas em `public.profiles` e `public.public_profiles`
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS avatar_path TEXT,
  ADD COLUMN IF NOT EXISTS banner_path TEXT,
  ADD COLUMN IF NOT EXISTS background_path TEXT,
  ADD COLUMN IF NOT EXISTS background_preset VARCHAR(40) NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS background_opacity NUMERIC(3,2) NOT NULL DEFAULT 0.25,
  ADD COLUMN IF NOT EXISTS profile_font VARCHAR(32) NOT NULL DEFAULT 'default';

ALTER TABLE public.public_profiles
  ADD COLUMN IF NOT EXISTS avatar_path TEXT,
  ADD COLUMN IF NOT EXISTS banner_path TEXT,
  ADD COLUMN IF NOT EXISTS background_path TEXT,
  ADD COLUMN IF NOT EXISTS background_preset VARCHAR(40) NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS background_opacity NUMERIC(3,2) NOT NULL DEFAULT 0.25,
  ADD COLUMN IF NOT EXISTS profile_font VARCHAR(32) NOT NULL DEFAULT 'default';

-- Constraints em `public.profiles`
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_profiles_avatar_path'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT chk_profiles_avatar_path
      CHECK (
        avatar_path IS NULL
        OR (
          avatar_path !~ '\.\.'
          AND lower(avatar_path) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/avatar-[a-z0-9-]+\.(png|jpe?g|webp)$'
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_profiles_banner_path'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT chk_profiles_banner_path
      CHECK (
        banner_path IS NULL
        OR (
          banner_path !~ '\.\.'
          AND lower(banner_path) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/banner-[a-z0-9-]+\.(png|jpe?g|webp)$'
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_profiles_background_path'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT chk_profiles_background_path
      CHECK (
        background_path IS NULL
        OR (
          background_path !~ '\.\.'
          AND lower(background_path) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/background-[a-z0-9-]+\.(png|jpe?g|webp)$'
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_profiles_background_preset'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT chk_profiles_background_preset
      CHECK (
        background_preset IN (
          'none',
          'original',
          'blueprint_grid',
          'circuit_traces',
          'topographic_flow',
          'constellation_nodes',
          'isometric_matrix',
          'aurora_mesh',
          'minimal_paper'
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_profiles_background_opacity'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT chk_profiles_background_opacity
      CHECK (background_opacity >= 0 AND background_opacity <= 1);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_profiles_profile_font'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT chk_profiles_profile_font
      CHECK (
        profile_font IN (
          'default',
          'inter',
          'outfit',
          'space_grotesk',
          'lora',
          'merriweather',
          'jetbrains_mono',
          'fira_code',
          'caveat',
          'patrick_hand'
        )
      );
  END IF;
END;
$$;

-- Constraints equivalentes em `public.public_profiles`
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_public_profiles_background_preset'
      AND conrelid = 'public.public_profiles'::regclass
  ) THEN
    ALTER TABLE public.public_profiles
      ADD CONSTRAINT chk_public_profiles_background_preset
      CHECK (
        background_preset IN (
          'none',
          'original',
          'blueprint_grid',
          'circuit_traces',
          'topographic_flow',
          'constellation_nodes',
          'isometric_matrix',
          'aurora_mesh',
          'minimal_paper'
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_public_profiles_background_opacity'
      AND conrelid = 'public.public_profiles'::regclass
  ) THEN
    ALTER TABLE public.public_profiles
      ADD CONSTRAINT chk_public_profiles_background_opacity
      CHECK (background_opacity >= 0 AND background_opacity <= 1);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_public_profiles_profile_font'
      AND conrelid = 'public.public_profiles'::regclass
  ) THEN
    ALTER TABLE public.public_profiles
      ADD CONSTRAINT chk_public_profiles_profile_font
      CHECK (
        profile_font IN (
          'default',
          'inter',
          'outfit',
          'space_grotesk',
          'lora',
          'merriweather',
          'jetbrains_mono',
          'fira_code',
          'caveat',
          'patrick_hand'
        )
      );
  END IF;
END;
$$;

-- 4. Proteção contra UPDATE direto nas novas colunas em `prevent_profile_role_escalation`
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
       OR NEW.privacy_version IS DISTINCT FROM OLD.privacy_version
       OR NEW.avatar_path IS DISTINCT FROM OLD.avatar_path
       OR NEW.banner_path IS DISTINCT FROM OLD.banner_path
       OR NEW.background_path IS DISTINCT FROM OLD.background_path
       OR NEW.background_preset IS DISTINCT FROM OLD.background_preset
       OR NEW.background_opacity IS DISTINCT FROM OLD.background_opacity
       OR NEW.profile_font IS DISTINCT FROM OLD.profile_font THEN
      RAISE EXCEPTION 'Alteração direta de campos protegidos do perfil não permitida.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 5. RPC SECURITY DEFINER para salvar personalização de mídia, opacidade e fonte
CREATE OR REPLACE FUNCTION public.update_profile_customization(
  p_avatar_path TEXT DEFAULT NULL,
  p_banner_path TEXT DEFAULT NULL,
  p_background_path TEXT DEFAULT NULL,
  p_background_preset TEXT DEFAULT 'none',
  p_background_opacity NUMERIC DEFAULT 0.25,
  p_profile_font TEXT DEFAULT 'default',
  p_banner_preset TEXT DEFAULT NULL,
  p_accent_theme TEXT DEFAULT NULL,
  p_avatar_frame TEXT DEFAULT NULL,
  p_octopy_companion TEXT DEFAULT NULL,
  p_avatar_url TEXT DEFAULT NULL,
  p_update_avatar_url BOOLEAN DEFAULT FALSE
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_actor_prefix TEXT;
  v_avatar_path TEXT;
  v_banner_path TEXT;
  v_background_path TEXT;
  v_background_preset VARCHAR(40);
  v_background_opacity NUMERIC(3,2);
  v_profile_font VARCHAR(32);
  v_avatar_url TEXT;
  v_updated public.profiles%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória para personalizar o perfil.'
      USING ERRCODE = '42501';
  END IF;

  v_actor_prefix := lower(v_actor::text);

  v_avatar_path := NULLIF(btrim(COALESCE(p_avatar_path, '')), '');
  IF v_avatar_path IS NOT NULL THEN
    IF v_avatar_path ~ '\.\.'
       OR lower(v_avatar_path) !~ ('^' || v_actor_prefix || '/avatar-[a-z0-9-]+\.(png|jpe?g|webp)$') THEN
      RAISE EXCEPTION 'Caminho de foto de perfil inválido ou fora da pasta do usuário.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  v_banner_path := NULLIF(btrim(COALESCE(p_banner_path, '')), '');
  IF v_banner_path IS NOT NULL THEN
    IF v_banner_path ~ '\.\.'
       OR lower(v_banner_path) !~ ('^' || v_actor_prefix || '/banner-[a-z0-9-]+\.(png|jpe?g|webp)$') THEN
      RAISE EXCEPTION 'Caminho de banner inválido ou fora da pasta do usuário.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  v_background_path := NULLIF(btrim(COALESCE(p_background_path, '')), '');
  IF v_background_path IS NOT NULL THEN
    IF v_background_path ~ '\.\.'
       OR lower(v_background_path) !~ ('^' || v_actor_prefix || '/background-[a-z0-9-]+\.(png|jpe?g|webp)$') THEN
      RAISE EXCEPTION 'Caminho de imagem de fundo inválido ou fora da pasta do usuário.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  v_background_preset := lower(btrim(COALESCE(NULLIF(p_background_preset, ''), 'none')));
  IF v_background_preset NOT IN (
    'none',
    'original',
    'blueprint_grid',
    'circuit_traces',
    'topographic_flow',
    'constellation_nodes',
    'isometric_matrix',
    'aurora_mesh',
    'minimal_paper'
  ) THEN
    RAISE EXCEPTION 'Papel de parede do perfil inválido.'
      USING ERRCODE = '22023';
  END IF;

  IF p_background_opacity IS NULL OR p_background_opacity < 0 OR p_background_opacity > 1 THEN
    RAISE EXCEPTION 'Opacidade do fundo deve estar entre 0 e 1.'
      USING ERRCODE = '22023';
  END IF;
  v_background_opacity := round(p_background_opacity::numeric, 2);

  v_profile_font := lower(btrim(COALESCE(NULLIF(p_profile_font, ''), 'default')));
  IF v_profile_font NOT IN (
    'default',
    'inter',
    'outfit',
    'space_grotesk',
    'lora',
    'merriweather',
    'jetbrains_mono',
    'fira_code',
    'caveat',
    'patrick_hand'
  ) THEN
    RAISE EXCEPTION 'Fonte do perfil inválida.'
      USING ERRCODE = '22023';
  END IF;

  IF p_banner_preset IS NOT NULL AND p_banner_preset NOT IN (
    'nebula', 'aurora', 'midnight_grid', 'sunset_code', 'emerald_matrix', 'cyber_ocean'
  ) THEN
    RAISE EXCEPTION 'Preset de banner inválido.'
      USING ERRCODE = '22023';
  END IF;

  IF p_accent_theme IS NOT NULL AND p_accent_theme NOT IN (
    'violet', 'cyan', 'emerald', 'amber', 'rose', 'indigo'
  ) THEN
    RAISE EXCEPTION 'Tema de destaque inválido.'
      USING ERRCODE = '22023';
  END IF;

  IF p_avatar_frame IS NOT NULL AND p_avatar_frame NOT IN (
    'none', 'glow', 'pixel', 'gradient', 'emerald'
  ) THEN
    RAISE EXCEPTION 'Moldura de avatar inválida.'
      USING ERRCODE = '22023';
  END IF;

  IF p_octopy_companion IS NOT NULL AND p_octopy_companion NOT IN (
    'default', 'coding', 'headphones', 'happy'
  ) THEN
    RAISE EXCEPTION 'Humor do Octopy inválido.'
      USING ERRCODE = '22023';
  END IF;

  v_avatar_url := NULLIF(btrim(COALESCE(p_avatar_url, '')), '');
  IF p_update_avatar_url AND v_avatar_url IS NOT NULL THEN
    IF v_avatar_url !~ '^/icons/octopy-[a-z0-9-]+\.(png|svg|webp)$'
       AND v_avatar_url !~ '^https://([a-z0-9-]+\.supabase\.co/storage/v1/object/public/profile-media/|([a-z0-9-]+\.)*googleusercontent\.com/|avatars\.githubusercontent\.com/)' THEN
      RAISE EXCEPTION 'URL de avatar não permitida.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  BEGIN
    PERFORM set_config('codit.profile_rpc', '1', true);

    UPDATE public.profiles
    SET
      avatar_path = v_avatar_path,
      banner_path = v_banner_path,
      background_path = v_background_path,
      background_preset = v_background_preset,
      background_opacity = v_background_opacity,
      profile_font = v_profile_font,
      banner_preset = COALESCE(p_banner_preset, banner_preset),
      accent_theme = COALESCE(p_accent_theme, accent_theme),
      avatar_frame = COALESCE(p_avatar_frame, avatar_frame),
      octopy_companion = COALESCE(p_octopy_companion, octopy_companion),
      avatar_url = CASE
        WHEN p_update_avatar_url THEN v_avatar_url
        ELSE avatar_url
      END,
      updated_at = NOW()
    WHERE id = v_actor
    RETURNING * INTO v_updated;

    PERFORM set_config('codit.profile_rpc', '', true);
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('codit.profile_rpc', '', true);
    RAISE;
  END;

  IF v_updated.id IS NULL THEN
    RAISE EXCEPTION 'Perfil da conta não encontrado.'
      USING ERRCODE = 'P0002';
  END IF;

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.update_profile_customization(
  TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_profile_customization(
  TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN
) TO authenticated;

-- 6. Atualiza `sync_public_profile()` preservando todas as colunas atuais + as 6 novas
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
    avatar_path,
    banner_path,
    background_path,
    background_preset,
    background_opacity,
    profile_font,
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
    NEW.avatar_path,
    NEW.banner_path,
    NEW.background_path,
    COALESCE(NEW.background_preset, 'none'),
    COALESCE(NEW.background_opacity, 0.25),
    COALESCE(NEW.profile_font, 'default'),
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
    avatar_path = EXCLUDED.avatar_path,
    banner_path = EXCLUDED.banner_path,
    background_path = EXCLUDED.background_path,
    background_preset = EXCLUDED.background_preset,
    background_opacity = EXCLUDED.background_opacity,
    profile_font = EXCLUDED.profile_font,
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

-- Backfill idempotente para colunas de personalização em `public.public_profiles`
UPDATE public.public_profiles pp
SET
  avatar_path = p.avatar_path,
  banner_path = p.banner_path,
  background_path = p.background_path,
  background_preset = COALESCE(p.background_preset, 'none'),
  background_opacity = COALESCE(p.background_opacity, 0.25),
  profile_font = COALESCE(p.profile_font, 'default')
FROM public.profiles p
WHERE pp.id = p.id;

-- 7. Atualiza `export_my_account_data()` e `delete_my_account()` para mídia de perfil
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
  v_profile_media JSONB;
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
  SELECT jsonb_build_object(
    'bucket', 'profile-media',
    'avatar_path', p.avatar_path,
    'banner_path', p.banner_path,
    'background_path', p.background_path,
    'background_preset', p.background_preset,
    'background_opacity', p.background_opacity,
    'profile_font', p.profile_font
  )
  INTO v_profile_media
  FROM public.profiles p
  WHERE p.id = v_actor;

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
    'profile_media', COALESCE(v_profile_media, '{}'::jsonb),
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

    BEGIN
      DELETE FROM storage.objects
      WHERE bucket_id = 'profile-media'
        AND (
          owner_id = v_actor::text
          OR (storage.foldername(name))[1] = v_actor::text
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
