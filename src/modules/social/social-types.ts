import type {
  FriendshipRow,
  ProfileRow,
  ProjectCommentRow,
  PublicProfileRow,
  SandboxProjectRow,
  UserBlockRow,
} from "@/lib/supabase/database.types";
import {
  extractSupabaseErrorMeta,
  isMissingDatabaseSchemaError,
  isTablePrivilegeError,
  mapSupabaseDatabaseError,
} from "@/lib/supabase/errors";
import {
  clampBackgroundOpacity,
  getProfileFontMeta,
} from "@/modules/profiles/profile-fonts";
import {
  DEFAULT_PROFILE_CUSTOMIZATION,
  getAccentThemeMeta,
  getAvatarFrameMeta,
  getBannerMeta,
  getOctopyCompanionMeta,
  isAllowedNameplatePreset,
  isAllowedNameplateType,
  isAllowedProfileBackgroundPreset,
} from "@/modules/profiles/profile-themes";
import { uuidSchema } from "@/modules/social/social-schemas";
import { normalizeDiscordBadges } from "@/modules/admin/admin-schemas";

export type FriendshipRelationStatus =
  | "self"
  | "none"
  | "friends"
  | "outgoing_pending"
  | "incoming_pending";

export interface SocialRelationSummary {
  status: FriendshipRelationStatus;
  friendshipId: string | null;
}

export interface FriendshipListItem {
  friendship: FriendshipRow;
  profile: PublicProfileRow;
}

export interface UserFriendshipsBundle {
  raw: FriendshipRow[];
  friends: FriendshipListItem[];
  incomingRequests: FriendshipListItem[];
  outgoingRequests: FriendshipListItem[];
}

export interface CommunityProjectCard {
  project: SandboxProjectRow;
  author: PublicProfileRow | null;
  likesCount: number;
  commentsCount: number;
  likedByViewer: boolean;
}

export type CommunityFeedSort = "recent" | "most_liked";

export interface CommunityFeedCursor {
  updatedAt: string;
  id: string;
  likesCount: number;
}

export interface CommunityProjectsPage {
  items: CommunityProjectCard[];
  nextCursor: CommunityFeedCursor | null;
  hasMore: boolean;
}

export interface ProjectCommentWithAuthor {
  comment: ProjectCommentRow;
  author: PublicProfileRow | null;
}

export interface PublicProfileBundle {
  profile: PublicProfileRow;
  relation: SocialRelationSummary;
  friendCount: number | null;
  projects: CommunityProjectCard[];
  hasPublicCustomizationColumns: boolean;
  isBlocked?: boolean;
}

export interface BlockedUserItem {
  block: UserBlockRow;
  profile: PublicProfileRow | null;
}

export type RawPublicProfileDbRow = Pick<
  PublicProfileRow,
  | "id"
  | "username"
  | "full_name"
  | "avatar_url"
  | "bio"
  | "github_username"
  | "created_at"
  | "updated_at"
> &
  Partial<
    Pick<
      PublicProfileRow,
      | "avatar_path"
      | "banner_path"
      | "background_path"
      | "background_preset"
      | "background_opacity"
      | "profile_font"
      | "headline"
      | "location"
      | "website_url"
      | "linkedin_url"
      | "banner_preset"
      | "accent_theme"
      | "avatar_frame"
      | "octopy_companion"
      | "skills"
      | "xp_total"
      | "current_streak"
      | "badges"
      | "discord_badges"
      | "nameplate_type"
      | "nameplate_preset"
      | "nameplate_image_url"
      | "nameplate_path"
      | "octopy_status_text"
      | "octopy_status_emoji"
      | "octopy_status_gif_url"
      | "active_title_id"
    >
  >;

export function hasPublicCustomizationSchema(
  raw: RawPublicProfileDbRow,
): boolean {
  return (
    raw.banner_preset !== undefined &&
    raw.accent_theme !== undefined &&
    raw.skills !== undefined
  );
}

export function normalizePublicProfileRow(
  raw: RawPublicProfileDbRow,
): PublicProfileRow {
  const skills = Array.isArray(raw.skills)
    ? raw.skills.filter(
        (item): item is string =>
          typeof item === "string" && item.trim().length > 0,
      )
    : [...DEFAULT_PROFILE_CUSTOMIZATION.skills];

  return {
    id: raw.id,
    username: raw.username,
    full_name: raw.full_name,
    avatar_url: raw.avatar_url ?? null,
    avatar_path:
      typeof raw.avatar_path === "string" && raw.avatar_path.trim() !== ""
        ? raw.avatar_path.trim()
        : null,
    banner_path:
      typeof raw.banner_path === "string" && raw.banner_path.trim() !== ""
        ? raw.banner_path.trim()
        : null,
    background_path:
      typeof raw.background_path === "string" &&
      raw.background_path.trim() !== ""
        ? raw.background_path.trim()
        : null,
    background_preset: isAllowedProfileBackgroundPreset(raw.background_preset)
      ? raw.background_preset
      : "none",
    background_opacity: clampBackgroundOpacity(raw.background_opacity, 0.25),
    profile_font: getProfileFontMeta(raw.profile_font).id,
    bio: raw.bio ?? null,
    github_username: raw.github_username ?? null,
    headline: raw.headline ?? DEFAULT_PROFILE_CUSTOMIZATION.headline,
    location: raw.location ?? DEFAULT_PROFILE_CUSTOMIZATION.location,
    website_url: raw.website_url ?? DEFAULT_PROFILE_CUSTOMIZATION.website_url,
    linkedin_url:
      raw.linkedin_url ?? DEFAULT_PROFILE_CUSTOMIZATION.linkedin_url,
    banner_preset: getBannerMeta(raw.banner_preset).id,
    accent_theme: getAccentThemeMeta(raw.accent_theme).id,
    avatar_frame: getAvatarFrameMeta(raw.avatar_frame).id,
    octopy_companion: getOctopyCompanionMeta(raw.octopy_companion).id,
    skills,
    xp_total: typeof raw.xp_total === "number" ? raw.xp_total : 0,
    current_streak:
      typeof raw.current_streak === "number" ? raw.current_streak : 0,
    badges: Array.isArray(raw.badges)
      ? raw.badges.filter((item): item is string => typeof item === "string")
      : [],
    discord_badges: normalizeDiscordBadges(raw.discord_badges),
    nameplate_type: isAllowedNameplateType(raw.nameplate_type)
      ? raw.nameplate_type
      : "none",
    nameplate_preset: isAllowedNameplatePreset(raw.nameplate_preset)
      ? raw.nameplate_preset
      : "none",
    nameplate_image_url:
      typeof raw.nameplate_image_url === "string" &&
      raw.nameplate_image_url.trim() !== ""
        ? raw.nameplate_image_url.trim()
        : null,
    nameplate_path:
      typeof raw.nameplate_path === "string" && raw.nameplate_path.trim() !== ""
        ? raw.nameplate_path.trim()
        : null,
    ...(raw.octopy_status_text !== undefined ? { octopy_status_text: raw.octopy_status_text } : {}),
    ...(raw.octopy_status_emoji !== undefined ? { octopy_status_emoji: raw.octopy_status_emoji } : {}),
    ...(raw.octopy_status_gif_url !== undefined ? { octopy_status_gif_url: raw.octopy_status_gif_url } : {}),
    ...(raw.active_title_id !== undefined ? { active_title_id: raw.active_title_id } : {}),
    created_at: raw.created_at,
    updated_at: raw.updated_at,
  };
}

export function mergeSelfPublicProfileFallback(
  publicProfile: PublicProfileRow,
  ownProfile:
    | (Pick<
        ProfileRow,
        | "id"
        | "avatar_path"
        | "banner_path"
        | "background_path"
        | "background_preset"
        | "background_opacity"
        | "profile_font"
        | "headline"
        | "location"
        | "website_url"
        | "linkedin_url"
        | "banner_preset"
        | "accent_theme"
        | "avatar_frame"
        | "octopy_companion"
        | "skills"
        | "xp_total"
        | "current_streak"
        | "badges"
      > &
        Partial<
          Pick<
            ProfileRow,
            | "role"
            | "discord_badges"
            | "nameplate_type"
            | "nameplate_preset"
            | "nameplate_image_url"
            | "nameplate_path"
          >
        >)
    | null,
  hasPublicCustomizationColumns: boolean,
): PublicProfileRow {
  if (!ownProfile || ownProfile.id !== publicProfile.id) {
    return publicProfile;
  }

  const mergedGamification = {
    xp_total: Math.max(publicProfile.xp_total ?? 0, ownProfile.xp_total ?? 0),
    current_streak: Math.max(
      publicProfile.current_streak ?? 0,
      ownProfile.current_streak ?? 0,
    ),
    badges:
      (ownProfile.badges?.length ?? 0) >= (publicProfile.badges?.length ?? 0)
        ? (ownProfile.badges ?? [])
        : (publicProfile.badges ?? []),
    discord_badges:
      (ownProfile.discord_badges?.length ?? 0) >=
      (publicProfile.discord_badges?.length ?? 0)
        ? (ownProfile.discord_badges ?? [])
        : (publicProfile.discord_badges ?? []),
  };

  const mergedMedia = {
    avatar_path: publicProfile.avatar_path ?? ownProfile.avatar_path ?? null,
    banner_path: publicProfile.banner_path ?? ownProfile.banner_path ?? null,
    background_path:
      publicProfile.background_path ?? ownProfile.background_path ?? null,
    background_preset:
      publicProfile.background_preset ?? ownProfile.background_preset ?? "none",
    background_opacity:
      publicProfile.background_opacity ?? ownProfile.background_opacity ?? 0.25,
    profile_font:
      publicProfile.profile_font ?? ownProfile.profile_font ?? "default",
    nameplate_type:
      publicProfile.nameplate_type && publicProfile.nameplate_type !== "none"
        ? publicProfile.nameplate_type
        : (ownProfile.nameplate_type ?? "none"),
    nameplate_preset:
      publicProfile.nameplate_preset && publicProfile.nameplate_preset !== "none"
        ? publicProfile.nameplate_preset
        : (ownProfile.nameplate_preset ?? "none"),
    nameplate_image_url:
      publicProfile.nameplate_image_url ??
      ownProfile.nameplate_image_url ??
      null,
    nameplate_path:
      publicProfile.nameplate_path ?? ownProfile.nameplate_path ?? null,
  };

  if (hasPublicCustomizationColumns) {
    return {
      ...publicProfile,
      ...mergedMedia,
      ...mergedGamification,
    };
  }

  return {
    ...publicProfile,
    ...mergedMedia,
    headline: ownProfile.headline,
    location: ownProfile.location,
    website_url: ownProfile.website_url,
    linkedin_url: ownProfile.linkedin_url,
    banner_preset: ownProfile.banner_preset,
    accent_theme: ownProfile.accent_theme,
    avatar_frame: ownProfile.avatar_frame,
    octopy_companion: ownProfile.octopy_companion,
    skills: ownProfile.skills,
    ...mergedGamification,
  };
}

export interface SocialServiceErrorDetails {
  isMigrationMissing?: boolean | undefined;
  isPermissionGrantMissing?: boolean | undefined;
  code?: string | undefined;
  status?: number | null | undefined;
}

export class SocialValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SocialValidationError";
  }
}

export class SocialServiceError extends Error {
  readonly isMigrationMissing: boolean;
  readonly isPermissionGrantMissing: boolean;
  readonly code?: string | undefined;
  readonly status?: number | null | undefined;

  constructor(
    message: string,
    isMigrationMissingOrDetails: boolean | SocialServiceErrorDetails = false,
  ) {
    super(message);
    this.name = "SocialServiceError";
    if (typeof isMigrationMissingOrDetails === "boolean") {
      this.isMigrationMissing = isMigrationMissingOrDetails;
      this.isPermissionGrantMissing = false;
      this.status = null;
    } else {
      this.isMigrationMissing = Boolean(
        isMigrationMissingOrDetails.isMigrationMissing,
      );
      this.isPermissionGrantMissing = Boolean(
        isMigrationMissingOrDetails.isPermissionGrantMissing,
      );
      this.code = isMigrationMissingOrDetails.code;
      this.status = isMigrationMissingOrDetails.status ?? null;
    }
  }
}

export function toSocialServiceError(
  error: unknown,
  context?: { status?: number | null; table?: string; operation?: string },
): SocialServiceError {
  const meta = extractSupabaseErrorMeta(error, context);
  // Leituras (list/get/search/enrich) alimentam telas que já mostram o erro
  // inline; sem toast extra, a pessoa vê uma única fonte de erro.
  const isReadOperation = /^(list|get|search|enrich)/.test(
    context?.operation ?? "",
  );
  return new SocialServiceError(
    mapSupabaseDatabaseError(error, {
      status: meta.status,
      table: context?.table,
      operation: context?.operation,
      silent: isReadOperation,
    }),
    {
      isMigrationMissing: isMissingDatabaseSchemaError(error),
      isPermissionGrantMissing: isTablePrivilegeError(error),
      code: meta.code || undefined,
      status: meta.status,
    },
  );
}

export function assertValidUuid(
  value: string,
  fieldLabel = "Identificador",
): string {
  const parsed = uuidSchema.safeParse(value);
  if (!parsed.success) {
    throw new SocialValidationError(`${fieldLabel} inválido.`);
  }
  return parsed.data;
}
