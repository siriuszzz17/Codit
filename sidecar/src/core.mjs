// Protocolo JSON por linha com o processo Tauri. Sem rede e sem porta aberta.
export const MAX_AGENT_SESSIONS = 2;

export function createSidecar({ adapters, write, exit }) {
  const registry = new Map(adapters.map((adapter) => [adapter.id, adapter]));
  const sessions = new Map();
  let token = null;
  let approvalCounter = 0;

  const event = (sessionId, payload) =>
    write({ type: "event", sessionId, event: payload });

  function closeSession(sessionId) {
    const entry = sessions.get(sessionId);
    if (!entry) return;
    sessions.delete(sessionId);
    // Aprovação pendente nunca vira permissão.
    for (const resolve of entry.approvals.values()) resolve(false);
    entry.approvals.clear();
    entry.session?.close();
  }

  async function start({ sessionId, agent, cwd, resumeId }) {
    const adapter = registry.get(agent);
    const refuse = (message) => event(sessionId, { kind: "error", message });
    if (!adapter) return refuse("Agente desconhecido.");
    if (sessions.has(sessionId)) return refuse("Sessão já existe.");
    if (sessions.size >= MAX_AGENT_SESSIONS)
      return refuse("Limite de sessões de agente atingido.");
    if (typeof cwd !== "string" || !cwd)
      return refuse("Pasta do projeto ausente.");
    const entry = { session: null, approvals: new Map() };
    sessions.set(sessionId, entry);
    try {
      entry.session = await adapter.createSession({
        cwd,
        resumeId,
        emit: (payload) => event(sessionId, payload),
        requestApproval: ({ kind, summary, detail }) =>
          new Promise((resolve) => {
            if (!sessions.has(sessionId)) return resolve(false);
            const requestId = `approval-${(approvalCounter += 1)}`;
            entry.approvals.set(requestId, resolve);
            event(sessionId, {
              kind: "approval",
              requestId,
              category: kind,
              summary,
              detail,
              cwd,
            });
          }),
      });
      event(sessionId, { kind: "ready" });
    } catch (error) {
      sessions.delete(sessionId);
      refuse(`Não foi possível iniciar o agente: ${error.message}`);
    }
  }

  async function dispatch(message) {
    const { type, sessionId } = message;
    if (type === "detect") {
      const agents = await Promise.all(
        adapters.map(async (adapter) => ({
          id: adapter.id,
          label: adapter.label,
          capabilities: adapter.capabilities,
          ...(await adapter
            .detect()
            .catch(() => ({ available: false, reason: "Falha na detecção." }))),
        })),
      );
      return write({ type: "detected", agents });
    }
    if (type === "start") return start(message);
    const entry = sessions.get(sessionId);
    if (!entry?.session) return;
    if (type === "approve") {
      const resolve = entry.approvals.get(message.requestId);
      entry.approvals.delete(message.requestId);
      return resolve?.(message.allow === true);
    }
    if (type === "send" && typeof message.prompt === "string") {
      try {
        await entry.session.send(message.prompt);
      } catch (error) {
        event(sessionId, { kind: "error", message: error.message });
      }
      return;
    }
    if (type === "cancel") {
      for (const resolve of entry.approvals.values()) resolve(false);
      entry.approvals.clear();
      return entry.session.cancel();
    }
    if (type === "close") {
      closeSession(sessionId);
      return event(sessionId, { kind: "closed" });
    }
  }

  return {
    async handleLine(line) {
      let message;
      try {
        message = JSON.parse(line);
      } catch {
        return exit(1);
      }
      if (token === null) {
        if (
          message?.type !== "init" ||
          typeof message.token !== "string" ||
          !message.token
        )
          return exit(1);
        token = message.token;
        return;
      }
      if (message?.token !== token) return exit(1);
      return dispatch(message);
    },
    shutdown() {
      for (const sessionId of [...sessions.keys()]) closeSession(sessionId);
    },
  };
}
