import type { ReactNode } from "react";

export function LegalSection({
  id,
  number,
  title,
  children,
}: {
  id: string;
  number: number;
  title: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="space-y-3">
      <h2 id={id} className="text-lg font-semibold text-[var(--text-primary)]">
        {number}. {title}
      </h2>
      <div className="space-y-3 text-sm leading-relaxed text-[var(--text-secondary)] [&_strong]:font-semibold [&_strong]:text-[var(--text-primary)]">
        {children}
      </div>
    </section>
  );
}

export function LegalContactLine({
  controllerName,
  contactEmail,
}: {
  controllerName: string | null;
  contactEmail: string | null;
}) {
  return (
    <ul className="list-disc space-y-1.5 pl-5">
      <li>
        <strong>Controlador:</strong> {controllerName ?? "responsável pelo projeto Codit"}.
      </li>
      <li>
        <strong>Encarregado (DPO) e canal sem login:</strong>{" "}
        {contactEmail ? (
          <a
            href={`mailto:${contactEmail}`}
            className="font-medium text-[var(--accent-primary)] underline underline-offset-4"
          >
            {contactEmail}
          </a>
        ) : (
          "o canal de contato publicado no repositório oficial do Codit"
        )}
        . Respondemos em até 15 dias.
      </li>
    </ul>
  );
}
