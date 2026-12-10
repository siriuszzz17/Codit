import type { Metadata } from "next";
import Link from "next/link";
import { OctopyBadge } from "@/components/brand/octopy-badge";

export const metadata: Metadata = {
  title: "Página não encontrada",
};

const USEFUL_DESTINATIONS: ReadonlyArray<{ href: string; label: string }> = [
  { href: "/trilhas", label: "Ver as trilhas" },
  { href: "/comunidade", label: "Ver a Comunidade" },
  { href: "/certificado", label: "Verificar um certificado" },
];

export default function NotFoundPage() {
  return (
    <main className="mx-auto flex min-h-[calc(100dvh-9rem)] w-full max-w-lg flex-col items-center justify-center px-4 py-8 text-center">
      <div className="codit-panel w-full space-y-5 p-6 shadow-xs sm:p-8">
        <div className="flex justify-center">
          <OctopyBadge size={54} />
        </div>

        <div className="space-y-2">
          <p className="codit-num text-xs font-semibold text-[var(--accent-primary-hover)]">
            404
          </p>
          <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
            Página não encontrada
          </h1>
          <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
            Este endereço não existe ou mudou de lugar. Confira o link ou siga
            por um destes caminhos.
          </p>
        </div>

        <Link
          href="/"
          className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[var(--accent-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90"
        >
          Voltar para o início
        </Link>

        <nav aria-label="Outros destinos" className="border-t border-[var(--border-subtle)] pt-4">
          <ul className="flex flex-wrap justify-center gap-x-5 gap-y-1">
            {USEFUL_DESTINATIONS.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="inline-flex min-h-11 items-center text-sm font-medium text-[var(--accent-primary)] underline-offset-4 hover:underline"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </main>
  );
}
