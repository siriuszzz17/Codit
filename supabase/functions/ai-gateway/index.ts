// Edge Function ai-gateway: única porta de saída para provedores de IA.
// POST { action: "chat" | "models", ... } com Bearer do usuário.
import { runAssistant, type GatewayEvent } from "../_shared/ai/gateway.ts";
import { codeForStatus, createOpenAiCompatStream } from "../_shared/ai/openai-compat.ts";
import { buildSystemPrompt } from "../_shared/ai/policy.ts";
import { isProviderId, modelListHeaders, PROVIDERS, type ProviderId } from "../_shared/ai/providers.ts";
import { redactSensitive } from "../_shared/ai/redaction.ts";
import { validateGatewayRequest, type GatewayRequest } from "../_shared/ai/request.ts";
import { selectCandidates, type CatalogModel } from "../_shared/ai/router.ts";
import { createProjectTools, type ProjectSnapshot } from "../_shared/ai/tools.ts";
import { buildSharedCorsHeaders } from "../_shared/cors.ts";

const MAX_BODY_BYTES = 131_072;
const MAX_CONCURRENT_PER_USER = 2;

function corsHeaders(req: Request): Record<string, string> {
  return buildSharedCorsHeaders(req);
}

function json(req: Request, body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), "Content-Type": "application/json" },
  });
}

const fail = (req: Request, status: number, code: string) => json(req, { code }, status);

const supabaseUrl = () => (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/$/, "");
const serviceKey = () => Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

async function rest(path: string, token: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${supabaseUrl()}${path}`, {
    ...init,
    signal: AbortSignal.timeout(5_000),
    headers: {
      apikey: serviceKey(),
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
}

async function rpc<T>(name: string, args: unknown): Promise<T | null> {
  const res = await rest(`/rest/v1/rpc/${name}`, serviceKey(), {
    method: "POST",
    body: JSON.stringify(args),
  });
  return res.ok ? ((await res.json()) as T) : null;
}

function insert(table: string, row: unknown): Promise<unknown> {
  return rest(`/rest/v1/${table}`, serviceKey(), {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify(row),
  }).catch(() => console.error(`[ai-gateway] insert failed: ${table}`));
}

interface CatalogRow {
  provider: ProviderId;
  model_id: string;
  tier: "codit_subsidized" | "provider_free";
  categories: string[];
  supports_tools: boolean;
  max_output_tokens: number;
  input_cost_per_million: number;
  output_cost_per_million: number;
  health: CatalogModel["health"];
}

async function loadCatalog(): Promise<CatalogModel[]> {
  const res = await rest("/rest/v1/ai_model_catalog?enabled=eq.true&select=*", serviceKey());
  if (!res.ok) return [];
  const rows = (await res.json()) as CatalogRow[];
  return rows
    .filter((row) => platformKey(row.provider) !== null)
    .map((row) => ({
      provider: row.provider,
      modelId: row.model_id,
      tier: row.tier,
      categories: row.categories,
      supportsTools: row.supports_tools,
      maxOutputTokens: row.max_output_tokens,
      inputCostPerMillion: Number(row.input_cost_per_million),
      outputCostPerMillion: Number(row.output_cost_per_million),
      health: row.health,
    }));
}

// Exatamente uma conta oficial por provedor: sem rodízio para somar cotas.
function platformKey(provider: ProviderId): string | null {
  return Deno.env.get(`AI_GATEWAY_KEY_${provider.toUpperCase()}`)?.trim() || null;
}

async function loadProject(projectId: string, userJwt: string): Promise<ProjectSnapshot | null> {
  // JWT do usuário: a RLS decide se o projeto é visível (dono ou colaborador).
  const res = await rest(
    `/rest/v1/sandbox_projects?id=eq.${projectId}&select=id,title,primary_language,entry_file,files,source_code`,
    userJwt,
  );
  if (!res.ok) return null;
  const [row] = (await res.json()) as {
    id: string;
    title: string;
    primary_language: string;
    entry_file: string | null;
    files: Record<string, string> | null;
    source_code: string;
    user_id: string;
  }[];
  if (!row) return null;
  const entryFile = row.entry_file || "main";
  const files = row.files && Object.keys(row.files).length ? row.files : { [entryFile]: row.source_code };
  return { id: row.id, title: row.title, language: row.primary_language, entryFile, files };
}

// Projetos públicos são visíveis pela RLS, mas o assistente só atua nos autorizados.
async function mayAssist(projectId: string, userId: string, jwt: string): Promise<boolean> {
  const res = await rest(`/rest/v1/sandbox_projects?id=eq.${projectId}&select=user_id`, serviceKey());
  if (!res.ok) return false;
  const [row] = (await res.json()) as { user_id: string }[];
  if (!row) return false;
  if (row.user_id === userId) return true;
  const check = await rest("/rest/v1/rpc/can_collaborate_on_project", jwt, {
    method: "POST",
    body: JSON.stringify({ p_project_id: projectId, p_user_id: userId }),
  });
  return check.ok && (await check.json()) === true;
}

// Vagas simultâneas por usuário ficam no banco (lease), valendo entre instâncias.
async function acquireSlot(userId: string): Promise<string | "full" | null> {
  const res = await rest("/rest/v1/rpc/acquire_ai_gateway_slot", serviceKey(), {
    method: "POST",
    body: JSON.stringify({ p_user_id: userId, p_max_concurrent: MAX_CONCURRENT_PER_USER, p_ttl_seconds: 180 }),
  }).catch(() => null);
  if (!res?.ok) return null;
  const slot = (await res.json()) as string | null;
  return typeof slot === "string" ? slot : "full";
}

function releaseSlot(slot: string): Promise<unknown> {
  return rest("/rest/v1/rpc/release_ai_gateway_slot", serviceKey(), {
    method: "POST",
    body: JSON.stringify({ p_slot_id: slot }),
  }).catch(() => console.error("[ai-gateway] slot release failed"));
}

async function handleChat(req: Request, userId: string, jwt: string, input: GatewayRequest) {
  const catalog = await loadCatalog();
  const lastMessage = input.messages.at(-1)?.content ?? "";
  const candidates = selectCandidates(catalog, input.selection, lastMessage);
  const first = candidates[0];
  if (!first) return fail(req, 503, "no_model");

  let project: ProjectSnapshot | null = null;
  if (input.projectId) {
    if (!(await mayAssist(input.projectId, userId, jwt))) return fail(req, 403, "project_forbidden");
    project = await loadProject(input.projectId, jwt);
    if (!project) return fail(req, 403, "project_forbidden");
  }

  const slot = await acquireSlot(userId);
  // Sem confirmação de vaga não há execução (falha fechada, como a cota).
  if (slot === null) return fail(req, 503, "quota_unavailable");
  if (slot === "full") return fail(req, 429, "concurrency");
  const quota = await rpc<{ allowed: boolean; reason?: string }>("consume_ai_gateway_quota", {
    p_user_id: userId,
    p_billing_source: first.tier,
  });
  // Sem confirmação de cota não há consumo (falha fechada).
  if (!quota || !quota.allowed) {
    await releaseSlot(slot);
    return quota ? fail(req, 429, quota.reason ?? "rate_limited") : fail(req, 503, "quota_unavailable");
  }

  const clean = (value: string) => (input.redact ? redactSensitive(value) : value);
  const tools = project
    ? createProjectTools(project, { excludedPaths: input.excludedPaths, redact: input.redact })
    : null;
  const abort = new AbortController();
  req.signal.addEventListener("abort", () => abort.abort());
  const started = Date.now();
  const audit: Promise<unknown>[] = [];

  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const encoder = new TextEncoder();
      const emit = (event: GatewayEvent) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        } catch {
          abort.abort();
        }
      };
      try {
        const outcome = await runAssistant({
          candidates,
          allowFallback: input.selection.mode === "auto",
          systemPrompt: buildSystemPrompt({
            manifest: tools?.manifest ?? "",
            projectInstructions: clean(input.projectInstructions),
            userPreferences: clean(input.userPreferences),
            hasProject: tools !== null,
          }),
          messages: input.messages.map((m) => ({ role: m.role, content: clean(m.content) })),
          tools,
          resolveKey: async (model) =>
            model.tier === "byok"
              ? await rpc<string>("get_ai_credential_secret", { p_user_id: userId, p_provider: model.provider })
              : platformKey(model.provider),
          accountId: Deno.env.get("AI_GATEWAY_CLOUDFLARE_ACCOUNT_ID") ?? undefined,
          stream: createOpenAiCompatStream(),
          emit,
          onTool: (name, target) => {
            if (project) {
              audit.push(insert("ai_action_audit", { user_id: userId, project_id: project.id, action: name, target }));
            }
          },
          signal: abort.signal,
        });
        await insert("ai_usage_events", {
          user_id: userId,
          provider: outcome.provider,
          model_id: outcome.model,
          billing_source: outcome.tier,
          status: outcome.status,
          error_code: outcome.errorCode,
          input_tokens: outcome.usage.inputTokens,
          output_tokens: outcome.usage.outputTokens,
          estimated_cost_usd: outcome.costUsd,
          latency_ms: Date.now() - started,
          tool_calls: outcome.toolCalls,
          fallback_from: outcome.fallbackFrom,
        });
        await Promise.all(audit);
      } catch {
        console.error("[ai-gateway] unexpected failure");
        emit({ type: "error", code: "upstream_error" });
      } finally {
        await releaseSlot(slot);
        try {
          controller.close();
        } catch {
          // Cliente já desconectou.
        }
      }
    },
    cancel() {
      abort.abort();
    },
  });

  return new Response(body, {
    headers: { ...corsHeaders(req), "Content-Type": "text/event-stream", "Cache-Control": "no-store" },
  });
}

// Lista modelos reais da conta do usuário: nada de catálogo inventado para BYOK.
async function handleModels(req: Request, userId: string, provider: unknown) {
  if (!isProviderId(provider) || !PROVIDERS[provider].byok) return fail(req, 400, "bad_request");
  const key = await rpc<string>("get_ai_credential_secret", { p_user_id: userId, p_provider: provider });
  if (!key) return fail(req, 404, "missing_key");
  try {
    const res = await fetch(`${PROVIDERS[provider].baseUrl}/models`, {
      headers: modelListHeaders(provider, key),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return fail(req, 502, codeForStatus(res.status, await res.text()));
    const payload = (await res.json()) as { data?: { id?: string }[] };
    const models = (payload.data ?? [])
      .map((item) => (item.id ?? "").replace(/^models\//, ""))
      .filter(Boolean)
      .slice(0, 400)
      .sort();
    return json(req, { models }, 200);
  } catch (error) {
    const timedOut = error instanceof DOMException && error.name === "TimeoutError";
    return fail(req, 504, timedOut ? "timeout" : "upstream_error");
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders(req) });
  if (req.method !== "POST") return fail(req, 405, "method_not_allowed");
  if (!supabaseUrl() || !serviceKey()) return fail(req, 503, "not_configured");

  const jwt = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!jwt) return fail(req, 401, "unauthorized");
  const userRes = await rest("/auth/v1/user", jwt).catch(() => null);
  if (!userRes?.ok) return fail(req, 401, "unauthorized");
  const userId = ((await userRes.json()) as { id?: string }).id;
  if (!userId) return fail(req, 401, "unauthorized");

  const raw = await req.text();
  if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) return fail(req, 413, "payload_too_large");
  let body: { action?: unknown; provider?: unknown };
  try {
    body = JSON.parse(raw);
  } catch {
    return fail(req, 400, "bad_request");
  }
  if (body?.action === "models") return handleModels(req, userId, body.provider);
  const input = validateGatewayRequest(body);
  if (!input.ok) return json(req, { code: "bad_request", error: input.error }, 400);
  return handleChat(req, userId, jwt, input.value);
});
