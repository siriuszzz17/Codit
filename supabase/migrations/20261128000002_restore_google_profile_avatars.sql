-- Keep Google-hosted profile avatars allowed and restore values preserved in
-- public_profiles before the security audit cleared unsupported hosts.
UPDATE public.profiles
SET avatar_url = pp.avatar_url
FROM public.public_profiles pp
WHERE pp.id = profiles.id
  AND pp.avatar_url ~ '^https://([a-z0-9-]+\.supabase\.co|([a-z0-9-]+\.)*googleusercontent\.com|avatars\.githubusercontent\.com)/'
  AND profiles.avatar_url IS DISTINCT FROM pp.avatar_url;

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS chk_profiles_avatar_url_trusted;

ALTER TABLE public.profiles
  ADD CONSTRAINT chk_profiles_avatar_url_trusted
  CHECK (
    avatar_url IS NULL
    OR avatar_url ~ '^/icons/octopy-[a-z0-9-]+\.(png|svg|webp)$'
    OR avatar_url ~ '^https://([a-z0-9-]+\.supabase\.co|([a-z0-9-]+\.)*googleusercontent\.com|avatars\.githubusercontent\.com)/'
  );
