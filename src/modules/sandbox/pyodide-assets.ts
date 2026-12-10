/**
 * Arquivos do runtime Pyodide baixados pelo próprio app (origem normal) e
 * repassados em bytes ao iframe sandbox.
 *
 * O iframe sandbox tem origem opaca, e o navegador não compartilha o cache
 * HTTP com origens opacas: cada iframe novo baixava os ~14 MB de novo. Aqui o
 * download acontece uma vez, fica no Cache Storage (persiste entre sessões) e
 * em memória (reuso instantâneo depois de um tempo limite ou troca de projeto).
 */

/** Arquivos que o boot do Pyodide busca (mesma lista de scripts/copy-pyodide.mjs). */
export const PYODIDE_BOOT_FILES = [
  "pyodide.js",
  "pyodide.asm.js",
  "pyodide.asm.wasm",
  "python_stdlib.zip",
  "pyodide-lock.json",
] as const;

export type PyodideBootFile = (typeof PYODIDE_BOOT_FILES)[number];

export interface PyodideAssetBundle {
  base: string;
  files: Record<PyodideBootFile, ArrayBuffer>;
}

/** Fora do prefixo `codit-`: o service worker apaga esses caches a cada versão. */
export function pyodideCacheName(version: string): string {
  return `pyodide-runtime-v${version}`;
}

const WASM_MAGIC = [0x00, 0x61, 0x73, 0x6d];
const ZIP_MAGIC = [0x50, 0x4b];

function startsWith(bytes: Uint8Array, magic: number[]): boolean {
  return magic.every((value, index) => bytes[index] === value);
}

/**
 * Confere que o arquivo é o que diz ser. Hosts de SPA respondem `index.html`
 * com 200 para caminhos inexistentes; isso não pode ir para o cache.
 */
export function isValidPyodideFile(file: PyodideBootFile, buffer: ArrayBuffer): boolean {
  const bytes = new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 16));
  if (buffer.byteLength < 64) return false;
  if (file === "pyodide.asm.wasm") return startsWith(bytes, WASM_MAGIC);
  if (file === "python_stdlib.zip") return startsWith(bytes, ZIP_MAGIC);
  const head = new TextDecoder().decode(bytes).trimStart();
  return !head.startsWith("<");
}

interface CacheLike {
  match(request: string): Promise<Response | undefined>;
  put(request: string, response: Response): Promise<void>;
}

async function openCache(version: string): Promise<CacheLike | null> {
  try {
    if (typeof caches === "undefined") return null;
    return await caches.open(pyodideCacheName(version));
  } catch {
    // Contexto sem Cache Storage (ex.: navegação privada): fica só em memória.
    return null;
  }
}

async function readFile(
  base: string,
  file: PyodideBootFile,
  cache: CacheLike | null,
  fetchImpl: typeof fetch,
  onNetwork: () => void,
): Promise<ArrayBuffer> {
  const url = `${base}${file}`;
  const cached = await cache?.match(url).catch(() => undefined);
  if (cached) {
    const buffer = await cached.arrayBuffer();
    if (isValidPyodideFile(file, buffer)) return buffer;
  }
  onNetwork();
  const response = await fetchImpl(url, { credentials: "omit" });
  if (!response.ok) {
    throw new Error(`Falha ao baixar ${file} (${response.status}).`);
  }
  const buffer = await response.arrayBuffer();
  if (!isValidPyodideFile(file, buffer)) {
    throw new Error(`Arquivo ${file} inválido.`);
  }
  await cache?.put(url, new Response(buffer.slice(0))).catch(() => undefined);
  return buffer;
}

export interface LoadPyodideAssetsOptions {
  version: string;
  /** Bases em ordem de preferência (cópia local primeiro, CDN depois). */
  bases: string[];
  fetchImpl?: typeof fetch;
  /** Chamado uma vez quando algum arquivo precisa vir da rede. */
  onDownload?: () => void;
}

export async function fetchPyodideAssets(
  options: LoadPyodideAssetsOptions,
): Promise<PyodideAssetBundle> {
  const fetchImpl = options.fetchImpl ?? fetch.bind(globalThis);
  const cache = await openCache(options.version);
  let notified = false;
  const onNetwork = () => {
    if (notified) return;
    notified = true;
    options.onDownload?.();
  };

  let lastError: unknown = null;
  for (const base of [...new Set(options.bases)]) {
    try {
      const buffers = await Promise.all(
        PYODIDE_BOOT_FILES.map((file) => readFile(base, file, cache, fetchImpl, onNetwork)),
      );
      const files = Object.fromEntries(
        PYODIDE_BOOT_FILES.map((file, index) => [file, buffers[index]]),
      ) as Record<PyodideBootFile, ArrayBuffer>;
      return { base, files };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Pyodide indisponível.");
}

let memoized: Promise<PyodideAssetBundle | null> | null = null;
let resolvedBundle: PyodideAssetBundle | null = null;

/**
 * Bundle memoizado para a sessão. Devolve `null` se nada puder ser baixado
 * (o worker então tenta a rede por conta própria, como antes).
 */
export function loadPyodideAssets(options: LoadPyodideAssetsOptions): Promise<PyodideAssetBundle | null> {
  if (!memoized) {
    memoized = fetchPyodideAssets(options)
      .then((bundle) => {
        resolvedBundle = bundle;
        return bundle;
      })
      .catch(() => {
        memoized = null;
        return null;
      });
  }
  return memoized;
}

/** Já está em memória (reaquecer o Python não custa download). */
export function hasPyodideAssetsInMemory(): boolean {
  return resolvedBundle !== null;
}

/** Só para testes. */
export function resetPyodideAssetsForTests(): void {
  memoized = null;
  resolvedBundle = null;
}
