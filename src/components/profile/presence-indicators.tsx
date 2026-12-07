"use client";

import { PRESENCE_LABELS, type VisiblePresence } from "@/modules/profiles/presence";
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

/** Jogo atual, ao lado do status no perfil. */
export function ActivityBadge({ name }: { name: string }) {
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
        <path d="M7 6h10a5 5 0 0 1 5 5v2a4.5 4.5 0 0 1-8 3h-4a4.5 4.5 0 0 1-8-3v-2a5 5 0 0 1 5-5Z" />
        <path d="M8 9.5v4M6 11.5h4M15.5 11h.01M18 12.5h.01" />
      </svg>
      <span className="min-w-0 break-words">
        Jogando{" "}
        <strong className="font-semibold text-[var(--text-primary)]">
          {name}
        </strong>
      </span>
    </span>
  );
}

/** Linha "emoji + texto" para listas; não ocupa espaço sem status. */
export function UserStatusLine({
  userId,
  className = "",
}: {
  userId: string;
  className?: string;
}) {
  const state = usePresence(userId);
  if (!state?.text && !state?.emoji) {
    return null;
  }
  return (
    <span
      className={`block max-w-full truncate text-xs text-[var(--text-muted)] ${className}`.trim()}
    >
      {[state.emoji, state.text].filter(Boolean).join(" ")}
    </span>
  );
}
