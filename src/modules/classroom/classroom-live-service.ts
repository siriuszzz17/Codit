import {
  requireSupabaseClient,
  type CoditSupabaseClient,
} from "@/lib/supabase/client";
import type {
  ActiveLiveSessionRpcRow,
  ClassroomLiveActivity,
  ClassroomLiveStatusRow,
} from "@/lib/supabase/database.types";
import { toLearningRpcError } from "@/modules/learning/rpc-errors";

export type ActiveLiveSession = ActiveLiveSessionRpcRow;
export type LiveStudentStatus = ClassroomLiveStatusRow;

export const LIVE_STATUS_DEBOUNCE_MS = 2000;
export const LIVE_CODE_SNAPSHOT_MAX = 20_000;
/** Sem atualização há este tempo, o aluno aparece como ausente no painel. */
export const LIVE_STALE_AFTER_MS = 90_000;
export const LIVE_HELP_MESSAGE_MAX = 200;
export const LIVE_NOTE_MAX = 400;

/** Tópico privado do canal Realtime da aula (só transporta postgres_changes). */
export function classroomLiveTopic(classroomId: string): string {
  return `codit:classlive:${classroomId}`;
}

export async function getMyActiveLiveSessions(
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<ActiveLiveSession[]> {
  const { data, error } = await client.rpc("get_my_active_live_sessions");
  if (error) throw toLearningRpcError(error, "Não foi possível verificar a aula ao vivo.");
  return (data ?? []) as ActiveLiveSession[];
}

export async function startClassroomLiveSession(
  classroomId: string,
  lessonId: string | null,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<string> {
  const { data, error } = await client.rpc("start_classroom_live_session", {
    p_classroom_id: classroomId,
    p_lesson_id: lessonId,
  });
  if (error) throw toLearningRpcError(error, "Não foi possível iniciar a aula ao vivo.");
  return data as string;
}

export async function endClassroomLiveSession(
  sessionId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<void> {
  const { error } = await client.rpc("end_classroom_live_session", {
    p_session_id: sessionId,
  });
  if (error) throw toLearningRpcError(error, "Não foi possível encerrar a aula.");
}

export interface LiveStatusReport {
  sessionId: string;
  lessonId: string | null;
  activity: ClassroomLiveActivity;
  passedCases: number;
  totalCases: number;
  codeSnapshot: string | null;
  helpRequested: boolean;
  helpMessage: string | null;
}

export async function reportClassroomLiveStatus(
  report: LiveStatusReport,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<void> {
  const { error } = await client.rpc("report_classroom_live_status", {
    p_session_id: report.sessionId,
    p_lesson_id: report.lessonId,
    p_activity: report.activity,
    p_passed_cases: report.passedCases,
    p_total_cases: report.totalCases,
    p_code_snapshot:
      report.codeSnapshot === null
        ? null
        : report.codeSnapshot.slice(0, LIVE_CODE_SNAPSHOT_MAX),
    p_help_requested: report.helpRequested,
    p_help_message: report.helpMessage?.slice(0, LIVE_HELP_MESSAGE_MAX) ?? null,
  });
  if (error) throw toLearningRpcError(error, "Não foi possível enviar seu status da aula.");
}

export async function sendClassroomLiveNote(
  sessionId: string,
  userId: string,
  note: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<void> {
  const trimmed = note.trim();
  if (!trimmed || trimmed.length > LIVE_NOTE_MAX) {
    throw new Error(`Escreva uma orientação de 1 a ${LIVE_NOTE_MAX} caracteres.`);
  }
  const { error } = await client.rpc("send_classroom_live_note", {
    p_session_id: sessionId,
    p_user_id: userId,
    p_note: trimmed,
  });
  if (error) throw toLearningRpcError(error, "Não foi possível enviar a orientação.");
}

export async function listLiveStatuses(
  sessionId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<LiveStudentStatus[]> {
  const { data, error } = await client
    .from("classroom_live_status")
    .select("*")
    .eq("session_id", sessionId);
  if (error) throw toLearningRpcError(error, "Não foi possível carregar a turma ao vivo.");
  return (data ?? []) as LiveStudentStatus[];
}

export type LiveBoardState = "help" | "failing" | "passed" | "working" | "idle" | "away";

/** Estado exibido no painel do professor; pedido de ajuda vem antes de tudo. */
export function deriveLiveBoardState(
  status: LiveStudentStatus,
  now: number = Date.now(),
): LiveBoardState {
  if (status.help_requested) return "help";
  if (now - Date.parse(status.updated_at) > LIVE_STALE_AFTER_MS) return "away";
  if (status.activity === "passed") return "passed";
  if (status.activity === "failing") return "failing";
  if (status.activity === "typing" || status.activity === "running") return "working";
  return "idle";
}

const BOARD_ORDER: Record<LiveBoardState, number> = {
  help: 0,
  failing: 1,
  working: 2,
  idle: 3,
  passed: 4,
  away: 5,
};

export function sortLiveStatuses(
  statuses: readonly LiveStudentStatus[],
  now: number = Date.now(),
): LiveStudentStatus[] {
  return [...statuses].sort((a, b) => {
    const order =
      BOARD_ORDER[deriveLiveBoardState(a, now)] - BOARD_ORDER[deriveLiveBoardState(b, now)];
    if (order !== 0) return order;
    return Date.parse(b.updated_at) - Date.parse(a.updated_at);
  });
}
