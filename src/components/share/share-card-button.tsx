"use client";

import { useState } from "react";
import { ShareCardDialog, type ShareCardDialogProps } from "@/components/share/share-card-dialog";
import { useI18n } from "@/modules/i18n/i18n-provider";

export interface ShareCardButtonProps extends Omit<ShareCardDialogProps, "open" | "onClose"> {
  label?: string;
  className?: string;
  variant?: "primary" | "secondary";
}

const VARIANTS = {
  primary:
    "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] font-semibold",
  secondary:
    "border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] font-medium",
} as const;

/** Botão que abre a prévia do cartão e compartilha ou baixa o PNG. */
export function ShareCardButton({ label, className, variant = "secondary", ...dialog }: ShareCardButtonProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 text-sm transition-colors sm:min-h-9 ${VARIANTS[variant]} ${className ?? ""}`}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M12 16V4m0 0L8 8m4-4 4 4" />
        </svg>
        {label ?? t("share.button")}
      </button>
      <ShareCardDialog {...dialog} open={open} onClose={() => setOpen(false)} />
    </>
  );
}
