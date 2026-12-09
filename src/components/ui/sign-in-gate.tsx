import Link from "next/link";
import type { ReactNode } from "react";

export interface SignInGateProps {
  /** Título curto que nomeia o que a pessoa ganha ao entrar. */
  title: string;
  description: string;
  /** Prévia ilustrativa (desabilitada) do que existe atrás do login. */
  preview?: ReactNode;
  /** Ação secundária opcional, por exemplo voltar para as trilhas. */
  secondary?: { label: string; href: string };
  headingLevel?: "h1" | "h2";
  className?: string;
}

/**
 * Estado de visitante para telas que exigem conta: explica o motivo, oferece
 * entrar ou criar conta e mostra uma prévia, sem consultar o banco nem
 * terminar em erro.
 */
export function SignInGate({
  title,
  description,
  preview,
  secondary = { label: "Criar conta grátis", href: "/auth?mode=signup" },
  headingLevel = "h2",
  className = "",
}: SignInGateProps) {
  const Heading = headingLevel;
  return (
    <section
      aria-labelledby="codit-sign-in-gate-title"
      className={`relative overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] ${className}`.trim()}
    >
      {preview ? (
        <div
          aria-hidden="true"
          inert
          className="pointer-events-none max-h-72 select-none overflow-hidden p-4 opacity-60 [mask-image:linear-gradient(to_bottom,black_30%,transparent)]"
        >
          {preview}
        </div>
      ) : null}
      <div
        className={`flex flex-col items-center gap-2 px-6 pb-8 text-center ${preview ? "-mt-16 pt-0" : "pt-8"}`}
      >
        <span
          aria-hidden="true"
          className="flex h-10 w-10 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="5" y="11" width="14" height="9" rx="2" />
            <path d="M8 11V8a4 4 0 0 1 8 0v3" />
          </svg>
        </span>
        <Heading
          id="codit-sign-in-gate-title"
          className="font-display text-base font-semibold tracking-[-0.02em] text-[var(--text-primary)]"
        >
          {title}
        </Heading>
        <p className="max-w-md text-sm leading-relaxed text-[var(--text-secondary)]">
          {description}
        </p>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          <Link
            href="/auth"
            className="inline-flex min-h-10 items-center justify-center rounded-md bg-[var(--accent-primary)] px-4 py-2 text-sm font-semibold text-[var(--accent-primary-fg)] transition-colors hover:bg-[var(--accent-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-surface)]"
          >
            Entrar
          </Link>
          <Link
            href={secondary.href}
            className="inline-flex min-h-10 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-surface)]"
          >
            {secondary.label}
          </Link>
        </div>
      </div>
    </section>
  );
}

/** Linhas neutras que sugerem um feed/lista sem inventar conteúdo. */
export function SignInGateListPreview({ rows = 3 }: { rows?: number }) {
  return (
    <ul className="divide-y divide-[var(--border-subtle)]">
      {Array.from({ length: rows }).map((_, index) => (
        <li key={index} className="flex items-center gap-3 py-3">
          <span className="h-8 w-8 shrink-0 rounded-full bg-[var(--bg-elevated)]" />
          <span className="flex min-w-0 flex-1 flex-col gap-1.5">
            <span className="h-3 w-2/5 rounded bg-[var(--bg-elevated)]" />
            <span className="h-3 w-4/5 rounded bg-[var(--bg-elevated)]" />
          </span>
        </li>
      ))}
    </ul>
  );
}
