"use client";

import Link from "next/link";
import {
  getLessonLanguageMeta,
  LESSON_LANGUAGES,
  type LessonLanguage,
} from "@/modules/learning/lesson-language-meta";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { OctopyBadge } from "@/components/brand/octopy-badge";
import { ContinueLearningCard } from "@/components/home/hero-workbench";
import { CodeDuelPanel } from "@/components/learning/code-duel-panel";
import { ConceptMasteryPanel } from "@/components/learning/concept-mastery-panel";
import { LearningAnalyticsDrawer } from "@/components/learning/learning-analytics-drawer";
import { TrackCertificateAction } from "@/components/learning/track-certificate-action";
import {
  QuickPracticeModal,
  type QuickPracticeTarget,
} from "@/components/learning/quick-practice-modal";
import { FirstStepsCard } from "@/components/onboarding/first-steps-card";
import { UserAvatar } from "@/components/social/user-avatar";
import { EmptyStateCard } from "@/components/ui/empty-state-card";
import { SkeletonList } from "@/components/ui/skeleton";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useAuth } from "@/modules/auth/auth-provider";
import type { TranslationKey } from "@/modules/i18n/dictionaries/pt-br";
import { useI18n } from "@/modules/i18n/i18n-provider";
import { getBadgeMeta } from "@/modules/learning/learning-schemas";
import { pickStuckLessons } from "@/modules/roadmap/practice";
import { getMyStreakFreezes } from "@/modules/roadmap/roadmap-service";
import type {
  FriendsWeeklyXpRankingRow,
  LearningAnalyticsSummaryRpcResult,
  LessonReviewRow,
  TrackDifficulty,
} from "@/lib/supabase/database.types";
import {
  getFriendsWeeklyXpRanking,
  getLearningAnalyticsSummary,
  LearningServiceError,
  listPublishedTracksWithProgress,
  pickContinueLearningTarget,
  type TrackWithLessonsAndProgress,
} from "@/modules/learning/learning-service";
import {
  buildDueReviewQueue,
  getDailyChallenge,
  listUserLessonReviews,
  type DailyChallengeBundle,
} from "@/modules/learning/review-service";
import { formatNextReviewLabel } from "@/modules/learning/spaced-repetition";

const DIFFICULTY_KEYS: Record<string, TranslationKey> = {
  beginner: "learning.levelBeginner",
  intermediate: "learning.levelIntermediate",
  advanced: "learning.levelAdvanced",
};

const STATUS_META = {
  completed: {
    labelKey: "learning.completedBadge" as TranslationKey,
    className:
      "border-[var(--status-success)]/35 bg-[var(--status-success)]/10 text-[var(--status-success)]",
  },
  in_progress: {
    labelKey: "learning.inProgressBadge" as TranslationKey,
    className:
      "border-[var(--accent-primary)]/40 bg-[var(--accent-soft)] text-[var(--accent-primary)]",
  },
  not_started: {
    labelKey: "learning.availableBadge" as TranslationKey,
    className:
      "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]",
  },
} as const;

/** Destaca o duelo vindo da notificação (`/trilhas?duelo=<id>`). */
function DuelPanelFromQuery({ userId }: { userId: string }) {
  const searchParams = useSearchParams();
  return (
    <CodeDuelPanel userId={userId} highlightId={searchParams.get("duelo")?.trim() || null} />
  );
}

export function TracksOverview() {
  const {
    user,
    profile,
    isLoading: isAuthLoading,
    isConfigured,
    refreshProfile,
  } = useAuth();
  const { locale, t } = useI18n();
  const [tracks, setTracks] = useState<TrackWithLessonsAndProgress[]>([]);
  const [friendsRanking, setFriendsRanking] = useState<
    FriendsWeeklyXpRankingRow[]
  >([]);
  const [reviews, setReviews] = useState<LessonReviewRow[]>([]);
  const [dailyChallenge, setDailyChallenge] =
    useState<DailyChallengeBundle | null>(null);
  const [practiceTarget, setPracticeTarget] =
    useState<QuickPracticeTarget | null>(null);
  const [analytics, setAnalytics] =
    useState<LearningAnalyticsSummaryRpcResult | null>(null);
  const [analyticsDrawerOpen, setAnalyticsDrawerOpen] = useState(false);
  const [difficultyFilter, setDifficultyFilter] = useState<
    "all" | TrackDifficulty
  >("all");
  const [languageFilter, setLanguageFilter] = useState<"all" | LessonLanguage>(
    "all",
  );
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [migrationMissing, setMigrationMissing] = useState(false);
  const [streakFreezes, setStreakFreezes] = useState<number | null>(null);

  const userId = user?.id ?? null;

  useEffect(() => {
    const client = getSupabaseClient();
    if (!userId || !client) return;
    let cancelled = false;
    getMyStreakFreezes(userId, client)
      .then((value) => {
        if (!cancelled) setStreakFreezes(value.available);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [userId]);

  useEffect(() => {
    if (!isConfigured || isAuthLoading) {
      return;
    }

    let cancelled = false;

    async function load() {
      const client = getSupabaseClient();
      if (!client) {
        if (!cancelled) {
          setLoading(false);
        }
        return;
      }

      setLoading(true);
      try {
        const [
          result,
          analyticsData,
          rankingData,
          reviewsData,
          dailyChallengeData,
        ] = await Promise.all([
          listPublishedTracksWithProgress(userId, client),
          userId ? getLearningAnalyticsSummary(client) : Promise.resolve(null),
          userId ? getFriendsWeeklyXpRanking(client) : Promise.resolve([]),
          userId ? listUserLessonReviews(userId, client) : Promise.resolve([]),
          userId ? getDailyChallenge(client) : Promise.resolve(null),
        ]);
        if (cancelled) return;
        setTracks(result);
        setAnalytics(analyticsData);
        setFriendsRanking(rankingData);
        setReviews(reviewsData);
        setDailyChallenge(dailyChallengeData);
        setErrorMessage(null);
        setMigrationMissing(false);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof LearningServiceError) {
          setMigrationMissing(err.isMigrationMissing);
        }
        setErrorMessage(
          err instanceof Error
            ? err.message
            : t("learning.loadError"),
        );
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [isAuthLoading, isConfigured, userId, t]);

  const reloadRetentionWidgets = useCallback(async () => {
    if (!userId) {
      return;
    }
    const client = getSupabaseClient();
    if (!client) {
      return;
    }
    const [reviewsData, dailyChallengeData] = await Promise.all([
      listUserLessonReviews(userId, client),
      getDailyChallenge(client),
    ]);
    setReviews(reviewsData);
    setDailyChallenge(dailyChallengeData);
    await refreshProfile();
  }, [refreshProfile, userId]);

  const dueReviews = useMemo(
    () => buildDueReviewQueue(reviews, tracks),
    [reviews, tracks],
  );

  const totalCompletedLessons = tracks.reduce(
    (sum, item) => sum + item.completedCount,
    0,
  );
  const continueTarget = useMemo(
    () => pickContinueLearningTarget(tracks),
    [tracks],
  );
  const filteredTracks = useMemo(() => {
    return tracks
      .filter((item) => {
        if (languageFilter === "all") return true;
        return item.track.language.toLowerCase() === languageFilter;
      })
      .map((item) => {
        if (difficultyFilter === "all") {
          return item;
        }
        const matchingLessons = item.lessons.filter(
          (entry) => entry.lesson.difficulty === difficultyFilter,
        );
        return {
          ...item,
          lessons: matchingLessons,
        };
      })
      .filter((item) => item.lessons.length > 0);
  }, [difficultyFilter, languageFilter, tracks]);

  const difficultyLabel = (value: string): string | null => {
    const key = DIFFICULTY_KEYS[value];
    return key ? t(key) : null;
  };
  const stuckLessons = useMemo(() => pickStuckLessons(tracks, 3), [tracks]);
  const xpTotal = profile?.xp_total ?? 0;
  const currentStreak = profile?.current_streak ?? 0;
  const badges = profile?.badges ?? [];

  return (
    <main className="flex w-full flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      {/* Cabeçalho aberto */}
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
        <div className="min-w-0 space-y-1">
          <h1 className="font-display text-xl font-semibold tracking-[-0.025em] text-[var(--text-primary)] md:text-2xl">
            {t("learning.title")}
          </h1>
          <p className="max-w-[64ch] text-sm leading-relaxed text-[var(--text-secondary)]">
            {t("learning.subtitle")}
          </p>
          {locale === "en" ? (
            <p className="text-xs text-[var(--text-muted)]">
              {t("learning.dbContentNotice")}
            </p>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/turmas"
            className="inline-flex min-h-9 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-1.5 font-mono text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]"
          >
            {t("classroom.link")}
          </Link>
          <Link
            href="/projetos"
            className="inline-flex min-h-9 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-1.5 font-mono text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]"
          >
            {t("command.action.newProject")}
          </Link>
        </div>
      </header>

      {/* Faixa de gamificação do aluno */}
      {user ? (
        <section
          aria-label={t("learning.stats.label")}
          className="space-y-3"
        >
          <div className="grid grid-cols-2 divide-y divide-[var(--border-subtle)] overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="px-4 py-3">
              <p className="text-xs text-[var(--text-muted)]">
                {t("learning.stats.xp")}
              </p>
              <p className="mt-1 font-mono text-lg font-semibold tracking-tight text-[var(--text-primary)]">
                {xpTotal} XP
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="text-xs text-[var(--text-muted)]">
                {t("learning.stats.streak")}
              </p>
              <p className="mt-1 font-mono text-lg font-semibold tracking-tight text-[var(--text-primary)]">
                {t(currentStreak === 1 ? "learning.stats.dayOne" : "learning.stats.dayMany", {
                  count: currentStreak,
                })}
              </p>
              {streakFreezes !== null ? (
                <p
                  className="mt-0.5 text-[11px] text-[var(--text-muted)]"
                  title={t("learning.freeze.hint")}
                >
                  {streakFreezes === 0
                    ? t("learning.freeze.none")
                    : t(streakFreezes === 1 ? "learning.freeze.one" : "learning.freeze.many", {
                        count: streakFreezes,
                      })}
                </p>
              ) : null}
            </div>
            <div className="px-4 py-3">
              <p className="text-xs text-[var(--text-muted)]">
                {t("learning.stats.completed")}
              </p>
              <p className="mt-1 font-mono text-lg font-semibold tracking-tight text-[var(--text-primary)]">
                {totalCompletedLessons}
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="text-xs text-[var(--text-muted)]">
                {t("learning.stats.badges")}
              </p>
              <p className="mt-1 font-mono text-lg font-semibold tracking-tight text-[var(--text-primary)]">
                {badges.length}
              </p>
            </div>
          </div>

          {badges.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              {badges.map((badgeId) => {
                const meta = getBadgeMeta(badgeId);
                return (
                  <span
                    key={badgeId}
                    title={meta.description}
                    className="inline-flex items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono text-xs text-[var(--text-secondary)]"
                  >
                    {meta.label}
                  </span>
                );
              })}
            </div>
          ) : null}
        </section>
      ) : !isAuthLoading ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="flex min-w-0 items-center gap-3">
            <OctopyBadge
              size={32}
              variant="coding"
              className="shrink-0 rounded-md"
            />
            <p className="text-xs leading-relaxed text-[var(--text-secondary)] sm:text-sm">
              Entre na sua conta para salvar progresso, acumular XP, manter sua
              sequência diária e desbloquear badges no perfil.
            </p>
          </div>
          <Link
            href="/auth"
            className="inline-flex min-h-9 shrink-0 items-center justify-center rounded-md bg-[var(--accent-primary)] px-4 py-1.5 text-xs font-semibold text-[var(--accent-primary-fg)] transition-colors hover:bg-[var(--accent-primary-hover)]"
          >
            Entrar para salvar XP
          </Link>
        </div>
      ) : null}

      {continueTarget ? (
        <ContinueLearningCard target={continueTarget} />
      ) : (
        <FirstStepsCard completedLessonsCount={totalCompletedLessons} />
      )}

      {stuckLessons.length > 0 ? (
        <section
          aria-labelledby="codit-stuck-title"
          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
        >
          <h2
            id="codit-stuck-title"
            className="font-display text-sm font-semibold text-[var(--text-primary)]"
          >
            {t("learning.stuck.title")}
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            {t("learning.stuck.subtitle")}
          </p>
          <ul className="codit-stagger mt-3 grid gap-2 sm:grid-cols-3">
            {stuckLessons.map((item, index) => (
              <li key={item.id} style={{ "--i": index } as React.CSSProperties}>
                <Link
                  href={`/trilhas/licao?slug=${encodeURIComponent(item.slug)}`}
                  className="block h-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 transition-colors hover:border-[var(--accent-primary)]"
                >
                  <span className="block truncate text-sm font-semibold text-[var(--text-primary)]">
                    {item.title}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-[var(--text-muted)]">
                    {item.trackTitle} ·{" "}
                    <span className="codit-num">
                      {t(item.attempts === 1 ? "learning.stuck.attemptOne" : "learning.stuck.attemptMany", {
                        count: item.attempts,
                      })}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {user && totalCompletedLessons > 0 ? (
        <ConceptMasteryPanel refreshKey={totalCompletedLessons} />
      ) : null}

      {user && (dailyChallenge || dueReviews.length > 0) ? (
        <section
          aria-label={t("learning.practice.label")}
          className="grid grid-cols-1 gap-4 lg:grid-cols-2"
        >
          {/* Desafio diário */}
          {dailyChallenge ? (
            <div className="flex flex-col justify-between gap-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-base font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
                    {t("learning.dailyChallenge")}
                  </h2>
                  <div className="flex items-center gap-1.5 font-mono text-[11px]">
                    <span className="rounded-md border border-[var(--accent-primary)]/40 bg-[var(--accent-soft)] px-2 py-0.5 font-medium text-[var(--accent-primary)]">
                      +{dailyChallenge.xpBonus} XP
                    </span>
                    <span
                      className={`rounded-md border px-2 py-0.5 font-medium ${
                        dailyChallenge.completedToday
                          ? "border-[var(--status-success)]/35 bg-[var(--status-success)]/10 text-[var(--status-success)]"
                          : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                      }`}
                    >
                      {dailyChallenge.completedToday
                        ? t("learning.dailyChallengeCompleted")
                        : t("learning.dailyChallengeAvailable")}
                    </span>
                  </div>
                </div>
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  {dailyChallenge.lesson.title}
                </p>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  {dailyChallenge.lesson.summary ||
                    t("learning.dailyChallengeFallback")}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
                <span className="font-mono text-xs text-[var(--text-muted)]">
                  {dailyChallenge.trackTitle} ·{" "}
                  {getLessonLanguageMeta(dailyChallenge.lesson.language).label}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setPracticeTarget({
                      mode: "daily_challenge",
                      lesson: dailyChallenge.lesson,
                      trackTitle: dailyChallenge.trackTitle,
                      xpBonus: dailyChallenge.xpBonus,
                      completedToday: dailyChallenge.completedToday,
                    })
                  }
                  className="inline-flex min-h-8 items-center justify-center rounded-md bg-[var(--accent-primary)] px-3.5 py-1 font-mono text-xs font-semibold text-[var(--accent-primary-fg)] transition-colors hover:bg-[var(--accent-primary-hover)]"
                >
                  {dailyChallenge.completedToday
                    ? t("learning.dailyChallengeAgain")
                    : t("learning.dailyChallengeAction")}
                </button>
              </div>
            </div>
          ) : null}

          {/* Fila Revisar hoje */}
          <div className="flex flex-col justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-base font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
                  {t("learning.reviewToday")}
                </h2>
                <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--text-primary)]">
                  {dueReviews.length}{" "}
                  {dueReviews.length === 1 ? "pendente" : "pendentes"}
                </span>
              </div>

              {dueReviews.length === 0 ? (
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  {t("learning.reviewEmptyDetail")}
                </p>
              ) : (
                <ul className="divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
                  {dueReviews.slice(0, 4).map((item) => (
                    <li
                      key={item.review.lesson_id}
                      className="flex items-center justify-between gap-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-[var(--text-primary)] sm:text-sm">
                          {item.lesson.title}
                        </p>
                        <p className="font-mono text-[11px] text-[var(--text-muted)]">
                          {formatNextReviewLabel(item.review.next_review_at)} ·{" "}
                          intervalo {item.review.interval_days}d
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setPracticeTarget({
                            mode: "review",
                            lesson: item.lesson,
                            trackTitle: item.trackTitle,
                          })
                        }
                        className="inline-flex min-h-8 shrink-0 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1 font-mono text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)]"
                      >
                        Revisar
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {dueReviews.length > 4 ? (
              <p className="font-mono text-[11px] text-[var(--text-muted)]">
                {t("learning.reviewMore", { count: dueReviews.length - 4 })}
              </p>
            ) : null}
          </div>
        </section>
      ) : null}

      {userId ? (
        <Suspense fallback={<CodeDuelPanel userId={userId} />}>
          <DuelPanelFromQuery userId={userId} />
        </Suspense>
      ) : null}

      {user && friendsRanking.length > 0 ? (
        <section
          aria-labelledby="codit-friends-weekly-ranking-title"
          className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3.5 sm:px-5">
            <div className="min-w-0 space-y-0.5">
              <h2
                id="codit-friends-weekly-ranking-title"
                className="font-display text-base font-semibold tracking-[-0.015em] text-[var(--text-primary)]"
              >
                Ranking semanal entre amigos
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                XP conquistado nos últimos 7 dias apenas entre você e seus
                amigos aceitos.
              </p>
            </div>
            <Link
              href="/comunidade"
              className="font-mono text-xs text-[var(--text-secondary)] underline-offset-4 transition-colors hover:text-[var(--text-primary)] hover:underline"
            >
              Gerenciar amigos
            </Link>
          </div>

          <ol className="divide-y divide-[var(--border-subtle)]">
            {friendsRanking.map((row) => (
              <li
                key={row.user_id}
                className={`flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5 ${
                  row.is_self ? "bg-[var(--accent-soft)]/50" : ""
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] font-mono text-xs font-semibold text-[var(--text-primary)]">
                    {row.rank_position}
                  </span>
                  <UserAvatar
                    name={row.full_name}
                    username={row.username}
                    avatarUrl={row.avatar_url}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Link
                        href={`/comunidade/perfil?u=${encodeURIComponent(row.username)}`}
                        className="truncate text-sm font-medium text-[var(--text-primary)] hover:underline"
                      >
                        {row.full_name}
                      </Link>
                      {row.is_self ? (
                        <span className="rounded-md border border-[var(--accent-primary)]/40 bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--accent-primary)]">
                          Você
                        </span>
                      ) : null}
                    </div>
                    <p className="truncate font-mono text-[11px] text-[var(--text-muted)]">
                      @{row.username} · {row.current_streak}{" "}
                      {row.current_streak === 1 ? "dia" : "dias"} de sequência
                    </p>
                  </div>
                </div>

                <div className="shrink-0 text-right font-mono">
                  <p className="text-xs font-semibold text-[var(--text-primary)]">
                    +{row.weekly_xp} XP
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {row.xp_total} total
                  </p>
                </div>
              </li>
            ))}
          </ol>

          {friendsRanking.length === 1 ? (
            <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)]/30 px-4 py-2.5 text-xs text-[var(--text-secondary)] sm:px-5">
              Adicione colegas na{" "}
              <Link
                href="/comunidade"
                className="font-medium text-[var(--accent-primary)] hover:underline"
              >
                Comunidade
              </Link>{" "}
              para comparar seu progresso semanal.
            </div>
          ) : null}
        </section>
      ) : null}

      {!isConfigured ? (
        <EmptyStateCard
          title="Supabase não configurado"
          description="Configure as variáveis do Supabase em .env.local para carregar o catálogo de trilhas."
        />
      ) : loading ? (
        <SkeletonList count={3} label={t("learning.loadingTracks")} />
      ) : migrationMissing ? (
        <div
          role="alert"
          className="space-y-2 rounded-lg border border-[var(--accent-primary)]/40 bg-[var(--accent-soft)] p-5 text-xs leading-relaxed text-[var(--text-primary)] sm:text-sm"
        >
          <p className="font-semibold">
            Migração das trilhas pendente no Supabase
          </p>
          <p className="text-[var(--text-secondary)]">
            Execute o arquivo{" "}
            <code className="font-mono text-xs text-[var(--text-primary)]">
              supabase/migrations/20261126000002_add_learning_mvp_and_gamification.sql
            </code>{" "}
            no SQL Editor do Supabase para criar as tabelas de trilhas, lições e
            gamificação.
          </p>
        </div>
      ) : errorMessage ? (
        <EmptyStateCard
          title={t("learning.loadError")}
          description={errorMessage}
          action={{
            label: t("common.retry"),
            onClick: () => window.location.reload(),
          }}
        />
      ) : tracks.length === 0 ? (
        <EmptyStateCard
          title={t("learning.noTracksTitle")}
          description={t("learning.noTracksDetail")}
        />
      ) : (
        <div className="space-y-6">
          {/* Filtros de nível e linguagem */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div
              role="group"
              aria-label={t("learning.filterLevelLabel")}
              className="flex flex-wrap items-center gap-1.5"
            >
              {(
                [
                  { id: "all", label: t("learning.filterAllLevels") },
                  { id: "beginner", label: t("learning.levelBeginner") },
                  { id: "intermediate", label: t("learning.levelIntermediate") },
                ] as const
              ).map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setDifficultyFilter(option.id)}
                  className={`min-h-8 rounded-md border px-3 py-1 font-mono text-xs font-medium transition-colors ${
                    difficultyFilter === option.id
                      ? "border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="codit-tracks-language-filter" className="sr-only">
                Filtrar trilha por linguagem
              </label>
              <select
                id="codit-tracks-language-filter"
                value={languageFilter}
                onChange={(event) =>
                  setLanguageFilter(
                    event.target.value as "all" | LessonLanguage,
                  )
                }
                className="min-h-8 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
              >
                <option value="all">{t("learning.filterAllLanguages")}</option>
                {LESSON_LANGUAGES.map((language) => (
                  <option key={language} value={language}>
                    {getLessonLanguageMeta(language).label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filteredTracks.length === 0 ? (
            <EmptyStateCard
              title={t("learning.emptyTracks")}
              description={t("learning.emptyTracksDetail")}
              action={{
                label: t("learning.clearFilters"),
                onClick: () => {
                  setDifficultyFilter("all");
                  setLanguageFilter("all");
                },
              }}
            />
          ) : (
            filteredTracks.map((item) => {
              const nextLesson =
                item.lessons.find((entry) => entry.status !== "completed") ??
                item.lessons[0];

              return (
                <section
                  key={item.track.id}
                  aria-labelledby={`track-${item.track.slug}`}
                  className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                >
                  <div className="space-y-4 p-4 sm:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                          <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)]">
                            {difficultyLabel(item.track.difficulty) ??
                              item.track.difficulty}
                          </span>
                          <span className="text-[var(--text-secondary)]">
                            {t("learning.trackMeta", {
                              lessons: item.totalCount,
                              minutes: item.track.estimated_minutes,
                              xp: item.totalXpAvailable,
                            })}
                          </span>
                        </div>

                        <h2
                          id={`track-${item.track.slug}`}
                          className="font-display text-lg font-semibold tracking-[-0.02em] text-[var(--text-primary)] sm:text-xl"
                        >
                          {item.track.title}
                        </h2>
                        <p className="max-w-[65ch] text-sm leading-relaxed text-[var(--text-secondary)]">
                          {item.track.description}
                        </p>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {user &&
                      !item.track.classroom_id &&
                      item.totalCount > 0 &&
                      item.completedCount === item.totalCount ? (
                        <TrackCertificateAction trackId={item.track.id} />
                      ) : null}
                      {nextLesson ? (
                        <Link
                          href={`/trilhas/licao?slug=${encodeURIComponent(nextLesson.lesson.slug)}`}
                          className="inline-flex min-h-9 shrink-0 items-center justify-center rounded-md bg-[var(--accent-primary)] px-4 py-1.5 text-xs font-semibold text-[var(--accent-primary-fg)] transition-colors hover:bg-[var(--accent-primary-hover)] sm:text-sm"
                        >
                          {item.completedCount > 0 &&
                          item.completedCount < item.totalCount
                            ? t("learning.continueTrack")
                            : item.completedCount === item.totalCount &&
                                item.totalCount > 0
                              ? t("learning.reviewTrack")
                              : t("learning.startTrack")}
                        </Link>
                      ) : null}
                      </div>
                    </div>

                    {/* Barra de progresso da trilha */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 font-mono text-xs">
                        <span className="text-[var(--text-secondary)]">
                          Progresso da trilha
                        </span>
                        <span className="font-medium text-[var(--text-primary)]">
                          {item.completedCount}/{item.totalCount} (
                          {item.percentComplete}%)
                        </span>
                      </div>
                      <div
                        role="progressbar"
                        aria-valuenow={item.percentComplete}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`Progresso em ${item.track.title}`}
                        className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]"
                      >
                        <div
                          className="h-full rounded-full bg-[var(--accent-primary)] transition-all duration-200"
                          style={{ width: `${item.percentComplete}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Lista contínua de lições */}
                  <ol className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
                    {item.lessons.map((entry, idx) => {
                      const statusMeta = STATUS_META[entry.status];
                      return (
                        <li key={entry.lesson.id}>
                          <Link
                            href={`/trilhas/licao?slug=${encodeURIComponent(entry.lesson.slug)}`}
                            className="group flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-[var(--bg-elevated)]/40 sm:px-5"
                          >
                            <div className="flex min-w-0 items-start gap-3">
                              <span
                                className={`mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border font-mono text-xs font-medium ${
                                  entry.status === "completed"
                                    ? "border-[var(--status-success)]/35 bg-[var(--status-success)]/10 text-[var(--status-success)]"
                                    : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                                }`}
                              >
                                {String(idx + 1).padStart(2, "0")}
                              </span>
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-[var(--text-primary)] transition-colors group-hover:text-[var(--accent-primary)]">
                                  {entry.lesson.title}
                                </p>
                                <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                                  {entry.lesson.summary}
                                </p>
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-2.5 pl-10 sm:pl-0">
                              <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                                {difficultyLabel(entry.lesson.difficulty) ??
                                  entry.lesson.difficulty}
                              </span>
                              <span className="font-mono text-xs text-[var(--text-secondary)]">
                                +{entry.lesson.xp_reward} XP
                              </span>
                              <span
                                className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium ${statusMeta.className}`}
                              >
                                {t(statusMeta.labelKey)}
                              </span>
                            </div>
                          </Link>
                        </li>
                      );
                    })}
                  </ol>
                </section>
              );
            })
          )}
        </div>
      )}

      {user && analytics ? (
        <section
          aria-labelledby="codit-learning-analytics-title"
          className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
            <div className="min-w-0 space-y-0.5">
              <h2
                id="codit-learning-analytics-title"
                className="font-display text-base font-semibold tracking-[-0.015em] text-[var(--text-primary)]"
              >
                Analytics de Aprendizado (TCC)
              </h2>
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                Tentativas, tempo de execução, dicas do Octopy e conclusão por
                lição.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md border border-[var(--accent-primary)]/35 bg-[var(--accent-soft)] px-2.5 py-1 font-mono text-xs font-medium text-[var(--accent-primary)]">
                {analytics.completion_rate_percent}% concluído
              </span>
              <button
                type="button"
                onClick={() => setAnalyticsDrawerOpen(true)}
                className="inline-flex min-h-8 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1 font-mono text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)]"
              >
                Ver funil por lição
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="px-4 py-3">
              <p className="text-xs text-[var(--text-muted)]">
                Tentativas
              </p>
              <p className="mt-1 font-mono text-lg font-semibold tracking-tight text-[var(--text-primary)]">
                {analytics.total_attempts}
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="text-xs text-[var(--text-muted)]">
                Aprovações
              </p>
              <p className="mt-1 font-mono text-lg font-semibold tracking-tight text-[var(--status-success)]">
                {analytics.passed_attempts}
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="text-xs text-[var(--text-muted)]">
                Tempo médio
              </p>
              <p className="mt-1 font-mono text-lg font-semibold tracking-tight text-[var(--text-primary)]">
                {analytics.avg_execution_ms}ms
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="text-xs text-[var(--text-muted)]">
                Maior dica Octopy
              </p>
              <p className="mt-1 font-mono text-lg font-semibold tracking-tight text-[var(--text-primary)]">
                Nível {analytics.max_hint_level_used}
              </p>
            </div>
          </div>
        </section>
      ) : null}
      {user ? (
        <LearningAnalyticsDrawer
          isOpen={analyticsDrawerOpen}
          onClose={() => setAnalyticsDrawerOpen(false)}
        />
      ) : null}
      <QuickPracticeModal
        target={practiceTarget}
        onClose={() => setPracticeTarget(null)}
        onCompleted={reloadRetentionWidgets}
      />
    </main>
  );
}
