"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { OctopyBadge } from "@/components/brand/octopy-badge";
import { LessonMarkdownBlocks } from "@/components/learning/lesson-markdown";
import { getSupabaseClient } from "@/lib/supabase/client";
import {
  LESSON_AI_MAX_INTERACTIONS,
  LESSON_AI_MAX_MESSAGE_LENGTH,
  LessonAiTutorError,
  requestLessonAiHelp,
  type FailedCasePayload,
} from "@/modules/learning/lesson-ai-tutor-service";
import { parseLessonMarkdown } from "@/modules/learning/lesson-markdown";

interface AiReplyItem {
  id: number;
  question: string | null;
  reply: string;
}

interface LessonAiAssistantProps {
  enunciado: string;
  codigoAtual: string;
  failedCases: readonly FailedCasePayload[];
  isAuthenticated: boolean;
}

export function LessonAiAssistant({
  enunciado,
  codigoAtual,
  failedCases,
  isAuthenticated,
}: LessonAiAssistantProps) {
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [replies, setReplies] = useState<AiReplyItem[]>([]);
  const [expanded, setExpanded] = useState(true);

  const usedCount = replies.length;
  const remaining = Math.max(0, LESSON_AI_MAX_INTERACTIONS - usedCount);
  const limitReached = remaining === 0;

  async function handleAskAi(event?: FormEvent) {
    event?.preventDefault();
    if (loading || limitReached || !isAuthenticated) {
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      setErrorMessage("Serviço do assistente indisponível no momento.");
      return;
    }

    const trimmedQuestion = question.trim();
    setExpanded(true);
    setLoading(true);
    setErrorMessage(null);

    try {
      const reply = await requestLessonAiHelp(
        {
          enunciado,
          codigoAtual,
          casosFalhados: [...failedCases],
          ...(trimmedQuestion ? { mensagemUsuario: trimmedQuestion } : {}),
        },
        client,
      );

      setReplies((prev) => [
        ...prev,
        {
          id: Date.now(),
          question: trimmedQuestion || null,
          reply,
        },
      ]);
      setQuestion("");
    } catch (err) {
      setErrorMessage(
        err instanceof LessonAiTutorError
          ? err.message
          : "Não foi possível consultar o assistente agora.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <aside
      aria-labelledby="lesson-ai-assistant-title"
      className="overflow-hidden rounded-lg border border-[var(--border-subtle)] border-l-2 border-l-[var(--octopy-accent)] bg-[var(--bg-surface)]"
    >
      <div className="flex min-h-10 items-center justify-between gap-2 bg-[var(--bg-surface)] px-3 py-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <OctopyBadge
            size={28}
            variant={loading ? "coding" : "default"}
            decorative={false}
            className="shrink-0 rounded-md"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <h2
                id="lesson-ai-assistant-title"
                className="font-mono text-xs font-medium tracking-tight text-[var(--octopy-accent)]"
              >
                Octopy · Tutor Socrático
              </h2>
              <span
                className={`rounded-md border px-1.5 py-0.5 font-mono text-[11px] leading-none ${
                  limitReached
                    ? "border-[var(--accent-primary)]/40 bg-[var(--accent-soft)] text-[var(--accent-primary)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                }`}
              >
                {usedCount}/{LESSON_AI_MAX_INTERACTIONS}
              </span>
            </div>
            <p className="truncate text-xs text-[var(--text-secondary)]">
              {failedCases.length > 0
                ? `${failedCases.length} ${failedCases.length === 1 ? "teste falhando" : "testes falhando"} no contexto`
                : "Orienta sem entregar a resposta pronta"}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((current) => !current)}
          aria-expanded={expanded}
          aria-controls="octopy-tutor-dock-body"
          className="inline-flex min-h-8 shrink-0 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 font-mono text-[11px] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
        >
          {expanded ? "Recolher" : "Expandir"}
        </button>
      </div>

      {expanded ? (
        <div
          id="octopy-tutor-dock-body"
          className="space-y-3 border-t border-[var(--border-subtle)] px-3.5 py-3"
        >
          {replies.length > 0 ? (
            <div className="max-h-72 divide-y divide-[var(--border-subtle)] overflow-y-auto pr-0.5">
              {replies.map((item, idx) => (
                <div
                  key={item.id}
                  className="py-2.5 first:pt-0 last:pb-0"
                >
                  {item.question ? (
                    <p className="mb-1.5 font-mono text-[11px] text-[var(--text-secondary)]">
                      Você: {item.question}
                    </p>
                  ) : (
                    <p className="mb-1.5 font-mono text-[11px] text-[var(--text-secondary)]">
                      Análise #{idx + 1}
                    </p>
                  )}
                  <LessonMarkdownBlocks
                    blocks={parseLessonMarkdown(item.reply)}
                  />
                </div>
              ))}
            </div>
          ) : null}

          {loading ? (
            <div
              role="status"
              className="flex items-center gap-2 rounded-md border-l-2 border-l-[var(--octopy-accent)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
            >
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-[var(--octopy-accent)]"
              />
              <span>Analisando seu código e os testes...</span>
            </div>
          ) : null}

          {errorMessage ? (
            <div
              role="alert"
              className="rounded-md border border-[var(--status-error)]/40 bg-[var(--status-error)]/10 px-3 py-2 text-xs text-[var(--text-primary)]"
            >
              {errorMessage}
            </div>
          ) : null}

          {!isAuthenticated ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--text-secondary)]">
              <span>Entre na sua conta para pedir orientação ao Octopy.</span>
              <Link
                href="/auth"
                className="inline-flex min-h-9 items-center justify-center rounded-md bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-primary-fg)] transition-colors hover:bg-[var(--accent-primary-hover)]"
              >
                Entrar
              </Link>
            </div>
          ) : limitReached ? (
            <p className="border-t border-[var(--border-subtle)] pt-2.5 text-xs text-[var(--text-secondary)]">
              Limite de {LESSON_AI_MAX_INTERACTIONS} interações nesta lição
              atingido. Revise as orientações acima e teste novamente.
            </p>
          ) : (
            <form
              onSubmit={(event) => void handleAskAi(event)}
              className="flex flex-col gap-2 sm:flex-row sm:items-center"
            >
              <input
                type="text"
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                maxLength={LESSON_AI_MAX_MESSAGE_LENGTH}
                disabled={loading}
                aria-label="Dúvida específica opcional para o Assistente IA"
                placeholder="Dúvida opcional (ou clique para analisar)"
                className="min-h-9 min-w-0 flex-1 scroll-mt-4 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none disabled:opacity-60 sm:text-xs"
              />
              <button
                type="submit"
                disabled={loading}
                className="inline-flex min-h-9 shrink-0 items-center justify-center rounded-md bg-[var(--accent-primary)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-primary-fg)] transition-colors hover:bg-[var(--accent-primary-hover)] disabled:opacity-60"
              >
                {loading ? "Analisando..." : "Pedir ajuda"}
              </button>
            </form>
          )}
        </div>
      ) : null}
    </aside>
  );
}
