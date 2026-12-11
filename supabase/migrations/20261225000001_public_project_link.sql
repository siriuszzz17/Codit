-- Link público "rodar este projeto" (rota /p?id=<uuid>).
--
-- Visitantes (anon) leem um projeto só por esta RPC, nunca por SELECT na
-- tabela: ela devolve apenas projetos com visibilidade 'public_portfolio'
-- (portfólio) ou 'unlisted' (o seletor do Estúdio promete "acesso apenas por
-- link"), não excluídos, e só as colunas que a página precisa. Do autor saem
-- só os dados que public_profiles já expõe (nome, @username, avatar); nada de
-- e-mail, papel, XP ou datas de perfil.
--
-- Usuários logados que bloquearam o autor (ou foram bloqueados) não recebem o
-- projeto, como na política sandbox_projects_select_public_portfolio.
CREATE OR REPLACE FUNCTION public.get_public_project(p_id UUID)
RETURNS TABLE (
  id UUID,
  title TEXT,
  description TEXT,
  primary_language TEXT,
  files JSONB,
  entry_file TEXT,
  source_code TEXT,
  tags TEXT[],
  visibility TEXT,
  updated_at TIMESTAMPTZ,
  author_id UUID,
  author_username TEXT,
  author_full_name TEXT,
  author_avatar_url TEXT,
  author_avatar_path TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    sp.id,
    sp.title::TEXT,
    sp.description,
    sp.primary_language::TEXT,
    sp.files,
    sp.entry_file::TEXT,
    sp.source_code,
    sp.tags,
    sp.visibility::TEXT,
    sp.updated_at,
    pp.id,
    pp.username::TEXT,
    pp.full_name::TEXT,
    pp.avatar_url::TEXT,
    pp.avatar_path::TEXT
  FROM public.sandbox_projects sp
  LEFT JOIN public.public_profiles pp ON pp.id = sp.user_id
  WHERE p_id IS NOT NULL
    AND sp.id = p_id
    AND sp.deleted_at IS NULL
    AND sp.visibility IN ('public_portfolio', 'unlisted')
    AND (
      auth.uid() IS NULL
      OR NOT public.are_users_blocked(auth.uid(), sp.user_id)
    )
  LIMIT 1;
$$;

COMMENT ON FUNCTION public.get_public_project(UUID) IS
  'Projeto público ou não listado para a rota /p (anon e authenticated). Só colunas necessárias, sem PII.';

REVOKE ALL ON FUNCTION public.get_public_project(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_project(UUID) TO anon, authenticated;
