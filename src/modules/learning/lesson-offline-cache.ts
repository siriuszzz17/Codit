import type { LessonDetailBundle } from "@/modules/learning/learning-service";

const STORAGE_KEY = "codit:offline-lessons:v1";
/** Limite de lições guardadas; as mais antigas saem primeiro. */
export const MAX_CACHED_LESSONS = 60;

interface CachedLesson {
  savedAt: number;
  userId: string | null;
  bundle: LessonDetailBundle;
}

type CacheMap = Record<string, CachedLesson>;

function readMap(storage: Storage): CacheMap {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as CacheMap)
      : {};
  } catch {
    return {};
  }
}

function writeMap(storage: Storage, map: CacheMap): boolean {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(map));
    return true;
  } catch {
    return false;
  }
}

/** Guarda a lição para abrir sem conexão. Retorna false se o armazenamento estiver cheio. */
export function saveLessonBundle(
  bundle: LessonDetailBundle,
  userId: string | null,
  storage: Storage = window.localStorage,
  now: number = Date.now(),
): boolean {
  const map = readMap(storage);
  map[bundle.lesson.slug] = { savedAt: now, userId, bundle };
  const slugs = Object.keys(map).sort(
    (a, b) => (map[b]?.savedAt ?? 0) - (map[a]?.savedAt ?? 0),
  );
  for (const slug of slugs.slice(MAX_CACHED_LESSONS)) {
    delete map[slug];
  }
  return writeMap(storage, map);
}

/**
 * Lê a lição guardada. O progresso salvo só é devolvido para o mesmo usuário
 * que baixou a lição.
 */
export function readLessonBundle(
  slug: string,
  userId: string | null,
  storage: Storage = window.localStorage,
): LessonDetailBundle | null {
  const entry = readMap(storage)[slug];
  if (!entry?.bundle?.lesson) return null;
  return entry.userId === userId
    ? entry.bundle
    : { ...entry.bundle, progress: null };
}

export function countCachedLessons(
  slugs: readonly string[],
  storage: Storage = window.localStorage,
): number {
  const map = readMap(storage);
  return slugs.filter((slug) => Boolean(map[slug])).length;
}
