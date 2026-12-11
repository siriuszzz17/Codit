import { describe, expect, it, vi } from "vitest";
import type { CoditSupabaseClient } from "@/lib/supabase/client";
import {
  buildSnippetHintPayload,
  classifySnippetHintError,
  requestSnippetHint,
  SNIPPET_HINT_MAX_CODE_CHARS,
} from "@/modules/messaging/chat-code-hint-service";
import {
  MAX_PAYLOAD_BYTES,
  validateLessonTutorInput,
} from "../../supabase/functions/lesson-ai-tutor/helpers";

function makeClient(invoke: ReturnType<typeof vi.fn>, signedIn = true) {
  return {
    auth: {
      getSession: vi.fn().mockResolvedValue({
        data: { session: signedIn ? { user: { id: "u1" } } : null },
        error: null,
      }),
    },
    functions: { invoke },
  } as unknown as CoditSupabaseClient;
}

describe("buildSnippetHintPayload", () => {
  it("is accepted by the existing lesson-ai-tutor validation (no new mode needed)", () => {
    const payload = buildSnippetHintPayload({
      language: "python",
      code: "print(x)",
      error: "NameError: name 'x' is not defined",
    });
    const validated = validateLessonTutorInput(payload);
    expect(validated.ok).toBe(true);
    if (validated.ok) {
      expect(validated.data.casosFalhados[0]?.recebido).toContain("NameError");
      expect(validated.data.mensagemUsuario).toMatch(/dica curta/);
    }
  });

  it("caps code and error so the body stays under the function payload limit", () => {
    const payload = buildSnippetHintPayload({
      language: "javascript",
      code: "a".repeat(50_000),
      error: "e".repeat(50_000),
    });
    expect(payload.codigoAtual.length).toBeLessThanOrEqual(SNIPPET_HINT_MAX_CODE_CHARS + 1);
    expect(new TextEncoder().encode(JSON.stringify(payload)).byteLength).toBeLessThan(MAX_PAYLOAD_BYTES);
  });
});

describe("classifySnippetHintError", () => {
  it("maps missing AI key, auth and rate limit", () => {
    expect(classifySnippetHintError(503, "Assistente IA não configurado no servidor.")).toMatchObject({
      reason: "not_configured",
    });
    expect(classifySnippetHintError(401, null)).toMatchObject({ reason: "signed_out" });
    expect(classifySnippetHintError(429, "Aguarde 4s")).toMatchObject({
      reason: "rate_limited",
      message: "Aguarde 4s",
    });
    expect(classifySnippetHintError(502, null)).toMatchObject({ reason: "error" });
  });
});

describe("requestSnippetHint", () => {
  const input = { language: "js", code: "x()", error: "ReferenceError" };

  it("returns the tutor reply", async () => {
    const invoke = vi.fn().mockResolvedValue({ data: { reply: " Que valor x tem? " }, error: null });
    const result = await requestSnippetHint(input, makeClient(invoke));
    expect(result).toEqual({ ok: true, reply: "Que valor x tem?" });
    expect(invoke).toHaveBeenCalledWith("lesson-ai-tutor", expect.objectContaining({ body: expect.any(Object) }));
  });

  it("reports a friendly not-configured state when the server has no AI key", async () => {
    const response = new Response(JSON.stringify({ error: "Assistente IA não configurado no servidor." }), {
      status: 503,
    });
    const invoke = vi.fn().mockResolvedValue({ data: null, error: { context: response } });
    const result = await requestSnippetHint(input, makeClient(invoke));
    expect(result).toMatchObject({ ok: false, reason: "not_configured" });
  });

  it("does not call the function without a session", async () => {
    const invoke = vi.fn();
    const result = await requestSnippetHint(input, makeClient(invoke, false));
    expect(result).toMatchObject({ ok: false, reason: "signed_out" });
    expect(invoke).not.toHaveBeenCalled();
  });
});
