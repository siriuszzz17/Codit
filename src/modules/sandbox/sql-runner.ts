import { loadSandboxDocument } from "@/modules/sandbox/sandbox-origin";
export const SQL_WORKER_URL = "/workers/sql-runner.worker.js";
export const SQL_WASM_JS_URL = "/wasm/sql-wasm.js";
export const SQL_WASM_BINARY_URL = "/wasm/sql-wasm.wasm";
export const SQL_SANDBOX_SOURCE = "codit-sql-sandbox";
/** Watchdog de 5s com worker.terminate() para consultas SQL pesadas/recursivas. */
export const SQL_EXECUTION_TIMEOUT_MS = 5000;
export const SQL_BOOTSTRAP_TIMEOUT_MS = 20000;
export const SQL_BOOTSTRAP_ERROR_MESSAGE =
  "Não foi possível iniciar o ambiente SQLite. Verifique sua conexão.";
/** Limite máximo de saída tabular serializada (16 KB). */
export const SQL_MAX_OUTPUT_BYTES = 16 * 1024;
export const SQL_MAX_ROWS_PER_TABLE = 200;

export const SQL_SAMPLE_TABLES = [
  "sandbox_projects (id, user_id, title, primary_language, likes_count, deleted_at)",
  "profiles (id, username, display_name, xp_total, streak_days)",
  "tracks (id, slug, title, language, level)",
  "lessons (id, track_id, title, xp_reward)",
] as const;

export type SqlLoadStage =
  | "idle"
  | "initializing"
  | "running"
  | "ready"
  | "error";

export interface SqlLoadProgress {
  stage: SqlLoadStage;
  percent: number;
  label: string;
}

export interface SqlTableResult {
  columns: string[];
  rows: string[][];
  totalRowCount: number;
}

export interface SqlExecResult {
  runId: string;
  tables: SqlTableResult[];
  rowsModified: number;
  truncated: boolean;
  executionMs: number;
  timedOut: boolean;
  bootstrapError?: boolean | undefined;
  runtimeError: string | null;
}

export interface SqlWorkerLike {
  postMessage(message: unknown): void;
  terminate(): void;
  addEventListener(
    type: "message" | "error",
    listener: (event: MessageEvent | ErrorEvent) => void,
  ): void;
  removeEventListener(
    type: "message" | "error",
    listener: (event: MessageEvent | ErrorEvent) => void,
  ): void;
}

export interface RunSqlOptions {
  timeoutMs?: number;
  bootstrapTimeoutMs?: number;
  onProgress?: (progress: SqlLoadProgress) => void;
  workerFactory?: () => SqlWorkerLike;
}

function createSqlRunId(): string {
  if (
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.randomUUID === "function"
  ) {
    return `sqlrun_${globalThis.crypto.randomUUID()}`;
  }
  return `sqlrun_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

let cachedAssetsPromise: Promise<{
  workerSource: string;
  sqlWasmJsSource: string;
  wasmBinary: ArrayBuffer;
}> | null = null;

async function loadSqlWorkerAssets(): Promise<{
  workerSource: string;
  sqlWasmJsSource: string;
  wasmBinary: ArrayBuffer;
}> {
  if (!cachedAssetsPromise) {
    cachedAssetsPromise = Promise.all([
      fetch(SQL_WORKER_URL).then((res) => {
        if (!res.ok) throw new Error("Falha ao carregar worker SQL.");
        return res.text();
      }),
      fetch(SQL_WASM_JS_URL).then((res) => {
        if (!res.ok) throw new Error("Falha ao carregar runtime sql.js.");
        return res.text();
      }),
      fetch(SQL_WASM_BINARY_URL).then((res) => {
        if (!res.ok) throw new Error("Falha ao carregar binário SQLite WASM.");
        return res.arrayBuffer();
      }),
    ])
      .then(([workerSource, sqlWasmJsSource, wasmBinary]) => ({
        workerSource,
        sqlWasmJsSource,
        wasmBinary,
      }))
      .catch((err) => {
        cachedAssetsPromise = null;
        throw err;
      });
  }
  return cachedAssetsPromise;
}

let sharedSqlWorker: SqlWorkerLike | null = null;

function createSandboxedIframeSqlWorker(): SqlWorkerLike {
  const listeners: Record<
    "message" | "error",
    Set<(event: MessageEvent | ErrorEvent) => void>
  > = {
    message: new Set(),
    error: new Set(),
  };
  const pendingMessages: unknown[] = [];
  let ready = false;
  let terminated = false;
  let assetsCache: { sqlWasmJsSource: string; wasmBinary: ArrayBuffer } | null =
    null;

  const iframe = document.createElement("iframe");
  iframe.setAttribute("sandbox", "allow-scripts");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.display = "none";

  // Origem opaca + connect-src 'none': Worker SQLite 100% air-gapped da rede e da sessão.
  const bridgeCsp =
    "default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:; worker-src blob:; connect-src 'none';";

  loadSandboxDocument(iframe, `<!doctype html><html><head><meta charset="utf-8" /><meta http-equiv="Content-Security-Policy" content="${bridgeCsp}" /></head><body><script>
(function(){
  var worker = null;
  var queue = [];
  window.addEventListener("message", function(ev) {
    var d = ev && ev.data;
    if (!d || typeof d !== "object") return;
    if (d.__coditSqlBridge === "init" && typeof d.workerSource === "string") {
      try {
        var blob = new Blob([d.workerSource], { type: "application/javascript" });
        var url = URL.createObjectURL(blob);
        worker = new Worker(url);
        worker.onmessage = function(e) {
          window.parent.postMessage({ __coditSqlBridge: "msg", payload: e.data }, "*");
        };
        worker.onerror = function(e) {
          window.parent.postMessage({ __coditSqlBridge: "err", message: (e && e.message) || "Erro no Web Worker SQL." }, "*");
        };
        while (queue.length > 0) {
          worker.postMessage(queue.shift());
        }
      } catch (err) {
        window.parent.postMessage({ __coditSqlBridge: "err", message: err && err.message ? String(err.message) : "Falha ao iniciar Worker SQL isolado." }, "*");
      }
      return;
    }
    if (d.__coditSqlBridge === "post") {
      if (worker) worker.postMessage(d.payload);
      else queue.push(d.payload);
    }
  });
  window.parent.postMessage({ __coditSqlBridge: "ready" }, "*");
})();
</script></body></html>`);

  const postEnriched = (message: unknown) => {
    if (!iframe.contentWindow) return;
    const payload =
      message && typeof message === "object" && assetsCache
        ? {
            ...(message as Record<string, unknown>),
            sqlWasmJsSource: assetsCache.sqlWasmJsSource,
            wasmBinary: assetsCache.wasmBinary,
          }
        : message;
    iframe.contentWindow.postMessage(
      { __coditSqlBridge: "post", payload },
      "*",
    );
  };

  const onWindowMessage = (event: MessageEvent) => {
    if (
      terminated ||
      !iframe.contentWindow ||
      event.source !== iframe.contentWindow
    ) {
      return;
    }
    const data = event.data as {
      __coditSqlBridge?: string;
      payload?: unknown;
      message?: string;
    } | null;
    if (!data || typeof data !== "object" || !data.__coditSqlBridge) {
      return;
    }
    if (data.__coditSqlBridge === "ready") {
      void loadSqlWorkerAssets()
        .then((assets) => {
          if (terminated || !iframe.contentWindow) return;
          assetsCache = {
            sqlWasmJsSource: assets.sqlWasmJsSource,
            wasmBinary: assets.wasmBinary,
          };
          iframe.contentWindow.postMessage(
            { __coditSqlBridge: "init", workerSource: assets.workerSource },
            "*",
          );
          ready = true;
          while (pendingMessages.length > 0) {
            postEnriched(pendingMessages.shift());
          }
        })
        .catch((err) => {
          const msg =
            err instanceof Error
              ? err.message
              : "Falha ao inicializar SQLite WASM isolado.";
          for (const cb of listeners.error) {
            cb({ message: msg } as ErrorEvent);
          }
        });
      return;
    }
    if (data.__coditSqlBridge === "msg") {
      for (const cb of listeners.message) {
        cb({ data: data.payload } as MessageEvent);
      }
      return;
    }
    if (data.__coditSqlBridge === "err") {
      for (const cb of listeners.error) {
        cb({
          message: data.message ?? "Erro no Web Worker SQL.",
        } as ErrorEvent);
      }
    }
  };

  window.addEventListener("message", onWindowMessage);
  document.body.appendChild(iframe);

  return {
    postMessage(message: unknown) {
      if (terminated) return;
      if (ready && iframe.contentWindow) {
        postEnriched(message);
      } else {
        pendingMessages.push(message);
      }
    },
    terminate() {
      if (terminated) return;
      terminated = true;
      window.removeEventListener("message", onWindowMessage);
      listeners.message.clear();
      listeners.error.clear();
      iframe.remove();
    },
    addEventListener(type, listener) {
      listeners[type].add(listener);
    },
    removeEventListener(type, listener) {
      listeners[type].delete(listener);
    },
  };
}

function defaultSqlWorkerFactory(): SqlWorkerLike {
  if (
    typeof window !== "undefined" &&
    typeof document !== "undefined" &&
    document.body &&
    typeof fetch === "function" &&
    window.location?.origin &&
    window.location.origin !== "null"
  ) {
    return createSandboxedIframeSqlWorker();
  }
  return new Worker(SQL_WORKER_URL) as unknown as SqlWorkerLike;
}

function getOrCreateSharedSqlWorker(
  factory?: () => SqlWorkerLike,
): { worker: SqlWorkerLike; isShared: boolean } {
  if (factory) {
    return { worker: factory(), isShared: false };
  }
  if (!sharedSqlWorker) {
    sharedSqlWorker = defaultSqlWorkerFactory();
  }
  return { worker: sharedSqlWorker, isShared: true };
}

export function resetSqlWorker(): void {
  if (sharedSqlWorker) {
    sharedSqlWorker.terminate();
    sharedSqlWorker = null;
  }
}

function terminateSqlWorker(worker: SqlWorkerLike, isShared: boolean): void {
  worker.terminate();
  if (isShared && sharedSqlWorker === worker) {
    sharedSqlWorker = null;
  }
}

export function capSqlTables(
  rawTables: unknown,
  maxBytes: number = SQL_MAX_OUTPUT_BYTES,
  maxRowsPerTable: number = SQL_MAX_ROWS_PER_TABLE,
): { tables: SqlTableResult[]; truncated: boolean } {
  if (!Array.isArray(rawTables)) {
    return { tables: [], truncated: false };
  }

  const encoder = typeof TextEncoder !== "undefined" ? new TextEncoder() : null;
  let usedBytes = 0;
  let truncated = false;
  const tables: SqlTableResult[] = [];

  for (const item of rawTables) {
    if (!item || typeof item !== "object") continue;
    const obj = item as {
      columns?: unknown;
      rows?: unknown;
      totalRowCount?: unknown;
    };
    const columns = Array.isArray(obj.columns)
      ? obj.columns.map((c) => String(c))
      : [];
    const rawRows = Array.isArray(obj.rows) ? obj.rows : [];
    const totalRowCount =
      typeof obj.totalRowCount === "number" && Number.isFinite(obj.totalRowCount)
        ? obj.totalRowCount
        : rawRows.length;
    const rows: string[][] = [];

    for (let i = 0; i < rawRows.length; i += 1) {
      if (i >= maxRowsPerTable) {
        truncated = true;
        break;
      }
      const rawRow = Array.isArray(rawRows[i]) ? (rawRows[i] as unknown[]) : [];
      const cells = rawRow.map((cell: unknown) =>
        cell === null || cell === undefined ? "NULL" : String(cell),
      );
      const serialized = cells.join("\t");
      const bytes = encoder ? encoder.encode(serialized).byteLength : serialized.length;
      if (usedBytes + bytes > maxBytes) {
        truncated = true;
        break;
      }
      usedBytes += bytes;
      rows.push(cells);
    }

    tables.push({ columns, rows, totalRowCount });
    if (truncated) break;
  }

  return { tables, truncated };
}

/**
 * Executa SQL em banco SQLite WASM isolado (Web Worker dentro de iframe opaco)
 * com watchdog de 5s (`terminate()`) e limite de saída de 16 KB.
 */
export async function runSqlCode(
  code: string,
  options?: RunSqlOptions,
): Promise<SqlExecResult> {
  const runId = createSqlRunId();
  const timeoutMs = options?.timeoutMs ?? SQL_EXECUTION_TIMEOUT_MS;
  const bootstrapTimeoutMs =
    options?.bootstrapTimeoutMs ?? SQL_BOOTSTRAP_TIMEOUT_MS;

  if (
    !options?.workerFactory &&
    (typeof window === "undefined" || typeof Worker === "undefined")
  ) {
    return {
      runId,
      tables: [],
      rowsModified: 0,
      truncated: false,
      executionMs: 0,
      timedOut: false,
      bootstrapError: true,
      runtimeError: "Web Worker indisponível neste ambiente.",
    };
  }

  return new Promise((resolve) => {
    const { worker, isShared } = getOrCreateSharedSqlWorker(
      options?.workerFactory,
    );
    let settled = false;
    let executionStarted = false;
    let watchdogTimer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (watchdogTimer !== null) {
        clearTimeout(watchdogTimer);
        watchdogTimer = null;
      }
      worker.removeEventListener("message", handleMessage);
      worker.removeEventListener("error", handleError);
    };

    const armWatchdog = (ms: number, phase: "bootstrap" | "execution") => {
      if (watchdogTimer !== null) {
        clearTimeout(watchdogTimer);
      }
      watchdogTimer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        terminateSqlWorker(worker, isShared);
        if (phase === "bootstrap") {
          const message = SQL_BOOTSTRAP_ERROR_MESSAGE;
          options?.onProgress?.({ stage: "error", percent: 0, label: message });
          resolve({
            runId,
            tables: [],
            rowsModified: 0,
            truncated: false,
            executionMs: 0,
            timedOut: false,
            bootstrapError: true,
            runtimeError: message,
          });
          return;
        }
        const message = `Tempo limite excedido (${Math.round(timeoutMs / 1000)}s). Worker SQL encerrado.`;
        options?.onProgress?.({ stage: "error", percent: 0, label: message });
        resolve({
          runId,
          tables: [],
          rowsModified: 0,
          truncated: false,
          executionMs: timeoutMs,
          timedOut: true,
          runtimeError: message,
        });
      }, ms);
    };

    const handleMessage = (event: MessageEvent | ErrorEvent) => {
      if (settled) return;
      const data = (event as MessageEvent).data as Record<string, unknown> | null;
      if (!data || typeof data !== "object") return;

      if (data.type === "progress" && (!data.runId || data.runId === runId)) {
        const stage = data.stage as SqlLoadStage;
        options?.onProgress?.({
          stage,
          percent: typeof data.percent === "number" ? data.percent : 0,
          label: typeof data.label === "string" ? data.label : "",
        });
        if (stage === "initializing") {
          armWatchdog(bootstrapTimeoutMs, "bootstrap");
        } else if (stage === "running") {
          executionStarted = true;
          armWatchdog(timeoutMs, "execution");
        }
        return;
      }

      if (data.source !== SQL_SANDBOX_SOURCE || data.runId !== runId) {
        return;
      }

      settled = true;
      cleanup();
      const capped = capSqlTables(data.tables);
      const runtimeError =
        typeof data.runtimeError === "string" && data.runtimeError.trim()
          ? data.runtimeError.trim()
          : null;

      resolve({
        runId,
        tables: capped.tables,
        rowsModified:
          typeof data.rowsModified === "number" &&
          Number.isFinite(data.rowsModified)
            ? Math.max(0, Math.round(data.rowsModified))
            : 0,
        truncated: Boolean(data.truncated || capped.truncated),
        executionMs:
          typeof data.executionMs === "number" &&
          Number.isFinite(data.executionMs)
            ? Math.max(0, Math.round(data.executionMs))
            : 0,
        timedOut: false,
        bootstrapError: !executionStarted && runtimeError !== null,
        runtimeError,
      });
    };

    const handleError = (event: MessageEvent | ErrorEvent) => {
      // Erro do código do aluno: sem preventDefault ele sobe como erro global da página (telemetria).
      event.preventDefault();
      if (settled) return;
      settled = true;
      cleanup();
      terminateSqlWorker(worker, isShared);
      const errEvent = event as ErrorEvent;
      const message =
        errEvent.message ||
        (executionStarted
          ? "Erro no Web Worker SQL."
          : SQL_BOOTSTRAP_ERROR_MESSAGE);
      options?.onProgress?.({ stage: "error", percent: 0, label: message });
      resolve({
        runId,
        tables: [],
        rowsModified: 0,
        truncated: false,
        executionMs: 0,
        timedOut: false,
        bootstrapError: !executionStarted,
        runtimeError: message,
      });
    };

    worker.addEventListener("message", handleMessage);
    worker.addEventListener("error", handleError);
    armWatchdog(bootstrapTimeoutMs, "bootstrap");

    worker.postMessage({
      type: "exec",
      runId,
      code,
    });
  });
}
