import { AiProviderError, type AiErrorCode, type ChatMessage, type ProviderStream, type Usage } from "./openai-compat.ts";
import type { CatalogModel, Tier } from "./router.ts";
import type { ProjectTools, ProposedPatch } from "./tools.ts";

export const MAX_MODEL_TURNS = 6;

export type GatewayErrorCode = AiErrorCode | "tool_limit" | "no_model" | "missing_key";

export type GatewayEvent =
  | { type: "meta"; provider: string; model: string; tier: Tier }
  | { type: "fallback"; from: string; to: string; reason: GatewayErrorCode }
  | { type: "delta"; text: string }
  | { type: "tool"; name: string; target: string | null }
  | { type: "patch"; patch: ProposedPatch }
  | { type: "usage"; inputTokens: number; outputTokens: number }
  | { type: "error"; code: GatewayErrorCode }
  | { type: "done" };

export interface AssistantOutcome {
  status: "ok" | "error" | "aborted";
  provider: string;
  model: string;
  tier: Tier;
  errorCode: GatewayErrorCode | null;
  usage: Usage;
  costUsd: number;
  toolCalls: number;
  fallbackFrom: string | null;
}

export async function runAssistant(deps: {
  candidates: readonly CatalogModel[];
  allowFallback: boolean;
  systemPrompt: string;
  messages: ChatMessage[];
  tools: ProjectTools | null;
  resolveKey: (model: CatalogModel) => Promise<string | null>;
  accountId?: string | undefined;
  stream: ProviderStream;
  emit: (event: GatewayEvent) => void;
  onTool?: (name: string, target: string | null) => void;
  signal?: AbortSignal | undefined;
}): Promise<AssistantOutcome> {
  const { candidates, emit } = deps;
  const first = candidates[0];
  const outcome: AssistantOutcome = {
    status: "error",
    provider: first?.provider ?? "none",
    model: first?.modelId ?? "none",
    tier: first?.tier ?? "byok",
    errorCode: "no_model",
    usage: { inputTokens: 0, outputTokens: 0 },
    costUsd: 0,
    toolCalls: 0,
    fallbackFrom: null,
  };
  const history: ChatMessage[] = [{ role: "system", content: deps.systemPrompt }, ...deps.messages];
  let index = 0;
  let announced = false;
  let delivered = false;

  const finish = (status: AssistantOutcome["status"], errorCode: GatewayErrorCode | null) => {
    outcome.status = status;
    outcome.errorCode = errorCode;
    if (errorCode) emit({ type: "error", code: errorCode });
    else {
      emit({ type: "usage", ...outcome.usage });
      emit({ type: "done" });
    }
    return outcome;
  };

  let turns = 0;
  while (turns < MAX_MODEL_TURNS) {
    const model = candidates[index];
    if (!model) return finish("error", "no_model");
    Object.assign(outcome, { provider: model.provider, model: model.modelId, tier: model.tier });
    const announce = () => {
      if (announced) return;
      announced = true;
      emit({ type: "meta", provider: model.provider, model: model.modelId, tier: model.tier });
    };

    let reply = "";
    try {
      const apiKey = await deps.resolveKey(model);
      if (!apiKey) throw new MissingKey();
      const result = await deps.stream(
        {
          provider: model.provider,
          model: model.modelId,
          apiKey,
          accountId: deps.accountId,
          maxOutputTokens: model.maxOutputTokens,
          messages: history,
          tools: deps.tools && model.supportsTools ? deps.tools.definitions : [],
          signal: deps.signal,
        },
        (text) => {
          announce();
          delivered = true;
          reply += text;
          emit({ type: "delta", text });
        },
      );
      announce();
      turns += 1;
      outcome.usage.inputTokens += result.usage.inputTokens;
      outcome.usage.outputTokens += result.usage.outputTokens;
      outcome.costUsd +=
        (result.usage.inputTokens * model.inputCostPerMillion +
          result.usage.outputTokens * model.outputCostPerMillion) /
        1_000_000;

      if (result.toolCalls.length === 0 || !deps.tools) return finish("ok", null);
      if (turns >= MAX_MODEL_TURNS) break;

      history.push({ role: "assistant", content: reply, toolCalls: result.toolCalls });
      for (const call of result.toolCalls.slice(0, 4)) {
        const done = await deps.tools.execute(call.name, call.arguments);
        outcome.toolCalls += 1;
        emit({ type: "tool", name: call.name, target: done.target });
        deps.onTool?.(call.name, done.target);
        if (done.patch) emit({ type: "patch", patch: done.patch });
        history.push({ role: "tool", toolCallId: call.id, content: done.content });
      }
      // Toda chamada precisa de resposta, inclusive as excedentes.
      for (const call of result.toolCalls.slice(4)) {
        history.push({ role: "tool", toolCallId: call.id, content: "Limite de chamadas por rodada." });
      }
    } catch (error) {
      if (deps.signal?.aborted) {
        outcome.status = "aborted";
        return outcome;
      }
      const code: GatewayErrorCode =
        error instanceof MissingKey
          ? "missing_key"
          : error instanceof AiProviderError
            ? error.code
            : "upstream_error";
      const next = candidates[index + 1];
      // Só troca antes de qualquer saída, e sempre avisando.
      if (!deps.allowFallback || delivered || turns > 0 || !next) return finish("error", code);
      outcome.fallbackFrom ??= `${model.provider}/${model.modelId}`;
      emit({
        type: "fallback",
        from: `${model.provider}/${model.modelId}`,
        to: `${next.provider}/${next.modelId}`,
        reason: code,
      });
      index += 1;
      announced = false;
    }
  }
  return finish("error", "tool_limit");
}

class MissingKey extends Error {}
