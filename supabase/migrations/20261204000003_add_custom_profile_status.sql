ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS octopy_status_text TEXT,
  ADD COLUMN IF NOT EXISTS octopy_status_emoji TEXT,
  ADD COLUMN IF NOT EXISTS octopy_status_gif_url TEXT;

ALTER TABLE public.public_profiles
  ADD COLUMN IF NOT EXISTS octopy_status_text TEXT,
  ADD COLUMN IF NOT EXISTS octopy_status_emoji TEXT,
  ADD COLUMN IF NOT EXISTS octopy_status_gif_url TEXT;

ALTER TABLE public.profiles
  ADD CONSTRAINT chk_profiles_octopy_status_text
    CHECK (octopy_status_text IS NULL OR char_length(octopy_status_text) <= 32),
  ADD CONSTRAINT chk_profiles_octopy_status_emoji
    CHECK (octopy_status_emoji IS NULL OR char_length(octopy_status_emoji) <= 8),
  ADD CONSTRAINT chk_profiles_octopy_status_gif
    CHECK (octopy_status_gif_url IS NULL OR octopy_status_gif_url ~* '^https://[^[:space:]]+\.gif([?#].*)?$');

ALTER TABLE public.public_profiles
  ADD CONSTRAINT chk_public_profiles_octopy_status_text
    CHECK (octopy_status_text IS NULL OR char_length(octopy_status_text) <= 32),
  ADD CONSTRAINT chk_public_profiles_octopy_status_emoji
    CHECK (octopy_status_emoji IS NULL OR char_length(octopy_status_emoji) <= 8),
  ADD CONSTRAINT chk_public_profiles_octopy_status_gif
    CHECK (octopy_status_gif_url IS NULL OR octopy_status_gif_url ~* '^https://[^[:space:]]+\.gif([?#].*)?$');

UPDATE public.public_profiles pp
SET octopy_status_text = p.octopy_status_text,
    octopy_status_emoji = p.octopy_status_emoji,
    octopy_status_gif_url = p.octopy_status_gif_url
FROM public.profiles p
WHERE p.id = pp.id;

CREATE OR REPLACE FUNCTION public.update_profile_status(
  p_status_text TEXT DEFAULT NULL,
  p_status_emoji TEXT DEFAULT NULL,
  p_status_gif_url TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_text TEXT := NULLIF(btrim(p_status_text), '');
  v_emoji TEXT := NULLIF(btrim(p_status_emoji), '');
  v_gif TEXT := NULLIF(btrim(p_status_gif_url), '');
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.' USING ERRCODE = '42501';
  END IF;
  IF char_length(v_text) > 32 OR char_length(v_emoji) > 8 THEN
    RAISE EXCEPTION 'Status deve ter até 32 caracteres e emoji até 8.' USING ERRCODE = '22023';
  END IF;
  IF v_gif IS NOT NULL AND v_gif !~* '^https://[^[:space:]]+\.gif([?#].*)?$' THEN
    RAISE EXCEPTION 'O GIF deve usar URL HTTPS terminada em .gif.' USING ERRCODE = '22023';
  END IF;

  UPDATE public.profiles
  SET octopy_status_text = v_text,
      octopy_status_emoji = v_emoji,
      octopy_status_gif_url = v_gif,
      updated_at = now()
  WHERE id = v_actor;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Perfil não encontrado.' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.public_profiles
  SET octopy_status_text = v_text,
      octopy_status_emoji = v_emoji,
      octopy_status_gif_url = v_gif,
      updated_at = now()
  WHERE id = v_actor;
  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.update_profile_status(TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_profile_status(TEXT, TEXT, TEXT) TO authenticated;
