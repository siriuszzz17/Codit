import { requireSupabaseClient, type CoditSupabaseClient } from "@/lib/supabase/client";
import type { FriendshipRow, PublicProfileRow } from "@/lib/supabase/database.types";
import { resolveRelationStatus } from "@/modules/social/social-friendships-service";
import { checkUsersBlocked } from "@/modules/social/social-moderation-service";
import { listVisibleProjectsByAuthor } from "@/modules/social/social-projects-service";
import {
  coditUsernameSchema,
  sanitizeCommunitySearchTerm,
  uuidSchema,
} from "@/modules/social/social-schemas";
import {
  assertValidUuid,
  hasPublicCustomizationSchema,
  normalizePublicProfileRow,
  SocialValidationError,
  toSocialServiceError,
  type PublicProfileBundle,
  type RawPublicProfileDbRow,
} from "@/modules/social/social-types";

function rankSearchCandidate(
  candidate: PublicProfileRow,
  lowerTerm: string,
): number {
  const usernameLower = candidate.username.toLowerCase();
  const nameLower = candidate.full_name.toLowerCase();

  if (usernameLower === lowerTerm) {
    return 0;
  }
  if (usernameLower.startsWith(lowerTerm)) {
    return 1;
  }
  if (usernameLower.includes(lowerTerm)) {
    return 2;
  }
  if (nameLower.startsWith(lowerTerm)) {
    return 3;
  }
  return 4;
}

export async function searchCommunityUsers(
  rawQuery: string,
  options?: { limit?: number },
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<PublicProfileRow[]> {
  const limit = Math.min(Math.max(options?.limit ?? 24, 1), 50);
  const { query, isHandleOnly } = sanitizeCommunitySearchTerm(rawQuery);

  let builder = client.from("public_profiles").select("*");

  if (!query) {
    builder = builder.order("created_at", { ascending: false }).limit(limit);
  } else if (isHandleOnly) {
    builder = builder
      .ilike("username", `%${query}%`)
      .order("username", { ascending: true })
      .limit(limit);
  } else {
    builder = builder
      .or(`username.ilike.%${query}%,full_name.ilike.%${query}%`)
      .order("username", { ascending: true })
      .limit(limit);
  }

  const { data, error, status } = await builder;
  if (error) {
    throw toSocialServiceError(error, {
      status,
      table: "public_profiles",
      operation: "searchCommunityUsers",
    });
  }

  const rows = ((data ?? []) as RawPublicProfileDbRow[]).map(
    normalizePublicProfileRow,
  );
  if (!query || rows.length <= 1) {
    return rows;
  }

  const lowerTerm = query.replace(/\\([%_])/g, "$1").toLowerCase();
  return [...rows].sort((a, b) => {
    const rankDiff =
      rankSearchCandidate(a, lowerTerm) - rankSearchCandidate(b, lowerTerm);
    if (rankDiff !== 0) {
      return rankDiff;
    }
    return a.username.localeCompare(b.username);
  });
}

async function fetchRawPublicProfileByUsername(
  rawUsername: string,
  client: CoditSupabaseClient,
): Promise<RawPublicProfileDbRow | null> {
  const parsed = coditUsernameSchema.safeParse(rawUsername);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    throw new SocialValidationError(
      firstIssue?.message ?? "Informe um @usuário válido.",
    );
  }

  const { data, error, status } = await client
    .from("public_profiles")
    .select("*")
    .eq("username", parsed.data)
    .maybeSingle();

  if (error) {
    throw toSocialServiceError(error, {
      status,
      table: "public_profiles",
      operation: "getPublicProfileByUsername",
    });
  }

  return (data as RawPublicProfileDbRow | null) ?? null;
}

export async function getPublicProfileByUsername(
  rawUsername: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<PublicProfileRow | null> {
  const raw = await fetchRawPublicProfileByUsername(rawUsername, client);
  return raw ? normalizePublicProfileRow(raw) : null;
}

async function fetchRawPublicProfileById(
  userId: string,
  client: CoditSupabaseClient,
): Promise<RawPublicProfileDbRow | null> {
  const validId = assertValidUuid(userId, "Identificador de perfil");

  const { data, error, status } = await client
    .from("public_profiles")
    .select("*")
    .eq("id", validId)
    .maybeSingle();

  if (error) {
    throw toSocialServiceError(error, {
      status,
      table: "public_profiles",
      operation: "getPublicProfileById",
    });
  }

  return (data as RawPublicProfileDbRow | null) ?? null;
}

export async function getPublicProfileById(
  userId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<PublicProfileRow | null> {
  const raw = await fetchRawPublicProfileById(userId, client);
  return raw ? normalizePublicProfileRow(raw) : null;
}

export async function getProfileFriendCount(
  userId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<number | null> {
  const parsed = uuidSchema.safeParse(userId);
  if (!parsed.success) {
    return null;
  }

  try {
    const { data, error } = await client.rpc("get_profile_friend_count", {
      p_user_id: parsed.data,
    });

    if (error || typeof data !== "number") {
      return null;
    }

    return data;
  } catch {
    return null;
  }
}

export async function getPublicProfileBundle(
  target: { username?: string | null; userId?: string | null },
  viewerId: string | null,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<PublicProfileBundle | null> {
  const targetUsername = target.username?.trim();
  const targetUserId = target.userId?.trim();

  let rawProfile: RawPublicProfileDbRow | null = null;
  if (targetUsername) {
    rawProfile = await fetchRawPublicProfileByUsername(targetUsername, client);
  } else if (targetUserId) {
    rawProfile = await fetchRawPublicProfileById(targetUserId, client);
  } else {
    throw new SocialValidationError(
      "Informe um @usuário ou identificador para abrir o perfil.",
    );
  }

  if (!rawProfile) {
    return null;
  }

  const profile = normalizePublicProfileRow(rawProfile);
  const hasPublicCustomizationColumns =
    hasPublicCustomizationSchema(rawProfile);

  const friendshipsPromise =
    viewerId && viewerId !== profile.id
      ? client
          .from("friendships")
          .select("*")
          .or(`requester_id.eq.${viewerId},addressee_id.eq.${viewerId}`)
      : Promise.resolve({
          data: [] as FriendshipRow[],
          error: null,
          status: 200,
        });

  const [friendshipsResult, friendCount, projects, isBlocked] =
    await Promise.all([
      friendshipsPromise,
      getProfileFriendCount(profile.id, client),
      listVisibleProjectsByAuthor(profile.id, viewerId, client),
      viewerId && viewerId !== profile.id
        ? checkUsersBlocked(viewerId, profile.id, client)
        : Promise.resolve(false),
    ]);

  if (friendshipsResult.error) {
    throw toSocialServiceError(friendshipsResult.error, {
      status: friendshipsResult.status,
      table: "friendships",
      operation: "getPublicProfileBundle.friendships",
    });
  }

  const relation = resolveRelationStatus(
    viewerId,
    profile.id,
    friendshipsResult.data ?? [],
  );

  // Blocked users must not see custom uploaded media of the profile that blocked them.
  const sanitizedProfile: PublicProfileRow = isBlocked
    ? {
        ...profile,
        avatar_url: null,
        avatar_path: null,
        banner_path: null,
        background_path: null,
        background_preset: "none",
      }
    : profile;

  return {
    profile: sanitizedProfile,
    relation,
    friendCount,
    projects: isBlocked ? [] : projects,
    hasPublicCustomizationColumns,
    isBlocked,
  };
}
