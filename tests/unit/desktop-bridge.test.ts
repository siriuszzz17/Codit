import { describe, expect, it, vi } from "vitest";
import { createDesktopBridge } from "@/modules/workspace/desktop-bridge";

function fakeApi() {
  const listeners = new Map<string, (event: { payload: unknown }) => void>();
  const invoke = vi.fn(async (command: string) =>
    command === "bridge_terminal_open" ? "term-1" : undefined,
  );
  return {
    invoke,
    emit: (name: string, payload: unknown) =>
      listeners.get(name)?.({ payload }),
    api: {
      invoke: invoke as never,
      listen: async (
        name: string,
        handler: (event: { payload: unknown }) => void,
      ) => {
        listeners.set(name, handler);
        return () => undefined;
      },
    },
  };
}

describe("desktop bridge", () => {
  it("resets leftovers once and keeps output that arrives before the subscriber", async () => {
    const fake = fakeApi();
    const bridge = createDesktopBridge(async () => fake.api);
    const id = await bridge.openTerminal("folder-0", 80, 24);
    fake.emit("bridge://terminal", { id, data: [111, 105] });
    const chunks: string[] = [];
    const exited = vi.fn();
    bridge.watchTerminal(
      id,
      (data) => chunks.push(new TextDecoder().decode(data)),
      exited,
    );
    fake.emit("bridge://terminal", { id, data: [33] });
    fake.emit("bridge://terminal-exit", id);
    await bridge.openTerminal("folder-0", 80, 24);

    expect(chunks.join("")).toBe("oi!");
    expect(exited).toHaveBeenCalledTimes(1);
    expect(
      fake.invoke.mock.calls.filter(([name]) => name === "bridge_reset"),
    ).toHaveLength(1);
  });

  it("delivers only well formed agent messages", async () => {
    const fake = fakeApi();
    const bridge = createDesktopBridge(async () => fake.api);
    const received: unknown[] = [];
    await bridge.watchAgent((message) => received.push(message));

    fake.emit("bridge://agent", "não é json");
    fake.emit("bridge://agent", JSON.stringify({ type: "shell" }));
    fake.emit(
      "bridge://agent",
      JSON.stringify({
        type: "event",
        sessionId: "s",
        event: { kind: "text", text: "oi" },
      }),
    );
    fake.emit("bridge://agent-exit", null);

    expect(received).toEqual([
      { type: "event", sessionId: "s", event: { kind: "text", text: "oi" } },
      { type: "exit" },
    ]);
  });
});
