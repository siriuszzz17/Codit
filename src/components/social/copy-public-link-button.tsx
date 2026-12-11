"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/modules/i18n/i18n-provider";
import { buildPublicProjectUrl } from "@/modules/social/public-project-link";

/** Copia o link `/p?id=` de um projeto público ou não listado. */
export function CopyPublicLinkButton({
  projectId,
  className = "",
}: {
  projectId: string;
  className?: string;
}) {
  const { t } = useI18n();
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    if (status === "idle") return;
    const timer = window.setTimeout(() => setStatus("idle"), 2500);
    return () => window.clearTimeout(timer);
  }, [status]);

  async function handleCopy() {
    const url = buildPublicProjectUrl(projectId, window.location.origin);
    try {
      if (!navigator.clipboard) throw new Error("clipboard");
      await navigator.clipboard.writeText(url);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  }

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] ${className}`.trim()}
    >
      <svg aria-hidden="true" viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M6.5 9.5a3 3 0 0 0 4.2 0l2.1-2.1a3 3 0 0 0-4.2-4.2l-.7.7" />
        <path d="M9.5 6.5a3 3 0 0 0-4.2 0L3.2 8.6a3 3 0 0 0 4.2 4.2l.7-.7" />
      </svg>
      <span aria-live="polite">
        {status === "copied"
          ? t("studioPlus.publicLink.copied")
          : status === "failed"
            ? t("studioPlus.publicLink.copyFailed")
            : t("studioPlus.publicLink.copy")}
      </span>
    </button>
  );
}
