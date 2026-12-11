import { describe, expect, it } from "vitest";
import { buildDevCardModel, buildStreakModel, buildWrappedShareModel, streakMilestone } from "@/modules/sharing/share-models";
import { PT_BR_DICTIONARY } from "@/modules/i18n/dictionaries/pt-br";
import { EN_DICTIONARY } from "@/modules/i18n/dictionaries/en";

const t = (key: string) => key;

describe("share models", () => {
  it("picks the highest streak milestone", () => {
    expect([0, 6, 7, 29, 30, 99, 100, 500].map(streakMilestone)).toEqual([null, null, 7, 7, 30, 30, 100, 100]);
    expect(streakMilestone(Number.NaN)).toBeNull();
  });

  it("dev card uses the public name, caps chips and never exposes email", () => {
    const model = buildDevCardModel(
      { username: "ana", fullName: " Ana Lima ", xp: 1200, streak: 5, skills: ["a", "b", "c", "d", "e", "f", "g", "h", "i", " "] },
      t,
    );
    expect(model.title).toBe("Ana Lima");
    expect(model.subtitle).toBe("@ana");
    expect(model.chips).toHaveLength(8);
    expect(JSON.stringify(model)).not.toMatch(/[\w.]+@[\w.]+\.[a-z]+/i);
    expect(buildDevCardModel({ username: "ana", xp: 1, streak: 0 }, t).title).toBe("@ana");
  });

  it("streak and wrapped models carry footer handle", () => {
    expect(buildStreakModel({ username: "ana", streak: 31, milestone: 30 }, t).footer).toBe("@ana · codit");
    const wrapped = buildWrappedShareModel(
      { year: 2026, lessons_passed: 4, submissions: 9, xp: 100, active_days: 3, longest_streak: 2,
        top_language: { language: "python", lessons: 3 }, busiest_day: null, busiest_hour: null, busiest_weekday: null,
        toughest_case: null, certificates: { count: 1, titles: ["Python"] }, exams_passed: 0, duels_won: 0, new_friends: 0 },
      "ana", t,
    );
    expect(wrapped.chips).toEqual(["Python", "Python"]);
    expect(wrapped.stats).toHaveLength(3);
  });

  it("every W5 i18n key exists in both dictionaries", () => {
    const pick = (d: Record<string, string>) =>
      Object.keys(d).filter((k) => /^(share|wrapped|friendFeed|heatmap)\./.test(k)).sort();
    const pt = pick(PT_BR_DICTIONARY as Record<string, string>);
    const en = pick(EN_DICTIONARY as unknown as Record<string, string>);
    expect(pt.length).toBeGreaterThan(40);
    expect(en).toEqual(pt);
  });
});
