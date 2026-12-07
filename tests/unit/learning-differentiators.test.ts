import { describe, expect, it } from "vitest";
import type {
  ClassroomLiveStatusRow,
  ConceptMasteryRpcRow,
} from "@/lib/supabase/database.types";
import {
  parseGeneratedExercise,
  verifyClassroomLessonDraft,
  type ClassroomLessonDraft,
} from "@/modules/classroom/classroom-lesson-service";
import {
  deriveLiveBoardState,
  sortLiveStatuses,
} from "@/modules/classroom/classroom-live-service";
import type { AssertRunSummary } from "@/modules/learning/assert-runner";
import {
  AttemptRecorder,
  createReplayCursor,
  diffText,
  formatDuration,
  ghostProgressAt,
  parseTimelineEvents,
  summarizeTimeline,
  TIMELINE_MAX_BYTES,
} from "@/modules/learning/attempt-recorder";
import { pickGhostTimeline } from "@/modules/learning/attempt-timeline-service";
import { normalizeCertificateCode } from "@/modules/learning/certificate-service";
import {
  describeDuelOutcome,
  duelRemainingMs,
  type CodeDuel,
} from "@/modules/learning/code-duel-service";
import {
  computeConceptMastery,
  pickAdaptiveFocus,
} from "@/modules/learning/concept-mastery";
import {
  buildExercisePrompt,
  buildGeminiPromptBody,
  buildOpenAiPromptBody,
  buildTutorPrompt,
  validateExerciseGeneratorInput,
  validateLessonTutorInput,
} from "../../supabase/functions/lesson-ai-tutor/helpers";

function clock(start = 0) {
  let now = start;
  return {
    now: () => now,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

describe("attempt recorder", () => {
  it("computes the minimal contiguous edit", () => {
    expect(diffText("abc", "abc")).toBeNull();
    expect(diffText("abc", "aXbc")).toEqual({ pos: 1, removed: 0, inserted: "X" });
    expect(diffText("hello world", "hello")).toEqual({ pos: 5, removed: 6, inserted: "" });
  });

  it("merges continuous typing and rebuilds code at any instant", () => {
    const c = clock();
    const recorder = new AttemptRecorder("", c.now);
    let code = "";
    for (const char of "return 1;") {
      c.advance(100);
      code += char;
      recorder.recordChange(code);
    }
    c.advance(5000);
    code = code.replace("1", "42");
    recorder.recordChange(code);
    c.advance(200);
    recorder.recordRun(2, 3);

    const payload = recorder.toPayload();
    // retrato inicial + digitação mesclada + troca do número + execução
    expect(payload.events).toHaveLength(4);
    expect(payload.runCount).toBe(1);

    const cursor = createReplayCursor(payload.events);
    expect(cursor.codeAt(payload.events.length - 1)).toBe("return 42;");
    expect(cursor.codeAt(cursor.indexAtTime(1000))).toBe("return 1;");
    expect(cursor.lastRunAt(payload.events.length - 1)?.[2]).toBe(2);
  });

  it("folds backspace over freshly typed text into the same event", () => {
    const c = clock();
    const recorder = new AttemptRecorder("x", c.now);
    c.advance(50);
    recorder.recordChange("xabc");
    c.advance(50);
    recorder.recordChange("xab");
    const { events } = recorder.toPayload();
    expect(events).toHaveLength(2);
    expect(createReplayCursor(events).codeAt(1)).toBe("xab");
  });

  it("tracks pastes and stops growing past the byte budget", () => {
    const c = clock();
    const recorder = new AttemptRecorder("", c.now);
    recorder.recordPaste(120);
    for (let i = 0; i < 400; i += 1) {
      c.advance(2000);
      recorder.recordChange(`${"y".repeat(1000)}${i}`);
    }
    const payload = recorder.toPayload();
    expect(payload.pastedChars).toBe(120);
    expect(JSON.stringify(payload.events).length).toBeLessThanOrEqual(TIMELINE_MAX_BYTES + 2);
    c.advance(10);
    recorder.recordRun(1, 1);
    expect(recorder.toPayload().events.at(-1)?.[1]).toBe("r");
  });

  it("drops malformed events coming from the database", () => {
    const events = parseTimelineEvents([
      [0, "s", "a"],
      [10, "e", 1, 0, "b"],
      [20, "r", "x", 2],
      "lixo",
      [30, "p", 4],
      [40, "z"],
    ]);
    expect(events).toEqual([
      [0, "s", "a"],
      [10, "e", 1, 0, "b"],
      [30, "p", 4],
    ]);
    expect(parseTimelineEvents(null)).toEqual([]);
  });

  it("summarizes milestones and ghost progress", () => {
    const events = parseTimelineEvents([
      [0, "s", ""],
      [1000, "r", 1, 3],
      [61_000, "p", 80],
      [65_000, "r", 3, 3],
    ]);
    const insights = summarizeTimeline(events);
    expect(insights.firstPassMs).toBe(65_000);
    expect(insights.longestPauseMs).toBe(60_000);
    expect(insights.largestPaste).toBe(80);
    expect(ghostProgressAt(events, 30_000)).toEqual({ passed: 1, total: 3 });
    expect(ghostProgressAt(events, 70_000)).toEqual({ passed: 3, total: 3 });
    expect(formatDuration(65_000)).toBe("1:05");
  });

  it("picks the fastest passing attempt as the ghost", () => {
    const base = {
      lesson_id: "l",
      lesson_slug: "s",
      lesson_title: "t",
      event_count: 3,
      run_count: 1,
      pasted_chars: 0,
      final_passed_cases: 3,
      total_cases: 3,
      created_at: "2026-12-01T00:00:00Z",
    };
    const ghost = pickGhostTimeline([
      { ...base, id: "a", duration_ms: 90_000, passed: true },
      { ...base, id: "b", duration_ms: 30_000, passed: false },
      { ...base, id: "c", duration_ms: 60_000, passed: true },
    ]);
    expect(ghost?.id).toBe("c");
    expect(pickGhostTimeline([])).toBeNull();
  });
});

function masteryRow(patch: Partial<ConceptMasteryRpcRow>): ConceptMasteryRpcRow {
  return {
    concept: "lacos",
    lessons_total: 4,
    lessons_completed: 0,
    submissions: 0,
    failed_submissions: 0,
    reviews_total: 0,
    reviews_passed: 0,
    reviews_due: 0,
    next_lesson_slug: "licao-lacos",
    next_lesson_title: "Laços",
    ...patch,
  };
}

describe("concept mastery", () => {
  it("scores completion, accuracy and retention", () => {
    const fresh = computeConceptMastery(masteryRow({}));
    expect(fresh.level).toBe("new");
    expect(fresh.score).toBe(0);

    const failing = computeConceptMastery(masteryRow({ submissions: 6, failed_submissions: 5 }));
    expect(failing.level).toBe("learning");
    expect(failing.score).toBeLessThanOrEqual(25);

    const strong = computeConceptMastery(
      masteryRow({
        lessons_completed: 4,
        submissions: 5,
        failed_submissions: 0,
        reviews_total: 4,
        reviews_passed: 4,
      }),
    );
    expect(strong.score).toBe(100);
    expect(strong.level).toBe("mastered");
    expect(strong.label).toBe("Laços");
  });

  it("prefers due reviews, then the weakest started concept", () => {
    const list = [
      computeConceptMastery(masteryRow({ concept: "strings", lessons_completed: 1, submissions: 2 })),
      computeConceptMastery(masteryRow({ concept: "listas", lessons_completed: 3, submissions: 3 })),
      computeConceptMastery(masteryRow({ concept: "recursao" })),
    ];
    expect(pickAdaptiveFocus(list)?.concept).toBe("strings");
    const withDue = [
      ...list,
      computeConceptMastery(
        masteryRow({ concept: "objetos", lessons_completed: 4, submissions: 4, reviews_due: 2 }),
      ),
    ];
    expect(pickAdaptiveFocus(withDue)?.concept).toBe("objetos");
    expect(pickAdaptiveFocus([])).toBeNull();
  });
});

describe("certificates and duels", () => {
  it("normalizes certificate codes", () => {
    expect(normalizeCertificateCode("cdt-1a2b-3c4d-5e6f")).toBe("CDT-1A2B-3C4D-5E6F");
    expect(normalizeCertificateCode(" 1a2b 3c4d 5e6f ")).toBe("CDT-1A2B-3C4D-5E6F");
    expect(normalizeCertificateCode("CDT-XYZ0-0000-0000")).toBeNull();
    expect(normalizeCertificateCode("CDT-1234")).toBeNull();
  });

  it("describes duel outcomes and remaining time", () => {
    const duel: CodeDuel = {
      id: "d",
      role: "challenger",
      status: "active",
      other_user_id: "o",
      other_username: "ana",
      other_full_name: null,
      lesson_id: "l",
      lesson_slug: "s",
      lesson_title: "t",
      total_cases: 3,
      my_passed: 1,
      other_passed: 2,
      my_finished_ms: null,
      other_finished_ms: null,
      winner_id: null,
      created_at: "2026-12-01T10:00:00.000Z",
      started_at: "2026-12-01T10:00:00.000Z",
      ended_at: null,
    };
    const start = Date.parse("2026-12-01T10:00:00.000Z");
    expect(describeDuelOutcome(duel, "me")).toBe("open");
    expect(duelRemainingMs(duel, start + 10 * 60_000)).toBe(20 * 60_000);
    expect(describeDuelOutcome({ ...duel, status: "finished", winner_id: "me" }, "me")).toBe("won");
    expect(describeDuelOutcome({ ...duel, status: "finished", winner_id: "o" }, "me")).toBe("lost");
    expect(describeDuelOutcome({ ...duel, status: "declined" }, "me")).toBe("closed");
    expect(duelRemainingMs({ ...duel, status: "finished" })).toBeNull();
  });
});

function liveRow(patch: Partial<ClassroomLiveStatusRow>): ClassroomLiveStatusRow {
  return {
    session_id: "s",
    user_id: "u",
    classroom_id: "c",
    lesson_id: null,
    activity: "typing",
    passed_cases: 0,
    total_cases: 3,
    code_snapshot: null,
    help_requested: false,
    help_message: null,
    teacher_note: null,
    teacher_note_at: null,
    updated_at: "2026-12-01T10:00:00.000Z",
    ...patch,
  };
}

describe("classroom live board", () => {
  it("puts help requests first and marks stale students as away", () => {
    const now = Date.parse("2026-12-01T10:01:00.000Z");
    const rows = [
      liveRow({ user_id: "passed", activity: "passed" }),
      liveRow({ user_id: "stale", updated_at: "2026-12-01T09:50:00.000Z" }),
      liveRow({ user_id: "help", help_requested: true }),
      liveRow({ user_id: "failing", activity: "failing" }),
    ];
    expect(deriveLiveBoardState(rows[1]!, now)).toBe("away");
    expect(sortLiveStatuses(rows, now).map((row) => row.user_id)).toEqual([
      "help",
      "failing",
      "passed",
      "stale",
    ]);
  });
});

describe("classroom exercises", () => {
  const reply = JSON.stringify({
    title: "Soma dos pares",
    summary: "Some apenas os números pares.",
    content_md: "## Objetivo\n\nImplemente somaPares(lista).",
    starter_code: "function somaPares(lista) {\n}\n",
    solution_code: "function somaPares(l) { return l.filter((n) => n % 2 === 0).reduce((a, b) => a + b, 0); }",
    test_cases: [
      { id: "basico", label: "Lista simples", expression: "somaPares([1, 2, 3, 4])", expected: 6 },
      { id: "basico", label: "Vazia", expression: "somaPares([])", expected: 0 },
      { label: "Sem expressão", expression: "" },
    ],
    hints: [{ level: 1, title: "Filtro", content: "Use o resto da divisão por 2." }],
    concepts: ["listas", "Laços inválidos!"],
  });

  it("parses fenced AI replies, dedupes case ids and drops invalid entries", () => {
    const parsed = parseGeneratedExercise(`\`\`\`json\n${reply}\n\`\`\``, "javascript", "beginner");
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.draft.test_cases.map((tc) => tc.id)).toEqual(["basico", "basico-2"]);
    expect(parsed.draft.concepts).toEqual(["listas"]);
    expect(parsed.draft.hints).toHaveLength(1);
    expect(parseGeneratedExercise("não é json", "python", "beginner").ok).toBe(false);
  });

  it("requires the solution to pass and the starter to fail", async () => {
    const parsed = parseGeneratedExercise(reply, "javascript", "beginner");
    if (!parsed.ok) throw new Error(parsed.error);
    const draft: ClassroomLessonDraft = parsed.draft;
    const summary = (passed: boolean): AssertRunSummary =>
      ({
        passed,
        passedCount: passed ? 2 : 0,
        totalCount: 2,
        results: draft.test_cases.map((tc) => ({
          id: tc.id,
          label: tc.label,
          passed,
          expectedFormatted: "6",
          actualFormatted: passed ? "6" : "undefined",
          errorMessage: null,
        })),
        runtimeError: null,
        consoleLines: [],
        executionMs: 1,
        timedOut: false,
      }) as unknown as AssertRunSummary;

    const ok = await verifyClassroomLessonDraft(draft, async (_lang, code) =>
      summary(code === draft.solution_code),
    );
    expect(ok).toMatchObject({ ok: true, solutionPassed: 2, starterFailsSomeCase: true });

    const starterSolves = await verifyClassroomLessonDraft(draft, async () => summary(true));
    expect(starterSolves.ok).toBe(false);
    expect(starterSolves.starterFailsSomeCase).toBe(false);

    const broken = await verifyClassroomLessonDraft(draft, async () => summary(false));
    expect(broken.ok).toBe(false);
    expect(broken.failingCases).toHaveLength(2);
  });
});

describe("lesson-ai-tutor modes", () => {
  it("validates exercise generator input", () => {
    expect(validateExerciseGeneratorInput({ tema: "ab", linguagem: "python" }).ok).toBe(false);
    expect(validateExerciseGeneratorInput({ tema: "listas", linguagem: "sql" }).ok).toBe(false);
    const res = validateExerciseGeneratorInput({ tema: "somar pares", linguagem: "python" });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.nivel).toBe("beginner");
    const prompt = buildExercisePrompt(res.data);
    expect(prompt.json).toBe(true);
    expect(prompt.user).toContain("Python 3");
    expect(buildGeminiPromptBody(prompt)).toMatchObject({
      generationConfig: { responseMimeType: "application/json" },
    });
    expect(buildOpenAiPromptBody(prompt)).toMatchObject({
      response_format: { type: "json_object" },
    });
  });

  it("accepts an execution trace and adds it to the tutor prompt", () => {
    const base = {
      enunciado: "Implemente dobro(n).",
      codigoAtual: "function dobro(n) { return n; }",
      casosFalhados: [],
    };
    expect(validateLessonTutorInput({ ...base, rastreio: 42 }).ok).toBe(false);
    const res = validateLessonTutorInput({ ...base, rastreio: "linha 1: n = 2" });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(buildTutorPrompt(res.data).user).toContain("[RASTREIO]");
    const plain = validateLessonTutorInput(base);
    if (!plain.ok) throw new Error(plain.error);
    expect(buildTutorPrompt(plain.data).user).not.toContain("[RASTREIO]");
  });
});
