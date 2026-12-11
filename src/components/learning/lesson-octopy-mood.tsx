"use client";

import { OctopyBadge } from "@/components/brand/octopy-badge";
import { useI18n } from "@/modules/i18n/i18n-provider";
import { resolveOctopyMood } from "@/modules/learning/octopy-mood";

interface LessonOctopyMoodProps {
  running: boolean;
  /** Resultado da última execução (null antes da primeira). */
  passed: boolean | null;
  size?: number;
}

/**
 * Octopy reage à lição: esperando, codando, feliz ou intrigado (variante padrão
 * inclinada com uma interrogação desenhada). As transições somem com movimento reduzido
 * (regra global de `globals.css`).
 */
export function LessonOctopyMood({ running, passed, size = 44 }: LessonOctopyMoodProps) {
  const { t } = useI18n();
  const mood = resolveOctopyMood({ running, passed });

  return (
    <span
      role="img"
      aria-label={t(`lessonPlus.mood.${mood.mood}`)}
      title={t(`lessonPlus.mood.${mood.mood}`)}
      data-octopy-mood={mood.mood}
      className="relative inline-flex shrink-0"
      style={{ width: size, height: size }}
    >
      <span
        className={`inline-flex transition-[rotate,translate] duration-300 ease-[var(--ease-out)] ${
          mood.tilt ? "-rotate-[10deg] translate-y-0.5" : "rotate-0"
        }`}
      >
        <OctopyBadge
          key={mood.variant}
          size={size}
          variant={mood.variant}
          className={`codit-fade-in rounded-lg ${mood.mood === "passed" ? "codit-pop" : ""}`}
        />
      </span>
      <span
        aria-hidden="true"
        className={`absolute -right-1.5 -top-1.5 inline-flex size-5 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--accent-primary)] transition-[opacity,scale] duration-200 ease-[var(--ease-out)] ${
          mood.overlay === "question" ? "scale-100 opacity-100" : "scale-50 opacity-0"
        }`}
      >
        <svg
          viewBox="0 0 24 24"
          className="size-3.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2.6-3 4.4" />
          <path d="M12 18.2h.01" />
        </svg>
      </span>
    </span>
  );
}
