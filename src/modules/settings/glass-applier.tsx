"use client";

import { useEffect } from "react";
import {
  applyGlassToDocument,
  glassPrefsStore,
} from "@/modules/settings/glass-settings";

/** Aplica o estilo liquid glass em <html> e reage a mudanças. */
export function GlassApplier() {
  const prefs = glassPrefsStore.useValue();

  useEffect(() => {
    applyGlassToDocument(prefs);
  }, [prefs]);

  return null;
}
