import { describe, expect, it, vi } from "vitest";
import {
  DROPOFF_MIN_SAMPLE,
  filterDropoffByTrack,
  getAdminLessonDropoff,
  lessonDropoffSchema,
  listDropoffTracks,
  passRate,
  sortDropoff,
  worstLessonIds,
  type LessonDropoffRow,
} from "@/modules/admin/lesson-dropoff";
import type { CoditSupabaseClient } from "@/lib/supabase/client";

const TRACK_A = "11111111-1111-4111-8111-111111111111";
const TRACK_B = "22222222-2222-4222-8222-222222222222";

function row(n: number, over: Partial<LessonDropoffRow> = {}): LessonDropoffRow {
  return {
    lesson_id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    lesson_title: `Lição ${n}`,
    lesson_order: n,
    track_id: TRACK_A,
    track_title: "JavaScript",
    tried: 10,
    passed: 5,
    median_attempts: 2,
    stopped: 1,
    ...over,
  };
}

describe("passRate", () => {
  it("is passed over tried as a percentage, zero when nobody tried", () => {
    expect(passRate(row(1, { tried: 8, passed: 2 }))).toBe(25);
    expect(passRate(row(1, { tried: 0, passed: 0 }))).toBe(0);
  });
});

describe("worstLessonIds", () => {
  it("takes the 10 lowest pass rates among lessons with enough attempts", () => {
    const rows = Array.from({ length: 14 }, (_, i) => row(i + 1, { tried: 10, passed: i }));
    rows.push(row(99, { tried: DROPOFF_MIN_SAMPLE - 1, passed: 0 }));
    const worst = worstLessonIds(rows);
    expect(worst.size).toBe(10);
    expect(worst.has(rows[0]!.lesson_id)).toBe(true);
    expect(worst.has(rows[9]!.lesson_id)).toBe(true);
    expect(worst.has(rows[10]!.lesson_id)).toBe(false);
    expect(worst.has(rows[14]!.lesson_id)).toBe(false);
  });
});

describe("sortDropoff", () => {
  const rows = [
    row(1, { tried: 10, passed: 9, stopped: 0 }),
    row(2, { tried: 20, passed: 2, stopped: 7 }),
    row(3, { tried: 5, passed: 1, stopped: 2 }),
  ];
  it("sorts by the chosen column and direction without mutating", () => {
    expect(sortDropoff(rows, "pass_rate", "asc").map((r) => r.lesson_order)).toEqual([2, 3, 1]);
    expect(sortDropoff(rows, "tried", "desc").map((r) => r.lesson_order)).toEqual([2, 1, 3]);
    expect(sortDropoff(rows, "stopped", "desc").map((r) => r.lesson_order)).toEqual([2, 3, 1]);
    expect(sortDropoff(rows, "lesson", "asc").map((r) => r.lesson_order)).toEqual([1, 2, 3]);
    expect(rows.map((r) => r.lesson_order)).toEqual([1, 2, 3]);
  });
});

describe("track filter", () => {
  const rows = [row(1), row(2, { track_id: TRACK_B, track_title: "Python" }), row(3)];
  it("filters by track and lists distinct tracks", () => {
    expect(filterDropoffByTrack(rows, TRACK_B)).toHaveLength(1);
    expect(filterDropoffByTrack(rows, null)).toHaveLength(3);
    expect(listDropoffTracks(rows)).toEqual([
      { id: TRACK_A, title: "JavaScript" },
      { id: TRACK_B, title: "Python" },
    ]);
  });
});

describe("getAdminLessonDropoff", () => {
  it("validates the RPC payload", () => {
    expect(lessonDropoffSchema.safeParse([row(1)]).success).toBe(true);
    expect(lessonDropoffSchema.safeParse([{ lesson_id: "x" }]).success).toBe(false);
  });
  it("clamps days and maps access errors", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [row(1)], error: null });
    const client = { rpc } as unknown as CoditSupabaseClient;
    await expect(getAdminLessonDropoff(9999, client)).resolves.toHaveLength(1);
    expect(rpc).toHaveBeenCalledWith("admin_lesson_dropoff", { p_days: 365 });
    const denied = {
      rpc: vi.fn().mockResolvedValue({ data: null, error: { code: "42501", message: "x" } }),
    } as unknown as CoditSupabaseClient;
    await expect(getAdminLessonDropoff(30, denied)).rejects.toThrow("Acesso restrito");
  });
});
