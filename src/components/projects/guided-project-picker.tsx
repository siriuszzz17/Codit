"use client";

import { useRef } from "react";
import { useDialogA11y } from "@/hooks/use-dialog-a11y";
import { useI18n } from "@/modules/i18n/i18n-provider";
import { GUIDED_PROJECTS } from "@/modules/sandbox/guided-projects";

/** Escolha de um projeto guiado para começar pela lista de projetos. */
export function GuidedProjectPicker({
  busyId,
  onPick,
  onClose,
}: {
  busyId: string | null;
  onPick: (templateId: string) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const panelRef = useRef<HTMLDivElement | null>(null);
  useDialogA11y({ open: true, containerRef: panelRef, onClose });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="codit-guided-picker-title"
      className="codit-safe-modal fixed inset-0 z-[60] flex items-end justify-center bg-black/55 sm:items-center"
    >
      <div aria-hidden="true" onClick={onClose} className="fixed inset-0" />
      <div
        ref={panelRef}
        className="relative z-10 w-full max-w-md overflow-hidden rounded-t-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] sm:rounded-xl"
      >
        <div className="space-y-1 px-5 pb-3 pt-5">
          <h2
            id="codit-guided-picker-title"
            className="text-base font-semibold text-[var(--text-primary)]"
          >
            {t("studioPlus.guided.pickerTitle")}
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">
            {t("studioPlus.guided.pickerHint")}
          </p>
        </div>
        <ul className="space-y-2 px-5 pb-3">
          {GUIDED_PROJECTS.map((project) => (
            <li key={project.id}>
              <button
                type="button"
                disabled={busyId !== null}
                onClick={() => onPick(project.id)}
                className="flex min-h-11 w-full flex-col items-start rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-left transition-colors hover:border-[var(--border-strong)] disabled:opacity-60"
              >
                <span className="text-sm font-semibold text-[var(--text-primary)]">
                  {project.title}
                </span>
                <span className="text-xs text-[var(--text-secondary)]">
                  {t("studioPlus.guided.pickerSteps", { count: project.steps.length })}
                  {" · "}
                  {project.description}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <div className="flex justify-end border-t border-[var(--border-subtle)] px-5 py-3 pb-[calc(0.75rem+var(--codit-safe-bottom,0px))]">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-11 items-center justify-center rounded-md border border-[var(--border-strong)] px-4 text-sm font-medium text-[var(--text-primary)]"
          >
            {t("studioPlus.guided.pickerClose")}
          </button>
        </div>
      </div>
    </div>
  );
}
