import {
  requireSupabaseClient,
  type CoditSupabaseClient,
} from "@/lib/supabase/client";
import { getRuntimeSupabaseConfig } from "@/lib/supabase/config";
import {
  aiEventSchema,
  describeAiError,
  type AiChatRequest,
  type AiEvent,
  type ProviderId,
} from "@/modules/ai/ai-schemas";

export class AiGatewayError extends Error {
  readonly code: string;
  constructor(code: string, detail?: string) {
    super(detail || describeAiError(code));
    this.name = "AiGatewayError";
    this.code = code;
  }
}

interface GatewayDeps {
  client?: CoditSupabaseClient | undefined;
  config?: { url: string; anonKey: string } | undefined;
  fetcher?: typeof fetch | undefined;
  signal?: AbortSignal | undefined;
}

async function postGateway(
  body: unknown,
  deps: GatewayDeps,
): Promise<Response> {
  const client = deps.client ?? requireSupabaseClient();
  const { data } = await client.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new AiGatewayError("unauthorized");
  const config = deps.config ?? getRuntimeSupabaseConfig();
  if (!config) throw new AiGatewayError("upstream_error");
  const response = await (deps.fetcher ?? fetch)(
    `${config.url.replace(/\/$/, "")}/functions/v1/ai-gateway`,
    {
      method: "POST",
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: deps.signal ?? null,
    },
  );
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as {
      code?: string;
      error?: string;
    } | null;
    // `error` só vem da validação do próprio gateway, já em português.
    throw new AiGatewayError(payload?.code ?? "upstream_error", payload?.error);
  }
  return response;
}

export async function streamAssistant(
  request: AiChatRequest,
  onEvent: (event: AiEvent) => void,
  deps: GatewayDeps = {},
): Promise<void> {
  const response = await postGateway({ action: "chat", ...request }, deps);
  const reader = response.body?.getReader();
  if (!reader) throw new AiGatewayError("upstream_error");
  const decoder = new TextDecoder();
  let buffer = "";
  let finished = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() ?? "";
    for (const block of blocks) {
      if (!block.startsWith("data:")) continue;
      let raw: unknown;
      try {
        raw = JSON.parse(block.slice(5));
      } catch {
        continue;
      }
      const parsed = aiEventSchema.safeParse(raw);
      if (!parsed.success) continue;
      finished ||= parsed.data.type === "done" || parsed.data.type === "error";
      onEvent(parsed.data);
    }
  }
  if (!finished) onEvent({ type: "error", code: "upstream_error" });
}

export async function listByokModels(
  provider: ProviderId,
  deps: GatewayDeps = {},
): Promise<string[]> {
  const response = await postGateway({ action: "models", provider }, deps);
  const payload = (await response.json()) as { models?: string[] };
  return payload.models ?? [];
}
