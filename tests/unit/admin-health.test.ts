import { describe, expect, it } from "vitest";

import {
  adminHealthSummarySchema,
  ratioPercent,
} from "@/modules/admin/admin-health";

describe("admin-health", () => {
  it("valida o resumo vindo da RPC", () => {
    const parsed = adminHealthSummarySchema.parse({
      since: "2026-12-01T00:00:00Z",
      errors: {
        total: 3,
        affected_users: 2,
        by_source: [{ source: "window_error", count: 3 }],
        top: [
          {
            error_type: "Error",
            message: "x",
            route: "/a",
            count: 3,
            last_at: "2026-12-02T00:00:00Z",
          },
        ],
      },
      calls: { by_status: { ended: 4 }, end_reasons: [] },
      push: { devices: 9, active_7d: 6, notifications: 25 },
      lessons: [{ runtime: "client_iframe", total: 10, passed: 7 }],
    });
    expect(parsed.calls.by_status.ended).toBe(4);
  });

  it("calcula percentuais sem dividir por zero", () => {
    expect(ratioPercent(7, 10)).toBe(70);
    expect(ratioPercent(1, 0)).toBe(0);
  });
});
