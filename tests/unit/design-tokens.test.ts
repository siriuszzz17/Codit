import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const STATUS_COLOR = /\b(?:bg|text|border|ring|divide)-(?:red|rose|emerald|green|amber|yellow)-\d+/;

// Aliases legados removidos do @theme: `text-muted` pintava --text-secondary,
// e não --text-muted. Toda cor usa os tokens semânticos var(--*) (DESIGN.md §2).
const LEGACY_ALIASES = [
  "background",
  "foreground",
  "surface",
  "surface-elevated",
  "surface-muted",
  "border",
  "muted",
  "accent",
  "accent-strong",
  "accent-foreground",
  "signal",
];
const LEGACY_PREFIXES =
  "bg|text|border|border-[trblxy]|ring|ring-offset|from|via|to|fill|stroke|divide|outline|decoration|placeholder|caret|shadow|accent";
const LEGACY_CLASS = new RegExp(
  `(?<![\\w\\-\\[/])(?:[a-z\\-]+:)*(?:${LEGACY_PREFIXES})-(?:${LEGACY_ALIASES.join("|")})(?:/\\d+)?(?![\\w\\-])`,
);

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

  it("não usa os aliases legados (text-muted, bg-surface-muted, bg-accent...)", () => {
    const offenders: string[] = [];
    for (const base of ["src/components", "src/app"]) {
      for (const file of walk(join(ROOT, base))) {
        const rel = relative(ROOT, file).replaceAll("\\", "/");
        const lines = readFileSync(file, "utf8").split(/\r?\n/);
        lines.forEach((line, index) => {
          if (LEGACY_CLASS.test(line)) offenders.push(`${rel}:${index + 1}`);
        });
      }
    }
    expect(offenders).toEqual([]);
  });

  it("o @theme não registra mais os aliases legados", () => {
    const css = readFileSync(join(ROOT, "src/app/globals.css"), "utf8");
    for (const alias of LEGACY_ALIASES) {
      expect(css).not.toMatch(new RegExp(`--color-${alias}:`));
    }
  });
});
