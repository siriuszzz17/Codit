import { describe, expect, it } from "vitest";
import { createSandboxProjectSchema } from "@/modules/sandbox/sandbox-project-service";
import {
  buildStudioProjectFromLesson,
  mapLessonLanguageToStudio,
} from "@/modules/learning/lesson-to-studio";

describe("mapLessonLanguageToStudio", () => {
  it.each([
    ["javascript", "javascript", "script.js"],
    ["typescript", "typescript", "main.ts"],
    ["python", "python", "main.py"],
    ["sql", "sql", "query.sql"],
    ["html", "html", "index.html"],
    ["Python", "python", "main.py"],
  ])("%s vira %s com entrada %s", (lessonLanguage, studio, entry) => {
    const mapped = mapLessonLanguageToStudio(lessonLanguage);
    expect(mapped.language).toBe(studio);
    expect(mapped.entryFile).toBe(entry);
  });

  it("linguagem desconhecida cai em JavaScript", () => {
    expect(mapLessonLanguageToStudio("cobol").language).toBe("javascript");
  });
});

describe("buildStudioProjectFromLesson", () => {
  it("põe o código da lição no arquivo de entrada com um cabeçalho", () => {
    const input = buildStudioProjectFromLesson({
      lessonTitle: "Soma de notas",
      lessonLanguage: "python",
      code: "def soma(a, b):\n    return a + b\n",
    });
    expect(input.primaryLanguage).toBe("python");
    expect(input.entryFile).toBe("main.py");
    expect(input.title).toBe("Lição: Soma de notas");
    expect(input.files?.["main.py"]).toContain("# Lição: Soma de notas");
    expect(input.files?.["main.py"]).toContain("return a + b");
    expect(input.sourceCode).toBe(input.files?.["main.py"]);
  });

  it("JavaScript vira projeto web com script.js", () => {
    const input = buildStudioProjectFromLesson({
      lessonTitle: "Dobro",
      lessonLanguage: "javascript",
      code: "function dobro(n) { return n * 2; }",
    });
    expect(Object.keys(input.files ?? {}).sort()).toEqual(["index.html", "script.js", "styles.css"]);
    expect(input.files?.["script.js"]).toMatch(/^\/\/ Lição: Dobro/);
  });

  it("HTML usa comentário HTML", () => {
    const input = buildStudioProjectFromLesson({
      lessonTitle: "Página",
      lessonLanguage: "html",
      code: "<h1>Oi</h1>",
    });
    expect(input.files?.["index.html"]).toContain("<!-- Lição: Página -->");
    expect(input.files?.["index.html"]).toContain("<h1>Oi</h1>");
  });

  it("SQL usa comentário de SQL e título longo é cortado", () => {
    const input = buildStudioProjectFromLesson({
      lessonTitle: "x".repeat(200),
      lessonLanguage: "sql",
      code: "SELECT 1;",
    });
    expect(input.title.length).toBeLessThanOrEqual(120);
    expect(input.files?.["query.sql"]).toMatch(/^-- Lição: /);
  });

  it("o resultado passa na validação de criação de projeto", () => {
    for (const language of ["javascript", "typescript", "python", "sql", "html"]) {
      const input = buildStudioProjectFromLesson({
        lessonTitle: "Teste",
        lessonLanguage: language,
        code: "x",
      });
      expect(createSandboxProjectSchema.safeParse(input).success).toBe(true);
    }
  });
});
