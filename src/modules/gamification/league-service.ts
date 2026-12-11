import { z } from "zod";
import {
  requireSupabaseClient,
  type CoditSupabaseClient,
} from "@/lib/supabase/client";
import { uuidSchema } from "@/modules/social/social-schemas";
import { LEAGUE_TIERS } from "@/modules/gamification/league";

/** Contrato de `get_my_league` (migração `20261226000002`). */
export const leagueSchema = z.object({
  enabled: z.literal(true),
  tier: z.enum(LEAGUE_TIERS),
  week_start: z.string(),
  week_ends_at: z.string(),
  entry_outcome: z.enum(["new", "promoted", "demoted", "stayed"]).catch("stayed"),
  members: z.array(
    z.object({
      user_id: uuidSchema,
      username: z.string().nullable().catch(null),
      full_name: z.string().nullable().catch(null),
      avatar_url: z.string().nullable().catch(null),
      xp: z.coerce.number().int().nonnegative().catch(0),
      rank: z.coerce.number().int().positive(),
      is_me: z.boolean(),
    }),
  ),
});

export type League = z.infer<typeof leagueSchema>;

/** Quem desliga a liga em Dados e privacidade recebe `enabled: false` e nada mais útil. */
export const leagueResponseSchema = z.union([
  leagueSchema,
  z.object({ enabled: z.literal(false) }).passthrough(),
]);

export type LeagueOptedOut = { enabled: false };

export async function getMyLeague(
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<League | LeagueOptedOut> {
  const { data, error } = await client.rpc("get_my_league");
  if (error) throw new Error("Não foi possível carregar a liga.");
  const parsed = leagueResponseSchema.safeParse(data);
  if (!parsed.success) throw new Error("Resposta inesperada da liga.");
  return parsed.data.enabled ? parsed.data : { enabled: false };
}
