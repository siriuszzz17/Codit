"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/modules/auth/auth-provider";
import { useI18n } from "@/modules/i18n/i18n-provider";
import { resolveAvatarSrc } from "@/modules/profiles/profile-media-service";
import { isAllowedAvatarPath } from "@/modules/profiles/profile-themes";

const SETTINGS_HREF = "/conta#security";

/** Engrenagem das configurações, separada do link para o perfil. */
export function SettingsLink({ className }: { className: string }) {
  const { t } = useI18n();
  return (
    <Link
      href={SETTINGS_HREF}
      aria-label={t("auth.settings")}
      title={t("auth.settings")}
      className={className}
      onClick={(event) => {
        // Já em /conta o router não dispara hashchange: troca a seção aqui.
        if (window.location.pathname.replace(/\/$/, "") === "/conta") {
          event.preventDefault();
          window.history.replaceState(window.history.state, "", SETTINGS_HREF);
          window.dispatchEvent(new Event("hashchange"));
        }
      }}
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.6-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.6-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.6V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.6 1h.1a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.6 1Z" />
      </svg>
    </Link>
  );
}

function resolveDisplayLabel(
  username: string | undefined,
  fullName: string | undefined,
  email: string | undefined,
  fallbackLabel: string,
): string {
  const cleanHandle = username?.trim().replace(/^@+/, "");
  if (cleanHandle) {
    return `@${cleanHandle}`;
  }

  const trimmedName = fullName?.trim();
  if (trimmedName) {
    const firstWord = trimmedName.split(/\s+/)[0];
    if (firstWord) {
      return firstWord;
    }
  }

  const emailPrefix = email?.split("@")[0]?.trim();
  return emailPrefix || fallbackLabel;
}

export function AuthHeaderControls({
  variant = "sidebar",
}: {
  variant?: "sidebar" | "mobile-icon";
}) {
  const { user, profile, isLoading, signOut } = useAuth();
  const { t } = useI18n();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null);
  // Na própria tela de login, "Entrar" e "Criar conta" repetiriam o formulário (UX-12).
  const onAuthRoute = usePathname()?.startsWith("/auth") ?? false;

  async function handleSignOut() {
    setIsSigningOut(true);
    try {
      await signOut();
    } finally {
      setIsSigningOut(false);
    }
  }

  if (!user && onAuthRoute) {
    return null;
  }

  if (isLoading) {
    return (
      <div
        aria-hidden="true"
        className={
          variant === "mobile-icon"
            ? "h-8 w-8 animate-pulse rounded-md bg-[var(--bg-elevated)]"
            : "h-9 w-full animate-pulse rounded-md bg-[var(--bg-elevated)]"
        }
      />
    );
  }

  if (user) {
    const label = resolveDisplayLabel(
      profile?.username,
      profile?.full_name ??
        (user.user_metadata?.full_name as string | undefined),
      user.email,
      t("auth.myAccount"),
    );
    const avatarUrl = resolveAvatarSrc(profile);
    const isPixelAvatar =
      Boolean(avatarUrl) && isAllowedAvatarPath(avatarUrl ?? "");
    const showAvatar = Boolean(avatarUrl) && failedAvatarUrl !== avatarUrl;
    const profileHref = profile?.username
      ? `/comunidade/perfil?u=${encodeURIComponent(profile.username)}`
      : `/comunidade/perfil?id=${encodeURIComponent(user.id)}`;

    if (variant === "mobile-icon") {
      return (
        <>
        <SettingsLink className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]" />
        <Link
          href={profileHref}
          title={t("auth.profileTooltip", { label })}
          aria-label={t("auth.openProfile", { label })}
          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
        >
          {showAvatar && avatarUrl ? (
            <Image
              src={avatarUrl}
              alt=""
              width={22}
              height={22}
              unoptimized
              onError={() => setFailedAvatarUrl(avatarUrl)}
              className={`h-[22px] w-[22px] rounded-full border border-[var(--border-subtle)] ${
                isPixelAvatar
                  ? "codit-code-surface bg-[var(--bg-code)] object-contain p-0.5"
                  : "object-cover"
              }`}
              style={isPixelAvatar ? { imageRendering: "pixelated" } : undefined}
            />
          ) : (
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="8" r="4" />
              <path d="M20 21a8 8 0 0 0-16 0" />
            </svg>
          )}
        </Link>
        </>
      );
    }

    return (
      <div className="flex items-center gap-1">
        <Link
          href={profileHref}
          title={t("auth.goToProfile")}
          className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-md px-2.5 text-xs text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
        >
          {showAvatar && avatarUrl ? (
            <Image
              src={avatarUrl}
              alt=""
              width={20}
              height={20}
              unoptimized
              onError={() => setFailedAvatarUrl(avatarUrl)}
              className={`h-5 w-5 shrink-0 rounded-full border border-[var(--border-subtle)] ${
                isPixelAvatar
                  ? "codit-code-surface bg-[var(--bg-code)] object-contain p-0.5"
                  : "object-cover"
              }`}
              style={isPixelAvatar ? { imageRendering: "pixelated" } : undefined}
            />
          ) : (
            <span
              aria-hidden="true"
              className="inline-flex h-2 w-2 shrink-0 rounded-full bg-[var(--accent-primary)]"
            />
          )}
          <span className="truncate font-mono text-[12px] tracking-tight text-[var(--text-primary)]">
            {label}
          </span>
        </Link>
        <SettingsLink className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]" />
        <button
          type="button"
          onClick={() => void handleSignOut()}
          disabled={isSigningOut}
          aria-label={isSigningOut ? t("auth.signingOut") : t("auth.signOut")}
          title={t("auth.signOut")}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <polyline points="16 17 21 12 16 7" />
            <line x1="21" y1="12" x2="9" y2="12" />
          </svg>
        </button>
      </div>
    );
  }

  if (variant === "mobile-icon") {
    return (
      <Link
        href="/auth"
        aria-label={t("auth.signIn")}
        title={t("auth.signIn")}
        className="inline-flex h-8 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)]"
      >
        {t("auth.signIn")}
      </Link>
    );
  }

  return (
    <div className="flex items-center gap-1.5 pt-1">
      <Link
        href="/auth"
        className="inline-flex h-9 flex-1 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)]"
      >
        {t("auth.signIn")}
      </Link>
      <Link
        href="/auth?mode=signup"
        className="inline-flex h-9 flex-1 items-center justify-center rounded-md bg-[var(--accent-primary)] px-2.5 text-xs font-semibold text-[var(--accent-primary-fg)] transition-colors hover:bg-[var(--accent-primary-hover)]"
      >
        {t("auth.signUp")}
      </Link>
    </div>
  );
}
