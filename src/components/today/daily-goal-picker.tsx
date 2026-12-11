"use client";

import { useId } from "react";
import { useAuth } from "@/modules/auth/auth-provider";
import { useI18n } from "@/modules/i18n/i18n-provider";
import {
  DAILY_GOAL_OPTIONS,
  setDailyGoal,
  useDailyGoalTarget,
} from "@/modules/learning/daily-goal";

/** Escolha da meta diária (1, 3 ou 5 lições). Some para visitantes. */
export function DailyGoalPicker() {
  const { user } = useAuth();
  const { t } = useI18n();
  const userId = user?.id ?? null;
  const goal = useDailyGoalTarget(userId);
  const titleId = useId();
  const hintId = useId();

  if (!userId) {
    return null;
  }

  return (
    <div
      role="radiogroup"
      aria-labelledby={titleId}
      aria-describedby={hintId}
      className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5"
    >
      <div className="min-w-0">
        <p id={titleId} className="text-xs font-semibold text-[var(--text-primary)]">
          {t("today.goal.settingTitle")}
        </p>
        <p id={hintId} className="text-[11px] text-[var(--text-secondary)]">
          {t("today.goal.settingHint")}
        </p>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {DAILY_GOAL_OPTIONS.map((option) => {
          const checked = option === goal;
          return (
            <label
              key={option}
              className={`relative flex min-h-11 cursor-pointer items-center justify-center rounded-md border px-2 text-xs font-medium transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--accent-primary)] ${
                checked
                  ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--text-primary)]"
                  : "border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
              }`}
            >
              <input
                type="radio"
                name={`daily-goal-${titleId}`}
                value={option}
                checked={checked}
                onChange={() => setDailyGoal(userId, option)}
                className="sr-only"
              />
              <span className="font-mono">
                {option === 1
                  ? t("today.goal.optionOne")
                  : t("today.goal.optionMany", { count: option })}
              </span>
            </label>
          );
        })}
      </div>
    </div>
  );
}
