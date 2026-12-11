import { describe, expect, it } from "vitest";
import {
  advancePairStreak,
  effectivePairStreak,
  type PairStreakState,
} from "@/modules/gamification/pair-streak";

const base: PairStreakState = {
  currentStreak: 0,
  bestStreak: 0,
  lastBothDate: null,
};

describe("advancePairStreak (espelho de _advance_streak_pairs)", () => {
  it("começa em 1 quando os dois estudam no mesmo dia pela primeira vez", () => {
    const result = advancePairStreak(base, "2026-12-10", "2026-12-10");
    expect(result.state).toEqual({
      currentStreak: 1,
      bestStreak: 1,
      lastBothDate: "2026-12-10",
    });
    expect(result.notifyPartner).toBe(false);
  });

  it("soma 1 quando o último dia dos dois foi ontem", () => {
    const result = advancePairStreak(
      { currentStreak: 4, bestStreak: 6, lastBothDate: "2026-12-09" },
      "2026-12-10",
      "2026-12-10",
    );
    expect(result.state.currentStreak).toBe(5);
    expect(result.state.bestStreak).toBe(6);
  });

  it("atualiza o recorde quando passa dele", () => {
    const result = advancePairStreak(
      { currentStreak: 6, bestStreak: 6, lastBothDate: "2026-12-09" },
      "2026-12-10",
      "2026-12-10",
    );
    expect(result.state.bestStreak).toBe(7);
  });

  it("recomeça em 1 se um dia passou sem os dois", () => {
    const result = advancePairStreak(
      { currentStreak: 9, bestStreak: 9, lastBothDate: "2026-12-07" },
      "2026-12-10",
      "2026-12-10",
    );
    expect(result.state.currentStreak).toBe(1);
    expect(result.state.bestStreak).toBe(9);
  });

  it("não conta duas vezes no mesmo dia", () => {
    const state = { currentStreak: 3, bestStreak: 3, lastBothDate: "2026-12-10" };
    const result = advancePairStreak(state, "2026-12-10", "2026-12-10");
    expect(result.state).toEqual(state);
  });

  it("avisa o parceiro quando só você estudou e mantém a sequência viva de ontem", () => {
    const state = { currentStreak: 3, bestStreak: 5, lastBothDate: "2026-12-09" };
    const result = advancePairStreak(state, "2026-12-10", "2026-12-09");
    expect(result.notifyPartner).toBe(true);
    expect(result.state).toEqual(state);
  });

  it("zera ao estudar sozinho depois de um dia sem os dois", () => {
    const result = advancePairStreak(
      { currentStreak: 3, bestStreak: 5, lastBothDate: "2026-12-08" },
      "2026-12-10",
      null,
    );
    expect(result.state.currentStreak).toBe(0);
    expect(result.state.bestStreak).toBe(5);
    expect(result.notifyPartner).toBe(true);
  });
});

describe("effectivePairStreak (leitura em list_my_streak_pairs)", () => {
  it("mostra a sequência se o último dia dos dois foi hoje ou ontem", () => {
    const state = { currentStreak: 4, bestStreak: 4, lastBothDate: "2026-12-09" };
    expect(effectivePairStreak(state, "2026-12-10")).toBe(4);
    expect(effectivePairStreak({ ...state, lastBothDate: "2026-12-10" }, "2026-12-10")).toBe(4);
  });

  it("mostra zero quando passou um dia inteiro sem os dois", () => {
    expect(
      effectivePairStreak(
        { currentStreak: 4, bestStreak: 4, lastBothDate: "2026-12-08" },
        "2026-12-10",
      ),
    ).toBe(0);
    expect(effectivePairStreak(base, "2026-12-10")).toBe(0);
  });
});
