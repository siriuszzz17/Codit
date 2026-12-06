import os from "node:os";
import { describe, expect, it } from "vitest";
import { codexLaunch } from "../../sidecar/src/adapters/codex.mjs";

describe("codex launch", () => {
  it("never resolves the CLI from the project folder", () => {
    const launch = codexLaunch(["app-server"], "win32");
    expect(launch.command).toBe("codex app-server");
    expect(launch.args).toEqual([]);
    expect(launch.options.cwd).toBe(os.homedir());
    expect(launch.options.env.NoDefaultCurrentDirectoryInExePath).toBe("1");
    expect(codexLaunch(["--version"], "linux")).toMatchObject({
      command: "codex",
      args: ["--version"],
      options: { shell: false },
    });
  });
});
