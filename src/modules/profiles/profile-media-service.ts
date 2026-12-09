import {
  requireSupabaseClient,
  type CoditSupabaseClient,
} from "@/lib/supabase/client";
import type {
  OctopyCompanionMood,
  ProfileAccentTheme,
  ProfileAvatarFrame,
  ProfileBackgroundPreset,
  ProfileBannerPreset,
  ProfileFontId,
  ProfileNameplatePreset,
  ProfileNameplateType,
  ProfileRow,
} from "@/lib/supabase/database.types";
import {
  extractSupabaseErrorMeta,
  mapSupabaseDatabaseError,
} from "@/lib/supabase/errors";
import { assertAuthenticatedUserMatches } from "@/lib/supabase/session-guard";
import {
  clampBackgroundOpacity,
  isValidProfileFont,
} from "@/modules/profiles/profile-fonts";
import {
  PROFILE_MEDIA_MAX_BYTES,
  isAllowedProfileImageMime,
  type ProcessedProfileImage,
  type ProfileMediaSlot,
} from "@/modules/profiles/profile-media-processor";
import {
  normalizeProfileRow,
  ProfileServiceError,
  ProfileValidationError,
} from "@/modules/profiles/profile-service";
import {
  STATUS_GIF_HOSTS_LABEL,
  isAllowedStatusGifUrl,
} from "@/modules/profiles/status-gif";

export const PROFILE_MEDIA_BUCKET = "profile-media";

const PROFILE_MEDIA_PATH_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/(avatar|banner|background|nameplate)-[a-z0-9-]+\.(png|jpe?g|webp|gif)$/i;

const NAMEPLATE_IMAGE_URL_REGEX =
  /^(?:\/icons\/[a-z0-9-]+\.(?:png|svg|webp)|https:\/\/(?:[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\/profile-media\/|(?:[a-z0-9-]+\.)*googleusercontent\.com\/|avatars\.githubusercontent\.com\/).+)$/i;

export function isValidNameplateImageUrl(
  value: string | null | undefined,
): value is string {
  if (typeof value !== "string") {
    return false;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= 500 && NAMEPLATE_IMAGE_URL_REGEX.test(trimmed);
}

export function isValidProfileMediaPath(
  path: string | null | undefined,
  expectedUserId?: string,
  expectedSlot?: ProfileMediaSlot,
): path is string {
  if (typeof path !== "string") {
    return false;
  }
  const trimmed = path.trim();
  if (
    !trimmed ||
    trimmed.includes("..") ||
    !PROFILE_MEDIA_PATH_REGEX.test(trimmed)
  ) {
    return false;
  }
  const [folder, filename] = trimmed.split("/");
  if (!folder || !filename) {
    return false;
  }
  if (expectedUserId && folder.toLowerCase() !== expectedUserId.toLowerCase()) {
    return false;
  }
  if (expectedSlot && !filename.toLowerCase().startsWith(`${expectedSlot}-`)) {
    return false;
  }
  return true;
}

export function buildProfileMediaPath(
  userId: string,
  slot: ProfileMediaSlot,
  extension: "png" | "jpg" | "webp" | "gif",
): string {
  const randomSuffix =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  const stamp = Date.now().toString(36);
  return `${userId.toLowerCase()}/${slot}-${stamp}-${randomSuffix}.${extension}`;
}

/**
 * Resolves a validated Storage path in `profile-media` to its public HTTPS URL.
 */
/** Foto exibível de um perfil: o upload (inclusive GIF) vence o avatar_url. */
export function resolveAvatarSrc(
  profile:
    | { avatar_url?: string | null; avatar_path?: string | null }
    | null
    | undefined,
): string | null {
  return (
    resolveProfileMediaUrl(profile?.avatar_path) ?? profile?.avatar_url ?? null
  );
}

export function resolveProfileMediaUrl(
  storagePath: string | null | undefined,
  supabaseUrlOverride?: string,
): string | null {
  if (!isValidProfileMediaPath(storagePath)) {
    return null;
  }
  const baseUrl = (
    supabaseUrlOverride ??
    process.env.NEXT_PUBLIC_SUPABASE_URL ??
    ""
  ).replace(/\/+$/, "");
  if (!baseUrl) {
    return null;
  }
  const encodedPath = storagePath
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  return `${baseUrl}/storage/v1/object/public/${PROFILE_MEDIA_BUCKET}/${encodedPath}`;
}

export async function uploadProfileMedia(
  userId: string,
  slot: ProfileMediaSlot,
  processed: ProcessedProfileImage,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<{ path: string; publicUrl: string | null }> {
  await assertAuthenticatedUserMatches(
    userId,
    client,
    (message) =>
      new ProfileServiceError(message, {
        code: "AUTH_USER_MISMATCH",
        status: 403,
      }),
  );

  if (!isAllowedProfileImageMime(processed.mimeType)) {
    throw new ProfileValidationError(
      "Formato de imagem inválido. Use PNG, JPEG ou WebP.",
    );
  }

  const maxBytes = PROFILE_MEDIA_MAX_BYTES[slot];
  if (processed.sizeBytes <= 0 || processed.sizeBytes > maxBytes) {
    throw new ProfileValidationError(
      `Imagem acima do limite permitido (${Math.round(maxBytes / (1024 * 1024))} MB).`,
    );
  }

  const path = buildProfileMediaPath(userId, slot, processed.extension);

  const { error } = await client.storage
    .from(PROFILE_MEDIA_BUCKET)
    .upload(path, processed.blob, {
      contentType: processed.mimeType,
      cacheControl: "31536000",
      upsert: false,
    });

  if (error) {
    const meta = extractSupabaseErrorMeta(error);
    throw new ProfileServiceError(
      mapSupabaseDatabaseError(error, {
        status: meta.status,
        table: PROFILE_MEDIA_BUCKET,
        operation: `uploadProfileMedia.${slot}`,
      }),
      {
        code: meta.code || undefined,
        status: meta.status,
      },
    );
  }

  const { data } = client.storage.from(PROFILE_MEDIA_BUCKET).getPublicUrl(path);
  return {
    path,
    publicUrl: data?.publicUrl ?? resolveProfileMediaUrl(path),
  };
}

export async function removeProfileMediaPaths(
  userId: string,
  paths: readonly (string | null | undefined)[],
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<void> {
  const validOwnPaths = paths.filter((item): item is string =>
    isValidProfileMediaPath(item, userId),
  );
  if (validOwnPaths.length === 0) {
    return;
  }

  try {
    await client.storage.from(PROFILE_MEDIA_BUCKET).remove(validOwnPaths);
  } catch {
    // Cleanup is best-effort and must not fail already committed profile updates.
  }
}

export interface SaveProfileCustomizationInput {
  avatarPath: string | null;
  bannerPath: string | null;
  backgroundPath: string | null;
  backgroundPreset: ProfileBackgroundPreset;
  backgroundOpacity: number;
  profileFont: ProfileFontId;
  bannerPreset?: ProfileBannerPreset;
  accentTheme?: ProfileAccentTheme;
  avatarFrame?: ProfileAvatarFrame;
  octopyCompanion?: OctopyCompanionMood;
  octopyStatusText?: string;
  octopyStatusEmoji?: string;
  octopyStatusGifUrl?: string;
  updateOctopyStatus?: boolean;
  avatarUrl?: string | null;
  updateAvatarUrl?: boolean;
  nameplateType?: ProfileNameplateType;
  nameplatePreset?: ProfileNameplatePreset;
  nameplatePath?: string | null;
  nameplateImageUrl?: string | null;
  updateNameplate?: boolean;
  replacedMediaPaths?: readonly (string | null | undefined)[];
}

export async function saveProfileCustomization(
  userId: string,
  input: SaveProfileCustomizationInput,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<ProfileRow> {
  await assertAuthenticatedUserMatches(
    userId,
    client,
    (message) =>
      new ProfileServiceError(message, {
        code: "AUTH_USER_MISMATCH",
        status: 403,
      }),
  );

  if (
    input.avatarPath !== null &&
    !isValidProfileMediaPath(input.avatarPath, userId, "avatar")
  ) {
    throw new ProfileValidationError(
      "Caminho de foto de perfil inválido para esta conta.",
    );
  }

  if (
    input.bannerPath !== null &&
    !isValidProfileMediaPath(input.bannerPath, userId, "banner")
  ) {
    throw new ProfileValidationError(
      "Caminho de banner inválido para esta conta.",
    );
  }

  if (
    input.backgroundPath !== null &&
    !isValidProfileMediaPath(input.backgroundPath, userId, "background")
  ) {
    throw new ProfileValidationError(
      "Caminho de imagem de fundo inválido para esta conta.",
    );
  }

  if (
    input.nameplatePath !== undefined &&
    input.nameplatePath !== null &&
    !isValidProfileMediaPath(input.nameplatePath, userId, "nameplate")
  ) {
    throw new ProfileValidationError(
      "Caminho de imagem do nameplate inválido para esta conta.",
    );
  }

  const normalizedNameplateImageUrl = input.nameplateImageUrl?.trim() || null;
  if (
    normalizedNameplateImageUrl &&
    !isValidNameplateImageUrl(normalizedNameplateImageUrl)
  ) {
    throw new ProfileValidationError(
      "URL do nameplate inválida. Envie uma imagem ou use uma URL confiável (/icons/..., Supabase profile-media, Google ou GitHub).",
    );
  }

  if (!isValidProfileFont(input.profileFont)) {
    throw new ProfileValidationError("Fonte do perfil inválida.");
  }

  const gifUrl = input.octopyStatusGifUrl?.trim() ?? "";
  if (gifUrl && !isAllowedStatusGifUrl(gifUrl)) {
    throw new ProfileValidationError(
      `O GIF do status precisa ser um link .gif do ${STATUS_GIF_HOSTS_LABEL}.`,
    );
  }

  const safeOpacity = clampBackgroundOpacity(input.backgroundOpacity, 0.25);

  const { data, error, status } = await client.rpc(
    "update_profile_customization",
    {
      p_avatar_path: input.avatarPath,
      p_banner_path: input.bannerPath,
      p_background_path: input.backgroundPath,
      p_background_preset: input.backgroundPreset,
      p_background_opacity: safeOpacity,
      p_profile_font: input.profileFont,
      p_banner_preset: input.bannerPreset ?? null,
      p_accent_theme: input.accentTheme ?? null,
      p_avatar_frame: input.avatarFrame ?? null,
      p_octopy_companion: input.octopyCompanion ?? null,
      p_avatar_url: input.avatarUrl ?? null,
      p_update_avatar_url: Boolean(input.updateAvatarUrl),
      ...(input.updateNameplate
        ? {
            p_nameplate_type: input.nameplateType ?? "none",
            p_nameplate_preset: input.nameplatePreset ?? "none",
            p_nameplate_path: input.nameplatePath ?? null,
            p_nameplate_image_url: normalizedNameplateImageUrl,
            p_update_nameplate: true,
          }
        : {}),
    },
  );

  if (error || !data) {
    const meta = extractSupabaseErrorMeta(error, { status });
    throw new ProfileServiceError(
      mapSupabaseDatabaseError(error, {
        status: meta.status,
        table: "profiles",
        operation: "saveProfileCustomization",
      }),
      {
        code: meta.code || undefined,
        status: meta.status,
      },
    );
  }

  if (input.updateOctopyStatus) {
    const { error: statusError } = await client.rpc("update_profile_status", {
      p_status_text: input.octopyStatusText?.trim() || null,
      p_status_emoji: input.octopyStatusEmoji?.trim() || null,
      p_status_gif_url: gifUrl || null,
    });
    if (statusError) {
      const meta = extractSupabaseErrorMeta(statusError);
      throw new ProfileServiceError(
        mapSupabaseDatabaseError(statusError, {
          status: meta.status,
          table: "profiles",
          operation: "saveProfileStatus",
        }),
        { code: meta.code || undefined, status: meta.status },
      );
    }
  }

  if (input.replacedMediaPaths && input.replacedMediaPaths.length > 0) {
    const activeSet = new Set(
      [
        input.avatarPath,
        input.bannerPath,
        input.backgroundPath,
        input.nameplatePath,
      ].filter(Boolean),
    );
    const toDelete = input.replacedMediaPaths.filter(
      (path) => path && !activeSet.has(path),
    );
    await removeProfileMediaPaths(userId, toDelete, client);
  }

  return normalizeProfileRow(data);
}
