import type { YearInReviewRpcResult } from "@/lib/supabase/database.types";
import type { TranslationKey } from "@/modules/i18n/dictionaries/pt-br";

export type WrappedSlideKind =
  | "intro"
  | "lessons"
  | "language"
  | "streak"
  | "rhythm"
  | "toughest"
  | "certificates"
  | "social"
  | "outro";

export interface WrappedSlide {
  id: string;
  kind: WrappedSlideKind;
  titleKey: TranslationKey;
  /** Número grande em fonte mono (já formatado como texto). */
  value?: string;
  valueLabelKey?: TranslationKey;
  bodyKey?: TranslationKey;
  params: Record<string, string | number>;
}

/** Janela de exibição: 1/dez até 31/jan. */
export function isWrappedSeason(now: Date): boolean {
  const month = now.getMonth();
  return month === 11 || month === 0;
}

/** Em janeiro mostra o ano que acabou; em dezembro, o ano corrente. */
export function wrappedYear(now: Date): number {
  return now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
}

const LANGUAGE_NAMES: Record<string, string> = {
  python: "Python",
  javascript: "JavaScript",
  typescript: "TypeScript",
  sql: "SQL",
  html: "HTML",
  css: "CSS",
  java: "Java",
  c: "C",
  cpp: "C++",
  csharp: "C#",
  go: "Go",
  rust: "Rust",
};

export function languageDisplayName(language: string): string {
  return LANGUAGE_NAMES[language.toLowerCase()] ?? language;
}

const WEEKDAY_KEYS: TranslationKey[] = [
  "wrapped.weekday.0",
  "wrapped.weekday.1",
  "wrapped.weekday.2",
  "wrapped.weekday.3",
  "wrapped.weekday.4",
  "wrapped.weekday.5",
  "wrapped.weekday.6",
];

export function hasAnyActivity(review: YearInReviewRpcResult): boolean {
  return review.submissions > 0 || review.lessons_passed > 0 || review.xp > 0;
}

export type WrappedFormatter = (value: number) => string;

/**
 * Transforma o JSON da RPC em slides. Slides sem dado (ex.: sem certificado) somem,
 * para a retrospectiva nunca mostrar "0" como conquista.
 */
export function buildWrappedSlides(
  review: YearInReviewRpcResult,
  formatNumber: WrappedFormatter = (n) => String(n),
): WrappedSlide[] {
  const year = review.year;
  const slides: WrappedSlide[] = [
    { id: "intro", kind: "intro", titleKey: "wrapped.slide.intro.title", bodyKey: "wrapped.slide.intro.body", params: { year } },
  ];

  if (!hasAnyActivity(review)) {
    return [
      ...slides,
      { id: "empty", kind: "outro", titleKey: "wrapped.slide.empty.title", bodyKey: "wrapped.slide.empty.body", params: { year } },
    ];
  }

  slides.push({
    id: "lessons",
    kind: "lessons",
    titleKey: "wrapped.slide.lessons.title",
    value: formatNumber(review.lessons_passed),
    valueLabelKey: "wrapped.slide.lessons.label",
    bodyKey: "wrapped.slide.lessons.body",
    params: { xp: formatNumber(review.xp), days: formatNumber(review.active_days) },
  });

  if (review.top_language) {
    slides.push({
      id: "language",
      kind: "language",
      titleKey: "wrapped.slide.language.title",
      value: languageDisplayName(review.top_language.language),
      bodyKey: "wrapped.slide.language.body",
      params: { lessons: formatNumber(review.top_language.lessons) },
    });
  }

  if (review.longest_streak >= 2) {
    slides.push({
      id: "streak",
      kind: "streak",
      titleKey: "wrapped.slide.streak.title",
      value: formatNumber(review.longest_streak),
      valueLabelKey: "wrapped.slide.streak.label",
      bodyKey: "wrapped.slide.streak.body",
      params: {},
    });
  }

  if (review.busiest_hour !== null || review.busiest_weekday !== null) {
    const hour = review.busiest_hour;
    const weekdayKey =
      review.busiest_weekday !== null ? WEEKDAY_KEYS[review.busiest_weekday] : undefined;
    slides.push({
      id: "rhythm",
      kind: "rhythm",
      titleKey: "wrapped.slide.rhythm.title",
      value: hour !== null ? `${String(hour).padStart(2, "0")}h` : undefined,
      bodyKey: weekdayKey ? "wrapped.slide.rhythm.body" : undefined,
      params: { weekdayKey: weekdayKey ?? "" },
    });
  }

  if (review.toughest_case && review.toughest_case.failures > 0 && review.toughest_case.lesson_title) {
    slides.push({
      id: "toughest",
      kind: "toughest",
      titleKey: "wrapped.slide.toughest.title",
      value: review.toughest_case.lesson_title,
      bodyKey: "wrapped.slide.toughest.body",
      params: { failures: review.toughest_case.failures },
    });
  }

  const certs = review.certificates?.count ?? 0;
  if (certs > 0 || review.exams_passed > 0) {
    slides.push({
      id: "certificates",
      kind: "certificates",
      titleKey: "wrapped.slide.certificates.title",
      value: formatNumber(certs),
      valueLabelKey: "wrapped.slide.certificates.label",
      bodyKey: "wrapped.slide.certificates.body",
      params: { exams: review.exams_passed },
    });
  }

  if (review.duels_won > 0 || review.new_friends > 0) {
    slides.push({
      id: "social",
      kind: "social",
      titleKey: "wrapped.slide.social.title",
      value: formatNumber(review.new_friends),
      valueLabelKey: "wrapped.slide.social.label",
      bodyKey: "wrapped.slide.social.body",
      params: { duels: review.duels_won },
    });
  }

  slides.push({
    id: "outro",
    kind: "outro",
    titleKey: "wrapped.slide.outro.title",
    bodyKey: "wrapped.slide.outro.body",
    params: { year: year + 1 },
  });
  return slides;
}
