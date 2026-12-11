import {
  requireSupabaseClient,
  type CoditSupabaseClient,
} from "@/lib/supabase/client";
import type { StudySessionRpcResult } from "@/lib/supabase/database.types";
import { toLearningRpcError } from "@/modules/learning/rpc-errors";
import { uuidSchema } from "@/modules/social/social-schemas";

export type StudySession = StudySessionRpcResult;

function assertUuid(value: string, label: string): string {
  const parsed = uuidSchema.safeParse(value);
  if (!parsed.success) throw new Error(`${label} inválido.`);
  return parsed.data;
}

/** Link da lição em modo "Estudar junto". */
export function buildStudyLessonHref(lessonSlug: string, sessionId: string): string {
  return `/trilhas/licao?slug=${encodeURIComponent(lessonSlug)}&estudo=${encodeURIComponent(sessionId)}`;
}

export async function createStudySession(
  conversationId: string,
  lessonId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<StudySession> {
  const { data, error } = await client.rpc("create_study_session", {
    p_conversation_id: assertUuid(conversationId, "Conversa"),
    p_lesson_id: assertUuid(lessonId, "Lição"),
  });
  if (error || !data) {
    throw toLearningRpcError(error, "Não foi possível criar o estudo junto.");
  }
  return data as StudySession;
}

/** Convidado ativa a sessão; para o anfitrião só devolve o estado atual. */
export async function acceptStudySession(
  sessionId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<StudySession> {
  const { data, error } = await client.rpc("accept_study_session", {
    p_session_id: assertUuid(sessionId, "Estudo"),
  });
  if (error || !data) {
    throw toLearningRpcError(error, "Não foi possível entrar no estudo.");
  }
  return data as StudySession;
}

export async function getStudySession(
  sessionId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<StudySession> {
  const { data, error } = await client.rpc("get_study_session", {
    p_session_id: assertUuid(sessionId, "Estudo"),
  });
  if (error || !data) {
    throw toLearningRpcError(error, "Não foi possível carregar o estudo.");
  }
  return data as StudySession;
}

export async function endStudySession(
  sessionId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<void> {
  const { error } = await client.rpc("end_study_session", {
    p_session_id: assertUuid(sessionId, "Estudo"),
  });
  if (error) throw toLearningRpcError(error, "Não foi possível encerrar o estudo.");
}
