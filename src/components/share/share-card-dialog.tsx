"use client";

import { useEffect, useRef, useState } from "react";
import { useDialogA11y } from "@/hooks/use-dialog-a11y";
import { emitAppToast } from "@/lib/app-toast";
import {
  createShareCardFile,
  shareOrDownload,
  type ShareCardFormat,
  type ShareCardModel,
} from "@/lib/share/share-card";
import { useI18n } from "@/modules/i18n/i18n-provider";

export interface ShareCardDialogProps {
  open: boolean;
  onClose: () => void;
  /** Título do diálogo (ex.: "Compartilhar certificado"). */
  title: string;
  /** Monta o modelo declarativo do cartão para o formato escolhido. */
  buildModel: (format: ShareCardFormat) => ShareCardModel;
  /** Base do nome do arquivo PNG. */
  fileBase: string;
  text?: string;
  url?: string;
}

const FORMATS: ShareCardFormat[] = ["portrait", "square"];

/** Prévia do cartão com escolha de formato e botão de compartilhar/baixar. */
export function ShareCardDialog({ open, onClose, title, buildModel, fileBase, text, url }: ShareCardDialogProps) {
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [format, setFormat] = useState<ShareCardFormat>("portrait");
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const buildRef = useRef(buildModel);

  useEffect(() => {
    buildRef.current = buildModel;
  }, [buildModel]);

  useDialogA11y({ open, containerRef, onClose });

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    let objectUrl: string | null = null;
    createShareCardFile({ ...buildRef.current(format), format }, fileBase)
      .then((created) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(created);
        setFile(created);
        setPreviewUrl(objectUrl);
        setFailed(false);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      setFile(null);
      setPreviewUrl(null);
    };
  }, [open, format, fileBase]);

  if (!open) return null;

  async function handleShare() {
    if (!file || busy) return;
    setBusy(true);
    try {
      const outcome = await shareOrDownload({ file, text, url, title });
      if (outcome === "downloaded") {
        emitAppToast({ tone: "success", title: t("share.toast.downloaded"), detail: "" });
      } else if (outcome === "shared") {
        emitAppToast({ tone: "success", title: t("share.toast.shared"), detail: "" });
      }
    } catch {
      emitAppToast({ tone: "error", title: t("share.toast.error"), detail: "" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4">
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-card-dialog-title"
        tabIndex={-1}
        className="flex max-h-[92dvh] w-full max-w-md flex-col gap-4 overflow-y-auto rounded-t-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-2xl sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="share-card-dialog-title" className="text-base font-semibold text-[var(--text-primary)]">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("common.close")}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div role="radiogroup" aria-label={t("share.format.label")} className="flex gap-2">
          {FORMATS.map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={format === option}
              onClick={() => setFormat(option)}
              className={`inline-flex min-h-11 flex-1 items-center justify-center rounded-md border px-3 text-sm font-medium transition-colors ${
                format === option
                  ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/10 text-[var(--text-primary)]"
                  : "border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
              }`}
            >
              {t(option === "portrait" ? "share.format.portrait" : "share.format.square")}
            </button>
          ))}
        </div>

        <div className="flex min-h-48 items-center justify-center overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2">
          {previewUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={previewUrl}
              alt={t("share.preview.alt")}
              className="max-h-[52dvh] w-auto max-w-full rounded-lg object-contain"
            />
          ) : failed ? (
            <p role="alert" className="px-4 text-center text-sm text-[var(--text-secondary)]">
              {t("share.preview.error")}
            </p>
          ) : (
            <p role="status" className="text-sm text-[var(--text-secondary)]">
              {t("share.preview.loading")}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => void handleShare()}
          disabled={!file || busy}
          className="inline-flex min-h-11 items-center justify-center rounded-md bg-[var(--accent-primary)] px-4 text-sm font-semibold text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {busy ? t("share.action.working") : t("share.action.share")}
        </button>
      </div>
    </div>
  );
}
