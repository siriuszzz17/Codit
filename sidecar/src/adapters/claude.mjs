// Claude Agent SDK instalado pelo próprio usuário; autenticação só por API key.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { resolveInside } from "../paths.mjs";

const PACKAGE = "@anthropic-ai/claude-agent-sdk";
const PATH_FIELDS = ["file_path", "notebook_path", "path"];
const ALWAYS_ASK = new Set([
  "Bash",
  "PowerShell",
  "Write",
  "Edit",
  "NotebookEdit",
  "WebFetch",
  "WebSearch",
]);

async function defaultLoad() {
  const dir = process.env.CODIT_AGENT_MODULES;
  if (!dir) return import(PACKAGE);
  // Lê o package.json instalado: `require.resolve` falha em pacotes só ESM.
  const root = path.join(dir, "node_modules", ...PACKAGE.split("/"));
  const manifest = JSON.parse(
    await readFile(path.join(root, "package.json"), "utf8"),
  );
  const exported = manifest.exports?.["."] ?? manifest.exports;
  const entry =
    typeof exported === "string"
      ? exported
      : (exported?.import?.default ??
        exported?.import ??
        exported?.default ??
        manifest.module ??
        manifest.main);
  return import(pathToFileURL(path.join(root, entry ?? "index.js")).href);
}

const decision = (permissionDecision, reason) => ({
  hookSpecificOutput: {
    hookEventName: "PreToolUse",
    permissionDecision,
    permissionDecisionReason: reason,
  },
});

export function createClaudeAdapter({
  load = defaultLoad,
  env = process.env,
} = {}) {
  return {
    id: "claude",
    label: "Claude (Agent SDK)",
    capabilities: [
      "createSession",
      "send",
      "stream",
      "approve",
      "cancel",
      "resume",
      "close",
    ],
    async detect() {
      try {
        await load();
      } catch {
        return {
          available: false,
          reason: `Instale ${PACKAGE} na pasta de agentes do Codit.`,
        };
      }
      return env.ANTHROPIC_API_KEY
        ? { available: true, reason: null }
        : {
            available: false,
            reason: "Defina ANTHROPIC_API_KEY com a sua chave.",
          };
    },
    async createSession({ cwd, resumeId, emit, requestApproval }) {
      const { query } = await load();
      let resume = resumeId;
      let controller = null;

      async function guard({ tool_name: tool, tool_input: input = {} }) {
        for (const field of PATH_FIELDS) {
          if (
            typeof input[field] === "string" &&
            !(await resolveInside(cwd, input[field]))
          ) {
            return decision("deny", "Caminho fora do projeto autorizado.");
          }
        }
        if (tool === "Glob" && typeof input.pattern === "string") {
          if (path.isAbsolute(input.pattern) || input.pattern.includes("..")) {
            return decision("deny", "Padrão fora do projeto autorizado.");
          }
        }
        // O SDK aprovaria sozinho alguns comandos; aqui todo comando pergunta.
        return ALWAYS_ASK.has(tool)
          ? decision("ask", "Requer aprovação no Codit.")
          : {};
      }

      return {
        async send(prompt) {
          controller = new AbortController();
          const stream = query({
            prompt,
            options: {
              cwd,
              resume,
              abortController: controller,
              permissionMode: "default",
              settingSources: [],
              hooks: { PreToolUse: [{ hooks: [guard] }] },
              canUseTool: async (tool, input) => {
                const allow = await requestApproval({
                  kind:
                    tool === "Bash" || tool === "PowerShell"
                      ? "command"
                      : "tool",
                  summary: String(input.command ?? input.file_path ?? tool),
                  detail: `${tool}\n${JSON.stringify(input, null, 2)}`.slice(
                    0,
                    4000,
                  ),
                });
                return allow
                  ? { behavior: "allow", updatedInput: input }
                  : { behavior: "deny", message: "Recusado pelo usuário." };
              },
            },
          });
          for await (const message of stream) {
            if (message.type === "system" && message.subtype === "init") {
              resume = message.session_id;
              emit({ kind: "session", resumeId: resume });
            } else if (message.type === "assistant") {
              for (const block of message.message?.content ?? []) {
                if (block.type === "text")
                  emit({ kind: "text", text: block.text });
              }
            } else if (message.type === "result") {
              emit(
                message.subtype === "success"
                  ? { kind: "done", status: "completed" }
                  : { kind: "error", message: message.subtype },
              );
            }
          }
        },
        cancel: () => controller?.abort(),
        close: () => controller?.abort(),
      };
    },
  };
}
