"use client";

import { useEffect, useState } from "react";

export interface VisualViewportState {
  height: number | null;
  offsetTop: number;
  keyboardOpen: boolean;
  keyboardHeight: number;
}

const KEYBOARD_HEIGHT_THRESHOLD_PX = 120;

/**
 * Monitora `window.visualViewport` (resize + scroll) para adaptar layouts
 * mobile quando o teclado virtual abre em Android Chrome e iOS Safari.
 */
export function useVisualViewport(enabled: boolean): VisualViewportState {
  const [state, setState] = useState<VisualViewportState>({
    height: null,
    offsetTop: 0,
    keyboardOpen: false,
    keyboardHeight: 0,
  });

  useEffect(() => {
    if (!enabled || typeof window === "undefined") {
      return;
    }

    const vv = window.visualViewport;
    let baselineHeight = Math.max(window.innerHeight, vv?.height ?? 0);

    const update = () => {
      const currentHeight = vv ? Math.round(vv.height) : window.innerHeight;
      const offsetTop = vv ? Math.max(0, Math.round(vv.offsetTop)) : 0;

      if (currentHeight > baselineHeight) {
        baselineHeight = currentHeight;
      }

      const layoutHeight = Math.max(window.innerHeight, baselineHeight);
      const delta = Math.max(0, layoutHeight - currentHeight);
      const keyboardOpen = delta >= KEYBOARD_HEIGHT_THRESHOLD_PX;

      setState((prev) => {
        if (
          prev.height === currentHeight &&
          prev.offsetTop === offsetTop &&
          prev.keyboardOpen === keyboardOpen &&
          prev.keyboardHeight === (keyboardOpen ? delta : 0)
        ) {
          return prev;
        }
        return {
          height: currentHeight,
          offsetTop,
          keyboardOpen,
          keyboardHeight: keyboardOpen ? delta : 0,
        };
      });
    };

    const handleOrientation = () => {
      baselineHeight = window.innerHeight;
      window.setTimeout(update, 120);
    };

    update();
    vv?.addEventListener("resize", update);
    vv?.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", handleOrientation);

    return () => {
      vv?.removeEventListener("resize", update);
      vv?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", handleOrientation);
    };
  }, [enabled]);

  return state;
}
