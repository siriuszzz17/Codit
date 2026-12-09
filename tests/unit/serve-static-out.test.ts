import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  getMimeType,
  loadVercelHeaderRules,
  resolveStaticFilePath,
  resolveVercelHeadersForPath,
} from "../../scripts/serve-static-out.mjs";

describe("serve-static-out", () => {
  let tempDir = "";

  beforeAll(() => {
    tempDir = mkdtempSync(path.join(os.tmpdir(), "codit-static-out-"));
    writeFileSync(path.join(tempDir, "index.html"), "<html>home</html>");
    writeFileSync(path.join(tempDir, "trilhas.html"), "<html>trilhas</html>");
    writeFileSync(path.join(tempDir, "404.html"), "<html>404</html>");
    mkdirSync(path.join(tempDir, "trilhas"), { recursive: true });
    writeFileSync(
      path.join(tempDir, "trilhas", "licao.html"),
      "<html>licao</html>",
    );
    mkdirSync(path.join(tempDir, "projetos"), { recursive: true });
    writeFileSync(
      path.join(tempDir, "projetos", "index.html"),
      "<html>projetos</html>",
    );
  });

  afterAll(() => {
    if (tempDir) {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("mapeia prefetch RSC __next.<a>.<b>.__PAGE__.txt para a pasta do export (UX-19)", () => {
    const nested = path.join(tempDir, "trilhas", "licao", "__next.trilhas", "licao");
    mkdirSync(nested, { recursive: true });
    writeFileSync(path.join(nested, "__PAGE__.txt"), "rsc");
    expect(
      resolveStaticFilePath(tempDir, "/trilhas/licao/__next.trilhas.licao.__PAGE__.txt"),
    ).toEqual({ status: 200, filePath: path.join(nested, "__PAGE__.txt") });
    expect(
      resolveStaticFilePath(tempDir, "/trilhas/__next.trilhas.__PAGE__.txt").status,
    ).toBe(404);
  });

  it("resolve a raiz, rotas limpas .html e subdiretórios index.html", () => {
    expect(resolveStaticFilePath(tempDir, "/")).toEqual({
      status: 200,
      filePath: path.join(tempDir, "index.html"),
    });
    expect(resolveStaticFilePath(tempDir, "/trilhas")).toEqual({
      status: 200,
      filePath: path.join(tempDir, "trilhas.html"),
    });
    expect(resolveStaticFilePath(tempDir, "/trilhas/licao")).toEqual({
      status: 200,
      filePath: path.join(tempDir, "trilhas", "licao.html"),
    });
    expect(resolveStaticFilePath(tempDir, "/projetos")).toEqual({
      status: 200,
      filePath: path.join(tempDir, "projetos", "index.html"),
    });
  });

  it("retorna 404.html para rotas inexistentes", () => {
    expect(resolveStaticFilePath(tempDir, "/rota-inexistente")).toEqual({
      status: 404,
      filePath: path.join(tempDir, "404.html"),
    });
  });

  it("bloqueia path traversal e sequências malformadas", () => {
    expect(resolveStaticFilePath(tempDir, "/../../package.json")).toEqual({
      status: 400,
      filePath: null,
    });
    expect(resolveStaticFilePath(tempDir, "/%2e%2e/%2e%2e/secret")).toEqual({
      status: 400,
      filePath: null,
    });
    expect(resolveStaticFilePath(tempDir, "/%E0%A4%A")).toEqual({
      status: 400,
      filePath: null,
    });
    expect(resolveStaticFilePath(tempDir, "/index.html%00.png")).toEqual({
      status: 400,
      filePath: null,
    });
  });

  it("resolve MIME types esperados para artefatos web e WASM", () => {
    expect(getMimeType("app.html")).toBe("text/html; charset=utf-8");
    expect(getMimeType("bundle.js")).toBe("application/javascript; charset=utf-8");
    expect(getMimeType("pyodide.wasm")).toBe("application/wasm");
    expect(getMimeType("manifest.webmanifest")).toBe(
      "application/manifest+json; charset=utf-8",
    );
    expect(getMimeType("unknown.bin")).toBe("application/octet-stream");
  });

  it("aplica cabeçalhos de segurança e CSP diretamente do vercel.json", () => {
    const rules = loadVercelHeaderRules(path.join(process.cwd(), "vercel.json"));
    expect(rules.length).toBeGreaterThan(0);

    const pageHeaders = resolveVercelHeadersForPath("/projetos", rules, {
      isLocalHttp: true,
    });
    expect(pageHeaders["X-Frame-Options"]).toBe("DENY");
    expect(pageHeaders["Content-Security-Policy"]).toContain("script-src");
    expect(pageHeaders["Content-Security-Policy"]).toContain("blob:");
    expect(pageHeaders["Content-Security-Policy"]).not.toContain(
      "upgrade-insecure-requests",
    );
    expect(pageHeaders["Strict-Transport-Security"]).toBeUndefined();

    const swHeaders = resolveVercelHeadersForPath("/sw.js", rules, {
      isLocalHttp: true,
    });
    expect(swHeaders["Service-Worker-Allowed"]).toBe("/");
    expect(swHeaders["Content-Security-Policy"]).toBe(
      "default-src 'self'; script-src 'self'",
    );
  });
});
