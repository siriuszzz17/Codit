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
  CODE_RUNNER_MAX_PAYLOAD_BYTES,
  CODE_RUNNER_REQUEST_TIMEOUT_MS,
  CodeRunnerRateLimiter,
  parseJudge0Response,
  parsePistonResponse,
  resolveSandboxProviderConfig,
  validateCodeRunnerInput,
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

let activeRequestForCors: Request | undefined;
const fallbackRateLimiter = new CodeRunnerRateLimiter();

function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...buildCorsHeaders(activeRequestForCors),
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
      error: jsonResponse({ error: "Autenticação obrigatória." }, 401),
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
      return { error: jsonResponse({ error: "Sessão inválida." }, 401) };
    }

    const userJson = (await userRes.json()) as { id?: string };
    const userId = typeof userJson.id === "string" ? userJson.id : "";
    if (!UUID_REGEX.test(userId)) {
      return {
        error: jsonResponse({ error: "Usuário não identificado." }, 401),
      };
    }

    return { userId };
  } catch {
    return {
      error: jsonResponse(
        { error: "Não foi possível validar sua sessão agora." },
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
  }
}

async function executeOnProvider(
  config: SandboxProviderConfig,
  input: CodeRunnerInput,
): Promise<{ ok: true; result: CodeRunnerResult } | { ok: false; status: number; error: string }> {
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
        error: "O serviço de execução remota atingiu o limite temporário. Tente novamente em instantes.",
      };
    }

    if (!response.ok) {
      return {
        ok: false,
        status: 503,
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
        error: "Tempo limite excedido ao aguardar o executor remoto.",
      };
    }
    return {
      ok: false,
      status: 503,
      error: "Não foi possível conectar ao serviço de execução remota.",
    };
  } finally {
    clearTimeout(timer);
  }
}

Deno.serve(async (req: Request): Promise<Response> => {
  activeRequestForCors = req;

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: buildCorsHeaders(req) });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Método não permitido." }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !serviceKey) {
    return jsonResponse({ error: "Configuração do servidor incompleta." }, 500);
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
      { error: "Payload excede o tamanho máximo permitido (48 KB)." },
      413,
    );
  }

  let rawBodyText: string;
  try {
    rawBodyText = await req.text();
  } catch {
    return jsonResponse({ error: "Não foi possível ler a requisição." }, 400);
  }

  if (new TextEncoder().encode(rawBodyText).byteLength > CODE_RUNNER_MAX_PAYLOAD_BYTES) {
    return jsonResponse(
      { error: "Payload excede o tamanho máximo permitido (48 KB)." },
      413,
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBodyText);
  } catch {
    return jsonResponse({ error: "JSON inválido." }, 400);
  }

  const validated = validateCodeRunnerInput(parsedJson);
  if (!validated.ok) {
    return jsonResponse({ error: validated.error }, 400);
  }

  const providerConfig = resolveSandboxProviderConfig((name) =>
    Deno.env.get(name),
  );
  if (!providerConfig) {
    return jsonResponse(
      {
        error:
          "Execução remota ainda não configurada neste ambiente (SANDBOX_API_URL ausente).",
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
        {
          error: `Limite de execuções remotas atingido. Aguarde ${persistentLimit.retryAfterSeconds}s e tente novamente.`,
          retryAfterSeconds: persistentLimit.retryAfterSeconds,
        },
        429,
        { "Retry-After": String(persistentLimit.retryAfterSeconds) },
      );
    }
  } else {
    const localLimit = fallbackRateLimiter.checkAndConsume(authResult.userId);
    if (!localLimit.allowed) {
      return jsonResponse(
        {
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
    return jsonResponse({ error: execution.error }, execution.status);
  }

  return jsonResponse(execution.result, 200);
});
