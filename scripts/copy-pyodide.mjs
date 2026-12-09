// Copia o runtime do Pyodide para `public/pyodide/v<versão>/full/` no build web.
// Roda no `prebuild` do `npm run build`, antes do `next build`: a Vercel só
// publica o que o export do Next gera (inclui `public/`), e arquivos escritos em
// `out/` depois do build não chegam ao ar. Só copia quando o build é da Vercel
// (VERCEL=1) ou com CODIT_SELF_HOST_PYODIDE=1; desktop (Tauri) e Android
// continuam baixando do CDN para não inflar instalador/APK em ~14 MB.
// Mesma regra em next.config.ts (NEXT_PUBLIC_PYODIDE_SELF_HOSTED).
import { copyFileSync, mkdirSync, readFileSync, rmSync } from "node:fs";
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
  const publicDir = join(root, "public", "pyodide");
  if (!shouldSelfHostPyodide()) {
    // Tira cópia de um build web anterior para não inflar instalador e APK.
    rmSync(publicDir, { recursive: true, force: true });
    console.log("[copy-pyodide] build não-web: Pyodide continua no CDN.");
    return;
  }
  const source = join(root, "node_modules", "pyodide");
  const { version } = JSON.parse(readFileSync(join(source, "package.json"), "utf8"));
  const target = join(publicDir, `v${version}`, "full");
  mkdirSync(target, { recursive: true });
  for (const file of PYODIDE_RUNTIME_FILES) {
    copyFileSync(join(source, file), join(target, file));
  }
  console.log(`[copy-pyodide] Pyodide ${version} copiado para public/pyodide/v${version}/full/.`);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main();
}
