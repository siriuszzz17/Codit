import type { AiPatch } from "@/modules/ai/ai-schemas";

export type PatchCheck = "update" | "create" | "conflict";

/** Compara o arquivo atual com o que existia quando o pedido foi enviado. */
export function checkPatch(
  sentFiles: Readonly<Record<string, string>>,
  currentFiles: Readonly<Record<string, string>>,
  patch: AiPatch,
): PatchCheck {
  if (!Object.hasOwn(sentFiles, patch.path)) {
    return Object.hasOwn(currentFiles, patch.path) ? "conflict" : "create";
  }
  return currentFiles[patch.path] === sentFiles[patch.path]
    ? "update"
    : "conflict";
}
