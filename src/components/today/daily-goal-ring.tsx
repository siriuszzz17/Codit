"use client";

import { useI18n } from "@/modules/i18n/i18n-provider";
import type { DailyGoalSnapshot } from "@/modules/learning/daily-goal";

/** Anel de progresso da meta de hoje; `aria-label` descreve X de Y lições. */
export function DailyGoalRing({
  snapshot,
  size = 96,
  stroke = 8,
  showCount = true,
}: {
  snapshot: Pick<DailyGoalSnapshot, "done" | "goal" | "reached">;
  size?: number;
  stroke?: number;
  showCount?: boolean;
}) {
  const { t } = useI18n();
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const ratio = Math.min(1, snapshot.done / snapshot.goal);
  return (
    <span
      role="img"
      aria-label={t("today.goal.ringAria", { done: snapshot.done, goal: snapshot.goal })}
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--bg-elevated)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={snapshot.reached ? "var(--status-success)" : "var(--accent-primary)"}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - ratio)}
          className="transition-[stroke-dashoffset] duration-500 motion-reduce:transition-none"
        />
      </svg>
      {showCount ? (
        <span className="absolute font-mono text-lg font-semibold tabular-nums text-[var(--text-primary)]">
          {snapshot.done}/{snapshot.goal}
        </span>
      ) : null}
    </span>
  );
}

/** Mini anel do painel lateral; some para visitantes e antes de carregar. */
export function DailyGoalMiniRing({ snapshot }: { snapshot: DailyGoalSnapshot | null }) {
  if (!snapshot) {
    return null;
  }
  return (
    <span className="relative mr-1 inline-flex">
      <DailyGoalRing snapshot={snapshot} size={22} stroke={3} showCount={false} />
    </span>
  );
}
