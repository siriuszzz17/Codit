#!/usr/bin/env node
// Servidor MCP local (stdio), somente leitura e preso a uma pasta.
// Uso: node mcp.mjs <pasta-do-projeto>
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { resolveInside } from "./paths.mjs";

const SKIP = new Set([
  ".git",
  "node_modules",
  ".next",
  "out",
  "target",
  "dist",
]);
const SENSITIVE = /^\.env(\..*)?$|\.(pem|key|p12|keystore|jks)$/i;
const MAX_FILES = 500;
const MAX_FILE_BYTES = 200_000;
const MAX_TEXT = 20_000;

async function walk(root, dir = "", found = []) {
  for (const entry of await readdir(path.join(root, dir), {
    withFileTypes: true,
  })) {
    if (found.length >= MAX_FILES) break;
    const relative = dir ? `${dir}/${entry.name}` : entry.name;
    // Links não são seguidos.
    if (entry.isDirectory() && !SKIP.has(entry.name))
      await walk(root, relative, found);
    else if (entry.isFile() && !SENSITIVE.test(entry.name))
      found.push(relative);
  }
  return found;
}

async function readText(root, relative) {
  const target = await resolveInside(root, relative);
  if (!target || SENSITIVE.test(path.basename(target))) return null;
  const info = await stat(target).catch(() => null);
  if (!info?.isFile() || info.size > MAX_FILE_BYTES) return null;
  return readFile(target, "utf8");
}

const schema = (properties) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
});
const TOOLS = [
  {
    name: "list_files",
    description: "Lista os arquivos do projeto.",
    inputSchema: schema({}),
  },
  {
    name: "read_file",
    description: "Lê um arquivo do projeto.",
    inputSchema: schema({ path: { type: "string" } }),
  },
  {
    name: "search_text",
    description: "Busca texto literal no projeto.",
    inputSchema: schema({ query: { type: "string" } }),
  },
];

async function callTool(root, name, args) {
  if (name === "list_files") return (await walk(root)).join("\n");
  if (name === "read_file") return readText(root, args.path);
  const query = String(args.query ?? "").toLowerCase();
  if (!query) return null;
  const hits = [];
  for (const file of await walk(root)) {
    const content = await readText(root, file);
    content?.split("\n").forEach((line, index) => {
      if (hits.length < 50 && line.toLowerCase().includes(query))
        hits.push(`${file}:${index + 1}: ${line.trim().slice(0, 200)}`);
    });
  }
  return hits.join("\n") || "Nenhuma ocorrência.";
}

export async function handleMcpMessage(root, message) {
  const { id, method, params = {} } = message;
  if (id === undefined) return null;
  const ok = (result) => ({ jsonrpc: "2.0", id, result });
  if (method === "initialize") {
    return ok({
      protocolVersion: params.protocolVersion ?? "2025-06-18",
      capabilities: { tools: {} },
      serverInfo: { name: "codit", version: "0.1.33" },
    });
  }
  if (method === "ping") return ok({});
  if (method === "tools/list") return ok({ tools: TOOLS });
  if (
    method === "tools/call" &&
    TOOLS.some((tool) => tool.name === params.name)
  ) {
    const text = await callTool(
      root,
      params.name,
      params.arguments ?? {},
    ).catch(() => null);
    return ok({
      content: [
        {
          type: "text",
          text:
            text === null ? "Arquivo não disponível." : text.slice(0, MAX_TEXT),
        },
      ],
      isError: text === null,
    });
  }
  return {
    jsonrpc: "2.0",
    id,
    error: { code: -32601, message: "Método não suportado." },
  };
}

if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === path.resolve(process.argv[1])
) {
  const root = process.argv[2];
  if (!root) {
    process.stderr.write("Uso: codit-mcp <pasta-do-projeto>\n");
    process.exit(2);
  }
  createInterface({ input: process.stdin }).on("line", async (line) => {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      return;
    }
    const response = await handleMcpMessage(root, message);
    if (response) process.stdout.write(`${JSON.stringify(response)}\n`);
  });
}
