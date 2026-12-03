import { z } from "zod";
import type {
  BadgeIconKey,
  PublicDiscordBadge,
} from "@/lib/supabase/database.types";

export const BADGE_ICON_KEYS: readonly BadgeIconKey[] = [
  "crown",
  "shield",
  "verified",
  "sparkles",
  "code",
  "bug_hunter",
  "terminal",
  "rocket",
  "trophy",
  "heart",
] as const;

export const BADGE_ICON_LABELS: Record<BadgeIconKey, string> = {
  crown: "Coroa",
  shield: "Escudo",
  verified: "Verificado",
  sparkles: "Estrelas",
  code: "Código",
  bug_hunter: "Caçador de Bugs",
  terminal: "Terminal",
  rocket: "Foguete",
  trophy: "Troféu",
  heart: "Coração",
};

export const BADGE_COLOR_PRESETS: readonly string[] = [
  "#f59e0b",
  "#7c3aed",
  "#3b82f6",
  "#10b981",
  "#ec4899",
  "#ef4444",
  "#06b6d4",
  "#6366f1",
] as const;

export const BADGE_MEDIA_BUCKET = "badge-media";
export const BADGE_MEDIA_MAX_BYTES = 512 * 1024; // 512 KB (matches DB bucket limit)
export const BADGE_MEDIA_ALLOWED_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
]);

const BADGE_SLUG_REGEX = /^[a-z0-9](?:[a-z0-9_-]{1,38}[a-z0-9])$/;
const BADGE_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;
const LOCAL_BADGE_ICON_REGEX = /^\/icons\/[a-z0-9-]+\.(png|svg|webp)$/;
const REMOTE_BADGE_ICON_REGEX =
  /^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\/badge-media\/badges\/[a-z0-9_-]+\.(png|jpe?g|webp)$/i;

export function isValidBadgeIconUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 500) {
    return false;
  }
  return (
    LOCAL_BADGE_ICON_REGEX.test(trimmed) ||
    REMOTE_BADGE_ICON_REGEX.test(trimmed)
  );
}

export function slugifyBadgeName(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

function emptyToNull(value: unknown): unknown {
  if (typeof value === "string" && value.trim() === "") {
    return null;
  }
  return value;
}

export const badgeFormSchema = z.object({
  slug: z
    .string({ error: "Informe o slug do emblema." })
    .trim()
    .toLowerCase()
    .refine(
      (value) => BADGE_SLUG_REGEX.test(value),
      "Slug inválido: use 3–40 caracteres (letras minúsculas, números, _ ou -).",
    ),
  name: z
    .string({ error: "Informe o nome do emblema." })
    .trim()
    .min(2, "O nome deve ter pelo menos 2 caracteres.")
    .max(48, "O nome pode ter no máximo 48 caracteres."),
  description: z
    .string({ error: "Informe a descrição/tooltip do emblema." })
    .trim()
    .min(2, "A descrição deve ter pelo menos 2 caracteres.")
    .max(160, "A descrição pode ter no máximo 160 caracteres."),
  color: z
    .string({ error: "Informe uma cor hexadecimal." })
    .trim()
    .refine(
      (value) => BADGE_COLOR_REGEX.test(value),
      "Use uma cor hexadecimal válida no formato #RRGGBB.",
    ),
  iconKey: z.enum(BADGE_ICON_KEYS, {
    error: "Selecione um ícone padrão válido.",
  }),
  iconUrl: z.preprocess(
    emptyToNull,
    z
      .string()
      .trim()
      .refine(
        isValidBadgeIconUrl,
        "A URL do ícone deve ser /icons/<arquivo>.(png|svg|webp) ou imagem enviada ao bucket badge-media.",
      )
      .nullable()
      .optional(),
  ),
  sortOrder: z
    .number()
    .int("A ordem deve ser um número inteiro.")
    .min(0, "A ordem mínima é 0.")
    .max(9999, "A ordem máxima é 9999.")
    .default(100),
});

export type BadgeFormInput = z.infer<typeof badgeFormSchema>;

export function validateBadgeIconFile(file: File): string | null {
  if (!BADGE_MEDIA_ALLOWED_TYPES.has(file.type)) {
    return "Formato inválido. Envie uma imagem PNG, JPEG ou WebP.";
  }
  if (file.size <= 0 || file.size > BADGE_MEDIA_MAX_BYTES) {
    return "A imagem do emblema deve ter no máximo 512 KB.";
  }
  return null;
}

export function isBadgeIconKey(value: unknown): value is BadgeIconKey {
  return (
    typeof value === "string" &&
    (BADGE_ICON_KEYS as readonly string[]).includes(value)
  );
}

export function normalizeDiscordBadges(raw: unknown): PublicDiscordBadge[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  const result: PublicDiscordBadge[] = [];
  const seen = new Set<string>();

  for (const item of raw) {
    if (!item || typeof item !== "object") {
      continue;
    }
    const candidate = item as Record<string, unknown>;
    const id = typeof candidate.id === "string" ? candidate.id.trim() : "";
    const slug =
      typeof candidate.slug === "string" ? candidate.slug.trim() : "";
    const name =
      typeof candidate.name === "string" ? candidate.name.trim() : "";
    const description =
      typeof candidate.description === "string"
        ? candidate.description.trim()
        : "";
    if (!id || !slug || !name || seen.has(id)) {
      continue;
    }
    seen.add(id);

    const rawColor =
      typeof candidate.color === "string" ? candidate.color.trim() : "";
    const color = BADGE_COLOR_REGEX.test(rawColor) ? rawColor : "#7c3aed";
    const icon_key: BadgeIconKey = isBadgeIconKey(candidate.icon_key)
      ? candidate.icon_key
      : "sparkles";
    const rawIconUrl =
      typeof candidate.icon_url === "string" ? candidate.icon_url.trim() : "";
    const icon_url =
      rawIconUrl && isValidBadgeIconUrl(rawIconUrl) ? rawIconUrl : null;

    result.push({
      id,
      slug,
      name,
      description: description || name,
      color,
      icon_key,
      icon_url,
      is_system: Boolean(candidate.is_system),
      is_founder_exclusive: Boolean(candidate.is_founder_exclusive),
    });
  }

  return result;
}
