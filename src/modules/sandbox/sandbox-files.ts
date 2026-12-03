import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import type {
  SandboxLanguage,
  SandboxProjectFilesJson,
} from "@/lib/supabase/database.types";
import { LANGUAGE_CATALOG } from "@/modules/sandbox/language-catalog";

export type SandboxFileKey = "index.html" | "styles.css" | "script.js";

export interface SandboxProjectFiles {
  "index.html": string;
  "styles.css": string;
  "script.js": string;
}

export const SANDBOX_FILE_TABS: ReadonlyArray<{
  key: SandboxFileKey;
  label: string;
  editorLanguage: "html" | "css" | "javascript";
}> = [
  { key: "index.html", label: "index.html", editorLanguage: "html" },
  { key: "styles.css", label: "styles.css", editorLanguage: "css" },
  { key: "script.js", label: "script.js", editorLanguage: "javascript" },
] as const;

export const MAX_SANDBOX_FILES_TOTAL_LENGTH = 200_000;

export function isMultiFileWebLanguage(language: SandboxLanguage): boolean {
  return (
    language === "html_css_js" ||
    language === "html" ||
    language === "css" ||
    language === "javascript"
  );
}

export function getDefaultActiveTab(language: SandboxLanguage): SandboxFileKey {
  if (language === "css") {
    return "styles.css";
  }
  if (language === "javascript") {
    return "script.js";
  }
  return "index.html";
}

function dedentBlock(block: string): string {
  const lines = block.replace(/^\r?\n/, "").replace(/\r?\n\s*$/, "").split(/\r?\n/);
  const nonEmpty = lines.filter((line) => line.trim().length > 0);
  if (nonEmpty.length === 0) {
    return "";
  }
  const minIndent = Math.min(
    ...nonEmpty.map((line) => {
      const match = line.match(/^(\s*)/);
      return match?.[1]?.length ?? 0;
    }),
  );
  return lines.map((line) => line.slice(minIndent)).join("\n").trim();
}

export function normalizeSandboxFiles(
  raw: SandboxProjectFilesJson | null | undefined,
): SandboxProjectFiles | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }

  const candidate = raw as Record<string, unknown>;
  const html = typeof candidate["index.html"] === "string" ? candidate["index.html"] : null;
  const css = typeof candidate["styles.css"] === "string" ? candidate["styles.css"] : null;
  const js = typeof candidate["script.js"] === "string" ? candidate["script.js"] : null;

  if (html === null && css === null && js === null) {
    return null;
  }

  return {
    "index.html": html ?? "",
    "styles.css": css ?? "",
    "script.js": js ?? "",
  };
}

export function extractFilesFromLegacySource(
  language: SandboxLanguage,
  sourceCode: string,
): SandboxProjectFiles {
  const raw = sourceCode ?? "";

  if (language === "css") {
    return {
      "index.html": "",
      "styles.css": raw,
      "script.js": "",
    };
  }

  if (language === "javascript") {
    return {
      "index.html": "",
      "styles.css": "",
      "script.js": raw,
    };
  }

  const styleMatches: string[] = [];
  let remaining = raw.replace(
    /<style\b[^>]*>([\s\S]*?)<\/style>/gi,
    (_full, content: string) => {
      const cleaned = dedentBlock(content);
      if (cleaned) {
        styleMatches.push(cleaned);
      }
      return "";
    },
  );

  const scriptMatches: string[] = [];
  remaining = remaining.replace(
    /<script\b([^>]*)>([\s\S]*?)<\/script>/gi,
    (full, attrs: string, content: string) => {
      if (/\bsrc\s*=/i.test(attrs)) {
        return full;
      }
      const cleaned = dedentBlock(content);
      if (cleaned) {
        scriptMatches.push(cleaned);
      }
      return "";
    },
  );

  const bodyMatch = remaining.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  const htmlContent =
    bodyMatch?.[1] !== undefined
      ? dedentBlock(bodyMatch[1])
      : dedentBlock(remaining);

  return {
    "index.html": htmlContent,
    "styles.css": styleMatches.join("\n\n"),
    "script.js": scriptMatches.join("\n\n"),
  };
}

export function resolveProjectFiles(
  language: SandboxLanguage,
  sourceCode: string,
  persistedFiles?: SandboxProjectFilesJson | null,
): SandboxProjectFiles {
  const normalized = normalizeSandboxFiles(persistedFiles);
  if (normalized) {
    return normalized;
  }
  return extractFilesFromLegacySource(language, sourceCode);
}

export function getStarterFilesForLanguage(
  language: SandboxLanguage,
): SandboxProjectFiles {
  return extractFilesFromLegacySource(
    language,
    LANGUAGE_CATALOG[language].starterCode,
  );
}

function escapeStyleClose(css: string): string {
  return css.replace(/<\/(style)/gi, "\\3c/$1");
}

function escapeScriptClose(js: string): string {
  return js.replace(/<\/(script)/gi, "<\\/$1");
}

export function compileProjectFilesToSource(
  language: SandboxLanguage,
  files: SandboxProjectFiles,
): string {
  const html = files["index.html"] ?? "";
  const css = files["styles.css"] ?? "";
  const js = files["script.js"] ?? "";

  if (language === "javascript" && !html.trim() && !css.trim()) {
    return js;
  }

  if (language === "css" && !html.trim() && !js.trim()) {
    return css;
  }

  const styleBlock = css.trim()
    ? `    <style>\n${escapeStyleClose(css)}\n    </style>`
    : "";
  const scriptBlock = js.trim()
    ? `    <script>\n${escapeScriptClose(js)}\n    </script>`
    : "";

  if (/<html[\s>]/i.test(html) || /<!doctype\s+html/i.test(html)) {
    let compiled = html;
    if (styleBlock) {
      if (/<\/head>/i.test(compiled)) {
        compiled = compiled.replace(/<\/head>/i, () => `${styleBlock}\n</head>`);
      } else if (/<head[^>]*>/i.test(compiled)) {
        compiled = compiled.replace(
          /<head[^>]*>/i,
          (match) => `${match}\n${styleBlock}`,
        );
      } else {
        compiled = `${styleBlock}\n${compiled}`;
      }
    }
    if (scriptBlock) {
      if (/<\/body>/i.test(compiled)) {
        compiled = compiled.replace(/<\/body>/i, () => `${scriptBlock}\n</body>`);
      } else {
        compiled = `${compiled}\n${scriptBlock}`;
      }
    }
    return compiled;
  }

  return `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="UTF-8" />
${styleBlock ? `${styleBlock}\n` : ""}  </head>
  <body>
${html}
${scriptBlock ? `${scriptBlock}\n` : ""}  </body>
</html>`;
}

export function getTotalFilesLength(files: SandboxProjectFiles): number {
  return (
    files["index.html"].length +
    files["styles.css"].length +
    files["script.js"].length
  );
}

export const SUPPORTED_IMPORT_EXTENSIONS = [".html", ".css", ".js", ".py"] as const;
export const MAX_IMPORT_FILES = 3;
export const MAX_IMPORT_FILE_BYTES = 256 * 1024;
export const MAX_IMPORT_TOTAL_BYTES = 512 * 1024;

export class SandboxFileImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SandboxFileImportError";
  }
}

export interface ImportedSandboxProject {
  language: SandboxLanguage;
  sourceCode: string;
  files: SandboxProjectFiles | null;
  importedFileNames: string[];
}

export function buildProjectZipFileName(title: string): string {
  const slug = title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${slug || "projeto-codit"}.zip`;
}

export function exportProjectToZipBytes(input: {
  language: SandboxLanguage;
  sourceCode: string;
  files?: SandboxProjectFiles | null;
}): Uint8Array {
  const archiveEntries: Record<string, Uint8Array> = {};

  if (isMultiFileWebLanguage(input.language)) {
    const resolved =
      input.files ??
      resolveProjectFiles(input.language, input.sourceCode, null);
    archiveEntries["index.html"] = strToU8(resolved["index.html"]);
    archiveEntries["styles.css"] = strToU8(resolved["styles.css"]);
    archiveEntries["script.js"] = strToU8(resolved["script.js"]);
  } else {
    const fileName = LANGUAGE_CATALOG[input.language].fileName;
    archiveEntries[fileName] = strToU8(input.sourceCode ?? "");
  }

  return zipSync(archiveEntries, { level: 6 });
}

function getBaseFileName(rawPath: string): string {
  const normalized = rawPath.replace(/\\/g, "/");
  const segments = normalized.split("/");
  return segments[segments.length - 1] ?? "";
}

function getSupportedExtension(
  fileName: string,
): (typeof SUPPORTED_IMPORT_EXTENSIONS)[number] | null {
  const lower = fileName.toLowerCase();
  for (const ext of SUPPORTED_IMPORT_EXTENSIONS) {
    if (lower.endsWith(ext)) {
      return ext;
    }
  }
  return null;
}

export function importProjectFromEntries(
  entries: ReadonlyArray<{ name: string; content: string }>,
  options?: {
    currentLanguage?: SandboxLanguage;
    currentFiles?: SandboxProjectFiles | null;
    replaceAllWebFiles?: boolean;
  },
): ImportedSandboxProject {
  if (entries.length === 0) {
    throw new SandboxFileImportError(
      "Nenhum arquivo suportado encontrado. Use arquivos .html, .css, .js, .py ou .zip.",
    );
  }

  if (entries.length > MAX_IMPORT_FILES) {
    throw new SandboxFileImportError(
      `Selecione no máximo ${MAX_IMPORT_FILES} arquivos por importação.`,
    );
  }

  let totalLength = 0;
  const importedNames: string[] = [];
  let pythonContent: string | null = null;
  const webUpdates: Partial<SandboxProjectFiles> = {};
  const seenWebKeys = new Set<SandboxFileKey>();

  for (const entry of entries) {
    const baseName = getBaseFileName(entry.name);
    const ext = getSupportedExtension(baseName);
    if (!ext) {
      throw new SandboxFileImportError(
        `Arquivo "${baseName || entry.name}" não suportado. Extensões aceitas: .html, .css, .js e .py.`,
      );
    }

    if (entry.content.length > MAX_SANDBOX_FILES_TOTAL_LENGTH) {
      throw new SandboxFileImportError(
        `O arquivo "${baseName}" excede o limite de ${MAX_SANDBOX_FILES_TOTAL_LENGTH.toLocaleString("pt-BR")} caracteres.`,
      );
    }

    totalLength += entry.content.length;
    if (totalLength > MAX_SANDBOX_FILES_TOTAL_LENGTH) {
      throw new SandboxFileImportError(
        `O conteúdo importado excede o limite total de ${MAX_SANDBOX_FILES_TOTAL_LENGTH.toLocaleString("pt-BR")} caracteres.`,
      );
    }

    importedNames.push(baseName);

    if (ext === ".py") {
      if (pythonContent !== null) {
        throw new SandboxFileImportError(
          "Importe apenas um arquivo .py por projeto Python.",
        );
      }
      pythonContent = entry.content;
      continue;
    }

    const targetKey: SandboxFileKey =
      ext === ".html"
        ? "index.html"
        : ext === ".css"
          ? "styles.css"
          : "script.js";

    if (seenWebKeys.has(targetKey)) {
      throw new SandboxFileImportError(
        `Mais de um arquivo ${ext} foi selecionado. Envie apenas um arquivo por tipo.`,
      );
    }

    seenWebKeys.add(targetKey);
    webUpdates[targetKey] = entry.content;
  }

  if (pythonContent !== null && seenWebKeys.size > 0) {
    throw new SandboxFileImportError(
      "Não é possível misturar arquivo .py com arquivos web (.html, .css, .js) na mesma importação.",
    );
  }

  if (pythonContent !== null) {
    return {
      language: "python",
      sourceCode: pythonContent,
      files: null,
      importedFileNames: importedNames,
    };
  }

  const baseFiles: SandboxProjectFiles =
    !options?.replaceAllWebFiles && options?.currentFiles
      ? { ...options.currentFiles }
      : { "index.html": "", "styles.css": "", "script.js": "" };

  const nextFiles: SandboxProjectFiles = {
    "index.html": webUpdates["index.html"] ?? baseFiles["index.html"],
    "styles.css": webUpdates["styles.css"] ?? baseFiles["styles.css"],
    "script.js": webUpdates["script.js"] ?? baseFiles["script.js"],
  };

  if (getTotalFilesLength(nextFiles) > MAX_SANDBOX_FILES_TOTAL_LENGTH) {
    throw new SandboxFileImportError(
      `O projeto combinado excede o limite de ${MAX_SANDBOX_FILES_TOTAL_LENGTH.toLocaleString("pt-BR")} caracteres.`,
    );
  }

  const nextLanguage: SandboxLanguage =
    options?.currentLanguage && isMultiFileWebLanguage(options.currentLanguage)
      ? options.currentLanguage
      : "html_css_js";

  const compiledSource = compileProjectFilesToSource(nextLanguage, nextFiles);
  if (compiledSource.length > MAX_SANDBOX_FILES_TOTAL_LENGTH) {
    throw new SandboxFileImportError(
      `O código compilado excede o limite de ${MAX_SANDBOX_FILES_TOTAL_LENGTH.toLocaleString("pt-BR")} caracteres.`,
    );
  }

  return {
    language: nextLanguage,
    sourceCode: compiledSource,
    files: nextFiles,
    importedFileNames: importedNames,
  };
}

export function importProjectFromZipBytes(
  zipBytes: Uint8Array,
  options?: {
    currentLanguage?: SandboxLanguage;
    currentFiles?: SandboxProjectFiles | null;
  },
): ImportedSandboxProject {
  if (zipBytes.byteLength > MAX_IMPORT_TOTAL_BYTES) {
    throw new SandboxFileImportError(
      "O arquivo .zip excede o limite máximo de 512 KB.",
    );
  }

  let unzipped: Record<string, Uint8Array>;
  try {
    unzipped = unzipSync(zipBytes);
  } catch {
    throw new SandboxFileImportError(
      "Não foi possível abrir o arquivo .zip. Verifique se o pacote está íntegro.",
    );
  }

  const entries: Array<{ name: string; content: string }> = [];
  let totalBytes = 0;

  for (const [rawPath, bytes] of Object.entries(unzipped)) {
    if (
      rawPath.endsWith("/") ||
      rawPath.startsWith("__MACOSX/") ||
      getBaseFileName(rawPath).startsWith(".")
    ) {
      continue;
    }

    const baseName = getBaseFileName(rawPath);
    if (!getSupportedExtension(baseName)) {
      continue;
    }

    if (bytes.byteLength > MAX_IMPORT_FILE_BYTES) {
      throw new SandboxFileImportError(
        `O arquivo "${baseName}" dentro do .zip excede o limite de tamanho permitido.`,
      );
    }

    totalBytes += bytes.byteLength;
    if (totalBytes > MAX_IMPORT_TOTAL_BYTES) {
      throw new SandboxFileImportError(
        "O conteúdo descompactado do .zip excede o limite de tamanho permitido.",
      );
    }

    entries.push({
      name: baseName,
      content: strFromU8(bytes),
    });
  }

  return importProjectFromEntries(entries, {
    ...options,
    replaceAllWebFiles: true,
  });
}

export async function importProjectFromLocalFiles(
  fileList: ReadonlyArray<File>,
  options?: {
    currentLanguage?: SandboxLanguage;
    currentFiles?: SandboxProjectFiles | null;
  },
): Promise<ImportedSandboxProject> {
  if (fileList.length === 0) {
    throw new SandboxFileImportError("Selecione ao menos um arquivo para importar.");
  }

  const zipFiles = fileList.filter((file) =>
    file.name.toLowerCase().endsWith(".zip"),
  );

  if (zipFiles.length > 0) {
    if (fileList.length > 1) {
      throw new SandboxFileImportError(
        "Importe apenas um arquivo .zip por vez.",
      );
    }
    const zipFile = zipFiles[0]!;
    if (zipFile.size > MAX_IMPORT_TOTAL_BYTES) {
      throw new SandboxFileImportError(
        "O arquivo .zip excede o limite máximo de 512 KB.",
      );
    }
    const buffer = await zipFile.arrayBuffer();
    return importProjectFromZipBytes(new Uint8Array(buffer), options);
  }

  if (fileList.length > MAX_IMPORT_FILES) {
    throw new SandboxFileImportError(
      `Selecione no máximo ${MAX_IMPORT_FILES} arquivos por importação.`,
    );
  }

  let totalBytes = 0;
  const entries: Array<{ name: string; content: string }> = [];

  for (const file of fileList) {
    if (file.size > MAX_IMPORT_FILE_BYTES) {
      throw new SandboxFileImportError(
        `O arquivo "${file.name}" excede o limite máximo de 256 KB.`,
      );
    }
    totalBytes += file.size;
    if (totalBytes > MAX_IMPORT_TOTAL_BYTES) {
      throw new SandboxFileImportError(
        "O tamanho total dos arquivos selecionados excede o limite permitido.",
      );
    }
    entries.push({
      name: file.name,
      content: await file.text(),
    });
  }

  return importProjectFromEntries(entries, options);
}
