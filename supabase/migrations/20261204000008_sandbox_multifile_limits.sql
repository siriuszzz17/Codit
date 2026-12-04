-- ==============================================================================
-- Codit (TCC-Codit) — Migração Multi-Arquivo Avançado e Validação no Servidor
-- Expande `sandbox_projects.files` e `sandbox_project_versions.files` para até
-- 20 arquivos, profundidade máx. 3 pastas, 200k chars/arquivo, 1M chars totais,
-- allowlist de extensões, bloqueio de path traversal e coluna `entry_file`.
-- Mantém 100% de compatibilidade com projetos antigos (1 ou 3 arquivos).
-- ==============================================================================

-- 1. Adiciona coluna `entry_file` (arquivo principal) em projetos e versões
ALTER TABLE public.sandbox_projects
  ADD COLUMN IF NOT EXISTS entry_file VARCHAR(180);

ALTER TABLE public.sandbox_project_versions
  ADD COLUMN IF NOT EXISTS entry_file VARCHAR(180);

-- 2. Atualiza constraints de tamanho do JSONB `files` (suporta até ~1M chars UTF-8)
ALTER TABLE public.sandbox_projects
  DROP CONSTRAINT IF EXISTS chk_sandbox_projects_files_object;

ALTER TABLE public.sandbox_projects
  ADD CONSTRAINT chk_sandbox_projects_files_object
  CHECK (
    files IS NULL
    OR (
      jsonb_typeof(files) = 'object'
      AND octet_length(files::text) <= 2000000
    )
  );

ALTER TABLE public.sandbox_project_versions
  DROP CONSTRAINT IF EXISTS chk_sandbox_project_versions_files_object;

ALTER TABLE public.sandbox_project_versions
  ADD CONSTRAINT chk_sandbox_project_versions_files_object
  CHECK (
    files IS NULL
    OR (
      jsonb_typeof(files) = 'object'
      AND octet_length(files::text) <= 2000000
    )
  );

-- 3. Função de validação server-side de arquivos (executada por trigger)
CREATE OR REPLACE FUNCTION public.validate_sandbox_project_files(p_files JSONB)
RETURNS BOOLEAN
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v_file_count INTEGER := 0;
  v_total_chars INTEGER := 0;
  v_key TEXT;
  v_val JSONB;
  v_content TEXT;
  v_segments TEXT[];
  v_seg TEXT;
  v_file_name TEXT;
  v_allowed_ext BOOLEAN;
BEGIN
  IF p_files IS NULL THEN
    RETURN TRUE;
  END IF;

  IF jsonb_typeof(p_files) <> 'object' THEN
    RAISE EXCEPTION 'Estrutura de arquivos inválida: esperado objeto JSON.'
      USING ERRCODE = '22023';
  END IF;

  FOR v_key, v_val IN SELECT key, value FROM jsonb_each(p_files)
  LOOP
    v_file_count := v_file_count + 1;
    IF v_file_count > 20 THEN
      RAISE EXCEPTION 'Limite de 20 arquivos por projeto atingido.'
        USING ERRCODE = '22023';
    END IF;

    -- Proteção contra path traversal, caminhos absolutos, contrabarra e caracteres de controle
    IF v_key IS NULL
       OR btrim(v_key) = ''
       OR left(v_key, 1) = '/'
       OR right(v_key, 1) = '/'
       OR position('\' IN v_key) > 0
       OR position('//' IN v_key) > 0
       OR position('..' IN v_key) > 0
       OR v_key ~ '[\x00-\x1F\x7F]'
       OR v_key ~ '^[A-Za-z]:'
    THEN
      RAISE EXCEPTION 'Caminho de arquivo inválido: "%".', v_key
        USING ERRCODE = '22023';
    END IF;

    v_segments := string_to_array(v_key, '/');

    -- Profundidade máxima: 3 níveis de pasta (máx. 4 segmentos incluindo o arquivo)
    IF array_length(v_segments, 1) > 4 THEN
      RAISE EXCEPTION 'Profundidade máxima de 3 níveis de pastas atingida em "%".', v_key
        USING ERRCODE = '22023';
    END IF;

    FOREACH v_seg IN ARRAY v_segments
    LOOP
      IF btrim(v_seg) = ''
         OR v_seg = '.'
         OR v_seg = '..'
         OR char_length(v_seg) > 60
         OR v_seg ~ '[<>:"|?*]'
      THEN
        RAISE EXCEPTION 'Nome de arquivo ou pasta inválido: "%".', v_seg
          USING ERRCODE = '22023';
      END IF;
    END LOOP;

    v_file_name := lower(v_segments[array_length(v_segments, 1)]);
    v_allowed_ext := v_file_name ~ '^.+\.(py|js|mjs|ts|jsx|tsx|html|css|json|sql|md|txt|java|cs|cpp|h|go|rs|php)$';
    IF NOT v_allowed_ext THEN
      RAISE EXCEPTION 'Extensão de arquivo não permitida: "%".', v_file_name
        USING ERRCODE = '22023';
    END IF;

    IF jsonb_typeof(v_val) <> 'string' THEN
      RAISE EXCEPTION 'Conteúdo do arquivo "%" deve ser texto.', v_key
        USING ERRCODE = '22023';
    END IF;

    v_content := v_val #>> '{}';
    IF char_length(v_content) > 200000 THEN
      RAISE EXCEPTION 'O arquivo "%" excede o limite de 200.000 caracteres.', v_key
        USING ERRCODE = '22023';
    END IF;

    v_total_chars := v_total_chars + char_length(v_content);
    IF v_total_chars > 1000000 THEN
      RAISE EXCEPTION 'O projeto excede o limite total de 1.000.000 caracteres.'
        USING ERRCODE = '22023';
    END IF;
  END LOOP;

  RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_enforce_sandbox_files_limits()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.files IS NOT NULL THEN
    PERFORM public.validate_sandbox_project_files(NEW.files);
  END IF;

  IF NEW.entry_file IS NOT NULL THEN
    IF btrim(NEW.entry_file) = ''
       OR left(NEW.entry_file, 1) = '/'
       OR position('\' IN NEW.entry_file) > 0
       OR position('..' IN NEW.entry_file) > 0
       OR NEW.entry_file ~ '[\x00-\x1F\x7F]'
    THEN
      RAISE EXCEPTION 'Arquivo principal inválido: "%".', NEW.entry_file
        USING ERRCODE = '22023';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sandbox_projects_validate_files ON public.sandbox_projects;
CREATE TRIGGER trg_sandbox_projects_validate_files
  BEFORE INSERT OR UPDATE OF files, entry_file ON public.sandbox_projects
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_enforce_sandbox_files_limits();

DROP TRIGGER IF EXISTS trg_sandbox_project_versions_validate_files ON public.sandbox_project_versions;
CREATE TRIGGER trg_sandbox_project_versions_validate_files
  BEFORE INSERT OR UPDATE OF files, entry_file ON public.sandbox_project_versions
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_enforce_sandbox_files_limits();
