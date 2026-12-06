import { describe, expect, it } from "vitest";

import {
  replaceInProjectFiles,
  searchProjectFiles,
} from "@/modules/sandbox/sandbox-search";

const files = {
  "index.html": '<h1>Olá</h1>\n<script src="app.js"></script>',
  "app.js": "const total = 1;\nconsole.log(total);\nTOTAL += 2;",
};

describe("searchProjectFiles", () => {
  it("encontra ocorrências com linha e coluna, ignorando maiúsculas por padrão", () => {
    const { matches } = searchProjectFiles(files, "total");
    expect(matches.map((m) => `${m.path}:${m.line}:${m.column}`)).toEqual([
      "app.js:1:7",
      "app.js:2:13",
      "app.js:3:1",
    ]);
  });

  it("respeita caseSensitive", () => {
    const { matches } = searchProjectFiles(files, "total", {
      caseSensitive: true,
    });
    expect(matches).toHaveLength(2);
  });

  it("trata o texto como literal sem regex", () => {
    expect(searchProjectFiles(files, "(total)").matches).toHaveLength(1);
    expect(searchProjectFiles(files, ".").matches).toHaveLength(
      Object.values(files).join("").split(".").length - 1,
    );
  });

  it("suporta regex e devolve erro amigável quando inválida", () => {
    expect(
      searchProjectFiles(files, "const [a-z]+", { useRegex: true }).matches,
    ).toHaveLength(1);
    expect(searchProjectFiles(files, "(", { useRegex: true }).error).toMatch(
      /inválida/,
    );
  });

  it("não entra em laço infinito com regex que casa vazio", () => {
    expect(searchProjectFiles(files, "x*", { useRegex: true }).matches).toEqual(
      [],
    );
  });

  it("trunca no limite", () => {
    const result = searchProjectFiles(files, "o", { maxResults: 2 });
    expect(result.matches).toHaveLength(2);
    expect(result.truncated).toBe(true);
  });
});

describe("replaceInProjectFiles", () => {
  it("substitui em todos os arquivos e informa os alterados", () => {
    const result = replaceInProjectFiles(files, "total", "soma");
    expect(result.replacements).toBe(3);
    expect(result.changedPaths).toEqual(["app.js"]);
    expect(result.files["app.js"]).toBe(
      "const soma = 1;\nconsole.log(soma);\nsoma += 2;",
    );
    expect(result.files["index.html"]).toBe(files["index.html"]);
  });

  it("não interpreta $ na substituição literal", () => {
    const result = replaceInProjectFiles(files, "total", "$&x", {
      caseSensitive: true,
    });
    expect(result.files["app.js"]).toContain("const $&x = 1;");
  });

  it("aplica grupos com regex e limita por arquivo", () => {
    const result = replaceInProjectFiles(
      files,
      "const ([a-z]+)",
      "let $1",
      { useRegex: true },
      ["app.js"],
    );
    expect(result.files["app.js"]).toContain("let total = 1;");
    const skipped = replaceInProjectFiles(files, "Olá", "Oi", {}, ["app.js"]);
    expect(skipped.replacements).toBe(0);
  });
});
