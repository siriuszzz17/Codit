// Os runners de cada linguagem são carregados sob demanda: a lição de JS não baixa
// o código de Python, SQL ou TypeScript.
import type { AssertRunSummary } from "@/modules/learning/assert-runner";
import type { LessonTestCase } from "@/modules/learning/learning-schemas";
import type { PyodideLoadProgress } from "@/modules/learning/pyodide-runner";
import type { SqlLessonTestCase } from "@/modules/learning/sql-lesson-runner";

export {
  getLessonLanguageMeta,
  LESSON_LANGUAGES,
  normalizeLessonLanguage,
  type LessonLanguage,
} from "@/modules/learning/lesson-language-meta";
import { normalizeLessonLanguage } from "@/modules/learning/lesson-language-meta";

export interface RunLessonOptions {
  onPyodideProgress?: (progress: PyodideLoadProgress) => void;
}

/** Executa os casos de teste de uma lição conforme a linguagem dela. */
export async function runLessonForLanguage(
  rawLanguage: string,
  code: string,
  testCases: readonly LessonTestCase[],
  options: RunLessonOptions = {},
): Promise<AssertRunSummary> {
  const language = normalizeLessonLanguage(rawLanguage);
  switch (language) {
    case "python": {
      const { PYODIDE_EXECUTION_TIMEOUT_MS, runPythonLessonAssertions } =
        await import("@/modules/learning/pyodide-runner");
      return runPythonLessonAssertions(code, testCases, {
        timeoutMs: PYODIDE_EXECUTION_TIMEOUT_MS,
        ...(options.onPyodideProgress
          ? { onProgress: options.onPyodideProgress }
          : {}),
      });
    }
    case "sql": {
      const { runSqlLessonAssertions } =
        await import("@/modules/learning/sql-lesson-runner");
      return runSqlLessonAssertions(
        code,
        testCases as unknown as SqlLessonTestCase[],
      );
    }
    case "html": {
      const { runHtmlLessonAssertions } =
        await import("@/modules/learning/assert-runner");
      return runHtmlLessonAssertions(code, testCases);
    }
    case "typescript": {
      const [{ transpileTypeScript }, { runLessonAssertions }] =
        await Promise.all([
          import("@/modules/sandbox/typescript-runner"),
          import("@/modules/learning/assert-runner"),
        ]);
      const result = await transpileTypeScript(code);
      if (!result.ok) {
        throw new Error(result.error);
      }
      return runLessonAssertions(result.code, testCases);
    }
    default: {
      const { runLessonAssertions } =
        await import("@/modules/learning/assert-runner");
      return runLessonAssertions(code, testCases);
    }
  }
}
