import { z } from "zod";

import {
  lessonHintSchema,
  lessonSlugSchema,
  lessonTestCaseSchema,
} from "@/modules/learning/learning-schemas";

/** Asserção estilo Python: expressão avaliada como verdadeira. */
export const lessonAssertionSchema = z.object({
  id: z.string().trim().min(1).max(40),
  label: z.string().trim().min(1).max(140),
  expression: z.string().trim().min(1).max(500),
});

function jsonList<T extends z.ZodType>(item: T, max: number, label: string) {
  return z
    .string()
    .transform((raw, ctx) => {
      const text = raw.trim();
      if (!text) return [];
      try {
        return JSON.parse(text) as unknown;
      } catch {
        ctx.addIssue({ code: "custom", message: `${label}: JSON inválido.` });
        return z.NEVER;
      }
    })
    .pipe(
      z
        .array(item, { error: `${label}: deve ser uma lista.` })
        .max(max, `${label}: no máximo ${max} itens.`),
    );
}

export const adminLessonFormSchema = z.object({
  id: z.string().uuid().nullable(),
  trackId: z.string().uuid("Escolha uma trilha."),
  slug: lessonSlugSchema,
  title: z.string().trim().min(1, "Informe o título.").max(160),
  summary: z.string().trim().max(600),
  contentMd: z.string().max(30000),
  starterCode: z.string().max(20000),
  solutionCode: z.string().max(20000),
  language: z.enum(["javascript", "python", "typescript", "sql"]),
  orderIndex: z.coerce.number().int().min(0),
  xpReward: z.coerce.number().int().min(1).max(1000),
  estimatedMinutes: z.coerce.number().int().min(1).max(240),
  hints: jsonList(lessonHintSchema, 10, "Dicas"),
  testCases: jsonList(lessonTestCaseSchema, 30, "Casos de teste"),
  assertions: jsonList(lessonAssertionSchema, 30, "Asserções"),
  isPublished: z.boolean(),
});

export type AdminLessonFormInput = Omit<
  z.input<typeof adminLessonFormSchema>,
  | "hints"
  | "testCases"
  | "assertions"
  | "orderIndex"
  | "xpReward"
  | "estimatedMinutes"
> & {
  /** Números e JSON ficam como texto no formulário. */
  orderIndex: string;
  xpReward: string;
  estimatedMinutes: string;
  hints: string;
  testCases: string;
  assertions: string;
};
export type AdminLessonFormOutput = z.output<typeof adminLessonFormSchema>;
