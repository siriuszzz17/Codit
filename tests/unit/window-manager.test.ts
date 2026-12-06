import { describe, expect, it } from "vitest";
import {
  clampWindowRect,
  clampWorkspace,
  closeWindow,
  EMPTY_WORKSPACE,
  focusWindow,
  MAX_WORKSPACE_WINDOWS,
  minimizeWindow,
  openWindow,
  parseWorkspace,
  restoreWindow,
  setWindowRect,
  setWindowSource,
  toggleMaximizeWindow,
  type WorkspaceState,
} from "@/modules/workspace/window-manager";

const BOUNDS = { width: 1200, height: 800 };

function openTwo(): WorkspaceState {
  return openWindow(openWindow(EMPTY_WORKSPACE, "console"), "preview");
}

describe("workspace window manager", () => {
  it("opens windows with unique ids and focuses the newest on top", () => {
    const state = openTwo();
    const [first, second] = state.windows;

    expect(first?.id).not.toBe(second?.id);
    expect(second?.z).toBeGreaterThan(first?.z ?? 0);
    expect(state.focusedId).toBe(second?.id);
    expect(first?.source).toBe("main");
    expect(second?.source).toBe(second?.id);
  });

  it("raises a window when focused", () => {
    const state = openTwo();
    const firstId = state.windows[0]!.id;
    const focused = focusWindow(state, firstId);

    expect(focused.focusedId).toBe(firstId);
    expect(focused.windows[0]!.z).toBeGreaterThan(focused.windows[1]!.z);
  });

  it("moves focus to the next visible window on minimize and restores it", () => {
    const state = openTwo();
    const [first, second] = state.windows;
    const minimized = minimizeWindow(state, second!.id);

    expect(minimized.windows[1]!.state).toBe("minimized");
    expect(minimized.focusedId).toBe(first!.id);

    const restored = restoreWindow(minimized, second!.id);
    expect(restored.windows[1]!.state).toBe("open");
    expect(restored.focusedId).toBe(second!.id);
  });

  it("toggles maximize", () => {
    const state = openTwo();
    const id = state.windows[0]!.id;
    const maximized = toggleMaximizeWindow(state, id);

    expect(maximized.windows[0]!.state).toBe("maximized");
    expect(toggleMaximizeWindow(maximized, id).windows[0]!.state).toBe("open");
  });

  it("rebinds consoles to main when their preview window closes", () => {
    const state = openTwo();
    const [consoleWindow, preview] = state.windows;
    const bound = setWindowSource(state, consoleWindow!.id, preview!.id);
    expect(bound.windows[0]!.source).toBe(preview!.id);

    const closed = closeWindow(bound, preview!.id);
    expect(closed.windows).toHaveLength(1);
    expect(closed.windows[0]!.source).toBe("main");
    expect(closed.focusedId).toBe(consoleWindow!.id);
  });

  it("refuses to open beyond the window limit", () => {
    let state = EMPTY_WORKSPACE;
    for (let i = 0; i < MAX_WORKSPACE_WINDOWS + 3; i += 1) {
      state = openWindow(state, "console");
    }
    expect(state.windows).toHaveLength(MAX_WORKSPACE_WINDOWS);
  });

  it("clamps rects to minimum size and keeps them inside the bounds", () => {
    expect(
      clampWindowRect({ x: -50, y: 5000, width: 10, height: 10 }, BOUNDS),
    ).toEqual({ x: 0, y: 640, width: 280, height: 160 });
    expect(
      clampWindowRect({ x: 1100, y: 0, width: 4000, height: 300 }, BOUNDS),
    ).toEqual({ x: 0, y: 0, width: 1200, height: 300 });
  });

  it("applies the clamp when moving or resizing", () => {
    const state = openTwo();
    const id = state.windows[0]!.id;
    const moved = setWindowRect(
      state,
      id,
      { x: 9999, y: 9999, width: 400, height: 300 },
      BOUNDS,
    );
    expect(moved.windows[0]!.rect).toEqual({
      x: 800,
      y: 500,
      width: 400,
      height: 300,
    });
  });

  it("re-fits every window and keeps identity when nothing is out of bounds", () => {
    const state = openTwo();
    expect(clampWorkspace(state, BOUNDS)).toBe(state);

    const small = clampWorkspace(state, { width: 400, height: 300 });
    expect(small.windows.map((item) => item.rect)).toEqual([
      { x: 0, y: 40, width: 400, height: 260 },
      { x: 0, y: 0, width: 400, height: 300 },
    ]);
  });

  it("round-trips persisted state and never reuses ids afterwards", () => {
    const state = openTwo();
    const parsed = parseWorkspace(JSON.stringify(state));

    expect(parsed).toEqual(state);
    const next = openWindow(parsed, "console");
    expect(new Set(next.windows.map((item) => item.id)).size).toBe(3);
  });

  it("falls back to an empty workspace for corrupt or foreign data", () => {
    expect(parseWorkspace(null)).toEqual(EMPTY_WORKSPACE);
    expect(parseWorkspace("{nope")).toEqual(EMPTY_WORKSPACE);
    expect(parseWorkspace('{"version":1,"windows":[]}')).toEqual(EMPTY_WORKSPACE);
    expect(
      parseWorkspace('{"version":2,"nextId":1,"focusedId":null,"windows":[{}]}'),
    ).toEqual(EMPTY_WORKSPACE);
  });
});
