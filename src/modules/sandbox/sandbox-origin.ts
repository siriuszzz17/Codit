/**
 * Origem separada para o sandbox de código (SEC-02).
 *
 * Sem `NEXT_PUBLIC_SANDBOX_ORIGIN`, o código do aluno roda em `<iframe srcdoc>`,
 * que herda a CSP do app: por isso o app ainda precisa de `'unsafe-inline'`.
 * Com a variável apontando para o host de `sandbox-host/` (outro domínio), o
 * iframe carrega `sandbox-host/index.html` e recebe o documento por
 * `postMessage`; aí o app pode rodar com CSP estrita (sem `'unsafe-inline'`).
 * O iframe continua com `sandbox="allow-scripts"` (origem opaca) nos dois modos.
 */

export const SANDBOX_HOST_PATH = "/";
export const SANDBOX_DOCUMENT_MESSAGE = "__coditSandboxDocument";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

/** Igual a DEFAULT_SANDBOX_ORIGIN em csp.config.mjs (teste csp-sync confere). */
export const DEFAULT_SANDBOX_ORIGIN = "https://codit-sandbox.vercel.app";

/** Sem variável usa o host publicado; `"off"` volta ao `<iframe srcdoc>`. */
export function resolveSandboxOrigin(
  raw: string | undefined = process.env.NEXT_PUBLIC_SANDBOX_ORIGIN,
): string | null {
  const value = (raw ?? DEFAULT_SANDBOX_ORIGIN).trim();
  if (!value || value === "off") return null;
  try {
    const url = new URL(value);
    const isHttps = url.protocol === "https:";
    const isLocalHttp = url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname);
    if (!isHttps && !isLocalHttp) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function isSandboxOriginEnabled(): boolean {
  return resolveSandboxOrigin() !== null;
}

/**
 * Coloca `html` dentro do iframe isolado. Devolve uma função que cancela a
 * entrega pendente (por exemplo, quando o componente desmonta).
 */
export function loadSandboxDocument(
  iframe: HTMLIFrameElement,
  html: string,
  origin: string | null = resolveSandboxOrigin(),
): () => void {
  if (!origin) {
    iframe.srcdoc = html;
    return () => undefined;
  }

  const deliver = () => {
    // O iframe tem origem opaca: `targetOrigin` precisa ser "*". O host só
    // aceita mensagens do `parent` e só a primeira.
    iframe.contentWindow?.postMessage({ [SANDBOX_DOCUMENT_MESSAGE]: html }, "*");
  };
  iframe.addEventListener("load", deliver, { once: true });
  iframe.removeAttribute("srcdoc");
  iframe.src = `${origin}${SANDBOX_HOST_PATH}`;
  return () => iframe.removeEventListener("load", deliver);
}
