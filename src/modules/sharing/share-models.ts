import type { ShareCardModel } from "@/lib/share/share-card-layout";
import type { TranslationKey } from "@/modules/i18n/dictionaries/pt-br";
import { languageDisplayName, type WrappedSlide } from "@/modules/sharing/year-slides";
import type { YearInReviewRpcResult } from "@/lib/supabase/database.types";

type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string;

export const STREAK_MILESTONES = [100, 30, 7] as const;

/** Maior marco (7/30/100) já alcançado, ou null. */
export function streakMilestone(streak: number): number | null {
  if (!Number.isFinite(streak)) return null;
  return STREAK_MILESTONES.find((mark) => streak >= mark) ?? null;
}

export interface DevCardInput {
  username: string;
  fullName?: string | null;
  xp: number;
  streak: number;
  skills?: ReadonlyArray<string>;
  formatNumber?: (value: number) => string;
}

export function buildDevCardModel(input: DevCardInput, t: Translate): ShareCardModel {
  const fmt = input.formatNumber ?? ((n: number) => String(n));
  const name = input.fullName?.trim() || `@${input.username}`;
  return {
    context: t("share.devCard.context"),
    title: name,
    subtitle: input.fullName?.trim() ? `@${input.username}` : undefined,
    stats: [
      { value: fmt(Math.max(0, input.xp)), label: t("share.devCard.xp") },
      { value: `${Math.max(0, input.streak)}d`, label: t("share.devCard.streak") },
    ],
    chips: (input.skills ?? []).map((skill) => skill.trim()).filter(Boolean).slice(0, 8),
    octopy: "coding",
    footer: `@${input.username} · codit`,
  };
}

export function buildStreakModel(
  input: { username: string; streak: number; milestone: number },
  t: Translate,
): ShareCardModel {
  return {
    context: t("share.streak.context"),
    title: t("share.streak.title", { days: input.milestone }),
    subtitle: t("share.streak.subtitle", { days: input.streak }),
    stats: [{ value: `${input.streak}d`, label: t("share.streak.stat") }],
    octopy: "happy",
    footer: `@${input.username} · codit`,
  };
}

export function buildWrappedShareModel(
  review: YearInReviewRpcResult,
  username: string,
  t: Translate,
  formatNumber: (value: number) => string = (n) => String(n),
): ShareCardModel {
  const chips: string[] = [];
  if (review.top_language) chips.push(languageDisplayName(review.top_language.language));
  if ((review.certificates?.count ?? 0) > 0) {
    chips.push(...(review.certificates?.titles ?? []).slice(0, 3));
  }
  return {
    context: t("wrapped.share.context", { year: review.year }),
    title: t("wrapped.share.title", { year: review.year }),
    subtitle: t("wrapped.share.subtitle", { lessons: review.lessons_passed, days: review.active_days }),
    stats: [
      { value: formatNumber(review.lessons_passed), label: t("wrapped.share.lessons") },
      { value: formatNumber(review.xp), label: t("wrapped.share.xp") },
      { value: `${review.longest_streak}d`, label: t("wrapped.share.streak") },
    ],
    chips,
    octopy: "happy",
    footer: `@${username} · codit`,
  };
}

export type { WrappedSlide };
