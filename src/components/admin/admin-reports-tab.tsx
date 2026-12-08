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
import type { TranslationKey } from "@/modules/i18n/dictionaries/pt-br";
import { useI18n } from "@/modules/i18n/i18n-provider";
import { getProfileLabels, getProjectLabels } from "@/modules/roadmap/roadmap-service";

const REASON_KEYS: Record<ModerationReportReason, TranslationKey> = {
  spam: "admin.reports.reason.spam",
  harassment: "admin.reports.reason.harassment",
  inappropriate_content: "admin.reports.reason.inappropriate",
  impersonation: "admin.reports.reason.impersonation",
  copyright: "admin.reports.reason.copyright",
  other: "admin.reports.reason.other",
};

const TARGET_KEYS: Record<ModerationTargetType, TranslationKey> = {
  user: "admin.reports.target.user",
  project: "admin.reports.target.project",
  message: "admin.reports.target.message",
};

const STATUS_KEYS: Record<ModerationReportStatus | "all", TranslationKey> = {
  open: "admin.reports.status.open",
  reviewing: "admin.reports.status.reviewing",
  resolved: "admin.reports.status.resolved",
  dismissed: "admin.reports.status.dismissed",
  all: "admin.reports.status.all",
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
  const { t, locale } = useI18n();
  const [filter, setFilter] = useState<StatusFilter>("open");
  // Alvo legível: @usuário (perfil e autor da mensagem) ou título do projeto.
  const [targetLabels, setTargetLabels] = useState<Map<string, string>>(() => new Map());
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
      const rows = await listModerationReports(
        status === "all" ? null : status,
        50,
        client,
      );
      setReports(rows);
      const idsOf = (type: ModerationTargetType) =>
        rows.filter((row) => row.target_type === type).map((row) => row.target_id);
      const [users, projects] = await Promise.all([
        getProfileLabels(idsOf("user"), client).catch(() => new Map<string, string>()),
        getProjectLabels(idsOf("project"), client).catch(() => new Map<string, string>()),
      ]);
      setTargetLabels(new Map([...users, ...projects]));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("admin.reports.loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [t]);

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
        title: t("admin.reports.updated"),
        detail: t("admin.reports.updatedDetail", { status: t(STATUS_KEYS[decision]) }),
        durationMs: 2500,
      });
      await load(filter);
    } catch (err) {
      emitAppToast({
        tone: "error",
        title: t("admin.reports.updateFailed"),
        detail: err instanceof Error ? err.message : t("common.tryAgainSoon"),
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
            {t("admin.reports.title")}
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            {t("admin.reports.subtitle")}
          </p>
        </div>
        <div
          role="group"
          aria-label={t("admin.reports.filterLabel")}
          className="codit-scroll-row inline-flex gap-0.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1"
        >
          {FILTERS.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={filter === item}
              onClick={() => setFilter(item)}
              className={`shrink-0 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium ${
                filter === item
                  ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {t(STATUS_KEYS[item])}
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
          {t("admin.reports.empty")}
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
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 text-sm font-medium text-[var(--text-primary)]">
                    {t(TARGET_KEYS[report.target_type])} ·{" "}
                    {t(REASON_KEYS[report.reason])}
                  </p>
                  <span className="shrink-0 rounded-full border border-[var(--border-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                    {t(STATUS_KEYS[report.status])}
                  </span>
                </div>
                <p className="text-xs text-[var(--text-muted)]">
                  <span className="font-medium text-[var(--text-secondary)]">
                    {targetLabels.get(report.target_id) ??
                      t("admin.reports.targetFallback", { id: report.target_id.slice(0, 8) })}
                  </span>
                  {" · "}
                  {t("admin.reports.by", { user: report.reporter_username ?? t("admin.reports.removed") })}
                  {" · "}
                  <span className="codit-num">
                    {new Date(report.created_at).toLocaleString(locale === "en" ? "en-US" : "pt-BR", {
                      dateStyle: "short",
                      timeStyle: "short",
                    })}
                  </span>
                </p>
                {report.details ? (
                  <p className="whitespace-pre-wrap text-sm text-[var(--text-secondary)]">
                    {report.details}
                  </p>
                ) : null}
                {decided ? (
                  <p className="text-xs text-[var(--text-secondary)]">
                    {t("admin.reports.decidedBy", {
                      user: report.resolved_by_username ?? t("admin.reports.removed"),
                    })}
                    {report.resolution_note ? `: ${report.resolution_note}` : "."}
                  </p>
                ) : (
                  <div className="space-y-2">
                    <label
                      htmlFor={`report-note-${report.id}`}
                      className="sr-only"
                    >
                      {t("admin.reports.notePlaceholder")}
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
                      placeholder={t("admin.reports.notePlaceholder")}
                      className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                    />
                    <div
                      className={`grid gap-2 ${report.status === "open" ? "grid-cols-1 min-[400px]:grid-cols-3" : "grid-cols-2"}`}
                    >
                      {report.status === "open" ? (
                        <button
                          type="button"
                          disabled={busyId === report.id}
                          onClick={() =>
                            void handleDecision(report, "reviewing")
                          }
                          className="min-h-10 rounded-md border border-[var(--border-strong)] px-3 text-xs font-medium text-[var(--text-primary)] disabled:opacity-50"
                        >
                          {t("admin.reports.markReviewing")}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        disabled={busyId === report.id}
                        onClick={() => void handleDecision(report, "resolved")}
                        className="min-h-10 rounded-md bg-[var(--accent-primary)] px-3 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
                      >
                        {t("admin.reports.resolve")}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === report.id}
                        onClick={() => void handleDecision(report, "dismissed")}
                        className="min-h-10 rounded-md border border-[var(--border-subtle)] px-3 text-xs font-medium text-[var(--text-secondary)] disabled:opacity-50"
                      >
                        {t("admin.reports.dismiss")}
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
