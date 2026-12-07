// Transforma URLs digitadas em links clicáveis. Só http(s): nada de
// `javascript:`, `data:` ou esquemas que abririam outro app.

export interface LinkSegment {
  text: string;
  href?: string;
}

const URL_PATTERN = /\b(?:https?:\/\/|www\.)[^\s<>"'`]+/gi;
const TRAILING_PUNCTUATION = /[.,;:!?'"]+$/;

function trimUrl(raw: string): string {
  let url = raw.replace(TRAILING_PUNCTUATION, "");
  // Parêntese final só pertence ao link quando abre outro dentro dele.
  while (
    url.endsWith(")") &&
    (url.match(/\)/g)?.length ?? 0) > (url.match(/\(/g)?.length ?? 0)
  ) {
    url = url.slice(0, -1).replace(TRAILING_PUNCTUATION, "");
  }
  return url;
}

function toHref(text: string): string | null {
  try {
    const url = new URL(/^www\./i.test(text) ? `https://${text}` : text);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

export function splitLinks(content: string): LinkSegment[] {
  const segments: LinkSegment[] = [];
  let cursor = 0;
  for (const match of content.matchAll(URL_PATTERN)) {
    const start = match.index ?? 0;
    const text = trimUrl(match[0]);
    const href = toHref(text);
    if (!href) continue;
    if (start > cursor) {
      segments.push({ text: content.slice(cursor, start) });
    }
    segments.push({ text, href });
    cursor = start + text.length;
  }
  if (cursor < content.length) {
    segments.push({ text: content.slice(cursor) });
  }
  return segments.length > 0 ? segments : [{ text: content }];
}
