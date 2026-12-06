import type { SandboxProjectFiles } from "@/modules/sandbox/sandbox-files";

export interface ProjectSearchOptions {
  caseSensitive?: boolean;
  useRegex?: boolean;
  /** Limite de ocorrências devolvidas (proteção de UI). */
  maxResults?: number;
}

export interface ProjectSearchMatch {
  path: string;
  /** Linha 1-based. */
  line: number;
  /** Coluna 1-based. */
  column: number;
  length: number;
  lineText: string;
}

export interface ProjectSearchResult {
  matches: ProjectSearchMatch[];
  /** true quando o limite `maxResults` foi atingido. */
  truncated: boolean;
  /** Mensagem amigável quando a expressão regular é inválida. */
  error: string | null;
}

export const PROJECT_SEARCH_DEFAULT_MAX_RESULTS = 300;
const MAX_QUERY_LENGTH = 200;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildMatcher(
  query: string,
  options: ProjectSearchOptions,
): { regex: RegExp | null; error: string | null } {
  if (!query || query.length > MAX_QUERY_LENGTH) {
    return { regex: null, error: null };
  }
  const flags = options.caseSensitive ? "g" : "gi";
  try {
    const source = options.useRegex ? query : escapeRegExp(query);
    return { regex: new RegExp(source, flags), error: null };
  } catch {
    return { regex: null, error: "Expressão regular inválida." };
  }
}

/** Busca texto em todos os arquivos do projeto, linha a linha. */
export function searchProjectFiles(
  files: SandboxProjectFiles,
  query: string,
  options: ProjectSearchOptions = {},
): ProjectSearchResult {
  const { regex, error } = buildMatcher(query, options);
  if (!regex) {
    return { matches: [], truncated: false, error };
  }
  const max = options.maxResults ?? PROJECT_SEARCH_DEFAULT_MAX_RESULTS;
  const matches: ProjectSearchMatch[] = [];

  for (const path of Object.keys(files).sort((a, b) => a.localeCompare(b))) {
    const lines = (files[path] ?? "").split(/\r?\n/);
    for (let index = 0; index < lines.length; index += 1) {
      const lineText = lines[index] ?? "";
      regex.lastIndex = 0;
      let match = regex.exec(lineText);
      while (match) {
        if (match[0].length === 0) {
          // Evita laço infinito com regex que casa vazio.
          regex.lastIndex += 1;
        } else {
          matches.push({
            path,
            line: index + 1,
            column: match.index + 1,
            length: match[0].length,
            lineText,
          });
          if (matches.length >= max) {
            return { matches, truncated: true, error: null };
          }
        }
        match = regex.exec(lineText);
      }
    }
  }
  return { matches, truncated: false, error: null };
}

export interface ProjectReplaceResult {
  files: SandboxProjectFiles;
  replacements: number;
  changedPaths: string[];
  error: string | null;
}

/**
 * Substitui todas as ocorrências. `onlyPaths` restringe a arquivos específicos.
 * Com `useRegex`, `$1`, `$&` etc. funcionam na substituição; sem regex, o texto é literal.
 */
export function replaceInProjectFiles(
  files: SandboxProjectFiles,
  query: string,
  replacement: string,
  options: ProjectSearchOptions = {},
  onlyPaths?: readonly string[],
): ProjectReplaceResult {
  const { regex, error } = buildMatcher(query, options);
  if (!regex) {
    return { files, replacements: 0, changedPaths: [], error };
  }
  const allowed = onlyPaths ? new Set(onlyPaths) : null;
  const next: SandboxProjectFiles = { ...files };
  const changedPaths: string[] = [];
  let replacements = 0;

  for (const path of Object.keys(files)) {
    if (allowed && !allowed.has(path)) continue;
    const original = files[path] ?? "";
    const count = (original.match(regex) ?? []).filter(
      (item) => item.length > 0,
    ).length;
    // Sem regex o texto é literal; com regex, `$1`/`$&` seguem a semântica nativa.
    const updated = options.useRegex
      ? original.replace(regex, replacement)
      : original.replace(regex, () => replacement);
    if (count > 0 && updated !== original) {
      next[path] = updated;
      changedPaths.push(path);
      replacements += count;
    }
  }
  return { files: next, replacements, changedPaths, error: null };
}
