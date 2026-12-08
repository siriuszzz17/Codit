// Preferências de sons da interface e vibração, por dispositivo.

import {
  clampNumber,
  createDevicePrefsStore,
  readBoolean,
} from "@/modules/settings/device-prefs-store";

export type FeedbackSoundCategory =
  | "messages"
  | "calls"
  | "learning"
  | "interface";

export interface FeedbackPrefs {
  soundsEnabled: boolean;
  /** Volume dos sons da interface, 0-100. */
  volume: number;
  messages: boolean;
  calls: boolean;
  learning: boolean;
  /** Toques leves em botões e interruptores. Desligado por padrão. */
  interface: boolean;
  haptics: boolean;
}

export const DEFAULT_FEEDBACK_PREFS: FeedbackPrefs = {
  soundsEnabled: true,
  volume: 40,
  messages: true,
  calls: true,
  learning: true,
  interface: false,
  haptics: true,
};

export function normalizeFeedbackPrefs(raw: unknown): FeedbackPrefs {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_FEEDBACK_PREFS };
  }
  const record = raw as Record<string, unknown>;
  return {
    soundsEnabled: readBoolean(record.soundsEnabled, true),
    volume: Math.round(clampNumber(record.volume, 0, 100, 40)),
    messages: readBoolean(record.messages, true),
    calls: readBoolean(record.calls, true),
    learning: readBoolean(record.learning, true),
    interface: readBoolean(record.interface, false),
    haptics: readBoolean(record.haptics, true),
  };
}

export const feedbackPrefsStore = createDevicePrefsStore<FeedbackPrefs>({
  key: "codit:feedback-prefs:v1",
  defaults: DEFAULT_FEEDBACK_PREFS,
  normalize: normalizeFeedbackPrefs,
});

export function isDefaultFeedbackPrefs(prefs: FeedbackPrefs): boolean {
  return (
    Object.keys(DEFAULT_FEEDBACK_PREFS) as Array<keyof FeedbackPrefs>
  ).every((key) => prefs[key] === DEFAULT_FEEDBACK_PREFS[key]);
}

export function isSoundCategoryEnabled(
  prefs: FeedbackPrefs,
  category: FeedbackSoundCategory,
): boolean {
  return prefs.soundsEnabled && prefs.volume > 0 && prefs[category];
}
