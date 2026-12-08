import {
  requireSupabaseClient,
  type CoditSupabaseClient,
} from "@/lib/supabase/client";
import type {
  AdminListedUserRow,
  AdminModerationReportRow,
  BadgeRow,
  LessonRow,
  TrackRow,
  ModerationReportStatus,
  SetUserAdminRoleResult,
} from "@/lib/supabase/database.types";
import {
  extractSupabaseErrorMeta,
  mapSupabaseDatabaseError,
} from "@/lib/supabase/errors";
import {
  BADGE_MEDIA_BUCKET,
  badgeFormSchema,
  normalizeDiscordBadges,
  slugifyBadgeName,
  validateBadgeIconFile,
  type BadgeFormInput,
} from "@/modules/admin/admin-schemas";
import type { AdminLessonFormOutput } from "@/modules/admin/admin-lesson-schemas";
import { uuidSchema } from "@/modules/social/social-schemas";

export class AdminServiceError extends Error {
  readonly code?: string;
  readonly status?: number | null;

  constructor(
    message: string,
    details?: { code?: string; status?: number | null },
  ) {
    super(message);
    this.name = "AdminServiceError";
    this.code = details?.code;
    this.status = details?.status ?? null;
  }
}

function toAdminServiceError(
  error: unknown,
  context: { status?: number | null; table: string; operation: string },
): AdminServiceError {
  const meta = extractSupabaseErrorMeta(error, { status: context.status });
  const rawMessage =
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof (error as { message?: unknown }).message === "string"
      ? (error as { message: string }).message.trim()
      : "";

  // Preserve friendly Portuguese domain exceptions raised by SQL triggers/RPCs
  if (meta.code === "42501" || meta.code === "22023" || meta.code === "P0002") {
    if (
      rawMessage &&
      /[áàâãéêíóôõúç]|founder|emblema|administrador|usuário/i.test(rawMessage)
    ) {
      return new AdminServiceError(rawMessage, {
        code: meta.code,
        status: meta.status,
      });
    }
  }

  if (meta.code === "23505") {
    return new AdminServiceError(
      "Já existe um registro com esse identificador ou slug.",
      { code: meta.code, status: meta.status },
    );
  }

  return new AdminServiceError(
    mapSupabaseDatabaseError(error, {
      status: meta.status,
      table: context.table,
      operation: context.operation,
    }),
    { code: meta.code || undefined, status: meta.status },
  );
}

function resolveFileExtension(mimeType: string): string {
  switch (mimeType) {
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    default:
      return "jpg";
  }
}

export async function listBadges(
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<BadgeRow[]> {
  const { data, error, status } = await client
    .from("badges")
    .select("*")
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) {
    throw toAdminServiceError(error, {
      status,
      table: "badges",
      operation: "listBadges",
    });
  }

  return (data ?? []) as BadgeRow[];
}

export async function uploadBadgeIcon(
  file: File,
  rawSlug: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<string> {
  const validationError = validateBadgeIconFile(file);
  if (validationError) {
    throw new AdminServiceError(validationError);
  }

  const safeSlug = slugifyBadgeName(rawSlug) || "badge";
  const ext = resolveFileExtension(file.type);
  const objectPath = `badges/${safeSlug}-${Date.now()}.${ext}`;

  const { error: uploadError } = await client.storage
    .from(BADGE_MEDIA_BUCKET)
    .upload(objectPath, file, {
      cacheControl: "31536000",
      contentType: file.type,
      upsert: false,
    });

  if (uploadError) {
    throw toAdminServiceError(uploadError, {
      table: "storage.objects",
      operation: "uploadBadgeIcon",
    });
  }

  const { data } = client.storage
    .from(BADGE_MEDIA_BUCKET)
    .getPublicUrl(objectPath);

  if (!data?.publicUrl) {
    throw new AdminServiceError(
      "Não foi possível obter a URL pública do ícone.",
    );
  }

  return data.publicUrl;
}

export async function createBadge(
  input: BadgeFormInput,
  createdBy: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<BadgeRow> {
  const parsed = badgeFormSchema.safeParse(input);
  if (!parsed.success) {
    throw new AdminServiceError(
      parsed.error.issues[0]?.message ?? "Dados inválidos para o emblema.",
    );
  }

  if (parsed.data.slug === "founder") {
    throw new AdminServiceError(
      "O slug 'founder' é reservado ao emblema exclusivo do fundador.",
    );
  }

  const { data, error, status } = await client
    .from("badges")
    .insert({
      slug: parsed.data.slug,
      name: parsed.data.name,
      description: parsed.data.description,
      color: parsed.data.color,
      icon_key: parsed.data.iconKey,
      icon_url: parsed.data.iconUrl ?? null,
      sort_order: parsed.data.sortOrder,
      is_system: false,
      is_founder_exclusive: false,
      created_by: createdBy,
    })
    .select("*")
    .single();

  if (error) {
    throw toAdminServiceError(error, {
      status,
      table: "badges",
      operation: "createBadge",
    });
  }

  return data as BadgeRow;
}

export async function updateBadge(
  badgeId: string,
  input: BadgeFormInput,
  options?: { isFounderExclusive?: boolean },
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<BadgeRow> {
  if (!uuidSchema.safeParse(badgeId).success) {
    throw new AdminServiceError("Identificador do emblema inválido.");
  }

  const parsed = badgeFormSchema.safeParse(input);
  if (!parsed.success) {
    throw new AdminServiceError(
      parsed.error.issues[0]?.message ?? "Dados inválidos para o emblema.",
    );
  }

  const payload = options?.isFounderExclusive
    ? {
        name: parsed.data.name,
        description: parsed.data.description,
        color: parsed.data.color,
        icon_key: parsed.data.iconKey,
        icon_url: parsed.data.iconUrl ?? null,
        sort_order: parsed.data.sortOrder,
      }
    : {
        slug: parsed.data.slug,
        name: parsed.data.name,
        description: parsed.data.description,
        color: parsed.data.color,
        icon_key: parsed.data.iconKey,
        icon_url: parsed.data.iconUrl ?? null,
        sort_order: parsed.data.sortOrder,
      };

  const { data, error, status } = await client
    .from("badges")
    .update(payload)
    .eq("id", badgeId)
    .select("*")
    .single();

  if (error) {
    throw toAdminServiceError(error, {
      status,
      table: "badges",
      operation: "updateBadge",
    });
  }

  return data as BadgeRow;
}

export async function deleteBadge(
  badgeId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<void> {
  if (!uuidSchema.safeParse(badgeId).success) {
    throw new AdminServiceError("Identificador do emblema inválido.");
  }

  const { error, status } = await client
    .from("badges")
    .delete()
    .eq("id", badgeId);

  if (error) {
    throw toAdminServiceError(error, {
      status,
      table: "badges",
      operation: "deleteBadge",
    });
  }
}

export async function listAdminUsers(
  query = "",
  limit = 30,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<AdminListedUserRow[]> {
  const safeLimit = Math.min(Math.max(Math.trunc(limit) || 30, 1), 100);
  const { data, error, status } = await client.rpc("admin_list_users", {
    p_query: query.trim(),
    p_limit: safeLimit,
  });

  if (error) {
    throw toAdminServiceError(error, {
      status,
      table: "profiles",
      operation: "admin_list_users",
    });
  }

  return ((data ?? []) as AdminListedUserRow[]).map((row) => ({
    ...row,
    discord_badges: normalizeDiscordBadges(row.discord_badges),
  }));
}

export async function assignBadgeToUser(
  userId: string,
  badgeId: string,
  assignedBy: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<void> {
  if (
    !uuidSchema.safeParse(userId).success ||
    !uuidSchema.safeParse(badgeId).success
  ) {
    throw new AdminServiceError("Usuário ou emblema inválido.");
  }

  const { error, status } = await client.from("user_badges").insert({
    user_id: userId,
    badge_id: badgeId,
    assigned_by: assignedBy,
  });

  if (error) {
    throw toAdminServiceError(error, {
      status,
      table: "user_badges",
      operation: "assignBadgeToUser",
    });
  }
}

export async function removeBadgeFromUser(
  userId: string,
  badgeId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<void> {
  if (
    !uuidSchema.safeParse(userId).success ||
    !uuidSchema.safeParse(badgeId).success
  ) {
    throw new AdminServiceError("Usuário ou emblema inválido.");
  }

  const { error, status } = await client
    .from("user_badges")
    .delete()
    .eq("user_id", userId)
    .eq("badge_id", badgeId);

  if (error) {
    throw toAdminServiceError(error, {
      status,
      table: "user_badges",
      operation: "removeBadgeFromUser",
    });
  }
}

export async function setUserAdminRole(
  targetUserId: string,
  makeAdmin: boolean,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<SetUserAdminRoleResult> {
  if (!uuidSchema.safeParse(targetUserId).success) {
    throw new AdminServiceError("Identificador de usuário inválido.");
  }

  const { data, error, status } = await client.rpc("set_user_admin_role", {
    p_target_user_id: targetUserId,
    p_is_admin: makeAdmin,
  });

  if (error) {
    throw toAdminServiceError(error, {
      status,
      table: "profiles",
      operation: "set_user_admin_role",
    });
  }

  const rows = (data ?? []) as SetUserAdminRoleResult[];
  const updated = rows[0];
  if (!updated) {
    throw new AdminServiceError(
      "Não foi possível confirmar a alteração de papel.",
    );
  }

  return updated;
}

export async function listModerationReports(
  status: ModerationReportStatus | null = null,
  limit = 50,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<AdminModerationReportRow[]> {
  const safeLimit = Math.min(Math.max(Math.trunc(limit) || 50, 1), 100);
  const {
    data,
    error,
    status: httpStatus,
  } = await client.rpc("admin_list_moderation_reports", {
    p_status: status,
    p_limit: safeLimit,
  });

  if (error) {
    throw toAdminServiceError(error, {
      status: httpStatus,
      table: "moderation_reports",
      operation: "admin_list_moderation_reports",
    });
  }

  return (data ?? []) as AdminModerationReportRow[];
}

export async function resolveModerationReport(
  reportId: string,
  decision: Exclude<ModerationReportStatus, "open">,
  note: string | null,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<void> {
  if (!uuidSchema.safeParse(reportId).success) {
    throw new AdminServiceError("Denúncia inválida.");
  }
  const cleanNote = note?.trim() ? note.trim() : null;
  if (cleanNote && cleanNote.length > 500) {
    throw new AdminServiceError("A nota deve ter no máximo 500 caracteres.");
  }

  const { data, error, status } = await client.rpc(
    "admin_resolve_moderation_report",
    { p_report_id: reportId, p_status: decision, p_note: cleanNote },
  );

  if (error) {
    throw toAdminServiceError(error, {
      status,
      table: "moderation_reports",
      operation: "admin_resolve_moderation_report",
    });
  }
  if (!data) {
    throw new AdminServiceError("Denúncia não encontrada.");
  }
}

export async function listAdminTracks(
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<TrackRow[]> {
  const { data, error, status } = await client.rpc("admin_list_tracks");
  if (error) {
    throw toAdminServiceError(error, {
      status,
      table: "tracks",
      operation: "admin_list_tracks",
    });
  }
  return (data ?? []) as TrackRow[];
}

export async function listAdminLessons(
  trackId: string | null = null,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<LessonRow[]> {
  const { data, error, status } = await client.rpc("admin_list_lessons", {
    p_track_id: trackId,
  });
  if (error) {
    throw toAdminServiceError(error, {
      status,
      table: "lessons",
      operation: "admin_list_lessons",
    });
  }
  return (data ?? []) as LessonRow[];
}

export async function upsertAdminLesson(
  input: AdminLessonFormOutput,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<string> {
  const { data, error, status } = await client.rpc("admin_upsert_lesson", {
    p_id: input.id,
    p_track_id: input.trackId,
    p_slug: input.slug,
    p_title: input.title,
    p_summary: input.summary,
    p_content_md: input.contentMd,
    p_starter_code: input.starterCode,
    p_solution_code: input.solutionCode,
    p_language: input.language,
    p_order_index: input.orderIndex,
    p_xp_reward: input.xpReward,
    p_estimated_minutes: input.estimatedMinutes,
    p_hints: input.hints,
    p_test_cases: input.testCases,
    p_assertions: input.assertions,
    p_is_published: input.isPublished,
  });
  if (error) {
    throw toAdminServiceError(error, {
      status,
      table: "lessons",
      operation: "admin_upsert_lesson",
    });
  }
  return data as string;
}
