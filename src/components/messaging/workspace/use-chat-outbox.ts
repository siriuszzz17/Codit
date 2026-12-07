"use client";

import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { emitMessagesChanged } from "@/lib/social-events";
import { getSupabaseClient } from "@/lib/supabase/client";
import {
  enqueueChatOutboxItem,
  flushChatOutbox,
  readChatOutbox,
  removeChatOutboxItem,
  type ChatOutboxItem,
} from "@/modules/messaging/chat-outbox";
import { sendConversationMessage } from "@/modules/messaging/messaging-service";

interface UseChatOutboxParams {
  userId: string | null;
  isOnline: boolean;
  isConfigured: boolean;
  selectedId: string | null;
  loadSelectedMessages: (
    conversationId: string,
    options?: { mode?: "replace" | "merge" },
  ) => Promise<void>;
  refreshWorkspace: () => Promise<void>;
  broadcastMessageUpdate: () => void;
  setWorkspaceError: Dispatch<SetStateAction<string | null>>;
}

/** Fila local das mensagens de texto escritas sem conexão. */
export function useChatOutbox({
  userId,
  isOnline,
  isConfigured,
  selectedId,
  loadSelectedMessages,
  refreshWorkspace,
  broadcastMessageUpdate,
  setWorkspaceError,
}: UseChatOutboxParams) {
  const [outbox, setOutbox] = useState<ChatOutboxItem[]>([]);
  const flushingOutboxRef = useRef(false);

  useEffect(() => {
    void Promise.resolve().then(() => {
      setOutbox(userId ? readChatOutbox(userId) : []);
    });
  }, [userId]);

  // Ao reconectar (ou ao abrir com fila pendente), envia a fila em ordem.
  useEffect(() => {
    if (
      !userId ||
      !isOnline ||
      !isConfigured ||
      outbox.length === 0 ||
      flushingOutboxRef.current
    ) {
      return;
    }
    const client = getSupabaseClient();
    if (!client) {
      return;
    }
    flushingOutboxRef.current = true;
    void flushChatOutbox(userId, async (item) => {
      await sendConversationMessage(
        userId,
        item.conversationId,
        item.content,
        client,
        item.replyToMessageId
          ? { replyToMessageId: item.replyToMessageId }
          : undefined,
      );
    })
      .then((result) => {
        setOutbox(result.remaining);
        if (result.dropped.length > 0) {
          setWorkspaceError(
            result.dropped.length === 1
              ? "Uma mensagem da fila foi recusada e não foi enviada."
              : `${result.dropped.length} mensagens da fila foram recusadas e não foram enviadas.`,
          );
        }
        if (result.sent > 0) {
          broadcastMessageUpdate();
          if (selectedId) {
            void loadSelectedMessages(selectedId, { mode: "merge" });
          }
          void refreshWorkspace();
          emitMessagesChanged();
        }
      })
      .finally(() => {
        flushingOutboxRef.current = false;
      });
  }, [
    broadcastMessageUpdate,
    isConfigured,
    isOnline,
    loadSelectedMessages,
    outbox.length,
    refreshWorkspace,
    selectedId,
    setWorkspaceError,
    userId,
  ]);

  function enqueueMessage(
    item: Parameters<typeof enqueueChatOutboxItem>[1],
  ) {
    if (!userId) {
      return;
    }
    setOutbox(enqueueChatOutboxItem(userId, item));
  }

  function handleCancelPendingMessage(clientId: string) {
    if (!userId) {
      return;
    }
    setOutbox(removeChatOutboxItem(userId, clientId));
  }

  return { outbox, enqueueMessage, handleCancelPendingMessage };
}
