import { z } from "zod";
import {
  requireSupabaseClient,
  type CoditSupabaseClient,
} from "@/lib/supabase/client";
import { ratioPercent } from "@/modules/admin/admin-health";

const countSchema = z.coerce.number().int().nonnegative().catch(0);

/** Contrato de `admin_product_funnel` (migração `20261219000001`). */
export const adminProductFunnelSchema = z.object({
  since: z.string(),
  signups: countSchema,
  first_attempt: countSchema,
  first_pass: countSchema,
  eligible_d1: countSchema,
  returned_d1: countSchema,
  eligible_d7: countSchema,
  returned_d7: countSchema,
  exam_done: countSchema,
});

export type AdminProductFunnel = z.infer<typeof adminProductFunnelSchema>;

export type FunnelStepKey =
  | "signups"
  | "first_attempt"
  | "first_pass"
  | "returned_d1"
  | "returned_d7"
  | "exam_done";

export interface FunnelStep {
  key: FunnelStepKey;
  count: number;
  /** Denominador da taxa: a coorte, ou só quem já tem idade para o retorno. */
  base: number;
  percent: number;
}

/**
 * Etapas na ordem do funil. Os retornos D1/D7 usam como base apenas quem se
 * cadastrou há tempo suficiente; as demais etapas usam a coorte inteira.
 */
export function buildFunnelSteps(funnel: AdminProductFunnel): FunnelStep[] {
  const rows: Array<[FunnelStepKey, number, number]> = [
    ["signups", funnel.signups, funnel.signups],
    ["first_attempt", funnel.first_attempt, funnel.signups],
    ["first_pass", funnel.first_pass, funnel.signups],
    ["returned_d1", funnel.returned_d1, funnel.eligible_d1],
    ["returned_d7", funnel.returned_d7, funnel.eligible_d7],
    ["exam_done", funnel.exam_done, funnel.signups],
  ];
  return rows.map(([key, count, base]) => ({
    key,
    count,
    base,
    percent: ratioPercent(count, base),
  }));
}

export async function getAdminProductFunnel(
  days: number,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<AdminProductFunnel> {
  const { data, error } = await client.rpc("admin_product_funnel", {
    p_days: Math.min(Math.max(Math.trunc(days) || 30, 1), 365),
  });
  if (error) {
    throw new Error(
      error.code === "42501"
        ? "Acesso restrito à equipe."
        : "Não foi possível carregar o funil.",
    );
  }
  const parsed = adminProductFunnelSchema.safeParse(data);
  if (!parsed.success) {
    throw new Error("Resposta inesperada do funil.");
  }
  return parsed.data;
}
