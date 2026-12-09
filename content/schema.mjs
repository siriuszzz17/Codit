// DB-02: formato dos arquivos de conteúdo (content/tracks/<slug>.json).
// Uma trilha por arquivo, com as lições na ordem em que aparecem.
import { z } from "zod";

const slug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "use letras minúsculas, números e hífens");
const difficulty = z.enum(["beginner", "intermediate", "advanced"]);

export const contentHintSchema = z.object({
  level: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  title: z.string().min(1),
  content: z.string().min(1),
});

export const contentTestCaseSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  expression: z.string().min(1),
  expected: z.unknown(),
});

export const contentLessonSchema = z
  .object({
  slug,
  title: z.string().min(1).max(160),
  summary: z.string().default(""),
  content_md: z.string().default(""),
  starter_code: z.string().default(""),
  solution_code: z.string().default(""),
  language: z.string().min(1),
  difficulty: difficulty.default("beginner"),
  estimated_minutes: z.number().int().min(1).max(600).default(10),
  xp_reward: z.number().int().min(0).max(1000).default(20),
  hints: z.array(contentHintSchema).default([]),
  test_cases: z.array(contentTestCaseSchema).default([]),
  concepts: z.array(z.string().min(1)).default([]),
  assertions_json: z.unknown().default([]),
  is_published: z.boolean().default(true),
  })
  // Lições antigas guardam os testes em assertions_json; as novas, em test_cases.
  .refine(
    (lesson) =>
      lesson.test_cases.length > 0 ||
      (Array.isArray(lesson.assertions_json) && lesson.assertions_json.length > 0),
    { message: "toda lição precisa de pelo menos um teste", path: ["test_cases"] },
  );

export const contentTrackSchema = z
  .object({
    slug,
    title: z.string().min(1).max(160),
    description: z.string().default(""),
    category: z.string().min(1).default("programming"),
    level: z.string().min(1).default("beginner"),
    difficulty: difficulty.default("beginner"),
    language: z.string().min(1),
    estimated_minutes: z.number().int().min(1).default(60),
    order_index: z.number().int().min(0).default(0),
    is_published: z.boolean().default(true),
    lessons: z.array(contentLessonSchema),
  })
  .superRefine((track, ctx) => {
    const seen = new Set();
    track.lessons.forEach((lesson, index) => {
      if (seen.has(lesson.slug)) {
        ctx.addIssue({
          code: "custom",
          path: ["lessons", index, "slug"],
          message: `slug repetido na trilha: ${lesson.slug}`,
        });
      }
      seen.add(lesson.slug);
    });
  });

/** Converte uma trilha validada nas linhas de tracks e lessons (order_index pela posição). */
export function toDatabaseRows(track) {
  const { lessons, ...trackRow } = track;
  return {
    track: trackRow,
    lessons: lessons.map((lesson, index) => ({ ...lesson, order_index: index + 1 })),
  };
}

/** Converte linhas do banco no formato de arquivo (para o modo --export). */
export function fromDatabaseRows(trackRow, lessonRows) {
  const pick = (row, keys) => Object.fromEntries(keys.map((key) => [key, row[key]]));
  const trackKeys = ["slug", "title", "description", "category", "level", "difficulty", "language", "estimated_minutes", "order_index", "is_published"];
  const lessonKeys = ["slug", "title", "summary", "content_md", "starter_code", "solution_code", "language", "difficulty", "estimated_minutes", "xp_reward", "hints", "test_cases", "concepts", "assertions_json", "is_published"];
  return {
    ...pick(trackRow, trackKeys),
    description: trackRow.description ?? "",
    lessons: [...lessonRows]
      .sort((a, b) => a.order_index - b.order_index)
      .map((row) => pick(row, lessonKeys)),
  };
}
