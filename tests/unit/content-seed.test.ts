import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { contentTrackSchema, fromDatabaseRows, toDatabaseRows } from "../../content/schema.mjs";
import { loadContentTracks } from "../../scripts/seed-content.mjs";

const lesson = {
  slug: "ola-mundo",
  title: "Olá, mundo",
  language: "javascript",
  test_cases: [{ id: "t1", label: "imprime", expression: "saudar()", expected: "Olá" }],
};
const track = { slug: "js-basico", title: "JS básico", language: "javascript", lessons: [lesson] };

let dir: string | null = null;
function writeTracks(files: Record<string, unknown>): string {
  dir = mkdtempSync(join(tmpdir(), "codit-content-"));
  for (const [name, value] of Object.entries(files)) {
    writeFileSync(join(dir, name), typeof value === "string" ? value : JSON.stringify(value));
  }
  return dir;
}

afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = null;
});

describe("conteúdo versionado (DB-02)", () => {
  it("aplica padrões e numera as lições pela posição", () => {
    const parsed = contentTrackSchema.parse(track);
    const rows = toDatabaseRows(parsed);
    expect(rows.track).toMatchObject({ slug: "js-basico", is_published: true, order_index: 0 });
    expect(rows.track).not.toHaveProperty("lessons");
    expect(rows.lessons[0]).toMatchObject({ slug: "ola-mundo", order_index: 1, xp_reward: 20, hints: [] });
  });

  it("exige teste em toda lição e recusa slug repetido", () => {
    expect(contentTrackSchema.safeParse({ ...track, lessons: [{ ...lesson, test_cases: [] }] }).success).toBe(false);
    expect(contentTrackSchema.safeParse({ ...track, lessons: [lesson, lesson] }).success).toBe(false);
    // Formato antigo: testes em assertions_json também valem.
    const legacy = { ...lesson, test_cases: [], assertions_json: [{ id: "a", label: "x", expression: "1 == 1" }] };
    expect(contentTrackSchema.safeParse({ ...track, lessons: [legacy] }).success).toBe(true);
  });

  it("valida arquivos, nome igual ao slug e lição em uma trilha só", () => {
    const result = loadContentTracks(
      writeTracks({
        "js-basico.json": track,
        "nome-errado.json": { ...track, slug: "outra" },
        "copia.json": { ...track, slug: "copia" },
        "quebrado.json": "{",
      }),
    );
    expect(result.tracks.map((item) => item.slug)).toEqual(["copia", "js-basico"]);
    expect(result.errors.join("\n")).toMatch(/nome-errado\.json: o nome do arquivo deve ser outra\.json/);
    expect(result.errors.join("\n")).toMatch(/quebrado\.json: JSON inválido/);
    expect(result.errors.join("\n")).toMatch(/lição ola-mundo aparece em copia e js-basico/);
  });

  it("mini prova: 5 questões com resposta válida, viram linhas numeradas", () => {
    const question = { prompt: "Quanto é 1 + 1?", options: ["1", "2"], answer: 1, explanation: "Soma." };
    const exam = Array.from({ length: 5 }, (_, index) => ({ ...question, prompt: `${question.prompt} ${index}` }));
    const rows = toDatabaseRows(contentTrackSchema.parse({ ...track, exam }));
    expect(rows.exam).toHaveLength(5);
    expect(rows.exam[0]).toMatchObject({ position: 1, correct_index: 1, options: ["1", "2"], is_published: true });
    expect(contentTrackSchema.safeParse({ ...track, exam: exam.slice(0, 4) }).success).toBe(false);
    expect(contentTrackSchema.safeParse({ ...track, exam: [{ ...question, answer: 2 }, ...exam.slice(1)] }).success).toBe(false);
    expect(contentTrackSchema.safeParse({ ...track, exam: [{ ...question, options: ["1", "1"] }, ...exam.slice(1)] }).success).toBe(false);
  });

  it("exige a mini prova nas trilhas publicadas e um tutorial só", () => {
    const result = loadContentTracks(
      writeTracks({
        "js-basico.json": track,
        "tutorial-a.json": { ...track, slug: "tutorial-a", category: "tutorial", lessons: [{ ...lesson, slug: "a" }] },
        "tutorial-b.json": { ...track, slug: "tutorial-b", category: "tutorial", lessons: [{ ...lesson, slug: "b" }] },
      }),
    );
    const errors = result.errors.join("\n");
    expect(errors).toMatch(/js-basico: falta a mini prova/);
    expect(errors).toMatch(/só pode haver uma trilha tutorial: tutorial-a, tutorial-b/);
  });

  it("exporta linhas do banco no formato de arquivo, em ordem", () => {
    const file = fromDatabaseRows(
      { ...contentTrackSchema.parse(track), id: "uuid", description: null, created_at: "x" },
      [
        { ...contentTrackSchema.parse(track).lessons[0], slug: "b", order_index: 2, id: "2" },
        { ...contentTrackSchema.parse(track).lessons[0], slug: "a", order_index: 1, id: "1" },
      ],
    );
    expect(file.description).toBe("");
    expect(file).not.toHaveProperty("id");
    expect(file.lessons.map((item) => item.slug)).toEqual(["a", "b"]);
    expect(contentTrackSchema.safeParse(file).success).toBe(true);
  });
});
