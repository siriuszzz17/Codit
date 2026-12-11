import { describe, expect, it } from "vitest";

import {
  LIVE_QUIZ_CODE_ALPHABET,
  LIVE_QUIZ_TIME_LIMIT_SECONDS,
  computeLiveQuizPoints,
  computeRemainingMs,
  distributionPercentages,
  generateJoinCode,
  isAnswerInTime,
  isValidJoinCode,
  normalizeJoinCode,
  transitionLiveQuiz,
  type LiveQuizMachineState,
} from "@/modules/live-quiz/live-quiz-logic";

function sequence(values: number[]) {
  let index = 0;
  return () => values[index++ % values.length] ?? 0;
}

describe("código de entrada", () => {
  it("não tem caracteres ambíguos", () => {
    for (const char of ["0", "O", "1", "I", "L"]) {
      expect(LIVE_QUIZ_CODE_ALPHABET).not.toContain(char);
    }
    expect(new Set(LIVE_QUIZ_CODE_ALPHABET).size).toBe(LIVE_QUIZ_CODE_ALPHABET.length);
  });

  it("gera 6 caracteres do alfabeto", () => {
    for (let i = 0; i < 200; i += 1) {
      const code = generateJoinCode();
      expect(code).toHaveLength(6);
      expect(isValidJoinCode(code)).toBe(true);
    }
  });

  it("usa a fonte de aleatoriedade (limites inclusivos)", () => {
    expect(generateJoinCode(sequence([0]))).toBe("AAAAAA");
    expect(generateJoinCode(sequence([0.999999]))).toBe("999999");
  });

  it("normaliza o que a pessoa digita", () => {
    expect(normalizeJoinCode(" abc-d2e ")).toBe("ABCD2E");
    expect(isValidJoinCode(normalizeJoinCode("hj k 2m9"))).toBe(true);
  });

  it("recusa tamanho errado e caracteres ambíguos", () => {
    expect(isValidJoinCode("ABCDE")).toBe(false);
    expect(isValidJoinCode("ABCDEFG")).toBe(false);
    expect(isValidJoinCode("ABCDE0")).toBe(false);
    expect(isValidJoinCode("ABCDEI")).toBe(false);
  });
});

describe("pontuação", () => {
  it("resposta errada vale 0", () => {
    expect(computeLiveQuizPoints(false, 0)).toBe(0);
  });

  it("resposta certa vai de 1000 (na hora) a 500 (no fim do tempo)", () => {
    expect(computeLiveQuizPoints(true, 0)).toBe(1000);
    expect(computeLiveQuizPoints(true, 10)).toBe(750);
    expect(computeLiveQuizPoints(true, 20)).toBe(500);
  });

  it("limita o tempo a [0, 20] s como o SQL", () => {
    expect(computeLiveQuizPoints(true, -3)).toBe(1000);
    expect(computeLiveQuizPoints(true, 20.8)).toBe(500);
    expect(computeLiveQuizPoints(true, 1.3)).toBe(968);
  });

  it("aceita resposta até 1 s depois do limite (latência)", () => {
    expect(isAnswerInTime(LIVE_QUIZ_TIME_LIMIT_SECONDS)).toBe(true);
    expect(isAnswerInTime(21)).toBe(true);
    expect(isAnswerInTime(21.01)).toBe(false);
  });
});

describe("contagem regressiva", () => {
  it("corrige a diferença de relógio com a hora do servidor", () => {
    const remaining = computeRemainingMs({
      questionStartedAt: "2026-12-10T12:00:00.000Z",
      serverNow: "2026-12-10T12:00:05.000Z",
      receivedAt: 1_000_000,
      now: 1_002_000,
      limitSeconds: 20,
    });
    expect(remaining).toBe(13_000);
  });

  it("nunca fica negativa e trata ausência de início", () => {
    expect(
      computeRemainingMs({
        questionStartedAt: "2026-12-10T12:00:00.000Z",
        serverNow: "2026-12-10T12:01:00.000Z",
        receivedAt: 0,
        now: 0,
        limitSeconds: 20,
      }),
    ).toBe(0);
    expect(
      computeRemainingMs({
        questionStartedAt: null,
        serverNow: "2026-12-10T12:00:00.000Z",
        receivedAt: 0,
        now: 0,
        limitSeconds: 20,
      }),
    ).toBe(0);
  });
});

describe("máquina de estados (espelho das RPCs)", () => {
  const lobby: LiveQuizMachineState = {
    status: "lobby",
    currentIndex: -1,
    questionCount: 2,
    playerCount: 1,
  };

  it("start: lobby com jogadores abre a primeira pergunta", () => {
    expect(transitionLiveQuiz(lobby, "start")).toEqual({
      ok: true,
      state: { ...lobby, status: "question", currentIndex: 0 },
    });
  });

  it("start: exige ao menos um jogador e só vale no lobby", () => {
    expect(transitionLiveQuiz({ ...lobby, playerCount: 0 }, "start")).toEqual({
      ok: false,
      error: "no_players",
    });
    expect(
      transitionLiveQuiz({ ...lobby, status: "question", currentIndex: 0 }, "start"),
    ).toEqual({ ok: false, error: "already_started" });
  });

  it("reveal: question vira reveal; repetir é idempotente", () => {
    const question = { ...lobby, status: "question" as const, currentIndex: 0 };
    const revealed = transitionLiveQuiz(question, "reveal");
    expect(revealed).toEqual({ ok: true, state: { ...question, status: "reveal" } });
    if (!revealed.ok) throw new Error("unreachable");
    expect(transitionLiveQuiz(revealed.state, "reveal")).toEqual(revealed);
    expect(transitionLiveQuiz(lobby, "reveal")).toEqual({ ok: false, error: "no_open_question" });
  });

  it("next: avança a pergunta e encerra depois da última", () => {
    const firstReveal = { ...lobby, status: "reveal" as const, currentIndex: 0 };
    expect(transitionLiveQuiz(firstReveal, "next")).toEqual({
      ok: true,
      state: { ...firstReveal, status: "question", currentIndex: 1 },
    });
    const lastReveal = { ...lobby, status: "reveal" as const, currentIndex: 1 };
    expect(transitionLiveQuiz(lastReveal, "next")).toEqual({
      ok: true,
      state: { ...lastReveal, status: "finished" },
    });
  });

  it("next: só depois de revelar", () => {
    expect(
      transitionLiveQuiz({ ...lobby, status: "question", currentIndex: 0 }, "next"),
    ).toEqual({ ok: false, error: "reveal_first" });
  });

  it("end: encerra de qualquer estado", () => {
    for (const status of ["lobby", "question", "reveal", "finished"] as const) {
      const result = transitionLiveQuiz({ ...lobby, status }, "end");
      expect(result.ok && result.state.status).toBe("finished");
    }
  });
});

describe("distribuição", () => {
  it("converte contagens em porcentagens inteiras", () => {
    expect(distributionPercentages([1, 3, 0, 0])).toEqual([25, 75, 0, 0]);
    expect(distributionPercentages([0, 0])).toEqual([0, 0]);
  });
});
