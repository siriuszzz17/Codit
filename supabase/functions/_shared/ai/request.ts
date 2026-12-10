import { isProviderId, looksLikeApiKey, PROVIDERS } from "./providers.ts";
import type { Selection } from "./router.ts";

export const MAX_HISTORY_MESSAGES = 20;
export const MAX_HISTORY_CHARS = 40_000;
export const MAX_INSTRUCTIONS_CHARS = 4_000;
const MAX_PATH_CHARS = 300;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const MODEL_ID = /^[A-Za-z0-9@._:/-]{1,120}$/;

export interface GatewayRequest {
  messages: { role: "user" | "assistant"; content: string }[];
  selection: Selection;
  projectId: string | null;
  excludedPaths: string[];
  projectInstructions: string;
  userPreferences: string;
  redact: boolean;
}

export type Validation<T> = { ok: true; value: T } | { ok: false; error: string };

const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

function parseSelection(value: unknown): Selection | null {
  const input = record(value);
  if (input?.mode === "auto") return { mode: "auto" };
  if (input?.mode !== "manual") return null;
  const { provider, model, tier } = input;
  if (!isProviderId(provider) || typeof model !== "string" || !MODEL_ID.test(model) || looksLikeApiKey(model)) {
    return null;
  }
  if (tier !== "byok" && tier !== "provider_free" && tier !== "codit_subsidized") return null;
  if (tier === "byok" && !PROVIDERS[provider].byok) return null;
  return { mode: "manual", provider, model, tier };
}

export function validateGatewayRequest(body: unknown): Validation<GatewayRequest> {
  const input = record(body);
  const invalid = (error: string) => ({ ok: false as const, error });
  if (!input) return invalid("Corpo inválido.");

  const raw = Array.isArray(input.messages) ? input.messages : [];
  if (raw.length === 0 || raw.length > MAX_HISTORY_MESSAGES) return invalid("Histórico inválido.");
  const messages: GatewayRequest["messages"] = [];
  let total = 0;
  for (const item of raw) {
    const message = record(item);
    const role = message?.role;
    const content = message?.content;
    if ((role !== "user" && role !== "assistant") || typeof content !== "string" || !content.trim()) {
      return invalid("Mensagem inválida.");
    }
    total += content.length;
    messages.push({ role, content });
  }
  if (total > MAX_HISTORY_CHARS) return invalid("Histórico grande demais. Inicie uma nova conversa.");

  const selection = parseSelection(input.selection);
  if (!selection) return invalid("Seleção de modelo inválida.");

  const projectId = input.projectId ?? null;
  if (projectId !== null && (typeof projectId !== "string" || !UUID.test(projectId))) {
    return invalid("Projeto inválido.");
  }
  const excluded = Array.isArray(input.excludedPaths) ? input.excludedPaths : [];
  // Instruções extras entram no prompt de sistema em toda chamada: sem teto,
  // uma única requisição gastaria a cota de tokens subsidiada.
  const str = (value: unknown, max: number) =>
    typeof value === "string" ? value.slice(0, max) : "";
  const byok = selection.mode === "manual" && selection.tier === "byok";

  return {
    ok: true,
    value: {
      messages,
      selection,
      projectId,
      excludedPaths: excluded
        .filter((p): p is string => typeof p === "string" && p.length <= MAX_PATH_CHARS)
        .slice(0, 40),
      projectInstructions: str(input.projectInstructions, MAX_INSTRUCTIONS_CHARS),
      userPreferences: str(input.userPreferences, MAX_INSTRUCTIONS_CHARS),
      redact: byok ? input.redact !== false : true,
    },
  };
}
