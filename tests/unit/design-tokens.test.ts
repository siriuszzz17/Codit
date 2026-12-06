import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const STATUS_COLOR = /\b(?:bg|text|border|ring|divide)-(?:red|rose|emerald|green|amber|yellow)-\d+/;

// Superfícies sempre escuras (palco de vídeo, bloco de código): paleta fixa por contrato.
const EXEMPT = new Set([
  "src/components/messaging/code-message-block.tsx",
]);

function walk(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, acc);
    else if (full.endsWith(".tsx")) acc.push(full);
  }
  return acc;
}

describe("design tokens", () => {
  it("uses --status-* tokens instead of Tailwind red/green/amber classes", () => {
    const offenders: string[] = [];
    for (const base of ["src/components", "src/app"]) {
      for (const file of walk(join(ROOT, base))) {
        const rel = relative(ROOT, file).replaceAll("\\", "/");
        if (EXEMPT.has(rel)) continue;
        const lines = readFileSync(file, "utf8").split(/\r?\n/);
        lines.forEach((line, index) => {
          if (STATUS_COLOR.test(line)) offenders.push(`${rel}:${index + 1}`);
        });
      }
    }
    expect(offenders).toEqual([]);
  });
});
