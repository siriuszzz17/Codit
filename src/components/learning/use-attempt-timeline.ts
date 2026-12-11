"use client";

import { useCallback, useEffect, useRef } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";
import { AttemptRecorder } from "@/modules/learning/attempt-recorder";
import { saveAttemptTimeline } from "@/modules/learning/attempt-timeline-service";

interface RunResult {
  passed: boolean;
  passedCount: number;
  totalCount: number;
}

/**
 * Grava a tentativa da lição aberta. Salva ao aprovar (e recomeça a gravação) ou ao
 * sair da lição, desde que tenha havido ao menos uma execução desde o último envio.
 */
export function useAttemptTimeline(lessonId: string | null, userId: string | null) {
  const recorderRef = useRef<AttemptRecorder | null>(null);
  const lastRunRef = useRef<RunResult | null>(null);
  const runsSinceSaveRef = useRef(0);
  const savingRef = useRef(false);

  const persist = useCallback(
    async (restartWith: string | null) => {
      const recorder = recorderRef.current;
      const lastRun = lastRunRef.current;
      if (!recorder || !lessonId || !userId || !lastRun || runsSinceSaveRef.current === 0) {
        return;
      }
      if (savingRef.current) return;
      const client = getSupabaseClient();
      if (!client || (typeof navigator !== "undefined" && !navigator.onLine)) return;
      savingRef.current = true;
      const payload = recorder.toPayload();
      runsSinceSaveRef.current = 0;
      if (restartWith !== null) {
        recorderRef.current = new AttemptRecorder(restartWith);
        lastRunRef.current = null;
      }
      try {
        await saveAttemptTimeline(
          {
            lessonId,
            payload,
            passed: lastRun.passed,
            passedCases: lastRun.passedCount,
            totalCases: lastRun.totalCount,
          },
          client,
        );
      } catch {
        // A linha do tempo é complementar: falha ao salvar não interrompe a lição.
      } finally {
        savingRef.current = false;
      }
    },
    [lessonId, userId],
  );

  // Ref para `start` continuar estável: o efeito de carga da lição depende dele.
  const persistRef = useRef(persist);
  useEffect(() => {
    persistRef.current = persist;
  }, [persist]);

  // Início da tentativa atual (tela de vitória: tempo desta tentativa).
  const startedAtRef = useRef<number | null>(null);

  const start = useCallback((initialCode: string) => {
    // Salva a tentativa em andamento (da lição anterior) antes de recomeçar.
    void persistRef.current(null);
    startedAtRef.current = Date.now();
    recorderRef.current = new AttemptRecorder(initialCode);
    lastRunRef.current = null;
    runsSinceSaveRef.current = 0;
  }, []);

  const recordChange = useCallback((code: string) => {
    recorderRef.current?.recordChange(code);
  }, []);

  const recordPaste = useCallback((chars: number) => {
    recorderRef.current?.recordPaste(chars);
  }, []);

  const recordRun = useCallback(
    (result: RunResult, currentCode: string) => {
      recorderRef.current?.recordRun(result.passedCount, result.totalCount);
      lastRunRef.current = result;
      runsSinceSaveRef.current += 1;
      if (result.passed) {
        void persist(currentCode);
        // A gravação recomeça ao aprovar; o relógio da tentativa também.
        startedAtRef.current = Date.now();
      }
    },
    [persist],
  );

  /** Milissegundos desde o início da tentativa atual (null antes de abrir a lição). */
  const elapsedMs = useCallback(
    () => (startedAtRef.current === null ? null : Date.now() - startedAtRef.current),
    [],
  );

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") void persist(null);
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      void persist(null);
    };
  }, [persist]);

  return { start, recordChange, recordPaste, recordRun, elapsedMs };
}
