"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "@/modules/i18n/i18n-provider";
import {
  HEATMAP_DEFAULT_WEEKS,
  buildHeatmapGrid,
  localDayKey,
  type HeatmapLevel,
} from "@/modules/sharing/heatmap-grid";
import { getStudyHeatmap } from "@/modules/sharing/sharing-service";
import type { StudyHeatmapRow } from "@/lib/supabase/database.types";

const LEVEL_FILL: Record<HeatmapLevel, string> = {
  0: "var(--bg-elevated)",
  1: "color-mix(in srgb, var(--accent-primary) 28%, var(--bg-elevated))",
  2: "color-mix(in srgb, var(--accent-primary) 50%, var(--bg-elevated))",
  3: "color-mix(in srgb, var(--accent-primary) 75%, var(--bg-elevated))",
  4: "var(--accent-primary)",
};

const LEVELS: HeatmapLevel[] = [0, 1, 2, 3, 4];

export interface StudyHeatmapProps {
  userId: string;
  /** No perfil próprio o bloco aparece mesmo vazio, com orientação. */
  isOwnProfile?: boolean;
}

/** Lições aprovadas por dia nas últimas 26 semanas. */
export function StudyHeatmap({ userId, isOwnProfile = false }: StudyHeatmapProps) {
  const { t, formatDate } = useI18n();
  const [rows, setRows] = useState<StudyHeatmapRow[] | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    getStudyHeatmap(userId)
      .then((data) => {
        if (!cancelled) setRows(data);
      })
      .catch(() => {
        if (!cancelled) setRows([]);
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const grid = useMemo(
    () => (rows ? buildHeatmapGrid(rows, localDayKey(new Date()), HEATMAP_DEFAULT_WEEKS) : null),
    [rows],
  );

  useEffect(() => {
    // No celular a grade abre no dia de hoje (borda direita).
    const el = scrollRef.current;
    if (el && grid) el.scrollLeft = el.scrollWidth;
  }, [grid]);

  if (!grid) return null;
  if (grid.activeDays === 0 && !isOwnProfile) return null;

  const monthNames = (month: number) =>
    formatDate(new Date(2024, month, 1), { month: "short" }).replace(".", "");

  return (
    <section aria-labelledby="study-heatmap-title" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2
          id="study-heatmap-title"
          className="font-display text-lg font-semibold tracking-[-0.02em] text-[var(--text-primary)]"
        >
          {t("heatmap.title")}
        </h2>
        <p className="font-mono text-xs text-[var(--text-secondary)]">
          {t("heatmap.summary", { lessons: grid.totalLessons, days: grid.activeDays })}
        </p>
      </div>

      <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 sm:p-4">
        <div ref={scrollRef} className="overflow-x-auto pb-1" tabIndex={0} aria-label={t("heatmap.scrollLabel")}>
          <div className="inline-block min-w-max">
            <div className="relative mb-1 h-4" aria-hidden="true">
              {grid.months.map((label) => (
                <span
                  key={label.weekIndex}
                  className="absolute text-[11px] text-[var(--text-muted)]"
                  style={{ left: `${label.weekIndex * 15}px` }}
                >
                  {monthNames(label.month)}
                </span>
              ))}
            </div>
            <div className="flex gap-[3px]">
              {grid.weeks.map((week, weekIndex) => (
                <div key={week[0]?.date ?? weekIndex} className="flex flex-col gap-[3px]">
                  {week.map((cell) =>
                    cell.inRange ? (
                      <span
                        key={cell.date}
                        role="img"
                        aria-label={t(cell.count === 0 ? "heatmap.cell.none" : "heatmap.cell.some", {
                          count: cell.count,
                          date: formatDate(new Date(`${cell.date}T12:00:00`), {
                            day: "numeric",
                            month: "long",
                          }),
                        })}
                        title={t(cell.count === 0 ? "heatmap.cell.none" : "heatmap.cell.some", {
                          count: cell.count,
                          date: formatDate(new Date(`${cell.date}T12:00:00`), {
                            day: "numeric",
                            month: "long",
                          }),
                        })}
                        className="block size-3 rounded-[3px]"
                        style={{ backgroundColor: LEVEL_FILL[cell.level] }}
                      />
                    ) : (
                      <span key={cell.date} aria-hidden="true" className="block size-3" />
                    ),
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-3 flex items-center justify-end gap-1.5 text-[11px] text-[var(--text-muted)]" aria-hidden="true">
          <span>{t("heatmap.legend.less")}</span>
          {LEVELS.map((level) => (
            <span
              key={level}
              className="block size-3 rounded-[3px]"
              style={{ backgroundColor: LEVEL_FILL[level] }}
            />
          ))}
          <span>{t("heatmap.legend.more")}</span>
        </div>

        {grid.activeDays === 0 ? (
          <p className="mt-3 text-sm text-[var(--text-secondary)]">{t("heatmap.empty")}</p>
        ) : null}
      </div>
    </section>
  );
}
