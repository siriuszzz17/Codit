// Ponte entre o canal privado da chamada (dono: VoiceCallSessionManager) e a UI do
// pomodoro compartilhado, sem mexer nos contratos do gerenciador.

type Sender = (payload: unknown) => Promise<boolean>;
type Listener = (payload: unknown) => void;

const senders = new Map<string, Sender>();
const listeners = new Map<string, Set<Listener>>();

export function registerPomodoroSender(conversationId: string, sender: Sender): () => void {
  senders.set(conversationId, sender);
  return () => {
    if (senders.get(conversationId) === sender) senders.delete(conversationId);
  };
}

export function emitPomodoroMessage(conversationId: string, payload: unknown): void {
  listeners.get(conversationId)?.forEach((listener) => listener(payload));
}

export function onPomodoroMessage(conversationId: string, listener: Listener): () => void {
  const set = listeners.get(conversationId) ?? new Set<Listener>();
  set.add(listener);
  listeners.set(conversationId, set);
  return () => {
    set.delete(listener);
    if (set.size === 0) listeners.delete(conversationId);
  };
}

export async function sendPomodoroMessage(conversationId: string, payload: unknown): Promise<boolean> {
  const sender = senders.get(conversationId);
  if (!sender) return false;
  try {
    return await sender(payload);
  } catch {
    return false;
  }
}
