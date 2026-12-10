import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildCsp, DEFAULT_SANDBOX_ORIGIN, PYODIDE_CDN, resolveSandboxOriginForCsp } from "../../csp.config.mjs";
import { resolveSandboxOrigin } from "@/modules/sandbox/sandbox-origin";
import { CSP_FILES, expectedCsps, renderAndroid, renderTauri, renderVercel } from "../../scripts/sync-csp.mjs";

const read = (file: string) => readFileSync(file, "utf8").replace(/\r\n/g, "\n");

describe("CSP fonte única (PLAT-01)", () => {
  const csps = expectedCsps({} as unknown as NodeJS.ProcessEnv);

  it("vercel.json, tauri.conf.json e MainActivity.java batem com csp.config.mjs", () => {
    const files = CSP_FILES as Record<"vercel" | "tauri" | "android", string>;
    expect(renderVercel(read(files.vercel), csps)).toBe(read(files.vercel));
    expect(renderTauri(read(files.tauri), csps)).toBe(read(files.tauri));
    expect(renderAndroid(read(files.android), csps)).toBe(read(files.android));
  });

  it("web (Vercel) não depende do CDN do Pyodide; desktop e Android sim", () => {
    expect(csps.web).not.toContain(PYODIDE_CDN);
    expect(csps.tauri).toContain(PYODIDE_CDN);
    expect(csps.android).toContain(PYODIDE_CDN);
  });

  it("usa o host publicado do sandbox por padrão e libera só ele em frame-src", () => {
    expect(DEFAULT_SANDBOX_ORIGIN).toBe("https://codit-sandbox.vercel.app");
    expect(csps.web).toContain(`frame-src 'self' ${DEFAULT_SANDBOX_ORIGIN}`);
    expect(csps.android).toContain(`frame-src 'self' ${DEFAULT_SANDBOX_ORIGIN}`);
    const off = expectedCsps({ NEXT_PUBLIC_SANDBOX_ORIGIN: "off" } as unknown as NodeJS.ProcessEnv);
    expect(off.web).not.toContain("frame-src");
    const withSandbox = buildCsp({ target: "web", sandboxOrigin: "https://sandbox.codit.test" });
    expect(withSandbox).toContain("frame-src 'self' https://sandbox.codit.test");
  });

  it("o cliente resolve a mesma origem que a CSP libera", () => {
    expect(resolveSandboxOrigin(undefined)).toBe(resolveSandboxOriginForCsp());
    for (const raw of ["off", "", "https://sandbox.codit.test/x", "http://evil.test"]) {
      expect(resolveSandboxOrigin(raw)).toBe(resolveSandboxOriginForCsp(raw));
    }
  });

  it("o Tauri mantém script-src sem hashes (desktop não testado no modo estrito)", () => {
    const tauri = JSON.parse(read((CSP_FILES as Record<"vercel" | "tauri" | "android", string>).tauri));
    expect(tauri.app.security.dangerousDisableAssetCspModification).toEqual(["script-src", "style-src"]);
  });

  it("next.config.ts usa a mesma fonte", () => {
    const nextConfig = read(path.resolve(__dirname, "../../next.config.ts"));
    expect(nextConfig).toContain('from "./csp.config.mjs"');
  });
});

describe("CSP estrita com hashes (SEC-02)", () => {
  it("só liga com CODIT_STRICT_CSP=1 e origem do sandbox", async () => {
    const { shouldApplyStrictCsp } = await import("../../scripts/csp-hash-inline.mjs");
    expect(shouldApplyStrictCsp({} as unknown as NodeJS.ProcessEnv)).toBe(false);
    expect(
      shouldApplyStrictCsp({ CODIT_STRICT_CSP: "1", NEXT_PUBLIC_SANDBOX_ORIGIN: "off" } as unknown as NodeJS.ProcessEnv),
    ).toBe(false);
    expect(shouldApplyStrictCsp({ CODIT_STRICT_CSP: "1" } as unknown as NodeJS.ProcessEnv)).toBe(true);
    expect(
      shouldApplyStrictCsp({
        CODIT_STRICT_CSP: "1",
        NEXT_PUBLIC_SANDBOX_ORIGIN: "https://sandbox.codit.test",
      } as unknown as NodeJS.ProcessEnv),
    ).toBe(true);
  });

  it("injeta meta CSP com o hash de cada script inline e sem unsafe-inline", async () => {
    const { injectStrictCspMeta } = await import("../../scripts/csp-hash-inline.mjs");
    const html =
      '<html><head><title>x</title></head><body><script>self.a=1</script><script src="/x.js"></script></body></html>';
    const out = injectStrictCspMeta(html);
    expect(out).toMatch(/<head><meta http-equiv="Content-Security-Policy" data-codit-strict-csp content="script-src 'self' 'wasm-unsafe-eval' blob: 'sha256-[^']+'">/);
    expect(out).not.toContain("unsafe-inline");
    expect(injectStrictCspMeta(out)).toBe(out);
  });
});
