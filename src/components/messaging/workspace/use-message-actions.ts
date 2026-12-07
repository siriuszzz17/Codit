"use client";

import { useState, type Dispatch, type SetStateAction } from "react";
import { emitAppToast } from "@/lib/app-toast";
import { emitMessagesChanged } from "@/lib/social-events";
import { getSupabaseClient } from "@/lib/supabase/client";
import type { ChatReactionEmoji } from "@/lib/supabase/database.types";
import {
  editConversationMessage,
  sendCodeConversationMessage,
  sendConversationMessage,
  setConversationPinnedMessage,
  softDeleteConversationMessage,
  toggleMessageReaction,
  type ChatMessageItem,
  type ConversationSummary,
} from "@/modules/messaging/messaging-service";

interface UseMessageActionsParams {
  userId: string | null;
  isOnline: boolean;
  selectedSummary: ConversationSummary | null;
  messages: ChatMessageItem[];
  replyTarget: ChatMessageItem | null;
  setMessages: Dispatch<SetStateAction<ChatMessageItem[]>>;
  setReplyTarget: Dispatch<SetStateAction<ChatMessageItem | null>>;
  setWorkspaceError: Dispatch<SetStateAction<string | null>>;
  broadcastMessageUpdate: () => void;
  refreshWorkspace: () => Promise<void>;
}

/** Apagar, encaminhar, fixar, editar e reagir a mensagens. */
export function useMessageActions({
  userId,
  isOnline,
  selectedSummary,
  messages,
  setMessages,
  replyTarget,
  setReplyTarget,
  setWorkspaceError,
  broadcastMessageUpdate,
  refreshWorkspace,
}: UseMessageActionsParams) {
  const [openReactionPickerId, setOpenReactionPickerId] = useState<
    string | null
  >(null);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [forwardItem, setForwardItem] = useState<ChatMessageItem | null>(null);
  const [forwarding, setForwarding] = useState(false);

  async function handleDeleteMessage(messageId: string) {
    if (!userId || !isOnline) {
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      return;
    }

    try {
      const deleted = await softDeleteConversationMessage(
        userId,
        messageId,
        client,
      );
      if (deleted) {
        setMessages((current) =>
          current
            .filter((item) => item.message.id !== messageId)
            .map((item) =>
              item.message.reply_to_message_id === messageId
                ? {
                    ...item,
                    replyTo: {
                      id: messageId,
                      senderId: item.replyTo?.senderId ?? null,
                      senderName: item.replyTo?.senderName ?? null,
                      content: "[Mensagem removida]",
                      messageType: "text",
                      isDeleted: true,
                    },
                  }
                : item,
            ),
        );
        if (editingMessageId === messageId) {
          setEditingMessageId(null);
          setEditingDraft("");
        }
        if (replyTarget?.message.id === messageId) {
          setReplyTarget(null);
        }
        await refreshWorkspace();
      }
    } catch (error) {
      setWorkspaceError(
        error instanceof Error
          ? error.message
          : "Não foi possível apagar esta mensagem.",
      );
    }
  }

  async function handleForwardMessage(conversationId: string) {
    if (!userId || !forwardItem || !isOnline) return;
    const client = getSupabaseClient();
    if (!client) return;
    const source = forwardItem.message;
    setForwarding(true);
    setWorkspaceError(null);
    try {
      if (source.message_type === "code") {
        await sendCodeConversationMessage(
          userId,
          conversationId,
          {
            code: source.content,
            ...(source.metadata_json?.language
              ? { language: source.metadata_json.language }
              : {}),
            ...(source.metadata_json?.filename
              ? { filename: source.metadata_json.filename }
              : {}),
          },
          client,
        );
      } else {
        await sendConversationMessage(
          userId,
          conversationId,
          source.content,
          client,
        );
      }
      setForwardItem(null);
      await refreshWorkspace();
      emitMessagesChanged();
      emitAppToast({
        tone: "success",
        title: "Mensagem encaminhada",
        detail: "A mensagem foi enviada para a conversa escolhida.",
        durationMs: 2500,
      });
    } catch (error) {
      setWorkspaceError(
        error instanceof Error
          ? error.message
          : "Não foi possível encaminhar a mensagem.",
      );
    } finally {
      setForwarding(false);
    }
  }

  async function handlePinMessage(messageId: string | null) {
    const conversationId = selectedSummary?.conversation.id;
    if (!userId || !isOnline || !conversationId) {
      return;
    }
    const client = getSupabaseClient();
    if (!client) {
      return;
    }
    try {
      await setConversationPinnedMessage(
        userId,
        conversationId,
        messageId,
        client,
      );
      await refreshWorkspace();
    } catch (error) {
      setWorkspaceError(
        error instanceof Error
          ? error.message
          : "Não foi possível fixar esta mensagem.",
      );
    }
  }

  function handleStartEditMessage(item: ChatMessageItem) {
    setEditingMessageId(item.message.id);
    setEditingDraft(item.message.content);
    setWorkspaceError(null);
  }

  async function handleSaveMessageEdit(messageId: string) {
    if (!userId || !isOnline || savingEdit) {
      return;
    }
    const trimmed = editingDraft.trim();
    if (!trimmed) {
      setWorkspaceError("A mensagem não pode ficar vazia.");
      return;
    }
    const client = getSupabaseClient();
    if (!client) {
      return;
    }

    setSavingEdit(true);
    setWorkspaceError(null);
    try {
      const updated = await editConversationMessage(
        userId,
        messageId,
        trimmed,
        client,
      );
      setMessages((current) =>
        current.map((item) => {
          if (item.message.id === messageId) {
            return { ...item, message: updated };
          }
          if (item.replyTo?.id === messageId && !item.replyTo.isDeleted) {
            return {
              ...item,
              replyTo: { ...item.replyTo, content: updated.content },
            };
          }
          return item;
        }),
      );
      setEditingMessageId(null);
      setEditingDraft("");
      broadcastMessageUpdate();
      await refreshWorkspace();
    } catch (error) {
      setWorkspaceError(
        error instanceof Error
          ? error.message
          : "Não foi possível editar esta mensagem.",
      );
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleToggleReaction(
    messageId: string,
    emoji: ChatReactionEmoji,
  ) {
    if (!userId || !isOnline) {
      return;
    }
    const client = getSupabaseClient();
    if (!client) {
      return;
    }

    const targetItem = messages.find((item) => item.message.id === messageId);
    const existing = targetItem?.reactions ?? [];
    const alreadyReacted = existing.some(
      (r) => r.user_id === userId && r.emoji === emoji,
    );

    setOpenReactionPickerId(null);
    try {
      await toggleMessageReaction(
        userId,
        messageId,
        emoji,
        alreadyReacted,
        client,
      );
      setMessages((current) =>
        current.map((item) => {
          if (item.message.id !== messageId) {
            return item;
          }
          const list = item.reactions ?? [];
          const nextReactions = alreadyReacted
            ? list.filter((r) => !(r.user_id === userId && r.emoji === emoji))
            : [
                ...list,
                {
                  message_id: messageId,
                  user_id: userId,
                  emoji,
                  created_at: new Date().toISOString(),
                },
              ];
          return { ...item, reactions: nextReactions };
        }),
      );
      broadcastMessageUpdate();
    } catch (error) {
      setWorkspaceError(
        error instanceof Error
          ? error.message
          : "Não foi possível atualizar a reação.",
      );
    }
  }

  return {
    openReactionPickerId,
    setOpenReactionPickerId,
    editingMessageId,
    setEditingMessageId,
    editingDraft,
    setEditingDraft,
    savingEdit,
    forwardItem,
    setForwardItem,
    forwarding,
    handleDeleteMessage,
    handleForwardMessage,
    handlePinMessage,
    handleStartEditMessage,
    handleSaveMessageEdit,
    handleToggleReaction,
  };
}
