/**
 * Implementação nativa (Web Crypto API) de Web Push:
 * - VAPID JWT ES256 (RFC 8292)
 * - Criptografia de payload `aes128gcm` (RFC 8291 / RFC 8188)
 * - Validação anti-SSRF de endpoints de Push Service
 *
 * Sem dependências Node/npm externas — compatível com Deno (Supabase Edge Runtime) e Vitest.
 */

const ALLOWED_EXACT_PUSH_HOSTS = new Set<string>([
  "fcm.googleapis.com",
  "android.googleapis.com",
  "updates.push.services.mozilla.com",
]);

const ALLOWED_PUSH_HOST_SUFFIXES = [
  ".push.services.mozilla.com",
  ".notify.windows.com",
  ".push.apple.com",
  ".push.samsungosp.com",
] as const;

export interface WebPushSubscriptionRecord {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export interface WebPushSendResult {
  ok: boolean;
  status: number;
  expired: boolean;
  error?: string;
}

const TEXT_ENCODER = new TextEncoder();

export function base64UrlEncodeBytes(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export function base64UrlDecodeBytes(input: string): Uint8Array<ArrayBuffer> {
  const normalized = input.trim().replace(/-/g, "+").replace(/_/g, "/");
  const padding = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + "=".repeat(padding);
  const binary = atob(padded);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function concatBytes(...chunks: Uint8Array[]): Uint8Array {
  const totalLength = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const merged = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }
  return merged;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

/**
 * Valida o endpoint contra allowlist de push services oficiais (proteção anti-SSRF).
 */
export function isAllowedWebPushEndpoint(rawEndpoint: unknown): boolean {
  if (typeof rawEndpoint !== "string") {
    return false;
  }
  const trimmed = rawEndpoint.trim();
  if (trimmed.length < 20 || trimmed.length > 4096) {
    return false;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.protocol !== "https:") {
    return false;
  }
  if (parsed.username || parsed.password) {
    return false;
  }
  if (parsed.port && parsed.port !== "443") {
    return false;
  }

  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, "");
  if (
    !hostname ||
    hostname === "localhost" ||
    /^\d+\.\d+\.\d+\.\d+$/.test(hostname) ||
    hostname.includes(":")
  ) {
    return false;
  }

  if (ALLOWED_EXACT_PUSH_HOSTS.has(hostname)) {
    return true;
  }

  return ALLOWED_PUSH_HOST_SUFFIXES.some(
    (suffix) => hostname.endsWith(suffix) && hostname.length > suffix.length,
  );
}

export function isExpiredWebPushStatus(status: number): boolean {
  return status === 404 || status === 410;
}

export function parseTtlSeconds(rawTtl: string, fallback = 86_400): number {
  const match = rawTtl.trim().match(/^(\d+)s?$/i);
  if (!match?.[1]) {
    return fallback;
  }
  const parsed = Number.parseInt(match[1], 10);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return fallback;
  }
  return Math.min(parsed, 2_419_200);
}

export function sanitizeWebPushTopic(
  rawTag: string | null | undefined,
): string | null {
  if (!rawTag) {
    return null;
  }
  const cleaned = rawTag.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 32);
  return cleaned.length > 0 ? cleaned : null;
}

async function hmacSha256(
  keyBytes: Uint8Array,
  data: Uint8Array,
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    toArrayBuffer(keyBytes),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, toArrayBuffer(data));
  return new Uint8Array(sig);
}

async function hkdfExpandSingleBlock(
  prk: Uint8Array,
  info: Uint8Array,
  length: number,
): Promise<Uint8Array> {
  const output = await hmacSha256(prk, concatBytes(info, new Uint8Array([1])));
  return output.slice(0, length);
}

/**
 * Criptografa um payload UTF-8 no formato `aes128gcm` (RFC 8291 / RFC 8188).
 */
export async function encryptWebPushPayload(
  payloadText: string,
  p256dhBase64Url: string,
  authBase64Url: string,
): Promise<Uint8Array> {
  const uaPublicBytes = base64UrlDecodeBytes(p256dhBase64Url);
  const authSecret = base64UrlDecodeBytes(authBase64Url);

  if (uaPublicBytes.length !== 65 || uaPublicBytes[0] !== 0x04) {
    throw new Error("Invalid Web Push p256dh uncompressed P-256 public key.");
  }
  if (authSecret.length !== 16) {
    throw new Error("Invalid Web Push auth secret length.");
  }

  const uaPublicKey = await crypto.subtle.importKey(
    "raw",
    toArrayBuffer(uaPublicBytes),
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );

  const asKeyPair = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"],
  );

  const asPublicRaw = new Uint8Array(
    await crypto.subtle.exportKey("raw", asKeyPair.publicKey),
  );

  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: "ECDH", public: uaPublicKey },
      asKeyPair.privateKey,
      256,
    ),
  );

  const prkKey = await hmacSha256(authSecret, ecdhSecret);
  const keyInfo = concatBytes(
    TEXT_ENCODER.encode("WebPush: info\0"),
    uaPublicBytes,
    asPublicRaw,
  );
  const ikm = await hkdfExpandSingleBlock(prkKey, keyInfo, 32);

  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);

  const prk = await hmacSha256(salt, ikm);
  const cek = await hkdfExpandSingleBlock(
    prk,
    TEXT_ENCODER.encode("Content-Encoding: aes128gcm\0"),
    16,
  );
  const nonce = await hkdfExpandSingleBlock(
    prk,
    TEXT_ENCODER.encode("Content-Encoding: nonce\0"),
    12,
  );

  const plaintext = concatBytes(
    TEXT_ENCODER.encode(payloadText),
    new Uint8Array([0x02]),
  );

  const aesKey = await crypto.subtle.importKey(
    "raw",
    toArrayBuffer(cek),
    { name: "AES-GCM" },
    false,
    ["encrypt"],
  );

  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: toArrayBuffer(nonce), tagLength: 128 },
      aesKey,
      toArrayBuffer(plaintext),
    ),
  );

  const rsBytes = new Uint8Array(4);
  new DataView(rsBytes.buffer).setUint32(0, 4096, false);

  const header = concatBytes(
    salt,
    rsBytes,
    new Uint8Array([asPublicRaw.length]),
    asPublicRaw,
  );

  return concatBytes(header, ciphertext);
}

/**
 * Gera cabeçalho `Authorization: vapid t=<jwt>, k=<pubkey>` (RFC 8292, ES256).
 */
export async function buildVapidAuthorizationHeader(
  endpoint: string,
  vapid: VapidConfig,
  options?: { nowSeconds?: number; ttlSeconds?: number },
): Promise<string> {
  const parsed = new URL(endpoint);
  const audience = `${parsed.protocol}//${parsed.host}`;

  const publicBytes = base64UrlDecodeBytes(vapid.publicKey);
  const privateBytes = base64UrlDecodeBytes(vapid.privateKey);
  if (publicBytes.length !== 65 || publicBytes[0] !== 0x04) {
    throw new Error(
      "Invalid VAPID_PUBLIC_KEY (expected 65-byte uncompressed P-256 key).",
    );
  }
  if (privateBytes.length !== 32) {
    throw new Error(
      "Invalid VAPID_PRIVATE_KEY (expected 32-byte raw P-256 scalar).",
    );
  }

  const x = base64UrlEncodeBytes(publicBytes.slice(1, 33));
  const y = base64UrlEncodeBytes(publicBytes.slice(33, 65));
  const d = base64UrlEncodeBytes(privateBytes);

  const signingKey = await crypto.subtle.importKey(
    "jwk",
    {
      kty: "EC",
      crv: "P-256",
      x,
      y,
      d,
      ext: true,
    },
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );

  const nowSeconds = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
  const expSeconds =
    nowSeconds + Math.min(options?.ttlSeconds ?? 12 * 3600, 24 * 3600);

  const headerB64 = base64UrlEncodeBytes(
    TEXT_ENCODER.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })),
  );
  const payloadB64 = base64UrlEncodeBytes(
    TEXT_ENCODER.encode(
      JSON.stringify({
        aud: audience,
        exp: expSeconds,
        sub: vapid.subject,
      }),
    ),
  );

  const signingInput = `${headerB64}.${payloadB64}`;
  const signature = new Uint8Array(
    await crypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      signingKey,
      TEXT_ENCODER.encode(signingInput),
    ),
  );

  const jwt = `${signingInput}.${base64UrlEncodeBytes(signature)}`;
  const normalizedPublicKey = base64UrlEncodeBytes(publicBytes);
  return `vapid t=${jwt}, k=${normalizedPublicKey}`;
}

export async function sendWebPushNotification(
  subscription: WebPushSubscriptionRecord,
  payloadJson: Record<string, unknown>,
  vapid: VapidConfig,
  options?: {
    ttl?: string;
    urgency?: "very-low" | "low" | "normal" | "high";
    topic?: string | null;
    fetchImpl?: typeof fetch;
  },
): Promise<WebPushSendResult> {
  if (!isAllowedWebPushEndpoint(subscription.endpoint)) {
    return {
      ok: false,
      status: 400,
      expired: true,
      error: "Disallowed Web Push endpoint host.",
    };
  }

  const serializedPayload = JSON.stringify(payloadJson);
  const [encryptedBody, authorization] = await Promise.all([
    encryptWebPushPayload(
      serializedPayload,
      subscription.p256dh,
      subscription.auth,
    ),
    buildVapidAuthorizationHeader(subscription.endpoint, vapid),
  ]);

  const headers: Record<string, string> = {
    Authorization: authorization,
    "Content-Type": "application/octet-stream",
    "Content-Encoding": "aes128gcm",
    TTL: String(parseTtlSeconds(options?.ttl ?? "86400s")),
    Urgency: options?.urgency ?? "high",
  };

  const topic = sanitizeWebPushTopic(options?.topic);
  if (topic) {
    headers.Topic = topic;
  }

  const fetchFn = options?.fetchImpl ?? fetch;
  const response = await fetchFn(subscription.endpoint, {
    method: "POST",
    headers,
    body: toArrayBuffer(encryptedBody),
  });

  if (response.ok) {
    return { ok: true, status: response.status, expired: false };
  }

  const detail = await response.text().catch(() => "");
  return {
    ok: false,
    status: response.status,
    expired: isExpiredWebPushStatus(response.status),
    error: detail.slice(0, 200),
  };
}
