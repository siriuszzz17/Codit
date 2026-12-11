"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/modules/i18n/i18n-provider";
import {
  readGuidedProgress,
  recordGuidedResults,
  type GuidedProgress,
} from "@/modules/sandbox/guided-progress";
import {
  findGuidedProject,
  runGuidedChecklist,
  type GuidedStepResult,
} from "@/modules/sandbox/guided-projects";

/** Lista de etapas do projeto guiado: roda as verificações e marca o que já está certo. */
export function GuidedChecklistPanel({
  userId,
  projectId,
  files,
}: {
  userId: string | null;
  projectId: string | null;
  files: Record<string, string>;
}) {
  const { t } = useI18n();
  const [progress, setProgress] = useState<GuidedProgress | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<GuidedStepResult[] | null>(null);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() =>
      setProgress(userId && projectId ? readGuidedProgress(userId, projectId) : null),
    );
    return () => window.cancelAnimationFrame(frame);
  }, [userId, projectId]);

  const project = progress ? findGuidedProject(progress.templateId) : null;
  if (!project || !userId || !projectId || !progress) return null;

  const total = project.steps.length;
  const done = new Set(progress.doneStepIds);
  const finished = done.size === total;
  const nextStep = project.steps.find((step) => !done.has(step.id)) ?? null;
  const failedById = new Map(
    (results ?? []).filter((r) => !r.passed).map((r) => [r.stepId, r.error] as const),
  );

  async function handleVerify() {
    if (!project || !userId || !projectId) return;
    setRunning(true);
    try {
      const { runLessonForLanguage } = await import("@/modules/learning/lesson-language-runner");
      const next = await runGuidedChecklist(project, files, (language, code, cases) =>
        runLessonForLanguage(language, code, cases),
      );
      const passedIds = next.filter((r) => r.passed).map((r) => r.stepId);
      recordGuidedResults(userId, projectId, passedIds);
      setResults(next);
      setProgress(readGuidedProgress(userId, projectId));
      setExpanded(true);
    } finally {
      setRunning(false);
    }
  }

  return (
    <section
      aria-label={t("studioPlus.guided.title")}
      className="shrink-0 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
    >
      <div className="flex min-h-11 items-center gap-2 px-3 py-1">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((current) => !current)}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left"
        >
          <span className="codit-num shrink-0 text-xs font-semibold text-[var(--accent-primary)]">
            {done.size}/{total}
          </span>
          <span className="truncate text-xs text-[var(--text-primary)]">
            {finished
              ? t("studioPlus.guided.finishedShort")
              : t("studioPlus.guided.nextStep", { title: nextStep?.title ?? "" })}
          </span>
        </button>
        <button
          type="button"
          onClick={() => void handleVerify()}
          disabled={running}
          className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-md bg-[var(--accent-primary)] px-3 text-xs font-semibold text-[var(--accent-primary-fg)] transition-colors hover:bg-[var(--accent-primary-hover)] disabled:opacity-60"
        >
          {running ? t("studioPlus.guided.running") : t("studioPlus.guided.verify")}
        </button>
      </div>

      {finished ? (
        <p
          role="status"
          className="border-t border-[var(--border-subtle)] bg-[var(--accent-soft)] px-3 py-2 text-xs font-medium text-[var(--text-primary)]"
        >
          {t("studioPlus.guided.celebrate", { title: project.title })}
        </p>
      ) : null}

      {expanded ? (
        <ol className="max-h-48 space-y-1 overflow-y-auto border-t border-[var(--border-subtle)] px-3 py-2">
          {project.steps.map((step, index) => {
            const isDone = done.has(step.id);
            const error = failedById.get(step.id);
            return (
              <li key={step.id} className="text-xs">
                <p
                  className={`font-medium ${
                    isDone ? "text-[var(--status-success)]" : "text-[var(--text-primary)]"
                  }`}
                >
                  <span aria-hidden="true">{isDone ? "✓ " : `${index + 1}. `}</span>
                  {step.title}
                  <span className="sr-only">
                    {isDone ? t("studioPlus.guided.stepDone") : t("studioPlus.guided.stepPending")}
                  </span>
                </p>
                {!isDone ? (
                  <p className="text-[var(--text-secondary)]">{step.instruction}</p>
                ) : null}
                {error ? <p className="text-[var(--status-error)]">{error}</p> : null}
              </li>
            );
          })}
        </ol>
      ) : null}
    </section>
  );
}
