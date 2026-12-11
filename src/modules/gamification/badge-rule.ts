import { z } from "zod";

/** Regras de emblema automático; espelho do CHECK de `badges.auto_rule` (migração `20261226000003`). */
export const BADGE_RULE_KINDS = [
  "lessons_passed",
  "streak",
  "tracks_completed",
  "duels_won",
  "daily_challenges",
  "exams_passed",
] as const;

export type BadgeRuleKind = (typeof BADGE_RULE_KINDS)[number];

export const BADGE_RULE_MAX_THRESHOLD = 100_000;

export const badgeAutoRuleSchema = z
  .object({
    kind: z.enum(BADGE_RULE_KINDS),
    threshold: z.number().int().min(1).max(BADGE_RULE_MAX_THRESHOLD),
  })
  .strict();

export type BadgeAutoRule = z.infer<typeof badgeAutoRuleSchema>;

export function parseBadgeAutoRule(value: unknown): BadgeAutoRule | null {
  const parsed = badgeAutoRuleSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
