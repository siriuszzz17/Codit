"use client";

import { useCallback, useEffect, useState } from "react";
import { emitAppToast } from "@/lib/app-toast";
import { getSupabaseClient } from "@/lib/supabase/client";
import type {
  AdminListedUserRow,
  ModerationTimeoutRow,
  StaffAuditLogRow,
} from "@/lib/supabase/database.types";
import { listAdminUsers } from "@/modules/admin/admin-service";
import type { TranslationKey } from "@/modules/i18n/dictionaries/pt-br";
import { useI18n } from "@/modules/i18n/i18n-provider";
import {
  TIMEOUT_PRESETS,
  getProfileLabels,
  listActiveTimeouts,
  listStaffAuditLog,
  setUserTimeout,
} from "@/modules/roadmap/roadmap-service";

const fieldClass =
  "w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none";

const PRESET_KEYS: Record<number, TranslationKey> = {
  60: "admin.moderation.preset.hour",
  1440: "admin.moderation.preset.day",
  10080: "admin.moderation.preset.week",
};

const ACTION_KEYS: Record<string, TranslationKey> = {
  insert: "admin.audit.action.insert",
  update: "admin.audit.action.update",
  delete: "admin.audit.action.delete",
  role_change: "admin.audit.action.roleChange",
  timeout_set: "admin.audit.action.timeoutSet",
  timeout_cleared: "admin.audit.action.timeoutCleared",
};

const TABLE_KEYS: Record<string, TranslationKey> = {
  user_badges: "admin.audit.table.userBadges",
  badges: "admin.audit.table.badges",
  moderation_reports: "admin.audit.table.reports",
  lessons: "admin.audit.table.lessons",
  tracks: "admin.audit.table.tracks",
  app_announcements: "admin.audit.table.announcements",
  lesson_discussions: "admin.audit.table.discussions",
  moderation_timeouts: "admin.audit.table.timeouts",
  profiles: "admin.audit.table.profiles",
};

type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string;

export function describeAuditEntry(
  row: Pick<StaffAuditLogRow, "action" | "target_table" | "details">,
  t: Translate,
): string {
  const actionKey = ACTION_KEYS[row.action];
  const tableKey = TABLE_KEYS[row.target_table];
  const action = actionKey ? t(actionKey) : row.action;
  const table = tableKey ? t(tableKey) : row.target_table;
  const details = row.details ?? {};
  if (row.action === "role_change") {
    return `${action}: ${String(details.from ?? "?")} → ${String(details.to ?? "?")}`;
  }
  if (row.action === "timeout_set" && typeof details.reason === "string") {
    return `${action}: ${details.reason}`;
  }
  return `${action} ${table}`;
}

/**
 * Moderação graduada: silenciar por um tempo (antes do banimento) e, para o
 * fundador, o registro de auditoria de tudo que a equipe fez.
 */
export function AdminModerationTab({ isFounder }: { isFounder: boolean }) {
  const { t, locale } = useI18n();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<AdminListedUserRow[]>([]);
  const [target, setTarget] = useState<AdminListedUserRow | null>(null);
  const [minutes, setMinutes] = useState<number>(TIMEOUT_PRESETS[0].minutes);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [timeouts, setTimeouts] = useState<ModerationTimeoutRow[]>([]);
  const [audit, setAudit] = useState<StaffAuditLogRow[]>([]);
  const [names, setNames] = useState<Map<string, string>>(() => new Map());
  const [loadError, setLoadError] = useState<string | null>(null);

  const formatWhen = useCallback(
    (iso: string) =>
      new Intl.DateTimeFormat(locale === "en" ? "en-US" : "pt-BR", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(iso)),
    [locale],
  );

  const load = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client) return;
    setLoadError(null);
    try {
      const [active, log] = await Promise.all([
        listActiveTimeouts(client),
        isFounder ? listStaffAuditLog(client, { limit: 80 }) : Promise.resolve([]),
      ]);
      setTimeouts(active);
      setAudit(log);
      const ids = [
        ...active.map((row) => row.user_id),
        ...log.map((row) => row.actor_id ?? ""),
      ];
      setNames(await getProfileLabels(ids, client).catch(() => new Map<string, string>()));
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : t("admin.moderation.loadFailed"));
    }
  }, [isFounder, t]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) return;
    const client = getSupabaseClient();
    if (!client) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      listAdminUsers(term, 8, client)
        .then((rows) => {
          if (!cancelled) setResults(rows.filter((row) => row.role === "student"));
        })
        .catch(() => undefined);
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  async function applyTimeout(userId: string, value: number, why: string) {
    const client = getSupabaseClient();
    if (!client || busy) return;
    setBusy(true);
    try {
      const until = await setUserTimeout({ userId, minutes: value, reason: why }, client);
      emitAppToast({
        tone: "success",
        title: until ? t("admin.moderation.applied") : t("admin.moderation.cleared"),
        detail: until
          ? t("admin.moderation.appliedDetail", { when: formatWhen(until) })
          : t("admin.moderation.clearedDetail"),
        durationMs: 3000,
      });
      setTarget(null);
      setReason("");
      setQuery("");
      setResults([]);
      await load();
    } catch (err) {
      emitAppToast({
        tone: "error",
        title: t("admin.moderation.failed"),
        detail: err instanceof Error ? err.message : t("common.tryAgainSoon"),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="min-w-0 space-y-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div>
            <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
              {t("admin.moderation.title")}
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">{t("admin.moderation.subtitle")}</p>
          </div>

          {target ? (
            <div className="flex items-center justify-between gap-2 rounded-md border border-[var(--accent-primary)]/40 bg-[var(--accent-soft)] px-3 py-2 text-sm">
              <span className="min-w-0 truncate text-[var(--text-primary)]">
                {target.full_name} <span className="text-[var(--text-muted)]">@{target.username}</span>
              </span>
              <button
                type="button"
                onClick={() => setTarget(null)}
                className="min-h-8 shrink-0 rounded-md px-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                {t("admin.moderation.change")}
              </button>
            </div>
          ) : (
            <div className="space-y-1.5">
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t("admin.moderation.searchPlaceholder")}
                aria-label={t("admin.moderation.searchLabel")}
                className={fieldClass}
              />
              {query.trim().length >= 2 && results.length > 0 ? (
                <ul className="max-h-48 overflow-y-auto rounded-md border border-[var(--border-subtle)]">
                  {results.map((row) => (
                    <li key={row.id}>
                      <button
                        type="button"
                        onClick={() => setTarget(row)}
                        className="flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                      >
                        <span className="min-w-0 truncate">{row.full_name}</span>
                        <span className="shrink-0 text-xs text-[var(--text-muted)]">@{row.username}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          )}

          <div role="radiogroup" aria-label={t("admin.moderation.duration")} className="grid grid-cols-3 gap-2">
            {TIMEOUT_PRESETS.map((preset) => (
              <button
                key={preset.minutes}
                type="button"
                role="radio"
                aria-checked={minutes === preset.minutes}
                onClick={() => setMinutes(preset.minutes)}
                className={`min-h-10 rounded-md border px-2 text-xs font-semibold transition-colors ${
                  minutes === preset.minutes
                    ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--text-primary)]"
                    : "border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {t(PRESET_KEYS[preset.minutes] ?? "admin.moderation.preset.hour")}
              </button>
            ))}
          </div>
          <input
            value={reason}
            maxLength={300}
            onChange={(event) => setReason(event.target.value)}
            placeholder={t("admin.moderation.reasonPlaceholder")}
            aria-label={t("admin.moderation.reasonLabel")}
            className={fieldClass}
          />
          <button
            type="button"
            disabled={!target || reason.trim().length < 3 || busy}
            onClick={() => target && void applyTimeout(target.id, minutes, reason.trim())}
            className="inline-flex min-h-10 w-full items-center justify-center rounded-md bg-[var(--accent-primary)] px-4 text-sm font-semibold text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {t("admin.moderation.apply")}
          </button>
        </section>

        <section className="min-w-0 space-y-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
            {t("admin.moderation.activeTitle")}
          </h2>
          {loadError ? (
            <p role="alert" className="text-xs text-[var(--status-error)]">
              {loadError}
            </p>
          ) : timeouts.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">{t("admin.moderation.activeEmpty")}</p>
          ) : (
            <ul className="space-y-2">
              {timeouts.map((row) => (
                <li
                  key={row.user_id}
                  className="flex items-start justify-between gap-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                      {names.get(row.user_id) ?? row.user_id.slice(0, 8)}
                    </p>
                    <p className="text-sm text-[var(--text-secondary)]">{row.reason}</p>
                    <p className="codit-num text-xs text-[var(--text-muted)]">
                      {t("admin.moderation.until", { when: formatWhen(row.until) })}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void applyTimeout(row.user_id, 0, "")}
                    className="min-h-9 shrink-0 rounded-md border border-[var(--border-subtle)] px-3 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
                  >
                    {t("admin.moderation.remove")}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {isFounder ? (
        <section className="space-y-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div>
            <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
              {t("admin.audit.title")}
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">{t("admin.audit.subtitle")}</p>
          </div>
          {audit.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">{t("admin.audit.empty")}</p>
          ) : (
            <ol className="divide-y divide-[var(--border-subtle)]">
              {audit.map((row) => (
                <li key={row.id} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2 text-sm">
                  <span className="min-w-0 text-[var(--text-primary)]">
                    <span className="font-semibold">
                      {row.actor_id
                        ? (names.get(row.actor_id) ?? row.actor_id.slice(0, 8))
                        : t("admin.audit.system")}
                    </span>{" "}
                    {describeAuditEntry(row, t)}
                  </span>
                  <span className="codit-num shrink-0 text-xs text-[var(--text-muted)]">
                    {formatWhen(row.created_at)}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      ) : null}
    </div>
  );
}
