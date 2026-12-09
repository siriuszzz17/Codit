import { afterEach, describe, expect, it, vi } from "vitest";
import { isFeatureEnabled, parseFeatureList } from "@/lib/feature-flags";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("feature flags (PROD-01)", () => {
  it("tudo fora da tese começa desligado", () => {
    for (const flag of ["gamePresence", "nameplates", "chatWallpapers", "localTools"] as const) {
      expect(isFeatureEnabled(flag, undefined)).toBe(false);
    }
  });

  it("liga pelo build e ignora nomes desconhecidos", () => {
    expect([...parseFeatureList(" localTools, foo ,nameplates")]).toEqual([
      "localTools",
      "nameplates",
    ]);
    expect(isFeatureEnabled("localTools", "localTools")).toBe(true);
    expect(isFeatureEnabled("nameplates", "localTools")).toBe(false);
  });

  it("aceita override local por navegador", () => {
    vi.stubGlobal("window", {
      localStorage: { getItem: () => "chatWallpapers" },
    });
    expect(isFeatureEnabled("chatWallpapers", undefined)).toBe(true);
    expect(isFeatureEnabled("localTools", undefined)).toBe(false);
  });
});
