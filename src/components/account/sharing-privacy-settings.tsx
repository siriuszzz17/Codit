"use client";

import { useEffect, useState } from "react";
import { emitAppToast } from "@/lib/app-toast";
import type { HeatmapVisibility } from "@/lib/supabase/database.types";
import { useI18n } from "@/modules/i18n/i18n-provider";
import {
  DEFAULT_SHARING_PREFS,
  getMySharingPrefs,
  setMySharingPrefs,
  type SharingPrefs,
} from "@/modules/sharing/sharing-service";

const VISIBILITY_OPTIONS: HeatmapVisibility[] = ["private", "friends", "public"];

/** Opt-in do feed de amigos e visibilidade do mapa de calor. */
export function SharingPrivacySettings({ userId, isOnline }: { userId: string; isOnline: boolean }) {
  const { t } = useI18n();
  const [prefs, setPrefs] = useState<SharingPrefs>(DEFAULT_SHARING_PREFS);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getMySharingPrefs(userId)
      .then((value) => {
        if (!cancelled) setPrefs(value);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  async function save(patch: {
    friendFeedEnabled?: boolean;
    heatmapVisibility?: HeatmapVisibility;
    leagueEnabled?: boolean;
  }) {
    if (saving) return;
    setSaving(true);
    try {
      setPrefs(await setMySharingPrefs(userId, patch));
    } catch {
      emitAppToast({ tone: "error", title: t("friendFeed.privacy.error"), detail: "" });
    } finally {
      setSaving(false);
    }
  }

  const disabled = !loaded || saving || !isOnline;

  return (
    <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-0.5">
          <label htmlFor="codit-friend-feed-toggle" className="block text-xs font-semibold text-[var(--text-primary)] sm:text-sm">
            {t("friendFeed.privacy.label")}
          </label>
          <p className="text-xs text-[var(--text-secondary)]">{t("friendFeed.privacy.hint")}</p>
        </div>
        <input
          id="codit-friend-feed-toggle"
          type="checkbox"
          checked={prefs.friend_feed_enabled}
          disabled={disabled}
          onChange={(event) => void save({ friendFeedEnabled: event.target.checked })}
          className="h-5 w-5 shrink-0 accent-[var(--accent-primary)] disabled:opacity-50"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-3">
        <div className="min-w-0 flex-1 space-y-0.5">
          <label htmlFor="codit-heatmap-visibility" className="block text-xs font-semibold text-[var(--text-primary)] sm:text-sm">
            {t("heatmap.privacy.label")}
          </label>
          <p className="text-xs text-[var(--text-secondary)]">{t("heatmap.privacy.hint")}</p>
        </div>
        <select
          id="codit-heatmap-visibility"
          value={prefs.heatmap_visibility}
          disabled={disabled}
          onChange={(event) => void save({ heatmapVisibility: event.target.value as HeatmapVisibility })}
          className="min-h-11 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] disabled:opacity-50"
        >
          {VISIBILITY_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {t(`heatmap.visibility.${option}`)}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-3">
        <div className="min-w-0 flex-1 space-y-0.5">
          <label htmlFor="codit-league-toggle" className="block text-xs font-semibold text-[var(--text-primary)] sm:text-sm">
            {t("league.privacy.label")}
          </label>
          <p className="text-xs text-[var(--text-secondary)]">{t("league.privacy.hint")}</p>
        </div>
        <input
          id="codit-league-toggle"
          type="checkbox"
          checked={prefs.league_enabled}
          disabled={disabled}
          onChange={(event) => void save({ leagueEnabled: event.target.checked })}
          className="h-5 w-5 shrink-0 accent-[var(--accent-primary)] disabled:opacity-50"
        />
      </div>
    </div>
  );
}
