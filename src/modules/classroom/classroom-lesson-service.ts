import { z } from "zod";
import {
  requireSupabaseClient,
  type CoditSupabaseClient,
} from "@/lib/supabase/client";
import type { ClassroomLessonRpcRow } from "@/lib/supabase/database.types";
import type { AssertRunSummary } from "@/modules/learning/assert-runner";
import { lessonHintSchema, lessonTestCaseSchema } from "@/modules/learning/learning-schemas";
import { toLearningRpcError } from "@/modules/learning/rpc-errors";

export type ClassroomLesson = ClassroomLessonRpcRow;
export type ClassroomLessonLanguage = "javascript" | "python";
export type ClassroomLessonLevel = "beginner" | "intermediate" | "advanced";

export const CLASSROOM_LESSON_LIMIT = 30;

const conceptSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9-]{2,24}$/);

export const classroomLessonDraftSchema = z.object({
  title: z.string().trim().min(3, "Título com ao menos 3 caracteres.").max(120),
  summary: z.string().trim().max(300).default(""),
  content_md: z.string().trim().min(10, "Escreva o enunciado.").max(12_000),
  language: z.enum(["javascript", "python"]),
  difficulty: z.enum(["beginner", "intermediate", "advanced"]).default("beginner"),
  starter_code: z.string().max(8_000).default(""),
  solution_code: z.string().trim().min(5, "Inclua a solução de referência.").max(8_000),
  test_cases: z
    .array(lessonTestCaseSchema)
    .min(1, "Inclua ao menos um caso de teste.")
    .max(12, "Use no máximo 12 casos de teste."),
  hints: z.array(lessonHintSchema).max(3).default([]),
  concepts: z.array(conceptSchema).max(6).default([]),
});

export type ClassroomLessonDraft = z.infer<typeof classroomLessonDraftSchema>;

export function emptyClassroomLessonDraft(
  language: ClassroomLessonLanguage = "javascript",
): ClassroomLessonDraft {
  return {
    title: "",
    summary: "",
    content_md: "## Objetivo\n\n\n## Regras\n\n- ",
    language,
    difficulty: "beginner",
    starter_code:
      language === "python"
        ? "def resolver(valor):\n    pass\n"
        : "function resolver(valor) {\n  \n}\n",
    solution_code: "",
    test_cases: [],
    hints: [],
    concepts: [],
  };
}

function stripJsonFence(text: string): string {
  const trimmed = text.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenced?.[1] !== undefined) return fenced[1];
  const first = trimmed.indexOf("{");
  const last = trimmed.lastIndexOf("}");
  return first >= 0 && last > first ? trimmed.slice(first, last + 1) : trimmed;
}

function slugifyCaseId(value: string, index: number): string {
  const slug = value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 36);
  return slug || `caso-${index + 1}`;
}

/**
 * Converte a resposta da IA num rascunho válido. Campos fora do contrato são
 * descartados; ids de caso repetidos ou vazios são refeitos.
 */
export function parseGeneratedExercise(
  replyText: string,
  language: ClassroomLessonLanguage,
  difficulty: ClassroomLessonLevel,
): { ok: true; draft: ClassroomLessonDraft } | { ok: false; error: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(stripJsonFence(replyText));
  } catch {
    return { ok: false, error: "A IA respondeu num formato inesperado. Gere de novo." };
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "A IA respondeu num formato inesperado. Gere de novo." };
  }
  const data = raw as Record<string, unknown>;
  const seen = new Set<string>();
  const testCases = (Array.isArray(data.test_cases) ? data.test_cases : [])
    .slice(0, 12)
    .map((item, index) => {
      const tc = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
      let id = slugifyCaseId(String(tc.id ?? tc.label ?? ""), index);
      while (seen.has(id)) id = `${id}-${index + 1}`;
      seen.add(id);
      return {
        id,
        label: String(tc.label ?? `Caso ${index + 1}`).slice(0, 140),
        expression: String(tc.expression ?? "").slice(0, 4000),
        expected: tc.expected === undefined ? null : tc.expected,
      };
    })
    .filter((tc) => tc.expression.trim().length > 0);

  const hints = (Array.isArray(data.hints) ? data.hints : [])
    .slice(0, 3)
    .map((item, index) => {
      const hint = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
      return {
        level: (Math.min(3, Math.max(1, Number(hint.level) || index + 1)) as 1 | 2 | 3),
        title: String(hint.title ?? `Dica ${index + 1}`).slice(0, 80),
        content: String(hint.content ?? "").slice(0, 1200),
      };
    })
    .filter((hint) => hint.content.trim().length > 0);

  const parsed = classroomLessonDraftSchema.safeParse({
    title: String(data.title ?? "").slice(0, 120),
    summary: String(data.summary ?? "").slice(0, 300),
    content_md: String(data.content_md ?? "").slice(0, 12_000),
    language,
    difficulty,
    starter_code: String(data.starter_code ?? "").slice(0, 8_000),
    solution_code: String(data.solution_code ?? "").slice(0, 8_000),
    test_cases: testCases,
    hints,
    concepts: (Array.isArray(data.concepts) ? data.concepts : [])
      .map((c) => String(c).trim().toLowerCase())
      .filter((c) => /^[a-z0-9-]{2,24}$/.test(c))
      .slice(0, 6),
  });
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Rascunho incompleto. Gere de novo.",
    };
  }
  return { ok: true, draft: parsed.data };
}

export async function requestGeneratedExercise(
  input: {
    topic: string;
    language: ClassroomLessonLanguage;
    level: ClassroomLessonLevel;
    notes: string;
  },
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<ClassroomLessonDraft> {
  const { data, error } = await client.functions.invoke("lesson-ai-tutor", {
    body: {
      modo: "gerar_exercicio",
      tema: input.topic.trim(),
      linguagem: input.language,
      nivel: input.level,
      observacoes: input.notes.trim(),
    },
  });
  if (error) {
    let message = "Não foi possível gerar o exercício agora. Tente de novo em instantes.";
    const ctx = (error as { context?: unknown }).context;
    if (ctx && typeof (ctx as Response).json === "function") {
      try {
        const body = (await (ctx as Response).clone().json()) as { error?: unknown };
        if (typeof body.error === "string" && body.error.trim()) message = body.error.trim();
      } catch {
        // Mantém a mensagem padrão.
      }
    }
    throw new Error(message);
  }
  const reply =
    data && typeof (data as { reply?: unknown }).reply === "string"
      ? (data as { reply: string }).reply
      : "";
  const parsed = parseGeneratedExercise(reply, input.language, input.level);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.draft;
}

export interface DraftVerification {
  ok: boolean;
  solutionPassed: number;
  total: number;
  starterFailsSomeCase: boolean;
  failingCases: Array<{ label: string; detail: string }>;
}

/**
 * A solução de referência precisa passar em todos os casos e o código inicial precisa
 * falhar em pelo menos um: assim o exercício não nasce quebrado nem já resolvido.
 */
export async function verifyClassroomLessonDraft(
  draft: ClassroomLessonDraft,
  runner: (language: string, code: string, cases: ClassroomLessonDraft["test_cases"]) => Promise<AssertRunSummary>,
): Promise<DraftVerification> {
  const solution = await runner(draft.language, draft.solution_code, draft.test_cases);
  const starter = await runner(draft.language, draft.starter_code, draft.test_cases);
  const failingCases = solution.results
    .filter((r) => !r.passed)
    .map((r) => ({
      label: r.label,
      detail: r.errorMessage
        ? `Erro: ${r.errorMessage}`
        : `Esperado ${r.expectedFormatted}, a solução retornou ${r.actualFormatted}`,
    }));
  if (solution.runtimeError && failingCases.length === 0) {
    failingCases.push({ label: "Solução", detail: solution.runtimeError });
  }
  const starterFailsSomeCase = !starter.passed;
  return {
    ok: solution.passed && starterFailsSomeCase,
    solutionPassed: solution.passedCount,
    total: solution.totalCount,
    starterFailsSomeCase,
    failingCases,
  };
}

export async function listClassroomLessons(
  classroomId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<ClassroomLesson[]> {
  const { data, error } = await client.rpc("list_classroom_lessons", {
    p_classroom_id: classroomId,
  });
  if (error) throw toLearningRpcError(error, "Não foi possível carregar os exercícios da turma.");
  return (data ?? []) as ClassroomLesson[];
}

export async function saveClassroomLesson(
  classroomId: string,
  lessonId: string | null,
  draft: ClassroomLessonDraft,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<{ lessonId: string; slug: string }> {
  const parsed = classroomLessonDraftSchema.safeParse(draft);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? "Rascunho inválido.");
  }
  const value = parsed.data;
  const { data, error } = await client.rpc("upsert_classroom_lesson", {
    p_classroom_id: classroomId,
    p_lesson_id: lessonId,
    p_title: value.title,
    p_summary: value.summary,
    p_content_md: value.content_md,
    p_language: value.language,
    p_starter_code: value.starter_code,
    p_solution_code: value.solution_code,
    // JSON omite `undefined`: o banco exige a chave expected em todo caso.
    p_test_cases: value.test_cases.map((tc) => ({
      ...tc,
      expected: tc.expected === undefined ? null : tc.expected,
    })),
    p_hints: value.hints,
    p_concepts: value.concepts,
    p_difficulty: value.difficulty,
  });
  if (error || !data) throw toLearningRpcError(error, "Não foi possível salvar o exercício.");
  const result = data as { lesson_id: string; slug: string };
  return { lessonId: result.lesson_id, slug: result.slug };
}

export async function archiveClassroomLesson(
  lessonId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<void> {
  const { error } = await client.rpc("archive_classroom_lesson", { p_lesson_id: lessonId });
  if (error) throw toLearningRpcError(error, "Não foi possível arquivar o exercício.");
}

export function draftFromClassroomLesson(lesson: ClassroomLesson): ClassroomLessonDraft {
  return {
    title: lesson.title,
    summary: lesson.summary ?? "",
    content_md: lesson.content_md,
    language: lesson.language === "python" ? "python" : "javascript",
    difficulty:
      lesson.difficulty === "intermediate" || lesson.difficulty === "advanced"
        ? lesson.difficulty
        : "beginner",
    starter_code: lesson.starter_code,
    solution_code: lesson.solution_code,
    test_cases: (lesson.test_cases ?? []).map((tc) => ({
      id: tc.id,
      label: tc.label,
      expression: tc.expression,
      expected: tc.expected,
    })),
    hints: (lesson.hints ?? []).map((hint) => ({
      level: hint.level as 1 | 2 | 3,
      title: hint.title,
      content: hint.content,
    })),
    concepts: lesson.concepts ?? [],
  };
}
