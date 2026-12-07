// Origens aceitas por todas as Edge Functions do Codit. Origens extras (por
// exemplo, previews) entram por CORS_ALLOWED_ORIGINS, separadas por vírgula.
export const ALLOWED_CORS_ORIGINS = new Set<string>([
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

export const DEFAULT_CORS_ORIGIN = "https://codit-omega.vercel.app";

export function resolveCorsOrigin(req?: Request): string {
  const extra = (Deno.env.get("CORS_ALLOWED_ORIGINS") ?? "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
  const origin = req?.headers.get("origin")?.trim() ?? "";
  if (origin && (ALLOWED_CORS_ORIGINS.has(origin) || extra.includes(origin))) {
    return origin;
  }
  return DEFAULT_CORS_ORIGIN;
}

export function buildSharedCorsHeaders(
  req?: Request,
  extraAllowedHeaders: string[] = [],
): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": resolveCorsOrigin(req),
    Vary: "Origin",
    "Access-Control-Allow-Headers": [
      "authorization",
      "x-client-info",
      "apikey",
      "content-type",
      ...extraAllowedHeaders,
    ].join(", "),
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}
