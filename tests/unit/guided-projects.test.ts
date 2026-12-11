import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { buildAssertHarnessCode } from "@/modules/learning/assert-runner";
import {
  GUIDED_PROJECTS,
  buildCheckCode,
  findGuidedProject,
  guidedProjectsForTrackLanguage,
  type GuidedProject,
} from "@/modules/sandbox/guided-projects";

interface RunPayload {
  runtimeError: string | null;
  results: Array<{ id: string; passed: boolean }>;
}

/** Executa o harness real de lições em Node (mesmo código do iframe/worker). */
function runInNode(
  code: string,
  cases: GuidedProject["steps"][number]["cases"],
): RunPayload {
  let payload: RunPayload | null = null;
  const harness = buildAssertHarnessCode(code, cases, "t", "__post");
  vm.runInNewContext(harness, {
    __post: (value: RunPayload) => {
      payload = value;
    },
  });
  if (!payload) throw new Error("harness did not report");
  return payload;
}

function stepPasses(
  project: GuidedProject,
  files: Record<string, string>,
  stepIndex: number,
): boolean {
  const step = project.steps[stepIndex]!;
  const out = runInNode(buildCheckCode(project, files), step.cases);
  return out.runtimeError === null && out.results.every((r) => r.passed);
}

describe("guided project catalog", () => {
  it("has at least 3 projects covering JS, Python and Web", () => {
    expect(GUIDED_PROJECTS.length).toBeGreaterThanOrEqual(3);
    const languages = GUIDED_PROJECTS.map((p) => p.lessonLanguage);
    expect(languages).toEqual(expect.arrayContaining(["javascript", "python", "html"]));
  });

  it("each project has 4-6 steps with unique ids and cases", () => {
    for (const project of GUIDED_PROJECTS) {
      expect(project.steps.length).toBeGreaterThanOrEqual(4);
      expect(project.steps.length).toBeLessThanOrEqual(6);
      expect(new Set(project.steps.map((s) => s.id)).size).toBe(project.steps.length);
      for (const step of project.steps) {
        expect(step.cases.length).toBeGreaterThan(0);
        expect(new Set(step.cases.map((c) => c.id)).size).toBe(step.cases.length);
      }
      expect(Object.keys(project.starterFiles)).toEqual(Object.keys(project.referenceFiles));
      expect(project.starterFiles[project.entryFile]).toBeDefined();
    }
  });

  it("finds projects by id and by track language", () => {
    expect(findGuidedProject("nope")).toBeNull();
    expect(findGuidedProject(GUIDED_PROJECTS[0]!.id)).toBe(GUIDED_PROJECTS[0]);
    expect(guidedProjectsForTrackLanguage("python").every((p) => p.lessonLanguage === "python")).toBe(true);
    expect(guidedProjectsForTrackLanguage("sql")).toEqual([]);
  });
});

describe("guided JavaScript project (executed in Node)", () => {
  const project = GUIDED_PROJECTS.find((p) => p.lessonLanguage === "javascript")!;

  it("reference solution passes every step", () => {
    project.steps.forEach((step, index) => {
      expect(stepPasses(project, project.referenceFiles, index), step.id).toBe(true);
    });
  });

  it("starter code fails the first step", () => {
    expect(stepPasses(project, project.starterFiles, 0)).toBe(false);
  });

  it("starter code fails every step", () => {
    project.steps.forEach((_, index) => {
      expect(stepPasses(project, project.starterFiles, index)).toBe(false);
    });
  });
});

describe("guided Python and Web projects (structure only; runtimes need browser/Pyodide)", () => {
  it("python reference/starter differ and cases use python expressions", () => {
    const project = GUIDED_PROJECTS.find((p) => p.lessonLanguage === "python")!;
    expect(project.referenceFiles[project.entryFile]).not.toBe(project.starterFiles[project.entryFile]);
    expect(buildCheckCode(project, project.referenceFiles)).toContain("def ");
  });

  it("web check code inlines the stylesheet", () => {
    const project = GUIDED_PROJECTS.find((p) => p.lessonLanguage === "html")!;
    const code = buildCheckCode(project, project.referenceFiles);
    expect(code).toContain("<style>");
    expect(code).not.toMatch(/<link[^>]+style\.css/);
  });
});
