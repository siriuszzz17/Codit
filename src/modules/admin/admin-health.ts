import { z } from "zod";
import {
  requireSupabaseClient,
  type CoditSupabaseClient,
} from "@/lib/supabase/client";

const countSchema = z.coerce.number().int().nonnegative().catch(0);

export const adminHealthSummarySchema = z.object({
  since: z.string(),
  errors: z.object({
    total: countSchema,
    affected_users: countSchema,
    by_source: z.array(z.object({ source: z.string(), count: countSchema })),
    top: z.array(
      z.object({
        error_type: z.string(),
        message: z.string(),
        route: z.string().nullable().catch(null),
        count: countSchema,
        last_at: z.string(),
      }),
    ),
  }),
  calls: z.object({
    by_status: z.record(z.string(), countSchema),
    end_reasons: z.array(z.object({ reason: z.string(), count: countSchema })),
  }),
  push: z.object({
    devices: countSchema,
    active_7d: countSchema,
    notifications: countSchema,
  }),
  lessons: z.array(
    z.object({ runtime: z.string(), total: countSchema, passed: countSchema }),
  ),
});

export type AdminHealthSummary = z.infer<typeof adminHealthSummarySchema>;

/** Percentual inteiro de `part` sobre `total` (0 quando não há dados). */
export function ratioPercent(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

export async function getAdminHealthSummary(
  hours: number,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<AdminHealthSummary> {
  const { data, error } = await client.rpc("admin_health_summary", {
    p_hours: Math.min(Math.max(Math.trunc(hours) || 24, 1), 720),
  });
  if (error) {
    throw new Error(
      error.code === "42501"
        ? "Acesso restrito à equipe."
        : "Não foi possível carregar o painel de saúde.",
    );
  }
  const parsed = adminHealthSummarySchema.safeParse(data);
  if (!parsed.success) {
    throw new Error("Resposta inesperada do painel de saúde.");
  }
  return parsed.data;
}
