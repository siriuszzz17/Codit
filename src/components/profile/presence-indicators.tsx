"use client";

import { useI18n } from "@/modules/i18n/i18n-provider";
import {
  PRESENCE_LABELS,
  type ActivityKind,
  type VisiblePresence,
} from "@/modules/profiles/presence";
import { usePresence } from "@/modules/profiles/presence-store";

const DOT_COLOR: Record<VisiblePresence, string> = {
  online: "var(--status-success)",
  idle: "var(--status-warning)",
  dnd: "var(--status-error)",
  offline: "var(--text-muted)",
};

/** Forma diferente por estado, para não depender só da cor. */
export function PresenceGlyph({
  presence,
  size = 12,
}: {
  presence: VisiblePresence;
  size?: number;
}) {
  const color = DOT_COLOR[presence];
  return (
    <svg
      role="img"
      aria-label={PRESENCE_LABELS[presence]}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      className="block rounded-full bg-[var(--bg-surface)] ring-2 ring-[var(--bg-surface)]"
    >
      {presence === "online" ? <circle cx="8" cy="8" r="8" fill={color} /> : null}
      {presence === "idle" ? (
        <path d="M8 0a8 8 0 1 0 8 8A6 6 0 0 1 8 0Z" fill={color} />
      ) : null}
      {presence === "dnd" ? (
        <>
          <circle cx="8" cy="8" r="8" fill={color} />
          <rect x="3.5" y="6.5" width="9" height="3" rx="1.5" fill="var(--bg-surface)" />
        </>
      ) : null}
      {presence === "offline" ? (
        <circle cx="8" cy="8" r="5.5" fill="none" stroke={color} strokeWidth="5" />
      ) : null}
    </svg>
  );
}

export function PresenceDot({
  userId,
  size = 12,
}: {
  userId: string;
  size?: number;
}) {
  const state = usePresence(userId);
  return state ? <PresenceGlyph presence={state.presence} size={size} /> : null;
}

/** "Estudando …" / "Jogando …" para a atividade resolvida. */
export function useActivityLabel(
  activity: string | null | undefined,
  kind: ActivityKind | null | undefined,
): string {
  const { t } = useI18n();
  if (!activity) {
    return "";
  }
  return kind === "study"
    ? t("today.presence.studying", { activity })
    : t("today.presence.playing", { activity });
}

/** Jogo atual ou lição aberta (presença de estudo), ao lado do status no perfil. */
export function ActivityBadge({
  name,
  kind = "game",
}: {
  name: string;
  kind?: ActivityKind | null;
}) {
  const { t } = useI18n();
  const prefix = kind === "study" ? t("today.presence.studyingVerb") : t("today.presence.playingVerb");
  return (
    <span className="inline-flex max-w-full items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-sm text-[var(--text-secondary)]">
      <svg
        aria-hidden="true"
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="shrink-0 text-[var(--accent-primary)]"
      >
        {kind === "study" ? (
          <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5v-15ZM4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5M9 8h7M9 12h5" />
        ) : (
          <>
            <path d="M7 6h10a5 5 0 0 1 5 5v2a4.5 4.5 0 0 1-8 3h-4a4.5 4.5 0 0 1-8-3v-2a5 5 0 0 1 5-5Z" />
            <path d="M8 9.5v4M6 11.5h4M15.5 11h.01M18 12.5h.01" />
          </>
        )}
      </svg>
      <span className="min-w-0 break-words">
        {prefix}{" "}
        <strong className="font-semibold text-[var(--text-primary)]">
          {name}
        </strong>
      </span>
    </span>
  );
}

/**
 * Linha "emoji + texto" para listas; não ocupa espaço sem status.
 * `showActivity` acrescenta "Estudando …"/"Jogando …" (cabeçalho da conversa).
 */
export function UserStatusLine({
  userId,
  className = "",
  showActivity = false,
}: {
  userId: string;
  className?: string;
  showActivity?: boolean;
}) {
  const state = usePresence(userId);
  const activityLabel = useActivityLabel(
    showActivity ? state?.activity : null,
    state?.activityKind,
  );
  const status = [state?.emoji, state?.text].filter(Boolean).join(" ");
  const line = [status, activityLabel].filter(Boolean).join(" · ");
  if (!line) {
    return null;
  }
  return (
    <span
      className={`block max-w-full truncate text-xs text-[var(--text-muted)] ${className}`.trim()}
    >
      {line}
    </span>
  );
}
