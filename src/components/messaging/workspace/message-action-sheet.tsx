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
  /** Reações rápidas no topo da folha (toque longo, estilo WhatsApp). */
  reactions?: {
    emojis: readonly string[];
    active: ReadonlySet<string>;
    onPick: (emoji: string) => void;
  };
}

/** Ícone traçado (24px viewBox, stroke 2) de cada ação da mensagem. */
export function MessageActionIcon({
  actionKey,
  size = 16,
}: {
  actionKey: string;
  size?: number;
}) {
  const paths: Record<string, React.ReactNode> = {
    reply: (
      <>
        <path d="M9 14 4 9l5-5" />
        <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
      </>
    ),
    react: (
      <>
        <path d="M22 11v1a10 10 0 1 1-9-10" />
        <path d="M8 14s1.5 2 4 2 4-2 4-2" />
        <line x1="9" x2="9.01" y1="9" y2="9" />
        <line x1="15" x2="15.01" y1="9" y2="9" />
        <path d="M16 5h6" />
        <path d="M19 2v6" />
      </>
    ),
    copy: (
      <>
        <rect width="14" height="14" x="8" y="8" rx="2" />
        <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
      </>
    ),
    pin: (
      <>
        <path d="M12 17v5" />
        <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
      </>
    ),
    save: <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z" />,
    forward: (
      <>
        <path d="m15 14 5-5-5-5" />
        <path d="M20 9H9.5A5.5 5.5 0 0 0 4 14.5 5.5 5.5 0 0 0 9.5 20H13" />
      </>
    ),
    edit: (
      <>
        <path d="M12 20h9" />
        <path d="M16.38 3.62a1 1 0 0 1 3 3L7.37 18.64a2 2 0 0 1-.86.5l-2.87.84a.5.5 0 0 1-.62-.62l.84-2.87a2 2 0 0 1 .5-.86z" />
      </>
    ),
    delete: (
      <>
        <path d="M3 6h18" />
        <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
        <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
      </>
    ),
    report: (
      <>
        <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
        <line x1="4" x2="4" y1="22" y2="15" />
      </>
    ),
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={actionKey === "save" ? "var(--codit-icon-fill, none)" : "none"}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0"
    >
      {paths[actionKey] ?? <circle cx="12" cy="12" r="1.5" />}
    </svg>
  );
}

/**
 * Folha de ações da mensagem para telas de toque, aberta com toque longo na
 * bolha: reações rápidas no topo e ações com alvos de 44 px.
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
        {state.reactions ? (
          <div
            role="group"
            aria-label={t("chat.action.react")}
            className="flex items-center justify-between gap-1 border-b border-[var(--border-subtle)] px-3 py-2.5"
          >
            {state.reactions.emojis.map((emoji) => {
              const active = state.reactions?.active.has(emoji) ?? false;
              return (
                <button
                  key={emoji}
                  type="button"
                  aria-pressed={active}
                  aria-label={`${t("chat.action.react")} ${emoji}`}
                  onClick={() => {
                    onClose();
                    state.reactions?.onPick(emoji);
                  }}
                  className={`inline-flex h-11 w-11 items-center justify-center rounded-full text-xl transition-[transform,background-color] duration-150 active:scale-90 ${
                    active
                      ? "bg-[var(--accent-soft)] ring-1 ring-[var(--accent-primary)]"
                      : "hover:bg-[var(--bg-elevated)]"
                  }`}
                >
                  {emoji}
                </button>
              );
            })}
          </div>
        ) : null}
        <ul className="py-1">
          {state.actions
            .filter((action) => !(state.reactions && action.key === "react"))
            .map((action) => (
              <li key={action.key}>
                <button
                  type="button"
                  aria-pressed={action.pressed}
                  onClick={() => {
                    onClose();
                    action.run();
                  }}
                  className={`flex min-h-11 w-full items-center gap-3 px-4 text-left text-sm font-medium transition-colors hover:bg-[var(--bg-elevated)] ${
                    action.danger
                      ? "text-[var(--status-error)]"
                      : "text-[var(--text-primary)]"
                  }`}
                >
                  <span
                    className={
                      action.danger ? "" : "text-[var(--text-secondary)]"
                    }
                    style={
                      action.pressed
                        ? ({ "--codit-icon-fill": "currentColor" } as React.CSSProperties)
                        : undefined
                    }
                  >
                    <MessageActionIcon actionKey={action.key} size={18} />
                  </span>
                  {action.label}
                </button>
              </li>
            ))}
        </ul>
      </div>
    </div>
  );
}
