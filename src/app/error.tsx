"use client";

import { useEffect } from "react";

import { logError } from "@/lib/logger";

/**
 * Fronteira de erro das rotas. Sem ela, qualquer exceção de renderização
 * (ex.: dentro do estúdio de projetos) derruba o app inteiro e o usuário
 * volta à tela inicial sem nenhuma explicação.
 */
export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    logError("route_render_error", {
      message: error.message,
      digest: error.digest,
    });
  }, [error]);

  return (
    <main className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-lg font-semibold text-[var(--text-primary)]">
        Algo deu errado
      </h1>
      <p className="text-sm text-[var(--text-muted)]">
        Ocorreu um erro inesperado nesta tela. Seus projetos salvos não foram
        afetados.
      </p>
      <pre className="max-w-full overflow-auto rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 text-left font-mono text-[11px] text-[var(--status-error)]">
        {error.message || "Erro desconhecido"}
        {error.digest ? `\n(${error.digest})` : ""}
      </pre>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={reset}
          className="min-h-9 rounded-md bg-[var(--accent-primary)] px-4 text-xs font-semibold text-[var(--accent-primary-fg)]"
        >
          Tentar novamente
        </button>
        {/* Navegação completa de propósito: descarta o estado de cliente quebrado. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a
          href="/"
          className="inline-flex min-h-9 items-center rounded-md border border-[var(--border-subtle)] px-4 text-xs font-medium text-[var(--text-primary)]"
        >
          Ir para o início
        </a>
      </div>
    </main>
  );
}
