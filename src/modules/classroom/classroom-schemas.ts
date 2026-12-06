import { z } from "zod";

export const MAX_CLASSROOMS_PER_OWNER = 5;
export const MAX_CLASSROOM_MEMBERS = 100;

export const classroomNameSchema = z
  .string()
  .trim()
  .min(2, "O nome da turma deve ter ao menos 2 caracteres.")
  .max(80, "O nome da turma deve ter no máximo 80 caracteres.");

export const classroomInviteCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{8}$/, "O código da turma tem 8 letras ou números.");

export const classroomDueDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.")
  .nullable();

export type ClassroomRole = "owner" | "member";

export interface ClassroomSummary {
  id: string;
  name: string;
  role: ClassroomRole;
  invite_code: string | null;
  owner_username: string;
  member_count: number;
  created_at: string;
}

export interface ClassroomAssignment {
  id: string;
  classroom_id: string;
  track_id: string;
  due_date: string | null;
}

export interface ClassroomProgressRow {
  user_id: string;
  username: string;
  full_name: string | null;
  completed_lessons: number;
  total_lessons: number;
  last_activity: string | null;
}

/** Percentual (0 a 100) concluído; 0 quando não há lições atribuídas. */
export function computeProgressPercent(row: {
  completed_lessons: number;
  total_lessons: number;
}): number {
  if (row.total_lessons <= 0) return 0;
  return Math.min(
    100,
    Math.round((row.completed_lessons / row.total_lessons) * 100),
  );
}
