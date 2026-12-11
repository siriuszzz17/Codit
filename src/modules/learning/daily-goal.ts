// Meta diária de lições: quantas lições distintas a pessoa quer aprovar por dia.
// A meta fica neste aparelho, por conta (`codit:daily-goal:v1`). O dia é o do
// fuso local; a sequência (`current_streak`) segue o dia UTC do servidor.
//
// Contrato estável: `getDailyGoalSnapshot()` e `DailyGoalSnapshot` (versão 1)
// também alimentam o widget Android. Mudanças incompatíveis exigem `version: 2`.

import { getSupabaseClient, type CoditSupabaseClient } from "@/lib/supabase/client";
import { assertAuthenticatedUserMatches } from "@/lib/supabase/session-guard";
import { createDevicePrefsStore } from "@/modules/settings/device-prefs-store";

export const DAILY_GOAL_OPTIONS = [1, 3, 5] as const;
export type DailyGoalTarget = (typeof DAILY_GOAL_OPTIONS)[number];
export const DEFAULT_DAILY_GOAL: DailyGoalTarget = 3;
export const DAILY_GOAL_STORAGE_KEY = "codit:daily-goal:v1";
/** Dias mostrados na faixa da semana (hoje incluído). */
export const STUDY_WEEK_DAYS = 7;

export interface PassedSubmission {
  lesson_id: string;
  created_at: string;
}

export interface StudyWeekDay {
  /** `YYYY-MM-DD` no fuso local. */
  date: string;
  /** 0 = domingo … 6 = sábado. */
  weekday: number;
  studied: boolean;
  today: boolean;
}

export interface DailyGoalSnapshot {
  version: 1;
  /** Meta escolhida (1, 3 ou 5). */
  goal: DailyGoalTarget;
  /** Lições distintas aprovadas hoje (dia local). */
  done: number;
  remaining: number;
  reached: boolean;
  /** Sequência em dias; 0 quando a última atividade foi antes de ontem (UTC). */
  streak: number;
  /** Já estudou no dia UTC atual (o mesmo critério da sequência no servidor). */
  studiedToday: boolean;
  /** Tem sequência e ainda não estudou hoje. */
  streakAtRisk: boolean;
  /** ISO: quando a sequência deixa de contar o dia atual. */
  streakClosesAt: string;
  /** 7 dias terminando hoje, do mais antigo ao mais recente. */
  week: StudyWeekDay[];
  /** `YYYY-MM-DD` de hoje no fuso local. */
  dayKey: string;
  generatedAt: string;
}

// ---------------------------------------------------------------------------
// Preferência (por conta, neste aparelho)

export interface DailyGoalPrefs {
  byUser: Record<string, DailyGoalTarget>;
}

export function normalizeDailyGoal(value: unknown): DailyGoalTarget {
  const numeric = typeof value === "number" ? value : Number(value);
  return (DAILY_GOAL_OPTIONS as readonly number[]).includes(numeric)
    ? (numeric as DailyGoalTarget)
    : DEFAULT_DAILY_GOAL;
}

export function normalizeDailyGoalPrefs(raw: unknown): DailyGoalPrefs {
  const source =
    raw && typeof raw === "object"
      ? (raw as { byUser?: unknown }).byUser
      : undefined;
  const byUser: Record<string, DailyGoalTarget> = {};
  if (source && typeof source === "object") {
    for (const [userId, value] of Object.entries(source)) {
      const numeric = typeof value === "number" ? value : Number(value);
      if (
        userId.length > 0 &&
        userId.length <= 64 &&
        (DAILY_GOAL_OPTIONS as readonly number[]).includes(numeric)
      ) {
        byUser[userId] = numeric as DailyGoalTarget;
      }
    }
  }
  return { byUser };
}

export const dailyGoalPrefsStore = createDevicePrefsStore<DailyGoalPrefs>({
  key: DAILY_GOAL_STORAGE_KEY,
  defaults: { byUser: {} },
  normalize: normalizeDailyGoalPrefs,
});

export function readDailyGoal(userId: string | null | undefined): DailyGoalTarget {
  if (!userId) {
    return DEFAULT_DAILY_GOAL;
  }
  return dailyGoalPrefsStore.read().byUser[userId] ?? DEFAULT_DAILY_GOAL;
}

export function setDailyGoal(userId: string, goal: DailyGoalTarget): void {
  const current = dailyGoalPrefsStore.read();
  dailyGoalPrefsStore.write({
    byUser: { ...current.byUser, [userId]: normalizeDailyGoal(goal) },
  });
}

export function useDailyGoalTarget(userId: string | null | undefined): DailyGoalTarget {
  const prefs = dailyGoalPrefsStore.useValue();
  return userId ? (prefs.byUser[userId] ?? DEFAULT_DAILY_GOAL) : DEFAULT_DAILY_GOAL;
}

// ---------------------------------------------------------------------------
// Datas (puras; `timeZone` omitido = fuso do aparelho)

const dayFormatters = new Map<string, Intl.DateTimeFormat>();

function dayFormatter(timeZone: string | undefined): Intl.DateTimeFormat {
  const cacheKey = timeZone ?? "";
  let formatter = dayFormatters.get(cacheKey);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    dayFormatters.set(cacheKey, formatter);
  }
  return formatter;
}

/** `YYYY-MM-DD` do instante no fuso dado; vazio para data inválida. */
export function localDayKey(date: Date, timeZone?: string): string {
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const parts = dayFormatter(timeZone).formatToParts(date);
  const read = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${read("year")}-${read("month")}-${read("day")}`;
}

function parseDayKey(key: string): Date {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1));
}

/** Soma dias de calendário a uma chave `YYYY-MM-DD` (sem efeito de horário de verão). */
export function shiftDayKey(key: string, days: number): string {
  const date = parseDayKey(key);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Próxima meia-noite UTC: quando o servidor vira o dia da sequência. */
export function nextStreakCutoff(now: Date = new Date()): Date {
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1),
  );
}

export function effectiveStreak(
  streak: number | null | undefined,
  lastActivityDate: string | null | undefined,
  now: Date = new Date(),
): number {
  const value = typeof streak === "number" && Number.isFinite(streak) ? Math.max(0, Math.floor(streak)) : 0;
  if (value === 0 || typeof lastActivityDate !== "string") {
    return 0;
  }
  const last = lastActivityDate.trim().slice(0, 10);
  const todayUtc = now.toISOString().slice(0, 10);
  return last === todayUtc || last === shiftDayKey(todayUtc, -1) ? value : 0;
}

function studiedDayKeys(
  submissions: ReadonlyArray<PassedSubmission>,
  timeZone: string | undefined,
): Map<string, Set<string>> {
  const byDay = new Map<string, Set<string>>();
  for (const submission of submissions) {
    const key = localDayKey(new Date(submission.created_at), timeZone);
    if (!key || !submission.lesson_id) {
      continue;
    }
    let lessons = byDay.get(key);
    if (!lessons) {
      lessons = new Set();
      byDay.set(key, lessons);
    }
    lessons.add(submission.lesson_id);
  }
  return byDay;
}

/** Lições distintas aprovadas no dia local de `now`. Repetir uma lição não soma. */
export function countLessonsDoneOn(
  submissions: ReadonlyArray<PassedSubmission>,
  now: Date,
  timeZone?: string,
): number {
  return studiedDayKeys(submissions, timeZone).get(localDayKey(now, timeZone))?.size ?? 0;
}

export function buildStudyWeek(
  submissions: ReadonlyArray<PassedSubmission>,
  now: Date,
  timeZone?: string,
): StudyWeekDay[] {
  const today = localDayKey(now, timeZone);
  const byDay = studiedDayKeys(submissions, timeZone);
  const week: StudyWeekDay[] = [];
  for (let offset = STUDY_WEEK_DAYS - 1; offset >= 0; offset -= 1) {
    const date = shiftDayKey(today, -offset);
    week.push({
      date,
      weekday: parseDayKey(date).getUTCDay(),
      studied: (byDay.get(date)?.size ?? 0) > 0,
      today: offset === 0,
    });
  }
  return week;
}

export function computeDailyGoalSnapshot(input: {
  goal: DailyGoalTarget;
  submissions: ReadonlyArray<PassedSubmission>;
  streak: number | null | undefined;
  lastActivityDate: string | null | undefined;
  now?: Date;
  timeZone?: string;
}): DailyGoalSnapshot {
  const now = input.now ?? new Date();
  const goal = normalizeDailyGoal(input.goal);
  const done = countLessonsDoneOn(input.submissions, now, input.timeZone);
  const streak = effectiveStreak(input.streak, input.lastActivityDate, now);
  const studiedToday =
    typeof input.lastActivityDate === "string" &&
    input.lastActivityDate.trim().slice(0, 10) === now.toISOString().slice(0, 10);
  return {
    version: 1,
    goal,
    done,
    remaining: Math.max(0, goal - done),
    reached: done >= goal,
    streak,
    studiedToday,
    streakAtRisk: streak > 0 && !studiedToday,
    streakClosesAt: nextStreakCutoff(now).toISOString(),
    week: buildStudyWeek(input.submissions, now, input.timeZone),
    dayKey: localDayKey(now, input.timeZone),
    generatedAt: now.toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Dados

/** Aprovações desde o início da semana mostrada (com folga de 1 dia para fusos). */
export async function fetchRecentPassedSubmissions(
  userId: string,
  client: CoditSupabaseClient,
  now: Date = new Date(),
): Promise<PassedSubmission[]> {
  const since = new Date(now.getTime() - (STUDY_WEEK_DAYS + 1) * 86_400_000);
  const { data, error } = await client
    .from("exercise_submissions")
    .select("lesson_id, created_at")
    .eq("user_id", userId)
    .eq("passed", true)
    .gte("created_at", since.toISOString())
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) {
    throw new Error("Não foi possível carregar suas lições de hoje.");
  }
  return (data ?? []) as PassedSubmission[];
}

/**
 * Meta, lições de hoje, sequência e semana de quem está logado.
 * Lança erro sem Supabase, sem sessão ou com sessão de outra conta.
 * `profile` evita uma consulta extra quando a tela já tem o perfil.
 */
export async function getDailyGoalSnapshot(
  userId: string,
  options: {
    client?: CoditSupabaseClient | null;
    profile?: { current_streak?: number | null; last_activity_date?: string | null } | null;
    now?: Date;
    timeZone?: string;
  } = {},
): Promise<DailyGoalSnapshot> {
  const client = options.client ?? getSupabaseClient();
  if (!client) {
    throw new Error("Supabase não configurado.");
  }
  await assertAuthenticatedUserMatches(userId, client, (message) => new Error(message));
  const now = options.now ?? new Date();

  let profile = options.profile ?? null;
  if (!profile) {
    const { data } = await client
      .from("profiles")
      .select("current_streak, last_activity_date")
      .eq("id", userId)
      .maybeSingle();
    profile = data ?? null;
  }

  const submissions = await fetchRecentPassedSubmissions(userId, client, now);
  return computeDailyGoalSnapshot({
    goal: readDailyGoal(userId),
    submissions,
    streak: profile?.current_streak ?? 0,
    lastActivityDate: profile?.last_activity_date ?? null,
    now,
    timeZone: options.timeZone,
  });
}
