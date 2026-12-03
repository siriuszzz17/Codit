import { execSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export interface LocalSupabaseEnv {
  url: string;
  anonKey: string;
  serviceRoleKey: string;
}

export interface E2eUserCredentials {
  fullName: string;
  username: string;
  email: string;
  password: string;
}

function readSupabaseStatusEnv(): Record<string, string> {
  const commands = ["supabase status -o env", "npx supabase status -o env"];
  for (const command of commands) {
    try {
      const raw = execSync(command, {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      });
      const parsed: Record<string, string> = {};
      for (const line of raw.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        const eq = trimmed.indexOf("=");
        if (eq === -1) continue;
        const key = trimmed.slice(0, eq).trim();
        const value = trimmed
          .slice(eq + 1)
          .trim()
          .replace(/^"(.*)"$/, "$1");
        parsed[key] = value;
      }
      if (Object.keys(parsed).length > 0) {
        return parsed;
      }
    } catch {
      continue;
    }
  }
  return {};
}

export function resolveLocalSupabaseEnv(): LocalSupabaseEnv {
  const fromStatus =
    process.env.SUPABASE_URL &&
    process.env.SUPABASE_ANON_KEY &&
    process.env.SUPABASE_SERVICE_ROLE_KEY
      ? {}
      : readSupabaseStatusEnv();

  const url =
    process.env.SUPABASE_URL ??
    process.env.NEXT_PUBLIC_SUPABASE_URL ??
    fromStatus.API_URL ??
    "http://127.0.0.1:54321";
  const anonKey =
    process.env.SUPABASE_ANON_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
    fromStatus.ANON_KEY ??
    "";
  const serviceRoleKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ??
    fromStatus.SERVICE_ROLE_KEY ??
    "";

  if (!anonKey || !serviceRoleKey) {
    throw new Error(
      "Supabase local indisponível para E2E. Execute `supabase start` ou defina SUPABASE_URL, SUPABASE_ANON_KEY e SUPABASE_SERVICE_ROLE_KEY.",
    );
  }

  return { url, anonKey, serviceRoleKey };
}

export function createServiceRoleClient(): SupabaseClient {
  const env = resolveLocalSupabaseEnv();
  return createClient(env.url, env.serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export function makeUniqueUser(prefix: string): E2eUserCredentials {
  const suffix = randomUUID().replace(/-/g, "").slice(0, 8);
  const safePrefix = prefix.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 10);
  const username = `${safePrefix}_${suffix}`;
  return {
    fullName: `Codit E2E ${safePrefix} ${suffix}`,
    username,
    email: `${username}@e2e.codit.local`,
    password: `CoditE2E!${suffix}`,
  };
}

export async function signUpViaUi(
  page: Page,
  creds: E2eUserCredentials,
): Promise<void> {
  await page.goto("/auth?mode=signup");
  await page.locator("#codit-auth-fullname").fill(creds.fullName);
  await page.locator("#codit-auth-username").fill(creds.username);
  await page.locator("#codit-auth-email").fill(creds.email);
  await page.locator("#codit-auth-password").fill(creds.password);
  await page.locator("#codit-auth-confirm-password").fill(creds.password);
  await page.locator("#codit-auth-accept-terms").check();
  await page.getByRole("button", { name: "Criar conta gratuita" }).click();

  await expect(page).not.toHaveURL(/\/auth\b/, { timeout: 20_000 });
}

export async function signInViaUi(
  page: Page,
  email: string,
  password: string,
): Promise<void> {
  await page.goto("/auth?mode=login");
  await page.locator("#codit-auth-email").fill(email);
  await page.locator("#codit-auth-password").fill(password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();

  await expect(page).not.toHaveURL(/\/auth\b/, { timeout: 20_000 });
}

export async function findUserIdByEmail(
  admin: SupabaseClient,
  email: string,
): Promise<string | null> {
  const { data, error } = await admin
    .from("profiles")
    .select("id")
    .eq("email", email)
    .maybeSingle();
  if (error || !data) {
    return null;
  }
  return typeof data.id === "string" ? data.id : null;
}

export async function acceptFriendshipBetween(
  admin: SupabaseClient,
  requesterId: string,
  addresseeId: string,
): Promise<void> {
  const { error } = await admin.from("friendships").upsert(
    {
      requester_id: requesterId,
      addressee_id: addresseeId,
      status: "accepted",
      responded_at: new Date().toISOString(),
    },
    { onConflict: "requester_id,addressee_id" },
  );
  if (error) {
    throw new Error(`Falha ao preparar amizade para E2E: ${error.message}`);
  }
}

export async function cleanupUsersByIds(
  admin: SupabaseClient,
  userIds: ReadonlyArray<string>,
): Promise<void> {
  for (const id of userIds) {
    if (!id) continue;
    await admin.auth.admin.deleteUser(id).catch(() => undefined);
  }
}
