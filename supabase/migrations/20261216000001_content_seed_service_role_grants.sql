-- =============================================================================
-- Permissões do service role para publicar o conteúdo das trilhas
-- =============================================================================
-- `npm run content:seed` (scripts/seed-content.mjs) faz upsert por slug em
-- `tracks` e `lessons` com a chave de serviço, e `content:export` lê as duas.
-- Neste projeto as tabelas não recebem privilégios padrão: sem estes GRANTs o
-- seed falhava com 42501 ("permission denied for table tracks"). Sem DELETE:
-- o seed nunca apaga trilhas nem lições.
-- =============================================================================

GRANT SELECT, INSERT, UPDATE ON public.tracks TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.lessons TO service_role;
