/**
 * Quem abre o app pelo aviso de chamada perdeu o evento em tempo real.
 * A sessão ainda tocando é lida do banco para mostrar "Atender".
 */
import { resolveAvatarSrc } from "@/modules/profiles/profile-media-service";
import type { CoditSupabaseClient } from "@/lib/supabase/client";
import {
  incomingCallNoticeSchema,
  type IncomingCallNotice,
} from "@/modules/messaging/messaging-schemas";

const MIN_SECONDS_LEFT = 10;

export interface RingingSession {
  id: string;
  conversation_id: string;
  caller_id: string;
  has_video: boolean;
  started_at: string;
  expires_at: string;
}

interface Conversation {
  kind: string;
  title: string | null;
}

interface Caller {
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
  avatar_path?: string | null;
}

export function buildRingingNotice(
  session: RingingSession,
  conversation: Conversation | null,
  caller: Caller | null,
  nowMs: number,
): IncomingCallNotice | null {
  const left = Math.floor((Date.parse(session.expires_at) - nowMs) / 1000);
  if (!(left >= MIN_SECONDS_LEFT)) return null;
  const callerName =
    caller?.full_name?.trim() || caller?.username || "Amigo do Codit";
  const isGroup = conversation?.kind === "group";
  const parsed = incomingCallNoticeSchema.safeParse({
    callId: session.id,
    conversationId: session.conversation_id,
    conversationTitle: (isGroup && conversation?.title?.trim()) || callerName,
    isGroup,
    callerId: session.caller_id,
    callerName,
    callerUsername: caller?.username || "usuario",
    callerAvatarUrl: resolveAvatarSrc(caller),
    hasVideo: session.has_video,
    timeoutSeconds: Math.min(120, left),
    sentAt: new Date(nowMs).toISOString(),
  });
  return parsed.success ? parsed.data : null;
}

export async function fetchRingingCall(
  userId: string,
  client: CoditSupabaseClient,
): Promise<IncomingCallNotice | null> {
  const { data } = await client
    .from("call_sessions")
    .select("id, conversation_id, caller_id, has_video, started_at, expires_at")
    .eq("status", "ringing")
    .neq("caller_id", userId)
    .gt("expires_at", new Date().toISOString())
    .order("started_at", { ascending: false })
    .limit(1);
  const session = data?.[0];
  if (!session) return null;
  const [conversation, caller] = await Promise.all([
    client
      .from("chat_conversations")
      .select("kind, title")
      .eq("id", session.conversation_id)
      .maybeSingle(),
    client
      .from("public_profiles")
      .select("full_name, username, avatar_url, avatar_path")
      .eq("id", session.caller_id)
      .maybeSingle(),
  ]);
  return buildRingingNotice(
    session,
    conversation.data,
    caller.data,
    Date.now(),
  );
}
