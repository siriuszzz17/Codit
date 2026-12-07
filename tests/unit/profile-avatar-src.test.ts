import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveAvatarSrc } from "@/modules/profiles/profile-media-service";
import { normalizeVoicePrefs } from "@/modules/settings/voice-settings";

describe("resolveAvatarSrc", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("usa a foto enviada (inclusive GIF) quando avatar_url está vazio", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://exemplo.supabase.co");
    const path = "11111111-1111-4111-8111-111111111111/avatar-foto.gif";

    expect(resolveAvatarSrc({ avatar_url: null, avatar_path: path })).toBe(
      `https://exemplo.supabase.co/storage/v1/object/public/profile-media/${path}`,
    );
    expect(
      resolveAvatarSrc({ avatar_url: "https://x.test/a.png", avatar_path: null }),
    ).toBe("https://x.test/a.png");
    expect(resolveAvatarSrc(null)).toBeNull();
  });
});

describe("preferência de entrar sem áudio", () => {
  it("vem desligada e é preservada quando salva", () => {
    expect(normalizeVoicePrefs({}).joinDeafened).toBe(false);
    expect(normalizeVoicePrefs({ joinDeafened: true }).joinDeafened).toBe(true);
  });
});
