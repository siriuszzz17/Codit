"use client";

import { useEffect, useRef, useState } from "react";
import { LinkedText } from "@/components/messaging/linked-text";
import { useDialogA11y } from "@/hooks/use-dialog-a11y";
import { getSupabaseClient } from "@/lib/supabase/client";
import {
  listSavedMessages,
  type SavedMessageEntry,
} from "@/modules/roadmap/roadmap-service";

interface SavedMessagesDrawerProps {
  isOpen: boolean;
  userId: string | null;
  conversationTitles: ReadonlyMap<string, string>;
  onClose: () => void;
  onOpenMessage: (conversationId: string, messageId: string) => void;
  onUnsave: (conversationId: string, messageId: string) => void;
}

const TYPE_LABELS: Record<string, string> = {
  image: "Imagem",
  file: "Arquivo",
  audio: "Mensagem de voz",
  project_share: "Projeto compartilhado",
};

function formatSavedDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

/** Lista de mensagens salvas, sincronizada entre aparelhos. */
export function SavedMessagesDrawer({
  isOpen,
  userId,
  conversationTitles,
  onClose,
  onOpenMessage,
  onUnsave,
}: SavedMessagesDrawerProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [items, setItems] = useState<SavedMessageEntry[]>([]);
  // O pai remonta o painel a cada abertura (key), então começa carregando.
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useDialogA11y({ open: isOpen, containerRef: panelRef, onClose });

  useEffect(() => {
    if (!isOpen || !userId) return;
    const client = getSupabaseClient();
    if (!client) return;
    let cancelled = false;
    listSavedMessages(userId, client)
      .then((rows) => {
        if (!cancelled) setItems(rows);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Não foi possível carregar.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, userId]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="codit-saved-title"
      className="codit-safe-modal fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-xs"
    >
      <div aria-hidden="true" onClick={onClose} className="fixed inset-0" />
      <div
        ref={panelRef}
        className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-surface)]"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
          <div>
            <h2 id="codit-saved-title" className="text-base font-bold text-[var(--text-primary)]">
              Mensagens salvas
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Só você vê. Ficam salvas em todos os seus aparelhos.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-9 items-center justify-center rounded-full border border-[var(--border-subtle)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
          >
            Fechar
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3">
          {loading ? (
            <p className="p-4 text-center text-xs text-[var(--text-muted)]">Carregando…</p>
          ) : error ? (
            <p role="alert" className="p-4 text-center text-xs text-[var(--status-error)]">
              {error}
            </p>
          ) : items.length === 0 ? (
            <div className="space-y-1 p-6 text-center">
              <p className="text-sm font-semibold text-[var(--text-primary)]">Nada salvo ainda</p>
              <p className="text-xs text-[var(--text-muted)]">
                Use &quot;Salvar&quot; no menu de qualquer mensagem para guardar links, códigos e
                combinados.
              </p>
            </div>
          ) : (
            <ul className="codit-stagger space-y-2">
              {items.map((item, index) => {
                const message = item.message;
                const preview = message
                  ? message.message_type === "text" || message.message_type === "code"
                    ? message.content
                    : (TYPE_LABELS[message.message_type] ?? "Mensagem")
                  : "Mensagem apagada";
                return (
                  <li
                    key={item.message_id}
                    style={{ "--i": index } as React.CSSProperties}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                      <span className="truncate font-semibold text-[var(--text-secondary)]">
                        {conversationTitles.get(item.conversation_id) ?? "Conversa"}
                      </span>
                      <span className="codit-num shrink-0">
                        {message ? formatSavedDate(message.created_at) : ""}
                      </span>
                    </div>
                    <p
                      className={`mt-1.5 line-clamp-4 whitespace-pre-wrap break-words text-sm text-[var(--text-primary)] ${
                        message?.message_type === "code" ? "font-mono text-xs" : ""
                      }`}
                    >
                      {message?.message_type === "text" ? <LinkedText text={preview} /> : preview}
                    </p>
                    <div className="mt-2 flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onUnsave(item.conversation_id, item.message_id);
                          setItems((current) =>
                            current.filter((row) => row.message_id !== item.message_id),
                          );
                        }}
                        className="rounded-md px-2 py-1 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        Remover
                      </button>
                      {message ? (
                        <button
                          type="button"
                          onClick={() => onOpenMessage(item.conversation_id, item.message_id)}
                          className="rounded-md border border-[var(--border-strong)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                        >
                          Ir para a mensagem
                        </button>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
