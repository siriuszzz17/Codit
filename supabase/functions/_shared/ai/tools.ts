import type { ToolDefinition } from "./openai-compat.ts";
import { isSensitivePath, redactSensitive } from "./redaction.ts";

export const MAX_TOOL_RESULT_CHARS = 8_000;
export const MAX_PATCH_CHARS = 60_000;
const MAX_SEARCH_HITS = 30;

export interface ProjectSnapshot {
  id: string;
  title: string;
  language: string;
  entryFile: string;
  files: Record<string, string>;
}

export interface ProposedPatch {
  path: string;
  content: string;
  summary: string;
}

export interface ToolOutcome {
  content: string;
  target: string | null;
  patch?: ProposedPatch;
}

export interface ProjectTools {
  definitions: readonly ToolDefinition[];
  manifest: string;
  execute(name: string, rawArguments: string): Promise<ToolOutcome>;
}

const text = { type: "string" };
const integer = { type: "integer", minimum: 1 };
const object = (properties: Record<string, unknown>, required: string[]) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});

// Lista fechada: sem rede, sem execução e sem escrita.
const DEFINITIONS: readonly ToolDefinition[] = [
  { name: "list_files", description: "Lista os arquivos do projeto.", parameters: object({}, []) },
  {
    name: "read_file",
    description: "Lê um arquivo, opcionalmente só um intervalo de linhas.",
    parameters: object({ path: text, start_line: integer, end_line: integer }, ["path"]),
  },
  {
    name: "search_text",
    description: "Busca texto literal em todos os arquivos.",
    parameters: object({ query: text }, ["query"]),
  },
  {
    name: "propose_patch",
    description:
      "Propõe o novo conteúdo completo de um arquivo. Nada é gravado sem aprovação do usuário.",
    parameters: object({ path: text, content: text, summary: text }, ["path", "content", "summary"]),
  },
];

const SIGNATURE = /^\s*(export\s|function\s|class\s|def\s|interface\s|type\s|const\s+\w+\s*=\s*(async\s*)?\()/;

function truncate(value: string): string {
  return value.length <= MAX_TOOL_RESULT_CHARS
    ? value
    : `${value.slice(0, MAX_TOOL_RESULT_CHARS)}\n[resultado truncado; leia um intervalo menor]`;
}

export function createProjectTools(
  project: ProjectSnapshot,
  options: { excludedPaths: readonly string[]; redact: boolean },
): ProjectTools {
  const excluded = new Set(options.excludedPaths);
  const visible = new Map(
    Object.entries(project.files)
      .filter(([path]) => !excluded.has(path) && !isSensitivePath(path))
      .map(([path, content]) => [path, options.redact ? redactSensitive(content) : content]),
  );

  const manifest = truncate(
    [
      `Projeto: ${project.title} (${project.language}); entrada: ${project.entryFile}`,
      ...[...visible].map(([path, content]) => {
        const lines = content.split("\n");
        const signatures = lines
          .filter((line) => SIGNATURE.test(line))
          .slice(0, 6)
          .map((line) => `    ${line.trim().slice(0, 100)}`);
        return [`- ${path} (${lines.length} linhas)`, ...signatures].join("\n");
      }),
    ].join("\n"),
  );

  const fail = (content: string): ToolOutcome => ({ content, target: null });

  async function execute(name: string, rawArguments: string): Promise<ToolOutcome> {
    if (!DEFINITIONS.some((tool) => tool.name === name)) return fail("Ferramenta desconhecida.");
    let args: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(rawArguments || "{}");
      if (!parsed || typeof parsed !== "object") throw new Error("shape");
      args = parsed as Record<string, unknown>;
    } catch {
      return fail("Argumentos inválidos.");
    }

    if (name === "list_files") return { content: manifest, target: null };

    if (name === "search_text") {
      const query = typeof args.query === "string" ? args.query : "";
      if (!query) return fail("Argumentos inválidos.");
      const needle = query.toLowerCase();
      const hits: string[] = [];
      for (const [path, content] of visible) {
        content.split("\n").forEach((line, index) => {
          if (hits.length < MAX_SEARCH_HITS && line.toLowerCase().includes(needle)) {
            hits.push(`${path}:${index + 1}: ${line.trim().slice(0, 200)}`);
          }
        });
      }
      return { content: truncate(hits.join("\n") || "Nenhuma ocorrência."), target: query.slice(0, 80) };
    }

    const path = typeof args.path === "string" ? args.path : "";

    if (name === "read_file") {
      const content = visible.get(path);
      if (content === undefined) return fail("Arquivo não disponível.");
      const lines = content.split("\n");
      const start = Number.isInteger(args.start_line) ? Math.max(1, args.start_line as number) : 1;
      const end = Number.isInteger(args.end_line) ? (args.end_line as number) : lines.length;
      const body = lines
        .slice(start - 1, end)
        .map((line, index) => `${start + index}: ${line}`)
        .join("\n");
      return { content: truncate(body || "Intervalo vazio."), target: path };
    }

    const content = typeof args.content === "string" ? args.content : null;
    const summary = typeof args.summary === "string" ? args.summary.slice(0, 300) : "";
    const known = visible.has(path);
    const creatable =
      !Object.hasOwn(project.files, path) &&
      !isSensitivePath(path) &&
      !excluded.has(path) &&
      /^(?:[\w-][\w.-]*\/){0,3}[\w-][\w.-]*$/.test(path);
    if (content === null || content.length > MAX_PATCH_CHARS || (!known && !creatable)) {
      return fail("Patch recusado: caminho ou conteúdo inválido.");
    }
    return {
      content: "Proposta enviada ao usuário. Aguarde a aprovação; não presuma que foi aplicada.",
      target: path,
      patch: { path, content, summary },
    };
  }

  return { definitions: DEFINITIONS, manifest, execute };
}
