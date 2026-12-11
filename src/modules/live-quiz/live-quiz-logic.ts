import type { LiveQuizStatus } from "@/lib/supabase/database.types";

/** Sem 0/O, 1/I/L: dá para ditar o código em voz alta e copiar do projetor. */
export const LIVE_QUIZ_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const LIVE_QUIZ_CODE_LENGTH = 6;
export const LIVE_QUIZ_TIME_LIMIT_SECONDS = 20;
/** Tolerância de rede aceita pelo servidor depois do fim do tempo (sem pontos extras). */
export const LIVE_QUIZ_GRACE_SECONDS = 1;
export const LIVE_QUIZ_BASE_POINTS = 1000;
export const LIVE_QUIZ_MIN_QUESTIONS = 3;
export const LIVE_QUIZ_MAX_QUESTIONS = 20;

const CODE_PATTERN = new RegExp(
  `^[${LIVE_QUIZ_CODE_ALPHABET}]{${LIVE_QUIZ_CODE_LENGTH}}$`,
);

/** Mesmo formato de `_live_quiz_new_code()` (o servidor gera o código de verdade). */
export function generateJoinCode(random: () => number = Math.random): string {
  let code = "";
  for (let i = 0; i < LIVE_QUIZ_CODE_LENGTH; i += 1) {
    const index = Math.min(
      LIVE_QUIZ_CODE_ALPHABET.length - 1,
      Math.floor(random() * LIVE_QUIZ_CODE_ALPHABET.length),
    );
    code += LIVE_QUIZ_CODE_ALPHABET[index];
  }
  return code;
}

export function normalizeJoinCode(input: string): string {
  return input.toUpperCase().replace(/[\s-]+/g, "");
}

export function isValidJoinCode(code: string): boolean {
  return CODE_PATTERN.test(code);
}

/** Espelho de `public.live_quiz_points`: 1000 × (1 − t/40), t limitado a [0, 20] s. */
export function computeLiveQuizPoints(correct: boolean, elapsedSeconds: number): number {
  if (!correct) return 0;
  const clamped = Math.min(
    Math.max(Number.isFinite(elapsedSeconds) ? elapsedSeconds : 0, 0),
    LIVE_QUIZ_TIME_LIMIT_SECONDS,
  );
  return Math.round(
    LIVE_QUIZ_BASE_POINTS * (1 - clamped / (LIVE_QUIZ_TIME_LIMIT_SECONDS * 2)),
  );
}

export function isAnswerInTime(elapsedSeconds: number): boolean {
  return elapsedSeconds <= LIVE_QUIZ_TIME_LIMIT_SECONDS + LIVE_QUIZ_GRACE_SECONDS;
}

/**
 * Milissegundos restantes na pergunta. Usa a hora do servidor (`serverNow`, lida
 * em `receivedAt` no relógio local) para não depender do relógio do aparelho.
 */
export function computeRemainingMs({
  questionStartedAt,
  serverNow,
  receivedAt,
  now,
  limitSeconds = LIVE_QUIZ_TIME_LIMIT_SECONDS,
}: {
  questionStartedAt: string | null;
  serverNow: string;
  receivedAt: number;
  now: number;
  limitSeconds?: number;
}): number {
  if (!questionStartedAt) return 0;
  const started = Date.parse(questionStartedAt);
  const server = Date.parse(serverNow);
  if (Number.isNaN(started) || Number.isNaN(server)) return 0;
  const elapsed = server - started + (now - receivedAt);
  return Math.max(0, limitSeconds * 1000 - elapsed);
}

export type LiveQuizMachineState = {
  status: LiveQuizStatus;
  currentIndex: number;
  questionCount: number;
  playerCount: number;
};

export type LiveQuizAction = "start" | "reveal" | "next" | "end";

export type LiveQuizTransitionError =
  | "no_players"
  | "already_started"
  | "no_open_question"
  | "reveal_first";

export type LiveQuizTransition =
  | { ok: true; state: LiveQuizMachineState }
  | { ok: false; error: LiveQuizTransitionError };

/** Espelho puro de start/reveal/next/end_live_quiz (mesmas regras e erros). */
export function transitionLiveQuiz(
  state: LiveQuizMachineState,
  action: LiveQuizAction,
): LiveQuizTransition {
  switch (action) {
    case "start":
      if (state.status !== "lobby") return { ok: false, error: "already_started" };
      if (state.playerCount < 1) return { ok: false, error: "no_players" };
      return { ok: true, state: { ...state, status: "question", currentIndex: 0 } };
    case "reveal":
      if (state.status === "question" || state.status === "reveal") {
        return { ok: true, state: { ...state, status: "reveal" } };
      }
      return { ok: false, error: "no_open_question" };
    case "next":
      if (state.status !== "reveal") return { ok: false, error: "reveal_first" };
      if (state.currentIndex + 1 >= state.questionCount) {
        return { ok: true, state: { ...state, status: "finished" } };
      }
      return {
        ok: true,
        state: { ...state, status: "question", currentIndex: state.currentIndex + 1 },
      };
    case "end":
      return { ok: true, state: { ...state, status: "finished" } };
  }
}

export function distributionPercentages(distribution: readonly number[]): number[] {
  const total = distribution.reduce((sum, value) => sum + Math.max(0, value), 0);
  if (total === 0) return distribution.map(() => 0);
  return distribution.map((value) => Math.round((Math.max(0, value) / total) * 100));
}
