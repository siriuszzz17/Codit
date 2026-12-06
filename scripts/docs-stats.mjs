#!/usr/bin/env node
// Conta suítes, migrações, tabelas, Edge Functions e rotas para conferir a documentação.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");

function list(dir, filter) {
  try {
    return readdirSync(join(root, dir)).filter(filter);
  } catch {
    return [];
  }
}

function walk(dir, acc = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, acc);
    else acc.push(full);
  }
  return acc;
}

const migrations = list("supabase/migrations", (f) => f.endsWith(".sql"));
const tables = new Set();
for (const file of migrations) {
  const sql = readFileSync(join(root, "supabase/migrations", file), "utf8");
  for (const match of sql.matchAll(/create table (?:if not exists )?public\.([a-z_]+)/gi)) {
    tables.add(match[1]);
  }
  for (const match of sql.matchAll(/drop table (?:if exists )?public\.([a-z_]+)/gi)) {
    tables.delete(match[1]);
  }
}

const functions = list("supabase/functions", (f) => {
  try {
    return statSync(join(root, "supabase/functions", f, "index.ts")).isFile();
  } catch {
    return false;
  }
});

const routes = walk(join(root, "src/app")).filter((f) => /[\\/]page\.tsx$/.test(f));

const stats = {
  unitSuites: list("tests/unit", (f) => f.endsWith(".test.ts") || f.endsWith(".test.tsx")).length,
  e2eSpecs: list("tests/e2e", (f) => f.endsWith(".spec.ts")).length,
  migrations: migrations.length,
  tables: tables.size,
  edgeFunctions: functions.length,
  edgeFunctionNames: functions,
  routes: routes.length,
};

console.log(JSON.stringify(stats, null, 2));
