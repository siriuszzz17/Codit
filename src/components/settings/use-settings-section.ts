"use client";

import { useCallback, useSyncExternalStore } from "react";
import {
  DEFAULT_SETTINGS_SECTION,
  parseSettingsHash,
  type SettingsSectionId,
} from "@/modules/settings/settings-catalog";

function subscribe(listener: () => void): () => void {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
}

/** Seção ativa de /conta sincronizada com o hash da URL (`/conta#voice`). */
export function useSettingsSection(): [
  SettingsSectionId,
  (next: SettingsSectionId) => void,
] {
  const section = useSyncExternalStore(
    subscribe,
    () => parseSettingsHash(window.location.hash),
    () => DEFAULT_SETTINGS_SECTION,
  );

  const select = useCallback((next: SettingsSectionId) => {
    const url = `${window.location.pathname}${window.location.search}#${next}`;
    window.history.replaceState(window.history.state, "", url);
    window.dispatchEvent(new Event("hashchange"));
    window.scrollTo({ top: 0 });
  }, []);

  return [section, select];
}
