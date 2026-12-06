import { describe, expect, it } from "vitest";
import { buildRingingNotice } from "@/modules/messaging/voice-call/ringing-recovery";
import { shouldRaiseSystemAlert } from "@/modules/notifications/system-notifications";

const now = Date.parse("2026-12-05T12:00:00Z");
const session = {
  id: "11111111-1111-4111-8111-111111111111",
  conversation_id: "22222222-2222-4222-8222-222222222222",
  caller_id: "33333333-3333-4333-8333-333333333333",
  has_video: false,
  started_at: "2026-12-05T11:59:40Z",
  expires_at: "2026-12-05T12:00:40Z",
};
const caller = { full_name: "Ana Lima", username: "ana", avatar_url: null };

describe("ringing call recovered after opening from a push", () => {
  it("builds the incoming notice with the time that is left", () => {
    const notice = buildRingingNotice(
      session,
      { kind: "direct", title: null },
      caller,
      now,
    );
    expect(notice).toMatchObject({
      callId: session.id,
      conversationTitle: "Ana Lima",
      isGroup: false,
      callerName: "Ana Lima",
      timeoutSeconds: 40,
      sentAt: "2026-12-05T12:00:00.000Z",
    });
  });

  it("ignores calls about to expire and uses the group title", () => {
    expect(
      buildRingingNotice(
        { ...session, expires_at: "2026-12-05T12:00:05Z" },
        null,
        caller,
        now,
      ),
    ).toBeNull();
    expect(
      buildRingingNotice(
        session,
        { kind: "group", title: "Time" },
        caller,
        now,
      ),
    ).toMatchObject({ isGroup: true, conversationTitle: "Time" });
  });
});

describe("system alert", () => {
  it("rings for calls when the window is visible but not focused", () => {
    expect(shouldRaiseSystemAlert("voice_call", "visible", false)).toBe(true);
    expect(shouldRaiseSystemAlert("voice_call", "visible", true)).toBe(false);
    expect(shouldRaiseSystemAlert("message", "visible", false)).toBe(false);
    expect(shouldRaiseSystemAlert("message", "hidden", false)).toBe(true);
  });
});
