"use client";

import { useSyncExternalStore } from "react";
import {
  DEFAULT_ENABLED_FLAGS,
  isFeatureEnabled,
  parseFeatureList,
  type FeatureFlag,
} from "@/lib/feature-flags";

function subscribe(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

/**
 * Lê a flag sem quebrar a hidratação do export estático: no HTML pré-gerado
 * vale só o valor do build; no navegador soma o override local.
 */
export function useFeatureFlag(flag: FeatureFlag): boolean {
  return useSyncExternalStore(
    subscribe,
    () => isFeatureEnabled(flag),
    () =>
      DEFAULT_ENABLED_FLAGS.includes(flag) ||
      parseFeatureList(process.env.NEXT_PUBLIC_CODIT_FEATURES).has(flag),
  );
}
