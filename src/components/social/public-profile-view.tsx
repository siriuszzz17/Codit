"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState, type CSSProperties } from "react";
import {
  LanguageBadge,
  LanguageIcon,
} from "@/components/sandbox/language-icon";
import { BadgeList } from "@/components/social/badge-list";
import { FriendshipActionButton } from "@/components/social/friendship-action-button";
import { ProjectViewerModal } from "@/components/social/project-viewer-modal";
import { ReportBlockModal } from "@/components/social/report-block-modal";
import { UserAvatar } from "@/components/social/user-avatar";
import { OctopyProfileStatus } from "@/components/social/octopy-profile-status";
import {
  formatDatePtBr,
  SANDBOX_VISIBILITY_LABELS,
} from "@/components/social/social-labels";
import {
  emitFriendshipsChanged,
  subscribeFriendshipsChanged,
} from "@/lib/social-events";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useIsOnline } from "@/lib/use-is-online";
import { useAuth } from "@/modules/auth/auth-provider";
import { useI18n } from "@/modules/i18n/i18n-provider";
import {
  clampBackgroundOpacity,
  computeProfileContentScrimOpacity,
  getProfileFontMeta,
} from "@/modules/profiles/profile-fonts";
import { resolveProfileMediaUrl } from "@/modules/profiles/profile-media-service";
import {
  findLanguageForSkill,
  getAccentThemeMeta,
  getAvatarFrameMeta,
  getBannerMeta,
  getOctopyCompanionMeta,
} from "@/modules/profiles/profile-themes";
import { getWallpaperPresetMeta } from "@/modules/theme/appearance-catalog";
import {
  computeLanguageBreakdown,
  getLanguageMeta,
} from "@/modules/sandbox/language-catalog";
import { getBadgeMeta } from "@/modules/learning/learning-schemas";
import {
  getPublicProfileBundle,
  mergeSelfPublicProfileFallback,
  SocialServiceError,
  type CommunityProjectCard,
  type PublicProfileBundle,
} from "@/modules/social/social-service";

function formatMemberSince(isoDate: string): string {
  const parsed = Date.parse(isoDate);
  if (Number.isNaN(parsed)) {
    return "Recente";
  }
  return new Intl.DateTimeFormat("pt-BR", {
    month: "short",
    year: "numeric",
  }).format(parsed);
}

function toSafeExternalUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) {
    return null;
  }
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function PublicProfileView() {
  const searchParams = useSearchParams();
  const usernameParam = searchParams.get("u");
  const userIdParam = searchParams.get("id");
  const targetKey = `${usernameParam ?? ""}::${userIdParam ?? ""}`;

  const isOnline = useIsOnline();
  const { t } = useI18n();
  const {
    user,
    profile: ownProfile,
    isLoading: isAuthLoading,
    isConfigured,
  } = useAuth();
  const viewerId = user?.id ?? null;

  const [bundle, setBundle] = useState<PublicProfileBundle | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [migrationMissing, setMigrationMissing] = useState(false);
  const [permissionGrantMissing, setPermissionGrantMissing] = useState(false);
  const [copiedHandle, setCopiedHandle] = useState(false);
  const [failedBannerUrl, setFailedBannerUrl] = useState<string | null>(null);
  const [failedBackgroundUrl, setFailedBackgroundUrl] = useState<string | null>(
    null,
  );
  const [selectedProject, setSelectedProject] =
    useState<CommunityProjectCard | null>(null);
  const [reportModalOpen, setReportModalOpen] = useState(false);

  const missingParams = !usernameParam?.trim() && !userIdParam?.trim();
  const isFetchingTarget =
    isConfigured && !isAuthLoading && !missingParams && loadedKey !== targetKey;

  useEffect(() => {
    if (!isConfigured || isAuthLoading || missingParams) {
      return;
    }

    let cancelled = false;

    async function fetchBundle() {
      const client = getSupabaseClient();
      if (!client) {
        await Promise.resolve();
        if (!cancelled) {
          setProfileError("Cliente Supabase não configurado.");
          setLoadedKey(targetKey);
        }
        return;
      }

      try {
        const result = await getPublicProfileBundle(
          { username: usernameParam, userId: userIdParam },
          viewerId,
          client,
        );

        if (cancelled) {
          return;
        }

        setBundle(result);
        setProfileError(null);
        setMigrationMissing(false);
        setPermissionGrantMissing(false);
        setLoadedKey(targetKey);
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
        setBundle(null);
        setProfileError(
          error instanceof Error
            ? error.message
            : "Não foi possível carregar este perfil.",
        );
        setLoadedKey(targetKey);
      }
    }

    void fetchBundle();
    const unsubFriendships = subscribeFriendshipsChanged(() => {
      void fetchBundle();
    });

    return () => {
      cancelled = true;
      unsubFriendships();
    };
  }, [
    isAuthLoading,
    isConfigured,
    missingParams,
    targetKey,
    userIdParam,
    usernameParam,
    viewerId,
  ]);

  async function reloadBundle() {
    if (missingParams) {
      return;
    }
    const client = getSupabaseClient();
    if (!client) {
      return;
    }

    try {
      const result = await getPublicProfileBundle(
        { username: usernameParam, userId: userIdParam },
        viewerId,
        client,
      );
      setBundle(result);
      setProfileError(null);
      setMigrationMissing(false);
      setPermissionGrantMissing(false);
    } catch (error) {
      if (error instanceof SocialServiceError) {
        setPermissionGrantMissing(error.isPermissionGrantMissing);
        setMigrationMissing(
          error.isMigrationMissing && !error.isPermissionGrantMissing,
        );
      }
      setProfileError(
        error instanceof Error
          ? error.message
          : "Não foi possível atualizar este perfil.",
      );
    }
  }

  async function handleCopyHandle(username: string) {
    try {
      await navigator.clipboard.writeText(`@${username}`);
      setCopiedHandle(true);
      setTimeout(() => setCopiedHandle(false), 2000);
    } catch {
      setProfileError("Não foi possível copiar o @usuário.");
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
    setBundle((current) => {
      if (!current) {
        return current;
      }
      return {
        ...current,
        projects: current.projects.map((item) =>
          item.project.id === projectId ? { ...item, ...patch } : item,
        ),
      };
    });
    setSelectedProject((current) =>
      current && current.project.id === projectId
        ? { ...current, ...patch }
        : current,
    );
  }

  const displayProfile = bundle
    ? mergeSelfPublicProfileFallback(
        bundle.profile,
        bundle.relation.status === "self" ? ownProfile : null,
        bundle.hasPublicCustomizationColumns,
      )
    : null;

  const banner = displayProfile
    ? getBannerMeta(displayProfile.banner_preset)
    : null;
  const accentTheme = displayProfile
    ? getAccentThemeMeta(displayProfile.accent_theme)
    : null;
  const avatarFrame = displayProfile
    ? getAvatarFrameMeta(displayProfile.avatar_frame)
    : null;
  const companion = displayProfile
    ? getOctopyCompanionMeta(displayProfile.octopy_companion)
    : null;
  const profileFont = displayProfile
    ? getProfileFontMeta(displayProfile.profile_font)
    : null;

  const breakdown = bundle
    ? computeLanguageBreakdown(bundle.projects.map((item) => item.project))
    : [];

  const customBannerUrl = resolveProfileMediaUrl(displayProfile?.banner_path);
  const showCustomBanner =
    Boolean(customBannerUrl) && failedBannerUrl !== customBannerUrl;
  const customBackgroundUrl = resolveProfileMediaUrl(
    displayProfile?.background_path,
  );
  const showCustomBackground =
    Boolean(customBackgroundUrl) && failedBackgroundUrl !== customBackgroundUrl;
  const backgroundPreset =
    !showCustomBackground &&
    displayProfile?.background_preset &&
    displayProfile.background_preset !== "none"
      ? getWallpaperPresetMeta(displayProfile.background_preset)
      : null;
  const hasActiveBackground = Boolean(showCustomBackground || backgroundPreset);
  const backgroundOpacity = clampBackgroundOpacity(
    displayProfile?.background_opacity,
    0.25,
  );
  const contentScrimOpacity = computeProfileContentScrimOpacity(
    backgroundOpacity,
    hasActiveBackground,
  );

  const githubUrl = displayProfile?.github_username
    ? `https://github.com/${encodeURIComponent(displayProfile.github_username)}`
    : null;
  const linkedinUrl = toSafeExternalUrl(displayProfile?.linkedin_url);
  const websiteUrl = toSafeExternalUrl(displayProfile?.website_url);

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-4">
        <Link
          href="/comunidade"
          className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1 font-mono text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]"
        >
          Voltar para comunidade
        </Link>
        <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
          Perfil público
        </span>
      </div>

      {!isConfigured ? (
        <div className="rounded-lg border border-[var(--accent-primary)]/40 bg-[var(--accent-soft)] p-5 text-sm text-[var(--text-primary)]">
          <p className="font-semibold">Supabase não configurado</p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Configure <code className="font-mono text-xs">.env.local</code> para
            visualizar perfis públicos.
          </p>
        </div>
      ) : missingParams ? (
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center">
          <h1 className="font-display text-lg font-semibold text-[var(--text-primary)]">
            Nenhum perfil especificado
          </h1>
          <p className="mt-1 text-xs text-[var(--text-secondary)] sm:text-sm">
            Pesquise alguém pelo{" "}
            <code className="font-mono text-xs text-[var(--text-primary)]">
              @usuário
            </code>{" "}
            na Comunidade Codit para visualizar o portfólio.
          </p>
          <Link
            href="/comunidade"
            className="mt-4 inline-flex min-h-9 items-center justify-center rounded-md bg-[var(--accent-primary)] px-4 py-1.5 text-xs font-semibold text-[var(--accent-primary-fg)] transition-colors hover:bg-[var(--accent-primary-hover)]"
          >
            Ir para a Comunidade
          </Link>
        </div>
      ) : isAuthLoading || isFetchingTarget ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-12 text-center">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-[var(--border-subtle)] border-t-[var(--accent-primary)]" />
          <p className="font-mono text-xs text-[var(--text-secondary)]">
            Carregando perfil...
          </p>
        </div>
      ) : permissionGrantMissing ? (
        <div
          role="alert"
          className="space-y-3 rounded-lg border border-[var(--accent-primary)]/40 bg-[var(--accent-soft)] p-5 text-xs leading-relaxed text-[var(--text-primary)] sm:text-sm"
        >
          <p className="font-semibold">
            Permissão de acesso às tabelas pendente no Supabase (código 42501)
          </p>
          <p className="text-[var(--text-secondary)]">
            As políticas RLS estão habilitadas, mas faltam os privilégios SQL (
            <code className="font-mono text-xs text-[var(--text-primary)]">
              GRANT
            </code>
            ) nas tabelas públicas para os papéis{" "}
            <code className="font-mono text-xs text-[var(--text-primary)]">
              anon
            </code>{" "}
            e{" "}
            <code className="font-mono text-xs text-[var(--text-primary)]">
              authenticated
            </code>
            .
          </p>
          <p className="text-[var(--text-secondary)]">
            Execute o arquivo{" "}
            <code className="font-mono text-xs text-[var(--text-primary)]">
              supabase/migrations/20261123000003_fix_grants_rls_and_username_cooldown.sql
            </code>{" "}
            no <strong>SQL Editor</strong> do Supabase e tente novamente.
          </p>
          <button
            type="button"
            onClick={() => void reloadBundle()}
            disabled={!isOnline}
            className="inline-flex min-h-9 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-1.5 font-mono text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-60"
          >
            Tentar novamente
          </button>
        </div>
      ) : migrationMissing ? (
        <div
          role="alert"
          className="space-y-2 rounded-lg border border-[var(--accent-primary)]/40 bg-[var(--accent-soft)] p-5 text-xs leading-relaxed text-[var(--text-primary)] sm:text-sm"
        >
          <p className="font-semibold">
            Migração da rede social pendente no Supabase
          </p>
          <p className="text-[var(--text-secondary)]">
            Execute{" "}
            <code className="font-mono text-xs text-[var(--text-primary)]">
              supabase/migrations/20261123000002_add_social_network.sql
            </code>{" "}
            no SQL Editor do Supabase para habilitar os perfis públicos e
            amizades.
          </p>
        </div>
      ) : profileError ? (
        <div className="space-y-4 rounded-lg border border-[var(--status-error)]/40 bg-[var(--status-error)]/10 p-6 text-center">
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            {profileError}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => void reloadBundle()}
              disabled={!isOnline}
              className="inline-flex min-h-9 items-center justify-center rounded-md bg-[var(--accent-primary)] px-4 py-1.5 text-xs font-semibold text-[var(--accent-primary-fg)] transition-colors hover:bg-[var(--accent-primary-hover)] disabled:opacity-60"
            >
              Tentar novamente
            </button>
            <Link
              href="/comunidade"
              className="inline-flex min-h-9 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)]"
            >
              Voltar para a busca
            </Link>
          </div>
        </div>
      ) : !bundle ||
        !displayProfile ||
        !banner ||
        !accentTheme ||
        !avatarFrame ||
        !companion ? (
        <div className="space-y-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center">
          <h1 className="font-display text-lg font-semibold text-[var(--text-primary)]">
            Perfil não encontrado
          </h1>
          <p className="text-xs text-[var(--text-secondary)] sm:text-sm">
            Não encontramos nenhum usuário com esse identificador no Codit.
          </p>
          <Link
            href="/comunidade"
            className="inline-flex min-h-9 items-center justify-center rounded-md bg-[var(--accent-primary)] px-4 py-1.5 text-xs font-semibold text-[var(--accent-primary-fg)] transition-colors hover:bg-[var(--accent-primary-hover)]"
          >
            Buscar outro @usuário
          </Link>
        </div>
      ) : (
        <>
          {bundle.relation.status === "self" &&
          !bundle.hasPublicCustomizationColumns ? (
            <div
              role="status"
              className="space-y-1.5 rounded-lg border border-[var(--accent-primary)]/40 bg-[var(--accent-soft)] p-4 text-xs leading-relaxed text-[var(--text-primary)] sm:text-sm"
            >
              <p className="font-semibold">
                Sincronização de personalizações no perfil público pendente
              </p>
              <p className="text-[var(--text-secondary)]">
                Você está vendo suas personalizações locais aqui porque é o dono
                do perfil. Para que <strong>outros usuários</strong> também
                vejam seu banner, cor, moldura, habilidades e links, execute o
                arquivo{" "}
                <code className="font-mono text-xs text-[var(--text-primary)]">
                  supabase/migrations/20261124000001_sync_public_profile_customization.sql
                </code>{" "}
                no <strong>SQL Editor</strong> do Supabase e clique em{" "}
                <strong>Salvar personalizações</strong> na aba{" "}
                <Link
                  href="/conta"
                  className="font-semibold text-[var(--accent-primary)] underline"
                >
                  Perfil
                </Link>
                .
              </p>
            </div>
          ) : null}

          {bundle.isBlocked ? (
            <div
              role="status"
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-xs text-[var(--text-secondary)]"
            >
              {t("profileCustom.blockedNotice")}
            </div>
          ) : null}

          {/* Perfil público */}
          <section
            aria-labelledby="public-profile-title"
            style={
              {
                ...accentTheme.cssVars,
                "--profile-font-family": profileFont?.fontFamily ?? "inherit",
              } as CSSProperties
            }
            className="codit-profile-font-scope relative overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
          >
            {/* Faixa superior isolada (banner customizado 3:1 ou preset) */}
            <div
              className={`relative h-32 w-full overflow-hidden border-b border-[var(--border-subtle)] sm:h-40 ${banner.gradientClass}`}
            >
              {showCustomBanner && customBannerUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={customBannerUrl}
                  alt=""
                  onError={() => setFailedBannerUrl(customBannerUrl)}
                  className="absolute inset-0 h-full w-full object-cover"
                />
              ) : (
                <div
                  aria-hidden="true"
                  className={`absolute inset-0 opacity-60 ${banner.patternClass}`}
                />
              )}
              <div className="relative flex h-full items-start justify-between gap-2 p-4">
                <div className="inline-flex items-center gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)]/90 px-2.5 py-1 font-mono text-[11px] text-[var(--text-secondary)] backdrop-blur-xs">
                  <span>{banner.label}</span>
                  <span aria-hidden="true">·</span>
                  <span>{accentTheme.label}</span>
                </div>

                <div className="hidden sm:block">
                  <OctopyProfileStatus
                    mood={displayProfile.octopy_companion}
                    text={displayProfile.octopy_status_text}
                    emoji={displayProfile.octopy_status_emoji}
                    gifUrl={displayProfile.octopy_status_gif_url}
                  />
                </div>
              </div>
            </div>

            {/* Corpo inferior com background contido + scrim escuro e blur controlado */}
            <div className="relative px-4 pb-5 sm:px-6 sm:pb-6">
              {hasActiveBackground ? (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 overflow-hidden"
                >
                  {showCustomBackground && customBackgroundUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={customBackgroundUrl}
                      alt=""
                      onError={() => setFailedBackgroundUrl(customBackgroundUrl)}
                      className="h-full w-full scale-[1.02] object-cover blur-[2px]"
                      style={{ opacity: backgroundOpacity }}
                    />
                  ) : backgroundPreset ? (
                    <div
                      className={`h-full w-full ${backgroundPreset.previewClass}`}
                      style={{ opacity: backgroundOpacity }}
                    />
                  ) : null}
                  <div
                    className="absolute inset-0 backdrop-blur-[6px]"
                    style={{
                      background: `linear-gradient(180deg, color-mix(in srgb, var(--bg-surface) ${Math.max(76, Math.round(contentScrimOpacity * 100))}%, rgba(9, 10, 15, 0.42)) 0%, color-mix(in srgb, var(--bg-surface) ${Math.max(86, Math.round(contentScrimOpacity * 100) + 6)}%, rgba(9, 10, 15, 0.56)) 100%)`,
                    }}
                  />
                </div>
              ) : null}

              <div className="relative z-10">
              <div className="-mt-10 flex flex-wrap items-end justify-between gap-4">
                <div className="flex flex-wrap items-end gap-4">
                  <div
                    className={`relative flex shrink-0 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)] ${avatarFrame.wrapperClass}`}
                  >
                    <UserAvatar
                      name={displayProfile.full_name || "Estudante Codit"}
                      username={displayProfile.username}
                      avatarUrl={displayProfile.avatar_url}
                      avatarPath={displayProfile.avatar_path}
                      size="xl"
                      className="rounded-full border-0"
                    />
                  </div>

                  <div className="pb-1 pt-2 sm:pt-12">
                    <div className="flex flex-wrap items-center gap-2">
                      <h1
                        id="public-profile-title"
                        className="font-display text-xl font-semibold tracking-[-0.025em] text-[var(--text-primary)] sm:text-2xl"
                      >
                        {displayProfile.full_name || "Estudante Codit"}
                      </h1>
                      <BadgeList
                        badges={displayProfile.discord_badges}
                        size="sm"
                      />
                      <span className="font-mono text-xs text-[var(--text-muted)]">
                        @{displayProfile.username}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyHandle(displayProfile.username)
                        }
                        className="font-mono text-xs text-[var(--text-secondary)] underline-offset-4 transition-colors hover:text-[var(--text-primary)] hover:underline"
                      >
                        {copiedHandle ? "Copiado" : "Copiar @"}
                      </button>
                    </div>

                    {displayProfile.headline ? (
                      <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
                        {displayProfile.headline}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:pb-1">
                  {bundle.relation.status === "self" ? (
                    <Link
                      href="/conta"
                      className="inline-flex min-h-9 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-1.5 font-mono text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)]"
                    >
                      Personalizar meu perfil
                    </Link>
                  ) : (
                    <>
                      {bundle.relation.status === "friends" ? (
                        <Link
                          href={`/mensagens?dm=${encodeURIComponent(displayProfile.id)}`}
                          className="inline-flex min-h-9 items-center justify-center rounded-md bg-[var(--accent-primary)] px-3.5 py-1.5 font-mono text-xs font-semibold text-[var(--accent-primary-fg)] transition-colors hover:bg-[var(--accent-primary-hover)]"
                        >
                          Enviar mensagem
                        </Link>
                      ) : null}
                      <FriendshipActionButton
                        viewerId={viewerId}
                        targetUserId={displayProfile.id}
                        relation={bundle.relation}
                        isOnline={isOnline}
                        onChanged={async () => {
                          await reloadBundle();
                          emitFriendshipsChanged();
                        }}
                        onError={setProfileError}
                      />
                      {viewerId ? (
                        <button
                          type="button"
                          onClick={() => setReportModalOpen(true)}
                          disabled={!isOnline}
                          className="inline-flex min-h-9 items-center justify-center rounded-md px-2.5 py-1.5 font-mono text-xs text-[var(--status-error)] transition-colors hover:bg-[var(--status-error)]/10 disabled:opacity-60"
                        >
                          Denunciar
                        </button>
                      ) : null}
                    </>
                  )}
                </div>
              </div>

              {/* Metadados + Bio + Links + Habilidades */}
              <div className="mt-4 space-y-3">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 font-mono text-xs text-[var(--text-secondary)]">
                  {displayProfile.location ? (
                    <span className="inline-flex items-center gap-1.5 text-[var(--text-primary)]">
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        aria-hidden="true"
                        className="text-[var(--text-muted)]"
                      >
                        <path
                          d="M12 21s-6-5.35-6-10.5a6 6 0 1 1 12 0C18 15.65 12 21 12 21Z"
                          stroke="currentColor"
                          strokeWidth="2"
                        />
                        <circle cx="12" cy="10.5" r="2" fill="currentColor" />
                      </svg>
                      {displayProfile.location}
                    </span>
                  ) : null}

                  <span>
                    Membro desde {formatMemberSince(displayProfile.created_at)}
                  </span>

                  <span className="sm:hidden">
                    <OctopyProfileStatus
                      mood={displayProfile.octopy_companion}
                      text={displayProfile.octopy_status_text}
                      emoji={displayProfile.octopy_status_emoji}
                      gifUrl={displayProfile.octopy_status_gif_url}
                    />
                  </span>
                </div>

                {displayProfile.bio ? (
                  <p className="max-w-3xl text-sm leading-relaxed text-[var(--text-secondary)]">
                    {displayProfile.bio}
                  </p>
                ) : null}

                {githubUrl || linkedinUrl || websiteUrl ? (
                  <div className="flex flex-wrap items-center gap-2 pt-0.5 font-mono text-xs">
                    {githubUrl ? (
                      <a
                        href={githubUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)]"
                      >
                        <span>GitHub: @{displayProfile.github_username}</span>
                      </a>
                    ) : null}
                    {linkedinUrl ? (
                      <a
                        href={linkedinUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)]"
                      >
                        <span>LinkedIn</span>
                      </a>
                    ) : null}
                    {websiteUrl ? (
                      <a
                        href={websiteUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)]"
                      >
                        <span>Site / Portfólio</span>
                      </a>
                    ) : null}
                  </div>
                ) : null}

                {displayProfile.skills.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {displayProfile.skills.map((skill) => {
                      const matchedLang = findLanguageForSkill(skill);
                      return (
                        <span
                          key={skill}
                          className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-xs text-[var(--text-secondary)]"
                        >
                          {matchedLang ? (
                            <LanguageIcon language={matchedLang} size={13} />
                          ) : null}
                          <span>{skill}</span>
                        </span>
                      );
                    })}
                  </div>
                ) : null}
              </div>

              {/* Métricas públicas integradas */}
              <div className="mt-5 grid grid-cols-2 divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)] sm:grid-cols-5 sm:divide-x sm:divide-y-0">
                <div className="px-3 py-3">
                  <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
                    XP total
                  </p>
                  <p className="mt-1 font-mono text-lg font-semibold text-[var(--text-primary)]">
                    {displayProfile.xp_total ?? 0}
                  </p>
                </div>
                <div className="px-3 py-3">
                  <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
                    Sequência
                  </p>
                  <p className="mt-1 font-mono text-lg font-semibold text-[var(--text-primary)]">
                    {displayProfile.current_streak ?? 0}d
                  </p>
                </div>
                <div className="px-3 py-3">
                  <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
                    Amigos
                  </p>
                  <p className="mt-1 font-mono text-lg font-semibold text-[var(--text-primary)]">
                    {bundle.friendCount ?? 0}
                  </p>
                </div>
                <div className="px-3 py-3">
                  <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
                    Projetos
                  </p>
                  <p className="mt-1 font-mono text-lg font-semibold text-[var(--text-primary)]">
                    {bundle.projects.length}
                  </p>
                </div>
                <div className="col-span-2 px-3 py-3 sm:col-span-1">
                  <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
                    Linguagens
                  </p>
                  <div className="mt-1 flex items-center gap-2">
                    <p className="font-mono text-lg font-semibold text-[var(--text-primary)]">
                      {breakdown.length}
                    </p>
                    {breakdown.length > 0 ? (
                      <div className="flex items-center -space-x-1">
                        {breakdown.slice(0, 4).map((item) => (
                          <LanguageIcon
                            key={item.language}
                            language={item.language}
                            size={15}
                            className="rounded-sm"
                          />
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>

              {(displayProfile.badges?.length ?? 0) > 0 ? (
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {(displayProfile.badges ?? []).map((badgeId) => {
                    const meta = getBadgeMeta(badgeId);
                    return (
                      <span
                        key={badgeId}
                        title={meta.description}
                        className="inline-flex items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-0.5 font-mono text-xs text-[var(--text-secondary)]"
                      >
                        {meta.label}
                      </span>
                    );
                  })}
                </div>
              ) : null}

              {breakdown.length > 0 ? (
                <div className="mt-4 space-y-2">
                  <div className="flex items-center justify-between font-mono text-xs">
                    <span className="text-[var(--text-secondary)]">
                      Linguagens compartilhadas
                    </span>
                    <span className="text-[var(--text-muted)]">
                      {bundle.projects.length}{" "}
                      {bundle.projects.length === 1 ? "projeto" : "projetos"}
                    </span>
                  </div>
                  <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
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
                </div>
              ) : null}

              <p className="mt-4 border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--text-secondary)]">
                {bundle.relation.status === "self"
                  ? "Este é o seu perfil público. Visitantes veem projetos em Portfólio público; amigos aceitos também veem projetos marcados como Somente amigos."
                  : bundle.relation.status === "friends"
                    ? "Vocês são amigos — você pode visualizar projetos marcados como Portfólio público e Somente amigos."
                    : "Você está vendo apenas os projetos em Portfólio público. Adicione como amigo para liberar projetos exclusivos para amigos."}
              </p>
              </div>
            </div>
          </section>

          {/* Projetos visíveis do usuário em lista contínua */}
          <section
            aria-labelledby="public-profile-projects-title"
            className="space-y-3"
          >
            <h2
              id="public-profile-projects-title"
              className="font-display text-lg font-semibold tracking-[-0.02em] text-[var(--text-primary)]"
            >
              Mini-Projetos{" "}
              <span className="font-mono text-xs font-normal text-[var(--text-muted)]">
                ({bundle.projects.length})
              </span>
            </h2>

            {bundle.projects.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center">
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  Nenhum projeto visível para você ainda.
                </p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Projetos marcados como privados não aparecem aqui por
                  segurança (<code className="font-mono text-xs">RN-204</code>).
                </p>
              </div>
            ) : (
              <div className="border-t border-[var(--border-subtle)]">
                {bundle.projects.map((item) => {
                  const meta = getLanguageMeta(item.project.primary_language);
                  return (
                    <article
                      key={item.project.id}
                      className="space-y-3 border-b border-[var(--border-subtle)] px-2 py-5 transition-colors hover:bg-[var(--bg-elevated)]/40 sm:px-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <LanguageBadge
                            language={item.project.primary_language}
                            size="xs"
                          />
                          <span className="font-mono text-xs text-[var(--text-muted)]">
                            {SANDBOX_VISIBILITY_LABELS[item.project.visibility]}
                          </span>
                        </div>
                        <span className="font-mono text-xs text-[var(--text-muted)]">
                          Atualizado em{" "}
                          {formatDatePtBr(item.project.updated_at)}
                        </span>
                      </div>

                      <div className="space-y-1">
                        <h3 className="font-display text-base font-medium tracking-[-0.015em] text-[var(--text-primary)]">
                          <button
                            type="button"
                            onClick={() => setSelectedProject(item)}
                            className="text-left transition-colors hover:text-[var(--accent-primary)]"
                          >
                            {item.project.title}
                          </button>
                        </h3>
                        {item.project.description ? (
                          <p className="line-clamp-2 max-w-[72ch] text-sm leading-relaxed text-[var(--text-secondary)]">
                            {item.project.description}
                          </p>
                        ) : null}
                      </div>

                      <div className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-code)]">
                        <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-1.5 font-mono text-xs text-[var(--text-secondary)]">
                          <span className="truncate text-[var(--text-primary)]">
                            {meta.fileName}
                          </span>
                          <span className="shrink-0">
                            {item.project.source_code.length.toLocaleString(
                              "pt-BR",
                            )}{" "}
                            chars
                          </span>
                        </div>
                        <pre className="max-h-28 overflow-x-auto px-3 py-2.5 font-mono text-xs leading-relaxed text-[var(--text-primary)]">
                          <code>
                            {item.project.source_code ||
                              "// Projeto sem código"}
                          </code>
                        </pre>
                      </div>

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
              </div>
            )}
          </section>
        </>
      )}

      {selectedProject ? (
        <ProjectViewerModal
          key={selectedProject.project.id}
          item={selectedProject}
          viewerId={viewerId}
          isOnline={isOnline}
          onClose={() => setSelectedProject(null)}
          onProjectMetaChange={handleProjectMetaChange}
          onMigrationMissing={() => setMigrationMissing(true)}
        />
      ) : null}

      {viewerId && displayProfile && reportModalOpen ? (
        <ReportBlockModal
          isOpen={reportModalOpen}
          viewerId={viewerId}
          targetType="user"
          targetId={displayProfile.id}
          targetLabel={`${displayProfile.full_name} (@${displayProfile.username})`}
          blockUserId={displayProfile.id}
          isOnline={isOnline}
          onClose={() => setReportModalOpen(false)}
          onBlockedChange={() => {
            void reloadBundle();
          }}
        />
      ) : null}
    </main>
  );
}
