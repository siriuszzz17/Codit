import { z } from "zod";
import {
  requireSupabaseClient,
  type CoditSupabaseClient,
} from "@/lib/supabase/client";
import { uuidSchema } from "@/modules/social/social-schemas";

/** Mínimo de pessoas que tentaram para a lição entrar entre as 10 piores. */
export const DROPOFF_MIN_SAMPLE = 5;
const WORST_COUNT = 10;

const count = z.coerce.number().int().nonnegative().catch(0);

/** Contrato de `admin_lesson_dropoff` (migração `20261226000005`). */
export const lessonDropoffRowSchema = z.object({
  lesson_id: uuidSchema,
  lesson_title: z.string(),
  lesson_order: z.coerce.number().int().catch(0),
  track_id: uuidSchema,
  track_title: z.string(),
  tried: count,
  passed: count,
  median_attempts: z.coerce.number().nonnegative().catch(0),
  stopped: count,
});

export const lessonDropoffSchema = z.array(lessonDropoffRowSchema);
export type LessonDropoffRow = z.infer<typeof lessonDropoffRowSchema>;

export type DropoffSortKey = "lesson" | "tried" | "passed" | "pass_rate" | "median_attempts" | "stopped";

export function passRate(row: Pick<LessonDropoffRow, "tried" | "passed">): number {
  return row.tried > 0 ? (row.passed / row.tried) * 100 : 0;
}

/** As 10 lições com menor taxa de aprovação, entre as que tiveram amostra mínima. */
export function worstLessonIds(rows: LessonDropoffRow[]): Set<string> {
  return new Set(
    rows
      .filter((row) => row.tried >= DROPOFF_MIN_SAMPLE)
      .sort((a, b) => passRate(a) - passRate(b) || b.tried - a.tried)
      .slice(0, WORST_COUNT)
      .map((row) => row.lesson_id),
  );
}

function sortValue(row: LessonDropoffRow, key: DropoffSortKey): number {
  switch (key) {
    case "lesson":
      return row.lesson_order;
    case "tried":
      return row.tried;
    case "passed":
      return row.passed;
    case "pass_rate":
      return passRate(row);
    case "median_attempts":
      return row.median_attempts;
    case "stopped":
      return row.stopped;
  }
}

export function sortDropoff(
  rows: LessonDropoffRow[],
  key: DropoffSortKey,
  direction: "asc" | "desc",
): LessonDropoffRow[] {
  const sign = direction === "asc" ? 1 : -1;
  return [...rows].sort(
    (a, b) =>
      sign * (sortValue(a, key) - sortValue(b, key)) ||
      a.track_title.localeCompare(b.track_title) ||
      a.lesson_order - b.lesson_order,
  );
}

export function filterDropoffByTrack(
  rows: LessonDropoffRow[],
  trackId: string | null,
): LessonDropoffRow[] {
  return trackId ? rows.filter((row) => row.track_id === trackId) : rows;
}

export function listDropoffTracks(rows: LessonDropoffRow[]): Array<{ id: string; title: string }> {
  const seen = new Map<string, string>();
  for (const row of rows) if (!seen.has(row.track_id)) seen.set(row.track_id, row.track_title);
  return [...seen].map(([id, title]) => ({ id, title }));
}

export async function getAdminLessonDropoff(
  days: number,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<LessonDropoffRow[]> {
  const { data, error } = await client.rpc("admin_lesson_dropoff", {
    p_days: Math.min(Math.max(Math.trunc(days) || 30, 1), 365),
  });
  if (error) {
    throw new Error(
      error.code === "42501"
        ? "Acesso restrito à equipe."
        : "Não foi possível carregar o funil por lição.",
    );
  }
  const parsed = lessonDropoffSchema.safeParse(data ?? []);
  if (!parsed.success) throw new Error("Resposta inesperada do funil por lição.");
  return parsed.data;
}
