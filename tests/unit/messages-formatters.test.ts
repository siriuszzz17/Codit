import { describe, expect, it } from "vitest";
import {
  filterConversationsList,
  formatDateSeparatorLabel,
  formatInboxTimestamp,
  formatLastSeenLabel,
  formatShortTime,
  getDayKey,
  getFirstName,
} from "@/components/messaging/workspace/messages-formatters";
import type { ConversationSummary } from "@/modules/messaging/messaging-service";

describe("messages workspace formatters", () => {
  it("formats short time and day keys safely", () => {
    expect(formatShortTime(null)).toBe("");
    expect(formatShortTime("invalid")).toBe("");
    expect(formatShortTime("2026-12-03T15:30:00.000Z")).toMatch(/^\d{2}:\d{2}$/);
    expect(getDayKey("invalid")).toBe("");
    expect(getDayKey("2026-12-03T15:30:00.000Z")).toMatch(/^\d{4}-\d{1,2}-\d{1,2}$/);
  });

  it("formats inbox timestamps and date separators for today and recent times", () => {
    const nowIso = new Date().toISOString();
    expect(formatInboxTimestamp(nowIso)).toBe("agora");
    expect(formatDateSeparatorLabel(nowIso)).toBe("Hoje");
    expect(formatLastSeenLabel(nowIso)).toBe("Ativo agora");
    expect(formatLastSeenLabel(null)).toBeNull();
  });

  it("extracts first name with username fallback", () => {
    expect(getFirstName("Ana Paula Silva", "anapaula")).toBe("Ana");
    expect(getFirstName("", "anapaula")).toBe("@anapaula");
    expect(getFirstName(null)).toBe("Amigo");
  });

  it("filters conversations by inbox tab and query", () => {
    const items = [
      {
        conversation: { id: "c1", kind: "direct" },
        displayTitle: "Lucas Mendes",
        unreadCount: 2,
        members: [
          { profile: { username: "lucas", full_name: "Lucas Mendes" } },
        ],
      },
      {
        conversation: { id: "c2", kind: "group" },
        displayTitle: "Grupo React",
        unreadCount: 0,
        members: [
          { profile: { username: "bia", full_name: "Beatriz" } },
        ],
      },
    ] as unknown as ConversationSummary[];

    expect(filterConversationsList(items, "all", "")).toHaveLength(2);
    expect(filterConversationsList(items, "unread", "").map((i) => i.conversation.id)).toEqual(["c1"]);
    expect(filterConversationsList(items, "groups", "").map((i) => i.conversation.id)).toEqual(["c2"]);
    expect(filterConversationsList(items, "all", "@bia").map((i) => i.conversation.id)).toEqual(["c2"]);
  });
});
