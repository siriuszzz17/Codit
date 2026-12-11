import { beforeEach, describe, expect, it } from "vitest";
import {
  completedCount,
  findLinkedProjectId,
  linkGuidedProject,
  readGuidedProgress,
  recordGuidedResults,
} from "@/modules/sandbox/guided-progress";

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    clear: () => map.clear(),
    getItem: (k) => map.get(k) ?? null,
    key: (i) => [...map.keys()][i] ?? null,
    removeItem: (k) => void map.delete(k),
    setItem: (k, v) => void map.set(k, v),
  };
}

describe("guided progress", () => {
  let storage: Storage;
  beforeEach(() => {
    storage = memoryStorage();
  });

  it("returns null for unknown projects", () => {
    expect(readGuidedProgress("u1", "p1", storage)).toBeNull();
  });

  it("links a project to a template and stores passed steps", () => {
    linkGuidedProject("u1", "p1", "tpl", storage);
    expect(readGuidedProgress("u1", "p1", storage)).toEqual({ templateId: "tpl", doneStepIds: [] });
    recordGuidedResults("u1", "p1", ["a", "b"], storage);
    expect(completedCount(readGuidedProgress("u1", "p1", storage))).toBe(2);
  });

  it("is scoped per user and reflects the latest check", () => {
    linkGuidedProject("u1", "p1", "tpl", storage);
    recordGuidedResults("u1", "p1", ["a", "b"], storage);
    recordGuidedResults("u1", "p1", ["a"], storage);
    expect(readGuidedProgress("u1", "p1", storage)?.doneStepIds).toEqual(["a"]);
    expect(readGuidedProgress("u2", "p1", storage)).toBeNull();
  });

  it("survives corrupted storage", () => {
    storage.setItem("codit:guided-progress:v1:u1", "{oops");
    expect(readGuidedProgress("u1", "p1", storage)).toBeNull();
    linkGuidedProject("u1", "p1", "tpl", storage);
    expect(readGuidedProgress("u1", "p1", storage)?.templateId).toBe("tpl");
  });
});

describe("findLinkedProjectId", () => {
  it("returns an existing project created from the template, only if it still exists", () => {
    const storage = memoryStorage();
    linkGuidedProject("u1", "p1", "tpl", storage);
    linkGuidedProject("u1", "p2", "other", storage);
    expect(findLinkedProjectId("u1", "tpl", ["p2", "p1"], storage)).toBe("p1");
    expect(findLinkedProjectId("u1", "tpl", ["p2"], storage)).toBeNull();
    expect(findLinkedProjectId("u2", "tpl", ["p1"], storage)).toBeNull();
  });
});
