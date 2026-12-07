import { z } from "zod";
import {
  looksLikeApiKey,
  PROVIDERS,
  type ProviderId,
} from "../../../supabase/functions/_shared/ai/providers";

export { looksLikeApiKey, PROVIDERS, type ProviderId };

export type AiTier = "codit_subsidized" | "provider_free" | "byok";

export type AiSelection =
  | { mode: "auto" }
  | { mode: "manual"; provider: ProviderId; model: string; tier: AiTier };

export interface AiChatRequest {
  messages: { role: "user" | "assistant"; content: string }[];
  selection: AiSelection;
  projectId?: string | null;
  excludedPaths?: string[];
  userPreferences?: string;
  redact?: boolean;
}

export const TIER_LABELS: Record<AiTier, string> = {
  codit_subsidized: "Oferecido pelo Codit",
  provider_free: "Plano gratuito do provedor",
  byok: "Sua chave",
};

export const aiEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("meta"),
    provider: z.string(),
    model: z.string(),
    tier: z.string(),
  }),
  z.object({
    type: z.literal("fallback"),
    from: z.string(),
    to: z.string(),
    reason: z.string(),
  }),
  z.object({ type: z.literal("delta"), text: z.string() }),
  z.object({
    type: z.literal("tool"),
    name: z.string(),
    target: z.string().nullable(),
  }),
  z.object({
    type: z.literal("patch"),
    patch: z.object({
      path: z.string(),
      content: z.string(),
      summary: z.string(),
    }),
  }),
  z.object({
    type: z.literal("usage"),
    inputTokens: z.number(),
    outputTokens: z.number(),
  }),
  z.object({ type: z.literal("error"), code: z.string() }),
  z.object({ type: z.literal("done") }),
]);

export type AiEvent = z.infer<typeof aiEventSchema>;
export type AiPatch = Extract<AiEvent, { type: "patch" }>["patch"];

const ERROR_MESSAGES: Record<string, string> = {
  unauthorized: "Entre na sua conta para usar o assistente.",
  no_model: "Nenhum modelo disponível para essa escolha.",
  missing_key: "Cadastre sua chave desse provedor em Conta.",
  auth_error: "O provedor recusou a chave. Confira ou cadastre novamente.",
  rate_limited: "Muitas solicitações. Aguarde um minuto.",
  no_credit:
    "Sua conta no provedor está sem saldo ou cota. Adicione créditos no painel dele.",
  daily_quota:
    "Sua franquia diária do Codit acabou. Use sua própria chave ou volte amanhã.",
  monthly_quota: "Sua franquia mensal do Codit acabou.",
  platform_budget:
    "O orçamento diário da plataforma para modelos subsidiados acabou.",
  concurrency: "Aguarde as respostas em andamento terminarem.",
  quota_unavailable: "Não foi possível verificar sua franquia agora.",
  project_forbidden: "Você não tem acesso a esse projeto.",
  tool_limit: "O assistente atingiu o limite de passos. Refine o pedido.",
  timeout: "O provedor demorou demais para responder.",
  bad_request: "O provedor recusou a solicitação. Confira o modelo escolhido.",
  payload_too_large: "Conversa grande demais. Inicie uma nova.",
  overloaded:
    "O provedor está sobrecarregado ou fora do ar. Tente outro modelo ou aguarde alguns minutos.",
  model_not_found:
    "Esse modelo não está disponível para sua chave. Escolha outro.",
  too_long:
    "O pedido ficou grande demais para esse modelo. Inicie uma nova conversa.",
  upstream_error: "O provedor falhou ao responder. Tente novamente.",
  network: "Sem conexão com o assistente. Confira sua internet.",
  not_configured: "O assistente não está configurado no servidor.",
};

export function describeAiError(code: string): string {
  return (
    ERROR_MESSAGES[code] ?? "Não foi possível consultar o assistente agora."
  );
}
