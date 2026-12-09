// Realce leve para os editores de blocos e de ordem (sem CodeMirror: são só
// trechos curtos de leitura). Cada linha vira tokens com um tipo visual.

export type CodeTokenKind = "plain" | "keyword" | "string" | "number" | "comment";

export interface CodeToken {
  text: string;
  kind: CodeTokenKind;
}

const KEYWORDS: Record<string, ReadonlySet<string>> = {
  python: new Set(
    "def return if elif else for while in not and or True False None import from as class with try except finally lambda pass break continue raise global yield is".split(" "),
  ),
  javascript: new Set(
    "function return if else for while do const let var new class true false null undefined of in typeof instanceof switch case break continue default try catch finally throw async await this".split(" "),
  ),
  sql: new Set(
    "select from where group by order having join left right inner outer on as count sum avg max min distinct limit case when then else end and or not insert into values create table is null in like between asc desc".split(" "),
  ),
};
KEYWORDS.typescript = new Set([
  ...(KEYWORDS.javascript ?? []),
  ..."interface type extends implements number string boolean readonly keyof enum void unknown never any".split(" "),
]);

const COMMENT_PREFIX: Record<string, string> = {
  python: "#",
  sql: "--",
  javascript: "//",
  typescript: "//",
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function tokenizeCodeLine(line: string, language: string): CodeToken[] {
  const lang = language.toLowerCase();
  if (lang === "html") {
    return tokenizeHtml(line);
  }
  const keywords = KEYWORDS[lang] ?? KEYWORDS.javascript ?? new Set<string>();
  const comment = escapeRegExp(COMMENT_PREFIX[lang] ?? "//");
  const pattern = new RegExp(
    `(${comment}.*$)|("(?:\\\\.|[^"\\\\])*"|'(?:\\\\.|[^'\\\\])*'|\`(?:\\\\.|[^\`\\\\])*\`)|(\\b\\d+(?:\\.\\d+)?\\b)|([A-Za-z_][A-Za-z0-9_]*)`,
    "g",
  );
  const tokens: CodeToken[] = [];
  let last = 0;
  for (const match of line.matchAll(pattern)) {
    const start = match.index ?? 0;
    if (start > last) tokens.push({ text: line.slice(last, start), kind: "plain" });
    const [text] = match;
    let kind: CodeTokenKind = "plain";
    if (match[1]) kind = "comment";
    else if (match[2]) kind = "string";
    else if (match[3]) kind = "number";
    else if (match[4] && keywords.has(lang === "sql" ? text.toLowerCase() : text)) kind = "keyword";
    tokens.push({ text, kind });
    last = start + text.length;
  }
  if (last < line.length) tokens.push({ text: line.slice(last), kind: "plain" });
  return mergePlain(tokens);
}

function tokenizeHtml(line: string): CodeToken[] {
  const tokens: CodeToken[] = [];
  let last = 0;
  for (const match of line.matchAll(/(<!--.*?--!?>)|(<\/?[a-zA-Z][^>]*>?)|("[^"]*")/g)) {
    const start = match.index ?? 0;
    if (start > last) tokens.push({ text: line.slice(last, start), kind: "plain" });
    tokens.push({
      text: match[0],
      kind: match[1] ? "comment" : match[2] ? "keyword" : "string",
    });
    last = start + match[0].length;
  }
  if (last < line.length) tokens.push({ text: line.slice(last), kind: "plain" });
  return tokens;
}

function mergePlain(tokens: CodeToken[]): CodeToken[] {
  const merged: CodeToken[] = [];
  for (const token of tokens) {
    const previous = merged[merged.length - 1];
    if (previous && previous.kind === "plain" && token.kind === "plain") {
      previous.text += token.text;
    } else {
      merged.push({ ...token });
    }
  }
  return merged;
}
