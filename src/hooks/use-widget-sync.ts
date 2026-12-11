"use client";

import { useEffect, useState } from "react";
import {
  buildWidgetSnapshot,
  clearWidgetSnapshot,
  publishWidgetSnapshot,
} from "@/lib/native-widget";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useAuth } from "@/modules/auth/auth-provider";
import { privacyControlsStore } from "@/modules/settings/privacy-settings";

interface NextLessonState {
  userId: string;
  lesson: { title: string; slug: string } | null;
}

function hasWidgetBridge(): boolean {
  return typeof window !== "undefined" && typeof window.CoditNative?.updateWidget === "function";
}

/**
 * Mantém o widget Android (`StudyWidgetProvider`) em dia: publica ao abrir o app,
 * quando a lição aprovada muda sequência/XP (`refreshProfile` depois do RPC) e
 * limpa no logout. Fora do Android não busca nada nem chama a ponte.
 */
export function useWidgetSync(): void {
  const { user, profile, isLoading } = useAuth();
  const { hideMessagePreview } = privacyControlsStore.useValue();
  const [next, setNext] = useState<NextLessonState | null>(null);
  const [goalState, setGoalState] = useState<{ userId: string; done: number; target: number } | null>(null);
  const userId = user?.id ?? null;
  const xpTotal = profile?.xp_total ?? null;

  // Próxima lição = a mesma do "Continuar" da home. XP muda ao aprovar lição.
  useEffect(() => {
    if (!userId || !hasWidgetBridge()) return;
    const client = getSupabaseClient();
    if (!client) return;
    let cancelled = false;
    // Import sob demanda: o serviço de trilhas só entra no bundle quando há widget.
    void import("@/modules/learning/learning-service")
      .then(({ getContinueLearningLesson }) => getContinueLearningLesson(userId, client))
      .then((target) => {
        if (cancelled) return;
        setNext({
          userId,
          lesson: target ? { title: target.lesson.title, slug: target.lesson.slug } : null,
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [userId, xpTotal]);

  const streak = profile?.current_streak ?? null;
  const lastActivity = profile?.last_activity_date ?? null;
  const hasProfile = Boolean(profile);
  const nextLesson = next && next.userId === userId ? next.lesson : null;
  const goalDone = goalState && goalState.userId === userId ? goalState.done : null;
  const goalTarget = goalState && goalState.userId === userId ? goalState.target : null;

  // Meta diária (mesma do painel Hoje); relê quando o XP muda (lição aprovada).
  useEffect(() => {
    if (!userId || !hasWidgetBridge()) return;
    let cancelled = false;
    void import("@/modules/learning/daily-goal")
      .then(({ getDailyGoalSnapshot }) => getDailyGoalSnapshot(userId))
      .then((snapshot) => {
        if (!cancelled) setGoalState({ userId, done: snapshot.done, target: snapshot.goal });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [userId, xpTotal]);

  useEffect(() => {
    if (isLoading || !hasWidgetBridge()) return;
    if (!userId) {
      // Saiu da conta (ou conta excluída): widget volta ao estado sem dados.
      clearWidgetSnapshot();
      return;
    }
    if (!hasProfile) return;
    publishWidgetSnapshot(
      buildWidgetSnapshot({
        profile: { current_streak: streak, last_activity_date: lastActivity },
        nextLesson,
        dailyGoal: goalDone !== null && goalTarget !== null ? { done: goalDone, target: goalTarget } : null,
        hideTitles: hideMessagePreview,
      }),
    );
  }, [goalDone, goalTarget, hasProfile, hideMessagePreview, isLoading, lastActivity, nextLesson, streak, userId]);
}
