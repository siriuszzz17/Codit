// Seleção de lições para "Onde você travou": tentou, não concluiu, mais recente primeiro.

export interface StuckLessonCandidate {
  lesson: { id: string; slug: string; title: string; language: string };
  progress: { attempts_count: number; last_attempt_at: string | null } | null;
  status: "not_started" | "in_progress" | "completed";
}

export interface StuckLesson {
  id: string;
  slug: string;
  title: string;
  language: string;
  trackTitle: string;
  attempts: number;
  lastAttemptAt: string | null;
}

export function pickStuckLessons(
  tracks: readonly { track: { title: string }; lessons: readonly StuckLessonCandidate[] }[],
  limit = 3,
): StuckLesson[] {
  const stuck: StuckLesson[] = [];
  for (const { track, lessons } of tracks) {
    for (const item of lessons) {
      if (item.status !== "in_progress" || !item.progress || item.progress.attempts_count < 1) {
        continue;
      }
      stuck.push({
        id: item.lesson.id,
        slug: item.lesson.slug,
        title: item.lesson.title,
        language: item.lesson.language,
        trackTitle: track.title,
        attempts: item.progress.attempts_count,
        lastAttemptAt: item.progress.last_attempt_at,
      });
    }
  }
  return stuck
    .sort((a, b) => (b.lastAttemptAt ?? "").localeCompare(a.lastAttemptAt ?? ""))
    .slice(0, Math.max(0, limit));
}
