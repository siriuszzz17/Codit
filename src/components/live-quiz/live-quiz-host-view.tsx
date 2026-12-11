"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  LiveQuizCountdown,
  LiveQuizOptionBoard,
  LiveQuizPodium,
  LiveQuizQuestionText,
  LiveQuizScoreList,
} from "@/components/live-quiz/live-quiz-parts";
import { useLiveQuiz, useNow } from "@/components/live-quiz/use-live-quiz";
import { Button } from "@/components/ui/button";
import { emitAppToast } from "@/lib/app-toast";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useI18n } from "@/modules/i18n/i18n-provider";
import { computeRemainingMs } from "@/modules/live-quiz/live-quiz-logic";
import type { LiveQuizScoreboardRow } from "@/modules/live-quiz/live-quiz-schemas";
import {
  endLiveQuiz,
  getLiveQuizScoreboard,
  nextLiveQuizQuestion,
  revealLiveQuiz,
  startLiveQuiz,
} from "@/modules/live-quiz/live-quiz-service";

/** Tela do apresentador: grande, para projetar. Os botões ficam num rodapé discreto. */
export function LiveQuizHostView({ quizId, userId }: { quizId: string; userId: string }) {
  const { t, formatNumber } = useI18n();
  const { state, receivedAt, error, refresh, broadcast } = useLiveQuiz(quizId, userId);
  const [busy, setBusy] = useState(false);
  const [board, setBoard] = useState<LiveQuizScoreboardRow[]>([]);
  const autoRevealed = useRef<number | null>(null);

  const status = state?.status ?? null;
  const questioning = status === "question";
  const now = useNow(questioning);
  const remainingMs = state
    ? computeRemainingMs({
        questionStartedAt: state.question_started_at,
        serverNow: state.server_now,
        receivedAt,
        now,
        limitSeconds: state.time_limit_seconds,
      })
    : 0;

  const fail = useCallback(
    (caught: unknown) => {
      emitAppToast({
        tone: "error",
        title: t("liveQuiz.title"),
        detail: caught instanceof Error ? caught.message : t("liveQuiz.error"),
      });
    },
    [t],
  );

  const act = useCallback(
    async (run: () => Promise<unknown>, nextOf: () => void) => {
      setBusy(true);
      try {
        await run();
        nextOf();
        await refresh();
      } catch (caught) {
        fail(caught);
      } finally {
        setBusy(false);
      }
    },
    [fail, refresh],
  );

  const reveal = useCallback(
    () =>
      act(
        () => revealLiveQuiz(quizId),
        () => broadcast("reveal", state?.current_index ?? 0),
      ),
    [act, quizId, broadcast, state?.current_index],
  );

  // Revela sozinho quando o tempo acaba ou todos responderam (uma vez por pergunta).
  const currentIndex = state?.current_index ?? 0;
  const everyoneAnswered =
    state !== null && state.player_count > 0 && state.answered_count >= state.player_count;
  useEffect(() => {
    if (!questioning || busy) return;
    if (autoRevealed.current === currentIndex) return;
    if (remainingMs <= 0 || everyoneAnswered) {
      const timer = window.setTimeout(() => {
        autoRevealed.current = currentIndex;
        void reveal();
      }, 0);
      return () => window.clearTimeout(timer);
    }
  }, [questioning, busy, remainingMs, everyoneAnswered, currentIndex, reveal]);

  // Placar na revelação e no fim.
  useEffect(() => {
    if (status !== "reveal" && status !== "finished") return;
    const client = getSupabaseClient();
    if (!client) return;
    let cancelled = false;
    getLiveQuizScoreboard(quizId, status === "finished" ? 10 : 5, client)
      .then((rows) => {
        if (!cancelled) setBoard(rows);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [status, currentIndex, quizId]);

  if (!state) {
    return (
      <p role="status" className="p-8 text-center text-[var(--text-secondary)]">
        {error ?? t("common.loading")}
      </p>
    );
  }

  const isLast = state.current_index + 1 >= state.question_count;

  return (
    <main className="mx-auto flex min-h-[calc(100dvh-4rem)] max-w-5xl flex-col gap-6 px-4 py-6 sm:px-8">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="font-display text-xl font-semibold text-[var(--text-primary)] sm:text-2xl">
          {state.title}
        </h1>
        <p className="font-mono text-sm text-[var(--text-secondary)]">
          {t("liveQuiz.host.counter", {
            current: Math.min(state.current_index + 1, state.question_count),
            total: state.question_count,
          })}
        </p>
      </header>

      {status === "lobby" ? (
        <section className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
          <p className="text-lg text-[var(--text-secondary)]">{t("liveQuiz.host.joinAt")}</p>
          <p
            aria-label={t("liveQuiz.host.codeLabel")}
            className="codit-num select-all font-mono text-6xl font-bold tracking-[0.3em] text-[var(--text-primary)] sm:text-8xl"
          >
            {state.join_code}
          </p>
          <p role="status" className="text-lg text-[var(--text-primary)]">
            {t("liveQuiz.host.playersCount", { count: state.player_count })}
          </p>
          {state.players && state.players.length > 0 ? (
            <ul className="flex max-w-3xl flex-wrap justify-center gap-2">
              {state.players.map((name) => (
                <li
                  key={name}
                  className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1 font-mono text-sm text-[var(--text-primary)]"
                >
                  {name}
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}

      {(status === "question" || status === "reveal") && state.question ? (
        <section className="flex flex-1 flex-col gap-6" aria-labelledby="live-quiz-prompt">
          {questioning ? (
            <LiveQuizCountdown remainingMs={remainingMs} totalSeconds={state.time_limit_seconds} large />
          ) : null}
          <LiveQuizQuestionText question={state.question} large />
          <LiveQuizOptionBoard
            options={state.question.options}
            monoOptions={state.question.code !== null}
            reveal={state.reveal}
          />
          <p role="status" className="text-base text-[var(--text-secondary)]">
            {t("liveQuiz.host.answered", {
              answered: state.answered_count,
              total: state.player_count,
            })}
          </p>
          {status === "reveal" && state.reveal?.explanation ? (
            <p className="max-w-[65ch] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-base text-[var(--text-primary)]">
              {state.reveal.explanation}
            </p>
          ) : null}
          {status === "reveal" && board.length > 0 ? (
            <div className="space-y-2">
              <h2 className="text-sm font-semibold text-[var(--text-secondary)]">
                {t("liveQuiz.host.scoreboard")}
              </h2>
              <LiveQuizScoreList rows={board} />
            </div>
          ) : null}
        </section>
      ) : null}

      {status === "finished" ? (
        <section className="flex flex-1 flex-col items-center justify-center gap-6">
          <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
            {t("liveQuiz.finished")}
          </h2>
          {board.length > 0 ? (
            <LiveQuizPodium rows={board} />
          ) : (
            <p className="text-[var(--text-secondary)]">
              {t("liveQuiz.host.playersCount", { count: formatNumber(state.player_count) })}
            </p>
          )}
        </section>
      ) : null}

      <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
        {status === "lobby" ? (
          <Button
            size="lg"
            disabled={busy || state.player_count < 1}
            onClick={() =>
              void act(
                () => startLiveQuiz(quizId),
                () => broadcast("question", 0),
              )
            }
          >
            {t("liveQuiz.host.start")}
          </Button>
        ) : null}
        {questioning ? (
          <Button size="lg" disabled={busy} onClick={() => void reveal()}>
            {t("liveQuiz.host.reveal")}
          </Button>
        ) : null}
        {status === "reveal" ? (
          <Button
            size="lg"
            disabled={busy}
            onClick={() =>
              void act(
                () => nextLiveQuizQuestion(quizId),
                () => broadcast(isLast ? "finished" : "question", isLast ? state.current_index : state.current_index + 1),
              )
            }
          >
            {isLast ? t("liveQuiz.host.finish") : t("liveQuiz.host.next")}
          </Button>
        ) : null}
        {status !== "finished" ? (
          <Button
            variant="ghost"
            size="lg"
            disabled={busy}
            onClick={() =>
              void act(
                () => endLiveQuiz(quizId),
                () => broadcast("finished", state.current_index),
              )
            }
          >
            {t("liveQuiz.host.end")}
          </Button>
        ) : null}
      </footer>
    </main>
  );
}
