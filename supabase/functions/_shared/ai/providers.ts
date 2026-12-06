export type ProviderId =
  | "openai"
  | "anthropic"
  | "gemini"
  | "groq"
  | "openrouter"
  | "deepseek"
  | "mistral"
  | "cloudflare";

export interface ProviderInfo {
  label: string;
  /** Endpoint compatível com a API Chat Completions. `{account}` só na Cloudflare. */
  baseUrl: string;
  /** Aceita chave do próprio usuário. */
  byok: boolean;
}

export const PROVIDERS: Record<ProviderId, ProviderInfo> = {
  openai: { label: "OpenAI", baseUrl: "https://api.openai.com/v1", byok: true },
  // Camada compatível oficial; a Anthropic a indica mais para testes que produção.
  anthropic: { label: "Anthropic (Claude)", baseUrl: "https://api.anthropic.com/v1", byok: true },
  gemini: {
    label: "Google Gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    byok: true,
  },
  groq: { label: "Groq", baseUrl: "https://api.groq.com/openai/v1", byok: true },
  openrouter: { label: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", byok: true },
  deepseek: { label: "DeepSeek", baseUrl: "https://api.deepseek.com/v1", byok: true },
  mistral: { label: "Mistral", baseUrl: "https://api.mistral.ai/v1", byok: true },
  cloudflare: {
    label: "Cloudflare Workers AI",
    baseUrl: "https://api.cloudflare.com/client/v4/accounts/{account}/ai/v1",
    byok: false,
  },
};

export function modelListHeaders(provider: ProviderId, key: string): Record<string, string> {
  return {
    Authorization: `Bearer ${key}`,
    ...(provider === "anthropic" ? { "anthropic-version": "2023-06-01" } : {}),
  };
}

/** Prefixos de chaves conhecidas: nunca podem virar ID de modelo (que é registrado). */
export function looksLikeApiKey(value: string): boolean {
  return /^(sk[-_]|gsk_|AIza|AQ\.|ghp_|xai-)/.test(value);
}

export function isProviderId(value: unknown): value is ProviderId {
  return typeof value === "string" && Object.hasOwn(PROVIDERS, value);
}
