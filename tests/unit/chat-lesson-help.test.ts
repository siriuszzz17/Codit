import { describe, expect, it } from "vitest";
import {
  buildLessonHelpHref,
  lessonHelpMetadataSchema,
  parseLessonHelpMetadata,
} from "@/modules/messaging/messaging-schemas";

const valid = {
  kind: "lesson_help",
  lessonSlug: "variaveis-1",
  lessonTitle: "Variáveis",
  passed: 1,
  total: 3,
  language: "python",
};

describe("lessonHelpMetadataSchema", () => {
  it("aceita metadata válido", () => {
    expect(lessonHelpMetadataSchema.safeParse(valid).success).toBe(true);
  });

  it("recusa slug com caracteres perigosos e aprovados acima do total", () => {
    expect(parseLessonHelpMetadata({ ...valid, lessonSlug: "../x?y=1" })).toBeNull();
    expect(parseLessonHelpMetadata({ ...valid, passed: 4 })).toBeNull();
    expect(parseLessonHelpMetadata({ ...valid, kind: "other" })).toBeNull();
    expect(parseLessonHelpMetadata(null)).toBeNull();
  });
});

describe("buildLessonHelpHref", () => {
  it("monta a URL da lição com o id da mensagem", () => {
    expect(buildLessonHelpHref("variaveis-1", "abc-123")).toBe(
      "/trilhas/licao?slug=variaveis-1&ajuda=abc-123",
    );
  });
  it("omite ajuda sem mensagem", () => {
    expect(buildLessonHelpHref("variaveis-1")).toBe("/trilhas/licao?slug=variaveis-1");
  });
});
