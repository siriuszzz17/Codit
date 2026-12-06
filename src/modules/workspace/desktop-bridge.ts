import { z } from "zod";

/** Cliente da ponte local; só existe no aplicativo desktop (Tauri). */

interface TauriApi {
  invoke: <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
  listen: (
    event: string,
    handler: (event: { payload: unknown }) => void,
  ) => Promise<() => void>;
}

const folderSchema = z.object({
  id: z.string(),
  path: z.string(),
  name: z.string(),
});

const agentEventSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("ready") }),
  z.object({ kind: z.literal("session"), resumeId: z.string() }),
  z.object({ kind: z.literal("text"), text: z.string() }),
  z.object({ kind: z.literal("done"), status: z.string() }),
  z.object({ kind: z.literal("error"), message: z.string() }),
  z.object({ kind: z.literal("closed") }),
  z.object({
    kind: z.literal("approval"),
    requestId: z.string(),
    category: z.string(),
    summary: z.string(),
    detail: z.string(),
    cwd: z.string(),
  }),
]);

const agentMessageSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("detected"),
    agents: z.array(
      z.object({
        id: z.string(),
        label: z.string(),
        available: z.boolean(),
        reason: z.string().nullable(),
      }),
    ),
  }),
  z.object({
    type: z.literal("event"),
    sessionId: z.string(),
    event: agentEventSchema,
  }),
]);

export type AuthorizedFolder = z.infer<typeof folderSchema>;
export type AgentEvent = z.infer<typeof agentEventSchema>;
export type AgentMessage =
  z.infer<typeof agentMessageSchema> | { type: "exit" };
export type AgentInfo = Extract<
  z.infer<typeof agentMessageSchema>,
  { type: "detected" }
>["agents"][number];

const MAX_PENDING_CHUNKS = 500;

interface TerminalChannel {
  pending: Uint8Array[];
  exited: boolean;
  onData?: (data: Uint8Array) => void;
  onExit?: () => void;
}

export function createDesktopBridge(load: () => Promise<TauriApi>) {
  const terminals = new Map<string, TerminalChannel>();
  const agentListeners = new Set<(message: AgentMessage) => void>();
  const folders = new Map<string, AuthorizedFolder>();
  let ready: Promise<TauriApi> | null = null;

  const channel = (id: string) => {
    let entry = terminals.get(id);
    if (!entry) {
      entry = { pending: [], exited: false };
      terminals.set(id, entry);
    }
    return entry;
  };
  const broadcast = (message: AgentMessage) =>
    agentListeners.forEach((listener) => listener(message));

  async function setup(): Promise<TauriApi> {
    const api = await load();
    // Os ouvintes vêm antes de qualquer processo para não perder a saída inicial.
    await api.listen("bridge://terminal", ({ payload }) => {
      const { id, data } = payload as { id: string; data: number[] };
      const entry = channel(id);
      const bytes = Uint8Array.from(data);
      if (entry.onData) entry.onData(bytes);
      else if (entry.pending.length < MAX_PENDING_CHUNKS) {
        entry.pending.push(bytes);
      }
    });
    await api.listen("bridge://terminal-exit", ({ payload }) => {
      const entry = channel(String(payload));
      entry.exited = true;
      entry.onExit?.();
    });
    await api.listen("bridge://agent", ({ payload }) => {
      let raw: unknown;
      try {
        raw = JSON.parse(String(payload));
      } catch {
        return;
      }
      const parsed = agentMessageSchema.safeParse(raw);
      if (parsed.success) broadcast(parsed.data);
    });
    await api.listen("bridge://agent-exit", () => broadcast({ type: "exit" }));
    await api.invoke("bridge_reset");
    return api;
  }

  const connect = () => (ready ??= setup());
  async function call<T>(command: string, args?: Record<string, unknown>) {
    return (await connect()).invoke<T>(command, args);
  }

  return {
    /** Pasta já autorizada nesta execução para o escopo (projeto). */
    folderFor: (scope: string) => folders.get(scope) ?? null,
    async pickFolder(scope: string): Promise<AuthorizedFolder | null> {
      const picked = await call<unknown>("bridge_pick_folder");
      const parsed = folderSchema.safeParse(picked);
      if (!parsed.success) return null;
      folders.set(scope, parsed.data);
      return parsed.data;
    },
    openTerminal: (folderId: string, cols: number, rows: number) =>
      call<string>("bridge_terminal_open", { folderId, cols, rows }),
    watchTerminal(
      id: string,
      onData: (data: Uint8Array) => void,
      onExit: () => void,
    ) {
      const entry = channel(id);
      entry.onData = onData;
      entry.onExit = onExit;
      entry.pending.splice(0).forEach(onData);
      if (entry.exited) onExit();
    },
    writeTerminal: (id: string, data: string) =>
      call<void>("bridge_terminal_write", { id, data }),
    resizeTerminal: (id: string, cols: number, rows: number) =>
      call<void>("bridge_terminal_resize", { id, cols, rows }),
    async closeTerminal(id: string) {
      terminals.delete(id);
      await call<void>("bridge_terminal_close", { id });
    },
    async watchAgent(listener: (message: AgentMessage) => void) {
      agentListeners.add(listener);
      await connect();
      return () => void agentListeners.delete(listener);
    },
    sendAgent: (message: Record<string, unknown>) =>
      call<void>("bridge_agent_send", { message }),
    agentModulesDir: () => call<string>("bridge_agent_modules_dir"),
  };
}

export const desktopBridge = createDesktopBridge(async () => {
  const [{ invoke }, { listen }] = await Promise.all([
    import("@tauri-apps/api/core"),
    import("@tauri-apps/api/event"),
  ]);
  return { invoke, listen };
});
