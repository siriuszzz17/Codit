"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { OctopyBadge } from "@/components/brand/octopy-badge";
import { LessonMarkdownBlocks } from "@/components/learning/lesson-markdown";
import { InlineText, ScenarioView } from "@/components/learning/lesson-explainer-scenario";
import { useI18n } from "@/modules/i18n/i18n-provider";
import type { LessonExplainer } from "@/modules/learning/lesson-explainer";
import { parseLessonMarkdown } from "@/modules/learning/lesson-markdown";

const AUTOPLAY_MS = 1900;

/**
 * Explicação animada da lição: texto do conceito, código rodando passo a passo
 * (memória e saída mudam a cada linha), pergunta de previsão e resumo.
 */
export function LessonExplainerStage({
  explainer,
  onContinue,
  continueLabel,
}: {
  explainer: LessonExplainer;
  onContinue: () => void;
  continueLabel: string;
}) {
  const { t } = useI18n();
  const [scenarioIndex, setScenarioIndex] = useState(0);
  const [stepIndex, setStepIndex] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [finished, setFinished] = useState(false);
  const recapRef = useRef<HTMLDivElement>(null);
  const introBlocks = useMemo(() => parseLessonMarkdown(explainer.intro), [explainer.intro]);

  const scenario = explainer.scenarios[scenarioIndex] ?? explainer.scenarios[0];
  const total = scenario?.steps.length ?? 0;
  const checkpoint = scenario?.checkpoint;
  const answer = answers[scenarioIndex];
  const blockedAt = checkpoint && answer === undefined ? checkpoint.step : null;
  const questionVisible = blockedAt !== null && stepIndex === blockedAt - 1;
  const atEnd = stepIndex >= total - 1;

  const goTo = useCallback(
    (target: number) => {
      const limit = blockedAt !== null ? blockedAt - 1 : total - 1;
      const next = Math.max(-1, Math.min(target, limit));
      setStepIndex(next);
      if (next >= total - 1) {
        setPlaying(false);
        setFinished(true);
      }
    },
    [blockedAt, total],
  );

  // Reprodução automática: para no checkpoint e no fim.
  useEffect(() => {
    if (!playing) return;
    if (blockedAt !== null && stepIndex >= blockedAt - 1) {
      const id = window.setTimeout(() => setPlaying(false), 0);
      return () => window.clearTimeout(id);
    }
    if (stepIndex >= total - 1) {
      const id = window.setTimeout(() => setPlaying(false), 0);
      return () => window.clearTimeout(id);
    }
    const id = window.setTimeout(() => goTo(stepIndex + 1), stepIndex < 0 ? 350 : AUTOPLAY_MS);
    return () => window.clearTimeout(id);
  }, [playing, stepIndex, blockedAt, total, goTo]);

  useEffect(() => {
    if (finished) recapRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [finished]);

  function selectScenario(next: number) {
    setScenarioIndex(next);
    setStepIndex(-1);
    setPlaying(false);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement;
    if (target.tagName === "INPUT") return;
    if (event.key === "ArrowRight") {
      event.preventDefault();
      if (!questionVisible) goTo(stepIndex + 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      goTo(stepIndex - 1);
    }
  }

  if (!scenario) return null;
  const step = stepIndex >= 0 ? scenario.steps[stepIndex] : undefined;
  const answered = checkpoint && answer !== undefined;
  const showFeedback = answered && stepIndex === (checkpoint?.step ?? 0) - 1;

  return (
    <section
      aria-labelledby="codit-explainer-title"
      className="space-y-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 id="codit-explainer-title" className="font-display text-lg font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
          {t("lesson.explainer.title")}
        </h2>
        <button
          type="button"
          onClick={onContinue}
          className="inline-flex min-h-9 items-center rounded-md px-2 text-xs font-medium text-[var(--text-secondary)] underline-offset-4 transition-colors hover:text-[var(--text-primary)] hover:underline"
        >
          {t("lesson.explainer.skip")}
        </button>
      </div>

      <div className="max-w-[70ch] text-sm leading-relaxed text-[var(--text-secondary)]">
        <LessonMarkdownBlocks blocks={introBlocks} />
      </div>

      <div onKeyDown={handleKeyDown} className="space-y-3">
        {explainer.scenarios.length > 1 ? (
          <div role="group" aria-label={t("lesson.explainer.scenarios")} className="flex flex-wrap gap-1.5">
            {explainer.scenarios.map((item, index) => {
              const active = index === scenarioIndex;
              return (
                <button
                  key={item.label}
                  type="button"
                  aria-pressed={active}
                  onClick={() => selectScenario(index)}
                  className={`min-h-9 rounded-full border px-3.5 text-xs font-semibold transition-colors ${
                    active
                      ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]"
                      : "border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        ) : null}

        <ScenarioView key={scenarioIndex} scenario={scenario} index={stepIndex} />

        {/* Fala do Octopy sobre o passo atual, ou a pergunta de previsão */}
        <div className="flex items-start gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
          <OctopyBadge size={36} variant={questionVisible ? "default" : "coding"} className="shrink-0 rounded-md" />
          <div className="min-w-0 flex-1 space-y-2" aria-live="polite">
            {questionVisible && checkpoint ? (
              <>
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  <InlineText text={checkpoint.question} />
                </p>
                <div className="flex flex-wrap gap-2">
                  {checkpoint.options.map((option, index) => (
                    <button
                      key={option}
                      type="button"
                      onClick={() => setAnswers((current) => ({ ...current, [scenarioIndex]: index }))}
                      className="min-h-10 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 font-mono text-xs text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)]"
                    >
                      {option}
                    </button>
                  ))}
                </div>
              </>
            ) : showFeedback && checkpoint ? (
              <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                <strong className={answer === checkpoint.answer ? "text-[var(--status-success)]" : "text-[var(--status-warning)]"}>
                  {answer === checkpoint.answer ? t("lesson.explainer.right") : t("lesson.explainer.notQuite")}
                </strong>{" "}
                <InlineText text={checkpoint.explain} />
              </p>
            ) : (
              <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                {step ? <InlineText text={step.n} /> : t("lesson.explainer.start")}
              </p>
            )}
            <p className="codit-num text-[11px] text-[var(--text-muted)]">
              {t("lesson.explainer.stepCount", { n: Math.max(0, stepIndex + 1), total })}
            </p>
          </div>
        </div>

        {/* Controles */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              goTo(-1);
            }}
            disabled={stepIndex < 0}
            aria-label={t("lesson.explainer.restart")}
            title={t("lesson.explainer.restart")}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-[var(--border-subtle)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-40"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
              <path d="M3 3v5h5" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              goTo(stepIndex - 1);
            }}
            disabled={stepIndex < 0}
            aria-label={t("lesson.explainer.previous")}
            title={t("lesson.explainer.previous")}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-[var(--border-subtle)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-40"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m15 18-6-6 6-6" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              goTo(stepIndex + 1);
            }}
            disabled={atEnd || questionVisible}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md bg-[var(--accent-primary)] px-4 text-sm font-semibold text-[var(--accent-primary-fg)] transition-colors hover:bg-[var(--accent-primary-hover)] disabled:opacity-40"
          >
            {stepIndex < 0 ? t("lesson.explainer.begin") : t("lesson.explainer.next")}
          </button>
          <button
            type="button"
            onClick={() => {
              if (atEnd) goTo(-1);
              setPlaying((current) => !current);
            }}
            disabled={questionVisible}
            aria-pressed={playing}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md border border-[var(--border-subtle)] px-3 text-sm font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] disabled:opacity-40"
          >
            {playing ? (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <rect x="6" y="5" width="4" height="14" rx="1" />
                <rect x="14" y="5" width="4" height="14" rx="1" />
              </svg>
            ) : (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86A1 1 0 0 0 8 5.14Z" />
              </svg>
            )}
            {playing ? t("lesson.explainer.pause") : t("lesson.explainer.play")}
          </button>
          <label className="ml-auto flex min-w-[9rem] flex-1 items-center gap-2 sm:max-w-xs">
            <span className="sr-only">{t("lesson.explainer.scrub")}</span>
            <input
              type="range"
              min={0}
              max={total}
              value={stepIndex + 1}
              onChange={(event) => {
                setPlaying(false);
                goTo(Number(event.target.value) - 1);
              }}
              className="codit-explainer-scrub w-full accent-[var(--accent-primary)]"
            />
          </label>
        </div>
      </div>

      {finished ? (
        <div
          ref={recapRef}
          className="codit-explainer-recap space-y-3 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-4"
        >
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">{t("lesson.explainer.recap")}</h3>
          <ul className="space-y-1.5">
            {explainer.recap.map((item) => (
              <li key={item} className="flex gap-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 shrink-0 text-[var(--status-success)]" aria-hidden="true">
                  <path d="M20 6 9 17l-5-5" />
                </svg>
                <span>
                  <InlineText text={item} />
                </span>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={onContinue}
            className="inline-flex min-h-11 items-center justify-center rounded-md bg-[var(--accent-primary)] px-5 text-sm font-semibold text-[var(--accent-primary-fg)] transition-colors hover:bg-[var(--accent-primary-hover)]"
          >
            {continueLabel}
          </button>
        </div>
      ) : null}
    </section>
  );
}
