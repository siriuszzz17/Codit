// Preferência por dispositivo do estilo "liquid glass", aplicada como `data-glass` em <html>.

import {
  createDevicePrefsStore,
  readBoolean,
} from "@/modules/settings/device-prefs-store";
import { GLASS_STORAGE_KEY } from "@/modules/settings/glass-boot";

export interface GlassPrefs {
  enabled: boolean;
}

export const DEFAULT_GLASS_PREFS: GlassPrefs = { enabled: true };

export function normalizeGlassPrefs(raw: unknown): GlassPrefs {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_GLASS_PREFS };
  const record = raw as Record<string, unknown>;
  return { enabled: readBoolean(record.enabled, DEFAULT_GLASS_PREFS.enabled) };
}

export const glassPrefsStore = createDevicePrefsStore<GlassPrefs>({
  key: GLASS_STORAGE_KEY,
  defaults: DEFAULT_GLASS_PREFS,
  normalize: normalizeGlassPrefs,
});

export function applyGlassToDocument(
  prefs: GlassPrefs,
  root: HTMLElement = document.documentElement,
): void {
  if (prefs.enabled) root.setAttribute("data-glass", "on");
  else root.removeAttribute("data-glass");
}

