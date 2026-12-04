import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CoditSupabaseClient } from "@/lib/supabase/client";
import {
  getConfiguredVapidPublicKey,
  getWebPushConfigStatus,
  hasActiveWebPushRegistration,
  isWebPushEnvironmentSupported,
  resetWebPushSessionStateForTests,
  subscribeCurrentWebPushDevice,
  unregisterCurrentWebPushDevice,
  urlBase64ToUint8Array,
} from "@/modules/notifications/web-push-service";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const SAMPLE_VAPID_PUBLIC_KEY =
  "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U";
const SAMPLE_ENDPOINT =
  "https://fcm.googleapis.com/fcm/send/web-sub-token-0123456789abcdef";
const SAMPLE_P256DH =
  "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM";
const SAMPLE_AUTH = "tBHItJI5svbpez7KI4CCXg";

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  };
}

describe("web-push-service", () => {
  beforeEach(() => {
    const localStorage = createMemoryStorage();
    vi.stubGlobal("window", {
      localStorage,
      Notification: { permission: "granted" },
      PushManager: function PushManager() {},
    });
    vi.stubGlobal("navigator", {
      serviceWorker: {
        getRegistration: vi.fn(async () => undefined),
      },
    });
    resetWebPushSessionStateForTests();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("converts base64url VAPID public key to 65-byte uncompressed P-256 Uint8Array", () => {
    const bytes = urlBase64ToUint8Array(SAMPLE_VAPID_PUBLIC_KEY);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.length).toBe(65);
    expect(bytes[0]).toBe(0x04);
    expect(getConfiguredVapidPublicKey(SAMPLE_VAPID_PUBLIC_KEY)).toBe(
      SAMPLE_VAPID_PUBLIC_KEY,
    );
    expect(getConfiguredVapidPublicKey("short")).toBeNull();
  });

  it("reports unsupported on Tauri Desktop and Capacitor native shells", () => {
    expect(isWebPushEnvironmentSupported()).toBe(true);

    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
    expect(isWebPushEnvironmentSupported()).toBe(false);
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;

    (window as unknown as Record<string, unknown>).Capacitor = {
      isNativePlatform: () => true,
    };
    expect(isWebPushEnvironmentSupported()).toBe(false);
  });

  it("subscribes via PushManager, persists via register_web_push_device, and unregisters cleanly", async () => {
    const unsubscribeMock = vi.fn(async () => true);
    const fakeSubscription = {
      endpoint: SAMPLE_ENDPOINT,
      toJSON: () => ({
        endpoint: SAMPLE_ENDPOINT,
        keys: { p256dh: SAMPLE_P256DH, auth: SAMPLE_AUTH },
      }),
      unsubscribe: unsubscribeMock,
    };

    const getSubscriptionMock = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(fakeSubscription);
    const subscribeMock = vi.fn(async () => fakeSubscription);

    vi.stubGlobal("navigator", {
      serviceWorker: {
        getRegistration: vi.fn(async () => ({
          pushManager: {
            getSubscription: getSubscriptionMock,
            subscribe: subscribeMock,
          },
        })),
      },
    });

    const rpcMock = vi.fn(async () => ({ error: null }));
    const client = { rpc: rpcMock } as unknown as CoditSupabaseClient;

    const result = await subscribeCurrentWebPushDevice(USER_ID, client, {
      vapidPublicKey: SAMPLE_VAPID_PUBLIC_KEY,
    });

    expect(result).toEqual({ ok: true, endpoint: SAMPLE_ENDPOINT });
    expect(subscribeMock).toHaveBeenCalledTimes(1);
    expect(rpcMock).toHaveBeenCalledWith("register_web_push_device", {
      p_endpoint: SAMPLE_ENDPOINT,
      p_p256dh: SAMPLE_P256DH,
      p_auth: SAMPLE_AUTH,
    });
    expect(hasActiveWebPushRegistration()).toBe(true);

    await unregisterCurrentWebPushDevice(client);

    expect(unsubscribeMock).toHaveBeenCalledTimes(1);
    expect(rpcMock).toHaveBeenCalledWith("unregister_push_device", {
      p_token: SAMPLE_ENDPOINT,
    });
    expect(hasActiveWebPushRegistration()).toBe(false);
  });

  it("distinguishes configured, missing_vapid, and unsupported and refuses subscribing without VAPID key", async () => {
    expect(getWebPushConfigStatus(SAMPLE_VAPID_PUBLIC_KEY)).toBe("configured");
    expect(getWebPushConfigStatus("")).toBe("missing_vapid");
    expect(getWebPushConfigStatus(null)).toBe("missing_vapid");

    const subscribeMock = vi.fn();
    vi.stubGlobal("navigator", {
      serviceWorker: {
        getRegistration: vi.fn(async () => ({
          pushManager: {
            getSubscription: vi.fn(async () => null),
            subscribe: subscribeMock,
          },
        })),
      },
    });
    const rpcMock = vi.fn();
    const client = { rpc: rpcMock } as unknown as CoditSupabaseClient;

    const missingResult = await subscribeCurrentWebPushDevice(USER_ID, client, {
      vapidPublicKey: null,
    });
    expect(missingResult).toEqual({ ok: false, reason: "missing_vapid_key" });
    expect(subscribeMock).not.toHaveBeenCalled();
    expect(rpcMock).not.toHaveBeenCalled();
    expect(hasActiveWebPushRegistration()).toBe(false);

    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
    expect(getWebPushConfigStatus(SAMPLE_VAPID_PUBLIC_KEY)).toBe("unsupported");
  });
});
