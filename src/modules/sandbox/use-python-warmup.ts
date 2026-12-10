"use client";

import { useEffect } from "react";
import { retainPythonRuntime } from "@/modules/sandbox/pyodide-runner";

/**
 * Prepara o interpretador Python em segundo plano enquanto a tela estiver
 * aberta, para o primeiro "Executar" não esperar download nem boot.
 */
export function usePythonWarmup(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    return retainPythonRuntime();
  }, [enabled]);
}
