/**
 * DB-01: compara o Database mantido à mão (src/lib/supabase/database.types.ts)
 * com os tipos gerados pelo Supabase CLI a partir das migrações.
 *
 * Roda só pelo `npm run db:types:check` (CI, com Supabase local no ar), que
 * gera `database.generated.ts` antes. Cada erro de tipo abaixo nomeia o que
 * divergiu: o alias mostra a lista de tabelas, colunas ou RPCs.
 *
 * Regras:
 * - toda tabela, coluna ou RPC declarada à mão precisa existir no banco;
 * - toda coluna de uma tabela declarada à mão precisa estar declarada.
 * Tabelas e RPCs que o cliente não usa podem ficar de fora do arquivo à mão.
 */
import type { Database as Generated } from "./database.generated";
import type { Database as Handwritten } from "../../src/lib/supabase/database.types";

type GenPublic = Generated["public"];
type HandPublic = Handwritten["public"];
type GenRelations = GenPublic["Tables"] & GenPublic["Views"];
type HandTables = HandPublic["Tables"];

/**
 * Colunas que o cliente não pode ler (sem GRANT SELECT para authenticated) e por
 * isso ficam de fora de database.types.ts de propósito.
 */
type ServerOnlyColumns =
  // 20261205000001: só a Edge Function ai-gateway lê o id do segredo no Vault.
  "ai_provider_credentials.vault_secret_id";

type KeysNotIn<A, B> = Exclude<keyof A & string, keyof B & string>;
type ExpectNone<T extends never> = T;

type SharedTables = keyof HandTables & keyof GenRelations & string;
type RowOf<T> = T extends { Row: infer R } ? R : never;

type ColumnsOnlyInDb = {
  [K in SharedTables]: `${K}.${KeysNotIn<RowOf<GenRelations[K]>, RowOf<HandTables[K]>>}`;
}[SharedTables];
type ColumnsOnlyInHandwritten = {
  [K in SharedTables]: `${K}.${KeysNotIn<RowOf<HandTables[K]>, RowOf<GenRelations[K]>>}`;
}[SharedTables];

export type TablesMissingInDb = ExpectNone<KeysNotIn<HandTables, GenRelations>>;
export type FunctionsMissingInDb = ExpectNone<
  KeysNotIn<HandPublic["Functions"], GenPublic["Functions"]>
>;
export type ColumnsMissingInDatabaseTypes = ExpectNone<
  Exclude<ColumnsOnlyInDb, ServerOnlyColumns>
>;
export type ColumnsMissingInDb = ExpectNone<ColumnsOnlyInHandwritten>;
