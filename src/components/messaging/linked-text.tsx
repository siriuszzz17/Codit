import type { ReactNode } from "react";
import { splitInlineFormat } from "@/components/messaging/workspace/inline-format";
import { splitLinks } from "@/components/messaging/workspace/links";

function renderLinks(text: string, keyPrefix: string): ReactNode[] {
  return splitLinks(text).map((segment, index) =>
    segment.href ? (
      <a
        key={`${keyPrefix}-${index}`}
        href={segment.href}
        target="_blank"
        rel="noopener noreferrer nofollow"
        className="break-all font-medium underline decoration-current/50 underline-offset-2 hover:decoration-current"
      >
        {segment.text}
      </a>
    ) : (
      segment.text
    ),
  );
}

/**
 * Texto de mensagem com URLs clicáveis (abertas fora do app) e formatação leve:
 * `código`, negrito, itálico e riscado (ver inline-format.ts).
 */
export function LinkedText({ text }: { text: string }) {
  return (
    <>
      {splitInlineFormat(text).map((segment, index) => {
        const key = `s${index}`;
        switch (segment.format) {
          case "code":
            return (
              <code
                key={key}
                className="rounded-[5px] border border-current/15 bg-[var(--bg-code,var(--bg-elevated))] px-1 py-px font-mono text-[0.92em]"
              >
                {segment.text}
              </code>
            );
          case "bold":
            return (
              <strong key={key} className="font-semibold">
                {renderLinks(segment.text, key)}
              </strong>
            );
          case "italic":
            return <em key={key}>{renderLinks(segment.text, key)}</em>;
          case "strike":
            return (
              <s key={key} className="opacity-80">
                {renderLinks(segment.text, key)}
              </s>
            );
          default:
            return <span key={key}>{renderLinks(segment.text, key)}</span>;
        }
      })}
    </>
  );
}
