import {
  requireSupabaseClient,
  type CoditSupabaseClient,
} from "@/lib/supabase/client";
import type { LiveQuizStatus } from "@/lib/supabase/database.types";
import { extractSupabaseErrorMeta } from "@/lib/supabase/errors";
import {
  liveQuizCreateInputSchema,
  liveQuizJoinCodeSchema,
  liveQuizRevealSchema,
  liveQuizScoreboardSchema,
  liveQuizStateSchema,
  liveQuizStatusSchema,
  liveQuizLanguageOptionsSchema,
  type LiveQuizCreateInput,
  type LiveQuizScoreboardRow,
  type LiveQuizState,
  type LiveQuizLanguageOption,
} from "@/modules/live-quiz/live-quiz-schemas";
import { uuidSchema } from "@/modules/social/social-schemas";

export class LiveQuizServiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LiveQuizServiceError";
  }
}

const DOMAIN_ERROR_CODES = new Set(["42501", "22023", "P0001"]);

function toLiveQuizError(error: unknown, fallback: string): LiveQuizServiceError {
  const meta = extractSupabaseErrorMeta(error, {});
  const message =
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof (error as { message?: unknown }).message === "string"
      ? (error as { message: string }).message.trim()
      : "";
  if (meta.code && DOMAIN_ERROR_CODES.has(meta.code) && message) {
    return new LiveQuizServiceError(message);
  }
  return new LiveQuizServiceError(fallback);
}

function assertQuizId(quizId: string): string {
  const parsed = uuidSchema.safeParse(quizId);
  if (!parsed.success) throw new LiveQuizServiceError("Quiz inválido.");
  return parsed.data;
}

export async function listLiveQuizLanguages(
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<LiveQuizLanguageOption[]> {
  const { data, error } = await client.rpc("list_live_quiz_languages");
  if (error) throw toLiveQuizError(error, "Não foi possível carregar as linguagens.");
  return liveQuizLanguageOptionsSchema.parse(data ?? []);
}

export async function createLiveQuiz(
  input: LiveQuizCreateInput,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<string> {
  const parsed = liveQuizCreateInputSchema.safeParse(input);
  if (!parsed.success) {
    throw new LiveQuizServiceError(parsed.error.issues[0]?.message ?? "Dados inválidos.");
  }
  const { data, error } = await client.rpc("create_live_quiz", {
    p_title: parsed.data.title,
    p_languages: parsed.data.languages,
    p_question_count: parsed.data.questionCount,
    p_classroom_id: parsed.data.classroomId,
  });
  if (error || typeof data !== "string") {
    throw toLiveQuizError(error, "Não foi possível criar o quiz.");
  }
  return data;
}

export async function joinLiveQuiz(
  code: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<string> {
  const parsed = liveQuizJoinCodeSchema.safeParse(code);
  if (!parsed.success) {
    throw new LiveQuizServiceError(parsed.error.issues[0]?.message ?? "Código inválido.");
  }
  const { data, error } = await client.rpc("join_live_quiz", { p_code: parsed.data });
  if (error) throw toLiveQuizError(error, "Não foi possível entrar no quiz.");
  if (typeof data !== "string") {
    throw new LiveQuizServiceError("Nenhum quiz aberto com esse código.");
  }
  return data;
}

type HostRpc = "start_live_quiz" | "next_live_quiz_question" | "end_live_quiz";

async function runHostAction(
  rpc: HostRpc,
  quizId: string,
  client: CoditSupabaseClient,
): Promise<LiveQuizStatus> {
  const { data, error } = await client.rpc(rpc, { p_quiz_id: assertQuizId(quizId) });
  if (error) throw toLiveQuizError(error, "Não foi possível atualizar o quiz.");
  return liveQuizStatusSchema.parse(data);
}

export function startLiveQuiz(quizId: string, client = requireSupabaseClient()) {
  return runHostAction("start_live_quiz", quizId, client);
}

export function nextLiveQuizQuestion(quizId: string, client = requireSupabaseClient()) {
  return runHostAction("next_live_quiz_question", quizId, client);
}

export function endLiveQuiz(quizId: string, client = requireSupabaseClient()) {
  return runHostAction("end_live_quiz", quizId, client);
}

export async function revealLiveQuiz(
  quizId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
) {
  const { data, error } = await client.rpc("reveal_live_quiz", {
    p_quiz_id: assertQuizId(quizId),
  });
  if (error) throw toLiveQuizError(error, "Não foi possível mostrar a resposta.");
  return liveQuizRevealSchema.parse(data);
}

export async function answerLiveQuiz(
  quizId: string,
  questionIndex: number,
  choice: number,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<void> {
  const { error } = await client.rpc("answer_live_quiz", {
    p_quiz_id: assertQuizId(quizId),
    p_question_index: questionIndex,
    p_choice: choice,
  });
  if (error) throw toLiveQuizError(error, "Não foi possível enviar a resposta.");
}

export async function getLiveQuizState(
  quizId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<LiveQuizState> {
  const { data, error } = await client.rpc("get_live_quiz_state", {
    p_quiz_id: assertQuizId(quizId),
  });
  if (error) throw toLiveQuizError(error, "Não foi possível carregar o quiz.");
  return liveQuizStateSchema.parse(data);
}

export async function getLiveQuizScoreboard(
  quizId: string,
  limit = 10,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<LiveQuizScoreboardRow[]> {
  const { data, error } = await client.rpc("get_live_quiz_scoreboard", {
    p_quiz_id: assertQuizId(quizId),
    p_limit: limit,
  });
  if (error) throw toLiveQuizError(error, "Não foi possível carregar o placar.");
  return liveQuizScoreboardSchema.parse(data ?? []);
}
