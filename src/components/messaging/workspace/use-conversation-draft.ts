"use client";

import { useEffect, useRef, type Dispatch, type SetStateAction } from "react";

// Rascunho por conversa, guardado neste aparelho: trocar de conversa não perde o texto.
const DRAFT_PREFIX = "codit:chat-draft:v1";
const MAX_DRAFT_CHARS = 4000;

export function draftStorageKey(userId: string, conversationId: string): string {
  return `${DRAFT_PREFIX}:${userId}:${conversationId}`;
}

export function readDraft(userId: string, conversationId: string): string {
  try {
    return window.localStorage.getItem(draftStorageKey(userId, conversationId)) ?? "";
  } catch {
    return "";
  }
}

export function writeDraft(userId: string, conversationId: string, value: string): void {
  try {
    const key = draftStorageKey(userId, conversationId);
    if (value.trim()) {
      window.localStorage.setItem(key, value.slice(0, MAX_DRAFT_CHARS));
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Armazenamento cheio ou bloqueado: o rascunho é só conveniência.
  }
}

/** Salva o texto do campo por conversa e o restaura ao voltar para ela. */
export function useConversationDraft(params: {
  userId: string | null;
  conversationId: string | null;
  messageInput: string;
  setMessageInput: Dispatch<SetStateAction<string>>;
}): void {
  const { userId, conversationId, messageInput, setMessageInput } = params;
  const activeRef = useRef<string | null>(null);
  const latestInputRef = useRef(messageInput);

  // Roda antes do efeito de troca: ele lê o texto ainda da conversa anterior.
  useEffect(() => {
    latestInputRef.current = messageInput;
  }, [messageInput]);

  // Troca de conversa: grava o texto da anterior na hora e restaura o da nova.
  useEffect(() => {
    const previous = activeRef.current;
    if (userId && previous && previous !== conversationId) {
      writeDraft(userId, previous, latestInputRef.current);
    }
    if (!userId || !conversationId) {
      activeRef.current = null;
      return;
    }
    activeRef.current = conversationId;
    setMessageInput(readDraft(userId, conversationId));
  }, [userId, conversationId, setMessageInput]);

  // Digitação: grava com atraso curto para não escrever a cada tecla.
  useEffect(() => {
    if (!userId || !conversationId || activeRef.current !== conversationId) {
      return;
    }
    const timer = window.setTimeout(() => {
      writeDraft(userId, conversationId, messageInput);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [userId, conversationId, messageInput]);
}
