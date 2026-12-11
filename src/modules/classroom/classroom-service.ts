import {
  requireSupabaseClient,
  type CoditSupabaseClient,
} from "@/lib/supabase/client";
import { extractSupabaseErrorMeta } from "@/lib/supabase/errors";
import {
  classroomDueDateSchema,
  classroomInviteCodeSchema,
  classroomNameSchema,
  type ClassroomAssignment,
  type ClassroomProgressRow,
  type ClassroomSummary,
} from "@/modules/classroom/classroom-schemas";
import { uuidSchema } from "@/modules/social/social-schemas";
import type { ClassroomWeeklySummaryRpcResult } from "@/lib/supabase/database.types";
import { weeklySummarySchema } from "@/modules/classroom/classroom-weekly-summary";

export class ClassroomServiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ClassroomServiceError";
  }
}

const DOMAIN_ERROR_CODES = new Set(["42501", "22023", "P0002"]);

function toClassroomError(
  error: unknown,
  fallback: string,
): ClassroomServiceError {
  const meta = extractSupabaseErrorMeta(error, {});
  const message =
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof (error as { message?: unknown }).message === "string"
      ? (error as { message: string }).message.trim()
      : "";
  if (meta.code && DOMAIN_ERROR_CODES.has(meta.code) && message) {
    return new ClassroomServiceError(message);
  }
  return new ClassroomServiceError(fallback);
}

function assertUuid(value: string, label: string): string {
  const parsed = uuidSchema.safeParse(value);
  if (!parsed.success) {
    throw new ClassroomServiceError(`${label} inválido.`);
  }
  return parsed.data;
}

export async function listMyClassrooms(
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<ClassroomSummary[]> {
  const { data, error } = await client.rpc("list_my_classrooms");
  if (error) {
    throw toClassroomError(error, "Não foi possível carregar suas turmas.");
  }
  return ((data ?? []) as ClassroomSummary[]).map((row) => ({
    ...row,
    member_count: Number(row.member_count),
  }));
}

export async function createClassroom(
  name: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<string> {
  const parsed = classroomNameSchema.safeParse(name);
  if (!parsed.success) {
    throw new ClassroomServiceError(
      parsed.error.issues[0]?.message ?? "Nome inválido.",
    );
  }
  const { data, error } = await client.rpc("create_classroom", {
    p_name: parsed.data,
  });
  if (error) throw toClassroomError(error, "Não foi possível criar a turma.");
  return data as string;
}

export async function joinClassroom(
  code: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<string> {
  const parsed = classroomInviteCodeSchema.safeParse(code);
  if (!parsed.success) {
    throw new ClassroomServiceError(
      parsed.error.issues[0]?.message ?? "Código inválido.",
    );
  }
  const { data, error } = await client.rpc("join_classroom", {
    p_code: parsed.data,
  });
  if (error) throw toClassroomError(error, "Não foi possível entrar na turma.");
  if (!data) {
    // A RPC devolve NULL para código inexistente (a falha conta no limite de 10 por hora).
    throw new ClassroomServiceError("Código de turma inválido.");
  }
  return data as string;
}

export async function leaveClassroom(
  classroomId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<void> {
  const { error } = await client.rpc("leave_classroom", {
    p_classroom_id: assertUuid(classroomId, "Turma"),
  });
  if (error) throw toClassroomError(error, "Não foi possível sair da turma.");
}

export async function deleteClassroom(
  classroomId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<void> {
  const { error } = await client.rpc("delete_classroom", {
    p_classroom_id: assertUuid(classroomId, "Turma"),
  });
  if (error) throw toClassroomError(error, "Não foi possível excluir a turma.");
}

export async function removeClassroomMember(
  classroomId: string,
  userId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<void> {
  const { error } = await client.rpc("remove_classroom_member", {
    p_classroom_id: assertUuid(classroomId, "Turma"),
    p_user_id: assertUuid(userId, "Aluno"),
  });
  if (error) throw toClassroomError(error, "Não foi possível remover o aluno.");
}

export async function assignTrackToClassroom(
  classroomId: string,
  trackId: string,
  dueDate: string | null,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<void> {
  const due = classroomDueDateSchema.safeParse(dueDate || null);
  if (!due.success)
    throw new ClassroomServiceError("Data de entrega inválida.");
  const { error } = await client.rpc("assign_track_to_classroom", {
    p_classroom_id: assertUuid(classroomId, "Turma"),
    p_track_id: assertUuid(trackId, "Trilha"),
    p_due_date: due.data,
  });
  if (error)
    throw toClassroomError(error, "Não foi possível atribuir a trilha.");
}

export async function unassignTrackFromClassroom(
  classroomId: string,
  trackId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<void> {
  const { error } = await client.rpc("unassign_track_from_classroom", {
    p_classroom_id: assertUuid(classroomId, "Turma"),
    p_track_id: assertUuid(trackId, "Trilha"),
  });
  if (error)
    throw toClassroomError(error, "Não foi possível remover a atribuição.");
}

export async function listClassroomAssignments(
  classroomId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<ClassroomAssignment[]> {
  const { data, error } = await client
    .from("classroom_assignments")
    .select("id, classroom_id, track_id, due_date")
    .eq("classroom_id", assertUuid(classroomId, "Turma"))
    .order("created_at", { ascending: true });
  if (error)
    throw toClassroomError(error, "Não foi possível carregar as atribuições.");
  return (data ?? []) as ClassroomAssignment[];
}

export async function getClassroomProgress(
  classroomId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<ClassroomProgressRow[]> {
  const { data, error } = await client.rpc("get_classroom_progress", {
    p_classroom_id: assertUuid(classroomId, "Turma"),
  });
  if (error)
    throw toClassroomError(error, "Não foi possível carregar o progresso.");
  return ((data ?? []) as ClassroomProgressRow[]).map((row) => ({
    ...row,
    completed_lessons: Number(row.completed_lessons),
    total_lessons: Number(row.total_lessons),
  }));
}

/** Consentimento LGPD do aluno para o professor rever as tentativas gravadas. */
export async function setClassroomReplayConsent(
  classroomId: string,
  consent: boolean,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<void> {
  const { error } = await client.rpc("set_classroom_replay_consent", {
    p_classroom_id: assertUuid(classroomId, "Turma"),
    p_consent: consent,
  });
  if (error) {
    throw toClassroomError(error, "Não foi possível atualizar o consentimento de replay.");
  }
}

/** Mapa user_id → consentimento de replay; o RLS limita às linhas visíveis ao usuário. */
export async function listReplayConsents(
  classroomId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<Map<string, boolean>> {
  const { data, error } = await client
    .from("classroom_members")
    .select("user_id, replay_consent")
    .eq("classroom_id", assertUuid(classroomId, "Turma"));
  if (error) {
    throw toClassroomError(error, "Não foi possível carregar os consentimentos de replay.");
  }
  return new Map(
    ((data ?? []) as Array<{ user_id: string; replay_consent: boolean | null }>).map((row) => [
      row.user_id,
      row.replay_consent === true,
    ]),
  );
}

/** Resumo da última semana da turma (só dono ou staff). */
export async function getClassroomWeeklySummary(
  classroomId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<ClassroomWeeklySummaryRpcResult> {
  const { data, error } = await client.rpc("get_classroom_weekly_summary", {
    p_classroom_id: assertUuid(classroomId, "Turma"),
  });
  if (error) throw toClassroomError(error, "Não foi possível carregar o resumo.");
  return weeklySummarySchema.parse(data);
}
