import { z } from "zod";

import {
  LIVE_QUIZ_MAX_QUESTIONS,
  LIVE_QUIZ_MIN_QUESTIONS,
  isValidJoinCode,
  normalizeJoinCode,
} from "@/modules/live-quiz/live-quiz-logic";
import type { LiveQuizStatus } from "@/lib/supabase/database.types";

export const LIVE_QUIZ_STATUSES = ["lobby", "question", "reveal", "finished"] as const;
export const liveQuizStatusSchema = z.enum(LIVE_QUIZ_STATUSES);

/** Evento único do canal: o apresentador avisa que o estado mudou; o jogador relê pela RPC. */
export const LIVE_QUIZ_STATE_EVENT = "quiz:state";

export function liveQuizTopic(quizId: string): string {
  return `codit:quiz:${quizId}`;
}

// `strict`: um payload com campos a mais (ex.: gabarito) é recusado, não ignorado.
export const liveQuizChannelEventSchema = z
  .object({
    v: z.literal(1),
    status: liveQuizStatusSchema,
    current_index: z.number().int().min(-1).max(LIVE_QUIZ_MAX_QUESTIONS - 1),
    sent_at: z.number().int().nonnegative(),
  })
  .strict();

export type LiveQuizChannelEvent = z.infer<typeof liveQuizChannelEventSchema>;

export function buildLiveQuizStateEvent(
  status: LiveQuizStatus,
  currentIndex: number,
  sentAt: number = Date.now(),
): LiveQuizChannelEvent {
  return { v: 1, status, current_index: currentIndex, sent_at: sentAt };
}

export const liveQuizJoinCodeSchema = z
  .string()
  .transform(normalizeJoinCode)
  .refine(isValidJoinCode, "Código inválido. São 6 letras ou números.");

export const liveQuizLanguageSchema = z.enum(["javascript", "python", "sql"]);

export type LiveQuizLanguage = z.infer<typeof liveQuizLanguageSchema>;

export const liveQuizCreateInputSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, "O nome do quiz precisa ter ao menos 2 caracteres.")
    .max(80, "O nome do quiz pode ter até 80 caracteres."),
  languages: z.array(liveQuizLanguageSchema).min(1, "Escolha ao menos uma linguagem.").max(3),
  questionCount: z.number().int().min(LIVE_QUIZ_MIN_QUESTIONS).max(LIVE_QUIZ_MAX_QUESTIONS),
  classroomId: z.uuid().nullable().default(null),
});

export type LiveQuizCreateInput = z.input<typeof liveQuizCreateInputSchema>;

const questionSchema = z.object({
  prompt: z.string(),
  code: z.string().nullable(),
  code_language: z.string().nullable(),
  options: z.array(z.string()).min(2).max(5),
});

const revealSchema = z.object({
  correct_index: z.number().int().min(0),
  explanation: z.string(),
  distribution: z.array(z.number().int().nonnegative()),
});

export const liveQuizStateSchema = z.object({
  id: z.string(),
  title: z.string(),
  status: liveQuizStatusSchema,
  is_host: z.boolean(),
  join_code: z.string(),
  classroom_id: z.string().nullable(),
  current_index: z.number().int(),
  question_count: z.number().int().positive(),
  question_started_at: z.string().nullable(),
  server_now: z.string(),
  time_limit_seconds: z.number().int().positive(),
  player_count: z.number().int().nonnegative(),
  answered_count: z.number().int().nonnegative(),
  question: questionSchema.nullable(),
  reveal: revealSchema.nullable(),
  my_answer: z
    .object({
      choice: z.number().int(),
      correct: z.boolean().optional(),
      points: z.number().int().optional(),
    })
    .nullable(),
  my_score: z.number().int().nullable(),
  my_rank: z.number().int().nullable(),
  players: z.array(z.string()).nullable(),
});

export type LiveQuizState = z.infer<typeof liveQuizStateSchema>;

export const liveQuizRevealSchema = revealSchema.extend({
  question_index: z.number().int(),
});

export const liveQuizScoreboardSchema = z.array(
  z.object({
    rank: z.coerce.number().int(),
    display_name: z.string(),
    score: z.coerce.number().int(),
    is_me: z.boolean(),
  }),
);

export type LiveQuizScoreboardRow = z.infer<typeof liveQuizScoreboardSchema>[number];

export const liveQuizLanguageOptionsSchema = z.array(
  z.object({
    language: liveQuizLanguageSchema,
    question_count: z.coerce.number().int(),
  }),
);

export type LiveQuizLanguageOption = z.infer<typeof liveQuizLanguageOptionsSchema>[number];
