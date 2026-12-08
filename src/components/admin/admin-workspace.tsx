"use client";

import Link from "next/link";
import { useState } from "react";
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

type AdminTabId =
  | "badges"
  | "admins"
  | "reports"
  | "moderation"
  | "announcements"
  | "lessons"
  | "ai"
  | "health";

const TAB_CLASS = (active: boolean) =>
  `rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors sm:text-sm ${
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

  const effectiveTab: AdminTabId =
    activeTab === "admins" && !canManageAdmins ? "badges" : activeTab;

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
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-2xl font-semibold tracking-[-0.025em] text-[var(--text-primary)]">
              Painel Administrador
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
          <p className="text-sm text-[var(--text-secondary)]">
            Gerencie emblemas da comunidade
            {canManageAdmins ? " e permissões de administradores." : "."}
          </p>
        </div>

        <nav
          aria-label="Abas do painel administrador"
          className="inline-flex max-w-full flex-wrap rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1"
        >
          <button
            type="button"
            onClick={() => setActiveTab("badges")}
            aria-current={effectiveTab === "badges" ? "page" : undefined}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors sm:text-sm ${
              effectiveTab === "badges"
                ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            Emblemas
          </button>

          {canManageAdmins ? (
            <button
              type="button"
              onClick={() => setActiveTab("admins")}
              aria-current={effectiveTab === "admins" ? "page" : undefined}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors sm:text-sm ${
                effectiveTab === "admins"
                  ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              Administradores
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => setActiveTab("reports")}
            aria-current={effectiveTab === "reports" ? "page" : undefined}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors sm:text-sm ${
              effectiveTab === "reports"
                ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            Denúncias
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("moderation")}
            aria-current={effectiveTab === "moderation" ? "page" : undefined}
            className={TAB_CLASS(effectiveTab === "moderation")}
          >
            Moderação
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("announcements")}
            aria-current={effectiveTab === "announcements" ? "page" : undefined}
            className={TAB_CLASS(effectiveTab === "announcements")}
          >
            Avisos
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("lessons")}
            aria-current={effectiveTab === "lessons" ? "page" : undefined}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors sm:text-sm ${
              effectiveTab === "lessons"
                ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            Lições
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("ai")}
            aria-current={effectiveTab === "ai" ? "page" : undefined}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors sm:text-sm ${
              effectiveTab === "ai"
                ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            IA
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("health")}
            aria-current={effectiveTab === "health" ? "page" : undefined}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors sm:text-sm ${
              effectiveTab === "health"
                ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            Saúde
          </button>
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
