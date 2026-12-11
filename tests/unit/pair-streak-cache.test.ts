import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CoditSupabaseClient } from "@/lib/supabase/client";
import {
  invalidateStreakPairsCache,
  listMyStreakPairs,
} from "@/modules/gamification/pair-streak-service";

const ME = "0e6d0a4c-1b2c-4d3e-8f90-a1b2c3d4e5f6";
const OTHER = "1f7e1b5d-2c3d-4e4f-9a01-b2c3d4e5f607";

function pairRow(id: string) {
  return {
    id,
    status: "active",
    invited_by_me: true,
    current_streak: 3,
    best_streak: 5,
    last_both_date: null,
    me_today: false,
    partner_today: false,
    partner: { id: OTHER, username: "ana", full_name: null, avatar_url: null },
  };
}

function fakeClient(state: { userId: string | null }) {
  const rpc = vi.fn(async () => ({
    data: [pairRow(state.userId === ME ? "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" : "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb")],
    error: null,
  }));
  const client = {
    rpc,
    auth: {
      getSession: async () => ({
        data: { session: state.userId ? { user: { id: state.userId } } : null },
      }),
    },
  } as unknown as CoditSupabaseClient;
  return { client, rpc };
}

describe("cache de listMyStreakPairs (U4)", () => {
  beforeEach(() => invalidateStreakPairsCache());

  it("reaproveita a resposta do mesmo usuário em sequência curta", async () => {
    const { client, rpc } = fakeClient({ userId: ME });
    await listMyStreakPairs(client);
    await listMyStreakPairs(client);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("não entrega as duplas de uma pessoa para outra que entrou em seguida", async () => {
    const state = { userId: ME as string | null };
    const { client, rpc } = fakeClient(state);
    const first = await listMyStreakPairs(client);
    state.userId = OTHER;
    const second = await listMyStreakPairs(client);
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(second[0]?.id).not.toBe(first[0]?.id);
  });

  it("invalidar (logout) força nova consulta", async () => {
    const { client, rpc } = fakeClient({ userId: ME });
    await listMyStreakPairs(client);
    invalidateStreakPairsCache();
    await listMyStreakPairs(client);
    expect(rpc).toHaveBeenCalledTimes(2);
  });
});
