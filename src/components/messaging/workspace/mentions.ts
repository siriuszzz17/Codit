export interface MentionQuery {
  /** Índice do `@` no texto. */
  start: number;
  /** Texto digitado depois do `@` (sem o `@`). */
  query: string;
}

const MENTION_CHAR = /[A-Za-z0-9_.]/;

/** Detecta se o cursor está dentro de um `@usuario` em digitação. */
export function findMentionQuery(
  text: string,
  caret: number,
): MentionQuery | null {
  let index = caret - 1;
  while (index >= 0 && MENTION_CHAR.test(text[index] ?? "")) {
    index -= 1;
  }
  if (index < 0 || text[index] !== "@") {
    return null;
  }
  const before = index === 0 ? "" : (text[index - 1] ?? "");
  if (before && !/\s/.test(before)) {
    return null;
  }
  return { start: index, query: text.slice(index + 1, caret) };
}

/** Substitui `@consulta` por `@username ` e devolve o novo texto e cursor. */
export function applyMention(
  text: string,
  mention: MentionQuery,
  caret: number,
  username: string,
): { text: string; caret: number } {
  const inserted = `@${username} `;
  const next = text.slice(0, mention.start) + inserted + text.slice(caret);
  return { text: next, caret: mention.start + inserted.length };
}

export interface MentionSegment {
  text: string;
  isMention: boolean;
}

/** Divide o conteúdo destacando apenas `@usuario` de participantes conhecidos. */
export function splitMentions(
  content: string,
  usernames: ReadonlySet<string>,
): MentionSegment[] {
  if (usernames.size === 0 || !content.includes("@")) {
    return [{ text: content, isMention: false }];
  }
  const segments: MentionSegment[] = [];
  const pattern = /(^|\s)@([A-Za-z0-9_.]+)/g;
  let cursor = 0;
  for (const match of content.matchAll(pattern)) {
    const username = (match[2] ?? "").replace(/\.+$/, "");
    if (!usernames.has(username.toLowerCase())) continue;
    const leading = match[1] ?? "";
    const start = (match.index ?? 0) + leading.length;
    if (start > cursor) {
      segments.push({ text: content.slice(cursor, start), isMention: false });
    }
    segments.push({ text: `@${username}`, isMention: true });
    cursor = start + 1 + username.length;
  }
  if (cursor < content.length) {
    segments.push({ text: content.slice(cursor), isMention: false });
  }
  return segments.length > 0 ? segments : [{ text: content, isMention: false }];
}
