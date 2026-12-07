import { describe, expect, it } from "vitest";

import {
  countCachedLessons,
  MAX_CACHED_LESSONS,
  readLessonBundle,
  saveLessonBundle,
} from "@/modules/learning/lesson-offline-cache";
import type { LessonDetailBundle } from "@/modules/learning/learning-service";

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key) => map.get(key) ?? null,
    key: (index) => [...map.keys()][index] ?? null,
    removeItem: (key) => void map.delete(key),
    setItem: (key, value) => void map.set(key, value),
  };
}

function bundle(slug: string): LessonDetailBundle {
  return {
    track: { id: "t1" },
    lesson: { slug, title: slug },
    progress: { best_code: "x" },
    siblings: [],
    previousLessonSlug: null,
    nextLessonSlug: null,
  } as unknown as LessonDetailBundle;
}

describe("lesson-offline-cache", () => {
  it("guarda e lê a lição; esconde o progresso de outro usuário", () => {
    const storage = memoryStorage();
    saveLessonBundle(bundle("a"), "u1", storage);
    expect(readLessonBundle("a", "u1", storage)?.progress).not.toBeNull();
    expect(readLessonBundle("a", "u2", storage)?.progress).toBeNull();
    expect(readLessonBundle("b", "u1", storage)).toBeNull();
  });

  it("descarta as mais antigas acima do limite", () => {
    const storage = memoryStorage();
    for (let i = 0; i < MAX_CACHED_LESSONS + 2; i += 1) {
      saveLessonBundle(bundle(`l${i}`), "u1", storage, 1000 + i);
    }
    expect(readLessonBundle("l0", "u1", storage)).toBeNull();
    expect(readLessonBundle(`l${MAX_CACHED_LESSONS + 1}`, "u1", storage)).not.toBeNull();
  });

  it("conta lições guardadas de uma lista", () => {
    const storage = memoryStorage();
    saveLessonBundle(bundle("a"), null, storage);
    expect(countCachedLessons(["a", "b"], storage)).toBe(1);
  });
});
