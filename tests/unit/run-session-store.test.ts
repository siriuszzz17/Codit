import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  appendRunLog,
  appendRunOutput,
  clearRunLogs,
  disposeRunSessions,
  getRunLogs,
  MAX_RUN_LOG_ENTRIES,
  subscribeRunSession,
} from "@/modules/workspace/run-session-store";

describe("run session store", () => {
  beforeEach(() => {
    disposeRunSessions("");
  });

  it("keeps logs isolated between sessions", () => {
    appendRunLog("a:main", "log", "first");
    appendRunLog("a:win-1", "error", "second");

    expect(getRunLogs("a:main").map((entry) => entry.text)).toEqual(["first"]);
    expect(getRunLogs("a:win-1").map((entry) => entry.level)).toEqual(["error"]);
  });

  it("caps each session and keeps the most recent entries", () => {
    for (let i = 0; i < MAX_RUN_LOG_ENTRIES + 5; i += 1) {
      appendRunLog("a:main", "log", `line ${i}`);
    }

    const logs = getRunLogs("a:main");
    expect(logs).toHaveLength(MAX_RUN_LOG_ENTRIES);
    expect(logs[0]?.text).toBe("line 5");
    expect(new Set(logs.map((entry) => entry.id)).size).toBe(logs.length);
  });

  it("returns a stable snapshot until the session changes", () => {
    const empty = getRunLogs("a:main");
    expect(getRunLogs("a:main")).toBe(empty);

    appendRunLog("a:main", "log", "x");
    const filled = getRunLogs("a:main");
    expect(filled).not.toBe(empty);
    expect(getRunLogs("a:main")).toBe(filled);
  });

  it("notifies only subscribers of the changed session", () => {
    const main = vi.fn();
    const other = vi.fn();
    const unsubscribe = subscribeRunSession("a:main", main);
    subscribeRunSession("a:win-1", other);

    appendRunLog("a:main", "log", "x");
    clearRunLogs("a:main");
    unsubscribe();
    appendRunLog("a:main", "log", "y");

    expect(main).toHaveBeenCalledTimes(2);
    expect(other).not.toHaveBeenCalled();
  });

  it("disposes every session under a prefix without touching others", () => {
    appendRunLog("a:main", "log", "x");
    appendRunLog("b:main", "log", "y");

    disposeRunSessions("a:");

    expect(getRunLogs("a:main")).toEqual([]);
    expect(getRunLogs("b:main")).toHaveLength(1);
  });

  it("records non-iframe runner output by stream, skipping empty and duplicate text", () => {
    appendRunOutput("a:main", {
      info: "2 linhas afetadas",
      stdout: "oi\n",
      stderr: "",
      error: "boom",
    });
    appendRunOutput("a:main", { stderr: "same", error: "same" });

    expect(
      getRunLogs("a:main").map((entry) => [entry.level, entry.text]),
    ).toEqual([
      ["info", "2 linhas afetadas"],
      ["log", "oi"],
      ["error", "boom"],
      ["error", "same"],
    ]);
  });
});
