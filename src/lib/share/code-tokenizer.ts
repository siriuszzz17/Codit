// Realce de sintaxe simples para a imagem do código. Não é um parser: separa
// comentários, strings, números, palavras-chave, chamadas e propriedades o
// bastante para a imagem ficar legível. Sem dependências e sem DOM.

import type { CodeToken, CodeTokenKind } from "@/lib/share/share-card-layout";

export type SnippetSyntax = "clike" | "python" | "sql" | "html" | "css" | "plain";

const EXTENSION_SYNTAX: Record<string, SnippetSyntax> = {
  js: "clike",
  mjs: "clike",
  cjs: "clike",
  jsx: "clike",
  ts: "clike",
  tsx: "clike",
  java: "clike",
  cs: "clike",
  cpp: "clike",
  h: "clike",
  go: "clike",
  rs: "clike",
  php: "clike",
  json: "clike",
  py: "python",
  sql: "sql",
  html: "html",
  htm: "html",
  css: "css",
};

const EXTENSION_LABEL: Record<string, string> = {
  js: "JavaScript",
  mjs: "JavaScript",
  cjs: "JavaScript",
  jsx: "React (JSX)",
  ts: "TypeScript",
  tsx: "React (TSX)",
  java: "Java",
  cs: "C#",
  cpp: "C++",
  h: "C++",
  go: "Go",
  rs: "Rust",
  php: "PHP",
  json: "JSON",
  py: "Python",
  sql: "SQL",
  html: "HTML",
  htm: "HTML",
  css: "CSS",
  md: "Markdown",
  txt: "Texto",
};

function extensionOf(fileName: string): string {
  const match = /\.([a-z0-9]+)$/i.exec(fileName.trim());
  return match?.[1] ? match[1].toLowerCase() : "";
}

export function detectSnippetSyntax(fileName: string): SnippetSyntax {
  return EXTENSION_SYNTAX[extensionOf(fileName)] ?? "plain";
}

export function snippetLanguageLabel(fileName: string): string {
  return EXTENSION_LABEL[extensionOf(fileName)] ?? "Código";
}

const CLIKE_KEYWORDS = new Set(
  (
    "abstract as async await break case catch class const continue default delete do else enum export " +
    "extends false final finally fn for foreach from func function go if impl implements import in " +
    "instanceof interface let match mod mut namespace new null nil package private protected public " +
    "pub readonly return self static struct super switch this throw throws true try type typeof " +
    "undefined use using var void while yield echo int float double bool boolean string char long " +
    "auto include define template typename unsigned signed"
  ).split(" "),
);

const PYTHON_KEYWORDS = new Set(
  (
    "and as assert async await break class continue def del elif else except False finally for " +
    "from global if import in is lambda None nonlocal not or pass raise return True try while with yield " +
    "print len range self"
  ).split(" "),
);

const SQL_KEYWORDS = new Set(
  (
    "select from where and or not insert into values update set delete create table drop alter " +
    "join left right inner outer full on as group by order having limit offset distinct count sum " +
    "avg min max primary key foreign references null is in like between case when then else end " +
    "union all exists integer text real varchar int default asc desc index view"
  ).split(" "),
);

type Rule = { kind: CodeTokenKind; re: RegExp };

const NUMBER_RE = /^(?:0x[0-9a-f]+|\d+(?:\.\d+)?(?:e[+-]?\d+)?)/i;
const IDENT_RE = /^[A-Za-z_$][\w$]*/;
const SPACE_RE = /^[ \t]+/;

function rulesFor(syntax: SnippetSyntax): Rule[] {
  switch (syntax) {
    case "clike":
      return [
        { kind: "comment", re: /^\/\/[^\n]*/ },
        { kind: "comment", re: /^\/\*[\s\S]*?(?:\*\/|$)/ },
        { kind: "string", re: /^`(?:\\[\s\S]|[^`\\])*`?/ },
        { kind: "string", re: /^"(?:\\.|[^"\\\n])*"?/ },
        { kind: "string", re: /^'(?:\\.|[^'\\\n])*'?/ },
      ];
    case "python":
      return [
        { kind: "comment", re: /^#[^\n]*/ },
        { kind: "string", re: /^(?:[rbfu]{0,2})"""[\s\S]*?(?:"""|$)/i },
        { kind: "string", re: /^(?:[rbfu]{0,2})'''[\s\S]*?(?:'''|$)/i },
        { kind: "string", re: /^(?:[rbfu]{0,2})"(?:\\.|[^"\\\n])*"?/i },
        { kind: "string", re: /^(?:[rbfu]{0,2})'(?:\\.|[^'\\\n])*'?/i },
      ];
    case "sql":
      return [
        { kind: "comment", re: /^--[^\n]*/ },
        { kind: "comment", re: /^\/\*[\s\S]*?(?:\*\/|$)/ },
        { kind: "string", re: /^'(?:''|[^'])*'?/ },
      ];
    case "css":
      return [
        { kind: "comment", re: /^\/\*[\s\S]*?(?:\*\/|$)/ },
        { kind: "string", re: /^"(?:\\.|[^"\\\n])*"?/ },
        { kind: "string", re: /^'(?:\\.|[^'\\\n])*'?/ },
        { kind: "property", re: /^-{0,2}[a-z][a-z0-9-]*(?=\s*:)/i },
        { kind: "number", re: /^#[0-9a-f]{3,8}\b/i },
        { kind: "number", re: /^\d+(?:\.\d+)?(?:px|rem|em|%|vh|vw|s|ms|deg|fr)?/i },
        { kind: "keyword", re: /^@[a-z-]+/i },
      ];
    case "html":
      return [
        { kind: "comment", re: /^<!--[\s\S]*?(?:-->|$)/ },
        { kind: "tag", re: /^<\/?[a-z][a-z0-9-]*/i },
        { kind: "punctuation", re: /^\/?>/ },
        { kind: "string", re: /^"[^"\n]*"?/ },
        { kind: "string", re: /^'[^'\n]*'?/ },
        { kind: "property", re: /^[a-z-:@]+(?==)/i },
      ];
    default:
      return [];
  }
}

function keywordSet(syntax: SnippetSyntax): Set<string> | null {
  if (syntax === "clike") return CLIKE_KEYWORDS;
  if (syntax === "python") return PYTHON_KEYWORDS;
  if (syntax === "sql") return SQL_KEYWORDS;
  return null;
}

function push(tokens: CodeToken[], kind: CodeTokenKind, text: string) {
  const last = tokens[tokens.length - 1];
  if (last && last.kind === kind) {
    last.text += text;
  } else {
    tokens.push({ kind, text });
  }
}

/** Tokeniza o texto inteiro (comentários e strings podem ocupar várias linhas). */
export function tokenizeCodeFlat(code: string, syntax: SnippetSyntax): CodeToken[] {
  const source = code.replace(/\r\n?/g, "\n").replace(/\t/g, "  ");
  const tokens: CodeToken[] = [];
  if (syntax === "plain") {
    return source ? [{ kind: "plain", text: source }] : [];
  }
  const rules = rulesFor(syntax);
  const keywords = keywordSet(syntax);
  const inHtmlText = syntax === "html";
  let insideTag = false;
  let index = 0;
  let previousSignificant = "";

  while (index < source.length) {
    const rest = source.slice(index);
    const char = source.charAt(index);

    if (char === "\n") {
      push(tokens, "plain", "\n");
      index += 1;
      continue;
    }
    const space = SPACE_RE.exec(rest);
    if (space) {
      push(tokens, "plain", space[0]);
      index += space[0].length;
      continue;
    }

    if (inHtmlText && !insideTag && char !== "<") {
      const text: string = /^[^<\n]+/.exec(rest)?.[0] ?? char;
      push(tokens, "plain", text);
      index += text.length;
      continue;
    }

    let matched = false;
    for (const rule of rules) {
      const match = rule.re.exec(rest);
      if (match && match[0].length > 0) {
        push(tokens, rule.kind, match[0]);
        index += match[0].length;
        if (inHtmlText && rule.kind === "tag") insideTag = true;
        if (inHtmlText && rule.kind === "punctuation") insideTag = false;
        previousSignificant = match[0].slice(-1);
        matched = true;
        break;
      }
    }
    if (matched) continue;

    const number = NUMBER_RE.exec(rest);
    if (number && syntax !== "css") {
      push(tokens, "number", number[0]);
      index += number[0].length;
      previousSignificant = "0";
      continue;
    }

    const ident = IDENT_RE.exec(rest);
    if (ident) {
      const word = ident[0];
      const after = source.slice(index + word.length);
      let kind: CodeTokenKind = "plain";
      const lookup = syntax === "sql" ? word.toLowerCase() : word;
      if (keywords?.has(lookup)) kind = "keyword";
      else if (/^\s*\(/.test(after)) kind = "function";
      else if (previousSignificant === "." && syntax !== "sql") kind = "property";
      push(tokens, kind, word);
      index += word.length;
      previousSignificant = "a";
      continue;
    }

    push(tokens, /[{}()[\];,.:<>=+\-*/%!&|?^~]/.test(char) ? "punctuation" : "plain", char);
    previousSignificant = char;
    index += 1;
  }
  return tokens;
}

/** Tokens por linha, prontos para o bloco de código do cartão. */
export function tokenizeCode(code: string, syntax: SnippetSyntax): CodeToken[][] {
  const lines: CodeToken[][] = [[]];
  for (const token of tokenizeCodeFlat(code, syntax)) {
    const parts = token.text.split("\n");
    parts.forEach((part, partIndex) => {
      if (partIndex > 0) lines.push([]);
      if (part) lines[lines.length - 1]?.push({ kind: token.kind, text: part });
    });
  }
  while (lines.length > 1 && lines[lines.length - 1]?.length === 0) lines.pop();
  return lines;
}

/**
 * Remove a indentação comum (útil para seleções no meio do arquivo) e limita
 * o número de linhas.
 */
export function prepareSnippet(code: string, maxLines = 40): { code: string; truncated: boolean } {
  const lines = code.replace(/\r\n?/g, "\n").replace(/\t/g, "  ").split("\n");
  while (lines.length > 0 && !lines[0]?.trim()) lines.shift();
  while (lines.length > 0 && !lines[lines.length - 1]?.trim()) lines.pop();
  const indents = lines.filter((line) => line.trim()).map((line) => (/^ */.exec(line)?.[0] ?? "").length);
  const common = indents.length > 0 ? Math.min(...indents) : 0;
  const trimmed = lines.map((line) => line.slice(common).trimEnd());
  return { code: trimmed.slice(0, maxLines).join("\n"), truncated: trimmed.length > maxLines };
}
