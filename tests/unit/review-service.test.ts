import { describe, expect, it, vi } from "vitest";
import type { CoditSupabaseClient } from "@/lib/supabase/client";
import type {
  LearningRetentionAnalyticsRow,
  LessonReviewRow,
} from "@/lib/supabase/database.types";
import { summarizeLearningAnalytics } from "@/modules/learning/learning-analytics-service";
import { getBadgeMeta } from "@/modules/learning/learning-schemas";
import type { TrackWithLessonsAndProgress } from "@/modules/learning/learning-service";
import {
  buildDueReviewQueue,
  completeDailyChallenge,
  scheduleLessonReview,
} from "@/modules/learning/review-service";

const VALID_LESSON_ID = "11111111-1111-4111-8111-111111111111";

function createMockClient(
  rpcImpl: (fn: string, args?: Record<string, unknown>) => unknown,
): CoditSupabaseClient {
  return {
    auth: {
      getSession: vi.fn().mockResolvedValue({
        data: { session: { user: { id: "user-1" } } },
        error: null,
      }),
    },
    rpc: vi.fn(async (fn: string, args?: Record<string, unknown>) =>
      rpcImpl(fn, args),
    ),
  } as unknown as CoditSupabaseClient;
}

describe("review-service & retention analytics", () => {
  it("builds due review queue sorted by next_review_at ascending", () => {
    const now = new Date("2026-12-03T12:00:00.000Z");
    const tracks: TrackWithLessonsAndProgress[] = [
      {
        track: {
          id: "track-1",
          slug: "fundamentos-js",
          title: "Fundamentos JS",
          description: "",
          language: "javascript",
          difficulty: "beginner",
          category: "programming",
          level: "beginner",
          estimated_minutes: 30,
          order_index: 1,
          is_published: true,
          created_at: "2026-12-01T00:00:00.000Z",
          updated_at: "2026-12-01T00:00:00.000Z",
        },
        completedCount: 2,
        totalCount: 2,
        percentComplete: 100,
        totalXpAvailable: 100,
        lessons: [
          {
            status: "completed",
            progress: null,
            lesson: {
              id: "l-1",
              track_id: "track-1",
              slug: "licao-1",
              title: "Lição 1",
              summary: "Resumo 1",
              content_md: "",
              starter_code: "",
              solution_code: "",
              language: "javascript",
              difficulty: "beginner",
              order_index: 1,
              xp_reward: 50,
              hints: [],
              test_cases: [],
              assertions_json: [],
              estimated_minutes: 10,
              is_published: true,
              created_at: "2026-12-01T00:00:00.000Z",
              updated_at: "2026-12-01T00:00:00.000Z",
            },
          },
          {
            status: "completed",
            progress: null,
            lesson: {
              id: "l-2",
              track_id: "track-1",
              slug: "licao-2",
              title: "Lição 2",
              summary: "Resumo 2",
              content_md: "",
              starter_code: "",
              solution_code: "",
              language: "javascript",
              difficulty: "beginner",
              order_index: 2,
              xp_reward: 50,
              hints: [],
              test_cases: [],
              assertions_json: [],
              estimated_minutes: 10,
              is_published: true,
              created_at: "2026-12-01T00:00:00.000Z",
              updated_at: "2026-12-01T00:00:00.000Z",
            },
          },
        ],
      },
    ];

    const reviews: LessonReviewRow[] = [
      {
        user_id: "user-1",
        lesson_id: "l-1",
        next_review_at: "2026-12-03T11:00:00.000Z",
        interval_days: 2,
        ease_factor: 2.5,
        repetitions: 1,
        lapses: 0,
        reviews_total: 1,
        reviews_passed: 1,
        last_quality: 5,
        last_reviewed_at: "2026-12-01T11:00:00.000Z",
        created_at: "2026-12-01T11:00:00.000Z",
        updated_at: "2026-12-01T11:00:00.000Z",
      },
      {
        user_id: "user-1",
        lesson_id: "l-2",
        next_review_at: "2026-12-02T09:00:00.000Z",
        interval_days: 1,
        ease_factor: 2.3,
        repetitions: 0,
        lapses: 1,
        reviews_total: 1,
        reviews_passed: 0,
        last_quality: 1,
        last_reviewed_at: "2026-12-01T21:00:00.000Z",
        created_at: "2026-12-01T21:00:00.000Z",
        updated_at: "2026-12-01T21:00:00.000Z",
      },
    ];

    const queue = buildDueReviewQueue(reviews, tracks, now);
    expect(queue.map((item) => item.lesson.id)).toEqual(["l-2", "l-1"]);
  });

  it("rejects invalid UUID in scheduleLessonReview before hitting RPC", async () => {
    const client = createMockClient(() => ({ data: null, error: null }));
    await expect(
      scheduleLessonReview(
        { lessonId: "not-a-uuid", passed: true, hintLevelUsed: 0 },
        client,
      ),
    ).rejects.toThrow("Identificador de lição inválido.");
  });

  it("forwards completeDailyChallenge payload and parses idempotent response", async () => {
    const client = createMockClient(() => ({
      data: {
        passed: true,
        challenge_date: "2026-12-03",
        already_claimed: true,
        xp_earned: 0,
        xp_total: 125,
        current_streak: 4,
        badges: ["first_lesson", "daily_challenger"],
        newly_unlocked_badges: [],
        review: {
          lesson_id: VALID_LESSON_ID,
          next_review_at: "2026-12-05T12:00:00.000Z",
          interval_days: 2,
          ease_factor: 2.6,
          repetitions: 1,
          lapses: 0,
          reviews_total: 2,
          reviews_passed: 2,
          last_quality: 5,
          last_reviewed_at: "2026-12-03T12:00:00.000Z",
        },
      },
      error: null,
    }));

    const result = await completeDailyChallenge(
      {
        lessonId: VALID_LESSON_ID,
        code: "function soma(a, b) { return a + b; }",
        passed: true,
        passedCases: 2,
        totalCases: 2,
        executionMs: 12,
        hintLevelUsed: 0,
        failedCaseIds: [],
      },
      client,
    );

    expect(result.already_claimed).toBe(true);
    expect(result.xp_earned).toBe(0);
    expect(result.review?.interval_days).toBe(2);
    expect(getBadgeMeta("daily_challenger").label).toBe("Desafio do Dia");
    expect(getBadgeMeta("memory_keeper").label).toBe("Memória de Aço");
  });

  it("aggregates avgRetentionRate and totalDueReviews in summarizeLearningAnalytics", () => {
    const rows: LearningRetentionAnalyticsRow[] = [
      {
        track_slug: "js",
        track_title: "JS",
        lesson_id: "l-1",
        lesson_slug: "l-1",
        lesson_title: "Lição 1",
        order_index: 1,
        total_learners: 2,
        completed_learners: 2,
        completion_rate: 100,
        total_attempts: 4,
        avg_attempts_to_pass: 2,
        avg_duration_seconds: 30,
        avg_hint_level: 0.5,
        max_hint_level_used: 1,
        top_failed_assertion_id: null,
        top_failed_assertion_label: null,
        top_failed_assertion_count: 0,
        review_total_count: 4,
        review_passed_count: 3,
        retention_rate: 75,
        due_reviews_count: 1,
      },
      {
        track_slug: "js",
        track_title: "JS",
        lesson_id: "l-2",
        lesson_slug: "l-2",
        lesson_title: "Lição 2",
        order_index: 2,
        total_learners: 2,
        completed_learners: 1,
        completion_rate: 50,
        total_attempts: 2,
        avg_attempts_to_pass: 1,
        avg_duration_seconds: 20,
        avg_hint_level: 0,
        max_hint_level_used: 0,
        top_failed_assertion_id: null,
        top_failed_assertion_label: null,
        top_failed_assertion_count: 0,
        review_total_count: 2,
        review_passed_count: 2,
        retention_rate: 100,
        due_reviews_count: 2,
      },
    ];

    const summary = summarizeLearningAnalytics(rows);
    expect(summary.avgRetentionRate).toBe(87.5);
    expect(summary.totalDueReviews).toBe(3);
  });
});
