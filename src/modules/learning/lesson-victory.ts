// Dados da tela de vitória da lição: tempo da tentativa contra o recorde, barra da trilha e texto de compartilhar.

function safeMs(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null;
  return Math.round(value);
}

/** `m:ss` ou `h:mm:ss` a partir de milissegundos. */
export function formatClock(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const ss = String(seconds).padStart(2, "0");
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, "0")}:${ss}`;
  return `${minutes}:${ss}`;
}

export interface VictoryTime {
  current: string;
  best: string | null;
  /** Negativo quando esta tentativa foi mais rápida que o melhor tempo anterior. */
  deltaMs: number | null;
  delta: string | null;
  isRecord: boolean;
}

/**
 * Compara o tempo desta tentativa com o melhor tempo anterior. Sem tempo anterior a
 * primeira aprovação já é o recorde; empate não conta como recorde novo.
 */
export function formatVictoryTime(
  currentMs: number,
  bestPreviousMs: number | null,
): VictoryTime {
  const current = safeMs(currentMs) ?? 0;
  const best = safeMs(bestPreviousMs);
  if (best === null) {
    return { current: formatClock(current), best: null, deltaMs: null, delta: null, isRecord: true };
  }
  const deltaMs = current - best;
  const sign = deltaMs < 0 ? "-" : "+";
  return {
    current: formatClock(current),
    best: formatClock(best),
    deltaMs,
    delta: `${sign}${formatClock(Math.abs(deltaMs))}`,
    isRecord: deltaMs < 0,
  };
}

export type TrackSegmentState = "done" | "current" | "todo";

export interface TrackSegments {
  segments: { id: string; state: TrackSegmentState }[];
  /** Posição 1-based da lição atual (0 se não estiver na lista). */
  position: number;
  total: number;
  completed: number;
}

/** Barra da trilha em segmentos; a lição atual conta como concluída (acabou de passar). */
export function buildTrackSegments(
  siblings: readonly { lesson: { id: string }; status: string }[],
  currentLessonId: string,
): TrackSegments {
  let position = 0;
  let completed = 0;
  const segments = siblings.map((item, index) => {
    if (item.lesson.id === currentLessonId) {
      position = index + 1;
      completed += 1;
      return { id: item.lesson.id, state: "current" as const };
    }
    if (item.status === "completed") {
      completed += 1;
      return { id: item.lesson.id, state: "done" as const };
    }
    return { id: item.lesson.id, state: "todo" as const };
  });
  return { segments, position, total: siblings.length, completed };
}

export function buildLessonShareText(input: {
  lessonTitle: string;
  slug: string;
  passedCount: number;
  origin: string;
}): { title: string; text: string; url: string } {
  const url = `${input.origin.replace(/\/+$/, "")}/trilhas/licao?slug=${encodeURIComponent(input.slug)}`;
  return {
    title: `Codit · ${input.lessonTitle}`,
    text: `Passei nos ${input.passedCount} testes da lição "${input.lessonTitle}" no Codit. Tenta também:`,
    url,
  };
}
