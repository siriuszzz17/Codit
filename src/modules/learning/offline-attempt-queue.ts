import {
  recordLessonAttemptInputSchema,
  type RecordLessonAttemptInput,
} from "@/modules/learning/learning-schemas";

const STORAGE_KEY = "codit:offline-lesson-attempts:v1";
export const MAX_QUEUED_ATTEMPTS = 50;

interface QueuedAttempt {
  userId: string;
  queuedAt: string;
  input: RecordLessonAttemptInput;
}

function readAll(storage: Storage): QueuedAttempt[] {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is QueuedAttempt =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as QueuedAttempt).userId === "string" &&
        recordLessonAttemptInputSchema.safeParse((item as QueuedAttempt).input)
          .success,
    );
  } catch {
    return [];
  }
}

function writeAll(storage: Storage, items: QueuedAttempt[]) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Quota cheia: a tentativa offline é descartada, a lição continua utilizável.
  }
}

/** Guarda uma tentativa feita sem conexão para reenvio posterior. */
export function enqueueOfflineAttempt(
  userId: string,
  input: RecordLessonAttemptInput,
  storage: Storage = window.localStorage,
): void {
  const items = readAll(storage);
  items.push({ userId, queuedAt: new Date().toISOString(), input });
  writeAll(storage, items.slice(-MAX_QUEUED_ATTEMPTS));
}

export function countOfflineAttempts(
  userId: string,
  storage: Storage = window.localStorage,
): number {
  return readAll(storage).filter((item) => item.userId === userId).length;
}

/**
 * Reenvia as tentativas do usuário em ordem. Para no primeiro erro e mantém o
 * restante na fila. Retorna quantas foram enviadas.
 */
export async function flushOfflineAttempts(
  userId: string,
  send: (input: RecordLessonAttemptInput) => Promise<unknown>,
  storage: Storage = window.localStorage,
): Promise<number> {
  const all = readAll(storage);
  const mine = all.filter((item) => item.userId === userId);
  if (mine.length === 0) return 0;
  let sent = 0;
  for (const item of mine) {
    try {
      await send(item.input);
      sent += 1;
    } catch {
      break;
    }
  }
  const remaining = [
    ...all.filter((item) => item.userId !== userId),
    ...mine.slice(sent),
  ];
  writeAll(storage, remaining);
  return sent;
}
