"use client";

import { useEffect, useRef, useState } from "react";
import { OctopyBadge } from "@/components/brand/octopy-badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { emitAppToast } from "@/lib/app-toast";
import { createShareCardFile, shareOrDownload } from "@/lib/share/share-card";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useI18n } from "@/modules/i18n/i18n-provider";
import {
  listAttemptTimelines,
  pickGhostTimeline,
} from "@/modules/learning/attempt-timeline-service";
import { conceptLabel } from "@/modules/learning/concept-mastery";
import {
  buildLessonShareText,
  buildTrackSegments,
  formatVictoryTime,
} from "@/modules/learning/lesson-victory";

/**
 * Melhor tempo aprovado anterior nesta lição (corrida contra o fantasma). Carrega ao
 * abrir a lição, antes da tentativa atual ser gravada.
 */
export function useBestAttemptMs(userId: string | null, lessonId: string | null): number | null {
  const [best, setBest] = useState<{ key: string; ms: number | null } | null>(null);
  const key = userId && lessonId ? `${userId}:${lessonId}` : null;

  useEffect(() => {
    const client = getSupabaseClient();
    if (!key || !userId || !lessonId || !client) return;
    let cancelled = false;
    listAttemptTimelines(userId, lessonId, client)
      .then((rows) => {
        if (!cancelled) setBest({ key, ms: pickGhostTimeline(rows)?.duration_ms ?? null });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [key, userId, lessonId]);

  return best && best.key === key ? best.ms : null;
}

interface LessonVictoryCardProps {
  lessonId: string;
  lessonTitle: string;
  lessonSlug: string;
  trackTitle: string;
  passedCount: number;
  xpEarned: number;
  currentStreak: number;
  attemptMs: number | null;
  bestPreviousMs: number | null;
  concepts: readonly string[];
  siblings: readonly { lesson: { id: string }; status: string }[];
  nextLessonSlug: string | null;
}

function canShareOrCopy(): boolean {
  if (typeof navigator === "undefined") return false;
  return typeof navigator.share === "function" || typeof navigator.clipboard?.writeText === "function";
}

/** Tela de vitória da primeira aprovação (`xp_earned > 0`) numa lição. */
export function LessonVictoryCard({
  lessonId,
  lessonTitle,
  lessonSlug,
  trackTitle,
  passedCount,
  xpEarned,
  currentStreak,
  attemptMs,
  bestPreviousMs,
  concepts,
  siblings,
  nextLessonSlug,
}: LessonVictoryCardProps) {
  const { t } = useI18n();
  const rootRef = useRef<HTMLElement | null>(null);
  const [shareable] = useState(canShareOrCopy);
  const time = attemptMs === null ? null : formatVictoryTime(attemptMs, bestPreviousMs);
  const track = buildTrackSegments(siblings, lessonId);

  // No celular o cartão nasce abaixo do editor: leva a pessoa até ele.
  useEffect(() => {
    if (!window.matchMedia("(max-width: 767px)").matches) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const frame = window.requestAnimationFrame(() =>
      rootRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" }),
    );
    return () => window.cancelAnimationFrame(frame);
  }, []);

  async function handleShare() {
    const share = buildLessonShareText({
      lessonTitle,
      slug: lessonSlug,
      passedCount,
      origin: window.location.origin,
    });
    const text = t("lessonPlus.victory.shareText", { count: passedCount, title: lessonTitle });
    // Primeiro tenta o cartão de imagem; qualquer falha cai no link.
    try {
      const file = await createShareCardFile(
        {
          format: "square",
          title: lessonTitle,
          subtitle: trackTitle,
          stats: [
            { value: `+${xpEarned}`, label: t("lessonPlus.victory.xp") },
            {
              value: String(currentStreak),
              label: t(currentStreak === 1 ? "lessonPlus.victory.streakOne" : "lessonPlus.victory.streakMany"),
            },
          ],
          chips: concepts.slice(0, 4).map((concept) => conceptLabel(concept)),
          octopy: "happy",
          footer: "codit",
        },
        `licao-${lessonSlug}`,
      );
      await shareOrDownload({ file, text, url: share.url, title: share.title });
      return;
    } catch {
      // Sem canvas/fonte: segue para o compartilhamento de link.
    }
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: share.title, text, url: share.url });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        // Sem permissão para compartilhar: cai no copiar link.
      }
    }
    try {
      await navigator.clipboard.writeText(`${text} ${share.url}`);
      emitAppToast({
        tone: "success",
        title: t("lessonPlus.victory.linkCopied"),
        detail: t("lessonPlus.victory.linkCopiedDetail"),
      });
    } catch {
      emitAppToast({
        tone: "error",
        title: t("lessonPlus.victory.shareFailed"),
        detail: t("lessonPlus.victory.shareFailedDetail"),
      });
    }
  }

  const title =
    passedCount === 1
      ? t("lessonPlus.victory.titleOne")
      : t("lessonPlus.victory.title", { count: passedCount });

  return (
    <section
      ref={rootRef}
      aria-labelledby="lesson-victory-title"
      className="codit-enter -mx-4 scroll-mt-20 overflow-hidden border-y border-[var(--border-subtle)] bg-[var(--bg-surface)] sm:-mx-6 md:mx-0 md:rounded-lg md:border-x"
    >
      <p role="status" className="sr-only">
        {title}
      </p>
      <div className="flex items-center gap-4 p-5 sm:p-6">
        <OctopyBadge size={88} variant="happy" className="codit-pop shrink-0 rounded-lg" />
        <div className="min-w-0 space-y-1">
          <h2
            id="lesson-victory-title"
            className="font-display text-xl font-semibold tracking-[-0.025em] text-[var(--text-primary)] sm:text-2xl"
          >
            {title}
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">
            {t("lessonPlus.victory.subtitle", { lesson: lessonTitle })}
          </p>
        </div>
      </div>

      <dl className="codit-stagger grid grid-cols-3 divide-x divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
        <div className="px-4 py-3 sm:px-5" style={{ "--i": 0 } as React.CSSProperties}>
          <dt className="text-xs text-[var(--text-muted)]">{t("lessonPlus.victory.xp")}</dt>
          <dd className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[var(--accent-primary)]">
            +{xpEarned}
          </dd>
        </div>
        <div className="px-4 py-3 sm:px-5" style={{ "--i": 1 } as React.CSSProperties}>
          <dt className="text-xs text-[var(--text-muted)]">
            {t(currentStreak === 1 ? "lessonPlus.victory.streakOne" : "lessonPlus.victory.streakMany")}
          </dt>
          <dd className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
            {currentStreak}
          </dd>
        </div>
        <div className="px-4 py-3 sm:px-5" style={{ "--i": 2 } as React.CSSProperties}>
          <dt className="text-xs text-[var(--text-muted)]">{t("lessonPlus.victory.time")}</dt>
          <dd
            className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
              time?.isRecord ? "text-[var(--status-success)]" : "text-[var(--text-primary)]"
            }`}
          >
            {time?.current ?? "-"}
          </dd>
          {time ? (
            <dd className="mt-0.5 text-[11px] leading-snug text-[var(--text-muted)]">
              {time.best === null
                ? t("lessonPlus.victory.firstTime")
                : time.isRecord && time.delta
                  ? t("lessonPlus.victory.newRecord", { delta: time.delta.slice(1) })
                  : t("lessonPlus.victory.best", { best: time.best })}
            </dd>
          ) : null}
        </div>
      </dl>

      <div className="space-y-4 p-5 sm:p-6">
        {concepts.length > 0 ? (
          <div>
            <p className="text-xs font-semibold text-[var(--text-secondary)]">
              {t("lessonPlus.victory.concepts")}
            </p>
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {concepts.map((concept) => (
                <li
                  key={concept}
                  className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 text-xs text-[var(--text-primary)]"
                >
                  {conceptLabel(concept)}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {track.total > 0 ? (
          <div>
            <p className="font-mono text-xs text-[var(--text-secondary)]">
              {t("lessonPlus.victory.track", {
                n: track.position || track.completed,
                total: track.total,
                track: trackTitle,
              })}
            </p>
            <div
              role="img"
              aria-label={t("lessonPlus.victory.segments", { done: track.completed, total: track.total })}
              className="mt-2 flex gap-1"
            >
              {track.segments.map((segment) => (
                <span
                  key={segment.id}
                  className={`h-1.5 min-w-1 flex-1 rounded-full ${
                    segment.state === "current"
                      ? "bg-[var(--status-success)]"
                      : segment.state === "done"
                        ? "bg-[var(--accent-primary)]"
                        : "bg-[var(--bg-elevated)]"
                  }`}
                />
              ))}
            </div>
          </div>
        ) : null}

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <ButtonLink
            href={
              nextLessonSlug
                ? `/trilhas/licao?slug=${encodeURIComponent(nextLessonSlug)}`
                : "/trilhas"
            }
            size="lg"
            className="w-full sm:w-auto"
          >
            {nextLessonSlug ? t("lessonPlus.victory.next") : t("lessonPlus.victory.backToTracks")}
          </ButtonLink>
          {shareable ? (
            <Button
              variant="secondary"
              size="lg"
              className="w-full sm:w-auto"
              onClick={() => void handleShare()}
            >
              {t("lessonPlus.victory.share")}
            </Button>
          ) : null}
        </div>
      </div>
    </section>
  );
}
