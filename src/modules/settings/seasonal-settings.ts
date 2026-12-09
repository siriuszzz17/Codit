// Tema sazonal (natal) por dispositivo: neve discreta + gorro no Octopy.
// "auto" liga sozinho de 1º de dezembro a 6 de janeiro; "on"/"off" fixam a escolha.

import { useSyncExternalStore } from "react";
import { createDevicePrefsStore } from "@/modules/settings/device-prefs-store";

export const SEASONAL_MODES = ["auto", "on", "off"] as const;
export type SeasonalMode = (typeof SEASONAL_MODES)[number];

export interface SeasonalPrefs {
  christmas: SeasonalMode;
}

export const DEFAULT_SEASONAL_PREFS: SeasonalPrefs = { christmas: "auto" };

export function normalizeSeasonalPrefs(raw: unknown): SeasonalPrefs {
  const candidate =
    raw && typeof raw === "object"
      ? (raw as Record<string, unknown>).christmas
      : undefined;
  return {
    christmas: (SEASONAL_MODES as readonly unknown[]).includes(candidate)
      ? (candidate as SeasonalMode)
      : DEFAULT_SEASONAL_PREFS.christmas,
  };
}

export const seasonalPrefsStore = createDevicePrefsStore<SeasonalPrefs>({
  key: "codit:seasonal-prefs:v1",
  defaults: DEFAULT_SEASONAL_PREFS,
  normalize: normalizeSeasonalPrefs,
});

/** Temporada natalina: 1º de dezembro a 6 de janeiro (Dia de Reis), horário local. */
export function isChristmasSeason(date: Date = new Date()): boolean {
  const month = date.getMonth();
  return month === 11 || (month === 0 && date.getDate() <= 6);
}

export function isChristmasThemeActive(
  prefs: SeasonalPrefs,
  date: Date = new Date(),
): boolean {
  if (prefs.christmas === "on") return true;
  if (prefs.christmas === "off") return false;
  return isChristmasSeason(date);
}

export function readChristmasThemeActive(): boolean {
  return isChristmasThemeActive(seasonalPrefsStore.read());
}

/** Falso no HTML estático (export) e na hidratação; o valor real vem no cliente. */
export function useChristmasThemeActive(): boolean {
  return useSyncExternalStore(
    seasonalPrefsStore.subscribe,
    readChristmasThemeActive,
    () => false,
  );
}

export function setChristmasThemeEnabled(enabled: boolean): void {
  seasonalPrefsStore.write({ christmas: enabled ? "on" : "off" });
}
