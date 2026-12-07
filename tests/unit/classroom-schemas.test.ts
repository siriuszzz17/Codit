import { describe, expect, it } from "vitest";

import {
  classroomInviteCodeSchema,
  classroomNameSchema,
  buildProgressCsv,
  computeProgressPercent,
  describeDueDate,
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
    expect(
      computeProgressPercent({ completed_lessons: 0, total_lessons: 0 }),
    ).toBe(0);
    expect(
      computeProgressPercent({ completed_lessons: 1, total_lessons: 3 }),
    ).toBe(33);
    expect(
      computeProgressPercent({ completed_lessons: 5, total_lessons: 4 }),
    ).toBe(100);
  });
});

describe("buildProgressCsv", () => {
  const headers = {
    username: "Usuário",
    name: "Nome",
    completed: "Concluídas",
    total: "Total",
    percent: "%",
    lastActivity: "Última atividade",
  };

  it("gera cabeçalho, BOM e linhas com percentual", () => {
    const csv = buildProgressCsv(
      [
        {
          user_id: "u1",
          username: "ana",
          full_name: "Ana Lima",
          completed_lessons: 1,
          total_lessons: 4,
          last_activity: "2026-12-01T10:00:00Z",
        },
      ],
      headers,
    );
    expect(csv.startsWith("﻿Usuário;Nome")).toBe(true);
    expect(csv).toContain("@ana;Ana Lima;1;4;25;2026-12-01");
  });

  it("neutraliza fórmulas e escapa separadores", () => {
    const csv = buildProgressCsv(
      [
        {
          user_id: "u1",
          username: "x",
          full_name: "=HYPERLINK(1;2)",
          completed_lessons: 0,
          total_lessons: 0,
          last_activity: null,
        },
      ],
      headers,
    );
    expect(csv).toContain(`"'=HYPERLINK(1;2)"`);
  });
});

describe("describeDueDate", () => {
  const now = new Date(2026, 11, 6, 15, 0, 0);
  it("classifica prazos", () => {
    expect(describeDueDate("2026-12-05", now)).toEqual({
      status: "overdue",
      days: -1,
    });
    expect(describeDueDate("2026-12-06", now)).toEqual({
      status: "today",
      days: 0,
    });
    expect(describeDueDate("2026-12-09", now)).toEqual({
      status: "soon",
      days: 3,
    });
    expect(describeDueDate("2026-12-20", now).status).toBe("later");
  });
});
