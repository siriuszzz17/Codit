import type { ProviderId } from "./providers.ts";

export type Tier = "codit_subsidized" | "provider_free" | "byok";

export interface CatalogModel {
  provider: ProviderId;
  modelId: string;
  tier: Tier;
  categories: string[];
  supportsTools: boolean;
  maxOutputTokens: number;
  inputCostPerMillion: number;
  outputCostPerMillion: number;
  health: "ok" | "degraded" | "down" | "unknown";
}

export type Selection =
  | { mode: "auto" }
  | { mode: "manual"; provider: ProviderId; model: string; tier: Tier };

export const BYOK_MAX_OUTPUT_TOKENS = 4_000;

const COMPLEX = /arquitet|refator|depur|bug|erro|implemente|segurança|desempenho|teste/i;

export function selectCandidates(
  catalog: readonly CatalogModel[],
  selection: Selection,
  lastMessage: string,
): CatalogModel[] {
  if (selection.mode === "manual") {
    // Escolha manual nunca é substituída.
    if (selection.tier === "byok") {
      return [
        {
          provider: selection.provider,
          modelId: selection.model,
          tier: "byok",
          categories: [],
          supportsTools: true,
          maxOutputTokens: BYOK_MAX_OUTPUT_TOKENS,
          inputCostPerMillion: 0,
          outputCostPerMillion: 0,
          health: "unknown",
        },
      ];
    }
    return catalog.filter(
      (model) =>
        model.provider === selection.provider &&
        model.modelId === selection.model &&
        model.tier === selection.tier &&
        model.health !== "down",
    );
  }

  const complex = lastMessage.length > 600 || COMPLEX.test(lastMessage);
  const preferred = complex ? ["reasoning", "coding", "agentic"] : ["fast", "general"];
  const score = (model: CatalogModel) =>
    (model.categories.some((c) => preferred.includes(c)) ? 4 : 0) +
    (model.health === "ok" ? 2 : 0) -
    (model.tier === "codit_subsidized" && !complex ? 1 : 0);
  return catalog
    .filter((model) => model.health !== "down")
    .sort((a, b) => score(b) - score(a));
}
