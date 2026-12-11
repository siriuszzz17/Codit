import {
  requireSupabaseClient,
  type CoditSupabaseClient,
} from "@/lib/supabase/client";
import { assertHasAuthenticatedSession } from "@/lib/supabase/session-guard";

/**
 * "Octopy, me dá uma dica" sobre um erro ao rodar código no chat.
 *
 * Reaproveita a Edge Function `lesson-ai-tutor` sem mudança nela: o trecho vai
 * como `codigoAtual`, o erro como caso falhado e um enunciado curto explica que
 * não há lição. Assim valem o limite de taxa persistente
 * (`consume_ai_tutor_rate_limit`), o limite de payload (32 KB) e o prompt
 * socrático que proíbe entregar a solução.
 */

export const SNIPPET_HINT_MAX_CODE_CHARS = 4000;
export const SNIPPET_HINT_MAX_ERROR_CHARS = 600;

export interface SnippetHintInput {
  language: string;
  code: string;
  error: string;
}

export interface SnippetHintPayload {
  enunciado: string;
  codigoAtual: string;
  casosFalhados: { nome: string; entrada: string; esperado: string; recebido: string }[];
  mensagemUsuario: string;
}

export type SnippetHintResult =
  | { ok: true; reply: string }
  | {
      ok: false;
      reason: "not_configured" | "signed_out" | "rate_limited" | "error";
      message: string;
    };

function clip(value: string, max: number): string {
  const text = value.replace(/\r\n/g, "\n").trim();
  return text.length <= max ? text : `${text.slice(0, max)}…`;
}

/** Corpo enviado ao tutor (puro, testável). */
export function buildSnippetHintPayload(input: SnippetHintInput): SnippetHintPayload {
  const language = clip(input.language || "código", 32);
  return {
    enunciado: `Trecho de ${language} enviado numa conversa do chat, sem lição nem testes. A pessoa rodou o código e recebeu o erro abaixo.`,
    codigoAtual: clip(input.code, SNIPPET_HINT_MAX_CODE_CHARS),
    casosFalhados: [
      {
        nome: "Rodar o trecho",
        entrada: "execução do código",
        esperado: "rodar sem erro",
        recebido: `Erro: ${clip(input.error, SNIPPET_HINT_MAX_ERROR_CHARS)}`,
      },
    ],
    mensagemUsuario:
      "Me dá uma dica curta sobre esse erro, em forma de pergunta, sem entregar o código corrigido.",
  };
}

async function readInvokeError(error: unknown): Promise<{ status: number | null; message: string | null }> {
  const ctx =
    typeof error === "object" && error !== null && "context" in error
      ? (error as { context?: unknown }).context
      : null;
  if (!ctx || typeof (ctx as Response).status !== "number") {
    return { status: null, message: null };
  }
  const response = ctx as Response;
  let message: string | null = null;
  try {
    const body = (await response.clone().json()) as { error?: unknown };
    if (typeof body?.error === "string" && body.error.trim()) message = body.error.trim();
  } catch {
    message = null;
  }
  return { status: response.status, message };
}

/** Classifica a resposta de erro da Edge Function (puro, testável). */
export function classifySnippetHintError(
  status: number | null,
  message: string | null,
): SnippetHintResult {
  if (status === 503 || (message && /não configurado/i.test(message))) {
    return { ok: false, reason: "not_configured", message: message ?? "" };
  }
  if (status === 401) {
    return { ok: false, reason: "signed_out", message: message ?? "" };
  }
  if (status === 429) {
    return { ok: false, reason: "rate_limited", message: message ?? "" };
  }
  return { ok: false, reason: "error", message: message ?? "" };
}

export async function requestSnippetHint(
  input: SnippetHintInput,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<SnippetHintResult> {
  try {
    await assertHasAuthenticatedSession(client, (message) => new Error(message));
  } catch {
    return { ok: false, reason: "signed_out", message: "" };
  }
  if (typeof client.functions?.invoke !== "function") {
    return { ok: false, reason: "not_configured", message: "" };
  }
  try {
    const { data, error } = await client.functions.invoke("lesson-ai-tutor", {
      body: buildSnippetHintPayload(input),
    });
    if (error) {
      const { status, message } = await readInvokeError(error);
      return classifySnippetHintError(status, message);
    }
    const reply =
      typeof data === "object" && data !== null && typeof (data as { reply?: unknown }).reply === "string"
        ? (data as { reply: string }).reply.trim()
        : "";
    return reply ? { ok: true, reply } : { ok: false, reason: "error", message: "" };
  } catch {
    return { ok: false, reason: "error", message: "" };
  }
}
