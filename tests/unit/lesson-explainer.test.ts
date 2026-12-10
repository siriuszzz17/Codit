import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  changedVariables,
  collectOutput,
  describeExplainerType,
  formatExplainerValue,
  parseLessonExplainer,
  type ExplainerStep,
} from "@/modules/learning/lesson-explainer";
import { parseLessonMarkdown } from "@/modules/learning/lesson-markdown";
import { stripLessonInteraction } from "@/modules/learning/lesson-interaction";

const explainer = {
  intro: "Uma **variável** guarda um valor.",
  scenarios: [
    {
      label: "Guardar",
      code: "idade = 12\nprint(idade)",
      steps: [
        { l: 1, f: [{ name: "programa", vars: [["idade", { t: "int", v: 12 }]] }], n: "Guardou 12." },
        { l: 2, f: [{ name: "programa", vars: [["idade", { t: "int", v: 12 }]] }], o: "12\n", n: "Mostrou." },
      ],
      checkpoint: { step: 1, question: "O que aparece?", options: ["12", "idade"], answer: 0, explain: "O valor." },
    },
  ],
  recap: ["Variável guarda valor."],
};

const contentMd = (value: unknown) =>
  `Faça a atividade.\n\n\`\`\`codit-explainer\n${JSON.stringify(value)}\n\`\`\`\n\nMais texto.`;

describe("explicação animada (codit-explainer)", () => {
  it("lê o bloco e aplica os padrões", () => {
    const parsed = parseLessonExplainer(contentMd(explainer));
    expect(parsed?.version).toBe(1);
    expect(parsed?.scenarios[0]?.steps[0]?.k).toBe("line");
  });

  it("configuração inválida vira lição comum", () => {
    expect(parseLessonExplainer("sem bloco")).toBeNull();
    expect(parseLessonExplainer("```codit-explainer\n{quebrado\n```")).toBeNull();
    const lineOutside = structuredClone(explainer);
    lineOutside.scenarios[0]!.steps[0]!.l = 9;
    expect(parseLessonExplainer(contentMd(lineOutside))).toBeNull();
    const lateCheckpoint = structuredClone(explainer);
    lateCheckpoint.scenarios[0]!.checkpoint!.step = 5;
    expect(parseLessonExplainer(contentMd(lateCheckpoint))).toBeNull();
  });

  it("o bloco não aparece no enunciado nem vai para o tutor", () => {
    const md = contentMd(explainer);
    const text = JSON.stringify(parseLessonMarkdown(md));
    expect(text).not.toContain("scenarios");
    expect(stripLessonInteraction(md)).not.toContain("codit-explainer");
    expect(stripLessonInteraction(md)).toContain("Mais texto.");
  });

  it("acumula a saída e marca o que mudou", () => {
    const steps = parseLessonExplainer(contentMd(explainer))!.scenarios[0]!.steps;
    expect(collectOutput(steps, 0)).toEqual([]);
    expect(collectOutput(steps, 1)).toEqual(["12"]);
    expect([...changedVariables(undefined, steps[0]!)]).toEqual(["0:idade"]);
    expect(changedVariables(steps[0], steps[1]!).size).toBe(0);
    const inner: ExplainerStep = {
      l: 2,
      k: "call",
      n: "chamou",
      f: [
        { name: "programa", vars: [["idade", { t: "int", v: 12 }]] },
        { name: "dobro", vars: [["n", { t: "int", v: 12 }]] },
      ],
    };
    expect([...changedVariables(steps[1], inner)]).toEqual(["1:n"]);
  });

  it("mostra valores como o Python", () => {
    expect(formatExplainerValue({ t: "str", v: "Ana" })).toBe('"Ana"');
    expect(formatExplainerValue({ t: "bool", v: false })).toBe("False");
    expect(formatExplainerValue({ t: "none" })).toBe("None");
    expect(formatExplainerValue({ t: "float", v: 3 })).toBe("3.0");
    expect(formatExplainerValue({ t: "float", v: 2.5 })).toBe("2.5");
    expect(formatExplainerValue({ t: "list", v: [{ t: "int", v: 1 }, { t: "str", v: "a" }] })).toBe('[1, "a"]');
    expect(formatExplainerValue({ t: "obj", cls: "Livro", v: [["paginas", { t: "int", v: 90 }]] })).toBe("Livro(paginas=90)");
    expect(describeExplainerType({ t: "list", v: [] })).toBe("lista");
  });

  it("todas as lições do tutorial têm explicação válida", () => {
    const file = JSON.parse(
      readFileSync(join(process.cwd(), "content", "tracks", "primeiros-passos-programacao.json"), "utf8"),
    ) as { category: string; lessons: { slug: string; content_md: string }[]; exam: unknown[] };
    expect(file.category).toBe("tutorial");
    expect(file.exam).toHaveLength(5);
    for (const lesson of file.lessons) {
      expect(parseLessonExplainer(lesson.content_md), lesson.slug).not.toBeNull();
    }
  });
});
