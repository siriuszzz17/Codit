"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { LinkedText } from "@/components/messaging/linked-text";
import { emitAppToast } from "@/lib/app-toast";
import { uiFeedback } from "@/lib/feedback/ui-feedback";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useI18n } from "@/modules/i18n/i18n-provider";
import {
  deleteLessonDiscussion,
  listLessonDiscussion,
  postLessonDiscussion,
  setDiscussionVote,
  sortDiscussion,
  type LessonDiscussionItem,
} from "@/modules/roadmap/roadmap-service";

interface LessonDiscussionPanelProps {
  lessonId: string;
  userId: string;
  isStaff: boolean;
  /** Quem já passou na lição vê respostas marcadas como spoiler sem clicar. */
  lessonPassed: boolean;
}

function formatAgo(iso: string, locale: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const minutes = Math.round(diff / 60_000);
  const rtf = new Intl.RelativeTimeFormat(locale === "en" ? "en" : "pt-BR", { numeric: "auto" });
  if (minutes < 60) return rtf.format(-Math.max(0, minutes), "minute");
  const hours = Math.round(minutes / 60);
  if (hours < 24) return rtf.format(-hours, "hour");
  const days = Math.round(hours / 24);
  return days < 30
    ? rtf.format(-days, "day")
    : new Date(iso).toLocaleDateString(locale === "en" ? "en-US" : "pt-BR");
}

/**
 * Discussão ancorada na lição (como os comentários por exercício que faltam em
 * apps de exercício): dúvidas e dicas, com spoiler borrado até a pessoa passar.
 */
export function LessonDiscussionPanel({
  lessonId,
  userId,
  isStaff,
  lessonPassed,
}: LessonDiscussionPanelProps) {
  const { t, locale } = useI18n();
  const headingId = useId();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<LessonDiscussionItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [isSpoiler, setIsSpoiler] = useState(false);
  const [posting, setPosting] = useState(false);
  const [revealed, setRevealed] = useState<Set<string>>(() => new Set());

  const load = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client) return;
    try {
      setItems(await listLessonDiscussion(lessonId, userId, client));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("discussion.loadFailed"));
    }
  }, [lessonId, userId, t]);

  useEffect(() => {
    if (!open || items !== null) return;
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [open, items, load]);

  async function handlePost() {
    const client = getSupabaseClient();
    if (!client || posting) return;
    setPosting(true);
    try {
      await postLessonDiscussion({ userId, lessonId, content: draft, isSpoiler }, client);
      setDraft("");
      setIsSpoiler(false);
      uiFeedback("send");
      await load();
    } catch (err) {
      emitAppToast({
        tone: "error",
        title: t("discussion.postFailed"),
        detail: err instanceof Error ? err.message : t("common.tryAgainSoon"),
      });
    } finally {
      setPosting(false);
    }
  }

  async function handleVote(item: LessonDiscussionItem) {
    const client = getSupabaseClient();
    if (!client || item.user_id === userId) return;
    const voted = !item.votedByMe;
    setItems((current) =>
      current
        ? sortDiscussion(
            current.map((row) =>
              row.id === item.id
                ? { ...row, votedByMe: voted, votes: row.votes + (voted ? 1 : -1) }
                : row,
            ),
          )
        : current,
    );
    try {
      await setDiscussionVote({ userId, discussionId: item.id, voted }, client);
    } catch {
      void load();
    }
  }

  async function handleDelete(item: LessonDiscussionItem) {
    const client = getSupabaseClient();
    if (!client) return;
    setItems((current) => current?.filter((row) => row.id !== item.id) ?? current);
    try {
      await deleteLessonDiscussion(item.id, client);
    } catch (err) {
      emitAppToast({
        tone: "error",
        title: t("discussion.deleteFailed"),
        detail: err instanceof Error ? err.message : t("common.tryAgainSoon"),
      });
      void load();
    }
  }

  return (
    <section
      aria-labelledby={headingId}
      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
      >
        <span>
          <span id={headingId} className="block text-sm font-semibold text-[var(--text-primary)]">
            {t("discussion.title")}
          </span>
          <span className="block text-xs text-[var(--text-muted)]">
            {items === null
              ? t("discussion.subtitle")
              : t(items.length === 1 ? "discussion.countOne" : "discussion.countMany", {
                  count: items.length,
                })}
          </span>
        </span>
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
          className={`shrink-0 text-[var(--text-muted)] transition-transform duration-200 ${open ? "rotate-180" : ""}`}
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open ? (
        <div className="codit-fade-in space-y-3 border-t border-[var(--border-subtle)] p-4">
          <div className="space-y-2">
            <textarea
              value={draft}
              maxLength={2000}
              rows={3}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                  event.preventDefault();
                  void handlePost();
                }
              }}
              placeholder={t("discussion.placeholder")}
              aria-label={t("discussion.inputLabel")}
              className="w-full resize-y rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={isSpoiler}
                  onChange={(event) => setIsSpoiler(event.target.checked)}
                  className="accent-[var(--accent-primary)]"
                />
                {t("discussion.spoilerToggle")}
              </label>
              <button
                type="button"
                disabled={posting || draft.trim().length < 2}
                onClick={() => void handlePost()}
                className="inline-flex min-h-8 items-center justify-center rounded-md bg-[var(--accent-primary)] px-3.5 text-xs font-semibold text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {posting ? t("discussion.posting") : t("discussion.post")}
              </button>
            </div>
          </div>

          {error ? (
            <p role="alert" className="text-xs text-[var(--status-error)]">
              {error}
            </p>
          ) : items === null ? (
            <p className="text-xs text-[var(--text-muted)]">{t("common.loading")}</p>
          ) : items.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">
              {t("discussion.empty")}
            </p>
          ) : (
            <ul className="space-y-2">
              {items.map((item) => {
                const hidden =
                  item.is_spoiler &&
                  !lessonPassed &&
                  item.user_id !== userId &&
                  !revealed.has(item.id);
                const name = item.author?.full_name || item.author?.username || t("discussion.anonymous");
                return (
                  <li
                    key={item.id}
                    className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-semibold text-[var(--text-primary)]">
                        {name}
                        {item.is_spoiler ? (
                          <span className="ml-1.5 rounded bg-[var(--status-warning)]/15 px-1.5 py-px text-[10px] font-semibold text-[var(--status-warning)]">
                            {t("discussion.spoilerBadge")}
                          </span>
                        ) : null}
                      </span>
                      <span className="shrink-0 text-[var(--text-muted)]">
                        {formatAgo(item.created_at, locale)}
                      </span>
                    </div>
                    {hidden ? (
                      <button
                        type="button"
                        onClick={() => setRevealed((current) => new Set(current).add(item.id))}
                        className="mt-1.5 block w-full rounded-md border border-dashed border-[var(--border-strong)] px-3 py-2 text-left text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      >
                        {t("discussion.reveal")}
                      </button>
                    ) : (
                      <p className="mt-1.5 whitespace-pre-wrap break-words text-sm text-[var(--text-primary)]">
                        <LinkedText text={item.content} />
                      </p>
                    )}
                    <div className="mt-1.5 -ml-2 flex items-center gap-1 text-xs">
                      <button
                        type="button"
                        aria-pressed={item.votedByMe}
                        disabled={item.user_id === userId}
                        onClick={() => void handleVote(item)}
                        className={`min-h-9 rounded-md px-2 font-medium transition-colors disabled:cursor-default disabled:opacity-60 ${
                          item.votedByMe
                            ? "text-[var(--accent-primary)]"
                            : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        {t("discussion.helpful")}{" "}
                        <span className="codit-num">{item.votes > 0 ? `· ${item.votes}` : ""}</span>
                      </button>
                      {item.user_id === userId || isStaff ? (
                        <button
                          type="button"
                          onClick={() => void handleDelete(item)}
                          className="min-h-9 rounded-md px-2 font-medium text-[var(--text-muted)] hover:text-[var(--status-error)]"
                        >
                          {t("discussion.delete")}
                        </button>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}
    </section>
  );
}
