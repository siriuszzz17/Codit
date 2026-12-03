import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildEditorPreferenceConfig } from "@/components/sandbox/sandbox-code-editor";
import { formatCodeWithPrettier } from "@/modules/sandbox/prettier-formatter";
import {
  EDITOR_FONT_SIZES,
  EDITOR_TAB_SIZES,
} from "@/modules/theme/appearance-catalog";
import {
  resolveUserEditorPrefs,
  writeLocalEditorPrefs,
} from "@/modules/theme/appearance-service";

describe("B1: Preferências do editor (fonte, tab, Prettier e persistência)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("mapeia todos os tamanhos de fonte (12/13/14/16px) e tab (2/4) para CSS vars e indentString", () => {
    for (const fontSize of EDITOR_FONT_SIZES) {
      for (const tabSize of EDITOR_TAB_SIZES) {
        const config = buildEditorPreferenceConfig({
          fontSize,
          tabSize,
          lineWrapping: true,
          lineNumbers: false,
        });

        expect(config.fontSizePx).toBe(`${fontSize}px`);
        expect(config.wrapperStyle.fontSize).toBe(`${fontSize}px`);
        expect(
          (config.wrapperStyle as Record<string, string>)[
            "--codit-editor-font-size"
          ],
        ).toBe(`${fontSize}px`);
        expect(config.tabSize).toBe(tabSize);
        expect(config.indentString).toBe(" ".repeat(tabSize));
        expect(config.lineWrapping).toBe(true);
        expect(config.lineNumbers).toBe(false);
      }
    }
  });

  it("remove fontSize fixo 12.5px do tema base do CodeMirror e aplica Prec.high em tabSize/indentUnit", () => {
    const editorSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/sandbox/sandbox-code-editor.tsx"),
      "utf8",
    );

    expect(editorSource).not.toContain('fontSize: "12.5px"');
    expect(editorSource).toContain('fontSize: "var(--codit-editor-font-size, 13px)"');
    expect(editorSource).toContain("Prec.high(EditorState.tabSize.of(");
    expect(editorSource).toContain("Prec.high(indentUnit.of(");
  });

  it("respeita tabWidth 2 e 4 ao formatar código com Prettier", async () => {
    const sampleJs = "function soma(a,b){return a+b;}";
    const formatted2 = await formatCodeWithPrettier(sampleJs, "javascript", {
      tabWidth: 2,
    });
    const formatted4 = await formatCodeWithPrettier(sampleJs, "javascript", {
      tabWidth: 4,
    });

    expect(formatted2).toContain("\n  return a + b;\n");
    expect(formatted4).toContain("\n    return a + b;\n");
  });

  it("preserva preferências salvas localmente para o usuário ao recarregar mesmo com user_metadata desatualizado", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => {
          store.set(key, value);
        },
      },
    });

    const latestLocal = {
      fontSize: 16 as const,
      tabSize: 4 as const,
      lineWrapping: false,
      lineNumbers: true,
    };

    writeLocalEditorPrefs(latestLocal, "user-1");

    const resolved = resolveUserEditorPrefs({
      id: "user-1",
      user_metadata: {
        codit_editor_prefs: {
          fontSize: 12,
          tabSize: 2,
          lineWrapping: true,
          lineNumbers: false,
        },
      },
    });

    expect(resolved).toEqual(latestLocal);
  });
});
