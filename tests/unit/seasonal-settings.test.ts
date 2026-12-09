import { afterEach, describe, expect, it, vi } from "vitest";
import {
  isChristmasSeason,
  isChristmasThemeActive,
  normalizeSeasonalPrefs,
  readChristmasThemeActive,
  seasonalPrefsStore,
  setChristmasThemeEnabled,
} from "@/modules/settings/seasonal-settings";

function stubWindowStorage() {
  const data = new Map<string, string>();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
      removeItem: (key: string) => data.delete(key),
    },
    dispatchEvent: () => true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  });
  return data;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("seasonal-settings", () => {
  it("considera temporada de 1º de dezembro a 6 de janeiro", () => {
    expect(isChristmasSeason(new Date(2026, 11, 1))).toBe(true);
    expect(isChristmasSeason(new Date(2026, 11, 31))).toBe(true);
    expect(isChristmasSeason(new Date(2027, 0, 6))).toBe(true);
    expect(isChristmasSeason(new Date(2027, 0, 7))).toBe(false);
    expect(isChristmasSeason(new Date(2026, 10, 30))).toBe(false);
  });

  it("respeita a escolha explícita acima da temporada", () => {
    const july = new Date(2026, 6, 10);
    const christmas = new Date(2026, 11, 25);
    expect(isChristmasThemeActive({ christmas: "auto" }, christmas)).toBe(true);
    expect(isChristmasThemeActive({ christmas: "auto" }, july)).toBe(false);
    expect(isChristmasThemeActive({ christmas: "on" }, july)).toBe(true);
    expect(isChristmasThemeActive({ christmas: "off" }, christmas)).toBe(false);
  });

  it("grava a escolha do toggle e lê o estado ativo", () => {
    const data = stubWindowStorage();
    const listener = vi.fn();
    const unsubscribe = seasonalPrefsStore.subscribe(listener);

    setChristmasThemeEnabled(false);
    expect(data.get("codit:seasonal-prefs:v1")).toBe('{"christmas":"off"}');
    expect(readChristmasThemeActive()).toBe(false);

    setChristmasThemeEnabled(true);
    expect(readChristmasThemeActive()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    seasonalPrefsStore.reset();
  });

  it("normaliza valores inválidos para auto", () => {
    expect(normalizeSeasonalPrefs(null)).toEqual({ christmas: "auto" });
    expect(normalizeSeasonalPrefs({ christmas: "sempre" })).toEqual({
      christmas: "auto",
    });
    expect(normalizeSeasonalPrefs({ christmas: "off" })).toEqual({
      christmas: "off",
    });
  });
});
