import { describe, expect, it } from "vitest";
import { LANGUAGE_CATALOG } from "@/modules/sandbox/language-catalog";
import {
  buildSandboxedPreviewDocument,
  buildSandboxTranspileErrorDocument,
} from "@/modules/sandbox/sandbox-runner";
import {
  transpileReactJsx,
  transpileTypeScript,
  TS_TRANSPILE_MAX_SOURCE_BYTES,
} from "@/modules/sandbox/typescript-runner";

describe("typescript-runner (Sucrase on-demand)", () => {
  it("transpila o starterCode de TypeScript removendo tipos e preservando lógica", async () => {
    const result = await transpileTypeScript(LANGUAGE_CATALOG.typescript.starterCode);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.code).not.toContain("interface ProjetoCodit");
    expect(result.code).toContain("function formatarResumo(projeto)");
    expect(result.code).toContain("console.log(");

    const html = buildSandboxedPreviewDocument("typescript", result.code, "run-ts-1");
    expect(html).toContain('<span class="badge">TS</span>');
    expect(html).toContain("default-src 'none'");
  });

  it("retorna erro formatado para sintaxe TypeScript inválida", async () => {
    const result = await transpileTypeScript("const x: number = ;");
    expect(result.ok).toBe(false);
    if (result.ok) return;

    expect(result.error.length).toBeGreaterThan(0);
    const errDoc = buildSandboxTranspileErrorDocument("TypeScript", result.error, "run-err");
    expect(errDoc).toContain("Erro ao transpilar TypeScript");
  });

  it("bloqueia código acima do limite máximo de bytes", async () => {
    const huge = "const a = 1;\n".repeat(Math.ceil(TS_TRANSPILE_MAX_SOURCE_BYTES / 10));
    const result = await transpileTypeScript(huge);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("excede o limite");
  });

  it("transpila o starterCode de React JSX com pragma __CoditReact e mount automático", async () => {
    const result = await transpileReactJsx(LANGUAGE_CATALOG.react.starterCode);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.code).toContain("const { useState } = __CoditReact;");
    expect(result.code).toContain("__CoditReact.createElement");
    expect(result.code).toContain("__CoditReact.mount(ContadorCodit)");

    const html = buildSandboxedPreviewDocument("react", result.code, "run-jsx-1");
    expect(html).toContain("window.__CoditReact");
    expect(html).toContain("codit-react-root");
  });
});
