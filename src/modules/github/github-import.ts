/**
 * Regras puras de importação de um repositório GitHub para o Estúdio:
 * quais arquivos da árvore cabem nos limites de `sandbox-files-config.ts`
 * e qual seleção inicial sugerir ao aluno.
 */
import {
  SANDBOX_FILE_LIMITS,
  getAllowedFileExtension,
  validateProjectFilePath,
} from "@/modules/sandbox/sandbox-files-config";

export interface GitHubTreeEntry {
  path: string;
  size: number;
}

export type ImportSkipReason =
  | "extension"
  | "too_large"
  | "path"
  | "ignored_folder";

export interface ImportCandidate {
  repoPath: string;
  projectPath: string;
  size: number;
  eligible: boolean;
  reason: ImportSkipReason | null;
}

const IGNORED_SEGMENTS = new Set([
  "node_modules",
  ".git",
  ".next",
  "dist",
  "build",
  "out",
  "coverage",
  "vendor",
  "__pycache__",
  ".venv",
  "venv",
  "target",
]);

const ENTRY_FILE_NAMES = [
  "index.html",
  "main.py",
  "app.py",
  "index.js",
  "main.js",
  "index.ts",
  "main.ts",
  "app.tsx",
  "app.jsx",
  "style.css",
  "styles.css",
  "script.js",
  "readme.md",
];

export const SKIP_REASON_LABELS: Record<ImportSkipReason, string> = {
  extension: "Tipo de arquivo não suportado pelo Estúdio",
  too_large: "Maior que 256 KB",
  path: "Pastas profundas demais ou nome inválido",
  ignored_folder: "Pasta gerada ou de dependências",
};

export function normalizeRootPath(rootPath: string): string {
  return rootPath.trim().replace(/^\/+|\/+$/g, "");
}

export function toProjectPath(repoPath: string, rootPath: string): string | null {
  const root = normalizeRootPath(rootPath);
  if (!root) return repoPath;
  return repoPath.startsWith(`${root}/`) ? repoPath.slice(root.length + 1) : null;
}

export function toRepoPath(projectPath: string, rootPath: string): string {
  const root = normalizeRootPath(rootPath);
  return root ? `${root}/${projectPath}` : projectPath;
}

/** Pastas da árvore (até 3 níveis) que podem virar a raiz do projeto. */
export function listRootFolderOptions(
  entries: readonly GitHubTreeEntry[],
): string[] {
  const folders = new Set<string>();
  for (const entry of entries) {
    const segments = entry.path.split("/").slice(0, -1);
    if (segments.some((segment) => IGNORED_SEGMENTS.has(segment))) continue;
    for (let depth = 1; depth <= Math.min(segments.length, 3); depth += 1) {
      folders.add(segments.slice(0, depth).join("/"));
    }
  }
  return [...folders].sort((a, b) => a.localeCompare(b));
}

export function buildImportCandidates(
  entries: readonly GitHubTreeEntry[],
  rootPath: string,
): ImportCandidate[] {
  const candidates: ImportCandidate[] = [];
  for (const entry of entries) {
    const projectPath = toProjectPath(entry.path, rootPath);
    if (projectPath === null) continue;

    let reason: ImportSkipReason | null = null;
    if (entry.path.split("/").some((segment) => IGNORED_SEGMENTS.has(segment))) {
      reason = "ignored_folder";
    } else if (!getAllowedFileExtension(projectPath)) {
      reason = "extension";
    } else if (entry.size > SANDBOX_FILE_LIMITS.MAX_IMPORT_FILE_BYTES) {
      reason = "too_large";
    } else if (!validateProjectFilePath(projectPath).valid) {
      reason = "path";
    }

    candidates.push({
      repoPath: entry.path,
      projectPath,
      size: entry.size,
      eligible: reason === null,
      reason,
    });
  }

  return candidates.sort((a, b) => {
    if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
    return a.projectPath.localeCompare(b.projectPath);
  });
}

function selectionPriority(candidate: ImportCandidate): number {
  const lower = candidate.projectPath.toLowerCase();
  const entryIndex = ENTRY_FILE_NAMES.indexOf(lower);
  const depth = lower.split("/").length - 1;
  return (entryIndex === -1 ? 100 : entryIndex) + depth * 10;
}

/**
 * Sugestão inicial: arquivos de entrada e rasos primeiro, sem passar de
 * 20 arquivos nem do limite total de caracteres do projeto.
 */
export function suggestInitialSelection(
  candidates: readonly ImportCandidate[],
): string[] {
  const ordered = candidates
    .filter((candidate) => candidate.eligible)
    .sort((a, b) => selectionPriority(a) - selectionPriority(b));

  const selected: string[] = [];
  let totalBytes = 0;
  for (const candidate of ordered) {
    if (selected.length >= SANDBOX_FILE_LIMITS.MAX_FILES_PER_PROJECT) break;
    if (totalBytes + candidate.size > SANDBOX_FILE_LIMITS.MAX_TOTAL_PROJECT_CHARS) {
      continue;
    }
    selected.push(candidate.repoPath);
    totalBytes += candidate.size;
  }
  return selected;
}

export function summarizeSelection(
  candidates: readonly ImportCandidate[],
  selected: ReadonlySet<string>,
): { files: number; bytes: number; overFileLimit: boolean; overSizeLimit: boolean } {
  let bytes = 0;
  let files = 0;
  for (const candidate of candidates) {
    if (selected.has(candidate.repoPath)) {
      files += 1;
      bytes += candidate.size;
    }
  }
  return {
    files,
    bytes,
    overFileLimit: files > SANDBOX_FILE_LIMITS.MAX_FILES_PER_PROJECT,
    overSizeLimit: bytes > SANDBOX_FILE_LIMITS.MAX_TOTAL_PROJECT_CHARS,
  };
}
