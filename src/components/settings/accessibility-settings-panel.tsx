"use client";

import {
  SecondaryButton,
  SelectRow,
  SettingsPanel,
  ToggleRow,
} from "@/components/settings/settings-controls";
import {
  accessibilityPrefsStore,
  FONT_SCALE_OPTIONS,
  type FontScale,
  isDefaultAccessibilityPrefs,
  normalizeAccessibilityPrefs,
} from "@/modules/settings/accessibility-settings";

const FONT_SCALE_LABELS: Record<FontScale, string> = {
  90: "Compacto (90%)",
  100: "Padrão (100%)",
  112: "Grande (112%)",
  125: "Maior (125%)",
  150: "Máximo (150%)",
};

export function AccessibilitySettingsPanel() {
  const prefs = accessibilityPrefsStore.useValue();

  return (
    <SettingsPanel
      title="Acessibilidade"
      description="Ajustes aplicados a todo o aplicativo neste aparelho."
      actions={
        <SecondaryButton
          onClick={() => accessibilityPrefsStore.reset()}
          disabled={isDefaultAccessibilityPrefs(prefs)}
        >
          Restaurar padrões
        </SecondaryButton>
      }
    >
      <div className="grid gap-3 lg:grid-cols-2">
        <SelectRow
          label="Tamanho do texto"
          description="Amplia ou reduz todo o texto e os espaçamentos."
          value={String(prefs.fontScale)}
          options={FONT_SCALE_OPTIONS.map((size) => ({
            value: String(size),
            label: FONT_SCALE_LABELS[size],
          }))}
          onChange={(value) =>
            accessibilityPrefsStore.write(
              normalizeAccessibilityPrefs({
                ...prefs,
                fontScale: Number(value),
              }),
            )
          }
        />
        <ToggleRow
          label="Reduzir animações"
          description="Remove transições e movimentos. Já é automático se o sistema pedir menos movimento."
          checked={prefs.reduceMotion}
          onChange={(reduceMotion) =>
            accessibilityPrefsStore.update({ reduceMotion })
          }
        />
        <ToggleRow
          label="Alto contraste"
          description="Reforça bordas e escurece textos secundários."
          checked={prefs.highContrast}
          onChange={(highContrast) =>
            accessibilityPrefsStore.update({ highContrast })
          }
        />
        <ToggleRow
          label="Sublinhar links"
          description="Links ficam sempre sublinhados no texto."
          checked={prefs.underlineLinks}
          onChange={(underlineLinks) =>
            accessibilityPrefsStore.update({ underlineLinks })
          }
        />
        <ToggleRow
          label="Destaque de foco reforçado"
          description="Contorno mais grosso ao navegar pelo teclado."
          checked={prefs.strongFocusRing}
          onChange={(strongFocusRing) =>
            accessibilityPrefsStore.update({ strongFocusRing })
          }
        />
      </div>
    </SettingsPanel>
  );
}
