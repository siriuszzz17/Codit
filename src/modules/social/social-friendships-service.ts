import { requireSupabaseClient, type CoditSupabaseClient } from "@/lib/supabase/client";
import type { FriendshipRow, PublicProfileRow } from "@/lib/supabase/database.types";
import { assertAuthenticatedUserMatches } from "@/lib/supabase/session-guard";
import {
  assertValidUuid,
  normalizePublicProfileRow,
  SocialServiceError,
  SocialValidationError,
  toSocialServiceError,
  type FriendshipListItem,
  type RawPublicProfileDbRow,
  type SocialRelationSummary,
  type UserFriendshipsBundle,
} from "@/modules/social/social-types";

export function resolveRelationStatus(
  viewerId: string | null,
  targetUserId: string,
  friendships: ReadonlyArray<FriendshipRow>,
): SocialRelationSummary {
  if (viewerId && viewerId === targetUserId) {
    return { status: "self", friendshipId: null };
  }

  if (!viewerId) {
    return { status: "none", friendshipId: null };
  }

  const match = friendships.find(
    (item) =>
      (item.requester_id === viewerId && item.addressee_id === targetUserId) ||
      (item.requester_id === targetUserId && item.addressee_id === viewerId),
  );

  if (!match) {
    return { status: "none", friendshipId: null };
  }

  if (match.status === "accepted") {
    return { status: "friends", friendshipId: match.id };
  }

  if (match.requester_id === viewerId) {
    return { status: "outgoing_pending", friendshipId: match.id };
  }

  return { status: "incoming_pending", friendshipId: match.id };
}

export async function listUserFriendships(
  userId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<UserFriendshipsBundle> {
  const validUserId = assertValidUuid(userId, "Identificador do usuário");

  const {
    data: friendshipRows,
    error: friendshipError,
    status: friendshipStatus,
  } = await client
    .from("friendships")
    .select("*")
    .or(`requester_id.eq.${validUserId},addressee_id.eq.${validUserId}`)
    .order("updated_at", { ascending: false });

  if (friendshipError) {
    throw toSocialServiceError(friendshipError, {
      status: friendshipStatus,
      table: "friendships",
      operation: "listUserFriendships",
    });
  }

  const raw = friendshipRows ?? [];
  if (raw.length === 0) {
    return {
      raw: [],
      friends: [],
      incomingRequests: [],
      outgoingRequests: [],
    };
  }

  const otherUserIds = Array.from(
    new Set(
      raw.map((row) =>
        row.requester_id === validUserId ? row.addressee_id : row.requester_id,
      ),
    ),
  );

  const {
    data: profilesData,
    error: profilesError,
    status: profilesStatus,
  } = await client
    .from("public_profiles")
    .select("*")
    .in("id", otherUserIds);

  if (profilesError) {
    throw toSocialServiceError(profilesError, {
      status: profilesStatus,
      table: "public_profiles",
      operation: "listUserFriendships.profiles",
    });
  }

  const profileMap = new Map<string, PublicProfileRow>(
    ((profilesData ?? []) as RawPublicProfileDbRow[]).map((item) => {
      const normalized = normalizePublicProfileRow(item);
      return [normalized.id, normalized];
    }),
  );

  const friends: FriendshipListItem[] = [];
  const incomingRequests: FriendshipListItem[] = [];
  const outgoingRequests: FriendshipListItem[] = [];

  for (const row of raw) {
    const otherId =
      row.requester_id === validUserId ? row.addressee_id : row.requester_id;
    const otherProfile = profileMap.get(otherId);
    if (!otherProfile) {
      continue;
    }

    const entry: FriendshipListItem = {
      friendship: row,
      profile: otherProfile,
    };

    if (row.status === "accepted") {
      friends.push(entry);
    } else if (row.addressee_id === validUserId) {
      incomingRequests.push(entry);
    } else {
      outgoingRequests.push(entry);
    }
  }

  return {
    raw,
    friends,
    incomingRequests,
    outgoingRequests,
  };
}

export async function sendFriendRequest(
  requesterId: string,
  addresseeId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<FriendshipRow> {
  const validRequester = assertValidUuid(requesterId, "Identificador de origem");
  const validAddressee = assertValidUuid(
    addresseeId,
    "Identificador de destino",
  );

  if (validRequester === validAddressee) {
    throw new SocialValidationError(
      "Você não pode adicionar a si mesmo como amigo.",
    );
  }

  await assertAuthenticatedUserMatches(
    validRequester,
    client,
    (message) =>
      new SocialServiceError(message, {
        code: "AUTH_USER_MISMATCH",
        status: 403,
      }),
  );

  const {
    data: existingRows,
    error: checkError,
    status: checkStatus,
  } = await client
    .from("friendships")
    .select("*")
    .or(
      `and(requester_id.eq.${validRequester},addressee_id.eq.${validAddressee}),and(requester_id.eq.${validAddressee},addressee_id.eq.${validRequester})`,
    )
    .limit(1);

  if (checkError) {
    throw toSocialServiceError(checkError, {
      status: checkStatus,
      table: "friendships",
      operation: "sendFriendRequest.check",
    });
  }

  const existing = existingRows?.[0];
  if (existing) {
    if (existing.status === "accepted") {
      throw new SocialValidationError("Vocês já são amigos no Codit.");
    }
    if (existing.requester_id === validRequester) {
      throw new SocialValidationError(
        "Você já enviou uma solicitação de amizade para esta pessoa.",
      );
    }
    throw new SocialValidationError(
      "Esta pessoa já enviou uma solicitação para você. Aceite o pedido na aba Solicitações.",
    );
  }

  const { data, error, status } = await client
    .from("friendships")
    .insert({
      requester_id: validRequester,
      addressee_id: validAddressee,
      status: "pending",
    })
    .select("*")
    .single();

  if (error) {
    throw toSocialServiceError(error, {
      status,
      table: "friendships",
      operation: "sendFriendRequest.insert",
    });
  }

  return data;
}

export async function acceptFriendRequest(
  currentUserId: string,
  friendshipId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<FriendshipRow> {
  const validUserId = assertValidUuid(currentUserId, "Identificador do usuário");
  const validFriendshipId = assertValidUuid(
    friendshipId,
    "Identificador da solicitação",
  );

  await assertAuthenticatedUserMatches(
    validUserId,
    client,
    (message) =>
      new SocialServiceError(message, {
        code: "AUTH_USER_MISMATCH",
        status: 403,
      }),
  );

  const { data, error, status } = await client
    .from("friendships")
    .update({ status: "accepted" })
    .eq("id", validFriendshipId)
    .eq("addressee_id", validUserId)
    .eq("status", "pending")
    .select("*")
    .maybeSingle();

  if (error) {
    throw toSocialServiceError(error, {
      status,
      table: "friendships",
      operation: "acceptFriendRequest",
    });
  }

  if (!data) {
    throw new SocialValidationError(
      "Solicitação de amizade não encontrada ou já respondida.",
    );
  }

  return data;
}

export async function removeFriendship(
  currentUserId: string,
  friendshipId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<boolean> {
  const validUserId = assertValidUuid(currentUserId, "Identificador do usuário");
  const validFriendshipId = assertValidUuid(
    friendshipId,
    "Identificador da amizade",
  );

  await assertAuthenticatedUserMatches(
    validUserId,
    client,
    (message) =>
      new SocialServiceError(message, {
        code: "AUTH_USER_MISMATCH",
        status: 403,
      }),
  );

  const { data, error, status } = await client
    .from("friendships")
    .delete()
    .eq("id", validFriendshipId)
    .or(`requester_id.eq.${validUserId},addressee_id.eq.${validUserId}`)
    .select("id")
    .maybeSingle();

  if (error) {
    throw toSocialServiceError(error, {
      status,
      table: "friendships",
      operation: "removeFriendship",
    });
  }

  return data !== null;
}
