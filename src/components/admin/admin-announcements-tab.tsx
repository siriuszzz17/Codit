"use client";

import { useCallback, useEffect, useState } from "react";
import { emitAppToast } from "@/lib/app-toast";
import { getSupabaseClient } from "@/lib/supabase/client";
import type {
  AppAnnouncementPlatform,
  AppAnnouncementRow,
  AppAnnouncementTone,
} from "@/lib/supabase/database.types";
import {
  createAnnouncement,
  listAllAnnouncements,
  setAnnouncementActive,
} from "@/modules/roadmap/roadmap-service";

const TONE_LABELS: Record<AppAnnouncementTone, string> = {
  info: "Informativo",
  success: "Novidade",
  warning: "Atenção",
  maintenance: "Manutenção",
};

const PLATFORM_LABELS: Record<AppAnnouncementPlatform, string> = {
  web: "Web",
  desktop: "Desktop",
  android: "Android",
};

const ALL_PLATFORMS: AppAnnouncementPlatform[] = ["web", "desktop", "android"];

const fieldClass =
  "w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none";

function toLocalInput(date: Date): string {
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function formatWhen(iso: string | null): string {
  if (!iso) return "sem fim";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

function isLive(row: AppAnnouncementRow, now: number): boolean {
  return (
    row.is_active &&
    new Date(row.starts_at).getTime() <= now &&
    (!row.ends_at || new Date(row.ends_at).getTime() > now)
  );
}

/** Avisos globais: manutenção, novidades e incidentes, por plataforma e janela de tempo. */
export function AdminAnnouncementsTab() {
  const [rows, setRows] = useState<AppAnnouncementRow[]>([]);
  const [loading, setLoading] = useState(true);
  // Momento da última carga: base para o selo "No ar" sem ler o relógio no render.
  const [loadedAt, setLoadedAt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [tone, setTone] = useState<AppAnnouncementTone>("info");
  const [platforms, setPlatforms] = useState<AppAnnouncementPlatform[]>(ALL_PLATFORMS);
  const [linkHref, setLinkHref] = useState("");
  const [startsAt, setStartsAt] = useState(() => toLocalInput(new Date()));
  const [endsAt, setEndsAt] = useState("");

  const load = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setRows(await listAllAnnouncements(client));
      setLoadedAt(Date.now());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar os avisos.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  function togglePlatform(platform: AppAnnouncementPlatform) {
    setPlatforms((current) =>
      current.includes(platform)
        ? current.filter((item) => item !== platform)
        : [...current, platform],
    );
  }

  async function handleCreate() {
    const client = getSupabaseClient();
    if (!client || busy) return;
    if (platforms.length === 0) {
      emitAppToast({
        tone: "warning",
        title: "Escolha ao menos uma plataforma",
        detail: "Marque Web, Desktop ou Android.",
      });
      return;
    }
    setBusy(true);
    try {
      await createAnnouncement(
        {
          title,
          body: body.trim(),
          tone,
          platforms,
          link_href: linkHref.trim() || null,
          starts_at: new Date(startsAt).toISOString(),
          ends_at: endsAt ? new Date(endsAt).toISOString() : null,
        },
        client,
      );
      emitAppToast({
        tone: "success",
        title: "Aviso publicado",
        detail: "Aparece no próximo carregamento de cada pessoa.",
        durationMs: 2500,
      });
      setTitle("");
      setBody("");
      setLinkHref("");
      setEndsAt("");
      await load();
    } catch (err) {
      emitAppToast({
        tone: "error",
        title: "Não foi possível publicar",
        detail: err instanceof Error ? err.message : "Tente novamente.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleToggle(row: AppAnnouncementRow) {
    const client = getSupabaseClient();
    if (!client) return;
    try {
      await setAnnouncementActive(row.id, !row.is_active, client);
      setRows((current) =>
        current.map((item) =>
          item.id === row.id ? { ...item, is_active: !row.is_active } : item,
        ),
      );
    } catch (err) {
      emitAppToast({
        tone: "error",
        title: "Falha ao atualizar aviso",
        detail: err instanceof Error ? err.message : "Tente novamente.",
      });
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      <section className="space-y-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <div>
          <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
            Novo aviso
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Aparece como faixa no topo do app. Cada pessoa pode dispensar.
          </p>
        </div>
        <label className="block space-y-1 text-xs font-medium text-[var(--text-secondary)]">
          Título
          <input
            value={title}
            maxLength={120}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Manutenção programada no sábado"
            className={fieldClass}
          />
        </label>
        <label className="block space-y-1 text-xs font-medium text-[var(--text-secondary)]">
          Detalhes
          <textarea
            value={body}
            maxLength={600}
            rows={3}
            onChange={(event) => setBody(event.target.value)}
            placeholder="O chat fica indisponível das 22h às 23h."
            className={`${fieldClass} resize-y`}
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1 text-xs font-medium text-[var(--text-secondary)]">
            Tipo
            <select
              value={tone}
              onChange={(event) => setTone(event.target.value as AppAnnouncementTone)}
              className={fieldClass}
            >
              {(Object.keys(TONE_LABELS) as AppAnnouncementTone[]).map((key) => (
                <option key={key} value={key}>
                  {TONE_LABELS[key]}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1 text-xs font-medium text-[var(--text-secondary)]">
            Link (opcional)
            <input
              value={linkHref}
              onChange={(event) => setLinkHref(event.target.value)}
              placeholder="/trilhas"
              className={fieldClass}
            />
          </label>
          <label className="block space-y-1 text-xs font-medium text-[var(--text-secondary)]">
            Começa em
            <input
              type="datetime-local"
              value={startsAt}
              onChange={(event) => setStartsAt(event.target.value)}
              className={fieldClass}
            />
          </label>
          <label className="block space-y-1 text-xs font-medium text-[var(--text-secondary)]">
            Termina em
            <input
              type="datetime-local"
              value={endsAt}
              onChange={(event) => setEndsAt(event.target.value)}
              className={fieldClass}
            />
          </label>
        </div>
        <fieldset className="space-y-1.5">
          <legend className="text-xs font-medium text-[var(--text-secondary)]">Plataformas</legend>
          <div className="flex flex-wrap gap-2">
            {ALL_PLATFORMS.map((platform) => (
              <label
                key={platform}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)] px-2.5 py-1 text-xs text-[var(--text-primary)]"
              >
                <input
                  type="checkbox"
                  checked={platforms.includes(platform)}
                  onChange={() => togglePlatform(platform)}
                  className="accent-[var(--accent-primary)]"
                />
                {PLATFORM_LABELS[platform]}
              </label>
            ))}
          </div>
        </fieldset>
        <button
          type="button"
          onClick={() => void handleCreate()}
          disabled={busy || title.trim().length < 3}
          className="inline-flex min-h-10 w-full items-center justify-center rounded-md bg-[var(--accent-primary)] px-4 text-sm font-semibold text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {busy ? "Publicando…" : "Publicar aviso"}
        </button>
      </section>

      <section className="space-y-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
          Avisos recentes
        </h2>
        {loading ? (
          <p className="text-xs text-[var(--text-muted)]">Carregando…</p>
        ) : error ? (
          <p role="alert" className="text-xs text-[var(--status-error)]">
            {error}
          </p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-[var(--text-secondary)]">Nenhum aviso publicado ainda.</p>
        ) : (
          <ul className="space-y-2">
            {rows.map((row) => {
              const live = isLive(row, loadedAt);
              return (
                <li
                  key={row.id}
                  className="flex flex-wrap items-start justify-between gap-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-sm font-semibold text-[var(--text-primary)]">{row.title}</p>
                    <p className="text-xs text-[var(--text-muted)]">
                      {TONE_LABELS[row.tone]} ·{" "}
                      {row.platforms.map((item) => PLATFORM_LABELS[item]).join(", ")} ·{" "}
                      <span className="codit-num">
                        {formatWhen(row.starts_at)} até {formatWhen(row.ends_at)}
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        live
                          ? "bg-[var(--status-success)]/15 text-[var(--status-success)]"
                          : "bg-[var(--bg-elevated)] text-[var(--text-muted)]"
                      }`}
                    >
                      {live ? "No ar" : row.is_active ? "Agendado ou expirado" : "Pausado"}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleToggle(row)}
                      className="rounded-md border border-[var(--border-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
                    >
                      {row.is_active ? "Pausar" : "Reativar"}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
