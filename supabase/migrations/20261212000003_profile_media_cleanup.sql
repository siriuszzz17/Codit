-- ==============================================================================
-- Codit — Limpeza diária de mídia de perfil sem dono (bucket `profile-media`).
--
-- Um arquivo fica sem dono quando a pessoa envia uma imagem e fecha sem salvar,
-- quando a remoção do arquivo antigo falha (é "melhor esforço" no cliente) ou
-- quando a conta é apagada. O Storage não deixa apagar arquivos por SQL, então:
--   1. `list_orphan_profile_media()` lista os caminhos sem referência em
--      `profiles` (só `service_role` executa);
--   2. a Edge Function `storage-cleanup` apaga esses arquivos pela API do Storage;
--   3. o pg_cron chama a função todo dia às 07:15 UTC via `pg_net`, com URL e
--      segredo lidos do Vault (`codit_storage_cleanup_url`,
--      `codit_storage_cleanup_secret`). Sem os segredos, o job não faz nada.
-- Arquivos com menos de 24 h nunca são apagados (upload em andamento).
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.list_orphan_profile_media(
  p_min_age_hours INTEGER DEFAULT 24,
  p_limit INTEGER DEFAULT 500
)
RETURNS TABLE (name TEXT, size_bytes BIGINT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT o.name, COALESCE((o.metadata->>'size')::BIGINT, 0)
  FROM storage.objects o
  WHERE o.bucket_id = 'profile-media'
    AND o.created_at < NOW() - make_interval(hours => GREATEST(p_min_age_hours, 24))
    AND NOT EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE o.name IN (p.avatar_path, p.banner_path, p.background_path, p.nameplate_path)
    )
  ORDER BY o.created_at
  LIMIT LEAST(GREATEST(p_limit, 1), 1000);
$$;

REVOKE ALL ON FUNCTION public.list_orphan_profile_media(INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_orphan_profile_media(INTEGER, INTEGER) TO service_role;

CREATE OR REPLACE FUNCTION public.invoke_profile_media_cleanup()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_url TEXT;
  v_secret TEXT;
BEGIN
  IF to_regnamespace('net') IS NULL OR to_regnamespace('vault') IS NULL THEN
    RETURN;
  END IF;

  EXECUTE 'SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = $1 LIMIT 1'
    INTO v_url USING 'codit_storage_cleanup_url';
  EXECUTE 'SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = $1 LIMIT 1'
    INTO v_secret USING 'codit_storage_cleanup_secret';

  v_url := NULLIF(btrim(COALESCE(v_url, '')), '');
  v_secret := NULLIF(btrim(COALESCE(v_secret, '')), '');
  IF v_url IS NULL OR v_secret IS NULL THEN
    RETURN;
  END IF;

  EXECUTE 'SELECT net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := 30000)'
    USING v_url,
          jsonb_build_object('source', 'pg_cron'),
          jsonb_build_object('Content-Type', 'application/json', 'x-codit-cron-secret', v_secret);
END;
$$;

REVOKE ALL ON FUNCTION public.invoke_profile_media_cleanup() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'codit-profile-media-cleanup';
    PERFORM cron.schedule(
      'codit-profile-media-cleanup',
      '15 7 * * *',
      'SELECT public.invoke_profile_media_cleanup()'
    );
  END IF;
END
$$;
