// Roda a solution_code de cada lição contra os próprios testes, do jeito que os
// runners do app comparam (JS/TS: deepEqual com tolerância 1e-9; Python: == com
// tolerância para números; SQL: linhas como texto). Também confere se a expressão
// do laboratório roda com os valores padrão.
//
//   node scripts/verify-content.mjs            todas as trilhas
//   node scripts/verify-content.mjs <slug...>  só as trilhas pedidas
//
// Python precisa de `python3`, `python` ou `py` no PATH; HTML usa o Chromium do
// Playwright (sem ele, essas lições são puladas). Sai com código 1 se algum teste falhar.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import vm from "node:vm";

import { contentTrackSchema, readInteraction } from "../content/schema.mjs";

const require = createRequire(import.meta.url);
const root = new URL("..", import.meta.url);
const tracksDir = new URL("content/tracks/", root);
const wanted = new Set(process.argv.slice(2));

function deepEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a === "number" && typeof b === "number" && Math.abs(a - b) <= 1e-9) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((item, i) => deepEqual(item, b[i]));
  }
  if (typeof a === "object") {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((key) => Object.hasOwn(b, key) && deepEqual(a[key], b[key]));
  }
  return false;
}

function playgroundExpression(interaction, language) {
  const playground = interaction?.playground;
  if (!playground) return null;
  const values = {};
  for (const control of playground.controls) {
    values[control.id] =
      control.type === "select" ? control.options[control.default ?? 0].value : control.default ?? (control.type === "toggle" ? false : "");
  }
  return playground.expression.replace(/\{\{([a-z][a-z0-9_]*)\}\}/g, (_, id) => {
    const value = values[id];
    if (typeof value === "boolean") return language === "python" ? (value ? "True" : "False") : String(value);
    if (typeof value === "number") return String(value);
    return JSON.stringify(value);
  });
}

function runJs(code, cases) {
  const failures = [];
  for (const testCase of cases) {
    try {
      const sandbox = { console: { log() {}, warn() {}, error() {} } };
      const actual = vm.runInNewContext(`(function(){\n${code}\nreturn (${testCase.expression});\n})()`, sandbox, { timeout: 2000 });
      const normalized = actual === undefined ? undefined : JSON.parse(JSON.stringify(actual));
      if (testCase.id === "__lab__") continue;
      if (!deepEqual(normalized, testCase.expected)) {
        failures.push(`${testCase.id}: esperado ${JSON.stringify(testCase.expected)}, veio ${JSON.stringify(normalized)}`);
      }
    } catch (error) {
      failures.push(`${testCase.id}: erro ${error.message}`);
    }
  }
  return failures;
}

function transpileTs(code) {
  const { transform } = require("sucrase");
  return transform(code, { transforms: ["typescript"] }).code;
}

let SQL = null;
async function runSql(code, cases) {
  if (!SQL) {
    const initSqlJs = require("sql.js");
    SQL = await initSqlJs();
  }
  const failures = [];
  for (const testCase of cases) {
    const db = new SQL.Database();
    try {
      db.exec(testCase.expression);
      const results = db.exec(code);
      const last = results[results.length - 1];
      const rows = last ? last.values.map((row) => row.map((cell) => String(cell ?? "NULL"))) : [];
      const expected = (testCase.expected ?? []).map((row) => (Array.isArray(row) ? row.map((cell) => String(cell ?? "NULL")) : [String(row)]));
      if (!deepEqual(rows, expected)) {
        failures.push(`${testCase.id}: esperado ${JSON.stringify(expected)}, veio ${JSON.stringify(rows)}`);
      }
    } catch (error) {
      failures.push(`${testCase.id}: erro ${error.message}`);
    } finally {
      db.close();
    }
  }
  return failures;
}

// HTML precisa de DOM de verdade: usa o Chromium do Playwright quando existir.
let htmlBrowser;
async function getHtmlPage() {
  if (htmlBrowser === undefined) {
    try {
      const { chromium } = require("playwright");
      htmlBrowser = await chromium.launch();
    } catch {
      htmlBrowser = null;
      console.warn("aviso: Playwright/Chromium indisponível; lições HTML não foram executadas.");
    }
  }
  return htmlBrowser ? htmlBrowser.newPage() : null;
}

async function runHtml(code, cases) {
  const page = await getHtmlPage();
  if (!page) return null;
  const failures = [];
  try {
    await page.setContent(code);
    for (const testCase of cases) {
      try {
        const actual = await page.evaluate(`(${testCase.expression})`);
        if (!deepEqual(actual, testCase.expected)) {
          failures.push(`${testCase.id}: esperado ${JSON.stringify(testCase.expected)}, veio ${JSON.stringify(actual)}`);
        }
      } catch (error) {
        failures.push(`${testCase.id}: erro ${error.message.split("\n")[0]}`);
      }
    }
  } finally {
    await page.close();
  }
  return failures;
}

const PYTHON_HARNESS = `
import json, sys, io, contextlib
data = json.load(open(sys.argv[1], encoding="utf-8"))
out = {}
for item in data:
    fails = []
    ns = {"__name__": "__codit__"}
    try:
        with contextlib.redirect_stdout(io.StringIO()):
            exec(item["code"], ns)
    except Exception as exc:
        out[item["key"]] = ["carregar: %s: %s" % (type(exc).__name__, exc)]
        continue
    for tc in item["cases"]:
        try:
            with contextlib.redirect_stdout(io.StringIO()):
                actual = eval(tc["expression"], ns)
            if tc.get("expected") is None and tc["id"] == "__lab__":
                continue
            expected = tc.get("expected")
            if isinstance(actual, (int, float)) and not isinstance(actual, bool) and isinstance(expected, (int, float)) and not isinstance(expected, bool):
                ok = abs(float(actual) - float(expected)) <= 1e-9
            else:
                ok = actual == expected
            if not ok:
                fails.append("%s: esperado %s, veio %s" % (tc["id"], json.dumps(expected, ensure_ascii=False), json.dumps(actual, default=str, ensure_ascii=False)))
        except Exception as exc:
            fails.append("%s: erro %s: %s" % (tc["id"], type(exc).__name__, exc))
    out[item["key"]] = fails
print(json.dumps(out, ensure_ascii=False))
`;

function findPython() {
  for (const [command, args] of [["python3", []], ["python", []], ["py", ["-3"]]]) {
    const probe = spawnSync(command, [...args, "-c", "import sys; print(sys.version_info[0])"], { encoding: "utf8" });
    if (probe.status === 0 && probe.stdout.trim() === "3") return [command, args];
  }
  return null;
}

function runPythonBatch(items) {
  if (items.length === 0) return {};
  const python = findPython();
  if (!python) {
    console.warn("aviso: Python 3 não encontrado; lições Python não foram executadas.");
    return null;
  }
  const dir = mkdtempSync(join(tmpdir(), "codit-content-"));
  try {
    const dataFile = join(dir, "lessons.json");
    const harnessFile = join(dir, "harness.py");
    writeFileSync(dataFile, JSON.stringify(items));
    writeFileSync(harnessFile, PYTHON_HARNESS);
    const result = spawnSync(python[0], [...python[1], "-I", harnessFile, dataFile], {
      encoding: "utf8",
      env: { ...process.env, PYTHONIOENCODING: "utf-8" },
      maxBuffer: 16 * 1024 * 1024,
    });
    if (result.status !== 0) {
      throw new Error(`Python falhou: ${result.stderr.slice(0, 2000)}`);
    }
    return JSON.parse(result.stdout);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const files = readdirSync(tracksDir).filter((name) => name.endsWith(".json")).sort();
let failures = 0;
let checked = 0;
let skipped = 0;
const pythonItems = [];

for (const file of files) {
  const raw = JSON.parse(readFileSync(new URL(file, tracksDir), "utf8"));
  if (wanted.size > 0 && !wanted.has(raw.slug)) continue;
  const parsed = contentTrackSchema.safeParse(raw);
  if (!parsed.success) {
    console.error(`ERRO ${file}: ${parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ")}`);
    failures += 1;
    continue;
  }
  for (const lesson of parsed.data.lessons) {
    const language = lesson.language.toLowerCase();
    const interaction = readInteraction(lesson.content_md);
    const cases = [...lesson.test_cases];
    const lab = playgroundExpression(interaction, language);
    if (lab) cases.push({ id: "__lab__", label: "lab", expression: lab, expected: null });
    const key = `${raw.slug}/${lesson.slug}`;
    if (!lesson.solution_code) {
      console.error(`ERRO ${key}: sem solution_code`);
      failures += 1;
      continue;
    }
    // O código inicial de uma lição de código livre não pode já estar resolvido.
    const checkStarter = (!interaction || interaction.mode === "code") && lesson.starter_code.trim().length > 0;
    let lessonFailures = [];
    let starterFailures = null;
    if (language === "python") {
      pythonItems.push({ key, code: lesson.solution_code, cases });
      if (checkStarter) pythonItems.push({ key: `${key}#starter`, code: lesson.starter_code, cases: lesson.test_cases });
      continue;
    } else if (language === "javascript") {
      lessonFailures = runJs(lesson.solution_code, cases);
      if (checkStarter) starterFailures = runJs(lesson.starter_code, lesson.test_cases);
    } else if (language === "typescript") {
      lessonFailures = runJs(transpileTs(lesson.solution_code), cases);
      if (checkStarter) {
        try {
          starterFailures = runJs(transpileTs(lesson.starter_code), lesson.test_cases);
        } catch {
          starterFailures = ["não compila"];
        }
      }
    } else if (language === "sql") {
      lessonFailures = await runSql(lesson.solution_code, lesson.test_cases);
      if (checkStarter) starterFailures = await runSql(lesson.starter_code, lesson.test_cases);
    } else if (language === "html") {
      const result = await runHtml(lesson.solution_code, lesson.test_cases);
      if (result === null) {
        skipped += 1;
        continue;
      }
      lessonFailures = result;
      if (checkStarter) starterFailures = await runHtml(lesson.starter_code, lesson.test_cases);
    } else {
      skipped += 1;
      continue;
    }
    checked += 1;
    if (starterFailures && starterFailures.length === 0) {
      lessonFailures.push("o código inicial já passa em todos os testes");
    }
    if (lessonFailures.length > 0) {
      failures += 1;
      console.error(`FALHOU ${key}\n  ${lessonFailures.join("\n  ")}`);
    }
  }
}

const pythonResults = runPythonBatch(pythonItems);
if (pythonResults) {
  for (const [key, lessonFailures] of Object.entries(pythonResults)) {
    if (key.endsWith("#starter")) {
      if (lessonFailures.length === 0) {
        failures += 1;
        console.error(`FALHOU ${key.replace("#starter", "")}\n  o código inicial já passa em todos os testes`);
      }
      continue;
    }
    checked += 1;
    if (lessonFailures.length > 0) {
      failures += 1;
      console.error(`FALHOU ${key}\n  ${lessonFailures.join("\n  ")}`);
    }
  }
} else {
  skipped += pythonItems.length;
}

if (htmlBrowser) await htmlBrowser.close();
console.log(`${checked} lições conferidas, ${skipped} puladas, ${failures} com problema.`);
process.exit(failures > 0 ? 1 : 0);
