import type { User } from "@supabase/supabase-js";
import { z } from "zod";
import { CURRENT_APP_VERSION } from "@/lib/app-updater";
import type { AuthPlatform } from "@/lib/native-oauth";
import {
  requireSupabaseClient,
  type CoditSupabaseClient,
} from "@/lib/supabase/client";
import type {
  PrivacyConsentChannel,
  PrivacyConsentDocumentType,
  PrivacyConsentRow,
  ProfileRow,
} from "@/lib/supabase/database.types";
import {
  extractSupabaseErrorMeta,
  mapSupabaseDatabaseError,
} from "@/lib/supabase/errors";
import { assertAuthenticatedUserMatches } from "@/lib/supabase/session-guard";
import { CURRENT_PRIVACY_VERSION } from "@/modules/auth/auth-schemas";

export const RECORDABLE_CONSENT_CHANNELS = [
  "email_signup",
  "google_oauth",
  "reacceptance",
  "native_app",
] as const;

export type RecordableConsentChannel =
  (typeof RECORDABLE_CONSENT_CHANNELS)[number];

export const CONSENT_DOCUMENT_TYPES = [
  "privacy_and_terms",
  "privacy",
  "terms",
] as const;

export const recordPrivacyConsentSchema = z.object({
  version: z
    .string({ error: "Versão da política obrigatória." })
    .trim()
    .min(1, "Versão da política obrigatória.")
    .max(24, "Versão da política inválida.")
    .default(CURRENT_PRIVACY_VERSION),
  channel: z.enum(RECORDABLE_CONSENT_CHANNELS),
  documentType: z.enum(CONSENT_DOCUMENT_TYPES).default("privacy_and_terms"),
  appVersion: z
    .string()
    .trim()
    .min(1)
    .max(32)
    .default(CURRENT_APP_VERSION),
});

export type RecordPrivacyConsentInput = z.input<
  typeof recordPrivacyConsentSchema
>;

export class PrivacyConsentError extends Error {
  readonly code?: string | undefined;
  readonly status?: number | null | undefined;

  constructor(
    message: string,
    details?: { code?: string | undefined; status?: number | null | undefined },
  ) {
    super(message);
    this.name = "PrivacyConsentError";
    this.code = details?.code;
    this.status = details?.status ?? null;
  }
}

export function needsPrivacyConsent(
  profile: Pick<ProfileRow, "terms_accepted_at" | "privacy_version"> | null,
  currentVersion: string = CURRENT_PRIVACY_VERSION,
): boolean {
  if (!profile) {
    return false;
  }
  if (!profile.terms_accepted_at) {
    return true;
  }
  return (profile.privacy_version ?? "").trim() !== currentVersion;
}

export function isPrivacyPolicyUpdate(
  profile: Pick<ProfileRow, "terms_accepted_at" | "privacy_version"> | null,
  currentVersion: string = CURRENT_PRIVACY_VERSION,
): boolean {
  if (!profile || !profile.terms_accepted_at) {
    return false;
  }
  return (profile.privacy_version ?? "").trim() !== currentVersion;
}

export function resolveConsentChannel(options: {
  profile: Pick<ProfileRow, "terms_accepted_at" | "privacy_version"> | null;
  user: Pick<User, "app_metadata"> | null;
  platform: AuthPlatform;
}): RecordableConsentChannel {
  if (options.profile?.terms_accepted_at) {
    return "reacceptance";
  }

  const provider =
    typeof options.user?.app_metadata?.provider === "string"
      ? options.user.app_metadata.provider.toLowerCase()
      : "";

  if (options.platform === "tauri" || options.platform === "capacitor") {
    return "native_app";
  }

  if (provider === "google") {
    return "google_oauth";
  }

  return "reacceptance";
}

export async function recordPrivacyConsent(
  input: RecordPrivacyConsentInput,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<PrivacyConsentRow> {
  const parsed = recordPrivacyConsentSchema.safeParse(input);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    throw new PrivacyConsentError(
      firstIssue?.message ?? "Dados inválidos para registrar consentimento.",
      { code: "VALIDATION_ERROR", status: 400 },
    );
  }

  const { data, error, status } = await client.rpc("record_privacy_consent", {
    p_version: parsed.data.version,
    p_channel: parsed.data.channel,
    p_document_type: parsed.data.documentType,
    p_app_version: parsed.data.appVersion,
  });

  if (error || !data) {
    const meta = extractSupabaseErrorMeta(error, { status });
    throw new PrivacyConsentError(
      mapSupabaseDatabaseError(error, {
        status: meta.status,
        table: "privacy_consents",
        operation: "recordPrivacyConsent",
      }),
      {
        code: meta.code || undefined,
        status: meta.status,
      },
    );
  }

  return data as PrivacyConsentRow;
}

export async function listMyPrivacyConsents(
  userId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<PrivacyConsentRow[]> {
  await assertAuthenticatedUserMatches(
    userId,
    client,
    (message) =>
      new PrivacyConsentError(message, {
        code: "AUTH_USER_MISMATCH",
        status: 403,
      }),
  );

  const { data, error, status } = await client
    .from("privacy_consents")
    .select("*")
    .eq("user_id", userId)
    .order("accepted_at", { ascending: false });

  if (error) {
    const meta = extractSupabaseErrorMeta(error, { status });
    throw new PrivacyConsentError(
      mapSupabaseDatabaseError(error, {
        status: meta.status,
        table: "privacy_consents",
        operation: "listMyPrivacyConsents",
      }),
      {
        code: meta.code || undefined,
        status: meta.status,
      },
    );
  }

  return (data ?? []) as PrivacyConsentRow[];
}

export type { PrivacyConsentChannel, PrivacyConsentDocumentType, PrivacyConsentRow };
