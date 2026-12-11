"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BadgeGlyph, BadgeList } from "@/components/social/badge-list";
import { UserAvatar } from "@/components/social/user-avatar";
import { emitAppToast } from "@/lib/app-toast";
import { AdminBadgeRuleEditor } from "@/components/admin/admin-badge-rule-editor";
import { getSupabaseClient } from "@/lib/supabase/client";
import type {
  AdminListedUserRow,
  BadgeIconKey,
  BadgeRow,
  PublicDiscordBadge,
} from "@/lib/supabase/database.types";
import {
  BADGE_COLOR_PRESETS,
  BADGE_ICON_KEYS,
  BADGE_ICON_LABELS,
  slugifyBadgeName,
} from "@/modules/admin/admin-schemas";
import {
  assignBadgeToUser,
  createBadge,
  deleteBadge,
  listAdminUsers,
  listBadges,
  removeBadgeFromUser,
  updateBadge,
  uploadBadgeIcon,
} from "@/modules/admin/admin-service";
import { getRoleDisplayLabel } from "@/modules/auth/role-guards";

interface AdminBadgesTabProps {
  actorId: string;
  isFounder: boolean;
  onOwnBadgesChanged?: () => Promise<void>;
}

interface BadgeFormState {
  name: string;
  slug: string;
  description: string;
  color: string;
  iconKey: BadgeIconKey;
  iconUrl: string;
  sortOrder: string;
}

const EMPTY_FORM: BadgeFormState = {
  name: "",
  slug: "",
  description: "",
  color: "#7c3aed",
  iconKey: "sparkles",
  iconUrl: "",
  sortOrder: "100",
};

function badgeRowToForm(badge: BadgeRow): BadgeFormState {
  return {
    name: badge.name,
    slug: badge.slug,
    description: badge.description,
    color: badge.color,
    iconKey: badge.icon_key,
    iconUrl: badge.icon_url ?? "",
    sortOrder: String(badge.sort_order),
  };
}

export function AdminBadgesTab({
  actorId,
  isFounder,
  onOwnBadgesChanged,
}: AdminBadgesTabProps) {
  const [badges, setBadges] = useState<BadgeRow[]>([]);
  const [loadingBadges, setLoadingBadges] = useState(true);
  const [badgesError, setBadgesError] = useState<string | null>(null);

  const [editingBadge, setEditingBadge] = useState<BadgeRow | null>(null);
  const [slugTouched, setSlugTouched] = useState(false);
  const [form, setForm] = useState<BadgeFormState>(EMPTY_FORM);
  const [savingBadge, setSavingBadge] = useState(false);
  const [uploadingIcon, setUploadingIcon] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [userQuery, setUserQuery] = useState("");
  const [users, setUsers] = useState<AdminListedUserRow[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [mutatingAssignmentKey, setMutatingAssignmentKey] = useState<
    string | null
  >(null);

  const loadBadges = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client) {
      setLoadingBadges(false);
      return;
    }
    setLoadingBadges(true);
    setBadgesError(null);
    try {
      const rows = await listBadges(client);
      setBadges(rows);
    } catch (error) {
      setBadgesError(
        error instanceof Error
          ? error.message
          : "Não foi possível carregar os emblemas.",
      );
    } finally {
      setLoadingBadges(false);
    }
  }, []);

  const loadUsers = useCallback(async (queryText: string) => {
    const client = getSupabaseClient();
    if (!client) {
      setLoadingUsers(false);
      return;
    }
    setLoadingUsers(true);
    setUsersError(null);
    try {
      const rows = await listAdminUsers(queryText, 25, client);
      setUsers(rows);
    } catch (error) {
      setUsersError(
        error instanceof Error
          ? error.message
          : "Não foi possível listar usuários.",
      );
    } finally {
      setLoadingUsers(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const client = getSupabaseClient();
    if (!client) {
      return;
    }

    async function fetchInitialBadges() {
      try {
        const rows = await listBadges(client!);
        if (!cancelled) {
          setBadges(rows);
          setBadgesError(null);
        }
      } catch (error) {
        if (!cancelled) {
          setBadgesError(
            error instanceof Error
              ? error.message
              : "Não foi possível carregar os emblemas.",
          );
        }
      } finally {
        if (!cancelled) {
          setLoadingBadges(false);
        }
      }
    }

    void fetchInitialBadges();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadUsers(userQuery);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [loadUsers, userQuery]);

  const previewBadge = useMemo<PublicDiscordBadge>(
    () => ({
      id: editingBadge?.id ?? "preview",
      slug: form.slug.trim() || "novo-emblema",
      name: form.name.trim() || "Prévia do emblema",
      description: form.description.trim() || "Descrição exibida no tooltip",
      color: /^#[0-9A-Fa-f]{6}$/.test(form.color.trim())
        ? form.color.trim()
        : "#7c3aed",
      icon_key: form.iconKey,
      icon_url: form.iconUrl.trim() || null,
      is_system: editingBadge?.is_system ?? false,
      is_founder_exclusive: editingBadge?.is_founder_exclusive ?? false,
    }),
    [editingBadge, form],
  );

  function resetForm() {
    setEditingBadge(null);
    setSlugTouched(false);
    setForm(EMPTY_FORM);
  }

  function handleStartEdit(badge: BadgeRow) {
    setEditingBadge(badge);
    setSlugTouched(true);
    setForm(badgeRowToForm(badge));
    setConfirmDeleteId(null);
  }

  async function handleIconFileChange(
    event: React.ChangeEvent<HTMLInputElement>,
  ) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      return;
    }

    setUploadingIcon(true);
    try {
      const publicUrl = await uploadBadgeIcon(
        file,
        form.slug || form.name || "badge",
        client,
      );
      setForm((prev) => ({ ...prev, iconUrl: publicUrl }));
      emitAppToast({
        tone: "success",
        title: "Ícone enviado",
        detail: "A imagem foi salva no bucket badge-media.",
      });
    } catch (error) {
      emitAppToast({
        tone: "error",
        title: "Falha no upload",
        detail:
          error instanceof Error
            ? error.message
            : "Não foi possível enviar o ícone.",
      });
    } finally {
      setUploadingIcon(false);
    }
  }

  async function handleSubmitBadge(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const client = getSupabaseClient();
    if (!client) {
      return;
    }

    const parsedOrder = Number.parseInt(form.sortOrder, 10);
    const payload = {
      name: form.name,
      slug: editingBadge?.is_founder_exclusive ? editingBadge.slug : form.slug,
      description: form.description,
      color: form.color,
      iconKey: form.iconKey,
      iconUrl: form.iconUrl.trim() || null,
      sortOrder: Number.isFinite(parsedOrder) ? parsedOrder : 100,
    };

    setSavingBadge(true);
    try {
      if (editingBadge) {
        const updated = await updateBadge(
          editingBadge.id,
          payload,
          { isFounderExclusive: editingBadge.is_founder_exclusive },
          client,
        );
        setBadges((prev) =>
          prev
            .map((item) => (item.id === updated.id ? updated : item))
            .sort((a, b) => a.sort_order - b.sort_order),
        );
        emitAppToast({
          tone: "success",
          title: "Emblema atualizado",
          detail: `Alterações em "${updated.name}" salvas.`,
        });
        resetForm();
      } else {
        const created = await createBadge(payload, actorId, client);
        setBadges((prev) =>
          [...prev, created].sort((a, b) => a.sort_order - b.sort_order),
        );
        emitAppToast({
          tone: "success",
          title: "Emblema criado",
          detail: `"${created.name}" já pode ser atribuído aos usuários.`,
        });
        resetForm();
      }
      await loadUsers(userQuery);
      await onOwnBadgesChanged?.();
    } catch (error) {
      emitAppToast({
        tone: "error",
        title: "Erro ao salvar emblema",
        detail:
          error instanceof Error
            ? error.message
            : "Verifique os campos informados.",
      });
    } finally {
      setSavingBadge(false);
    }
  }

  async function handleConfirmDelete(badge: BadgeRow) {
    const client = getSupabaseClient();
    if (!client) {
      return;
    }

    setDeletingId(badge.id);
    try {
      await deleteBadge(badge.id, client);
      setBadges((prev) => prev.filter((item) => item.id !== badge.id));
      if (editingBadge?.id === badge.id) {
        resetForm();
      }
      setConfirmDeleteId(null);
      emitAppToast({
        tone: "success",
        title: "Emblema excluído",
        detail: `"${badge.name}" foi removido.`,
      });
      await loadUsers(userQuery);
      await onOwnBadgesChanged?.();
    } catch (error) {
      emitAppToast({
        tone: "error",
        title: "Erro ao excluir emblema",
        detail:
          error instanceof Error
            ? error.message
            : "Não foi possível excluir o emblema.",
      });
    } finally {
      setDeletingId(null);
    }
  }

  async function handleToggleUserBadge(
    targetUser: AdminListedUserRow,
    badge: BadgeRow,
    currentlyAssigned: boolean,
  ) {
    const client = getSupabaseClient();
    if (!client) {
      return;
    }

    const opKey = `${targetUser.id}:${badge.id}`;
    setMutatingAssignmentKey(opKey);
    try {
      if (currentlyAssigned) {
        await removeBadgeFromUser(targetUser.id, badge.id, client);
        emitAppToast({
          tone: "success",
          title: "Emblema removido",
          detail: `"${badge.name}" removido de @${targetUser.username}.`,
        });
      } else {
        await assignBadgeToUser(targetUser.id, badge.id, actorId, client);
        emitAppToast({
          tone: "success",
          title: "Emblema atribuído",
          detail: `"${badge.name}" concedido a @${targetUser.username}.`,
        });
      }
      await loadUsers(userQuery);
      if (targetUser.id === actorId) {
        await onOwnBadgesChanged?.();
      }
    } catch (error) {
      emitAppToast({
        tone: "error",
        title: "Falha na atribuição",
        detail:
          error instanceof Error
            ? error.message
            : "Não foi possível atualizar os emblemas do usuário.",
      });
    } finally {
      setMutatingAssignmentKey(null);
    }
  }

  return (
    <div className="space-y-8">
      {/* Seção 1: Cadastro e catálogo de emblemas */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
        <form
          onSubmit={handleSubmitBadge}
          className="space-y-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
              {editingBadge ? `Editar "${editingBadge.name}"` : "Novo emblema"}
            </h2>
            {editingBadge ? (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                Cancelar edição
              </button>
            ) : null}
          </div>

          <div className="flex items-center justify-between gap-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 px-3 py-2">
            <span className="text-xs text-[var(--text-secondary)]">
              Prévia no perfil
            </span>
            <BadgeList badges={[previewBadge]} size="md" />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="badge-name"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Nome
            </label>
            <input
              id="badge-name"
              type="text"
              required
              minLength={2}
              maxLength={48}
              value={form.name}
              onChange={(event) => {
                const nextName = event.target.value;
                setForm((prev) => ({
                  ...prev,
                  name: nextName,
                  slug:
                    !editingBadge && !slugTouched
                      ? slugifyBadgeName(nextName)
                      : prev.slug,
                }));
              }}
              placeholder="Ex.: Colaborador Destaque"
              className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_96px]">
            <div className="space-y-1">
              <label
                htmlFor="badge-slug"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Slug
              </label>
              <input
                id="badge-slug"
                type="text"
                required
                minLength={3}
                maxLength={40}
                disabled={Boolean(editingBadge?.is_founder_exclusive)}
                value={form.slug}
                onChange={(event) => {
                  setSlugTouched(true);
                  setForm((prev) => ({
                    ...prev,
                    slug: event.target.value.toLowerCase(),
                  }));
                }}
                placeholder="colaborador-destaque"
                className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none disabled:opacity-60"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="badge-sort-order"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Ordem
              </label>
              <input
                id="badge-sort-order"
                type="number"
                min={0}
                max={9999}
                value={form.sortOrder}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, sortOrder: event.target.value }))
                }
                className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="badge-description"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Descrição (tooltip)
            </label>
            <textarea
              id="badge-description"
              rows={2}
              required
              minLength={2}
              maxLength={160}
              value={form.description}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, description: event.target.value }))
              }
              placeholder="Texto curto exibido ao passar o mouse ou tocar no ícone."
              className="w-full resize-none rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="badge-color"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Cor de destaque
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="color"
                aria-label="Seletor de cor do emblema"
                value={
                  /^#[0-9A-Fa-f]{6}$/.test(form.color) ? form.color : "#7c3aed"
                }
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, color: event.target.value }))
                }
                className="h-9 w-10 cursor-pointer rounded-md border border-[var(--border-subtle)] bg-transparent p-0.5"
              />
              <input
                id="badge-color"
                type="text"
                required
                value={form.color}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, color: event.target.value }))
                }
                placeholder="#7c3aed"
                className="w-28 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-2 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
              <div className="flex flex-wrap items-center gap-1">
                {BADGE_COLOR_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, color: preset }))}
                    aria-label={`Cor ${preset}`}
                    className={`h-6 w-6 rounded-full border transition-transform hover:scale-110 ${
                      form.color.toLowerCase() === preset.toLowerCase()
                        ? "border-[var(--text-primary)] ring-2 ring-[var(--accent-primary)]/40"
                        : "border-[var(--border-subtle)]"
                    }`}
                    style={{ backgroundColor: preset }}
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[var(--text-secondary)]">
              Ícone padrão
            </span>
            <div className="grid grid-cols-5 gap-1.5">
              {BADGE_ICON_KEYS.map((key) => {
                const selected = form.iconKey === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, iconKey: key }))}
                    title={BADGE_ICON_LABELS[key]}
                    aria-label={BADGE_ICON_LABELS[key]}
                    aria-pressed={selected}
                    className={`flex h-9 items-center justify-center rounded-md border transition-colors ${
                      selected
                        ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <BadgeGlyph iconKey={key} size={15} />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="badge-icon-url"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Imagem do ícone (upload ou URL permitida)
            </label>
            <div className="flex gap-2">
              <input
                id="badge-icon-url"
                type="text"
                value={form.iconUrl}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, iconUrl: event.target.value }))
                }
                placeholder="/icons/octopy.svg ou envie uma imagem"
                className="min-w-0 flex-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleIconFileChange}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingIcon}
                onClick={() => fileInputRef.current?.click()}
                className="shrink-0 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong,var(--border-subtle))] disabled:opacity-60"
              >
                {uploadingIcon ? "Enviando..." : "Enviar"}
              </button>
            </div>
            <p className="text-[11px] text-[var(--text-muted)]">
              Opcional. PNG, JPEG ou WebP até 512 KB. Se vazio, usa o ícone padrão.
            </p>
          </div>

          {editingBadge && !editingBadge.is_founder_exclusive ? (
            <AdminBadgeRuleEditor
              key={editingBadge.id}
              badgeId={editingBadge.id}
              initialRule={editingBadge.auto_rule}
              onSaved={(rule) => {
                setEditingBadge((prev) => (prev ? { ...prev, auto_rule: rule } : prev));
                setBadges((prev) =>
                  prev.map((item) =>
                    item.id === editingBadge.id ? { ...item, auto_rule: rule } : item,
                  ),
                );
              }}
            />
          ) : null}

          <button
            type="submit"
            disabled={savingBadge || uploadingIcon}
            className="inline-flex min-h-10 w-full items-center justify-center rounded-md bg-[var(--accent-primary)] px-4 py-2 text-sm font-semibold text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            {savingBadge
              ? "Salvando..."
              : editingBadge
                ? "Salvar alterações"
                : "Criar emblema"}
          </button>
        </form>

        {/* Catálogo de emblemas existentes */}
        <section className="space-y-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
              Catálogo de emblemas ({badges.length})
            </h2>
            <button
              type="button"
              onClick={() => void loadBadges()}
              className="rounded-md border border-[var(--border-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              Atualizar
            </button>
          </div>

          {badgesError ? (
            <p className="rounded-md border border-[var(--status-error)]/40 bg-[var(--status-error)]/10 p-3 text-xs text-[var(--status-error)]">
              {badgesError}
            </p>
          ) : loadingBadges ? (
            <div className="space-y-2">
              {[1, 2, 3].map((item) => (
                <div
                  key={item}
                  className="h-16 animate-pulse rounded-md bg-[var(--bg-elevated)]"
                />
              ))}
            </div>
          ) : badges.length === 0 ? (
            <p className="py-6 text-center text-sm text-[var(--text-muted)]">
              Nenhum emblema cadastrado ainda.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {badges.map((badge) => {
                const canEdit = !badge.is_founder_exclusive || isFounder;
                const canDelete =
                  !badge.is_system &&
                  !badge.is_founder_exclusive &&
                  badge.slug !== "founder";

                return (
                  <div
                    key={badge.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-1 last:pb-1"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <BadgeList badges={[badge]} size="md" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-[var(--text-primary)]">
                            {badge.name}
                          </span>
                          <span className="font-mono text-[11px] text-[var(--text-muted)]">
                            {badge.slug}
                          </span>
                          {badge.is_founder_exclusive ? (
                            <span className="rounded-full border border-[var(--status-warning)]/40 bg-[var(--status-warning)]/10 px-2 py-0.5 text-[11px] font-semibold text-[var(--status-warning)]">
                              Exclusivo Fundador
                            </span>
                          ) : badge.is_system ? (
                            <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                              Sistema
                            </span>
                          ) : null}
                        </div>
                        <p className="truncate text-xs text-[var(--text-secondary)]">
                          {badge.description}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {canEdit ? (
                        <button
                          type="button"
                          onClick={() => handleStartEdit(badge)}
                          className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
                        >
                          Editar
                        </button>
                      ) : null}

                      {canDelete ? (
                        confirmDeleteId === badge.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={deletingId === badge.id}
                              onClick={() => void handleConfirmDelete(badge)}
                              className="rounded-md bg-[var(--status-error)] px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-60"
                            >
                              {deletingId === badge.id
                                ? "Excluindo..."
                                : "Confirmar"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-md border border-[var(--border-subtle)] px-2 py-1 text-xs text-[var(--text-secondary)]"
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(badge.id)}
                            className="rounded-md border border-[var(--status-error)]/40 px-2.5 py-1 text-xs font-medium text-[var(--status-error)] hover:bg-[var(--status-error)]/10"
                          >
                            Excluir
                          </button>
                        )
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Seção 2: Atribuir e remover emblemas de usuários */}
      <section className="space-y-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
              Atribuir emblemas a usuários
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              {isFounder
                ? "Busque por @usuário, nome ou e-mail e clique nos emblemas para conceder ou remover."
                : "Busque por @usuário ou nome e clique nos emblemas para conceder ou remover."}
            </p>
          </div>
          <div className="w-full sm:w-72">
            <label htmlFor="admin-badge-user-search" className="sr-only">
              Buscar usuário
            </label>
            <input
              id="admin-badge-user-search"
              type="search"
              value={userQuery}
              onChange={(event) => setUserQuery(event.target.value)}
              placeholder={
                isFounder
                  ? "Buscar por @usuário, nome ou e-mail..."
                  : "Buscar por @usuário ou nome..."
              }
              className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>
        </div>

        {usersError ? (
          <p className="rounded-md border border-[var(--status-error)]/40 bg-[var(--status-error)]/10 p-3 text-xs text-[var(--status-error)]">
            {usersError}
          </p>
        ) : loadingUsers ? (
          <div className="space-y-2">
            {[1, 2, 3].map((item) => (
              <div
                key={item}
                className="h-20 animate-pulse rounded-md bg-[var(--bg-elevated)]"
              />
            ))}
          </div>
        ) : users.length === 0 ? (
          <p className="py-6 text-center text-sm text-[var(--text-muted)]">
            Nenhum usuário encontrado para essa busca.
          </p>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {users.map((targetUser) => {
              const assignedIds = new Set(
                targetUser.discord_badges.map((item) => item.id),
              );

              return (
                <div
                  key={targetUser.id}
                  className="space-y-3 py-4 first:pt-1 last:pb-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-3">
                      <UserAvatar
                        name={targetUser.full_name}
                        username={targetUser.username}
                        avatarUrl={targetUser.avatar_url}
                        avatarPath={targetUser.avatar_path}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                            {targetUser.full_name}
                          </span>
                          <span className="font-mono text-xs text-[var(--text-muted)]">
                            @{targetUser.username}
                          </span>
                          <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                            {getRoleDisplayLabel(targetUser.role)}
                          </span>
                        </div>
                        {targetUser.email ? (
                          <p className="truncate font-mono text-[11px] text-[var(--text-muted)]">
                            {targetUser.email}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <BadgeList badges={targetUser.discord_badges} size="sm" />
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pl-11">
                    {badges.map((badge) => {
                      const hasBadge = assignedIds.has(badge.id);
                      const isLockedFounderBadge = badge.is_founder_exclusive;
                      const disabled =
                        isLockedFounderBadge ||
                        mutatingAssignmentKey ===
                          `${targetUser.id}:${badge.id}`;

                      return (
                        <button
                          key={badge.id}
                          type="button"
                          disabled={disabled}
                          onClick={() =>
                            void handleToggleUserBadge(
                              targetUser,
                              badge,
                              hasBadge,
                            )
                          }
                          title={
                            isLockedFounderBadge
                              ? "Emblema exclusivo vinculado automaticamente ao fundador"
                              : hasBadge
                                ? `Remover "${badge.name}"`
                                : `Conceder "${badge.name}"`
                          }
                          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                            hasBadge
                              ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]"
                              : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong,var(--border-subtle))] hover:text-[var(--text-primary)]"
                          }`}
                        >
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: badge.color }}
                          />
                          <span>{badge.name}</span>
                          <span className="font-mono text-[11px]">
                            {hasBadge ? "✓" : "+"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
