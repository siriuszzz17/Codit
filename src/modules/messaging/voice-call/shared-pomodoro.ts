import { z } from "zod";

/** Evento de broadcast no canal privado da chamada (aditivo: chamadas antigas o ignoram). */
export const POMODORO_EVENT = "call:pomodoro";

export type PomodoroPreset = "25-5" | "50-10";
export type PomodoroPhase = "focus" | "break";

const MIN = 60_000;

export const POMODORO_PRESETS: Record<PomodoroPreset, { focusMs: number; breakMs: number }> = {
  "25-5": { focusMs: 25 * MIN, breakMs: 5 * MIN },
  "50-10": { focusMs: 50 * MIN, breakMs: 10 * MIN },
};

/** Diferença de relógio tolerada antes de reescrever o início recebido. */
export const POMODORO_CLOCK_TOLERANCE_MS = 5_000;
const MAX_PHASE_MS = 120 * MIN;

export interface PomodoroState {
  phase: PomodoroPhase;
  startedAt: number;
  durationMs: number;
  by: string;
  preset: PomodoroPreset;
}

export interface PomodoroView {
  phase: PomodoroPhase;
  remainingMs: number;
  phaseDurationMs: number;
  phaseIndex: number;
}

const stateSchema = z
  .object({
    phase: z.enum(["focus", "break"]),
    startedAt: z.number().int().nonnegative(),
    durationMs: z.number().int().positive().max(MAX_PHASE_MS),
    by: z.string().uuid(),
    preset: z.enum(["25-5", "50-10"]),
  })
  .strict();

const envelopeSchema = z
  .object({
    v: z.literal(1),
    by: z.string().uuid(),
    issuedAt: z.number().int().nonnegative(),
    sentAt: z.number().int().nonnegative(),
    state: stateSchema.nullable(),
  })
  .strict();

export type PomodoroEnvelope = z.infer<typeof envelopeSchema>;

export function createPomodoroState(
  preset: PomodoroPreset,
  by: string,
  now: number,
): PomodoroState {
  return {
    phase: "focus",
    startedAt: now,
    durationMs: POMODORO_PRESETS[preset].focusMs,
    by,
    preset,
  };
}

function phaseMs(preset: PomodoroPreset, phase: PomodoroPhase): number {
  const p = POMODORO_PRESETS[preset];
  return phase === "focus" ? p.focusMs : p.breakMs;
}

/** Fase e tempo restante derivados só do relógio: sem timers compartilhados. */
export function computePomodoroView(state: PomodoroState, now: number): PomodoroView {
  const elapsed = Math.max(0, now - state.startedAt);
  if (elapsed < state.durationMs) {
    return {
      phase: state.phase,
      remainingMs: state.durationMs - elapsed,
      phaseDurationMs: state.durationMs,
      phaseIndex: 0,
    };
  }
  const other: PomodoroPhase = state.phase === "focus" ? "break" : "focus";
  const otherMs = phaseMs(state.preset, other);
  const sameMs = phaseMs(state.preset, state.phase);
  const rest = elapsed - state.durationMs;
  const cycle = otherMs + sameMs;
  const pairs = Math.floor(rest / cycle);
  const r = rest % cycle;
  const base = 1 + 2 * pairs;
  if (r < otherMs) {
    return { phase: other, remainingMs: otherMs - r, phaseDurationMs: otherMs, phaseIndex: base };
  }
  return {
    phase: state.phase,
    remainingMs: sameMs - (r - otherMs),
    phaseDurationMs: sameMs,
    phaseIndex: base + 1,
  };
}

/** Traduz o início de outro aparelho para o relógio local quando os relógios divergem. */
export function normalizeRemotePomodoro(
  state: PomodoroState,
  sentAt: number,
  receivedAt: number,
): PomodoroState {
  const skew = receivedAt - sentAt;
  if (Math.abs(skew) <= POMODORO_CLOCK_TOLERANCE_MS) return state;
  return { ...state, startedAt: state.startedAt + skew };
}

export function isNewerPomodoro(
  next: { issuedAt: number; by: string },
  current: { issuedAt: number; by: string } | null,
): boolean {
  if (!current) return true;
  if (next.issuedAt !== current.issuedAt) return next.issuedAt > current.issuedAt;
  return next.by > current.by;
}

export function parsePomodoroEnvelope(raw: unknown): PomodoroEnvelope | null {
  const parsed = envelopeSchema.safeParse(raw);
  if (!parsed.success) return null;
  if (parsed.data.state && parsed.data.state.by !== parsed.data.by) return null;
  return parsed.data;
}

export function formatPomodoroClock(remainingMs: number): string {
  const total = Math.max(0, Math.ceil(remainingMs / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}
