import {
  requireSupabaseClient,
  type CoditSupabaseClient,
} from "@/lib/supabase/client";
import type { AttemptTimelineSummaryRpcRow } from "@/lib/supabase/database.types";
import {
  parseTimelineEvents,
  type TimelineEvent,
  type TimelinePayload,
} from "@/modules/learning/attempt-recorder";
import { toLearningRpcError } from "@/modules/learning/rpc-errors";

export type AttemptTimelineSummary = AttemptTimelineSummaryRpcRow;

export interface AttemptTimelineDetail {
  id: string;
  userId: string;
  lessonId: string;
  events: TimelineEvent[];
  durationMs: number;
  runCount: number;
  pastedChars: number;
  passed: boolean;
  finalPassedCases: number;
  totalCases: number;
  createdAt: string;
}

export async function saveAttemptTimeline(
  input: {
    lessonId: string;
    payload: TimelinePayload;
    passed: boolean;
    passedCases: number;
    totalCases: number;
  },
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<string> {
  const { data, error } = await client.rpc("save_lesson_attempt_timeline", {
    p_lesson_id: input.lessonId,
    p_events: input.payload.events,
    p_duration_ms: input.payload.durationMs,
    p_run_count: input.payload.runCount,
    p_pasted_chars: input.payload.pastedChars,
    p_passed: input.passed,
    p_passed_cases: input.passedCases,
    p_total_cases: input.totalCases,
  });
  if (error) {
    throw toLearningRpcError(error, "Não foi possível salvar a linha do tempo.");
  }
  return data as string;
}

export async function listAttemptTimelines(
  userId: string,
  lessonId: string | null,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<AttemptTimelineSummary[]> {
  const { data, error } = await client.rpc("list_attempt_timelines", {
    p_user_id: userId,
    p_lesson_id: lessonId,
  });
  if (error) {
    throw toLearningRpcError(error, "Não foi possível carregar as tentativas.");
  }
  return (data ?? []) as AttemptTimelineSummary[];
}

export async function getAttemptTimeline(
  timelineId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<AttemptTimelineDetail> {
  const { data, error } = await client.rpc("get_attempt_timeline", {
    p_timeline_id: timelineId,
  });
  if (error || !data) {
    throw toLearningRpcError(error, "Não foi possível abrir esta tentativa.");
  }
  const row = data as unknown as Record<string, unknown>;
  return {
    id: String(row.id),
    userId: String(row.user_id),
    lessonId: String(row.lesson_id),
    events: parseTimelineEvents(row.events),
    durationMs: Number(row.duration_ms) || 0,
    runCount: Number(row.run_count) || 0,
    pastedChars: Number(row.pasted_chars) || 0,
    passed: row.passed === true,
    finalPassedCases: Number(row.final_passed_cases) || 0,
    totalCases: Number(row.total_cases) || 0,
    createdAt: String(row.created_at),
  };
}

/** Melhor tentativa aprovada (menor duração) para a corrida contra o fantasma. */
export function pickGhostTimeline(
  rows: readonly AttemptTimelineSummary[],
): AttemptTimelineSummary | null {
  let best: AttemptTimelineSummary | null = null;
  for (const row of rows) {
    if (!row.passed) continue;
    if (!best || row.duration_ms < best.duration_ms) best = row;
  }
  return best;
}
