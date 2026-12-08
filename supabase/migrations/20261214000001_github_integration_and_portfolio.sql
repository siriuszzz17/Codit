-- =============================================================================
-- Integração GitHub + perfil profissional (portfólio)
-- =============================================================================
-- 1. `profile_portfolios`: dados públicos do perfil profissional que não cabem
--    em `profiles` (redes extras, "aberto a oportunidades", repositórios em
--    destaque). `featured_repos` é um retrato tirado do GitHub pela Edge
--    Function `github-bridge`; o cliente não pode escrevê-lo (estrelas e
--    descrições forjadas).
-- 2. `github_connections`: token OAuth do GitHub cifrado (AES-GCM) pela Edge
--    Function. Nenhum papel de cliente lê ou grava a tabela.
-- 3. `github_oauth_states`: `state` de uso único do fluxo OAuth (10 minutos).
-- 4. `sandbox_project_github_links`: projeto do Estúdio importado de um
--    repositório. O dono lê; só a Edge Function grava.
-- =============================================================================

-- 1. Portfólio público -------------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_valid_portfolio_social_links(p_links JSONB)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT jsonb_typeof(p_links) = 'object'
    AND NOT EXISTS (
      SELECT 1
      FROM jsonb_each(p_links) AS item(key, value)
      WHERE item.key NOT IN ('x', 'youtube', 'instagram', 'devto', 'medium', 'behance')
         OR jsonb_typeof(item.value) <> 'string'
         OR length(item.value #>> '{}') > 200
         OR (item.value #>> '{}') !~ '^https://[^\s/@]+(/[^\s]*)?$'
    );
$$;

CREATE OR REPLACE FUNCTION public.is_valid_featured_repos(p_repos JSONB)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT jsonb_typeof(p_repos) = 'array'
    AND jsonb_array_length(p_repos) <= 6
    AND NOT EXISTS (
      SELECT 1
      FROM jsonb_array_elements(p_repos) AS item(value)
      WHERE jsonb_typeof(item.value) <> 'object'
         OR (item.value ->> 'full_name') IS NULL
         OR (item.value ->> 'full_name') !~ '^[A-Za-z0-9_.-]{1,39}/[A-Za-z0-9_.-]{1,100}$'
         OR (item.value ->> 'html_url') !~ '^https://github\.com/'
    );
$$;

CREATE TABLE IF NOT EXISTS public.profile_portfolios (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  open_to_work BOOLEAN NOT NULL DEFAULT FALSE,
  social_links JSONB NOT NULL DEFAULT '{}'::jsonb,
  featured_repos JSONB NOT NULL DEFAULT '[]'::jsonb,
  featured_repos_synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_profile_portfolios_social_links
    CHECK (public.is_valid_portfolio_social_links(social_links)),
  CONSTRAINT chk_profile_portfolios_featured_repos
    CHECK (public.is_valid_featured_repos(featured_repos))
);

CREATE OR REPLACE FUNCTION public.guard_profile_portfolio_write()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := NOW();
  IF COALESCE(auth.role(), '') = 'service_role' THEN
    RETURN NEW;
  END IF;
  -- Repositórios em destaque só mudam pela Edge Function `github-bridge`.
  IF TG_OP = 'INSERT' THEN
    NEW.featured_repos := '[]'::jsonb;
    NEW.featured_repos_synced_at := NULL;
  ELSE
    NEW.featured_repos := OLD.featured_repos;
    NEW.featured_repos_synced_at := OLD.featured_repos_synced_at;
  END IF;
  NEW.created_at := CASE WHEN TG_OP = 'INSERT' THEN NOW() ELSE OLD.created_at END;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_profile_portfolio_write ON public.profile_portfolios;
CREATE TRIGGER trg_guard_profile_portfolio_write
  BEFORE INSERT OR UPDATE ON public.profile_portfolios
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_portfolio_write();

ALTER TABLE public.profile_portfolios ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.profile_portfolios FROM anon, authenticated;
GRANT SELECT ON public.profile_portfolios TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profile_portfolios TO authenticated;

DROP POLICY IF EXISTS profile_portfolios_select_anon ON public.profile_portfolios;
CREATE POLICY profile_portfolios_select_anon
  ON public.profile_portfolios
  FOR SELECT
  TO anon
  USING (TRUE);

DROP POLICY IF EXISTS profile_portfolios_select_authenticated ON public.profile_portfolios;
CREATE POLICY profile_portfolios_select_authenticated
  ON public.profile_portfolios
  FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    OR NOT public.are_users_blocked(auth.uid(), user_id)
  );

DROP POLICY IF EXISTS profile_portfolios_insert_own ON public.profile_portfolios;
CREATE POLICY profile_portfolios_insert_own
  ON public.profile_portfolios
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS profile_portfolios_update_own ON public.profile_portfolios;
CREATE POLICY profile_portfolios_update_own
  ON public.profile_portfolios
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS profile_portfolios_delete_own ON public.profile_portfolios;
CREATE POLICY profile_portfolios_delete_own
  ON public.profile_portfolios
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

-- 2. Conexão GitHub (token cifrado) -------------------------------------------

CREATE TABLE IF NOT EXISTS public.github_connections (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  github_user_id BIGINT NOT NULL,
  github_login VARCHAR(39) NOT NULL,
  scopes TEXT NOT NULL DEFAULT '',
  token_ciphertext TEXT NOT NULL,
  token_iv TEXT NOT NULL,
  connected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.github_connections ENABLE ROW LEVEL SECURITY;
-- Sem políticas: só o service role (Edge Function) lê ou grava.
REVOKE ALL ON public.github_connections FROM anon, authenticated;

-- 3. State OAuth de uso único --------------------------------------------------

CREATE TABLE IF NOT EXISTS public.github_oauth_states (
  state_hash TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  return_to TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_github_oauth_states_created
  ON public.github_oauth_states (created_at);

ALTER TABLE public.github_oauth_states ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.github_oauth_states FROM anon, authenticated;

-- 4. Projeto do Estúdio vinculado a um repositório ----------------------------

CREATE TABLE IF NOT EXISTS public.sandbox_project_github_links (
  project_id UUID PRIMARY KEY REFERENCES public.sandbox_projects(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  repo_full_name VARCHAR(140) NOT NULL,
  branch VARCHAR(255) NOT NULL,
  root_path VARCHAR(255) NOT NULL DEFAULT '',
  base_commit_sha CHAR(40) NOT NULL,
  tracked_paths TEXT[] NOT NULL DEFAULT '{}',
  imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_pushed_at TIMESTAMPTZ,
  CONSTRAINT chk_sandbox_project_github_links_repo
    CHECK (repo_full_name ~ '^[A-Za-z0-9_.-]{1,39}/[A-Za-z0-9_.-]{1,100}$'),
  CONSTRAINT chk_sandbox_project_github_links_sha
    CHECK (base_commit_sha ~ '^[0-9a-f]{40}$'),
  CONSTRAINT chk_sandbox_project_github_links_tracked
    CHECK (cardinality(tracked_paths) <= 20)
);

CREATE INDEX IF NOT EXISTS idx_sandbox_project_github_links_owner
  ON public.sandbox_project_github_links (owner_id);

ALTER TABLE public.sandbox_project_github_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sandbox_project_github_links FROM anon, authenticated;
GRANT SELECT ON public.sandbox_project_github_links TO authenticated;

DROP POLICY IF EXISTS sandbox_project_github_links_select_own ON public.sandbox_project_github_links;
CREATE POLICY sandbox_project_github_links_select_own
  ON public.sandbox_project_github_links
  FOR SELECT
  TO authenticated
  USING (owner_id = auth.uid());

-- Limpeza de states expirados, chamada pela Edge Function a cada novo início.
CREATE OR REPLACE FUNCTION public.purge_expired_github_oauth_states()
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  DELETE FROM public.github_oauth_states
  WHERE created_at < NOW() - INTERVAL '10 minutes';
$$;

REVOKE ALL ON FUNCTION public.purge_expired_github_oauth_states() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_expired_github_oauth_states() TO service_role;

-- 5. Exportação LGPD inclui portfólio, conexão GitHub (sem token) e vínculos ---

DO $$
BEGIN
  IF to_regprocedure('public.export_my_account_data_before_github()') IS NULL
     AND to_regprocedure('public.export_my_account_data()') IS NOT NULL THEN
    ALTER FUNCTION public.export_my_account_data() RENAME TO export_my_account_data_before_github;
    REVOKE ALL ON FUNCTION public.export_my_account_data_before_github() FROM PUBLIC, anon, authenticated;

    EXECUTE $fn$
      CREATE FUNCTION public.export_my_account_data()
      RETURNS JSONB
      LANGUAGE sql
      SECURITY DEFINER
      SET search_path = public, auth
      AS $body$
        SELECT public.export_my_account_data_before_github() || jsonb_build_object(
          'profile_portfolio', (
            SELECT jsonb_build_object(
              'open_to_work', pp.open_to_work,
              'social_links', pp.social_links,
              'featured_repos', pp.featured_repos,
              'featured_repos_synced_at', pp.featured_repos_synced_at,
              'updated_at', pp.updated_at
            )
            FROM public.profile_portfolios pp WHERE pp.user_id = auth.uid()
          ),
          'github_connection', (
            SELECT jsonb_build_object(
              'github_user_id', gc.github_user_id,
              'github_login', gc.github_login,
              'scopes', gc.scopes,
              'connected_at', gc.connected_at
            )
            FROM public.github_connections gc WHERE gc.user_id = auth.uid()
          ),
          'sandbox_project_github_links', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
              'project_id', l.project_id, 'repo_full_name', l.repo_full_name,
              'branch', l.branch, 'root_path', l.root_path,
              'base_commit_sha', l.base_commit_sha, 'imported_at', l.imported_at,
              'last_pushed_at', l.last_pushed_at
            ) ORDER BY l.imported_at)
            FROM public.sandbox_project_github_links l WHERE l.owner_id = auth.uid()
          ), '[]'::jsonb)
        );
      $body$
    $fn$;

    REVOKE ALL ON FUNCTION public.export_my_account_data() FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.export_my_account_data() TO authenticated;
  END IF;
END
$$;
