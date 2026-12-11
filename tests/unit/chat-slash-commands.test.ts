import { describe, expect, it } from "vitest";
import {
  filterSlashCommands,
  findSlashQuery,
  type SlashCommandDef,
} from "@/modules/messaging/slash-commands";
import { parseLessonHelpMetadata } from "@/modules/messaging/messaging-schemas";

const defs: SlashCommandDef[] = [
  { id: "code", name: "codigo", dmOnly: false },
  { id: "help", name: "ajuda", dmOnly: false },
  { id: "duel", name: "duelo", dmOnly: true },
  { id: "project", name: "projeto", dmOnly: false },
];

describe("findSlashQuery", () => {
  it("detecta a barra no início do texto", () => {
    expect(findSlashQuery("/", 1)).toEqual({ query: "" });
    expect(findSlashQuery("/du", 3)).toEqual({ query: "du" });
  });
  it("ignora barra no meio, espaço depois do comando e URLs", () => {
    expect(findSlashQuery("oi /du", 6)).toBeNull();
    expect(findSlashQuery("/duelo alguem", 13)).toBeNull();
    expect(findSlashQuery("//x", 3)).toBeNull();
    expect(findSlashQuery("texto", 5)).toBeNull();
  });
});

describe("filterSlashCommands", () => {
  it("filtra por prefixo, sem acento e sem maiúsculas", () => {
    expect(filterSlashCommands(defs, "PRO", true).map((c) => c.id)).toEqual(["project"]);
    expect(filterSlashCommands(defs, "", true)).toHaveLength(4);
  });
  it("esconde /duelo fora de conversa direta", () => {
    expect(filterSlashCommands(defs, "", false).map((c) => c.id)).not.toContain("duel");
    expect(filterSlashCommands(defs, "du", false)).toEqual([]);
  });
});

describe("pedido de ajuda sem contagem de testes", () => {
  it("aceita passed/total ausentes", () => {
    expect(
      parseLessonHelpMetadata({
        kind: "lesson_help",
        lessonSlug: "loops-1",
        lessonTitle: "Loops",
        language: "python",
      }),
    ).not.toBeNull();
  });
});
