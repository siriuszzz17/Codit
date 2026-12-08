import { describe, expect, it } from "vitest";
import {
  buildImportCandidates,
  listRootFolderOptions,
  suggestInitialSelection,
  summarizeSelection,
  toProjectPath,
  toRepoPath,
} from "@/modules/github/github-import";
import { suggestBranchName } from "@/modules/github/github-service";
import { normalizeSocialLink } from "@/modules/profiles/portfolio-service";

const TREE = [
  { path: "README.md", size: 800 },
  { path: "index.html", size: 1200 },
  { path: "src/app.js", size: 3000 },
  { path: "src/logo.png", size: 4000 },
  { path: "node_modules/lib/index.js", size: 100 },
  { path: "a/b/c/d/deep.js", size: 50 },
  { path: "big.js", size: 300 * 1024 },
  { path: "web/index.html", size: 500 },
  { path: "web/style.css", size: 200 },
];

describe("github-import", () => {
  it("maps paths between repo and project roots", () => {
    expect(toProjectPath("web/index.html", "web")).toBe("index.html");
    expect(toProjectPath("index.html", "web")).toBeNull();
    expect(toProjectPath("src/app.js", "")).toBe("src/app.js");
    expect(toRepoPath("style.css", "/web/")).toBe("web/style.css");
  });

  it("flags files the Studio cannot hold", () => {
    const byPath = new Map(
      buildImportCandidates(TREE, "").map((item) => [item.repoPath, item]),
    );
    expect(byPath.get("index.html")?.eligible).toBe(true);
    expect(byPath.get("src/logo.png")?.reason).toBe("extension");
    expect(byPath.get("node_modules/lib/index.js")?.reason).toBe("ignored_folder");
    expect(byPath.get("big.js")?.reason).toBe("too_large");
    expect(byPath.get("a/b/c/d/deep.js")?.reason).toBe("path");
  });

  it("scopes candidates to the chosen root folder", () => {
    const candidates = buildImportCandidates(TREE, "web");
    expect(candidates.map((item) => item.projectPath)).toEqual([
      "index.html",
      "style.css",
    ]);
  });

  it("suggests entry files first and respects the 20-file limit", () => {
    const many = Array.from({ length: 30 }, (_, index) => ({
      path: `f${index}.js`,
      size: 10,
    }));
    const selection = suggestInitialSelection(
      buildImportCandidates([...many, ...TREE], ""),
    );
    expect(selection).toHaveLength(20);
    expect(selection[0]).toBe("index.html");
  });

  it("summarizes selection against the limits", () => {
    const candidates = buildImportCandidates(TREE, "");
    const summary = summarizeSelection(candidates, new Set(["index.html", "README.md"]));
    expect(summary).toEqual({
      files: 2,
      bytes: 2000,
      overFileLimit: false,
      overSizeLimit: false,
    });
  });

  it("lists root folder options without dependency folders", () => {
    const options = listRootFolderOptions(TREE);
    expect(options).toContain("web");
    expect(options).toContain("a/b/c");
    expect(options).not.toContain("node_modules");
  });

  it("builds a valid branch name", () => {
    expect(suggestBranchName(new Date(2026, 11, 8, 9, 5))).toBe(
      "codit/2026-12-08-0905",
    );
  });
});

describe("normalizeSocialLink", () => {
  it("accepts the network domain and forces https", () => {
    expect(normalizeSocialLink("x", "x.com/codit").value).toBe("https://x.com/codit");
    expect(normalizeSocialLink("youtube", "http://www.youtube.com/@codit").value).toBe(
      "https://www.youtube.com/@codit",
    );
  });

  it("rejects other domains and embedded credentials", () => {
    expect(normalizeSocialLink("instagram", "https://evil.example/insta").error).toBeTruthy();
    expect(normalizeSocialLink("devto", "https://user:pass@dev.to/x").error).toBeTruthy();
    expect(normalizeSocialLink("medium", "https://medium.com.evil.io/x").error).toBeTruthy();
  });

  it("treats empty input as no link", () => {
    expect(normalizeSocialLink("behance", "   ")).toEqual({ value: null, error: null });
  });
});
