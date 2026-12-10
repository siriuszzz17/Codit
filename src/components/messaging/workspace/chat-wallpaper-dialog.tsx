"use client";

import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useDialogA11y } from "@/hooks/use-dialog-a11y";
import type { TranslationKey } from "@/modules/i18n/dictionaries/pt-br";
import { useI18n } from "@/modules/i18n/i18n-provider";
import {
  CHAT_WALLPAPER_PRESETS,
  CHAT_WALLPAPER_SOLIDS,
  ChatWallpaperError,
  NO_CHAT_WALLPAPER,
  getChatWallpaperStore,
  hasAnyChatWallpaper,
  isEmptyVariant,
  prepareWallpaperImage,
  resetAllChatWallpapers,
  setChatWallpaper,
  type ChatWallpaper,
  type ChatWallpaperMode,
  type ChatWallpaperPresetId,
  type ChatWallpaperSolidId,
  type ChatWallpaperVariant,
  type ResolvedChatWallpaper,
} from "@/modules/messaging/chat-wallpaper";
import { useWallpaperImageUrl } from "@/modules/messaging/chat-wallpaper-images";
import { useResolvedColorMode } from "@/modules/theme/use-resolved-color-mode";

const PRESET_LABEL_KEYS: Record<ChatWallpaperPresetId, TranslationKey> = {
  none: "chat.wallpaper.preset.none",
  doodle: "chat.wallpaper.preset.doodle",
  dots: "chat.wallpaper.preset.dots",
  grid: "chat.wallpaper.preset.grid",
  graph: "chat.wallpaper.preset.graph",
  blueprint: "chat.wallpaper.preset.blueprint",
  circuit: "chat.wallpaper.preset.circuit",
  topo: "chat.wallpaper.preset.topo",
  constellation: "chat.wallpaper.preset.constellation",
};

const SOLID_LABEL_KEYS: Record<ChatWallpaperSolidId, TranslationKey> = {
  neutral: "chat.wallpaper.solid.neutral",
  sand: "chat.wallpaper.solid.sand",
  clay: "chat.wallpaper.solid.clay",
  sage: "chat.wallpaper.solid.sage",
  teal: "chat.wallpaper.solid.teal",
  slate: "chat.wallpaper.solid.slate",
  plum: "chat.wallpaper.solid.plum",
  rose: "chat.wallpaper.solid.rose",
};

const ERROR_KEYS: Record<ChatWallpaperError["code"], TranslationKey> = {
  storage_full: "chat.wallpaper.error.storageFull",
  not_image: "chat.wallpaper.error.notImage",
  image_unreadable: "chat.wallpaper.error.imageUnreadable",
  image_process_failed: "chat.wallpaper.error.imageProcess",
  image_save_failed: "chat.wallpaper.error.imageSave",
};

/** Camada do fundo atrás do histórico (e das miniaturas do seletor). */
export function ChatWallpaperLayer({
  wallpaper,
  thumb = false,
}: {
  wallpaper: ResolvedChatWallpaper | null;
  /** Miniatura: o padrão em escala menor para caber inteiro no quadro. */
  thumb?: boolean;
}) {
  const imageId =
    wallpaper?.variant.kind === "image" ? wallpaper.variant.imageId : null;
  const imageUrl = useWallpaperImageUrl(imageId);
  if (!wallpaper) return null;
  const { variant } = wallpaper;
  const style = {
    "--chat-wp-dim": String(wallpaper.dim),
    ...(imageUrl ? { "--chat-wp-image": `url("${imageUrl}")` } : {}),
  } as CSSProperties;
  return (
    <div
      aria-hidden="true"
      className="codit-chat-wallpaper"
      data-chat-wallpaper={variant.kind === "preset" ? variant.id : variant.kind}
      data-chat-solid={variant.kind === "solid" ? variant.id : undefined}
      data-chat-thumb={thumb ? "" : undefined}
      style={style}
    >
      {wallpaper.doodle ? <div className="codit-chat-wallpaper-doodle" /> : null}
    </div>
  );
}

function toResolved(
  variant: ChatWallpaperVariant,
  dim: number,
  doodle: boolean,
): ResolvedChatWallpaper | null {
  if (isEmptyVariant(variant)) return null;
  return { variant, dim, doodle: doodle && variant.kind !== "preset" };
}

function sameVariant(a: ChatWallpaperVariant, b: ChatWallpaperVariant): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "image" && b.kind === "image") return a.imageId === b.imageId;
  return "id" in a && "id" in b && a.id === b.id;
}

type Scope = "conversation" | "global";

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<{ id: T; label: string }>;
  onChange: (next: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="grid gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1"
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          aria-pressed={value === option.id}
          onClick={() => onChange(option.id)}
          className={`min-h-9 rounded-md px-2 text-xs font-medium transition-colors ${
            value === option.id
              ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-[0_1px_3px_rgb(0_0_0/0.25)]"
              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function Tile({
  selected,
  label,
  onClick,
  disabled,
  dashed,
  children,
}: {
  selected: boolean;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  dashed?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={disabled}
      onClick={onClick}
      className="group flex flex-col items-center gap-1 disabled:opacity-60"
    >
      <span
        className={`relative flex aspect-[3/4] w-full items-center justify-center overflow-hidden rounded-md border bg-[var(--bg-canvas)] transition-[border-color,box-shadow] ${
          selected
            ? "border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/40"
            : dashed
              ? "border-dashed border-[var(--border-strong)] group-hover:border-[var(--text-muted)]"
              : "border-[var(--border-subtle)] group-hover:border-[var(--border-strong)]"
        }`}
      >
        {children}
      </span>
      <span
        className={`text-[11px] ${selected ? "font-semibold text-[var(--text-primary)]" : "text-[var(--text-secondary)]"}`}
      >
        {label}
      </span>
    </button>
  );
}

export function ChatWallpaperDialog({
  userId,
  conversationId = null,
  conversationTitle = "",
  onClose,
}: {
  userId: string;
  /** Sem conversa: edita só o fundo padrão (Aparência, Ctrl+K). */
  conversationId?: string | null;
  conversationTitle?: string;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const colorMode = useResolvedColorMode();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [store] = useState(() => getChatWallpaperStore(userId));
  const ownWallpaper = conversationId ? store.conversations[conversationId] : undefined;
  const [scope, setScope] = useState<Scope>(conversationId ? "conversation" : "global");
  const [draft, setDraftState] = useState<ChatWallpaper>(
    () => ownWallpaper ?? store.global ?? NO_CHAT_WALLPAPER,
  );
  const [editingMode, setEditingMode] = useState<ChatWallpaperMode>(
    draft.dark ? colorMode : "light",
  );
  const [busy, setBusy] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useDialogA11y({ open: true, containerRef: panelRef, onClose });

  const separateDark = draft.dark !== null;
  const editingDark = separateDark && editingMode === "dark";
  const variant = editingDark && draft.dark ? draft.dark : draft.light;
  const preview = toResolved(variant, draft.dim, draft.doodle);
  const dimPercent = Math.round(draft.dim * 100);

  function updateDraft(patch: Partial<ChatWallpaper>) {
    setError(null);
    setConfirmReset(false);
    setDraftState((prev) => ({ ...prev, ...patch }));
  }

  function chooseVariant(next: ChatWallpaperVariant, dim?: number) {
    const patch: Partial<ChatWallpaper> = editingDark ? { dark: next } : { light: next };
    updateDraft(dim === undefined ? patch : { ...patch, dim });
  }

  function toggleSeparateDark(enabled: boolean) {
    if (enabled) {
      updateDraft({ dark: draft.light });
      setEditingMode("dark");
    } else {
      updateDraft({ dark: null });
      setEditingMode("light");
    }
  }

  async function handleImage(file: File | null) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const { imageId, suggestedDim } = await prepareWallpaperImage(userId, file);
      chooseVariant({ kind: "image", imageId }, suggestedDim);
    } catch (err) {
      setError(
        err instanceof ChatWallpaperError
          ? t(ERROR_KEYS[err.code])
          : t("chat.wallpaper.saveError"),
      );
    } finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function apply() {
    const lightEmpty = isEmptyVariant(draft.light);
    const darkEmpty = draft.dark === null || isEmptyVariant(draft.dark);
    const empty = lightEmpty && darkEmpty;
    try {
      if (scope === "global" || !conversationId) {
        setChatWallpaper(userId, { kind: "global" }, empty ? null : draft);
      } else {
        // "Nenhum" só nesta conversa é gravado para vencer o padrão.
        setChatWallpaper(
          userId,
          { kind: "conversation", conversationId },
          empty ? NO_CHAT_WALLPAPER : draft,
        );
      }
      onClose();
    } catch (err) {
      setError(
        err instanceof ChatWallpaperError
          ? t(ERROR_KEYS[err.code])
          : t("chat.wallpaper.saveError"),
      );
    }
  }

  function applyDefaultHere() {
    if (!conversationId) return;
    setChatWallpaper(userId, { kind: "conversation", conversationId }, null);
    onClose();
  }

  function resetAll() {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    resetAllChatWallpapers(userId);
    onClose();
  }

  const showDoodleToggle = variant.kind === "solid" || variant.kind === "image";
  const canResetAll = hasAnyChatWallpaper(store);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="codit-chat-wallpaper-title"
      className="codit-safe-modal fixed inset-0 z-50 flex items-end justify-center bg-black/55 sm:items-center"
    >
      <div aria-hidden="true" onClick={onClose} className="fixed inset-0" />
      <div
        ref={panelRef}
        className="relative z-10 flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] sm:rounded-xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-3">
          <div className="min-w-0">
            <h2
              id="codit-chat-wallpaper-title"
              className="text-sm font-semibold text-[var(--text-primary)]"
            >
              {conversationId ? t("chat.wallpaper.title") : t("chat.wallpaper.titleGlobal")}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              {t("chat.wallpaper.subtitle")}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("common.close")}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4">
          {/* Prévia com os mesmos elementos da conversa por cima do fundo */}
          <div
            className="codit-chat-thread relative h-52 overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]"
            data-wallpaper={preview ? "on" : undefined}
          >
            <ChatWallpaperLayer wallpaper={preview} />
            <div className="relative flex h-full flex-col justify-end gap-1 p-3">
              <div className="mb-auto flex justify-center pt-1">
                <span className="codit-chat-float rounded-full bg-[var(--bg-elevated)]/75 px-3 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                  {t("chat.wallpaper.previewDay")}
                </span>
              </div>
              <span className="codit-chat-bubble-in max-w-[70%] self-start rounded-2xl rounded-bl-md bg-[var(--bg-elevated)] px-3 py-1.5 text-xs text-[var(--text-primary)]">
                {t("chat.wallpaper.previewIncoming")}
              </span>
              <span className="codit-chat-float self-start px-1.5 text-[11px] text-[var(--text-secondary)]">09:41</span>
              <span className="mt-1 max-w-[70%] self-end rounded-2xl rounded-br-md bg-[var(--accent-primary)] px-3 py-1.5 text-xs text-[var(--accent-primary-fg)]">
                {t("chat.wallpaper.previewOutgoing")}
              </span>
              <span className="codit-chat-float flex gap-2 self-end px-1.5 text-[11px] text-[var(--text-secondary)]">
                <span>09:42</span>
                <span className="font-medium text-[var(--accent-primary-hover)]">{t("chat.meta.seen")}</span>
              </span>
            </div>
          </div>

          {conversationId ? (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                {t("chat.wallpaper.scopeLabel")}
              </p>
              <Segmented
                label={t("chat.wallpaper.scopeLabel")}
                value={scope}
                onChange={setScope}
                options={[
                  { id: "conversation", label: t("chat.wallpaper.scopeConversation") },
                  { id: "global", label: t("chat.wallpaper.scopeGlobal") },
                ]}
              />
              <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
                {scope === "conversation"
                  ? t("chat.wallpaper.scopeConversationHint", { name: conversationTitle })
                  : ownWallpaper
                    ? t("chat.wallpaper.scopeGlobalOwnHint")
                    : t("chat.wallpaper.scopeGlobalHint")}
              </p>
            </div>
          ) : null}

          <div className="space-y-2">
            <label className="flex min-h-9 cursor-pointer items-center justify-between gap-3 text-xs font-semibold text-[var(--text-primary)]">
              {t("chat.wallpaper.darkToggle")}
              <input
                type="checkbox"
                checked={separateDark}
                onChange={(event) => toggleSeparateDark(event.target.checked)}
                className="h-4 w-4 accent-[var(--accent-primary)]"
              />
            </label>
            {separateDark ? (
              <Segmented
                label={t("chat.wallpaper.darkToggle")}
                value={editingMode}
                onChange={setEditingMode}
                options={[
                  { id: "light", label: t("chat.wallpaper.modeLight") },
                  { id: "dark", label: t("chat.wallpaper.modeDark") },
                ]}
              />
            ) : null}
          </div>

          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold text-[var(--text-primary)]">
              {t("chat.wallpaper.styleLabel")}
            </legend>
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
              {CHAT_WALLPAPER_PRESETS.map((id) => {
                const option: ChatWallpaperVariant = { kind: "preset", id };
                return (
                  <Tile
                    key={id}
                    selected={sameVariant(variant, option)}
                    label={t(PRESET_LABEL_KEYS[id])}
                    onClick={() => chooseVariant(option)}
                  >
                    {id === "none" ? (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="text-[var(--text-muted)]">
                        <circle cx="12" cy="12" r="9" />
                        <path d="m5.6 5.6 12.8 12.8" />
                      </svg>
                    ) : (
                      <ChatWallpaperLayer wallpaper={{ variant: option, dim: 0, doodle: false }} thumb />
                    )}
                  </Tile>
                );
              })}
              <Tile
                selected={variant.kind === "image"}
                label={t("chat.wallpaper.ownImage")}
                disabled={busy}
                dashed
                onClick={() => fileInputRef.current?.click()}
              >
                {variant.kind === "image" ? (
                  <ChatWallpaperLayer wallpaper={{ variant, dim: 0, doodle: false }} thumb />
                ) : busy ? (
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-[var(--border-subtle)] border-t-[var(--accent-primary)]" />
                ) : (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="text-[var(--text-muted)]">
                    <rect width="18" height="18" x="3" y="3" rx="2" />
                    <circle cx="9" cy="9" r="2" />
                    <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
                  </svg>
                )}
              </Tile>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(event) => void handleImage(event.target.files?.[0] ?? null)}
            />
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold text-[var(--text-primary)]">
              {t("chat.wallpaper.solidLabel")}
            </legend>
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
              {CHAT_WALLPAPER_SOLIDS.map((id) => {
                const option: ChatWallpaperVariant = { kind: "solid", id };
                const selected = sameVariant(variant, option);
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={selected}
                    aria-label={t(SOLID_LABEL_KEYS[id])}
                    title={t(SOLID_LABEL_KEYS[id])}
                    onClick={() => chooseVariant(option)}
                    className={`relative aspect-square w-full overflow-hidden rounded-md border transition-[border-color,box-shadow] ${
                      selected
                        ? "border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/40"
                        : "border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    <ChatWallpaperLayer wallpaper={{ variant: option, dim: 0, doodle: false }} thumb />
                  </button>
                );
              })}
            </div>
          </fieldset>

          {preview ? (
            <div className="space-y-3">
              {showDoodleToggle ? (
                <label className="flex min-h-9 cursor-pointer items-center justify-between gap-3 text-xs font-semibold text-[var(--text-primary)]">
                  {t("chat.wallpaper.doodleLabel")}
                  <input
                    type="checkbox"
                    checked={draft.doodle}
                    onChange={(event) => updateDraft({ doodle: event.target.checked })}
                    className="h-4 w-4 accent-[var(--accent-primary)]"
                  />
                </label>
              ) : null}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label
                    htmlFor="codit-chat-wallpaper-dim"
                    className="font-semibold text-[var(--text-primary)]"
                  >
                    {t("chat.wallpaper.dimLabel")}
                  </label>
                  <span className="codit-num text-[var(--text-muted)]">{dimPercent}%</span>
                </div>
                <input
                  id="codit-chat-wallpaper-dim"
                  type="range"
                  min={0}
                  max={80}
                  step={5}
                  value={dimPercent}
                  onChange={(event) => updateDraft({ dim: Number(event.target.value) / 100 })}
                  className="w-full accent-[var(--accent-primary)]"
                />
              </div>
            </div>
          ) : null}

          {error ? (
            <p role="alert" className="text-xs text-[var(--status-error)]">
              {error}
            </p>
          ) : null}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-4 py-3 pb-[calc(0.75rem+var(--codit-safe-bottom,0px))] sm:pb-3">
          {scope === "conversation" && ownWallpaper ? (
            <button
              type="button"
              onClick={applyDefaultHere}
              className="text-xs font-medium text-[var(--text-secondary)] underline-offset-4 hover:text-[var(--text-primary)] hover:underline"
            >
              {t("chat.wallpaper.useDefault")}
            </button>
          ) : scope === "global" && canResetAll ? (
            <button
              type="button"
              onClick={resetAll}
              className={`text-xs font-medium underline-offset-4 hover:underline ${
                confirmReset
                  ? "text-[var(--status-error)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {confirmReset ? t("chat.wallpaper.resetAllConfirm") : t("chat.wallpaper.resetAll")}
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            disabled={busy}
            onClick={apply}
            className="inline-flex min-h-10 items-center justify-center rounded-md bg-[var(--accent-primary)] px-5 text-xs font-semibold text-[var(--accent-primary-fg)] transition-colors hover:bg-[var(--accent-primary-hover)] disabled:opacity-60"
          >
            {t("chat.wallpaper.apply")}
          </button>
        </div>
      </div>
    </div>
  );
}
