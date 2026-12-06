import { describe, expect, it } from "vitest";
import {
  contrastRatio,
  deriveAccent,
  normalizeAccentHex,
} from "@/modules/theme/accent";
import {
  applyAppearanceToDocument,
  normalizeAppearancePrefs,
} from "@/modules/theme/appearance-service";

describe("accent colour", () => {
  it("accepts hex in short or long form and rejects the rest", () => {
    expect(normalizeAccentHex(" #f0a ")).toBe("#FF00AA");
    expect(normalizeAccentHex("5865f2")).toBe("#5865F2");
    for (const bad of ["red", "#12345", "#12345g", "url(x)", "", null]) {
      expect(normalizeAccentHex(bad)).toBeNull();
    }
  });

  it("keeps the accent and its label readable in both modes, even for extremes", () => {
    for (const hex of [
      "#000000",
      "#FFFFFF",
      "#FFFF00",
      "#101040",
      "#5865F2",
      "#808080",
    ]) {
      const { dark, light } = deriveAccent(hex);
      expect(contrastRatio(dark.primary, "#16181D")).toBeGreaterThanOrEqual(
        4.5,
      );
      expect(contrastRatio(light.primary, "#FFFFFF")).toBeGreaterThanOrEqual(
        4.5,
      );
      expect(
        contrastRatio(dark.foreground, dark.primary),
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(light.foreground, light.primary),
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("is stored with the preferences and applied to the document", () => {
    const prefs = normalizeAppearancePrefs({ accentHex: "#5865f2" });
    expect(prefs.accentHex).toBe("#5865F2");
    expect("accentHex" in normalizeAppearancePrefs({ accentHex: "x" })).toBe(
      false,
    );

    const vars = new Map<string, string>();
    const attrs = new Map<string, string>();
    const doc = {
      documentElement: {
        setAttribute: (k: string, v: string) => attrs.set(k, v),
        removeAttribute: (k: string) => attrs.delete(k),
        style: {
          setProperty: (k: string, v: string) => vars.set(k, v),
          removeProperty: (k: string) => vars.delete(k),
        },
      },
    } as unknown as Document;
    applyAppearanceToDocument(prefs, doc);
    expect(attrs.get("data-accent")).toBe("custom");
    expect(vars.get("--user-accent-dark")).toMatch(/^#[0-9A-F]{6}$/);
    applyAppearanceToDocument(normalizeAppearancePrefs({}), doc);
    expect(attrs.has("data-accent")).toBe(false);
    expect(vars.size).toBe(0);
  });
});
