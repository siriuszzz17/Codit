import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { afterAll, describe, expect, it, vi } from "vitest";
import { createClaudeAdapter } from "../../sidecar/src/adapters/claude.mjs";
import { createCodexAdapter } from "../../sidecar/src/adapters/codex.mjs";
import { createSidecar, MAX_AGENT_SESSIONS } from "../../sidecar/src/core.mjs";
import { handleMcpMessage } from "../../sidecar/src/mcp.mjs";
import { resolveInside } from "../../sidecar/src/paths.mjs";

const root = mkdtempSync(path.join(tmpdir(), "codit-sidecar-"));
const project = path.join(root, "project");
const outside = path.join(root, "outside");
mkdirSync(project);
mkdirSync(outside);
writeFileSync(path.join(project, "a.js"), "const total = 1;\n");
writeFileSync(path.join(project, ".env"), "SECRET=1\n");
writeFileSync(path.join(outside, "x.txt"), "fora\n");
symlinkSync(outside, path.join(project, "link"), "junction");
afterAll(() => rmSync(root, { recursive: true, force: true }));

const tick = () => new Promise((resolve) => setTimeout(resolve, 20));
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Msg = Record<string, any>;

describe("path containment", () => {
  it("rejects traversal, absolute paths and links that leave the project", async () => {
    expect(await resolveInside(project, "a.js")).toContain("a.js");
    expect(await resolveInside(project, "novo/arquivo.js")).toContain(
      "arquivo.js",
    );
    for (const escape of [
      "../outside/x.txt",
      path.join(outside, "x.txt"),
      "link/x.txt",
      "link/novo.js",
    ]) {
      expect(await resolveInside(project, escape)).toBeNull();
    }
  });
});

function fakeAdapter() {
  const sessions: Msg[] = [];
  return {
    sessions,
    adapter: {
      id: "fake",
      label: "Fake",
      capabilities: ["approve", "cancel"],
      detect: async () => ({ available: true, reason: null }),
      createSession: async ({ emit, requestApproval }: Msg) => {
        const session = {
          send: vi.fn(async () => {
            const allowed = await requestApproval({
              kind: "command",
              summary: "rm x",
              detail: "",
            });
            emit({ kind: "text", text: allowed ? "aprovado" : "negado" });
          }),
          cancel: vi.fn(),
          close: vi.fn(),
        };
        sessions.push(session);
        return session;
      },
    },
  };
}

function startSidecar() {
  const out: Msg[] = [];
  const exit = vi.fn();
  const fake = fakeAdapter();
  const sidecar = createSidecar({
    adapters: [fake.adapter],
    write: (m: Msg) => out.push(m),
    exit,
  });
  const say = (m: Msg) => sidecar.handleLine(JSON.stringify(m));
  return { out, exit, fake, sidecar, say };
}

describe("sidecar core", () => {
  it("exits on a missing or wrong token", async () => {
    const first = startSidecar();
    await first.say({ type: "detect" });
    expect(first.exit).toHaveBeenCalledWith(1);

    const second = startSidecar();
    await second.say({ type: "init", token: "t" });
    await second.say({ type: "detect", token: "errado" });
    expect(second.exit).toHaveBeenCalledWith(1);
    expect(second.out).toEqual([]);
  });

  it("detects agents, mirrors approvals and defaults to deny on close", async () => {
    const { out, fake, say } = startSidecar();
    await say({ type: "init", token: "t" });
    await say({ type: "detect", token: "t" });
    expect(out.at(-1)?.agents[0]).toMatchObject({
      id: "fake",
      available: true,
    });

    await say({
      type: "start",
      token: "t",
      sessionId: "s1",
      agent: "fake",
      cwd: project,
    });
    void say({ type: "send", token: "t", sessionId: "s1", prompt: "vai" });
    await tick();
    const request = out.find((m) => m.event?.kind === "approval")!;
    await say({
      type: "approve",
      token: "t",
      sessionId: "s1",
      requestId: request.event.requestId,
      allow: true,
    });
    await tick();
    expect(out.some((m) => m.event?.text === "aprovado")).toBe(true);

    void say({ type: "send", token: "t", sessionId: "s1", prompt: "de novo" });
    await tick();
    await say({ type: "close", token: "t", sessionId: "s1" });
    await tick();
    expect(fake.sessions[0]!.close).toHaveBeenCalled();
    expect(out.some((m) => m.event?.text === "negado")).toBe(true);
  });

  it("limits concurrent sessions and rejects unknown agents", async () => {
    const { out, say } = startSidecar();
    await say({ type: "init", token: "t" });
    await say({
      type: "start",
      token: "t",
      sessionId: "z",
      agent: "outro",
      cwd: project,
    });
    expect(out.at(-1)?.event.kind).toBe("error");
    for (let i = 0; i <= MAX_AGENT_SESSIONS; i += 1) {
      await say({
        type: "start",
        token: "t",
        sessionId: `s${i}`,
        agent: "fake",
        cwd: project,
      });
    }
    expect(out.at(-1)?.event).toMatchObject({ kind: "error" });
  });
});

describe("codex adapter", () => {
  it("handshakes, streams deltas and answers approval requests", async () => {
    const stdin = new PassThrough();
    const stdout = new PassThrough();
    const sent: Msg[] = [];
    const reply = (m: Msg) => stdout.write(`${JSON.stringify(m)}\n`);
    stdin.on("data", (chunk) => {
      for (const line of chunk.toString().split("\n").filter(Boolean)) {
        const msg = JSON.parse(line);
        sent.push(msg);
        if (msg.method === "initialize") reply({ id: msg.id, result: {} });
        if (msg.method === "thread/start")
          reply({ id: msg.id, result: { thread: { id: "thr" } } });
        if (msg.method === "turn/start") {
          reply({ id: msg.id, result: { turn: { id: "turn" } } });
          reply({ method: "item/agentMessage/delta", params: { delta: "oi" } });
          reply({
            id: 99,
            method: "item/commandExecution/requestApproval",
            params: { command: "ls", cwd: project },
          });
        }
        if (msg.id === 99)
          reply({
            method: "turn/completed",
            params: { turn: { status: "completed" } },
          });
      }
    });
    const child = {
      stdin,
      stdout,
      stderr: new PassThrough(),
      kill: vi.fn(),
      on: vi.fn(),
    };
    const adapter = createCodexAdapter({ spawn: () => child as never });
    const events: Msg[] = [];
    const requestApproval = vi.fn(async () => false);
    const session = await adapter.createSession({
      cwd: project,
      resumeId: undefined,
      emit: (e: Msg) => events.push(e),
      requestApproval,
    });
    await session.send("olá");

    expect(sent.map((m) => m.method).filter(Boolean)).toEqual([
      "initialize",
      "initialized",
      "thread/start",
      "turn/start",
    ]);
    expect(sent.find((m) => m.method === "thread/start")?.params).toMatchObject(
      { cwd: project, approvalPolicy: "untrusted", sandbox: "read-only" },
    );
    expect(requestApproval).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "command", summary: "ls" }),
    );
    expect(sent.find((m) => m.id === 99)?.result).toEqual({
      decision: "decline",
    });
    expect(events.map((e) => e.kind)).toEqual(["session", "text", "done"]);
    session.close();
    expect(child.kill).toHaveBeenCalled();
  });
});

describe("claude adapter", () => {
  it("is unavailable without the user's API key", async () => {
    const adapter = createClaudeAdapter({
      load: async () => ({ query: vi.fn() }),
      env: {} as never,
    });
    expect(await adapter.detect()).toMatchObject({ available: false });
  });

  it("asks before running commands and denies paths outside the project", async () => {
    let options: Msg = {};
    const query = ({ options: received }: Msg) => {
      options = received;
      return (async function* () {
        yield { type: "system", subtype: "init", session_id: "abc" };
        yield {
          type: "assistant",
          message: { content: [{ type: "text", text: "feito" }] },
        };
        yield { type: "result", subtype: "success" };
      })();
    };
    const adapter = createClaudeAdapter({
      load: async () => ({ query }),
      env: { ANTHROPIC_API_KEY: "k" } as never,
    });
    const events: Msg[] = [];
    const requestApproval = vi.fn(async () => true);
    const session = await adapter.createSession({
      cwd: project,
      resumeId: undefined,
      emit: (e: Msg) => events.push(e),
      requestApproval,
    });
    await session.send("vai");

    expect(events.map((e) => e.kind)).toEqual(["session", "text", "done"]);
    expect(options).toMatchObject({
      cwd: project,
      permissionMode: "default",
      settingSources: [],
    });
    const hook = options.hooks.PreToolUse[0].hooks[0];
    const decide = async (tool_name: string, tool_input: Msg) =>
      (await hook({ tool_name, tool_input })).hookSpecificOutput
        ?.permissionDecision;
    expect(await decide("Bash", { command: "ls" })).toBe("ask");
    expect(
      await decide("Read", { file_path: path.join(outside, "x.txt") }),
    ).toBe("deny");
    expect(await decide("Write", { file_path: "link/x.txt" })).toBe("deny");
    expect(await decide("Glob", { path: outside })).toBe("deny");
    expect(await decide("Glob", { pattern: "../**" })).toBe("deny");
    expect(await decide("Read", { file_path: "a.js" })).toBeUndefined();
    expect(
      await options.canUseTool("Bash", { command: "ls" }, {}),
    ).toMatchObject({ behavior: "allow" });
    requestApproval.mockResolvedValueOnce(false);
    expect(
      await options.canUseTool("Bash", { command: "ls" }, {}),
    ).toMatchObject({ behavior: "deny" });
  });
});

describe("mcp server", () => {
  const call = (method: string, params: Msg = {}): Promise<Msg | null> =>
    handleMcpMessage(project, { jsonrpc: "2.0", id: 1, method, params });

  it("exposes read-only tools scoped to the project", async () => {
    expect(
      (await call("initialize", { protocolVersion: "2025-06-18" }))?.result
        .serverInfo.name,
    ).toBe("codit");
    expect(
      (await call("tools/list"))?.result.tools.map((t: Msg) => t.name),
    ).toEqual(["list_files", "read_file", "search_text"]);
    const listing = (await call("tools/call", { name: "list_files" }))?.result
      .content[0].text;
    expect(listing).toContain("a.js");
    expect(listing).not.toContain(".env");
    expect(listing).not.toContain("x.txt");
    expect(
      (
        await call("tools/call", {
          name: "read_file",
          arguments: { path: "a.js" },
        })
      )?.result.content[0].text,
    ).toContain("total");
    for (const bad of [".env", "../outside/x.txt", "link/x.txt"]) {
      expect(
        (
          await call("tools/call", {
            name: "read_file",
            arguments: { path: bad },
          })
        )?.result.isError,
      ).toBe(true);
    }
    expect(
      (
        await call("tools/call", {
          name: "search_text",
          arguments: { query: "SECRET" },
        })
      )?.result.content[0].text,
    ).not.toContain("SECRET=1");
    expect((await call("write_file"))?.error.code).toBe(-32601);
    expect(
      await handleMcpMessage(project, {
        jsonrpc: "2.0",
        method: "notifications/initialized",
      }),
    ).toBeNull();
  });
});
