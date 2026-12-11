// Progresso dos projetos guiados: só no aparelho (localStorage), por usuário.

export interface GuidedProgress {
  templateId: string;
  doneStepIds: string[];
}

type ProgressMap = Record<string, GuidedProgress>;

const KEY_PREFIX = "codit:guided-progress:v1:";

function defaultStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function readMap(userId: string, storage: Storage | null): ProgressMap {
  if (!storage) return {};
  try {
    const raw = storage.getItem(KEY_PREFIX + userId);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as ProgressMap)
      : {};
  } catch {
    return {};
  }
}

function writeMap(userId: string, map: ProgressMap, storage: Storage | null): void {
  if (!storage) return;
  try {
    storage.setItem(KEY_PREFIX + userId, JSON.stringify(map));
  } catch {
    // Cota cheia ou armazenamento bloqueado: o progresso fica só na sessão.
  }
}

export function readGuidedProgress(
  userId: string,
  projectId: string,
  storage: Storage | null = defaultStorage(),
): GuidedProgress | null {
  const entry = readMap(userId, storage)[projectId];
  if (!entry || typeof entry.templateId !== "string" || !Array.isArray(entry.doneStepIds)) {
    return null;
  }
  return entry;
}

export function linkGuidedProject(
  userId: string,
  projectId: string,
  templateId: string,
  storage: Storage | null = defaultStorage(),
): void {
  const map = readMap(userId, storage);
  map[projectId] = { templateId, doneStepIds: map[projectId]?.doneStepIds ?? [] };
  writeMap(userId, map, storage);
}

/** Guarda o resultado da última verificação (as etapas aprovadas agora). */
export function recordGuidedResults(
  userId: string,
  projectId: string,
  doneStepIds: readonly string[],
  storage: Storage | null = defaultStorage(),
): void {
  const map = readMap(userId, storage);
  const current = map[projectId];
  if (!current) return;
  map[projectId] = { ...current, doneStepIds: [...doneStepIds] };
  writeMap(userId, map, storage);
}

export function completedCount(progress: GuidedProgress | null): number {
  return progress?.doneStepIds.length ?? 0;
}

/** Projeto já criado a partir do modelo (evita duplicar ao abrir o link de novo). */
export function findLinkedProjectId(
  userId: string,
  templateId: string,
  existingProjectIds: readonly string[],
  storage: Storage | null = defaultStorage(),
): string | null {
  const map = readMap(userId, storage);
  return (
    existingProjectIds.find((id) => map[id]?.templateId === templateId) ?? null
  );
}
