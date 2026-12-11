"use client";

import Link from "next/link";
import { OctopyBadge } from "@/components/brand/octopy-badge";
import { TrackCertificateAction } from "@/components/learning/track-certificate-action";
import type { TrackRow } from "@/lib/supabase/database.types";
import { useI18n } from "@/modules/i18n/i18n-provider";
import { guidedProjectsForTrackLanguage } from "@/modules/sandbox/guided-projects";
import { buildExamPath } from "@/modules/learning/track-exam-service";
import type { TrackUnlockInfo } from "@/modules/learning/track-unlock";

/** Fim do caminho: mini prova (quando houver), Octopy e certificado. */
export function TrackPathEndCard({
  track,
  totalCount,
  unlock,
  lessonsDone,
  isTrackDone,
  isLocked,
  isSignedIn,
}: {
  track: Pick<TrackRow, "id" | "slug" | "classroom_id" | "language">;
  totalCount: number;
  unlock: TrackUnlockInfo;
  lessonsDone: boolean;
  isTrackDone: boolean;
  isLocked: boolean;
  isSignedIn: boolean;
}) {
  const { t } = useI18n();
  const hasExam = unlock.examQuestionCount > 0;
  const examPass = Math.ceil(unlock.examQuestionCount * 0.8);
  const finalProject = isSignedIn && lessonsDone && !isLocked
    ? (guidedProjectsForTrackLanguage(track.language)[0] ?? null)
    : null;
  return (
    <div
      className={`mt-2 flex flex-col items-center gap-3 rounded-2xl border-2 px-5 py-6 text-center ${
        hasExam && lessonsDone && !unlock.examPassed && !isLocked
          ? "border-[var(--accent-primary)] bg-[var(--accent-soft)]"
          : "border-dashed border-[var(--border-subtle)]"
      }`}
    >
      <OctopyBadge size={56} variant={isTrackDone ? "happy" : "coding"} className="rounded-xl" />
      <div className="space-y-1">
        <p className="font-display text-base font-semibold text-[var(--text-primary)]">
          {isTrackDone
            ? t("learning.path.endDoneTitle")
            : hasExam
              ? t("learning.exam.cardTitle")
              : t("learning.path.endTitle")}
        </p>
        <p className="max-w-[44ch] text-xs leading-relaxed text-[var(--text-secondary)]">
          {isTrackDone
            ? hasExam
              ? t("learning.exam.passedHint", {
                  score: unlock.examBestScore ?? unlock.examQuestionCount,
                  total: unlock.examQuestionCount,
                })
              : t("learning.path.endDoneHint")
            : !hasExam
              ? t("learning.path.endHint")
              : !isSignedIn
                ? t("learning.exam.cardGuest")
                : lessonsDone
                  ? t("learning.exam.cardReady", { count: unlock.examQuestionCount, pass: examPass })
                  : t("learning.exam.cardLocked", { total: totalCount, count: unlock.examQuestionCount })}
        </p>
        {hasExam && !unlock.examPassed && unlock.examBestScore !== null ? (
          <p className="codit-num text-xs text-[var(--text-muted)]">
            {t("learning.exam.lastScore", { score: unlock.examBestScore, total: unlock.examQuestionCount })}
          </p>
        ) : null}
      </div>
      {isSignedIn && hasExam && lessonsDone && !unlock.examPassed && !isLocked ? (
        <Link
          href={buildExamPath(track.slug)}
          className="inline-flex min-h-11 items-center justify-center rounded-md bg-[var(--accent-primary)] px-5 text-sm font-semibold text-[var(--accent-primary-fg)] transition-colors hover:bg-[var(--accent-primary-hover)]"
        >
          {unlock.examBestScore !== null ? t("learning.exam.retake") : t("learning.exam.start")}
        </Link>
      ) : null}
      {finalProject ? (
        <div className="flex flex-col items-center gap-1">
          <Link
            href={`/projetos?guiado=${finalProject.id}`}
            className="inline-flex min-h-11 items-center justify-center rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)]"
          >
            {t("studioPlus.guided.trackFinal", { title: finalProject.title })}
          </Link>
          <p className="max-w-[44ch] text-xs text-[var(--text-muted)]">
            {t("studioPlus.guided.trackFinalHint")}
          </p>
        </div>
      ) : null}
      {isSignedIn && isTrackDone && !track.classroom_id ? (
        <TrackCertificateAction trackId={track.id} />
      ) : null}
    </div>
  );
}
