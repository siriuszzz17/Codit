// Serviços dos recursos da migração 20261211000002 (mensagens salvas, avisos,
// auditoria, silenciar temporário, congelamento de sequência e discussão por lição).
// Toda escrita passa por RLS; as funções que agem em nome do usuário conferem a sessão.

import type { CoditSupabaseClient } from "@/lib/supabase/client";
import type {
  AppAnnouncementInsert,
  AppAnnouncementPlatform,
  AppAnnouncementRow,
  LessonDiscussionRow,
  ModerationTimeoutRow,
  SavedMessageRow,
  StaffAuditLogRow,
} from "@/lib/supabase/database.types";
import { extractSupabaseErrorMeta, mapSupabaseDatabaseError } from "@/lib/supabase/errors";
import { assertAuthenticatedUserMatches } from "@/lib/supabase/session-guard";

export class RoadmapServiceError extends Error {
  readonly code?: string;

  constructor(message: string, code?: string) {
    super(message);
    this.name = "RoadmapServiceError";
    this.code = code;
  }
}

/** Mensagens em português levantadas pelo banco passam direto para a pessoa. */
function toServiceError(
  error: unknown,
  table: string,
  operation: string,
  silent = false,
): RoadmapServiceError {
  const meta = extractSupabaseErrorMeta(error, {});
  const raw =
    typeof error === "object" && error !== null && "message" in error
      ? String((error as { message: unknown }).message ?? "").trim()
      : "";
  if (raw && /[áàâãéêíóôõúç]|silenciad|conta|motivo|equipe/i.test(raw) && meta.code !== "PGRST205") {
    return new RoadmapServiceError(raw, meta.code || undefined);
  }
  if (meta.code === "PGRST205" || meta.code === "42P01") {
    return new RoadmapServiceError(
      "Este recurso ainda não foi ativado no servidor.",
      meta.code,
    );
  }
  return new RoadmapServiceError(
    mapSupabaseDatabaseError(error, { status: meta.status, table, operation, silent }),
    meta.code || undefined,
  );
}

const unauthorized = (message: string) => new RoadmapServiceError(message, "401");

// ---------------------------------------------------------------------------
// Mensagens salvas
// ---------------------------------------------------------------------------

export async function listSavedMessageIds(
  userId: string,
  client: CoditSupabaseClient,
): Promise<Set<string>> {
  const { data, error } = await client
    .from("saved_messages")
    .select("message_id")
    .eq("user_id", userId)
    .limit(500);
  if (error) throw toServiceError(error, "saved_messages", "select", true);
  return new Set((data ?? []).map((row) => row.message_id));
}

export interface SavedMessageEntry extends SavedMessageRow {
  message: {
    id: string;
    content: string;
    message_type: string;
    created_at: string;
    sender_id: string;
  } | null;
}

export async function listSavedMessages(
  userId: string,
  client: CoditSupabaseClient,
): Promise<SavedMessageEntry[]> {
  const { data, error } = await client
    .from("saved_messages")
    .select("user_id, message_id, conversation_id, note, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw toServiceError(error, "saved_messages", "select");
  const rows = (data ?? []) as SavedMessageRow[];
  if (rows.length === 0) return [];

  const { data: messages, error: messagesError } = await client
    .from("chat_messages")
    .select("id, content, message_type, created_at, sender_id")
    .in(
      "id",
      rows.map((row) => row.message_id),
    );
  if (messagesError) throw toServiceError(messagesError, "chat_messages", "select");
  const byId = new Map((messages ?? []).map((message) => [message.id, message]));
  return rows.map((row) => ({ ...row, message: byId.get(row.message_id) ?? null }));
}

export async function setMessageSaved(
  params: { userId: string; messageId: string; conversationId: string; saved: boolean },
  client: CoditSupabaseClient,
): Promise<void> {
  await assertAuthenticatedUserMatches(params.userId, client, unauthorized);
  if (params.saved) {
    const { error } = await client.from("saved_messages").upsert(
      {
        user_id: params.userId,
        message_id: params.messageId,
        conversation_id: params.conversationId,
      },
      { onConflict: "user_id,message_id", ignoreDuplicates: true },
    );
    if (error) throw toServiceError(error, "saved_messages", "insert");
    return;
  }
  const { error } = await client
    .from("saved_messages")
    .delete()
    .eq("user_id", params.userId)
    .eq("message_id", params.messageId);
  if (error) throw toServiceError(error, "saved_messages", "delete");
}

// ---------------------------------------------------------------------------
// Avisos globais
// ---------------------------------------------------------------------------

export async function listLiveAnnouncements(
  client: CoditSupabaseClient,
): Promise<AppAnnouncementRow[]> {
  const now = new Date().toISOString();
  const { data, error } = await client
    .from("app_announcements")
    .select("*")
    .eq("is_active", true)
    .lte("starts_at", now)
    .or(`ends_at.is.null,ends_at.gt.${now}`)
    .order("starts_at", { ascending: false })
    .limit(5);
  // Busca em segundo plano (faixa global): erro nunca vira toast.
  if (error) throw toServiceError(error, "app_announcements", "select", true);
  return (data ?? []) as AppAnnouncementRow[];
}

export async function listAllAnnouncements(
  client: CoditSupabaseClient,
): Promise<AppAnnouncementRow[]> {
  const { data, error } = await client
    .from("app_announcements")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw toServiceError(error, "app_announcements", "select");
  return (data ?? []) as AppAnnouncementRow[];
}

export async function createAnnouncement(
  input: AppAnnouncementInsert,
  client: CoditSupabaseClient,
): Promise<void> {
  const title = input.title.trim();
  if (title.length < 3) {
    throw new RoadmapServiceError("O título precisa de pelo menos 3 caracteres.");
  }
  const { error } = await client.from("app_announcements").insert({ ...input, title });
  if (error) throw toServiceError(error, "app_announcements", "insert");
}

export async function setAnnouncementActive(
  id: string,
  isActive: boolean,
  client: CoditSupabaseClient,
): Promise<void> {
  const { error } = await client
    .from("app_announcements")
    .update({ is_active: isActive })
    .eq("id", id);
  if (error) throw toServiceError(error, "app_announcements", "update");
}

export function filterAnnouncementsForPlatform(
  rows: readonly AppAnnouncementRow[],
  platform: AppAnnouncementPlatform,
  dismissedIds: ReadonlySet<string>,
): AppAnnouncementRow[] {
  return rows.filter(
    (row) => row.platforms.includes(platform) && !dismissedIds.has(row.id),
  );
}

// ---------------------------------------------------------------------------
// Auditoria e silenciar temporário (staff)
// ---------------------------------------------------------------------------

export async function listStaffAuditLog(
  client: CoditSupabaseClient,
  options: { limit?: number } = {},
): Promise<StaffAuditLogRow[]> {
  const { data, error } = await client
    .from("staff_audit_log")
    .select("*")
    .order("id", { ascending: false })
    .limit(Math.min(options.limit ?? 100, 200));
  if (error) throw toServiceError(error, "staff_audit_log", "select");
  return (data ?? []) as StaffAuditLogRow[];
}

export async function listActiveTimeouts(
  client: CoditSupabaseClient,
): Promise<ModerationTimeoutRow[]> {
  const { data, error } = await client
    .from("moderation_timeouts")
    .select("*")
    .gt("until", new Date().toISOString())
    .order("until", { ascending: true })
    .limit(100);
  if (error) throw toServiceError(error, "moderation_timeouts", "select");
  return (data ?? []) as ModerationTimeoutRow[];
}

export async function getMyActiveTimeout(
  userId: string,
  client: CoditSupabaseClient,
): Promise<ModerationTimeoutRow | null> {
  const { data, error } = await client
    .from("moderation_timeouts")
    .select("*")
    .eq("user_id", userId)
    .gt("until", new Date().toISOString())
    .maybeSingle();
  if (error) return null;
  return (data as ModerationTimeoutRow | null) ?? null;
}

export const TIMEOUT_PRESETS = [
  { minutes: 60, label: "1 hora" },
  { minutes: 60 * 24, label: "24 horas" },
  { minutes: 60 * 24 * 7, label: "7 dias" },
] as const;

export async function setUserTimeout(
  params: { userId: string; minutes: number; reason: string },
  client: CoditSupabaseClient,
): Promise<string | null> {
  const { data, error } = await client.rpc("staff_set_user_timeout", {
    p_user_id: params.userId,
    p_minutes: params.minutes,
    p_reason: params.reason,
  });
  if (error) throw toServiceError(error, "moderation_timeouts", "rpc");
  return (data as string | null) ?? null;
}

// ---------------------------------------------------------------------------
// Congelamento de sequência
// ---------------------------------------------------------------------------

/** Sem linha no banco = ainda não usou: começa com 1 congelamento. Erro = recurso indisponível. */
export async function getMyStreakFreezes(
  userId: string,
  client: CoditSupabaseClient,
): Promise<{ available: number; lastUsedOn: string | null }> {
  const { data, error } = await client
    .from("streak_freezes")
    .select("available, last_used_on")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw toServiceError(error, "streak_freezes", "select", true);
  if (!data) {
    return { available: 1, lastUsedOn: null };
  }
  return { available: data.available, lastUsedOn: data.last_used_on };
}

// ---------------------------------------------------------------------------
// Discussão por lição
// ---------------------------------------------------------------------------

export interface LessonDiscussionItem extends LessonDiscussionRow {
  author: { username: string; full_name: string | null; avatar_url: string | null } | null;
  votes: number;
  votedByMe: boolean;
}

export async function listLessonDiscussion(
  lessonId: string,
  viewerId: string,
  client: CoditSupabaseClient,
): Promise<LessonDiscussionItem[]> {
  const { data, error } = await client
    .from("lesson_discussions")
    .select(
      "id, lesson_id, user_id, content, is_spoiler, created_at, author:profiles!lesson_discussions_user_id_fkey(username, full_name, avatar_url), lesson_discussion_votes(user_id)",
    )
    .eq("lesson_id", lessonId)
    .order("created_at", { ascending: true })
    .limit(200);
  if (error) throw toServiceError(error, "lesson_discussions", "select");

  type RawRow = LessonDiscussionRow & {
    author: LessonDiscussionItem["author"] | LessonDiscussionItem["author"][];
    lesson_discussion_votes: { user_id: string }[] | null;
  };
  const items = ((data ?? []) as unknown as RawRow[]).map((row) => {
    const votes = row.lesson_discussion_votes ?? [];
    const author = Array.isArray(row.author) ? (row.author[0] ?? null) : row.author;
    return {
      id: row.id,
      lesson_id: row.lesson_id,
      user_id: row.user_id,
      content: row.content,
      is_spoiler: row.is_spoiler,
      created_at: row.created_at,
      author,
      votes: votes.length,
      votedByMe: votes.some((vote) => vote.user_id === viewerId),
    };
  });
  return sortDiscussion(items);
}

/** Mais votadas primeiro; empate pela mais antiga (quem respondeu antes). */
export function sortDiscussion<T extends { votes: number; created_at: string }>(
  items: readonly T[],
): T[] {
  return [...items].sort(
    (a, b) => b.votes - a.votes || a.created_at.localeCompare(b.created_at),
  );
}

export async function postLessonDiscussion(
  params: { userId: string; lessonId: string; content: string; isSpoiler: boolean },
  client: CoditSupabaseClient,
): Promise<void> {
  await assertAuthenticatedUserMatches(params.userId, client, unauthorized);
  const content = params.content.trim();
  if (content.length < 2) {
    throw new RoadmapServiceError("Escreva pelo menos 2 caracteres.");
  }
  if (content.length > 2000) {
    throw new RoadmapServiceError("O limite é de 2000 caracteres.");
  }
  const { error } = await client.from("lesson_discussions").insert({
    lesson_id: params.lessonId,
    user_id: params.userId,
    content,
    is_spoiler: params.isSpoiler,
  });
  if (error) throw toServiceError(error, "lesson_discussions", "insert");
}

export async function deleteLessonDiscussion(
  id: string,
  client: CoditSupabaseClient,
): Promise<void> {
  const { error } = await client.from("lesson_discussions").delete().eq("id", id);
  if (error) throw toServiceError(error, "lesson_discussions", "delete");
}

export async function setDiscussionVote(
  params: { userId: string; discussionId: string; voted: boolean },
  client: CoditSupabaseClient,
): Promise<void> {
  await assertAuthenticatedUserMatches(params.userId, client, unauthorized);
  if (params.voted) {
    const { error } = await client
      .from("lesson_discussion_votes")
      .upsert(
        { discussion_id: params.discussionId, user_id: params.userId },
        { onConflict: "discussion_id,user_id", ignoreDuplicates: true },
      );
    if (error) throw toServiceError(error, "lesson_discussion_votes", "insert");
    return;
  }
  const { error } = await client
    .from("lesson_discussion_votes")
    .delete()
    .eq("discussion_id", params.discussionId)
    .eq("user_id", params.userId);
  if (error) throw toServiceError(error, "lesson_discussion_votes", "delete");
}

// ---------------------------------------------------------------------------
// Rótulos legíveis para IDs (fila de denúncias, silenciados)
// ---------------------------------------------------------------------------

/** @usuário por ID. IDs que a RLS esconde simplesmente ficam de fora do mapa. */
export async function getProfileLabels(
  ids: readonly string[],
  client: CoditSupabaseClient,
): Promise<Map<string, string>> {
  const unique = [...new Set(ids)].filter(Boolean);
  if (unique.length === 0) return new Map();
  const { data } = await client
    .from("public_profiles")
    .select("id, username")
    .in("id", unique.slice(0, 200));
  return new Map((data ?? []).map((row) => [row.id, `@${row.username}`]));
}

/** Título por ID de projeto (só os que a pessoa logada pode ler). */
export async function getProjectLabels(
  ids: readonly string[],
  client: CoditSupabaseClient,
): Promise<Map<string, string>> {
  const unique = [...new Set(ids)].filter(Boolean);
  if (unique.length === 0) return new Map();
  const { data } = await client
    .from("sandbox_projects")
    .select("id, title")
    .in("id", unique.slice(0, 200));
  return new Map((data ?? []).map((row) => [row.id, row.title]));
}
