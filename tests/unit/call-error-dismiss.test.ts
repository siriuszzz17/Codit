import { describe, expect, it } from "vitest";
import { VoiceCallSessionManager } from "@/modules/messaging/voice-call-manager";

describe("VoiceCallSessionManager.clearError", () => {
  it("não reenvia o erro dispensado nos próximos snapshots", async () => {
    const errors: Array<string | null> = [];
    const manager = new VoiceCallSessionManager({
      client: {} as never,
      conversationId: "conv-1",
      conversationTitle: "Chamada",
      isGroup: false,
      localUser: {
        userId: "user-1",
        username: "ana",
        fullName: "Ana",
        avatarUrl: null,
      },
      allowedMemberIds: ["user-1"],
      onStateChange: (snapshot) => errors.push(snapshot.error),
      onCallTimeout: () => {},
    });

    // Sem câmera no ambiente de teste: a falha fica guardada no manager.
    await expect(manager.startCamera()).rejects.toThrow();
    expect(errors.at(-1)).toBeTruthy();

    manager.clearError();
    expect(errors.at(-1)).toBeNull();
    expect(manager.getSnapshot().error).toBeNull();
  });
});
