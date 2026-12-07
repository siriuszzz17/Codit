"use client";

import Link from "next/link";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { LanguageBadge, LanguageIcon } from "@/components/sandbox/language-icon";
import { FriendshipActionButton } from "@/components/social/friendship-action-button";
import { ProjectViewerModal } from "@/components/social/project-viewer-modal";
import {
  formatDatePtBr,
  SANDBOX_LANGUAGE_LABELS,
  SANDBOX_VISIBILITY_LABELS,
} from "@/components/social/social-labels";
import { UserAvatar } from "@/components/social/user-avatar";
import { UserNameplateCard } from "@/components/social/user-nameplate-card";
import { EmptyStateCard } from "@/components/ui/empty-state-card";
import { SkeletonList } from "@/components/ui/skeleton";
import {
  emitFriendshipsChanged,
  emitOpenFriendshipsDrawer,
  subscribeFriendshipsChanged,
} from "@/lib/social-events";
import { getSupabaseClient } from "@/lib/supabase/client";
import type {
  PublicProfileRow,
  SandboxLanguage,
} from "@/lib/supabase/database.types";
import { useIsOnline } from "@/lib/use-is-online";
import { useAuth } from "@/modules/auth/auth-provider";
import { findLanguageForSkill } from "@/modules/profiles/profile-themes";
import { getLanguageMeta } from "@/modules/sandbox/language-catalog";
import { formatHandle, uuidSchema } from "@/modules/social/social-schemas";
import {
  getCommunityProjectById,
  listCommunityProjects,
  listUserFriendships,
  resolveRelationStatus,
  searchCommunityUsers,
  SocialServiceError,
  type CommunityFeedCursor,
  type CommunityFeedSort,
  type CommunityProjectCard,
  type UserFriendshipsBundle,
} from "@/modules/social/social-service";

type CommunityTab = "feed" | "people";
type FeedScope = "all" | "friends";

const EMPTY_FRIENDSHIPS: UserFriendshipsBundle = {
  raw: [],
  friends: [],
  incomingRequests: [],
  outgoingRequests: [],
};

export function CommunityHub() {
  const isOnline = useIsOnline();
  const {
    user,
    profile,
    isLoading: isAuthLoading,
    isConfigured,
  } = useAuth();
  const userId = user?.id ?? null;

  const [activeTab, setActiveTab] = useState<CommunityTab>("feed");
  const [searchInput, setSearchInput] = useState("");
  const [feedScope, setFeedScope] = useState<FeedScope>("all");
  const [feedLanguage, setFeedLanguage] = useState<SandboxLanguage | "all">(
    "all",
  );
  const [feedSort, setFeedSort] = useState<CommunityFeedSort>("recent");
  const [feedTextFilter, setFeedTextFilter] = useState("");

  const [initialLoading, setInitialLoading] = useState<boolean>(isConfigured);
  const [feedLoading, setFeedLoading] = useState(false);
  const [loadingMoreFeed, setLoadingMoreFeed] = useState(false);
  const [peopleLoading, setPeopleLoading] = useState(false);

  const [feedProjects, setFeedProjects] = useState<CommunityProjectCard[]>([]);
  const [feedCursor, setFeedCursor] = useState<CommunityFeedCursor | null>(null);
  const [hasMoreFeed, setHasMoreFeed] = useState(false);
  const [peopleResults, setPeopleResults] = useState<PublicProfileRow[]>([]);
  const [friendshipsBundle, setFriendshipsBundle] =
    useState<UserFriendshipsBundle>(EMPTY_FRIENDSHIPS);

  const [selectedProject, setSelectedProject] =
    useState<CommunityProjectCard | null>(null);
  const [socialError, setSocialError] = useState<string | null>(null);
  const [migrationMissing, setMigrationMissing] = useState(false);
  const [permissionGrantMissing, setPermissionGrantMissing] = useState(false);
  const [copiedOwnHandle, setCopiedOwnHandle] = useState(false);

  const searchInputRef = useRef(searchInput);
  const feedScopeRef = useRef(feedScope);
  const feedLanguageRef = useRef(feedLanguage);
  const feedSortRef = useRef(feedSort);
  const handledProjectParamRef = useRef<string | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const feedTextFilterRef = useRef("");
  const feedSearchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    searchInputRef.current = searchInput;
  }, [searchInput]);

  useEffect(() => {
    feedScopeRef.current = feedScope;
  }, [feedScope]);

  useEffect(() => {
    feedLanguageRef.current = feedLanguage;
  }, [feedLanguage]);

  useEffect(() => {
    feedSortRef.current = feedSort;
  }, [feedSort]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) {
        clearTimeout(debounceTimerRef.current);
      }
      if (feedSearchTimerRef.current !== null) {
        clearTimeout(feedSearchTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isConfigured || isAuthLoading) {
      return;
    }

    let cancelled = false;

    async function syncWorkspace() {
      const client = getSupabaseClient();
      if (!client) {
        await Promise.resolve();
        if (!cancelled) {
          setInitialLoading(false);
        }
        return;
      }

      try {
        const [projectsPage, usersData, friendshipsData] = await Promise.all([
          listCommunityProjects(
            {
              viewerId: userId,
              scope: feedScopeRef.current,
              language: feedLanguageRef.current,
              sortBy: feedSortRef.current,
            },
            client,
          ),
          searchCommunityUsers(searchInputRef.current, { limit: 24 }, client),
          userId
            ? listUserFriendships(userId, client)
            : Promise.resolve(EMPTY_FRIENDSHIPS),
        ]);

        if (cancelled) {
          return;
        }

        setFeedProjects(projectsPage.items);
        setFeedCursor(projectsPage.nextCursor);
        setHasMoreFeed(projectsPage.hasMore);
        setPeopleResults(usersData);
        setFriendshipsBundle(friendshipsData);
        setSocialError(null);
        setMigrationMissing(false);
        setPermissionGrantMissing(false);
      } catch (error) {
        if (cancelled) {
          return;
        }
        if (error instanceof SocialServiceError) {
          setPermissionGrantMissing(error.isPermissionGrantMissing);
          setMigrationMissing(
            error.isMigrationMissing && !error.isPermissionGrantMissing,
          );
        }
        setSocialError(
          error instanceof Error
            ? error.message
            : "Não foi possível carregar a Comunidade Codit.",
        );
      } finally {
        if (!cancelled) {
          setInitialLoading(false);
        }
      }
    }

    void syncWorkspace();
    const unsubFriendships = subscribeFriendshipsChanged(() => {
      void syncWorkspace();
    });

    return () => {
      cancelled = true;
      unsubFriendships();
    };
  }, [isAuthLoading, isConfigured, userId]);

  useEffect(() => {
    if (
      initialLoading ||
      isAuthLoading ||
      !isConfigured ||
      typeof window === "undefined"
    ) {
      return;
    }

    const rawProjectParam = new URLSearchParams(window.location.search).get(
      "project",
    );
    const parsedProject = uuidSchema.safeParse(rawProjectParam);
    if (!parsedProject.success) {
      return;
    }

    const projectId = parsedProject.data;
    if (handledProjectParamRef.current === projectId) {
      return;
    }
    handledProjectParamRef.current = projectId;

    const existing = feedProjects.find(
      (entry) => entry.project.id === projectId,
    );
    if (existing) {
      void Promise.resolve().then(() => {
        setSelectedProject(existing);
      });
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      return;
    }

    let cancelled = false;
    void getCommunityProjectById(projectId, userId, client)
      .then((found) => {
        if (!cancelled && found) {
          setSelectedProject(found);
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [feedProjects, initialLoading, isAuthLoading, isConfigured, userId]);

  async function reloadFeed(
    nextScope: FeedScope,
    nextLanguage: SandboxLanguage | "all",
    nextSort: CommunityFeedSort = feedSort,
  ) {
    const client = getSupabaseClient();
    if (!client) {
      return;
    }

    setFeedLoading(true);
    setSocialError(null);
    try {
      const projectsPage = await listCommunityProjects(
        {
          viewerId: userId,
          scope: nextScope,
          language: nextLanguage,
          sortBy: nextSort,
          textQuery: feedTextFilterRef.current,
        },
        client,
      );
      setFeedProjects(projectsPage.items);
      setFeedCursor(projectsPage.nextCursor);
      setHasMoreFeed(projectsPage.hasMore);
      setMigrationMissing(false);
      setPermissionGrantMissing(false);
    } catch (error) {
      if (error instanceof SocialServiceError) {
        setPermissionGrantMissing(error.isPermissionGrantMissing);
        setMigrationMissing(
          error.isMigrationMissing && !error.isPermissionGrantMissing,
        );
      }
      setSocialError(
        error instanceof Error
          ? error.message
          : "Não foi possível atualizar o feed de projetos.",
      );
    } finally {
      setFeedLoading(false);
    }
  }

  async function handleLoadMoreFeed() {
    if (!hasMoreFeed || !feedCursor || loadingMoreFeed) {
      return;
    }
    const client = getSupabaseClient();
    if (!client) {
      return;
    }

    setLoadingMoreFeed(true);
    setSocialError(null);
    try {
      const nextPage = await listCommunityProjects(
        {
          viewerId: userId,
          scope: feedScope,
          language: feedLanguage,
          sortBy: feedSort,
          cursor: feedCursor,
          textQuery: feedTextFilterRef.current,
        },
        client,
      );
      setFeedProjects((current) => {
        const seen = new Set(current.map((entry) => entry.project.id));
        const appended = nextPage.items.filter(
          (entry) => !seen.has(entry.project.id),
        );
        return [...current, ...appended];
      });
      setFeedCursor(nextPage.nextCursor);
      setHasMoreFeed(nextPage.hasMore);
    } catch (error) {
      setSocialError(
        error instanceof Error
          ? error.message
          : "Não foi possível carregar mais projetos.",
      );
    } finally {
      setLoadingMoreFeed(false);
    }
  }

  async function runPeopleSearch(query: string) {
    const client = getSupabaseClient();
    if (!client) {
      return;
    }

    setPeopleLoading(true);
    setSocialError(null);
    try {
      const usersData = await searchCommunityUsers(query, { limit: 24 }, client);
      setPeopleResults(usersData);
      setMigrationMissing(false);
      setPermissionGrantMissing(false);
    } catch (error) {
      if (error instanceof SocialServiceError) {
        setPermissionGrantMissing(error.isPermissionGrantMissing);
        setMigrationMissing(
          error.isMigrationMissing && !error.isPermissionGrantMissing,
        );
      }
      setSocialError(
        error instanceof Error
          ? error.message
          : "Não foi possível pesquisar perfis no momento.",
      );
    } finally {
      setPeopleLoading(false);
    }
  }

  async function reloadFriendshipsAndFeed() {
    const client = getSupabaseClient();
    if (!client) {
      return;
    }

    setSocialError(null);
    try {
      const [friendshipsData, projectsPage] = await Promise.all([
        userId
          ? listUserFriendships(userId, client)
          : Promise.resolve(EMPTY_FRIENDSHIPS),
        listCommunityProjects(
          {
            viewerId: userId,
            scope: feedScope,
            language: feedLanguage,
            sortBy: feedSort,
          },
          client,
        ),
      ]);
      setFriendshipsBundle(friendshipsData);
      setFeedProjects(projectsPage.items);
      setFeedCursor(projectsPage.nextCursor);
      setHasMoreFeed(projectsPage.hasMore);
      setMigrationMissing(false);
      setPermissionGrantMissing(false);
    } catch (error) {
      if (error instanceof SocialServiceError) {
        setPermissionGrantMissing(error.isPermissionGrantMissing);
        setMigrationMissing(
          error.isMigrationMissing && !error.isPermissionGrantMissing,
        );
      }
      setSocialError(
        error instanceof Error
          ? error.message
          : "Não foi possível atualizar a comunidade.",
      );
    }
  }

  function handleSearchChange(nextValue: string) {
    setSearchInput(nextValue);
    if (activeTab !== "people") {
      return;
    }

    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = setTimeout(() => {
      void runPeopleSearch(nextValue);
    }, 320);
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    setActiveTab("people");
    void runPeopleSearch(searchInput);
  }

  function handleFeedScopeChange(nextScope: FeedScope) {
    setFeedScope(nextScope);
    void reloadFeed(nextScope, feedLanguage, feedSort);
  }

  function handleFeedLanguageChange(nextLanguage: SandboxLanguage | "all") {
    setFeedLanguage(nextLanguage);
    void reloadFeed(feedScope, nextLanguage, feedSort);
  }

  function handleFeedSortChange(nextSort: CommunityFeedSort) {
    setFeedSort(nextSort);
    void reloadFeed(feedScope, feedLanguage, nextSort);
  }

  async function handleCopyOwnHandle() {
    if (!profile?.username) {
      return;
    }
    try {
      await navigator.clipboard.writeText(formatHandle(profile.username));
      setCopiedOwnHandle(true);
      setTimeout(() => setCopiedOwnHandle(false), 2000);
    } catch {
      setSocialError("Não foi possível copiar seu @usuário.");
    }
  }

  function handleProjectMetaChange(
    projectId: string,
    patch: Partial<
      Pick<
        CommunityProjectCard,
        "likesCount" | "commentsCount" | "likedByViewer"
      >
    >,
  ) {
    setFeedProjects((current) =>
      current.map((item) =>
        item.project.id === projectId ? { ...item, ...patch } : item,
      ),
    );
    setSelectedProject((current) =>
      current && current.project.id === projectId
        ? { ...current, ...patch }
        : current,
    );
  }

  const filteredFeedProjects = useMemo(() => {
    const query = feedTextFilter.trim().toLowerCase().replace(/^@+/, "");
    if (!query) {
      return feedProjects;
    }

    return feedProjects.filter((item) => {
      const titleMatch = item.project.title.toLowerCase().includes(query);
      const descMatch = (item.project.description ?? "")
        .toLowerCase()
        .includes(query);
      const authorNameMatch = (item.author?.full_name ?? "")
        .toLowerCase()
        .includes(query);
      const authorHandleMatch = (item.author?.username ?? "")
        .toLowerCase()
        .includes(query);
      return titleMatch || descMatch || authorNameMatch || authorHandleMatch;
    });
  }, [feedProjects, feedTextFilter]);

  const ownHandle = formatHandle(profile?.username);
  const incomingCount = friendshipsBundle.incomingRequests.length;

  return (
    <main className="flex w-full flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      {/* Cabeçalho aberto e direto */}
      <header className="flex flex-col gap-4 border-b border-[var(--border-subtle)] pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 space-y-1">
          <h1 className="font-display text-xl font-semibold tracking-[-0.025em] text-[var(--text-primary)] md:text-2xl">
            Comunidade
          </h1>
          <p className="max-w-[60ch] text-sm leading-relaxed text-[var(--text-secondary)]">
            Explore projetos da turma, curta, comente, clone para estudar e
            encontre colegas pelo{" "}
            <code className="font-mono text-xs text-[var(--text-primary)]">
              @usuário
            </code>
            .
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {userId && profile?.username ? (
            <div className="flex min-w-0 items-center gap-2 text-xs">
              <Link
                href={`/comunidade/perfil?u=${encodeURIComponent(profile.username)}`}
                className="inline-flex min-w-0 items-center gap-2 text-[var(--text-primary)] transition-colors hover:text-[var(--accent-primary)]"
              >
                <UserAvatar
                  name={profile.full_name}
                  username={profile.username}
                  avatarUrl={profile.avatar_url}
                  avatarPath={profile.avatar_path}
                  size="sm"
                />
                <span className="truncate font-mono text-xs font-medium text-[var(--text-secondary)]">
                  {ownHandle}
                </span>
              </Link>
              <button
                type="button"
                onClick={() => void handleCopyOwnHandle()}
                className="font-mono text-xs text-[var(--text-muted)] underline-offset-4 transition-colors hover:text-[var(--text-primary)] hover:underline"
              >
                {copiedOwnHandle ? "Copiado" : "Copiar @"}
              </button>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            {userId && profile?.username ? (
              <button
                type="button"
                onClick={() =>
                  emitOpenFriendshipsDrawer(
                    incomingCount > 0 ? "requests" : "friends",
                  )
                }
                className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]"
              >
                <span>Amigos ({friendshipsBundle.friends.length})</span>
                {incomingCount > 0 ? (
                  <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent-primary)] px-1 font-mono text-[10px] font-semibold text-[var(--accent-primary-fg)]">
                    +{incomingCount}
                  </span>
                ) : null}
              </button>
            ) : null}

            <Link
              href="/projetos"
              className="inline-flex min-h-9 items-center justify-center rounded-md bg-[var(--accent-primary)] px-4 py-1.5 text-xs font-semibold text-[var(--accent-primary-fg)] transition-colors hover:bg-[var(--accent-primary-hover)]"
            >
              Publicar projeto
            </Link>
          </div>
        </div>
      </header>

      {/* Barra unificada de navegação Feed / Pessoas + busca por @ */}
      <section aria-label="Descoberta e filtros" className="space-y-4">
        <div className="flex flex-col gap-3 border-b border-[var(--border-subtle)] pb-4 lg:flex-row lg:items-center lg:justify-between">
          <nav
            aria-label="Seções da comunidade"
            className="inline-flex w-full items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 sm:w-auto"
          >
            <button
              type="button"
              onClick={() => setActiveTab("feed")}
              className={`min-h-8 flex-1 rounded-md px-3 py-1 font-mono text-xs font-medium transition-colors sm:flex-initial ${
                activeTab === "feed"
                  ? "bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              Projetos ({feedProjects.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("people")}
              className={`min-h-8 flex-1 rounded-md px-3 py-1 font-mono text-xs font-medium transition-colors sm:flex-initial ${
                activeTab === "people"
                  ? "bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              Pessoas ({peopleResults.length})
            </button>
          </nav>

          <form
            onSubmit={handleSearchSubmit}
            className="flex flex-1 flex-wrap items-center gap-2 lg:max-w-md"
          >
            <label htmlFor="codit-community-search" className="sr-only">
              Pesquisar pessoas por @usuário ou nome
            </label>
            <input
              id="codit-community-search"
              type="search"
              value={searchInput}
              onChange={(event) => handleSearchChange(event.target.value)}
              placeholder="Buscar colega por @usuário ou nome..."
              className="min-h-9 min-w-0 flex-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!isConfigured || !isOnline}
              className="inline-flex min-h-9 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-1.5 font-mono text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              Buscar @
            </button>
            {searchInput ? (
              <button
                type="button"
                onClick={() => {
                  setSearchInput("");
                  void runPeopleSearch("");
                }}
                className="inline-flex min-h-9 items-center justify-center rounded-md px-2.5 py-1.5 font-mono text-xs text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
              >
                Limpar
              </button>
            ) : null}
          </form>
        </div>

        {!isConfigured ? (
          <div
            role="status"
            className="rounded-lg border border-[var(--accent-primary)]/40 bg-[var(--accent-soft)] p-4 text-sm text-[var(--text-primary)]"
          >
            <p className="font-semibold">Configuração do Supabase pendente</p>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)] sm:text-sm">
              Configure{" "}
              <code className="font-mono text-xs text-[var(--text-primary)]">
                NEXT_PUBLIC_SUPABASE_URL
              </code>{" "}
              e{" "}
              <code className="font-mono text-xs text-[var(--text-primary)]">
                NEXT_PUBLIC_SUPABASE_ANON_KEY
              </code>{" "}
              em{" "}
              <code className="font-mono text-xs text-[var(--text-primary)]">
                .env.local
              </code>{" "}
              para carregar perfis e projetos da Comunidade.
            </p>
          </div>
        ) : null}

        {permissionGrantMissing ? (
          <div
            role="alert"
            className="space-y-2 rounded-lg border border-[var(--accent-primary)]/40 bg-[var(--accent-soft)] p-4 text-xs leading-relaxed text-[var(--text-primary)] sm:text-sm"
          >
            <p className="font-semibold">
              Permissão de acesso às tabelas pendente no Supabase (código 42501)
            </p>
            <p className="text-[var(--text-secondary)]">
              Execute o arquivo{" "}
              <code className="font-mono text-xs text-[var(--text-primary)]">
                supabase/migrations/20261123000003_fix_grants_rls_and_username_cooldown.sql
              </code>{" "}
              no <strong>SQL Editor</strong> do painel Supabase e recarregue.
            </p>
            <button
              type="button"
              onClick={() => {
                void reloadFriendshipsAndFeed();
                void runPeopleSearch(searchInput);
              }}
              disabled={!isConfigured || !isOnline}
              className="inline-flex min-h-8 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1 font-mono text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-60"
            >
              Tentar novamente
            </button>
          </div>
        ) : null}

        {migrationMissing ? (
          <div
            role="alert"
            className="space-y-1.5 rounded-lg border border-[var(--accent-primary)]/40 bg-[var(--accent-soft)] p-4 text-xs leading-relaxed text-[var(--text-primary)] sm:text-sm"
          >
            <p className="font-semibold">
              Migração da rede social pendente no Supabase
            </p>
            <p className="text-[var(--text-secondary)]">
              Execute{" "}
              <code className="font-mono text-xs text-[var(--text-primary)]">
                supabase/migrations/20261123000002_add_social_network.sql
              </code>{" "}
              no <strong>SQL Editor</strong> do painel Supabase.
            </p>
          </div>
        ) : null}

        {socialError && !migrationMissing && !permissionGrantMissing ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--status-error)]/40 bg-[var(--status-error)]/10 px-4 py-3 text-xs font-medium text-[var(--text-primary)] sm:text-sm"
          >
            <p className="min-w-0 flex-1">{socialError}</p>
            <button
              type="button"
              onClick={() => {
                void reloadFriendshipsAndFeed();
                void runPeopleSearch(searchInput);
              }}
              disabled={!isConfigured || !isOnline}
              className="inline-flex min-h-8 shrink-0 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1 font-mono text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-60"
            >
              Tentar novamente
            </button>
          </div>
        ) : null}
      </section>

      {initialLoading || isAuthLoading ? (
        <SkeletonList
          count={4}
          label="Carregando perfis e projetos da Comunidade..."
        />
      ) : activeTab === "feed" ? (
        <section aria-label="Feed de mini-projetos" className="space-y-3">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleFeedScopeChange("all")}
                className={`min-h-8 rounded-md border px-3 py-1 font-mono text-xs font-medium transition-colors ${
                  feedScope === "all"
                    ? "border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                Todos
              </button>
              <button
                type="button"
                onClick={() => handleFeedScopeChange("friends")}
                disabled={!userId}
                className={`min-h-8 rounded-md border px-3 py-1 font-mono text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                  feedScope === "friends"
                    ? "border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                Somente amigos
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="codit-feed-sort" className="sr-only">
                Ordenar projetos
              </label>
              <select
                id="codit-feed-sort"
                value={feedSort}
                onChange={(event) =>
                  handleFeedSortChange(event.target.value as CommunityFeedSort)
                }
                className="min-h-8 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
              >
                <option value="recent">Mais recentes</option>
                <option value="most_liked">Mais curtidos</option>
              </select>

              <label htmlFor="codit-feed-language" className="sr-only">
                Filtrar por linguagem
              </label>
              <select
                id="codit-feed-language"
                value={feedLanguage}
                onChange={(event) =>
                  handleFeedLanguageChange(
                    event.target.value as SandboxLanguage | "all",
                  )
                }
                className="min-h-8 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
              >
                <option value="all">Todas as linguagens</option>
                {Object.entries(SANDBOX_LANGUAGE_LABELS).map(
                  ([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ),
                )}
              </select>

              <label htmlFor="codit-feed-filter" className="sr-only">
                Filtrar feed por título ou @autor
              </label>
              <input
                id="codit-feed-filter"
                type="search"
                value={feedTextFilter}
                onChange={(event) => {
                  const nextFilter = event.target.value;
                  setFeedTextFilter(nextFilter);
                  feedTextFilterRef.current = nextFilter;
                  // Busca no servidor (não só na página já carregada).
                  if (feedSearchTimerRef.current !== null) {
                    clearTimeout(feedSearchTimerRef.current);
                  }
                  feedSearchTimerRef.current = setTimeout(() => {
                    feedSearchTimerRef.current = null;
                    void reloadFeed(feedScope, feedLanguage, feedSort);
                  }, 350);
                }}
                placeholder="Filtrar feed..."
                className="min-h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none sm:w-44"
              />

              <button
                type="button"
                onClick={() => void reloadFeed(feedScope, feedLanguage, feedSort)}
                disabled={feedLoading || !isConfigured || !isOnline}
                className="min-h-8 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1 font-mono text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-60"
              >
                {feedLoading ? "Atualizando..." : "Atualizar"}
              </button>
            </div>
          </div>

          {filteredFeedProjects.length === 0 ? (
            <EmptyStateCard
              title={
                feedScope === "friends"
                  ? "Nenhum projeto de amigos para exibir ainda."
                  : "Nenhum projeto encontrado com os filtros atuais."
              }
              description={
                feedScope === "friends"
                  ? "Adicione colegas na aba Pessoas ou pelo botão Amigos no topo."
                  : "Publique um projeto com visibilidade Portfólio público ou Somente amigos."
              }
              action={{ label: "Abrir meus projetos", href: "/projetos" }}
            />
          ) : (
            <div className="border-t border-[var(--border-subtle)]">
              {filteredFeedProjects.map((item) => {
                const meta = getLanguageMeta(item.project.primary_language);
                const authorHref = item.author?.username
                  ? `/comunidade/perfil?u=${encodeURIComponent(item.author.username)}`
                  : `/comunidade/perfil?id=${encodeURIComponent(item.project.user_id)}`;

                return (
                  <article
                    key={item.project.id}
                    className="space-y-3 border-b border-[var(--border-subtle)] px-2 py-5 [content-visibility:auto] [contain-intrinsic-size:auto_320px] transition-colors hover:bg-[var(--bg-elevated)]/40 sm:px-3"
                  >
                    {/* Autor e metadados com Nameplate */}
                    <UserNameplateCard
                      compact
                      avatarSize="sm"
                      href={authorHref}
                      userId={item.author?.id}
                      name={item.author?.full_name ?? "Estudante Codit"}
                      username={item.author?.username}
                      avatarUrl={item.author?.avatar_url}
                      avatarPath={item.author?.avatar_path}
                      badges={item.author?.discord_badges}
                      maxBadges={4}
                      nameplateType={item.author?.nameplate_type}
                      nameplatePreset={item.author?.nameplate_preset}
                      nameplatePath={item.author?.nameplate_path}
                      nameplateImageUrl={item.author?.nameplate_image_url}
                      subtitle={
                        <span className="font-mono text-xs text-[var(--text-muted)]">
                          {item.author?.username
                            ? `@${item.author.username} · `
                            : ""}
                          {formatDatePtBr(item.project.updated_at)}
                        </span>
                      }
                      metaRight={
                        <LanguageBadge
                          language={item.project.primary_language}
                          size="xs"
                        />
                      }
                    />

                    {/* Título e descrição */}
                    <div className="space-y-1">
                      <h2 className="font-display text-base font-medium tracking-[-0.015em] text-[var(--text-primary)]">
                        <button
                          type="button"
                          onClick={() => setSelectedProject(item)}
                          className="text-left transition-colors hover:text-[var(--accent-primary)]"
                        >
                          {item.project.title}
                        </button>
                      </h2>
                      {item.project.description ? (
                        <p className="line-clamp-2 max-w-[72ch] text-sm leading-relaxed text-[var(--text-secondary)]">
                          {item.project.description}
                        </p>
                      ) : null}
                    </div>

                    {/* Único destaque visual: bloco de preview/código clonável */}
                    <div className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-code)]">
                      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-1.5 font-mono text-xs text-[var(--text-secondary)]">
                        <span className="truncate text-[var(--text-primary)]">
                          {meta.fileName}
                        </span>
                        <span className="shrink-0">
                          {SANDBOX_VISIBILITY_LABELS[item.project.visibility]}
                        </span>
                      </div>
                      <pre className="max-h-28 overflow-x-auto px-3 py-2.5 font-mono text-xs leading-relaxed text-[var(--text-primary)]">
                        <code>
                          {item.project.source_code || "// Projeto sem código"}
                        </code>
                      </pre>
                    </div>

                    {/* Ações alinhadas à esquerda em font-mono text-xs, sem botões coloridos */}
                    <div className="flex flex-wrap items-center gap-4 pt-0.5 font-mono text-xs">
                      <button
                        type="button"
                        onClick={() => setSelectedProject(item)}
                        className={`inline-flex min-h-8 items-center gap-1.5 rounded-md px-1.5 py-1 font-mono text-xs transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] ${
                          item.likedByViewer
                            ? "text-[var(--accent-primary)]"
                            : "text-[var(--text-secondary)]"
                        }`}
                      >
                        <span aria-hidden="true">
                          {item.likedByViewer ? "♥" : "♡"}
                        </span>
                        <span>Curtir ({item.likesCount})</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setSelectedProject(item)}
                        className="inline-flex min-h-8 items-center gap-1.5 rounded-md px-1.5 py-1 font-mono text-xs text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                      >
                        <span>Comentar ({item.commentsCount})</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setSelectedProject(item)}
                        className="inline-flex min-h-8 items-center gap-1.5 rounded-md px-1.5 py-1 font-mono text-xs text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                      >
                        <span>Clonar</span>
                      </button>
                    </div>
                  </article>
                );
              })}
              {hasMoreFeed ? (
                <div className="flex justify-center pt-5">
                  <button
                    type="button"
                    onClick={() => void handleLoadMoreFeed()}
                    disabled={loadingMoreFeed || !isOnline}
                    className="inline-flex min-h-9 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-1.5 font-mono text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {loadingMoreFeed ? "Carregando..." : "Carregar mais"}
                  </button>
                </div>
              ) : null}
            </div>
          )}
        </section>
      ) : (
        <section aria-label="Pessoas e busca por @" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-xs text-[var(--text-secondary)]">
              {searchInput.trim()
                ? `Resultados para "${searchInput.trim()}"`
                : "Membros recentes da Comunidade Codit"}
            </p>
            <button
              type="button"
              onClick={() => void runPeopleSearch(searchInput)}
              disabled={peopleLoading || !isConfigured || !isOnline}
              className="min-h-8 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1 font-mono text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-60"
            >
              {peopleLoading ? "Buscando..." : "Atualizar lista"}
            </button>
          </div>

          {peopleResults.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center">
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                Nenhuma pessoa encontrada.
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Tente buscar por outro{" "}
                <code className="font-mono text-xs text-[var(--text-primary)]">
                  @usuário
                </code>{" "}
                ou nome completo.
              </p>
            </div>
          ) : (
            <div className="border-t border-[var(--border-subtle)]">
              {peopleResults.map((person) => {
                const relation = resolveRelationStatus(
                  userId,
                  person.id,
                  friendshipsBundle.raw,
                );
                const profileHref = `/comunidade/perfil?u=${encodeURIComponent(person.username)}`;

                return (
                  <article
                    key={person.id}
                    className="flex flex-col gap-3 border-b border-[var(--border-subtle)] px-2 py-5 [content-visibility:auto] [contain-intrinsic-size:auto_140px] transition-colors hover:bg-[var(--bg-elevated)]/40 sm:flex-row sm:items-start sm:justify-between sm:px-3"
                  >
                    <div className="min-w-0 flex-1 space-y-2.5">
                      <UserNameplateCard
                        href={profileHref}
                        userId={person.id}
                        name={person.full_name}
                        username={person.username}
                        avatarUrl={person.avatar_url}
                        avatarPath={person.avatar_path}
                        avatarSize="md"
                        badges={person.discord_badges}
                        maxBadges={5}
                        nameplateType={person.nameplate_type}
                        nameplatePreset={person.nameplate_preset}
                        nameplatePath={person.nameplate_path}
                        nameplateImageUrl={person.nameplate_image_url}
                        subtitle={
                          person.headline ? (
                            <span>
                              <span className="font-mono text-[var(--text-muted)]">
                                @{person.username}
                              </span>
                              {" · "}
                              {person.headline}
                            </span>
                          ) : (
                            <span className="font-mono text-[var(--text-muted)]">
                              @{person.username}
                            </span>
                          )
                        }
                      />
                      {person.bio ? (
                        <p className="line-clamp-2 max-w-[64ch] pl-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                          {person.bio}
                        </p>
                      ) : null}

                      {person.skills.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-1.5 pl-12">
                          {person.skills.slice(0, 4).map((skill) => {
                            const matchedLang = findLanguageForSkill(skill);
                            return (
                              <span
                                key={skill}
                                className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]"
                              >
                                {matchedLang ? (
                                  <LanguageIcon
                                    language={matchedLang}
                                    size={12}
                                  />
                                ) : null}
                                <span>{skill}</span>
                              </span>
                            );
                          })}
                          {person.skills.length > 4 ? (
                            <span className="font-mono text-[11px] text-[var(--text-muted)]">
                              +{person.skills.length - 4}
                            </span>
                          ) : null}
                        </div>
                      ) : null}
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2 pl-12 sm:pl-0">
                      <Link
                        href={profileHref}
                        className="inline-flex min-h-9 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]"
                      >
                        Ver perfil
                      </Link>
                      <FriendshipActionButton
                        viewerId={userId}
                        targetUserId={person.id}
                        relation={relation}
                        isOnline={isOnline}
                        onChanged={async () => {
                          await reloadFriendshipsAndFeed();
                          emitFriendshipsChanged();
                        }}
                        onError={setSocialError}
                      />
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {selectedProject ? (
        <ProjectViewerModal
          key={selectedProject.project.id}
          item={selectedProject}
          viewerId={userId}
          isOnline={isOnline}
          onClose={() => setSelectedProject(null)}
          onProjectMetaChange={handleProjectMetaChange}
          onMigrationMissing={() => setMigrationMissing(true)}
        />
      ) : null}
    </main>
  );
}
