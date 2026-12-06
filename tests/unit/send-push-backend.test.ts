import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildFcmDataOnlyMessage,
  buildRealtimeBroadcastBody,
  buildWebPushPayload,
  CALL_RINGING_TIMEOUT_MS,
  CALL_RINGING_TIMEOUT_SECONDS,
  CallRingingRegistry,
  isWithinQuietHours,
  sanitizeAvatarUrl,
  shouldHidePushPreview,
  validateQuickReplyInput,
} from "../../supabase/functions/send-push/helpers";
import {
  base64UrlDecodeBytes,
  base64UrlEncodeBytes,
  buildVapidAuthorizationHeader,
  encryptWebPushPayload,
  isAllowedWebPushEndpoint,
  sendWebPushNotification,
} from "../../supabase/functions/send-push/web-push";

const CONV_ID = "11111111-1111-4111-8111-111111111111";
const CALL_ID = "22222222-2222-4222-8222-222222222222";
const CALLER_ID = "33333333-3333-4333-8333-333333333333";
const PEER_ID = "44444444-4444-4444-8444-444444444444";

describe("send-push backend helpers", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("builds FCM data-only payload with avatar metadata for largeIcon and quick-reply flag", () => {
    const msgPayload = buildFcmDataOnlyMessage("fcm_token_device_1234567890", {
      title: "Ana Silva",
      body: "Vamos estudar hoje?",
      linkHref: `/mensagens?c=${CONV_ID}`,
      category: "message",
      conversationId: CONV_ID,
      conversationTitle: "Ana Silva",
      isGroup: false,
      tag: `conv:${CONV_ID}`,
      ttl: "86400s",
      actorId: CALLER_ID,
      actorName: "Ana Silva",
      actorUsername: "ana.dev",
      actorAvatarUrl: "https://cdn.example.com/avatars/ana.png",
    });

    // Data-only: sem bloco `notification` para Android invocar CoditFirebaseMessagingService
    expect("notification" in msgPayload.message).toBe(false);
    expect(msgPayload.message.android.priority).toBe("HIGH");
    expect(msgPayload.message.data).toMatchObject({
      title: "Ana Silva",
      body: "Vamos estudar hoje?",
      category: "message",
      conversationId: CONV_ID,
      actorId: CALLER_ID,
      actorName: "Ana Silva",
      actorUsername: "ana.dev",
      actorAvatarUrl: "https://cdn.example.com/avatars/ana.png",
      avatarUrl: "https://cdn.example.com/avatars/ana.png",
      largeIcon: "https://cdn.example.com/avatars/ana.png",
      supportsReply: "true",
    });

    const callPayload = buildFcmDataOnlyMessage("fcm_token_device_1234567890", {
      title: "Ana Silva está chamando com vídeo",
      body: "Toque para entrar na chamada no Codit.",
      linkHref: `/mensagens?c=${CONV_ID}`,
      category: "voice_call",
      conversationId: CONV_ID,
      conversationTitle: "Ana Silva",
      isGroup: false,
      tag: `call:${CONV_ID}`,
      ttl: `${CALL_RINGING_TIMEOUT_SECONDS}s`,
      actorId: CALLER_ID,
      actorName: "Ana Silva",
      actorUsername: "ana.dev",
      actorAvatarUrl: "/icons/octopy-coding.png",
      callId: CALL_ID,
      hasVideo: true,
      timeoutSeconds: CALL_RINGING_TIMEOUT_SECONDS,
      supportsReply: false,
    });

    expect(callPayload.message.data).toMatchObject({
      category: "voice_call",
      callId: CALL_ID,
      hasVideo: "true",
      timeoutSeconds: "60",
      actorAvatarUrl: "/icons/octopy-coding.png",
      largeIcon: "/icons/octopy-coding.png",
      supportsReply: "false",
    });
  });

  it("sanitizes unsafe avatar URLs", () => {
    expect(sanitizeAvatarUrl("https://cdn.codit.app/a.png")).toBe(
      "https://cdn.codit.app/a.png",
    );
    expect(sanitizeAvatarUrl("/icons/octopy.png")).toBe("/icons/octopy.png");
    expect(sanitizeAvatarUrl("javascript:alert(1)")).toBe("");
    expect(sanitizeAvatarUrl("//evil.example/a.png")).toBe("");
    expect(sanitizeAvatarUrl("data:image/png;base64,AAA")).toBe("");
  });

  it("validates notification quick-reply payloads strictly", () => {
    expect(
      validateQuickReplyInput({
        conversationId: CONV_ID,
        replyText: "  Chegando em 5 min!  ",
      }),
    ).toEqual({
      ok: true,
      conversationId: CONV_ID,
      content: "Chegando em 5 min!",
    });

    expect(
      validateQuickReplyInput({
        conversationId: "invalid-uuid",
        content: "Oi",
      }).ok,
    ).toBe(false);

    expect(
      validateQuickReplyInput({
        conversationId: CONV_ID,
        content: "   ",
      }).ok,
    ).toBe(false);

    expect(
      validateQuickReplyInput({
        conversationId: CONV_ID,
        content: "a".repeat(2001),
      }).ok,
    ).toBe(false);
  });

  it("times out ringing calls automatically after 60 seconds and marks them missed", async () => {
    vi.useFakeTimers();
    const registry = new CallRingingRegistry(CALL_RINGING_TIMEOUT_MS);
    const onTimeout = vi.fn();

    const { session, waitPromise } = registry.registerRinging(
      {
        callId: CALL_ID,
        conversationId: CONV_ID,
        callerId: CALLER_ID,
        recipientIds: [PEER_ID],
        hasVideo: true,
      },
      onTimeout,
    );

    expect(session.status).toBe("ringing");
    expect(session.expiresAtMs - session.startedAtMs).toBe(60_000);

    await vi.advanceTimersByTimeAsync(59_999);
    expect(onTimeout).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    await waitPromise;

    expect(onTimeout).toHaveBeenCalledTimes(1);
    expect(onTimeout).toHaveBeenCalledWith(
      expect.objectContaining({
        callId: CALL_ID,
        conversationId: CONV_ID,
        callerId: CALLER_ID,
        recipientIds: [PEER_ID],
        status: "missed",
      }),
    );
    expect(registry.getSession(CONV_ID, CALL_ID)?.status).toBe("missed");
  });

  it("cancels the 60s timeout when call is answered or cancelled before expiration", async () => {
    vi.useFakeTimers();
    const registry = new CallRingingRegistry(CALL_RINGING_TIMEOUT_MS);
    const onTimeout = vi.fn();

    const { waitPromise } = registry.registerRinging(
      {
        callId: CALL_ID,
        conversationId: CONV_ID,
        callerId: CALLER_ID,
        recipientIds: [PEER_ID],
      },
      onTimeout,
    );

    await vi.advanceTimersByTimeAsync(15_000);
    const answered = registry.markAnswered(CONV_ID, CALL_ID);
    await waitPromise;

    expect(answered?.status).toBe("active");

    await vi.advanceTimersByTimeAsync(60_000);
    expect(onTimeout).not.toHaveBeenCalled();
  });

  it("marks all Realtime REST broadcast events as private: true", () => {
    const body = buildRealtimeBroadcastBody([
      {
        topic: `codit:user-inbox:${PEER_ID}`,
        event: "call:timeout",
        payload: { conversationId: CONV_ID, callId: CALL_ID },
      },
    ]);

    expect(body).toEqual({
      messages: [
        {
          topic: `codit:user-inbox:${PEER_ID}`,
          event: "call:timeout",
          payload: { conversationId: CONV_ID, callId: CALL_ID },
          private: true,
        },
      ],
    });
  });

  it("builds Web Push payloads respecting hidePushPreview (VISIBILITY_PRIVATE equivalent)", () => {
    expect(shouldHidePushPreview({ hide_push_preview: true })).toBe(true);
    expect(shouldHidePushPreview({ hidePushPreview: true })).toBe(true);
    expect(shouldHidePushPreview({ hide_push_preview: false })).toBe(false);
    expect(shouldHidePushPreview(null)).toBe(false);

    const visible = buildWebPushPayload(
      {
        title: "Ana Silva",
        body: "Oi, código pronto!",
        linkHref: `/mensagens?c=${CONV_ID}`,
        category: "message",
        conversationId: CONV_ID,
        tag: `conv:${CONV_ID}`,
        ttl: "86400s",
      },
      { hidePreview: false },
    );

    expect(visible).toMatchObject({
      title: "Ana Silva",
      body: "Oi, código pronto!",
      linkHref: `/mensagens?c=${CONV_ID}`,
      category: "message",
      requireInteraction: false,
      silent: false,
    });

    const redacted = buildWebPushPayload(
      {
        title: "Ana Silva",
        body: "Mensagem confidencial",
        linkHref: "//evil.example/phish",
        category: "message",
        conversationId: CONV_ID,
        tag: `conv:${CONV_ID}`,
        ttl: "86400s",
      },
      { hidePreview: true },
    );

    expect(redacted.title).toBe("Codit");
    expect(redacted.body).toBe("Você recebeu uma nova mensagem.");
    expect(redacted.body).not.toContain("confidencial");
    expect(redacted.linkHref).toBe("/");

    const silentCancel = buildWebPushPayload(
      {
        title: "Chamada encerrada",
        body: "",
        linkHref: `/mensagens?c=${CONV_ID}`,
        category: "voice_call_cancel",
        conversationId: CONV_ID,
        tag: `call:${CONV_ID}`,
        ttl: "30s",
        callId: CALL_ID,
      },
      { hidePreview: true },
    );
    expect(silentCancel.silent).toBe(true);
    expect(silentCancel.body).toBe("");
  });

  it("enforces anti-SSRF allowlist for Web Push endpoints", () => {
    expect(
      isAllowedWebPushEndpoint("https://fcm.googleapis.com/fcm/send/abc1234567890"),
    ).toBe(true);
    expect(
      isAllowedWebPushEndpoint(
        "https://updates.push.services.mozilla.com/wpush/v2/abc1234567890",
      ),
    ).toBe(true);
    expect(
      isAllowedWebPushEndpoint(
        "https://wns2-bl2p.notify.windows.com/w/?token=abc1234567890",
      ),
    ).toBe(true);
    expect(
      isAllowedWebPushEndpoint(
        "https://web.push.apple.com/QABCD12345678901234567890",
      ),
    ).toBe(true);

    expect(
      isAllowedWebPushEndpoint("http://fcm.googleapis.com/fcm/send/abc1234567890"),
    ).toBe(false);
    expect(
      isAllowedWebPushEndpoint("https://169.254.169.254/latest/meta-data/"),
    ).toBe(false);
    expect(isAllowedWebPushEndpoint("https://localhost/push/1234567890")).toBe(
      false,
    );
    expect(isAllowedWebPushEndpoint("https://evil.example.com/push/1234567890")).toBe(
      false,
    );
  });

  it("signs valid VAPID ES256 JWTs, encrypts RFC 8291 aes128gcm payloads, and detects 410 expiry", async () => {
    const vapidPair = await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      true,
      ["sign", "verify"],
    );
    const vapidPubRaw = new Uint8Array(
      await crypto.subtle.exportKey("raw", vapidPair.publicKey),
    );
    const vapidPrivJwk = await crypto.subtle.exportKey(
      "jwk",
      vapidPair.privateKey,
    );
    const vapidConfig = {
      publicKey: base64UrlEncodeBytes(vapidPubRaw),
      privateKey: vapidPrivJwk.d!,
      subject: "https://codit-omega.vercel.app",
    };

    const endpoint =
      "https://fcm.googleapis.com/fcm/send/test-sub-token-0123456789";
    const authHeader = await buildVapidAuthorizationHeader(
      endpoint,
      vapidConfig,
      { nowSeconds: 1_700_000_000, ttlSeconds: 3600 },
    );

    expect(authHeader.startsWith("vapid t=")).toBe(true);
    const jwtMatch = authHeader.match(/^vapid t=([^,]+), k=(.+)$/);
    expect(jwtMatch).not.toBeNull();
    const [headerB64, payloadB64, sigB64] = jwtMatch![1]!.split(".");
    const payload = JSON.parse(
      new TextDecoder().decode(base64UrlDecodeBytes(payloadB64!)),
    ) as { aud: string; sub: string; exp: number };
    expect(payload).toEqual({
      aud: "https://fcm.googleapis.com",
      sub: "https://codit-omega.vercel.app",
      exp: 1_700_003_600,
    });

    const sigValid = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      vapidPair.publicKey,
      base64UrlDecodeBytes(sigB64!),
      new TextEncoder().encode(`${headerB64}.${payloadB64}`),
    );
    expect(sigValid).toBe(true);

    // Gera chave de cliente ECDH P-256 + auth secret (16 bytes) para testar RFC 8291
    const uaPair = await crypto.subtle.generateKey(
      { name: "ECDH", namedCurve: "P-256" },
      true,
      ["deriveBits"],
    );
    const uaPubRaw = new Uint8Array(
      await crypto.subtle.exportKey("raw", uaPair.publicKey),
    );
    const uaAuth = new Uint8Array(16);
    crypto.getRandomValues(uaAuth);

    const encrypted = await encryptWebPushPayload(
      JSON.stringify({ title: "Codit", body: "Olá!" }),
      base64UrlEncodeBytes(uaPubRaw),
      base64UrlEncodeBytes(uaAuth),
    );
    // Header RFC 8188 = 16 (salt) + 4 (rs) + 1 (idlen=65) + 65 (keyid) = 86 bytes + ciphertext + 16-byte GCM tag
    expect(encrypted.byteLength).toBeGreaterThan(86 + 16);
    expect(encrypted[20]).toBe(65);
    expect(encrypted[21]).toBe(0x04);

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 201 }))
      .mockResolvedValueOnce(new Response("Gone", { status: 410 }));

    const subscription = {
      endpoint,
      p256dh: base64UrlEncodeBytes(uaPubRaw),
      auth: base64UrlEncodeBytes(uaAuth),
    };

    const okRes = await sendWebPushNotification(
      subscription,
      { title: "Codit", body: "Olá" },
      vapidConfig,
      { ttl: "60s", urgency: "high", topic: `conv:${CONV_ID}`, fetchImpl: fetchMock },
    );
    expect(okRes).toEqual({ ok: true, status: 201, expired: false });

    const expiredRes = await sendWebPushNotification(
      subscription,
      { title: "Codit", body: "Olá" },
      vapidConfig,
      { fetchImpl: fetchMock },
    );
    expect(expiredRes.ok).toBe(false);
    expect(expiredRes.status).toBe(410);
    expect(expiredRes.expired).toBe(true);
  });
});

describe("isWithinQuietHours", () => {
  const prefs = {
    quiet_hours_enabled: true,
    quiet_hours_start: "22:00",
    quiet_hours_end: "07:00",
    quiet_hours_timezone: "America/Sao_Paulo",
  };

  it("silencia dentro da janela que cruza a meia-noite no fuso do usuário", () => {
    // 01:30 UTC = 22:30 em São Paulo (UTC-3)
    expect(isWithinQuietHours(prefs, new Date("2026-12-07T01:30:00Z"))).toBe(true);
    // 08:00 UTC = 05:00 em São Paulo
    expect(isWithinQuietHours(prefs, new Date("2026-12-07T08:00:00Z"))).toBe(true);
  });

  it("não silencia fora da janela", () => {
    // 15:00 UTC = 12:00 em São Paulo
    expect(isWithinQuietHours(prefs, new Date("2026-12-07T15:00:00Z"))).toBe(false);
  });

  it("falha aberta com dados ausentes ou inválidos", () => {
    expect(isWithinQuietHours(null)).toBe(false);
    expect(isWithinQuietHours({ ...prefs, quiet_hours_enabled: false })).toBe(false);
    expect(isWithinQuietHours({ ...prefs, quiet_hours_timezone: "Nope/Zone" })).toBe(false);
    expect(isWithinQuietHours({ ...prefs, quiet_hours_start: "25:00" })).toBe(false);
    expect(isWithinQuietHours({ ...prefs, quiet_hours_end: "22:00" })).toBe(false);
  });

  it("suporta janela no mesmo dia", () => {
    const day = { ...prefs, quiet_hours_start: "13:00", quiet_hours_end: "14:00", quiet_hours_timezone: "UTC" };
    expect(isWithinQuietHours(day, new Date("2026-12-07T13:30:00Z"))).toBe(true);
    expect(isWithinQuietHours(day, new Date("2026-12-07T14:00:00Z"))).toBe(false);
  });
});
