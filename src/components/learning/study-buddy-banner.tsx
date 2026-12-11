"use client";

import Link from "next/link";
import { UserAvatar } from "@/components/social/user-avatar";
import type { StudyBuddyController } from "@/components/learning/use-study-buddy";
import { useI18n } from "@/modules/i18n/i18n-provider";
import { buildStudyLessonHref } from "@/modules/learning/study-session-service";

const DOT_TONE: Record<string, string> = {
  passed: "bg-[var(--status-success)]",
  running: "bg-[var(--accent-primary)] motion-safe:animate-pulse",
  typing: "bg-[var(--accent-primary)]",
  failing: "bg-[var(--status-warning)]",
  idle: "bg-[var(--text-muted)]",
  waiting: "bg-[var(--text-muted)]",
  offline: "bg-[var(--text-muted)]",
};

/** Parceiro do "Estudar junto" ao vivo, acima da lição. Sem disputa: só companhia. */
export function StudyBuddyBanner({
  study,
  lessonId,
}: {
  study: StudyBuddyController;
  lessonId: string;
}) {
  const { t } = useI18n();
  const { session, partnerView, error, ending } = study;

  if (error && !session) {
    return (
      <p role="status" className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-xs text-[var(--text-secondary)]">
        {error}
      </p>
    );
  }
  if (!session) return null;

  const partner = session.partner;
  const name = partner?.full_name?.trim() || (partner ? `@${partner.username}` : "");

  if (session.lesson_id !== lessonId && session.status !== "ended") {
    return (
      <p className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-xs text-[var(--text-secondary)]">
        {t("callPlus.study.otherLesson", { title: session.lesson_title })}
        <Link
          href={buildStudyLessonHref(session.lesson_slug, session.id)}
          className="inline-flex min-h-11 items-center font-semibold text-[var(--accent-primary-hover)] underline-offset-2 hover:underline"
        >
          {t("callPlus.study.openLesson")}
        </Link>
      </p>
    );
  }

  if (session.status === "ended") {
    return (
      <p role="status" className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-xs text-[var(--text-secondary)]">
        {t("callPlus.study.ended")}
      </p>
    );
  }

  const { label, passed, total } = partnerView;
  const statusText =
    label === "waiting"
      ? t("callPlus.study.status.waiting", { name })
      : label === "offline"
        ? t("callPlus.study.status.offline", { name })
        : t(`callPlus.study.status.${label}`);
  const showScore = (label !== "waiting" && label !== "offline") && total > 0;

  return (
    <section
      aria-labelledby="study-buddy-title"
      className="flex flex-wrap items-center gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3"
    >
      <UserAvatar
        name={partner?.full_name ?? partner?.username ?? "Codit"}
        username={partner?.username}
        avatarUrl={partner?.avatar_url ?? null}
        avatarPath={partner?.avatar_path ?? null}
        size="md"
        className="rounded-full"
      />
      <div className="min-w-0 flex-1">
        <h2 id="study-buddy-title" className="truncate text-sm font-semibold text-[var(--text-primary)]">
          {t("callPlus.study.bannerTitle", { name })}
        </h2>
        <p role="status" aria-live="polite" className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[var(--text-secondary)]">
          <span aria-hidden="true" className={`inline-block h-2 w-2 rounded-full ${DOT_TONE[label] ?? DOT_TONE.idle}`} />
          <span className={label === "passed" ? "font-semibold text-[var(--status-success)]" : undefined}>
            {statusText}
          </span>
          {showScore ? (
            <span className="font-mono tabular-nums text-[var(--text-muted)]">
              {t("callPlus.study.score", { passed, total })}
            </span>
          ) : null}
        </p>
      </div>
      <button
        type="button"
        onClick={() => void study.end()}
        disabled={ending}
        className="inline-flex min-h-11 items-center justify-center rounded-md border border-[var(--border-subtle)] px-3 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] disabled:opacity-60"
      >
        {ending ? t("callPlus.study.leaving") : t("callPlus.study.leave")}
      </button>
    </section>
  );
}
