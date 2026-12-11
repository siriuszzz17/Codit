"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { UserAvatar } from "@/components/social/user-avatar";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useI18n } from "@/modules/i18n/i18n-provider";
import { LEAGUE_TIERS, leagueZoneCount, leagueZoneFor } from "@/modules/gamification/league";
import { getMyLeague, type League } from "@/modules/gamification/league-service";

function formatRemaining(
  endsAt: string,
  t: ReturnType<typeof useI18n>["t"],
): string {
  const ms = Math.max(0, new Date(endsAt).getTime() - Date.now());
  const totalMinutes = Math.floor(ms / 60_000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  if (days > 0) return t("gamePlus.league.timeDays", { days, hours });
  return t("gamePlus.league.timeHours", { hours, minutes: totalMinutes % 60 });
}

/** Liga da semana na aba Competir: grupo de até 20, ranking por XP e zonas. */
export function LeaguePanel() {
  const { t } = useI18n();
  const [league, setLeague] = useState<League | null>(null);
  const [failed, setFailed] = useState(false);
  const [optedOut, setOptedOut] = useState(false);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;
    let active = true;
    getMyLeague(client)
      .then((value) => {
        if (!active) return;
        if (value.enabled) setLeague(value);
        else setOptedOut(true);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const tierName = (tier: League["tier"]) => t(`gamePlus.league.tier.${tier}`);

  if (failed) {
    return (
      <p role="alert" className="text-sm text-[var(--status-error)]">
        {t("gamePlus.league.error")}
      </p>
    );
  }
  if (optedOut) {
    return (
      <p className="text-sm text-[var(--text-secondary)]">{t("gamePlus.league.optedOut")}</p>
    );
  }
  if (!league) {
    return (
      <div className="h-32 animate-pulse rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] motion-reduce:animate-none" />
    );
  }

  const size = league.members.length;
  const zone = leagueZoneCount(size);
  const tierIndex = LEAGUE_TIERS.indexOf(league.tier);
  const me = league.members.find((member) => member.is_me);
  const upTier = LEAGUE_TIERS[tierIndex + 1];
  const downTier = LEAGUE_TIERS[tierIndex - 1];

  return (
    <section
      aria-labelledby="codit-league-title"
      className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
    >
      <div className="border-b border-[var(--border-subtle)] px-4 py-3.5 sm:px-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2
            id="codit-league-title"
            className="font-display text-base font-semibold tracking-[-0.015em] text-[var(--text-primary)]"
          >
            {t("gamePlus.league.title")}
            <span className="ml-2 font-mono text-sm font-medium text-[var(--accent-primary)]">
              {t("gamePlus.league.tierLabel", { tier: tierName(league.tier) })}
            </span>
          </h2>
          <p className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
            {t("gamePlus.league.endsIn", { time: formatRemaining(league.week_ends_at, t) })}
          </p>
        </div>
        <p className="mt-0.5 text-xs text-[var(--text-secondary)] text-pretty">
          {t("gamePlus.league.weekRule")}
        </p>
        {league.entry_outcome === "promoted" ? (
          <p className="mt-1 text-xs font-medium text-[var(--status-success)]">
            {t("gamePlus.league.movedUp", { tier: tierName(league.tier) })}
          </p>
        ) : league.entry_outcome === "demoted" ? (
          <p className="mt-1 text-xs font-medium text-[var(--text-secondary)]">
            {t("gamePlus.league.movedDown", { tier: tierName(league.tier) })}
          </p>
        ) : null}
      </div>

      {me && me.xp === 0 ? (
        <p className="border-b border-[var(--border-subtle)] px-4 py-3 text-xs text-[var(--text-secondary)] sm:px-5">
          {t("gamePlus.league.idleDetail", { tier: tierName(league.tier) })}
        </p>
      ) : null}

      <ol className="divide-y divide-[var(--border-subtle)]">
        {league.members.map((member) => {
          const name = member.full_name?.trim() || member.username || t("gamePlus.league.hidden");
          const memberZone = leagueZoneFor(league.tier, member.rank, size);
          return (
            <li
              key={member.user_id}
              aria-current={member.is_me ? "true" : undefined}
              className={`flex min-h-11 items-center gap-3 px-4 py-2 sm:px-5 ${
                member.is_me ? "bg-[var(--bg-elevated)]" : ""
              }`}
            >
              <span className="w-6 shrink-0 text-right font-mono text-xs tabular-nums text-[var(--text-muted)]">
                {member.rank}
              </span>
              <UserAvatar
                name={name}
                username={member.username ?? ""}
                avatarUrl={member.avatar_url}
                size="sm"
              />
              <span className="min-w-0 flex-1 truncate text-sm text-[var(--text-primary)]">
                {member.is_me ? t("gamePlus.league.you") : name}
              </span>
              {memberZone !== "safe" ? (
                <span
                  className={`shrink-0 text-[11px] font-medium ${
                    memberZone === "promotion"
                      ? "text-[var(--status-success)]"
                      : "text-[var(--status-error)]"
                  }`}
                >
                  {memberZone === "promotion"
                    ? t("gamePlus.league.zoneUp")
                    : t("gamePlus.league.zoneDown")}
                </span>
              ) : null}
              <span className="w-20 shrink-0 text-right font-mono text-sm tabular-nums text-[var(--text-primary)]">
                {t("gamePlus.league.xp", { count: member.xp })}
              </span>
            </li>
          );
        })}
      </ol>

      <div className="space-y-1 border-t border-[var(--border-subtle)] px-4 py-3 text-xs text-[var(--text-secondary)] sm:px-5">
        {zone === 0 ? (
          <p>{t("gamePlus.league.noMoves")}</p>
        ) : (
          <>
            {upTier ? (
              <p>{t("gamePlus.league.promoteZone", { count: zone, tier: tierName(upTier) })}</p>
            ) : (
              <p>{t("gamePlus.league.topTier")}</p>
            )}
            {downTier ? (
              <p>{t("gamePlus.league.demoteZone", { count: zone, tier: tierName(downTier) })}</p>
            ) : null}
          </>
        )}
        {size < 5 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <p>
              {size <= 1
                ? t("gamePlus.league.smallOne")
                : t("gamePlus.league.small", { count: size })}
            </p>
            <Link
              href="/comunidade"
              className="inline-flex min-h-11 items-center rounded-md px-2 text-sm font-medium text-[var(--accent-primary)] underline-offset-4 hover:underline"
            >
              {t("gamePlus.league.inviteFriends")}
            </Link>
          </div>
        ) : null}
      </div>
    </section>
  );
}
