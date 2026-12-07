import { PROVIDERS, type ProviderId } from "./providers.ts";

export interface ToolCall {
  id: string;
  name: string;
  arguments: string;
  /** Dados do provedor que voltam junto (no Gemini, a assinatura de raciocínio). */
  extra?: unknown;
}

export type ChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string; toolCalls?: ToolCall[] }
  | { role: "tool"; content: string; toolCallId: string };

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface ProviderCall {
  provider: ProviderId;
  model: string;
  apiKey: string;
  accountId?: string | undefined;
  maxOutputTokens: number;
  messages: ChatMessage[];
  tools: readonly ToolDefinition[];
  signal?: AbortSignal | undefined;
}

export interface Usage {
  inputTokens: number;
  outputTokens: number;
}

export interface ProviderResult {
  toolCalls: ToolCall[];
  usage: Usage;
}

export type ProviderStream = (
  call: ProviderCall,
  onText: (delta: string) => void,
) => Promise<ProviderResult>;

export type AiErrorCode =
  | "auth_error"
  | "no_credit"
  | "rate_limited"
  | "bad_request"
  | "model_not_found"
  | "too_long"
  | "overloaded"
  | "timeout"
  | "upstream_error";

/** Nunca carrega o corpo do provedor: ele pode ecoar chaves ou prompts. */
export class AiProviderError extends Error {
  readonly code: AiErrorCode;
  constructor(code: AiErrorCode) {
    super(code);
    this.name = "AiProviderError";
    this.code = code;
  }
}

export function codeForStatus(status: number, body: string): AiErrorCode {
  if (status === 401 || status === 403) return "auth_error";
  // O Gemini responde 400 para chave inválida.
  if (body.includes("API_KEY_INVALID")) return "auth_error";
  // DeepSeek usa 402; a OpenAI usa 429 com `insufficient_quota`.
  if (status === 402 || body.includes("insufficient_quota")) return "no_credit";
  if (status === 429) return "rate_limited";
  if (status === 404) return "model_not_found";
  if (status === 413 || body.includes("context_length_exceeded")) return "too_long";
  if (status === 503 || status === 529) return "overloaded";
  if (status >= 500) return "upstream_error";
  return "bad_request";
}

// Valor que o Google documenta para chamadas sem assinatura própria.
const NO_SIGNATURE = {
  google: { thought_signature: "skip_thought_signature_validator" },
};

function toWireMessage(message: ChatMessage, provider: ProviderId) {
  if (message.role === "tool") {
    return {
      role: "tool",
      content: message.content,
      tool_call_id: message.toolCallId,
    };
  }
  if (message.role === "assistant" && message.toolCalls?.length) {
    return {
      role: "assistant",
      content: message.content || null,
      tool_calls: message.toolCalls.map((call, index) => {
        // O Gemini 3 exige a assinatura na primeira chamada de cada rodada.
        const extra =
          call.extra ??
          (provider === "gemini" && index === 0 ? NO_SIGNATURE : undefined);
        return {
          id: call.id,
          type: "function",
          function: { name: call.name, arguments: call.arguments },
          ...(extra ? { extra_content: extra } : {}),
        };
      }),
    };
  }
  return { role: message.role, content: message.content };
}

export function buildRequestBody(call: ProviderCall) {
  return {
    model: call.model,
    messages: call.messages.map((message) =>
      toWireMessage(message, call.provider),
    ),
    stream: true,
    stream_options: { include_usage: true },
    ...(call.provider === "openai"
      ? { max_completion_tokens: call.maxOutputTokens }
      : { max_tokens: call.maxOutputTokens }),
    ...(call.tools.length
      ? {
          tools: call.tools.map((tool) => ({
            type: "function",
            function: tool,
          })),
        }
      : {}),
  };
}

interface WireChunk {
  choices?: {
    delta?: {
      content?: string | null;
      tool_calls?: {
        index?: number;
        id?: string;
        extra_content?: unknown;
        function?: { name?: string; arguments?: string };
      }[];
    };
  }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
  error?: unknown;
}

async function readStream(
  response: Response,
  onText: (delta: string) => void,
  onActivity: () => void,
): Promise<ProviderResult> {
  if (!response.body) throw new AiProviderError("upstream_error");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const calls: ToolCall[] = [];
  const usage: Usage = { inputTokens: 0, outputTokens: 0 };
  let buffer = "";

  function consume(line: string) {
    if (!line.startsWith("data:")) return;
    const data = line.slice(5).trim();
    if (!data || data === "[DONE]") return;
    let chunk: WireChunk;
    try {
      chunk = JSON.parse(data) as WireChunk;
    } catch {
      return;
    }
    if (chunk.error) throw new AiProviderError("upstream_error");
    if (chunk.usage) {
      usage.inputTokens = chunk.usage.prompt_tokens ?? 0;
      usage.outputTokens = chunk.usage.completion_tokens ?? 0;
    }
    const delta = chunk.choices?.[0]?.delta;
    if (delta?.content) onText(delta.content);
    for (const part of delta?.tool_calls ?? []) {
      // Sem índice, um id novo abre outra chamada.
      const last = Math.max(calls.length - 1, 0);
      const index =
        part.index ??
        (part.id && calls[last] && calls[last].id !== part.id
          ? calls.length
          : last);
      const call = (calls[index] ??= {
        id: `call_${index}`,
        name: "",
        arguments: "",
      });
      if (part.id) call.id = part.id;
      if (part.extra_content) call.extra = part.extra_content;
      if (part.function?.name) call.name = part.function.name;
      call.arguments += part.function?.arguments ?? "";
    }
  }

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    onActivity();
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    lines.forEach((line) => consume(line.trimEnd()));
  }
  consume(buffer.trimEnd());
  return { toolCalls: calls.filter((call) => call?.name), usage };
}

export function createOpenAiCompatStream(
  options: {
    fetcher?: (url: string, init?: RequestInit) => Promise<Response>;
    /** Tempo máximo sem nenhum dado do provedor. */
    timeoutMs?: number;
    retryDelayMs?: number;
  } = {},
): ProviderStream {
  const fetcher = options.fetcher ?? ((url, init) => fetch(url, init));
  // Modelos com raciocínio ficam em silêncio por bem mais de 30 s antes do texto.
  const timeoutMs = options.timeoutMs ?? 90_000;
  const retryDelayMs = options.retryDelayMs ?? 800;

  async function attempt(call: ProviderCall, onText: (delta: string) => void) {
    const base = PROVIDERS[call.provider].baseUrl.replace(
      "{account}",
      encodeURIComponent(call.accountId ?? ""),
    );
    const controller = new AbortController();
    let timedOut = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs);
    };
    const abort = () => controller.abort();
    call.signal?.addEventListener("abort", abort);
    arm();
    try {
      const response = await fetcher(`${base}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${call.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(buildRequestBody(call)),
        signal: controller.signal,
      });
      if (!response.ok) {
        // O corpo só classifica a falha; do log sai apenas o código curto.
        const body = await response.text().catch(() => "");
        const reason = /"(?:code|status|type)"s*:s*"([A-Za-z_]{1,60})"/.exec(body)?.[1];
        console.warn(
          `[ai-gateway] ${call.provider} respondeu ${response.status} ${reason ?? ""}`,
        );
        throw new AiProviderError(codeForStatus(response.status, body));
      }
      return await readStream(response, onText, arm);
    } catch (error) {
      if (error instanceof AiProviderError) throw error;
      throw new AiProviderError(timedOut ? "timeout" : "upstream_error");
    } finally {
      clearTimeout(timer);
      call.signal?.removeEventListener("abort", abort);
    }
  }

  return async (call, onText) => {
    let emitted = false;
    const track = (delta: string) => {
      emitted = true;
      onText(delta);
    };
    try {
      return await attempt(call, track);
    } catch (error) {
      // Uma única nova tentativa, e nunca depois de texto já entregue.
      const retryable =
        error instanceof AiProviderError &&
        (error.code === "upstream_error" || error.code === "overloaded");
      if (!retryable || emitted || call.signal?.aborted) throw error;
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      return attempt(call, track);
    }
  };
}
