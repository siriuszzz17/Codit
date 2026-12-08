import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearAppToasts,
  emitUndoableToast,
  getAppToastsSnapshot,
  runAppToastAction,
} from "@/lib/app-toast";
import {
  UI_EVENT_CATEGORY,
  UI_HAPTIC_PATTERNS,
  UI_SOUND_RECIPES,
  volumeToGain,
  type UiFeedbackEvent,
} from "@/lib/feedback/ui-feedback";
import { diffCallFeedback } from "@/modules/messaging/voice-call/call-feedback";
import {
  DEFAULT_FEEDBACK_PREFS,
  isDefaultFeedbackPrefs,
  isSoundCategoryEnabled,
  normalizeFeedbackPrefs,
} from "@/modules/settings/feedback-settings";

describe("feedback prefs", () => {
  it("falls back to defaults for junk input", () => {
    expect(normalizeFeedbackPrefs(null)).toEqual(DEFAULT_FEEDBACK_PREFS);
    expect(normalizeFeedbackPrefs({ volume: "x", haptics: "yes" })).toEqual(
      DEFAULT_FEEDBACK_PREFS,
    );
  });

  it("clamps volume and keeps interface sounds off by default", () => {
    const prefs = normalizeFeedbackPrefs({ volume: 400 });
    expect(prefs.volume).toBe(100);
    expect(prefs.interface).toBe(false);
    expect(isDefaultFeedbackPrefs(DEFAULT_FEEDBACK_PREFS)).toBe(true);
  });

  it("gates categories by master switch and volume", () => {
    expect(isSoundCategoryEnabled(DEFAULT_FEEDBACK_PREFS, "messages")).toBe(true);
    expect(isSoundCategoryEnabled(DEFAULT_FEEDBACK_PREFS, "interface")).toBe(false);
    expect(
      isSoundCategoryEnabled({ ...DEFAULT_FEEDBACK_PREFS, soundsEnabled: false }, "messages"),
    ).toBe(false);
    expect(
      isSoundCategoryEnabled({ ...DEFAULT_FEEDBACK_PREFS, volume: 0 }, "learning"),
    ).toBe(false);
  });
});

describe("ui sound recipes", () => {
  const events = Object.keys(UI_SOUND_RECIPES) as UiFeedbackEvent[];

  it("maps every event to a category and a haptic entry", () => {
    for (const event of events) {
      expect(UI_EVENT_CATEGORY[event]).toBeDefined();
      expect(event in UI_HAPTIC_PATTERNS).toBe(true);
    }
  });

  it("keeps every sound short and quiet", () => {
    for (const event of events) {
      const tones = UI_SOUND_RECIPES[event];
      expect(tones.length).toBeGreaterThan(0);
      const end = Math.max(...tones.map((tone) => tone.at + tone.duration));
      expect(end).toBeLessThanOrEqual(0.8);
      for (const tone of tones) {
        expect(tone.gain).toBeGreaterThan(0);
        expect(tone.gain).toBeLessThanOrEqual(0.5);
        expect(tone.freq).toBeGreaterThanOrEqual(150);
      }
    }
  });

  it("maps volume to a bounded perceptual gain", () => {
    expect(volumeToGain(0)).toBe(0);
    expect(volumeToGain(100)).toBeCloseTo(0.5);
    expect(volumeToGain(40)).toBeLessThan(0.2);
    expect(volumeToGain(-5)).toBe(0);
  });
});

describe("diffCallFeedback", () => {
  const participant = (userId: string) => ({
    userId,
    username: userId,
    fullName: userId,
    avatarUrl: null,
    sessionId: `s-${userId}`,
    muted: false,
    deafened: false,
    cameraEnabled: false,
    screenSharing: false,
    joinedAt: "2026-12-08T00:00:00Z",
  });
  const base = {
    callId: "c1",
    status: "connected" as const,
    isMuted: false,
    participants: [participant("me")],
  };

  it("plays join when the call connects and leave when it ends", () => {
    expect(diffCallFeedback(null, { ...base, status: "connecting" })).toBeNull();
    expect(diffCallFeedback({ ...base, status: "connecting" }, base)).toBe("callJoin");
    expect(diffCallFeedback(base, null)).toBe("callLeave");
  });

  it("plays mute/unmute and participant changes", () => {
    expect(diffCallFeedback(base, { ...base, isMuted: true })).toBe("mute");
    expect(diffCallFeedback({ ...base, isMuted: true }, base)).toBe("unmute");
    const withFriend = { ...base, participants: [participant("me"), participant("ana")] };
    expect(diffCallFeedback(base, withFriend)).toBe("callJoin");
    expect(diffCallFeedback(withFriend, base)).toBe("callLeave");
    expect(diffCallFeedback(base, { ...base })).toBeNull();
  });
});

describe("emitUndoableToast", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    (globalThis as unknown as { window?: object }).window = {};
    clearAppToasts();
  });

  afterEach(() => {
    clearAppToasts();
    vi.useRealTimers();
    delete (globalThis as unknown as { window?: object }).window;
  });

  it("commits after the timeout when not undone", () => {
    const onCommit = vi.fn();
    const onUndo = vi.fn();
    emitUndoableToast({ title: "Mensagem apagada", onCommit, onUndo, durationMs: 1000 });
    expect(getAppToastsSnapshot()[0]?.action?.label).toBe("Desfazer");
    vi.advanceTimersByTime(1000);
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onUndo).not.toHaveBeenCalled();
  });

  it("undo cancels the commit", () => {
    const onCommit = vi.fn();
    const onUndo = vi.fn();
    emitUndoableToast({ title: "Projeto removido", onCommit, onUndo, durationMs: 1000 });
    const toast = getAppToastsSnapshot()[0];
    expect(toast).toBeDefined();
    runAppToastAction(toast!.id);
    vi.advanceTimersByTime(2000);
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(onCommit).not.toHaveBeenCalled();
    expect(getAppToastsSnapshot()).toHaveLength(0);
  });
});
