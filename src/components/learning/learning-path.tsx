"use client";

import Link from "next/link";
import {
  useMemo,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from "react";
import { OctopyBadge } from "@/components/brand/octopy-badge";
import { TrackCertificateAction } from "@/components/learning/track-certificate-action";
import type { TranslationKey } from "@/modules/i18n/dictionaries/pt-br";
import { useI18n } from "@/modules/i18n/i18n-provider";
import { getLessonLanguageMeta } from "@/modules/learning/lesson-language-meta";
import type { TrackWithLessonsAndProgress } from "@/modules/learning/learning-service";

const SELECTED_TRACK_KEY = "codit:learning-path:track";

/** Deslocamento horizontal (px) de cada nó: zigue-zague suave do caminho. */
const PATH_OFFSETS = [0, 36, 56, 36, 0, -36, -56, -36] as const;

const DIFFICULTY_KEYS: Record<string, TranslationKey> = {
  beginner: "learning.levelBeginner",
  intermediate: "learning.levelIntermediate",
  advanced: "learning.levelAdvanced",
};

const STATUS_KEYS: Record<string, TranslationKey> = {
  completed: "learning.completedBadge",
  in_progress: "learning.inProgressBadge",
  not_started: "learning.availableBadge",
};

type NodeState = "completed" | "current" | "in_progress" | "not_started";

function subscribeToNothing(): () => void {
  return () => undefined;
}

/** `/trilhas?trilha=<slug>` (paleta de comandos) abre direto nessa trilha. */
function readRequestedTrackSlug(): string {
  return new URLSearchParams(window.location.search).get("trilha")?.trim() ?? "";
}

function readStoredTrackId(): string {
  try {
    return window.localStorage.getItem(SELECTED_TRACK_KEY) ?? "";
  } catch {
    return "";
  }
}

function lessonHref(slug: string): string {
  return `/trilhas/licao?slug=${encodeURIComponent(slug)}`;
}

function pickDefaultTrackId(
  tracks: readonly TrackWithLessonsAndProgress[],
  preferredTrackId: string | null,
): string | null {
  if (preferredTrackId && tracks.some((item) => item.track.id === preferredTrackId)) {
    return preferredTrackId;
  }
  const started = tracks.find(
    (item) => item.completedCount > 0 && item.completedCount < item.totalCount,
  );
  return (started ?? tracks[0])?.track.id ?? null;
}

function NodeIcon({
  state,
  isLast,
  position,
}: {
  state: NodeState;
  isLast: boolean;
  position: number;
}) {
  const common = {
    width: 22,
    height: 22,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2.6,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  if (state === "completed") {
    return (
      <svg {...common}>
        <path d="M20 6 9 17l-5-5" />
      </svg>
    );
  }
  if (isLast) {
    return (
      <svg {...common}>
        <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
        <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
        <path d="M4 22h16" />
        <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
        <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
        <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
      </svg>
    );
  }
  if (state === "current" || state === "in_progress") {
    return (
      <svg {...common} fill="currentColor" strokeWidth={1.5}>
        <path d="M12 2.5l2.9 5.9 6.5.95-4.7 4.6 1.1 6.45L12 17.35 6.2 20.4l1.1-6.45-4.7-4.6 6.5-.95z" />
      </svg>
    );
  }
  // Lição ainda não feita: o número mostra a ordem do caminho (UX-11).
  return (
    <span aria-hidden="true" className="codit-num text-lg font-bold">
      {position}
    </span>
  );
}

export function LearningPath({
  tracks,
  isSignedIn,
  preferredTrackId,
}: {
  tracks: readonly TrackWithLessonsAndProgress[];
  isSignedIn: boolean;
  /** Trilha da última lição em andamento (cartão "continuar"). */
  preferredTrackId: string | null;
}) {
  const { t } = useI18n();
  const [chosenId, setChosenId] = useState<string | null>(null);

  // A escolha do aluno fica salva no aparelho; sem escolha, abre onde ele parou.
  const storedId = useSyncExternalStore(subscribeToNothing, readStoredTrackId, () => "");
  const requestedSlug = useSyncExternalStore(
    subscribeToNothing,
    readRequestedTrackSlug,
    () => "",
  );
  const requestedId =
    tracks.find((item) => item.track.slug === requestedSlug)?.track.id ?? "";
  const selectedId =
    chosenId ??
    pickDefaultTrackId(tracks, requestedId || storedId || preferredTrackId);

  function selectTrack(trackId: string) {
    setChosenId(trackId);
    try {
      window.localStorage.setItem(SELECTED_TRACK_KEY, trackId);
    } catch {
      // Sem armazenamento: a escolha vale só nesta visita.
    }
  }

  const selected =
    tracks.find((item) => item.track.id === selectedId) ?? tracks[0] ?? null;

  const currentIndex = useMemo(() => {
    if (!selected) return -1;
    const inProgress = selected.lessons.findIndex(
      (entry) => entry.status === "in_progress",
    );
    if (inProgress >= 0) return inProgress;
    return selected.lessons.findIndex((entry) => entry.status !== "completed");
  }, [selected]);

  if (!selected) return null;

  const nextLesson = selected.lessons[currentIndex] ?? selected.lessons[0];
  const isTrackDone =
    selected.totalCount > 0 && selected.completedCount === selected.totalCount;
  const ctaLabel = isTrackDone
    ? t("learning.reviewTrack")
    : selected.completedCount > 0
      ? t("learning.continueTrack")
      : t("learning.startTrack");
  const difficultyKey = DIFFICULTY_KEYS[selected.track.difficulty];

  return (
    <div className="space-y-6">
      {/* Seletor de trilhas: alterna o caminho exibido */}
      <div
        role="group"
        aria-label={t("learning.path.switcherLabel")}
        className="-mx-4 flex snap-x scroll-px-4 gap-2 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:scroll-px-6 sm:px-6 lg:mx-0 lg:flex-wrap lg:px-0"
      >
        {tracks.map((item) => {
          const active = item.track.id === selected.track.id;
          const language = getLessonLanguageMeta(item.track.language);
          return (
            <button
              key={item.track.id}
              type="button"
              aria-pressed={active}
              onClick={() => selectTrack(item.track.id)}
              className={`flex min-h-12 shrink-0 snap-start items-center gap-2.5 rounded-xl border-2 px-3 py-1.5 text-left transition-colors ${
                active
                  ? "border-[var(--accent-primary)] bg-[var(--accent-soft)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]"
              }`}
            >
              <span
                className={`inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-1.5 font-mono text-[11px] font-bold ${
                  active
                    ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                    : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                }`}
              >
                {language.short}
              </span>
              <span className="min-w-0">
                <span className="block max-w-[14rem] text-sm font-semibold leading-snug text-[var(--text-primary)]">
                  {item.track.title}
                </span>
                <span className="codit-num block text-xs text-[var(--text-secondary)]">
                  {DIFFICULTY_KEYS[item.track.difficulty]
                    ? `${t(DIFFICULTY_KEYS[item.track.difficulty]!)} · `
                    : ""}
                  {t("learning.path.lessonsCount", {
                    done: item.completedCount,
                    total: item.totalCount,
                  })}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="mx-auto w-full max-w-xl">
        {/* Faixa da trilha atual */}
        <section
          aria-labelledby="codit-path-track-title"
          className="flex items-stretch overflow-hidden rounded-2xl border-b-4 border-[var(--accent-primary-hover)] bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
        >
          <div className="min-w-0 flex-1 space-y-2.5 px-5 py-4">
            <div className="space-y-0.5">
              <h2
                id="codit-path-track-title"
                className="font-display text-xl font-bold leading-tight tracking-[-0.02em] [text-wrap:balance]"
              >
                {selected.track.title}
              </h2>
              <p className="text-xs font-medium opacity-80">
                {difficultyKey ? `${t(difficultyKey)} · ` : ""}
                {t("learning.trackMeta", {
                  lessons: selected.totalCount,
                  minutes: selected.track.estimated_minutes,
                  xp: selected.totalXpAvailable,
                })}
              </p>
            </div>
            <div
              role="progressbar"
              aria-valuenow={selected.percentComplete}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={t("learning.path.progressLabel", { title: selected.track.title })}
              className="h-2.5 w-full overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--accent-primary-fg)_18%,transparent)]"
            >
              <div
                className="h-full rounded-full bg-[var(--accent-primary-fg)] transition-[width] duration-500 ease-out"
                style={{ width: `${selected.percentComplete}%` }}
              />
            </div>
          </div>
          {nextLesson ? (
            <Link
              href={lessonHref(nextLesson.lesson.slug)}
              className="flex w-24 shrink-0 flex-col items-center justify-center gap-1 border-l-2 border-[color-mix(in_srgb,var(--accent-primary-fg)_16%,transparent)] px-2 text-center text-xs font-bold transition-colors hover:bg-[var(--accent-primary-hover)] sm:w-28"
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86A1 1 0 0 0 8 5.14Z" />
              </svg>
              {ctaLabel}
            </Link>
          ) : null}
        </section>

        {selected.track.description ? (
          <p className="mt-3 px-1 text-sm leading-relaxed text-[var(--text-secondary)]">
            {selected.track.description}
          </p>
        ) : null}

        {/* Caminho de lições em zigue-zague */}
        <ol className="relative mt-8 pb-2" aria-label={t("learning.path.lessonsLabel")}>
          {selected.lessons.map((entry, index) => {
            const isLast = index === selected.lessons.length - 1;
            const state: NodeState =
              entry.status === "completed"
                ? "completed"
                : index === currentIndex
                  ? "current"
                  : entry.status === "in_progress"
                    ? "in_progress"
                    : "not_started";
            const offset = PATH_OFFSETS[index % PATH_OFFSETS.length] ?? 0;
            const labelOnLeft = offset > 0;
            const nodeStyle = {
              transform: `translateX(calc(-50% + ${offset}px))`,
            } as CSSProperties;
            const labelStyle = (
              labelOnLeft
                ? { right: `calc(50% - ${offset}px + 52px)`, textAlign: "right" }
                : { left: `calc(50% + ${offset}px + 52px)` }
            ) as CSSProperties;
            const statusLabel =
              state === "current"
                ? t("learning.nextLesson")
                : t(STATUS_KEYS[entry.status] ?? "learning.availableBadge");
            // Só feita, atual e em andamento ganham texto; o resto mostra só o XP.
            const visibleStatus = state === "not_started" ? null : statusLabel;

            return (
              <li
                key={entry.lesson.id}
                className="codit-path-row relative h-20"
                style={{ "--i": index } as CSSProperties}
              >
                <div className="absolute left-1/2 top-2" style={nodeStyle}>
                  <Link
                    href={lessonHref(entry.lesson.slug)}
                    data-state={state}
                    aria-label={`${index + 1}. ${entry.lesson.title} · ${statusLabel}`}
                    aria-current={state === "current" ? "step" : undefined}
                    className="codit-path-node"
                  >
                    <NodeIcon state={state} isLast={isLast} position={index + 1} />
                  </Link>
                </div>
                <div
                  className="absolute top-3 w-[min(42%,13rem)] space-y-0.5"
                  style={labelStyle}
                >
                  <p
                    className={`line-clamp-2 text-sm font-semibold leading-snug ${
                      state === "not_started"
                        ? "text-[var(--text-secondary)]"
                        : "text-[var(--text-primary)]"
                    }`}
                  >
                    {entry.lesson.title}
                  </p>
                  <p
                    className={`codit-num text-xs ${
                      state === "current"
                        ? "font-semibold text-[var(--accent-primary)]"
                        : "text-[var(--text-secondary)]"
                    }`}
                  >
                    +{entry.lesson.xp_reward} XP{visibleStatus ? ` · ${visibleStatus}` : ""}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>

        {/* Fim do caminho: Octopy e certificado */}
        <div className="mt-2 flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-[var(--border-subtle)] px-5 py-6 text-center">
          <OctopyBadge size={56} variant={isTrackDone ? "happy" : "coding"} className="rounded-xl" />
          <div className="space-y-1">
            <p className="font-display text-base font-semibold text-[var(--text-primary)]">
              {isTrackDone ? t("learning.path.endDoneTitle") : t("learning.path.endTitle")}
            </p>
            <p className="max-w-[40ch] text-xs leading-relaxed text-[var(--text-secondary)]">
              {isTrackDone ? t("learning.path.endDoneHint") : t("learning.path.endHint")}
            </p>
          </div>
          {isSignedIn && isTrackDone && !selected.track.classroom_id ? (
            <TrackCertificateAction trackId={selected.track.id} />
          ) : null}
        </div>
      </div>
    </div>
  );
}
