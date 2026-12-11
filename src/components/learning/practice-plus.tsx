"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { FlashReview, countDueFlashCards, flashReviewStore } from "@/components/learning/flash-review";
import { Button } from "@/components/ui/button";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useI18n } from "@/modules/i18n/i18n-provider";
import type { TrackWithLessonsAndProgress } from "@/modules/learning/learning-service";
import { resolveFlashLanguages } from "@/modules/learning/flash-review";
import {
  buildErrorJournal,
  type ErrorJournalLesson,
  type ErrorJournalSubmission,
} from "@/modules/roadmap/practice";

/** Linguagens das trilhas que a pessoa já começou. */
function startedLanguages(tracks: readonly TrackWithLessonsAndProgress[]): string[] {
  const languages = new Set<string>();
  for (const { lessons } of tracks) {
    if (lessons.some((item) => item.status !== "not_started")) {
      for (const item of lessons) languages.add(item.lesson.language);
    }
  }
  return [...languages];
}

/** Cartão de entrada da revisão relâmpago; `?revisao=1` abre direto. */
export function FlashReviewEntry({
  userId,
  tracks,
}: {
  userId: string | null;
  tracks: readonly TrackWithLessonsAndProgress[];
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(
    () => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("revisao") === "1",
  );
  const languages = useMemo(() => resolveFlashLanguages(startedLanguages(tracks)), [tracks]);
  // Relê quando a agenda muda (fim de sessão).
  const schedule = flashReviewStore.useValue();
  const due = useMemo(
    () => (schedule ? countDueFlashCards(userId, languages) : 0),
    [schedule, userId, languages],
  );

  function close() {
    setOpen(false);
    const url = new URL(window.location.href);
    if (url.searchParams.has("revisao")) {
      url.searchParams.delete("revisao");
      window.history.replaceState(window.history.state, "", url);
    }
  }

  return (
    <>
      <section
        aria-labelledby="codit-flash-entry-title"
        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
      >
        <div className="min-w-0 space-y-1">
          <h2
            id="codit-flash-entry-title"
            className="font-display text-sm font-semibold text-[var(--text-primary)]"
          >
            {t("lessonPlus.flash.title")}
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">{t("lessonPlus.flash.entryDetail")}</p>
          <p className="codit-num font-mono text-[11px] text-[var(--text-muted)]">
            {t("lessonPlus.flash.due", { count: due })}
          </p>
        </div>
        <Button onClick={() => setOpen(true)} className="min-h-11">
          {t("lessonPlus.flash.start")}
        </Button>
      </section>
      {open ? <FlashReview userId={userId} languages={languages} onClose={close} /> : null}
    </>
  );
}

/** Diário de erros: os testes que mais derrubaram a pessoa, por lição. */
export function ErrorJournal({
  userId,
  tracks,
  onRetry,
}: {
  userId: string;
  tracks: readonly TrackWithLessonsAndProgress[];
  onRetry: (lessonId: string) => void;
}) {
  const { t } = useI18n();
  const [loaded, setLoaded] = useState<{ userId: string; rows: ErrorJournalSubmission[] } | null>(null);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;
    let cancelled = false;
    client
      .from("exercise_submissions")
      .select("lesson_id, passed, failed_case_ids, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(400)
      .then(({ data, error }) => {
        if (!cancelled && !error) setLoaded({ userId, rows: data ?? [] });
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const entries = useMemo(() => {
    if (!loaded || loaded.userId !== userId) return [];
    const lessons: ErrorJournalLesson[] = tracks.flatMap(({ track, lessons: list }) =>
      list.map(({ lesson }) => ({
        id: lesson.id,
        slug: lesson.slug,
        title: lesson.title,
        language: lesson.language,
        trackTitle: track.title,
        testCases: lesson.test_cases.map((testCase) => ({ id: testCase.id, label: testCase.label })),
      })),
    );
    return buildErrorJournal(loaded.rows, lessons, { limit: 5 });
  }, [loaded, userId, tracks]);

  if (entries.length === 0) return null;

  return (
    <section
      aria-labelledby="codit-journal-title"
      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
    >
      <h2 id="codit-journal-title" className="font-display text-sm font-semibold text-[var(--text-primary)]">
        {t("lessonPlus.journal.title")}
      </h2>
      <p className="text-xs text-[var(--text-secondary)]">{t("lessonPlus.journal.subtitle")}</p>
      <ul className="mt-3 divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
        {entries.map((entry) => (
          <li key={entry.lessonId} className="flex flex-wrap items-start justify-between gap-3 py-3">
            <div className="min-w-0 space-y-1">
              <p className="truncate text-sm font-medium text-[var(--text-primary)]">{entry.title}</p>
              <p className="codit-num font-mono text-[11px] text-[var(--text-muted)]">
                {entry.trackTitle} ·{" "}
                {t(entry.failedRuns === 1 ? "lessonPlus.journal.runsOne" : "lessonPlus.journal.runsMany", {
                  count: entry.failedRuns,
                })}
                {entry.resolved ? ` · ${t("lessonPlus.journal.resolved")}` : ""}
              </p>
              {entry.cases.length > 0 ? (
                <ul className="space-y-0.5 text-xs text-[var(--text-secondary)]">
                  {entry.cases.map((item) => (
                    <li key={item.id} className="truncate">
                      {item.label}{" "}
                      <span className="codit-num font-mono text-[var(--text-muted)]">
                        ({t(item.count === 1 ? "lessonPlus.journal.caseOne" : "lessonPlus.journal.caseMany", {
                          count: item.count,
                        })})
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-[var(--text-secondary)]">{t("lessonPlus.journal.noCases")}</p>
              )}
            </div>
            {entry.resolved ? (
              <Link
                href={`/trilhas/licao?slug=${encodeURIComponent(entry.slug)}`}
                className="inline-flex min-h-11 shrink-0 items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 font-mono text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)]"
              >
                {t("lessonPlus.journal.review")}
              </Link>
            ) : (
              <Button variant="secondary" onClick={() => onRetry(entry.lessonId)} className="min-h-11 shrink-0">
                {t("lessonPlus.journal.retry")}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
