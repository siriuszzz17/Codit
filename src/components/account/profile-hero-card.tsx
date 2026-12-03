"use client";

import Link from "next/link";
import { useState, type CSSProperties } from "react";
import { LanguageIcon } from "@/components/sandbox/language-icon";
import { BadgeList } from "@/components/social/badge-list";
import { OctopyProfileStatus } from "@/components/social/octopy-profile-status";
import { UserAvatar } from "@/components/social/user-avatar";
import { getRoleDisplayLabel } from "@/modules/auth/role-guards";
import type {
  ProfileRow,
  SandboxProjectRow,
} from "@/lib/supabase/database.types";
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
} from "@/modules/profiles/profile-themes";
import { getWallpaperPresetMeta } from "@/modules/theme/appearance-catalog";
import { computeLanguageBreakdown } from "@/modules/sandbox/language-catalog";
import { getBadgeMeta } from "@/modules/learning/learning-schemas";

interface ProfileHeroCardProps {
  profile: ProfileRow;
  userEmail: string;
  projects: readonly SandboxProjectRow[];
  isEditingPreview?: boolean;
}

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

export function ProfileHeroCard({
  profile,
  userEmail,
  projects,
  isEditingPreview = false,
}: ProfileHeroCardProps) {
  const [failedBannerUrl, setFailedBannerUrl] = useState<string | null>(null);
  const [failedBackgroundUrl, setFailedBackgroundUrl] = useState<string | null>(
    null,
  );

  const banner = getBannerMeta(profile.banner_preset);
  const accentTheme = getAccentThemeMeta(profile.accent_theme);
  const avatarFrame = getAvatarFrameMeta(profile.avatar_frame);
  const profileFont = getProfileFontMeta(profile.profile_font);
  const breakdown = computeLanguageBreakdown(projects);

  const customBannerUrl = resolveProfileMediaUrl(profile.banner_path);
  const showCustomBanner =
    Boolean(customBannerUrl) && failedBannerUrl !== customBannerUrl;

  const customBackgroundUrl = resolveProfileMediaUrl(profile.background_path);
  const showCustomBackground =
    Boolean(customBackgroundUrl) && failedBackgroundUrl !== customBackgroundUrl;
  const backgroundPreset =
    !showCustomBackground &&
    profile.background_preset &&
    profile.background_preset !== "none"
      ? getWallpaperPresetMeta(profile.background_preset)
      : null;
  const hasActiveBackground = Boolean(showCustomBackground || backgroundPreset);
  const backgroundOpacity = clampBackgroundOpacity(
    profile.background_opacity,
    0.25,
  );
  const contentScrimOpacity = computeProfileContentScrimOpacity(
    backgroundOpacity,
    hasActiveBackground,
  );

  const githubUrl = profile.github_username
    ? `https://github.com/${encodeURIComponent(profile.github_username)}`
    : null;
  const linkedinUrl = toSafeExternalUrl(profile.linkedin_url);
  const websiteUrl = toSafeExternalUrl(profile.website_url);

  const publicCount = projects.filter(
    (project) => project.visibility === "public_portfolio",
  ).length;
  const pinnedCount = projects.filter((project) => project.is_pinned).length;
  const xpTotal = profile.xp_total ?? 0;
  const currentStreak = profile.current_streak ?? 0;
  const badges = profile.badges ?? [];

  const cardStyle = {
    ...accentTheme.cssVars,
    "--profile-font-family": profileFont.fontFamily,
  } as CSSProperties;

  return (
    <section
      aria-labelledby="profile-section-title"
      style={cardStyle}
      className="codit-profile-font-scope relative overflow-hidden rounded-lg border border-border bg-surface"
    >
      {/* Banner isolado no topo (imagem 3:1 ou preset) com linha limpa de separação */}
      <div
        className={`relative h-32 w-full overflow-hidden border-b border-border sm:h-40 ${banner.gradientClass}`}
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
            className={`absolute inset-0 opacity-80 ${banner.patternClass}`}
          />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[var(--bg-canvas)]/35"
        />

        <div className="relative flex h-full flex-col justify-between p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-black/35 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-xs">
              <span>{getRoleDisplayLabel(profile.role)}</span>
              <span aria-hidden="true" className="opacity-50">
                ·
              </span>
              <span className="text-white/90">{banner.label}</span>
            </div>

            {isEditingPreview ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--status-success)]/50 bg-[var(--status-success)]/25 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-xs">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 animate-pulse rounded-full bg-[var(--status-success)]"
                />
                Pré-visualização ao vivo
              </span>
            ) : (
              <span className="inline-flex items-center rounded-full border border-white/20 bg-black/35 px-3 py-1 text-[11px] font-semibold text-white/90 backdrop-blur-xs">
                Perfil &amp; Identidade
              </span>
            )}
          </div>

          <div className="flex items-center justify-end">
            <OctopyProfileStatus
              mood={profile.octopy_companion}
              text={profile.octopy_status_text}
              emoji={profile.octopy_status_emoji}
              gifUrl={profile.octopy_status_gif_url}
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
        <div className="-mt-10 flex flex-wrap items-end justify-between gap-4 sm:-mt-12">
          <div className="flex flex-wrap items-end gap-4">
            <div
              className={`relative flex shrink-0 items-center justify-center rounded-2xl bg-surface-muted ${avatarFrame.wrapperClass}`}
            >
              <UserAvatar
                name={profile.full_name || "Estudante Codit"}
                username={profile.username || userEmail}
                avatarUrl={profile.avatar_url}
                avatarPath={profile.avatar_path}
                size="xl"
                className="border-0"
              />
            </div>

            <div className="min-w-0 pb-1 pt-2 sm:pt-12">
              <div className="flex flex-wrap items-center gap-2">
                <h1
                  id="profile-section-title"
                  className="break-words text-xl font-bold tracking-tight text-foreground sm:text-2xl"
                >
                  {profile.full_name || "Estudante Codit"}
                </h1>
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${accentTheme.badgeClass}`}
                >
                  {accentTheme.label}
                </span>
                {profile.username ? (
                  <Link
                    href={`/comunidade/perfil?u=${encodeURIComponent(profile.username)}`}
                    className="inline-flex items-center rounded-full border border-border bg-surface-muted px-2.5 py-0.5 font-mono text-[11px] font-semibold text-accent-strong transition-colors hover:border-accent"
                  >
                    @{profile.username}
                  </Link>
                ) : null}
                <BadgeList badges={profile.discord_badges} size="sm" />
              </div>

              <p className="mt-0.5 text-sm font-medium text-muted">
                {profile.headline ||
                  "Adicione seu título ou objetivo na seção Personalizar perfil abaixo"}
              </p>
            </div>
          </div>

          {/* Ações rápidas do perfil */}
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:pb-1">
            <Link
              href="/trilhas"
              className="inline-flex min-h-10 items-center justify-center rounded-xl border border-border bg-surface-muted px-4 py-2 text-xs font-semibold text-foreground transition-colors hover:border-accent sm:text-sm"
            >
              Trilhas
            </Link>
            <Link
              href="/projetos"
              className="inline-flex min-h-10 items-center justify-center rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-foreground transition-opacity hover:opacity-90 sm:text-sm"
            >
              Meus Projetos ({projects.length})
            </Link>
            {profile.username ? (
              <Link
                href={`/comunidade/perfil?u=${encodeURIComponent(profile.username)}`}
                className="inline-flex min-h-10 items-center justify-center rounded-xl border border-border bg-surface-muted px-4 py-2 text-xs font-semibold text-foreground transition-colors hover:border-accent sm:text-sm"
              >
                Ver perfil público
              </Link>
            ) : null}
          </div>
        </div>

        {/* Metadados + Bio + Links */}
        <div className="mt-4 space-y-3 border-t border-[var(--border-subtle)] pt-4">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted">
            {profile.location ? (
              <span className="inline-flex items-center gap-1.5 text-foreground">
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                  className="text-muted"
                >
                  <path
                    d="M12 21s-6-5.35-6-10.5a6 6 0 1 1 12 0C18 15.65 12 21 12 21Z"
                    stroke="currentColor"
                    strokeWidth="2"
                  />
                  <circle cx="12" cy="10.5" r="2" fill="currentColor" />
                </svg>
                {profile.location}
              </span>
            ) : null}

            <span>Membro desde {formatMemberSince(profile.created_at)}</span>

            <span>
              {profile.show_email ? userEmail : "E-mail oculto no cartão"}
            </span>
          </div>

          {profile.bio ? (
            <p className="max-w-3xl text-sm leading-relaxed text-foreground/90">
              {profile.bio}
            </p>
          ) : null}

          {githubUrl || linkedinUrl || websiteUrl ? (
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {githubUrl ? (
                <a
                  href={githubUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-xl border border-border bg-surface-muted/70 px-3 py-1 text-xs font-semibold text-foreground transition-colors hover:border-accent"
                >
                  <span>GitHub: @{profile.github_username}</span>
                </a>
              ) : null}
              {linkedinUrl ? (
                <a
                  href={linkedinUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-xl border border-border bg-surface-muted/70 px-3 py-1 text-xs font-semibold text-foreground transition-colors hover:border-accent"
                >
                  <span>LinkedIn</span>
                </a>
              ) : null}
              {websiteUrl ? (
                <a
                  href={websiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-xl border border-border bg-surface-muted/70 px-3 py-1 text-xs font-semibold text-foreground transition-colors hover:border-accent"
                >
                  <span>Site / Portfólio</span>
                </a>
              ) : null}
            </div>
          ) : null}

          {profile.skills.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {profile.skills.map((skill) => {
                const matchedLang = findLanguageForSkill(skill);
                return (
                  <span
                    key={skill}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-xs ${accentTheme.borderClass} ${accentTheme.softBgClass} text-foreground`}
                  >
                    {matchedLang ? (
                      <LanguageIcon language={matchedLang} size={14} />
                    ) : null}
                    <span>{skill}</span>
                  </span>
                );
              })}
            </div>
          ) : null}
        </div>

        {/* Métricas integradas e Gamificação */}
        <div className="mt-5 grid grid-cols-2 divide-y divide-border sm:grid-cols-6 sm:divide-x sm:divide-y-0">
          <div className="px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-muted">XP total</p>
            <p className="mt-0.5 font-mono text-lg font-bold text-foreground">
              {xpTotal}
            </p>
          </div>
          <div className="px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-muted">Sequência</p>
            <p className="mt-0.5 font-mono text-lg font-bold text-foreground">
              {currentStreak}d
            </p>
          </div>
          <div className="px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-muted">
              Projetos salvos
            </p>
            <p className="mt-0.5 text-lg font-bold text-foreground">
              {projects.length}
            </p>
          </div>
          <div className="px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-muted">
              Linguagens usadas
            </p>
            <div className="mt-0.5 flex items-center gap-2">
              <p className="text-lg font-bold text-foreground">
                {breakdown.length}
              </p>
              {breakdown.length > 0 ? (
                <div className="flex items-center -space-x-1">
                  {breakdown.slice(0, 4).map((item) => (
                    <LanguageIcon
                      key={item.language}
                      language={item.language}
                      size={16}
                      className="rounded-sm ring-1 ring-surface"
                    />
                  ))}
                </div>
              ) : null}
            </div>
          </div>
          <div className="px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-muted">
              Portfólio público
            </p>
            <p className="mt-0.5 text-lg font-bold text-foreground">
              {publicCount}
            </p>
          </div>
          <div className="px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-muted">Fixados</p>
            <p className="mt-0.5 text-lg font-bold text-foreground">
              {pinnedCount}
            </p>
          </div>
        </div>

        {badges.length > 0 ? (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {badges.map((badgeId) => {
              const meta = getBadgeMeta(badgeId);
              return (
                <span
                  key={badgeId}
                  title={meta.description}
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${meta.toneClass}`}
                >
                  {meta.label}
                </span>
              );
            })}
          </div>
        ) : null}

        {breakdown.length > 0 ? (
          <div className="mt-4 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-foreground">
                Linguagens dos seus projetos
              </span>
              <span className="text-muted">
                {projects.length}{" "}
                {projects.length === 1 ? "projeto" : "projetos"}
              </span>
            </div>

            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-surface-muted">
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

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-0.5 text-xs">
              {breakdown.map((item) => (
                <div
                  key={item.language}
                  className="inline-flex items-center gap-1.5 text-muted"
                >
                  <LanguageIcon language={item.language} size={14} />
                  <span className="font-medium text-foreground">
                    {item.meta.label}
                  </span>
                  <span>
                    {item.percent}% ({item.count})
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : null}
        </div>
      </div>
    </section>
  );
}
