import { describe, expect, it, vi } from "vitest";
import type { CoditSupabaseClient } from "@/lib/supabase/client";
import {
  RemoteRunnerError,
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
});
