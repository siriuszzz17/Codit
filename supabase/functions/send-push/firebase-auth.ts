export const DEFAULT_GOOGLE_TOKEN_URI = "https://oauth2.googleapis.com/token";

export const FCM_SCOPE = "https://www.googleapis.com/auth/firebase.messaging";

export interface OAuthTokenCache {
  token: string;
  expiresAtMs: number;
  cacheKey: string;
}

export let cachedOAuthToken: OAuthTokenCache | null = null;

export let cachedCryptoKey: { pemHash: string; key: CryptoKey } | null = null;

export function getRequiredEnv(name: string): string {
  const value = Deno.env.get(name)?.trim() ?? "";
  if (!value) {
    throw new Error(`Missing required environment secret: ${name}`);
  }
  return value;
}

export async function sha256Bytes(input: string): Promise<Uint8Array> {
  const encoded = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  return new Uint8Array(digest);
}

export async function timingSafeEqualStrings(
  a: string,
  b: string,
): Promise<boolean> {
  if (!a || !b) {
    return false;
  }
  const [hashA, hashB] = await Promise.all([sha256Bytes(a), sha256Bytes(b)]);
  let diff = a.length ^ b.length;
  for (let i = 0; i < hashA.length; i += 1) {
    diff |= (hashA[i] ?? 0) ^ (hashB[i] ?? 0);
  }
  return diff === 0;
}

export function base64UrlEncode(input: Uint8Array | string): string {
  const bytes =
    typeof input === "string" ? new TextEncoder().encode(input) : input;
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export function pemToPkcs8Bytes(rawPem: string): Uint8Array {
  const normalizedPem = rawPem.replace(/\\n/g, "\n").trim();
  const base64Body = normalizedPem
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");

  if (!base64Body) {
    throw new Error("Invalid FIREBASE_PRIVATE_KEY PEM format.");
  }

  const binary = atob(base64Body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function getFirebaseSigningKey(
  rawPem: string,
): Promise<CryptoKey> {
  const digestBytes = await sha256Bytes(rawPem);
  const pemHash = base64UrlEncode(digestBytes);
  if (cachedCryptoKey && cachedCryptoKey.pemHash === pemHash) {
    return cachedCryptoKey.key;
  }

  const pkcs8 = pemToPkcs8Bytes(rawPem);
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pkcs8,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  cachedCryptoKey = { pemHash, key };
  return key;
}

export async function getGoogleAccessToken(): Promise<{
  projectId: string;
  accessToken: string;
}> {
  const projectId = getRequiredEnv("FIREBASE_PROJECT_ID");
  const clientEmail = getRequiredEnv("FIREBASE_CLIENT_EMAIL");
  const privateKey = getRequiredEnv("FIREBASE_PRIVATE_KEY");
  const tokenUri =
    Deno.env.get("FIREBASE_TOKEN_URI")?.trim() || DEFAULT_GOOGLE_TOKEN_URI;

  const cacheKey = `${projectId}:${clientEmail}:${tokenUri}`;
  if (
    cachedOAuthToken &&
    cachedOAuthToken.cacheKey === cacheKey &&
    Date.now() < cachedOAuthToken.expiresAtMs - 60_000
  ) {
    return { projectId, accessToken: cachedOAuthToken.token };
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  const headerB64 = base64UrlEncode(
    JSON.stringify({ alg: "RS256", typ: "JWT" }),
  );
  const payloadB64 = base64UrlEncode(
    JSON.stringify({
      iss: clientEmail,
      sub: clientEmail,
      aud: tokenUri,
      scope: FCM_SCOPE,
      iat: nowSeconds,
      exp: nowSeconds + 3600,
    }),
  );

  const signingInput = `${headerB64}.${payloadB64}`;
  const signingKey = await getFirebaseSigningKey(privateKey);
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    signingKey,
    new TextEncoder().encode(signingInput),
  );
  const assertion = `${signingInput}.${base64UrlEncode(new Uint8Array(signature))}`;

  const tokenRes = await fetch(tokenUri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });

  if (!tokenRes.ok) {
    const errText = await tokenRes.text().catch(() => "");
    throw new Error(
      `Google OAuth2 token exchange failed (${tokenRes.status}): ${errText.slice(0, 240)}`,
    );
  }

  const tokenJson = (await tokenRes.json()) as {
    access_token?: string;
    expires_in?: number;
  };
  if (!tokenJson.access_token) {
    throw new Error("Google OAuth2 response missing access_token.");
  }

  const expiresInMs = Math.max((tokenJson.expires_in ?? 3600) * 1000, 120_000);
  cachedOAuthToken = {
    token: tokenJson.access_token,
    expiresAtMs: Date.now() + expiresInMs,
    cacheKey,
  };

  return { projectId, accessToken: tokenJson.access_token };
}
