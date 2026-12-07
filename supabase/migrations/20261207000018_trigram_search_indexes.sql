-- Índices trigram para as buscas com ILIKE '%termo%' da comunidade (pessoas e
-- projetos) e da busca dentro da conversa (search_conversation_messages).
-- Sem eles, cada busca faz varredura sequencial das tabelas inteiras.

CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;

CREATE INDEX IF NOT EXISTS idx_public_profiles_username_trgm
  ON public.public_profiles USING gin (username extensions.gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_public_profiles_full_name_trgm
  ON public.public_profiles USING gin (full_name extensions.gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_sandbox_projects_title_trgm
  ON public.sandbox_projects USING gin (title extensions.gin_trgm_ops)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_sandbox_projects_description_trgm
  ON public.sandbox_projects USING gin (description extensions.gin_trgm_ops)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_chat_messages_content_trgm
  ON public.chat_messages USING gin (content extensions.gin_trgm_ops)
  WHERE deleted_at IS NULL;
