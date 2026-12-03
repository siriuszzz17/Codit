import { describe, expect, it, vi } from "vitest";
import { LANGUAGE_CATALOG } from "@/modules/sandbox/language-catalog";
import {
  capSqlTables,
  runSqlCode,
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

  it("encerra Worker com terminate() quando watchdog de timeout dispara", async () => {
    vi.useFakeTimers();
    try {
      const workerRef: { current: FakeSqlWorker | null } = { current: null };
      const promise = runSqlCode("WITH RECURSIVE x(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM x) SELECT * FROM x;", {
        timeoutMs: 100,
        workerFactory: () => {
          workerRef.current = new FakeSqlWorker();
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
