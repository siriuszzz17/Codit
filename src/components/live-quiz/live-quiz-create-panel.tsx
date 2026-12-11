"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { emitAppToast } from "@/lib/app-toast";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useI18n } from "@/modules/i18n/i18n-provider";
import type { LiveQuizLanguage, LiveQuizLanguageOption } from "@/modules/live-quiz/live-quiz-schemas";
import { createLiveQuiz, listLiveQuizLanguages } from "@/modules/live-quiz/live-quiz-service";

const LANGUAGE_LABELS: Record<LiveQuizLanguage, string> = {
  javascript: "JavaScript",
  python: "Python",
  sql: "SQL",
};
const QUESTION_COUNTS = [5, 10, 15, 20] as const;
const INPUT_CLASS =
  "min-h-11 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none";

/** Monta o quiz: nome, linguagens (banco próprio do quiz) e quantidade. */
export function LiveQuizCreatePanel({ classroomId }: { classroomId: string | null }) {
  const { t } = useI18n();
  const router = useRouter();
  const [tracks, setTracks] = useState<LiveQuizLanguageOption[] | null>(null);
  const [title, setTitle] = useState("");
  const [selected, setSelected] = useState<Set<LiveQuizLanguage>>(() => new Set());
  const [questionCount, setQuestionCount] = useState<number>(10);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;
    let cancelled = false;
    listLiveQuizLanguages(client)
      .then((rows) => {
        if (!cancelled) setTracks(rows);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setTracks([]);
        emitAppToast({
          tone: "error",
          title: t("liveQuiz.title"),
          detail: error instanceof Error ? error.message : t("liveQuiz.error"),
        });
      });
    return () => {
      cancelled = true;
    };
  }, [t]);

  const available = (tracks ?? [])
    .filter((track) => selected.has(track.language))
    .reduce((sum, track) => sum + track.question_count, 0);
  const effectiveTitle = title.trim() || t("liveQuiz.create.defaultTitle");
  const canCreate = !busy && selected.size > 0;

  async function handleCreate() {
    if (!canCreate) return;
    const client = getSupabaseClient();
    if (!client) return;
    setBusy(true);
    try {
      const id = await createLiveQuiz(
        {
          title: effectiveTitle,
          languages: [...selected],
          questionCount,
          classroomId,
        },
        client,
      );
      router.push(`/quiz?host=${id}`);
    } catch (error) {
      emitAppToast({
        tone: "error",
        title: t("liveQuiz.title"),
        detail: error instanceof Error ? error.message : t("liveQuiz.error"),
      });
      setBusy(false);
    }
  }

  function toggle(language: LiveQuizLanguage) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(language)) next.delete(language);
      else next.add(language);
      return next;
    });
  }

  return (
    <section
      aria-labelledby="live-quiz-create-title"
      className="space-y-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5"
    >
      <div>
        <h2
          id="live-quiz-create-title"
          className="font-display text-lg font-semibold text-[var(--text-primary)]"
        >
          {t("liveQuiz.create.title")}
        </h2>
        <p className="mt-1 max-w-[65ch] text-sm text-[var(--text-secondary)]">
          {classroomId ? t("liveQuiz.create.classroomHint") : t("liveQuiz.create.hint")}
        </p>
      </div>

      <label className="block space-y-1 text-xs font-medium text-[var(--text-secondary)]">
        {t("liveQuiz.create.nameLabel")}
        <input
          className={INPUT_CLASS}
          value={title}
          maxLength={80}
          placeholder={t("liveQuiz.create.defaultTitle")}
          onChange={(event) => setTitle(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void handleCreate();
            }
          }}
        />
      </label>

      <fieldset className="space-y-2">
        <legend className="text-xs font-medium text-[var(--text-secondary)]">
          {t("liveQuiz.create.tracksLabel")}
        </legend>
        {tracks === null ? (
          <p className="text-xs text-[var(--text-muted)]">{t("common.loading")}</p>
        ) : tracks.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">{t("liveQuiz.create.noTracks")}</p>
        ) : (
          <ul className="grid max-h-72 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
            {tracks.map((track) => {
              const checked = selected.has(track.language);
              return (
                <li key={track.language}>
                  <label
                    className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-md border px-3 py-2 text-sm transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[var(--accent-primary)] ${
                      checked
                        ? "border-[var(--accent-primary)] bg-[var(--accent-soft)]"
                        : "border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggle(track.language)}
                      className="size-4 accent-[var(--accent-primary)]"
                    />
                    <span className="min-w-0 flex-1 truncate text-[var(--text-primary)]">
                      {LANGUAGE_LABELS[track.language]}
                    </span>
                    <span className="codit-num shrink-0 font-mono text-[11px] text-[var(--text-muted)]">
                      {t("liveQuiz.create.questionsShort", { count: track.question_count })}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </fieldset>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <label className="space-y-1 text-xs font-medium text-[var(--text-secondary)]">
          {t("liveQuiz.create.countLabel")}
          <select
            className={`${INPUT_CLASS} block w-32`}
            value={questionCount}
            onChange={(event) => setQuestionCount(Number(event.target.value))}
          >
            {QUESTION_COUNTS.map((count) => (
              <option key={count} value={count}>
                {count}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-col items-end gap-1">
          {selected.size > 0 && available < questionCount ? (
            <p className="text-xs text-[var(--text-muted)]">
              {t("liveQuiz.create.fewer", { count: available })}
            </p>
          ) : null}
          <Button size="lg" disabled={!canCreate} onClick={() => void handleCreate()}>
            {busy ? t("liveQuiz.create.creating") : t("liveQuiz.create.submit")}
          </Button>
        </div>
      </div>
    </section>
  );
}
