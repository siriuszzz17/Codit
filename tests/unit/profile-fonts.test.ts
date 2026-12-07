import { describe, expect, it } from "vitest";
import {
  clampBackgroundOpacity,
  computeProfileContentScrimOpacity,
  getProfileFontMeta,
  isValidProfileFont,
  PROFILE_FONT_IDS,
  PROFILE_FONTS,
} from "@/modules/profiles/profile-fonts";

describe("profile-fonts", () => {
  it("exposes 19 curated self-hosted fonts covering sans, serif, mono, and handwriting", () => {
    expect(PROFILE_FONT_IDS.length).toBe(19);
    const categories = new Set(
      PROFILE_FONT_IDS.map((id) => PROFILE_FONTS[id].category),
    );
    expect(categories).toEqual(new Set(["sans", "serif", "mono", "handwriting"]));
  });

  it("validates closed font list and falls back to default", () => {
    expect(isValidProfileFont("lora")).toBe(true);
    expect(isValidProfileFont("caveat")).toBe(true);
    expect(isValidProfileFont("comic_sans")).toBe(false);
    expect(isValidProfileFont(null)).toBe(false);

    expect(getProfileFontMeta("fira_code").id).toBe("fira_code");
    expect(getProfileFontMeta("unknown_font").id).toBe("default");
    expect(getProfileFontMeta(undefined).id).toBe("default");
  });

  it("clamps background opacity strictly between 0 and 1", () => {
    expect(clampBackgroundOpacity(-0.5)).toBe(0);
    expect(clampBackgroundOpacity(1.8)).toBe(1);
    expect(clampBackgroundOpacity(0.456)).toBe(0.46);
    expect(clampBackgroundOpacity("0.7")).toBe(0.7);
    expect(clampBackgroundOpacity("invalid", 0.3)).toBe(0.3);
  });

  it("guarantees a minimum opaque content scrim (>= 0.80) even at opacity 1.0", () => {
    expect(computeProfileContentScrimOpacity(1, false)).toBe(1);
    expect(computeProfileContentScrimOpacity(0, true)).toBe(0.96);
    expect(computeProfileContentScrimOpacity(0.5, true)).toBe(0.88);
    expect(computeProfileContentScrimOpacity(1, true)).toBe(0.8);
    expect(computeProfileContentScrimOpacity(1, true)).toBeGreaterThanOrEqual(0.8);
  });
});
