/**
 * Supabase Edge Function: turn-credentials
 * Devolve iceServers (STUN + TURN) com credenciais temporárias da Cloudflare
 * para usuários autenticados.
 *
 * Segredos (Supabase Secrets):
 *   - CLOUDFLARE_TURN_KEY_ID
 *   - CLOUDFLARE_TURN_KEY_API_TOKEN
 *   - SUPABASE_URL e SUPABASE_ANON_KEY (automáticos no Supabase)
 */

const CREDENTIAL_TTL_SECONDS = 4 * 60 * 60;
const AUTH_TIMEOUT_MS = 5_000;
const TURN_PROVIDER_TIMEOUT_MS = 8_000;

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

function resolveCorsOrigin(req: Request): string {
  const extra = (Deno.env.get("CORS_ALLOWED_ORIGINS") ?? "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
  const origin = req.headers.get("origin")?.trim() ?? "";
  if (origin && (ALLOWED_CORS_ORIGINS.has(origin) || extra.includes(origin))) {
    return origin;
  }
  return "https://codit-omega.vercel.app";
}

function buildCorsHeaders(req: Request): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": resolveCorsOrigin(req),
    Vary: "Origin",
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}

function jsonResponse(req: Request, status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...buildCorsHeaders(req),
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

interface CloudflareIceServer {
  urls: string | string[];
  username?: string;
  credential?: string;
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: buildCorsHeaders(req) });
  }
  if (req.method !== "POST") {
    return jsonResponse(req, 405, { error: "method_not_allowed" });
  }

  // Só usuário logado: a anon key sozinha não pode gerar credencial TURN.
  const authorization = req.headers.get("authorization") ?? "";
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!authorization.startsWith("Bearer ") || !supabaseUrl || !anonKey) {
    return jsonResponse(req, 401, { error: "unauthorized" });
  }
  const authController = new AbortController();
  const authTimer = setTimeout(() => authController.abort(), AUTH_TIMEOUT_MS);
  try {
    const userResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { Authorization: authorization, apikey: anonKey },
      signal: authController.signal,
    });
    if (!userResponse.ok) {
      return jsonResponse(req, 401, { error: "unauthorized" });
    }
  } catch {
    return jsonResponse(req, 503, { error: "auth_unavailable" });
  } finally {
    clearTimeout(authTimer);
  }

  const keyId = Deno.env.get("CLOUDFLARE_TURN_KEY_ID");
  const apiToken = Deno.env.get("CLOUDFLARE_TURN_KEY_API_TOKEN");
  if (!keyId || !apiToken) {
    return jsonResponse(req, 503, { error: "turn_not_configured" });
  }

  const cfController = new AbortController();
  const cfTimer = setTimeout(() => cfController.abort(), TURN_PROVIDER_TIMEOUT_MS);
  let payload: { iceServers?: CloudflareIceServer[] };
  try {
    const cfResponse = await fetch(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ttl: CREDENTIAL_TTL_SECONDS }),
        signal: cfController.signal,
      },
    );
    if (!cfResponse.ok) {
      return jsonResponse(req, 502, { error: "turn_provider_error" });
    }
    payload = (await cfResponse.json()) as {
      iceServers?: CloudflareIceServer[];
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return jsonResponse(req, 504, { error: "turn_provider_timeout" });
    }
    return jsonResponse(req, 502, { error: "turn_provider_error" });
  } finally {
    clearTimeout(cfTimer);
  }

  // Porta 53 é bloqueada pelos navegadores e só atrasa o ICE.
  const iceServers = (payload.iceServers ?? [])
    .map((server) => ({
      ...server,
      urls: (Array.isArray(server.urls) ? server.urls : [server.urls]).filter(
        (url) => !/:53(\?|$)/.test(url),
      ),
    }))
    .filter((server) => server.urls.length > 0);

  return jsonResponse(req, 200, { iceServers });
});
