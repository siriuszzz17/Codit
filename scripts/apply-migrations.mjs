#!/usr/bin/env node
// Aplica migrações pendentes registrando-as em codit_internal.applied_migrations.
// Nunca use `supabase db push` no banco remoto (não há histórico do CLI).
// Requer `supabase login` e `supabase link` (usa `supabase db query --remote`).
//
//   node scripts/apply-migrations.mjs status
//   node scripts/apply-migrations.mjs baseline --through <versao>   # marca como aplicadas, sem executar
//   node scripts/apply-migrations.mjs apply [--yes]                 # executa as pendentes, cada uma em transação
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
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

function fail(message) {
  console.error(message);
  process.exit(1);
}

function runSupabaseCli(cliArgs) {
  // Sem shell: os argumentos (caminho do arquivo temporário) chegam intactos mesmo com espaços.
  // No Windows o npx é um .cmd, que o Node só executa via cmd.exe; chamamos o cmd.exe explicitamente.
  const isWindows = process.platform === "win32";
  const command = isWindows ? process.env.ComSpec || "cmd.exe" : "npx";
  const baseArgs = ["supabase", ...cliArgs];
  const commandArgs = isWindows ? ["/d", "/s", "/c", "npx.cmd", ...baseArgs] : baseArgs;
  const result = spawnSync(command, commandArgs, {
    encoding: "utf8",
  });
  if (result.error) fail(`Falha ao executar supabase: ${result.error.message}`);
  if (result.status !== 0) fail(`${result.stdout}
${result.stderr}`.trim() || "supabase terminou com erro.");
  return result.stdout;
}

function runSupabase(args) {
  return runSupabaseCli(["db", "query", "--remote", ...args]);
}

// Mantém também o histórico do Supabase CLI (supabase_migrations) em dia, para
// `supabase migration list` e `db push` não tratarem versões aplicadas como novas.
function markCliHistory(versions) {
  if (versions.length === 0) return;
  runSupabaseCli([
    "migration",
    "repair",
    "--status",
    "applied",
    ...versions.map((version) => version.slice(0, 14)),
    "--linked",
    "--yes",
  ]);
}

function runFile(sql, readOnly = false) {
  const dir = mkdtempSync(join(tmpdir(), "codit-mig-"));
  const file = join(dir, "migration.sql");
  try {
    writeFileSync(file, sql);
    return runSupabase([readOnly ? "--read-only" : "--yes", "--file", file]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function localMigrations() {
  return readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith(".sql"))
    .map((file) => file.replace(/\.sql$/, ""))
    .sort();
}

function appliedVersions() {
  runFile(LEDGER_DDL);
  const out = runFile("SELECT version FROM codit_internal.applied_migrations ORDER BY version", true);
  const start = out.indexOf("{");
  const parsed = JSON.parse(out.slice(start, out.lastIndexOf("}") + 1));
  return new Set((parsed.rows ?? []).map((row) => row.version));
}

function flag(name) {
  const index = rest.indexOf(name);
  return index === -1 ? undefined : (rest[index + 1] ?? "");
}

const all = localMigrations();
const applied = appliedVersions();
const pending = all.filter((version) => !applied.has(version));

if (command === "status") {
  console.log(`Aplicadas: ${applied.size} · Pendentes: ${pending.length}`);
  for (const version of pending) console.log(`  pendente  ${version}`);
} else if (command === "baseline") {
  const through = flag("--through");
  if (!through) fail("Informe --through <versao> (ex.: 20261206000001_grant_call_push_access).");
  const targets = pending.filter((version) => version <= through);
  if (targets.length === 0) fail("Nada a marcar.");
  const values = targets.map((version) => `('${version.replace(/'/g, "''")}')`).join(",");
  runFile(`INSERT INTO codit_internal.applied_migrations (version) VALUES ${values} ON CONFLICT DO NOTHING;`);
  markCliHistory(targets);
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
      runFile(
        `BEGIN;\n${sql}\nINSERT INTO codit_internal.applied_migrations (version) VALUES ('${escaped}') ON CONFLICT DO NOTHING;\nCOMMIT;\n`,
      );
      markCliHistory([version]);
      console.log(`aplicada  ${version}`);
    }
  }
} else {
  fail(`Comando desconhecido: ${command}. Use status, baseline ou apply.`);
}
