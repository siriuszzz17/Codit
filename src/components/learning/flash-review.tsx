"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, buttonClasses } from "@/components/ui/button";
import { useDialogA11y } from "@/hooks/use-dialog-a11y";
import { useI18n } from "@/modules/i18n/i18n-provider";
import { FLASH_CARDS, type FlashCard, type FlashLanguage } from "@/modules/learning/flash-cards";
import {
  FLASH_SESSION_SECONDS,
  buildFlashDeck,
  normalizeFlashSchedule,
  scheduleFlashCard,
  summarizeFlashSession,
  type FlashAnswer,
  type FlashSchedule,
} from "@/modules/learning/flash-review";
import { createDevicePrefsStore } from "@/modules/settings/device-prefs-store";

interface FlashPrefs {
  /** Agenda de cada conta neste aparelho. */
  owners: Record<string, FlashSchedule>;
}

export const flashReviewStore = createDevicePrefsStore<FlashPrefs>({
  key: "codit:flash-review:v1",
  defaults: { owners: {} },
  normalize: (raw) => {
    const owners: Record<string, FlashSchedule> = {};
    const source = (raw as { owners?: unknown } | null)?.owners;
    if (source && typeof source === "object") {
      for (const [owner, schedule] of Object.entries(source as Record<string, unknown>)) {
        owners[owner.slice(0, 64)] = normalizeFlashSchedule(schedule);
      }
    }
    return { owners };
  },
});

const GUEST_OWNER = "guest";
const SWIPE_THRESHOLD_PX = 80;
const TICK_MS = 200;

function ownerKey(userId: string | null): string {
  return userId ?? GUEST_OWNER;
}

export function readFlashSchedule(userId: string | null): FlashSchedule {
  return flashReviewStore.read().owners[ownerKey(userId)] ?? { cards: {} };
}

/** Quantos cartões já venceram (ou nunca foram vistos) para estas linguagens. */
export function countDueFlashCards(userId: string | null, languages: readonly FlashLanguage[]): number {
  const schedule = readFlashSchedule(userId).cards;
  const now = Date.now();
  return FLASH_CARDS.filter((card) => {
    if (!languages.includes(card.language)) return false;
    const entry = schedule[card.id];
    return !entry || entry.due <= now;
  }).length;
}

type Phase = "intro" | "playing" | "done";

interface FlashReviewProps {
  userId: string | null;
  languages: readonly FlashLanguage[];
  onClose: () => void;
}

const LANGUAGE_LABEL: Record<FlashLanguage, string> = {
  javascript: "JavaScript",
  python: "Python",
  sql: "SQL",
};

/** Revisão relâmpago de 60 s: "o que este código mostra?". */
export function FlashReview({ userId, languages, onClose }: FlashReviewProps) {
  const { t } = useI18n();
  const modalRef = useRef<HTMLDivElement | null>(null);
  const startRef = useRef<HTMLButtonElement | null>(null);
  const [phase, setPhase] = useState<Phase>("intro");
  const [deck, setDeck] = useState<FlashCard[]>([]);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [answers, setAnswers] = useState<FlashAnswer[]>([]);
  const [remainingMs, setRemainingMs] = useState(FLASH_SESSION_SECONDS * 1000);
  const [endReason, setEndReason] = useState<"time" | "deck">("time");
  const [dragX, setDragX] = useState(0);
  const remainingRef = useRef(FLASH_SESSION_SECONDS * 1000);
  const dragRef = useRef<{ startX: number; pointerId: number } | null>(null);

  useDialogA11y({ open: true, containerRef: modalRef, onClose, initialFocusRef: startRef });

  const card = phase === "playing" ? (deck[index] ?? null) : null;
  const feedback = picked !== null;

  const start = useCallback(() => {
    const next = buildFlashDeck(FLASH_CARDS, {
      languages,
      schedule: readFlashSchedule(userId).cards,
      now: Date.now(),
      seed: new Date().toISOString().slice(0, 10) + String(Math.floor(Math.random() * 1000)),
      size: 30,
    });
    setDeck(next);
    setIndex(0);
    setPicked(null);
    setAnswers([]);
    remainingRef.current = FLASH_SESSION_SECONDS * 1000;
    setRemainingMs(FLASH_SESSION_SECONDS * 1000);
    setPhase(next.length > 0 ? "playing" : "done");
    setEndReason("deck");
  }, [languages, userId]);

  // O relógio só corre enquanto a pessoa decide; parado na explicação.
  useEffect(() => {
    if (phase !== "playing" || feedback) return;
    const id = window.setInterval(() => {
      const next = Math.max(0, remainingRef.current - TICK_MS);
      remainingRef.current = next;
      setRemainingMs(next);
      if (next === 0) {
        setEndReason("time");
        setPhase("done");
      }
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, [phase, feedback]);

  const answer = useCallback(
    (choice: number) => {
      if (!card || picked !== null) return;
      const correct = choice === card.answerIndex;
      setPicked(choice);
      setAnswers((list) => [...list, { cardId: card.id, correct, concept: card.concept }]);
      const now = Date.now();
      flashReviewStore.update({
        owners: {
          ...flashReviewStore.read().owners,
          [ownerKey(userId)]: {
            cards: {
              ...readFlashSchedule(userId).cards,
              [card.id]: scheduleFlashCard(readFlashSchedule(userId).cards[card.id], correct, now),
            },
          },
        },
      });
      // Errou: o cartão volta quatro posições adiante nesta mesma sessão.
      if (!correct) {
        setDeck((list) => {
          const copy = [...list];
          copy.splice(Math.min(copy.length, index + 5), 0, card);
          return copy;
        });
      }
    },
    [card, picked, userId, index],
  );

  const advance = useCallback(() => {
    setPicked(null);
    setDragX(0);
    if (index + 1 >= deck.length) {
      setEndReason("deck");
      setPhase("done");
      return;
    }
    setIndex(index + 1);
  }, [index, deck.length]);

  useEffect(() => {
    if (phase !== "playing") return;
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key >= "1" && event.key <= "4" && !feedback) {
        const choice = Number(event.key) - 1;
        if (card && choice < card.options.length) {
          event.preventDefault();
          answer(choice);
        }
      } else if (event.key === "Enter" && feedback) {
        event.preventDefault();
        advance();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, feedback, card, answer, advance]);

  const summary = useMemo(() => summarizeFlashSession(answers), [answers]);
  const seconds = Math.ceil(remainingMs / 1000);

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest("button")) return;
    dragRef.current = { startX: event.clientX, pointerId: event.pointerId };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    setDragX(event.clientX - drag.startX);
  }
  function onPointerEnd(event: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (Math.abs(event.clientX - drag.startX) >= SWIPE_THRESHOLD_PX) advance();
    else setDragX(0);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="flash-review-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center sm:p-4"
    >
      <div
        ref={modalRef}
        className="flex max-h-[100dvh] w-full max-w-lg flex-col overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-sm sm:max-h-[90dvh] sm:rounded-lg"
      >
        <header className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-3">
          <h2
            id="flash-review-title"
            className="font-display text-base font-semibold text-[var(--text-primary)]"
          >
            {t("lessonPlus.flash.title")}
          </h2>
          <div className="flex items-center gap-3">
            {phase === "playing" ? (
              <span
                className="codit-num font-mono text-sm font-semibold text-[var(--text-primary)]"
                aria-label={t("lessonPlus.flash.timeLeft")}
              >
                {t("lessonPlus.flash.seconds", { seconds })}
              </span>
            ) : null}
            <Button variant="ghost" size="sm" onClick={onClose} className="min-h-11 min-w-11">
              {t("lessonPlus.flash.close")}
            </Button>
          </div>
        </header>

        {phase === "playing" ? (
          <div className="h-1 bg-[var(--bg-elevated)]" aria-hidden="true">
            <div
              className="h-full bg-[var(--accent-primary)] transition-[width] duration-200 motion-reduce:transition-none"
              style={{ width: `${(remainingMs / (FLASH_SESSION_SECONDS * 1000)) * 100}%` }}
            />
          </div>
        ) : null}

        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {phase === "intro" ? (
            <div className="space-y-4">
              <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                {t("lessonPlus.flash.intro")}
              </p>
              <p className="font-mono text-xs text-[var(--text-muted)]">
                {t("lessonPlus.flash.languages", {
                  languages: languages.map((language) => LANGUAGE_LABEL[language]).join(", "),
                })}
              </p>
              <button
                ref={startRef}
                type="button"
                onClick={start}
                className={buttonClasses({ className: "min-h-11 w-full sm:w-auto" })}
              >
                {t("lessonPlus.flash.go")}
              </button>
            </div>
          ) : null}

          {card ? (
            <div className="space-y-3">
              <div
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerEnd}
                onPointerCancel={onPointerEnd}
                style={{
                  transform: dragX ? `translateX(${dragX}px) rotate(${dragX / 40}deg)` : undefined,
                  touchAction: "pan-y",
                }}
                className={`space-y-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 ${
                  dragX ? "" : "transition-transform duration-200 motion-reduce:transition-none"
                }`}
              >
                <p className="flex items-center justify-between font-mono text-[11px] text-[var(--text-muted)]">
                  <span>{LANGUAGE_LABEL[card.language]}</span>
                  <span>{t("lessonPlus.flash.cardPosition", { n: index + 1 })}</span>
                </p>
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  {t("lessonPlus.flash.prompt")}
                </p>
                <pre className="overflow-x-auto rounded-md border border-[var(--border-subtle)] codit-code-surface bg-[var(--bg-code)] p-3 font-mono text-xs leading-relaxed text-[var(--text-primary)]">
                  <code>{card.code}</code>
                </pre>
              </div>

              <ul className="grid gap-2" aria-label={t("lessonPlus.flash.prompt")}>
                {card.options.map((option, optionIndex) => {
                  const isAnswer = optionIndex === card.answerIndex;
                  const isPicked = optionIndex === picked;
                  const tone = !feedback
                    ? "border-[var(--border-subtle)] hover:border-[var(--accent-primary)]"
                    : isAnswer
                      ? "border-[var(--status-success)] bg-[var(--status-success)]/10"
                      : isPicked
                        ? "border-[var(--status-error)] bg-[var(--status-error)]/10"
                        : "border-[var(--border-subtle)] opacity-60";
                  return (
                    <li key={`${card.id}-${optionIndex}`}>
                      <button
                        type="button"
                        disabled={feedback}
                        onClick={() => answer(optionIndex)}
                        className={`flex min-h-11 w-full items-center gap-3 rounded-md border bg-[var(--bg-elevated)] px-3 py-2 text-left font-mono text-xs text-[var(--text-primary)] transition-colors ${tone}`}
                      >
                        <span className="text-[var(--text-muted)]" aria-hidden="true">
                          {optionIndex + 1}
                        </span>
                        <span className="whitespace-pre-wrap break-words">{option}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>

              {feedback ? (
                <div role="status" className="space-y-2 rounded-md bg-[var(--bg-elevated)] p-3">
                  <p
                    className={`text-sm font-semibold ${
                      picked === card.answerIndex
                        ? "text-[var(--status-success)]"
                        : "text-[var(--status-error)]"
                    }`}
                  >
                    {picked === card.answerIndex
                      ? t("lessonPlus.flash.correct")
                      : t("lessonPlus.flash.wrong")}
                  </p>
                  {picked !== card.answerIndex ? (
                    <p className="font-mono text-xs text-[var(--text-secondary)]">
                      {t("lessonPlus.flash.answer", { answer: card.options[card.answerIndex] ?? "" })}
                    </p>
                  ) : null}
                  <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                    {card.explanation}
                  </p>
                  <Button onClick={advance} className="min-h-11 w-full sm:w-auto">
                    {t("lessonPlus.flash.next")}
                  </Button>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] text-[var(--text-muted)]">{t("lessonPlus.flash.hint")}</p>
                  <Button variant="ghost" size="sm" onClick={advance} className="min-h-11 shrink-0">
                    {t("lessonPlus.flash.skip")}
                  </Button>
                </div>
              )}
            </div>
          ) : null}

          {phase === "done" ? (
            <div className="space-y-4">
              <p role="status" className="text-sm font-semibold text-[var(--text-primary)]">
                {endReason === "time" ? t("lessonPlus.flash.timeUp") : t("lessonPlus.flash.deckDone")}
              </p>
              {deck.length === 0 ? (
                <p className="text-sm text-[var(--text-secondary)]">{t("lessonPlus.flash.empty")}</p>
              ) : (
                <>
                  <p className="font-display text-2xl font-semibold text-[var(--text-primary)]">
                    {t("lessonPlus.flash.score", {
                      correct: summary.correct,
                      answered: summary.answered,
                    })}
                  </p>
                  <dl className="grid grid-cols-2 gap-3 font-mono text-xs">
                    <div>
                      <dt className="text-[var(--text-muted)]">{t("lessonPlus.flash.accuracy")}</dt>
                      <dd className="codit-num text-base text-[var(--text-primary)]">
                        {summary.accuracy}%
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--text-muted)]">{t("lessonPlus.flash.answered")}</dt>
                      <dd className="codit-num text-base text-[var(--text-primary)]">
                        {summary.answered}
                      </dd>
                    </div>
                  </dl>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {summary.weakConcepts.length > 0
                      ? t("lessonPlus.flash.weak", { concepts: summary.weakConcepts.join(", ") })
                      : t("lessonPlus.flash.allGood")}
                  </p>
                </>
              )}
              <div className="flex flex-wrap gap-2">
                <Button onClick={start} className="min-h-11">
                  {t("lessonPlus.flash.again")}
                </Button>
                <Button variant="secondary" onClick={onClose} className="min-h-11">
                  {t("lessonPlus.flash.close")}
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
