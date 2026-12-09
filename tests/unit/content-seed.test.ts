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
