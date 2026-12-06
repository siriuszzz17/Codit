#!/usr/bin/env node
// Aplica migrações pendentes registrando-as em codit_internal.applied_migrations.
// Nunca use `supabase db push` no banco remoto (não há histórico do CLI).
//
// Uso (DATABASE_URL = string de conexão Postgres do projeto):
//   node scripts/apply-migrations.mjs status
//   node scripts/apply-migrations.mjs baseline --through <versao>   # marca como aplicadas, sem executar
//   node scripts/apply-migrations.mjs apply [--yes]                 # executa as pendentes, cada uma em transação
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const MIGRATIONS_DIR = join(fileURLToPath(new URL("..", import.meta.url)), "supabase", "migrations");
const LEDGER_DDL = `
CREATE SCHEMA IF NOT EXISTS codit_internal;
CREATE TABLE IF NOT EXISTS codit_internal.applied_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
REVOKE ALL ON SCHEMA codit_internal FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA codit_internal FROM PUBLIC, anon, authenticated;
`;

const [command = "status", ...rest] = process.argv.slice(2);
const databaseUrl = process.env.DATABASE_URL;

function fail(message) {
  console.error(message);
  process.exit(1);
}

function psql(args, input) {
  const result = spawnSync("psql", [databaseUrl, "-v", "ON_ERROR_STOP=1", "-X", "-q", ...args], {
    input,
    encoding: "utf8",
  });
  if (result.error) fail(`Falha ao executar psql: ${result.error.message}`);
  if (result.status !== 0) fail(result.stderr.trim() || "psql terminou com erro.");
  return result.stdout;
}

function localMigrations() {
  return readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith(".sql"))
    .map((file) => file.replace(/\.sql$/, ""))
    .sort();
}

function appliedVersions() {
  psql(["-c", LEDGER_DDL]);
  const out = psql(["-At", "-c", "SELECT version FROM codit_internal.applied_migrations ORDER BY version"]);
  return new Set(out.split(/\r?\n/).filter(Boolean));
}

function flag(name) {
  const index = rest.indexOf(name);
  return index === -1 ? undefined : (rest[index + 1] ?? "");
}

if (!databaseUrl) fail("Defina DATABASE_URL (conexão Postgres do projeto).");

const all = localMigrations();
const applied = appliedVersions();
const pending = all.filter((version) => !applied.has(version));

if (command === "status") {
  console.log(`Aplicadas: ${applied.size} · Pendentes: ${pending.length}`);
  for (const version of pending) console.log(`  pendente  ${version}`);
} else if (command === "baseline") {
  const through = flag("--through");
  if (!through) fail("Informe --through <versao> (ex.: 20261205000002_add_anthropic_byok).");
  const targets = pending.filter((version) => version <= through);
  if (targets.length === 0) fail("Nada a marcar.");
  const values = targets.map((version) => `('${version.replace(/'/g, "''")}')`).join(",");
  psql(["-c", `INSERT INTO codit_internal.applied_migrations (version) VALUES ${values} ON CONFLICT DO NOTHING`]);
  console.log(`Marcadas como aplicadas (sem executar): ${targets.length}`);
} else if (command === "apply") {
  if (pending.length === 0) {
    console.log("Nenhuma migração pendente.");
  } else if (!rest.includes("--yes")) {
    console.log("Seriam aplicadas (use --yes para executar):");
    for (const version of pending) console.log(`  ${version}`);
  } else {
    for (const version of pending) {
      const sql = readFileSync(join(MIGRATIONS_DIR, `${version}.sql`), "utf8");
      const escaped = version.replace(/'/g, "''");
      psql(
        [],
        `BEGIN;\n${sql}\nINSERT INTO codit_internal.applied_migrations (version) VALUES ('${escaped}') ON CONFLICT DO NOTHING;\nCOMMIT;\n`,
      );
      console.log(`aplicada  ${version}`);
    }
  }
} else {
  fail(`Comando desconhecido: ${command}. Use status, baseline ou apply.`);
}
