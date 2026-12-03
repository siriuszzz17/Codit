import { describe, expect, it, vi } from "vitest";
import type { CoditSupabaseClient } from "@/lib/supabase/client";
import type { PrivacyConsentRow } from "@/lib/supabase/database.types";
import { CURRENT_PRIVACY_VERSION } from "@/modules/auth/auth-schemas";
import {
  isPrivacyPolicyUpdate,
  listMyPrivacyConsents,
  needsPrivacyConsent,
  PrivacyConsentError,
  recordPrivacyConsent,
  resolveConsentChannel,
} from "@/modules/privacy/privacy-consent-service";

describe("privacy-consent-service", () => {
  it("detects when a profile needs initial consent or policy re-acceptance", () => {
    expect(needsPrivacyConsent(null)).toBe(false);

    expect(
      needsPrivacyConsent({
        terms_accepted_at: null,
        privacy_version: null,
      }),
    ).toBe(true);

    expect(
      needsPrivacyConsent({
        terms_accepted_at: "2026-11-01T12:00:00.000Z",
        privacy_version: "2025-01",
      }),
    ).toBe(true);

    expect(
      isPrivacyPolicyUpdate({
        terms_accepted_at: "2026-11-01T12:00:00.000Z",
        privacy_version: "2025-01",
      }),
    ).toBe(true);

    expect(
      isPrivacyPolicyUpdate({
        terms_accepted_at: null,
        privacy_version: null,
      }),
    ).toBe(false);

    expect(
      needsPrivacyConsent({
        terms_accepted_at: "2026-11-26T12:00:00.000Z",
        privacy_version: CURRENT_PRIVACY_VERSION,
      }),
    ).toBe(false);
  });

  it("resolves consent channel across reacceptance, native apps, and Google OAuth", () => {
    expect(
      resolveConsentChannel({
        profile: {
          terms_accepted_at: "2026-01-01T00:00:00.000Z",
          privacy_version: "2025-01",
        },
        user: { app_metadata: { provider: "google" } },
        platform: "web",
      }),
    ).toBe("reacceptance");

    expect(
      resolveConsentChannel({
        profile: { terms_accepted_at: null, privacy_version: null },
        user: { app_metadata: { provider: "google" } },
        platform: "web",
      }),
    ).toBe("google_oauth");

    expect(
      resolveConsentChannel({
        profile: { terms_accepted_at: null, privacy_version: null },
        user: { app_metadata: { provider: "google" } },
        platform: "tauri",
      }),
    ).toBe("native_app");

    expect(
      resolveConsentChannel({
        profile: { terms_accepted_at: null, privacy_version: null },
        user: { app_metadata: { provider: "google" } },
        platform: "capacitor",
      }),
    ).toBe("native_app");
  });

  it("records privacy consent via RPC and validates inputs with Zod", async () => {
    const sampleRow: PrivacyConsentRow = {
      id: "consent-1",
      user_id: "user-1",
      document_type: "privacy_and_terms",
      document_version: CURRENT_PRIVACY_VERSION,
      channel: "google_oauth",
      app_version: "0.1.28",
      accepted_at: "2026-12-03T18:00:00.000Z",
    };

    const rpc = vi.fn().mockResolvedValue({
      data: sampleRow,
      error: null,
      status: 200,
    });

    const client = { rpc } as unknown as CoditSupabaseClient;

    const result = await recordPrivacyConsent(
      {
        version: CURRENT_PRIVACY_VERSION,
        channel: "google_oauth",
        appVersion: "0.1.28",
      },
      client,
    );

    expect(rpc).toHaveBeenCalledWith("record_privacy_consent", {
      p_version: CURRENT_PRIVACY_VERSION,
      p_channel: "google_oauth",
      p_document_type: "privacy_and_terms",
      p_app_version: "0.1.28",
    });
    expect(result).toEqual(sampleRow);

    await expect(
      recordPrivacyConsent(
        {
          version: "   ",
          channel: "google_oauth",
        },
        client,
      ),
    ).rejects.toBeInstanceOf(PrivacyConsentError);
  });

  it("lists own privacy consents ordered by accepted_at DESC", async () => {
    const rows: PrivacyConsentRow[] = [
      {
        id: "consent-2",
        user_id: "user-1",
        document_type: "privacy_and_terms",
        document_version: "2026-11",
        channel: "email_signup",
        app_version: "0.1.28",
        accepted_at: "2026-12-03T18:00:00.000Z",
      },
    ];

    const order = vi.fn().mockResolvedValue({
      data: rows,
      error: null,
      status: 200,
    });
    const eq = vi.fn().mockReturnValue({ order });
    const select = vi.fn().mockReturnValue({ eq });
    const from = vi.fn().mockReturnValue({ select });
    const client = {
      from,
      auth: {
        getSession: vi.fn().mockResolvedValue({
          data: { session: { user: { id: "user-1" } } },
          error: null,
        }),
      },
    } as unknown as CoditSupabaseClient;

    const list = await listMyPrivacyConsents("user-1", client);
    expect(from).toHaveBeenCalledWith("privacy_consents");
    expect(eq).toHaveBeenCalledWith("user_id", "user-1");
    expect(order).toHaveBeenCalledWith("accepted_at", { ascending: false });
    expect(list).toEqual(rows);
  });
});
