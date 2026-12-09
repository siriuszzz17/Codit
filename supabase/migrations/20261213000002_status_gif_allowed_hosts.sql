-- =============================================================================
-- GIF do status: só Giphy e Tenor (auditoria v0.1.47, item B1)
-- =============================================================================
-- Antes qualquer URL HTTPS terminada em .gif era aceita, mas o CSP bloqueava
-- hosts fora da lista (o GIF sumia sem aviso) e liberar tudo deixaria o dono
-- da URL ver o IP de quem abre o perfil. Agora a lista é fechada e igual ao
-- `img-src` dos 5 pontos de CSP. URLs gravadas fora da lista são apagadas.
-- =============================================================================

SELECT set_config('codit.profile_rpc', '1', true);

UPDATE public.profiles
SET octopy_status_gif_url = NULL
WHERE octopy_status_gif_url IS NOT NULL
  AND octopy_status_gif_url !~* '^https://(([a-z0-9-]+\.)*giphy\.com|media\.tenor\.com|c\.tenor\.com)/[^[:space:]]+\.gif([?#].*)?$';

UPDATE public.public_profiles
SET octopy_status_gif_url = NULL
WHERE octopy_status_gif_url IS NOT NULL
  AND octopy_status_gif_url !~* '^https://(([a-z0-9-]+\.)*giphy\.com|media\.tenor\.com|c\.tenor\.com)/[^[:space:]]+\.gif([?#].*)?$';

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS chk_profiles_octopy_status_gif,
  ADD CONSTRAINT chk_profiles_octopy_status_gif
    CHECK (
      octopy_status_gif_url IS NULL
      OR octopy_status_gif_url ~* '^https://(([a-z0-9-]+\.)*giphy\.com|media\.tenor\.com|c\.tenor\.com)/[^[:space:]]+\.gif([?#].*)?$'
    );

ALTER TABLE public.public_profiles
  DROP CONSTRAINT IF EXISTS chk_public_profiles_octopy_status_gif,
  ADD CONSTRAINT chk_public_profiles_octopy_status_gif
    CHECK (
      octopy_status_gif_url IS NULL
      OR octopy_status_gif_url ~* '^https://(([a-z0-9-]+\.)*giphy\.com|media\.tenor\.com|c\.tenor\.com)/[^[:space:]]+\.gif([?#].*)?$'
    );
