import {
  requireSupabaseClient,
  type CoditSupabaseClient,
} from "@/lib/supabase/client";
import type { ConceptMasteryRpcRow } from "@/lib/supabase/database.types";
import { toLearningRpcError } from "@/modules/learning/rpc-errors";

export const CONCEPT_LABELS: Readonly<Record<string, string>> = {
  condicionais: "Condicionais",
  lacos: "Laços",
  strings: "Textos",
  listas: "Listas",
  objetos: "Objetos e dicionários",
  recursao: "Recursão",
  matematica: "Matemática",
  funcoes: "Funções",
  "consultas-sql": "Consultas SQL",
  "html-css": "HTML e CSS",
  tipagem: "Tipagem",
};

export function conceptLabel(slug: string): string {
  return (
    CONCEPT_LABELS[slug] ??
    slug.replace(/-/g, " ").replace(/^\w/, (c) => c.toUpperCase())
  );
}

export type MasteryLevel = "new" | "learning" | "practicing" | "mastered";

export interface ConceptMastery {
  concept: string;
  label: string;
  /** 0 a 100. */
  score: number;
  level: MasteryLevel;
  lessonsTotal: number;
  lessonsCompleted: number;
  accuracy: number | null;
  retention: number | null;
  reviewsDue: number;
  nextLessonSlug: string | null;
  nextLessonTitle: string | null;
}

/**
 * Nota de domínio: 55% conclusão, 25% acerto nas submissões, 20% retenção nas
 * revisões SM-2 (sem revisões, a retenção herda o acerto). Sem lição concluída o
 * teto é 25, para que tentativas sem sucesso não pareçam domínio.
 */
export function computeConceptMastery(row: ConceptMasteryRpcRow): ConceptMastery {
  const total = Math.max(0, row.lessons_total);
  const completed = Math.min(total, Math.max(0, row.lessons_completed));
  const completion = total > 0 ? completed / total : 0;
  const accuracy =
    row.submissions > 0
      ? Math.max(0, 1 - row.failed_submissions / row.submissions)
      : null;
  const retention =
    row.reviews_total > 0 ? row.reviews_passed / row.reviews_total : null;
  const raw =
    0.55 * completion + 0.25 * (accuracy ?? 0) + 0.2 * (retention ?? accuracy ?? 0);
  let score = Math.round(Math.min(1, Math.max(0, raw)) * 100);
  if (completed === 0) score = Math.min(score, 25);

  const level: MasteryLevel =
    row.submissions === 0 && completed === 0
      ? "new"
      : score >= 80
        ? "mastered"
        : score >= 45
          ? "practicing"
          : "learning";

  return {
    concept: row.concept,
    label: conceptLabel(row.concept),
    score,
    level,
    lessonsTotal: total,
    lessonsCompleted: completed,
    accuracy,
    retention,
    reviewsDue: Math.max(0, row.reviews_due),
    nextLessonSlug: row.next_lesson_slug,
    nextLessonTitle: row.next_lesson_title,
  };
}

/**
 * Próximo passo adaptativo: revisão vencida primeiro; depois o conceito já iniciado
 * com menor nota que ainda tem lição aberta; por fim um conceito novo.
 */
export function pickAdaptiveFocus(list: readonly ConceptMastery[]): ConceptMastery | null {
  const withDue = list.filter((c) => c.reviewsDue > 0);
  if (withDue.length > 0) {
    return [...withDue].sort((a, b) => a.score - b.score)[0] ?? null;
  }
  const started = list
    .filter((c) => c.level !== "new" && c.level !== "mastered" && c.nextLessonSlug)
    .sort((a, b) => a.score - b.score);
  if (started.length > 0) return started[0] ?? null;
  const fresh = list.filter((c) => c.level === "new" && c.nextLessonSlug);
  return fresh[0] ?? null;
}

export async function getConceptMastery(
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<ConceptMastery[]> {
  const { data, error } = await client.rpc("get_concept_mastery");
  if (error) {
    throw toLearningRpcError(error, "Não foi possível calcular seu mapa de conceitos.");
  }
  return ((data ?? []) as ConceptMasteryRpcRow[])
    .map((row) =>
      computeConceptMastery({
        ...row,
        lessons_total: Number(row.lessons_total),
        lessons_completed: Number(row.lessons_completed),
        submissions: Number(row.submissions),
        failed_submissions: Number(row.failed_submissions),
        reviews_total: Number(row.reviews_total),
        reviews_passed: Number(row.reviews_passed),
        reviews_due: Number(row.reviews_due),
      }),
    )
    .sort((a, b) => b.lessonsTotal - a.lessonsTotal || a.label.localeCompare(b.label));
}
