"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useI18n } from "@/modules/i18n/i18n-provider";
import {
  filterDropoffByTrack,
  getAdminLessonDropoff,
  listDropoffTracks,
  passRate,
  sortDropoff,
  worstLessonIds,
  type DropoffSortKey,
  type LessonDropoffRow,
} from "@/modules/admin/lesson-dropoff";

const WINDOWS = [30, 90, 180] as const;

const COLUMNS: Array<{ key: DropoffSortKey; label: string }> = [
  { key: "tried", label: "gamePlus.dropoff.col.tried" },
  { key: "passed", label: "gamePlus.dropoff.col.passed" },
  { key: "pass_rate", label: "gamePlus.dropoff.col.rate" },
  { key: "median_attempts", label: "gamePlus.dropoff.col.median" },
  { key: "stopped", label: "gamePlus.dropoff.col.stopped" },
];

/** Funil por lição (`admin_lesson_dropoff`): tabela ordenável com barras e as 10 piores destacadas. */
export function AdminLessonDropoffSection() {
  const { t } = useI18n();
  const [days, setDays] = useState<number>(30);
  const [rows, setRows] = useState<LessonDropoffRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [trackId, setTrackId] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<DropoffSortKey>("pass_rate");
  const [direction, setDirection] = useState<"asc" | "desc">("asc");

  const load = useCallback(
    async (windowDays: number) => {
      const client = getSupabaseClient();
      if (!client) return;
      setLoading(true);
      setError(null);
      try {
        setRows(await getAdminLessonDropoff(windowDays, client));
      } catch (err) {
        setError(err instanceof Error ? err.message : t("gamePlus.dropoff.error"));
      } finally {
        setLoading(false);
      }
    },
    [t],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => void load(days), 0);
    return () => window.clearTimeout(timer);
  }, [days, load]);

  const tracks = useMemo(() => listDropoffTracks(rows ?? []), [rows]);
  const worst = useMemo(() => worstLessonIds(rows ?? []), [rows]);
  const visible = useMemo(
    () => sortDropoff(filterDropoffByTrack(rows ?? [], trackId), sortKey, direction),
    [rows, trackId, sortKey, direction],
  );
  const maxTried = Math.max(1, ...visible.map((row) => row.tried));

  function toggleSort(key: DropoffSortKey) {
    if (key === sortKey) {
      setDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setDirection(key === "pass_rate" ? "asc" : "desc");
    }
  }

  function ariaSort(key: DropoffSortKey): "ascending" | "descending" | "none" {
    if (key !== sortKey) return "none";
    return direction === "asc" ? "ascending" : "descending";
  }

  return (
    <section aria-labelledby="admin-dropoff-title" className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h3 id="admin-dropoff-title" className="text-sm font-semibold text-[var(--text-primary)]">
            {t("gamePlus.dropoff.title")}
          </h3>
          <p className="text-xs text-[var(--text-secondary)] text-pretty">
            {t("gamePlus.dropoff.subtitle")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="admin-dropoff-track">
            {t("gamePlus.dropoff.track")}
          </label>
          <select
            id="admin-dropoff-track"
            value={trackId ?? ""}
            onChange={(event) => setTrackId(event.target.value || null)}
            className="min-h-10 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
          >
            <option value="">{t("gamePlus.dropoff.allTracks")}</option>
            {tracks.map((track) => (
              <option key={track.id} value={track.id}>
                {track.title}
              </option>
            ))}
          </select>
          <div
            role="group"
            aria-label={t("gamePlus.dropoff.window")}
            className="flex gap-1 rounded-md border border-[var(--border-subtle)] p-1"
          >
            {WINDOWS.map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={days === option}
                onClick={() => setDays(option)}
                className={`min-h-8 rounded px-3 text-xs font-medium ${
                  days === option
                    ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {t("gamePlus.dropoff.days", { count: option })}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error ? (
        <p role="alert" className="rounded-md border border-[var(--status-error)] px-3 py-2 text-sm text-[var(--status-error)]">
          {error}
        </p>
      ) : null}

      {loading && !rows ? (
        <div className="h-48 animate-pulse rounded-lg bg-[var(--bg-elevated)] motion-reduce:animate-none" />
      ) : rows && visible.length === 0 ? (
        <p className="text-xs text-[var(--text-muted)]">{t("gamePlus.dropoff.empty")}</p>
      ) : rows ? (
        <div
          className={`overflow-x-auto rounded-lg border border-[var(--border-subtle)] ${loading ? "opacity-60" : ""}`}
          aria-busy={loading}
        >
          <table className="w-full min-w-[640px] border-collapse text-left text-xs">
            <thead className="bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
              <tr>
                <th scope="col" aria-sort={ariaSort("lesson")} className="px-3 py-2 font-medium">
                  <button type="button" onClick={() => toggleSort("lesson")} className="min-h-8 font-medium hover:text-[var(--text-primary)]">
                    {t("gamePlus.dropoff.col.lesson")}
                  </button>
                </th>
                {COLUMNS.map((column) => (
                  <th
                    key={column.key}
                    scope="col"
                    aria-sort={ariaSort(column.key)}
                    title={column.key === "stopped" ? t("gamePlus.dropoff.stoppedHint") : undefined}
                    className="px-3 py-2 text-right font-medium"
                  >
                    <button
                      type="button"
                      onClick={() => toggleSort(column.key)}
                      className="min-h-8 font-medium hover:text-[var(--text-primary)]"
                    >
                      {t(column.label as "gamePlus.dropoff.col.tried")}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {visible.map((row) => {
                const rate = passRate(row);
                const isWorst = worst.has(row.lesson_id);
                return (
                  <tr key={row.lesson_id} className={isWorst ? "bg-[var(--status-error)]/5" : undefined}>
                    <th scope="row" className="max-w-[18rem] px-3 py-2 font-normal text-[var(--text-primary)]">
                      <span className="block truncate">
                        {row.lesson_order}. {row.lesson_title}
                      </span>
                      <span className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                        {row.track_title}
                        {isWorst ? (
                          <span className="font-medium text-[var(--status-error)]">
                            {t("gamePlus.dropoff.worst")}
                          </span>
                        ) : null}
                      </span>
                    </th>
                    <td className="px-3 py-2 text-right">
                      <span className="block font-mono tabular-nums text-[var(--text-primary)]">{row.tried}</span>
                      <span aria-hidden="true" className="mt-1 ml-auto block h-1 w-16 overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                        <span
                          className="block h-full rounded-full bg-[var(--text-muted)]"
                          style={{ width: `${(row.tried / maxTried) * 100}%` }}
                        />
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-[var(--text-primary)]">{row.passed}</td>
                    <td className="px-3 py-2 text-right">
                      <span className="block font-mono tabular-nums text-[var(--text-primary)]">{Math.round(rate)}%</span>
                      <span aria-hidden="true" className="mt-1 ml-auto block h-1 w-16 overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                        <span
                          className={`block h-full rounded-full ${isWorst ? "bg-[var(--status-error)]" : "bg-[var(--accent-primary)]"}`}
                          style={{ width: `${rate}%` }}
                        />
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-[var(--text-primary)]">{row.median_attempts}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-[var(--text-primary)]">{row.stopped}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
