import {
  looksLikeApiKey,
  type AiSelection,
  type ProviderId,
  PROVIDERS,
} from "@/modules/ai/ai-schemas";

export const MODEL_CHOICE_KEY = "codit:ai-model";

const NOT_CHAT =
  /embed|tts|whisper|image|imagen|veo|audio|moderation|dall-e|aqa|transcri|realtime|guard|lyria|sora/i;

/** Modelos de conversa que combinam com a busca. */
export function chatModels(models: readonly string[], query: string): string[] {
  const needle = query.trim().toLowerCase();
  return models.filter(
    (model) => !NOT_CHAT.test(model) && model.toLowerCase().includes(needle),
  );
}

export function parseStoredChoice(raw: string | null): AiSelection | null {
  try {
    const value = JSON.parse(raw ?? "null") as Partial<
      Extract<AiSelection, { mode: "manual" }>
    > | null;
    if ((value as { mode?: string } | null)?.mode === "auto") {
      return { mode: "auto" };
    }
    const { mode, provider, model, tier } = value ?? {};
    if (
      mode !== "manual" ||
      typeof model !== "string" ||
      looksLikeApiKey(model) ||
      !Object.hasOwn(PROVIDERS, String(provider)) ||
      (tier !== "byok" &&
        tier !== "provider_free" &&
        tier !== "codit_subsidized")
    ) {
      return null;
    }
    return { mode, provider: provider as ProviderId, model, tier };
  } catch {
    return null;
  }
}

export interface ReplyPart {
  code: boolean;
  text: string;
}

/** Separa blocos cercados por ``` (o último pode ainda estar chegando). */
export function splitReply(reply: string): ReplyPart[] {
  return reply
    .split("```")
    .map((chunk, index) => {
      const code = index % 2 === 1;
      // A primeira linha de um bloco é o nome da linguagem.
      const text = code ? chunk.replace(/^[^\n]*\n/, "") : chunk;
      return { code, text: text.replace(/^\n+|\n+$/g, "") };
    })
    .filter((part) => part.text.trim() !== "");
}
