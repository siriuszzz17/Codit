"use client";

import { useEffect, useRef, useState } from "react";
import { getDailyGoalSnapshot, useDailyGoalTarget, type DailyGoalSnapshot } from "@/modules/learning/daily-goal";
import { useAuth } from "@/modules/auth/auth-provider";

const REFRESH_MS = 60_000;

/**
 * Snapshot da meta diária de quem está logado; atualiza a cada minuto, ao
 * voltar para a aba e quando a meta muda. `justReached` fica verdadeiro só na
 * transição de "não batida" para "batida" durante a sessão da tela.
 */
export function useDailyGoalSnapshot(): {
  snapshot: DailyGoalSnapshot | null;
  justReached: boolean;
} {
  const { user, profile } = useAuth();
  const userId = user?.id ?? null;
  const goal = useDailyGoalTarget(userId);
  const streak = profile?.current_streak ?? null;
  const lastActivity = profile?.last_activity_date ?? null;
  const [state, setState] = useState<{ userId: string; snapshot: DailyGoalSnapshot } | null>(null);
  const [justReached, setJustReached] = useState(false);
  const previous = useRef<{ dayKey: string; reached: boolean } | null>(null);

  useEffect(() => {
    if (!userId) {
      return undefined;
    }
    let cancelled = false;
    const load = () => {
      void getDailyGoalSnapshot(userId, {
        profile: { current_streak: streak, last_activity_date: lastActivity },
      })
        .then((next) => {
          if (cancelled) {
            return;
          }
          const before = previous.current;
          setJustReached(Boolean(before && before.dayKey === next.dayKey && !before.reached && next.reached));
          previous.current = { dayKey: next.dayKey, reached: next.reached };
          setState({ userId, snapshot: next });
        })
        .catch(() => undefined);
    };
    load();
    const timer = setInterval(load, REFRESH_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        load();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [userId, goal, streak, lastActivity]);

  return {
    snapshot: state && state.userId === userId ? state.snapshot : null,
    justReached,
  };
}
