import { describe, expect, it } from "vitest";
import type { ClassroomWeeklySummaryRpcResult } from "@/lib/supabase/database.types";
import {
  buildWeeklySummaryText,
  weeklySummarySchema,
} from "@/modules/classroom/classroom-weekly-summary";
import { translate } from "@/modules/i18n/i18n-service";

const base: ClassroomWeeklySummaryRpcResult = {
  classroom_id: "11111111-1111-4111-8111-111111111111",
  classroom_name: "Lógica 2026",
  window_start: "2026-12-04T12:00:00Z",
  window_end: "2026-12-11T12:00:00Z",
  has_scope: true,
  total_students: 12,
  active_students: 8,
  active_students_prev: 6,
  lessons_completed: 31,
  lessons_completed_prev: 20,
  inactive_students: [
    { user_id: "u1", username: "ana", full_name: "Ana", last_activity: null },
    { user_id: "u2", username: "bob", full_name: null, last_activity: "2026-11-20T10:00:00Z" },
  ],
  hardest_lessons: [
    {
      lesson_id: "l1",
      title: "Laços de repetição",
      failed_attempts: 7,
      students: 4,
      top_case_label: "soma de pares",
      top_case_failures: 5,
    },
  ],
  highlights: [
    { user_id: "u3", username: "carla", full_name: null, completed: 9, completed_prev: 4 },
  ],
};

const t = (key: Parameters<typeof translate>[1], params?: Record<string, string | number>) =>
  translate("pt-BR", key, params);
const formatDate = (value: Date | string | number) =>
  new Date(value).toISOString().slice(8, 10) + "/" + new Date(value).toISOString().slice(5, 7);

describe("texto do resumo semanal", () => {
  it("cobre ativos, lições, dificuldades, parados e destaques", () => {
    const text = buildWeeklySummaryText(base, t, formatDate);
    expect(text).toContain("Lógica 2026");
    expect(text).toContain("04/12");
    expect(text).toContain("8 de 12");
    expect(text).toContain("31");
    expect(text).toContain("Laços de repetição");
    expect(text).toContain("soma de pares");
    expect(text).toContain("@ana");
    expect(text).toContain("@bob");
    expect(text).toContain("@carla");
  });

  it("não usa e-mail nem inventa listas vazias", () => {
    const text = buildWeeklySummaryText(
      { ...base, inactive_students: [], hardest_lessons: [], highlights: [] },
      t,
      formatDate,
    );
    expect(text).not.toContain("@ana");
    expect(text).not.toContain("Laços");
    expect(text).toContain("Ninguém parado");
  });

  it("limita a lista de parados e conta o resto", () => {
    const many = Array.from({ length: 14 }, (_, i) => ({
      user_id: `u${i}`,
      username: `aluno${i}`,
      full_name: null,
      last_activity: null,
    }));
    const text = buildWeeklySummaryText({ ...base, inactive_students: many }, t, formatDate);
    expect(text).toContain("@aluno0");
    expect(text).not.toContain("@aluno13");
    expect(text).toContain("mais 4");
  });

  it("avisa quando a turma não tem trilha atribuída", () => {
    const text = buildWeeklySummaryText({ ...base, has_scope: false }, t, formatDate);
    expect(text).toContain("sem trilha");
  });
});

describe("schema do resumo", () => {
  it("aceita o JSON da RPC e rejeita lixo", () => {
    expect(weeklySummarySchema.safeParse(base).success).toBe(true);
    expect(weeklySummarySchema.safeParse({ ...base, total_students: "x" }).success).toBe(false);
  });
});
