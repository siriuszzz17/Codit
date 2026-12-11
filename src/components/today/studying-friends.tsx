"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { UserAvatar } from "@/components/social/user-avatar";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useI18n } from "@/modules/i18n/i18n-provider";
import {
  loadStudyingFriends,
  useStudyPresenceEnabled,
  type StudyingFriend,
  type StudyingFriendProfile,
} from "@/modules/profiles/study-presence";

const REFRESH_MS = 60_000;

/** Até 3 amigos aceitos com presença de estudo ligada e lição aberta agora. */
export function StudyingFriends({ userId }: { userId: string }) {
  const { t } = useI18n();
  const headingId = useId();
  const sharing = useStudyPresenceEnabled(userId);
  const [items, setItems] = useState<StudyingFriend<StudyingFriendProfile>[] | null>(null);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) {
      return undefined;
    }
    let cancelled = false;
    const load = () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") {
        return;
      }
      loadStudyingFriends(userId, client)
        .then((next) => {
          if (!cancelled) {
            setItems(next);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setItems([]);
          }
        });
    };
    load();
    const timer = setInterval(load, REFRESH_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [userId]);

  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <h3 id={headingId} className="text-sm font-semibold text-[var(--text-primary)]">
        {t("today.friends.title")}
      </h3>
      {items === null ? (
        <p className="text-xs text-[var(--text-muted)]">{t("common.loading")}</p>
      ) : items.length === 0 ? (
        <div className="space-y-1">
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            {t("today.friends.empty")}
          </p>
          {sharing ? null : (
            <Link
              href="/conta#privacy"
              className="inline-flex min-h-11 items-center text-xs font-medium text-[var(--accent-primary)] underline-offset-4 hover:underline"
            >
              {t("today.friends.enable")}
            </Link>
          )}
        </div>
      ) : (
        <ul className="divide-y divide-[var(--border-subtle)]">
          {items.map(({ friend, activity }) => {
            const name = friend.full_name || friend.username || t("today.friends.someone");
            return (
              <li key={friend.id}>
                <Link
                  href={
                    friend.username
                      ? `/comunidade/perfil?u=${encodeURIComponent(friend.username)}`
                      : `/comunidade/perfil?id=${encodeURIComponent(friend.id)}`
                  }
                  className="flex min-h-11 items-center gap-3 rounded-md py-2 transition-colors hover:bg-[var(--bg-elevated)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)]"
                >
                  <UserAvatar
                    userId={friend.id}
                    name={name}
                    username={friend.username}
                    avatarUrl={friend.avatar_url}
                    avatarPath={friend.avatar_path}
                    size="sm"
                    className="!h-8 !w-8 !rounded-full"
                  />
                  <span className="min-w-0 leading-tight">
                    <span className="block truncate text-sm font-medium text-[var(--text-primary)]">
                      {name}
                    </span>
                    <span className="block truncate text-xs text-[var(--text-secondary)]">
                      {t("today.presence.studying", { activity })}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
