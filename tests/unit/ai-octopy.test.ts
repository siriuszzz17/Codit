import { describe, expect, it } from "vitest";
import { buildSystemPrompt } from "../../supabase/functions/_shared/ai/policy";
import {
  modelListHeaders,
  PROVIDERS,
} from "../../supabase/functions/_shared/ai/providers";
import { validateGatewayRequest } from "../../supabase/functions/_shared/ai/request";

describe("octopy assistant", () => {
  it("introduces itself as Octopy", () => {
    const prompt = buildSystemPrompt({
      manifest: "",
      projectInstructions: "",
      userPreferences: "",
      hasProject: false,
    });
    expect(prompt.startsWith("Você é o Octopy")).toBe(true);
  });

  it("accepts a personal Claude key with the headers Anthropic documents", () => {
    expect(PROVIDERS.anthropic).toMatchObject({
      byok: true,
      baseUrl: "https://api.anthropic.com/v1",
    });
    expect(modelListHeaders("anthropic", "k")).toEqual({
      Authorization: "Bearer k",
      "anthropic-version": "2023-06-01",
    });
    expect(modelListHeaders("openai", "k")).toEqual({
      Authorization: "Bearer k",
    });
    const request = validateGatewayRequest({
      action: "chat",
      messages: [{ role: "user", content: "oi" }],
      selection: {
        mode: "manual",
        provider: "anthropic",
        model: "claude-sonnet-5-5",
        tier: "byok",
      },
    });
    expect(request.ok).toBe(true);
  });
});
