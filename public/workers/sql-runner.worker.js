/**
 * Web Worker isolado para execução de SQL (SQLite via sql.js WASM) no Codit.
 * - Recebe `sqlWasmJsSource` e `wasmBinary` via postMessage (zero rede / air-gapped).
 * - Cria banco em memória com tabelas de exemplo do Codit a cada execução.
 * - Limita saída a 16 KB e 200 linhas por tabela.
 */

const SQL_SANDBOX_SOURCE = "codit-sql-sandbox";
const MAX_OUTPUT_BYTES = 16 * 1024;
const MAX_ROWS_PER_TABLE = 200;

let sqlModulePromise = null;

const CODIT_SEED_SQL = `
CREATE TABLE profiles (
  id INTEGER PRIMARY KEY,
  username TEXT NOT NULL,
  display_name TEXT NOT NULL,
  xp_total INTEGER NOT NULL,
  streak_days INTEGER NOT NULL
);

INSERT INTO profiles (id, username, display_name, xp_total, streak_days) VALUES
  (1, 'ana_dev', 'Ana Silva', 1420, 12),
  (2, 'bruno_py', 'Bruno Costa', 980, 7),
  (3, 'carla_sql', 'Carla Mendes', 1850, 19),
  (4, 'diego_rs', 'Diego Rocha', 640, 4);

CREATE TABLE sandbox_projects (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  primary_language TEXT NOT NULL,
  likes_count INTEGER NOT NULL DEFAULT 0,
  deleted_at TEXT NULL
);

INSERT INTO sandbox_projects (id, user_id, title, primary_language, likes_count, deleted_at) VALUES
  (1, 1, 'Portfólio Interativo', 'html_css_js', 18, NULL),
  (2, 1, 'Calculadora de Notas', 'python', 25, NULL),
  (3, 2, 'API de Tarefas', 'typescript', 14, NULL),
  (4, 2, 'Análise de Vendas', 'sql', 31, NULL),
  (5, 3, 'Relatório de Trilhas', 'sql', 22, NULL),
  (6, 3, 'Monitor de Hábitos', 'python', 19, NULL),
  (7, 4, 'CLI de Estudos', 'rust', 11, NULL),
  (8, 4, 'Rascunho Antigo', 'javascript', 0, '2026-11-10T10:00:00Z');

CREATE TABLE tracks (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL,
  title TEXT NOT NULL,
  language TEXT NOT NULL,
  level TEXT NOT NULL
);

INSERT INTO tracks (id, slug, title, language, level) VALUES
  (1, 'js-fundamentos', 'JavaScript Fundamentos', 'javascript', 'beginner'),
  (2, 'py-fundamentos', 'Python Fundamentos', 'python', 'beginner'),
  (3, 'sql-consultas', 'SQL e Modelagem de Dados', 'sql', 'intermediate');

CREATE TABLE lessons (
  id INTEGER PRIMARY KEY,
  track_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  xp_reward INTEGER NOT NULL
);

INSERT INTO lessons (id, track_id, title, xp_reward) VALUES
  (1, 1, 'Variáveis e Tipos', 50),
  (2, 1, 'Funções e Cálculos', 80),
  (3, 2, 'Listas e Médias', 70),
  (4, 3, 'Agrupamento com GROUP BY', 100);
`;

function estimateUtf8Bytes(text) {
  try {
    return new TextEncoder().encode(text).byteLength;
  } catch {
    return text.length;
  }
}

function formatCellValue(value) {
  if (value === null || value === undefined) return "NULL";
  if (value instanceof Uint8Array) return `<BLOB ${value.byteLength}B>`;
  return String(value);
}

async function ensureSqlModule(sqlWasmJsSource, wasmBinary) {
  if (!sqlModulePromise) {
    if (typeof sqlWasmJsSource !== "string" || !wasmBinary) {
      throw new Error("Runtime SQLite WASM não inicializado.");
    }
    const blob = new Blob([sqlWasmJsSource], { type: "application/javascript" });
    const url = URL.createObjectURL(blob);
    try {
      importScripts(url);
    } finally {
      URL.revokeObjectURL(url);
    }

    if (typeof self.initSqlJs !== "function") {
      throw new Error("initSqlJs indisponível no Worker SQL.");
    }

    sqlModulePromise = self.initSqlJs({
      wasmBinary,
    });
  }
  return sqlModulePromise;
}

self.onmessage = async function (event) {
  const data = event && event.data;
  if (!data || typeof data !== "object" || data.type !== "exec") {
    return;
  }

  const runId = data.runId;
  const sqlCode = typeof data.code === "string" ? data.code : "";
  const startedAt = performance.now();

  try {
    self.postMessage({
      type: "progress",
      runId,
      stage: "initializing",
      percent: 45,
      label: "Inicializando SQLite WASM isolado...",
    });

    const SQL = await ensureSqlModule(data.sqlWasmJsSource, data.wasmBinary);

    self.postMessage({
      type: "progress",
      runId,
      stage: "running",
      percent: 80,
      label: "Executando consulta SQL...",
    });

    const db = new SQL.Database();
    try {
      db.run(CODIT_SEED_SQL);
      const rawResults = db.exec(sqlCode);

      let totalBytes = 0;
      let truncated = false;
      const tables = [];

      for (const item of rawResults) {
        const columns = Array.isArray(item.columns)
          ? item.columns.map((col) => String(col))
          : [];
        const rawRows = Array.isArray(item.values) ? item.values : [];
        const rows = [];

        for (let i = 0; i < rawRows.length; i += 1) {
          if (i >= MAX_ROWS_PER_TABLE) {
            truncated = true;
            break;
          }
          const formattedRow = rawRows[i].map(formatCellValue);
          const rowBytes = estimateUtf8Bytes(formattedRow.join("\t"));
          if (totalBytes + rowBytes > MAX_OUTPUT_BYTES) {
            truncated = true;
            break;
          }
          totalBytes += rowBytes;
          rows.push(formattedRow);
        }

        tables.push({
          columns,
          rows,
          totalRowCount: rawRows.length,
        });

        if (truncated) {
          break;
        }
      }

      const rowsModified = typeof db.getRowsModified === "function" ? db.getRowsModified() : 0;
      const executionMs = Math.max(0, Math.round(performance.now() - startedAt));

      self.postMessage({
        type: "progress",
        runId,
        stage: "ready",
        percent: 100,
        label: "Consulta concluída.",
      });

      self.postMessage({
        source: SQL_SANDBOX_SOURCE,
        runId,
        tables,
        rowsModified,
        truncated,
        executionMs,
        runtimeError: null,
      });
    } finally {
      db.close();
    }
  } catch (err) {
    const executionMs = Math.max(0, Math.round(performance.now() - startedAt));
    const message =
      err && typeof err.message === "string" && err.message.trim()
        ? err.message.trim()
        : "Erro ao executar consulta SQL.";

    self.postMessage({
      source: SQL_SANDBOX_SOURCE,
      runId,
      tables: [],
      rowsModified: 0,
      truncated: false,
      executionMs,
      runtimeError: message,
    });
  }
};
