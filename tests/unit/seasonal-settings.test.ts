import { describe, expect, it } from "vitest";
import {
  isChristmasSeason,
  isChristmasThemeActive,
  normalizeSeasonalPrefs,
} from "@/modules/settings/seasonal-settings";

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
