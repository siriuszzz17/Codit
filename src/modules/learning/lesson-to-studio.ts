// "Abrir no Estúdio": converte o código da lição num projeto do Estúdio.
import type { SandboxLanguage } from "@/lib/supabase/database.types";
import { extractFilesFromLegacySource, getDefaultActiveTab } from "@/modules/sandbox/sandbox-files";
import type { CreateSandboxProjectInput } from "@/modules/sandbox/sandbox-project-service";

const LESSON_TO_STUDIO: Record<string, SandboxLanguage> = {
  javascript: "javascript",
  typescript: "typescript",
  python: "python",
  sql: "sql",
  html: "html",
};

export function mapLessonLanguageToStudio(lessonLanguage: string): {
  language: SandboxLanguage;
  entryFile: string;
} {
  const language = LESSON_TO_STUDIO[lessonLanguage.trim().toLowerCase()] ?? "javascript";
  return { language, entryFile: getDefaultActiveTab(language) };
}

function headerComment(language: SandboxLanguage, title: string): string {
  const text = `Lição: ${title.replace(/[\r\n]+/g, " ").replace(/-->/g, "")}`;
  if (language === "python") return `# ${text}\n`;
  if (language === "sql") return `-- ${text}\n`;
  if (language === "html") return `<!-- ${text} -->\n`;
  return `// ${text}\n`;
}

const MAX_TITLE = 120;

export function buildStudioProjectFromLesson(input: {
  lessonTitle: string;
  lessonLanguage: string;
  code: string;
}): CreateSandboxProjectInput & {
  title: string;
  primaryLanguage: SandboxLanguage;
  entryFile: string;
  sourceCode: string;
} {
  const { language, entryFile } = mapLessonLanguageToStudio(input.lessonLanguage);
  const rawTitle = `Lição: ${input.lessonTitle.trim()}`;
  const title = rawTitle.length > MAX_TITLE ? `${rawTitle.slice(0, MAX_TITLE - 1)}…` : rawTitle;
  const header = headerComment(language, input.lessonTitle.trim());
  const entryCode = `${header}${input.code}`;
  // HTML passa pelo extrator (estilos e scripts embutidos viram arquivos) e recebe o
  // cabeçalho depois; nas outras linguagens o código vai inteiro no arquivo de entrada.
  const files =
    language === "html"
      ? extractFilesFromLegacySource(language, input.code)
      : extractFilesFromLegacySource(language, entryCode);
  if (language === "html") {
    files["index.html"] = `${header}${files["index.html"] ?? ""}`;
  }
  return {
    title,
    primaryLanguage: language,
    sourceCode: files[entryFile] ?? entryCode,
    files,
    entryFile,
    visibility: "private",
  };
}
