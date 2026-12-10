/**
 * Cliente da Edge Function `github-bridge`. O token do GitHub nunca passa por
 * aqui: o navegador só envia o JWT do Supabase e recebe dados já filtrados.
 */
import { z } from "zod";
import {
  requireSupabaseClient,
  type CoditSupabaseClient,
} from "@/lib/supabase/client";
import { assertHasAuthenticatedSession } from "@/lib/supabase/session-guard";

const FUNCTION_NAME = "github-bridge";

export class GitHubServiceError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
    this.name = "GitHubServiceError";
  }
}

const ERROR_MESSAGES: Record<string, string> = {
  unauthorized: "Entre na sua conta para usar a integração com o GitHub.",
  github_not_configured:
    "A integração com o GitHub ainda não foi configurada neste ambiente.",
  github_not_connected: "Conecte sua conta do GitHub para continuar.",
  github_reauth_required:
    "O acesso ao GitHub expirou ou foi revogado. Conecte a conta de novo.",
  github_rate_limited:
    "O GitHub limitou as requisições por agora. Tente de novo em alguns minutos.",
  github_not_found: "Repositório, branch ou arquivo não encontrado no GitHub.",
  github_conflict: "O GitHub recusou a operação por conflito. Atualize e tente de novo.",
  github_rejected:
    "O GitHub recusou a operação. Confira se você tem permissão de escrita e se a branch já existe.",
  remote_changed:
    "A branch recebeu commits depois da importação. Envie para uma branch nova ou reimporte o repositório.",
  private_repo: "Repositórios privados não podem aparecer no perfil público.",
  project_not_found: "Projeto não encontrado.",
  link_not_found: "Este projeto não está vinculado a um repositório.",
  upstream_timeout: "O GitHub demorou para responder. Tente de novo.",
  invalid_branch: "Nome de branch inválido.",
  invalid_message: "Escreva uma mensagem de commit.",
  github_account_mismatch:
    "Esta autorização do GitHub foi iniciada por outra conta do Codit. Por segurança, ela foi descartada.",
  github_finish_invalid: "O link de conexão do GitHub já foi usado ou é inválido. Conecte de novo.",
  github_finish_expired: "A conexão com o GitHub expirou. Conecte de novo.",
};

const FALLBACK_MESSAGE =
  "Não foi possível falar com o GitHub agora. Tente de novo em instantes.";

async function readErrorCode(error: unknown): Promise<string> {
  if (typeof error === "object" && error !== null && "context" in error) {
    const ctx = (error as { context?: unknown }).context;
    if (ctx && typeof (ctx as Response).json === "function") {
      try {
        const body = (await (ctx as Response).clone().json()) as {
          error?: unknown;
        };
        if (typeof body?.error === "string") return body.error;
      } catch {
        // Corpo não-JSON: cai no código genérico.
      }
    }
  }
  return "unknown";
}

async function callBridge<T>(
  action: string,
  payload: Record<string, unknown>,
  schema: z.ZodType<T>,
  client: CoditSupabaseClient,
): Promise<T> {
  await assertHasAuthenticatedSession(
    client,
    () => new GitHubServiceError(ERROR_MESSAGES.unauthorized!, "unauthorized"),
  );
  const { data, error } = await client.functions.invoke(FUNCTION_NAME, {
    body: { action, ...payload },
  });
  if (error) {
    const code = await readErrorCode(error);
    throw new GitHubServiceError(ERROR_MESSAGES[code] ?? FALLBACK_MESSAGE, code);
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    throw new GitHubServiceError(FALLBACK_MESSAGE, "invalid_response");
  }
  return parsed.data;
}

// ---------------------------------------------------------------------------
// Esquemas de resposta
// ---------------------------------------------------------------------------

export const gitHubStatusSchema = z.union([
  z.object({ connected: z.literal(false) }),
  z.object({
    connected: z.literal(true),
    login: z.string(),
    scopes: z.string(),
    connectedAt: z.string(),
  }),
]);
export type GitHubStatus = z.infer<typeof gitHubStatusSchema>;

export const gitHubRepoSummarySchema = z.object({
  fullName: z.string(),
  name: z.string(),
  private: z.boolean(),
  fork: z.boolean(),
  description: z.string().nullable(),
  language: z.string().nullable(),
  stars: z.number(),
  defaultBranch: z.string(),
  htmlUrl: z.string(),
  pushedAt: z.string().nullable(),
  canPush: z.boolean(),
});
export type GitHubRepoSummary = z.infer<typeof gitHubRepoSummarySchema>;

const repoListSchema = z.object({
  repos: z.array(gitHubRepoSummarySchema),
  hasMore: z.boolean(),
});

const branchListSchema = z.object({ branches: z.array(z.string()) });

const treeSchema = z.object({
  commitSha: z.string(),
  truncated: z.boolean(),
  entries: z.array(z.object({ path: z.string(), size: z.number() })),
});
export type GitHubTree = z.infer<typeof treeSchema>;

const filesSchema = z.object({
  files: z.array(z.object({ path: z.string(), content: z.string() })),
  skipped: z.array(z.object({ path: z.string(), reason: z.string() })),
});
export type GitHubFilesResult = z.infer<typeof filesSchema>;

const pushSchema = z.union([
  z.object({ status: z.literal("no_changes"), branch: z.string() }),
  z.object({
    status: z.literal("pushed"),
    branch: z.string(),
    commitSha: z.string(),
    htmlUrl: z.string(),
  }),
]);
export type GitHubPushResult = z.infer<typeof pushSchema>;

export const featuredRepoSchema = z.object({
  full_name: z.string(),
  description: z.string().nullable().optional(),
  language: z.string().nullable().optional(),
  stars: z.number().optional().default(0),
  forks: z.number().optional().default(0),
  html_url: z.string(),
  homepage: z.string().nullable().optional(),
  topics: z.array(z.string()).optional().default([]),
  pushed_at: z.string().nullable().optional(),
});
export type FeaturedRepo = z.infer<typeof featuredRepoSchema>;

// ---------------------------------------------------------------------------
// Ações
// ---------------------------------------------------------------------------

export function getGitHubStatus(
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<GitHubStatus> {
  return callBridge("status", {}, gitHubStatusSchema, client);
}

export async function startGitHubConnect(
  returnTo: string | null,
  client: CoditSupabaseClient = requireSupabaseClient(),
  options: { includePrivate?: boolean } = {},
): Promise<string> {
  const result = await callBridge(
    "connect_start",
    {
      ...(returnTo ? { returnTo } : {}),
      ...(options.includePrivate ? { includePrivate: true } : {}),
    },
    z.object({ authorizeUrl: z.string().url() }),
    client,
  );
  return result.authorizeUrl;
}

export async function disconnectGitHub(
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<void> {
  await callBridge("disconnect", {}, z.object({ connected: z.literal(false) }), client);
}

export function listGitHubRepos(
  page: number,
  client: CoditSupabaseClient = requireSupabaseClient(),
) {
  return callBridge("list_repos", { page }, repoListSchema, client);
}

export async function listGitHubBranches(
  repo: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<string[]> {
  const result = await callBridge("list_branches", { repo }, branchListSchema, client);
  return result.branches;
}

export function getGitHubTree(
  repo: string,
  branch: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<GitHubTree> {
  return callBridge("get_tree", { repo, branch }, treeSchema, client);
}

export function getGitHubFiles(
  repo: string,
  commitSha: string,
  paths: string[],
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<GitHubFilesResult> {
  return callBridge("get_files", { repo, commitSha, paths }, filesSchema, client);
}

export async function linkProjectToGitHub(
  input: {
    projectId: string;
    repo: string;
    branch: string;
    commitSha: string;
    rootPath: string;
  },
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<void> {
  await callBridge("link_project", input, z.object({ linked: z.literal(true) }), client);
}

export function pushProjectToGitHub(
  input: { projectId: string; message: string; newBranch?: string | null },
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<GitHubPushResult> {
  return callBridge("push", input, pushSchema, client);
}

export async function setFeaturedGitHubRepos(
  repos: string[],
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<FeaturedRepo[]> {
  const result = await callBridge(
    "set_featured_repos",
    { repos },
    z.object({ featuredRepos: z.array(featuredRepoSchema) }),
    client,
  );
  return result.featuredRepos;
}

// ---------------------------------------------------------------------------
// Vínculo projeto ↔ repositório (leitura direta, RLS: só o dono)
// ---------------------------------------------------------------------------

export interface ProjectGitHubLink {
  projectId: string;
  repoFullName: string;
  branch: string;
  rootPath: string;
  baseCommitSha: string;
  lastPushedAt: string | null;
}

export async function getProjectGitHubLink(
  projectId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<ProjectGitHubLink | null> {
  const { data, error } = await client
    .from("sandbox_project_github_links")
    .select("project_id, repo_full_name, branch, root_path, base_commit_sha, last_pushed_at")
    .eq("project_id", projectId)
    .maybeSingle();
  if (error || !data) return null;
  return {
    projectId: data.project_id,
    repoFullName: data.repo_full_name,
    branch: data.branch,
    rootPath: data.root_path,
    baseCommitSha: data.base_commit_sha,
    lastPushedAt: data.last_pushed_at,
  };
}

/** Nome de branch sugerido quando o remoto andou: `codit/2026-12-08-1530`. */
export function suggestBranchName(now: Date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `codit/${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
}

/** Abre a autorização do GitHub no navegador certo para cada plataforma. */
export async function openGitHubAuthorizeUrl(authorizeUrl: string): Promise<void> {
  const { getAuthPlatform, openDesktopOAuthUrl, openCapacitorOAuthBrowser } =
    await import("@/lib/native-oauth");
  const platform = getAuthPlatform();
  if (platform === "tauri") {
    await openDesktopOAuthUrl(authorizeUrl);
    return;
  }
  if (platform === "capacitor") {
    await openCapacitorOAuthBrowser(authorizeUrl);
    return;
  }
  window.location.assign(authorizeUrl);
}

/**
 * Para onde o GitHub devolve o token de conclusão (`github_finish`):
 * web → página atual; Android → página de retorno que reabre o app;
 * desktop → servidor local de login do Tauri.
 */
export async function resolveGitHubReturnTo(): Promise<string | null> {
  const { getAuthPlatform, prepareDesktopOAuth, NATIVE_MOBILE_AUTH_BRIDGE_URL } =
    await import("@/lib/native-oauth");
  const platform = getAuthPlatform();
  if (platform === "tauri") {
    return (await prepareDesktopOAuth()).redirectUrl;
  }
  if (platform === "capacitor") {
    return NATIVE_MOBILE_AUTH_BRIDGE_URL;
  }
  if (typeof window === "undefined") return null;
  const url = new URL(window.location.href);
  url.searchParams.delete("github");
  url.searchParams.delete(GITHUB_FINISH_PARAM);
  return url.toString();
}

export const GITHUB_FINISH_PARAM = "github_finish";
/** Disparado em `window` quando uma conexão é concluída (o painel recarrega). */
export const GITHUB_CONNECTED_EVENT = "codit:github-connected";

/** Token de conclusão presente numa URL de retorno, ou `null`. */
export function readGitHubFinishToken(rawUrl: string): string | null {
  try {
    const value = new URL(rawUrl).searchParams.get(GITHUB_FINISH_PARAM)?.trim() ?? "";
    return /^[A-Za-z0-9_-]{43}$/.test(value) ? value : null;
  } catch {
    return null;
  }
}

/** Conclui a conexão: o servidor confere que o fluxo foi iniciado por esta conta. */
export async function finishGitHubConnect(
  finishToken: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<string> {
  const result = await callBridge(
    "connect_finish",
    { finishToken },
    z.object({ connected: z.literal(true), login: z.string() }),
    client,
  );
  return result.login;
}

const finishedTokens = new Set<string>();

/**
 * Conclui a conexão a partir de uma URL de retorno (web, deep link do Android
 * ou servidor local do desktop) e avisa o usuário. Devolve `true` se a URL era
 * um retorno do GitHub (tratado aqui), para o chamador não tratá-la como login.
 */
export async function completeGitHubConnectFromUrl(rawUrl: string): Promise<boolean> {
  const finishToken = readGitHubFinishToken(rawUrl);
  let outcome: string | null = null;
  try {
    outcome = new URL(rawUrl).searchParams.get("github");
  } catch {
    return false;
  }
  if (!finishToken && outcome !== "error") return false;

  const { emitAppToast } = await import("@/lib/app-toast");
  if (!finishToken) {
    emitAppToast({
      tone: "error",
      title: "GitHub não conectado",
      detail: "A autorização foi cancelada ou expirou. Tente de novo.",
    });
    return true;
  }
  if (finishedTokens.has(finishToken)) return true;
  finishedTokens.add(finishToken);

  try {
    const login = await finishGitHubConnect(finishToken);
    emitAppToast({
      tone: "success",
      title: "GitHub conectado",
      detail: `Conta @${login} pronta para importar repositórios no Estúdio.`,
    });
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(GITHUB_CONNECTED_EVENT));
    }
  } catch (error) {
    emitAppToast({
      tone: "error",
      title: "GitHub não conectado",
      detail: error instanceof Error ? error.message : FALLBACK_MESSAGE,
    });
  }
  return true;
}
