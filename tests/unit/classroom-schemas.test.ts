import { describe, expect, it } from "vitest";

import {
  classroomInviteCodeSchema,
  classroomNameSchema,
  computeProgressPercent,
} from "@/modules/classroom/classroom-schemas";

describe("classroom schemas", () => {
  it("normaliza o código de convite para maiúsculas", () => {
    expect(classroomInviteCodeSchema.parse(" ab12cd34 ")).toBe("AB12CD34");
  });

  it("rejeita códigos com tamanho ou caracteres inválidos", () => {
    expect(classroomInviteCodeSchema.safeParse("ABC").success).toBe(false);
    expect(classroomInviteCodeSchema.safeParse("AB12CD3!").success).toBe(false);
  });

  it("valida o nome da turma", () => {
    expect(classroomNameSchema.safeParse("A").success).toBe(false);
    expect(classroomNameSchema.safeParse("  Turma 3A ").data).toBe("Turma 3A");
    expect(classroomNameSchema.safeParse("x".repeat(81)).success).toBe(false);
  });

  it("calcula o percentual de progresso sem dividir por zero", () => {
    expect(computeProgressPercent({ completed_lessons: 0, total_lessons: 0 })).toBe(0);
    expect(computeProgressPercent({ completed_lessons: 1, total_lessons: 3 })).toBe(33);
    expect(computeProgressPercent({ completed_lessons: 5, total_lessons: 4 })).toBe(100);
  });
});
