import { realpath } from "node:fs/promises";
import path from "node:path";

const isWithin = (root, target) => {
  const relative = path.relative(root, target);
  return (
    relative === "" ||
    (!relative.startsWith("..") && !path.isAbsolute(relative))
  );
};

/** Caminho canônico dentro de `root`, ou null se sair (inclusive por link ou junction). */
export async function resolveInside(root, candidate) {
  if (typeof candidate !== "string" || !candidate || candidate.includes("\0"))
    return null;
  const base = await realpath(root);
  let current = path.resolve(base, candidate);
  const missing = [];
  // Resolve o ancestral existente mais próximo para cobrir arquivos ainda não criados.
  for (;;) {
    try {
      const real = path.join(await realpath(current), ...missing);
      return isWithin(base, real) ? real : null;
    } catch (error) {
      if (error.code !== "ENOENT") return null;
      const parent = path.dirname(current);
      if (parent === current) return null;
      missing.unshift(path.basename(current));
      current = parent;
    }
  }
}
