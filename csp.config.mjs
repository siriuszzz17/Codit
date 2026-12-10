// Fonte única da Content-Security-Policy do Codit (PLAT-01).
//
// Gera a CSP dos 5 pontos que antes eram copiados à mão:
//   - next.config.ts (dev e build servidor) importa daqui;
//   - vercel.json, src-tauri/tauri.conf.json e MainActivity.java são escritos
//     por `npm run csp:sync` (scripts/sync-csp.mjs);
//   - scripts/serve-static-out.mjs lê o vercel.json gerado.
// O teste tests/unit/csp-sync.test.ts falha se algum arquivo divergir.
//
// Para mudar a CSP: edite este arquivo e rode `npm run csp:sync`.

export const SUPABASE_ORIGIN = "https://yirtthdqdttxufoxvvml.supabase.co";
export const SUPABASE_WS_ORIGIN = "wss://yirtthdqdttxufoxvvml.supabase.co";
export const PYODIDE_CDN = "https://cdn.jsdelivr.net/pyodide/v0.27.4/full/";
const GITHUB_UPDATER_ORIGINS = [
  "https://github.com",
  "https://release-assets.githubusercontent.com",
  "https://objects.githubusercontent.com",
];
const REMOTE_IMAGES = [
  SUPABASE_ORIGIN,
  "https://*.googleusercontent.com",
  "https://*.giphy.com",
  "https://media.tenor.com",
  "https://c.tenor.com",
  "https://avatars.githubusercontent.com",
];
const TAURI_ASSET = ["asset:", "http://asset.localhost", "https://asset.localhost"];
const TAURI_IPC = ["ipc:", "http://ipc.localhost", "https://ipc.localhost"];
const TAURI_DEV_SERVER = "http://localhost:3000";

/**
 * Host publicado de sandbox-host/ (projeto Vercel codit-sandbox). Fica no
 * código, e não só no ambiente, para que web, Android, desktop, CI e os
 * arquivos gerados por csp:sync usem sempre a mesma origem.
 * Igual a DEFAULT_SANDBOX_ORIGIN em src/modules/sandbox/sandbox-origin.ts.
 */
export const DEFAULT_SANDBOX_ORIGIN = "https://codit-sandbox.vercel.app";

/**
 * Origem do host do sandbox (SEC-02). Mesma validação de
 * src/modules/sandbox/sandbox-origin.ts. Sem variável usa
 * DEFAULT_SANDBOX_ORIGIN; "off" volta ao modo <iframe srcdoc>.
 * @param {string | undefined} [raw]
 * @returns {string | null}
 */
export function resolveSandboxOriginForCsp(raw = process.env.NEXT_PUBLIC_SANDBOX_ORIGIN) {
  const value = (raw ?? DEFAULT_SANDBOX_ORIGIN).trim();
  if (!value || value === "off") return null;
  try {
    const url = new URL(value);
    if (url.protocol === "https:") return url.origin;
    if (url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)) {
      return url.origin;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * @typedef {"web" | "tauri" | "android"} CspTarget
 * @param {{ target: CspTarget; dev?: boolean; sandboxOrigin?: string | null; pyodideCdn?: boolean }} options
 * @returns {string}
 */
export function buildCsp({
  target,
  dev = false,
  sandboxOrigin = null,
  pyodideCdn = target !== "web",
}) {
  const isTauri = target === "tauri";
  const isWeb = target === "web";
  // A Vercel serve o Pyodide do próprio domínio (scripts/copy-pyodide.mjs);
  // desktop, Android e o `next dev` baixam do CDN.
  const pyodide = pyodideCdn ? [PYODIDE_CDN] : [];
  const tauriDev = isTauri && dev ? [TAURI_DEV_SERVER] : [];

  const scriptSrc = [
    "'self'",
    "'unsafe-inline'",
    ...(dev ? ["'unsafe-eval'"] : []),
    "'wasm-unsafe-eval'",
    "blob:",
    ...pyodide,
    ...tauriDev,
  ];
  const connectSrc = [
    "'self'",
    ...(isTauri ? TAURI_IPC : []),
    ...(isTauri && dev ? [TAURI_DEV_SERVER, "ws://localhost:3000"] : []),
    SUPABASE_ORIGIN,
    SUPABASE_WS_ORIGIN,
    ...pyodide,
    ...(isWeb ? [] : isTauri && dev ? GITHUB_UPDATER_ORIGINS : ["https://api.github.com", ...GITHUB_UPDATER_ORIGINS]),
    ...(isWeb && dev ? ["ws:", "wss:"] : []),
  ];

  const directives = [
    "default-src 'self'",
    `script-src ${scriptSrc.join(" ")}`,
    "worker-src 'self' blob:",
    `style-src 'self' 'unsafe-inline'${isTauri && dev ? ` ${TAURI_DEV_SERVER}` : ""}`,
    `img-src ${["'self'", "data:", "blob:", ...(isTauri ? TAURI_ASSET : []), ...tauriDev, ...REMOTE_IMAGES].join(" ")}`,
    `font-src 'self' data:${isTauri && dev ? ` ${TAURI_DEV_SERVER}` : ""}`,
    `media-src 'self' blob: ${SUPABASE_ORIGIN}`,
    `connect-src ${connectSrc.join(" ")}`,
    ...(sandboxOrigin ? [`frame-src 'self' ${sandboxOrigin}`] : []),
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    // frame-ancestors não vale no WebView do Android (sem cabeçalho de página).
    ...(target === "android" ? [] : ["frame-ancestors 'none'"]),
    ...(isWeb && !dev ? ["upgrade-insecure-requests"] : []),
  ];
  return directives.join("; ");
}

/** CSP do service worker (`/sw.js`). */
export const SERVICE_WORKER_CSP = "default-src 'self'; script-src 'self'";
