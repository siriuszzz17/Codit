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

// Diário de erros: casos de teste que mais falharam para o próprio aluno, por lição.

export interface ErrorJournalSubmission {
  lesson_id: string;
  passed: boolean;
  failed_case_ids: readonly string[] | null;
  created_at: string;
}

export interface ErrorJournalLesson {
  id: string;
  slug: string;
  title: string;
  language: string;
  trackTitle: string;
  testCases: readonly { id: string; label: string }[];
}

export interface ErrorJournalCase {
  id: string;
  label: string;
  count: number;
}

export interface ErrorJournalEntry {
  lessonId: string;
  slug: string;
  title: string;
  language: string;
  trackTitle: string;
  /** Execuções reprovadas registradas nesta lição. */
  failedRuns: number;
  cases: ErrorJournalCase[];
  lastFailedAt: string;
  /** A lição passou depois da última falha. */
  resolved: boolean;
}

/**
 * Agrega as submissões próprias (RLS) por lição. Pendentes primeiro, depois quem
 * mais falhou, depois a falha mais recente.
 */
export function buildErrorJournal(
  submissions: readonly ErrorJournalSubmission[],
  lessons: readonly ErrorJournalLesson[],
  options: { limit?: number; casesPerLesson?: number } = {},
): ErrorJournalEntry[] {
  const limit = Math.max(0, options.limit ?? 6);
  const casesPerLesson = Math.max(0, options.casesPerLesson ?? 3);
  const lessonById = new Map(lessons.map((lesson) => [lesson.id, lesson]));
  const groups = new Map<
    string,
    {
      failedRuns: number;
      caseCounts: Map<string, number>;
      lastFailedAt: string;
      lastPassedAt: string | null;
    }
  >();

  for (const submission of submissions) {
    if (!lessonById.has(submission.lesson_id)) continue;
    let group = groups.get(submission.lesson_id);
    if (!group) {
      group = { failedRuns: 0, caseCounts: new Map(), lastFailedAt: "", lastPassedAt: null };
      groups.set(submission.lesson_id, group);
    }
    if (submission.passed) {
      if (!group.lastPassedAt || submission.created_at > group.lastPassedAt) {
        group.lastPassedAt = submission.created_at;
      }
      continue;
    }
    group.failedRuns += 1;
    if (submission.created_at > group.lastFailedAt) group.lastFailedAt = submission.created_at;
    for (const caseId of new Set(submission.failed_case_ids ?? [])) {
      group.caseCounts.set(caseId, (group.caseCounts.get(caseId) ?? 0) + 1);
    }
  }

  const entries: ErrorJournalEntry[] = [];
  for (const [lessonId, group] of groups) {
    const lesson = lessonById.get(lessonId);
    if (!lesson || group.failedRuns === 0) continue;
    const labels = new Map(lesson.testCases.map((testCase) => [testCase.id, testCase.label]));
    const cases = [...group.caseCounts.entries()]
      .map(([id, count]) => ({ id, label: labels.get(id) ?? id, count }))
      .sort((a, b) => b.count - a.count || a.id.localeCompare(b.id))
      .slice(0, casesPerLesson);
    entries.push({
      lessonId,
      slug: lesson.slug,
      title: lesson.title,
      language: lesson.language,
      trackTitle: lesson.trackTitle,
      failedRuns: group.failedRuns,
      cases,
      lastFailedAt: group.lastFailedAt,
      resolved: group.lastPassedAt !== null && group.lastPassedAt > group.lastFailedAt,
    });
  }

  return entries
    .sort(
      (a, b) =>
        Number(a.resolved) - Number(b.resolved) ||
        b.failedRuns - a.failedRuns ||
        b.lastFailedAt.localeCompare(a.lastFailedAt),
    )
    .slice(0, limit);
}
