import { describe, expect, it } from "vitest";

import {
  applyMention,
  findMentionQuery,
  splitMentions,
} from "@/components/messaging/workspace/mentions";

describe("findMentionQuery", () => {
  it("detecta o @ em digitação logo antes do cursor", () => {
    expect(findMentionQuery("oi @ma", 6)).toEqual({ start: 3, query: "ma" });
    expect(findMentionQuery("@", 1)).toEqual({ start: 0, query: "" });
  });

  it("ignora e-mails e @ no meio de palavras", () => {
    expect(findMentionQuery("a@b", 3)).toBeNull();
    expect(findMentionQuery("sem mencao", 5)).toBeNull();
    expect(findMentionQuery("oi @ana tchau", 13)).toBeNull();
  });
});

describe("applyMention", () => {
  it("substitui a consulta pelo @username com espaço e posiciona o cursor", () => {
    const result = applyMention("oi @ma", { start: 3, query: "ma" }, 6, "maria");
    expect(result).toEqual({ text: "oi @maria ", caret: 10 });
  });

  it("preserva o texto depois do cursor", () => {
    const result = applyMention("@ma final", { start: 0, query: "ma" }, 3, "maria");
    expect(result.text).toBe("@maria  final");
  });
});

describe("splitMentions", () => {
  const names = new Set(["maria", "joao"]);

  it("destaca somente participantes conhecidos", () => {
    expect(splitMentions("oi @maria e @fulano", names)).toEqual([
      { text: "oi ", isMention: false },
      { text: "@maria", isMention: true },
      { text: " e @fulano", isMention: false },
    ]);
  });

  it("aceita pontuação final e ignora e-mails", () => {
    expect(splitMentions("@joao.", names)[0]).toEqual({ text: "@joao", isMention: true });
    expect(splitMentions("a@maria", names)).toEqual([{ text: "a@maria", isMention: false }]);
  });

  it("devolve o texto inteiro sem participantes", () => {
    expect(splitMentions("@maria", new Set())).toEqual([{ text: "@maria", isMention: false }]);
  });
});
