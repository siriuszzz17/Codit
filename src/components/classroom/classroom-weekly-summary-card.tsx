"use client";

import { useCallback, useEffect, useState } from "react";
import { emitAppToast } from "@/lib/app-toast";
import type { ClassroomWeeklySummaryRpcResult } from "@/lib/supabase/database.types";
import { getSupabaseClient } from "@/lib/supabase/client";
import { buildWeeklySummaryText } from "@/modules/classroom/classroom-weekly-summary";
import { getClassroomWeeklySummary } from "@/modules/classroom/classroom-service";
import { useI18n } from "@/modules/i18n/i18n-provider";

function Delta({ current, prev }: { current: number; prev: number }) {
  const { t } = useI18n();
  const diff = current - prev;
  const tone =
    diff > 0
      ? "text-[var(--status-success)]"
      : diff < 0
        ? "text-[var(--status-warning)]"
        : "text-[var(--text-muted)]";
  return (
    <span className={`text-xs ${tone}`}>
      {diff === 0
        ? t("classroomSummary.same")
        : t("classroomSummary.delta", { diff: `${diff > 0 ? "+" : ""}${diff}` })}
    </span>
  );
}

function Stat({ label, value, total, prev }: { label: string; value: number; total?: number; prev: number }) {
  return (
    <div className="space-y-1 rounded-md bg-[var(--bg-canvas)] p-3">
      <p className="text-xs text-[var(--text-secondary)]">{label}</p>
      <p className="codit-num font-mono text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
        {value}
        {total !== undefined ? (
          <span className="text-base text-[var(--text-muted)]"> / {total}</span>
        ) : null}
      </p>
      <Delta current={value} prev={prev} />
    </div>
  );
}

/** Resumo da última semana da turma, só para o professor. */
export function ClassroomWeeklySummaryCard({ classroomId }: { classroomId: string }) {
  const { t, formatDate } = useI18n();
  const [summary, setSummary] = useState<ClassroomWeeklySummaryRpcResult | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;
    let cancelled = false;
    getClassroomWeeklySummary(classroomId, client)
      .then((data) => {
        if (!cancelled) {
          setSummary(data);
          setFailed(false);
        }
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [classroomId]);

  const copy = useCallback(async () => {
    if (!summary) return;
    try {
      await navigator.clipboard.writeText(buildWeeklySummaryText(summary, t, formatDate));
      emitAppToast({
        tone: "success",
        title: t("classroomSummary.title"),
        detail: t("classroomSummary.copied"),
        durationMs: 2000,
      });
    } catch {
      emitAppToast({
        tone: "error",
        title: t("classroomSummary.title"),
        detail: t("classroomSummary.copyFailed"),
      });
    }
  }, [summary, t, formatDate]);

  if (failed) return null;
  if (!summary) {
    return (
      <section
        aria-busy="true"
        className="h-32 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] motion-safe:animate-pulse"
      />
    );
  }

  return (
    <section
      aria-labelledby="classroom-summary-title"
      className="space-y-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 id="classroom-summary-title" className="text-sm font-semibold text-[var(--text-primary)]">
            {t("classroomSummary.title")}
          </h3>
          <p className="text-xs text-[var(--text-muted)]">
            {t("classroomSummary.period", {
              from: formatDate(summary.window_start),
              to: formatDate(summary.window_end),
            })}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void copy()}
          className="min-h-11 rounded-md border border-[var(--border-subtle)] px-3 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] sm:min-h-9"
        >
          {t("classroomSummary.copy")}
        </button>
      </div>

      {!summary.has_scope ? (
        <p className="text-sm text-[var(--text-secondary)]">{t("classroomSummary.noScope")}</p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Stat
              label={t("classroomSummary.active")}
              value={summary.active_students}
              total={summary.total_students}
              prev={summary.active_students_prev}
            />
            <Stat
              label={t("classroomSummary.lessons")}
              value={summary.lessons_completed}
              prev={summary.lessons_completed_prev}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1">
              <h4 className="text-xs font-semibold text-[var(--text-secondary)]">
                {t("classroomSummary.hardest")}
              </h4>
              {summary.hardest_lessons.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">{t("classroomSummary.hardestNone")}</p>
              ) : (
                <ul className="space-y-1 text-sm text-[var(--text-primary)]">
                  {summary.hardest_lessons.slice(0, 3).map((lesson) => (
                    <li key={lesson.lesson_id}>
                      {lesson.title}
                      <span className="text-xs text-[var(--text-muted)]">
                        {" "}
                        {t("classroomSummary.failedAttempts", { count: lesson.failed_attempts })}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="space-y-1">
              <h4 className="text-xs font-semibold text-[var(--text-secondary)]">
                {t("classroomSummary.inactive")}
              </h4>
              {summary.inactive_students.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">{t("classroomSummary.inactiveNone")}</p>
              ) : (
                <p className="font-mono text-sm text-[var(--text-primary)]">
                  {summary.inactive_students
                    .slice(0, 5)
                    .map((s) => `@${s.username}`)
                    .join(", ")}
                  {summary.inactive_students.length > 5
                    ? ` ${t("classroomSummary.more", { count: summary.inactive_students.length - 5 })}`
                    : ""}
                </p>
              )}
            </div>
            <div className="space-y-1">
              <h4 className="text-xs font-semibold text-[var(--text-secondary)]">
                {t("classroomSummary.highlights")}
              </h4>
              {summary.highlights.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">{t("classroomSummary.highlightsNone")}</p>
              ) : (
                <ul className="space-y-1 text-sm text-[var(--text-primary)]">
                  {summary.highlights.map((item) => (
                    <li key={item.user_id}>
                      <span className="font-mono">@{item.username}</span>
                      <span className="text-xs text-[var(--text-muted)]">
                        {" "}
                        {t("classroomSummary.lessonsShort", { count: item.completed })}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
