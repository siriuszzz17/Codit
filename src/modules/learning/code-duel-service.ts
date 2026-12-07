import {
  requireSupabaseClient,
  type CoditSupabaseClient,
} from "@/lib/supabase/client";
import type {
  CodeDuelListRpcRow,
  CodeDuelStatus,
} from "@/lib/supabase/database.types";
import { toLearningRpcError } from "@/modules/learning/rpc-errors";
import { uuidSchema } from "@/modules/social/social-schemas";

export type CodeDuel = CodeDuelListRpcRow;

export const DUEL_PENDING_TTL_MS = 24 * 60 * 60 * 1000;
export const DUEL_ACTIVE_TTL_MS = 30 * 60 * 1000;

function assertUuid(value: string, label: string): string {
  const parsed = uuidSchema.safeParse(value);
  if (!parsed.success) throw new Error(`${label} inválido.`);
  return parsed.data;
}

export async function listMyCodeDuels(
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<CodeDuel[]> {
  const { data, error } = await client.rpc("list_my_code_duels");
  if (error) throw toLearningRpcError(error, "Não foi possível carregar seus duelos.");
  return ((data ?? []) as CodeDuel[]).map((row) => ({
    ...row,
    total_cases: Number(row.total_cases),
    my_passed: Number(row.my_passed),
    other_passed: Number(row.other_passed),
  }));
}

export async function createCodeDuel(
  opponentId: string,
  lessonId: string | null,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<string> {
  const { data, error } = await client.rpc("create_code_duel", {
    p_opponent_id: assertUuid(opponentId, "Amigo"),
    p_lesson_id: lessonId ? assertUuid(lessonId, "Lição") : null,
  });
  if (error) throw toLearningRpcError(error, "Não foi possível enviar o desafio.");
  return data as string;
}

export async function respondCodeDuel(
  duelId: string,
  accept: boolean,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<void> {
  const { error } = await client.rpc("respond_code_duel", {
    p_duel_id: assertUuid(duelId, "Duelo"),
    p_accept: accept,
  });
  if (error) throw toLearningRpcError(error, "Não foi possível responder ao duelo.");
}

export async function reportCodeDuelProgress(
  duelId: string,
  passedCases: number,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<{ status: CodeDuelStatus; winnerId: string | null; elapsedMs: number | null }> {
  const { data, error } = await client.rpc("report_code_duel_progress", {
    p_duel_id: assertUuid(duelId, "Duelo"),
    p_passed_cases: Math.max(0, Math.round(passedCases)),
  });
  if (error) throw toLearningRpcError(error, "Não foi possível atualizar o duelo.");
  const result = (data ?? {}) as {
    status?: CodeDuelStatus;
    winner_id?: string | null;
    elapsed_ms?: number;
  };
  return {
    status: result.status ?? "active",
    winnerId: result.winner_id ?? null,
    elapsedMs: typeof result.elapsed_ms === "number" ? result.elapsed_ms : null,
  };
}

export async function cancelCodeDuel(
  duelId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<void> {
  const { error } = await client.rpc("cancel_code_duel", {
    p_duel_id: assertUuid(duelId, "Duelo"),
  });
  if (error) throw toLearningRpcError(error, "Não foi possível encerrar o duelo.");
}

export type DuelOutcome = "won" | "lost" | "draw" | "open" | "closed";

export function describeDuelOutcome(duel: CodeDuel, userId: string): DuelOutcome {
  if (duel.status === "pending" || duel.status === "active") return "open";
  if (duel.status !== "finished") return "closed";
  if (!duel.winner_id) return "draw";
  return duel.winner_id === userId ? "won" : "lost";
}

/** Tempo restante (ms) até o duelo vencer; null quando já encerrado. */
export function duelRemainingMs(duel: CodeDuel, now: number = Date.now()): number | null {
  if (duel.status === "pending") {
    return Math.max(0, Date.parse(duel.created_at) + DUEL_PENDING_TTL_MS - now);
  }
  if (duel.status === "active" && duel.started_at) {
    return Math.max(0, Date.parse(duel.started_at) + DUEL_ACTIVE_TTL_MS - now);
  }
  return null;
}
