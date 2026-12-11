/**
 * Regra das ligas semanais, espelho puro de `public.get_my_league`
 * (migração `20261226000002`). A semana vai de segunda 00:00 UTC a domingo.
 */
export const LEAGUE_TIERS = ["bronze", "silver", "gold", "sapphire", "diamond"] as const;
export type LeagueTier = (typeof LEAGUE_TIERS)[number];

export const LEAGUE_GROUP_SIZE = 20;
const MAX_ZONE = 5;

export type LeagueOutcome = "promoted" | "demoted" | "stayed";
export type LeagueZone = "promotion" | "demotion" | "safe";

/** Segunda-feira (UTC) da semana de `now`, como `YYYY-MM-DD`. */
export function leagueWeekStart(now: Date): string {
  const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const offset = (day.getUTCDay() + 6) % 7;
  day.setUTCDate(day.getUTCDate() - offset);
  return day.toISOString().slice(0, 10);
}

/** Quantos sobem (e quantos descem): 5 num grupo cheio, um quarto do grupo se menor. */
export function leagueZoneCount(groupSize: number): number {
  return Math.max(0, Math.min(MAX_ZONE, Math.floor(groupSize / 4)));
}

/** Zona de uma posição (1 = primeiro) no ranking de um grupo. */
export function leagueZoneFor(tier: LeagueTier, rank: number, groupSize: number): LeagueZone {
  const zone = leagueZoneCount(groupSize);
  const index = LEAGUE_TIERS.indexOf(tier);
  if (zone === 0) return "safe";
  if (rank <= zone && index < LEAGUE_TIERS.length - 1) return "promotion";
  if (rank > groupSize - zone && index > 0) return "demotion";
  return "safe";
}

/** Liga da semana seguinte, dada a posição final na semana anterior. */
export function nextLeagueTier(
  tier: LeagueTier,
  rank: number,
  groupSize: number,
  xp: number,
): { tier: LeagueTier; outcome: LeagueOutcome } {
  const index = LEAGUE_TIERS.indexOf(tier);
  const zone = leagueZoneFor(tier, rank, groupSize);
  if (zone === "promotion" && xp > 0) {
    return { tier: LEAGUE_TIERS[index + 1] ?? tier, outcome: "promoted" };
  }
  if (zone === "demotion") {
    return { tier: LEAGUE_TIERS[index - 1] ?? tier, outcome: "demoted" };
  }
  return { tier, outcome: "stayed" };
}
