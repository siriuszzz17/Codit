import { describe, expect, it } from "vitest";
import {
  buildFileDiffResult,
  computeLineDiff,
  computeProjectVersionDiff,
} from "@/modules/sandbox/sandbox-diff";

describe("sandbox-diff", () => {
  it("computes line-by-line additions, removals, and unchanged lines", () => {
    const before = "const a = 1;\nconst b = 2;\nconsole.log(a + b);";
    const after = "const a = 1;\nconst b = 3;\nconst c = 4;\nconsole.log(a + b);";

    const lines = computeLineDiff(before, after);
    expect(lines.map((l) => `${l.type}:${l.content}`)).toEqual([
      "unchanged:const a = 1;",
      "removed:const b = 2;",
      "added:const b = 3;",
      "added:const c = 4;",
      "unchanged:console.log(a + b);",
    ]);

    const result = buildFileDiffResult("script.js", before, after);
    expect(result.added).toBe(2);
    expect(result.removed).toBe(1);
    expect(result.unchanged).toBe(2);
    expect(result.hasChanges).toBe(true);
  });

  it("reports no changes when contents are identical", () => {
    const result = buildFileDiffResult("main.py", "print(1)\n", "print(1)\n");
    expect(result.hasChanges).toBe(false);
    expect(result.added).toBe(0);
    expect(result.removed).toBe(0);
  });

  it("compares all three files for multi-file web projects", () => {
    const diffs = computeProjectVersionDiff(
      {
        language: "html_css_js",
        sourceCode: "",
        files: {
          "index.html": "<h1>Atual</h1>",
          "styles.css": "h1 { color: red; }",
          "script.js": "console.log(1);",
        },
      },
      {
        primary_language: "html_css_js",
        source_code: "",
        files: {
          "index.html": "<h1>Antigo</h1>",
          "styles.css": "h1 { color: red; }",
          "script.js": "console.log(1);\nconsole.log(2);",
        },
      },
    );

    expect(diffs).toHaveLength(3);
    expect(diffs[0]?.fileName).toBe("index.html");
    expect(diffs[0]?.hasChanges).toBe(true);
    expect(diffs[1]?.fileName).toBe("styles.css");
    expect(diffs[1]?.hasChanges).toBe(false);
    expect(diffs[2]?.fileName).toBe("script.js");
    expect(diffs[2]?.added).toBe(1);
  });
});
