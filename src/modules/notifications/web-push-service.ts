import { isTauriDesktop } from "@/lib/desktop-updater";
import type { CoditSupabaseClient } from "@/lib/supabase/client";
import { uuidSchema } from "@/modules/social/social-schemas";

const WEB_PUSH_ENDPOINT_STORAGE_KEY = "codit:web-push-endpoint";
const MIN_ENDPOINT_LENGTH = 20;
const MAX_ENDPOINT_LENGTH = 4096;

let activeWebPushSession = false;

export type WebPushSubscribeFailureReason =
  | "unsupported"
  | "missing_vapid_key"
  | "invalid_user"
  | "permission_denied"
  | "invalid_subscription"
  | "rpc_error";

export type WebPushSubscribeResult =
  | { ok: true; endpoint: string }
  | { ok: false; reason: WebPushSubscribeFailureReason };

function isNativeMobileShell(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  const win = window as Window & {
    Capacitor?: { isNativePlatform?: () => boolean };
  };
  return Boolean(win.Capacitor?.isNativePlatform?.());
}

export function getConfiguredVapidPublicKey(
  overrideKey?: string | null,
): string | null {
  const raw =
    overrideKey !== undefined
      ? overrideKey
      : process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (typeof raw !== "string") {
    return null;
  }
  const trimmed = raw.trim();
  return trimmed.length >= 60 ? trimmed : null;
}

export type WebPushConfigStatus =
  | "configured"
  | "missing_vapid"
  | "unsupported";

export function getWebPushConfigStatus(
  overrideKey?: string | null,
): WebPushConfigStatus {
  if (!isWebPushEnvironmentSupported()) {
    return "unsupported";
  }
  return getConfiguredVapidPublicKey(overrideKey)
    ? "configured"
    : "missing_vapid";
}

export function isWebPushEnvironmentSupported(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return false;
  }
  if (isTauriDesktop() || isNativeMobileShell()) {
    return false;
  }
  return (
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export function urlBase64ToUint8Array(
  base64String: string,
): Uint8Array<ArrayBuffer> {
  const normalized = base64String.trim().replace(/-/g, "+").replace(/_/g, "/");
  const padding = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + "=".repeat(padding);
  const rawData = atob(padded);
  const buffer = new ArrayBuffer(rawData.length);
  const output = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    output[i] = rawData.charCodeAt(i);
  }
  return output;
}

function normalizeEndpoint(rawEndpoint: unknown): string | null {
  if (typeof rawEndpoint !== "string") {
    return null;
  }
  const trimmed = rawEndpoint.trim();
  if (
    !trimmed.startsWith("https://") ||
    trimmed.length < MIN_ENDPOINT_LENGTH ||
    trimmed.length > MAX_ENDPOINT_LENGTH
  ) {
    return null;
  }
  return trimmed;
}

function readStoredWebPushEndpoint(): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    return normalizeEndpoint(
      window.localStorage.getItem(WEB_PUSH_ENDPOINT_STORAGE_KEY),
    );
  } catch {
    return null;
  }
}

function writeStoredWebPushEndpoint(endpoint: string): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(WEB_PUSH_ENDPOINT_STORAGE_KEY, endpoint);
  } catch {
    // A inscrição permanece ativa no servidor mesmo sem localStorage gravável.
  }
}

function clearStoredWebPushEndpoint(): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.removeItem(WEB_PUSH_ENDPOINT_STORAGE_KEY);
  } catch {
    // Falha de armazenamento local não impede o logout.
  }
}

export function hasActiveWebPushRegistration(): boolean {
  return activeWebPushSession || Boolean(readStoredWebPushEndpoint());
}

export function resetWebPushSessionStateForTests(): void {
  activeWebPushSession = false;
  clearStoredWebPushEndpoint();
}

async function resolveServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return null;
  }
  const existing = await navigator.serviceWorker
    .getRegistration("/")
    .catch(() => undefined);
  if (existing) {
    return existing;
  }
  try {
    await navigator.serviceWorker.register("/sw.js", {
      scope: "/",
      updateViaCache: "none",
    });
    return await navigator.serviceWorker.ready;
  } catch {
    return null;
  }
}

export async function subscribeCurrentWebPushDevice(
  userId: string,
  client: CoditSupabaseClient,
  options?: { vapidPublicKey?: string | null },
): Promise<WebPushSubscribeResult> {
  const parsedUserId = uuidSchema.safeParse(userId);
  if (!parsedUserId.success) {
    return { ok: false, reason: "invalid_user" };
  }

  if (!isWebPushEnvironmentSupported()) {
    return { ok: false, reason: "unsupported" };
  }

  if (window.Notification.permission !== "granted") {
    return { ok: false, reason: "permission_denied" };
  }

  const vapidKey = getConfiguredVapidPublicKey(options?.vapidPublicKey);
  if (!vapidKey) {
    return { ok: false, reason: "missing_vapid_key" };
  }

  const registration = await resolveServiceWorkerRegistration();
  if (!registration || !registration.pushManager) {
    return { ok: false, reason: "unsupported" };
  }

  let subscription = await registration.pushManager
    .getSubscription()
    .catch(() => null);

  if (!subscription) {
    try {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey),
      });
    } catch {
      return { ok: false, reason: "invalid_subscription" };
    }
  }

  const json = subscription.toJSON();
  const endpoint = normalizeEndpoint(json.endpoint ?? subscription.endpoint);
  const p256dh = json.keys?.p256dh?.trim() ?? "";
  const auth = json.keys?.auth?.trim() ?? "";

  if (!endpoint || p256dh.length < 40 || auth.length < 16) {
    return { ok: false, reason: "invalid_subscription" };
  }

  const { error } = await client.rpc("register_web_push_device", {
    p_endpoint: endpoint,
    p_p256dh: p256dh,
    p_auth: auth,
  });
  if (error) {
    return { ok: false, reason: "rpc_error" };
  }

  activeWebPushSession = true;
  writeStoredWebPushEndpoint(endpoint);
  return { ok: true, endpoint };
}

export async function unregisterCurrentWebPushDevice(
  client: CoditSupabaseClient | null,
): Promise<void> {
  activeWebPushSession = false;
  const endpointsToRemove = new Set<string>();

  const storedEndpoint = readStoredWebPushEndpoint();
  if (storedEndpoint) {
    endpointsToRemove.add(storedEndpoint);
  }

  if (isWebPushEnvironmentSupported()) {
    try {
      const registration = await navigator.serviceWorker
        .getRegistration("/")
        .catch(() => undefined);
      const subscription = await registration?.pushManager
        ?.getSubscription()
        .catch(() => null);
      if (subscription) {
        const currentEndpoint = normalizeEndpoint(subscription.endpoint);
        if (currentEndpoint) {
          endpointsToRemove.add(currentEndpoint);
        }
        await subscription.unsubscribe().catch(() => false);
      }
    } catch {
      // Falha ao desinscrever no navegador não bloqueia revogação remota/logout.
    }
  }

  if (client) {
    for (const endpoint of endpointsToRemove) {
      try {
        await client.rpc("unregister_push_device", { p_token: endpoint });
      } catch {
        // Remoção local prossegue mesmo com falha transitória de rede.
      }
    }
  }

  clearStoredWebPushEndpoint();
}
