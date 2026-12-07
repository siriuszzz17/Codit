/**
 * Supabase Edge Function: code-runner
 * Proxy autenticado para execução remota de linguagens compiladas/backend
 * via Judge0 CE ou Piston.
 *
 * Segredos configurados exclusivamente via Supabase Secrets (`Deno.env.get`):
 *   - SUPABASE_URL (automático no Supabase)
 *   - SUPABASE_SERVICE_ROLE_KEY (automático no Supabase)
 *   - SANDBOX_API_URL (URL base da instância Judge0 CE ou Piston)
 *   - SANDBOX_API_KEY (opcional: chave/token da instância remota)
 *   - SANDBOX_PROVIDER (opcional: "judge0" padrão | "piston")
 */

import {
  buildJudge0Request,
  buildPistonRequest,
  CODE_RUNNER_FALLBACK_COOLDOWN_MS,
  CODE_RUNNER_FALLBACK_MAX_REQUESTS,
  CODE_RUNNER_MAX_PAYLOAD_BYTES,
  CODE_RUNNER_RATE_LIMIT_RPC_TIMEOUT_MS,
  CODE_RUNNER_REQUEST_TIMEOUT_MS,
  CodeRunnerRateLimiter,
  parseJudge0Response,
  parsePistonResponse,
  resolveSandboxProviderConfig,
  validateCodeRunnerInput,
  type CodeRunnerErrorCode,
  type CodeRunnerInput,
  type CodeRunnerResult,
  type SandboxProviderConfig,
} from "./helpers.ts";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const ALLOWED_CORS_ORIGINS = new Set<string>([
  "https://codit-omega.vercel.app",
  "https://localhost",
  "http://localhost",
  "capacitor://localhost",
  "tauri://localhost",
  "http://tauri.localhost",
  "https://tauri.localhost",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
]);

function buildCorsHeaders(req?: Request): Record<string, string> {
  const extra = (Deno.env.get("CORS_ALLOWED_ORIGINS") ?? "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
  const origin = req?.headers.get("origin")?.trim() ?? "";
  const allowedOrigin =
    origin && (ALLOWED_CORS_ORIGINS.has(origin) || extra.includes(origin))
      ? origin
      : "https://codit-omega.vercel.app";
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    Vary: "Origin",
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}

const fallbackRateLimiter = new CodeRunnerRateLimiter({
  maxRequests: CODE_RUNNER_FALLBACK_MAX_REQUESTS,
  cooldownMs: CODE_RUNNER_FALLBACK_COOLDOWN_MS,
});

function jsonResponse(
  req: Request,
  body: unknown,
  status = 200,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...buildCorsHeaders(req),
      "Content-Type": "application/json; charset=utf-8",
      ...extraHeaders,
    },
  });
}

async function authenticateBearerUser(
  req: Request,
  supabaseUrl: string,
  serviceKey: string,
): Promise<{ userId: string } | { error: Response }> {
  const authHeader = req.headers.get("authorization") ?? "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const jwt = match?.[1]?.trim() ?? "";
  if (!jwt) {
    return {
      error: jsonResponse(
        req,
        { code: "unauthorized", error: "Autenticação obrigatória." },
        401,
      ),
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5_000);
  try {
    const userRes = await fetch(
      `${supabaseUrl.replace(/\/$/, "")}/auth/v1/user`,
      {
        method: "GET",
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${jwt}`,
        },
        signal: controller.signal,
      },
    );

    if (!userRes.ok) {
      return {
        error: jsonResponse(
          req,
          { code: "unauthorized", error: "Sessão inválida." },
          401,
        ),
      };
    }

    const userJson = (await userRes.json()) as { id?: string };
    const userId = typeof userJson.id === "string" ? userJson.id : "";
    if (!UUID_REGEX.test(userId)) {
      return {
        error: jsonResponse(
          req,
          { code: "unauthorized", error: "Usuário não identificado." },
          401,
        ),
      };
    }

    return { userId };
  } catch {
    return {
      error: jsonResponse(
        req,
        {
          code: "service_unavailable",
          error: "Não foi possível validar sua sessão agora.",
        },
        503,
      ),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function checkPersistentRateLimit(
  supabaseUrl: string,
  serviceKey: string,
  userId: string,
): Promise<{ allowed: boolean; retryAfterSeconds: number } | null> {
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    CODE_RUNNER_RATE_LIMIT_RPC_TIMEOUT_MS,
  );
  try {
    const res = await fetch(
      `${supabaseUrl.replace(/\/$/, "")}/rest/v1/rpc/consume_code_runner_rate_limit`,
      {
        method: "POST",
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ p_user_id: userId }),
        signal: controller.signal,
      },
    );
    if (!res.ok) {
      return null;
    }
    const payload = (await res.json()) as {
      allowed?: boolean;
      retry_after_seconds?: number;
    };
    if (typeof payload.allowed !== "boolean") {
      return null;
    }
    return {
      allowed: payload.allowed,
      retryAfterSeconds: Math.max(0, Number(payload.retry_after_seconds ?? 0)),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function executeOnProvider(
  config: SandboxProviderConfig,
  input: CodeRunnerInput,
): Promise<
  | { ok: true; result: CodeRunnerResult }
  | { ok: false; status: number; code: CodeRunnerErrorCode; error: string }
> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CODE_RUNNER_REQUEST_TIMEOUT_MS);
  const startedAt = Date.now();

  try {
    const reqSpec =
      config.provider === "piston"
        ? buildPistonRequest(config, input)
        : buildJudge0Request(config, input);

    const response = await fetch(reqSpec.url, {
      method: "POST",
      headers: reqSpec.headers,
      body: JSON.stringify(reqSpec.body),
      signal: controller.signal,
    });

    if (response.status === 429) {
      return {
        ok: false,
        status: 429,
        code: "rate_limited",
        error: "O serviço de execução remota atingiu o limite temporário. Tente novamente em instantes.",
      };
    }

    if (!response.ok) {
      const snippet = (await response.text().catch(() => "")).slice(0, 200);
      console.error(
        `[code-runner] provider_http_error provider=${config.provider} status=${response.status} body=${JSON.stringify(snippet)}`,
      );
      return {
        ok: false,
        status: 503,
        code: "service_unavailable",
        error: "O serviço de execução remota está indisponível no momento.",
      };
    }

    const payload: unknown = await response.json();
    const result =
      config.provider === "piston"
        ? parsePistonResponse(payload, Date.now() - startedAt)
        : parseJudge0Response(payload);

    return { ok: true, result };
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return {
        ok: false,
        status: 504,
        code: "timeout",
        error: "Tempo limite excedido ao aguardar o executor remoto.",
      };
    }
    console.error(
      `[code-runner] provider_fetch_failed provider=${config.provider} error=${err instanceof Error ? `${err.name}: ${err.message}` : String(err)}`,
    );
    return {
      ok: false,
      status: 503,
      code: "service_unavailable",
      error: "Não foi possível conectar ao serviço de execução remota.",
    };
  } finally {
    clearTimeout(timer);
  }
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: buildCorsHeaders(req) });
  }

  if (req.method !== "POST") {
    return jsonResponse(
      req,
      { code: "validation_error", error: "Método não permitido." },
      405,
    );
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !serviceKey) {
    return jsonResponse(
      req,
      { code: "server_error", error: "Configuração do servidor incompleta." },
      500,
    );
  }

  const authResult = await authenticateBearerUser(req, supabaseUrl, serviceKey);
  if ("error" in authResult) {
    return authResult.error;
  }

  const contentLength = Number(req.headers.get("content-length") ?? "0");
  if (
    Number.isFinite(contentLength) &&
    contentLength > CODE_RUNNER_MAX_PAYLOAD_BYTES
  ) {
    return jsonResponse(
      req,
      {
        code: "validation_error",
        error: "Payload excede o tamanho máximo permitido (48 KB).",
      },
      413,
    );
  }

  let rawBodyText: string;
  try {
    rawBodyText = await req.text();
  } catch {
    return jsonResponse(
      req,
      { code: "validation_error", error: "Não foi possível ler a requisição." },
      400,
    );
  }

  if (new TextEncoder().encode(rawBodyText).byteLength > CODE_RUNNER_MAX_PAYLOAD_BYTES) {
    return jsonResponse(
      req,
      {
        code: "validation_error",
        error: "Payload excede o tamanho máximo permitido (48 KB).",
      },
      413,
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBodyText);
  } catch {
    return jsonResponse(
      req,
      { code: "validation_error", error: "JSON inválido." },
      400,
    );
  }

  const validated = validateCodeRunnerInput(parsedJson);
  if (!validated.ok) {
    return jsonResponse(
      req,
      { code: "validation_error", error: validated.error },
      400,
    );
  }

  const providerConfig = resolveSandboxProviderConfig((name) =>
    Deno.env.get(name),
  );
  if (!providerConfig) {
    return jsonResponse(
      req,
      {
        code: "service_not_configured",
        error:
          "A execução remota de linguagens compiladas ainda não está configurada neste ambiente.",
      },
      503,
    );
  }

  const persistentLimit = await checkPersistentRateLimit(
    supabaseUrl,
    serviceKey,
    authResult.userId,
  );
  if (persistentLimit) {
    if (!persistentLimit.allowed) {
      return jsonResponse(
        req,
        {
          code: "rate_limited",
          error: `Limite de execuções remotas atingido. Aguarde ${persistentLimit.retryAfterSeconds}s e tente novamente.`,
          retryAfterSeconds: persistentLimit.retryAfterSeconds,
        },
        429,
        { "Retry-After": String(persistentLimit.retryAfterSeconds) },
      );
    }
  } else {
    console.warn("[code-runner] rate_limit_rpc_unavailable fallback=degraded");
    const localLimit = fallbackRateLimiter.checkAndConsume(authResult.userId);
    if (!localLimit.allowed) {
      return jsonResponse(
        req,
        {
          code: "rate_limited",
          error: `Limite de execuções remotas atingido. Aguarde ${localLimit.retryAfterSeconds}s e tente novamente.`,
          retryAfterSeconds: localLimit.retryAfterSeconds,
        },
        429,
        { "Retry-After": String(localLimit.retryAfterSeconds) },
      );
    }
  }

  const execution = await executeOnProvider(providerConfig, validated.data);
  if (!execution.ok) {
    return jsonResponse(
      req,
      { code: execution.code, error: execution.error },
      execution.status,
    );
  }

  return jsonResponse(req, execution.result, 200);
});
