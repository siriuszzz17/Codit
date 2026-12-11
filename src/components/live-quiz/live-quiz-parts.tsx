"use client";

import { OctopyBadge } from "@/components/brand/octopy-badge";
import {
  LiveQuizShapeIcon,
  optionLetter,
  optionShapeKey,
} from "@/components/live-quiz/live-quiz-shapes";
import { useI18n } from "@/modules/i18n/i18n-provider";
import { distributionPercentages } from "@/modules/live-quiz/live-quiz-logic";
import type {
  LiveQuizScoreboardRow,
  LiveQuizState,
} from "@/modules/live-quiz/live-quiz-schemas";

export function LiveQuizCountdown({
  remainingMs,
  totalSeconds,
  large = false,
}: {
  remainingMs: number;
  totalSeconds: number;
  large?: boolean;
}) {
  const { t } = useI18n();
  const seconds = Math.ceil(remainingMs / 1000);
  const percent = Math.max(0, Math.min(100, (remainingMs / (totalSeconds * 1000)) * 100));
  const urgent = seconds <= 5;
  return (
    <div className="flex items-center gap-3">
      <span
        role="timer"
        aria-label={t("liveQuiz.secondsLeft", { seconds })}
        className={`codit-num font-mono font-bold tabular-nums ${
          large ? "text-5xl" : "text-2xl"
        } ${urgent ? "text-[var(--status-error)]" : "text-[var(--text-primary)]"}`}
      >
        {seconds}
      </span>
      <div
        aria-hidden="true"
        className={`flex-1 overflow-hidden rounded-full bg-[var(--bg-elevated)] ${large ? "h-3" : "h-2"}`}
      >
        <div
          className={`h-full rounded-full motion-safe:transition-[width] motion-safe:duration-300 motion-safe:ease-linear ${
            urgent ? "bg-[var(--status-error)]" : "bg-[var(--accent-primary)]"
          }`}
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}

export function LiveQuizQuestionText({
  question,
  large = false,
}: {
  question: NonNullable<LiveQuizState["question"]>;
  large?: boolean;
}) {
  return (
    <div className="space-y-3">
      <p
        id="live-quiz-prompt"
        className={`max-w-[60ch] font-medium leading-snug text-[var(--text-primary)] [text-wrap:balance] ${
          large ? "text-2xl sm:text-3xl" : "text-base"
        }`}
      >
        {question.prompt}
      </p>
      {question.code ? (
        <pre
          className={`overflow-x-auto rounded-lg border border-[var(--border-subtle)] codit-code-surface bg-[var(--bg-code)] px-4 py-3 font-mono text-[var(--text-primary)] ${
            large ? "text-lg leading-8" : "text-[13px] leading-6"
          }`}
        >
          <code>{question.code}</code>
        </pre>
      ) : null}
    </div>
  );
}

/** Alternativas no telão: forma + letra + texto; na revelação, barras com a distribuição. */
export function LiveQuizOptionBoard({
  options,
  monoOptions,
  reveal,
}: {
  options: readonly string[];
  monoOptions: boolean;
  reveal: LiveQuizState["reveal"];
}) {
  const { t } = useI18n();
  const percentages = reveal ? distributionPercentages(reveal.distribution) : null;
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {options.map((option, index) => {
        const isCorrect = reveal?.correct_index === index;
        const dimmed = reveal !== null && !isCorrect;
        return (
          <li
            key={index}
            className={`relative overflow-hidden rounded-lg border-2 bg-[var(--bg-surface)] p-4 ${
              isCorrect
                ? "border-[var(--status-success)]"
                : "border-[var(--border-subtle)]"
            } ${dimmed ? "opacity-60" : ""}`}
          >
            <div className="flex items-center gap-3">
              <LiveQuizShapeIcon index={index} size={36} />
              <span className="font-mono text-lg font-bold text-[var(--text-secondary)]">
                {optionLetter(index)}
                <span className="sr-only">, {t(optionShapeKey(index))}</span>
              </span>
              <span
                className={`min-w-0 flex-1 whitespace-pre-line text-xl leading-snug text-[var(--text-primary)] ${
                  monoOptions ? "font-mono" : ""
                }`}
              >
                {option}
              </span>
              {isCorrect ? (
                <span className="shrink-0 rounded-md bg-[color-mix(in_srgb,var(--status-success)_16%,transparent)] px-2 py-1 text-sm font-semibold text-[var(--status-success)]">
                  {t("liveQuiz.correctAnswer")}
                </span>
              ) : null}
            </div>
            {reveal && percentages ? (
              <div className="mt-3 flex items-center gap-3">
                <div className="h-3 flex-1 overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                  <div
                    className="h-full rounded-full motion-safe:transition-[width] motion-safe:duration-700 motion-safe:ease-out"
                    style={{
                      width: `${percentages[index] ?? 0}%`,
                      background: isCorrect ? "var(--status-success)" : "var(--border-strong)",
                    }}
                  />
                </div>
                <span className="codit-num w-20 shrink-0 text-right font-mono text-sm tabular-nums text-[var(--text-secondary)]">
                  {t("liveQuiz.votes", { count: reveal.distribution[index] ?? 0 })}
                </span>
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

const PODIUM_ORDER = [1, 0, 2] as const;
const PODIUM_HEIGHT = ["h-40", "h-28", "h-20"] as const;

/** Pódio final (2º, 1º, 3º) com o Octopy comemorando sobre o vencedor. */
export function LiveQuizPodium({ rows }: { rows: readonly LiveQuizScoreboardRow[] }) {
  const { t, formatNumber } = useI18n();
  const top = rows.slice(0, 3);
  return (
    <div className="space-y-6">
      <ol className="flex items-end justify-center gap-3 sm:gap-6" aria-label={t("liveQuiz.podium")}>
        {PODIUM_ORDER.map((position) => {
          const row = top[position];
          if (!row) return null;
          return (
            <li key={position} className="flex w-28 flex-col items-center gap-2 sm:w-40">
              {position === 0 ? <OctopyBadge size={56} variant="happy" className="rounded-lg" /> : null}
              <span className="max-w-full truncate font-mono text-sm font-semibold text-[var(--text-primary)] sm:text-base">
                {row.display_name}
              </span>
              <span className="codit-num font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                {t("liveQuiz.points", { points: formatNumber(row.score) })}
              </span>
              <div
                className={`flex w-full items-start justify-center rounded-t-lg border border-b-0 border-[var(--border-subtle)] pt-3 ${PODIUM_HEIGHT[position]} ${
                  position === 0 ? "bg-[var(--accent-soft)]" : "bg-[var(--bg-elevated)]"
                }`}
              >
                <span className="font-display text-3xl font-bold text-[var(--text-primary)]">
                  {t("liveQuiz.place", { rank: row.rank })}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
      {rows.length > 3 ? <LiveQuizScoreList rows={rows.slice(3)} /> : null}
    </div>
  );
}

export function LiveQuizScoreList({ rows }: { rows: readonly LiveQuizScoreboardRow[] }) {
  const { t, formatNumber } = useI18n();
  return (
    <ol className="divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
      {rows.map((row) => (
        <li
          key={`${row.rank}-${row.display_name}`}
          className={`flex min-h-11 items-center gap-3 px-4 py-2 ${row.is_me ? "bg-[var(--accent-soft)]" : ""}`}
        >
          <span className="codit-num w-10 font-mono text-sm tabular-nums text-[var(--text-muted)]">
            {t("liveQuiz.place", { rank: row.rank })}
          </span>
          <span className="min-w-0 flex-1 truncate font-mono text-sm text-[var(--text-primary)]">
            {row.display_name}
          </span>
          <span className="codit-num font-mono text-sm tabular-nums text-[var(--text-secondary)]">
            {formatNumber(row.score)}
          </span>
        </li>
      ))}
    </ol>
  );
}
