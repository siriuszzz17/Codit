"use client";

import { useCallback, useEffect, useState } from "react";
import { emitAppToast } from "@/lib/app-toast";
import { getSupabaseClient } from "@/lib/supabase/client";
import type {
  AppAnnouncementPlatform,
  AppAnnouncementRow,
  AppAnnouncementTone,
} from "@/lib/supabase/database.types";
import type { TranslationKey } from "@/modules/i18n/dictionaries/pt-br";
import { useI18n } from "@/modules/i18n/i18n-provider";
import {
  createAnnouncement,
  listAllAnnouncements,
  setAnnouncementActive,
} from "@/modules/roadmap/roadmap-service";

const TONE_KEYS: Record<AppAnnouncementTone, TranslationKey> = {
  info: "admin.announcements.tone.info",
  success: "admin.announcements.tone.success",
  warning: "admin.announcements.tone.warning",
  maintenance: "admin.announcements.tone.maintenance",
};

const PLATFORM_LABELS: Record<AppAnnouncementPlatform, string> = {
  web: "Web",
  desktop: "Desktop",
  android: "Android",
};

const ALL_PLATFORMS: AppAnnouncementPlatform[] = ["web", "desktop", "android"];

const fieldClass =
  "w-full min-w-0 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none";

const labelClass = "block min-w-0 space-y-1 text-xs font-medium text-[var(--text-secondary)]";

function toLocalInput(date: Date): string {
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function isLive(row: AppAnnouncementRow, now: number): boolean {
  return (
    row.is_active &&
    new Date(row.starts_at).getTime() <= now &&
    (!row.ends_at || new Date(row.ends_at).getTime() > now)
  );
}

/** Avisos globais: manutenção, novidades e incidentes, por plataforma e janela de tempo. */
export function AdminAnnouncementsTab() {
  const { t, locale } = useI18n();
  const [rows, setRows] = useState<AppAnnouncementRow[]>([]);
  const [loading, setLoading] = useState(true);
  // Momento da última carga: base para o selo "No ar" sem ler o relógio no render.
  const [loadedAt, setLoadedAt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [tone, setTone] = useState<AppAnnouncementTone>("info");
  const [platforms, setPlatforms] = useState<AppAnnouncementPlatform[]>(ALL_PLATFORMS);
  const [linkHref, setLinkHref] = useState("");
  const [startsAt, setStartsAt] = useState(() => toLocalInput(new Date()));
  const [endsAt, setEndsAt] = useState("");

  const formatWhen = (iso: string | null) =>
    iso
      ? new Intl.DateTimeFormat(locale === "en" ? "en-US" : "pt-BR", {
          day: "2-digit",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        }).format(new Date(iso))
      : t("admin.announcements.noEnd");

  const load = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setRows(await listAllAnnouncements(client));
      setLoadedAt(Date.now());
    } catch (err) {
      setError(err instanceof Error ? err.message : t("admin.announcements.loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  function togglePlatform(platform: AppAnnouncementPlatform) {
    setPlatforms((current) =>
      current.includes(platform)
        ? current.filter((item) => item !== platform)
        : [...current, platform],
    );
  }

  async function handleCreate() {
    const client = getSupabaseClient();
    if (!client || busy) return;
    if (platforms.length === 0) {
      emitAppToast({
        tone: "warning",
        title: t("admin.announcements.pickPlatform"),
        detail: t("admin.announcements.pickPlatformDetail"),
      });
      return;
    }
    setBusy(true);
    try {
      await createAnnouncement(
        {
          title,
          body: body.trim(),
          tone,
          platforms,
          link_href: linkHref.trim() || null,
          starts_at: new Date(startsAt).toISOString(),
          ends_at: endsAt ? new Date(endsAt).toISOString() : null,
        },
        client,
      );
      emitAppToast({
        tone: "success",
        title: t("admin.announcements.published"),
        detail: t("admin.announcements.publishedDetail"),
        durationMs: 2500,
      });
      setTitle("");
      setBody("");
      setLinkHref("");
      setEndsAt("");
      await load();
    } catch (err) {
      emitAppToast({
        tone: "error",
        title: t("admin.announcements.publishFailed"),
        detail: err instanceof Error ? err.message : t("common.tryAgainSoon"),
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleToggle(row: AppAnnouncementRow) {
    const client = getSupabaseClient();
    if (!client) return;
    try {
      await setAnnouncementActive(row.id, !row.is_active, client);
      setRows((current) =>
        current.map((item) =>
          item.id === row.id ? { ...item, is_active: !row.is_active } : item,
        ),
      );
    } catch (err) {
      emitAppToast({
        tone: "error",
        title: t("admin.announcements.updateFailed"),
        detail: err instanceof Error ? err.message : t("common.tryAgainSoon"),
      });
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      <section className="min-w-0 space-y-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <div>
          <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
            {t("admin.announcements.newTitle")}
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">{t("admin.announcements.newSubtitle")}</p>
        </div>
        <label className={labelClass}>
          {t("admin.announcements.fieldTitle")}
          <input
            value={title}
            maxLength={120}
            onChange={(event) => setTitle(event.target.value)}
            placeholder={t("admin.announcements.fieldTitlePlaceholder")}
            className={fieldClass}
          />
        </label>
        <label className={labelClass}>
          {t("admin.announcements.fieldBody")}
          <textarea
            value={body}
            maxLength={600}
            rows={3}
            onChange={(event) => setBody(event.target.value)}
            placeholder={t("admin.announcements.fieldBodyPlaceholder")}
            className={`${fieldClass} resize-y`}
          />
        </label>
        {/* Uma coluna no celular: datetime-local tem largura mínima grande no Android. */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className={labelClass}>
            {t("admin.announcements.fieldTone")}
            <select
              value={tone}
              onChange={(event) => setTone(event.target.value as AppAnnouncementTone)}
              className={fieldClass}
            >
              {(Object.keys(TONE_KEYS) as AppAnnouncementTone[]).map((key) => (
                <option key={key} value={key}>
                  {t(TONE_KEYS[key])}
                </option>
              ))}
            </select>
          </label>
          <label className={labelClass}>
            {t("admin.announcements.fieldLink")}
            <input
              value={linkHref}
              onChange={(event) => setLinkHref(event.target.value)}
              placeholder="/trilhas"
              className={fieldClass}
            />
          </label>
          <label className={labelClass}>
            {t("admin.announcements.fieldStarts")}
            <input
              type="datetime-local"
              value={startsAt}
              onChange={(event) => setStartsAt(event.target.value)}
              className={fieldClass}
            />
          </label>
          <label className={labelClass}>
            {t("admin.announcements.fieldEnds")}
            <input
              type="datetime-local"
              value={endsAt}
              onChange={(event) => setEndsAt(event.target.value)}
              className={fieldClass}
            />
          </label>
        </div>
        <fieldset className="space-y-1.5">
          <legend className="text-xs font-medium text-[var(--text-secondary)]">
            {t("admin.announcements.fieldPlatforms")}
          </legend>
          <div className="flex flex-wrap gap-2">
            {ALL_PLATFORMS.map((platform) => (
              <label
                key={platform}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] px-3 text-xs text-[var(--text-primary)]"
              >
                <input
                  type="checkbox"
                  checked={platforms.includes(platform)}
                  onChange={() => togglePlatform(platform)}
                  className="accent-[var(--accent-primary)]"
                />
                {PLATFORM_LABELS[platform]}
              </label>
            ))}
          </div>
        </fieldset>
        <button
          type="button"
          onClick={() => void handleCreate()}
          disabled={busy || title.trim().length < 3}
          className="inline-flex min-h-10 w-full items-center justify-center rounded-md bg-[var(--accent-primary)] px-4 text-sm font-semibold text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {busy ? t("admin.announcements.publishing") : t("admin.announcements.publish")}
        </button>
      </section>

      <section className="min-w-0 space-y-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
          {t("admin.announcements.recentTitle")}
        </h2>
        {loading ? (
          <p className="text-xs text-[var(--text-muted)]">{t("common.loading")}</p>
        ) : error ? (
          <p role="alert" className="text-xs text-[var(--status-error)]">
            {error}
          </p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-[var(--text-secondary)]">{t("admin.announcements.empty")}</p>
        ) : (
          <ul className="space-y-2">
            {rows.map((row) => {
              const live = isLive(row, loadedAt);
              return (
                <li
                  key={row.id}
                  className="space-y-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 text-sm font-semibold text-[var(--text-primary)]">{row.title}</p>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        live
                          ? "bg-[var(--status-success)]/15 text-[var(--status-success)]"
                          : "bg-[var(--bg-elevated)] text-[var(--text-muted)]"
                      }`}
                    >
                      {live
                        ? t("admin.announcements.live")
                        : row.is_active
                          ? t("admin.announcements.scheduled")
                          : t("admin.announcements.paused")}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="min-w-0 text-xs text-[var(--text-muted)]">
                      {t(TONE_KEYS[row.tone])} ·{" "}
                      {row.platforms.map((item) => PLATFORM_LABELS[item]).join(", ")} ·{" "}
                      <span className="codit-num">
                        {formatWhen(row.starts_at)} – {formatWhen(row.ends_at)}
                      </span>
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleToggle(row)}
                      className="min-h-9 shrink-0 rounded-md border border-[var(--border-subtle)] px-3 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
                    >
                      {row.is_active ? t("admin.announcements.pause") : t("admin.announcements.resume")}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
