// Notas "O que há de novo": aparecem uma vez depois que o app é atualizado.

export interface WhatsNewEntry {
  version: string;
  items: { title: string; detail: string }[];
}

export const WHATS_NEW: WhatsNewEntry = {
  version: "0.1.45",
  items: [
    {
      title: "Sons, vibração e movimento",
      detail: "Cliques, envios e conquistas agora têm resposta. Ajuste em Configurações, Acessibilidade e sons.",
    },
    {
      title: "Trilha de Algoritmos e 25 lições novas",
      detail: "Mais exercícios de JavaScript, Python, SQL e TypeScript, e uma trilha inteira de lógica.",
    },
    {
      title: "Chat mais rápido de usar",
      detail: "Rascunhos por conversa, colar ou arrastar arquivos, blocos de código com ``` e mensagens salvas.",
    },
    {
      title: "Discussão em cada lição",
      detail: "Tire dúvidas sem sair do exercício. Respostas com spoiler ficam escondidas até você passar.",
    },
    {
      title: "Congelamento de sequência",
      detail: "Perdeu um dia? Um congelamento guardado mantém sua sequência. Ganhe um a cada 7 dias.",
    },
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
