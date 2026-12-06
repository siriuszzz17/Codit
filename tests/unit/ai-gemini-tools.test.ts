import { describe, expect, it } from "vitest";
import { KEYBOARD_SHORTCUT_GROUPS } from "@/components/layout/command-palette";
import {
  buildRequestBody,
  createOpenAiCompatStream,
  type ProviderCall,
} from "../../supabase/functions/_shared/ai/openai-compat";

const call = (extra: Partial<ProviderCall> = {}): ProviderCall => ({
  provider: "gemini",
  model: "gemini-3.5-flash",
  apiKey: "k",
  maxOutputTokens: 100,
  messages: [{ role: "user", content: "oi" }],
  tools: [],
  ...extra,
});

const SIGNED = { google: { thought_signature: "assinatura" } };

async function streamed(chunks: unknown[]) {
  const body = chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("");
  const stream = createOpenAiCompatStream({
    fetcher: async () => new Response(body),
  });
  return stream(call(), () => undefined);
}

const delta = (...tool_calls: unknown[]) => ({
  choices: [{ delta: { tool_calls } }],
});

describe("gemini tool calls", () => {
  it("keeps the thought signature and sends it back with the call", async () => {
    const result = await streamed([
      delta({
        id: "a",
        extra_content: SIGNED,
        function: { name: "read_file", arguments: "{}" },
      }),
    ]);
    expect(result.toolCalls[0]?.extra).toEqual(SIGNED);
    const sent = buildRequestBody(
      call({
        messages: [
          { role: "assistant", content: "", toolCalls: result.toolCalls },
        ],
      }),
    );
    expect(sent.messages[0]).toMatchObject({
      tool_calls: [{ id: "a", extra_content: SIGNED }],
    });
  });

  it("uses the documented placeholder only for Gemini when no signature came", () => {
    const messages: ProviderCall["messages"] = [
      {
        role: "assistant",
        content: "",
        toolCalls: [
          { id: "a", name: "x", arguments: "{}" },
          { id: "b", name: "x", arguments: "{}" },
        ],
      },
    ];
    const gemini = JSON.stringify(buildRequestBody(call({ messages })));
    expect(gemini.match(/skip_thought_signature_validator/g)).toHaveLength(1);
    expect(
      JSON.stringify(buildRequestBody(call({ messages, provider: "groq" }))),
    ).not.toContain("extra_content");
  });

  it("keeps parallel calls apart when the stream omits the index", async () => {
    const result = await streamed([
      delta({ id: "a", function: { name: "list_files", arguments: "{}" } }),
      delta({
        id: "b",
        function: { name: "read_file", arguments: '{"path":' },
      }),
      delta({ function: { arguments: '"a.js"}' } }),
    ]);
    expect(result.toolCalls.map((c) => [c.id, c.name, c.arguments])).toEqual([
      ["a", "list_files", "{}"],
      ["b", "read_file", '{"path":"a.js"}'],
    ]);
  });
});

describe("studio shortcuts", () => {
  it("lists the editor shortcuts in the general shortcuts screen", () => {
    const studio = KEYBOARD_SHORTCUT_GROUPS.find(
      (group) => group.id === "studio",
    );
    const keys = studio?.items.map((item) => item.keys.join("+")) ?? [];
    expect(keys).toEqual(
      expect.arrayContaining([
        "Ctrl+S",
        "Ctrl+P",
        "Ctrl+F",
        "F5",
        "Ctrl+B",
        "Ctrl+J",
        "Ctrl+W",
        "Ctrl+/",
        "Alt+↑/↓",
        "Ctrl+D",
        "F11",
      ]),
    );
  });
});
