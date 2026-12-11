"use client";

import { useMemo, useSyncExternalStore } from "react";

const TICK_MS = 30_000;

function readMinute(): number {
  return Math.floor(Date.now() / 60_000) * 60_000;
}

function subscribe(listener: () => void): () => void {
  const timer = setInterval(listener, TICK_MS);
  return () => clearInterval(timer);
}

/**
 * Horário local arredondado ao minuto; `null` no HTML estático (build), para a
 * data do build nunca aparecer nem causar diferença de hidratação.
 */
export function useMinuteClock(): Date | null {
  const minute = useSyncExternalStore(subscribe, readMinute, () => 0);
  return useMemo(() => (minute === 0 ? null : new Date(minute)), [minute]);
}
