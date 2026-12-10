import { afterEach, describe, expect, it, vi } from "vitest";
import {
  APPEARANCE_BOOT_SCRIPT,
  APPEARANCE_BOOT_STORAGE_KEY,
} from "@/modules/theme/appearance-boot";
import {
  applyAppearanceToDocument,
  fetchUserAppearance,
  setAppearancePendingSync,
  writeLocalAppearance,
} from "@/modules/theme/appearance-service";
import { DEFAULT_APPEARANCE_PREFS } from "@/modules/theme/appearance-catalog";
import type { CoditSupabaseClient } from "@/lib/supabase/client";

function fakeRoot() {
  const attrs = new Map<string, string>();
  const vars = new Map<string, string>();
  return {
    attrs,
    vars,
    setAttribute: (name: string, value: string) => attrs.set(name, value),
    removeAttribute: (name: string) => attrs.delete(name),
    style: {
      setProperty: (name: string, value: string) => vars.set(name, value),
      removeProperty: (name: string) => vars.delete(name),
    },
  };
}

function stubStorage() {
  const store = new Map<string, string>();
  const localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
  };
  vi.stubGlobal("window", { localStorage });
  vi.stubGlobal("localStorage", localStorage);
  return store;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("boot da aparência (sem pisca ao recarregar)", () => {
  it("o script de boot reaplica no <html> o que o app aplicou", () => {
    const store = stubStorage();
    const prefs = {
      ...DEFAULT_APPEARANCE_PREFS,
      colorMode: "dark" as const,
      accentHex: "#22aa88",
    };
    const applied = fakeRoot();
    applyAppearanceToDocument(prefs, { documentElement: applied } as unknown as Document);
    expect(store.has(APPEARANCE_BOOT_STORAGE_KEY)).toBe(true);

    const booted = fakeRoot();
    vi.stubGlobal("document", { documentElement: booted });
    new Function(APPEARANCE_BOOT_SCRIPT)();

    expect(booted.attrs.get("data-color-mode")).toBe("dark");
    expect(booted.attrs.get("data-accent")).toBe("custom");
    expect([...booted.attrs]).toEqual([...applied.attrs]);
    expect([...booted.vars]).toEqual([...applied.vars]);
  });

  it("ignora snapshot corrompido sem lançar erro", () => {
    const store = stubStorage();
    store.set(APPEARANCE_BOOT_STORAGE_KEY, "{oops");
    const booted = fakeRoot();
    vi.stubGlobal("document", { documentElement: booted });
    expect(() => new Function(APPEARANCE_BOOT_SCRIPT)()).not.toThrow();
    expect(booted.attrs.size).toBe(0);
  });
});

describe("sincronização pendente", () => {
  it("com salvamento pendente, vale o tema local e não o do banco", async () => {
    stubStorage();
    const local = { ...DEFAULT_APPEARANCE_PREFS, colorMode: "light" as const };
    writeLocalAppearance(local, "u1");
    setAppearancePendingSync("u1", true);

    const select = vi.fn();
    const client = {
      from: () => ({ select, update: () => ({ eq: async () => ({ error: null }) }) }),
      auth: { getUser: async () => ({ data: { user: { id: "u1" } }, error: null }) },
    } as unknown as CoditSupabaseClient;

    const result = await fetchUserAppearance({ id: "u1", user_metadata: {} }, client);
    expect(result.colorMode).toBe("light");
    expect(select).not.toHaveBeenCalled();
  });
});
