import { createInterface } from "node:readline";
import { createClaudeAdapter } from "./adapters/claude.mjs";
import { createCodexAdapter } from "./adapters/codex.mjs";
import { createSidecar } from "./core.mjs";

// Registro de agentes: adicionar ou remover uma linha não mexe no núcleo.
const sidecar = createSidecar({
  adapters: [createCodexAdapter(), createClaudeAdapter()],
  write: (message) => process.stdout.write(`${JSON.stringify(message)}\n`),
  exit: (code) => {
    sidecar.shutdown();
    process.exit(code);
  },
});

const input = createInterface({ input: process.stdin });
input.on("line", (line) => void sidecar.handleLine(line));
input.on("close", () => {
  sidecar.shutdown();
  process.exit(0);
});
