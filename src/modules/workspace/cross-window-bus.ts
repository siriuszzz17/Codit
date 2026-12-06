import { z } from "zod";
import { LANGUAGE_CATALOG } from "@/modules/sandbox/language-catalog";
import type { SandboxLanguage } from "@/lib/supabase/database.types";

// Janelas destacadas são somente visualizadoras: o estúdio continua único dono
// do Yjs e do salvamento automático.
const CHANNEL_PREFIX = "codit:ws:";

const languageSchema = z.custom<SandboxLanguage>(
  (value) =>
    typeof value === "string" && Object.hasOwn(LANGUAGE_CATALOG, value),
);

const stateSchema = z.object({
  tool: z.enum(["console", "preview"]),
  title: z.string(),
  logs: z.array(
    z.object({
      id: z.number(),
      level: z.enum(["log", "info", "warn", "error"]),
      text: z.string(),
    }),
  ),
  preview: z
    .object({
      language: languageSchema,
      sourceCode: z.string(),
      projectFiles: z.record(z.string(), z.string()),
      entryFile: z.string(),
      projectTitle: z.string(),
      runTrigger: z.number(),
    })
    .nullable(),
});

const messageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("hello") }),
  z.object({ type: z.literal("state"), state: stateSchema }),
  z.object({ type: z.literal("clear") }),
  z.object({ type: z.literal("viewer-closed") }),
  z.object({ type: z.literal("host-closed") }),
]);

export type DetachedState = z.infer<typeof stateSchema>;
type BusMessage = z.infer<typeof messageSchema>;

export function isValidChannelId(value: string | null): value is string {
  return (
    value !== null && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value)
  );
}

function openChannel(id: string, onMessage: (message: BusMessage) => void) {
  const channel = new BroadcastChannel(CHANNEL_PREFIX + id);
  channel.onmessage = (event: MessageEvent) => {
    const parsed = messageSchema.safeParse(event.data);
    if (parsed.success) onMessage(parsed.data);
  };
  let closed = false;
  return {
    post(message: BusMessage) {
      if (!closed) channel.postMessage(message);
    },
    close(farewell: BusMessage) {
      if (closed) return;
      channel.postMessage(farewell);
      closed = true;
      channel.close();
    },
  };
}

export function createDetachedHost(
  id: string,
  handlers: { onClear: () => void; onGone: () => void },
) {
  let latest: DetachedState | null = null;
  const channel = openChannel(id, (message) => {
    if (message.type === "hello" && latest) {
      channel.post({ type: "state", state: latest });
    } else if (message.type === "clear") {
      handlers.onClear();
    } else if (message.type === "viewer-closed") {
      handlers.onGone();
    }
  });
  return {
    publish(state: DetachedState) {
      latest = state;
      channel.post({ type: "state", state });
    },
    close: () => channel.close({ type: "host-closed" }),
  };
}

export function connectDetachedViewer(
  id: string,
  handlers: {
    onState: (state: DetachedState) => void;
    onHostClosed: () => void;
  },
) {
  const channel = openChannel(id, (message) => {
    if (message.type === "state") handlers.onState(message.state);
    else if (message.type === "host-closed") handlers.onHostClosed();
  });
  channel.post({ type: "hello" });
  return {
    clear: () => channel.post({ type: "clear" }),
    close: () => channel.close({ type: "viewer-closed" }),
  };
}
