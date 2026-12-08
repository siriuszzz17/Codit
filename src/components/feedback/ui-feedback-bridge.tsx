"use client";

import { useEffect } from "react";
import { uiFeedback } from "@/lib/feedback/ui-feedback";

const PRESSABLE_SELECTOR =
  'button:not(:disabled), [role="button"]:not([aria-disabled="true"]), a[href]';

/**
 * Som e vibração globais por delegação: interruptores (`role="switch"`,
 * checkbox) tocam liga/desliga; demais botões tocam o "tique" de interface
 * (desligado por padrão em Configurações > Sons e vibração).
 */
export function UiFeedbackBridge() {
  useEffect(() => {
    function handleClick(event: MouseEvent) {
      const target = event.target;
      if (!(target instanceof Element)) {
        return;
      }

      const toggle = target.closest<HTMLElement>(
        '[role="switch"], input[type="checkbox"]',
      );
      if (toggle) {
        // O clique acontece antes do React atualizar `aria-checked`:
        // o estado novo é o inverso do atual.
        const wasOn =
          toggle instanceof HTMLInputElement
            ? !toggle.checked
            : toggle.getAttribute("aria-checked") === "true";
        uiFeedback(wasOn ? "toggleOff" : "toggleOn");
        return;
      }

      const pressable = target.closest<HTMLElement>(PRESSABLE_SELECTOR);
      if (pressable && !pressable.closest("[data-no-press], .cm-editor")) {
        // Sem vibração em todo toque: só interruptores e eventos com significado vibram.
        uiFeedback("tap", { noHaptic: true });
      }
    }

    document.addEventListener("click", handleClick as EventListener, {
      capture: true,
      passive: true,
    });
    return () => {
      document.removeEventListener("click", handleClick as EventListener, {
        capture: true,
      });
    };
  }, []);

  return null;
}
