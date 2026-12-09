import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC_DIR = path.resolve(__dirname, "../../src");

function listSourceFiles(dir: string, extensions: readonly string[]): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return listSourceFiles(fullPath, extensions);
    }
    return extensions.some((ext) => entry.name.endsWith(ext)) ? [fullPath] : [];
  });
}

const tsxFiles = listSourceFiles(SRC_DIR, [".tsx"]);
const uiFiles = listSourceFiles(SRC_DIR, [".tsx", ".ts"]).filter(
  (file) => !file.endsWith("database.types.ts"),
);

function relative(file: string): string {
  return path.relative(SRC_DIR, file).replace(/\\/g, "/");
}

describe("design guardrails", () => {
  it("toda superfície bg-code usa codit-code-surface (texto legível nos temas claros)", () => {
    const offenders: string[] = [];
    for (const file of tsxFiles) {
      const source = fs.readFileSync(file, "utf8");
      const matches = source.matchAll(/(\S*)bg-\[var\(--bg-code\)\]/g);
      for (const match of matches) {
        const start = match.index ?? 0;
        const window = source.slice(Math.max(0, start - 40), start);
        if (!window.includes("codit-code-surface")) {
          const line = source.slice(0, start).split("\n").length;
          offenders.push(`${relative(file)}:${line}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("nenhuma instrução de migração/SQL Editor chega à interface", () => {
    const forbidden = [/SQL Editor/, /supabase\/migrations\//, /código 42501/i];
    const offenders: string[] = [];
    for (const file of uiFiles) {
      const source = fs.readFileSync(file, "utf8");
      for (const pattern of forbidden) {
        if (pattern.test(source)) {
          offenders.push(`${relative(file)} ${pattern}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
