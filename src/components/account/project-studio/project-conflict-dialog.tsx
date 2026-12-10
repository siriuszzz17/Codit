"use client";

import { useRef, useState } from "react";
import { useDialogA11y } from "@/hooks/use-dialog-a11y";
import { useI18n } from "@/modules/i18n/i18n-provider";

/**
 * Conflito de versão no Estúdio: outra aba, aparelho ou colaborador salvou
 * antes. Explica o que acontece e deixa baixar as alterações locais antes de
 * carregar a versão mais nova, que substitui o que está no editor.
 */
export function ProjectConflictDialog({
  onDownloadLocal,
  onReload,
  onClose,
}: {
  onDownloadLocal: () => Promise<void> | void;
  onReload: () => Promise<void> | void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [downloaded, setDownloaded] = useState(false);
  const [busy, setBusy] = useState<"download" | "reload" | null>(null);
  useDialogA11y({ open: true, containerRef: panelRef, onClose });

  async function run(kind: "download" | "reload") {
    setBusy(kind);
    try {
      if (kind === "download") {
        await onDownloadLocal();
        setDownloaded(true);
      } else {
        await onReload();
        onClose();
      }
    } finally {
      setBusy(null);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="codit-studio-conflict-title"
      aria-describedby="codit-studio-conflict-body"
      className="codit-safe-modal fixed inset-0 z-[60] flex items-end justify-center bg-black/55 sm:items-center"
    >
      <div aria-hidden="true" onClick={onClose} className="fixed inset-0" />
      <div
        ref={panelRef}
        className="relative z-10 w-full max-w-md overflow-hidden rounded-t-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] sm:rounded-xl"
      >
        <div className="space-y-2 px-5 pb-4 pt-5">
          <h2
            id="codit-studio-conflict-title"
            className="text-base font-semibold text-[var(--text-primary)]"
          >
            {t("studio.conflict.title")}
          </h2>
          <div
            id="codit-studio-conflict-body"
            className="space-y-2 text-sm leading-relaxed text-[var(--text-secondary)]"
          >
            <p>{t("studio.conflict.body")}</p>
            <p>{t("studio.conflict.warning")}</p>
          </div>
          {downloaded ? (
            <p role="status" className="text-xs font-medium text-[var(--status-success)]">
              {t("studio.conflict.downloaded")}
            </p>
          ) : null}
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-[var(--border-subtle)] px-5 py-4 pb-[calc(1rem+var(--codit-safe-bottom,0px))] sm:flex-row sm:items-center sm:justify-between sm:pb-4">
          <button
            type="button"
            onClick={onClose}
            className="min-h-10 text-xs font-medium text-[var(--text-secondary)] underline-offset-4 hover:text-[var(--text-primary)] hover:underline sm:min-h-0"
          >
            {t("studio.conflict.keepEditing")}
          </button>
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void run("download")}
              className="inline-flex min-h-10 items-center justify-center rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] disabled:opacity-60"
            >
              {busy === "download" ? t("studio.conflict.downloading") : t("studio.conflict.download")}
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void run("reload")}
              className="inline-flex min-h-10 items-center justify-center rounded-md bg-[var(--accent-primary)] px-4 text-xs font-semibold text-[var(--accent-primary-fg)] transition-colors hover:bg-[var(--accent-primary-hover)] disabled:opacity-60"
            >
              {busy === "reload" ? t("studio.conflict.reloading") : t("studio.conflict.reload")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
