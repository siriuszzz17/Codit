"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ProjectStudioModal,
  type ProjectStudioSubmitPayload,
} from "@/components/account/project-studio-modal";
import { ProjectsShowcasePanel } from "@/components/account/projects-showcase-panel";
import { OctopyBadge } from "@/components/brand/octopy-badge";
import { LanguageIcon } from "@/components/sandbox/language-icon";
import { SkeletonList } from "@/components/ui/skeleton";
import { emitProblemToast } from "@/lib/app-toast";
import { createProblemDetails } from "@/lib/problem-details";
import { getSupabaseClient } from "@/lib/supabase/client";
import type {
  SandboxLanguage,
  SandboxProjectRow,
} from "@/lib/supabase/database.types";
import { useIsOnline } from "@/lib/use-is-online";
import { useAuth } from "@/modules/auth/auth-provider";
import {
  computeLanguageBreakdown,
  getLanguageMeta,
} from "@/modules/sandbox/language-catalog";
import {
  buildSandboxProblemDetails,
  createSandboxProject,
  listUserSandboxProjects,
  recordSandboxProjectVersion,
  SandboxProjectConflictError,
  softDeleteSandboxProject,
  togglePinSandboxProject,
  updateSandboxProject,
} from "@/modules/sandbox/sandbox-project-service";

const FEATURED_STUDIO_LANGUAGES: readonly SandboxLanguage[] = [
  "html_css_js",
  "python",
  "javascript",
  "typescript",
  "react",
  "sql",
];

function sortProjects(items: SandboxProjectRow[]): SandboxProjectRow[] {
  return [...items].sort((a, b) => {
    if (a.is_pinned !== b.is_pinned) {
      return a.is_pinned ? -1 : 1;
    }
    return Date.parse(b.updated_at) - Date.parse(a.updated_at);
  });
}

export function ProjectsWorkspace() {
  const isOnline = useIsOnline();
  const {
    user,
    profile,
    isLoading,
    isConfigured,
    authError,
    refreshProfile,
  } = useAuth();
  const userId = user?.id ?? null;

  const [projects, setProjects] = useState<SandboxProjectRow[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [projectsError, setProjectsError] = useState<string | null>(null);
  const [projectsMessage, setProjectsMessage] = useState<string | null>(null);
  const [pinningProjectId, setPinningProjectId] = useState<string | null>(null);
  const [duplicatingProjectId, setDuplicatingProjectId] = useState<
    string | null
  >(null);
  const [deletingProjectId, setDeletingProjectId] = useState<string | null>(
    null,
  );

  const [studioOpen, setStudioOpen] = useState(false);
  const [studioSessionKey, setStudioSessionKey] = useState(1);
  const [studioInitialLanguage, setStudioInitialLanguage] =
    useState<SandboxLanguage>("html_css_js");
  const [editingProject, setEditingProject] =
    useState<SandboxProjectRow | null>(null);
  const [savingStudio, setSavingStudio] = useState(false);
  const [studioError, setStudioError] = useState<string | null>(null);
  const [studioMessage, setStudioMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) {
      return;
    }

    let cancelled = false;

    async function fetchInitialProjects(targetUserId: string) {
      const client = getSupabaseClient();
      if (!client) {
        return;
      }

      await Promise.resolve();
      if (cancelled) {
        return;
      }

      setLoadingProjects(true);
      setProjectsError(null);
      try {
        const items = await listUserSandboxProjects(targetUserId, client);
        if (!cancelled) {
          setProjects(items);
        }
      } catch (error) {
        if (!cancelled) {
          setProjectsError(
            error instanceof Error
              ? error.message
              : "Não foi possível carregar seus projetos.",
          );
        }
      } finally {
        if (!cancelled) {
          setLoadingProjects(false);
        }
      }
    }

    void fetchInitialProjects(userId);

    return () => {
      cancelled = true;
    };
  }, [userId]);

  async function loadProjects(targetUserId: string) {
    const client = getSupabaseClient();
    if (!client) {
      return;
    }

    setLoadingProjects(true);
    setProjectsError(null);
    try {
      const items = await listUserSandboxProjects(targetUserId, client);
      setProjects(items);
    } catch (error) {
      setProjectsError(
        error instanceof Error
          ? error.message
          : "Não foi possível carregar seus projetos.",
      );
    } finally {
      setLoadingProjects(false);
    }
  }

  function openNewProjectStudio(language: SandboxLanguage = "html_css_js") {
    setEditingProject(null);
    setStudioInitialLanguage(language);
    setStudioError(null);
    setStudioMessage(null);
    setStudioSessionKey((current) => current + 1);
    setStudioOpen(true);
  }

  function openEditProjectStudio(project: SandboxProjectRow) {
    setEditingProject(project);
    setStudioInitialLanguage(project.primary_language);
    setStudioError(null);
    setStudioMessage(null);
    setStudioSessionKey((current) => current + 1);
    setStudioOpen(true);
  }

  async function handleSaveStudioProject(payload: ProjectStudioSubmitPayload) {
    if (!userId) {
      return;
    }

    setStudioError(null);
    setStudioMessage(null);
    setProjectsError(null);
    setProjectsMessage(null);

    if (!isOnline) {
      setStudioError(
        "Você está offline. Conecte-se à internet para salvar projetos.",
      );
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      setStudioError("Cliente Supabase não configurado.");
      return;
    }

    setSavingStudio(true);
    try {
      if (!profile) {
        await refreshProfile();
      }

      if (editingProject) {
        const updated = await updateSandboxProject(
          userId,
          editingProject.id,
          {
            title: payload.title,
            description: payload.description,
            primaryLanguage: payload.primaryLanguage,
            visibility: payload.visibility,
            sourceCode: payload.sourceCode,
            files: payload.files ?? null,
            isPinned: payload.isPinned,
            tags: payload.tags,
            repositoryUrl: payload.repositoryUrl,
            liveUrl: payload.liveUrl,
            expectedVersion: editingProject.version,
          },
          client,
        );

        void recordSandboxProjectVersion(
          userId,
          updated,
          "Salvamento manual",
          client,
        );

        setProjects((current) =>
          sortProjects(
            current.map((item) => (item.id === updated.id ? updated : item)),
          ),
        );
        setEditingProject(updated);
        setStudioMessage(
          `Projeto "${updated.title}" atualizado (v${updated.version}).`,
        );
      } else {
        const created = await createSandboxProject(
          userId,
          {
            title: payload.title,
            description: payload.description,
            primaryLanguage: payload.primaryLanguage,
            visibility: payload.visibility,
            sourceCode: payload.sourceCode,
            files: payload.files ?? null,
            isPinned: payload.isPinned,
            tags: payload.tags,
            repositoryUrl: payload.repositoryUrl,
            liveUrl: payload.liveUrl,
          },
          client,
        );

        void recordSandboxProjectVersion(
          userId,
          created,
          "Versão inicial",
          client,
        );

        setProjects((current) => sortProjects([created, ...current]));
        setEditingProject(created);
        setStudioMessage(`Projeto "${created.title}" salvo no seu estúdio!`);
        setProjectsMessage(`Projeto "${created.title}" criado com sucesso.`);
      }
    } catch (error) {
      const problem = buildSandboxProblemDetails(
        error,
        "Não foi possível salvar o projeto",
      );
      emitProblemToast(problem);
      if (error instanceof SandboxProjectConflictError) {
        setStudioError(error.message);
        await loadProjects(userId);
      } else {
        setStudioError(problem.detail);
      }
    } finally {
      setSavingStudio(false);
    }
  }

  async function handleAutoSaveStudioProject(
    payload: ProjectStudioSubmitPayload,
    summary = "Auto-save",
  ): Promise<SandboxProjectRow> {
    if (!userId || !editingProject) {
      throw new Error("Projeto ainda não inicializado para auto-save.");
    }
    if (!isOnline) {
      const problem = createProblemDetails({
        type: "https://codit.app/problems/sandbox-offline",
        title: "Sem conexão",
        status: 0,
        detail: "Conecte-se à internet para sincronizar o auto-save.",
      });
      emitProblemToast(problem);
      throw new Error(problem.detail);
    }
    const client = getSupabaseClient();
    if (!client) {
      throw new Error("Cliente Supabase não configurado.");
    }

    const updated = await updateSandboxProject(
      userId,
      editingProject.id,
      {
        title: payload.title,
        description: payload.description,
        primaryLanguage: payload.primaryLanguage,
        visibility: payload.visibility,
        sourceCode: payload.sourceCode,
        files: payload.files ?? null,
        isPinned: payload.isPinned,
        tags: payload.tags,
        repositoryUrl: payload.repositoryUrl,
        liveUrl: payload.liveUrl,
        expectedVersion: editingProject.version,
      },
      client,
    );

    void recordSandboxProjectVersion(userId, updated, summary, client);

    setProjects((current) =>
      sortProjects(
        current.map((item) => (item.id === updated.id ? updated : item)),
      ),
    );
    setEditingProject(updated);
    return updated;
  }

  async function handleReloadEditingProject(): Promise<SandboxProjectRow | null> {
    if (!userId || !editingProject) {
      return null;
    }
    await loadProjects(userId);
    const client = getSupabaseClient();
    if (!client) {
      return null;
    }
    const freshList = await listUserSandboxProjects(userId, client);
    const refreshed =
      freshList.find((item) => item.id === editingProject.id) ?? null;
    if (refreshed) {
      setProjects(freshList);
      setEditingProject(refreshed);
      setStudioError(null);
    }
    return refreshed;
  }

  async function handleTogglePin(project: SandboxProjectRow) {
    if (!userId) {
      return;
    }

    setProjectsError(null);
    setProjectsMessage(null);

    if (!isOnline) {
      setProjectsError(
        "Você está offline. Conecte-se à internet para fixar projetos.",
      );
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      setProjectsError("Cliente Supabase não configurado.");
      return;
    }

    setPinningProjectId(project.id);
    try {
      const updated = await togglePinSandboxProject(userId, project, client);
      setProjects((current) =>
        sortProjects(
          current.map((item) => (item.id === updated.id ? updated : item)),
        ),
      );
      setProjectsMessage(
        updated.is_pinned
          ? `Projeto "${updated.title}" fixado no topo.`
          : `Projeto "${updated.title}" desafixado.`,
      );
    } catch (error) {
      if (error instanceof SandboxProjectConflictError) {
        setProjectsError(error.message);
        await loadProjects(userId);
      } else {
        setProjectsError(
          error instanceof Error
            ? error.message
            : "Não foi possível atualizar a fixação do projeto.",
        );
      }
    } finally {
      setPinningProjectId(null);
    }
  }

  async function handleDuplicateProject(project: SandboxProjectRow) {
    if (!userId) {
      return;
    }

    setProjectsError(null);
    setProjectsMessage(null);

    if (!isOnline) {
      setProjectsError(
        "Você está offline. Conecte-se à internet para duplicar projetos.",
      );
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      setProjectsError("Cliente Supabase não configurado.");
      return;
    }

    setDuplicatingProjectId(project.id);
    try {
      const copyTitle = `${project.title} (Cópia)`.slice(0, 120);
      const created = await createSandboxProject(
        userId,
        {
          title: copyTitle,
          description: project.description,
          primaryLanguage: project.primary_language,
          sourceCode: project.source_code,
          files: project.files ?? null,
          visibility: "private",
          isPinned: false,
          tags: project.tags,
          repositoryUrl: project.repository_url,
          liveUrl: project.live_url,
        },
        client,
      );

      setProjects((current) => sortProjects([created, ...current]));
      setProjectsMessage(`Cópia "${created.title}" criada.`);
    } catch (error) {
      setProjectsError(
        error instanceof Error
          ? error.message
          : "Não foi possível duplicar o projeto.",
      );
    } finally {
      setDuplicatingProjectId(null);
    }
  }

  async function handleDeleteProject(project: SandboxProjectRow) {
    if (!userId) {
      return;
    }

    setProjectsError(null);
    setProjectsMessage(null);

    if (!isOnline) {
      setProjectsError(
        "Você está offline. Conecte-se à internet para excluir o projeto.",
      );
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      setProjectsError("Cliente Supabase não configurado.");
      return;
    }

    setDeletingProjectId(project.id);
    try {
      const removed = await softDeleteSandboxProject(
        userId,
        project.id,
        client,
      );
      if (removed) {
        setProjects((current) =>
          current.filter((item) => item.id !== project.id),
        );
        if (editingProject?.id === project.id) {
          setStudioOpen(false);
          setEditingProject(null);
        }
        setProjectsMessage(`Projeto "${project.title}" removido.`);
      }
    } catch (error) {
      setProjectsError(
        error instanceof Error
          ? error.message
          : "Não foi possível remover o projeto.",
      );
    } finally {
      setDeletingProjectId(null);
    }
  }

  if (isLoading) {
    return (
      <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-10">
        <SkeletonList count={4} label="Carregando seu estúdio de projetos..." />
      </main>
    );
  }

  if (!userId) {
    return (
      <main className="mx-auto flex min-h-[calc(100dvh-5rem)] w-full max-w-2xl flex-col items-center justify-center px-4 py-10 text-center">
        <div className="w-full space-y-6 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 sm:p-8">
          <div className="flex justify-center">
            <OctopyBadge
              size={56}
              variant="coding"
              decorative={false}
              className="rounded-md"
            />
          </div>

          <div className="space-y-2">
            <h1 className="font-display text-xl font-semibold tracking-[-0.025em] text-[var(--text-primary)] md:text-2xl">
              Seu estúdio de projetos no Codit
            </h1>
            <p className="mx-auto max-w-lg text-sm leading-relaxed text-[var(--text-secondary)]">
              {isConfigured
                ? "Entre ou crie sua conta gratuita para desenvolver mini-projetos em 15 linguagens, executar previews isolados no Sandbox e salvar tudo na nuvem."
                : "Configure NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_ANON_KEY no .env.local e faça login para acessar seu estúdio."}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            {FEATURED_STUDIO_LANGUAGES.map((lang) => {
              const meta = getLanguageMeta(lang);
              return (
                <span
                  key={lang}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 font-mono text-xs text-[var(--text-primary)]"
                >
                  <LanguageIcon language={lang} size={14} />
                  <span>{meta.shortLabel}</span>
                </span>
              );
            })}
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
            <Link
              href="/auth?mode=signup"
              className="inline-flex min-h-10 items-center justify-center rounded-md bg-[var(--accent-primary)] px-5 py-2 text-sm font-semibold text-[var(--accent-primary-fg)] transition-colors hover:bg-[var(--accent-primary-hover)]"
            >
              Criar conta gratuita
            </Link>
            <Link
              href="/auth"
              className="inline-flex min-h-10 items-center justify-center rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 py-2 text-sm font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)] hover:bg-[var(--bg-elevated)]"
            >
              Entrar
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const breakdown = computeLanguageBreakdown(projects);
  const publicCount = projects.filter(
    (item) => item.visibility === "public_portfolio",
  ).length;
  const friendsCount = projects.filter(
    (item) => item.visibility === "friends",
  ).length;
  const pinnedCount = projects.filter((item) => item.is_pinned).length;

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 py-5 sm:px-6 sm:py-6">
      {authError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--accent-primary)]/40 bg-[var(--accent-soft)] px-4 py-3 text-xs leading-relaxed text-[var(--text-primary)] sm:text-sm"
        >
          <p className="min-w-0 flex-1">{authError}</p>
          <button
            type="button"
            onClick={() => void refreshProfile()}
            disabled={!isOnline}
            className="inline-flex min-h-8 shrink-0 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-60"
          >
            Tentar novamente
          </button>
        </div>
      ) : null}

      {/* Cabeçalho aberto estilo IDE */}
      <header className="flex flex-col gap-3 border-b border-[var(--border-subtle)] pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-1">
          <h1
            id="studio-page-title"
            className="font-display text-xl font-semibold tracking-[-0.025em] text-[var(--text-primary)] md:text-2xl"
          >
            Projetos
          </h1>
          <p className="max-w-2xl text-sm text-[var(--text-secondary)]">
            Estúdio multi-arquivo com Sandbox isolado (Web e Python via Pyodide
            Worker) e versionamento por projeto.
          </p>
        </div>

        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-center">
          <button
            type="button"
            onClick={() => void loadProjects(userId)}
            disabled={loadingProjects || !isOnline}
            className="inline-flex min-h-9 items-center justify-center rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] disabled:opacity-60 sm:text-sm"
          >
            {loadingProjects ? "Atualizando..." : "Atualizar"}
          </button>
          <button
            type="button"
            onClick={() => openNewProjectStudio()}
            className="inline-flex min-h-9 items-center justify-center rounded-md bg-[var(--accent-primary)] px-4 py-1.5 text-xs font-semibold text-[var(--accent-primary-fg)] transition-colors hover:bg-[var(--accent-primary-hover)] sm:text-sm"
          >
            Novo projeto
          </button>
        </div>
      </header>

      {/* Faixa compacta de métricas + atalhos de linguagem */}
      <section
        aria-labelledby="studio-page-title"
        className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
      >
        <div className="grid grid-cols-2 divide-y divide-[var(--border-subtle)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <div className="px-3.5 py-2.5">
            <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
              Projetos
            </p>
            <p className="mt-0.5 font-mono text-lg font-semibold text-[var(--text-primary)]">
              {projects.length}
            </p>
          </div>

          <div className="px-3.5 py-2.5">
            <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
              Linguagens
            </p>
            <div className="mt-0.5 flex items-center gap-2">
              <p className="font-mono text-lg font-semibold text-[var(--text-primary)]">
                {breakdown.length}
              </p>
              {breakdown.length > 0 ? (
                <div className="flex items-center -space-x-1">
                  {breakdown.slice(0, 4).map((item) => (
                    <LanguageIcon
                      key={item.language}
                      language={item.language}
                      size={14}
                      className="rounded-sm ring-1 ring-[var(--bg-surface)]"
                    />
                  ))}
                </div>
              ) : null}
            </div>
          </div>

          <div className="px-3.5 py-2.5">
            <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
              Comunidade
            </p>
            <p className="mt-0.5 font-mono text-lg font-semibold text-[var(--text-primary)]">
              {publicCount + friendsCount}
            </p>
            <p className="font-mono text-[11px] text-[var(--text-secondary)]">
              {publicCount} públicos · {friendsCount} amigos
            </p>
          </div>

          <div className="px-3.5 py-2.5">
            <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
              Fixados
            </p>
            <p className="mt-0.5 font-mono text-lg font-semibold text-[var(--text-primary)]">
              {pinnedCount}
            </p>
          </div>
        </div>

        {/* Barra de início rápido estilo h-9 */}
        <div className="flex min-h-9 flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5">
          <span className="shrink-0 font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
            Novo em
          </span>
          <div className="codit-no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
            {FEATURED_STUDIO_LANGUAGES.map((lang) => {
              const meta = getLanguageMeta(lang);
              return (
                <button
                  key={lang}
                  type="button"
                  onClick={() => openNewProjectStudio(lang)}
                  className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 font-mono text-[11px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-canvas)]"
                >
                  <LanguageIcon language={lang} size={13} />
                  <span>{meta.fileName}</span>
                </button>
              );
            })}
          </div>
        </div>

        {breakdown.length > 0 ? (
          <div className="flex h-1 w-full overflow-hidden bg-[var(--bg-elevated)]">
            {breakdown.map((item) => (
              <div
                key={item.language}
                title={`${item.meta.label}: ${item.percent}%`}
                style={{
                  width: `${item.percent}%`,
                  backgroundColor: item.meta.accentHex,
                }}
              />
            ))}
          </div>
        ) : null}
      </section>

      <ProjectsShowcasePanel
        hideTopHeader
        projects={projects}
        isLoading={loadingProjects}
        isOnline={isOnline}
        error={projectsError}
        message={projectsMessage}
        deletingProjectId={deletingProjectId}
        pinningProjectId={pinningProjectId}
        duplicatingProjectId={duplicatingProjectId}
        onCreateNew={openNewProjectStudio}
        onOpenProject={openEditProjectStudio}
        onTogglePin={handleTogglePin}
        onDuplicateProject={handleDuplicateProject}
        onDeleteProject={handleDeleteProject}
        onRefresh={() => loadProjects(userId)}
      />

      {studioOpen ? (
        <ProjectStudioModal
          key={studioSessionKey}
          userId={userId}
          editingProject={editingProject}
          initialLanguage={studioInitialLanguage}
          isSaving={savingStudio}
          isOnline={isOnline}
          error={studioError}
          message={studioMessage}
          onClose={() => setStudioOpen(false)}
          onSubmit={handleSaveStudioProject}
          onAutoSave={handleAutoSaveStudioProject}
          onReloadProject={handleReloadEditingProject}
        />
      ) : null}
    </main>
  );
}
