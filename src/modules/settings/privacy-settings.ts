// Controles de privacidade por dispositivo (não dependem de migração no banco).

import {
  createDevicePrefsStore,
  readBoolean,
} from "@/modules/settings/device-prefs-store";

export interface PrivacyControls {
  /** Quando false, relatórios anônimos de erro deixam de ser enviados deste aparelho. */
  errorTelemetry: boolean;
  /** Oculta o texto de mensagens nos alertas do sistema exibidos pelo app aberto. */
  hideMessagePreview: boolean;
}

export const DEFAULT_PRIVACY_CONTROLS: PrivacyControls = {
  errorTelemetry: true,
  hideMessagePreview: false,
};

export function normalizePrivacyControls(raw: unknown): PrivacyControls {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_PRIVACY_CONTROLS };
  }
  const record = raw as Record<string, unknown>;
  return {
    errorTelemetry: readBoolean(
      record.errorTelemetry,
      DEFAULT_PRIVACY_CONTROLS.errorTelemetry,
    ),
    hideMessagePreview: readBoolean(
      record.hideMessagePreview,
      DEFAULT_PRIVACY_CONTROLS.hideMessagePreview,
    ),
  };
}

export const privacyControlsStore = createDevicePrefsStore<PrivacyControls>({
  key: "codit:privacy-controls:v1",
  defaults: DEFAULT_PRIVACY_CONTROLS,
  normalize: normalizePrivacyControls,
});

/**
 * Chaves locais que nunca são apagadas: tentativas offline ainda não sincronizadas e
 * registros de push, para não perder progresso nem quebrar notificações.
 */
const PRESERVED_LOCAL_KEYS = new Set([
  "codit:offline-lesson-attempts:v1",
  "codit:android-push-token",
  "codit:web-push-endpoint",
  "codit:native-oauth-pending-ts",
]);

export function clearLocalDeviceData(): number {
  if (typeof window === "undefined" || !window.localStorage) {
    return 0;
  }
  const keys: string[] = [];
  for (let index = 0; index < window.localStorage.length; index += 1) {
    const key = window.localStorage.key(index);
    if (key && key.startsWith("codit:") && !PRESERVED_LOCAL_KEYS.has(key)) {
      keys.push(key);
    }
  }
  for (const key of keys) {
    window.localStorage.removeItem(key);
  }
  return keys.length;
}
