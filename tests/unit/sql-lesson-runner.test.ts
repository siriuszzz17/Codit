import { describe, expect, it } from "vitest";

import {
  compareSqlRows,
  runSqlLessonAssertions,
} from "@/modules/learning/sql-lesson-runner";
import type { SqlExecResult } from "@/modules/sandbox/sql-runner";

function exec(rows: string[][] | null, extra: Partial<SqlExecResult> = {}): SqlExecResult {
  return {
    runId: "r",
    tables: rows ? [{ columns: ["a"], rows, totalRowCount: rows.length }] : [],
    rowsModified: 0,
    truncated: false,
    executionMs: 1,
    timedOut: false,
    runtimeError: null,
    ...extra,
  };
}

describe("sql lesson runner", () => {
  it("compara linhas em ordem", () => {
    expect(compareSqlRows([["1"]], [["1"]])).toBe(true);
    expect(compareSqlRows([["1"], ["2"]], [["2"], ["1"]])).toBe(false);
    expect(compareSqlRows(null, [["1"]])).toBe(false);
  });

  it("aprova quando a última tabela confere e concatena o setup", async () => {
    let received = "";
    const summary = await runSqlLessonAssertions(
      "SELECT 1;",
      [{ id: "c1", label: "um", expression: "CREATE TABLE t(a);", expected: [[1]] }],
      undefined,
      async (code) => {
        received = code;
        return exec([["1"]]);
      },
    );
    expect(received).toBe("CREATE TABLE t(a);\nSELECT 1;");
    expect(summary.passed).toBe(true);
    expect(summary.passedCount).toBe(1);
  });

  it("reprova em erro de execução e expõe a mensagem", async () => {
    const summary = await runSqlLessonAssertions(
      "SELEC",
      [{ id: "c1", label: "x", expression: "", expected: [[1]] }],
      undefined,
      async () => exec(null, { runtimeError: "syntax error" }),
    );
    expect(summary.passed).toBe(false);
    expect(summary.runtimeError).toBe("syntax error");
    expect(summary.results[0]?.errorMessage).toBe("syntax error");
  });
});
