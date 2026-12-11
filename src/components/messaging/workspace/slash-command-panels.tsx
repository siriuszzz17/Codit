"use client";

import { useEffect, useRef, useState } from "react";
import { emitAppToast } from "@/lib/app-toast";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useDialogA11y } from "@/hooks/use-dialog-a11y";
import { createCodeDuel } from "@/modules/learning/code-duel-service";
import { useI18n } from "@/modules/i18n/i18n-provider";
import { sendCodeConversationMessage } from "@/modules/messaging/messaging-attachments-service";
import { resolveShareOrigin } from "@/modules/social/public-project-link";
import { sendConversationMessage } from "@/modules/messaging/messaging-messages-service";
import {
  listStuckLessons,
  searchPublishedLessons,
  type SlashLesson,
  type StuckLesson,
} from "@/modules/messaging/slash-lessons-service";

interface SlashCommandPanelProps {
  kind: "help" | "duel";
  userId: string;
  conversationId: string;
  /** Amigo da conversa direta (duelo). */
  peerId: string | null;
  onClose: () => void;
  onSent: () => void;
}

const ROW_CLASS =
  "flex min-h-11 w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] disabled:opacity-60 sm:min-h-9";

/** Painel dos comandos `/ajuda` (lições travadas) e `/duelo` (escolher a lição). */
export function SlashCommandPanel({
  kind,
  userId,
  conversationId,
  peerId,
  onClose,
  onSent,
}: SlashCommandPanelProps) {
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const [stuck, setStuck] = useState<StuckLesson[]>([]);
  const [found, setFound] = useState<SlashLesson[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  useDialogA11y({
    open: true,
    containerRef,
    initialFocusRef: kind === "duel" ? searchRef : closeRef,
    onClose,
  });

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;
    let cancelled = false;
    const timer = window.setTimeout(
      () => {
        setLoading(true);
        const job =
          kind === "help"
            ? listStuckLessons(userId, client).then((rows) => !cancelled && setStuck(rows))
            : searchPublishedLessons(query, client).then((rows) => !cancelled && setFound(rows));
        job
          .then(() => !cancelled && setFailed(false))
          .catch(() => !cancelled && setFailed(true))
          .finally(() => !cancelled && setLoading(false));
      },
      kind === "duel" && query ? 250 : 0,
    );
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [kind, query, userId]);

  async function askHelp(lesson: StuckLesson) {
    const client = getSupabaseClient();
    if (!client || busy) return;
    setBusy(true);
    try {
      await sendCodeConversationMessage(
        userId,
        conversationId,
        {
          code: lesson.code,
          language: lesson.language,
          lessonHelp: {
            kind: "lesson_help",
            lessonSlug: lesson.slug,
            lessonTitle: lesson.title,
            language: lesson.language,
          },
        },
        client,
      );
      onSent();
      onClose();
    } catch {
      emitAppToast({ tone: "error", title: t("chatPlus.help.failed"), detail: "" });
    } finally {
      setBusy(false);
    }
  }

  async function challenge(lesson: SlashLesson | null) {
    const client = getSupabaseClient();
    if (!client || !peerId || busy) return;
    setBusy(true);
    try {
      const duelId = await createCodeDuel(peerId, lesson?.id ?? null, client);
      const url = `${resolveShareOrigin(window.location.origin)}/trilhas?duelo=${encodeURIComponent(duelId)}`;
      await sendConversationMessage(
        userId,
        conversationId,
        t("chatPlus.slash.duelMessage", {
          lesson: lesson?.title ?? t("chatPlus.slash.duelSurpriseName"),
          url,
        }),
        client,
      );
      onSent();
      onClose();
    } catch {
      emitAppToast({ tone: "error", title: t("chatPlus.slash.duelFailed"), detail: "" });
    } finally {
      setBusy(false);
    }
  }

  const title = kind === "help" ? t("chatPlus.slash.helpTitle") : t("chatPlus.slash.duelTitle");

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="mb-1.5 overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-lg"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-2">
        <h2 className="text-xs font-semibold text-[var(--text-primary)]">{title}</h2>
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          className="inline-flex min-h-11 items-center px-2 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] sm:min-h-8"
        >
          {t("chatPlus.slash.close")}
        </button>
      </div>
      {kind === "duel" ? (
        <div className="px-3 pt-2">
          <input
            ref={searchRef}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label={t("chatPlus.slash.duelSearch")}
            placeholder={t("chatPlus.slash.duelSearch")}
            className="min-h-10 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-base text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none sm:min-h-8 sm:text-xs"
          />
        </div>
      ) : null}
      <ul className="max-h-56 overflow-y-auto p-1" aria-busy={loading}>
        {kind === "duel" ? (
          <li>
            <button type="button" disabled={busy} onClick={() => void challenge(null)} className={ROW_CLASS}>
              <span className="font-medium">{t("chatPlus.slash.duelRandom")}</span>
            </button>
          </li>
        ) : null}
        {loading ? (
          <li className="px-3 py-3 text-xs text-[var(--text-secondary)]">{t("chatPlus.slash.loading")}</li>
        ) : failed ? (
          <li className="px-3 py-3 text-xs text-[var(--status-error)]">{t("chatPlus.slash.loadFailed")}</li>
        ) : kind === "help" ? (
          stuck.length === 0 ? (
            <li className="px-3 py-3 text-xs text-[var(--text-secondary)]">{t("chatPlus.slash.helpEmpty")}</li>
          ) : (
            stuck.map((lesson) => (
              <li key={lesson.id}>
                <button type="button" disabled={busy} onClick={() => void askHelp(lesson)} className={ROW_CLASS}>
                  <span className="truncate font-medium">{lesson.title}</span>
                  <span className="font-mono text-[var(--text-secondary)]">{lesson.language}</span>
                </button>
              </li>
            ))
          )
        ) : (
          found.map((lesson) => (
            <li key={lesson.id}>
              <button type="button" disabled={busy} onClick={() => void challenge(lesson)} className={ROW_CLASS}>
                <span className="truncate font-medium">{lesson.title}</span>
                <span className="font-mono text-[var(--text-secondary)]">{lesson.language}</span>
              </button>
            </li>
          ))
        )}
      </ul>
    </div>
  );
}
