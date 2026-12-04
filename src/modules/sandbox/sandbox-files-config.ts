/**
 * Configuração centralizada de limites e validação de arquivos/pastas de projetos no Estúdio Codit.
 * Espelhada no PostgreSQL pela migração `20261204000008_sandbox_multifile_limits.sql`.
 */

export const SANDBOX_FILE_LIMITS = {
  /** Máximo de arquivos por projeto (pastas não contam). */
  MAX_FILES_PER_PROJECT: 20,
  /** Profundidade máxima de pastas (ex.: a/b/c/arquivo.py = 3 níveis). */
  MAX_FOLDER_DEPTH: 3,
  /** Limite máximo de caracteres por arquivo individual. */
  MAX_CHARS_PER_FILE: 200_000,
  /** Limite máximo de caracteres somados em todos os arquivos do projeto. */
  MAX_TOTAL_PROJECT_CHARS: 1_000_000,
  /** Limite máximo de caracteres por nome de arquivo ou pasta (segmento). */
  MAX_NAME_LENGTH: 60,
  /** Limite de bytes por arquivo ao importar localmente. */
  MAX_IMPORT_FILE_BYTES: 256 * 1024,
  /** Limite total de bytes ao importar arquivos ou .zip. */
  MAX_IMPORT_TOTAL_BYTES: 2 * 1024 * 1024,
} as const;

export const ALLOWED_PROJECT_FILE_EXTENSIONS = [
  ".py",
  ".js",
  ".mjs",
  ".ts",
  ".jsx",
  ".tsx",
  ".html",
  ".css",
  ".json",
  ".sql",
  ".md",
  ".txt",
  ".java",
  ".cs",
  ".cpp",
  ".h",
  ".go",
  ".rs",
  ".php",
] as const;

export type AllowedProjectFileExtension =
  (typeof ALLOWED_PROJECT_FILE_EXTENSIONS)[number];

const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]/;
const WINDOWS_DRIVE_RE = /^[a-zA-Z]:/;
const INVALID_SEGMENT_CHARS_RE = /[<>:"|?*]/;

export interface PathValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
}

export function getAllowedFileExtension(
  fileName: string,
): AllowedProjectFileExtension | null {
  const lower = fileName.toLowerCase();
  for (const ext of ALLOWED_PROJECT_FILE_EXTENSIONS) {
    if (lower.endsWith(ext) && lower.length > ext.length) {
      return ext;
    }
  }
  return null;
}

/**
 * Valida um único segmento (nome de arquivo ou pasta), bloqueando `/`, `\`, `..`,
 * caracteres de controle e nomes maiores que 60 caracteres.
 */
export function validatePathSegment(
  rawSegment: string,
  kind: "file" | "folder",
): { valid: boolean; error?: string } {
  const segment = rawSegment.trim();
  const label = kind === "folder" ? "A pasta" : "O arquivo";

  if (!segment) {
    return { valid: false, error: `${label} precisa ter um nome.` };
  }
  if (segment.length > SANDBOX_FILE_LIMITS.MAX_NAME_LENGTH) {
    return {
      valid: false,
      error: `Nome muito longo (máx. ${SANDBOX_FILE_LIMITS.MAX_NAME_LENGTH} caracteres).`,
    };
  }
  if (
    segment.includes("/") ||
    segment.includes("\\") ||
    segment === "." ||
    segment === ".." ||
    segment.includes("..")
  ) {
    return {
      valid: false,
      error: 'Nome inválido: não use "/", "\\\\" ou "..".',
    };
  }
  if (CONTROL_CHARS_RE.test(segment) || INVALID_SEGMENT_CHARS_RE.test(segment)) {
    return {
      valid: false,
      error: "Nome contém caracteres não permitidos.",
    };
  }
  if (WINDOWS_DRIVE_RE.test(segment)) {
    return {
      valid: false,
      error: "Caminhos absolutos não são permitidos.",
    };
  }
  return { valid: true };
}

/**
 * Normaliza e valida um caminho relativo de arquivo dentro do projeto
 * (ex.: `src/utils/calc.py`). Protege contra path traversal e respeita
 * profundidade máxima de 3 pastas, nome <= 60 chars e extensão permitida.
 */
export function validateProjectFilePath(rawPath: string): PathValidationResult {
  if (typeof rawPath !== "string" || !rawPath.trim()) {
    return {
      valid: false,
      normalized: "",
      error: "Informe um nome de arquivo válido.",
    };
  }

  if (
    rawPath.includes("\\") ||
    rawPath.startsWith("/") ||
    WINDOWS_DRIVE_RE.test(rawPath) ||
    CONTROL_CHARS_RE.test(rawPath)
  ) {
    return {
      valid: false,
      normalized: "",
      error: "Caminho inválido: caminhos absolutos e contrabarras não são permitidos.",
    };
  }

  const trimmed = rawPath.trim();
  if (trimmed.endsWith("/") || trimmed.includes("//")) {
    return {
      valid: false,
      normalized: "",
      error: "Caminho de arquivo inválido.",
    };
  }

  const segments = trimmed.split("/");
  const folderDepth = segments.length - 1;
  if (folderDepth > SANDBOX_FILE_LIMITS.MAX_FOLDER_DEPTH) {
    return {
      valid: false,
      normalized: "",
      error: `Profundidade máxima de ${SANDBOX_FILE_LIMITS.MAX_FOLDER_DEPTH} níveis de pastas atingida.`,
    };
  }

  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i]!;
    const isFile = i === segments.length - 1;
    const check = validatePathSegment(seg, isFile ? "file" : "folder");
    if (!check.valid) {
      return { valid: false, normalized: "", error: check.error };
    }
  }

  const fileName = segments[segments.length - 1]!;
  if (!getAllowedFileExtension(fileName)) {
    return {
      valid: false,
      normalized: "",
      error: `Extensão não permitida em "${fileName}". Use: ${ALLOWED_PROJECT_FILE_EXTENSIONS.slice(0, 10).join(", ")}...`,
    };
  }

  return {
    valid: true,
    normalized: segments.map((s) => s.trim()).join("/"),
  };
}

/**
 * Valida caminho relativo de pasta (ex.: `src/components`), máx. 3 níveis.
 */
export function validateProjectFolderPath(rawPath: string): PathValidationResult {
  if (typeof rawPath !== "string" || !rawPath.trim()) {
    return {
      valid: false,
      normalized: "",
      error: "Informe um nome de pasta válido.",
    };
  }

  if (
    rawPath.includes("\\") ||
    rawPath.startsWith("/") ||
    WINDOWS_DRIVE_RE.test(rawPath) ||
    CONTROL_CHARS_RE.test(rawPath)
  ) {
    return {
      valid: false,
      normalized: "",
      error: "Caminho de pasta inválido.",
    };
  }

  const trimmed = rawPath.trim().replace(/\/+$/, "");
  if (!trimmed || trimmed.includes("//")) {
    return {
      valid: false,
      normalized: "",
      error: "Caminho de pasta inválido.",
    };
  }

  const segments = trimmed.split("/");
  if (segments.length > SANDBOX_FILE_LIMITS.MAX_FOLDER_DEPTH) {
    return {
      valid: false,
      normalized: "",
      error: `Limite de ${SANDBOX_FILE_LIMITS.MAX_FOLDER_DEPTH} níveis de pastas atingido.`,
    };
  }

  for (const seg of segments) {
    const check = validatePathSegment(seg, "folder");
    if (!check.valid) {
      return { valid: false, normalized: "", error: check.error };
    }
  }

  return {
    valid: true,
    normalized: segments.map((s) => s.trim()).join("/"),
  };
}

/**
 * Valida o mapa completo de arquivos do projeto contra todos os limites.
 */
export function validateProjectFilesMap(
  files: Record<string, string>,
): { valid: boolean; error?: string; totalChars: number; fileCount: number } {
  const entries = Object.entries(files);
  const fileCount = entries.length;

  if (fileCount > SANDBOX_FILE_LIMITS.MAX_FILES_PER_PROJECT) {
    return {
      valid: false,
      error: `Limite de ${SANDBOX_FILE_LIMITS.MAX_FILES_PER_PROJECT} arquivos por projeto atingido.`,
      totalChars: 0,
      fileCount,
    };
  }

  let totalChars = 0;
  const seenLower = new Set<string>();

  for (const [path, content] of entries) {
    const pathCheck = validateProjectFilePath(path);
    if (!pathCheck.valid) {
      return {
        valid: false,
        error: pathCheck.error ?? `Caminho inválido: "${path}".`,
        totalChars,
        fileCount,
      };
    }

    const lowerKey = pathCheck.normalized.toLowerCase();
    if (seenLower.has(lowerKey)) {
      return {
        valid: false,
        error: `Já existe um arquivo com o caminho "${pathCheck.normalized}".`,
        totalChars,
        fileCount,
      };
    }
    seenLower.add(lowerKey);

    if (typeof content !== "string") {
      return {
        valid: false,
        error: `Conteúdo inválido no arquivo "${pathCheck.normalized}".`,
        totalChars,
        fileCount,
      };
    }

    if (content.length > SANDBOX_FILE_LIMITS.MAX_CHARS_PER_FILE) {
      return {
        valid: false,
        error: `O arquivo "${pathCheck.normalized}" excede o limite de ${SANDBOX_FILE_LIMITS.MAX_CHARS_PER_FILE.toLocaleString("pt-BR")} caracteres.`,
        totalChars,
        fileCount,
      };
    }

    totalChars += content.length;
    if (totalChars > SANDBOX_FILE_LIMITS.MAX_TOTAL_PROJECT_CHARS) {
      return {
        valid: false,
        error: `O projeto excede o limite total de ${SANDBOX_FILE_LIMITS.MAX_TOTAL_PROJECT_CHARS.toLocaleString("pt-BR")} caracteres.`,
        totalChars,
        fileCount,
      };
    }
  }

  return { valid: true, totalChars, fileCount };
}
