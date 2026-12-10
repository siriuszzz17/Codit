import { describe, expect, it } from "vitest";
import type { TrackUnlockStateRow } from "@/lib/supabase/database.types";
import {
  buildGuestUnlockMap,
  listUnlockingTracks,
  previousDifficulty,
  resolveTrackUnlock,
  sortTutorialFirst,
  toTrackUnlockMap,
} from "@/modules/learning/track-unlock";
import {
  buildExamPath,
  secondsUntilRetry,
} from "@/modules/learning/track-exam-service";

type Difficulty = "beginner" | "intermediate" | "advanced";
const track = (id: string, language: string, difficulty: Difficulty, category = "programming", classroom_id: string | null = null) => ({
  id,
  language,
  difficulty,
  category,
  classroom_id,
});

const tracks = [
  track("tutorial", "python", "beginner", "tutorial"),
  track("py-1", "python", "beginner"),
  track("py-1b", "python", "beginner"),
  track("py-2", "python", "intermediate"),
  track("py-3", "python", "advanced"),
  track("js-1", "javascript", "beginner"),
  track("js-2", "javascript", "intermediate"),
  track("sql-3", "sql", "advanced"),
  track("turma", "python", "advanced", "programming", "classroom-1"),
];

describe("desbloqueio de trilhas por etapa", () => {
  it("nível anterior: avançado pede intermediário, intermediário pede iniciante", () => {
    expect(previousDifficulty("advanced")).toBe("intermediate");
    expect(previousDifficulty("intermediate")).toBe("beginner");
    expect(previousDifficulty("beginner")).toBeNull();
  });

  it("só trilhas da mesma linguagem e do nível anterior liberam (sem tutorial nem turma)", () => {
    const python2 = tracks.find((item) => item.id === "py-2")!;
    expect(listUnlockingTracks(python2, tracks).map((item) => item.id)).toEqual(["py-1", "py-1b"]);
    const js2 = tracks.find((item) => item.id === "js-2")!;
    expect(listUnlockingTracks(js2, tracks).map((item) => item.id)).toEqual(["js-1"]);
    const python1 = tracks.find((item) => item.id === "py-1")!;
    expect(listUnlockingTracks(python1, tracks)).toEqual([]);
    // Sem intermediária, a avançada pede uma iniciante da mesma linguagem.
    const goAdvanced = track("go-3", "go", "advanced");
    const goBeginner = track("go-1", "go", "beginner");
    expect(listUnlockingTracks(goAdvanced, [goAdvanced, goBeginner]).map((item) => item.id)).toEqual(["go-1"]);
  });

  it("visitante: só o tutorial (e trilhas de turma) abrem", () => {
    const map = buildGuestUnlockMap(tracks);
    expect(resolveTrackUnlock(map, "tutorial").isUnlocked).toBe(true);
    expect(resolveTrackUnlock(map, "turma").isUnlocked).toBe(true);
    expect(resolveTrackUnlock(map, "py-1")).toMatchObject({ isUnlocked: false, lockReason: "tutorial" });
    expect(resolveTrackUnlock(map, "js-2")).toMatchObject({ isUnlocked: false, lockReason: "previous_level" });
    // Só existe SQL avançado: sem nível abaixo, vale o tutorial.
    expect(resolveTrackUnlock(map, "sql-3")).toMatchObject({ isUnlocked: false, lockReason: "tutorial" });
  });

  it("sem tutorial publicado, as iniciantes abrem direto", () => {
    const map = buildGuestUnlockMap(tracks.filter((item) => item.category !== "tutorial"));
    expect(resolveTrackUnlock(map, "py-1").isUnlocked).toBe(true);
    expect(resolveTrackUnlock(map, "py-2").isUnlocked).toBe(false);
    expect(resolveTrackUnlock(map, "sql-3").isUnlocked).toBe(true);
  });

  it("converte as linhas da RPC e cai em aberto quando não há mapa", () => {
    const rows: TrackUnlockStateRow[] = [
      {
        track_id: "py-2",
        is_unlocked: false,
        lock_reason: "previous_level",
        lessons_total: 10,
        lessons_completed: 0,
        exam_question_count: 5,
        exam_passed: false,
        exam_best_score: null,
        is_completed: false,
      },
      {
        track_id: "py-1",
        is_unlocked: true,
        lock_reason: null,
        lessons_total: 10,
        lessons_completed: 10,
        exam_question_count: 5,
        exam_passed: true,
        exam_best_score: 5,
        is_completed: true,
      },
    ];
    const map = toTrackUnlockMap(rows);
    expect(resolveTrackUnlock(map, "py-2")).toMatchObject({ isUnlocked: false, lockReason: "previous_level", examQuestionCount: 5 });
    expect(resolveTrackUnlock(map, "py-1")).toMatchObject({ isUnlocked: true, lockReason: null, examPassed: true, isCompleted: true });
    expect(resolveTrackUnlock(null, "qualquer").isUnlocked).toBe(true);
    expect(resolveTrackUnlock(map, "desconhecida").isUnlocked).toBe(true);
  });

  it("põe o tutorial no topo sem mudar a ordem do resto", () => {
    const items = [{ track: { id: "a", category: "programming" } }, { track: { id: "t", category: "tutorial" } }, { track: { id: "b", category: "programming" } }];
    expect(sortTutorialFirst(items).map((item) => item.track.id)).toEqual(["t", "a", "b"]);
  });
});

describe("mini prova", () => {
  it("conta os segundos até poder tentar de novo", () => {
    const now = Date.parse("2026-12-10T12:00:00Z");
    expect(secondsUntilRetry(null, now)).toBe(0);
    expect(secondsUntilRetry("2026-12-10T12:00:45Z", now)).toBe(45);
    expect(secondsUntilRetry("2026-12-10T11:59:00Z", now)).toBe(0);
    expect(secondsUntilRetry("data inválida", now)).toBe(0);
  });

  it("monta o caminho da prova com o slug codificado", () => {
    expect(buildExamPath("python-fundamentos")).toBe("/trilhas/prova?trilha=python-fundamentos");
    expect(buildExamPath("a b")).toBe("/trilhas/prova?trilha=a%20b");
  });
});
