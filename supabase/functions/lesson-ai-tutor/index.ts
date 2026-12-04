/**
 * Supabase Edge Function: lesson-ai-tutor
 * Proxy autenticado do Assistente IA (Octopy) para lições de código.
 *
 * Segredos configurados exclusivamente via Supabase Secrets (`Deno.env.get`):
 *   - SUPABASE_URL (automático no Supabase)
 *   - SUPABASE_SERVICE_ROLE_KEY (automático no Supabase)
 *   - AI_PROVIDER ("gemini" | "openai", padrão "gemini")
 *   - AI_PROVIDER_API_KEY (única ou separada por vírgula)
 *   - AI_PROVIDER_API_KEYS (opcional: lista separada por vírgula/linha com 2+ chaves)
 *   - AI_PROVIDER_API_KEY_1 .. AI_PROVIDER_API_KEY_10 (opcional: chaves numeradas)
 *   - AI_MODEL (opcional)
 *   - AI_FALLBACK_PROVIDER (opcional: "gemini" | "openai")
 *   - AI_FALLBACK_API_KEY / AI_FALLBACK_API_KEYS / AI_FALLBACK_API_KEY_1..10 (opcional)
 *   - AI_FALLBACK_MODEL (opcional)
 */

import {
  AI_REQUEST_TIMEOUT_MS,
  buildGeminiRequestBody,
  buildOpenAiRequestBody,
  buildProviderChainFromEnv,
  extractGeminiReply,
  extractOpenAiReply,
  MAX_PAYLOAD_BYTES,
  ProviderKeyCooldownTracker,
  RATE_LIMIT_FALLBACK_COOLDOWN_MS,
  RATE_LIMIT_FALLBACK_MAX_REQUESTS,
  RATE_LIMIT_RPC_TIMEOUT_MS,
  UserRateLimiter,
  validateLessonTutorInput,
  type LessonTutorInput,
  type ProviderConfig,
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

class TutorUpstreamError extends Error {
  readonly code: "timeout" | "rate_limited" | "auth_error" | "upstream_error" | "invalid_response";
  readonly retryAfter: string | null;
  readonly httpStatus: number | null;

  constructor(
    code: "timeout" | "rate_limited" | "auth_error" | "upstream_error" | "invalid_response",
    retryAfter: string | null = null,
    httpStatus: number | null = null,
  ) {
    super(code);
    this.name = "TutorUpstreamError";
    this.code = code;
    this.retryAfter = retryAfter;
    this.httpStatus = httpStatus;
  }
}

const fallbackRateLimiter = new UserRateLimiter({
  maxRequests: RATE_LIMIT_FALLBACK_MAX_REQUESTS,
  cooldownMs: RATE_LIMIT_FALLBACK_COOLDOWN_MS,
});
const keyCooldowns = new ProviderKeyCooldownTracker();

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

async function checkPersistentRateLimit(
  supabaseUrl: string,
  serviceKey: string,
  userId: string,
): Promise<{ allowed: boolean; retryAfterSeconds: number } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), RATE_LIMIT_RPC_TIMEOUT_MS);
  try {
    const res = await fetch(
      `${supabaseUrl.replace(/\/$/, "")}/rest/v1/rpc/consume_ai_tutor_rate_limit`,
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
      error: jsonResponse(req, { error: "Autenticação obrigatória." }, 401),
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
      return { error: jsonResponse(req, { error: "Sessão inválida." }, 401) };
    }

    const userJson = (await userRes.json()) as { id?: string };
    const userId = typeof userJson.id === "string" ? userJson.id : "";
    if (!UUID_REGEX.test(userId)) {
      return {
        error: jsonResponse(req, { error: "Usuário não identificado." }, 401),
      };
    }

    return { userId };
  } catch {
    return {
      error: jsonResponse(
        req,
        { error: "Não foi possível validar sua sessão agora." },
        503,
      ),
    };
  } finally {
    clearTimeout(timer);
  }
}

function resolveProviderChain(): ProviderConfig[] {
  return buildProviderChainFromEnv((name) => Deno.env.get(name));
}

async function callProvider(
  config: ProviderConfig,
  input: LessonTutorInput,
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AI_REQUEST_TIMEOUT_MS);

  try {
    let response: Response;

    if (config.provider === "gemini") {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.model)}:generateContent`;
      response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": config.apiKey,
        },
        body: JSON.stringify(buildGeminiRequestBody(input)),
        signal: controller.signal,
      });
    } else {
      response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify(buildOpenAiRequestBody(input, config.model)),
        signal: controller.signal,
      });
    }

    if (!response.ok) {
      if (response.status === 429) {
        throw new TutorUpstreamError(
          "rate_limited",
          response.headers.get("retry-after"),
          response.status,
        );
      }
      if (response.status === 401 || response.status === 403) {
        throw new TutorUpstreamError("auth_error", null, response.status);
      }
      throw new TutorUpstreamError("upstream_error", null, response.status);
    }

    const payload: unknown = await response.json();
    const reply =
      config.provider === "gemini"
        ? extractGeminiReply(payload)
        : extractOpenAiReply(payload);

    if (!reply) {
      throw new TutorUpstreamError("invalid_response");
    }

    return reply;
  } catch (err) {
    if (err instanceof TutorUpstreamError) {
      throw err;
    }
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new TutorUpstreamError("timeout");
    }
    throw new TutorUpstreamError("upstream_error");
  } finally {
    clearTimeout(timer);
  }
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { status: 200, headers: buildCorsHeaders(req) });
  }

  if (req.method !== "POST") {
    return jsonResponse(req, { error: "Método não permitido." }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")?.trim() ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")?.trim() ?? "";
  if (!supabaseUrl || !serviceKey) {
    return jsonResponse(
      req,
      { error: "Serviço do assistente temporariamente indisponível." },
      503,
    );
  }

  const authResult = await authenticateBearerUser(req, supabaseUrl, serviceKey);
  if ("error" in authResult) {
    return authResult.error;
  }

  const persistentLimit = await checkPersistentRateLimit(
    supabaseUrl,
    serviceKey,
    authResult.userId,
  );
  if (!persistentLimit) {
    console.warn("[lesson-ai-tutor] rate_limit_rpc_unavailable fallback=degraded");
  }
  const limit = persistentLimit ?? fallbackRateLimiter.check(authResult.userId);
  if (!limit.allowed) {
    return jsonResponse(
      req,
      {
        error: `Aguarde ${limit.retryAfterSeconds}s antes de pedir uma nova análise.`,
        retryAfterSeconds: limit.retryAfterSeconds,
      },
      429,
      { "Retry-After": String(limit.retryAfterSeconds) },
    );
  }

  const contentLength = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_PAYLOAD_BYTES) {
    return jsonResponse(
      req,
      { error: "Payload excede o limite permitido." },
      413,
    );
  }

  let rawBody: unknown;
  try {
    const rawText = await req.text();
    if (new TextEncoder().encode(rawText).byteLength > MAX_PAYLOAD_BYTES) {
      return jsonResponse(
        req,
        { error: "Payload excede o limite permitido." },
        413,
      );
    }
    rawBody = JSON.parse(rawText);
  } catch {
    return jsonResponse(req, { error: "Corpo JSON malformado." }, 400);
  }

  const validated = validateLessonTutorInput(rawBody);
  if (!validated.ok) {
    return jsonResponse(req, { error: validated.error }, 400);
  }

  const providers = keyCooldowns.orderCandidates(resolveProviderChain());
  if (providers.length === 0) {
    return jsonResponse(
      req,
      { error: "Assistente IA não configurado no servidor." },
      503,
    );
  }

  let lastErrorCode: TutorUpstreamError["code"] = "upstream_error";

  for (const config of providers) {
    try {
      const reply = await callProvider(config, validated.data);
      keyCooldowns.clear(config.slot);
      return jsonResponse(req, { reply }, 200);
    } catch (err) {
      if (err instanceof TutorUpstreamError) {
        lastErrorCode = err.code;
        if (err.code === "rate_limited") {
          keyCooldowns.markRateLimited(config.slot, err.retryAfter);
        } else if (err.code === "auth_error") {
          keyCooldowns.markAuthFailed(config.slot);
        }
      } else {
        lastErrorCode = "upstream_error";
      }
      const httpStatus =
        err instanceof TutorUpstreamError && err.httpStatus !== null
          ? err.httpStatus
          : "na";
      console.error(
        `[lesson-ai-tutor] slot=${config.slot} model=${config.model} status=${httpStatus} code=${lastErrorCode}`,
      );
    }
  }

  if (lastErrorCode === "timeout") {
    return jsonResponse(
      req,
      {
        error:
          "O assistente demorou demais para responder. Tente novamente em instantes.",
      },
      504,
    );
  }

  return jsonResponse(
    req,
    {
      error:
        "Não foi possível gerar a orientação agora. Tente novamente em instantes.",
    },
    502,
  );
});
