// Copia o runtime do Pyodide para `out/pyodide/v<versão>/full/` no build web.
// Roda como `postbuild` do `npm run build`. Só copia quando o build é da Vercel
// (VERCEL=1) ou com CODIT_SELF_HOST_PYODIDE=1; desktop (Tauri) e Android
// continuam baixando do CDN para não inflar instalador/APK em ~14 MB.
// Mesma regra em next.config.ts (NEXT_PUBLIC_PYODIDE_SELF_HOSTED).
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

export const PYODIDE_RUNTIME_FILES = [
  "pyodide.js",
  "pyodide.asm.js",
  "pyodide.asm.wasm",
  "python_stdlib.zip",
  "pyodide-lock.json",
];

/** @param {Record<string, string | undefined>} [env] */
export function shouldSelfHostPyodide(env = process.env) {
  if (env.CODIT_BUILD_TARGET === "server") return false;
  const flag = env.CODIT_SELF_HOST_PYODIDE;
  if (flag === "1") return true;
  if (flag === "0") return false;
  return env.VERCEL === "1";
}

function main() {
  if (!shouldSelfHostPyodide()) {
    console.log("[copy-pyodide] build não-web: Pyodide continua no CDN.");
    return;
  }
  const source = join(root, "node_modules", "pyodide");
  const { version } = JSON.parse(readFileSync(join(source, "package.json"), "utf8"));
  const target = join(root, "out", "pyodide", `v${version}`, "full");
  if (!existsSync(join(root, "out"))) {
    throw new Error("[copy-pyodide] out/ não existe; rode após `next build`.");
  }
  mkdirSync(target, { recursive: true });
  for (const file of PYODIDE_RUNTIME_FILES) {
    copyFileSync(join(source, file), join(target, file));
  }
  console.log(`[copy-pyodide] Pyodide ${version} copiado para out/pyodide/v${version}/full/.`);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main();
}
