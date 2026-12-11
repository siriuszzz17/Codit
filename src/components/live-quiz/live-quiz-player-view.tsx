"use client";

import { useEffect, useState } from "react";
import {
  LiveQuizCountdown,
  LiveQuizPodium,
  LiveQuizQuestionText,
} from "@/components/live-quiz/live-quiz-parts";
import {
  LIVE_QUIZ_OPTION_STYLES,
  LiveQuizShapeIcon,
  optionLetter,
  optionShapeKey,
} from "@/components/live-quiz/live-quiz-shapes";
import { useLiveQuiz, useNow } from "@/components/live-quiz/use-live-quiz";
import { emitAppToast } from "@/lib/app-toast";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useI18n } from "@/modules/i18n/i18n-provider";
import { computeRemainingMs } from "@/modules/live-quiz/live-quiz-logic";
import type { LiveQuizScoreboardRow } from "@/modules/live-quiz/live-quiz-schemas";
import { answerLiveQuiz, getLiveQuizScoreboard } from "@/modules/live-quiz/live-quiz-service";

/** Tela do jogador no celular: alternativas grandes com forma + letra + texto. */
export function LiveQuizPlayerView({ quizId, userId }: { quizId: string; userId: string }) {
  const { t, formatNumber } = useI18n();
  const { state, receivedAt, error, refresh } = useLiveQuiz(quizId, userId);
  const [sending, setSending] = useState(false);
  const [sentChoice, setSentChoice] = useState<{ index: number; choice: number } | null>(null);
  const [board, setBoard] = useState<LiveQuizScoreboardRow[]>([]);

  const status = state?.status ?? null;
  const currentIndex = state?.current_index ?? 0;
  const questioning = status === "question";
  const now = useNow(questioning);

  useEffect(() => {
    if (status !== "finished") return;
    const client = getSupabaseClient();
    if (!client) return;
    let cancelled = false;
    getLiveQuizScoreboard(quizId, 10, client)
      .then((rows) => {
        if (!cancelled) setBoard(rows);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [status, quizId]);

  if (!state) {
    return (
      <p role="status" className="p-8 text-center text-[var(--text-secondary)]">
        {error ?? t("common.loading")}
      </p>
    );
  }

  const remainingMs = computeRemainingMs({
    questionStartedAt: state.question_started_at,
    serverNow: state.server_now,
    receivedAt,
    now,
    limitSeconds: state.time_limit_seconds,
  });
  const myChoice =
    state.my_answer?.choice ??
    (sentChoice?.index === currentIndex ? sentChoice.choice : null);
  const answered = myChoice !== null;
  const timeUp = remainingMs <= 0;

  async function choose(choice: number) {
    if (sending || answered || timeUp) return;
    setSending(true);
    try {
      await answerLiveQuiz(quizId, currentIndex, choice);
      setSentChoice({ index: currentIndex, choice });
      void refresh();
    } catch (caught) {
      emitAppToast({
        tone: "error",
        title: t("liveQuiz.title"),
        detail: caught instanceof Error ? caught.message : t("liveQuiz.error"),
      });
      void refresh();
    } finally {
      setSending(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-[calc(100dvh-4rem)] max-w-xl flex-col gap-5 px-4 py-5">
      <header className="flex items-baseline justify-between gap-2">
        <h1 className="min-w-0 truncate font-display text-base font-semibold text-[var(--text-primary)]">
          {state.title}
        </h1>
        {state.my_score !== null ? (
          <p className="codit-num shrink-0 font-mono text-sm tabular-nums text-[var(--text-secondary)]">
            {t("liveQuiz.points", { points: formatNumber(state.my_score) })}
          </p>
        ) : null}
      </header>

      {status === "lobby" ? (
        <section role="status" className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
          <p className="font-display text-xl font-semibold text-[var(--text-primary)]">
            {t("liveQuiz.player.waiting")}
          </p>
          <p className="text-sm text-[var(--text-secondary)]">
            {t("liveQuiz.player.waitingHint", { count: state.player_count })}
          </p>
        </section>
      ) : null}

      {questioning && state.question ? (
        <section className="flex flex-1 flex-col gap-4" aria-labelledby="live-quiz-prompt">
          <LiveQuizCountdown remainingMs={remainingMs} totalSeconds={state.time_limit_seconds} />
          <LiveQuizQuestionText question={state.question} />
          {answered ? (
            <p role="status" className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-center text-[var(--text-primary)]">
              {t("liveQuiz.player.sent")}
            </p>
          ) : timeUp ? (
            <p role="status" className="text-center text-[var(--text-secondary)]">
              {t("liveQuiz.player.timeUp")}
            </p>
          ) : null}
          <ul className="grid gap-3">
            {state.question.options.map((option, index) => {
              const picked = myChoice === index;
              return (
                <li key={index}>
                  <button
                    type="button"
                    disabled={sending || answered || timeUp}
                    aria-pressed={picked}
                    onClick={() => void choose(index)}
                    className={`flex min-h-16 w-full items-center gap-3 rounded-lg border-2 bg-[var(--bg-surface)] px-4 py-3 text-left transition-colors disabled:cursor-default ${
                      picked
                        ? "border-[var(--accent-primary)] bg-[var(--accent-soft)]"
                        : "border-[var(--border-subtle)] enabled:hover:border-[var(--border-strong)]"
                    } ${answered && !picked ? "opacity-50" : ""}`}
                  >
                    <LiveQuizShapeIcon index={index} size={32} />
                    <span className="font-mono text-base font-bold text-[var(--text-secondary)]">
                      {optionLetter(index % LIVE_QUIZ_OPTION_STYLES.length)}
                      <span className="sr-only">, {t(optionShapeKey(index))}</span>
                    </span>
                    <span
                      className={`min-w-0 flex-1 whitespace-pre-line text-base text-[var(--text-primary)] ${
                        state.question?.code ? "font-mono" : ""
                      }`}
                    >
                      {option}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {status === "reveal" && state.reveal ? (
        <section role="status" className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
          {myChoice === null ? (
            <p className="font-display text-2xl font-semibold text-[var(--text-primary)]">
              {t("liveQuiz.player.noAnswer")}
            </p>
          ) : state.my_answer?.correct ? (
            <>
              <p className="font-display text-3xl font-bold text-[var(--status-success)]">
                {t("liveQuiz.player.correct")}
              </p>
              <p className="codit-num font-mono text-xl tabular-nums text-[var(--text-primary)]">
                {t("liveQuiz.player.gained", { points: formatNumber(state.my_answer.points ?? 0) })}
              </p>
            </>
          ) : (
            <p className="font-display text-3xl font-bold text-[var(--status-error)]">
              {t("liveQuiz.player.wrong")}
            </p>
          )}
          <p className="text-sm text-[var(--text-secondary)]">
            {t("liveQuiz.player.rightWas", {
              letter: optionLetter(state.reveal.correct_index),
            })}
          </p>
          {state.reveal.explanation ? (
            <p className="max-w-[55ch] text-sm text-[var(--text-secondary)]">{state.reveal.explanation}</p>
          ) : null}
          {state.my_rank !== null ? (
            <p className="text-base text-[var(--text-primary)]">
              {t("liveQuiz.player.rank", { rank: state.my_rank })}
            </p>
          ) : null}
        </section>
      ) : null}

      {status === "finished" ? (
        <section className="flex flex-1 flex-col items-center justify-center gap-5">
          <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
            {t("liveQuiz.finished")}
          </h2>
          {state.my_rank !== null ? (
            <p className="text-base text-[var(--text-primary)]">
              {t("liveQuiz.player.finalRank", { rank: state.my_rank })}
            </p>
          ) : null}
          {board.length > 0 ? <LiveQuizPodium rows={board} /> : null}
        </section>
      ) : null}
    </main>
  );
}
