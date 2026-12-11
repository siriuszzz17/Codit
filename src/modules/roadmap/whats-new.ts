// Notas "O que há de novo": aparecem uma vez depois que o app é atualizado.

import type { TranslationKey } from "@/modules/i18n/dictionaries/pt-br";

export interface WhatsNewEntry {
  version: string;
  items: { title: TranslationKey; detail: TranslationKey }[];
}

export const WHATS_NEW: WhatsNewEntry = {
  version: "0.1.57",
  items: [
    { title: "whatsNew.v57.social.title", detail: "whatsNew.v57.social.detail" },
    { title: "whatsNew.v57.today.title", detail: "whatsNew.v57.today.detail" },
    { title: "whatsNew.v57.quiz.title", detail: "whatsNew.v57.quiz.detail" },
  ],
};

export const WHATS_NEW_SEEN_KEY = "codit:whats-new-seen:v1";

/**
 * Mostra só para quem já usava uma versão anterior. Primeira visita grava a
 * versão sem abrir nada (a pessoa ainda nem conhece o "antes").
 */
export function shouldShowWhatsNew(
  lastSeen: string | null,
  current: string,
  isNewer: (candidate: string, base: string) => boolean,
): "show" | "mark" | "skip" {
  if (!lastSeen) return "mark";
  return isNewer(current, lastSeen) ? "show" : "skip";
}
