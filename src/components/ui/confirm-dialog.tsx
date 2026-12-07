"use client";

import { useRef } from "react";
import { useDialogA11y } from "@/hooks/use-dialog-a11y";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel: string;
  /** Ação destrutiva: o botão de confirmação usa a cor de erro. */
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Confirmação acessível no visual do app, no lugar de `window.confirm`. */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  destructive = false,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cancelRef = useRef<HTMLButtonElement | null>(null);

  useDialogA11y({
    open,
    containerRef,
    initialFocusRef: cancelRef,
    onClose: onCancel,
  });

  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/55 px-4 pb-4 sm:items-center sm:pb-0"
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onCancel();
        }
      }}
    >
      <div
        ref={containerRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="codit-confirm-title"
        aria-describedby="codit-confirm-description"
        className="w-full max-w-sm space-y-4 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-5 shadow-lg"
      >
        <div className="space-y-1.5">
          <h2
            id="codit-confirm-title"
            className="font-display text-base font-semibold text-[var(--text-primary)]"
          >
            {title}
          </h2>
          <p
            id="codit-confirm-description"
            className="text-sm text-[var(--text-secondary)]"
          >
            {description}
          </p>
        </div>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            ref={cancelRef}
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="min-h-10 rounded-md border border-[var(--border-subtle)] px-4 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`min-h-10 rounded-md px-4 text-sm font-semibold disabled:opacity-50 ${
              destructive
                ? "bg-[var(--status-error)] text-[var(--bg-canvas)]"
                : "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
