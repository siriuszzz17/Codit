"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { isCapacitorAndroid } from "@/lib/app-updater";
import { isTauriDesktop } from "@/lib/desktop-updater";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useI18n } from "@/modules/i18n/i18n-provider";
import type {
  AppAnnouncementPlatform,
  AppAnnouncementRow,
  AppAnnouncementTone,
} from "@/lib/supabase/database.types";
import {
  RoadmapServiceError,
  filterAnnouncementsForPlatform,
  listLiveAnnouncements,
} from "@/modules/roadmap/roadmap-service";

const DISMISSED_KEY = "codit:dismissed-announcements:v1";
const REFRESH_MS = 10 * 60_000;

// Banco sem a tabela (migração ainda não aplicada): para de consultar nesta sessão.
let announcementsUnavailable = false;

const TONE_CLASS: Record<AppAnnouncementTone, string> = {
  info: "border-[var(--accent-primary)]/35 bg-[var(--accent-soft)]",
  success: "border-[var(--status-success)]/40 bg-[var(--status-success)]/12",
  warning: "border-[var(--status-warning)]/40 bg-[var(--status-warning)]/15",
  maintenance: "border-[var(--status-warning)]/40 bg-[var(--status-warning)]/15",
};

function readDismissed(): Set<string> {
  try {
    const raw = window.localStorage.getItem(DISMISSED_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

function writeDismissed(ids: Set<string>) {
  try {
    // Só os 50 mais recentes: avisos antigos expiram sozinhos.
    window.localStorage.setItem(DISMISSED_KEY, JSON.stringify([...ids].slice(-50)));
  } catch {
    // Armazenamento indisponível: o aviso volta na próxima visita.
  }
}

function detectPlatform(): AppAnnouncementPlatform {
  if (isTauriDesktop()) return "desktop";
  if (isCapacitorAndroid()) return "android";
  return "web";
}

function publishBannerHeight(node: HTMLDivElement | null) {
  if (!node) return;
  const root = document.documentElement;
  const update = () =>
    root.style.setProperty("--codit-announcement-banner-height", `${node.offsetHeight}px`);
  update();
  const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
  observer?.observe(node);
  return () => {
    observer?.disconnect();
    root.style.removeProperty("--codit-announcement-banner-height");
  };
}

/** Faixa de avisos da equipe (manutenção, novidades), segmentada por plataforma. */
export function AnnouncementBanner() {
  const { t } = useI18n();
  const [rows, setRows] = useState<AppAnnouncementRow[]>([]);
  const [dismissed, setDismissed] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client || announcementsUnavailable) return;
    let cancelled = false;
    const refresh = () => {
      if (announcementsUnavailable) return;
      listLiveAnnouncements(client)
        .then((live) => {
          if (cancelled) return;
          setDismissed(readDismissed());
          setRows(filterAnnouncementsForPlatform(live, detectPlatform(), new Set()));
        })
        .catch((error: unknown) => {
          if (
            error instanceof RoadmapServiceError &&
            (error.code === "PGRST205" || error.code === "42P01")
          ) {
            announcementsUnavailable = true;
          }
        });
    };
    refresh();
    const timer = window.setInterval(refresh, REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  const current = rows.find((row) => !dismissed.has(row.id));
  if (!current) return null;

  function dismiss(id: string) {
    setDismissed((prev) => {
      const next = new Set(prev).add(id);
      writeDismissed(next);
      return next;
    });
  }

  return (
    <div
      ref={publishBannerHeight}
      role="status"
      aria-live="polite"
      className={`codit-fade-in flex items-center gap-3 border-b py-2 pl-[calc(1rem+var(--codit-safe-left))] pr-[calc(0.5rem+var(--codit-safe-right))] text-xs text-[var(--text-primary)] sm:text-sm ${TONE_CLASS[current.tone]}`}
    >
      <p className="min-w-0 flex-1">
        <span className="font-semibold">{current.title}</span>
        {current.body ? <span className="text-[var(--text-secondary)]"> {current.body}</span> : null}
        {current.link_href ? (
          current.link_href.startsWith("/") ? (
            <Link href={current.link_href} className="ml-1.5 font-semibold underline underline-offset-2">
              {t("announcement.more")}
            </Link>
          ) : (
            <a
              href={current.link_href}
              target="_blank"
              rel="noopener noreferrer"
              className="ml-1.5 font-semibold underline underline-offset-2"
            >
              {t("announcement.more")}
            </a>
          )
        ) : null}
      </p>
      <button
        type="button"
        onClick={() => dismiss(current.id)}
        aria-label={t("announcement.dismiss")}
        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
          <path d="M18 6 6 18M6 6l12 12" />
        </svg>
      </button>
    </div>
  );
}
