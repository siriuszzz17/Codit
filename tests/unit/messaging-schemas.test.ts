import { describe, expect, it } from "vitest";
import {
  CALL_RINGING_TIMEOUT_MS,
  CALL_RINGING_TIMEOUT_SECONDS,
  callSignalEnvelopeSchema,
  callTimeoutNoticeSchema,
  canEditChatMessage,
  createGroupConversationSchema,
  DEFAULT_WEBRTC_ICE_SERVERS,
  editChatMessageSchema,
  formatAudioDuration,
  formatChatFileSize,
  MAX_CHAT_AUDIO_BYTES,
  MAX_CHAT_AUDIO_DURATION_MS,
  MAX_CHAT_FILE_BYTES,
  MAX_GROUP_INVITEES,
  MAX_GROUP_MEMBERS,
  MESSAGE_EDIT_WINDOW_MS,
  resolveWebRtcIceServers,
  sendChatMessageSchema,
  validateChatAttachmentFile,
  validateChatAudioFile,
  validateGroupMemberAddition,
} from "@/modules/messaging/messaging-schemas";
import {
  computeCallFailureHint,
  extractPeerDiagnosticsFromStats,
  hasTurnIceServerConfigured,
} from "@/modules/messaging/voice-call-manager";

function makeUuid(index: number): string {
  const hex = String(index).padStart(12, "0");
  return `11111111-1111-4111-8111-${hex}`;
}

describe("messaging-schemas", () => {
  it("validates chat message trimming and max length", () => {
    expect(sendChatMessageSchema.safeParse({ content: "   " }).success).toBe(
      false,
    );

    const ok = sendChatMessageSchema.safeParse({ content: "  Olá amigo!  " });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.content).toBe("Olá amigo!");
    }

    expect(
      sendChatMessageSchema.safeParse({ content: "a".repeat(2001) }).success,
    ).toBe(false);
  });

  it("enforces group creation size bounds up to 10 total members (RN-502)", () => {
    expect(MAX_GROUP_MEMBERS).toBe(10);
    expect(MAX_GROUP_INVITEES).toBe(9);

    expect(
      createGroupConversationSchema.safeParse({
        title: "Grupo TCC",
        memberIds: [],
      }).success,
    ).toBe(false);

    const nineUnique = Array.from({ length: 9 }, (_, i) => makeUuid(i + 1));
    const atLimit = createGroupConversationSchema.safeParse({
      title: "  Grupo TCC  ",
      memberIds: [...nineUnique, nineUnique[0]],
    });
    expect(atLimit.success).toBe(true);
    if (atLimit.success) {
      expect(atLimit.data.title).toBe("Grupo TCC");
      expect(atLimit.data.memberIds).toHaveLength(9);
    }

    const tenInvitees = Array.from({ length: 10 }, (_, i) => makeUuid(i + 1));
    const overLimit = createGroupConversationSchema.safeParse({
      title: "Grupo Lotado",
      memberIds: tenInvitees,
    });
    expect(overLimit.success).toBe(false);
  });

  it("validates incremental group member additions against the 10-person ceiling (RN-502)", () => {
    const existing = Array.from({ length: 8 }, (_, i) => makeUuid(i + 1));

    const validAdd = validateGroupMemberAddition(8, existing, [
      makeUuid(9),
      makeUuid(10),
      makeUuid(1),
    ]);
    expect(validAdd).toEqual({
      ok: true,
      newMemberIds: [makeUuid(9), makeUuid(10)],
    });

    const exceedAdd = validateGroupMemberAddition(9, existing, [
      makeUuid(9),
      makeUuid(10),
    ]);
    expect(exceedAdd.ok).toBe(false);

    const fullGroup = validateGroupMemberAddition(10, existing, [makeUuid(9)]);
    expect(fullGroup.ok).toBe(false);

    const onlyExisting = validateGroupMemberAddition(8, existing, [makeUuid(1)]);
    expect(onlyExisting.ok).toBe(false);
  });

  it("validates WebRTC signaling envelopes and resolves ICE server overrides safely", () => {
    const validSignal = callSignalEnvelopeSchema.safeParse({
      conversationId: makeUuid(1),
      fromUserId: makeUuid(2),
      toUserId: makeUuid(3),
      fromSessionId: "sess-1",
      kind: "offer",
      sdp: { type: "offer", sdp: "v=0..." },
    });
    expect(validSignal.success).toBe(true);

    const invalidSignal = callSignalEnvelopeSchema.safeParse({
      conversationId: "not-a-uuid",
      fromUserId: makeUuid(2),
      toUserId: makeUuid(3),
      fromSessionId: "sess-1",
      kind: "hangup",
    });
    expect(invalidSignal.success).toBe(false);

    expect(resolveWebRtcIceServers("")).toEqual(DEFAULT_WEBRTC_ICE_SERVERS);
    expect(resolveWebRtcIceServers("invalid-json")).toEqual(
      DEFAULT_WEBRTC_ICE_SERVERS,
    );
    expect(
      resolveWebRtcIceServers(
        JSON.stringify([{ urls: "https://not-ice.example" }]),
      ),
    ).toEqual(DEFAULT_WEBRTC_ICE_SERVERS);

    const customTurn = [
      {
        urls: ["stun:stun.example.org:3478", "turn:turn.example.org:3478"],
        username: "codit",
        credential: "secret",
      },
    ];
    expect(resolveWebRtcIceServers(JSON.stringify(customTurn))).toEqual(
      customTurn,
    );

    expect(CALL_RINGING_TIMEOUT_SECONDS).toBe(60);
    expect(CALL_RINGING_TIMEOUT_MS).toBe(60_000);

    expect(
      callSignalEnvelopeSchema.safeParse({
        conversationId: makeUuid(1),
        fromUserId: makeUuid(2),
        toUserId: makeUuid(3),
        fromSessionId: "sess-1",
        kind: "video-track-state",
        trackKind: "camera",
        active: true,
        streamId: "cam-stream-1",
      }).success,
    ).toBe(true);

    expect(
      callSignalEnvelopeSchema.safeParse({
        conversationId: makeUuid(1),
        fromUserId: makeUuid(2),
        toUserId: makeUuid(3),
        fromSessionId: "sess-1",
        kind: "call-timeout",
        reason: "missed",
        timedOutAt: new Date().toISOString(),
      }).success,
    ).toBe(false);

    expect(
      callTimeoutNoticeSchema.safeParse({
        callId: makeUuid(4),
        conversationId: makeUuid(1),
        callerId: makeUuid(2),
        reason: "missed",
        timedOutAt: new Date().toISOString(),
      }).success,
    ).toBe(true);
  });

  it("validates replyToMessageId (B1) and message edit window rules (B2)", () => {
    expect(
      sendChatMessageSchema.safeParse({
        content: "Respondendo!",
        replyToMessageId: makeUuid(7),
      }).success,
    ).toBe(true);
    expect(
      sendChatMessageSchema.safeParse({
        content: "Inválido",
        replyToMessageId: "not-a-uuid",
      }).success,
    ).toBe(false);

    expect(editChatMessageSchema.safeParse({ content: "  " }).success).toBe(
      false,
    );
    expect(
      editChatMessageSchema.safeParse({ content: "Editado" }).success,
    ).toBe(true);

    const nowMs = Date.parse("2026-12-03T12:00:00.000Z");
    const authorId = makeUuid(1);
    const otherId = makeUuid(2);

    expect(
      canEditChatMessage(
        {
          sender_id: authorId,
          message_type: "text",
          created_at: new Date(nowMs - MESSAGE_EDIT_WINDOW_MS + 1000).toISOString(),
          deleted_at: null,
        },
        authorId,
        nowMs,
      ),
    ).toBe(true);

    expect(
      canEditChatMessage(
        {
          sender_id: authorId,
          message_type: "text",
          created_at: new Date(nowMs - MESSAGE_EDIT_WINDOW_MS - 1000).toISOString(),
          deleted_at: null,
        },
        authorId,
        nowMs,
      ),
    ).toBe(false);

    expect(
      canEditChatMessage(
        {
          sender_id: authorId,
          message_type: "text",
          created_at: new Date(nowMs - 5000).toISOString(),
          deleted_at: null,
        },
        otherId,
        nowMs,
      ),
    ).toBe(false);

    expect(
      canEditChatMessage(
        {
          sender_id: authorId,
          message_type: "image",
          created_at: new Date(nowMs - 5000).toISOString(),
          deleted_at: null,
        },
        authorId,
        nowMs,
      ),
    ).toBe(false);
  });

  it("enforces safe file allowlist and 5 MB limit for chat attachments (B5)", () => {
    expect(
      validateChatAttachmentFile({
        name: "notas.md",
        type: "text/markdown",
        size: 1024,
      }),
    ).toMatchObject({ ok: true, extension: "md", mimeType: "text/markdown" });

    expect(
      validateChatAttachmentFile({
        name: "dados.csv",
        type: "",
        size: 2048,
      }),
    ).toMatchObject({ ok: true, extension: "csv", mimeType: "text/csv" });

    expect(
      validateChatAttachmentFile({
        name: "script.html",
        type: "text/html",
        size: 512,
      }).ok,
    ).toBe(false);

    expect(
      validateChatAttachmentFile({
        name: "payload.exe",
        type: "application/octet-stream",
        size: 512,
      }).ok,
    ).toBe(false);

    expect(
      validateChatAttachmentFile({
        name: "falso.txt",
        type: "text/html",
        size: 512,
      }).ok,
    ).toBe(false);

    expect(
      validateChatAttachmentFile({
        name: "grande.pdf",
        type: "application/pdf",
        size: MAX_CHAT_FILE_BYTES + 1,
      }).ok,
    ).toBe(false);

    expect(formatChatFileSize(512)).toBe("512 B");
    expect(formatChatFileSize(2048)).toBe("2.0 KB");
    expect(formatChatFileSize(2 * 1024 * 1024)).toBe("2.00 MB");
  });

  it("extracts WebRTC call diagnostics and failure hints from getStats (B6)", () => {
    expect(
      hasTurnIceServerConfigured([{ urls: "stun:stun.l.google.com:19302" }]),
    ).toBe(false);
    expect(
      hasTurnIceServerConfigured([{ urls: "turns:turn.codit.app:5349" }]),
    ).toBe(true);

    const fakeStats = [
      {
        id: "transport-1",
        type: "transport",
        selectedCandidatePairId: "pair-1",
      },
      {
        id: "pair-1",
        type: "candidate-pair",
        nominated: true,
        state: "succeeded",
        localCandidateId: "local-1",
        remoteCandidateId: "remote-1",
        currentRoundTripTime: 0.042,
      },
      {
        id: "local-1",
        type: "local-candidate",
        candidateType: "relay",
      },
      {
        id: "remote-1",
        type: "remote-candidate",
        candidateType: "srflx",
      },
      {
        id: "in-audio",
        type: "inbound-rtp",
        packetsLost: 2,
        packetsReceived: 98,
      },
    ];

    const diag = extractPeerDiagnosticsFromStats(fakeStats, {
      remoteUserId: makeUuid(9),
      remoteLabel: "Colega",
      iceConnectionState: "connected",
      connectionState: "connected",
    });

    expect(diag).toEqual({
      remoteUserId: makeUuid(9),
      remoteLabel: "Colega",
      iceConnectionState: "connected",
      connectionState: "connected",
      candidateType: "relay",
      usingTurn: true,
      localProtocol: "unknown",
      relayProtocol: "unknown",
      packetsLost: 2,
      packetLossPct: 2,
      rttMs: 42,
      jitterMs: null,
      connectMs: null,
    });

    expect(
      computeCallFailureHint(false, [
        { ...diag, iceConnectionState: "failed", usingTurn: false },
      ]),
    ).toContain("sem servidor TURN");

    expect(
      computeCallFailureHint(true, [
        { ...diag, iceConnectionState: "failed", usingTurn: true },
      ]),
    ).toContain("com TURN ativo");
  });

  it("validates chat audio files, size limit (5 MB), duration limit (2 min) and formatting", () => {
    expect(
      validateChatAudioFile({
        type: "audio/webm;codecs=opus",
        size: 64_000,
        durationMs: 12_500,
      }),
    ).toMatchObject({
      ok: true,
      extension: "webm",
      mimeType: "audio/webm",
      durationMs: 12_500,
    });

    expect(
      validateChatAudioFile({
        type: "audio/mp4;codecs=mp4a.40.2",
        size: 128_000,
        durationMs: 30_000,
      }),
    ).toMatchObject({
      ok: true,
      extension: "m4a",
      mimeType: "audio/mp4",
      durationMs: 30_000,
    });

    expect(
      validateChatAudioFile({
        type: "audio/webm",
        size: 0,
        durationMs: 1000,
      }).ok,
    ).toBe(false);

    expect(
      validateChatAudioFile({
        type: "audio/webm",
        size: MAX_CHAT_AUDIO_BYTES + 1,
        durationMs: 5000,
      }).ok,
    ).toBe(false);

    expect(
      validateChatAudioFile({
        type: "audio/webm",
        size: 10_000,
        durationMs: MAX_CHAT_AUDIO_DURATION_MS + 5000,
      }).ok,
    ).toBe(false);

    expect(
      validateChatAudioFile({
        type: "text/html",
        size: 1024,
        durationMs: 2000,
      }).ok,
    ).toBe(false);

    expect(formatAudioDuration(0)).toBe("0:00");
    expect(formatAudioDuration(9_400)).toBe("0:09");
    expect(formatAudioDuration(120_000)).toBe("2:00");
  });
});
