// Regras puras do link público "rodar este projeto" (rota /p?id=<uuid>).
// Sem Supabase nem DOM: a página, o Estúdio e o visualizador da Comunidade
// usam estas funções, e os testes as cobrem sem rede.
import type {
  PublicProjectRpcRow,
  SandboxLanguage,
  SandboxVisibility,
} from "@/lib/supabase/database.types";
import {
  getLanguageMeta,
  isRemoteRuntimeTarget,
  isSandboxLanguage,
} from "@/modules/sandbox/language-catalog";
import {
  resolveProjectFiles,
  type SandboxProjectFiles,
} from "@/modules/sandbox/sandbox-files";

/** Origem web pública do Codit (mesmo host da ponte OAuth em `native-oauth.ts`). */
export const CODIT_PUBLIC_WEB_ORIGIN = "https://codit-omega.vercel.app";

export const PUBLIC_PROJECT_ROUTE = "/p";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Visibilidades que o link público mostra (mesmas da RPC `get_public_project`). */
const LINKABLE_VISIBILITIES: readonly SandboxVisibility[] = [
  "public_portfolio",
  "unlisted",
];

export function isPubliclyLinkableVisibility(
  visibility: string | null | undefined,
): boolean {
  return (LINKABLE_VISIBILITIES as readonly string[]).includes(visibility ?? "");
}

function assertProjectId(projectId: string): string {
  const trimmed = projectId.trim();
  if (!UUID_RE.test(trimmed)) {
    throw new Error("Identificador de projeto inválido.");
  }
  return trimmed.toLowerCase();
}

export function buildPublicProjectPath(projectId: string): string {
  return `${PUBLIC_PROJECT_ROUTE}?id=${encodeURIComponent(assertProjectId(projectId))}`;
}

/**
 * Origem usada no link copiado. Dentro do app nativo a origem é local
 * (`https://localhost` no Capacitor, `tauri://localhost` no desktop) e não
 * abre para quem recebe o link: aí vale a origem web pública.
 */
export function resolveShareOrigin(currentOrigin: string | null | undefined): string {
  if (!currentOrigin) {
    return CODIT_PUBLIC_WEB_ORIGIN;
  }
  let parsed: URL;
  try {
    parsed = new URL(currentOrigin);
  } catch {
    return CODIT_PUBLIC_WEB_ORIGIN;
  }
  const isHttp = parsed.protocol === "http:" || parsed.protocol === "https:";
  const isNativeHost =
    parsed.hostname === "tauri.localhost" ||
    (parsed.hostname === "localhost" && parsed.port === "");
  if (!isHttp || isNativeHost) {
    return CODIT_PUBLIC_WEB_ORIGIN;
  }
  return parsed.origin;
}

export function buildPublicProjectUrl(
  projectId: string,
  currentOrigin: string | null | undefined,
): string {
  return `${resolveShareOrigin(currentOrigin)}${buildPublicProjectPath(projectId)}`;
}

export function parsePublicProjectId(search: string | null | undefined): string | null {
  if (!search) {
    return null;
  }
  const raw = new URLSearchParams(search).get("id")?.trim() ?? "";
  return UUID_RE.test(raw) ? raw.toLowerCase() : null;
}

export function buildPublicProjectSignupHref(projectId: string): string {
  return `/auth?mode=signup&next=${encodeURIComponent(buildPublicProjectPath(projectId))}`;
}

export function buildPublicProfileHref(author: {
  id: string;
  username: string | null;
}): string {
  return author.username
    ? `/comunidade/perfil?u=${encodeURIComponent(author.username)}`
    : `/comunidade/perfil?id=${encodeURIComponent(author.id)}`;
}

/**
 * Executor da página pública. Só motores locais e isolados: visitantes nunca
 * chamam o executor remoto (`code-runner`), então linguagens compiladas mostram
 * "Abra no Codit para rodar".
 */
export type PublicRunner = "iframe" | "pyodide" | "sql" | "open_in_codit";

export function selectPublicRunner(language: string): PublicRunner {
  if (!isSandboxLanguage(language)) {
    return "open_in_codit";
  }
  const meta = getLanguageMeta(language);
  if (isRemoteRuntimeTarget(meta.defaultRuntimeTarget)) {
    return "open_in_codit";
  }
  if (meta.defaultRuntimeTarget === "client_pyodide") {
    return "pyodide";
  }
  if (meta.defaultRuntimeTarget === "client_sql_wasm") {
    return "sql";
  }
  return meta.defaultRuntimeTarget === "client_iframe" ? "iframe" : "open_in_codit";
}

export interface PublicProjectAuthor {
  id: string;
  username: string | null;
  fullName: string;
  avatarUrl: string | null;
  avatarPath: string | null;
}

export interface PublicProjectView {
  id: string;
  title: string;
  description: string | null;
  language: SandboxLanguage;
  files: SandboxProjectFiles;
  entryFile: string | null;
  sourceCode: string;
  tags: string[];
  visibility: string;
  updatedAt: string;
  author: PublicProjectAuthor | null;
}

export function normalizePublicProjectRow(row: PublicProjectRpcRow): PublicProjectView {
  const language: SandboxLanguage = isSandboxLanguage(row.primary_language)
    ? row.primary_language
    : "html_css_js";
  const files = resolveProjectFiles(language, row.source_code ?? "", row.files);
  const entryFile =
    row.entry_file && Object.prototype.hasOwnProperty.call(files, row.entry_file)
      ? row.entry_file
      : null;
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    language,
    files,
    entryFile,
    sourceCode: row.source_code ?? "",
    tags: Array.isArray(row.tags) ? row.tags : [],
    visibility: row.visibility,
    updatedAt: row.updated_at,
    author: row.author_id
      ? {
          id: row.author_id,
          username: row.author_username,
          fullName: row.author_full_name || row.author_username || "Autor",
          avatarUrl: row.author_avatar_url,
          avatarPath: row.author_avatar_path,
        }
      : null,
  };
}
