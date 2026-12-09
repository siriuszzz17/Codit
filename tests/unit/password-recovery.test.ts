import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CoditSupabaseClient } from "@/lib/supabase/client";
import {
  AuthValidationError,
  requestPasswordReset,
  updatePasswordAfterRecovery,
} from "@/modules/auth/auth-service";
import {
  consumePasswordRecoveryRequest,
  hasPendingPasswordRecoveryRequest,
  markPasswordRecoveryRequested,
  PASSWORD_RECOVERY_TTL_MS,
  PASSWORD_RESET_PATH,
  resolvePostAuthDestination,
} from "@/modules/auth/password-recovery";

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key) => store.get(key) ?? null,
    key: (index) => [...store.keys()][index] ?? null,
    removeItem: (key) => void store.delete(key),
    setItem: (key, value) => void store.set(key, String(value)),
  };
}

beforeEach(() => {
  vi.stubGlobal("window", {
    localStorage: createMemoryStorage(),
    location: { origin: "https://codit.test", href: "https://codit.test/auth" },
    navigator: { userAgent: "vitest" },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("password recovery marker", () => {
  it("consome a marca uma única vez dentro do prazo", () => {
    markPasswordRecoveryRequested(1_000);
    expect(hasPendingPasswordRecoveryRequest(2_000)).toBe(true);
    expect(consumePasswordRecoveryRequest(2_000)).toBe(true);
    expect(consumePasswordRecoveryRequest(2_000)).toBe(false);
    expect(hasPendingPasswordRecoveryRequest(2_000)).toBe(false);
  });

  it("ignora marca vencida", () => {
    markPasswordRecoveryRequested(0);
    expect(hasPendingPasswordRecoveryRequest(PASSWORD_RECOVERY_TTL_MS + 1)).toBe(false);
    expect(consumePasswordRecoveryRequest(PASSWORD_RECOVERY_TTL_MS + 1)).toBe(false);
  });

  it("manda para a nova senha em link de recuperação e para /conta no resto", () => {
    expect(resolvePostAuthDestination({ otpType: "recovery", recoveryRequested: false })).toBe(
      PASSWORD_RESET_PATH,
    );
    expect(resolvePostAuthDestination({ otpType: null, recoveryRequested: true })).toBe(
      PASSWORD_RESET_PATH,
    );
    expect(resolvePostAuthDestination({ otpType: "signup", recoveryRequested: false })).toBe(
      "/conta",
    );
  });
});

describe("auth-service password reset", () => {
  it("valida o e-mail, envia o link com redirect e marca o pedido", async () => {
    const resetPasswordForEmail = vi.fn().mockResolvedValue({ data: {}, error: null });
    const client = { auth: { resetPasswordForEmail } } as unknown as CoditSupabaseClient;

    await expect(requestPasswordReset("nao-e-email", client)).rejects.toBeInstanceOf(
      AuthValidationError,
    );
    expect(resetPasswordForEmail).not.toHaveBeenCalled();

    await requestPasswordReset("  Maria@Codit.dev ", client);
    expect(resetPasswordForEmail).toHaveBeenCalledWith(
      "maria@codit.dev",
      expect.objectContaining({ redirectTo: expect.stringContaining("/auth/callback") }),
    );
    expect(hasPendingPasswordRecoveryRequest()).toBe(true);
  });

  it("propaga erro do Supabase sem marcar o pedido", async () => {
    const resetPasswordForEmail = vi.fn().mockResolvedValue({
      data: null,
      error: { message: "Email rate limit exceeded", code: "over_email_send_rate_limit", status: 429 },
    });
    const client = { auth: { resetPasswordForEmail } } as unknown as CoditSupabaseClient;

    await expect(requestPasswordReset("maria@codit.dev", client)).rejects.toThrow();
    expect(hasPendingPasswordRecoveryRequest()).toBe(false);
  });

  it("valida a nova senha antes de chamar updateUser e limpa a marca", async () => {
    const updateUser = vi.fn().mockResolvedValue({ data: { user: {} }, error: null });
    const client = { auth: { updateUser } } as unknown as CoditSupabaseClient;

    await expect(
      updatePasswordAfterRecovery({ password: "curta", confirmPassword: "curta" }, client),
    ).rejects.toBeInstanceOf(AuthValidationError);
    await expect(
      updatePasswordAfterRecovery(
        { password: "senhaNova123", confirmPassword: "outraSenha123" },
        client,
      ),
    ).rejects.toThrow("As senhas informadas não coincidem.");
    expect(updateUser).not.toHaveBeenCalled();

    markPasswordRecoveryRequested();
    await updatePasswordAfterRecovery(
      { password: "senhaNova123", confirmPassword: "senhaNova123" },
      client,
    );
    expect(updateUser).toHaveBeenCalledWith({ password: "senhaNova123" });
    expect(hasPendingPasswordRecoveryRequest()).toBe(false);
  });

  it("traduz same_password para uma mensagem clara", async () => {
    const updateUser = vi.fn().mockResolvedValue({
      data: null,
      error: {
        message: "New password should be different from the old password.",
        code: "same_password",
        status: 422,
      },
    });
    const client = { auth: { updateUser } } as unknown as CoditSupabaseClient;
    await expect(
      updatePasswordAfterRecovery(
        { password: "senhaNova123", confirmPassword: "senhaNova123" },
        client,
      ),
    ).rejects.toThrow("A nova senha precisa ser diferente da senha atual.");
  });
});
