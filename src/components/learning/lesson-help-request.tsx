"use client";

import { useState } from "react";
import { ForwardMessageModal } from "@/components/messaging/workspace/forward-message-modal";
import { emitAppToast } from "@/lib/app-toast";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useI18n } from "@/modules/i18n/i18n-provider";
import { sendCodeConversationMessage } from "@/modules/messaging/messaging-attachments-service";
import { listUserConversations } from "@/modules/messaging/messaging-conversations-service";
import type { ConversationSummary } from "@/modules/messaging/messaging-service-core";

interface LessonHelpRequestProps {
  userId: string;
  lessonSlug: string;
  lessonTitle: string;
  language: string;
  code: string;
  passed: number;
  total: number;
}

/** Botão "Pedir ajuda": escolhe uma conversa e envia o código como pedido de ajuda. */
export function LessonHelpRequest({
  userId,
  lessonSlug,
  lessonTitle,
  language,
  code,
  passed,
  total,
}: LessonHelpRequestProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);

  async function openPicker() {
    setOpen(true);
    const client = getSupabaseClient();
    if (!client) return;
    try {
      setConversations(await listUserConversations(userId, client));
    } catch {
      setConversations([]);
    }
  }

  async function send(conversationId: string) {
    const client = getSupabaseClient();
    if (!client || sending) return;
    setSending(true);
    try {
      await sendCodeConversationMessage(
        userId,
        conversationId,
        {
          code,
          language,
          lessonHelp: { kind: "lesson_help", lessonSlug, lessonTitle, passed, total, language },
        },
        client,
      );
      setOpen(false);
      emitAppToast({
        tone: "success",
        title: t("chatPlus.help.sent"),
        detail: t("chatPlus.help.sentDetail"),
      });
    } catch {
      emitAppToast({ tone: "error", title: t("chatPlus.help.failed"), detail: "" });
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void openPicker()}
          className="inline-flex min-h-11 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] sm:min-h-8"
        >
          {t("chatPlus.help.ask")}
        </button>
        <span className="text-xs text-[var(--text-secondary)]">{t("chatPlus.help.askHint")}</span>
      </div>
      <ForwardMessageModal
        item={null}
        open={open}
        title={t("chatPlus.help.pickerTitle")}
        previewText={lessonTitle}
        emptyText={t("chatPlus.help.noConversations")}
        conversations={conversations}
        currentConversationId={null}
        sending={sending}
        onForward={(id) => void send(id)}
        onClose={() => setOpen(false)}
      />
    </>
  );
}
