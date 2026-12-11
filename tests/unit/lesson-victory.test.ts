import { describe, expect, it } from "vitest";
import {
  buildLessonShareText,
  buildTrackSegments,
  formatVictoryTime,
} from "@/modules/learning/lesson-victory";

describe("formatVictoryTime", () => {
  it("formata minutos e segundos com zero à esquerda", () => {
    expect(formatVictoryTime(83_000, null).current).toBe("1:23");
    expect(formatVictoryTime(5_400, null).current).toBe("0:05");
  });

  it("acima de uma hora mostra horas", () => {
    expect(formatVictoryTime(3_725_000, null).current).toBe("1:02:05");
  });

  it("sem tempo anterior a primeira aprovação é o recorde", () => {
    const result = formatVictoryTime(60_000, null);
    expect(result.best).toBeNull();
    expect(result.isRecord).toBe(true);
    expect(result.deltaMs).toBeNull();
  });

  it("mais rápido que o anterior é recorde e informa a diferença", () => {
    const result = formatVictoryTime(50_000, 80_000);
    expect(result.isRecord).toBe(true);
    expect(result.best).toBe("1:20");
    expect(result.deltaMs).toBe(-30_000);
    expect(result.delta).toBe("-0:30");
  });

  it("mais lento que o anterior não é recorde", () => {
    const result = formatVictoryTime(95_000, 80_000);
    expect(result.isRecord).toBe(false);
    expect(result.delta).toBe("+0:15");
  });

  it("empate não conta como recorde novo", () => {
    expect(formatVictoryTime(80_000, 80_000).isRecord).toBe(false);
  });

  it("valores inválidos viram zero e o anterior inválido é ignorado", () => {
    const result = formatVictoryTime(Number.NaN, -10);
    expect(result.current).toBe("0:00");
    expect(result.best).toBeNull();
  });
});

describe("buildTrackSegments", () => {
  const siblings = [
    { lesson: { id: "a" }, status: "completed" as const },
    { lesson: { id: "b" }, status: "in_progress" as const },
    { lesson: { id: "c" }, status: "not_started" as const },
  ];

  it("marca a lição atual como concluída e informa a posição", () => {
    const result = buildTrackSegments(siblings, "b");
    expect(result.position).toBe(2);
    expect(result.total).toBe(3);
    expect(result.segments.map((s) => s.state)).toEqual(["done", "current", "todo"]);
    expect(result.completed).toBe(2);
  });

  it("lição fora da lista não quebra", () => {
    const result = buildTrackSegments(siblings, "zzz");
    expect(result.position).toBe(0);
    expect(result.completed).toBe(1);
  });
});

describe("buildLessonShareText", () => {
  it("monta texto e link da lição", () => {
    const share = buildLessonShareText({
      lessonTitle: "Soma",
      slug: "soma vetores",
      passedCount: 4,
      origin: "https://codit.app",
    });
    expect(share.url).toBe("https://codit.app/trilhas/licao?slug=soma%20vetores");
    expect(share.text).toContain("Soma");
    expect(share.text).toContain("4");
  });
});
