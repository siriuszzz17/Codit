"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AdminAiTab } from "@/components/admin/admin-ai-tab";
import { AdminAnnouncementsTab } from "@/components/admin/admin-announcements-tab";
import { AdminModerationTab } from "@/components/admin/admin-moderation-tab";
import { AdminHealthTab } from "@/components/admin/admin-health-tab";
import { AdminBadgesTab } from "@/components/admin/admin-badges-tab";
import { AdminLessonsTab } from "@/components/admin/admin-lessons-tab";
import { AdminReportsTab } from "@/components/admin/admin-reports-tab";
import { AdminRolesTab } from "@/components/admin/admin-roles-tab";
import { useAuth } from "@/modules/auth/auth-provider";
import { getRoleDisplayLabel } from "@/modules/auth/role-guards";
import type { TranslationKey } from "@/modules/i18n/dictionaries/pt-br";
import { useI18n } from "@/modules/i18n/i18n-provider";

type AdminTabId =
  | "badges"
  | "admins"
  | "reports"
  | "moderation"
  | "announcements"
  | "lessons"
  | "ai"
  | "health";

const TAB_ORDER: AdminTabId[] = [
  "badges",
  "admins",
  "reports",
  "moderation",
  "announcements",
  "lessons",
  "ai",
  "health",
];

const TAB_LABEL_KEYS: Record<AdminTabId, TranslationKey> = {
  badges: "admin.tab.badges",
  admins: "admin.tab.admins",
  reports: "admin.tab.reports",
  moderation: "admin.tab.moderation",
  announcements: "admin.tab.announcements",
  lessons: "admin.tab.lessons",
  ai: "admin.tab.ai",
  health: "admin.tab.health",
};

const TAB_CLASS = (active: boolean) =>
  `shrink-0 whitespace-nowrap rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors sm:text-sm ${
    active
      ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
  }`;

export function AdminWorkspace() {
  const {
    user,
    profile,
    isAdmin,
    isFounder,
    canManageAdmins,
    isLoading,
    isConfigured,
    refreshProfile,
  } = useAuth();
  const [activeTab, setActiveTab] = useState<AdminTabId>("badges");
  const { t } = useI18n();
  const activeTabRef = useRef<HTMLButtonElement | null>(null);

  const effectiveTab: AdminTabId =
    activeTab === "admins" && !canManageAdmins ? "badges" : activeTab;
  const visibleTabs = TAB_ORDER.filter((tab) => tab !== "admins" || canManageAdmins);

  // A aba escolhida fica sempre visível na linha rolável.
  useEffect(() => {
    activeTabRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [effectiveTab]);

  if (!isConfigured) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center">
          <h1 className="font-display text-lg font-semibold text-[var(--text-primary)]">
            Supabase não configurado
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Configure as variáveis de ambiente do Supabase para acessar o painel
            administrativo.
          </p>
        </div>
      </main>
    );
  }

  if (isLoading) {
    return (
      <main className="mx-auto max-w-6xl space-y-4 px-4 py-8 sm:px-6">
        <div className="h-8 w-56 animate-pulse rounded-md bg-[var(--bg-elevated)]" />
        <div className="h-48 animate-pulse rounded-lg bg-[var(--bg-elevated)]" />
      </main>
    );
  }

  if (!user) {
    return (
      <main className="mx-auto max-w-xl px-4 py-12 sm:px-6">
        <div className="space-y-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center">
          <h1 className="font-display text-xl font-semibold text-[var(--text-primary)]">
            Entre para continuar
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            O Painel Administrador exige autenticação com conta autorizada.
          </p>
          <Link
            href="/auth"
            className="inline-flex min-h-10 items-center justify-center rounded-md bg-[var(--accent-primary)] px-4 py-2 text-sm font-semibold text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90"
          >
            Ir para login
          </Link>
        </div>
      </main>
    );
  }

  if (!isAdmin) {
    return (
      <main className="mx-auto max-w-xl px-4 py-12 sm:px-6">
        <div className="space-y-4 rounded-lg border border-[var(--status-error)]/30 bg-[var(--bg-surface)] p-6 text-center">
          <h1 className="font-display text-xl font-semibold text-[var(--text-primary)]">
            Acesso restrito
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Esta área é exclusiva para administradores e para o fundador do
            Codit.
          </p>
          <Link
            href="/"
            className="inline-flex min-h-10 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
          >
            Voltar ao início
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <header className="space-y-4 border-b border-[var(--border-subtle)] pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-xl font-semibold tracking-[-0.025em] text-[var(--text-primary)] sm:text-2xl">
              {t("admin.title")}
            </h1>
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                isFounder
                  ? "border-[var(--status-warning)]/40 bg-[var(--status-warning)]/10 text-[var(--status-warning)]"
                  : "border-[var(--accent-primary)]/40 bg-[var(--accent-soft)] text-[var(--accent-primary)]"
              }`}
            >
              {getRoleDisplayLabel(profile?.role)}
            </span>
          </div>
          <p className="text-sm text-[var(--text-secondary)]">{t("admin.subtitle")}</p>
        </div>

        {/* Uma linha só, com rolagem lateral no celular (8 abas não cabem em 360 px). */}
        <nav
          aria-label={t("admin.tabsLabel")}
          className="codit-scroll-row -mx-4 px-4 sm:mx-0 sm:px-0"
        >
          <div className="inline-flex gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
            {visibleTabs.map((tab) => {
              const active = effectiveTab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  ref={active ? activeTabRef : undefined}
                  onClick={() => setActiveTab(tab)}
                  aria-current={active ? "page" : undefined}
                  className={TAB_CLASS(active)}
                >
                  {t(TAB_LABEL_KEYS[tab])}
                </button>
              );
            })}
          </div>
        </nav>
      </header>

      {effectiveTab === "health" ? (
        <AdminHealthTab />
      ) : effectiveTab === "ai" ? (
        <AdminAiTab isFounder={isFounder} />
      ) : effectiveTab === "reports" ? (
        <AdminReportsTab />
      ) : effectiveTab === "moderation" ? (
        <AdminModerationTab isFounder={isFounder} />
      ) : effectiveTab === "announcements" ? (
        <AdminAnnouncementsTab />
      ) : effectiveTab === "lessons" ? (
        <AdminLessonsTab />
      ) : effectiveTab === "badges" ? (
        <AdminBadgesTab
          actorId={user.id}
          isFounder={isFounder}
          onOwnBadgesChanged={async () => {
            await refreshProfile();
          }}
        />
      ) : canManageAdmins ? (
        <AdminRolesTab />
      ) : null}
    </main>
  );
}
