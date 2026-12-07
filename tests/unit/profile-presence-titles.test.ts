import { describe, expect, it } from "vitest";
import { normalizeProfileRow } from "@/modules/profiles/profile-service";
import {
  computeStatusExpiry,
  resolvePresence,
  type PresenceRecord,
} from "@/modules/profiles/presence";
import { formatTitleHint, parseTitleProgress } from "@/modules/profiles/titles";

const NOW = new Date("2026-12-07T12:00:00Z");

const record: PresenceRecord = {
  presence: "dnd",
  status_emoji: "💻",
  status_text: "Codando",
  expires_at: null,
  last_seen_at: "2026-12-07T11:59:00Z",
};

describe("presença e status", () => {
  it("calcula a validade escolhida", () => {
    expect(computeStatusExpiry("never", NOW)).toBeNull();
    expect(computeStatusExpiry("1h", NOW)).toBe("2026-12-07T13:00:00.000Z");
    expect(computeStatusExpiry("7d", NOW)).toBe("2026-12-14T12:00:00.000Z");
    const today = new Date(computeStatusExpiry("today", NOW)!);
    expect(today.getTime()).toBeGreaterThan(NOW.getTime());
    expect(today.getDate()).toBe(NOW.getDate());
  });

  it("mostra offline sem sinal recente e esconde status vencido", () => {
    expect(resolvePresence(record, NOW.getTime()).presence).toBe("dnd");
    expect(
      resolvePresence(
        { ...record, last_seen_at: "2026-12-07T11:00:00Z" },
        NOW.getTime(),
      ).presence,
    ).toBe("offline");
    expect(
      resolvePresence(
        { ...record, expires_at: "2026-12-07T11:00:00Z" },
        NOW.getTime(),
      ),
    ).toMatchObject({ text: null, emoji: null });
  });

  it("preserva status, presença e título ao normalizar o perfil", () => {
    const profile = normalizeProfileRow({
      id: "u1",
      octopy_status_text: "Codando",
      presence_pref: "idle",
      active_title_id: "first_project",
    } as unknown as Parameters<typeof normalizeProfileRow>[0]);
    expect(profile).toMatchObject({
      octopy_status_text: "Codando",
      presence_pref: "idle",
      active_title_id: "first_project",
    });
  });
});

describe("títulos", () => {
  it("rejeita resposta inesperada e mostra o progresso na dica", () => {
    expect(parseTitleProgress({ metrics: {} })).toBeNull();
    expect(
      formatTitleHint(
        { description: "Conclua 10 lições.", metric: "lessons_completed", threshold: 10 },
        { lessons_completed: 3 },
      ),
    ).toBe("Conclua 10 lições. (3/10)");
  });
});
