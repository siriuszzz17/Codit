"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useDialogA11y } from "@/hooks/use-dialog-a11y";
import { emitAppToast } from "@/lib/app-toast";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useI18n } from "@/modules/i18n/i18n-provider";
import { buildStudioProjectFromLesson } from "@/modules/learning/lesson-to-studio";
import { createSandboxProject } from "@/modules/sandbox/sandbox-project-service";
import { resolveShareOrigin } from "@/modules/social/public-project-link";

interface LessonMoreMenuProps {
  userId: string;
  lessonTitle: string;
  lessonSlug: string;
  lessonLanguage: string;
  /** Código atual do editor no momento do clique. */
  getCode: () => string;
}

/** Menu secundário da lição: abrir o código no Estúdio e copiar o link. */
export function LessonMoreMenu({
  userId,
  lessonTitle,
  lessonSlug,
  lessonLanguage,
  getCode,
}: LessonMoreMenuProps) {
  const { t } = useI18n();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (!open) return;
    function handlePointer(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) close();
    }
    document.addEventListener("pointerdown", handlePointer);
    return () => document.removeEventListener("pointerdown", handlePointer);
  }, [open, close]);

  async function openInStudio() {
    const client = getSupabaseClient();
    if (!client || creating) return;
    if (!navigator.onLine) {
      emitAppToast({ tone: "warning", title: t("lessonPlus.studio.failed"), detail: t("lessonPlus.studio.offline") });
      return;
    }
    setCreating(true);
    try {
      const project = await createSandboxProject(
        userId,
        buildStudioProjectFromLesson({ lessonTitle, lessonLanguage, code: getCode() }),
        client,
      );
      router.push(`/projetos?projeto=${encodeURIComponent(project.id)}`);
    } catch (error) {
      emitAppToast({
        tone: "error",
        title: t("lessonPlus.studio.failed"),
        detail: error instanceof Error ? error.message : t("lesson.unexpectedError"),
      });
      setCreating(false);
    }
  }

  async function copyLink() {
    const url = `${resolveShareOrigin(window.location.origin)}/trilhas/licao?slug=${encodeURIComponent(lessonSlug)}`;
    try {
      await navigator.clipboard.writeText(url);
      emitAppToast({
        tone: "success",
        title: t("lessonPlus.victory.linkCopied"),
        detail: t("lessonPlus.victory.linkCopiedDetail"),
      });
    } catch {
      emitAppToast({
        tone: "error",
        title: t("lessonPlus.victory.shareFailed"),
        detail: t("lessonPlus.victory.shareFailedDetail"),
      });
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label={t("lessonPlus.menu.label")}
        title={t("lessonPlus.menu.label")}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={creating}
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex min-h-8 min-w-8 items-center justify-center rounded-md border transition-colors disabled:opacity-60 ${
          open
            ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--text-primary)]"
            : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
        }`}
      >
        {creating ? (
          <span className="px-2 text-xs font-medium">{t("lessonPlus.studio.opening")}</span>
        ) : (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <circle cx="5" cy="12" r="1.8" />
            <circle cx="12" cy="12" r="1.8" />
            <circle cx="19" cy="12" r="1.8" />
          </svg>
        )}
      </button>
      {open ? (
        <LessonMenu
          label={t("lessonPlus.menu.label")}
          onClose={close}
          items={[
            { label: t("lessonPlus.studio.open"), onSelect: () => void openInStudio() },
            { label: t("lessonPlus.menu.copyLink"), onSelect: () => void copyLink() },
          ]}
        />
      ) : null}
    </div>
  );
}

function LessonMenu({
  label,
  items,
  onClose,
}: {
  label: string;
  items: { label: string; onSelect: () => void }[];
  onClose: () => void;
}) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  useDialogA11y({ open: true, containerRef: menuRef, onClose });

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label={label}
      className="absolute right-0 top-full z-[60] mt-1.5 w-56 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] p-1.5 shadow-sm"
    >
      {items.map((item) => (
        <button
          key={item.label}
          type="button"
          role="menuitem"
          onClick={() => {
            onClose();
            item.onSelect();
          }}
          className="flex min-h-10 w-full items-center rounded-md px-3 py-1.5 text-left text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)]"
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
