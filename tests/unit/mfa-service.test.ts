import { describe, expect, it, vi } from "vitest";

import type { CoditSupabaseClient } from "@/lib/supabase/client";
import {
  getMfaStatus,
  isValidMfaCode,
  MfaServiceError,
  normalizeMfaCode,
  verifyTotpCode,
} from "@/modules/auth/mfa-service";

function clientWith(mfa: Record<string, unknown>): CoditSupabaseClient {
  return { auth: { mfa } } as unknown as CoditSupabaseClient;
}

describe("mfa-service", () => {
  it("normaliza e valida códigos de 6 dígitos", () => {
    expect(normalizeMfaCode("123 456")).toBe("123456");
    expect(isValidMfaCode("123 456")).toBe(true);
    expect(isValidMfaCode("12345")).toBe(false);
    expect(isValidMfaCode("abcdef")).toBe(false);
  });

  it("indica desafio pendente quando nextLevel é aal2 e a sessão está em aal1", async () => {
    const client = clientWith({
      listFactors: vi
        .fn()
        .mockResolvedValue({ data: { totp: [{ id: "f1" }] }, error: null }),
      getAuthenticatorAssuranceLevel: vi
        .fn()
        .mockResolvedValue({
          data: { currentLevel: "aal1", nextLevel: "aal2" },
          error: null,
        }),
    });
    await expect(getMfaStatus(client)).resolves.toEqual({
      verifiedFactorId: "f1",
      needsChallenge: true,
    });
  });

  it("não pede desafio sem fator", async () => {
    const client = clientWith({
      listFactors: vi
        .fn()
        .mockResolvedValue({ data: { totp: [] }, error: null }),
      getAuthenticatorAssuranceLevel: vi
        .fn()
        .mockResolvedValue({
          data: { currentLevel: "aal1", nextLevel: "aal1" },
          error: null,
        }),
    });
    await expect(getMfaStatus(client)).resolves.toEqual({
      verifiedFactorId: null,
      needsChallenge: false,
    });
  });

  it("recusa código malformado sem chamar a API", async () => {
    const challengeAndVerify = vi.fn();
    await expect(
      verifyTotpCode(clientWith({ challengeAndVerify }), "f1", "12"),
    ).rejects.toMatchObject({ code: "invalid_code" });
    expect(challengeAndVerify).not.toHaveBeenCalled();
  });

  it("converte erro de verificação em código inválido", async () => {
    const client = clientWith({
      challengeAndVerify: vi
        .fn()
        .mockResolvedValue({ error: { message: "Invalid TOTP code" } }),
    });
    const failure = verifyTotpCode(client, "f1", "123456");
    await expect(failure).rejects.toBeInstanceOf(MfaServiceError);
    await expect(failure).rejects.toMatchObject({ code: "invalid_code" });
  });
});
