import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  PYODIDE_CDN_BASE,
  PYODIDE_SELF_HOSTED_PATH,
  PYODIDE_VERSION,
  resolvePyodideBase,
} from "@/modules/sandbox/pyodide-runner";
import { PYODIDE_RUNTIME_FILES, shouldSelfHostPyodide } from "../../scripts/copy-pyodide.mjs";

const root = join(__dirname, "..", "..");

describe("Pyodide self-host (build web)", () => {
  it("uses the same-origin copy only when the web build enabled it", () => {
    expect(resolvePyodideBase(true, "https://codit-omega.vercel.app")).toBe(
      `https://codit-omega.vercel.app${PYODIDE_SELF_HOSTED_PATH}`,
    );
    expect(resolvePyodideBase(false, "https://codit-omega.vercel.app")).toBe(PYODIDE_CDN_BASE);
    expect(resolvePyodideBase(true, null)).toBe(PYODIDE_CDN_BASE);
    expect(resolvePyodideBase(true, "tauri://localhost")).toBe(PYODIDE_CDN_BASE);
  });

  it("copies the runtime for every static build (web, desktop, Android) unless opted out", () => {
    expect(shouldSelfHostPyodide({ VERCEL: "1" })).toBe(true);
    expect(shouldSelfHostPyodide({})).toBe(true);
    expect(shouldSelfHostPyodide({ CODIT_SELF_HOST_PYODIDE: "1" })).toBe(true);
    expect(shouldSelfHostPyodide({ CODIT_SELF_HOST_PYODIDE: "0" })).toBe(false);
    expect(resolvePyodideBase(true, "http://tauri.localhost")).toBe(
      `http://tauri.localhost${PYODIDE_SELF_HOSTED_PATH}`,
    );
    expect(resolvePyodideBase(true, "https://localhost")).toBe(
      `https://localhost${PYODIDE_SELF_HOSTED_PATH}`,
    );
    expect(shouldSelfHostPyodide({ VERCEL: "1", CODIT_SELF_HOST_PYODIDE: "0" })).toBe(false);
    expect(shouldSelfHostPyodide({ VERCEL: "1", CODIT_BUILD_TARGET: "server" })).toBe(false);
    expect(PYODIDE_RUNTIME_FILES).toContain("pyodide.asm.wasm");
  });

  it("keeps npm package, CDN base and worker allowlist on the same version", () => {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
      devDependencies: Record<string, string>;
    };
    expect(pkg.devDependencies.pyodide).toBe(PYODIDE_VERSION);
    const worker = readFileSync(join(root, "public/workers/pyodide-runner.worker.js"), "utf8");
    expect(worker).toContain(PYODIDE_CDN_BASE);
    expect(worker).toContain(`\\/pyodide\\/v${PYODIDE_VERSION.replace(/\./g, "\\.")}\\/full\\/`);
  });

  it("serves the copy with CORS for the opaque Pyodide iframe", () => {
    const vercel = JSON.parse(readFileSync(join(root, "vercel.json"), "utf8")) as {
      headers: { source: string; headers: { key: string; value: string }[] }[];
    };
    const rule = vercel.headers.find((entry) => entry.source === "/pyodide/(.*)");
    expect(rule?.headers).toContainEqual({ key: "Access-Control-Allow-Origin", value: "*" });
  });
});
