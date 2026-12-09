-- =============================================================================
-- Permissões do service role nas tabelas da integração GitHub
-- =============================================================================
-- Neste projeto as tabelas novas não recebem privilégios padrão. Sem estes
-- GRANTs, a Edge Function `github-bridge` (service role) recebia 42501 ao
-- ler/gravar o state OAuth, o token cifrado e os vínculos de projeto.
-- =============================================================================

GRANT SELECT, INSERT, UPDATE, DELETE ON public.github_connections TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.github_oauth_states TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sandbox_project_github_links TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profile_portfolios TO service_role;
