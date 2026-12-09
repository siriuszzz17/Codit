import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { LANGUAGE_CATALOG } from "@/modules/sandbox/language-catalog";
import {
  capSqlTables,
  runSqlCode,
  SQL_BOOTSTRAP_ERROR_MESSAGE,
  SQL_MAX_OUTPUT_BYTES,
  SQL_SANDBOX_SOURCE,
  type SqlWorkerLike,
} from "@/modules/sandbox/sql-runner";

class FakeSqlWorker implements SqlWorkerLike {
  private messageListeners = new Set<(ev: MessageEvent | ErrorEvent) => void>();
  private errorListeners = new Set<(ev: MessageEvent | ErrorEvent) => void>();
  public terminated = false;
  public lastMessage: unknown = null;

  constructor(private readonly onPost?: (msg: unknown, worker: FakeSqlWorker) => void) {}

  postMessage(message: unknown): void {
    this.lastMessage = message;
    this.onPost?.(message, this);
  }

  terminate(): void {
    this.terminated = true;
  }

  addEventListener(
    type: "message" | "error",
    listener: (event: MessageEvent | ErrorEvent) => void,
  ): void {
    if (type === "message") this.messageListeners.add(listener);
    else this.errorListeners.add(listener);
  }

  removeEventListener(
    type: "message" | "error",
    listener: (event: MessageEvent | ErrorEvent) => void,
  ): void {
    if (type === "message") this.messageListeners.delete(listener);
    else this.errorListeners.delete(listener);
  }

  emitMessage(data: unknown): void {
    for (const listener of this.messageListeners) {
      listener({ data } as MessageEvent);
    }
  }
}

describe("sql-runner (SQLite WASM Worker)", () => {
  it("executa consulta SQL e retorna tabelas estruturadas", async () => {
    const progressStages: string[] = [];
    const result = await runSqlCode(LANGUAGE_CATALOG.sql.starterCode, {
      onProgress: (p) => progressStages.push(p.stage),
      workerFactory: () =>
        new FakeSqlWorker((msg, worker) => {
          const payload = msg as { runId: string; code: string };
          expect(payload.code).toContain("FROM sandbox_projects");
          worker.emitMessage({
            type: "progress",
            runId: payload.runId,
            stage: "running",
            percent: 80,
            label: "Executando...",
          });
          worker.emitMessage({
            source: SQL_SANDBOX_SOURCE,
            runId: payload.runId,
            tables: [
              {
                columns: ["linguagem", "total_projetos"],
                rows: [
                  ["python", "2"],
                  ["sql", "2"],
                ],
                totalRowCount: 2,
              },
            ],
            rowsModified: 0,
            truncated: false,
            executionMs: 12,
            runtimeError: null,
          });
        }),
    });

    expect(progressStages).toContain("running");
    expect(result.timedOut).toBe(false);
    expect(result.runtimeError).toBeNull();
    expect(result.tables).toHaveLength(1);
    expect(result.tables[0]?.columns).toEqual(["linguagem", "total_projetos"]);
    expect(result.tables[0]?.rows).toHaveLength(2);
    expect(result.executionMs).toBe(12);
  });

  it("encerra Worker com terminate() quando watchdog de timeout dispara durante execução", async () => {
    vi.useFakeTimers();
    try {
      const workerRef: { current: FakeSqlWorker | null } = { current: null };
      const promise = runSqlCode("WITH RECURSIVE x(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM x) SELECT * FROM x;", {
        timeoutMs: 100,
        workerFactory: () => {
          workerRef.current = new FakeSqlWorker((msg, worker) => {
            const payload = msg as { runId: string };
            worker.emitMessage({
              type: "progress",
              runId: payload.runId,
              stage: "running",
              percent: 80,
              label: "Executando consulta SQL...",
            });
          });
          return workerRef.current;
        },
      });

      await vi.advanceTimersByTimeAsync(120);
      const result = await promise;

      expect(workerRef.current?.terminated).toBe(true);
      expect(result.timedOut).toBe(true);
      expect(result.runtimeError).toContain("Tempo limite excedido");
    } finally {
      vi.useRealTimers();
    }
  });

  it("separa orçamento de inicialização do timeout de execução SQL", async () => {
    vi.useFakeTimers();
    try {
      const workerRef: { current: FakeSqlWorker | null } = { current: null };
      const promise = runSqlCode("SELECT 1;", {
        timeoutMs: 100,
        bootstrapTimeoutMs: 500,
        workerFactory: () => {
          workerRef.current = new FakeSqlWorker();
          return workerRef.current;
        },
      });

      // Passa mais que timeoutMs (100ms), mas ainda dentro do bootstrapTimeoutMs (500ms)
      await vi.advanceTimersByTimeAsync(250);
      expect(workerRef.current?.terminated).toBe(false);

      await vi.advanceTimersByTimeAsync(250);
      const result = await promise;

      expect(workerRef.current?.terminated).toBe(true);
      expect(result.timedOut).toBe(false);
      expect(result.bootstrapError).toBe(true);
      expect(result.runtimeError).toBe(SQL_BOOTSTRAP_ERROR_MESSAGE);
    } finally {
      vi.useRealTimers();
    }
  });

  it("garante que todas as CSPs permitem blob: em script-src e Tauri não injeta nonce em script-src", () => {
    const root = process.cwd();
    const vercel = JSON.parse(readFileSync(path.join(root, "vercel.json"), "utf8")) as {
      headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
    };
    const vercelCsp =
      vercel.headers
        .find((h) => h.source === "/(.*)")
        ?.headers.find((h) => h.key === "Content-Security-Policy")?.value ?? "";
    expect(vercelCsp).toMatch(/script-src[^;]*blob:/);

    // next.config.ts gera a CSP a partir de csp.config.mjs (PLAT-01).
    const cspSource = readFileSync(path.join(root, "csp.config.mjs"), "utf8");
    expect(cspSource).toMatch(/"blob:",\n\s*\.\.\.pyodide/);

    const tauriConf = JSON.parse(
      readFileSync(path.join(root, "src-tauri", "tauri.conf.json"), "utf8"),
    ) as {
      app: {
        security: {
          csp: string;
          devCsp: string;
          dangerousDisableAssetCspModification?: boolean | string[];
        };
      };
    };
    expect(tauriConf.app.security.csp).toMatch(/script-src[^;]*blob:/);
    expect(tauriConf.app.security.devCsp).toMatch(/script-src[^;]*blob:/);
    expect(tauriConf.app.security.dangerousDisableAssetCspModification).toEqual(
      expect.arrayContaining(["script-src", "style-src"]),
    );

    const androidMain = readFileSync(
      path.join(root, "android", "app", "src", "main", "java", "com", "codit", "app", "MainActivity.java"),
      "utf8",
    );
    expect(androidMain).toMatch(/script-src[^;]*blob:/);

    const sqlRunnerSrc = readFileSync(
      path.join(root, "src", "modules", "sandbox", "sql-runner.ts"),
      "utf8",
    );
    expect(sqlRunnerSrc).toMatch(/bridgeCsp[\s\S]*script-src[^;]*blob:/);
  });

  it("trunca resultados tabulares no limite de 16 KB", () => {
    const bigRow = ["a".repeat(2048), "b".repeat(2048)];
    const rawTables = [
      {
        columns: ["c1", "c2"],
        rows: Array.from({ length: 20 }, () => bigRow),
        totalRowCount: 20,
      },
    ];

    const capped = capSqlTables(rawTables, SQL_MAX_OUTPUT_BYTES, 200);
    expect(capped.truncated).toBe(true);
    expect(capped.tables[0]!.rows.length).toBeLessThan(20);
    expect(capped.tables[0]!.rows.length).toBeGreaterThan(0);
  });
});
