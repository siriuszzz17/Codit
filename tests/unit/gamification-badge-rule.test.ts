import { describe, expect, it } from "vitest";
import {
  BADGE_RULE_KINDS,
  badgeAutoRuleSchema,
  parseBadgeAutoRule,
} from "@/modules/gamification/badge-rule";

describe("badgeAutoRuleSchema", () => {
  it("accepts every supported kind with a positive integer threshold", () => {
    for (const kind of BADGE_RULE_KINDS) {
      expect(badgeAutoRuleSchema.safeParse({ kind, threshold: 5 }).success).toBe(true);
    }
    expect(BADGE_RULE_KINDS).toEqual([
      "lessons_passed",
      "streak",
      "tracks_completed",
      "duels_won",
      "daily_challenges",
      "exams_passed",
    ]);
  });
  it("rejects unknown kinds, bad thresholds and extra keys", () => {
    expect(badgeAutoRuleSchema.safeParse({ kind: "xp", threshold: 5 }).success).toBe(false);
    expect(badgeAutoRuleSchema.safeParse({ kind: "streak", threshold: 0 }).success).toBe(false);
    expect(badgeAutoRuleSchema.safeParse({ kind: "streak", threshold: -1 }).success).toBe(false);
    expect(badgeAutoRuleSchema.safeParse({ kind: "streak", threshold: 1.5 }).success).toBe(false);
    expect(badgeAutoRuleSchema.safeParse({ kind: "streak", threshold: 100001 }).success).toBe(false);
    expect(badgeAutoRuleSchema.safeParse({ kind: "streak", threshold: 3, x: 1 }).success).toBe(false);
    expect(badgeAutoRuleSchema.safeParse({ kind: "streak" }).success).toBe(false);
  });
});

describe("parseBadgeAutoRule", () => {
  it("returns null for empty or invalid stored values", () => {
    expect(parseBadgeAutoRule(null)).toBeNull();
    expect(parseBadgeAutoRule({})).toBeNull();
    expect(parseBadgeAutoRule("nope")).toBeNull();
  });
  it("returns the rule when valid", () => {
    expect(parseBadgeAutoRule({ kind: "duels_won", threshold: 3 })).toEqual({
      kind: "duels_won",
      threshold: 3,
    });
  });
});
