import { afterEach, describe, expect, it, vi } from "vitest";
import { isFeatureEnabled, parseFeatureList } from "@/lib/feature-flags";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("feature flags (PROD-01)", () => {
  it("tudo fora da tese começa desligado", () => {
    for (const flag of ["gamePresence", "localTools"] as const) {
      expect(isFeatureEnabled(flag, undefined)).toBe(false);
    }
  });

  it("nameplates e inglês já vêm ligados", () => {
    expect(isFeatureEnabled("nameplates", undefined)).toBe(true);
    expect(isFeatureEnabled("englishLocale", undefined)).toBe(true);
  });

  it("liga pelo build e ignora nomes desconhecidos", () => {
    expect([...parseFeatureList(" localTools, foo ,nameplates")]).toEqual([
      "localTools",
      "nameplates",
    ]);
    expect(isFeatureEnabled("localTools", "localTools")).toBe(true);
    expect(isFeatureEnabled("gamePresence", "localTools")).toBe(false);
  });

  it("aceita override local por navegador", () => {
    vi.stubGlobal("window", {
      localStorage: { getItem: () => "gamePresence" },
    });
    expect(isFeatureEnabled("gamePresence", undefined)).toBe(true);
    expect(isFeatureEnabled("localTools", undefined)).toBe(false);
  });
});
