"use client";

import { useRef, useState, type FormEvent } from "react";
import { useDialogA11y } from "@/hooks/use-dialog-a11y";
import { emitFriendshipsChanged } from "@/lib/social-events";
import { getSupabaseClient } from "@/lib/supabase/client";
import type {
  ModerationReportReason,
  ModerationTargetType,
} from "@/lib/supabase/database.types";
import { useI18n } from "@/modules/i18n/i18n-provider";
import {
  blockUser,
  submitModerationReport,
  unblockUser,
} from "@/modules/social/social-service";

export interface ReportBlockModalProps {
  isOpen: boolean;
  viewerId: string;
  targetType: ModerationTargetType;
  targetId: string;
  targetLabel: string;
  blockUserId?: string | undefined;
  isBlocked?: boolean | undefined;
  isOnline: boolean;
  onClose: () => void;
  onBlockedChange?: (blocked: boolean) => void;
}

const REASON_OPTIONS: ReadonlyArray<{
  value: ModerationReportReason;
  label: string;
}> = [
  { value: "spam", label: "Spam ou divulgação abusiva" },
  { value: "harassment", label: "Assédio, ofensa ou intimidação" },
  { value: "inappropriate_content", label: "Conteúdo impróprio ou malicioso" },
  { value: "impersonation", label: "Perfil falso ou falsidade ideológica" },
  { value: "copyright", label: "Violação de direitos autorais" },
  { value: "other", label: "Outro motivo" },
];

export function ReportBlockModal({
  isOpen,
  viewerId,
  targetType,
  targetId,
  targetLabel,
  blockUserId,
  isBlocked = false,
  isOnline,
  onClose,
  onBlockedChange,
}: ReportBlockModalProps) {
  const { t } = useI18n();
  const [reason, setReason] = useState<ModerationReportReason>("harassment");
  const [details, setDetails] = useState("");
  const [submittingReport, setSubmittingReport] = useState(false);
  const [submittingBlock, setSubmittingBlock] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [blockedState, setBlockedState] = useState(isBlocked);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  useDialogA11y({ open: isOpen, containerRef: dialogRef, onClose });

  if (!isOpen) {
    return null;
  }

  const canBlock = Boolean(blockUserId && blockUserId !== viewerId);

  async function handleSubmitReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFeedback(null);

    if (!isOnline) {
      setError("Conecte-se à internet para enviar a denúncia.");
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      setError("Cliente Supabase não configurado.");
      return;
    }

    setSubmittingReport(true);
    try {
      await submitModerationReport(
        viewerId,
        {
          targetType,
          targetId,
          reason,
          details,
        },
        client,
      );
      setFeedback("Denúncia registrada. Nossa moderação irá analisar o caso.");
      setDetails("");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível enviar a denúncia.",
      );
    } finally {
      setSubmittingReport(false);
    }
  }

  async function handleToggleBlock() {
    if (!blockUserId) {
      return;
    }
    setError(null);
    setFeedback(null);

    if (!isOnline) {
      setError("Conecte-se à internet para atualizar o bloqueio.");
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      setError("Cliente Supabase não configurado.");
      return;
    }

    setSubmittingBlock(true);
    try {
      if (blockedState) {
        await unblockUser(viewerId, blockUserId, client);
        setBlockedState(false);
        onBlockedChange?.(false);
        setFeedback("Usuário desbloqueado.");
      } else {
        await blockUser(viewerId, blockUserId, details || undefined, client);
        setBlockedState(true);
        onBlockedChange?.(true);
        emitFriendshipsChanged();
        setFeedback(
          "Usuário bloqueado. Amizades, DMs e chamadas entre vocês foram encerradas.",
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível atualizar o bloqueio.",
      );
    } finally {
      setSubmittingBlock(false);
    }
  }

  const targetTitle =
    targetType === "project"
      ? "Denunciar projeto"
      : targetType === "message"
        ? "Denunciar mensagem"
        : "Denunciar ou bloquear usuário";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="codit-report-block-title"
      className="codit-safe-modal fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs"
    >
      <div aria-hidden="true" onClick={onClose} className="fixed inset-0" />

      <div
        ref={dialogRef}
        className="relative z-10 flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
          <div className="min-w-0">
            <h2
              id="codit-report-block-title"
              className="text-base font-bold text-[var(--text-primary)]"
            >
              {targetTitle}
            </h2>
            <p className="truncate text-xs text-[var(--text-secondary)]">{targetLabel}</p>
            {targetType === "user" ? (
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                {t("profileCustom.reportMediaHint")}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-9 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
          >
            Fechar
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {error ? (
            <p
              role="alert"
              className="rounded-xl border border-[var(--status-error)]/40 bg-[var(--status-error)]/10 px-3.5 py-2.5 text-xs font-medium text-[var(--text-primary)]"
            >
              {error}
            </p>
          ) : null}

          {feedback ? (
            <p
              role="status"
              className="rounded-xl border border-[var(--status-success)]/40 bg-[var(--status-success)]/10 px-3.5 py-2.5 text-xs font-medium text-[var(--text-primary)]"
            >
              {feedback}
            </p>
          ) : null}

          <form
            onSubmit={(event) => void handleSubmitReport(event)}
            className="space-y-3"
          >
            <div className="space-y-1.5">
              <label
                htmlFor="codit-report-reason"
                className="block text-xs font-semibold text-[var(--text-primary)]"
              >
                Motivo da denúncia
              </label>
              <select
                id="codit-report-reason"
                value={reason}
                onChange={(event) =>
                  setReason(event.target.value as ModerationReportReason)
                }
                className="min-h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
              >
                {REASON_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="codit-report-details"
                className="block text-xs font-semibold text-[var(--text-primary)]"
              >
                Detalhes adicionais (opcional)
              </label>
              <textarea
                id="codit-report-details"
                rows={3}
                maxLength={1000}
                value={details}
                onChange={(event) => setDetails(event.target.value)}
                placeholder="Descreva brevemente o ocorrido..."
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submittingReport || !isOnline}
              className="inline-flex min-h-10 w-full items-center justify-center rounded-md bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {submittingReport ? "Enviando denúncia..." : "Enviar denúncia"}
            </button>
          </form>

          {canBlock ? (
            <div className="space-y-2 border-t border-[var(--border-subtle)] pt-4">
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                Bloqueio bilateral
              </p>
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                Ao bloquear, a amizade é removida e vocês não poderão mais
                trocar mensagens diretas, iniciar chamadas ou interagir em
                projetos.
              </p>
              <button
                type="button"
                disabled={submittingBlock || !isOnline}
                onClick={() => void handleToggleBlock()}
                className={`inline-flex min-h-10 w-full items-center justify-center rounded-md border px-4 py-2 text-xs font-semibold transition-colors disabled:opacity-60 ${
                  blockedState
                    ? "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
                    : "border-[var(--status-error)]/40 bg-[var(--status-error)]/10 text-[var(--status-error)] hover:bg-[var(--status-error)]/20"
                }`}
              >
                {submittingBlock
                  ? "Atualizando..."
                  : blockedState
                    ? "Desbloquear usuário"
                    : "Bloquear usuário"}
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
