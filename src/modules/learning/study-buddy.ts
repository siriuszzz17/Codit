import { z } from "zod";
import { uuidSchema } from "@/modules/social/social-schemas";

/**
 * "Estudar junto": estado do parceiro na mesma lição, trocado pelo canal privado
 * `codit:study:<sessionId>`. Só atividade e placar; o código nunca sai do aparelho.
 */

export const STUDY_CHANNEL_PREFIX = "codit:study:";
export const STUDY_STATE_EVENT = "study:state";
/** Sem novo sinal, "escrevendo" vira "parado". */
export const STUDY_TYPING_IDLE_MS = 8_000;
/** Intervalo mínimo entre dois envios do estado local. */
export const STUDY_BROADCAST_THROTTLE_MS = 700;
const MAX_CASES = 200;

export function buildStudyChannelTopic(sessionId: string): string {
  return `${STUDY_CHANNEL_PREFIX}${uuidSchema.parse(sessionId)}`;
}

export const STUDY_ACTIVITIES = [
  "idle",
  "typing",
  "running",
  "passed",
  "failing",
] as const;
export type StudyActivity = (typeof STUDY_ACTIVITIES)[number];

export const studyBuddyStatePayloadSchema = z
  .object({
    v: z.literal(1),
    userId: uuidSchema,
    /** Muda a cada carregamento da página: reinicia a ordem de `seq`. */
    instance: z.string().min(1).max(40),
    seq: z.number().int().min(0),
    activity: z.enum(STUDY_ACTIVITIES),
    passed: z.number().int().min(0).max(MAX_CASES),
    total: z.number().int().min(0).max(MAX_CASES),
    sentAt: z.number().finite(),
  })
  .strict()
  .refine((value) => value.passed <= value.total, {
    message: "Placar inválido.",
  });

export type StudyBuddyStatePayload = z.infer<typeof studyBuddyStatePayloadSchema>;

export function parseStudyBuddyPayload(raw: unknown): StudyBuddyStatePayload | null {
  const parsed = studyBuddyStatePayloadSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export interface StudyPartnerState {
  online: boolean;
  /** O parceiro já mandou algum estado nesta sessão. */
  seen: boolean;
  activity: StudyActivity;
  passed: number;
  total: number;
  instance: string | null;
  seq: number;
  lastSeenAt: number | null;
  everPassed: boolean;
}

export const INITIAL_STUDY_PARTNER_STATE: StudyPartnerState = {
  online: false,
  seen: false,
  activity: "idle",
  passed: 0,
  total: 0,
  instance: null,
  seq: -1,
  lastSeenAt: null,
  everPassed: false,
};

export type StudyPartnerAction =
  | { type: "remote_state"; payload: unknown; partnerId: string; receivedAt: number }
  | { type: "presence"; online: boolean; at: number }
  | { type: "partner_left" }
  | { type: "reset" };

export function studyPartnerReducer(
  state: StudyPartnerState,
  action: StudyPartnerAction,
): StudyPartnerState {
  switch (action.type) {
    case "remote_state": {
      const payload = parseStudyBuddyPayload(action.payload);
      if (!payload || payload.userId !== action.partnerId) return state;
      if (payload.instance === state.instance && payload.seq <= state.seq) return state;
      return {
        online: true,
        seen: true,
        activity: payload.activity,
        passed: payload.passed,
        total: payload.total,
        instance: payload.instance,
        seq: payload.seq,
        lastSeenAt: action.receivedAt,
        everPassed: state.everPassed || payload.activity === "passed",
      };
    }
    case "presence":
      if (state.online === action.online) return state;
      return {
        ...state,
        online: action.online,
        lastSeenAt: action.online ? action.at : state.lastSeenAt,
      };
    case "partner_left":
      return state.online ? { ...state, online: false } : state;
    case "reset":
      return INITIAL_STUDY_PARTNER_STATE;
    default:
      return state;
  }
}

/** Atividade local a partir do que a lição já sabe (sem olhar o conteúdo do código). */
export function deriveStudyActivity(input: {
  running: boolean;
  /** Resultado da última execução; `null` se ainda não rodou. */
  lastRunPassed: boolean | null;
  /** O código mudou depois da última execução. */
  editedSinceRun: boolean;
  /** O código difere do inicial. */
  hasEdits: boolean;
}): StudyActivity {
  if (input.running) return "running";
  if (input.lastRunPassed !== null && !input.editedSinceRun) {
    return input.lastRunPassed ? "passed" : "failing";
  }
  return input.hasEdits ? "typing" : "idle";
}

export type StudyPartnerLabel =
  | "waiting"
  | "offline"
  | "idle"
  | "typing"
  | "running"
  | "passed"
  | "failing";

export function describeStudyPartner(
  state: StudyPartnerState,
  nowMs: number,
): { label: StudyPartnerLabel; passed: number; total: number } {
  const score = { passed: state.passed, total: state.total };
  if (!state.online) {
    return { label: state.seen ? "offline" : "waiting", ...score };
  }
  if (state.activity === "passed" || state.everPassed) {
    return { label: "passed", ...score };
  }
  if (
    state.activity === "typing" &&
    (state.lastSeenAt === null || nowMs - state.lastSeenAt > STUDY_TYPING_IDLE_MS)
  ) {
    return { label: "idle", ...score };
  }
  return { label: state.activity, ...score };
}
