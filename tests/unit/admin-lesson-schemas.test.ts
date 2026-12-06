import { describe, expect, it } from "vitest";

import { adminLessonFormSchema } from "@/modules/admin/admin-lesson-schemas";

const base = {
  id: null,
  trackId: "7d6f0a4e-2c1b-4f0a-9d3e-1a2b3c4d5e6f",
  slug: "variaveis-e-saudacao",
  title: "Variáveis",
  summary: "Resumo",
  contentMd: "# Olá",
  starterCode: "",
  solutionCode: "",
  language: "javascript" as const,
  orderIndex: "1",
  xpReward: "50",
  estimatedMinutes: "10",
  hints: "",
  testCases: JSON.stringify([
    { id: "c1", label: "Saúda", expression: 'saudar("Ana")', expected: "Olá, Ana!" },
  ]),
  assertions: "",
  isPublished: false,
};

describe("adminLessonFormSchema", () => {
  it("aceita um formulário válido e converte números e JSON", () => {
    const parsed = adminLessonFormSchema.parse(base);
    expect(parsed.orderIndex).toBe(1);
    expect(parsed.xpReward).toBe(50);
    expect(parsed.testCases).toHaveLength(1);
    expect(parsed.hints).toEqual([]);
  });

  it("rejeita JSON inválido com mensagem específica", () => {
    const result = adminLessonFormSchema.safeParse({ ...base, testCases: "[" });
    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error?.issues)).toContain("Casos de teste");
  });

  it("rejeita XP fora da faixa e slug inválido", () => {
    expect(adminLessonFormSchema.safeParse({ ...base, xpReward: "0" }).success).toBe(false);
    expect(adminLessonFormSchema.safeParse({ ...base, slug: "Slug Inválido" }).success).toBe(false);
  });

  it("rejeita caso de teste sem expressão", () => {
    const bad = JSON.stringify([{ id: "c1", label: "x", expression: "", expected: 1 }]);
    expect(adminLessonFormSchema.safeParse({ ...base, testCases: bad }).success).toBe(false);
  });
});
