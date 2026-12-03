"use client";

import { useEffect } from "react";
import { setProblemDetailsObserver } from "@/lib/problem-details";
import {
  installGlobalErrorHandlers,
  reportProblemDetails,
} from "@/lib/telemetry/error-reporter";

/**
 * Conecta o observador global de `ProblemDetails` e erros do navegador à
 * telemetria sanitizada (`client_error_logs`, zero-PII, throttle de 5/sessão,
 * somente usuários autenticados).
 */
export function TelemetryErrorObserver() {
  useEffect(() => {
    setProblemDetailsObserver((problem) => {
      void reportProblemDetails(problem);
    });
    const uninstall = installGlobalErrorHandlers();

    return () => {
      uninstall();
      setProblemDetailsObserver(null);
    };
  }, []);

  return null;
}
