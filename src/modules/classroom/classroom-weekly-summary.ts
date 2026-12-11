import { z } from "zod";
import type { ClassroomWeeklySummaryRpcResult } from "@/lib/supabase/database.types";
import type { TranslationKey } from "@/modules/i18n/dictionaries/pt-br";
import type { TranslationParams } from "@/modules/i18n/i18n-service";

export const WEEKLY_SUMMARY_LIST_LIMIT = 10;

const count = z.coerce.number().int().nonnegative();

export const weeklySummarySchema = z.object({
  classroom_id: z.string(),
  classroom_name: z.string(),
  window_start: z.string(),
  window_end: z.string(),
  has_scope: z.boolean(),
  total_students: count,
  active_students: count,
  active_students_prev: count,
  lessons_completed: count,
  lessons_completed_prev: count,
  inactive_students: z.array(
    z.object({
      user_id: z.string(),
      username: z.string(),
      full_name: z.string().nullable(),
      last_activity: z.string().nullable(),
    }),
  ),
  hardest_lessons: z.array(
    z.object({
      lesson_id: z.string(),
      title: z.string(),
      failed_attempts: count,
      students: count,
      top_case_label: z.string().nullable(),
      top_case_failures: count,
    }),
  ),
  highlights: z.array(
    z.object({
      user_id: z.string(),
      username: z.string(),
      full_name: z.string().nullable(),
      completed: count,
      completed_prev: count,
    }),
  ),
});

type Translate = (key: TranslationKey, params?: TranslationParams) => string;
type FormatDate = (value: Date | string | number) => string;

/** Texto simples para colar em e-mail ou grupo da escola. Só @usuário, nunca e-mail. */
export function buildWeeklySummaryText(
  summary: ClassroomWeeklySummaryRpcResult,
  t: Translate,
  formatDate: FormatDate,
): string {
  const lines: string[] = [
    t("classroomSummary.text.heading", { name: summary.classroom_name }),
    t("classroomSummary.text.period", {
      from: formatDate(summary.window_start),
      to: formatDate(summary.window_end),
    }),
    "",
  ];

  if (!summary.has_scope) {
    lines.push(t("classroomSummary.text.noScope"), "");
  }

  lines.push(
    t("classroomSummary.text.active", {
      active: summary.active_students,
      total: summary.total_students,
      prev: summary.active_students_prev,
    }),
    t("classroomSummary.text.lessons", {
      count: summary.lessons_completed,
      prev: summary.lessons_completed_prev,
    }),
    "",
  );

  lines.push(t("classroomSummary.text.hardestTitle"));
  if (summary.hardest_lessons.length === 0) {
    lines.push(t("classroomSummary.text.hardestNone"));
  } else {
    for (const lesson of summary.hardest_lessons) {
      const base = t("classroomSummary.text.hardestItem", {
        title: lesson.title,
        attempts: lesson.failed_attempts,
        students: lesson.students,
      });
      lines.push(
        lesson.top_case_label
          ? `${base} ${t("classroomSummary.text.hardestCase", {
              label: lesson.top_case_label,
              count: lesson.top_case_failures,
            })}`
          : base,
      );
    }
  }
  lines.push("");

  lines.push(t("classroomSummary.text.inactiveTitle"));
  if (summary.inactive_students.length === 0) {
    lines.push(t("classroomSummary.text.inactiveNone"));
  } else {
    const shown = summary.inactive_students.slice(0, WEEKLY_SUMMARY_LIST_LIMIT);
    lines.push(shown.map((s) => `@${s.username}`).join(", "));
    const rest = summary.inactive_students.length - shown.length;
    if (rest > 0) lines.push(t("classroomSummary.text.inactiveMore", { count: rest }));
  }
  lines.push("");

  lines.push(t("classroomSummary.text.highlightsTitle"));
  if (summary.highlights.length === 0) {
    lines.push(t("classroomSummary.text.highlightsNone"));
  } else {
    for (const item of summary.highlights) {
      lines.push(
        t("classroomSummary.text.highlightsItem", {
          username: item.username,
          count: item.completed,
          prev: item.completed_prev,
        }),
      );
    }
  }

  return lines.join("\n");
}
