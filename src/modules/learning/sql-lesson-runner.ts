import type { AssertCaseResult, AssertRunSummary } from "@/modules/learning/assert-runner";
import {
  runSqlCode,
  type RunSqlOptions,
  type SqlExecResult,
} from "@/modules/sandbox/sql-runner";

export interface SqlLessonTestCase {
  id: string;
  label: string;
  /** SQL de preparação (CREATE TABLE/INSERT) executado antes da consulta do aluno. */
  expression: string;
  /** Linhas esperadas da última tabela de resultado, em ordem. */
  expected: unknown;
}

type SqlRunner = (code: string, options?: RunSqlOptions) => Promise<SqlExecResult>;

function normalizeRows(value: unknown): string[][] | null {
  if (!Array.isArray(value)) return null;
  return value.map((row) =>
    Array.isArray(row) ? row.map((cell) => String(cell ?? "NULL")) : [String(row)],
  );
}

function formatRows(rows: string[][] | null): string {
  return rows ? JSON.stringify(rows) : "(sem resultado)";
}

function cellsEqual(a: string, b: string): boolean {
  if (a === b) return true;
  const na = Number(a);
  const nb = Number(b);
  return a.trim() !== "" && b.trim() !== "" && Number.isFinite(na) && Number.isFinite(nb) && na === nb;
}

export function compareSqlRows(actual: string[][] | null, expected: string[][] | null): boolean {
  if (!actual || !expected) return false;
  if (actual.length !== expected.length) return false;
  return actual.every((row, i) => {
    const other = expected[i];
    return (
      other !== undefined &&
      row.length === other.length &&
      row.every((cell, j) => cellsEqual(cell, other[j] ?? ""))
    );
  });
}

/** Executa a consulta do aluno contra cada caso e compara a última tabela de resultado. */
export async function runSqlLessonAssertions(
  code: string,
  testCases: readonly SqlLessonTestCase[],
  options?: RunSqlOptions,
  runner: SqlRunner = runSqlCode,
): Promise<AssertRunSummary> {
  const started = Date.now();
  const results: AssertCaseResult[] = [];
  let timedOut = false;
  let runtimeError: string | null = null;

  for (const testCase of testCases) {
    const expectedRows = normalizeRows(testCase.expected);
    const exec = await runner(`${testCase.expression}\n${code}`, options);
    timedOut = timedOut || exec.timedOut;
    const lastTable = exec.tables.length > 0 ? exec.tables[exec.tables.length - 1] : null;
    const actualRows = lastTable ? lastTable.rows : null;
    const passed = !exec.runtimeError && !exec.timedOut && compareSqlRows(actualRows, expectedRows);
    if (exec.runtimeError && !runtimeError) runtimeError = exec.runtimeError;
    results.push({
      id: testCase.id,
      label: testCase.label,
      expression: "consulta SQL",
      passed,
      expectedFormatted: formatRows(expectedRows),
      actualFormatted: formatRows(actualRows),
      ...(exec.runtimeError ? { errorMessage: exec.runtimeError } : {}),
    });
  }

  const passedCount = results.filter((r) => r.passed).length;
  return {
    runId: `sqllesson_${Date.now().toString(36)}`,
    passed: results.length > 0 && passedCount === results.length,
    passedCount,
    totalCount: results.length,
    executionMs: Date.now() - started,
    timedOut,
    runtimeError,
    consoleLines: [],
    results,
  };
}
