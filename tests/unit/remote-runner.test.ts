import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CoditSupabaseClient } from "@/lib/supabase/client";
import {
  RemoteRunnerError,
  resetRemoteRunnerAvailabilityCache,
  runRemoteCode,
} from "@/modules/sandbox/remote-runner";

function createMockSupabase(options: {
  authenticated?: boolean;
  invokeResult?: { data: unknown; error: unknown };
}): CoditSupabaseClient {
  const invoke = vi.fn().mockResolvedValue(
    options.invokeResult ?? {
      data: {
        stdout: "Olá, Java!\n",
        stderr: "",
        exitCode: 0,
        executionMs: 120,
        truncated: false,
        timedOut: false,
        statusLabel: "Accepted",
      },
      error: null,
    },
  );

  return {
    auth: {
      getSession: vi.fn().mockResolvedValue({
        data: {
          session:
            options.authenticated === false
              ? null
              : { access_token: "jwt-token", user: { id: "user-1" } },
        },
        error: null,
      }),
    },
    functions: {
      invoke,
    },
  } as unknown as CoditSupabaseClient;
}

describe("remote-runner client", () => {
  beforeEach(() => {
    resetRemoteRunnerAvailabilityCache();
  });

  it("executa código via Edge Function code-runner com stdin", async () => {
    const supabase = createMockSupabase({ authenticated: true });
    const result = await runRemoteCode(
      {
        language: "java",
        code: 'public class Main { public static void main(String[] a) { System.out.println("ok"); } }',
        stdin: "entrada",
      },
      supabase,
    );

    expect(result.stdout).toBe("Olá, Java!\n");
    expect(result.exitCode).toBe(0);
    expect(supabase.functions.invoke).toHaveBeenCalledWith("code-runner", {
      body: {
        language: "java",
        code: 'public class Main { public static void main(String[] a) { System.out.println("ok"); } }',
        stdin: "entrada",
      },
    });
  });

  it("exige sessão autenticada antes de chamar a Edge Function", async () => {
    const supabase = createMockSupabase({ authenticated: false });
    await expect(
      runRemoteCode({ language: "go", code: "package main" }, supabase),
    ).rejects.toThrow(RemoteRunnerError);
    expect(supabase.functions.invoke).not.toHaveBeenCalled();
  });

  it("mapeia resposta 429 da Edge Function com mensagem amigável e retryAfterSeconds", async () => {
    const mockResponse = new Response(
      JSON.stringify({
        error: "Limite de execuções remotas atingido. Aguarde 15s.",
        retryAfterSeconds: 15,
      }),
      { status: 429, headers: { "Content-Type": "application/json" } },
    );

    const supabase = createMockSupabase({
      authenticated: true,
      invokeResult: {
        data: null,
        error: { context: mockResponse },
      },
    });

    try {
      await runRemoteCode({ language: "rust", code: "fn main() {}" }, supabase);
      expect.fail("Deveria lançar RemoteRunnerError");
    } catch (err) {
      expect(err).toBeInstanceOf(RemoteRunnerError);
      const runnerErr = err as RemoteRunnerError;
      expect(runnerErr.status).toBe(429);
      expect(runnerErr.retryAfterSeconds).toBe(15);
      expect(runnerErr.message).toContain("15s");
    }
  });

  it("rejeita linguagem fora da lista remota antes de chamar rede", async () => {
    const supabase = createMockSupabase({ authenticated: true });
    await expect(
      runRemoteCode(
        {
          // @ts-expect-error teste de validação em runtime
          language: "python",
          code: "print(1)",
        },
        supabase,
      ),
    ).rejects.toThrow("Linguagem não suportada");
    expect(supabase.functions.invoke).not.toHaveBeenCalled();
  });

  it("identifica serviço não configurado (503 service_not_configured) sem tratar como sucesso", async () => {
    const mockResponse = new Response(
      JSON.stringify({
        code: "service_not_configured",
        error:
          "A execução remota de linguagens compiladas ainda não está configurada neste ambiente.",
      }),
      { status: 503, headers: { "Content-Type": "application/json" } },
    );
    const supabase = createMockSupabase({
      authenticated: true,
      invokeResult: { data: null, error: { context: mockResponse } },
    });

    await expect(
      runRemoteCode({ language: "java", code: "class Main {}" }, supabase),
    ).rejects.toMatchObject({
      status: 503,
      code: "service_not_configured",
    });
  });

  it("não chama a rede de novo após service_not_configured (cache de 5 min)", async () => {
    const mockResponse = new Response(
      JSON.stringify({ code: "service_not_configured", error: "x" }),
      { status: 503, headers: { "Content-Type": "application/json" } },
    );
    const supabase = createMockSupabase({
      authenticated: true,
      invokeResult: { data: null, error: { context: mockResponse } },
    });

    await expect(
      runRemoteCode({ language: "java", code: "class Main {}" }, supabase),
    ).rejects.toMatchObject({ code: "service_not_configured" });
    expect(supabase.functions.invoke).toHaveBeenCalledTimes(1);

    await expect(
      runRemoteCode({ language: "java", code: "class Main {}" }, supabase),
    ).rejects.toMatchObject({ status: 503, code: "service_not_configured" });
    expect(supabase.functions.invoke).toHaveBeenCalledTimes(1);
  });

  it("identifica serviço indisponível (503) e timeout (504)", async () => {
    const unavailableResponse = new Response(
      JSON.stringify({
        code: "service_unavailable",
        error: "O serviço de execução remota está indisponível no momento.",
      }),
      { status: 503, headers: { "Content-Type": "application/json" } },
    );
    const timeoutResponse = new Response(
      JSON.stringify({
        code: "timeout",
        error: "Tempo limite excedido ao aguardar o executor remoto.",
      }),
      { status: 504, headers: { "Content-Type": "application/json" } },
    );

    await expect(
      runRemoteCode(
        { language: "go", code: "package main" },
        createMockSupabase({
          authenticated: true,
          invokeResult: { data: null, error: { context: unavailableResponse } },
        }),
      ),
    ).rejects.toMatchObject({ status: 503, code: "service_unavailable" });

    await expect(
      runRemoteCode(
        { language: "go", code: "package main" },
        createMockSupabase({
          authenticated: true,
          invokeResult: { data: null, error: { context: timeoutResponse } },
        }),
      ),
    ).rejects.toMatchObject({ status: 504, code: "timeout" });
  });

  it("rejeita payload vazio ou com campo error mesmo com status 200 (nunca marca sucesso falso)", async () => {
    await expect(
      runRemoteCode(
        { language: "cpp", code: "int main(){}" },
        createMockSupabase({
          authenticated: true,
          invokeResult: { data: {}, error: null },
        }),
      ),
    ).rejects.toMatchObject({ status: 502, code: "invalid_response" });

    await expect(
      runRemoteCode(
        { language: "cpp", code: "int main(){}" },
        createMockSupabase({
          authenticated: true,
          invokeResult: {
            data: { code: "service_unavailable", error: "Falha interna" },
            error: null,
          },
        }),
      ),
    ).rejects.toMatchObject({ status: 502, code: "service_unavailable" });
  });

  it("renova sessão e tenta novamente automaticamente quando code-runner responde 401", async () => {
    const invoke = vi
      .fn()
      .mockResolvedValueOnce({
        data: null,
        error: {
          context: new Response(
            JSON.stringify({ code: "unauthorized", error: "Sessão inválida." }),
            { status: 401, headers: { "Content-Type": "application/json" } },
          ),
        },
      })
      .mockResolvedValueOnce({
        data: {
          stdout: "ok após refresh\n",
          stderr: "",
          exitCode: 0,
          executionMs: 55,
          truncated: false,
          timedOut: false,
          statusLabel: "Accepted",
        },
        error: null,
      });

    const refreshSession = vi.fn().mockResolvedValue({
      data: { session: { access_token: "fresh-jwt-token", user: { id: "user-1" } } },
      error: null,
    });

    const supabase = {
      auth: {
        getSession: vi.fn().mockResolvedValue({
          data: { session: { access_token: "stale-jwt", user: { id: "user-1" } } },
          error: null,
        }),
        refreshSession,
      },
      functions: { invoke },
    } as unknown as CoditSupabaseClient;

    const result = await runRemoteCode(
      { language: "nodejs", code: "console.log('ok')" },
      supabase,
    );

    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledTimes(2);
    expect(invoke).toHaveBeenNthCalledWith(2, "code-runner", {
      body: { language: "nodejs", code: "console.log('ok')", stdin: "" },
      headers: { Authorization: "Bearer fresh-jwt-token" },
    });
    expect(result.stdout).toBe("ok após refresh\n");
  });
});

describe("mensagens do code-runner escritas pelo cliente (I18N-01)", () => {
  it("usa o código de erro, não o texto do servidor, quando o código é conhecido", async () => {
    const { describeRemoteRunnerError } = await import("@/modules/sandbox/remote-runner");
    expect(describeRemoteRunnerError("timeout", null, "texto do servidor")).not.toContain("servidor");
    expect(describeRemoteRunnerError("rate_limited", 15, "x")).toContain("15s");
    expect(describeRemoteRunnerError("unknown", null, "detalhe")).toBe("detalhe");
  });
});
