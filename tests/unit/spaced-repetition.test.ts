import { describe, expect, it } from "vitest";
import {
  computeNextLessonReview,
  DEFAULT_EASE_FACTOR,
  formatNextReviewLabel,
  MAX_EASE_FACTOR,
  MIN_EASE_FACTOR,
  sortAndFilterDueReviews,
} from "@/modules/learning/spaced-repetition";

describe("spaced-repetition algorithm (SM-2 adaptado)", () => {
  const baseDate = new Date("2026-12-03T12:00:00.000Z");

  it("schedules earlier (+12h) and resets repetitions on failure", () => {
    const result = computeNextLessonReview(
      {
        intervalDays: 6,
        easeFactor: 2.5,
        repetitions: 2,
        lapses: 0,
        reviewsTotal: 2,
        reviewsPassed: 2,
      },
      {
        passed: false,
        hintLevelUsed: 0,
        reviewedAt: baseDate,
      },
    );

    expect(result.quality).toBe(1);
    expect(result.repetitions).toBe(0);
    expect(result.lapses).toBe(1);
    expect(result.intervalDays).toBe(1);
    expect(result.easeFactor).toBe(2.3);
    expect(result.reviewsTotal).toBe(3);
    expect(result.reviewsPassed).toBe(2);
    expect(result.nextReviewAt.toISOString()).toBe("2026-12-04T00:00:00.000Z");
  });

  it("schedules further ahead and increases ease on clean pass (hint 0)", () => {
    const first = computeNextLessonReview(null, {
      passed: true,
      hintLevelUsed: 0,
      reviewedAt: baseDate,
    });

    expect(first.quality).toBe(5);
    expect(first.repetitions).toBe(1);
    expect(first.intervalDays).toBe(2);
    expect(first.easeFactor).toBe(2.6);
    expect(first.nextReviewAt.toISOString()).toBe("2026-12-05T12:00:00.000Z");

    const second = computeNextLessonReview(first, {
      passed: true,
      hintLevelUsed: 0,
      reviewedAt: first.nextReviewAt,
    });

    expect(second.repetitions).toBe(2);
    expect(second.intervalDays).toBe(6);
    expect(second.easeFactor).toBe(2.7);
    expect(second.nextReviewAt.toISOString()).toBe("2026-12-11T12:00:00.000Z");

    const third = computeNextLessonReview(second, {
      passed: true,
      hintLevelUsed: 0,
      reviewedAt: second.nextReviewAt,
    });

    expect(third.repetitions).toBe(3);
    expect(third.intervalDays).toBe(16); // Math.round(6 * 2.7)
    expect(third.easeFactor).toBe(MAX_EASE_FACTOR);
  });

  it("treats hint level 3 pass as weak pass with shorter interval and lower ease", () => {
    const cleanFirst = computeNextLessonReview(null, {
      passed: true,
      hintLevelUsed: 0,
      reviewedAt: baseDate,
    });
    const weakFirst = computeNextLessonReview(null, {
      passed: true,
      hintLevelUsed: 3,
      reviewedAt: baseDate,
    });

    expect(weakFirst.quality).toBe(3);
    expect(weakFirst.intervalDays).toBe(1);
    expect(weakFirst.easeFactor).toBeLessThan(DEFAULT_EASE_FACTOR);
    expect(weakFirst.nextReviewAt.getTime()).toBeLessThan(
      cleanFirst.nextReviewAt.getTime(),
    );

    const weakAfterProgress = computeNextLessonReview(
      {
        intervalDays: 10,
        easeFactor: 2.5,
        repetitions: 3,
        lapses: 0,
        reviewsTotal: 3,
        reviewsPassed: 3,
      },
      {
        passed: true,
        hintLevelUsed: 3,
        reviewedAt: baseDate,
      },
    );

    expect(weakAfterProgress.intervalDays).toBe(12); // Math.round(10 * 1.2)
    expect(weakAfterProgress.easeFactor).toBe(2.36);
    expect(weakAfterProgress.repetitions).toBe(3);
  });

  it("clamps easeFactor to MIN_EASE_FACTOR and MAX_EASE_FACTOR", () => {
    const low = computeNextLessonReview(
      { easeFactor: 1.35, repetitions: 1, intervalDays: 1 },
      { passed: false, hintLevelUsed: 0, reviewedAt: baseDate },
    );
    expect(low.easeFactor).toBe(MIN_EASE_FACTOR);

    const high = computeNextLessonReview(
      { easeFactor: 2.78, repetitions: 2, intervalDays: 6 },
      { passed: true, hintLevelUsed: 0, reviewedAt: baseDate },
    );
    expect(high.easeFactor).toBe(MAX_EASE_FACTOR);
  });

  it("sorts due review queue ascending by next_review_at and excludes future reviews", () => {
    const now = new Date("2026-12-03T12:00:00.000Z");
    const items = [
      { lesson_id: "future", next_review_at: "2026-12-05T12:00:00.000Z" },
      { lesson_id: "due-recent", next_review_at: "2026-12-03T10:00:00.000Z" },
      { lesson_id: "due-oldest", next_review_at: "2026-12-01T08:00:00.000Z" },
      { lesson_id: "due-now", next_review_at: "2026-12-03T12:00:00.000Z" },
    ];

    const due = sortAndFilterDueReviews(items, now, true);
    expect(due.map((i) => i.lesson_id)).toEqual([
      "due-oldest",
      "due-recent",
      "due-now",
    ]);

    const allSorted = sortAndFilterDueReviews(items, now, false);
    expect(allSorted.map((i) => i.lesson_id)).toEqual([
      "due-oldest",
      "due-recent",
      "due-now",
      "future",
    ]);
  });

  it("formats relative review labels deterministically", () => {
    const now = new Date("2026-12-03T12:00:00.000Z");
    expect(formatNextReviewLabel("2026-12-01T12:00:00.000Z", now)).toBe(
      "Atrasada há 2 dias",
    );
    expect(formatNextReviewLabel("2026-12-03T11:30:00.000Z", now)).toBe(
      "Disponível agora",
    );
    expect(formatNextReviewLabel("2026-12-03T20:00:00.000Z", now)).toBe(
      "Em 8h",
    );
    expect(formatNextReviewLabel("2026-12-06T12:00:00.000Z", now)).toBe(
      "Em 3 dias",
    );
  });
});
