import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyCallStateOverrides,
  createCallPresenceTracker,
  PRESENCE_MAX_TRACKS,
  PRESENCE_WINDOW_MS,
} from "@/modules/messaging/voice-call/call-presence-tracker";
import type { CallParticipantPresence } from "@/modules/messaging/voice-call/voice-call-types";

const presence = (stateSeq: number, muted: boolean): CallParticipantPresence => ({
  userId: "u",
  username: "ana",
  fullName: "Ana",
  avatarUrl: null,
  sessionId: "s",
  muted,
  deafened: false,
  cameraEnabled: false,
  screenSharing: false,
  joinedAt: "2026-12-07T00:00:00Z",
  stateSeq,
});

describe("limite de presence da chamada", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("não passa do limite com cliques rápidos e envia o estado final depois", () => {
    const track = vi.fn();
    const tracker = createCallPresenceTracker(track);

    for (let click = 0; click < 40; click += 1) {
      tracker.request();
      vi.advanceTimersByTime(100);
    }
    expect(track).toHaveBeenCalledTimes(PRESENCE_MAX_TRACKS);

    vi.advanceTimersByTime(PRESENCE_WINDOW_MS);
    expect(track).toHaveBeenCalledTimes(PRESENCE_MAX_TRACKS + 1);
  });

  it("libera o envio logo após reassinar o canal", () => {
    const track = vi.fn();
    const tracker = createCallPresenceTracker(track);
    for (let i = 0; i < 5; i += 1) tracker.request();
    tracker.reset();
    tracker.request();
    expect(track).toHaveBeenCalledTimes(PRESENCE_MAX_TRACKS + 1);
  });

  it("prefere o estado por broadcast somente quando ele é mais novo", () => {
    const raw = { u: [presence(2, false)] };
    expect(
      applyCallStateOverrides(raw, new Map([["u", presence(3, true)]])).u?.[0]?.muted,
    ).toBe(true);
    expect(
      applyCallStateOverrides(raw, new Map([["u", presence(1, true)]])).u?.[0]?.muted,
    ).toBe(false);
  });
});
