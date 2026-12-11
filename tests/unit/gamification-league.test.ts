import { describe, expect, it } from "vitest";
import {
  LEAGUE_GROUP_SIZE,
  LEAGUE_TIERS,
  leagueWeekStart,
  leagueZoneCount,
  leagueZoneFor,
  nextLeagueTier,
} from "@/modules/gamification/league";

describe("leagueWeekStart", () => {
  it("returns the Monday 00:00 UTC of the week", () => {
    expect(leagueWeekStart(new Date("2026-12-11T15:00:00Z"))).toBe("2026-12-07");
    expect(leagueWeekStart(new Date("2026-12-07T00:00:00Z"))).toBe("2026-12-07");
    expect(leagueWeekStart(new Date("2026-12-13T23:59:59Z"))).toBe("2026-12-07");
    expect(leagueWeekStart(new Date("2026-12-14T00:00:00Z"))).toBe("2026-12-14");
  });
});

describe("tiers", () => {
  it("has five tiers from Bronze to Diamond and a 20 member cap", () => {
    expect(LEAGUE_TIERS).toEqual(["bronze", "silver", "gold", "sapphire", "diamond"]);
    expect(LEAGUE_GROUP_SIZE).toBe(20);
  });
});

describe("leagueZoneCount", () => {
  it("is 5 for a full group and proportional for small ones", () => {
    expect(leagueZoneCount(20)).toBe(5);
    expect(leagueZoneCount(12)).toBe(3);
    expect(leagueZoneCount(8)).toBe(2);
    expect(leagueZoneCount(4)).toBe(1);
    expect(leagueZoneCount(3)).toBe(0);
    expect(leagueZoneCount(0)).toBe(0);
  });
});

describe("nextLeagueTier", () => {
  it("promotes the top five of a full group with xp", () => {
    expect(nextLeagueTier("bronze", 1, 20, 100)).toEqual({ tier: "silver", outcome: "promoted" });
    expect(nextLeagueTier("bronze", 5, 20, 10)).toEqual({ tier: "silver", outcome: "promoted" });
    expect(nextLeagueTier("bronze", 6, 20, 10)).toEqual({ tier: "bronze", outcome: "stayed" });
  });
  it("demotes the last five but never below Bronze", () => {
    expect(nextLeagueTier("gold", 16, 20, 0)).toEqual({ tier: "silver", outcome: "demoted" });
    expect(nextLeagueTier("gold", 15, 20, 0)).toEqual({ tier: "gold", outcome: "stayed" });
    expect(nextLeagueTier("bronze", 20, 20, 0)).toEqual({ tier: "bronze", outcome: "stayed" });
  });
  it("never promotes past Diamond", () => {
    expect(nextLeagueTier("diamond", 1, 20, 500)).toEqual({ tier: "diamond", outcome: "stayed" });
  });
  it("does not promote someone with zero xp", () => {
    expect(nextLeagueTier("bronze", 1, 2, 0)).toEqual({ tier: "bronze", outcome: "stayed" });
    expect(nextLeagueTier("bronze", 1, 8, 0)).toEqual({ tier: "bronze", outcome: "stayed" });
  });
  it("scales the zones in a small group", () => {
    expect(nextLeagueTier("silver", 2, 8, 30)).toEqual({ tier: "gold", outcome: "promoted" });
    expect(nextLeagueTier("silver", 3, 8, 30)).toEqual({ tier: "silver", outcome: "stayed" });
    expect(nextLeagueTier("silver", 7, 8, 0)).toEqual({ tier: "bronze", outcome: "demoted" });
  });
  it("keeps everyone in a group too small to have zones", () => {
    expect(nextLeagueTier("silver", 1, 3, 90)).toEqual({ tier: "silver", outcome: "stayed" });
    expect(nextLeagueTier("silver", 3, 3, 0)).toEqual({ tier: "silver", outcome: "stayed" });
  });
});

describe("leagueZoneFor", () => {
  it("labels the live ranking zones for the current week", () => {
    expect(leagueZoneFor("bronze", 1, 20)).toBe("promotion");
    expect(leagueZoneFor("bronze", 10, 20)).toBe("safe");
    expect(leagueZoneFor("bronze", 20, 20)).toBe("safe");
    expect(leagueZoneFor("silver", 20, 20)).toBe("demotion");
    expect(leagueZoneFor("diamond", 1, 20)).toBe("safe");
    expect(leagueZoneFor("silver", 1, 3)).toBe("safe");
  });
});
