import { describe, expect, it, vi } from "vitest";
import {
  AiGatewayError,
  streamAssistant,
} from "@/modules/ai/ai-gateway-service";
import { describeAiError, type AiEvent } from "@/modules/ai/ai-schemas";
import { checkPatch } from "@/modules/ai/patch-apply";
import type { CoditSupabaseClient } from "@/lib/supabase/client";

const client = (token: string | null) =>
  ({
    auth: {
      getSession: async () => ({
        data: { session: token ? { access_token: token, user: { id: "u" } } : null },
        error: null,
      }),
    },
  }) as unknown as CoditSupabaseClient;

const CONFIG = { url: "https://x.supabase.co", anonKey: "anon" };
const REQUEST = {
  messages: [{ role: "user" as const, content: "oi" }],
  selection: { mode: "auto" as const },
};

function streamOf(...parts: string[]): Response {
  const encoder = new TextEncoder();
  return new Response(
    new ReadableStream({
      start(controller) {
        parts.forEach((part) => controller.enqueue(encoder.encode(part)));
        controller.close();
      },
    }),
    { headers: { "Content-Type": "text/event-stream" } },
  );
}

async function run(response: Response) {
  const events: AiEvent[] = [];
  const fetcher = vi.fn(async () => response);
  await streamAssistant(REQUEST, (e) => events.push(e), {
    client: client("jwt"),
    config: CONFIG,
    fetcher,
  });
  return { events, fetcher };
}

describe("ai gateway client", () => {
  it("parses events split across chunks and ignores unknown ones", async () => {
    const { events, fetcher } = await run(
      streamOf(
        'data: {"type":"delta","te',
        'xt":"oi"}\n\ndata: {"type":"mystery"}\n\n',
        'data: {"type":"done"}\n\n',
      ),
    );
    expect(events).toEqual([{ type: "delta", text: "oi" }, { type: "done" }]);
    expect(fetcher).toHaveBeenCalledWith(
      "https://x.supabase.co/functions/v1/ai-gateway",
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: "Bearer jwt" }),
      }),
    );
  });

  it("reports a truncated stream as an error", async () => {
    const { events } = await run(streamOf('data: {"type":"delta","text":"a"}\n\n'));
    expect(events.at(-1)).toEqual({ type: "error", code: "upstream_error" });
  });

  it("turns HTTP failures into coded errors and requires a session", async () => {
    await expect(
      run(new Response('{"code":"daily_quota"}', { status: 429 })),
    ).rejects.toMatchObject({ code: "daily_quota" });
    await expect(
      streamAssistant(REQUEST, vi.fn(), { client: client(null), config: CONFIG }),
    ).rejects.toBeInstanceOf(AiGatewayError);
    expect(describeAiError("daily_quota")).toMatch(/franquia/i);
    expect(describeAiError("whatever")).toMatch(/Não foi possível/);
  });
});

describe("patch approval", () => {
  const sent = { "a.js": "1" };

  it("allows a patch only when the file did not change since the request", () => {
    expect(checkPatch(sent, { "a.js": "1" }, { path: "a.js", content: "2", summary: "" })).toBe("update");
    expect(checkPatch(sent, { "a.js": "editado" }, { path: "a.js", content: "2", summary: "" })).toBe("conflict");
    expect(checkPatch(sent, {}, { path: "a.js", content: "2", summary: "" })).toBe("conflict");
    expect(checkPatch(sent, { "a.js": "1" }, { path: "b.js", content: "2", summary: "" })).toBe("create");
    expect(checkPatch(sent, { "a.js": "1", "b.js": "meu" }, { path: "b.js", content: "2", summary: "" })).toBe("conflict");
  });
});
