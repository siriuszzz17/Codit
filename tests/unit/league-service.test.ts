import { describe, expect, it } from "vitest";
import { leagueResponseSchema } from "@/modules/gamification/league-service";

const USER = "0e6d0a4c-1b2c-4d3e-8f90-a1b2c3d4e5f6";

describe("resposta de get_my_league", () => {
  it("aceita a liga ativa", () => {
    const parsed = leagueResponseSchema.parse({
      enabled: true,
      tier: "gold",
      week_start: "2026-12-07",
      week_ends_at: "2026-12-14T00:00:00+00:00",
      entry_outcome: "new",
      members: [{ user_id: USER, username: "ana", xp: 10, rank: 1, is_me: true }],
    });
    expect(parsed.enabled).toBe(true);
  });

  it("aceita quem desligou a liga (sem tier nem membros)", () => {
    const parsed = leagueResponseSchema.parse({
      enabled: false,
      tier: null,
      week_start: "2026-12-07",
      week_ends_at: "2026-12-14T00:00:00+00:00",
      entry_outcome: null,
      members: [],
    });
    expect(parsed.enabled).toBe(false);
  });
});
