"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { UserAvatar } from "@/components/social/user-avatar";
import { Button } from "@/components/ui/button";
import { emitAppToast } from "@/lib/app-toast";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useI18n } from "@/modules/i18n/i18n-provider";
import {
  acceptStreakPair,
  emitStreakPairsChanged,
  leaveStreakPair,
  listMyStreakPairs,
  subscribeStreakPairsChanged,
  type StreakPair,
} from "@/modules/gamification/pair-streak-service";

function TodayMark({ done, label }: { done: boolean; label: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 text-xs ${
        done ? "text-[var(--status-success)]" : "text-[var(--text-muted)]"
      }`}
    >
      <svg
        width="12"
        height="12"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {done ? <path d="M20 6 9 17l-5-5" /> : <path d="M6 12h12" />}
      </svg>
      {label}
    </span>
  );
}

/** Card da aba Progresso com as sequências em dupla do usuário. */
export function PairStreakCard() {
  const { t } = useI18n();
  const [pairs, setPairs] = useState<StreakPair[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(
    async (fresh = false) => {
      const client = getSupabaseClient();
      if (!client) return;
      try {
        setPairs(await listMyStreakPairs(client, { fresh }));
        setError(null);
      } catch {
        setError(t("gamePlus.pair.error"));
      }
    },
    [t],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => void load(true), 0);
    const unsubscribe = subscribeStreakPairsChanged(() => void load(true));
    return () => {
      window.clearTimeout(timer);
      unsubscribe();
    };
  }, [load]);

  async function mutate(pairId: string, action: () => Promise<void>) {
    if (busyId) return;
    setBusyId(pairId);
    try {
      await action();
      emitStreakPairsChanged();
    } catch (err) {
      emitAppToast({
        tone: "error",
        title: t("gamePlus.pair.title"),
        detail: err instanceof Error ? err.message : t("gamePlus.pair.error"),
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section
      aria-labelledby="codit-pair-streak-title"
      className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
    >
      <div className="border-b border-[var(--border-subtle)] px-4 py-3.5 sm:px-5">
        <h2
          id="codit-pair-streak-title"
          className="font-display text-base font-semibold tracking-[-0.015em] text-[var(--text-primary)]"
        >
          {t("gamePlus.pair.title")}
        </h2>
        <p className="text-xs text-[var(--text-secondary)] text-pretty">
          {t("gamePlus.pair.subtitle")}
        </p>
      </div>

      {error ? (
        <p role="alert" className="px-4 py-3 text-sm text-[var(--status-error)] sm:px-5">
          {error}
        </p>
      ) : pairs === null ? (
        <div className="h-20 animate-pulse bg-[var(--bg-elevated)] motion-reduce:animate-none" />
      ) : pairs.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
          <div className="min-w-0">
            <p className="text-sm font-medium text-[var(--text-primary)]">
              {t("gamePlus.pair.emptyTitle")}
            </p>
            <p className="text-xs text-[var(--text-secondary)]">
              {t("gamePlus.pair.emptyDetail")}
            </p>
          </div>
          <Link
            href="/comunidade"
            className="inline-flex min-h-11 items-center rounded-md px-3 text-sm font-medium text-[var(--accent-primary)] underline-offset-4 hover:underline"
          >
            {t("gamePlus.pair.findFriends")}
          </Link>
        </div>
      ) : (
        <ul className="divide-y divide-[var(--border-subtle)]">
          {pairs.map((pair) => {
            const name = pair.partner.full_name?.trim() || pair.partner.username;
            const busy = busyId === pair.id;
            return (
              <li
                key={pair.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <UserAvatar
                    name={name}
                    username={pair.partner.username}
                    avatarUrl={pair.partner.avatar_url}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <Link
                      href={`/comunidade/perfil?u=${encodeURIComponent(pair.partner.username)}`}
                      className="block truncate text-sm font-medium text-[var(--text-primary)] hover:underline"
                    >
                      {name}
                    </Link>
                    {pair.status === "active" ? (
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                        <TodayMark
                          done={pair.me_today}
                          label={`${t("gamePlus.pair.you")}: ${
                            pair.me_today ? t("gamePlus.pair.studied") : t("gamePlus.pair.notYet")
                          }`}
                        />
                        <TodayMark
                          done={pair.partner_today}
                          label={`@${pair.partner.username}: ${
                            pair.partner_today
                              ? t("gamePlus.pair.studied")
                              : t("gamePlus.pair.notYet")
                          }`}
                        />
                      </div>
                    ) : (
                      <p className="text-xs text-[var(--text-muted)]">
                        {pair.invited_by_me
                          ? t("gamePlus.pair.pendingOut")
                          : t("gamePlus.pair.pendingIn")}
                      </p>
                    )}
                  </div>
                </div>

                {pair.status === "active" ? (
                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <p className="font-mono text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                        {pair.current_streak === 1
                          ? t("gamePlus.pair.dayOne")
                          : t("gamePlus.pair.days", { count: pair.current_streak })}
                      </p>
                      <p className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                        {t("gamePlus.pair.best", { count: pair.best_streak })}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={() => void mutate(pair.id, () => leaveStreakPair(pair.id))}
                    >
                      {t("gamePlus.pair.leave")}
                    </Button>
                  </div>
                ) : pair.invited_by_me ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() => void mutate(pair.id, () => leaveStreakPair(pair.id))}
                  >
                    {t("gamePlus.pair.cancel")}
                  </Button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      disabled={busy}
                      onClick={() => void mutate(pair.id, () => acceptStreakPair(pair.id))}
                    >
                      {t("gamePlus.pair.accept")}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={() => void mutate(pair.id, () => leaveStreakPair(pair.id))}
                    >
                      {t("gamePlus.pair.decline")}
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
