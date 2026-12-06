import type { CoditSupabaseClient } from "@/lib/supabase/client";

export const MFA_CODE_PATTERN = /^\d{6}$/;

export class MfaServiceError extends Error {
  constructor(
    message: string,
    readonly code: "invalid_code" | "unavailable" | "unknown" = "unknown",
  ) {
    super(message);
    this.name = "MfaServiceError";
  }
}

export interface MfaEnrollment {
  factorId: string;
  qrCodeSvg: string;
  secret: string;
}

export interface MfaStatus {
  /** Fator TOTP verificado, se houver. */
  verifiedFactorId: string | null;
  /** O usuário tem 2FA mas a sessão atual ainda está em aal1. */
  needsChallenge: boolean;
}

export function normalizeMfaCode(raw: string): string {
  return raw.replace(/\s+/g, "");
}

export function isValidMfaCode(raw: string): boolean {
  return MFA_CODE_PATTERN.test(normalizeMfaCode(raw));
}

function toMfaError(
  error: { message?: string; code?: string } | null,
): MfaServiceError {
  const message = error?.message ?? "";
  if (
    /invalid|expired|incorrect/i.test(message) ||
    error?.code === "mfa_verification_failed"
  ) {
    return new MfaServiceError("Código inválido ou expirado.", "invalid_code");
  }
  if (
    /not enabled|disabled|not supported/i.test(message) ||
    error?.code === "mfa_totp_enroll_not_enabled"
  ) {
    return new MfaServiceError(
      "A verificação em duas etapas não está disponível neste ambiente.",
      "unavailable",
    );
  }
  return new MfaServiceError(
    "Não foi possível concluir a verificação. Tente novamente.",
  );
}

export async function getMfaStatus(
  client: CoditSupabaseClient,
): Promise<MfaStatus> {
  const [factors, aal] = await Promise.all([
    client.auth.mfa.listFactors(),
    client.auth.mfa.getAuthenticatorAssuranceLevel(),
  ]);
  if (factors.error) throw toMfaError(factors.error);
  if (aal.error) throw toMfaError(aal.error);
  const verified = factors.data?.totp?.[0] ?? null;
  return {
    verifiedFactorId: verified?.id ?? null,
    needsChallenge:
      aal.data?.nextLevel === "aal2" && aal.data?.currentLevel !== "aal2",
  };
}

export async function startTotpEnrollment(
  client: CoditSupabaseClient,
): Promise<MfaEnrollment> {
  const { data, error } = await client.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: `Codit ${new Date().toISOString().slice(0, 10)}-${Math.random().toString(36).slice(2, 6)}`,
  });
  if (error || !data) throw toMfaError(error);
  return {
    factorId: data.id,
    qrCodeSvg: data.totp.qr_code,
    secret: data.totp.secret,
  };
}

export async function verifyTotpCode(
  client: CoditSupabaseClient,
  factorId: string,
  rawCode: string,
): Promise<void> {
  const code = normalizeMfaCode(rawCode);
  if (!MFA_CODE_PATTERN.test(code)) {
    throw new MfaServiceError("Digite o código de 6 dígitos.", "invalid_code");
  }
  const { error } = await client.auth.mfa.challengeAndVerify({
    factorId,
    code,
  });
  if (error) throw toMfaError(error);
}

export async function removeTotpFactor(
  client: CoditSupabaseClient,
  factorId: string,
): Promise<void> {
  const { error } = await client.auth.mfa.unenroll({ factorId });
  if (error) throw toMfaError(error);
}
