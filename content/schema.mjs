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

// Lições interativas: bloco ```codit-interaction (JSON) dentro de content_md.
// Espelha src/modules/learning/lesson-interaction.ts (o teste
// tests/unit/lesson-interaction.test.ts confere que os dois aceitam os mesmos arquivos).
export const SCENE_KINDS = [
  "lamp", "plant", "traffic", "rocket", "vault", "coffee", "cake", "robot",
  "thermostat", "register", "conveyor", "bridge", "aquarium", "music", "heart", "weather",
];

const FENCE_PATTERN = /```codit-interaction[^\n]*\n([\s\S]*?)\n?```/m;
const SLOT_PATTERN = /\{\{(\d+)\}\}/g;

const controlSchema = z.object({
  type: z.enum(["toggle", "number", "select", "text"]),
  id: z.string().regex(/^[a-z][a-z0-9_]{0,23}$/),
  label: z.string().min(1).max(40),
});

export const contentInteractionSchema = z
  .object({
    version: z.literal(1).default(1),
    mode: z.enum(["code", "blocks", "order"]).default("code"),
    scene: z
      .object({
        kind: z.enum(SCENE_KINDS),
        caption: z.string().max(160).optional(),
        success: z.string().max(160).optional(),
        fail: z.string().max(160).optional(),
      })
      .optional(),
    blocks: z
      .object({ template: z.string().min(1).max(4000), chips: z.array(z.string().min(1).max(80)).min(1).max(16) })
      .optional(),
    order: z.object({ lines: z.array(z.string().max(160)).min(2).max(16) }).optional(),
    playground: z
      .object({
        prompt: z.string().max(160).optional(),
        expression: z.string().min(1).max(400),
        output: z.enum(["boolean", "number", "text"]).default("boolean"),
        max: z.number().positive().optional(),
        onValues: z.array(z.string().max(60)).max(8).optional(),
        controls: z.array(controlSchema.passthrough()).min(1).max(4),
      })
      .optional(),
  })
  .superRefine((value, ctx) => {
    if (value.mode === "blocks") {
      const slots = value.blocks ? [...value.blocks.template.matchAll(SLOT_PATTERN)].map((m) => Number(m[1])) : [];
      const sorted = [...slots].sort((a, b) => a - b);
      if (!value.blocks || slots.length === 0 || sorted.some((slot, index) => slot !== index)) {
        ctx.addIssue({ code: "custom", path: ["blocks"], message: "modo blocks pede lacunas {{0}}, {{1}}... sem repetir" });
      } else if (value.blocks.chips.length < slots.length) {
        ctx.addIssue({ code: "custom", path: ["blocks", "chips"], message: "faltam blocos para as lacunas" });
      }
    }
    if (value.mode === "order" && !value.order) {
      ctx.addIssue({ code: "custom", path: ["order"], message: "modo order pede order.lines" });
    }
    if (value.playground) {
      const ids = new Set(value.playground.controls.map((control) => control.id));
      for (const match of value.playground.expression.matchAll(/\{\{([a-z][a-z0-9_]*)\}\}/g)) {
        if (!ids.has(match[1])) {
          ctx.addIssue({ code: "custom", path: ["playground"], message: `controle inexistente: ${match[1]}` });
        }
      }
    }
  });

/** Lê o JSON do bloco codit-interaction (null se a lição não tiver). Lança se o JSON for inválido. */
export function readInteraction(contentMd) {
  const match = FENCE_PATTERN.exec(contentMd ?? "");
  if (!match) return null;
  return contentInteractionSchema.parse(JSON.parse(match[1]));
}

/** Monta o código a partir do template e confere se a solução usa só os blocos oferecidos. */
export function blocksMatchSolution(template, chips, solution) {
  const parts = template.split(SLOT_PATTERN);
  let pattern = "^";
  for (let i = 0; i < parts.length; i += 1) {
    pattern += i % 2 === 0 ? parts[i].replace(/[.*+?^${}()|[\]\\]/g, "\\$&") : "([\\s\\S]+?)";
  }
  const match = new RegExp(`${pattern}\\s*$`).exec(solution.replace(/\r\n/g, "\n"));
  if (!match) return false;
  const pool = [...chips];
  for (const captured of match.slice(1)) {
    const index = pool.indexOf(captured);
    if (index < 0) return false;
    pool.splice(index, 1);
  }
  return true;
}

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
  )
  .superRefine((lesson, ctx) => {
    let interaction = null;
    try {
      interaction = readInteraction(lesson.content_md);
    } catch (error) {
      ctx.addIssue({
        code: "custom",
        path: ["content_md"],
        message: `codit-interaction inválido: ${error instanceof Error ? error.message.slice(0, 300) : error}`,
      });
      return;
    }
    if (!interaction || !lesson.solution_code) return;
    if (interaction.mode === "blocks" && interaction.blocks &&
      !blocksMatchSolution(interaction.blocks.template, interaction.blocks.chips, lesson.solution_code)) {
      ctx.addIssue({ code: "custom", path: ["solution_code"], message: "a solução não sai do template com os blocos oferecidos" });
    }
    if (interaction.mode === "order" && interaction.order &&
      interaction.order.lines.join("\n") !== lesson.solution_code.replace(/\r\n/g, "\n").replace(/\n+$/, "")) {
      ctx.addIssue({ code: "custom", path: ["solution_code"], message: "order.lines precisa ser a solução linha a linha" });
    }
  });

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
