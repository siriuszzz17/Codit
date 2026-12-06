import { describe, expect, it } from "vitest";
import {
  chatModels,
  parseStoredChoice,
  splitReply,
} from "@/modules/ai/model-choice";
import { looksLikeApiKey } from "../../supabase/functions/_shared/ai/providers";
import { validateGatewayRequest } from "../../supabase/functions/_shared/ai/request";

describe("model choice", () => {
  it("never accepts an API key where a model id belongs", () => {
    for (const key of [
      "AQ.Ab8RN6exemplo000000000000",
      "AIzaSyExemplo0000000000",
      "sk-ant-exemplo000000",
      "gsk_exemplo0000000000",
    ]) {
      expect(looksLikeApiKey(key)).toBe(true);
      const request = validateGatewayRequest({
        messages: [{ role: "user", content: "oi" }],
        selection: {
          mode: "manual",
          provider: "gemini",
          model: key,
          tier: "byok",
        },
      });
      expect(request.ok).toBe(false);
    }
    expect(looksLikeApiKey("gemini-3.5-flash")).toBe(false);
    expect(looksLikeApiKey("@cf/meta/llama-3.3-70b-instruct-fp8-fast")).toBe(
      false,
    );
  });

  it("lists only models that can chat, filtered by the search", () => {
    const models = [
      "gemini-3.5-flash",
      "gemini-3.5-pro",
      "text-embedding-004",
      "gemini-3.5-flash-preview-tts",
      "imagen-4",
      "whisper-large-v3",
    ];
    expect(chatModels(models, "")).toEqual([
      "gemini-3.5-flash",
      "gemini-3.5-pro",
    ]);
    expect(chatModels(models, "PRO")).toEqual(["gemini-3.5-pro"]);
  });

  it("restores a saved choice and ignores broken or key-like ones", () => {
    const saved = {
      mode: "manual",
      provider: "gemini",
      model: "gemini-3.5-flash",
      tier: "byok",
    };
    expect(parseStoredChoice(JSON.stringify(saved))).toEqual(saved);
    expect(
      parseStoredChoice(
        JSON.stringify({ ...saved, model: "AQ.Ab8RN6exemplo000000000000" }),
      ),
    ).toBeNull();
    expect(parseStoredChoice("{")).toBeNull();
    expect(parseStoredChoice(null)).toBeNull();
  });

  it("separates code blocks from the reply, including one still streaming", () => {
    expect(splitReply("Veja:\n```js\nconst a = 1;\n```\nPronto.")).toEqual([
      { code: false, text: "Veja:" },
      { code: true, text: "const a = 1;" },
      { code: false, text: "Pronto." },
    ]);
    expect(splitReply("```\nparcial")).toEqual([
      { code: true, text: "parcial" },
    ]);
  });
});
