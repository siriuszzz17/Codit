"use client";

import { useState } from "react";
import {
  SecondaryButton,
  SettingsPanel,
  ToggleRow,
} from "@/components/settings/settings-controls";
import { LEGAL_DOCS_VERSION } from "@/lib/legal";
import { useAuth } from "@/modules/auth/auth-provider";
import { useI18n } from "@/modules/i18n/i18n-provider";
import {
  setStudyPresenceEnabled,
  useStudyPresenceEnabled,
} from "@/modules/profiles/study-presence";
import {
  clearLocalDeviceData,
  privacyControlsStore,
  recordErrorTelemetryDecision,
} from "@/modules/settings/privacy-settings";

export function PrivacyControlsPanel({
  onOpenProfile,
}: {
  onOpenProfile: () => void;
}) {
  const controls = privacyControlsStore.useValue();
  const { user } = useAuth();
  const { t } = useI18n();
  const studyPresence = useStudyPresenceEnabled(user?.id);
  const [confirmingClear, setConfirmingClear] = useState(false);

  function handleClear() {
    clearLocalDeviceData();
    window.location.reload();
  }

  return (
    <SettingsPanel
      title="Controles de privacidade"
      description="Decida o que sai deste aparelho. Os ajustes valem só para este dispositivo."
    >
      <div className="grid gap-3 lg:grid-cols-2">
        <ToggleRow
          label="Enviar relatórios de erro"
          description="Desligado até você escolher. Ajudam a corrigir falhas e não incluem mensagens, e-mail nem código."
          checked={controls.errorTelemetry}
          onChange={(errorTelemetry) =>
            recordErrorTelemetryDecision(errorTelemetry, LEGAL_DOCS_VERSION)
          }
        />
        <ToggleRow
          label="Ocultar texto de mensagens nos alertas"
          description="Alertas do sistema mostram só quem escreveu. Vale para avisos exibidos com o app aberto."
          checked={controls.hideMessagePreview}
          onChange={(hideMessagePreview) =>
            privacyControlsStore.update({ hideMessagePreview })
          }
        />
        {user ? (
          <ToggleRow
            label={t("today.presence.settingLabel")}
            description={t("today.presence.settingHint")}
            checked={studyPresence}
            onChange={(enabled) => setStudyPresenceEnabled(user.id, enabled)}
          />
        ) : null}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 px-3.5 py-3">
        <div className="min-w-0 space-y-0.5">
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            E-mail no perfil público
          </p>
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            Escolha se seu e-mail aparece para outras pessoas. A opção fica na
            aba Identidade do seu perfil.
          </p>
        </div>
        <SecondaryButton onClick={onOpenProfile}>
          Abrir meu perfil
        </SecondaryButton>
      </div>

      <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 px-3.5 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              Limpar preferências salvas neste aparelho
            </p>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              Apaga tema, voz, acessibilidade, layout do editor e caches locais.
              Sua conta, seus projetos e tentativas offline pendentes não são
              afetados.
            </p>
          </div>
          {confirmingClear ? null : (
            <SecondaryButton onClick={() => setConfirmingClear(true)}>
              Limpar dados locais
            </SecondaryButton>
          )}
        </div>
        {confirmingClear ? (
          <div
            role="group"
            aria-label="Confirmar limpeza de dados locais"
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--status-error)]/35 bg-[var(--status-error)]/5 px-3 py-2.5"
          >
            <p className="text-xs font-medium text-[var(--text-primary)]">
              Apagar as preferências locais agora? A página será recarregada.
            </p>
            <div className="flex gap-2">
              <SecondaryButton onClick={() => setConfirmingClear(false)}>
                Cancelar
              </SecondaryButton>
              <button
                type="button"
                onClick={handleClear}
                className="inline-flex min-h-9 items-center justify-center rounded-xl bg-[var(--status-error)] px-3.5 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90"
              >
                Confirmar limpeza
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </SettingsPanel>
  );
}
