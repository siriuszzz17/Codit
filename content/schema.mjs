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

// Explicação animada (trilha tutorial): bloco ```codit-explainer dentro de content_md.
// Espelha src/modules/learning/lesson-explainer.ts.
const EXPLAINER_PATTERN = /```codit-explainer[^\n]*\n([\s\S]*?)\n?```/m;

const explainerValueSchema = z.lazy(() =>
  z.union([
    z.object({ t: z.enum(["int", "float"]), v: z.number() }),
    z.object({ t: z.literal("str"), v: z.string().max(400) }),
    z.object({ t: z.literal("bool"), v: z.boolean() }),
    z.object({ t: z.literal("none") }),
    z.object({ t: z.enum(["fn", "cls"]), v: z.string().max(60) }),
    z.object({ t: z.literal("list"), v: z.array(explainerValueSchema).max(24) }),
    z.object({ t: z.literal("dict"), v: z.array(z.tuple([z.string().max(60), explainerValueSchema])).max(16) }),
    z.object({ t: z.literal("obj"), cls: z.string().max(60), v: z.array(z.tuple([z.string().max(60), explainerValueSchema])).max(16) }),
  ]),
);

const explainerScenarioSchema = z
  .object({
    label: z.string().min(1).max(40),
    code: z.string().min(1).max(2000),
    steps: z
      .array(
        z.object({
          l: z.number().int().min(1),
          f: z.array(z.object({
            name: z.string().min(1).max(60),
            vars: z.array(z.tuple([z.string().min(1).max(60), explainerValueSchema])).max(16),
          })).min(1).max(6),
          o: z.string().max(400).optional(),
          k: z.enum(["line", "call", "return"]).default("line"),
          r: explainerValueSchema.optional(),
          n: z.string().min(1).max(320),
        }),
      )
      .min(1)
      .max(80),
    checkpoint: z
      .object({
        step: z.number().int().min(0),
        question: z.string().min(1).max(200),
        options: z.array(z.string().min(1).max(80)).min(2).max(4),
        answer: z.number().int().min(0),
        explain: z.string().min(1).max(320),
      })
      .optional(),
  })
  .superRefine((scenario, ctx) => {
    const lineCount = scenario.code.split("\n").length;
    scenario.steps.forEach((step, index) => {
      if (step.l > lineCount) ctx.addIssue({ code: "custom", path: ["steps", index, "l"], message: "linha fora do código" });
    });
    const checkpoint = scenario.checkpoint;
    if (checkpoint && checkpoint.step >= scenario.steps.length) {
      ctx.addIssue({ code: "custom", path: ["checkpoint", "step"], message: "checkpoint depois do último passo" });
    }
    if (checkpoint && checkpoint.answer >= checkpoint.options.length) {
      ctx.addIssue({ code: "custom", path: ["checkpoint", "answer"], message: "answer fora das opções" });
    }
  });

export const contentExplainerSchema = z.object({
  version: z.literal(1).default(1),
  intro: z.string().min(1).max(3000),
  scenarios: z.array(explainerScenarioSchema).min(1).max(4),
  recap: z.array(z.string().min(1).max(200)).min(1).max(5),
});

/** Lê o bloco codit-explainer (null se a lição não tiver). Lança se for inválido. */
export function readExplainer(contentMd) {
  const match = EXPLAINER_PATTERN.exec(contentMd ?? "");
  if (!match) return null;
  return contentExplainerSchema.parse(JSON.parse(match[1]));
}

// Mini prova do fim da trilha: 5 questões de múltipla escolha (tabela track_exam_questions).
export const EXAM_SIZE = 5;

export const contentExamQuestionSchema = z
  .object({
    prompt: z.string().min(1).max(600),
    code: z.string().max(1500).optional(),
    code_language: z.string().min(1).max(20).optional(),
    options: z.array(z.string().min(1).max(200)).min(2).max(5),
    answer: z.number().int().min(0),
    explanation: z.string().min(1).max(800),
  })
  .refine((question) => question.answer < question.options.length, {
    message: "answer fora das opções",
    path: ["answer"],
  })
  .refine((question) => new Set(question.options).size === question.options.length, {
    message: "opções repetidas",
    path: ["options"],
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
    try {
      readExplainer(lesson.content_md);
    } catch (error) {
      ctx.addIssue({
        code: "custom",
        path: ["content_md"],
        message: `codit-explainer inválido: ${error instanceof Error ? error.message.slice(0, 300) : error}`,
      });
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
    exam: z.array(contentExamQuestionSchema).max(10).default([]),
  })
  .superRefine((track, ctx) => {
    if (track.exam.length > 0 && track.exam.length !== EXAM_SIZE) {
      ctx.addIssue({ code: "custom", path: ["exam"], message: `a mini prova tem ${EXAM_SIZE} questões` });
    }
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

/** Converte uma trilha validada nas linhas de tracks, lessons e track_exam_questions (ordem pela posição). */
export function toDatabaseRows(track) {
  const { lessons, exam = [], ...trackRow } = track;
  return {
    track: trackRow,
    lessons: lessons.map((lesson, index) => ({ ...lesson, order_index: index + 1 })),
    exam: exam.map((question, index) => ({
      position: index + 1,
      prompt: question.prompt,
      code: question.code ?? null,
      code_language: question.code_language ?? null,
      options: question.options,
      correct_index: question.answer,
      explanation: question.explanation,
      is_published: true,
    })),
  };
}

/** Converte linhas do banco no formato de arquivo (para o modo --export). */
export function fromDatabaseRows(trackRow, lessonRows, examRows = []) {
  const pick = (row, keys) => Object.fromEntries(keys.map((key) => [key, row[key]]));
  const trackKeys = ["slug", "title", "description", "category", "level", "difficulty", "language", "estimated_minutes", "order_index", "is_published"];
  const lessonKeys = ["slug", "title", "summary", "content_md", "starter_code", "solution_code", "language", "difficulty", "estimated_minutes", "xp_reward", "hints", "test_cases", "concepts", "assertions_json", "is_published"];
  return {
    ...pick(trackRow, trackKeys),
    description: trackRow.description ?? "",
    lessons: [...lessonRows]
      .sort((a, b) => a.order_index - b.order_index)
      .map((row) => pick(row, lessonKeys)),
    exam: [...examRows]
      .sort((a, b) => a.position - b.position)
      .map((row) => ({
        prompt: row.prompt,
        ...(row.code ? { code: row.code } : {}),
        ...(row.code_language ? { code_language: row.code_language } : {}),
        options: row.options,
        answer: row.correct_index,
        explanation: row.explanation,
      })),
  };
}
