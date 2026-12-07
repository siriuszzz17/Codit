// Linha do tempo de uma tentativa de lição: grava edições, execuções e colagens
// em eventos compactos e reconstrói o código em qualquer instante para o replay.

export const TIMELINE_MAX_EVENTS = 4000;
export const TIMELINE_MAX_BYTES = 240_000;
const SNAPSHOT_EVERY = 60;
const MERGE_WINDOW_MS = 1200;
const CHECKPOINT_EVERY = 50;

/** [ms, "s", código] — retrato completo do código. */
export type SnapshotEvent = [number, "s", string];
/** [ms, "e", posição, removidos, inserido] — edição contígua. */
export type EditEvent = [number, "e", number, number, string];
/** [ms, "r", aprovados, total] — execução dos testes. */
export type RunEvent = [number, "r", number, number];
/** [ms, "p", caracteres] — colagem da área de transferência. */
export type PasteEvent = [number, "p", number];

export type TimelineEvent = SnapshotEvent | EditEvent | RunEvent | PasteEvent;

export interface TimelinePayload {
  events: TimelineEvent[];
  durationMs: number;
  runCount: number;
  pastedChars: number;
}

/** Menor edição contígua que transforma `before` em `after`. */
export function diffText(
  before: string,
  after: string,
): { pos: number; removed: number; inserted: string } | null {
  if (before === after) return null;
  let start = 0;
  const minLength = Math.min(before.length, after.length);
  while (start < minLength && before[start] === after[start]) start += 1;
  let endBefore = before.length;
  let endAfter = after.length;
  while (
    endBefore > start &&
    endAfter > start &&
    before[endBefore - 1] === after[endAfter - 1]
  ) {
    endBefore -= 1;
    endAfter -= 1;
  }
  return {
    pos: start,
    removed: endBefore - start,
    inserted: after.slice(start, endAfter),
  };
}

export function applyEdit(code: string, event: EditEvent): string {
  const [, , pos, removed, inserted] = event;
  return code.slice(0, pos) + inserted + code.slice(pos + removed);
}

function eventSize(event: TimelineEvent): number {
  return JSON.stringify(event).length + 1;
}

export class AttemptRecorder {
  private readonly startedAt: number;
  private readonly now: () => number;
  private readonly list: TimelineEvent[] = [];
  private current: string;
  private bytes = 0;
  private editsSinceSnapshot = 0;
  private runs = 0;
  private pasted = 0;
  private lastActivity = 0;
  private full = false;

  constructor(initialCode: string, now: () => number = Date.now) {
    this.now = now;
    this.startedAt = now();
    this.current = initialCode;
    this.push([0, "s", initialCode]);
  }

  private elapsed(): number {
    return Math.max(0, Math.round(this.now() - this.startedAt));
  }

  private push(event: TimelineEvent): boolean {
    const size = eventSize(event);
    if (
      this.list.length >= TIMELINE_MAX_EVENTS ||
      this.bytes + size > TIMELINE_MAX_BYTES
    ) {
      this.full = true;
      return false;
    }
    this.list.push(event);
    this.bytes += size;
    this.lastActivity = event[0];
    return true;
  }

  /** Registra o novo conteúdo do editor; digitação contínua vira um único evento. */
  recordChange(nextCode: string): void {
    const edit = diffText(this.current, nextCode);
    if (!edit) return;
    const t = this.elapsed();
    this.current = nextCode;
    if (this.full) return;

    const last = this.list[this.list.length - 1];
    if (last && last[1] === "e" && t - last[0] <= MERGE_WINDOW_MS) {
      const [, , pos, removed, inserted] = last;
      // Continuação de digitação: insere logo depois do último trecho inserido.
      // Trechos curtos: o replay continua mostrando a digitação aos poucos.
      if (
        edit.removed === 0 &&
        edit.pos === pos + inserted.length &&
        inserted.length < 24
      ) {
        const merged: EditEvent = [t, "e", pos, removed, inserted + edit.inserted];
        this.bytes += eventSize(merged) - eventSize(last);
        this.list[this.list.length - 1] = merged;
        this.lastActivity = t;
        return;
      }
      // Backspace sobre o trecho recém-digitado.
      if (
        edit.inserted === "" &&
        edit.pos + edit.removed === pos + inserted.length &&
        edit.pos >= pos
      ) {
        const kept = inserted.slice(0, edit.pos - pos);
        const merged: EditEvent = [t, "e", pos, removed, kept];
        this.bytes += eventSize(merged) - eventSize(last);
        this.list[this.list.length - 1] = merged;
        this.lastActivity = t;
        return;
      }
    }

    this.editsSinceSnapshot += 1;
    if (this.editsSinceSnapshot >= SNAPSHOT_EVERY) {
      this.editsSinceSnapshot = 0;
      this.push([t, "s", nextCode]);
      return;
    }
    this.push([t, "e", edit.pos, edit.removed, edit.inserted]);
  }

  recordPaste(chars: number): void {
    const size = Math.max(0, Math.round(chars));
    if (size === 0) return;
    this.pasted += size;
    this.push([this.elapsed(), "p", size]);
  }

  recordRun(passed: number, total: number): void {
    this.runs += 1;
    // Execução sempre entra, mesmo com a cota de edições cheia.
    const event: RunEvent = [this.elapsed(), "r", passed, total];
    if (!this.push(event) && this.list.length < TIMELINE_MAX_EVENTS + 50) {
      this.list.push(event);
    }
  }

  get eventCount(): number {
    return this.list.length;
  }

  get runCount(): number {
    return this.runs;
  }

  get pastedChars(): number {
    return this.pasted;
  }

  /** Houve alguma ação além do retrato inicial? */
  get hasActivity(): boolean {
    return this.list.length > 1;
  }

  toPayload(): TimelinePayload {
    return {
      events: [...this.list],
      durationMs: Math.max(this.lastActivity, this.elapsed()),
      runCount: this.runs,
      pastedChars: this.pasted,
    };
  }
}

// ---------------------------------------------------------------------------
// Leitura e replay
// ---------------------------------------------------------------------------

/** Valida eventos vindos do banco; descarta o que estiver fora do formato. */
export function parseTimelineEvents(raw: unknown): TimelineEvent[] {
  if (!Array.isArray(raw)) return [];
  const events: TimelineEvent[] = [];
  for (const item of raw) {
    if (!Array.isArray(item) || typeof item[0] !== "number") continue;
    const t = Math.max(0, item[0]);
    switch (item[1]) {
      case "s":
        if (typeof item[2] === "string") events.push([t, "s", item[2]]);
        break;
      case "e":
        if (
          Number.isInteger(item[2]) &&
          Number.isInteger(item[3]) &&
          typeof item[4] === "string"
        ) {
          events.push([t, "e", item[2], item[3], item[4]]);
        }
        break;
      case "r":
        if (Number.isInteger(item[2]) && Number.isInteger(item[3])) {
          events.push([t, "r", item[2], item[3]]);
        }
        break;
      case "p":
        if (Number.isInteger(item[2])) events.push([t, "p", item[2]]);
        break;
      default:
        break;
    }
  }
  return events;
}

export interface ReplayCursor {
  readonly events: readonly TimelineEvent[];
  readonly durationMs: number;
  /** Código depois do evento `index` (inclusive). */
  codeAt(index: number): string;
  /** Índice do último evento até o instante `ms`. */
  indexAtTime(ms: number): number;
  /** Última execução até o evento `index`, se houver. */
  lastRunAt(index: number): RunEvent | null;
}

export function createReplayCursor(events: readonly TimelineEvent[]): ReplayCursor {
  const checkpoints = new Map<number, string>();
  let code = "";
  events.forEach((event, index) => {
    if (event[1] === "s") code = event[2];
    else if (event[1] === "e") code = applyEdit(code, event);
    if (index % CHECKPOINT_EVERY === 0) checkpoints.set(index, code);
  });

  const lastRuns: Array<RunEvent | null> = [];
  let lastRun: RunEvent | null = null;
  for (const event of events) {
    if (event[1] === "r") lastRun = event;
    lastRuns.push(lastRun);
  }

  return {
    events,
    durationMs: events.at(-1)?.[0] ?? 0,
    codeAt(index: number) {
      if (events.length === 0) return "";
      const target = Math.min(events.length - 1, Math.max(0, index));
      const base = target - (target % CHECKPOINT_EVERY);
      let value = checkpoints.get(base) ?? "";
      for (let i = base + 1; i <= target; i += 1) {
        const event = events[i];
        if (!event) continue;
        if (event[1] === "s") value = event[2];
        else if (event[1] === "e") value = applyEdit(value, event);
      }
      return value;
    },
    indexAtTime(ms: number) {
      let low = 0;
      let high = events.length - 1;
      if (high < 0) return 0;
      while (low < high) {
        const mid = (low + high + 1) >> 1;
        if ((events[mid]?.[0] ?? Infinity) <= ms) low = mid;
        else high = mid - 1;
      }
      return low;
    },
    lastRunAt(index: number) {
      return lastRuns[Math.min(lastRuns.length - 1, Math.max(0, index))] ?? null;
    },
  };
}

export interface TimelineInsights {
  runs: RunEvent[];
  firstPassMs: number | null;
  longestPauseMs: number;
  largestPaste: number;
}

/** Marcos da tentativa para o professor: execuções, primeira aprovação, pausas e colagens. */
export function summarizeTimeline(events: readonly TimelineEvent[]): TimelineInsights {
  const runs = events.filter((e): e is RunEvent => e[1] === "r");
  const firstPass = runs.find(([, , passed, total]) => total > 0 && passed === total);
  let longestPause = 0;
  for (let i = 1; i < events.length; i += 1) {
    longestPause = Math.max(longestPause, (events[i]?.[0] ?? 0) - (events[i - 1]?.[0] ?? 0));
  }
  const largestPaste = events.reduce(
    (max, e) => (e[1] === "p" ? Math.max(max, e[2]) : max),
    0,
  );
  return {
    runs,
    firstPassMs: firstPass ? firstPass[0] : null,
    longestPauseMs: longestPause,
    largestPaste,
  };
}

/** Progresso do "fantasma" (melhor tentativa anterior) no instante `ms`. */
export function ghostProgressAt(
  events: readonly TimelineEvent[],
  ms: number,
): { passed: number; total: number } {
  let passed = 0;
  let total = 0;
  for (const event of events) {
    if (event[0] > ms) break;
    if (event[1] === "r") {
      total = event[3];
      passed = Math.max(passed, event[2]);
    }
  }
  return { passed, total };
}

export function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}
