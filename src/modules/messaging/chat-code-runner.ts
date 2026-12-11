/**
 * "Rodar" nos blocos de código do chat: decide o executor pela linguagem e
 * limita a saída. Os executores de `src/modules/sandbox/` só são baixados no
 * clique (`import()`), e todos rodam isolados (iframe opaco + Worker).
 */

export type ChatRunnerKind = "javascript" | "typescript" | "python" | "sql";

export const CHAT_RUN_MAX_OUTPUT_BYTES = 4 * 1024;
export const CHAT_RUN_TIMEOUT_MS = 5000;

const RUNNER_ALIASES: Record<string, ChatRunnerKind> = {
  javascript: "javascript",
  js: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  node: "javascript",
  typescript: "typescript",
  ts: "typescript",
  python: "python",
  py: "python",
  python3: "python",
  sql: "sql",
  sqlite: "sql",
};

/** Executor da linguagem do bloco; `null` esconde o botão Rodar. */
export function resolveChatRunner(language: string | null | undefined): ChatRunnerKind | null {
  const key = (language ?? "").trim().toLowerCase();
  return RUNNER_ALIASES[key] ?? null;
}

/** Corta o texto em `maxBytes` bytes UTF-8 sem quebrar caractere. */
export function truncateChatOutput(
  text: string,
  maxBytes: number = CHAT_RUN_MAX_OUTPUT_BYTES,
): { text: string; truncated: boolean } {
  const encoder = new TextEncoder();
  const bytes = encoder.encode(text);
  if (bytes.byteLength <= maxBytes) {
    return { text, truncated: false };
  }
  const decoded = new TextDecoder("utf-8", { fatal: false }).decode(bytes.slice(0, maxBytes));
  // Um caractere cortado no meio vira U+FFFD no fim: descarta.
  return { text: decoded.replace(/�+$/, ""), truncated: true };
}

export interface SqlTableLike {
  columns: string[];
  rows: string[][];
  totalRowCount: number;
}

/** Tabelas do SQLite em texto simples (colunas separadas por ` | `). */
export function formatSqlTables(tables: readonly SqlTableLike[], rowsModified = 0): string {
  if (tables.length === 0) {
    return rowsModified > 0 ? `${rowsModified} linha(s) alterada(s).` : "";
  }
  return tables
    .map((table) => {
      const header = table.columns.join(" | ");
      const body = table.rows.map((row) => row.join(" | "));
      const extra =
        table.totalRowCount > table.rows.length
          ? [`… ${table.totalRowCount - table.rows.length} linha(s) a mais`]
          : [];
      return [header, ...body, ...extra].join("\n");
    })
    .join("\n\n");
}

export interface ChatRunResult {
  output: string;
  error: string | null;
  truncated: boolean;
  timedOut: boolean;
}

/** Junta saída e erro já com o limite de 4 KB aplicado ao total. */
export function finalizeChatRun(raw: {
  output: string;
  error: string | null;
  truncated?: boolean;
  timedOut?: boolean;
}): ChatRunResult {
  const out = truncateChatOutput(raw.output.replace(/\s+$/, ""));
  const budget = Math.max(0, CHAT_RUN_MAX_OUTPUT_BYTES - new TextEncoder().encode(out.text).byteLength);
  const err = raw.error ? truncateChatOutput(raw.error.trim(), Math.max(256, budget)) : null;
  return {
    output: out.text,
    error: err ? err.text : null,
    truncated: Boolean(raw.truncated) || out.truncated || Boolean(err?.truncated),
    timedOut: Boolean(raw.timedOut),
  };
}

export interface RunChatSnippetOptions {
  onStage?: (stage: "loading" | "running") => void;
}

/** Roda o trecho no executor isolado da linguagem. Nunca lança. */
export async function runChatSnippet(
  kind: ChatRunnerKind,
  code: string,
  options: RunChatSnippetOptions = {},
): Promise<ChatRunResult> {
  try {
    if (kind === "javascript" || kind === "typescript") {
      let source = code;
      if (kind === "typescript") {
        options.onStage?.("loading");
        const { transpileTypeScript } = await import("@/modules/sandbox/typescript-runner");
        const transpiled = await transpileTypeScript(code);
        if (!transpiled.ok) {
          return finalizeChatRun({ output: "", error: transpiled.error });
        }
        source = transpiled.code;
      }
      options.onStage?.("running");
      const { runJavaScriptSnippet } = await import("@/modules/sandbox/js-snippet-runner");
      const result = await runJavaScriptSnippet(source, { timeoutMs: CHAT_RUN_TIMEOUT_MS });
      return finalizeChatRun({
        output: result.lines.join("\n"),
        error: result.error,
        truncated: result.truncated,
        timedOut: result.timedOut,
      });
    }

    if (kind === "python") {
      options.onStage?.("loading");
      const { runPythonCode } = await import("@/modules/sandbox/pyodide-runner");
      const result = await runPythonCode(code, {
        timeoutMs: CHAT_RUN_TIMEOUT_MS,
        onProgress: (progress) => {
          if (progress.stage === "running") options.onStage?.("running");
        },
      });
      const stderr = result.stderr.trim();
      return finalizeChatRun({
        output: result.stdout,
        error: result.runtimeError ?? (stderr ? stderr : null),
        truncated: result.truncated,
        timedOut: result.timedOut,
      });
    }

    options.onStage?.("loading");
    const { runSqlCode } = await import("@/modules/sandbox/sql-runner");
    const result = await runSqlCode(code, {
      timeoutMs: CHAT_RUN_TIMEOUT_MS,
      onProgress: (progress) => {
        if (progress.stage === "running") options.onStage?.("running");
      },
    });
    return finalizeChatRun({
      output: formatSqlTables(result.tables, result.rowsModified),
      error: result.runtimeError,
      truncated: result.truncated,
      timedOut: result.timedOut,
    });
  } catch (err) {
    return finalizeChatRun({
      output: "",
      error: err instanceof Error ? err.message : "Não foi possível rodar o código.",
    });
  }
}
