"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSharedPomodoro } from "@/components/messaging/use-shared-pomodoro";
import { useDialogA11y } from "@/hooks/use-dialog-a11y";
import { useI18n } from "@/modules/i18n/i18n-provider";
import {
  buildStudyLessonHref,
  createStudySession,
} from "@/modules/learning/study-session-service";
import { listPublishedTracksWithProgress } from "@/modules/learning/learning-service";
import { sendProjectShareConversationMessage } from "@/modules/messaging/messaging-attachments-service";
import {
  formatPomodoroClock,
  type PomodoroPreset,
} from "@/modules/messaging/voice-call/shared-pomodoro";
import {
  buildStudioHref,
  decideCollabInviteOpen,
  runCodeTogether,
  type CodeTogetherFailure,
} from "@/modules/sandbox/collab/code-together";
import {
  inviteProjectCollaborator,
  listProjectCollaborators,
  listSharedWithMeProjects,
  respondProjectCollaboratorInvite,
} from "@/modules/sandbox/collab/collab-service";
import { listUserSandboxProjects } from "@/modules/sandbox/sandbox-project-service";
import { requireSupabaseClient } from "@/lib/supabase/client";
import type { SandboxProjectRow } from "@/lib/supabase/database.types";

const ERROR_KEY = {
  limit: "callPlus.code.error.limit",
  blocked: "callPlus.code.error.blocked",
  not_friends: "callPlus.code.error.notFriends",
  not_owner: "callPlus.code.error.notOwner",
  self: "callPlus.code.error.generic",
  generic: "callPlus.code.error.generic",
} as const satisfies Record<CodeTogetherFailure, `callPlus.code.error.${string}`>;

function DialogShell({
  title,
  hint,
  onClose,
  children,
}: {
  title: string;
  hint: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const panelRef = useRef<HTMLDivElement | null>(null);
  useDialogA11y({ open: true, containerRef: panelRef, onClose });
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="codit-safe-modal fixed inset-0 z-50 flex items-end justify-center bg-black/55 sm:items-center"
    >
      <div aria-hidden="true" onClick={onClose} className="fixed inset-0" />
      <div
        ref={panelRef}
        className="relative z-10 flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-t-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] sm:rounded-xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">{title}</h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">{hint}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("common.close")}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">{children}</div>
      </div>
    </div>
  );
}

const ROW =
  "flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] disabled:opacity-60";

interface LessonOption {
  id: string;
  slug: string;
  title: string;
  trackTitle: string;
}

export function StudyTogetherDialog({
  conversationId,
  peerName,
  onClose,
}: {
  conversationId: string;
  peerName: string;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [lessons, setLessons] = useState<LessonOption[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listPublishedTracksWithProgress(null)
      .then((tracks) => {
        if (cancelled) return;
        setLessons(
          tracks.flatMap((track) =>
            track.lessons.map(({ lesson }) => ({
              id: lesson.id,
              slug: lesson.slug,
              title: lesson.title,
              trackTitle: track.track.title,
            })),
          ),
        );
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!lessons) return [];
    if (!q) return lessons;
    return lessons.filter(
      (item) => item.title.toLowerCase().includes(q) || item.trackTitle.toLowerCase().includes(q),
    );
  }, [lessons, query]);

  async function pick(lesson: LessonOption) {
    if (creating) return;
    setCreating(true);
    setError(null);
    try {
      const session = await createStudySession(conversationId, lesson.id);
      onClose();
      router.push(buildStudyLessonHref(session.lesson_slug || lesson.slug, session.id));
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : t("callPlus.study.loadError"));
      setCreating(false);
    }
  }

  return (
    <DialogShell title={t("callPlus.study.dialogTitle")} hint={t("callPlus.study.dialogHint", { name: peerName })} onClose={onClose}>
      <label className="block text-xs font-medium text-[var(--text-secondary)]" htmlFor="callplus-study-search">
        {t("callPlus.study.searchLabel")}
      </label>
      <input
        id="callplus-study-search"
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={t("callPlus.study.searchPlaceholder")}
        className="mt-1 min-h-11 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
      />
      <div className="mt-3" aria-busy={!lessons && !loadFailed}>
        {loadFailed ? (
          <p role="alert" className="text-xs text-[var(--status-danger)]">{t("callPlus.study.loadError")}</p>
        ) : !lessons ? (
          <p role="status" className="text-xs text-[var(--text-muted)]">{t("callPlus.study.loading")}</p>
        ) : filtered.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">{t("callPlus.study.empty")}</p>
        ) : (
          <ul className="space-y-0.5">
            {filtered.map((item) => (
              <li key={item.id}>
                <button type="button" disabled={creating} onClick={() => void pick(item)} className={ROW}>
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{item.title}</span>
                    <span className="block truncate text-xs text-[var(--text-muted)]">{item.trackTitle}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {creating ? <p role="status" className="mt-2 text-xs text-[var(--text-secondary)]">{t("callPlus.study.creating")}</p> : null}
      {error ? <p role="alert" className="mt-2 text-xs text-[var(--status-danger)]">{error}</p> : null}
    </DialogShell>
  );
}

export function CodeTogetherDialog({
  userId,
  peerId,
  peerName,
  conversationId,
  onClose,
}: {
  userId: string;
  peerId: string;
  peerName: string;
  conversationId: string;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [projects, setProjects] = useState<SandboxProjectRow[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listUserSandboxProjects(userId)
      .then((rows) => {
        if (!cancelled) setProjects(rows);
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  async function pick(project: SandboxProjectRow) {
    if (working) return;
    setWorking(true);
    setError(null);
    const client = requireSupabaseClient();
    const result = await runCodeTogether(
      { hostId: userId, peerId, project },
      {
        listCollaborators: async (id) =>
          (await listProjectCollaborators(id, client)).map((item) => item.membership),
        invite: (id, friendId) => inviteProjectCollaborator(userId, id, friendId, client),
        share: () =>
          sendProjectShareConversationMessage(
            userId,
            conversationId,
            project,
            t("callPlus.code.caption", { title: project.title }),
            client,
            { collabInvite: true },
          ),
      },
    );
    if (!result.ok) {
      setError(t(ERROR_KEY[result.reason]));
      setWorking(false);
      return;
    }
    onClose();
    router.push(result.href);
  }

  return (
    <DialogShell title={t("callPlus.code.dialogTitle")} hint={t("callPlus.code.dialogHint", { name: peerName })} onClose={onClose}>
      {loadFailed ? (
        <p role="alert" className="text-xs text-[var(--status-danger)]">{t("callPlus.code.error.generic")}</p>
      ) : !projects ? (
        <p role="status" className="text-xs text-[var(--text-muted)]">{t("callPlus.code.loading")}</p>
      ) : projects.length === 0 ? (
        <p className="text-xs text-[var(--text-muted)]">{t("callPlus.code.empty")}</p>
      ) : (
        <ul className="space-y-0.5">
          {projects.map((project) => (
            <li key={project.id}>
              <button type="button" disabled={working} onClick={() => void pick(project)} className={ROW}>
                <span className="min-w-0 truncate font-medium">{project.title}</span>
                <span className="shrink-0 text-xs text-[var(--text-muted)]">{project.primary_language}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {working ? <p role="status" className="mt-2 text-xs text-[var(--text-secondary)]">{t("callPlus.code.working")}</p> : null}
      {error ? <p role="alert" className="mt-2 text-xs text-[var(--status-danger)]">{error}</p> : null}
    </DialogShell>
  );
}

const BAR_BTN =
  "inline-flex min-h-11 items-center justify-center rounded-md border border-white/20 px-3 text-xs font-medium text-white transition-colors hover:bg-white/15 disabled:opacity-60";

/** Atalhos da chamada 1:1: estudar junto, programar junto e foco compartilhado. */
export function CallPlusBar({
  conversationId,
  userId,
  peer,
  participants,
}: {
  conversationId: string;
  userId: string;
  peer: { id: string; name: string };
  participants: ReadonlyArray<{ userId: string; fullName: string }>;
}) {
  const { t } = useI18n();
  const [dialog, setDialog] = useState<"study" | "code" | null>(null);
  const [preset, setPreset] = useState<PomodoroPreset>("25-5");
  const ids = useMemo(() => participants.map((p) => p.userId), [participants]);
  const pomodoro = useSharedPomodoro(conversationId, userId, ids);
  const { view, state } = pomodoro;
  const starterName = state
    ? state.by === userId
      ? t("callPlus.pomodoro.you")
      : (participants.find((p) => p.userId === state.by)?.fullName ?? peer.name)
    : "";

  return (
    <div role="group" aria-label={t("callPlus.panel.label")} className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={() => setDialog("study")} className={BAR_BTN}>
        {t("callPlus.study.open")}
      </button>
      <button type="button" onClick={() => setDialog("code")} className={BAR_BTN}>
        {t("callPlus.code.open")}
      </button>
      {view && state ? (
        <div className="flex items-center gap-2 rounded-md border border-white/20 px-3 py-1 text-xs text-white">
          <span className="font-semibold">
            {view.phase === "focus" ? t("callPlus.pomodoro.focus") : t("callPlus.pomodoro.break")}
          </span>
          <span role="timer" aria-live="off" className="font-mono tabular-nums">
            {formatPomodoroClock(view.remainingMs)}
          </span>
          <span className="hidden text-white/70 sm:inline">{t("callPlus.pomodoro.startedBy", { name: starterName })}</span>
          <button type="button" onClick={pomodoro.stop} className="inline-flex min-h-11 items-center px-1 font-medium underline-offset-2 hover:underline">
            {t("callPlus.pomodoro.stop")}
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <select
            aria-label={t("callPlus.pomodoro.preset")}
            value={preset}
            onChange={(event) => setPreset(event.target.value as PomodoroPreset)}
            className="min-h-11 rounded-md border border-white/20 bg-transparent px-2 text-xs text-white"
          >
            <option value="25-5" className="text-black">{t("callPlus.pomodoro.preset25")}</option>
            <option value="50-10" className="text-black">{t("callPlus.pomodoro.preset50")}</option>
          </select>
          <button type="button" onClick={() => pomodoro.start(preset)} className={BAR_BTN}>
            {t("callPlus.pomodoro.start")}
          </button>
        </div>
      )}
      {dialog === "study" ? (
        <StudyTogetherDialog conversationId={conversationId} peerName={peer.name} onClose={() => setDialog(null)} />
      ) : null}
      {dialog === "code" ? (
        <CodeTogetherDialog userId={userId} peerId={peer.id} peerName={peer.name} conversationId={conversationId} onClose={() => setDialog(null)} />
      ) : null}
    </div>
  );
}

/** Cartão de convite "Estudar junto" dentro da conversa. */
export function StudyInviteLink({ lessonSlug, sessionId, lessonTitle }: { lessonSlug: string; sessionId: string; lessonTitle?: string }) {
  const { t } = useI18n();
  const router = useRouter();
  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1 text-[11px] text-[var(--text-secondary)]">
        {t("callPlus.study.invite")}{lessonTitle ? `: ${lessonTitle}` : ""}
      </span>
      <button
        type="button"
        onClick={() => router.push(buildStudyLessonHref(lessonSlug, sessionId))}
        className="inline-flex min-h-11 items-center rounded-md px-2 text-xs font-semibold text-[var(--accent-primary-hover)] underline-offset-2 hover:underline"
      >
        {t("callPlus.study.openLesson")}
      </button>
    </div>
  );
}

/** Botão do convite "Programar junto": aceita (se preciso) e abre o Estúdio. */
export function CollabInviteOpenButton({ projectId, ownerId, viewerId }: { projectId: string; ownerId: string; viewerId: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  async function open() {
    if (busy) return;
    setBusy(true);
    try {
      const client = requireSupabaseClient();
      let status: string | null = null;
      if (viewerId !== ownerId) {
        const shared = await listSharedWithMeProjects(viewerId, client);
        status = shared.find((item) => item.membership.project_id === projectId)?.membership.status ?? null;
      }
      const decision = decideCollabInviteOpen({ viewerId, ownerId, membershipStatus: status });
      if (decision === "unavailable") {
        setUnavailable(true);
        return;
      }
      if (decision === "accept_then_open") {
        await respondProjectCollaboratorInvite(viewerId, projectId, true, client);
      }
      router.push(buildStudioHref(projectId));
    } catch {
      setUnavailable(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => void open()}
        disabled={busy}
        className="inline-flex min-h-11 items-center rounded-md border border-[var(--border-subtle)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)] disabled:opacity-60"
      >
        {busy ? t("callPlus.code.opening") : t("callPlus.code.openShared")}
      </button>
      {unavailable ? <span role="alert" className="text-xs text-[var(--status-danger)]">{t("callPlus.code.inviteUnavailable")}</span> : null}
    </div>
  );
}
