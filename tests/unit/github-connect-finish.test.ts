import { beforeEach, describe, expect, it, vi } from "vitest";

const { invoke, fakeClient, emitAppToast } = vi.hoisted(() => {
  const invokeFn = vi.fn();
  return {
    invoke: invokeFn,
    emitAppToast: vi.fn(),
    fakeClient: {
      auth: {
        getSession: async () => ({ data: { session: { user: { id: "u1" } } }, error: null }),
      },
      functions: { invoke: invokeFn },
    },
  };
});

vi.mock("@/lib/supabase/client", () => ({
  requireSupabaseClient: () => fakeClient,
}));
vi.mock("@/lib/app-toast", () => ({ emitAppToast }));

import { isGitHubReturnUrl } from "@/lib/native-oauth";
import type { CoditSupabaseClient } from "@/lib/supabase/client";
import {
  GitHubServiceError,
  completeGitHubConnectFromUrl,
  finishGitHubConnect,
  readGitHubFinishToken,
} from "@/modules/github/github-service";

const TOKEN = "A".repeat(43);
const OTHER_TOKEN = "B".repeat(43);

function errorWithCode(code: string) {
  return {
    message: "Edge Function returned a non-2xx status code",
    context: new Response(JSON.stringify({ error: code }), { status: 403 }),
  };
}

describe("conclusão da conexão com o GitHub", () => {
  beforeEach(() => {
    invoke.mockReset();
    emitAppToast.mockReset();
  });

  it("lê só tokens de conclusão bem formados", () => {
    expect(readGitHubFinishToken(`https://codit.app/conta?github_finish=${TOKEN}`)).toBe(TOKEN);
    expect(readGitHubFinishToken("https://codit.app/conta?github_finish=curto")).toBeNull();
    expect(readGitHubFinishToken("https://codit.app/conta")).toBeNull();
    expect(readGitHubFinishToken("não é url")).toBeNull();
  });

  it("envia connect_finish com o token e devolve o login", async () => {
    invoke.mockResolvedValueOnce({ data: { connected: true, login: "octo" }, error: null });
    const login = await finishGitHubConnect(TOKEN, fakeClient as unknown as CoditSupabaseClient);
    expect(login).toBe("octo");
    expect(invoke).toHaveBeenCalledWith("github-bridge", {
      body: { action: "connect_finish", finishToken: TOKEN },
    });
  });

  it("traduz a recusa de conta diferente", async () => {
    invoke.mockResolvedValueOnce({ data: null, error: errorWithCode("github_account_mismatch") });
    const promise = finishGitHubConnect(TOKEN, fakeClient as unknown as CoditSupabaseClient);
    await expect(promise).rejects.toBeInstanceOf(GitHubServiceError);
    await expect(promise).rejects.toMatchObject({ code: "github_account_mismatch" });
  });

  it("conclui a partir da URL de retorno, uma vez por token, e avisa o painel", async () => {
    invoke.mockResolvedValue({ data: { connected: true, login: "octo" }, error: null });
    const target = new EventTarget();
    vi.stubGlobal("window", target);
    const listener = vi.fn();
    target.addEventListener("codit:github-connected", listener);

    const url = `com.codit.app://auth/callback?github_finish=${OTHER_TOKEN}`;
    await expect(completeGitHubConnectFromUrl(url)).resolves.toBe(true);
    await expect(completeGitHubConnectFromUrl(url)).resolves.toBe(true);

    expect(invoke).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(emitAppToast).toHaveBeenCalledWith(expect.objectContaining({ tone: "success" }));
    vi.unstubAllGlobals();
  });

  it("mostra erro quando o servidor recusa ou o GitHub foi cancelado", async () => {
    invoke.mockResolvedValueOnce({ data: null, error: errorWithCode("github_finish_expired") });
    await completeGitHubConnectFromUrl(`https://codit.app/conta?github_finish=${"C".repeat(43)}`);
    expect(emitAppToast).toHaveBeenLastCalledWith(
      expect.objectContaining({ tone: "error", detail: expect.stringContaining("expirou") }),
    );

    await expect(completeGitHubConnectFromUrl("https://codit.app/conta?github=error")).resolves.toBe(true);
    expect(emitAppToast).toHaveBeenLastCalledWith(expect.objectContaining({ tone: "error" }));
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it("ignora URLs que não são retorno do GitHub", async () => {
    await expect(completeGitHubConnectFromUrl("https://codit.app/conta?code=abc")).resolves.toBe(false);
    await expect(completeGitHubConnectFromUrl("::")).resolves.toBe(false);
    expect(emitAppToast).not.toHaveBeenCalled();
  });

  it("reconhece os caminhos de volta ao app", () => {
    expect(isGitHubReturnUrl(`com.codit.app://auth/callback?github_finish=${TOKEN}`)).toBe(true);
    expect(isGitHubReturnUrl(`http://127.0.0.1:43823/auth/callback?github_finish=${TOKEN}`)).toBe(true);
    expect(
      isGitHubReturnUrl(`https://codit-omega.vercel.app/auth/native-callback?github=error`),
    ).toBe(true);
    expect(isGitHubReturnUrl(`https://evil.example/auth/native-callback?github_finish=${TOKEN}`)).toBe(false);
    expect(isGitHubReturnUrl("com.codit.app://auth/callback?code=abc")).toBe(false);
    expect(isGitHubReturnUrl("não é url")).toBe(false);
  });
});
