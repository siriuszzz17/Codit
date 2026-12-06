// Integração oficial `codex app-server` (JSON-RPC por stdio). O login é do próprio CLI.
import { execFile, spawn as nodeSpawn } from "node:child_process";
import os from "node:os";
import { createInterface } from "node:readline";

const APPROVALS = {
  "item/commandExecution/requestApproval": "command",
  "item/fileChange/requestApproval": "file",
};

// O processo nunca nasce na pasta do projeto: no Windows o cmd.exe procuraria
// ali um `codex.cmd` antes do PATH. O projeto vai apenas no protocolo.
export function codexLaunch(args, platform = process.platform) {
  const windows = platform === "win32";
  return {
    // Argumentos constantes; com shell vão numa única linha de comando.
    command: windows ? ["codex", ...args].join(" ") : "codex",
    args: windows ? [] : args,
    options: {
      cwd: os.homedir(),
      shell: windows,
      env: { ...process.env, NoDefaultCurrentDirectoryInExePath: "1" },
    },
  };
}

function defaultSpawn() {
  const { command, args, options } = codexLaunch(["app-server"]);
  return nodeSpawn(command, args, {
    ...options,
    stdio: ["pipe", "pipe", "pipe"],
  });
}

export function createCodexAdapter({ spawn = defaultSpawn } = {}) {
  return {
    id: "codex",
    label: "OpenAI Codex",
    capabilities: [
      "createSession",
      "send",
      "stream",
      "approve",
      "cancel",
      "resume",
      "close",
    ],
    detect: () =>
      new Promise((resolve) => {
        const { command, args, options } = codexLaunch(["--version"]);
        execFile(command, args, { ...options, timeout: 8000 }, (error) =>
          resolve(
            error
              ? { available: false, reason: "CLI `codex` não encontrado." }
              : { available: true, reason: null },
          ),
        );
      }),
    async createSession({ cwd, resumeId, emit, requestApproval }) {
      const child = spawn();
      const pending = new Map();
      let nextId = 1;
      let threadId = null;
      let turn = null;
      let closed = false;

      const write = (message) =>
        child.stdin.write(`${JSON.stringify(message)}\n`);
      const request = (method, params) =>
        new Promise((resolve, reject) => {
          const id = nextId++;
          pending.set(id, { resolve, reject });
          write({ method, id, params });
        });

      const failAll = (message) => {
        closed = true;
        for (const { reject } of pending.values()) reject(new Error(message));
        pending.clear();
        turn?.reject(new Error(message));
        turn = null;
      };
      child.on("error", () => failAll("Não foi possível executar o Codex."));
      child.on("exit", () => failAll("O processo do Codex encerrou."));
      child.stderr?.resume();
      child.stdin.on?.("error", () => failAll("O processo do Codex encerrou."));

      createInterface({ input: child.stdout }).on("line", async (line) => {
        let message;
        try {
          message = JSON.parse(line);
        } catch {
          return;
        }
        const params = message.params ?? {};
        if (message.method && message.id !== undefined) {
          const kind = APPROVALS[message.method];
          if (!kind)
            return write({
              id: message.id,
              error: { code: -32601, message: "unsupported" },
            });
          const allow = await requestApproval({
            kind,
            summary: String(
              params.command ?? params.reason ?? "Alteração de arquivos",
            ),
            detail: JSON.stringify(params, null, 2).slice(0, 4000),
          });
          if (!closed)
            write({
              id: message.id,
              result: { decision: allow ? "accept" : "decline" },
            });
          return;
        }
        if (message.id !== undefined) {
          const waiter = pending.get(message.id);
          pending.delete(message.id);
          if (message.error)
            waiter?.reject(
              new Error(message.error.message ?? "Erro do Codex."),
            );
          else waiter?.resolve(message.result);
          return;
        }
        if (message.method === "item/agentMessage/delta")
          emit({ kind: "text", text: String(params.delta ?? "") });
        if (message.method === "turn/completed" && turn) {
          const done = turn;
          turn = null;
          const status = params.turn?.status ?? "completed";
          emit(
            status === "failed"
              ? {
                  kind: "error",
                  message: params.turn?.error?.message ?? "A tarefa falhou.",
                }
              : { kind: "done", status },
          );
          done.resolve();
        }
      });

      await request("initialize", {
        clientInfo: { name: "codit", title: "Codit", version: "0.1.33" },
      });
      write({ method: "initialized", params: {} });
      // Somente leitura + "untrusted": escrita e comandos pedem aprovação.
      const policy = { cwd, approvalPolicy: "untrusted", sandbox: "read-only" };
      const opened = resumeId
        ? await request("thread/resume", { threadId: resumeId, ...policy })
        : await request("thread/start", policy);
      threadId = opened.thread.id;
      emit({ kind: "session", resumeId: threadId });

      let turnId = null;
      return {
        async send(prompt) {
          if (turn) throw new Error("Aguarde a tarefa atual terminar.");
          const finished = new Promise(
            (resolve, reject) => (turn = { resolve, reject }),
          );
          const started = await request("turn/start", {
            threadId,
            input: [{ type: "text", text: prompt }],
          });
          turnId = started.turn?.id ?? null;
          await finished;
        },
        cancel() {
          if (turn && turnId)
            request("turn/interrupt", { threadId, turnId }).catch(
              () => undefined,
            );
        },
        close() {
          failAll("Sessão encerrada.");
          child.kill();
        },
      };
    },
  };
}
