import { loadSandboxDocument } from "@/modules/sandbox/sandbox-origin";
import {
  LESSON_RUNNER_SOURCE,
  buildTimeoutSummary,
  normalizeRunnerPayload,
  type AssertRunSummary,
} from "@/modules/learning/assert-runner";
import type { LessonTestCase } from "@/modules/learning/learning-schemas";

export const PYODIDE_VERSION = "0.27.4";
export const PYODIDE_CDN_BASE = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;
/** Caminho servido pelo build web (scripts/copy-pyodide.mjs); desktop/Android usam o CDN. */
export const PYODIDE_SELF_HOSTED_PATH = `/pyodide/v${PYODIDE_VERSION}/full/`;

/**
 * Base do runtime Pyodide: no build web serve do próprio domínio (redes escolares
 * costumam bloquear CDNs); o worker cai para o CDN se o arquivo local falhar.
 */
export function resolvePyodideBase(
  selfHosted: boolean = process.env.NEXT_PUBLIC_PYODIDE_SELF_HOSTED === "1",
  origin: string | null = typeof window !== "undefined" ? window.location.origin : null,
): string {
  if (!selfHosted || !origin || !/^https?:\/\//.test(origin)) {
    return PYODIDE_CDN_BASE;
  }
  return `${origin}${PYODIDE_SELF_HOSTED_PATH}`;
}
export const PYODIDE_WORKER_URL = "/workers/pyodide-runner.worker.js";
export const PYODIDE_SANDBOX_SOURCE = "codit-pyodide-sandbox";
/** RN-202: Watchdog obrigatório de 5s com worker.terminate(). */
export const PYODIDE_EXECUTION_TIMEOUT_MS = 5000;
/** Orçamento de download/boot inicial do WASM antes do código começar a rodar. */
export const PYODIDE_BOOTSTRAP_TIMEOUT_MS = 45000;
export const PYODIDE_BOOTSTRAP_ERROR_MESSAGE =
  "Não foi possível iniciar o ambiente Python. Verifique sua conexão.";
/** Limite máximo de captura de stdout/stderr por execução (16 KB). */
export const PYODIDE_MAX_OUTPUT_BYTES = 16 * 1024;

export type PyodideLoadStage =
  | "idle"
  | "downloading"
  | "initializing"
  | "running"
  | "ready"
  | "error";

export interface PyodideLoadProgress {
  stage: PyodideLoadStage;
  percent: number;
  label: string;
}

export interface PyodideExecResult {
  runId: string;
  stdout: string;
  stderr: string;
  truncated: boolean;
  executionMs: number;
  timedOut: boolean;
  bootstrapError?: boolean | undefined;
  runtimeError: string | null;
}

export interface PyodideWorkerLike {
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

export interface RunPythonOptions {
  timeoutMs?: number | undefined;
  bootstrapTimeoutMs?: number | undefined;
  cdnBase?: string | undefined;
  /** Mapa opcional de arquivos do projeto para permitir `import utils` / pacotes locais. */
  files?: Record<string, string> | undefined;
  /** Caminho do arquivo principal dentro de `files` (ex.: `main.py`). */
  entryFile?: string | undefined;
  onProgress?: ((progress: PyodideLoadProgress) => void) | undefined;
  workerFactory?: (() => PyodideWorkerLike) | undefined;
}

function createPyodideRunId(): string {
  if (
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.randomUUID === "function"
  ) {
    return `pyrun_${globalThis.crypto.randomUUID()}`;
  }
  return `pyrun_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function truncateOutputToByteLimit(
  value: string,
  maxBytes: number = PYODIDE_MAX_OUTPUT_BYTES,
): { text: string; truncated: boolean } {
  if (typeof TextEncoder !== "undefined") {
    const encoder = new TextEncoder();
    const encoded = encoder.encode(value);
    if (encoded.byteLength <= maxBytes) {
      return { text: value, truncated: false };
    }
    const decoder = new TextDecoder("utf-8", { fatal: false });
    return {
      text: decoder.decode(encoded.slice(0, maxBytes)),
      truncated: true,
    };
  }
  if (value.length <= maxBytes) {
    return { text: value, truncated: false };
  }
  return { text: value.slice(0, maxBytes), truncated: true };
}

let sharedWorker: PyodideWorkerLike | null = null;

function createSandboxedIframePyodideWorker(): PyodideWorkerLike {
  const listeners: Record<"message" | "error", Set<(event: MessageEvent | ErrorEvent) => void>> = {
    message: new Set(),
    error: new Set(),
  };
  const pendingMessages: unknown[] = [];
  let ready = false;
  let terminated = false;

  const iframe = document.createElement("iframe");
  iframe.setAttribute("sandbox", "allow-scripts");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.display = "none";

  const pyodideBase = resolvePyodideBase();
  const pyodideSources =
    pyodideBase === PYODIDE_CDN_BASE ? PYODIDE_CDN_BASE : `${pyodideBase} ${PYODIDE_CDN_BASE}`;
  const bridgeCsp = `default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' ${pyodideSources}; worker-src blob:; connect-src ${pyodideSources};`;

  loadSandboxDocument(iframe, `<!doctype html><html><head><meta charset="utf-8" /><meta http-equiv="Content-Security-Policy" content="${bridgeCsp}" /></head><body><script>
(function(){
  var worker = null;
  var queue = [];
  window.addEventListener("message", function(ev) {
    var d = ev && ev.data;
    if (!d || typeof d !== "object") return;
    if (d.__coditBridge === "init" && typeof d.workerSource === "string") {
      try {
        var blob = new Blob([d.workerSource], { type: "application/javascript" });
        var url = URL.createObjectURL(blob);
        worker = new Worker(url);
        worker.onmessage = function(e) {
          window.parent.postMessage({ __coditBridge: "msg", payload: e.data }, "*");
        };
        worker.onerror = function(e) {
          window.parent.postMessage({ __coditBridge: "err", message: (e && e.message) || "Erro no Web Worker do Pyodide." }, "*");
        };
        while (queue.length > 0) {
          worker.postMessage(queue.shift());
        }
      } catch (err) {
        window.parent.postMessage({ __coditBridge: "err", message: err && err.message ? String(err.message) : "Falha ao iniciar Worker isolado." }, "*");
      }
      return;
    }
    if (d.__coditBridge === "post") {
      if (worker) worker.postMessage(d.payload);
      else queue.push(d.payload);
    }
  });
  window.parent.postMessage({ __coditBridge: "ready" }, "*");
})();
</script></body></html>`);

  const onWindowMessage = (event: MessageEvent) => {
    if (terminated || !iframe.contentWindow || event.source !== iframe.contentWindow) {
      return;
    }
    const data = event.data as { __coditBridge?: string; payload?: unknown; message?: string } | null;
    if (!data || typeof data !== "object" || !data.__coditBridge) {
      return;
    }
    if (data.__coditBridge === "ready") {
      void fetch(PYODIDE_WORKER_URL)
        .then((res) => {
          if (!res.ok) throw new Error("Falha ao carregar worker Pyodide.");
          return res.text();
        })
        .then((workerSource) => {
          if (terminated || !iframe.contentWindow) return;
          iframe.contentWindow.postMessage({ __coditBridge: "init", workerSource }, "*");
          ready = true;
          while (pendingMessages.length > 0) {
            iframe.contentWindow.postMessage({ __coditBridge: "post", payload: pendingMessages.shift() }, "*");
          }
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : "Falha ao inicializar Pyodide isolado.";
          for (const cb of listeners.error) {
            cb({ message: msg } as ErrorEvent);
          }
        });
      return;
    }
    if (data.__coditBridge === "msg") {
      for (const cb of listeners.message) {
        cb({ data: data.payload } as MessageEvent);
      }
      return;
    }
    if (data.__coditBridge === "err") {
      for (const cb of listeners.error) {
        cb({ message: data.message ?? "Erro no Web Worker do Pyodide." } as ErrorEvent);
      }
    }
  };

  window.addEventListener("message", onWindowMessage);
  document.body.appendChild(iframe);

  return {
    postMessage(message: unknown) {
      if (terminated) return;
      if (ready && iframe.contentWindow) {
        iframe.contentWindow.postMessage({ __coditBridge: "post", payload: message }, "*");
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

function defaultWorkerFactory(): PyodideWorkerLike {
  if (
    typeof window !== "undefined" &&
    typeof document !== "undefined" &&
    document.body &&
    typeof fetch === "function" &&
    window.location?.origin &&
    window.location.origin !== "null"
  ) {
    return createSandboxedIframePyodideWorker();
  }
  return new Worker(PYODIDE_WORKER_URL) as unknown as PyodideWorkerLike;
}

function getOrCreateSharedWorker(
  factory?: () => PyodideWorkerLike,
): { worker: PyodideWorkerLike; isShared: boolean } {
  if (factory) {
    return { worker: factory(), isShared: false };
  }
  if (!sharedWorker) {
    sharedWorker = defaultWorkerFactory();
  }
  return { worker: sharedWorker, isShared: true };
}

export function resetPyodideWorker(): void {
  if (sharedWorker) {
    sharedWorker.terminate();
    sharedWorker = null;
  }
}

function terminateWorkerInstance(
  worker: PyodideWorkerLike,
  isShared: boolean,
): void {
  worker.terminate();
  if (isShared && sharedWorker === worker) {
    sharedWorker = null;
  }
}

/**
 * Executa código Python arbitrário em Web Worker dedicado (Pyodide WASM)
 * com captura de stdout/stderr (máx. 16 KB) e watchdog de 5s (RN-202).
 */
export async function runPythonCode(
  code: string,
  options?: RunPythonOptions,
): Promise<PyodideExecResult> {
  const runId = createPyodideRunId();
  const timeoutMs = options?.timeoutMs ?? PYODIDE_EXECUTION_TIMEOUT_MS;
  const bootstrapTimeoutMs =
    options?.bootstrapTimeoutMs ?? PYODIDE_BOOTSTRAP_TIMEOUT_MS;

  if (!options?.workerFactory && (typeof window === "undefined" || typeof Worker === "undefined")) {
    return {
      runId,
      stdout: "",
      stderr: "Web Worker indisponível neste ambiente.",
      truncated: false,
      executionMs: 0,
      timedOut: false,
      bootstrapError: true,
      runtimeError: "Web Worker indisponível neste ambiente.",
    };
  }

  return new Promise((resolve) => {
    const { worker, isShared } = getOrCreateSharedWorker(options?.workerFactory);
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
        terminateWorkerInstance(worker, isShared);
        if (phase === "bootstrap") {
          const message = PYODIDE_BOOTSTRAP_ERROR_MESSAGE;
          options?.onProgress?.({ stage: "error", percent: 0, label: message });
          resolve({
            runId,
            stdout: "",
            stderr: message,
            truncated: false,
            executionMs: 0,
            timedOut: false,
            bootstrapError: true,
            runtimeError: message,
          });
          return;
        }
        const message = `Tempo limite excedido (${Math.round(timeoutMs / 1000)}s). Worker Python encerrado (RN-202).`;
        options?.onProgress?.({ stage: "error", percent: 0, label: message });
        resolve({
          runId,
          stdout: "",
          stderr: message,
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
        const stage = data.stage as PyodideLoadStage;
        options?.onProgress?.({
          stage,
          percent: typeof data.percent === "number" ? data.percent : 0,
          label: typeof data.label === "string" ? data.label : "",
        });
        if (stage === "downloading" || stage === "initializing") {
          armWatchdog(bootstrapTimeoutMs, "bootstrap");
        } else if (stage === "running") {
          executionStarted = true;
          armWatchdog(timeoutMs, "execution");
        }
        return;
      }

      if (data.source !== PYODIDE_SANDBOX_SOURCE || data.runId !== runId) {
        return;
      }

      settled = true;
      cleanup();
      const stdoutCap = truncateOutputToByteLimit(
        typeof data.stdout === "string" ? data.stdout : "",
        PYODIDE_MAX_OUTPUT_BYTES,
      );
      const stderrCap = truncateOutputToByteLimit(
        typeof data.stderr === "string" ? data.stderr : "",
        PYODIDE_MAX_OUTPUT_BYTES,
      );

      resolve({
        runId,
        stdout: stdoutCap.text,
        stderr: stderrCap.text,
        truncated: Boolean(data.truncated || stdoutCap.truncated || stderrCap.truncated),
        executionMs:
          typeof data.executionMs === "number" && Number.isFinite(data.executionMs)
            ? Math.max(0, Math.round(data.executionMs))
            : 0,
        timedOut: false,
        bootstrapError:
          !executionStarted &&
          typeof data.runtimeError === "string" &&
          data.runtimeError.trim().length > 0,
        runtimeError:
          typeof data.runtimeError === "string" && data.runtimeError.trim()
            ? data.runtimeError
            : null,
      });
    };

    const handleError = (event: MessageEvent | ErrorEvent) => {
      // Erro do código do aluno: sem preventDefault ele sobe como erro global da página (telemetria).
      event.preventDefault();
      if (settled) return;
      settled = true;
      cleanup();
      terminateWorkerInstance(worker, isShared);
      const errEvent = event as ErrorEvent;
      const message =
        errEvent.message ||
        (executionStarted
          ? "Erro no Web Worker do Pyodide."
          : PYODIDE_BOOTSTRAP_ERROR_MESSAGE);
      options?.onProgress?.({ stage: "error", percent: 0, label: message });
      resolve({
        runId,
        stdout: "",
        stderr: message,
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
      ...(options?.files ? { files: options.files } : {}),
      ...(options?.entryFile ? { entryFile: options.entryFile } : {}),
      cdnBase: options?.cdnBase ?? resolvePyodideBase(),
    });
  });
}

export const PYODIDE_TRACE_SOURCE = "codit-pyodide-trace";

export interface PyodideTraceResult {
  /** Payload bruto do worker (normalizado em `execution-trace.ts`). */
  payload: unknown;
  timedOut: boolean;
  failure: string | null;
  executionMs: number;
}

/**
 * Executa o código Python com `sys.settrace` (máx. 1.000 passos) e avalia a expressão
 * do caso de teste no mesmo namespace. Mesmo watchdog de boot/execução de `runPythonCode`.
 */
export async function runPythonTrace(
  code: string,
  expression: string,
  options?: RunPythonOptions,
): Promise<PyodideTraceResult> {
  const runId = createPyodideRunId();
  const timeoutMs = options?.timeoutMs ?? PYODIDE_EXECUTION_TIMEOUT_MS;
  const bootstrapTimeoutMs =
    options?.bootstrapTimeoutMs ?? PYODIDE_BOOTSTRAP_TIMEOUT_MS;

  if (!options?.workerFactory && (typeof window === "undefined" || typeof Worker === "undefined")) {
    return {
      payload: null,
      timedOut: false,
      failure: "Web Worker indisponível neste ambiente.",
      executionMs: 0,
    };
  }

  return new Promise((resolve) => {
    const { worker, isShared } = getOrCreateSharedWorker(options?.workerFactory);
    let settled = false;
    let watchdogTimer: ReturnType<typeof setTimeout> | null = null;

    const finish = (result: PyodideTraceResult, terminate: boolean) => {
      if (settled) return;
      settled = true;
      if (watchdogTimer !== null) clearTimeout(watchdogTimer);
      worker.removeEventListener("message", handleMessage);
      worker.removeEventListener("error", handleError);
      if (terminate) terminateWorkerInstance(worker, isShared);
      resolve(result);
    };

    const armWatchdog = (ms: number, phase: "bootstrap" | "execution") => {
      if (watchdogTimer !== null) clearTimeout(watchdogTimer);
      watchdogTimer = setTimeout(() => {
        finish(
          phase === "bootstrap"
            ? {
                payload: null,
                timedOut: false,
                failure: PYODIDE_BOOTSTRAP_ERROR_MESSAGE,
                executionMs: 0,
              }
            : {
                payload: null,
                timedOut: true,
                failure: `Tempo limite excedido (${Math.round(timeoutMs / 1000)}s). Procure um laço que nunca termina.`,
                executionMs: timeoutMs,
              },
          true,
        );
      }, ms);
    };

    const handleMessage = (event: MessageEvent | ErrorEvent) => {
      const data = (event as MessageEvent).data as Record<string, unknown> | null;
      if (!data || typeof data !== "object") return;
      if (data.type === "progress" && (!data.runId || data.runId === runId)) {
        options?.onProgress?.({
          stage: data.stage as PyodideLoadStage,
          percent: typeof data.percent === "number" ? data.percent : 0,
          label: typeof data.label === "string" ? data.label : "",
        });
        if (data.stage === "running") armWatchdog(timeoutMs, "execution");
        return;
      }
      if (data.source !== PYODIDE_TRACE_SOURCE || data.runId !== runId) return;
      finish(
        {
          payload: data,
          timedOut: false,
          failure:
            typeof data.failure === "string" && data.failure ? data.failure : null,
          executionMs: Number(data.executionMs) || 0,
        },
        false,
      );
    };

    const handleError = (event: MessageEvent | ErrorEvent) => {
      event.preventDefault();
      finish(
        {
          payload: null,
          timedOut: false,
          failure: (event as ErrorEvent).message || "Erro no Web Worker do Pyodide.",
          executionMs: 0,
        },
        true,
      );
    };

    worker.addEventListener("message", handleMessage);
    worker.addEventListener("error", handleError);
    armWatchdog(bootstrapTimeoutMs, "bootstrap");
    worker.postMessage({
      type: "trace",
      runId,
      code,
      expression,
      cdnBase: options?.cdnBase ?? resolvePyodideBase(),
    });
  });
}

/**
 * Executa asserts de lição Python no Web Worker dedicado (Pyodide),
 * reaproveitando o contrato AssertRunSummary e encerrando loops infinitos em 5s (RN-202).
 */
export async function runPythonLessonAssertions(
  userCode: string,
  testCases: readonly LessonTestCase[],
  options?: RunPythonOptions,
): Promise<AssertRunSummary> {
  const runId = createPyodideRunId();
  const timeoutMs = options?.timeoutMs ?? PYODIDE_EXECUTION_TIMEOUT_MS;
  const bootstrapTimeoutMs =
    options?.bootstrapTimeoutMs ?? PYODIDE_BOOTSTRAP_TIMEOUT_MS;

  if (!options?.workerFactory && (typeof window === "undefined" || typeof Worker === "undefined")) {
    return buildTimeoutSummary(runId, testCases, timeoutMs);
  }

  return new Promise((resolve) => {
    const { worker, isShared } = getOrCreateSharedWorker(options?.workerFactory);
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
        terminateWorkerInstance(worker, isShared);
        if (phase === "bootstrap") {
          const message = PYODIDE_BOOTSTRAP_ERROR_MESSAGE;
          options?.onProgress?.({ stage: "error", percent: 0, label: message });
          resolve({
            runId,
            passed: false,
            passedCount: 0,
            totalCount: testCases.length,
            executionMs: 0,
            timedOut: false,
            runtimeError: message,
            consoleLines: [],
            results: testCases.map((tc) => ({
              id: tc.id,
              label: tc.label,
              expression: tc.expression,
              passed: false,
              expectedFormatted: JSON.stringify(tc.expected),
              actualFormatted: "erro",
              errorMessage: message,
            })),
          });
          return;
        }
        options?.onProgress?.({
          stage: "error",
          percent: 0,
          label: `Tempo limite excedido (${Math.round(timeoutMs / 1000)}s).`,
        });
        resolve(buildTimeoutSummary(runId, testCases, timeoutMs));
      }, ms);
    };

    const handleMessage = (event: MessageEvent | ErrorEvent) => {
      if (settled) return;
      const data = (event as MessageEvent).data as Record<string, unknown> | null;
      if (!data || typeof data !== "object") return;

      if (data.type === "progress" && (!data.runId || data.runId === runId)) {
        const stage = data.stage as PyodideLoadStage;
        options?.onProgress?.({
          stage,
          percent: typeof data.percent === "number" ? data.percent : 0,
          label: typeof data.label === "string" ? data.label : "",
        });
        if (stage === "downloading" || stage === "initializing") {
          armWatchdog(bootstrapTimeoutMs, "bootstrap");
        } else if (stage === "running") {
          executionStarted = true;
          armWatchdog(timeoutMs, "execution");
        }
        return;
      }

      if (data.source !== LESSON_RUNNER_SOURCE) {
        return;
      }

      const normalized = normalizeRunnerPayload(data, runId, testCases);
      if (!normalized) return;
      settled = true;
      cleanup();
      resolve(normalized);
    };

    const handleError = (event: MessageEvent | ErrorEvent) => {
      // Erro do código do aluno: sem preventDefault ele sobe como erro global da página (telemetria).
      event.preventDefault();
      if (settled) return;
      settled = true;
      cleanup();
      terminateWorkerInstance(worker, isShared);
      const errEvent = event as ErrorEvent;
      const message =
        errEvent.message ||
        (executionStarted
          ? "Erro no Web Worker do Pyodide."
          : PYODIDE_BOOTSTRAP_ERROR_MESSAGE);
      options?.onProgress?.({ stage: "error", percent: 0, label: message });
      resolve({
        runId,
        passed: false,
        passedCount: 0,
        totalCount: testCases.length,
        executionMs: 0,
        timedOut: false,
        runtimeError: message,
        consoleLines: [],
        results: testCases.map((tc) => ({
          id: tc.id,
          label: tc.label,
          expression: tc.expression,
          passed: false,
          expectedFormatted: JSON.stringify(tc.expected),
          actualFormatted: "erro",
          errorMessage: message,
        })),
      });
    };

    worker.addEventListener("message", handleMessage);
    worker.addEventListener("error", handleError);
    armWatchdog(bootstrapTimeoutMs, "bootstrap");

    worker.postMessage({
      type: "run",
      runId,
      userCode,
      cdnBase: options?.cdnBase ?? resolvePyodideBase(),
      testCases: testCases.map((tc) => ({
        id: tc.id,
        label: tc.label,
        expression: tc.expression,
        expected: tc.expected,
      })),
    });
  });
}
