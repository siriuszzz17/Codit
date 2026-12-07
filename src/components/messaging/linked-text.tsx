import { splitLinks } from "@/components/messaging/workspace/links";

/** Texto de mensagem com URLs clicáveis, abertas fora do app. */
export function LinkedText({ text }: { text: string }) {
  return (
    <>
      {splitLinks(text).map((segment, index) =>
        segment.href ? (
          <a
            key={index}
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
      )}
    </>
  );
}
