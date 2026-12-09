import { describe, expect, it, vi } from "vitest";

import {
  createActivityTracker,
  normalizeActivityName,
} from "@/modules/profiles/activity";
import {
  PRESENCE_HEARTBEAT_MS,
  PRESENCE_STALE_MS,
  resolvePresence,
} from "@/modules/profiles/presence";

function setup() {
  const state = { game: "", time: 0 };
  const publish = vi.fn(async () => true);
  const tracker = createActivityTracker({
    publish,
    readPrefs: () => ({ manualGame: state.game }),
    now: () => state.time,
  });
  return { state, publish, tracker };
}

describe("atividade", () => {
  it("não publica nada sem jogo e só limpa o que ela mesma publicou", async () => {
    const { state, publish, tracker } = setup();
    await tracker.tick();
    expect(publish).not.toHaveBeenCalled();

    state.game = "Celeste";
    await tracker.tick();
    state.game = "";
    await tracker.tick();
    expect(publish.mock.calls).toEqual([["Celeste"], [null]]);
  });

  it("reenvia o mesmo jogo só no intervalo do heartbeat", async () => {
    const { state, publish, tracker } = setup();
    state.game = "Celeste";
    await tracker.tick();
    await tracker.tick();
    expect(publish).toHaveBeenCalledTimes(1);

    state.time = PRESENCE_HEARTBEAT_MS;
    await tracker.tick();
    expect(publish).toHaveBeenCalledTimes(2);
  });

  it("mantém o estado quando a publicação falha e tenta de novo", async () => {
    const { state, publish, tracker } = setup();
    state.game = "Celeste";
    publish.mockRejectedValueOnce(new Error("rede"));
    await tracker.tick();
    await tracker.tick();
    expect(publish).toHaveBeenCalledTimes(2);
  });

  it("não expõe detecção automática de processos", async () => {
    const activity = await import("@/modules/profiles/activity");
    expect("detectRunningGame" in activity).toBe(false);
  });

  it("limpa caracteres de controle e corta o nome", () => {
    expect(normalizeActivityName("  Hades\n2  ")).toBe("Hades 2");
    expect(normalizeActivityName("x".repeat(80))).toHaveLength(64);
    expect(normalizeActivityName(null)).toBe("");
  });

  it("esconde atividade vencida ou de quem está offline", () => {
    const now = Date.parse("2026-12-07T12:00:00Z");
    const recent = new Date(now - 1000).toISOString();
    const old = new Date(now - PRESENCE_STALE_MS).toISOString();
    const record = {
      presence: "online" as const,
      status_emoji: null,
      status_text: null,
      expires_at: null,
      last_seen_at: recent,
      activity_name: "Celeste",
      activity_seen_at: recent,
    };
    expect(resolvePresence(record, now).activity).toBe("Celeste");
    expect(
      resolvePresence({ ...record, activity_seen_at: old }, now).activity,
    ).toBeNull();
    expect(
      resolvePresence({ ...record, last_seen_at: old }, now).activity,
    ).toBeNull();
  });
});
