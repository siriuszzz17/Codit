// Revisão relâmpago: seleção do baralho, agendamento SM-2 leve e resumo da sessão.
import type { FlashCard, FlashLanguage } from "@/modules/learning/flash-cards";

export const FLASH_SESSION_SECONDS = 60;
export const FLASH_LANGUAGES: readonly FlashLanguage[] = ["javascript", "python", "sql"];
export const DEFAULT_FLASH_EASE = 2.5;
const MIN_EASE = 1.3;
const MAX_EASE = 2.8;
const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const RETRY_MS = 10 * MINUTE_MS;

export interface FlashScheduleEntry {
  /** Quando o cartão volta (epoch ms). */
  due: number;
  /** Intervalo atual em dias (0 depois de errar). */
  interval: number;
  ease: number;
  reps: number;
}

export interface FlashSchedule {
  cards: Record<string, FlashScheduleEntry>;
}

/** Linguagens dos cartões a partir das linguagens das trilhas começadas. */
export function resolveFlashLanguages(startedLanguages: readonly string[]): FlashLanguage[] {
  const picked = new Set<FlashLanguage>();
  for (const raw of startedLanguages) {
    const language = raw.trim().toLowerCase();
    if (language === "javascript" || language === "typescript" || language === "html") {
      picked.add("javascript");
    } else if (language === "python" || language === "sql") {
      picked.add(language);
    }
  }
  if (picked.size === 0) return [...FLASH_LANGUAGES];
  return FLASH_LANGUAGES.filter((language) => picked.has(language));
}

function clampEase(value: number): number {
  return Math.round(Math.min(MAX_EASE, Math.max(MIN_EASE, value)) * 100) / 100;
}

/**
 * SM-2 leve: acerto 1 → 1 dia, 2 → 3 dias, depois intervalo × facilidade (+0,1);
 * erro zera as repetições, volta em 10 minutos e tira 0,2 da facilidade.
 */
export function scheduleFlashCard(
  entry: FlashScheduleEntry | undefined,
  correct: boolean,
  now: number,
): FlashScheduleEntry {
  const ease = entry?.ease ?? DEFAULT_FLASH_EASE;
  const reps = entry?.reps ?? 0;
  if (!correct) {
    return { due: now + RETRY_MS, interval: 0, ease: clampEase(ease - 0.2), reps: 0 };
  }
  const nextReps = reps + 1;
  const interval =
    nextReps === 1 ? 1 : nextReps === 2 ? 3 : Math.max(1, Math.round((entry?.interval || 1) * ease));
  return {
    due: now + interval * DAY_MS,
    interval,
    ease: clampEase(ease + 0.1),
    reps: nextReps,
  };
}

function isEntry(value: unknown): value is FlashScheduleEntry {
  if (!value || typeof value !== "object") return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.due === "number" &&
    Number.isFinite(entry.due) &&
    typeof entry.interval === "number" &&
    typeof entry.ease === "number" &&
    typeof entry.reps === "number"
  );
}

export function normalizeFlashSchedule(raw: unknown): FlashSchedule {
  const cards: Record<string, FlashScheduleEntry> = {};
  if (raw && typeof raw === "object") {
    const source = (raw as { cards?: unknown }).cards;
    if (source && typeof source === "object") {
      for (const [id, value] of Object.entries(source as Record<string, unknown>)) {
        if (id.length <= 64 && isEntry(value)) {
          cards[id] = {
            due: value.due,
            interval: Math.max(0, value.interval),
            ease: clampEase(value.ease),
            reps: Math.max(0, Math.round(value.reps)),
          };
        }
      }
    }
  }
  return { cards };
}

/** Hash estável (FNV-1a) para embaralhar com semente. */
function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Vencidos primeiro (mais atrasado antes), depois os nunca vistos (ordem pela semente),
 * depois os que ainda não venceram (os mais próximos antes), para a sessão nunca acabar sem cartão.
 */
export function buildFlashDeck(
  cards: readonly FlashCard[],
  options: {
    languages: readonly FlashLanguage[];
    schedule: Record<string, FlashScheduleEntry>;
    now: number;
    seed: string;
    size?: number;
  },
): FlashCard[] {
  const size = Math.max(0, options.size ?? 30);
  const allowed = new Set(options.languages);
  const pool = cards.filter((card) => allowed.has(card.language));
  const due: FlashCard[] = [];
  const fresh: FlashCard[] = [];
  const later: FlashCard[] = [];
  for (const card of pool) {
    const entry = options.schedule[card.id];
    if (!entry) fresh.push(card);
    else if (entry.due <= options.now) due.push(card);
    else later.push(card);
  }
  const dueAt = (card: FlashCard) => options.schedule[card.id]?.due ?? 0;
  due.sort((a, b) => dueAt(a) - dueAt(b));
  fresh.sort((a, b) => hash(`${options.seed}:${a.id}`) - hash(`${options.seed}:${b.id}`));
  later.sort((a, b) => dueAt(a) - dueAt(b));
  return [...due, ...fresh, ...later].slice(0, size);
}

/** SQL: colunas separadas por " | ", linhas por ", ". */
export function formatSqlFlashResult(rows: readonly (readonly unknown[])[]): string {
  if (rows.length === 0) return "(nenhuma linha)";
  return rows
    .map((row) => row.map((value) => (value === null || value === undefined ? "NULL" : String(value))).join(" | "))
    .join(", ");
}

export interface FlashAnswer {
  cardId: string;
  correct: boolean;
  concept: string;
}

export function summarizeFlashSession(answers: readonly FlashAnswer[]): {
  answered: number;
  correct: number;
  wrong: number;
  accuracy: number;
  weakConcepts: string[];
} {
  const correct = answers.filter((answer) => answer.correct).length;
  const weak: string[] = [];
  for (const answer of answers) {
    if (!answer.correct && !weak.includes(answer.concept)) weak.push(answer.concept);
  }
  return {
    answered: answers.length,
    correct,
    wrong: answers.length - correct,
    accuracy: answers.length > 0 ? Math.round((correct / answers.length) * 100) : 0,
    weakConcepts: weak,
  };
}
