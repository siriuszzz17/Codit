// Preferências de acessibilidade por dispositivo, aplicadas como atributos em <html>.

import {
  clampNumber,
  createDevicePrefsStore,
  readBoolean,
} from "@/modules/settings/device-prefs-store";

export const FONT_SCALE_OPTIONS = [90, 100, 112, 125, 150] as const;
export type FontScale = (typeof FONT_SCALE_OPTIONS)[number];

export interface AccessibilityPrefs {
  fontScale: FontScale;
  reduceMotion: boolean;
  highContrast: boolean;
  underlineLinks: boolean;
  strongFocusRing: boolean;
}

export const DEFAULT_ACCESSIBILITY_PREFS: AccessibilityPrefs = {
  fontScale: 100,
  reduceMotion: false,
  highContrast: false,
  underlineLinks: false,
  strongFocusRing: false,
};

export function normalizeAccessibilityPrefs(raw: unknown): AccessibilityPrefs {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_ACCESSIBILITY_PREFS };
  }
  const record = raw as Record<string, unknown>;
  const scale = clampNumber(record.fontScale, 0, 1000, 100);
  return {
    fontScale: (FONT_SCALE_OPTIONS as readonly number[]).includes(scale)
      ? (scale as FontScale)
      : DEFAULT_ACCESSIBILITY_PREFS.fontScale,
    reduceMotion: readBoolean(record.reduceMotion, false),
    highContrast: readBoolean(record.highContrast, false),
    underlineLinks: readBoolean(record.underlineLinks, false),
    strongFocusRing: readBoolean(record.strongFocusRing, false),
  };
}

export const accessibilityPrefsStore =
  createDevicePrefsStore<AccessibilityPrefs>({
    key: "codit:accessibility-prefs:v1",
    defaults: DEFAULT_ACCESSIBILITY_PREFS,
    normalize: normalizeAccessibilityPrefs,
  });

export function isDefaultAccessibilityPrefs(
  prefs: AccessibilityPrefs,
): boolean {
  return (
    Object.keys(DEFAULT_ACCESSIBILITY_PREFS) as Array<keyof AccessibilityPrefs>
  ).every((key) => prefs[key] === DEFAULT_ACCESSIBILITY_PREFS[key]);
}

export function applyAccessibilityToDocument(
  prefs: AccessibilityPrefs,
  root: HTMLElement = document.documentElement,
): void {
  root.style.fontSize = prefs.fontScale === 100 ? "" : `${prefs.fontScale}%`;
  setFlag(root, "data-reduce-motion", prefs.reduceMotion);
  setFlag(root, "data-high-contrast", prefs.highContrast);
  setFlag(root, "data-underline-links", prefs.underlineLinks);
  setFlag(root, "data-strong-focus", prefs.strongFocusRing);
}

function setFlag(root: HTMLElement, name: string, enabled: boolean): void {
  if (enabled) {
    root.setAttribute(name, "true");
  } else {
    root.removeAttribute(name);
  }
}
