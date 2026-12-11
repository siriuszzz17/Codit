import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyGlassToDocument,
  DEFAULT_GLASS_PREFS,
  normalizeGlassPrefs,
} from "@/modules/settings/glass-settings";
import { GLASS_BOOT_SCRIPT, GLASS_STORAGE_KEY } from "@/modules/settings/glass-boot";

function fakeRoot() {
  const attrs = new Map<string, string>();
  return {
    attrs,
    setAttribute: (n: string, v: string) => attrs.set(n, v),
    removeAttribute: (n: string) => attrs.delete(n),
  };
}

function boot(stored: string | null) {
  const root = fakeRoot();
  vi.stubGlobal("localStorage", { getItem: () => stored });
  vi.stubGlobal("document", { documentElement: root });
  new Function(GLASS_BOOT_SCRIPT)();
  return root;
}

afterEach(() => vi.unstubAllGlobals());

describe("liquid glass", () => {
  it("vem ligado por padrão e respeita desligar", () => {
    expect(normalizeGlassPrefs(null)).toEqual(DEFAULT_GLASS_PREFS);
    expect(DEFAULT_GLASS_PREFS.enabled).toBe(true);
    expect(normalizeGlassPrefs({ enabled: false }).enabled).toBe(false);
  });

  it("aplica e remove data-glass no <html>", () => {
    const root = fakeRoot();
    const el = root as unknown as HTMLElement;
    applyGlassToDocument({ enabled: true }, el);
    expect(root.attrs.get("data-glass")).toBe("on");
    applyGlassToDocument({ enabled: false }, el);
    expect(root.attrs.has("data-glass")).toBe(false);
  });

  it("o script de boot liga por padrão, respeita desligado e ignora lixo", () => {
    expect(GLASS_STORAGE_KEY).toBe("codit:glass-prefs:v1");
    expect(boot(null).attrs.get("data-glass")).toBe("on");
    expect(boot(JSON.stringify({ enabled: false })).attrs.has("data-glass")).toBe(false);
    expect(boot("{oops").attrs.get("data-glass")).toBe("on");
  });
});
