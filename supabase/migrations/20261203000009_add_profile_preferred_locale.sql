-- ==============================================================================
-- Codit (TCC-Codit) — Épico 9: Internacionalização (preferred_locale)
-- ==============================================================================
-- Adiciona preferência de idioma persistida no perfil do usuário:
--   'system' (padrão, segue idioma do dispositivo) | 'pt-BR' | 'en'
-- Protegida pelas políticas RLS já existentes em public.profiles (id = auth.uid()).
-- ==============================================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS preferred_locale TEXT NOT NULL DEFAULT 'system';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_profiles_preferred_locale'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT chk_profiles_preferred_locale
      CHECK (preferred_locale IN ('system', 'pt-BR', 'en'));
  END IF;
END
$$;
