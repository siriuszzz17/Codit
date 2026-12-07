// Metadados das linguagens de lição, sem dependência dos runners (seguro para listas e filtros).
export type LessonLanguage =
  "javascript" | "typescript" | "python" | "sql" | "html";

export const LESSON_LANGUAGES: readonly LessonLanguage[] = [
  "javascript",
  "typescript",
  "python",
  "sql",
  "html",
];

interface LessonLanguageMeta {
  label: string;
  short: string;
  fileName: string;
  /** Tempo limite humano usado nas mensagens de timeout. */
  timeoutLabel: string;
}

const META: Record<LessonLanguage, LessonLanguageMeta> = {
  javascript: {
    label: "JavaScript",
    short: "JS",
    fileName: "solucao.js",
    timeoutLabel: "4 segundos",
  },
  typescript: {
    label: "TypeScript",
    short: "TS",
    fileName: "solucao.ts",
    timeoutLabel: "4 segundos",
  },
  python: {
    label: "Python",
    short: "PY",
    fileName: "solucao.py",
    timeoutLabel: "5 segundos",
  },
  sql: {
    label: "SQL",
    short: "SQL",
    fileName: "consulta.sql",
    timeoutLabel: "5 segundos",
  },
  html: {
    label: "HTML/CSS",
    short: "HTML",
    fileName: "index.html",
    timeoutLabel: "4 segundos",
  },
};

export function normalizeLessonLanguage(
  raw: string | null | undefined,
): LessonLanguage {
  const value = (raw ?? "").toLowerCase();
  return (LESSON_LANGUAGES as readonly string[]).includes(value)
    ? (value as LessonLanguage)
    : "javascript";
}

export function getLessonLanguageMeta(
  raw: string | null | undefined,
): LessonLanguageMeta {
  return META[normalizeLessonLanguage(raw)];
}
