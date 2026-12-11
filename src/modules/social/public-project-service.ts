import { requireSupabaseClient, type CoditSupabaseClient } from "@/lib/supabase/client";
import type { SandboxProjectRow } from "@/lib/supabase/database.types";
import { extractSupabaseErrorMeta } from "@/lib/supabase/errors";
import {
  normalizePublicProjectRow,
  type PublicProjectView,
} from "@/modules/social/public-project-link";

/**
 * Lê um projeto público pelo link `/p?id=`. Funciona sem login: a RPC
 * `get_public_project` (SECURITY DEFINER) só devolve projetos públicos ou não
 * listados e só as colunas da página. `null` = não existe ou não é público.
 */
export async function getPublicProject(
  projectId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<PublicProjectView | null> {
  const { data, error } = await client.rpc("get_public_project", { p_id: projectId });
  if (error) {
    const meta = extractSupabaseErrorMeta(error);
    throw new Error(meta.message || "Não foi possível carregar o projeto.");
  }
  const row = Array.isArray(data) ? data[0] : null;
  return row ? normalizePublicProjectRow(row) : null;
}

/** Linha mínima para `cloneProjectToMySandbox` a partir da visão pública. */
export function publicProjectToCloneSource(view: PublicProjectView): SandboxProjectRow {
  return {
    id: view.id,
    user_id: view.author?.id ?? "",
    title: view.title,
    description: view.description,
    primary_language: view.language,
    runtime_target: "client_iframe",
    source_code: view.sourceCode,
    files: view.files,
    entry_file: view.entryFile,
    visibility: "private",
    share_slug: null,
    is_pinned: false,
    tags: view.tags,
    repository_url: null,
    live_url: null,
    version: 1,
    created_at: view.updatedAt,
    updated_at: view.updatedAt,
    deleted_at: null,
  };
}
