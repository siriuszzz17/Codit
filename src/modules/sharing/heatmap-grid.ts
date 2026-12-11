import type { StudyHeatmapRow } from "@/lib/supabase/database.types";

export type HeatmapLevel = 0 | 1 | 2 | 3 | 4;

export interface HeatmapCell {
  /** AAAA-MM-DD no fuso local do aparelho. */
  date: string;
  count: number;
  level: HeatmapLevel;
  /** Falso para dias antes do início da janela ou depois de hoje (células vazias da grade). */
  inRange: boolean;
}

export interface HeatmapMonthLabel {
  weekIndex: number;
  /** 0-11 */
  month: number;
}

export interface HeatmapGrid {
  /** Colunas de 7 células (domingo a sábado). */
  weeks: HeatmapCell[][];
  months: HeatmapMonthLabel[];
  totalLessons: number;
  activeDays: number;
}

export const HEATMAP_DEFAULT_WEEKS = 26;

export function heatmapLevel(count: number): HeatmapLevel {
  if (!Number.isFinite(count) || count <= 0) return 0;
  if (count === 1) return 1;
  if (count <= 3) return 2;
  if (count <= 6) return 3;
  return 4;
}

function parseDay(value: string): number {
  const [y, m, d] = value.split("-").map(Number);
  return Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

function formatDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

const DAY_MS = 86_400_000;

/** Data local (AAAA-MM-DD) de um instante, usada como "hoje" da grade. */
export function localDayKey(now: Date): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Deslocamento do fuso para a RPC (minutos a somar ao UTC para chegar na hora local). */
export function tzOffsetMinutes(now: Date): number {
  return -now.getTimezoneOffset();
}

/**
 * Monta a grade de semanas terminando em `today`. A janela cobre `weeks` colunas
 * completas (a última pode terminar antes de sábado); dias futuros ficam `inRange: false`.
 */
export function buildHeatmapGrid(
  rows: ReadonlyArray<StudyHeatmapRow>,
  today: string,
  weeks = HEATMAP_DEFAULT_WEEKS,
): HeatmapGrid {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const key = String(row.activity_date).slice(0, 10);
    const n = Number(row.lessons_count);
    if (Number.isFinite(n) && n > 0) counts.set(key, (counts.get(key) ?? 0) + n);
  }

  const todayMs = parseDay(today);
  const todayWeekday = new Date(todayMs).getUTCDay();
  const lastColumnStart = todayMs - todayWeekday * DAY_MS;
  const firstColumnStart = lastColumnStart - (weeks - 1) * 7 * DAY_MS;

  const grid: HeatmapCell[][] = [];
  const months: HeatmapMonthLabel[] = [];
  let totalLessons = 0;
  let activeDays = 0;
  let lastMonth = -1;

  for (let w = 0; w < weeks; w += 1) {
    const column: HeatmapCell[] = [];
    for (let d = 0; d < 7; d += 1) {
      const ms = firstColumnStart + (w * 7 + d) * DAY_MS;
      const date = formatDay(ms);
      const inRange = ms <= todayMs;
      const count = inRange ? (counts.get(date) ?? 0) : 0;
      if (count > 0) {
        totalLessons += count;
        activeDays += 1;
      }
      column.push({ date, count, level: heatmapLevel(count), inRange });
    }
    const firstDay = new Date(firstColumnStart + w * 7 * DAY_MS);
    const month = firstDay.getUTCMonth();
    if (month !== lastMonth) {
      // Evita rótulo colado no anterior: precisa de 2 colunas livres, exceto o primeiro.
      const previous = months[months.length - 1];
      if (!previous || w - previous.weekIndex >= 2) {
        months.push({ weekIndex: w, month });
      }
      lastMonth = month;
    }
    grid.push(column);
  }

  return { weeks: grid, months, totalLessons, activeDays };
}
