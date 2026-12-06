import { afterEach, describe, expect, it, vi } from "vitest";
import {
  connectDetachedViewer,
  createDetachedHost,
  isValidChannelId,
  type DetachedState,
} from "@/modules/workspace/cross-window-bus";

const ID = "abcdef12-0000-4000-8000-000000000001";
const STATE: DetachedState = {
  tool: "console",
  title: "Console",
  logs: [{ id: 1, level: "log", text: "oi" }],
  preview: null,
};

const closers: (() => void)[] = [];
afterEach(() => {
  while (closers.length) closers.pop()!();
});

const tick = () => new Promise((resolve) => setTimeout(resolve, 50));
const eventually = (assertion: () => void) =>
  vi.waitFor(assertion, { timeout: 3_000 });

describe("cross window bus", () => {
  it("answers a viewer with the current state and pushes later updates", async () => {
    const host = createDetachedHost(ID, { onClear: vi.fn(), onGone: vi.fn() });
    closers.push(() => host.close());
    host.publish(STATE);
    const onState = vi.fn();
    const viewer = connectDetachedViewer(ID, {
      onState,
      onHostClosed: vi.fn(),
    });
    closers.push(() => viewer.close());

    await eventually(() => expect(onState).toHaveBeenLastCalledWith(STATE));

    host.publish({ ...STATE, title: "Outro" });
    await eventually(() =>
      expect(onState).toHaveBeenLastCalledWith({ ...STATE, title: "Outro" }),
    );
  });

  it("forwards clear and departure from the viewer, and closure from the host", async () => {
    const onClear = vi.fn();
    const onGone = vi.fn();
    const onHostClosed = vi.fn();
    const host = createDetachedHost(ID, { onClear, onGone });
    const viewer = connectDetachedViewer(ID, {
      onState: vi.fn(),
      onHostClosed,
    });

    viewer.clear();
    await eventually(() => expect(onClear).toHaveBeenCalledTimes(1));

    viewer.close();
    await eventually(() => expect(onGone).toHaveBeenCalledTimes(1));

    const second = connectDetachedViewer(ID, {
      onState: vi.fn(),
      onHostClosed,
    });
    closers.push(() => second.close());
    host.close();
    await eventually(() => expect(onHostClosed).toHaveBeenCalledTimes(1));
  });

  it("discards malformed or foreign messages", async () => {
    const onState = vi.fn();
    const viewer = connectDetachedViewer(ID, {
      onState,
      onHostClosed: vi.fn(),
    });
    closers.push(() => viewer.close());
    const rogue = new BroadcastChannel(`codit:ws:${ID}`);
    closers.push(() => rogue.close());

    rogue.postMessage({ type: "state", state: { tool: "shell" } });
    rogue.postMessage("state");
    await tick();

    expect(onState).not.toHaveBeenCalled();
  });

  it("accepts only random-looking channel ids", () => {
    expect(isValidChannelId(ID)).toBe(true);
    expect(isValidChannelId("main")).toBe(false);
    expect(isValidChannelId(null)).toBe(false);
  });
});
