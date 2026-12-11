import { describe, expect, it } from "vitest";
import {
  createSwipeTracker,
  detectTabSwipe,
  resolveAdjacentTab,
  SWIPE_MAX_DURATION_MS,
  SWIPE_MIN_DISTANCE_PX,
} from "@/modules/sandbox/tab-swipe-gesture";

const start = { x: 200, y: 100, t: 0, scrollLeft: 0 };

describe("detectTabSwipe", () => {
  it("swiping left goes to the next file, right to the previous", () => {
    expect(detectTabSwipe(start, { x: 100, y: 104, t: 200, scrollLeft: 0 })).toBe("next");
    expect(detectTabSwipe(start, { x: 300, y: 96, t: 200, scrollLeft: 0 })).toBe("previous");
  });

  it("ignores short movements below the threshold", () => {
    const end = { x: start.x - (SWIPE_MIN_DISTANCE_PX - 1), y: 100, t: 100, scrollLeft: 0 };
    expect(detectTabSwipe(start, end)).toBeNull();
  });

  it("ignores mostly vertical gestures (page scroll)", () => {
    expect(detectTabSwipe(start, { x: 120, y: 200, t: 200, scrollLeft: 0 })).toBeNull();
  });

  it("ignores slow drags", () => {
    expect(
      detectTabSwipe(start, { x: 50, y: 100, t: SWIPE_MAX_DURATION_MS + 1, scrollLeft: 0 }),
    ).toBeNull();
  });

  it("ignores gestures that scrolled the container", () => {
    expect(detectTabSwipe(start, { x: 50, y: 100, t: 200, scrollLeft: 40 })).toBeNull();
  });

  it("accepts sub-pixel scroll jitter", () => {
    expect(detectTabSwipe(start, { x: 50, y: 100, t: 200, scrollLeft: 1 })).toBe("next");
  });
});

describe("resolveAdjacentTab", () => {
  const tabs = ["index.html", "styles.css", "script.js"];

  it("moves forward and backward without wrapping", () => {
    expect(resolveAdjacentTab(tabs, "index.html", "next")).toBe("styles.css");
    expect(resolveAdjacentTab(tabs, "styles.css", "previous")).toBe("index.html");
    expect(resolveAdjacentTab(tabs, "script.js", "next")).toBeNull();
    expect(resolveAdjacentTab(tabs, "index.html", "previous")).toBeNull();
  });

  it("returns null with a single tab or an unknown active file", () => {
    expect(resolveAdjacentTab(["main.py"], "main.py", "next")).toBeNull();
    expect(resolveAdjacentTab(tabs, "nope.js", "next")).toBeNull();
  });
});

describe("createSwipeTracker (U3: pointercancel no meio do gesto)", () => {
  it("decide no pointermove, mesmo que o navegador cancele depois", () => {
    const tracker = createSwipeTracker();
    tracker.down(start);
    expect(tracker.move({ x: 180, y: 101, t: 40, scrollLeft: 0 })).toBeNull();
    expect(tracker.move({ x: 120, y: 102, t: 90, scrollLeft: 0 })).toBe("next");
    tracker.cancel();
    expect(tracker.up({ x: 60, y: 102, t: 140, scrollLeft: 0 })).toBeNull();
  });

  it("não dispara duas vezes no mesmo gesto", () => {
    const tracker = createSwipeTracker();
    tracker.down(start);
    expect(tracker.move({ x: 100, y: 100, t: 80, scrollLeft: 0 })).toBe("next");
    expect(tracker.move({ x: 60, y: 100, t: 120, scrollLeft: 0 })).toBeNull();
    expect(tracker.up({ x: 40, y: 100, t: 150, scrollLeft: 0 })).toBeNull();
  });

  it("sem pointermove ainda decide no pointerup", () => {
    const tracker = createSwipeTracker();
    tracker.down(start);
    expect(tracker.up({ x: 320, y: 100, t: 150, scrollLeft: 0 })).toBe("previous");
  });

  it("cancelamento sem deslocamento suficiente não dispara", () => {
    const tracker = createSwipeTracker();
    tracker.down(start);
    expect(tracker.move({ x: 190, y: 100, t: 30, scrollLeft: 0 })).toBeNull();
    tracker.cancel();
    expect(tracker.up({ x: 20, y: 100, t: 100, scrollLeft: 0 })).toBeNull();
  });
});
