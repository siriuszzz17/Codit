"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { BadgeList } from "@/components/social/badge-list";
import { UserAvatar } from "@/components/social/user-avatar";
import { emitAppToast } from "@/lib/app-toast";
import { getSupabaseClient } from "@/lib/supabase/client";
import type { AdminListedUserRow } from "@/lib/supabase/database.types";
import {
  listAdminUsers,
  setUserAdminRole,
} from "@/modules/admin/admin-service";
import { getRoleDisplayLabel } from "@/modules/auth/role-guards";

export function AdminRolesTab() {
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<AdminListedUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mutatingUserId, setMutatingUserId] = useState<string | null>(null);

  const loadUsers = useCallback(async (searchText: string) => {
    const client = getSupabaseClient();
    if (!client) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const rows = await listAdminUsers(searchText, 50, client);
      setUsers(rows);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível carregar os usuários.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadUsers(query);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [loadUsers, query]);

  const currentStaff = useMemo(
    () => users.filter((u) => u.role === "founder" || u.role === "admin"),
    [users],
  );

  const candidateUsers = useMemo(
    () => users.filter((u) => u.role !== "founder" && u.role !== "admin"),
    [users],
  );

  async function handleRoleChange(
    target: AdminListedUserRow,
    makeAdmin: boolean,
  ) {
    if (target.role === "founder") {
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      return;
    }

    setMutatingUserId(target.id);
    try {
      const updated = await setUserAdminRole(target.id, makeAdmin, client);
      setUsers((prev) =>
        prev.map((item) =>
          item.id === updated.id ? { ...item, role: updated.role } : item,
        ),
      );
      emitAppToast({
        tone: "success",
        title: makeAdmin ? "Administrador adicionado" : "Permissão revogada",
        detail: makeAdmin
          ? `@${updated.username} agora possui acesso administrativo.`
          : `@${updated.username} voltou para o papel de estudante.`,
      });
    } catch (err) {
      emitAppToast({
        tone: "error",
        title: "Falha ao alterar permissão",
        detail:
          err instanceof Error
            ? err.message
            : "Não foi possível atualizar o papel do usuário.",
      });
    } finally {
      setMutatingUserId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <div>
          <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
            Controle exclusivo do Fundador
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Promova ou remova administradores por @usuário, nome ou e-mail. A
            conta do fundador é protegida e imutável.
          </p>
        </div>

        <div className="w-full sm:w-72">
          <label htmlFor="admin-role-search" className="sr-only">
            Buscar usuário para gerenciar papel
          </label>
          <input
            id="admin-role-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar por @usuário, nome ou e-mail..."
            className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
          />
        </div>
      </div>

      {error ? (
        <p className="rounded-md border border-[var(--status-error)]/40 bg-[var(--status-error)]/10 p-3 text-xs text-[var(--status-error)]">
          {error}
        </p>
      ) : loading ? (
        <div className="space-y-2">
          {[1, 2, 3].map((item) => (
            <div
              key={item}
              className="h-16 animate-pulse rounded-md bg-[var(--bg-elevated)]"
            />
          ))}
        </div>
      ) : (
        <>
          {/* Equipe atual */}
          <section className="space-y-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5">
            <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
              Equipe atual ({currentStaff.length})
            </h3>
            {currentStaff.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                Nenhum administrador encontrado para o filtro atual.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)]">
                {currentStaff.map((member) => {
                  const isFounderRow = member.role === "founder";
                  return (
                    <div
                      key={member.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-1 last:pb-1"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <UserAvatar
                          name={member.full_name}
                          username={member.username}
                          avatarUrl={member.avatar_url}
                          avatarPath={member.avatar_path}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                              {member.full_name}
                            </span>
                            <span className="font-mono text-xs text-[var(--text-muted)]">
                              @{member.username}
                            </span>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                                isFounderRow
                                  ? "border-[var(--status-warning)]/40 bg-[var(--status-warning)]/10 text-[var(--status-warning)]"
                                  : "border-[var(--accent-primary)]/40 bg-[var(--accent-soft)] text-[var(--accent-primary)]"
                              }`}
                            >
                              {getRoleDisplayLabel(member.role)}
                            </span>
                            <BadgeList badges={member.discord_badges} size="xs" />
                          </div>
                          {member.email ? (
                            <p className="truncate font-mono text-[11px] text-[var(--text-muted)]">
                              {member.email}
                            </p>
                          ) : null}
                        </div>
                      </div>

                      {isFounderRow ? (
                        <span className="rounded-md border border-[var(--status-warning)]/30 bg-[var(--status-warning)]/10 px-2.5 py-1 text-xs font-medium text-[var(--status-warning)]">
                          Papel imutável
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={mutatingUserId === member.id}
                          onClick={() => void handleRoleChange(member, false)}
                          className="rounded-md border border-[var(--status-error)]/40 px-3 py-1.5 text-xs font-medium text-[var(--status-error)] transition-colors hover:bg-[var(--status-error)]/10 disabled:opacity-60"
                        >
                          {mutatingUserId === member.id
                            ? "Removendo..."
                            : "Remover admin"}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Outros usuários elegíveis */}
          <section className="space-y-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5">
            <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
              Promover usuário a administrador ({candidateUsers.length})
            </h3>
            {candidateUsers.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                Nenhum estudante encontrado para o filtro atual.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)]">
                {candidateUsers.map((candidate) => (
                  <div
                    key={candidate.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-1 last:pb-1"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <UserAvatar
                        name={candidate.full_name}
                        username={candidate.username}
                        avatarUrl={candidate.avatar_url}
                        avatarPath={candidate.avatar_path}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                            {candidate.full_name}
                          </span>
                          <span className="font-mono text-xs text-[var(--text-muted)]">
                            @{candidate.username}
                          </span>
                          <BadgeList
                            badges={candidate.discord_badges}
                            size="xs"
                          />
                        </div>
                        {candidate.email ? (
                          <p className="truncate font-mono text-[11px] text-[var(--text-muted)]">
                            {candidate.email}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={mutatingUserId === candidate.id}
                      onClick={() => void handleRoleChange(candidate, true)}
                      className="rounded-md bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90 disabled:opacity-60"
                    >
                      {mutatingUserId === candidate.id
                        ? "Promovendo..."
                        : "Tornar admin"}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
