export type SlashCommandId = "code" | "help" | "duel" | "project";

export interface SlashCommandDef {
  id: SlashCommandId;
  /** Nome localizado, sem a barra. */
  name: string;
  /** Só aparece em conversa direta. */
  dmOnly: boolean;
}

export interface SlashQuery {
  query: string;
}

/** Detecta `/comando` em digitação: só vale com a barra no início do texto e sem espaços. */
export function findSlashQuery(text: string, caret: number): SlashQuery | null {
  if (!text.startsWith("/")) return null;
  const typed = text.slice(1, caret);
  if (!/^[\p{L}]*$/u.test(typed) || text.slice(caret).trim() !== "") return null;
  return { query: typed };
}

function normalize(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** Comandos que combinam com o prefixo digitado, respeitando `dmOnly`. */
export function filterSlashCommands(
  defs: readonly SlashCommandDef[],
  query: string,
  isDirect: boolean,
): SlashCommandDef[] {
  const needle = normalize(query);
  return defs.filter(
    (def) => (isDirect || !def.dmOnly) && normalize(def.name).startsWith(needle),
  );
}
