"use client";

import type { TrackExamQuestionPublic } from "@/lib/supabase/database.types";
import { useI18n } from "@/modules/i18n/i18n-provider";

/** Mapa das questões: mostra o que já foi respondido e permite voltar. */
export function ExamQuestionMap({
  questions,
  answers,
  current,
  setCurrent,
}: {
  questions: readonly TrackExamQuestionPublic[];
  answers: readonly (number | null)[];
  current: number;
  setCurrent: (index: number) => void;
}) {
  const { t } = useI18n();
  return (
    <nav aria-label={t("exam.mapLabel")}>
      <ol className="flex gap-1.5">
        {questions.map((item, index) => {
          const done = answers[index] !== null && answers[index] !== undefined;
          const active = index === current;
          return (
            <li key={item.position} className="flex-1">
              <button
                type="button"
                onClick={() => setCurrent(index)}
                aria-current={active ? "step" : undefined}
                aria-label={t("exam.goToQuestion", { n: index + 1 })}
                className="flex min-h-11 w-full flex-col items-center justify-center gap-1"
              >
                <span
                  className={`h-1.5 w-full rounded-full transition-colors ${
                    active
                      ? "bg-[var(--accent-primary)]"
                      : done
                        ? "bg-[color-mix(in_srgb,var(--accent-primary)_45%,var(--border-strong))]"
                        : "bg-[var(--border-subtle)]"
                  }`}
                />
                <span
                  className={`codit-num text-[11px] ${
                    active ? "font-bold text-[var(--accent-primary)]" : "text-[var(--text-muted)]"
                  }`}
                >
                  {index + 1}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** Uma questão da mini prova com as alternativas (rádios nativos, setas trocam). */
export function ExamQuestionCard({
  question,
  chosen,
  onChoose,
}: {
  question: TrackExamQuestionPublic;
  chosen: number | null;
  onChoose: (index: number) => void;
}) {
  const monoOptions = Boolean(question.code);
  const groupName = `codit-exam-q${question.position}`;
  return (
    <section
      aria-labelledby={`${groupName}-prompt`}
      className="codit-exam-question space-y-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5"
    >
      <p id={`${groupName}-prompt`} className="max-w-[65ch] text-base font-medium leading-relaxed text-[var(--text-primary)]">
        {question.prompt}
      </p>
      {question.code ? (
        <pre className="overflow-x-auto rounded-lg border border-[var(--border-subtle)] codit-code-surface bg-[var(--bg-code)] px-4 py-3 font-mono text-[13px] leading-6 text-[var(--text-primary)]">
          <code>{question.code}</code>
        </pre>
      ) : null}

      <div role="radiogroup" aria-labelledby={`${groupName}-prompt`} className="grid gap-2">
        {question.options.map((option, index) => {
          const selected = chosen === index;
          return (
            <label
              key={index}
              className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border-2 px-3.5 py-2.5 transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--accent-primary)] ${
                selected
                  ? "border-[var(--accent-primary)] bg-[var(--accent-soft)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)]"
              }`}
            >
              <input
                type="radio"
                name={groupName}
                value={index}
                checked={selected}
                onChange={() => onChoose(index)}
                className="sr-only"
              />
              <span
                aria-hidden="true"
                className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-xs font-bold ${
                  selected
                    ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                    : "bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                }`}
              >
                {String.fromCharCode(65 + index)}
              </span>
              <span
                className={`min-w-0 whitespace-pre-line text-sm leading-snug text-[var(--text-primary)] ${
                  monoOptions ? "font-mono" : ""
                }`}
              >
                {option}
              </span>
            </label>
          );
        })}
      </div>
    </section>
  );
}
