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

function csvCell(value: string | number | null): string {
  const text = value === null ? "" : String(value);
  // Neutraliza fórmulas ao abrir o CSV em planilhas (injeção de fórmula).
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",;\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** CSV do progresso da turma (separador `;`, compatível com Excel em pt-BR). */
export function buildProgressCsv(
  rows: readonly ClassroomProgressRow[],
  headers: {
    username: string;
    name: string;
    completed: string;
    total: string;
    percent: string;
    lastActivity: string;
  },
): string {
  const lines = [
    [
      headers.username,
      headers.name,
      headers.completed,
      headers.total,
      headers.percent,
      headers.lastActivity,
    ]
      .map(csvCell)
      .join(";"),
  ];
  for (const row of rows) {
    lines.push(
      [
        `@${row.username}`,
        row.full_name,
        row.completed_lessons,
        row.total_lessons,
        computeProgressPercent(row),
        row.last_activity ? row.last_activity.slice(0, 10) : null,
      ]
        .map(csvCell)
        .join(";"),
    );
  }
  return `﻿${lines.join("\r\n")}\r\n`;
}

export type DueDateStatus = "overdue" | "today" | "soon" | "later";

/** Situação de um prazo (`YYYY-MM-DD`) em relação a hoje; "soon" é até 3 dias. */
export function describeDueDate(
  dueDate: string,
  now: Date = new Date(),
): { status: DueDateStatus; days: number } {
  const [y, m, d] = dueDate.split("-").map(Number);
  const due = Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1);
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((due - today) / 86_400_000);
  if (days < 0) return { status: "overdue", days };
  if (days === 0) return { status: "today", days };
  if (days <= 3) return { status: "soon", days };
  return { status: "later", days };
}
