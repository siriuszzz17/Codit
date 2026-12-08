"use client";

import { useEffect, useRef, useState } from "react";
import { useDialogA11y } from "@/hooks/use-dialog-a11y";
import { CURRENT_APP_VERSION, isNewerVersion } from "@/lib/app-updater";
import { useI18n } from "@/modules/i18n/i18n-provider";
import {
  WHATS_NEW,
  WHATS_NEW_SEEN_KEY,
  shouldShowWhatsNew,
} from "@/modules/roadmap/whats-new";

function readSeen(): string | null {
  try {
    return window.localStorage.getItem(WHATS_NEW_SEEN_KEY);
  } catch {
    return null;
  }
}

function markSeen() {
  try {
    window.localStorage.setItem(WHATS_NEW_SEEN_KEY, CURRENT_APP_VERSION);
  } catch {
    // Sem armazenamento: o aviso pode reaparecer, sem outro efeito.
  }
}

/** Resumo das novidades, uma vez por atualização. */
export function WhatsNewDialog() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    // Notas antigas não aparecem para quem pulou direto para uma versão sem notas.
    if (isNewerVersion(WHATS_NEW.version, CURRENT_APP_VERSION)) return;
    const decision = shouldShowWhatsNew(readSeen(), CURRENT_APP_VERSION, isNewerVersion);
    if (decision === "mark") {
      markSeen();
      return;
    }
    if (decision !== "show") return;
    // Espera o app assentar antes de abrir, para não competir com o carregamento.
    const timer = window.setTimeout(() => setOpen(true), 1500);
    return () => window.clearTimeout(timer);
  }, []);

  function close() {
    markSeen();
    setOpen(false);
  }

  useDialogA11y({ open, containerRef: panelRef, onClose: close });

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="codit-whats-new-title"
      className="codit-safe-modal fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
    >
      <div aria-hidden="true" onClick={close} className="fixed inset-0" />
      <div
        ref={panelRef}
        className="relative z-10 w-full max-w-md rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
      >
        <h2
          id="codit-whats-new-title"
          className="font-display text-lg font-semibold tracking-[-0.02em] text-[var(--text-primary)]"
        >
          {t("whatsNew.title")}
        </h2>
        <p className="text-xs text-[var(--text-muted)]">
          {t("whatsNew.version")} <span className="codit-num">{CURRENT_APP_VERSION}</span>
        </p>
        <ul className="codit-stagger mt-4 space-y-3">
          {WHATS_NEW.items.map((item, index) => (
            <li
              key={item.title}
              style={{ "--i": index } as React.CSSProperties}
              className="border-l-2 border-[var(--accent-primary)] pl-3"
            >
              <p className="text-sm font-semibold text-[var(--text-primary)]">{t(item.title)}</p>
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">{t(item.detail)}</p>
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={close}
          className="mt-5 inline-flex min-h-10 w-full items-center justify-center rounded-md bg-[var(--accent-primary)] px-4 text-sm font-semibold text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90"
        >
          {t("whatsNew.ok")}
        </button>
      </div>
    </div>
  );
}
