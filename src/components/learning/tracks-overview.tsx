"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { OctopyBadge } from "@/components/brand/octopy-badge";
import { LearningAnalyticsDrawer } from "@/components/learning/learning-analytics-drawer";
import { FirstStepsCard } from "@/components/onboarding/first-steps-card";
import { EmptyStateCard } from "@/components/ui/empty-state-card";
import { SkeletonList } from "@/components/ui/skeleton";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useAuth } from "@/modules/auth/auth-provider";
import { getBadgeMeta } from "@/modules/learning/learning-schemas";
import type { LearningAnalyticsSummaryRpcResult } from "@/lib/supabase/database.types";
import {
  getLearningAnalyticsSummary,
  LearningServiceError,
  listPublishedTracksWithProgress,
  type TrackWithLessonsAndProgress,
} from "@/modules/learning/learning-service";

const DIFFICULTY_LABELS: Record<string, string> = {
  beginner: "Iniciante",
  intermediate: "Intermediário",
  advanced: "Avançado",
};

const STATUS_META = {
  completed: {
    label: "Concluída",
    className:
      "border-[var(--status-success)]/35 bg-[var(--status-success)]/10 text-[var(--status-success)]",
  },
  in_progress: {
    label: "Em andamento",
    className:
      "border-[var(--accent-primary)]/40 bg-[var(--accent-soft)] text-[var(--accent-primary)]",
  },
  not_started: {
    label: "Disponível",
    className:
      "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]",
  },
} as const;

export function TracksOverview() {
  const { user, profile, isLoading: isAuthLoading, isConfigured } = useAuth();
  const [tracks, setTracks] = useState<TrackWithLessonsAndProgress[]>([]);
  const [analytics, setAnalytics] =
    useState<LearningAnalyticsSummaryRpcResult | null>(null);
  const [analyticsDrawerOpen, setAnalyticsDrawerOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [migrationMissing, setMigrationMissing] = useState(false);

  const userId = user?.id ?? null;

  useEffect(() => {
    if (!isConfigured || isAuthLoading) {
      return;
    }

    let cancelled = false;

    async function load() {
      const client = getSupabaseClient();
      if (!client) {
        if (!cancelled) {
          setLoading(false);
        }
        return;
      }

      setLoading(true);
      try {
        const [result, analyticsData] = await Promise.all([
          listPublishedTracksWithProgress(userId, client),
          userId ? getLearningAnalyticsSummary(client) : Promise.resolve(null),
        ]);
        if (cancelled) return;
        setTracks(result);
        setAnalytics(analyticsData);
        setErrorMessage(null);
        setMigrationMissing(false);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof LearningServiceError) {
          setMigrationMissing(err.isMigrationMissing);
        }
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "Não foi possível carregar as trilhas.",
        );
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [isAuthLoading, isConfigured, userId]);

  const totalCompletedLessons = tracks.reduce(
    (sum, item) => sum + item.completedCount,
    0,
  );
  const xpTotal = profile?.xp_total ?? 0;
  const currentStreak = profile?.current_streak ?? 0;
  const badges = profile?.badges ?? [];

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">
      {/* Cabeçalho aberto */}
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
        <div className="min-w-0 space-y-1">
          <h1 className="font-display text-xl font-semibold tracking-[-0.025em] text-[var(--text-primary)] md:text-2xl">
            Trilhas de Programação
          </h1>
          <p className="max-w-[64ch] text-sm leading-relaxed text-[var(--text-secondary)]">
            Resolva desafios práticos com correção automática em sandbox isolado,
            dicas progressivas do Octopy e ganhe XP ao avançar.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/projetos"
            className="inline-flex min-h-9 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-1.5 font-mono text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]"
          >
            Abrir estúdio
          </Link>
        </div>
      </header>

      {/* Faixa de gamificação do aluno */}
      {user ? (
        <section
          aria-label="Resumo de progresso e gamificação"
          className="space-y-3"
        >
          <div className="grid grid-cols-2 divide-y divide-[var(--border-subtle)] overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="px-4 py-3">
              <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
                XP total
              </p>
              <p className="mt-1 font-mono text-lg font-semibold tracking-tight text-[var(--text-primary)]">
                {xpTotal} XP
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
                Sequência
              </p>
              <p className="mt-1 font-mono text-lg font-semibold tracking-tight text-[var(--text-primary)]">
                {currentStreak} {currentStreak === 1 ? "dia" : "dias"}
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
                Lições concluídas
              </p>
              <p className="mt-1 font-mono text-lg font-semibold tracking-tight text-[var(--text-primary)]">
                {totalCompletedLessons}
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
                Badges
              </p>
              <p className="mt-1 font-mono text-lg font-semibold tracking-tight text-[var(--text-primary)]">
                {badges.length}
              </p>
            </div>
          </div>

          {badges.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              {badges.map((badgeId) => {
                const meta = getBadgeMeta(badgeId);
                return (
                  <span
                    key={badgeId}
                    title={meta.description}
                    className="inline-flex items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono text-xs text-[var(--text-secondary)]"
                  >
                    {meta.label}
                  </span>
                );
              })}
            </div>
          ) : null}
        </section>
      ) : !isAuthLoading ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="flex min-w-0 items-center gap-3">
            <OctopyBadge size={32} variant="coding" className="shrink-0 rounded-md" />
            <p className="text-xs leading-relaxed text-[var(--text-secondary)] sm:text-sm">
              Entre na sua conta para salvar progresso, acumular XP, manter sua
              sequência diária e desbloquear badges no perfil.
            </p>
          </div>
          <Link
            href="/auth"
            className="inline-flex min-h-9 shrink-0 items-center justify-center rounded-md bg-[var(--accent-primary)] px-4 py-1.5 text-xs font-semibold text-[var(--accent-primary-fg)] transition-colors hover:bg-[var(--accent-primary-hover)]"
          >
            Entrar para salvar XP
          </Link>
        </div>
      ) : null}

      <FirstStepsCard completedLessonsCount={totalCompletedLessons} />

      {!isConfigured ? (
        <EmptyStateCard
          title="Supabase não configurado"
          description="Configure as variáveis do Supabase em .env.local para carregar o catálogo de trilhas."
        />
      ) : loading ? (
        <SkeletonList count={3} label="Carregando trilhas de aprendizado..." />
      ) : migrationMissing ? (
        <div
          role="alert"
          className="space-y-2 rounded-lg border border-[var(--accent-primary)]/40 bg-[var(--accent-soft)] p-5 text-xs leading-relaxed text-[var(--text-primary)] sm:text-sm"
        >
          <p className="font-semibold">
            Migração das trilhas pendente no Supabase
          </p>
          <p className="text-[var(--text-secondary)]">
            Execute o arquivo{" "}
            <code className="font-mono text-xs text-[var(--text-primary)]">
              supabase/migrations/20261126000002_add_learning_mvp_and_gamification.sql
            </code>{" "}
            no SQL Editor do Supabase para criar as tabelas de trilhas, lições e
            gamificação.
          </p>
        </div>
      ) : errorMessage ? (
        <EmptyStateCard
          title="Não foi possível carregar as trilhas"
          description={errorMessage}
          action={{
            label: "Tentar novamente",
            onClick: () => window.location.reload(),
          }}
        />
      ) : tracks.length === 0 ? (
        <EmptyStateCard
          title="Nenhuma trilha publicada ainda"
          description="Assim que o catálogo inicial for aplicado no banco, as trilhas aparecerão aqui."
        />
      ) : (
        <div className="space-y-6">
          {tracks.map((item) => {
            const nextLesson =
              item.lessons.find((entry) => entry.status !== "completed") ??
              item.lessons[0];

            return (
              <section
                key={item.track.id}
                aria-labelledby={`track-${item.track.slug}`}
                className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
              >
                <div className="space-y-4 p-4 sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                        <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)]">
                          {DIFFICULTY_LABELS[item.track.difficulty] ??
                            item.track.difficulty}
                        </span>
                        <span className="text-[var(--text-secondary)]">
                          {item.totalCount} lições · ~{item.track.estimated_minutes} min · até{" "}
                          {item.totalXpAvailable} XP
                        </span>
                      </div>

                      <h2
                        id={`track-${item.track.slug}`}
                        className="font-display text-lg font-semibold tracking-[-0.02em] text-[var(--text-primary)] sm:text-xl"
                      >
                        {item.track.title}
                      </h2>
                      <p className="max-w-[65ch] text-sm leading-relaxed text-[var(--text-secondary)]">
                        {item.track.description}
                      </p>
                    </div>

                    {nextLesson ? (
                      <Link
                        href={`/trilhas/licao?slug=${encodeURIComponent(nextLesson.lesson.slug)}`}
                        className="inline-flex min-h-9 shrink-0 items-center justify-center rounded-md bg-[var(--accent-primary)] px-4 py-1.5 text-xs font-semibold text-[var(--accent-primary-fg)] transition-colors hover:bg-[var(--accent-primary-hover)] sm:text-sm"
                      >
                        {item.completedCount > 0 &&
                        item.completedCount < item.totalCount
                          ? "Continuar trilha"
                          : item.completedCount === item.totalCount &&
                              item.totalCount > 0
                            ? "Revisar trilha"
                            : "Começar trilha"}
                      </Link>
                    ) : null}
                  </div>

                  {/* Barra de progresso da trilha */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 font-mono text-xs">
                      <span className="text-[var(--text-secondary)]">
                        Progresso da trilha
                      </span>
                      <span className="font-medium text-[var(--text-primary)]">
                        {item.completedCount}/{item.totalCount} ({item.percentComplete}%)
                      </span>
                    </div>
                    <div
                      role="progressbar"
                      aria-valuenow={item.percentComplete}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`Progresso em ${item.track.title}`}
                      className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]"
                    >
                      <div
                        className="h-full rounded-full bg-[var(--accent-primary)] transition-all duration-200"
                        style={{ width: `${item.percentComplete}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Lista contínua de lições */}
                <ol className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
                  {item.lessons.map((entry, idx) => {
                    const statusMeta = STATUS_META[entry.status];
                    return (
                      <li key={entry.lesson.id}>
                        <Link
                          href={`/trilhas/licao?slug=${encodeURIComponent(entry.lesson.slug)}`}
                          className="group flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-[var(--bg-elevated)]/40 sm:px-5"
                        >
                          <div className="flex min-w-0 items-start gap-3">
                            <span
                              className={`mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border font-mono text-xs font-medium ${
                                entry.status === "completed"
                                  ? "border-[var(--status-success)]/35 bg-[var(--status-success)]/10 text-[var(--status-success)]"
                                  : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                              }`}
                            >
                              {String(idx + 1).padStart(2, "0")}
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-[var(--text-primary)] transition-colors group-hover:text-[var(--accent-primary)]">
                                {entry.lesson.title}
                              </p>
                              <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                                {entry.lesson.summary}
                              </p>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-2.5 pl-10 sm:pl-0">
                            <span className="font-mono text-xs text-[var(--text-secondary)]">
                              +{entry.lesson.xp_reward} XP
                            </span>
                            <span
                              className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium ${statusMeta.className}`}
                            >
                              {statusMeta.label}
                            </span>
                          </div>
                        </Link>
                      </li>
                    );
                  })}
                </ol>
              </section>
            );
          })}
        </div>
      )}

      {user && analytics ? (
        <section
          aria-labelledby="codit-learning-analytics-title"
          className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
            <div className="min-w-0 space-y-0.5">
              <h2
                id="codit-learning-analytics-title"
                className="font-display text-base font-semibold tracking-[-0.015em] text-[var(--text-primary)]"
              >
                Analytics de Aprendizado (TCC)
              </h2>
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                Tentativas, tempo de execução, dicas do Octopy e conclusão por
                lição.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md border border-[var(--accent-primary)]/35 bg-[var(--accent-soft)] px-2.5 py-1 font-mono text-xs font-medium text-[var(--accent-primary)]">
                {analytics.completion_rate_percent}% concluído
              </span>
              <button
                type="button"
                onClick={() => setAnalyticsDrawerOpen(true)}
                className="inline-flex min-h-8 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1 font-mono text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)]"
              >
                Ver funil por lição
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="px-4 py-3">
              <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
                Tentativas
              </p>
              <p className="mt-1 font-mono text-lg font-semibold tracking-tight text-[var(--text-primary)]">
                {analytics.total_attempts}
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
                Aprovações
              </p>
              <p className="mt-1 font-mono text-lg font-semibold tracking-tight text-[var(--status-success)]">
                {analytics.passed_attempts}
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
                Tempo médio
              </p>
              <p className="mt-1 font-mono text-lg font-semibold tracking-tight text-[var(--text-primary)]">
                {analytics.avg_execution_ms}ms
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
                Maior dica Octopy
              </p>
              <p className="mt-1 font-mono text-lg font-semibold tracking-tight text-[var(--text-primary)]">
                Nível {analytics.max_hint_level_used}
              </p>
            </div>
          </div>
        </section>
      ) : null}
      {user ? (
        <LearningAnalyticsDrawer
          isOpen={analyticsDrawerOpen}
          onClose={() => setAnalyticsDrawerOpen(false)}
        />
      ) : null}
    </main>
  );
}
