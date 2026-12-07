import { describe, expect, it, vi } from "vitest";
import type { CoditSupabaseClient } from "@/lib/supabase/client";
import {
  leaveOrRemoveGroupMember,
  renameGroupConversation,
  setConversationPinnedMessage,
} from "@/modules/messaging/messaging-conversations-service";
import {
  editConversationMessage,
  listConversationMessages,
  searchConversationMessages,
  toggleMessageReaction,
} from "@/modules/messaging/messaging-messages-service";
import { MessagingValidationError } from "@/modules/messaging/messaging-service-core";
import {
  deleteNotification,
  markNotificationRead,
} from "@/modules/notifications/notification-service";

const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const CONV = "33333333-3333-4333-8333-333333333333";
const MSG = "44444444-4444-4444-8444-444444444444";
const NOTIF = "55555555-5555-4555-8555-555555555555";

type QueryResult = { data?: unknown; error?: unknown; status?: number };

/** Builder encadeável do PostgREST: registra as chamadas e resolve o resultado. */
function createQuery(result: QueryResult) {
  const calls: Array<{ method: string; args: unknown[] }> = [];
  const builder: Record<string, unknown> = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === "then") {
          return (resolve: (value: unknown) => void) =>
            resolve({ data: null, error: null, status: 200, ...result });
        }
        return (...args: unknown[]) => {
          calls.push({ method: String(prop), args });
          return builder;
        };
      },
    },
  );
  return { builder, calls };
}

function createClient(options: {
  tables?: Record<string, QueryResult[]>;
  rpc?: Record<string, QueryResult>;
  sessionUserId?: string;
}) {
  const queues = new Map(
    Object.entries(options.tables ?? {}).map(([table, results]) => [
      table,
      [...results],
    ]),
  );
  const tableCalls: Array<{
    table: string;
    calls: Array<{ method: string; args: unknown[] }>;
  }> = [];
  const rpc = vi.fn(async (name: string) => ({
    data: null,
    error: null,
    status: 200,
    ...(options.rpc?.[name] ?? {}),
  }));
  const client = {
    auth: {
      getSession: vi.fn().mockResolvedValue({
        data: { session: { user: { id: options.sessionUserId ?? USER } } },
        error: null,
      }),
    },
    from: vi.fn((table: string) => {
      const next = queues.get(table)?.shift() ?? { data: [] };
      const query = createQuery(next);
      tableCalls.push({ table, calls: query.calls });
      return query.builder;
    }),
    rpc,
  };
  return {
    client: client as unknown as CoditSupabaseClient,
    rpc,
    tableCalls,
  };
}

const messageRow = (id: string, createdAt: string, extra = {}) => ({
  id,
  conversation_id: CONV,
  sender_id: OTHER,
  content: `m-${id}`,
  message_type: "text",
  reply_to_message_id: null,
  created_at: createdAt,
  deleted_at: null,
  ...extra,
});

describe("listConversationMessages", () => {
  it("devolve a página em ordem crescente com autor e usa cursor composto", async () => {
    const { client, tableCalls } = createClient({
      tables: {
        chat_messages: [
          {
            data: [
              messageRow("b", "2026-12-07T10:01:00.000Z"),
              messageRow("a", "2026-12-07T10:00:00.000Z"),
            ],
          },
        ],
        public_profiles: [{ data: [{ id: OTHER, username: "ana" }] }],
        chat_message_reactions: [{ data: [] }],
      },
    });

    const items = await listConversationMessages(
      USER,
      CONV,
      {
        limit: 500,
        before: { createdAt: "2026-12-07T11:00:00.000+00:00", id: MSG },
      },
      client,
    );

    expect(items.map((item) => item.message.id)).toEqual(["a", "b"]);
    expect(items[0]?.sender).toMatchObject({ username: "ana" });

    const messagesQuery = tableCalls.find((c) => c.table === "chat_messages")!;
    expect(messagesQuery.calls).toContainEqual({
      method: "or",
      args: [
        `created_at.lt.2026-12-07T11:00:00.000+00:00,and(created_at.eq.2026-12-07T11:00:00.000+00:00,id.lt.${MSG})`,
      ],
    });
    // Limite máximo de 200 por página.
    expect(messagesQuery.calls).toContainEqual({ method: "limit", args: [200] });
  });

  it("recusa cursor que tentaria injetar condições no filtro or()", async () => {
    const { client } = createClient({});
    await expect(
      listConversationMessages(
        USER,
        CONV,
        { before: { createdAt: "2026-12-07,deleted_at.not.is.null", id: MSG } },
        client,
      ),
    ).rejects.toBeInstanceOf(MessagingValidationError);
  });

  it("bloqueia leitura em nome de outro usuário", async () => {
    const { client } = createClient({ sessionUserId: OTHER });
    await expect(
      listConversationMessages(USER, CONV, undefined, client),
    ).rejects.toMatchObject({ code: "AUTH_USER_MISMATCH" });
  });
});

describe("edição, reações e busca de mensagens", () => {
  it("valida o conteúdo antes de chamar edit_chat_message", async () => {
    const { client, rpc } = createClient({
      rpc: { edit_chat_message: { data: messageRow(MSG, "2026-12-07T10:00:00Z") } },
    });

    await expect(
      editConversationMessage(USER, MSG, "   ", client),
    ).rejects.toBeInstanceOf(MessagingValidationError);
    expect(rpc).not.toHaveBeenCalled();

    const row = await editConversationMessage(USER, MSG, "  novo texto  ", client);
    expect(row.id).toBe(MSG);
    expect(rpc).toHaveBeenCalledWith("edit_chat_message", {
      p_message_id: MSG,
      p_content: "novo texto",
    });
  });

  it("alterna reação com insert ou delete restrito ao próprio usuário", async () => {
    const { client, tableCalls } = createClient({});

    await expect(
      toggleMessageReaction(USER, MSG, "👍" as never, false, client),
    ).resolves.toBe(true);
    await expect(
      toggleMessageReaction(USER, MSG, "👍" as never, true, client),
    ).resolves.toBe(false);

    const [insertCall, deleteCall] = tableCalls;
    expect(insertCall?.calls[0]).toEqual({
      method: "insert",
      args: [{ message_id: MSG, user_id: USER, emoji: "👍" }],
    });
    expect(deleteCall?.calls.map((c) => c.method)).toEqual([
      "delete",
      "eq",
      "eq",
      "eq",
    ]);
    expect(deleteCall?.calls).toContainEqual({ method: "eq", args: ["user_id", USER] });
  });

  it("recusa emoji fora da lista de reações", async () => {
    const { client } = createClient({});
    await expect(
      toggleMessageReaction(USER, MSG, "💣" as never, false, client),
    ).rejects.toBeInstanceOf(MessagingValidationError);
  });

  it("busca ignora consulta vazia e limita o número de resultados", async () => {
    const { client, rpc } = createClient({
      rpc: {
        search_conversation_messages: {
          data: [messageRow(MSG, "2026-12-07T10:00:00Z")],
        },
      },
      tables: { public_profiles: [{ data: [{ id: OTHER, username: "ana" }] }] },
    });

    await expect(searchConversationMessages(USER, CONV, "", 30, client)).resolves.toEqual([]);
    expect(rpc).not.toHaveBeenCalled();

    const results = await searchConversationMessages(USER, CONV, "olá", 999, client);
    expect(results).toHaveLength(1);
    expect(results[0]?.sender).toMatchObject({ username: "ana" });
    expect(rpc).toHaveBeenCalledWith("search_conversation_messages", {
      p_conversation_id: CONV,
      p_query: "olá",
      p_limit: 100,
    });
  });
});

describe("grupos e mensagem fixada", () => {
  it("remove membro e renomeia grupo só via RPC", async () => {
    const { client, rpc } = createClient({
      rpc: {
        remove_or_leave_group_member: { data: true },
        rename_group_conversation: { data: { id: CONV, title: "Turma A" } },
      },
    });

    await leaveOrRemoveGroupMember(USER, CONV, OTHER, client);
    expect(rpc).toHaveBeenCalledWith(
      "remove_or_leave_group_member",
      expect.objectContaining({
        p_conversation_id: CONV,
        p_target_user_id: OTHER,
      }),
    );

    await renameGroupConversation(USER, CONV, "Turma A", client);
    expect(rpc).toHaveBeenCalledWith(
      "rename_group_conversation",
      expect.objectContaining({ p_conversation_id: CONV, p_title: "Turma A" }),
    );
    expect(client.from).not.toHaveBeenCalled();
  });

  it("fixa e desafixa mensagem via set_chat_pinned_message", async () => {
    const { client, rpc } = createClient({});
    await setConversationPinnedMessage(USER, CONV, MSG, client);
    await setConversationPinnedMessage(USER, CONV, null, client);
    expect(rpc).toHaveBeenNthCalledWith(1, "set_chat_pinned_message", {
      p_conversation_id: CONV,
      p_message_id: MSG,
    });
    expect(rpc).toHaveBeenNthCalledWith(2, "set_chat_pinned_message", {
      p_conversation_id: CONV,
      p_message_id: null,
    });
  });
});

describe("notificações individuais", () => {
  it("marca como lida apenas notificação do próprio usuário ainda não lida", async () => {
    const { client, tableCalls } = createClient({});
    await expect(markNotificationRead(USER, NOTIF, client)).resolves.toBe(true);

    const calls = tableCalls[0]!.calls;
    expect(tableCalls[0]!.table).toBe("notifications");
    expect(calls).toContainEqual({ method: "eq", args: ["id", NOTIF] });
    expect(calls).toContainEqual({ method: "eq", args: ["recipient_id", USER] });
    expect(calls).toContainEqual({ method: "is", args: ["read_at", null] });
  });

  it("apaga notificação filtrando pelo destinatário", async () => {
    const { client, tableCalls } = createClient({});
    await expect(deleteNotification(USER, NOTIF, client)).resolves.toBe(true);
    expect(tableCalls[0]!.calls.map((c) => c.method)).toEqual(["delete", "eq", "eq"]);
    expect(tableCalls[0]!.calls).toContainEqual({
      method: "eq",
      args: ["recipient_id", USER],
    });
  });

  it("não aceita identificadores inválidos", async () => {
    const { client } = createClient({});
    await expect(markNotificationRead(USER, "nao-e-uuid", client)).rejects.toThrow();
    await expect(deleteNotification("x", NOTIF, client)).rejects.toThrow();
  });
});
