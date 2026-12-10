"use client";

import { useRef } from "react";

import { LanguageIcon } from "@/components/sandbox/language-icon";
import { useDialogA11y } from "@/hooks/use-dialog-a11y";
import type { TranslationKey } from "@/modules/i18n/dictionaries/pt-br";
import { useI18n } from "@/modules/i18n/i18n-provider";
import { getLessonLanguageMeta } from "@/modules/learning/lesson-language-meta";
import type { TrackWithLessonsAndProgress } from "@/modules/learning/learning-service";
import {
  isTutorialTrack,
  resolveTrackUnlock,
  type TrackUnlockMap,
} from "@/modules/learning/track-unlock";

/** Folha (celular) ou janela (computador) para trocar a trilha do caminho. */
export function TrackPickerSheet({
  tracks,
  unlockMap,
  selectedId,
  difficultyKeys,
  onSelect,
  onClose,
}: {
  tracks: readonly TrackWithLessonsAndProgress[];
  unlockMap: TrackUnlockMap | null;
  selectedId: string;
  difficultyKeys: Record<string, TranslationKey>;
  onSelect: (trackId: string) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const panelRef = useRef<HTMLDivElement>(null);
  const selectedRef = useRef<HTMLButtonElement>(null);
  useDialogA11y({ open: true, containerRef: panelRef, onClose, initialFocusRef: selectedRef });

  return (
    <div
      className="fixed inset-0 z-[65] flex items-end justify-center bg-black/60 sm:items-center sm:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="codit-track-picker-title"
        className="flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-2xl border-t border-[var(--border-strong)] bg-[var(--bg-surface)] pb-[var(--codit-safe-bottom)] shadow-xl sm:max-w-md sm:rounded-2xl sm:border sm:pb-0"
      >
        <div className="flex min-h-12 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-4">
          <h2 id="codit-track-picker-title" className="text-sm font-semibold text-[var(--text-primary)]">
            {t("learning.path.switcherLabel")}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("learning.path.closePicker")}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
        <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
          {tracks.map((item) => {
            const active = item.track.id === selectedId;
            const language = getLessonLanguageMeta(item.track.language);
            const difficultyKey = difficultyKeys[item.track.difficulty];
            const unlock = resolveTrackUnlock(unlockMap, item.track.id);
            const locked = !unlock.isUnlocked;
            const levelLabel = isTutorialTrack(item.track)
              ? t("learning.tutorialTag")
              : difficultyKey
                ? t(difficultyKey)
                : "";
            return (
              <li key={item.track.id}>
                <button
                  ref={active ? selectedRef : undefined}
                  type="button"
                  aria-pressed={active}
                  aria-describedby={locked ? `codit-track-lock-${item.track.id}` : undefined}
                  onClick={() => onSelect(item.track.id)}
                  className={`flex min-h-14 w-full items-center gap-3 rounded-xl border-2 px-3 py-2 text-left transition-colors ${
                    active
                      ? "border-[var(--accent-primary)] bg-[var(--accent-soft)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)]"
                  }`}
                >
                  <span
                    className={`inline-flex h-9 min-w-9 shrink-0 items-center justify-center rounded-lg px-1.5 font-mono text-[11px] font-bold ${
                      active
                        ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                        : "bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                    }`}
                  >
                    {locked ? (
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <rect x="4.5" y="10.5" width="15" height="10.5" rx="2.5" />
                        <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
                      </svg>
                    ) : (
                      <LanguageIcon language={item.track.language} size={24} />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className={`block text-sm font-semibold leading-snug ${
                        locked ? "text-[var(--text-secondary)]" : "text-[var(--text-primary)]"
                      }`}
                    >
                      {item.track.title}
                    </span>
                    <span className="codit-num block text-xs text-[var(--text-secondary)]">
                      {levelLabel ? `${levelLabel} · ${language.label} · ` : `${language.label} · `}
                      {locked ? (
                        <span id={`codit-track-lock-${item.track.id}`}>
                          {unlock.lockReason === "tutorial"
                            ? t("learning.lock.shortTutorial")
                            : t("learning.lock.shortPrevious")}
                        </span>
                      ) : unlock.isCompleted ? (
                        t("learning.lock.done")
                      ) : (
                        t("learning.path.lessonsCount", { done: item.completedCount, total: item.totalCount })
                      )}
                    </span>
                  </span>
                  {active ? (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-[var(--accent-primary)]" aria-hidden="true">
                      <path d="M20 6 9 17l-5-5" />
                    </svg>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
