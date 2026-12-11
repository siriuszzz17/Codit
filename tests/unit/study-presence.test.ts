import { describe, expect, it } from "vitest";

import { ACTIVITY_NAME_MAX } from "@/modules/profiles/activity";
import { resolvePresence, type PresenceRecord } from "@/modules/profiles/presence";
import {
  buildStudyActivityName,
  normalizeStudyPresencePrefs,
  selectStudyingFriends,
} from "@/modules/profiles/study-presence";

const NOW = Date.parse("2026-12-10T15:00:00Z");
const fresh = new Date(NOW - 60_000).toISOString();
const fresher = new Date(NOW - 10_000).toISOString();
const stale = new Date(NOW - 6 * 60_000).toISOString();

function record(
  userId: string,
  patch: Partial<PresenceRecord> = {},
): PresenceRecord & { user_id: string } {
  return {
    user_id: userId,
    presence: "online",
    status_emoji: null,
    status_text: null,
    expires_at: null,
    last_seen_at: fresh,
    activity_name: "Python · Listas",
    activity_kind: "study",
    activity_seen_at: fresh,
    ...patch,
  };
}

describe("presença de estudo: texto", () => {
  it("junta linguagem e título", () => {
    expect(buildStudyActivityName("Python", "Listas e médias")).toBe(
      "Python · Listas e médias",
    );
  });

  it("corta títulos longos sem passar do limite do servidor", () => {
    const name = buildStudyActivityName("TypeScript", "x".repeat(200));
    expect(name.length).toBeLessThanOrEqual(ACTIVITY_NAME_MAX);
    expect(name.startsWith("TypeScript · x")).toBe(true);
    expect(name.endsWith("…")).toBe(true);
  });

  it("remove caracteres de controle e espaços sobrando", () => {
    expect(buildStudyActivityName(" SQL ", "Linha\u0000 um\n")).toBe("SQL · Linha  um");
  });

  it("sem título publica só a linguagem; sem nada, nada", () => {
    expect(buildStudyActivityName("HTML/CSS", "   ")).toBe("HTML/CSS");
    expect(buildStudyActivityName("", "")).toBe("");
  });

  it("opção desligada por padrão, guardada por conta", () => {
    expect(normalizeStudyPresencePrefs(null).byUser).toEqual({});
    expect(
      normalizeStudyPresencePrefs({ byUser: { a: true, b: "sim", c: false } }).byUser,
    ).toEqual({ a: true, c: false });
  });
});

describe("presença de estudo: tipo da atividade", () => {
  it("sem tipo, a atividade antiga continua sendo jogo", () => {
    const resolved = resolvePresence(
      record("a", { activity_kind: null, activity_name: "Celeste" }),
      NOW,
    );
    expect(resolved.activity).toBe("Celeste");
    expect(resolved.activityKind).toBe("game");
  });

  it("estudo vem marcado e some quando vence", () => {
    expect(resolvePresence(record("a"), NOW).activityKind).toBe("study");
    const expired = resolvePresence(record("a", { activity_seen_at: stale }), NOW);
    expect(expired.activity).toBeNull();
    expect(expired.activityKind).toBeNull();
  });
});

describe("amigos estudando agora", () => {
  const friends = [
    { id: "a", name: "Ana" },
    { id: "b", name: "Bia" },
    { id: "c", name: "Caio" },
    { id: "d", name: "Duda" },
    { id: "e", name: "Edu" },
  ];

  it("só amigos com estudo não vencido, sem bloqueados, no máximo 3, mais recentes primeiro", () => {
    const records = [
      record("a"),
      record("b", { activity_seen_at: fresher }),
      record("c", { activity_kind: "game", activity_name: "Celeste" }),
      record("d", { activity_seen_at: stale }),
      record("e"),
      record("x"), // não é amigo
    ];
    const selected = selectStudyingFriends({
      friends,
      records,
      blockedIds: ["e"],
      now: NOW,
    });
    expect(selected.map((item) => item.friend.id)).toEqual(["b", "a"]);
    expect(selected[0]?.activity).toBe("Python · Listas");
  });

  it("ignora offline/invisível e respeita o limite", () => {
    const many = Array.from({ length: 6 }, (_, index) => ({ id: `f${index}` }));
    const records = many.map((friend) => record(friend.id));
    records[0] = record("f0", { presence: "offline" });
    const selected = selectStudyingFriends({ friends: many, records, now: NOW });
    expect(selected).toHaveLength(3);
    expect(selected.some((item) => item.friend.id === "f0")).toBe(false);
  });
});
