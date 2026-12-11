import type { ActivityEventKind, FriendActivityFeedRow } from "@/lib/supabase/database.types";
import type { TranslationKey } from "@/modules/i18n/dictionaries/pt-br";

export interface FeedDescription {
  key: TranslationKey;
  params: Record<string, string | number>;
}

const FALLBACK: FeedDescription = { key: "friendFeed.event.generic", params: {} };

function str(value: unknown, max = 120): string {
  return typeof value === "string" ? value.slice(0, max) : "";
}

export function describeActivity(kind: ActivityEventKind | string, payload: Record<string, unknown>): FeedDescription {
  const track = str(payload.track_title) || "uma trilha";
  switch (kind) {
    case "certificate":
      return { key: "friendFeed.event.certificate", params: { track } };
    case "track_completed":
      return { key: "friendFeed.event.trackCompleted", params: { track } };
    case "exam_passed":
      return { key: "friendFeed.event.examPassed", params: { track } };
    case "streak_milestone": {
      const days = Number(payload.days);
      return Number.isFinite(days) && days > 0
        ? { key: "friendFeed.event.streak", params: { days } }
        : FALLBACK;
    }
    case "badge":
      return { key: "friendFeed.event.badge", params: { badge: str(payload.badge_name) || "novo" } };
    default:
      return FALLBACK;
  }
}

/** Alterna o aplauso na hora; o servidor confirma a contagem depois. */
export function toggleApplauseOptimistic(item: FriendActivityFeedRow): FriendActivityFeedRow {
  const applauded = !item.applauded_by_me;
  return {
    ...item,
    applauded_by_me: applauded,
    applause_count: Math.max(0, item.applause_count + (applauded ? 1 : -1)),
  };
}

export function feedCursor(items: ReadonlyArray<FriendActivityFeedRow>): { before: string; beforeId: string } | null {
  const last = items[items.length - 1];
  return last ? { before: last.created_at, beforeId: last.event_id } : null;
}

export function mergeFeedPages(
  current: ReadonlyArray<FriendActivityFeedRow>,
  next: ReadonlyArray<FriendActivityFeedRow>,
): FriendActivityFeedRow[] {
  const seen = new Set(current.map((item) => item.event_id));
  return [...current, ...next.filter((item) => !seen.has(item.event_id))];
}
