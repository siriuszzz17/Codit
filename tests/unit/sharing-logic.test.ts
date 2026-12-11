import { describe, expect, it } from "vitest";
import { buildHeatmapGrid, heatmapLevel, localDayKey, tzOffsetMinutes } from "@/modules/sharing/heatmap-grid";
import { buildWrappedSlides, isWrappedSeason, wrappedYear } from "@/modules/sharing/year-slides";
import { describeActivity, feedCursor, mergeFeedPages, toggleApplauseOptimistic } from "@/modules/sharing/friend-feed";
import type { FriendActivityFeedRow, YearInReviewRpcResult } from "@/lib/supabase/database.types";

describe("heatmap grid", () => {
  it("maps counts to 5 levels", () => {
    expect([0, 1, 2, 3, 4, 6, 7, 40].map(heatmapLevel)).toEqual([0, 1, 2, 2, 3, 3, 4, 4]);
    expect(heatmapLevel(-1)).toBe(0);
    expect(heatmapLevel(Number.NaN)).toBe(0);
  });

  it("builds 26 columns of 7 days ending today, future days out of range", () => {
    // 2026-12-11 is a Friday
    const grid = buildHeatmapGrid([{ activity_date: "2026-12-11", lessons_count: 3 }, { activity_date: "2026-12-01", lessons_count: 1 }], "2026-12-11");
    expect(grid.weeks).toHaveLength(26);
    expect(grid.weeks.every((w) => w.length === 7)).toBe(true);
    const last = grid.weeks[25]!;
    expect(last[0]?.date).toBe("2026-12-06"); // Sunday
    expect(last[5]?.date).toBe("2026-12-11");
    expect(last[5]).toMatchObject({ count: 3, level: 2, inRange: true });
    expect(last[6]).toMatchObject({ date: "2026-12-12", inRange: false, count: 0 });
    expect(grid.totalLessons).toBe(4);
    expect(grid.activeDays).toBe(2);
  });

  it("ignores rows outside the window and invalid counts", () => {
    const grid = buildHeatmapGrid(
      [{ activity_date: "2020-01-01", lessons_count: 9 }, { activity_date: "2026-12-10", lessons_count: -2 }],
      "2026-12-11",
    );
    expect(grid.totalLessons).toBe(0);
    expect(grid.activeDays).toBe(0);
  });

  it("labels months without overlapping", () => {
    const grid = buildHeatmapGrid([], "2026-12-11");
    for (let i = 1; i < grid.months.length; i += 1) {
      expect(grid.months[i]!.weekIndex - grid.months[i - 1]!.weekIndex).toBeGreaterThanOrEqual(2);
    }
    expect(grid.months.length).toBeGreaterThanOrEqual(5);
  });

  it("derives local day key and tz offset", () => {
    expect(localDayKey(new Date(2026, 11, 5, 23, 59))).toBe("2026-12-05");
    expect(tzOffsetMinutes(new Date())).toBe(-new Date().getTimezoneOffset());
  });
});

const base: YearInReviewRpcResult = {
  year: 2026, lessons_passed: 40, submissions: 90, xp: 1200, active_days: 30, longest_streak: 9,
  top_language: { language: "python", lessons: 25 }, busiest_day: { date: "2026-03-04", submissions: 12 },
  busiest_hour: 21, busiest_weekday: 2,
  toughest_case: { lesson_title: "Loops", lesson_slug: "loops", case_label: "caso 3", failures: 7 },
  certificates: { count: 1, titles: ["Python"] }, exams_passed: 2, duels_won: 3, new_friends: 4,
};

describe("wrapped slides", () => {
  it("season is december and january; year follows", () => {
    expect(isWrappedSeason(new Date(2026, 11, 1))).toBe(true);
    expect(isWrappedSeason(new Date(2027, 0, 31))).toBe(true);
    expect(isWrappedSeason(new Date(2026, 5, 10))).toBe(false);
    expect(wrappedYear(new Date(2027, 0, 15))).toBe(2026);
    expect(wrappedYear(new Date(2026, 11, 15))).toBe(2026);
  });

  it("builds full deck in order", () => {
    const slides = buildWrappedSlides(base);
    expect(slides.map((s) => s.kind)).toEqual(["intro", "lessons", "language", "streak", "rhythm", "toughest", "certificates", "social", "outro"]);
    expect(slides[2]?.value).toBe("Python");
    expect(slides[4]?.value).toBe("21h");
  });

  it("drops slides without data", () => {
    const slides = buildWrappedSlides({
      ...base, top_language: null, longest_streak: 1, busiest_hour: null, busiest_weekday: null,
      toughest_case: null, certificates: null, exams_passed: 0, duels_won: 0, new_friends: 0,
    });
    expect(slides.map((s) => s.kind)).toEqual(["intro", "lessons", "outro"]);
  });

  it("shows an empty deck when there was no activity", () => {
    const slides = buildWrappedSlides({ ...base, lessons_passed: 0, submissions: 0, xp: 0 });
    expect(slides.map((s) => s.id)).toEqual(["intro", "empty"]);
  });
});

const item: FriendActivityFeedRow = {
  event_id: "e1", user_id: "u1", kind: "certificate", payload: { track_title: "Python" },
  created_at: "2026-12-01T10:00:00Z", username: "ana", full_name: "Ana", avatar_url: null, avatar_path: null,
  applause_count: 2, applauded_by_me: false,
};

describe("friend feed", () => {
  it("describes events without PII and falls back", () => {
    expect(describeActivity("certificate", { track_title: "Python" })).toEqual({ key: "friendFeed.event.certificate", params: { track: "Python" } });
    expect(describeActivity("streak_milestone", { days: 30 }).params).toEqual({ days: 30 });
    expect(describeActivity("streak_milestone", {}).key).toBe("friendFeed.event.generic");
    expect(describeActivity("alien", {}).key).toBe("friendFeed.event.generic");
  });

  it("toggles applause optimistically and never goes negative", () => {
    const on = toggleApplauseOptimistic(item);
    expect(on).toMatchObject({ applauded_by_me: true, applause_count: 3 });
    expect(toggleApplauseOptimistic(on)).toMatchObject({ applauded_by_me: false, applause_count: 2 });
    expect(toggleApplauseOptimistic({ ...item, applauded_by_me: true, applause_count: 0 }).applause_count).toBe(0);
  });

  it("paginates by last item and dedupes merged pages", () => {
    expect(feedCursor([])).toBeNull();
    expect(feedCursor([item])).toEqual({ before: item.created_at, beforeId: "e1" });
    expect(mergeFeedPages([item], [item, { ...item, event_id: "e2" }]).map((i) => i.event_id)).toEqual(["e1", "e2"]);
  });
});
