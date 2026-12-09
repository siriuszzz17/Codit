import { describe, expect, it, vi } from "vitest";
import type { CoditSupabaseClient } from "@/lib/supabase/client";
import {
  getContinueLearningLesson,
  getFriendsWeeklyXpRanking,
  getLearningAnalyticsSummary,
  getLessonBySlug,
  LearningServiceError,
  listPublishedTracksWithProgress,
  markOnboardingCompleted,
  recordLessonAttempt,
} from "@/modules/learning/learning-service";

type Result = { data: unknown; error: unknown };

interface QueryCall {
  table: string;
  columns: string;
  filters: Record<string, unknown>;
  single: boolean;
  update?: unknown;
}

/** Supabase falso: cada consulta encadeada chama `handler` com o que foi pedido. */
function createFakeSupabase(
  handler: (call: QueryCall) => Result,
  extra: { rpc?: ReturnType<typeof vi.fn>; userId?: string } = {},
) {
  const calls: QueryCall[] = [];
  const from = vi.fn((table: string) => {
    const call: QueryCall = { table, columns: "", filters: {}, single: false };
    const run = () => {
      calls.push(call);
      return Promise.resolve(handler(call));
    };
    const builder = {
      select(columns: string) {
        call.columns = columns;
        return builder;
      },
      update(values: unknown) {
        call.update = values;
        return builder;
      },
      eq(column: string, value: unknown) {
        call.filters[column] = value;
        return builder;
      },
      in(column: string, value: unknown) {
        call.filters[column] = value;
        return builder;
      },
      order() {
        return builder;
      },
      maybeSingle() {
        call.single = true;
        return run();
      },
      then(resolve: (value: Result) => unknown, reject?: (reason: unknown) => unknown) {
        return run().then(resolve, reject);
      },
    };
    return builder;
  });
  const client = {
    from,
    rpc: extra.rpc ?? vi.fn(),
    auth: {
      getSession: vi.fn().mockResolvedValue({
        data: { session: { user: { id: extra.userId ?? "user-1" } } },
        error: null,
      }),
    },
  } as unknown as CoditSupabaseClient;
  return { client, calls, from };
}

const TRACK = {
  id: "track-1",
  slug: "fundamentos-javascript",
  title: "Fundamentos de JavaScript",
  difficulty: "beginner",
  is_published: true,
};

function lessonRow(id: string, order: number, extra: Record<string, unknown> = {}) {
  return {
    id,
    track_id: "track-1",
    slug: `licao-${id}`,
    title: `Lição ${id}`,
    summary: "",
    content_md: "",
    starter_code: "",
    language: "javascript",
    difficulty: "beginner",
    order_index: order,
    xp_reward: 10 * order,
    test_cases: [],
    is_published: true,
    ...extra,
  };
}

const missingColumn = { code: "42703", message: "column lessons.difficulty does not exist" };
const missingTable = { code: "42P01", message: 'relation "public.tracks" does not exist' };
const rlsDenied = { code: "42501", message: "permission denied" };

describe("listPublishedTracksWithProgress", () => {
  it("junta trilhas, lições em ordem e progresso do usuário", async () => {
    const { client } = createFakeSupabase((call) => {
      if (call.table === "tracks") return { data: [TRACK], error: null };
      if (call.table === "lessons") {
        return { data: [lessonRow("b", 2), lessonRow("a", 1)], error: null };
      }
      return {
        data: [{ lesson_id: "a", status: "completed", user_id: "user-1" }],
        error: null,
      };
    });

    const [track] = await listPublishedTracksWithProgress("user-1", client);
    expect(track?.lessons.map((entry) => entry.lesson.id)).toEqual(["a", "b"]);
    expect(track?.lessons.map((entry) => entry.status)).toEqual(["completed", "not_started"]);
    expect(track?.completedCount).toBe(1);
    expect(track?.percentComplete).toBe(50);
    expect(track?.totalXpAvailable).toBe(30);
    expect(track?.lessons[0]?.lesson.solution_code).toBe("");
  });

  it("não consulta progresso de visitante e devolve lista vazia sem trilhas", async () => {
    const empty = createFakeSupabase(() => ({ data: [], error: null }));
    expect(await listPublishedTracksWithProgress(null, empty.client)).toEqual([]);
    expect(empty.from).toHaveBeenCalledTimes(1);

    const visitor = createFakeSupabase((call) =>
      call.table === "tracks"
        ? { data: [TRACK], error: null }
        : { data: [lessonRow("a", 1)], error: null },
    );
    await listPublishedTracksWithProgress(null, visitor.client);
    expect(visitor.calls.some((call) => call.table === "user_lesson_progress")).toBe(false);
  });

  it("marca migração ausente quando a tabela de trilhas não existe", async () => {
    const { client } = createFakeSupabase(() => ({ data: null, error: missingTable }));
    const error = await listPublishedTracksWithProgress(null, client).catch((err) => err);
    expect(error).toBeInstanceOf(LearningServiceError);
    expect((error as LearningServiceError).isMigrationMissing).toBe(true);
  });

  it("usa as colunas antigas quando a coluna difficulty ainda não existe", async () => {
    const { client, calls } = createFakeSupabase((call) => {
      if (call.table === "tracks") return { data: [TRACK], error: null };
      if (call.columns.includes("difficulty")) return { data: null, error: missingColumn };
      return { data: [lessonRow("a", 1, { difficulty: undefined })], error: null };
    });
    const [track] = await listPublishedTracksWithProgress(null, client);
    expect(track?.lessons[0]?.lesson.difficulty).toBe("beginner");
    expect(calls.filter((call) => call.table === "lessons")).toHaveLength(2);
  });

  it("propaga erro de lições que não é de schema", async () => {
    const { client } = createFakeSupabase((call) =>
      call.table === "tracks" ? { data: [TRACK], error: null } : { data: null, error: rlsDenied },
    );
    const error = await listPublishedTracksWithProgress(null, client).catch((err) => err);
    expect(error).toBeInstanceOf(LearningServiceError);
    expect((error as LearningServiceError).isMigrationMissing).toBe(false);
  });

  it("segue sem progresso quando a leitura de progresso falha", async () => {
    for (const progressError of [rlsDenied, missingTable]) {
      const { client } = createFakeSupabase((call) => {
        if (call.table === "tracks") return { data: [TRACK], error: null };
        if (call.table === "lessons") return { data: [lessonRow("a", 1)], error: null };
        return { data: null, error: progressError };
      });
      const [track] = await listPublishedTracksWithProgress("user-1", client);
      expect(track?.lessons[0]?.status).toBe("not_started");
    }
  });
});

describe("getLessonBySlug", () => {
  function lessonHandler(overrides: Partial<Record<string, Result>> = {}) {
    return (call: QueryCall): Result => {
      if (call.table === "lessons" && call.single) {
        return overrides.lesson ?? { data: lessonRow("b", 2), error: null };
      }
      if (call.table === "lessons") {
        return (
          overrides.siblings ?? {
            data: [lessonRow("c", 3), lessonRow("a", 1), lessonRow("b", 2)],
            error: null,
          }
        );
      }
      if (call.table === "tracks") return overrides.track ?? { data: TRACK, error: null };
      return (
        overrides.progress ?? {
          data: [{ lesson_id: "b", status: "in_progress", user_id: "user-1" }],
          error: null,
        }
      );
    };
  }

  it("devolve a lição com vizinhas, progresso e links de anterior/próxima", async () => {
    const { client } = createFakeSupabase(lessonHandler());
    const bundle = await getLessonBySlug("licao-b", "user-1", client);
    expect(bundle?.previousLessonSlug).toBe("licao-a");
    expect(bundle?.nextLessonSlug).toBe("licao-c");
    expect(bundle?.progress?.status).toBe("in_progress");
    expect(bundle?.siblings.map((entry) => entry.status)).toEqual([
      "not_started",
      "in_progress",
      "not_started",
    ]);
  });

  it("não consulta o banco com slug inválido", async () => {
    const { client, from } = createFakeSupabase(lessonHandler());
    expect(await getLessonBySlug("", null, client)).toBeNull();
    expect(from).not.toHaveBeenCalled();
  });

  it("devolve null para lição inexistente ou trilha despublicada", async () => {
    const missingLesson = createFakeSupabase(lessonHandler({ lesson: { data: null, error: null } }));
    expect(await getLessonBySlug("licao-x", null, missingLesson.client)).toBeNull();

    const hiddenTrack = createFakeSupabase(lessonHandler({ track: { data: null, error: null } }));
    expect(await getLessonBySlug("licao-b", null, hiddenTrack.client)).toBeNull();
  });

  it("lança erro quando a trilha ou a lição falham", async () => {
    const trackFails = createFakeSupabase(lessonHandler({ track: { data: null, error: rlsDenied } }));
    await expect(getLessonBySlug("licao-b", null, trackFails.client)).rejects.toBeInstanceOf(
      LearningServiceError,
    );

    const lessonFails = createFakeSupabase(lessonHandler({ lesson: { data: null, error: rlsDenied } }));
    await expect(getLessonBySlug("licao-b", null, lessonFails.client)).rejects.toBeInstanceOf(
      LearningServiceError,
    );
  });

  it("usa colunas antigas na lição e nas vizinhas quando falta difficulty", async () => {
    const { client, calls } = createFakeSupabase((call) => {
      if (call.table === "lessons" && call.columns.includes("difficulty")) {
        return { data: null, error: missingColumn };
      }
      return lessonHandler()(call);
    });
    const bundle = await getLessonBySlug("licao-b", null, client);
    expect(bundle?.lesson.id).toBe("b");
    expect(bundle?.previousLessonSlug).toBe("licao-a");
    const lessonCalls = calls.filter((call) => call.table === "lessons");
    expect(lessonCalls.at(-1)?.columns.includes("difficulty")).toBe(false);
  });

  it("primeira lição não tem anterior e última não tem próxima", async () => {
    const first = createFakeSupabase(lessonHandler({ lesson: { data: lessonRow("a", 1), error: null } }));
    expect((await getLessonBySlug("licao-a", null, first.client))?.previousLessonSlug).toBeNull();

    const last = createFakeSupabase(lessonHandler({ lesson: { data: lessonRow("c", 3), error: null } }));
    expect((await getLessonBySlug("licao-c", null, last.client))?.nextLessonSlug).toBeNull();
  });
});

describe("demais operações do learning-service", () => {
  it("marca o onboarding do próprio usuário e propaga erro", async () => {
    const ok = createFakeSupabase(() => ({ data: null, error: null }));
    await markOnboardingCompleted("user-1", ok.client);
    expect(ok.calls[0]?.table).toBe("profiles");
    expect(ok.calls[0]?.filters.id).toBe("user-1");

    const fails = createFakeSupabase(() => ({ data: null, error: rlsDenied }));
    await expect(markOnboardingCompleted("user-1", fails.client)).rejects.toBeInstanceOf(
      LearningServiceError,
    );
  });

  it("recusa marcar onboarding de outro usuário", async () => {
    const other = createFakeSupabase(() => ({ data: null, error: null }), { userId: "user-2" });
    await expect(markOnboardingCompleted("user-1", other.client)).rejects.toBeInstanceOf(
      LearningServiceError,
    );
    expect(other.from).not.toHaveBeenCalled();
  });

  it("resume de analytics é null em erro e devolve os dados em sucesso", async () => {
    const summary = { total_attempts: 3 };
    const ok = createFakeSupabase(() => ({ data: null, error: null }), {
      rpc: vi.fn().mockResolvedValue({ data: summary, error: null }),
    });
    expect(await getLearningAnalyticsSummary(ok.client)).toEqual(summary);

    const fails = createFakeSupabase(() => ({ data: null, error: null }), {
      rpc: vi.fn().mockResolvedValue({ data: null, error: rlsDenied }),
    });
    expect(await getLearningAnalyticsSummary(fails.client)).toBeNull();
  });

  it("tentativa: erro da RPC vira LearningServiceError e resposta parcial ganha padrões", async () => {
    const input = {
      lessonId: "550e8400-e29b-41d4-a716-446655440000",
      code: "x",
      passed: false,
      passedCases: 1,
      totalCases: 3,
      executionMs: 4,
      hintLevelUsed: 0,
      failedCaseIds: ["c2"],
    };
    const fails = createFakeSupabase(() => ({ data: null, error: null }), {
      rpc: vi.fn().mockResolvedValue({ data: null, error: missingTable }),
    });
    const error = await recordLessonAttempt(input, fails.client).catch((err) => err);
    expect((error as LearningServiceError).isMigrationMissing).toBe(true);

    const rpc = vi.fn().mockResolvedValue({ data: {}, error: null });
    const partial = createFakeSupabase(() => ({ data: null, error: null }), { rpc });
    const result = await recordLessonAttempt(input, partial.client);
    expect(result).toMatchObject({
      status: "in_progress",
      xp_earned: 0,
      badges: [],
      attempts_count: 1,
      completed_at: null,
    });
    expect(rpc.mock.calls[0]?.[1]).toMatchObject({ p_failed_case_ids: ["c2"] });
  });

  it("ranking semanal: lista vazia em erro e foto enviada tem prioridade", async () => {
    const fails = createFakeSupabase(() => ({ data: null, error: null }), {
      rpc: vi.fn().mockResolvedValue({ data: null, error: rlsDenied }),
    });
    expect(await getFriendsWeeklyXpRanking(fails.client)).toEqual([]);

    const ok = createFakeSupabase(
      () => ({ data: [{ id: "u1", avatar_path: null }], error: null }),
      {
        rpc: vi.fn().mockResolvedValue({
          data: [{ user_id: "u1", username: "ana", weekly_xp: 40 }, { user_id: "u2" }],
          error: null,
        }),
      },
    );
    const rows = await getFriendsWeeklyXpRanking(ok.client);
    expect(rows.map((row) => row.rank_position)).toEqual([1, 2]);
    expect(rows[1]).toMatchObject({ full_name: "Estudante Codit", weekly_xp: 0, is_self: false });
  });

  it("continuar aprendendo: sem usuário não consulta; com progresso aponta a lição", async () => {
    const none = createFakeSupabase(() => ({ data: [], error: null }));
    expect(await getContinueLearningLesson("", none.client)).toBeNull();
    expect(none.from).not.toHaveBeenCalled();

    const { client } = createFakeSupabase((call) => {
      if (call.table === "tracks") return { data: [TRACK], error: null };
      if (call.table === "lessons") return { data: [lessonRow("a", 1), lessonRow("b", 2)], error: null };
      return {
        data: [
          {
            lesson_id: "a",
            status: "in_progress",
            user_id: "user-1",
            last_attempt_at: "2026-12-01T10:00:00.000Z",
          },
        ],
        error: null,
      };
    });
    const target = await getContinueLearningLesson("user-1", client);
    expect(target?.lesson.id).toBe("a");
    expect(target?.status).toBe("in_progress");
  });
});
