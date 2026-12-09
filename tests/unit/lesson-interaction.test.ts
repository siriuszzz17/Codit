import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  buildPlaygroundExpression,
  composeBlocksCode,
  composeOrderCode,
  hasEmptyBlocks,
  lessonInteractionSchema,
  parseLessonInteraction,
  resolveInteractiveCode,
  restoreBlocksPlacement,
  restoreOrder,
  shuffledOrder,
  splitTemplateLines,
  stripLessonInteraction,
  toLanguageLiteral,
  toSceneProbe,
} from "@/modules/learning/lesson-interaction";
import { parseLessonMarkdown } from "@/modules/learning/lesson-markdown";

const TEMPLATE = "def tem_luz(a, b):\n    return {{0}} {{1}} {{2}}\n";
const CHIPS = ["a", "and", "b", "or"];

function fence(value: unknown): string {
  return `### Desafio\nTexto.\n\n\`\`\`codit-interaction\n${JSON.stringify(value)}\n\`\`\``;
}

describe("parseLessonInteraction", () => {
  it("lê o bloco e aplica os padrões", () => {
    const interaction = parseLessonInteraction(
      fence({ mode: "blocks", scene: { kind: "lamp" }, blocks: { template: TEMPLATE, chips: CHIPS } }),
    );
    expect(interaction?.mode).toBe("blocks");
    expect(interaction?.version).toBe(1);
    expect(interaction?.scene?.kind).toBe("lamp");
  });

  it("aceita o texto com \\n literal vindo do banco", () => {
    const raw = fence({ scene: { kind: "plant" } }).replace(/\n/g, "\\n");
    expect(parseLessonInteraction(raw)?.scene?.kind).toBe("plant");
  });

  it("devolve null sem bloco, com JSON quebrado ou configuração inválida", () => {
    expect(parseLessonInteraction("### Desafio\nsem cena")).toBeNull();
    expect(parseLessonInteraction("```codit-interaction\n{quebrado\n```")).toBeNull();
    expect(parseLessonInteraction(fence({ scene: { kind: "dragao" } }))).toBeNull();
    expect(parseLessonInteraction(fence({ mode: "blocks" }))).toBeNull();
    expect(
      parseLessonInteraction(fence({ mode: "blocks", blocks: { template: "x = {{1}}", chips: ["1"] } })),
    ).toBeNull();
  });

  it("recusa laboratório que cita controle inexistente", () => {
    const result = lessonInteractionSchema.safeParse({
      playground: {
        expression: "f({{x}}, {{y}})",
        controls: [{ type: "toggle", id: "x", label: "X" }],
      },
    });
    expect(result.success).toBe(false);
  });
});

describe("texto do enunciado", () => {
  it("o markdown e o tutor não mostram a configuração", () => {
    const md = fence({ scene: { kind: "lamp" } });
    expect(parseLessonMarkdown(md).some((block) => block.type === "code")).toBe(false);
    expect(stripLessonInteraction(md)).toBe("### Desafio\nTexto.");
  });
});

describe("blocos", () => {
  it("divide o template em linhas com lacunas", () => {
    expect(splitTemplateLines(TEMPLATE)[1]).toEqual([
      { type: "text", value: "    return " },
      { type: "slot", index: 0 },
      { type: "text", value: " " },
      { type: "slot", index: 1 },
      { type: "text", value: " " },
      { type: "slot", index: 2 },
    ]);
  });

  it("monta o código e recupera as escolhas salvas", () => {
    const code = composeBlocksCode(TEMPLATE, CHIPS, [0, 1, 2]);
    expect(code).toBe("def tem_luz(a, b):\n    return a and b\n");
    expect(restoreBlocksPlacement(TEMPLATE, CHIPS, code)).toEqual([0, 1, 2]);
    expect(composeBlocksCode(TEMPLATE, CHIPS, [0, null, 2])).toContain("a ___ b");
    expect(restoreBlocksPlacement(TEMPLATE, CHIPS, "print(1)")).toBeNull();
  });

  it("blocos repetidos usam índices diferentes", () => {
    const template = "f({{0}}, {{1}})";
    expect(restoreBlocksPlacement(template, ["x", "x"], "f(x, x)")).toEqual([0, 1]);
    expect(restoreBlocksPlacement(template, ["x", "y"], "f(x, x)")).toBeNull();
  });

  it("código inicial começa vazio e bloqueia a execução", () => {
    const interaction = parseLessonInteraction(fence({ mode: "blocks", blocks: { template: TEMPLATE, chips: CHIPS } }));
    const initial = resolveInteractiveCode(interaction, "slug", "qualquer coisa");
    expect(initial).toContain("___");
    expect(hasEmptyBlocks(interaction, initial)).toBe(true);
    expect(hasEmptyBlocks(interaction, composeBlocksCode(TEMPLATE, CHIPS, [2, 3, 0]))).toBe(false);
    expect(hasEmptyBlocks(null, "___")).toBe(false);
  });
});

describe("ordenar linhas", () => {
  const lines = ["def f():", "    x = 1", "    return x"];

  it("embaralha de forma estável e nunca na ordem certa", () => {
    const first = shuffledOrder(3, "licao");
    expect(shuffledOrder(3, "licao")).toEqual(first);
    expect([...first].sort()).toEqual([0, 1, 2]);
    expect(first).not.toEqual([0, 1, 2]);
    for (const seed of ["a", "b", "c", "d", "e", "f"]) {
      expect(shuffledOrder(2, seed)).toEqual([1, 0]);
    }
  });

  it("monta e recupera a ordem", () => {
    const code = composeOrderCode(lines, [2, 0, 1]);
    expect(code).toBe("    return x\ndef f():\n    x = 1\n");
    expect(restoreOrder(lines, code)).toEqual([2, 0, 1]);
    expect(restoreOrder(lines, "outra coisa")).toBeNull();
  });
});

describe("laboratório", () => {
  it("gera literais por linguagem", () => {
    expect(toLanguageLiteral(true, "python")).toBe("True");
    expect(toLanguageLiteral(false, "javascript")).toBe("false");
    expect(toLanguageLiteral(2.5, "python")).toBe("2.5");
    expect(toLanguageLiteral('diz "oi"', "python")).toBe('"diz \\"oi\\""');
    expect(buildPlaygroundExpression("f({{a}}, {{b}})", { a: true, b: "x" }, "python")).toBe('f(True, "x")');
  });

  it("interpreta o valor devolvido para a cena", () => {
    expect(toSceneProbe("true", "boolean")).toMatchObject({ on: true, level: 1, text: "true" });
    expect(toSceneProbe("false", "boolean").on).toBe(false);
    expect(toSceneProbe("50", "number", 200)).toMatchObject({ on: true, level: 0.25 });
    expect(toSceneProbe('"verde"', "text")).toMatchObject({ on: true, text: "verde" });
    expect(toSceneProbe('"falta pó"', "text", 100, ["café pronto"]).on).toBe(false);
    expect(toSceneProbe('"café pronto"', "text", 100, ["café pronto"]).on).toBe(true);
  });
});

describe("conteúdo versionado (content/tracks)", () => {
  const dir = join(process.cwd(), "content", "tracks");
  const lessons = readdirSync(dir)
    .filter((file) => file.endsWith(".json"))
    .flatMap((file) => {
      const track = JSON.parse(readFileSync(join(dir, file), "utf8")) as {
        slug: string;
        lessons: { slug: string; content_md: string; solution_code: string }[];
      };
      return track.lessons.map((lesson) => ({ track: track.slug, ...lesson }));
    });

  it.each(lessons.filter((lesson) => lesson.content_md.includes("```codit-interaction")).map((lesson) => [`${lesson.track}/${lesson.slug}`, lesson] as const))(
    "%s tem configuração válida e a solução cabe no editor",
    (_, lesson) => {
      const interaction = parseLessonInteraction(lesson.content_md);
      expect(interaction).not.toBeNull();
      if (interaction?.mode === "blocks" && interaction.blocks) {
        expect(
          restoreBlocksPlacement(interaction.blocks.template, interaction.blocks.chips, lesson.solution_code),
        ).not.toBeNull();
      }
      if (interaction?.mode === "order" && interaction.order) {
        expect(restoreOrder(interaction.order.lines, lesson.solution_code)).not.toBeNull();
      }
    },
  );
});
