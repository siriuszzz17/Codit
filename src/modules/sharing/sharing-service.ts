import { requireSupabaseClient } from "@/lib/supabase/client";
import type {
  FriendActivityFeedRow,
  HeatmapVisibility,
  ProfileSharingPrefsRow,
  StudyHeatmapRow,
  YearInReviewRpcResult,
} from "@/lib/supabase/database.types";
import { assertAuthenticatedUserMatches } from "@/lib/supabase/session-guard";
import { HEATMAP_DEFAULT_WEEKS, localDayKey, tzOffsetMinutes } from "@/modules/sharing/heatmap-grid";

export type SharingPrefs = Pick<ProfileSharingPrefsRow, "friend_feed_enabled" | "heatmap_visibility" | "league_enabled">;

export const DEFAULT_SHARING_PREFS: SharingPrefs = {
  friend_feed_enabled: false,
  heatmap_visibility: "private",
  league_enabled: true,
};

export async function getMySharingPrefs(userId: string): Promise<SharingPrefs> {
  const supabase = requireSupabaseClient();
  await assertAuthenticatedUserMatches(userId, supabase, (message) => new Error(message));
  const { data, error } = await supabase
    .from("profile_sharing_prefs")
    .select("friend_feed_enabled, heatmap_visibility, league_enabled")
    .eq("user_id", userId)
    .maybeSingle();
  if (error || !data) return DEFAULT_SHARING_PREFS;
  return data;
}

export async function setMySharingPrefs(
  userId: string,
  patch: { friendFeedEnabled?: boolean; heatmapVisibility?: HeatmapVisibility; leagueEnabled?: boolean },
): Promise<SharingPrefs> {
  const supabase = requireSupabaseClient();
  await assertAuthenticatedUserMatches(userId, supabase, (message) => new Error(message));
  const { data, error } = await supabase.rpc("set_profile_sharing_prefs", {
    p_friend_feed_enabled: patch.friendFeedEnabled ?? null,
    p_heatmap_visibility: patch.heatmapVisibility ?? null,
    p_league_enabled: patch.leagueEnabled ?? null,
  });
  if (error || !data) throw new Error("Não foi possível salvar a preferência agora.");
  return data;
}

/** Retorna [] quando a visibilidade ou um bloqueio impedem a leitura. */
export async function getStudyHeatmap(
  targetUserId: string,
  weeks = HEATMAP_DEFAULT_WEEKS,
): Promise<StudyHeatmapRow[]> {
  const supabase = requireSupabaseClient();
  const now = new Date();
  const { data, error } = await supabase.rpc("get_study_heatmap", {
    p_user_id: targetUserId,
    p_days: weeks * 7,
    p_tz_offset_minutes: tzOffsetMinutes(now),
  });
  if (error || !Array.isArray(data)) return [];
  return data;
}

export async function getFriendActivityFeed(
  cursor: { before: string; beforeId: string } | null,
  limit = 20,
): Promise<FriendActivityFeedRow[]> {
  const supabase = requireSupabaseClient();
  const { data, error } = await supabase.rpc("get_friend_activity_feed", {
    p_limit: limit,
    p_before: cursor?.before ?? null,
    p_before_id: cursor?.beforeId ?? null,
  });
  if (error || !Array.isArray(data)) throw new Error("Não foi possível carregar a atividade dos amigos.");
  return data;
}

export async function setActivityApplause(
  eventId: string,
  applaud: boolean,
): Promise<{ applauded: boolean; applause_count: number }> {
  const supabase = requireSupabaseClient();
  const { data, error } = await supabase.rpc("set_activity_applause", {
    p_event_id: eventId,
    p_applaud: applaud,
  });
  if (error || !data) throw new Error("Não foi possível aplaudir agora.");
  return data;
}

export async function getMyYearInReview(year: number): Promise<YearInReviewRpcResult> {
  const supabase = requireSupabaseClient();
  const { data, error } = await supabase.rpc("get_my_year_in_review", {
    p_year: year,
    p_tz_offset_minutes: tzOffsetMinutes(new Date()),
  });
  if (error || !data) throw new Error("Não foi possível montar sua retrospectiva agora.");
  return data;
}

export { localDayKey };
