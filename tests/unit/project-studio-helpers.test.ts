import { describe, expect, it } from "vitest";
import {
  canFormatStudioLanguage,
  formatVersionTimestamp,
  normalizeProjectTag,
  VISIBILITY_OPTIONS,
} from "@/components/account/project-studio/project-studio-types";

describe("project-studio helpers", () => {
  it("exposes all four visibility options", () => {
    expect(VISIBILITY_OPTIONS.map((o) => o.id)).toEqual([
      "private",
      "friends",
      "unlisted",
      "public_portfolio",
    ]);
  });

  it("identifies Prettier-formattable studio languages", () => {
    expect(canFormatStudioLanguage("html_css_js", true)).toBe(true);
    expect(canFormatStudioLanguage("javascript", false)).toBe(true);
    expect(canFormatStudioLanguage("python", false)).toBe(false);
    expect(canFormatStudioLanguage("rust", false)).toBe(false);
  });

  it("normalizes project tags stripping leading hashes, duplicates, and >6 limit", () => {
    expect(normalizeProjectTag("##Frontend  ", [])).toBe("Frontend");
    expect(normalizeProjectTag("frontend", ["Frontend"])).toBeNull();
    expect(normalizeProjectTag("a".repeat(25), [])).toBeNull();
    expect(
      normalizeProjectTag("extra", ["1", "2", "3", "4", "5", "6"]),
    ).toBeNull();
  });

  it("formats version timestamps without throwing on invalid input", () => {
    const formatted = formatVersionTimestamp("2026-12-03T15:30:00.000Z");
    expect(formatted.length).toBeGreaterThan(0);
    expect(formatVersionTimestamp("invalid-date")).toBe("invalid-date");
  });
});
