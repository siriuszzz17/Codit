"use client";

import { useRef } from "react";
import { useDialogA11y } from "@/hooks/use-dialog-a11y";
import { useI18n } from "@/modules/i18n/i18n-provider";

export interface MessageAction {
  key: string;
  label: string;
  run: () => void;
  danger?: boolean;
  pressed?: boolean;
}

export interface MessageActionSheetState {
  title: string;
  preview: string;
  actions: MessageAction[];
}

/**
 * Folha de ações da mensagem para telas de toque: alvos de 44 px no lugar da
 * linha de links de 10 px, que só aparecia com hover.
 */
export function MessageActionSheet({
  state,
  onClose,
}: {
  state: MessageActionSheetState | null;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const panelRef = useRef<HTMLDivElement | null>(null);
  useDialogA11y({ open: state !== null, containerRef: panelRef, onClose });

  if (!state) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("chat.action.sheetLabel")}
      className="codit-safe-modal fixed inset-0 z-50 flex items-end justify-center bg-black/55 sm:items-center"
    >
      <div aria-hidden="true" onClick={onClose} className="fixed inset-0" />
      <div
        ref={panelRef}
        className="relative z-10 w-full max-w-sm rounded-t-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] pb-[calc(0.5rem+var(--codit-safe-bottom,0px))] sm:rounded-xl sm:pb-2"
      >
        <div aria-hidden="true" className="mx-auto mt-2 h-1 w-10 rounded-full bg-[var(--border-strong)] sm:hidden" />
        <div className="border-b border-[var(--border-subtle)] px-4 py-3">
          <p className="truncate text-sm font-semibold text-[var(--text-primary)]">{state.title}</p>
          {state.preview ? (
            <p className="mt-0.5 line-clamp-2 break-words text-xs text-[var(--text-muted)]">{state.preview}</p>
          ) : null}
        </div>
        <ul className="py-1">
          {state.actions.map((action) => (
            <li key={action.key}>
              <button
                type="button"
                aria-pressed={action.pressed}
                onClick={() => {
                  onClose();
                  action.run();
                }}
                className={`flex min-h-11 w-full items-center px-4 text-left text-sm font-medium transition-colors hover:bg-[var(--bg-elevated)] ${
                  action.danger ? "text-[var(--status-error)]" : "text-[var(--text-primary)]"
                }`}
              >
                {action.label}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
