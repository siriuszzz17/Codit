-- ==============================================================================
-- Codit (TCC-Codit) — Hierarquia Founder/Admin, Emblemas e Nameplates (Onda 1)
-- ==============================================================================
-- 1. Papel único e imutável `founder` travado exclusivamente para
--    `gustavo.mnf12@gmail.com` (CHECK + índice único parcial + triggers + RLS).
-- 2. Apenas `founder` promove/rebaixa `admin`; ninguém remove/duplica `founder`.
-- 3. Tabelas `public.badges` e `public.user_badges`, bucket `badge-media`,
--    emblema de sistema `founder` vinculado ao fundador e cache `discord_badges`.
-- 4. Colunas `nameplate_type`, `nameplate_preset`, `nameplate_image_url`,
--    `nameplate_path` em `profiles`/`public_profiles`, ampliação de
--    `profile-media` e extensão retrocompatível de `update_profile_customization()`.
-- ==============================================================================

-- 1. Hierarquia Founder/Admin e Nameplates em public.profiles e public.public_profiles
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS chk_profiles_role;

ALTER TABLE public.profiles
  ADD CONSTRAINT chk_profiles_role
  CHECK (role IN ('student', 'admin', 'founder'));

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_profiles_founder_email_lock'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT chk_profiles_founder_email_lock
      CHECK (
        role <> 'founder'
        OR lower(email) = 'gustavo.mnf12@gmail.com'
      );
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_profiles_single_founder
  ON public.profiles ((1))
  WHERE role = 'founder';

ALTER TABLE public.public_profiles
  ADD COLUMN IF NOT EXISTS role VARCHAR(20) NOT NULL DEFAULT 'student',
  ADD COLUMN IF NOT EXISTS discord_badges JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS nameplate_type VARCHAR(20) NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS nameplate_preset VARCHAR(40) NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS nameplate_image_url TEXT,
  ADD COLUMN IF NOT EXISTS nameplate_path TEXT;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS discord_badges JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS nameplate_type VARCHAR(20) NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS nameplate_preset VARCHAR(40) NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS nameplate_image_url TEXT,
  ADD COLUMN IF NOT EXISTS nameplate_path TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_public_profiles_role'
      AND conrelid = 'public.public_profiles'::regclass
  ) THEN
    ALTER TABLE public.public_profiles
      ADD CONSTRAINT chk_public_profiles_role
      CHECK (role IN ('student', 'admin', 'founder'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_profiles_nameplate_type'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT chk_profiles_nameplate_type
      CHECK (nameplate_type IN ('none', 'preset', 'image'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_public_profiles_nameplate_type'
      AND conrelid = 'public.public_profiles'::regclass
  ) THEN
    ALTER TABLE public.public_profiles
      ADD CONSTRAINT chk_public_profiles_nameplate_type
      CHECK (nameplate_type IN ('none', 'preset', 'image'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_profiles_nameplate_preset'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT chk_profiles_nameplate_preset
      CHECK (
        nameplate_preset IN (
          'none',
          'nebula_glow',
          'cyber_grid',
          'aurora_wave',
          'sunset_synth',
          'emerald_circuit',
          'royal_gold'
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_public_profiles_nameplate_preset'
      AND conrelid = 'public.public_profiles'::regclass
  ) THEN
    ALTER TABLE public.public_profiles
      ADD CONSTRAINT chk_public_profiles_nameplate_preset
      CHECK (
        nameplate_preset IN (
          'none',
          'nebula_glow',
          'cyber_grid',
          'aurora_wave',
          'sunset_synth',
          'emerald_circuit',
          'royal_gold'
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_profiles_nameplate_path'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT chk_profiles_nameplate_path
      CHECK (
        nameplate_path IS NULL
        OR (
          nameplate_path !~ '\.\.'
          AND lower(nameplate_path) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/nameplate-[a-z0-9-]+\.(png|jpe?g|webp)$'
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_profiles_nameplate_image_url'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT chk_profiles_nameplate_image_url
      CHECK (
        nameplate_image_url IS NULL
        OR (
          char_length(nameplate_image_url) <= 500
          AND (
            nameplate_image_url ~ '^/icons/[a-z0-9-]+\.(png|svg|webp)$'
            OR nameplate_image_url ~ '^https://([a-z0-9-]+\.supabase\.co/storage/v1/object/public/profile-media/|([a-z0-9-]+\.)*googleusercontent\.com/|avatars\.githubusercontent\.com/)'
          )
        )
      );
  END IF;
END;
$$;

-- 2. Helpers SECURITY DEFINER para verificação de Founder e Staff
CREATE OR REPLACE FUNCTION public.is_founder()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.profiles p
    JOIN auth.users u ON u.id = p.id
    WHERE p.id = auth.uid()
      AND p.role = 'founder'
      AND lower(p.email) = 'gustavo.mnf12@gmail.com'
      AND lower(COALESCE(u.email, '')) = 'gustavo.mnf12@gmail.com'
      AND u.email_confirmed_at IS NOT NULL
  );
$$;

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT public.is_founder() OR (
    auth.uid() IS NOT NULL AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role = 'admin'
    )
  );
$$;

REVOKE ALL ON FUNCTION public.is_founder() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_founder() TO authenticated;

REVOKE ALL ON FUNCTION public.is_staff() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_staff() TO authenticated;

-- 3. Trigger de imutabilidade do Founder e proteção de colunas em public.profiles
CREATE OR REPLACE FUNCTION public.enforce_founder_on_profile_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF lower(COALESCE(NEW.email, '')) = 'gustavo.mnf12@gmail.com' THEN
    NEW.role := 'founder';
  ELSIF NEW.role = 'founder' THEN
    RAISE EXCEPTION 'O papel founder é exclusivo da conta oficial do fundador.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_enforce_founder_insert ON public.profiles;
CREATE TRIGGER trg_profiles_enforce_founder_insert
  BEFORE INSERT ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_founder_on_profile_insert();

CREATE OR REPLACE FUNCTION public.prevent_profile_role_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_is_privileged BOOLEAN;
  v_is_internal_rpc BOOLEAN;
  v_is_founder_role_rpc BOOLEAN;
BEGIN
  v_is_privileged := (
    COALESCE(auth.role(), '') = 'service_role'
    OR current_user IN ('postgres', 'supabase_admin')
  );
  v_is_internal_rpc := (
    COALESCE(current_setting('codit.profile_rpc', true), '') = '1'
  );
  v_is_founder_role_rpc := (
    COALESCE(current_setting('codit.founder_role_rpc', true), '') = '1'
  );

  -- Imutabilidade absoluta do papel founder (ninguém pode remover ou alterar)
  IF OLD.role = 'founder' THEN
    IF NEW.role IS DISTINCT FROM 'founder' THEN
      RAISE EXCEPTION 'O papel founder é único e imutável e não pode ser removido.'
        USING ERRCODE = '42501';
    END IF;
    IF lower(COALESCE(NEW.email, '')) <> 'gustavo.mnf12@gmail.com' THEN
      RAISE EXCEPTION 'O e-mail da conta founder não pode ser alterado.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  -- Impedir duplicação ou atribuição de founder a qualquer outro e-mail
  IF NEW.role = 'founder' AND lower(COALESCE(NEW.email, '')) <> 'gustavo.mnf12@gmail.com' THEN
    RAISE EXCEPTION 'O papel founder é exclusivo de gustavo.mnf12@gmail.com.'
      USING ERRCODE = '42501';
  END IF;

  -- Alteração de role (student <-> admin) apenas via RPC do founder ou migração privilegiada
  IF NEW.role IS DISTINCT FROM OLD.role AND NOT v_is_founder_role_rpc AND NOT v_is_privileged THEN
    RAISE EXCEPTION 'Alteração direta do campo role não permitida.'
      USING ERRCODE = 'P0001';
  END IF;

  IF NOT v_is_privileged AND NOT v_is_internal_rpc AND NOT v_is_founder_role_rpc THEN
    IF NEW.email IS DISTINCT FROM OLD.email
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
       OR NEW.xp_total IS DISTINCT FROM OLD.xp_total
       OR NEW.current_streak IS DISTINCT FROM OLD.current_streak
       OR NEW.last_activity_date IS DISTINCT FROM OLD.last_activity_date
       OR NEW.badges IS DISTINCT FROM OLD.badges
       OR NEW.discord_badges IS DISTINCT FROM OLD.discord_badges
       OR NEW.terms_accepted_at IS DISTINCT FROM OLD.terms_accepted_at
       OR NEW.privacy_version IS DISTINCT FROM OLD.privacy_version
       OR NEW.avatar_path IS DISTINCT FROM OLD.avatar_path
       OR NEW.banner_path IS DISTINCT FROM OLD.banner_path
       OR NEW.background_path IS DISTINCT FROM OLD.background_path
       OR NEW.background_preset IS DISTINCT FROM OLD.background_preset
       OR NEW.background_opacity IS DISTINCT FROM OLD.background_opacity
       OR NEW.profile_font IS DISTINCT FROM OLD.profile_font
       OR NEW.nameplate_type IS DISTINCT FROM OLD.nameplate_type
       OR NEW.nameplate_preset IS DISTINCT FROM OLD.nameplate_preset
       OR NEW.nameplate_path IS DISTINCT FROM OLD.nameplate_path
       OR NEW.nameplate_image_url IS DISTINCT FROM OLD.nameplate_image_url THEN
      RAISE EXCEPTION 'Alteração direta de campos protegidos do perfil não permitida.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 4. Tabelas de Emblemas: public.badges e public.user_badges
CREATE TABLE IF NOT EXISTS public.badges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug VARCHAR(40) NOT NULL UNIQUE
    CONSTRAINT chk_badges_slug CHECK (slug ~ '^[a-z0-9](?:[a-z0-9_-]{1,38}[a-z0-9])$'),
  name VARCHAR(48) NOT NULL
    CONSTRAINT chk_badges_name CHECK (char_length(btrim(name)) BETWEEN 2 AND 48),
  description VARCHAR(160) NOT NULL
    CONSTRAINT chk_badges_description CHECK (char_length(btrim(description)) BETWEEN 2 AND 160),
  icon_url TEXT
    CONSTRAINT chk_badges_icon_url CHECK (
      icon_url IS NULL
      OR (
        char_length(icon_url) <= 500
        AND (
          icon_url ~ '^/icons/[a-z0-9-]+\.(png|svg|webp)$'
          OR icon_url ~ '^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/badge-media/badges/[a-z0-9_-]+\.(png|jpe?g|webp)$'
        )
      )
    ),
  color VARCHAR(7) NOT NULL DEFAULT '#7c3aed'
    CONSTRAINT chk_badges_color CHECK (color ~ '^#[0-9A-Fa-f]{6}$'),
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  icon_key VARCHAR(32) NOT NULL DEFAULT 'sparkles'
    CONSTRAINT chk_badges_icon_key CHECK (
      icon_key IN (
        'crown',
        'shield',
        'verified',
        'sparkles',
        'code',
        'bug_hunter',
        'terminal',
        'rocket',
        'trophy',
        'heart'
      )
    ),
  is_founder_exclusive BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INTEGER NOT NULL DEFAULT 100
    CONSTRAINT chk_badges_sort_order CHECK (sort_order BETWEEN 0 AND 9999),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_badges_single_founder_exclusive
  ON public.badges ((1))
  WHERE is_founder_exclusive = TRUE;

CREATE INDEX IF NOT EXISTS idx_badges_sort_order
  ON public.badges (sort_order ASC, created_at ASC);

DROP TRIGGER IF EXISTS trg_badges_set_updated_at ON public.badges;
CREATE TRIGGER trg_badges_set_updated_at
  BEFORE UPDATE ON public.badges
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.user_badges (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  badge_id UUID NOT NULL REFERENCES public.badges(id) ON DELETE CASCADE,
  assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, badge_id)
);

CREATE INDEX IF NOT EXISTS idx_user_badges_badge_id
  ON public.user_badges (badge_id);

-- Seed do emblema padrão de sistema do Fundador
INSERT INTO public.badges (
  slug,
  name,
  description,
  color,
  icon_key,
  is_system,
  is_founder_exclusive,
  sort_order
)
VALUES (
  'founder',
  'Fundador',
  'Fundador e criador oficial do Codit',
  '#f59e0b',
  'crown',
  TRUE,
  TRUE,
  0
)
ON CONFLICT (slug) DO UPDATE SET
  is_system = TRUE,
  is_founder_exclusive = TRUE,
  sort_order = 0;

-- Trigger de proteção do emblema founder / emblemas de sistema em public.badges
CREATE OR REPLACE FUNCTION public.protect_founder_badge()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.is_founder_exclusive OR OLD.is_system OR OLD.slug = 'founder' THEN
      RAISE EXCEPTION 'Emblemas de sistema ou o emblema exclusivo de Fundador não podem ser removidos.'
        USING ERRCODE = '42501';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.is_founder_exclusive OR OLD.slug = 'founder' THEN
      IF NEW.slug IS DISTINCT FROM 'founder'
         OR NEW.is_founder_exclusive IS DISTINCT FROM TRUE
         OR NEW.is_system IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'O slug e a exclusividade do emblema Fundador são imutáveis.'
          USING ERRCODE = '42501';
      END IF;
    ELSIF NEW.is_founder_exclusive OR NEW.slug = 'founder' THEN
      RAISE EXCEPTION 'Não é permitido criar outro emblema exclusivo de Fundador.'
        USING ERRCODE = '42501';
    END IF;
    IF OLD.is_system AND NEW.is_system IS DISTINCT FROM TRUE THEN
      RAISE EXCEPTION 'O marcador is_system de um emblema de sistema não pode ser removido.'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.is_founder_exclusive OR NEW.slug = 'founder' THEN
      RAISE EXCEPTION 'O emblema exclusivo de Fundador já existe e não pode ser duplicado.'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_badges_protect_founder ON public.badges;
CREATE TRIGGER trg_badges_protect_founder
  BEFORE INSERT OR UPDATE OR DELETE ON public.badges
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_founder_badge();

-- Função auxiliar que recompila o cache JSONB `discord_badges` para um usuário
CREATE OR REPLACE FUNCTION public.refresh_user_discord_badges_cache(p_user_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_payload JSONB;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN;
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', b.id,
        'slug', b.slug,
        'name', b.name,
        'description', b.description,
        'color', b.color,
        'icon_key', b.icon_key,
        'icon_url', b.icon_url,
        'is_system', b.is_system,
        'is_founder_exclusive', b.is_founder_exclusive
      )
      ORDER BY b.sort_order ASC, ub.created_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_payload
  FROM public.user_badges ub
  JOIN public.badges b ON b.id = ub.badge_id
  WHERE ub.user_id = p_user_id;

  BEGIN
    PERFORM set_config('codit.profile_rpc', '1', true);

    UPDATE public.profiles
    SET discord_badges = COALESCE(v_payload, '[]'::jsonb)
    WHERE id = p_user_id;

    UPDATE public.public_profiles
    SET discord_badges = COALESCE(v_payload, '[]'::jsonb)
    WHERE id = p_user_id;

    PERFORM set_config('codit.profile_rpc', '', true);
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('codit.profile_rpc', '', true);
    RAISE;
  END;
END;
$$;

-- Trigger em public.user_badges: garante exclusividade do emblema Founder e sincroniza cache
CREATE OR REPLACE FUNCTION public.enforce_user_badge_rules()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_badge_exclusive BOOLEAN;
  v_target_role VARCHAR(20);
  v_target_email TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    SELECT b.is_founder_exclusive INTO v_badge_exclusive
    FROM public.badges b
    WHERE b.id = OLD.badge_id;

    IF COALESCE(v_badge_exclusive, FALSE) THEN
      SELECT p.role INTO v_target_role
      FROM public.profiles p
      WHERE p.id = OLD.user_id;

      IF v_target_role = 'founder' THEN
        RAISE EXCEPTION 'O emblema exclusivo de Fundador não pode ser removido do fundador.'
          USING ERRCODE = '42501';
      END IF;
    END IF;
    RETURN OLD;
  END IF;

  SELECT b.is_founder_exclusive INTO v_badge_exclusive
  FROM public.badges b
  WHERE b.id = NEW.badge_id;

  IF COALESCE(v_badge_exclusive, FALSE) THEN
    SELECT p.role, lower(p.email)
    INTO v_target_role, v_target_email
    FROM public.profiles p
    WHERE p.id = NEW.user_id;

    IF v_target_role IS DISTINCT FROM 'founder'
       OR v_target_email IS DISTINCT FROM 'gustavo.mnf12@gmail.com' THEN
      RAISE EXCEPTION 'O emblema de Fundador só pode ser atribuído ao fundador oficial.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_user_badges_enforce_rules ON public.user_badges;
CREATE TRIGGER trg_user_badges_enforce_rules
  BEFORE INSERT OR UPDATE OR DELETE ON public.user_badges
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_user_badge_rules();

CREATE OR REPLACE FUNCTION public.on_user_badges_changed()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.refresh_user_discord_badges_cache(OLD.user_id);
    RETURN OLD;
  END IF;
  PERFORM public.refresh_user_discord_badges_cache(NEW.user_id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_user_badges_sync_cache ON public.user_badges;
CREATE TRIGGER trg_user_badges_sync_cache
  AFTER INSERT OR UPDATE OR DELETE ON public.user_badges
  FOR EACH ROW
  EXECUTE FUNCTION public.on_user_badges_changed();

CREATE OR REPLACE FUNCTION public.on_badges_updated_sync_cache()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID;
BEGIN
  FOR v_uid IN
    SELECT DISTINCT ub.user_id
    FROM public.user_badges ub
    WHERE ub.badge_id = COALESCE(NEW.id, OLD.id)
  LOOP
    PERFORM public.refresh_user_discord_badges_cache(v_uid);
  END LOOP;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_badges_sync_cache ON public.badges;
CREATE TRIGGER trg_badges_sync_cache
  AFTER UPDATE ON public.badges
  FOR EACH ROW
  EXECUTE FUNCTION public.on_badges_updated_sync_cache();

-- RLS em public.badges e public.user_badges
ALTER TABLE public.badges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_badges ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.badges FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.badges TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.badges TO authenticated;

DROP POLICY IF EXISTS badges_select_public ON public.badges;
CREATE POLICY badges_select_public
  ON public.badges
  FOR SELECT
  TO anon, authenticated
  USING (TRUE);

DROP POLICY IF EXISTS badges_insert_staff ON public.badges;
CREATE POLICY badges_insert_staff
  ON public.badges
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_staff()
    AND is_system = FALSE
    AND is_founder_exclusive = FALSE
    AND slug <> 'founder'
  );

DROP POLICY IF EXISTS badges_update_staff ON public.badges;
CREATE POLICY badges_update_staff
  ON public.badges
  FOR UPDATE
  TO authenticated
  USING (
    public.is_staff()
    AND (is_founder_exclusive = FALSE OR public.is_founder())
  )
  WITH CHECK (
    public.is_staff()
    AND (is_founder_exclusive = FALSE OR public.is_founder())
  );

DROP POLICY IF EXISTS badges_delete_staff ON public.badges;
CREATE POLICY badges_delete_staff
  ON public.badges
  FOR DELETE
  TO authenticated
  USING (
    public.is_staff()
    AND is_system = FALSE
    AND is_founder_exclusive = FALSE
    AND slug <> 'founder'
  );

REVOKE ALL ON TABLE public.user_badges FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.user_badges TO anon, authenticated;
GRANT INSERT, DELETE ON TABLE public.user_badges TO authenticated;

DROP POLICY IF EXISTS user_badges_select_public ON public.user_badges;
CREATE POLICY user_badges_select_public
  ON public.user_badges
  FOR SELECT
  TO anon, authenticated
  USING (TRUE);

DROP POLICY IF EXISTS user_badges_insert_staff ON public.user_badges;
CREATE POLICY user_badges_insert_staff
  ON public.user_badges
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS user_badges_delete_staff ON public.user_badges;
CREATE POLICY user_badges_delete_staff
  ON public.user_badges
  FOR DELETE
  TO authenticated
  USING (public.is_staff());

-- 5. Bucket `badge-media` e ampliação de `profile-media` para slot `nameplate`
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
      'badge-media',
      'badge-media',
      TRUE,
      524288,
      ARRAY['image/png', 'image/jpeg', 'image/webp']
    )
    ON CONFLICT (id) DO UPDATE SET
      public = TRUE,
      file_size_limit = 524288,
      allowed_mime_types = ARRAY['image/png', 'image/jpeg', 'image/webp'];
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'storage'
      AND table_name = 'objects'
  ) THEN
    -- Políticas do bucket `badge-media`
    EXECUTE 'DROP POLICY IF EXISTS badge_media_select_public ON storage.objects';
    EXECUTE $pol$
      CREATE POLICY badge_media_select_public
        ON storage.objects
        FOR SELECT
        TO public
        USING (bucket_id = 'badge-media')
    $pol$;

    EXECUTE 'DROP POLICY IF EXISTS badge_media_insert_staff ON storage.objects';
    EXECUTE $pol$
      CREATE POLICY badge_media_insert_staff
        ON storage.objects
        FOR INSERT
        TO authenticated
        WITH CHECK (
          bucket_id = 'badge-media'
          AND public.is_staff()
          AND name !~ '\.\.'
          AND lower(name) ~ '^badges/[a-z0-9_-]+\.(png|jpe?g|webp)$'
        )
    $pol$;

    EXECUTE 'DROP POLICY IF EXISTS badge_media_update_staff ON storage.objects';
    EXECUTE $pol$
      CREATE POLICY badge_media_update_staff
        ON storage.objects
        FOR UPDATE
        TO authenticated
        USING (bucket_id = 'badge-media' AND public.is_staff())
        WITH CHECK (
          bucket_id = 'badge-media'
          AND public.is_staff()
          AND name !~ '\.\.'
          AND lower(name) ~ '^badges/[a-z0-9_-]+\.(png|jpe?g|webp)$'
        )
    $pol$;

    EXECUTE 'DROP POLICY IF EXISTS badge_media_delete_staff ON storage.objects';
    EXECUTE $pol$
      CREATE POLICY badge_media_delete_staff
        ON storage.objects
        FOR DELETE
        TO authenticated
        USING (bucket_id = 'badge-media' AND public.is_staff())
    $pol$;

    -- Ampliação de `profile-media` para aceitar slot `nameplate` (máx. 2 MB)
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
          AND lower(name) ~ ('^' || lower(auth.uid()::text) || '/(avatar|banner|background|nameplate)-[a-z0-9-]+\.(png|jpe?g|webp)$')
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
                  lower(name) ~ ('^' || lower(auth.uid()::text) || '/(avatar|nameplate)-')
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
          AND lower(name) ~ ('^' || lower(auth.uid()::text) || '/(avatar|banner|background|nameplate)-[a-z0-9-]+\.(png|jpe?g|webp)$')
        )
    $pol$;
  END IF;
END;
$$;

-- 6. RPCs administrativas: set_user_admin_role (somente founder) e admin_list_users (staff)
CREATE OR REPLACE FUNCTION public.set_user_admin_role(
  p_target_user_id UUID,
  p_is_admin BOOLEAN
)
RETURNS TABLE (
  id UUID,
  username VARCHAR(30),
  full_name VARCHAR(120),
  role VARCHAR(20)
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_target_role VARCHAR(20);
  v_target_email TEXT;
  v_next_role VARCHAR(20);
BEGIN
  IF NOT public.is_founder() THEN
    RAISE EXCEPTION 'Apenas o fundador pode conceder ou revogar o papel de administrador.'
      USING ERRCODE = '42501';
  END IF;

  IF p_target_user_id IS NULL THEN
    RAISE EXCEPTION 'Usuário alvo obrigatório.'
      USING ERRCODE = '22023';
  END IF;

  SELECT p.role, lower(p.email)
  INTO v_target_role, v_target_email
  FROM public.profiles p
  WHERE p.id = p_target_user_id;

  IF v_target_role IS NULL THEN
    RAISE EXCEPTION 'Usuário alvo não encontrado.'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_target_role = 'founder' OR v_target_email = 'gustavo.mnf12@gmail.com' THEN
    RAISE EXCEPTION 'O papel founder é imutável e não pode ser alterado.'
      USING ERRCODE = '42501';
  END IF;

  v_next_role := CASE WHEN COALESCE(p_is_admin, FALSE) THEN 'admin' ELSE 'student' END;

  BEGIN
    PERFORM set_config('codit.founder_role_rpc', '1', true);

    UPDATE public.profiles
    SET role = v_next_role, updated_at = NOW()
    WHERE profiles.id = p_target_user_id;

    PERFORM set_config('codit.founder_role_rpc', '', true);
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('codit.founder_role_rpc', '', true);
    RAISE;
  END;

  RETURN QUERY
  SELECT p.id, p.username, p.full_name, p.role
  FROM public.profiles p
  WHERE p.id = p_target_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.set_user_admin_role(UUID, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_user_admin_role(UUID, BOOLEAN) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_list_users(
  p_query TEXT DEFAULT '',
  p_limit INT DEFAULT 30
)
RETURNS TABLE (
  id UUID,
  username VARCHAR(30),
  full_name VARCHAR(120),
  email VARCHAR(255),
  avatar_url TEXT,
  avatar_path TEXT,
  role VARCHAR(20),
  discord_badges JSONB,
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_is_founder BOOLEAN;
  v_clean TEXT := lower(btrim(COALESCE(p_query, '')));
  v_safe_limit INT := LEAST(GREATEST(COALESCE(p_limit, 30), 1), 100);
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Acesso restrito a administradores.'
      USING ERRCODE = '42501';
  END IF;

  v_is_founder := public.is_founder();
  v_clean := regexp_replace(v_clean, '^@+', '');

  RETURN QUERY
  SELECT
    p.id,
    p.username,
    p.full_name,
    CASE WHEN v_is_founder THEN p.email ELSE NULL::VARCHAR(255) END AS email,
    p.avatar_url,
    p.avatar_path,
    p.role,
    COALESCE(p.discord_badges, '[]'::jsonb) AS discord_badges,
    p.created_at
  FROM public.profiles p
  WHERE v_clean = ''
     OR lower(COALESCE(p.username, '')) LIKE '%' || v_clean || '%'
     OR lower(COALESCE(p.full_name, '')) LIKE '%' || v_clean || '%'
     OR (v_is_founder AND lower(COALESCE(p.email, '')) LIKE '%' || v_clean || '%')
  ORDER BY
    CASE p.role
      WHEN 'founder' THEN 0
      WHEN 'admin' THEN 1
      ELSE 2
    END ASC,
    p.created_at DESC
  LIMIT v_safe_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_users(TEXT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_users(TEXT, INT) TO authenticated;

-- 7. Atualiza sync_public_profile() preservando todas as colunas + role, discord_badges, nameplate_* e octopy_status_*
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
    role,
    avatar_url,
    avatar_path,
    banner_path,
    background_path,
    background_preset,
    background_opacity,
    profile_font,
    nameplate_type,
    nameplate_preset,
    nameplate_image_url,
    nameplate_path,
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
    octopy_status_text,
    octopy_status_emoji,
    octopy_status_gif_url,
    skills,
    xp_total,
    current_streak,
    badges,
    discord_badges,
    last_seen_at,
    send_read_receipts,
    created_at,
    updated_at
  )
  VALUES (
    NEW.id,
    NEW.username,
    NEW.full_name,
    COALESCE(NEW.role, 'student'),
    NEW.avatar_url,
    NEW.avatar_path,
    NEW.banner_path,
    NEW.background_path,
    COALESCE(NEW.background_preset, 'none'),
    COALESCE(NEW.background_opacity, 0.25),
    COALESCE(NEW.profile_font, 'default'),
    COALESCE(NEW.nameplate_type, 'none'),
    COALESCE(NEW.nameplate_preset, 'none'),
    NEW.nameplate_image_url,
    NEW.nameplate_path,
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
    NEW.octopy_status_text,
    NEW.octopy_status_emoji,
    NEW.octopy_status_gif_url,
    COALESCE(NEW.skills, '{}'),
    COALESCE(NEW.xp_total, 0),
    COALESCE(NEW.current_streak, 0),
    COALESCE(NEW.badges, '{}'),
    COALESCE(NEW.discord_badges, '[]'::jsonb),
    NEW.last_seen_at,
    COALESCE(NEW.send_read_receipts, TRUE),
    NEW.created_at,
    NEW.updated_at
  )
  ON CONFLICT (id) DO UPDATE SET
    username = EXCLUDED.username,
    full_name = EXCLUDED.full_name,
    role = EXCLUDED.role,
    avatar_url = EXCLUDED.avatar_url,
    avatar_path = EXCLUDED.avatar_path,
    banner_path = EXCLUDED.banner_path,
    background_path = EXCLUDED.background_path,
    background_preset = EXCLUDED.background_preset,
    background_opacity = EXCLUDED.background_opacity,
    profile_font = EXCLUDED.profile_font,
    nameplate_type = EXCLUDED.nameplate_type,
    nameplate_preset = EXCLUDED.nameplate_preset,
    nameplate_image_url = EXCLUDED.nameplate_image_url,
    nameplate_path = EXCLUDED.nameplate_path,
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
    octopy_status_text = EXCLUDED.octopy_status_text,
    octopy_status_emoji = EXCLUDED.octopy_status_emoji,
    octopy_status_gif_url = EXCLUDED.octopy_status_gif_url,
    skills = EXCLUDED.skills,
    xp_total = EXCLUDED.xp_total,
    current_streak = EXCLUDED.current_streak,
    badges = EXCLUDED.badges,
    discord_badges = EXCLUDED.discord_badges,
    last_seen_at = EXCLUDED.last_seen_at,
    send_read_receipts = EXCLUDED.send_read_receipts,
    updated_at = EXCLUDED.updated_at;

  RETURN NEW;
END;
$$;

-- 8. Atualiza handle_new_user() para atribuir founder + emblema exclusivo automaticamente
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
  v_initial_role VARCHAR(20);
  v_founder_badge_id UUID;
BEGIN
  v_email := lower(COALESCE(NEW.email, ''));
  v_initial_role := CASE
    WHEN v_email = 'gustavo.mnf12@gmail.com' THEN 'founder'
    ELSE 'student'
  END;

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
      COALESCE(NULLIF(btrim(NEW.raw_user_meta_data->>'app_version'), ''), '0.1.29'),
      32
    );
  ELSE
    v_terms_accepted_at := NULL;
    v_privacy_version := NULL;
    v_app_version := '0.1.29';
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
    v_initial_role,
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

  IF v_initial_role = 'founder' THEN
    SELECT b.id INTO v_founder_badge_id
    FROM public.badges b
    WHERE b.slug = 'founder'
    LIMIT 1;

    IF v_founder_badge_id IS NOT NULL THEN
      INSERT INTO public.user_badges (user_id, badge_id, assigned_by)
      VALUES (NEW.id, v_founder_badge_id, NEW.id)
      ON CONFLICT (user_id, badge_id) DO NOTHING;
    END IF;
  END IF;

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

-- 9. Extensão retrocompatível de update_profile_customization() com Nameplate
DROP FUNCTION IF EXISTS public.update_profile_customization(
  TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN
);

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
  p_update_avatar_url BOOLEAN DEFAULT FALSE,
  p_nameplate_type TEXT DEFAULT NULL,
  p_nameplate_preset TEXT DEFAULT NULL,
  p_nameplate_path TEXT DEFAULT NULL,
  p_nameplate_image_url TEXT DEFAULT NULL,
  p_update_nameplate BOOLEAN DEFAULT FALSE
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
  v_nameplate_type VARCHAR(20);
  v_nameplate_preset VARCHAR(40);
  v_nameplate_path TEXT;
  v_nameplate_image_url TEXT;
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

  IF p_update_nameplate THEN
    v_nameplate_type := lower(btrim(COALESCE(NULLIF(p_nameplate_type, ''), 'none')));
    IF v_nameplate_type NOT IN ('none', 'preset', 'image') THEN
      RAISE EXCEPTION 'Tipo de cartão (nameplate) inválido.'
        USING ERRCODE = '22023';
    END IF;

    v_nameplate_preset := lower(btrim(COALESCE(NULLIF(p_nameplate_preset, ''), 'none')));
    IF v_nameplate_preset NOT IN (
      'none',
      'nebula_glow',
      'cyber_grid',
      'aurora_wave',
      'sunset_synth',
      'emerald_circuit',
      'royal_gold'
    ) THEN
      RAISE EXCEPTION 'Preset de cartão (nameplate) inválido.'
        USING ERRCODE = '22023';
    END IF;

    v_nameplate_path := NULLIF(btrim(COALESCE(p_nameplate_path, '')), '');
    IF v_nameplate_path IS NOT NULL THEN
      IF v_nameplate_path ~ '\.\.'
         OR lower(v_nameplate_path) !~ ('^' || v_actor_prefix || '/nameplate-[a-z0-9-]+\.(png|jpe?g|webp)$') THEN
        RAISE EXCEPTION 'Caminho de imagem do cartão inválido ou fora da pasta do usuário.'
          USING ERRCODE = '22023';
      END IF;
    END IF;

    v_nameplate_image_url := NULLIF(btrim(COALESCE(p_nameplate_image_url, '')), '');
    IF v_nameplate_image_url IS NOT NULL THEN
      IF char_length(v_nameplate_image_url) > 500
         OR (
           v_nameplate_image_url !~ '^/icons/[a-z0-9-]+\.(png|svg|webp)$'
           AND v_nameplate_image_url !~ '^https://([a-z0-9-]+\.supabase\.co/storage/v1/object/public/profile-media/|([a-z0-9-]+\.)*googleusercontent\.com/|avatars\.githubusercontent\.com/)'
         ) THEN
        RAISE EXCEPTION 'URL de fundo do cartão deve usar imagem hospedada no Codit ou host HTTPS confiável.'
          USING ERRCODE = '22023';
      END IF;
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
      nameplate_type = CASE
        WHEN p_update_nameplate THEN v_nameplate_type
        ELSE nameplate_type
      END,
      nameplate_preset = CASE
        WHEN p_update_nameplate THEN v_nameplate_preset
        ELSE nameplate_preset
      END,
      nameplate_path = CASE
        WHEN p_update_nameplate THEN v_nameplate_path
        ELSE nameplate_path
      END,
      nameplate_image_url = CASE
        WHEN p_update_nameplate THEN v_nameplate_image_url
        ELSE nameplate_image_url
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
  TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT, TEXT, TEXT, TEXT, BOOLEAN
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_profile_customization(
  TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT, TEXT, TEXT, TEXT, BOOLEAN
) TO authenticated;

-- 10. Backfill: promove gustavo.mnf12@gmail.com para founder, vincula emblema e sincroniza public_profiles
DO $$
DECLARE
  v_founder_id UUID;
  v_founder_badge_id UUID;
BEGIN
  SELECT id INTO v_founder_id
  FROM public.profiles
  WHERE lower(email) = 'gustavo.mnf12@gmail.com'
  LIMIT 1;

  IF v_founder_id IS NOT NULL THEN
    PERFORM set_config('codit.founder_role_rpc', '1', true);
    UPDATE public.profiles
    SET role = 'founder'
    WHERE id = v_founder_id AND role <> 'founder';
    PERFORM set_config('codit.founder_role_rpc', '', true);

    SELECT id INTO v_founder_badge_id
    FROM public.badges
    WHERE slug = 'founder'
    LIMIT 1;

    IF v_founder_badge_id IS NOT NULL THEN
      INSERT INTO public.user_badges (user_id, badge_id, assigned_by)
      VALUES (v_founder_id, v_founder_badge_id, v_founder_id)
      ON CONFLICT (user_id, badge_id) DO NOTHING;

      PERFORM public.refresh_user_discord_badges_cache(v_founder_id);
    END IF;
  END IF;

  UPDATE public.public_profiles pp
  SET
    role = COALESCE(p.role, 'student'),
    discord_badges = COALESCE(p.discord_badges, '[]'::jsonb),
    nameplate_type = COALESCE(p.nameplate_type, 'none'),
    nameplate_preset = COALESCE(p.nameplate_preset, 'none'),
    nameplate_image_url = p.nameplate_image_url,
    nameplate_path = p.nameplate_path
  FROM public.profiles p
  WHERE pp.id = p.id;
END;
$$;

NOTIFY pgrst, 'reload schema';
