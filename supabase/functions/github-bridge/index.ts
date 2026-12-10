/**
 * Supabase Edge Function: github-bridge
 * Ponte entre o Codit e a API do GitHub. O token OAuth do aluno fica cifrado
 * (AES-GCM) em `public.github_connections` e nunca chega ao cliente.
 *
 * Rotas:
 *   GET  ?action=authorize&state=…  → 302 para github.com/login/oauth/authorize
 *   GET  ?code=…&state=…            → callback OAuth (troca code, grava token)
 *   POST { action, ... }            → ações autenticadas (Bearer do Supabase)
 *
 * Deploy: `supabase functions deploy github-bridge --no-verify-jwt`
 * (o callback do GitHub chega sem JWT; as ações POST validam o JWT aqui).
 *
 * Segredos (Supabase Secrets):
 *   - GITHUB_OAUTH_CLIENT_ID / GITHUB_OAUTH_CLIENT_SECRET
 *     (OAuth App com callback `${SUPABASE_URL}/functions/v1/github-bridge`)
 *   - GITHUB_TOKEN_ENCRYPTION_KEY (32 bytes em base64)
 *   - SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY (automáticos)
 */
import {
  ALLOWED_CORS_ORIGINS,
  buildSharedCorsHeaders,
} from "../_shared/cors.ts";

const GITHUB_API = "https://api.github.com";
// SEC-03: por padrão só repositórios públicos. "repo" (inclui privados) só
// quando a pessoa marca essa opção ao conectar.
const OAUTH_SCOPES_PUBLIC = "public_repo read:user";
const OAUTH_SCOPES_WITH_PRIVATE = "repo read:user";
const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_FILES = 20;
const MAX_FILE_BYTES = 256 * 1024;
const MAX_TREE_ENTRIES = 2000;
const MAX_FEATURED_REPOS = 6;
const REQUEST_TIMEOUT_MS = 15_000;

const REPO_RE = /^[A-Za-z0-9_.-]{1,39}\/[A-Za-z0-9_.-]{1,100}$/;
const SHA_RE = /^[0-9a-f]{40}$/;
const BRANCH_RE = /^(?!\/)(?!.*\.\.)(?!.*\/\/)[A-Za-z0-9._/-]{1,200}(?<!\/)(?<!\.lock)$/;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

// ---------------------------------------------------------------------------
// Ambiente e respostas
// ---------------------------------------------------------------------------

function env(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new HttpError(503, "github_not_configured");
  return value;
}

function supabaseUrl(): string {
  return env("SUPABASE_URL").replace(/\/$/, "");
}

function callbackUrl(): string {
  return `${supabaseUrl()}/functions/v1/github-bridge`;
}

function jsonResponse(req: Request, status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...buildSharedCorsHeaders(req),
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

function htmlResponse(status: number, title: string, message: string): Response {
  const safe = (value: string) =>
    value.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
  const body = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safe(title)}</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0a16;color:#ece9f5;font:15px/1.5 system-ui,sans-serif}main{max-width:26rem;padding:2rem}h1{font-size:1.15rem;margin:0 0 .5rem}p{margin:0;color:#b8b3c9}</style></head><body><main><h1>${safe(title)}</h1><p>${safe(message)}</p></main></body></html>`;
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
    },
  });
}

async function timedFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new HttpError(504, "upstream_timeout");
    }
    throw new HttpError(502, "upstream_unavailable");
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------------------
// PostgREST com service role
// ---------------------------------------------------------------------------

async function rest<T = unknown>(
  path: string,
  init: RequestInit & { prefer?: string } = {},
): Promise<T> {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  const headers: Record<string, string> = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
  };
  if (init.prefer) headers.Prefer = init.prefer;
  const response = await timedFetch(`${supabaseUrl()}/rest/v1/${path}`, {
    ...init,
    headers,
  });
  if (!response.ok) {
    throw new HttpError(500, "database_error");
  }
  const text = await response.text();
  return (text ? JSON.parse(text) : null) as T;
}

async function requireUserId(req: Request): Promise<string> {
  const authorization = req.headers.get("authorization") ?? "";
  if (!authorization.startsWith("Bearer ")) {
    throw new HttpError(401, "unauthorized");
  }
  const response = await timedFetch(`${supabaseUrl()}/auth/v1/user`, {
    headers: { Authorization: authorization, apikey: env("SUPABASE_ANON_KEY") },
  });
  if (!response.ok) throw new HttpError(401, "unauthorized");
  const user = (await response.json()) as { id?: string };
  if (!user.id || !UUID_RE.test(user.id)) throw new HttpError(401, "unauthorized");
  return user.id;
}

// ---------------------------------------------------------------------------
// Cripto: AES-GCM para o token e SHA-256 para o state
// ---------------------------------------------------------------------------

function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function encryptionKey(): Promise<CryptoKey> {
  const raw = base64ToBytes(env("GITHUB_TOKEN_ENCRYPTION_KEY"));
  if (raw.length !== 32) throw new HttpError(503, "github_not_configured");
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

async function encryptToken(token: string): Promise<{ ciphertext: string; iv: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await encryptionKey(),
    new TextEncoder().encode(token),
  );
  return { ciphertext: bytesToBase64(new Uint8Array(encrypted)), iv: bytesToBase64(iv) };
}

async function decryptToken(ciphertext: string, iv: string): Promise<string> {
  try {
    const decrypted = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: base64ToBytes(iv) },
      await encryptionKey(),
      base64ToBytes(ciphertext),
    );
    return new TextDecoder().decode(decrypted);
  } catch {
    throw new HttpError(401, "github_reauth_required");
  }
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

// ---------------------------------------------------------------------------
// GitHub
// ---------------------------------------------------------------------------

interface ConnectionRow {
  user_id: string;
  github_user_id: number;
  github_login: string;
  scopes: string;
  token_ciphertext: string;
  token_iv: string;
  connected_at: string;
}

async function loadConnection(userId: string): Promise<ConnectionRow | null> {
  const rows = await rest<ConnectionRow[]>(
    `github_connections?user_id=eq.${userId}&select=*`,
  );
  return rows[0] ?? null;
}

async function requireToken(userId: string): Promise<string> {
  const connection = await loadConnection(userId);
  if (!connection) throw new HttpError(409, "github_not_connected");
  return decryptToken(connection.token_ciphertext, connection.token_iv);
}

async function gh<T>(
  userId: string,
  token: string,
  path: string,
  init: RequestInit & { accept?: string } = {},
): Promise<T> {
  const response = await timedFetch(`${GITHUB_API}${path}`, {
    ...init,
    headers: {
      Accept: init.accept ?? "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "Codit-App",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
    },
  });
  if (response.status === 401) {
    // Token revogado no GitHub: limpa a conexão para o aluno reconectar.
    await rest(`github_connections?user_id=eq.${userId}`, { method: "DELETE" });
    throw new HttpError(401, "github_reauth_required");
  }
  if (response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0") {
    throw new HttpError(429, "github_rate_limited");
  }
  if (response.status === 404) throw new HttpError(404, "github_not_found");
  if (response.status === 409) throw new HttpError(409, "github_conflict");
  if (response.status === 422) throw new HttpError(422, "github_rejected");
  if (!response.ok) throw new HttpError(502, "github_error");
  if (init.accept === "application/vnd.github.raw+json") {
    return (await response.arrayBuffer()) as T;
  }
  return (await response.json()) as T;
}

function encodeRepoPath(path: string): string {
  return path.split("/").map(encodeURIComponent).join("/");
}

function assertRepo(value: unknown): string {
  if (
    typeof value !== "string" ||
    !REPO_RE.test(value) ||
    // `.` e `..` como dono ou nome sairiam de `/repos/` na URL da API.
    value.split("/").some((segment) => segment === "." || segment === "..")
  ) {
    throw new HttpError(400, "invalid_repo");
  }
  return value;
}

function assertBranch(value: unknown): string {
  if (typeof value !== "string" || !BRANCH_RE.test(value)) {
    throw new HttpError(400, "invalid_branch");
  }
  return value;
}

function assertSha(value: unknown): string {
  if (typeof value !== "string" || !SHA_RE.test(value)) {
    throw new HttpError(400, "invalid_sha");
  }
  return value;
}

function assertRepoPath(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > 400 ||
    value.startsWith("/") ||
    value.split("/").some((segment) => segment === "" || segment === "." || segment === "..")
  ) {
    throw new HttpError(400, "invalid_path");
  }
  return value;
}

function normalizeRootPath(value: unknown): string {
  if (value === undefined || value === null || value === "") return "";
  return assertRepoPath(String(value).replace(/\/+$/, ""));
}

function isAllowedReturnTo(raw: string): boolean {
  try {
    const url = new URL(raw);
    if (url.username || url.password) return false;
    // App desktop: servidor local de login (`src-tauri/src/oauth.rs`), porta variável.
    if (
      url.protocol === "http:" &&
      url.hostname === "127.0.0.1" &&
      url.pathname === "/auth/callback"
    ) {
      return true;
    }
    const extra = (Deno.env.get("CORS_ALLOWED_ORIGINS") ?? "")
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean);
    return (
      (url.protocol === "https:" || url.protocol === "http:") &&
      (ALLOWED_CORS_ORIGINS.has(url.origin) || extra.includes(url.origin))
    );
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Fluxo OAuth
// ---------------------------------------------------------------------------

async function handleAuthorizeRedirect(url: URL): Promise<Response> {
  const state = url.searchParams.get("state") ?? "";
  if (!/^[A-Za-z0-9_-]{43}$/.test(state)) {
    return htmlResponse(400, "Link inválido", "Volte ao Codit e tente conectar de novo.");
  }
  const authorize = new URL("https://github.com/login/oauth/authorize");
  authorize.searchParams.set("client_id", env("GITHUB_OAUTH_CLIENT_ID"));
  authorize.searchParams.set("redirect_uri", callbackUrl());
  const includePrivate = url.searchParams.get("acesso") === "privado";
  authorize.searchParams.set(
    "scope",
    includePrivate ? OAUTH_SCOPES_WITH_PRIVATE : OAUTH_SCOPES_PUBLIC,
  );
  authorize.searchParams.set("state", state);
  authorize.searchParams.set("allow_signup", "true");
  return Response.redirect(authorize.toString(), 302);
}

function finishRedirect(
  returnTo: string | null,
  outcome: { finishToken: string } | "error",
): Response {
  if (returnTo && isAllowedReturnTo(returnTo)) {
    const target = new URL(returnTo);
    if (outcome === "error") {
      target.searchParams.set("github", "error");
    } else {
      target.searchParams.set("github_finish", outcome.finishToken);
    }
    return Response.redirect(target.toString(), 302);
  }
  return outcome === "error"
    ? htmlResponse(400, "Não foi possível conectar", "Volte ao Codit e tente de novo.")
    : htmlResponse(
        400,
        "Atualize o Codit",
        "Esta versão do app não concluiu a conexão. Atualize o Codit e tente de novo.",
      );
}

interface OAuthStateRow {
  user_id: string;
  return_to: string | null;
  created_at: string;
}

/**
 * Callback do GitHub. A conexão NÃO é gravada aqui: quem abriu este link pode
 * não ser quem iniciou o fluxo. O token fica pendente e só vira conexão quando
 * o app da mesma conta envia `connect_finish` com o próprio JWT.
 */
async function handleOAuthCallback(url: URL): Promise<Response> {
  const code = url.searchParams.get("code") ?? "";
  const state = url.searchParams.get("state") ?? "";
  if (!state) return finishRedirect(null, "error");

  const stateHash = await sha256Hex(state);
  // Uso único: só a primeira chegada marca `authorized_at`.
  const claimed = await rest<OAuthStateRow[]>(
    `github_oauth_states?state_hash=eq.${stateHash}&authorized_at=is.null&select=user_id,return_to,created_at`,
    {
      method: "PATCH",
      prefer: "return=representation",
      body: JSON.stringify({ authorized_at: new Date().toISOString() }),
    },
  );
  const saved = claimed[0];
  const discard = () =>
    rest(`github_oauth_states?state_hash=eq.${stateHash}`, { method: "DELETE" }).catch(() => null);
  if (!saved || Date.now() - Date.parse(saved.created_at) > STATE_TTL_MS) {
    if (saved) await discard();
    return finishRedirect(null, "error");
  }
  if (!code) {
    await discard();
    return finishRedirect(saved.return_to, "error");
  }

  const tokenResponse = await timedFetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: env("GITHUB_OAUTH_CLIENT_ID"),
      client_secret: env("GITHUB_OAUTH_CLIENT_SECRET"),
      code,
      redirect_uri: callbackUrl(),
    }),
  });
  const tokenPayload = (await tokenResponse.json().catch(() => ({}))) as {
    access_token?: string;
    scope?: string;
  };
  if (!tokenResponse.ok || !tokenPayload.access_token) {
    await discard();
    return finishRedirect(saved.return_to, "error");
  }

  const ghUserResponse = await timedFetch(`${GITHUB_API}/user`, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${tokenPayload.access_token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "Codit-App",
    },
  });
  if (!ghUserResponse.ok) {
    await discard();
    return finishRedirect(saved.return_to, "error");
  }
  const ghUser = (await ghUserResponse.json()) as { id: number; login: string };
  const encrypted = await encryptToken(tokenPayload.access_token);
  const finishToken = bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  await rest(`github_oauth_states?state_hash=eq.${stateHash}`, {
    method: "PATCH",
    prefer: "return=minimal",
    body: JSON.stringify({
      finish_token_hash: await sha256Hex(finishToken),
      pending_token_ciphertext: encrypted.ciphertext,
      pending_token_iv: encrypted.iv,
      pending_scopes: tokenPayload.scope ?? "",
      pending_github_user_id: ghUser.id,
      pending_github_login: ghUser.login,
    }),
  });

  return finishRedirect(saved.return_to, { finishToken });
}

interface PendingConnectionRow {
  user_id: string;
  authorized_at: string | null;
  pending_token_ciphertext: string | null;
  pending_token_iv: string | null;
  pending_scopes: string | null;
  pending_github_user_id: number | null;
  pending_github_login: string | null;
}

async function actionConnectFinish(userId: string, body: Body) {
  const finishToken = typeof body.finishToken === "string" ? body.finishToken : "";
  if (!/^[A-Za-z0-9_-]{43}$/.test(finishToken)) {
    throw new HttpError(400, "github_finish_invalid");
  }
  // Apaga ao ler: o token de conclusão vale uma vez, seja qual for o resultado.
  const rows = await rest<PendingConnectionRow[]>(
    `github_oauth_states?finish_token_hash=eq.${await sha256Hex(finishToken)}&select=user_id,authorized_at,pending_token_ciphertext,pending_token_iv,pending_scopes,pending_github_user_id,pending_github_login`,
    { method: "DELETE", prefer: "return=representation" },
  );
  const pending = rows[0];
  if (
    !pending ||
    !pending.pending_token_ciphertext ||
    !pending.pending_token_iv ||
    pending.pending_github_user_id === null ||
    !pending.pending_github_login
  ) {
    throw new HttpError(404, "github_finish_invalid");
  }
  if (pending.user_id !== userId) {
    // O GitHub autorizado pertence a quem abriu o link, não a esta conta.
    throw new HttpError(403, "github_account_mismatch");
  }
  if (!pending.authorized_at || Date.now() - Date.parse(pending.authorized_at) > STATE_TTL_MS) {
    throw new HttpError(410, "github_finish_expired");
  }

  const now = new Date().toISOString();
  await rest("github_connections", {
    method: "POST",
    prefer: "resolution=merge-duplicates,return=minimal",
    body: JSON.stringify({
      user_id: userId,
      github_user_id: pending.pending_github_user_id,
      github_login: pending.pending_github_login,
      scopes: pending.pending_scopes ?? "",
      token_ciphertext: pending.pending_token_ciphertext,
      token_iv: pending.pending_token_iv,
      connected_at: now,
      updated_at: now,
    }),
  });
  // Preenche o @ do GitHub no perfil só quando o aluno ainda não informou um.
  await rest(`profiles?id=eq.${userId}&github_username=is.null`, {
    method: "PATCH",
    prefer: "return=minimal",
    body: JSON.stringify({ github_username: pending.pending_github_login }),
  });
  return { connected: true, login: pending.pending_github_login };
}

// ---------------------------------------------------------------------------
// Ações autenticadas
// ---------------------------------------------------------------------------

type Body = Record<string, unknown>;

async function actionStatus(userId: string) {
  const connection = await loadConnection(userId);
  if (!connection) return { connected: false };
  return {
    connected: true,
    login: connection.github_login,
    scopes: connection.scopes,
    connectedAt: connection.connected_at,
  };
}

async function actionConnectStart(userId: string, body: Body) {
  const returnTo =
    typeof body.returnTo === "string" && isAllowedReturnTo(body.returnTo)
      ? body.returnTo
      : null;
  env("GITHUB_OAUTH_CLIENT_ID");
  await rest("rpc/purge_expired_github_oauth_states", { method: "POST", body: "{}" });
  const state = bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  await rest("github_oauth_states", {
    method: "POST",
    prefer: "return=minimal",
    body: JSON.stringify({
      state_hash: await sha256Hex(state),
      user_id: userId,
      return_to: returnTo,
    }),
  });
  const access = body.includePrivate === true ? "&acesso=privado" : "";
  return {
    authorizeUrl: `${callbackUrl()}?action=authorize&state=${state}${access}`,
  };
}

async function actionDisconnect(userId: string) {
  const connection = await loadConnection(userId);
  if (!connection) return { connected: false };
  const token = await decryptToken(connection.token_ciphertext, connection.token_iv).catch(
    () => null,
  );
  if (token) {
    // Revoga a autorização no GitHub; falha aqui não impede a desconexão local.
    const clientId = env("GITHUB_OAUTH_CLIENT_ID");
    const secret = env("GITHUB_OAUTH_CLIENT_SECRET");
    await timedFetch(`${GITHUB_API}/applications/${clientId}/grant`, {
      method: "DELETE",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Basic ${btoa(`${clientId}:${secret}`)}`,
        "User-Agent": "Codit-App",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ access_token: token }),
    }).catch(() => null);
  }
  await rest(`github_connections?user_id=eq.${userId}`, { method: "DELETE" });
  return { connected: false };
}

interface GhRepo {
  full_name: string;
  name: string;
  private: boolean;
  fork: boolean;
  description: string | null;
  language: string | null;
  stargazers_count: number;
  forks_count: number;
  default_branch: string;
  html_url: string;
  homepage: string | null;
  pushed_at: string | null;
  topics?: string[];
  permissions?: { push?: boolean };
}

function toRepoSummary(repo: GhRepo) {
  return {
    fullName: repo.full_name,
    name: repo.name,
    private: repo.private,
    fork: repo.fork,
    description: repo.description,
    language: repo.language,
    stars: repo.stargazers_count,
    defaultBranch: repo.default_branch,
    htmlUrl: repo.html_url,
    pushedAt: repo.pushed_at,
    canPush: Boolean(repo.permissions?.push),
  };
}

async function actionListRepos(userId: string, body: Body) {
  const token = await requireToken(userId);
  const page = Math.min(Math.max(Number(body.page) || 1, 1), 20);
  const repos = await gh<GhRepo[]>(
    userId,
    token,
    `/user/repos?per_page=50&page=${page}&sort=pushed&affiliation=owner,collaborator,organization_member`,
  );
  return { repos: repos.map(toRepoSummary), hasMore: repos.length === 50 };
}

async function actionListBranches(userId: string, body: Body) {
  const repo = assertRepo(body.repo);
  const token = await requireToken(userId);
  const branches = await gh<{ name: string }[]>(
    userId,
    token,
    `/repos/${repo}/branches?per_page=100`,
  );
  return { branches: branches.map((branch) => branch.name) };
}

async function actionGetTree(userId: string, body: Body) {
  const repo = assertRepo(body.repo);
  const branch = assertBranch(body.branch);
  const token = await requireToken(userId);
  const ref = await gh<{ commit: { sha: string } }>(
    userId,
    token,
    `/repos/${repo}/branches/${encodeURIComponent(branch)}`,
  );
  const tree = await gh<{
    truncated: boolean;
    tree: { path: string; type: string; size?: number }[];
  }>(userId, token, `/repos/${repo}/git/trees/${ref.commit.sha}?recursive=1`);
  const entries = tree.tree
    .filter((entry) => entry.type === "blob")
    .slice(0, MAX_TREE_ENTRIES)
    .map((entry) => ({ path: entry.path, size: entry.size ?? 0 }));
  return {
    commitSha: ref.commit.sha,
    truncated: tree.truncated || tree.tree.length > MAX_TREE_ENTRIES,
    entries,
  };
}

async function actionGetFiles(userId: string, body: Body) {
  const repo = assertRepo(body.repo);
  const commitSha = assertSha(body.commitSha);
  if (!Array.isArray(body.paths) || body.paths.length === 0 || body.paths.length > MAX_FILES) {
    throw new HttpError(400, "invalid_paths");
  }
  const paths = body.paths.map(assertRepoPath);
  const token = await requireToken(userId);
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const files: { path: string; content: string }[] = [];
  const skipped: { path: string; reason: string }[] = [];

  for (const path of paths) {
    try {
      const raw = await gh<ArrayBuffer>(
        userId,
        token,
        `/repos/${repo}/contents/${encodeRepoPath(path)}?ref=${commitSha}`,
        { accept: "application/vnd.github.raw+json" },
      );
      if (raw.byteLength > MAX_FILE_BYTES) {
        skipped.push({ path, reason: "too_large" });
        continue;
      }
      const content = decoder.decode(raw);
      if (content.includes("\u0000")) {
        skipped.push({ path, reason: "binary" });
        continue;
      }
      files.push({ path, content });
    } catch (err) {
      if (err instanceof HttpError && (err.status === 401 || err.status === 429)) throw err;
      skipped.push({ path, reason: err instanceof TypeError ? "binary" : "unavailable" });
    }
  }
  return { files, skipped };
}

async function loadOwnedProject(userId: string, projectId: unknown) {
  if (typeof projectId !== "string" || !UUID_RE.test(projectId)) {
    throw new HttpError(400, "invalid_project");
  }
  const rows = await rest<
    { id: string; user_id: string; files: Record<string, string> | null; deleted_at: string | null }[]
  >(`sandbox_projects?id=eq.${projectId}&select=id,user_id,files,deleted_at`);
  const project = rows[0];
  if (!project || project.user_id !== userId || project.deleted_at) {
    throw new HttpError(404, "project_not_found");
  }
  return project;
}

function joinRepoPath(rootPath: string, filePath: string): string {
  return rootPath ? `${rootPath}/${filePath}` : filePath;
}

async function actionLinkProject(userId: string, body: Body) {
  const project = await loadOwnedProject(userId, body.projectId);
  const repo = assertRepo(body.repo);
  const branch = assertBranch(body.branch);
  const commitSha = assertSha(body.commitSha);
  const rootPath = normalizeRootPath(body.rootPath);
  await requireToken(userId);
  const trackedPaths = Object.keys(project.files ?? {})
    .slice(0, MAX_FILES)
    .map((path) => joinRepoPath(rootPath, path));
  await rest("sandbox_project_github_links", {
    method: "POST",
    prefer: "resolution=merge-duplicates,return=minimal",
    body: JSON.stringify({
      project_id: project.id,
      owner_id: userId,
      repo_full_name: repo,
      branch,
      root_path: rootPath,
      base_commit_sha: commitSha,
      tracked_paths: trackedPaths,
      imported_at: new Date().toISOString(),
    }),
  });
  return { linked: true };
}

interface LinkRow {
  project_id: string;
  owner_id: string;
  repo_full_name: string;
  branch: string;
  root_path: string;
  base_commit_sha: string;
  tracked_paths: string[];
}

async function actionPush(userId: string, body: Body) {
  const project = await loadOwnedProject(userId, body.projectId);
  const links = await rest<LinkRow[]>(
    `sandbox_project_github_links?project_id=eq.${project.id}&select=*`,
  );
  const link = links[0];
  if (!link || link.owner_id !== userId) throw new HttpError(404, "link_not_found");

  const message =
    typeof body.message === "string" ? body.message.trim().slice(0, 500) : "";
  if (!message) throw new HttpError(400, "invalid_message");
  const newBranch =
    body.newBranch === undefined || body.newBranch === null || body.newBranch === ""
      ? null
      : assertBranch(body.newBranch);

  const token = await requireToken(userId);
  const repo = link.repo_full_name;
  let targetBranch = link.branch;
  let parentSha = link.base_commit_sha;

  if (newBranch) {
    await gh(userId, token, `/repos/${repo}/git/refs`, {
      method: "POST",
      body: JSON.stringify({ ref: `refs/heads/${newBranch}`, sha: link.base_commit_sha }),
    });
    targetBranch = newBranch;
  } else {
    const ref = await gh<{ object: { sha: string } }>(
      userId,
      token,
      `/repos/${repo}/git/ref/heads/${encodeRepoPath(link.branch)}`,
    );
    if (ref.object.sha !== link.base_commit_sha) {
      throw new HttpError(409, "remote_changed");
    }
    parentSha = ref.object.sha;
  }

  const parent = await gh<{ tree: { sha: string } }>(
    userId,
    token,
    `/repos/${repo}/git/commits/${parentSha}`,
  );

  const files = project.files ?? {};
  const currentPaths = Object.keys(files).map((path) => joinRepoPath(link.root_path, path));
  const treeEntries: Record<string, unknown>[] = Object.entries(files).map(
    ([path, content]) => ({
      path: joinRepoPath(link.root_path, path),
      mode: "100644",
      type: "blob",
      content,
    }),
  );
  for (const tracked of link.tracked_paths) {
    if (!currentPaths.includes(tracked)) {
      treeEntries.push({ path: tracked, mode: "100644", type: "blob", sha: null });
    }
  }

  let tree: { sha: string };
  try {
    tree = await gh<{ sha: string }>(userId, token, `/repos/${repo}/git/trees`, {
      method: "POST",
      body: JSON.stringify({ base_tree: parent.tree.sha, tree: treeEntries }),
    });
  } catch (err) {
    // Arquivo marcado para remoção que já não existe no remoto: tenta sem remoções.
    if (!(err instanceof HttpError) || err.status !== 422) throw err;
    tree = await gh<{ sha: string }>(userId, token, `/repos/${repo}/git/trees`, {
      method: "POST",
      body: JSON.stringify({
        base_tree: parent.tree.sha,
        tree: treeEntries.filter((entry) => entry.sha !== null),
      }),
    });
  }

  if (tree.sha === parent.tree.sha && !newBranch) {
    return { status: "no_changes" as const, branch: targetBranch };
  }

  const commit = await gh<{ sha: string; html_url: string }>(
    userId,
    token,
    `/repos/${repo}/git/commits`,
    {
      method: "POST",
      body: JSON.stringify({ message, tree: tree.sha, parents: [parentSha] }),
    },
  );
  await gh(userId, token, `/repos/${repo}/git/refs/heads/${encodeRepoPath(targetBranch)}`, {
    method: "PATCH",
    body: JSON.stringify({ sha: commit.sha, force: false }),
  });

  await rest(`sandbox_project_github_links?project_id=eq.${project.id}`, {
    method: "PATCH",
    prefer: "return=minimal",
    body: JSON.stringify({
      branch: targetBranch,
      base_commit_sha: commit.sha,
      tracked_paths: currentPaths.slice(0, MAX_FILES),
      last_pushed_at: new Date().toISOString(),
    }),
  });

  return {
    status: "pushed" as const,
    branch: targetBranch,
    commitSha: commit.sha,
    htmlUrl: commit.html_url,
  };
}

async function actionSetFeaturedRepos(userId: string, body: Body) {
  if (!Array.isArray(body.repos) || body.repos.length > MAX_FEATURED_REPOS) {
    throw new HttpError(400, "invalid_repos");
  }
  const names = [...new Set(body.repos.map(assertRepo))];
  const snapshot: Record<string, unknown>[] = [];
  if (names.length > 0) {
    const token = await requireToken(userId);
    for (const name of names) {
      const repo = await gh<GhRepo>(userId, token, `/repos/${name}`);
      // O perfil é público: repositório privado nunca entra no destaque.
      if (repo.private) throw new HttpError(422, "private_repo");
      snapshot.push({
        full_name: repo.full_name,
        description: repo.description?.slice(0, 300) ?? null,
        language: repo.language,
        stars: repo.stargazers_count,
        forks: repo.forks_count,
        html_url: repo.html_url,
        homepage:
          repo.homepage && /^https:\/\//.test(repo.homepage) ? repo.homepage.slice(0, 300) : null,
        topics: (repo.topics ?? []).slice(0, 6),
        pushed_at: repo.pushed_at,
      });
    }
  }
  await rest("profile_portfolios", {
    method: "POST",
    prefer: "resolution=merge-duplicates,return=minimal",
    body: JSON.stringify({
      user_id: userId,
      featured_repos: snapshot,
      featured_repos_synced_at: new Date().toISOString(),
    }),
  });
  return { featuredRepos: snapshot };
}

const ACTIONS: Record<string, (userId: string, body: Body) => Promise<unknown>> = {
  status: actionStatus,
  connect_start: actionConnectStart,
  connect_finish: actionConnectFinish,
  disconnect: actionDisconnect,
  list_repos: actionListRepos,
  list_branches: actionListBranches,
  get_tree: actionGetTree,
  get_files: actionGetFiles,
  link_project: actionLinkProject,
  push: actionPush,
  set_featured_repos: actionSetFeaturedRepos,
};

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: buildSharedCorsHeaders(req) });
  }

  const url = new URL(req.url);

  if (req.method === "GET") {
    try {
      if (url.searchParams.get("action") === "authorize") {
        return await handleAuthorizeRedirect(url);
      }
      return await handleOAuthCallback(url);
    } catch {
      return htmlResponse(500, "Não foi possível conectar", "Volte ao Codit e tente de novo.");
    }
  }

  if (req.method !== "POST") {
    return jsonResponse(req, 405, { error: "method_not_allowed" });
  }

  try {
    const userId = await requireUserId(req);
    const body = (await req.json().catch(() => null)) as Body | null;
    const action =
      body && typeof body.action === "string" && Object.hasOwn(ACTIONS, body.action)
        ? ACTIONS[body.action]
        : undefined;
    if (!body || !action) {
      return jsonResponse(req, 400, { error: "invalid_action" });
    }
    return jsonResponse(req, 200, await action(userId, body));
  } catch (err) {
    if (err instanceof HttpError) {
      return jsonResponse(req, err.status, { error: err.code });
    }
    console.error("github-bridge: erro inesperado", err instanceof Error ? err.message : err);
    return jsonResponse(req, 500, { error: "internal_error" });
  }
});
