import type { CoditSupabaseClient } from "@/lib/supabase/client";

export interface SlashLesson {
  id: string;
  slug: string;
  title: string;
  language: string;
}

export interface StuckLesson extends SlashLesson {
  code: string;
}

/** Lições começadas e ainda não concluídas, da tentativa mais recente para a mais antiga. */
export async function listStuckLessons(
  userId: string,
  client: CoditSupabaseClient,
  limit = 6,
): Promise<StuckLesson[]> {
  const { data: progress, error } = await client
    .from("user_lesson_progress")
    .select("lesson_id, best_code, last_attempt_at")
    .eq("user_id", userId)
    .neq("status", "completed")
    .gt("attempts_count", 0)
    .order("last_attempt_at", { ascending: false, nullsFirst: false })
    .limit(limit);
  if (error) throw error;
  const rows = (progress ?? []).filter((row) => row.best_code?.trim());
  if (rows.length === 0) return [];
  const { data: lessons, error: lessonsError } = await client
    .from("lessons")
    .select("id, slug, title, language")
    .in("id", rows.map((row) => row.lesson_id));
  if (lessonsError) throw lessonsError;
  const byId = new Map((lessons ?? []).map((lesson) => [lesson.id, lesson]));
  return rows.flatMap((row) => {
    const lesson = byId.get(row.lesson_id);
    return lesson ? [{ ...lesson, code: row.best_code ?? "" }] : [];
  });
}

/** Busca lições publicadas por título (para escolher a do duelo). */
export async function searchPublishedLessons(
  query: string,
  client: CoditSupabaseClient,
  limit = 8,
): Promise<SlashLesson[]> {
  // Caracteres especiais do `ilike`/`or` do PostgREST não entram na busca.
  const safe = query.replace(/[%_\\,().*]/g, " ").trim();
  let request = client
    .from("lessons")
    .select("id, slug, title, language")
    .eq("is_published", true)
    .order("title", { ascending: true })
    .limit(limit);
  if (safe) request = request.ilike("title", `%${safe}%`);
  const { data, error } = await request;
  if (error) throw error;
  return data ?? [];
}
