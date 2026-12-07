import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CHAT_OUTBOX_MAX_ITEMS,
  enqueueChatOutboxItem,
  flushChatOutbox,
  isNetworkSendError,
  readChatOutbox,
  removeChatOutboxItem,
} from "@/modules/messaging/chat-outbox";
import { MessagingValidationError } from "@/modules/messaging/messaging-service-core";

const USER = "user-1";
const CONV = "conv-1";

let store: Map<string, string>;

beforeEach(() => {
  store = new Map();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
    },
  });
  vi.stubGlobal("navigator", { onLine: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("chat outbox", () => {
  it("enfileira por usuário, preserva a ordem e remove pelo clientId", () => {
    enqueueChatOutboxItem(USER, { conversationId: CONV, content: "um", replyToMessageId: null });
    const queued = enqueueChatOutboxItem(USER, {
      conversationId: CONV,
      content: "dois",
      replyToMessageId: "msg-1",
    });

    expect(queued.map((item) => item.content)).toEqual(["um", "dois"]);
    expect(readChatOutbox("outro-usuario")).toEqual([]);

    const remaining = removeChatOutboxItem(USER, queued[0]!.clientId);
    expect(remaining.map((item) => item.content)).toEqual(["dois"]);
    expect(remaining[0]?.replyToMessageId).toBe("msg-1");
  });

  it("limita o tamanho da fila e ignora conteúdo corrompido", () => {
    for (let i = 0; i < CHAT_OUTBOX_MAX_ITEMS + 5; i += 1) {
      enqueueChatOutboxItem(USER, { conversationId: CONV, content: `m${i}`, replyToMessageId: null });
    }
    expect(readChatOutbox(USER)).toHaveLength(CHAT_OUTBOX_MAX_ITEMS);
    expect(readChatOutbox(USER)[0]?.content).toBe("m5");

    store.set(`codit:chat-outbox:${USER}`, JSON.stringify([{ foo: 1 }, "x"]));
    expect(readChatOutbox(USER)).toEqual([]);
    store.set(`codit:chat-outbox:${USER}`, "{not json");
    expect(readChatOutbox(USER)).toEqual([]);
  });

  it("envia em ordem, para no erro de rede e descarta o que o servidor recusa", async () => {
    for (const content of ["a", "b", "c", "d"]) {
      enqueueChatOutboxItem(USER, { conversationId: CONV, content, replyToMessageId: null });
    }

    const sent: string[] = [];
    const result = await flushChatOutbox(USER, async (item) => {
      if (item.content === "b") {
        throw new MessagingValidationError("Conteúdo recusado.");
      }
      if (item.content === "c") {
        throw new TypeError("Failed to fetch");
      }
      sent.push(item.content);
    });

    expect(sent).toEqual(["a"]);
    expect(result.sent).toBe(1);
    expect(result.dropped.map((item) => item.content)).toEqual(["b"]);
    expect(result.remaining.map((item) => item.content)).toEqual(["c", "d"]);
  });

  it("classifica falhas de rede", () => {
    expect(isNetworkSendError(new TypeError("Failed to fetch"))).toBe(true);
    expect(isNetworkSendError(new Error("NetworkError when attempting to fetch"))).toBe(true);
    expect(isNetworkSendError(new MessagingValidationError("inválido"))).toBe(false);

    vi.stubGlobal("navigator", { onLine: false });
    expect(isNetworkSendError(new Error("qualquer"))).toBe(true);
  });
});
