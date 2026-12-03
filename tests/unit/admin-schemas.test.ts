import { describe, expect, it } from "vitest";
import {
  badgeFormSchema,
  isValidBadgeIconUrl,
  normalizeDiscordBadges,
  slugifyBadgeName,
  validateBadgeIconFile,
} from "@/modules/admin/admin-schemas";

describe("admin-schemas", () => {
  it("validates valid badge form input and rejects invalid slugs/colors/urls", () => {
    const valid = badgeFormSchema.safeParse({
      slug: "bug_hunter-1",
      name: "Caçador de Bugs",
      description: "Reportou vulnerabilidade relevante no Codit.",
      color: "#10b981",
      iconKey: "bug_hunter",
      iconUrl: "/icons/octopy.svg",
      sortOrder: 10,
    });
    expect(valid.success).toBe(true);

    const badSlug = badgeFormSchema.safeParse({
      slug: "ab",
      name: "Ok",
      description: "Descrição válida",
      color: "#10b981",
      iconKey: "sparkles",
      sortOrder: 10,
    });
    expect(badSlug.success).toBe(false);

    const badColor = badgeFormSchema.safeParse({
      slug: "valid-slug",
      name: "Ok",
      description: "Descrição válida",
      color: "red",
      iconKey: "sparkles",
      sortOrder: 10,
    });
    expect(badColor.success).toBe(false);
  });

  it("validates allowed badge icon URLs strictly", () => {
    expect(isValidBadgeIconUrl("/icons/octopy-coding.png")).toBe(true);
    expect(
      isValidBadgeIconUrl(
        "https://abc123.supabase.co/storage/v1/object/public/badge-media/badges/dev-123.webp",
      ),
    ).toBe(true);
    expect(isValidBadgeIconUrl("https://evil.example.com/icon.png")).toBe(false);
    expect(isValidBadgeIconUrl("javascript:alert(1)")).toBe(false);
  });

  it("slugifies accented names cleanly", () => {
    expect(slugifyBadgeName("Colaborador Destaque!")).toBe(
      "colaborador-destaque",
    );
    expect(slugifyBadgeName("  Ação Rápida 2026 ")).toBe("acao-rapida-2026");
  });

  it("validates badge icon files by MIME type and 512 KB limit", () => {
    const okFile = new File([new Uint8Array(1024)], "badge.png", {
      type: "image/png",
    });
    expect(validateBadgeIconFile(okFile)).toBeNull();

    const wrongType = new File(["<svg/>"], "badge.svg", {
      type: "image/svg+xml",
    });
    expect(validateBadgeIconFile(wrongType)).toMatch(/Formato inválido/i);

    const tooLarge = new File([new Uint8Array(600 * 1024)], "big.png", {
      type: "image/png",
    });
    expect(validateBadgeIconFile(tooLarge)).toMatch(/512 KB/i);
  });

  it("normalizes discord_badges JSONB arrays defensively", () => {
    const normalized = normalizeDiscordBadges([
      {
        id: "b1",
        slug: "founder",
        name: "Fundador",
        description: "Fundador oficial",
        color: "#f59e0b",
        icon_key: "crown",
        icon_url: null,
        is_system: true,
        is_founder_exclusive: true,
      },
      {
        id: "b1", // duplicate id ignored
        slug: "founder",
        name: "Duplicado",
        description: "Ignorado",
        color: "#000000",
        icon_key: "crown",
      },
      {
        id: "b2",
        slug: "helper",
        name: "Ajudante",
        description: "",
        color: "not-hex",
        icon_key: "unknown_key",
        icon_url: "https://evil.example.com/x.png",
      },
      null,
      { id: "", slug: "missing" },
    ]);

    expect(normalized).toHaveLength(2);
    expect(normalized[0]?.icon_key).toBe("crown");
    expect(normalized[1]?.color).toBe("#7c3aed");
    expect(normalized[1]?.icon_key).toBe("sparkles");
    expect(normalized[1]?.icon_url).toBeNull();
    expect(normalized[1]?.description).toBe("Ajudante");
  });
});
