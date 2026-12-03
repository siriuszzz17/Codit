import { describe, expect, it, vi } from "vitest";
import type { CoditSupabaseClient } from "@/lib/supabase/client";
import {
  buildProfileMediaPath,
  isValidProfileMediaPath,
  resolveProfileMediaUrl,
  saveProfileCustomization,
} from "@/modules/profiles/profile-media-service";
import { ProfileValidationError } from "@/modules/profiles/profile-service";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ID = "22222222-2222-4222-8222-222222222222";

describe("profile-media-service", () => {
  it("validates own-folder media paths and rejects traversal or foreign folders", () => {
    const generated = buildProfileMediaPath(USER_ID, "avatar", "webp");
    expect(isValidProfileMediaPath(generated, USER_ID, "avatar")).toBe(true);
    expect(isValidProfileMediaPath(generated, OTHER_ID, "avatar")).toBe(false);
    expect(isValidProfileMediaPath(generated, USER_ID, "banner")).toBe(false);
    expect(
      isValidProfileMediaPath(`${USER_ID}/../${OTHER_ID}/avatar-1.webp`, USER_ID),
    ).toBe(false);
    expect(
      isValidProfileMediaPath(`${USER_ID}/avatar-1.svg`, USER_ID, "avatar"),
    ).toBe(false);
  });

  it("resolves valid storage paths to public profile-media URLs", () => {
    const path = `${USER_ID}/banner-abc123.webp`;
    expect(resolveProfileMediaUrl(path, "https://demo.supabase.co/")).toBe(
      `https://demo.supabase.co/storage/v1/object/public/profile-media/${USER_ID}/banner-abc123.webp`,
    );
    expect(resolveProfileMediaUrl("invalid/path.svg", "https://demo.supabase.co")).toBeNull();
  });

  it("rejects foreign paths before calling RPC and cleans up replaced files on success", async () => {
    const removeMock = vi.fn().mockResolvedValue({ data: [], error: null });
    const rpcMock = vi.fn().mockResolvedValue({
      data: {
        id: USER_ID,
        email: "user@example.com",
        full_name: "Dev",
        username: "dev",
        username_changed_at: null,
        avatar_url: null,
        avatar_path: `${USER_ID}/avatar-new.webp`,
        banner_path: null,
        background_path: null,
        background_preset: "blueprint_grid",
        background_opacity: 0.4,
        profile_font: "lora",
        role: "student",
        bio: null,
        github_username: null,
        headline: null,
        location: null,
        website_url: null,
        linkedin_url: null,
        banner_preset: "nebula",
        accent_theme: "violet",
        avatar_frame: "glow",
        octopy_companion: "coding",
        skills: [],
        show_email: false,
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
      error: null,
      status: 200,
    });

    const fakeClient = {
      auth: {
        getSession: vi.fn().mockResolvedValue({
          data: { session: { user: { id: USER_ID } } },
          error: null,
        }),
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: USER_ID } },
          error: null,
        }),
      },
      rpc: rpcMock,
      storage: {
        from: vi.fn().mockReturnValue({
          remove: removeMock,
        }),
      },
    } as unknown as CoditSupabaseClient;

    // Foreign folder rejected client-side
    await expect(
      saveProfileCustomization(
        USER_ID,
        {
          avatarPath: `${OTHER_ID}/avatar-stolen.webp`,
          bannerPath: null,
          backgroundPath: null,
          backgroundPreset: "none",
          backgroundOpacity: 0.25,
          profileFont: "default",
        },
        fakeClient,
      ),
    ).rejects.toThrow(ProfileValidationError);
    expect(rpcMock).not.toHaveBeenCalled();

    // Valid call persists via RPC and deletes replaced file
    const saved = await saveProfileCustomization(
      USER_ID,
      {
        avatarPath: `${USER_ID}/avatar-new.webp`,
        bannerPath: null,
        backgroundPath: null,
        backgroundPreset: "blueprint_grid",
        backgroundOpacity: 0.4,
        profileFont: "lora",
        replacedMediaPaths: [`${USER_ID}/avatar-old.webp`, `${USER_ID}/avatar-new.webp`],
      },
      fakeClient,
    );

    expect(rpcMock).toHaveBeenCalledWith(
      "update_profile_customization",
      expect.objectContaining({
        p_avatar_path: `${USER_ID}/avatar-new.webp`,
        p_background_preset: "blueprint_grid",
        p_background_opacity: 0.4,
        p_profile_font: "lora",
      }),
    );
    expect(removeMock).toHaveBeenCalledWith([`${USER_ID}/avatar-old.webp`]);
    expect(saved.profile_font).toBe("lora");
  });
});
