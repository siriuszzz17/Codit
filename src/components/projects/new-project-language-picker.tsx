"use client";

import { useRef } from "react";
import type { SandboxLanguage } from "@/lib/supabase/database.types";
import { LanguageIcon } from "@/components/sandbox/language-icon";
import { useDialogA11y } from "@/hooks/use-dialog-a11y";
import { useI18n } from "@/modules/i18n/i18n-provider";
import {
  getLanguageMeta,
  ORDERED_SANDBOX_LANGUAGES,
} from "@/modules/sandbox/language-catalog";

/** Pergunta a linguagem do projeto antes de abrir o IDE. */
export function NewProjectLanguagePicker({
  onPick,
  onClose,
}: {
  onPick: (language: SandboxLanguage) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const panelRef = useRef<HTMLDivElement | null>(null);
  useDialogA11y({ open: true, containerRef: panelRef, onClose });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="codit-new-project-language-title"
      className="codit-safe-modal fixed inset-0 z-[60] flex items-end justify-center bg-black/55 sm:items-center"
    >
      <div aria-hidden="true" onClick={onClose} className="fixed inset-0" />
      <div
        ref={panelRef}
        className="relative z-10 w-full max-w-lg overflow-hidden rounded-t-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] sm:rounded-xl"
      >
        <div className="space-y-1 px-5 pb-3 pt-5">
          <h2
            id="codit-new-project-language-title"
            className="text-base font-semibold text-[var(--text-primary)]"
          >
            {t("studio.languagePicker.title")}
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">
            {t("studio.languagePicker.hint")}
          </p>
        </div>
        <ul className="grid max-h-[60vh] grid-cols-2 gap-2 overflow-y-auto px-5 pb-3 sm:grid-cols-3">
          {ORDERED_SANDBOX_LANGUAGES.map((language) => {
            const meta = getLanguageMeta(language);
            return (
              <li key={language}>
                <button
                  type="button"
                  onClick={() => onPick(language)}
                  className="flex min-h-11 w-full items-center gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-left text-sm font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)] hover:bg-[var(--bg-elevated)]"
                >
                  <LanguageIcon language={language} size={18} />
                  <span className="min-w-0 truncate">{meta.label}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <div className="flex justify-end border-t border-[var(--border-subtle)] px-5 py-3 pb-[calc(0.75rem+var(--codit-safe-bottom,0px))]">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-11 items-center justify-center rounded-md border border-[var(--border-strong)] px-4 text-sm font-medium text-[var(--text-primary)]"
          >
            {t("studio.languagePicker.cancel")}
          </button>
        </div>
      </div>
    </div>
  );
}
