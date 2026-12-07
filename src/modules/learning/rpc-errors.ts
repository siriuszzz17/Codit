import { extractSupabaseErrorMeta } from "@/lib/supabase/errors";

// Códigos levantados pelas RPCs com mensagem já escrita para o usuário (pt-BR).
const DOMAIN_ERROR_CODES = new Set(["42501", "22023", "P0001", "P0002"]);

export class LearningRpcError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LearningRpcError";
  }
}

/** Mantém a mensagem da RPC quando ela é de domínio; caso contrário usa o texto padrão. */
export function toLearningRpcError(error: unknown, fallback: string): LearningRpcError {
  const meta = extractSupabaseErrorMeta(error, {});
  const message =
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof (error as { message?: unknown }).message === "string"
      ? (error as { message: string }).message.trim()
      : "";
  if (meta.code && DOMAIN_ERROR_CODES.has(meta.code) && message) {
    return new LearningRpcError(message);
  }
  return new LearningRpcError(fallback);
}
