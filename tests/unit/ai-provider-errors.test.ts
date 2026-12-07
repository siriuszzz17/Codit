import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { describeAiError } from "@/modules/ai/ai-schemas";
import { createOpenAiCompatStream } from "../../supabase/functions/_shared/ai/openai-compat";

const CALL = {
  provider: "openai" as const,
  model: "gpt-test",
  apiKey: "test-key",
  maxOutputTokens: 100,
  messages: [{ role: "user" as const, content: "oi" }],
  tools: [],
};

const failWith = (status: number, body: unknown) =>
  createOpenAiCompatStream({
    fetcher: async () => new Response(JSON.stringify(body), { status }),
  })(CALL, () => {});

describe("erros do provedor de IA", () => {
  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("reporta saldo insuficiente (DeepSeek 402)", async () => {
    await expect(
      failWith(402, { error: { message: "Insufficient Balance" } }),
    ).rejects.toMatchObject({ code: "no_credit" });
  });

  it("separa cota esgotada de excesso de pedidos (OpenAI 429)", async () => {
    await expect(
      failWith(429, { error: { code: "insufficient_quota" } }),
    ).rejects.toMatchObject({ code: "no_credit" });
    await expect(
      failWith(429, { error: { code: "rate_limit_exceeded" } }),
    ).rejects.toMatchObject({ code: "rate_limited" });
  });

  it("reconhece chave inválida do Gemini, que responde 400", async () => {
    await expect(
      failWith(400, [{ error: { details: [{ reason: "API_KEY_INVALID" }] } }]),
    ).rejects.toMatchObject({ code: "auth_error" });
  });

  it("nunca registra a mensagem do provedor no log", async () => {
    await expect(
      failWith(400, { error: { message: "segredo sk-123", code: "x_y" } }),
    ).rejects.toMatchObject({ code: "bad_request" });

    const logged = vi.mocked(console.warn).mock.calls.flat().join(" ");
    expect(logged).toContain("400");
    expect(logged).toContain("x_y");
    expect(logged).not.toContain("sk-123");
  });

  it("espera um modelo pensar por mais de 30 s antes de desistir", async () => {
    vi.useFakeTimers();
    let aborted = false;
    const pending = createOpenAiCompatStream({
      fetcher: (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            aborted = true;
            reject(new Error("aborted"));
          });
        }),
    })(CALL, () => {});
    const outcome = expect(pending).rejects.toMatchObject({ code: "timeout" });

    await vi.advanceTimersByTimeAsync(60_000);
    expect(aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(60_000);
    await outcome;
  });

  it.each([
    [503, {}, "overloaded"],
    [529, {}, "overloaded"],
    [404, {}, "model_not_found"],
    [413, {}, "too_long"],
    [400, { error: { code: "context_length_exceeded" } }, "too_long"],
    [500, {}, "upstream_error"],
  ])("classifica HTTP %i", async (status, body, code) => {
    await expect(failWith(status, body)).rejects.toMatchObject({ code });
  });

  it("tem mensagem própria para cada falha", () => {
    const codes = [
      "overloaded",
      "model_not_found",
      "too_long",
      "upstream_error",
      "network",
      "not_configured",
    ];
    const messages = new Set(
      [...codes, "codigo_desconhecido"].map(describeAiError),
    );
    expect(messages.size).toBe(codes.length + 1);
  });

  it("explica a falta de saldo em português", () => {
    expect(describeAiError("no_credit")).toContain("sem saldo");
  });
});
