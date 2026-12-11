"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { OctopyBadge } from "@/components/brand/octopy-badge";
import { UserAvatar } from "@/components/social/user-avatar";
import { emitAppToast } from "@/lib/app-toast";
import type { FriendActivityFeedRow } from "@/lib/supabase/database.types";
import { useI18n } from "@/modules/i18n/i18n-provider";
import {
  describeActivity,
  feedCursor,
  mergeFeedPages,
  toggleApplauseOptimistic,
} from "@/modules/sharing/friend-feed";
import {
  getFriendActivityFeed,
  getMySharingPrefs,
  setActivityApplause,
  setMySharingPrefs,
} from "@/modules/sharing/sharing-service";

const PAGE_SIZE = 20;

export interface FriendActivityFeedProps {
  userId: string;
  onFindPeople: () => void;
}

/** Conquistas dos amigos (opt-in) com aplausos. */
export function FriendActivityFeed({ userId, onFindPeople }: FriendActivityFeedProps) {
  const { t, formatDate } = useI18n();
  const [items, setItems] = useState<FriendActivityFeedRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState(false);
  const [feedEnabled, setFeedEnabled] = useState<boolean | null>(null);
  const [enabling, setEnabling] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getFriendActivityFeed(null, PAGE_SIZE)
      .then((rows) => {
        if (cancelled) return;
        setItems(rows);
        setHasMore(rows.length === PAGE_SIZE);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    getMySharingPrefs(userId)
      .then((prefs) => {
        if (!cancelled) setFeedEnabled(prefs.friend_feed_enabled);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const loadMore = useCallback(async () => {
    const cursor = feedCursor(items);
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const rows = await getFriendActivityFeed(cursor, PAGE_SIZE);
      setItems((current) => mergeFeedPages(current, rows));
      setHasMore(rows.length === PAGE_SIZE);
    } catch {
      emitAppToast({ tone: "error", title: t("friendFeed.error"), detail: "" });
    } finally {
      setLoadingMore(false);
    }
  }, [items, loadingMore, t]);

  async function handleApplaud(item: FriendActivityFeedRow) {
    const next = toggleApplauseOptimistic(item);
    const replace = (row: FriendActivityFeedRow) =>
      setItems((current) => current.map((entry) => (entry.event_id === row.event_id ? row : entry)));
    replace(next);
    try {
      const result = await setActivityApplause(item.event_id, next.applauded_by_me);
      replace({ ...next, applauded_by_me: result.applauded, applause_count: result.applause_count });
    } catch {
      replace(item);
      emitAppToast({ tone: "error", title: t("friendFeed.applauseError"), detail: "" });
    }
  }

  async function handleEnable() {
    setEnabling(true);
    try {
      const prefs = await setMySharingPrefs(userId, { friendFeedEnabled: true });
      setFeedEnabled(prefs.friend_feed_enabled);
    } catch {
      emitAppToast({ tone: "error", title: t("friendFeed.privacy.error"), detail: "" });
    } finally {
      setEnabling(false);
    }
  }

  if (loading) {
    return (
      <p role="status" className="py-8 text-center text-sm text-[var(--text-secondary)]">
        {t("friendFeed.loading")}
      </p>
    );
  }

  if (error) {
    return (
      <p role="alert" className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-sm text-[var(--text-secondary)]">
        {t("friendFeed.error")}
      </p>
    );
  }

  return (
    <section aria-label={t("friendFeed.label")} className="space-y-3">
      {feedEnabled === false ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <p className="min-w-0 flex-1 text-sm text-[var(--text-secondary)]">{t("friendFeed.optIn.body")}</p>
          <button
            type="button"
            onClick={() => void handleEnable()}
            disabled={enabling}
            className="inline-flex min-h-11 items-center justify-center rounded-md border border-[var(--border-strong)] px-4 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] disabled:opacity-60 sm:min-h-9"
          >
            {t("friendFeed.optIn.cta")}
          </button>
        </div>
      ) : null}

      {items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-[var(--border-subtle)] px-4 py-10 text-center">
          <OctopyBadge size={56} variant="happy" />
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">{t("friendFeed.empty.title")}</h2>
            <p className="mx-auto max-w-[44ch] text-sm text-[var(--text-secondary)]">{t("friendFeed.empty.body")}</p>
          </div>
          <button
            type="button"
            onClick={onFindPeople}
            className="inline-flex min-h-11 items-center justify-center rounded-md bg-[var(--accent-primary)] px-4 text-sm font-semibold text-[var(--accent-primary-fg)] transition-colors hover:bg-[var(--accent-primary-hover)] sm:min-h-9"
          >
            {t("friendFeed.empty.cta")}
          </button>
        </div>
      ) : (
        <ul className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          {items.map((item) => {
            const description = describeActivity(item.kind, item.payload);
            const name = item.full_name?.trim() || (item.username ? `@${item.username}` : t("friendFeed.someone"));
            return (
              <li key={item.event_id} className="flex items-center gap-3 px-4 py-3">
                <UserAvatar
                  name={name}
                  username={item.username ?? undefined}
                  avatarUrl={item.avatar_url}
                  avatarPath={item.avatar_path}
                  size="sm"
                  userId={item.user_id}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-[var(--text-primary)]">
                    {item.username ? (
                      <Link
                        href={`/comunidade/perfil?u=${encodeURIComponent(item.username)}`}
                        className="font-semibold hover:underline"
                      >
                        {name}
                      </Link>
                    ) : (
                      <span className="font-semibold">{name}</span>
                    )}{" "}
                    <span className="text-[var(--text-secondary)]">{t(description.key, description.params)}</span>
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">
                    {formatDate(item.created_at, { day: "numeric", month: "short" })}
                  </p>
                </div>
                <button
                  type="button"
                  aria-pressed={item.applauded_by_me}
                  aria-label={t(item.applauded_by_me ? "friendFeed.applause.remove" : "friendFeed.applause.add", {
                    name,
                  })}
                  onClick={() => void handleApplaud(item)}
                  className={`inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-md border px-3 font-mono text-xs transition-colors sm:min-h-9 ${
                    item.applauded_by_me
                      ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/10 text-[var(--text-primary)]"
                      : "border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
                  }`}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill={item.applauded_by_me ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M7 11v9H4v-9h3Zm0 0 4-8a2 2 0 0 1 2 2v4h5a2 2 0 0 1 2 2.3l-1 6A2 2 0 0 1 17 19H7" />
                  </svg>
                  {item.applause_count}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {hasMore ? (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => void loadMore()}
            disabled={loadingMore}
            className="inline-flex min-h-11 items-center justify-center rounded-md border border-[var(--border-subtle)] px-4 text-sm font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] disabled:opacity-60 sm:min-h-9"
          >
            {loadingMore ? t("community.loadingMore") : t("community.loadMore")}
          </button>
        </div>
      ) : null}
    </section>
  );
}
