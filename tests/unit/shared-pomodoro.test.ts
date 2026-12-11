import { describe, expect, it } from "vitest";
import {
  computePomodoroView,
  createPomodoroState,
  formatPomodoroClock,
  isNewerPomodoro,
  normalizeRemotePomodoro,
  parsePomodoroEnvelope,
  POMODORO_PRESETS,
} from "@/modules/messaging/voice-call/shared-pomodoro";

const ME = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const MIN = 60_000;

describe("createPomodoroState", () => {
  it("começa sempre pelo foco do preset", () => {
    expect(createPomodoroState("25-5", ME, 1_000)).toEqual({
      phase: "focus",
      startedAt: 1_000,
      durationMs: 25 * MIN,
      by: ME,
      preset: "25-5",
    });
    expect(POMODORO_PRESETS["50-10"]).toEqual({ focusMs: 50 * MIN, breakMs: 10 * MIN });
  });
});

describe("computePomodoroView", () => {
  const state = createPomodoroState("25-5", ME, 0);

  it("no meio do foco", () => {
    expect(computePomodoroView(state, 10 * MIN)).toMatchObject({
      phase: "focus",
      remainingMs: 15 * MIN,
      phaseDurationMs: 25 * MIN,
      phaseIndex: 0,
    });
  });

  it("passa para a pausa sozinho quando o foco acaba", () => {
    expect(computePomodoroView(state, 25 * MIN)).toMatchObject({
      phase: "break",
      remainingMs: 5 * MIN,
      phaseIndex: 1,
    });
    expect(computePomodoroView(state, 27 * MIN).remainingMs).toBe(3 * MIN);
  });

  it("volta ao foco depois da pausa e continua em ciclos", () => {
    expect(computePomodoroView(state, 30 * MIN)).toMatchObject({ phase: "focus", phaseIndex: 2 });
    expect(computePomodoroView(state, 61 * MIN)).toMatchObject({
      phase: "focus",
      remainingMs: 24 * MIN,
      phaseIndex: 4,
    });
  });

  it("estado que começou numa pausa alterna a partir dela", () => {
    const fromBreak = { ...state, phase: "break" as const, durationMs: 5 * MIN };
    expect(computePomodoroView(fromBreak, 6 * MIN)).toMatchObject({
      phase: "focus",
      remainingMs: 24 * MIN,
      phaseIndex: 1,
    });
  });

  it("início no futuro (relógio adiantado) não passa da duração", () => {
    expect(computePomodoroView(state, -5_000)).toMatchObject({
      phase: "focus",
      remainingMs: 25 * MIN,
      phaseIndex: 0,
    });
  });
});

describe("normalizeRemotePomodoro", () => {
  const state = createPomodoroState("25-5", OTHER, 100_000);

  it("atraso de rede pequeno não mexe no início (relógios sincronizados)", () => {
    expect(normalizeRemotePomodoro(state, 100_000, 101_500)).toEqual(state);
  });

  it("relógio do outro aparelho muito diferente: traduz para o relógio local", () => {
    // O outro aparelho está 60 s atrasado.
    const local = normalizeRemotePomodoro(state, 100_000, 160_000);
    expect(local.startedAt).toBe(160_000);
    expect(computePomodoroView(local, 160_000).remainingMs).toBe(25 * MIN);
  });
});

describe("isNewerPomodoro", () => {
  it("vale o comando mais recente; empate decide pelo id", () => {
    expect(isNewerPomodoro({ issuedAt: 2, by: ME }, null)).toBe(true);
    expect(isNewerPomodoro({ issuedAt: 2, by: ME }, { issuedAt: 1, by: OTHER })).toBe(true);
    expect(isNewerPomodoro({ issuedAt: 1, by: ME }, { issuedAt: 2, by: OTHER })).toBe(false);
    expect(isNewerPomodoro({ issuedAt: 2, by: OTHER }, { issuedAt: 2, by: ME })).toBe(true);
    expect(isNewerPomodoro({ issuedAt: 2, by: ME }, { issuedAt: 2, by: OTHER })).toBe(false);
  });
});

describe("parsePomodoroEnvelope", () => {
  const envelope = {
    v: 1,
    by: ME,
    issuedAt: 10,
    sentAt: 10,
    state: createPomodoroState("50-10", ME, 10),
  };

  it("aceita início e parada", () => {
    expect(parsePomodoroEnvelope(envelope)).toEqual(envelope);
    expect(parsePomodoroEnvelope({ ...envelope, state: null })).toMatchObject({ state: null });
  });

  it("recusa autor divergente, duração absurda e campos extras", () => {
    expect(parsePomodoroEnvelope({ ...envelope, by: OTHER })).toBeNull();
    expect(
      parsePomodoroEnvelope({ ...envelope, state: { ...envelope.state, durationMs: 10 * 60 * MIN } }),
    ).toBeNull();
    expect(parsePomodoroEnvelope({ ...envelope, extra: 1 })).toBeNull();
    expect(parsePomodoroEnvelope({ ...envelope, state: { ...envelope.state, phase: "nap" } })).toBeNull();
    expect(parsePomodoroEnvelope(undefined)).toBeNull();
  });
});

describe("formatPomodoroClock", () => {
  it("arredonda para cima em segundos", () => {
    expect(formatPomodoroClock(25 * MIN)).toBe("25:00");
    expect(formatPomodoroClock(61_001)).toBe("01:02");
    expect(formatPomodoroClock(0)).toBe("00:00");
  });
});
