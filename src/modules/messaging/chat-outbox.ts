/**
 * Fila local de mensagens de texto escritas sem conexão. Fica no
 * localStorage por usuário e é enviada em ordem quando a rede volta.
 * Anexos, áudio e código não entram na fila: dependem de upload.
 */

export interface ChatOutboxItem {
  clientId: string;
  conversationId: string;
  content: string;
  replyToMessageId: string | null;
  queuedAt: string;
}

export const CHAT_OUTBOX_MAX_ITEMS = 50;

const STORAGE_PREFIX = "codit:chat-outbox:";

function storageKey(userId: string): string {
  return `${STORAGE_PREFIX}${userId}`;
}

function isOutboxItem(value: unknown): value is ChatOutboxItem {
  if (!value || typeof value !== "object") {
    return false;
  }
  const item = value as Record<string, unknown>;
  return (
    typeof item.clientId === "string" &&
    typeof item.conversationId === "string" &&
    typeof item.content === "string" &&
    item.content.trim().length > 0 &&
    (item.replyToMessageId === null ||
      typeof item.replyToMessageId === "string") &&
    typeof item.queuedAt === "string"
  );
}

export function readChatOutbox(userId: string): ChatOutboxItem[] {
  if (typeof window === "undefined") {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isOutboxItem) : [];
  } catch {
    return [];
  }
}

function writeChatOutbox(userId: string, items: ChatOutboxItem[]): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    if (items.length === 0) {
      window.localStorage.removeItem(storageKey(userId));
      return;
    }
    window.localStorage.setItem(storageKey(userId), JSON.stringify(items));
  } catch {
    // Armazenamento cheio ou bloqueado: a fila vale só nesta sessão.
  }
}

function createClientId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `out_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function enqueueChatOutboxItem(
  userId: string,
  input: Pick<ChatOutboxItem, "conversationId" | "content" | "replyToMessageId">,
): ChatOutboxItem[] {
  const item: ChatOutboxItem = {
    clientId: createClientId(),
    conversationId: input.conversationId,
    content: input.content,
    replyToMessageId: input.replyToMessageId,
    queuedAt: new Date().toISOString(),
  };
  const next = [...readChatOutbox(userId), item].slice(-CHAT_OUTBOX_MAX_ITEMS);
  writeChatOutbox(userId, next);
  return next;
}

export function removeChatOutboxItem(
  userId: string,
  clientId: string,
): ChatOutboxItem[] {
  const next = readChatOutbox(userId).filter((item) => item.clientId !== clientId);
  writeChatOutbox(userId, next);
  return next;
}

/** Falha de rede (fetch rejeitado/sem conexão), em oposição a erro do servidor. */
export function isNetworkSendError(error: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return true;
  }
  if (error instanceof TypeError) {
    return true;
  }
  const message = error instanceof Error ? error.message.toLowerCase() : "";
  return (
    message.includes("failed to fetch") ||
    message.includes("network") ||
    message.includes("load failed")
  );
}

export interface ChatOutboxFlushResult {
  sent: number;
  dropped: ChatOutboxItem[];
  remaining: ChatOutboxItem[];
}

/**
 * Envia a fila em ordem. Para no primeiro erro de rede (o resto espera a
 * próxima conexão); item recusado pelo servidor sai da fila e volta em
 * `dropped` para a interface avisar.
 */
export async function flushChatOutbox(
  userId: string,
  send: (item: ChatOutboxItem) => Promise<void>,
): Promise<ChatOutboxFlushResult> {
  const dropped: ChatOutboxItem[] = [];
  let sent = 0;
  for (const item of readChatOutbox(userId)) {
    try {
      await send(item);
      sent += 1;
      removeChatOutboxItem(userId, item.clientId);
    } catch (error) {
      if (isNetworkSendError(error)) {
        break;
      }
      dropped.push(item);
      removeChatOutboxItem(userId, item.clientId);
    }
  }
  return { sent, dropped, remaining: readChatOutbox(userId) };
}
