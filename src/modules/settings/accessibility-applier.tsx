"use client";

import { useEffect } from "react";
import {
  accessibilityPrefsStore,
  applyAccessibilityToDocument,
} from "@/modules/settings/accessibility-settings";

/** Aplica as preferências de acessibilidade em <html> e reage a mudanças. */
export function AccessibilityApplier() {
  const prefs = accessibilityPrefsStore.useValue();

  useEffect(() => {
    applyAccessibilityToDocument(prefs);
  }, [prefs]);

  return null;
}
