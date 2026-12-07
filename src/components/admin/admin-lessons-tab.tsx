"use client";

import { useCallback, useEffect, useState } from "react";
import { emitAppToast } from "@/lib/app-toast";
import { getSupabaseClient } from "@/lib/supabase/client";
import type { LessonRow, TrackRow } from "@/lib/supabase/database.types";
import {
  adminLessonFormSchema,
  type AdminLessonFormInput,
} from "@/modules/admin/admin-lesson-schemas";
import {
  listAdminLessons,
  listAdminTracks,
  upsertAdminLesson,
} from "@/modules/admin/admin-service";

const FIELD_CLASS =
  "w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none";
const LABEL_CLASS =
  "block space-y-1 text-xs font-medium text-[var(--text-secondary)]";

function emptyForm(trackId: string, nextOrder: number): AdminLessonFormInput {
  return {
    id: null,
    trackId,
    slug: "",
    title: "",
    summary: "",
    contentMd: "",
    starterCode: "",
    solutionCode: "",
    language: "javascript",
    orderIndex: String(nextOrder),
    xpReward: "50",
    estimatedMinutes: "10",
    hints: "[]",
    testCases: "[]",
    assertions: "[]",
    isPublished: false,
  };
}

function formFromLesson(lesson: LessonRow): AdminLessonFormInput {
  return {
    id: lesson.id,
    trackId: lesson.track_id,
    slug: lesson.slug,
    title: lesson.title,
    summary: lesson.summary,
    contentMd: lesson.content_md,
    starterCode: lesson.starter_code,
    solutionCode: lesson.solution_code,
    language:
      lesson.language === "python" ||
      lesson.language === "typescript" ||
      lesson.language === "sql"
        ? lesson.language
        : "javascript",
    orderIndex: String(lesson.order_index),
    xpReward: String(lesson.xp_reward),
    estimatedMinutes: String(lesson.estimated_minutes),
    hints: JSON.stringify(lesson.hints ?? [], null, 2),
    testCases: JSON.stringify(lesson.test_cases ?? [], null, 2),
    assertions: JSON.stringify(
      Array.isArray(lesson.assertions_json) ? lesson.assertions_json : [],
      null,
      2,
    ),
    isPublished: lesson.is_published,
  };
}

export function AdminLessonsTab() {
  const [tracks, setTracks] = useState<TrackRow[]>([]);
  const [lessons, setLessons] = useState<LessonRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<AdminLessonFormInput | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [trackRows, lessonRows] = await Promise.all([
        listAdminTracks(client),
        listAdminLessons(null, client),
      ]);
      setTracks(trackRows);
      setLessons(lessonRows);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível carregar as lições.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  function update<K extends keyof AdminLessonFormInput>(
    key: K,
    value: AdminLessonFormInput[K],
  ) {
    setForm((current) => (current ? { ...current, [key]: value } : current));
  }

  function handleNew() {
    const trackId = tracks[0]?.id;
    if (!trackId) return;
    const nextOrder =
      lessons.filter((item) => item.track_id === trackId).length + 1;
    setFormError(null);
    setForm(emptyForm(trackId, nextOrder));
  }

  async function handleSave() {
    if (!form) return;
    const parsed = adminLessonFormSchema.safeParse(form);
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? "Formulário inválido.");
      return;
    }
    const client = getSupabaseClient();
    if (!client) return;
    setSaving(true);
    setFormError(null);
    try {
      await upsertAdminLesson(parsed.data, client);
      emitAppToast({
        tone: "success",
        title: "Lição salva",
        detail: parsed.data.isPublished
          ? "Publicada para os alunos."
          : "Salva como rascunho.",
        durationMs: 2500,
      });
      setForm(null);
      await load();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Não foi possível salvar a lição.",
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="h-32 animate-pulse rounded-lg bg-[var(--bg-elevated)]" />
    );
  }

  if (error) {
    return (
      <p
        role="alert"
        className="rounded-md border border-[var(--status-error)]/40 bg-[var(--status-error)]/10 p-3 text-xs text-[var(--status-error)]"
      >
        {error}
      </p>
    );
  }

  if (form) {
    return (
      <section className="space-y-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
          {form.id ? "Editar lição" : "Nova lição"}
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={LABEL_CLASS}>
            Trilha
            <select
              className={FIELD_CLASS}
              value={form.trackId}
              onChange={(event) => update("trackId", event.target.value)}
            >
              {tracks.map((track) => (
                <option key={track.id} value={track.id}>
                  {track.title}
                </option>
              ))}
            </select>
          </label>
          <label className={LABEL_CLASS}>
            Linguagem
            <select
              className={FIELD_CLASS}
              value={form.language}
              onChange={(event) =>
                update(
                  "language",
                  event.target.value as "javascript" | "python" | "typescript" | "sql",
                )
              }
            >
              <option value="javascript">JavaScript</option>
              <option value="python">Python</option>
              <option value="typescript">TypeScript</option>
              <option value="sql">SQL</option>
            </select>
          </label>
          <label className={LABEL_CLASS}>
            Título
            <input
              className={FIELD_CLASS}
              value={form.title}
              maxLength={160}
              onChange={(event) => update("title", event.target.value)}
            />
          </label>
          <label className={LABEL_CLASS}>
            Slug
            <input
              className={FIELD_CLASS}
              value={form.slug}
              maxLength={100}
              onChange={(event) => update("slug", event.target.value)}
            />
          </label>
          <label className={LABEL_CLASS}>
            Ordem
            <input
              className={FIELD_CLASS}
              type="number"
              min={0}
              value={form.orderIndex}
              onChange={(event) => update("orderIndex", event.target.value)}
            />
          </label>
          <label className={LABEL_CLASS}>
            XP
            <input
              className={FIELD_CLASS}
              type="number"
              min={1}
              max={1000}
              value={form.xpReward}
              onChange={(event) => update("xpReward", event.target.value)}
            />
          </label>
          <label className={LABEL_CLASS}>
            Minutos estimados
            <input
              className={FIELD_CLASS}
              type="number"
              min={1}
              max={240}
              value={form.estimatedMinutes}
              onChange={(event) =>
                update("estimatedMinutes", event.target.value)
              }
            />
          </label>
        </div>
        <label className={LABEL_CLASS}>
          Resumo
          <textarea
            className={FIELD_CLASS}
            rows={2}
            value={form.summary}
            onChange={(event) => update("summary", event.target.value)}
          />
        </label>
        <label className={LABEL_CLASS}>
          Enunciado (Markdown)
          <textarea
            className={`${FIELD_CLASS} font-mono`}
            rows={8}
            value={form.contentMd}
            onChange={(event) => update("contentMd", event.target.value)}
          />
        </label>
        <div className="grid gap-3 lg:grid-cols-2">
          <label className={LABEL_CLASS}>
            Código inicial
            <textarea
              className={`${FIELD_CLASS} font-mono`}
              rows={8}
              value={form.starterCode}
              onChange={(event) => update("starterCode", event.target.value)}
            />
          </label>
          <label className={LABEL_CLASS}>
            Solução de referência
            <textarea
              className={`${FIELD_CLASS} font-mono`}
              rows={8}
              value={form.solutionCode}
              onChange={(event) => update("solutionCode", event.target.value)}
            />
          </label>
        </div>
        <label className={LABEL_CLASS}>
          Dicas (JSON: level 1 a 3, title, content)
          <textarea
            className={`${FIELD_CLASS} font-mono`}
            rows={4}
            value={form.hints}
            onChange={(event) => update("hints", event.target.value)}
          />
        </label>
        <label className={LABEL_CLASS}>
          Casos de teste JavaScript/TypeScript/SQL (JSON: id, label, expression, expected; em SQL, expression é o SQL de preparação e expected são as linhas)
          <textarea
            className={`${FIELD_CLASS} font-mono`}
            rows={6}
            value={form.testCases}
            onChange={(event) => update("testCases", event.target.value)}
          />
        </label>
        <label className={LABEL_CLASS}>
          Asserções Python (JSON: id, label, expression verdadeira)
          <textarea
            className={`${FIELD_CLASS} font-mono`}
            rows={4}
            value={form.assertions}
            onChange={(event) => update("assertions", event.target.value)}
          />
        </label>
        <label className="flex items-center gap-2 text-sm text-[var(--text-primary)]">
          <input
            type="checkbox"
            checked={form.isPublished}
            onChange={(event) => update("isPublished", event.target.checked)}
          />
          Publicada para os alunos
        </label>
        {formError ? (
          <p role="alert" className="text-xs text-[var(--status-error)]">
            {formError}
          </p>
        ) : null}
        <div className="flex gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="min-h-9 rounded-md bg-[var(--accent-primary)] px-4 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
          >
            {saving ? "Salvando..." : "Salvar lição"}
          </button>
          <button
            type="button"
            onClick={() => setForm(null)}
            className="min-h-9 rounded-md border border-[var(--border-subtle)] px-4 text-xs font-medium text-[var(--text-secondary)]"
          >
            Cancelar
          </button>
        </div>
      </section>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <div>
          <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
            Autoria de lições
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Crie e edite lições sem migração. Rascunhos ficam ocultos para os
            alunos.
          </p>
        </div>
        <button
          type="button"
          onClick={handleNew}
          className="min-h-9 rounded-md bg-[var(--accent-primary)] px-4 text-xs font-semibold text-[var(--accent-primary-fg)]"
        >
          Nova lição
        </button>
      </div>
      {tracks.map((track) => {
        const items = lessons.filter((lesson) => lesson.track_id === track.id);
        return (
          <section key={track.id} className="space-y-2">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              {track.title}
            </h3>
            {items.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">Sem lições.</p>
            ) : (
              <ul className="space-y-1.5">
                {items.map((lesson) => (
                  <li key={lesson.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setFormError(null);
                        setForm(formFromLesson(lesson));
                      }}
                      className="flex w-full items-center justify-between gap-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-left hover:border-[var(--border-strong)]"
                    >
                      <span className="min-w-0 truncate text-sm text-[var(--text-primary)]">
                        {lesson.order_index}. {lesson.title}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] text-[var(--text-muted)]">
                        {lesson.is_published ? "publicada" : "rascunho"}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
