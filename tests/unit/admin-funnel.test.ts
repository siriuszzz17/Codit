import { describe, expect, it, vi } from "vitest";

import {
  adminProductFunnelSchema,
  buildFunnelSteps,
  getAdminProductFunnel,
} from "@/modules/admin/admin-funnel";
import type { CoditSupabaseClient } from "@/lib/supabase/client";

const SAMPLE = {
  since: "2026-11-10T00:00:00Z",
  signups: 40,
  first_attempt: 30,
  first_pass: 24,
  eligible_d1: 36,
  returned_d1: 18,
  eligible_d7: 20,
  returned_d7: 5,
  exam_done: 4,
};

function clientReturning(data: unknown, error: unknown = null) {
  const rpc = vi.fn().mockResolvedValue({ data, error });
  return { client: { rpc } as unknown as CoditSupabaseClient, rpc };
}

describe("admin-funnel", () => {
  it("valida a resposta da RPC e trata contagens inválidas como zero", () => {
    const parsed = adminProductFunnelSchema.parse({ ...SAMPLE, exam_done: "x" });
    expect(parsed.signups).toBe(40);
    expect(parsed.exam_done).toBe(0);
  });

  it("monta as etapas com a base certa de cada taxa", () => {
    const steps = buildFunnelSteps(adminProductFunnelSchema.parse(SAMPLE));
    expect(steps.map((s) => [s.key, s.count, s.base, s.percent])).toEqual([
      ["signups", 40, 40, 100],
      ["first_attempt", 30, 40, 75],
      ["first_pass", 24, 40, 60],
      ["returned_d1", 18, 36, 50],
      ["returned_d7", 5, 20, 25],
      ["exam_done", 4, 40, 10],
    ]);
  });

  it("não divide por zero quando a coorte está vazia", () => {
    const empty = adminProductFunnelSchema.parse({ since: SAMPLE.since });
    expect(buildFunnelSteps(empty).every((s) => s.percent === 0)).toBe(true);
  });

  it("limita a janela entre 1 e 365 dias", async () => {
    const { client, rpc } = clientReturning(SAMPLE);
    await getAdminProductFunnel(9999, client);
    expect(rpc).toHaveBeenCalledWith("admin_product_funnel", { p_days: 365 });
    await getAdminProductFunnel(0, client);
    expect(rpc).toHaveBeenLastCalledWith("admin_product_funnel", { p_days: 30 });
  });

  it("traduz o erro de permissão para a equipe", async () => {
    const { client } = clientReturning(null, { code: "42501" });
    await expect(getAdminProductFunnel(30, client)).rejects.toThrow(
      "Acesso restrito à equipe.",
    );
  });

  it("rejeita payload fora do contrato", async () => {
    const { client } = clientReturning({ nope: true });
    await expect(getAdminProductFunnel(30, client)).rejects.toThrow(
      "Resposta inesperada do funil.",
    );
  });
});
