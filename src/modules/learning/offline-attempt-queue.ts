import {
  recordLessonAttemptInputSchema,
  type RecordLessonAttemptInput,
} from "@/modules/learning/learning-schemas";

const STORAGE_KEY = "codit:offline-lesson-attempts:v1";
export const MAX_QUEUED_ATTEMPTS = 50;
/** Após este número de falhas no reenvio, a tentativa é descartada para não travar a fila. */
export const MAX_FLUSH_FAILURES = 3;

interface QueuedAttempt {
  userId: string;
  queuedAt: string;
  input: RecordLessonAttemptInput;
  failures?: number;
}

export interface FlushOptions {
  /** true quando o erro é definitivo (dado inválido, lição removida): descarta na hora. */
  isPermanentError?: (error: unknown) => boolean;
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
 * Reenvia as tentativas do usuário em ordem. Erro definitivo descarta a tentativa e
 * segue para a próxima; erro transitório (rede) conta uma falha e interrompe o envio.
 * Uma tentativa que falha `MAX_FLUSH_FAILURES` vezes é descartada.
 * Retorna quantas foram enviadas com sucesso.
 */
export async function flushOfflineAttempts(
  userId: string,
  send: (input: RecordLessonAttemptInput) => Promise<unknown>,
  storage: Storage = window.localStorage,
  options: FlushOptions = {},
): Promise<number> {
  const all = readAll(storage);
  const mine = all.filter((item) => item.userId === userId);
  if (mine.length === 0) return 0;
  let sent = 0;
  const remaining: QueuedAttempt[] = [];
  let stopped = false;
  for (const item of mine) {
    if (stopped) {
      remaining.push(item);
      continue;
    }
    try {
      await send(item.input);
      sent += 1;
    } catch (error) {
      if (options.isPermanentError?.(error)) {
        continue;
      }
      const failures = (item.failures ?? 0) + 1;
      if (failures < MAX_FLUSH_FAILURES) {
        remaining.push({ ...item, failures });
      }
      stopped = true;
    }
  }
  writeAll(storage, [
    ...all.filter((item) => item.userId !== userId),
    ...remaining,
  ]);
  return sent;
}
