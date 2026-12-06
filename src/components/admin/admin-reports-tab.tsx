"use client";

import { useCallback, useEffect, useState } from "react";
import { emitAppToast } from "@/lib/app-toast";
import { getSupabaseClient } from "@/lib/supabase/client";
import type {
  AdminModerationReportRow,
  ModerationReportReason,
  ModerationReportStatus,
  ModerationTargetType,
} from "@/lib/supabase/database.types";
import {
  listModerationReports,
  resolveModerationReport,
} from "@/modules/admin/admin-service";

const REASON_LABELS: Record<ModerationReportReason, string> = {
  spam: "Spam ou divulgação abusiva",
  harassment: "Assédio ou ofensas",
  inappropriate_content: "Conteúdo inadequado",
  impersonation: "Falsa identidade",
  copyright: "Violação de direitos autorais",
  other: "Outro motivo",
};

const TARGET_LABELS: Record<ModerationTargetType, string> = {
  user: "Usuário",
  project: "Projeto",
  message: "Mensagem",
};

const STATUS_LABELS: Record<ModerationReportStatus, string> = {
  open: "Aberta",
  reviewing: "Em análise",
  resolved: "Resolvida",
  dismissed: "Descartada",
};

type StatusFilter = ModerationReportStatus | "all";

const FILTERS: StatusFilter[] = [
  "open",
  "reviewing",
  "resolved",
  "dismissed",
  "all",
];

export function AdminReportsTab() {
  const [filter, setFilter] = useState<StatusFilter>("open");
  const [reports, setReports] = useState<AdminModerationReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async (status: StatusFilter) => {
    const client = getSupabaseClient();
    if (!client) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setReports(
        await listModerationReports(
          status === "all" ? null : status,
          50,
          client,
        ),
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível carregar as denúncias.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load(filter);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [filter, load]);

  async function handleDecision(
    report: AdminModerationReportRow,
    decision: Exclude<ModerationReportStatus, "open">,
  ) {
    const client = getSupabaseClient();
    if (!client) return;
    setBusyId(report.id);
    try {
      await resolveModerationReport(
        report.id,
        decision,
        notes[report.id] ?? null,
        client,
      );
      emitAppToast({
        tone: "success",
        title: "Denúncia atualizada",
        detail: `Status: ${STATUS_LABELS[decision]}.`,
        durationMs: 2500,
      });
      await load(filter);
    } catch (err) {
      emitAppToast({
        tone: "error",
        title: "Falha ao atualizar denúncia",
        detail:
          err instanceof Error ? err.message : "Tente novamente em instantes.",
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <div>
          <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
            Fila de denúncias
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Revise denúncias de usuários, projetos e mensagens e registre a
            decisão.
          </p>
        </div>
        <div
          role="group"
          aria-label="Filtrar denúncias por status"
          className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1"
        >
          {FILTERS.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={filter === item}
              onClick={() => setFilter(item)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                filter === item
                  ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {item === "all" ? "Todas" : STATUS_LABELS[item]}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded-md border border-[var(--status-error)]/40 bg-[var(--status-error)]/10 p-3 text-xs text-[var(--status-error)]"
        >
          {error}
        </p>
      ) : loading ? (
        <div className="h-24 animate-pulse rounded-lg bg-[var(--bg-elevated)]" />
      ) : reports.length === 0 ? (
        <p className="rounded-lg border border-dashed border-[var(--border-subtle)] p-6 text-center text-sm text-[var(--text-muted)]">
          Nenhuma denúncia neste filtro.
        </p>
      ) : (
        <ul className="space-y-3">
          {reports.map((report) => {
            const decided =
              report.status === "resolved" || report.status === "dismissed";
            return (
              <li
                key={report.id}
                className="space-y-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium text-[var(--text-primary)]">
                    {TARGET_LABELS[report.target_type]} ·{" "}
                    {REASON_LABELS[report.reason]}
                  </p>
                  <span className="rounded-md border border-[var(--border-subtle)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                    {STATUS_LABELS[report.status]}
                  </span>
                </div>
                <p className="font-mono text-[11px] text-[var(--text-muted)]">
                  alvo {report.target_id} · por @
                  {report.reporter_username ?? "removido"} ·{" "}
                  {new Date(report.created_at).toLocaleString("pt-BR")}
                </p>
                {report.details ? (
                  <p className="whitespace-pre-wrap text-sm text-[var(--text-secondary)]">
                    {report.details}
                  </p>
                ) : null}
                {decided ? (
                  <p className="text-xs text-[var(--text-secondary)]">
                    Decidida por @{report.resolved_by_username ?? "removido"}
                    {report.resolution_note
                      ? `: ${report.resolution_note}`
                      : "."}
                  </p>
                ) : (
                  <div className="space-y-2">
                    <label
                      htmlFor={`report-note-${report.id}`}
                      className="sr-only"
                    >
                      Nota da decisão
                    </label>
                    <input
                      id={`report-note-${report.id}`}
                      type="text"
                      maxLength={500}
                      value={notes[report.id] ?? ""}
                      onChange={(event) =>
                        setNotes((prev) => ({
                          ...prev,
                          [report.id]: event.target.value,
                        }))
                      }
                      placeholder="Nota da decisão (opcional)"
                      className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                    />
                    <div className="flex flex-wrap gap-2">
                      {report.status === "open" ? (
                        <button
                          type="button"
                          disabled={busyId === report.id}
                          onClick={() =>
                            void handleDecision(report, "reviewing")
                          }
                          className="min-h-9 rounded-md border border-[var(--border-strong)] px-3 text-xs font-medium text-[var(--text-primary)] disabled:opacity-50"
                        >
                          Marcar em análise
                        </button>
                      ) : null}
                      <button
                        type="button"
                        disabled={busyId === report.id}
                        onClick={() => void handleDecision(report, "resolved")}
                        className="min-h-9 rounded-md bg-[var(--accent-primary)] px-3 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
                      >
                        Resolver
                      </button>
                      <button
                        type="button"
                        disabled={busyId === report.id}
                        onClick={() => void handleDecision(report, "dismissed")}
                        className="min-h-9 rounded-md border border-[var(--border-subtle)] px-3 text-xs font-medium text-[var(--text-secondary)] disabled:opacity-50"
                      >
                        Descartar
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
