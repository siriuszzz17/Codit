-- GIF animado em avatar, banner, fundo e nameplate, e nove fontes novas de perfil.
-- Gerado a partir das definições de 20261204000002/000006: só acrescenta os valores.

UPDATE storage.buckets
SET allowed_mime_types = ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/gif']
WHERE id = 'profile-media';

DROP POLICY IF EXISTS profile_media_insert_own ON storage.objects;
CREATE POLICY profile_media_insert_own
        ON storage.objects
        FOR INSERT
        TO authenticated
        WITH CHECK (
          bucket_id = 'profile-media'
          AND array_length(storage.foldername(name), 1) = 1
          AND (storage.foldername(name))[1] = auth.uid()::text
          AND name !~ '\.\.'
          AND lower(name) ~ ('^' || lower(auth.uid()::text) || '/(avatar|banner|background|nameplate)-[a-z0-9-]+\.(png|jpe?g|webp|gif)$')
          AND (
            metadata->>'mimetype' IS NULL
            OR lower(metadata->>'mimetype') IN ('image/png', 'image/jpeg', 'image/webp', 'image/gif')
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
        );

DROP POLICY IF EXISTS profile_media_update_own ON storage.objects;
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
          AND lower(name) ~ ('^' || lower(auth.uid()::text) || '/(avatar|banner|background|nameplate)-[a-z0-9-]+\.(png|jpe?g|webp|gif)$')
        );

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS chk_profiles_avatar_path;
ALTER TABLE public.profiles
  ADD CONSTRAINT chk_profiles_avatar_path
  CHECK (
  avatar_path IS NULL
  OR (
  avatar_path !~ '\.\.'
  AND lower(avatar_path) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/avatar-[a-z0-9-]+\.(png|jpe?g|webp|gif)$'
  )
  );

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS chk_profiles_banner_path;
ALTER TABLE public.profiles
  ADD CONSTRAINT chk_profiles_banner_path
  CHECK (
  banner_path IS NULL
  OR (
  banner_path !~ '\.\.'
  AND lower(banner_path) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/banner-[a-z0-9-]+\.(png|jpe?g|webp|gif)$'
  )
  );

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS chk_profiles_background_path;
ALTER TABLE public.profiles
  ADD CONSTRAINT chk_profiles_background_path
  CHECK (
  background_path IS NULL
  OR (
  background_path !~ '\.\.'
  AND lower(background_path) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/background-[a-z0-9-]+\.(png|jpe?g|webp|gif)$'
  )
  );

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS chk_profiles_nameplate_path;
ALTER TABLE public.profiles
  ADD CONSTRAINT chk_profiles_nameplate_path
  CHECK (
  nameplate_path IS NULL
  OR (
  nameplate_path !~ '\.\.'
  AND lower(nameplate_path) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/nameplate-[a-z0-9-]+\.(png|jpe?g|webp|gif)$'
  )
  );

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS chk_profiles_profile_font;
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
  'patrick_hand', 'nunito', 'montserrat', 'playfair_display', 'source_code_pro', 'comfortaa', 'orbitron', 'dancing_script', 'pacifico', 'press_start_2p'
  )
  );

ALTER TABLE public.public_profiles DROP CONSTRAINT IF EXISTS chk_public_profiles_profile_font;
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
  'patrick_hand', 'nunito', 'montserrat', 'playfair_display', 'source_code_pro', 'comfortaa', 'orbitron', 'dancing_script', 'pacifico', 'press_start_2p'
  )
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
       OR lower(v_avatar_path) !~ ('^' || v_actor_prefix || '/avatar-[a-z0-9-]+\.(png|jpe?g|webp|gif)$') THEN
      RAISE EXCEPTION 'Caminho de foto de perfil inválido ou fora da pasta do usuário.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  v_banner_path := NULLIF(btrim(COALESCE(p_banner_path, '')), '');
  IF v_banner_path IS NOT NULL THEN
    IF v_banner_path ~ '\.\.'
       OR lower(v_banner_path) !~ ('^' || v_actor_prefix || '/banner-[a-z0-9-]+\.(png|jpe?g|webp|gif)$') THEN
      RAISE EXCEPTION 'Caminho de banner inválido ou fora da pasta do usuário.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  v_background_path := NULLIF(btrim(COALESCE(p_background_path, '')), '');
  IF v_background_path IS NOT NULL THEN
    IF v_background_path ~ '\.\.'
       OR lower(v_background_path) !~ ('^' || v_actor_prefix || '/background-[a-z0-9-]+\.(png|jpe?g|webp|gif)$') THEN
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
    'patrick_hand', 'nunito', 'montserrat', 'playfair_display', 'source_code_pro', 'comfortaa', 'orbitron', 'dancing_script', 'pacifico', 'press_start_2p'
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
         OR lower(v_nameplate_path) !~ ('^' || v_actor_prefix || '/nameplate-[a-z0-9-]+\.(png|jpe?g|webp|gif)$') THEN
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
