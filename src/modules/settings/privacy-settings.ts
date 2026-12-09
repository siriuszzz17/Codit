// Controles de privacidade por dispositivo (não dependem de migração no banco).

import {
  createDevicePrefsStore,
  readBoolean,
} from "@/modules/settings/device-prefs-store";

export interface PrivacyControls {
  /**
   * PRIV-02: relatórios de erro só saem do aparelho com escolha explícita.
   * Padrão desligado; a decisão fica registrada com data e versão da política.
   */
  errorTelemetry: boolean;
  /** Quando a pessoa decidiu sobre os relatórios de erro (ISO 8601), ou null se nunca decidiu. */
  errorTelemetryDecidedAt: string | null;
  /** Versão da Política de Privacidade vigente na decisão. */
  errorTelemetryPolicyVersion: string | null;
  /** Oculta o texto de mensagens nos alertas do sistema exibidos pelo app aberto. */
  hideMessagePreview: boolean;
}

export const DEFAULT_PRIVACY_CONTROLS: PrivacyControls = {
  errorTelemetry: false,
  errorTelemetryDecidedAt: null,
  errorTelemetryPolicyVersion: null,
  hideMessagePreview: false,
};

function readOptionalText(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, 40) : null;
}

export function normalizePrivacyControls(raw: unknown): PrivacyControls {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_PRIVACY_CONTROLS };
  }
  const record = raw as Record<string, unknown>;
  const decidedAt = readOptionalText(record.errorTelemetryDecidedAt);
  return {
    // Sem decisão registrada, valores antigos (ligado por padrão) não contam como aceite.
    errorTelemetry: decidedAt
      ? readBoolean(record.errorTelemetry, DEFAULT_PRIVACY_CONTROLS.errorTelemetry)
      : false,
    errorTelemetryDecidedAt: decidedAt,
    errorTelemetryPolicyVersion: decidedAt
      ? readOptionalText(record.errorTelemetryPolicyVersion)
      : null,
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

/** Registra a escolha sobre relatórios de erro com data e versão da política. */
export function recordErrorTelemetryDecision(
  enabled: boolean,
  policyVersion: string,
  now: Date = new Date(),
): void {
  privacyControlsStore.update({
    errorTelemetry: enabled,
    errorTelemetryDecidedAt: now.toISOString(),
    errorTelemetryPolicyVersion: policyVersion,
  });
}

export function isErrorTelemetryAllowed(): boolean {
  const controls = privacyControlsStore.read();
  return controls.errorTelemetry && controls.errorTelemetryDecidedAt !== null;
}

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
