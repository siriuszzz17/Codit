import { OctopyBadge } from "@/components/brand/octopy-badge";
import type { OctopyCompanionMood } from "@/lib/supabase/database.types";
import { getOctopyCompanionMeta } from "@/modules/profiles/profile-themes";

interface OctopyProfileStatusProps {
  mood: OctopyCompanionMood;
  text?: string | null;
  emoji?: string | null;
  gifUrl?: string | null;
}

export function OctopyProfileStatus({
  mood,
  text,
  emoji,
  gifUrl,
}: OctopyProfileStatusProps) {
  const companion = getOctopyCompanionMeta(mood);
  const safeGifUrl =
    gifUrl && /^https:\/\//i.test(gifUrl) && /\.gif(?:$|[?#])/i.test(gifUrl)
      ? gifUrl
      : null;

  return (
    <div className="inline-flex max-w-52 items-center gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)]/90 px-2.5 py-1.5 text-white backdrop-blur-xs">
      {safeGifUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={safeGifUrl}
          alt=""
          aria-hidden="true"
          className="h-5 w-5 shrink-0 rounded-sm object-cover"
        />
      ) : emoji ? (
        <span aria-hidden="true" className="text-sm leading-none">
          {emoji}
        </span>
      ) : (
        <OctopyBadge size={20} variant={mood} className="rounded-md" />
      )}
      <span className="truncate font-mono text-[11px] font-medium text-[var(--octopy-accent)]">
        Octopy · {text?.trim() || companion.label}
      </span>
    </div>
  );
}
