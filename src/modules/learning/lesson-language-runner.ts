import {
  runHtmlLessonAssertions,
  runLessonAssertions,
  type AssertRunSummary,
} from "@/modules/learning/assert-runner";
import type { LessonTestCase } from "@/modules/learning/learning-schemas";
import {
  PYODIDE_EXECUTION_TIMEOUT_MS,
  runPythonLessonAssertions,
  type PyodideLoadProgress,
} from "@/modules/learning/pyodide-runner";
import {
  runSqlLessonAssertions,
  type SqlLessonTestCase,
} from "@/modules/learning/sql-lesson-runner";
import { transpileTypeScript } from "@/modules/sandbox/typescript-runner";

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
    case "python":
      return runPythonLessonAssertions(code, testCases, {
        timeoutMs: PYODIDE_EXECUTION_TIMEOUT_MS,
        ...(options.onPyodideProgress
          ? { onProgress: options.onPyodideProgress }
          : {}),
      });
    case "sql":
      return runSqlLessonAssertions(
        code,
        testCases as unknown as SqlLessonTestCase[],
      );
    case "html":
      return runHtmlLessonAssertions(code, testCases);
    case "typescript": {
      const result = await transpileTypeScript(code);
      if (!result.ok) {
        throw new Error(result.error);
      }
      return runLessonAssertions(result.code, testCases);
    }
    default:
      return runLessonAssertions(code, testCases);
  }
}
