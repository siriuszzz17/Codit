// Barra inferior do celular: ícone + nome (padrão) ou só ícones. Preferência por dispositivo.

import { useSyncExternalStore } from "react";
import { createDevicePrefsStore } from "@/modules/settings/device-prefs-store";

export interface NavLabelPrefs {
  showTabLabels: boolean;
}

export const DEFAULT_NAV_LABEL_PREFS: NavLabelPrefs = { showTabLabels: true };

export function normalizeNavLabelPrefs(raw: unknown): NavLabelPrefs {
  const candidate =
    raw && typeof raw === "object"
      ? (raw as Record<string, unknown>).showTabLabels
      : undefined;
  return {
    showTabLabels:
      typeof candidate === "boolean" ? candidate : DEFAULT_NAV_LABEL_PREFS.showTabLabels,
  };
}

export const navLabelPrefsStore = createDevicePrefsStore<NavLabelPrefs>({
  key: "codit:nav-labels:v1",
  defaults: DEFAULT_NAV_LABEL_PREFS,
  normalize: normalizeNavLabelPrefs,
});

function readShowTabLabels(): boolean {
  return navLabelPrefsStore.read().showTabLabels;
}

/** Verdadeiro no HTML estático; o valor salvo vem no cliente. */
export function useShowTabLabels(): boolean {
  return useSyncExternalStore(
    navLabelPrefsStore.subscribe,
    readShowTabLabels,
    () => DEFAULT_NAV_LABEL_PREFS.showTabLabels,
  );
}

export function setShowTabLabels(show: boolean): void {
  navLabelPrefsStore.write({ showTabLabels: show });
}
