import type {
  AppLocale,
  AppLocalePreference,
} from "@/lib/supabase/database.types";

export type { AppLocale, AppLocalePreference };

export const APP_LOCALES = ["pt-BR", "en"] as const satisfies readonly AppLocale[];

export const APP_LOCALE_PREFERENCES = [
  "system",
  "pt-BR",
  "en",
] as const satisfies readonly AppLocalePreference[];

export const DEFAULT_LOCALE: AppLocale = "pt-BR";
export const DEFAULT_LOCALE_PREFERENCE: AppLocalePreference = "system";

export interface LocalePreferenceOption {
  id: AppLocalePreference;
  nativeLabel: string;
}

export const LOCALE_PREFERENCE_OPTIONS: readonly LocalePreferenceOption[] = [
  { id: "system", nativeLabel: "Auto" },
  { id: "pt-BR", nativeLabel: "Português" },
  // Beta: parte das telas ainda não tem tradução e aparece em português.
  { id: "en", nativeLabel: "English (beta)" },
];

/**
 * Opções de idioma visíveis. Enquanto a tradução não cobre o app inteiro, o
 * inglês fica atrás da flag "englishLocale" (I18N-01).
 */
export function visibleLocaleOptions(
  englishEnabled: boolean,
): readonly LocalePreferenceOption[] {
  return englishEnabled
    ? LOCALE_PREFERENCE_OPTIONS
    : LOCALE_PREFERENCE_OPTIONS.filter((option) => option.id !== "en");
}

export function normalizeLocaleTag(raw: string | null | undefined): AppLocale {
  if (!raw || typeof raw !== "string") {
    return DEFAULT_LOCALE;
  }

  const lower = raw.trim().toLowerCase();
  if (lower === "en" || lower.startsWith("en-") || lower.startsWith("en_")) {
    return "en";
  }

  return "pt-BR";
}

export function detectDeviceLocale(
  ...args: [nav?: Pick<Navigator, "language" | "languages"> | null]
): AppLocale {
  const nav =
    args.length > 0
      ? args[0]
      : typeof navigator !== "undefined"
        ? navigator
        : undefined;
  if (!nav) {
    return DEFAULT_LOCALE;
  }

  const candidates =
    Array.isArray(nav.languages) && nav.languages.length > 0
      ? nav.languages
      : nav.language
        ? [nav.language]
        : [];

  for (const tag of candidates) {
    if (typeof tag !== "string" || !tag.trim()) {
      continue;
    }
    const lower = tag.trim().toLowerCase();
    if (lower === "pt" || lower.startsWith("pt-") || lower.startsWith("pt_")) {
      return "pt-BR";
    }
    if (lower === "en" || lower.startsWith("en-") || lower.startsWith("en_")) {
      return "en";
    }
  }

  return DEFAULT_LOCALE;
}

export function resolveEffectiveLocale(
  preference: AppLocalePreference,
  deviceLocale: AppLocale = detectDeviceLocale(),
): AppLocale {
  if (preference === "system") {
    return deviceLocale;
  }
  return preference;
}
