import { z } from "zod";
import {
  requireSupabaseClient,
  type CoditSupabaseClient,
} from "@/lib/supabase/client";
import { uuidSchema } from "@/modules/social/social-schemas";

/** Contrato de `list_my_streak_pairs` (migração `20261226000001`). */
export const streakPairSchema = z.object({
  id: uuidSchema,
  status: z.enum(["pending", "active"]),
  invited_by_me: z.boolean(),
  current_streak: z.coerce.number().int().nonnegative().catch(0),
  best_streak: z.coerce.number().int().nonnegative().catch(0),
  last_both_date: z.string().nullable().catch(null),
  me_today: z.boolean(),
  partner_today: z.boolean(),
  partner: z.object({
    id: uuidSchema,
    username: z.string(),
    full_name: z.string().nullable().catch(null),
    avatar_url: z.string().nullable().catch(null),
  }),
});

export type StreakPair = z.infer<typeof streakPairSchema>;

const pairMutationSchema = z.object({
  id: uuidSchema,
  status: z.enum(["pending", "active"]),
});

/** Mensagens das RPCs já vêm em pt-BR para os códigos de regra; o resto vira genérico. */
function toPairError(error: { code?: string; message?: string }): Error {
  if (
    error.message &&
    (error.code === "P0001" || error.code === "42501" || error.code === "22023")
  ) {
    return new Error(error.message);
  }
  return new Error("Não foi possível atualizar a sequência em dupla.");
}

let listCache: { userId: string; at: number; promise: Promise<StreakPair[]> } | null = null;
const LIST_CACHE_MS = 5_000;

/**
 * Lista as duplas do usuário. Chamadas em sequência curta da MESMA pessoa compartilham
 * a resposta; o cache é por usuário e some no logout (`invalidateStreakPairsCache`).
 */
export async function listMyStreakPairs(
  client: CoditSupabaseClient = requireSupabaseClient(),
  { fresh = false }: { fresh?: boolean } = {},
): Promise<StreakPair[]> {
  const { data: sessionData } = await client.auth.getSession();
  const userId = sessionData.session?.user.id ?? null;
  if (
    !fresh &&
    userId &&
    listCache &&
    listCache.userId === userId &&
    Date.now() - listCache.at < LIST_CACHE_MS
  ) {
    return listCache.promise;
  }
  const promise = (async () => {
    const { data, error } = await client.rpc("list_my_streak_pairs");
    if (error) throw toPairError(error);
    const parsed = z.array(streakPairSchema).safeParse(data ?? []);
    if (!parsed.success) throw new Error("Resposta inesperada das duplas.");
    return parsed.data;
  })();
  if (userId) {
    const entry = { userId, at: Date.now(), promise };
    listCache = entry;
    promise.catch(() => {
      if (listCache === entry) listCache = null;
    });
  } else {
    listCache = null;
  }
  return promise;
}

export function invalidateStreakPairsCache(): void {
  listCache = null;
}

export async function inviteStreakPair(
  friendId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<z.infer<typeof pairMutationSchema>> {
  invalidateStreakPairsCache();
  const { data, error } = await client.rpc("invite_streak_pair", {
    p_friend_id: friendId,
  });
  if (error) throw toPairError(error);
  return pairMutationSchema.parse(data);
}

export async function acceptStreakPair(
  pairId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<void> {
  invalidateStreakPairsCache();
  const { error } = await client.rpc("accept_streak_pair", { p_pair_id: pairId });
  if (error) throw toPairError(error);
}

export async function leaveStreakPair(
  pairId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<void> {
  invalidateStreakPairsCache();
  const { error } = await client.rpc("leave_streak_pair", { p_pair_id: pairId });
  if (error) throw toPairError(error);
}

const PAIRS_CHANGED_EVENT = "codit:streak-pairs-changed";

/** Avisa os cards e botões abertos de que as duplas mudaram. */
export function emitStreakPairsChanged(): void {
  invalidateStreakPairsCache();
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(PAIRS_CHANGED_EVENT));
  }
}

export function subscribeStreakPairsChanged(listener: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  window.addEventListener(PAIRS_CHANGED_EVENT, listener);
  return () => window.removeEventListener(PAIRS_CHANGED_EVENT, listener);
}
