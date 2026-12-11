import {
  requireSupabaseClient,
  type CoditSupabaseClient,
} from "@/lib/supabase/client";
import { uuidSchema } from "@/modules/social/social-schemas";
import { badgeAutoRuleSchema, type BadgeAutoRule } from "@/modules/gamification/badge-rule";

function fail(error: { message?: string; code?: string }): Error {
  if (error.message && (error.code === "P0001" || error.code === "42501" || error.code === "22023")) {
    return new Error(error.message);
  }
  return new Error("Não foi possível concluir a ação.");
}

export async function previewBadgeRule(
  rule: BadgeAutoRule,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<number> {
  const parsed = badgeAutoRuleSchema.parse(rule);
  const { data, error } = await client.rpc("admin_preview_badge_rule", {
    p_kind: parsed.kind,
    p_threshold: parsed.threshold,
  });
  if (error) throw fail(error);
  return Number(data ?? 0);
}

export async function saveBadgeRule(
  badgeId: string,
  rule: BadgeAutoRule | null,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<void> {
  const id = uuidSchema.parse(badgeId);
  const parsed = rule ? badgeAutoRuleSchema.parse(rule) : null;
  const { error } = await client.rpc("admin_set_badge_rule", { p_badge_id: id, p_rule: parsed });
  if (error) throw fail(error);
}

export async function applyBadgeRule(
  badgeId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<number> {
  const id = uuidSchema.parse(badgeId);
  const { data, error } = await client.rpc("admin_apply_badge_rule", { p_badge_id: id });
  if (error) throw fail(error);
  return Number(data ?? 0);
}
