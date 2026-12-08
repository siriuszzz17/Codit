import { OctopyBadge } from "@/components/brand/octopy-badge";
import type { OctopyCompanionMood } from "@/lib/supabase/database.types";
import { getOctopyCompanionMeta } from "@/modules/profiles/profile-themes";
import { isAllowedStatusGifUrl } from "@/modules/profiles/status-gif";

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
  const safeGifUrl = isAllowedStatusGifUrl(gifUrl) ? gifUrl : null;
  const customText = text?.trim();

  return (
    <span className="inline-flex max-w-full items-center gap-2 text-sm text-[var(--text-secondary)]">
      {safeGifUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={safeGifUrl}
          alt=""
          aria-hidden="true"
          className="h-5 w-5 shrink-0 rounded-sm object-cover"
        />
      ) : emoji ? (
        <span aria-hidden="true" className="shrink-0 text-base leading-none">
          {emoji}
        </span>
      ) : (
        <OctopyBadge size={20} variant={mood} className="shrink-0 rounded-md" />
      )}
      <span className="min-w-0 break-words">
        {customText || `Octopy · ${companion.label}`}
      </span>
    </span>
  );
}
