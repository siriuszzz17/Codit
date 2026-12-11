// Presença de estudo (opt-in, desligada por padrão): com a opção ligada, a lição
// aberta aparece para os amigos como "Estudando <linguagem> · <título>".
// Usa o mesmo RPC da atividade de jogo (`set_profile_activity`) com
// `p_kind = 'study'`; independe da flag `gamePresence`. Vence em 5 min sem
// reenvio (mesma janela da presença) e desligar apaga na hora.

import { getSupabaseClient, type CoditSupabaseClient } from "@/lib/supabase/client";
import { assertAuthenticatedUserMatches } from "@/lib/supabase/session-guard";
import { ACTIVITY_NAME_MAX, normalizeActivityName } from "@/modules/profiles/activity";
import { resolvePresence, type PresenceRecord } from "@/modules/profiles/presence";
import { refreshPresence } from "@/modules/profiles/presence-store";
import { createDevicePrefsStore } from "@/modules/settings/device-prefs-store";

export const STUDY_PRESENCE_STORAGE_KEY = "codit:study-presence:v1";
export const STUDYING_FRIENDS_LIMIT = 3;
const SEPARATOR = " · ";
const ELLIPSIS = "…";

export interface StudyPresencePrefs {
  /** Escolha por conta neste aparelho; ausente = desligado. */
  byUser: Record<string, boolean>;
}

export function normalizeStudyPresencePrefs(raw: unknown): StudyPresencePrefs {
  const source =
    raw && typeof raw === "object" ? (raw as { byUser?: unknown }).byUser : undefined;
  const byUser: Record<string, boolean> = {};
  if (source && typeof source === "object") {
    for (const [userId, value] of Object.entries(source)) {
      if (typeof value === "boolean" && userId.length > 0 && userId.length <= 64) {
        byUser[userId] = value;
      }
    }
  }
  return { byUser };
}

export const studyPresencePrefsStore = createDevicePrefsStore<StudyPresencePrefs>({
  key: STUDY_PRESENCE_STORAGE_KEY,
  defaults: { byUser: {} },
  normalize: normalizeStudyPresencePrefs,
});

export function useStudyPresenceEnabled(userId: string | null | undefined): boolean {
  const prefs = studyPresencePrefsStore.useValue();
  return userId ? prefs.byUser[userId] === true : false;
}

/** "<Linguagem> · <título>", cortado no título para caber em ACTIVITY_NAME_MAX. */
export function buildStudyActivityName(languageLabel: string, title: string): string {
  const language = normalizeActivityName(languageLabel);
  const cleanTitle = normalizeActivityName(
    typeof title === "string" ? title.replace(/\p{Cc}/gu, " ") : "",
  );
  if (!language) {
    return cleanTitle;
  }
  if (!cleanTitle) {
    return language;
  }
  const full = `${language}${SEPARATOR}${cleanTitle}`;
  if (full.length <= ACTIVITY_NAME_MAX) {
    return full;
  }
  const room = ACTIVITY_NAME_MAX - language.length - SEPARATOR.length - ELLIPSIS.length;
  if (room <= 0) {
    return language.slice(0, ACTIVITY_NAME_MAX);
  }
  return `${language}${SEPARATOR}${cleanTitle.slice(0, room).trimEnd()}${ELLIPSIS}`;
}

// ---------------------------------------------------------------------------
// Publicação (serializada: apagar a lição anterior nunca chega depois da nova)

let publishQueue: Promise<unknown> = Promise.resolve();

export function publishStudyActivity(
  userId: string,
  name: string | null,
  client: CoditSupabaseClient | null = getSupabaseClient(),
): Promise<boolean> {
  const run = async (): Promise<boolean> => {
    if (!client || typeof client.rpc !== "function") {
      return false;
    }
    await assertAuthenticatedUserMatches(userId, client, (message) => new Error(message));
    const { error } = await client.rpc("set_profile_activity", {
      p_name: name ? normalizeActivityName(name) || null : null,
      p_kind: "study",
    });
    if (error) {
      return false;
    }
    refreshPresence(userId);
    return true;
  };
  const next = publishQueue.then(run, run).catch(() => false);
  publishQueue = next;
  return next;
}

export function setStudyPresenceEnabled(userId: string, enabled: boolean): void {
  const current = studyPresencePrefsStore.read();
  studyPresencePrefsStore.write({ byUser: { ...current.byUser, [userId]: enabled } });
  if (!enabled) {
    // Desligar apaga na hora, mesmo fora de uma lição.
    void publishStudyActivity(userId, null);
  }
}

// ---------------------------------------------------------------------------
// Amigos estudando agora

export interface StudyingFriend<F extends { id: string }> {
  friend: F;
  activity: string;
  seenAt: number;
}

/**
 * Amigos aceitos com estudo não vencido, sem bloqueados, mais recentes primeiro.
 * Registros de quem não está em `friends` são ignorados.
 */
export function selectStudyingFriends<F extends { id: string }>(input: {
  friends: ReadonlyArray<F>;
  records: ReadonlyArray<PresenceRecord & { user_id: string }>;
  blockedIds?: Iterable<string>;
  now?: number;
  limit?: number;
}): StudyingFriend<F>[] {
  const now = input.now ?? Date.now();
  const blocked = new Set(input.blockedIds ?? []);
  const friendsById = new Map(input.friends.map((friend) => [friend.id, friend]));
  const selected: StudyingFriend<F>[] = [];
  for (const record of input.records) {
    const friend = friendsById.get(record.user_id);
    if (!friend || blocked.has(record.user_id)) {
      continue;
    }
    const resolved = resolvePresence(record, now);
    if (resolved.activityKind !== "study" || !resolved.activity) {
      continue;
    }
    selected.push({
      friend,
      activity: resolved.activity,
      seenAt: Date.parse(record.activity_seen_at ?? "") || 0,
    });
  }
  return selected
    .sort((a, b) => b.seenAt - a.seenAt)
    .slice(0, input.limit ?? STUDYING_FRIENDS_LIMIT);
}

export interface StudyingFriendProfile {
  id: string;
  username: string | null;
  full_name: string | null;
  avatar_url: string | null;
  avatar_path: string | null;
}

/** Busca amizades aceitas, bloqueios e presença; devolve até 3 amigos estudando. */
export async function loadStudyingFriends(
  userId: string,
  client: CoditSupabaseClient,
): Promise<StudyingFriend<StudyingFriendProfile>[]> {
  await assertAuthenticatedUserMatches(userId, client, (message) => new Error(message));
  const { listUserFriendships } = await import("@/modules/social/social-friendships-service");
  const bundle = await listUserFriendships(userId, client);
  const friends: StudyingFriendProfile[] = bundle.friends.slice(0, 200).map(({ profile }) => ({
    id: profile.id,
    username: profile.username ?? null,
    full_name: profile.full_name ?? null,
    avatar_url: profile.avatar_url ?? null,
    avatar_path: profile.avatar_path ?? null,
  }));
  if (friends.length === 0) {
    return [];
  }

  const [{ data: presenceRows, error }, { data: blockRows }] = await Promise.all([
    client
      .from("profile_presence")
      .select("*")
      .in(
        "user_id",
        friends.map((friend) => friend.id),
      )
      .not("activity_name", "is", null),
    client.from("user_blocks").select("blocked_id").eq("blocker_id", userId),
  ]);
  if (error || !presenceRows) {
    return [];
  }
  return selectStudyingFriends({
    friends,
    records: presenceRows,
    blockedIds: (blockRows ?? []).map((row) => row.blocked_id),
  });
}
