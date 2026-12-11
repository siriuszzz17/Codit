"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { emitAppToast } from "@/lib/app-toast";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useI18n } from "@/modules/i18n/i18n-provider";
import {
  acceptStreakPair,
  emitStreakPairsChanged,
  inviteStreakPair,
  listMyStreakPairs,
  subscribeStreakPairsChanged,
  type StreakPair,
} from "@/modules/gamification/pair-streak-service";

export interface PairStreakActionProps {
  /** Amigo aceito que recebe o convite. */
  targetUserId: string;
  disabled?: boolean;
}

/** Ação "Sequência em dupla" no perfil de um amigo e na lista de amigos. */
export function PairStreakAction({ targetUserId, disabled }: PairStreakActionProps) {
  const { t } = useI18n();
  const [pair, setPair] = useState<StreakPair | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    async (fresh = false) => {
      const client = getSupabaseClient();
      if (!client) return;
      try {
        const pairs = await listMyStreakPairs(client, { fresh });
        setPair(pairs.find((item) => item.partner.id === targetUserId) ?? null);
      } catch {
        setPair(null);
      }
    },
    [targetUserId],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    const unsubscribe = subscribeStreakPairsChanged(() => void load());
    return () => {
      window.clearTimeout(timer);
      unsubscribe();
    };
  }, [load]);

  async function run(action: () => Promise<unknown>, successDetail?: string) {
    const client = getSupabaseClient();
    if (!client || busy) return;
    setBusy(true);
    try {
      await action();
      if (successDetail) {
        emitAppToast({ tone: "success", title: t("gamePlus.pair.title"), detail: successDetail });
      }
      emitStreakPairsChanged();
    } catch (error) {
      emitAppToast({
        tone: "error",
        title: t("gamePlus.pair.title"),
        detail: error instanceof Error ? error.message : t("gamePlus.pair.error"),
      });
    } finally {
      setBusy(false);
    }
  }

  if (pair === undefined) return null;

  if (pair?.status === "active") {
    return (
      <span className="inline-flex min-h-9 items-center px-1 font-mono text-xs text-[var(--text-secondary)]">
        {t("gamePlus.pair.actionActive", { count: pair.current_streak })}
      </span>
    );
  }

  if (pair?.status === "pending" && pair.invited_by_me) {
    return (
      <span className="inline-flex min-h-9 items-center px-1 text-xs text-[var(--text-muted)]">
        {t("gamePlus.pair.actionPending")}
      </span>
    );
  }

  if (pair?.status === "pending") {
    return (
      <Button
        variant="secondary"
        size="sm"
        disabled={disabled || busy}
        onClick={() => void run(() => acceptStreakPair(pair.id))}
      >
        {t("gamePlus.pair.actionAccept")}
      </Button>
    );
  }

  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={disabled || busy}
      onClick={() =>
        void run(() => inviteStreakPair(targetUserId), t("gamePlus.pair.invited"))
      }
    >
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
      </svg>
      {t("gamePlus.pair.action")}
    </Button>
  );
}
