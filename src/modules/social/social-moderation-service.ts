import { requireSupabaseClient, type CoditSupabaseClient } from "@/lib/supabase/client";
import type {
  ModerationReportReason,
  ModerationReportRow,
  ModerationTargetType,
  PublicProfileRow,
  UserBlockRow,
} from "@/lib/supabase/database.types";
import { assertAuthenticatedUserMatches } from "@/lib/supabase/session-guard";
import {
  assertValidUuid,
  normalizePublicProfileRow,
  SocialServiceError,
  SocialValidationError,
  toSocialServiceError,
  type BlockedUserItem,
  type RawPublicProfileDbRow,
} from "@/modules/social/social-types";

export async function blockUser(
  userId: string,
  targetUserId: string,
  reason?: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<UserBlockRow> {
  const validUserId = assertValidUuid(userId, "Identificador do usuário");
  const validTargetId = assertValidUuid(
    targetUserId,
    "Identificador do usuário alvo",
  );

  if (validUserId === validTargetId) {
    throw new SocialValidationError("Você não pode bloquear a si mesmo.");
  }

  await assertAuthenticatedUserMatches(
    validUserId,
    client,
    (message) =>
      new SocialServiceError(message, {
        code: "AUTH_USER_MISMATCH",
        status: 403,
      }),
  );

  const cleanReason = reason?.trim().slice(0, 200) || null;

  const { data, error, status } = await client
    .from("user_blocks")
    .insert({
      blocker_id: validUserId,
      blocked_id: validTargetId,
      reason: cleanReason,
    })
    .select("*")
    .single();

  if (error?.code === "23505") {
    const { data: existing, error: fetchError, status: fetchStatus } =
      await client
        .from("user_blocks")
        .select("*")
        .eq("blocker_id", validUserId)
        .eq("blocked_id", validTargetId)
        .single();

    if (!fetchError && existing) {
      return existing;
    }

    throw toSocialServiceError(
      fetchError ?? new Error("Não foi possível bloquear este usuário."),
      {
        status: fetchStatus,
        table: "user_blocks",
        operation: "blockUser",
      },
    );
  }

  if (error || !data) {
    throw toSocialServiceError(
      error ?? new Error("Não foi possível bloquear este usuário."),
      {
        status,
        table: "user_blocks",
        operation: "blockUser",
      },
    );
  }

  return data;
}

export async function unblockUser(
  userId: string,
  targetUserId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<boolean> {
  const validUserId = assertValidUuid(userId, "Identificador do usuário");
  const validTargetId = assertValidUuid(
    targetUserId,
    "Identificador do usuário alvo",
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

  const { error, status } = await client
    .from("user_blocks")
    .delete()
    .eq("blocker_id", validUserId)
    .eq("blocked_id", validTargetId);

  if (error) {
    throw toSocialServiceError(error, {
      status,
      table: "user_blocks",
      operation: "unblockUser",
    });
  }

  return true;
}

export async function listBlockedUsers(
  userId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<BlockedUserItem[]> {
  const validUserId = assertValidUuid(userId, "Identificador do usuário");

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
    .from("user_blocks")
    .select("*")
    .eq("blocker_id", validUserId)
    .order("created_at", { ascending: false });

  if (error) {
    throw toSocialServiceError(error, {
      status,
      table: "user_blocks",
      operation: "listBlockedUsers",
    });
  }

  const rows = data ?? [];
  if (rows.length === 0) {
    return [];
  }

  const targetIds = rows.map((row) => row.blocked_id);
  const { data: profilesData } = await client
    .from("public_profiles")
    .select("*")
    .in("id", targetIds);

  const profileMap = new Map<string, PublicProfileRow>(
    (profilesData ?? []).map((item) => [
      item.id,
      normalizePublicProfileRow(item as RawPublicProfileDbRow),
    ]),
  );

  return rows.map((block) => ({
    block,
    profile: profileMap.get(block.blocked_id) ?? null,
  }));
}

export async function checkUsersBlocked(
  userId: string,
  otherUserId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<boolean> {
  if (!userId || !otherUserId || userId === otherUserId) {
    return false;
  }

  try {
    const { data, error } = await client.rpc("are_users_blocked", {
      p_user_a: userId,
      p_user_b: otherUserId,
    });
    if (error) {
      return false;
    }
    return Boolean(data);
  } catch {
    return false;
  }
}

export async function submitModerationReport(
  userId: string,
  input: {
    targetType: ModerationTargetType;
    targetId: string;
    reason: ModerationReportReason;
    details?: string;
  },
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<ModerationReportRow> {
  const validUserId = assertValidUuid(userId, "Identificador do usuário");
  const validTargetId = assertValidUuid(
    input.targetId,
    "Identificador do conteúdo denunciado",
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

  const cleanDetails = input.details?.trim().slice(0, 1000) || null;

  const { data, error, status } = await client
    .from("moderation_reports")
    .insert({
      reporter_id: validUserId,
      target_type: input.targetType,
      target_id: validTargetId,
      reason: input.reason,
      details: cleanDetails,
      status: "open",
    })
    .select("*")
    .single();

  if (error || !data) {
    throw toSocialServiceError(
      error ?? new Error("Não foi possível enviar a denúncia."),
      {
        status,
        table: "moderation_reports",
        operation: "submitModerationReport",
      },
    );
  }

  return data;
}
