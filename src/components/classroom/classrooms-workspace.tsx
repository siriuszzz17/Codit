"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { emitAppToast } from "@/lib/app-toast";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useAuth } from "@/modules/auth/auth-provider";
import {
  computeProgressPercent,
  type ClassroomAssignment,
  type ClassroomProgressRow,
  type ClassroomSummary,
} from "@/modules/classroom/classroom-schemas";
import {
  assignTrackToClassroom,
  createClassroom,
  deleteClassroom,
  getClassroomProgress,
  joinClassroom,
  leaveClassroom,
  listClassroomAssignments,
  listMyClassrooms,
  removeClassroomMember,
  unassignTrackFromClassroom,
} from "@/modules/classroom/classroom-service";

interface TrackOption {
  id: string;
  title: string;
}

const INPUT_CLASS =
  "min-h-9 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none";
const PRIMARY_BUTTON =
  "min-h-9 rounded-md bg-[var(--accent-primary)] px-4 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50";
const GHOST_BUTTON =
  "min-h-9 rounded-md border border-[var(--border-subtle)] px-3 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] disabled:opacity-50";

function toastError(error: unknown, fallback: string) {
  emitAppToast({
    tone: "error",
    title: "Turmas",
    detail: error instanceof Error ? error.message : fallback,
  });
}

export function ClassroomsWorkspace() {
  const { user, isLoading } = useAuth();
  const [classrooms, setClassrooms] = useState<ClassroomSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [tracks, setTracks] = useState<TrackOption[]>([]);
  const [assignments, setAssignments] = useState<ClassroomAssignment[]>([]);
  const [progress, setProgress] = useState<ClassroomProgressRow[]>([]);
  const [assignTrackId, setAssignTrackId] = useState("");
  const [assignDue, setAssignDue] = useState("");

  const selected = classrooms.find((item) => item.id === selectedId) ?? null;
  const userId = user?.id ?? null;

  const loadClassrooms = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client) {
      setLoading(false);
      return;
    }
    try {
      setClassrooms(await listMyClassrooms(client));
    } catch (error) {
      toastError(error, "Não foi possível carregar suas turmas.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadDetail = useCallback(async (classroom: ClassroomSummary) => {
    const client = getSupabaseClient();
    if (!client) return;
    try {
      const [assignmentRows, progressRows, trackRows] = await Promise.all([
        listClassroomAssignments(classroom.id, client),
        classroom.role === "owner"
          ? getClassroomProgress(classroom.id, client)
          : Promise.resolve([]),
        client
          .from("tracks")
          .select("id, title")
          .eq("is_published", true)
          .order("order_index", { ascending: true }),
      ]);
      setAssignments(assignmentRows);
      setProgress(progressRows);
      setTracks((trackRows.data ?? []) as TrackOption[]);
    } catch (error) {
      toastError(error, "Não foi possível carregar a turma.");
    }
  }, []);

  useEffect(() => {
    if (!userId) return;
    const timer = window.setTimeout(() => void loadClassrooms(), 0);
    return () => window.clearTimeout(timer);
  }, [userId, loadClassrooms]);

  useEffect(() => {
    if (!selected) return;
    const timer = window.setTimeout(() => void loadDetail(selected), 0);
    return () => window.clearTimeout(timer);
    // Recarrega ao trocar de turma, não a cada atualização da lista.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id, loadDetail]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      toastError(error, "Não foi possível concluir a ação.");
    } finally {
      setBusy(false);
    }
  }

  if (isLoading) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-8">
        <div className="h-32 animate-pulse rounded-lg bg-[var(--bg-elevated)]" />
      </main>
    );
  }

  if (!user) {
    return (
      <main className="mx-auto max-w-xl px-4 py-12 text-center">
        <h1 className="font-display text-xl font-semibold text-[var(--text-primary)]">
          Entre para ver suas turmas
        </h1>
        <Link
          href="/auth"
          className="mt-4 inline-flex min-h-9 items-center rounded-md bg-[var(--accent-primary)] px-4 text-xs font-semibold text-[var(--accent-primary-fg)]"
        >
          Entrar
        </Link>
      </main>
    );
  }

  const trackTitle = (id: string) =>
    tracks.find((track) => track.id === id)?.title ?? "Trilha";

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      <header>
        <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
          Turmas
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Crie uma turma para acompanhar o progresso de alunos nas trilhas, ou
          entre em uma com o código do professor. O professor vê apenas
          @usuário, nome e progresso nas trilhas atribuídas.
        </p>
      </header>

      <div className="grid gap-3 sm:grid-cols-2">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              const client = getSupabaseClient();
              if (!client) return;
              const id = await createClassroom(newName, client);
              setNewName("");
              await loadClassrooms();
              setSelectedId(id);
            });
          }}
          className="space-y-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
        >
          <label
            htmlFor="classroom-name"
            className="text-xs font-medium text-[var(--text-secondary)]"
          >
            Nova turma
          </label>
          <div className="flex gap-2">
            <input
              id="classroom-name"
              className={`${INPUT_CLASS} min-w-0 flex-1`}
              value={newName}
              maxLength={80}
              onChange={(event) => setNewName(event.target.value)}
              placeholder="Ex.: Lógica 2026"
            />
            <button
              type="submit"
              disabled={busy || newName.trim().length < 2}
              className={PRIMARY_BUTTON}
            >
              Criar
            </button>
          </div>
        </form>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              const client = getSupabaseClient();
              if (!client) return;
              const id = await joinClassroom(joinCode, client);
              setJoinCode("");
              await loadClassrooms();
              setSelectedId(id);
            });
          }}
          className="space-y-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
        >
          <label
            htmlFor="classroom-code"
            className="text-xs font-medium text-[var(--text-secondary)]"
          >
            Entrar com código
          </label>
          <div className="flex gap-2">
            <input
              id="classroom-code"
              className={`${INPUT_CLASS} min-w-0 flex-1 font-mono uppercase`}
              value={joinCode}
              maxLength={8}
              onChange={(event) => setJoinCode(event.target.value)}
              placeholder="AB12CD34"
            />
            <button
              type="submit"
              disabled={busy || joinCode.trim().length !== 8}
              className={PRIMARY_BUTTON}
            >
              Entrar
            </button>
          </div>
        </form>
      </div>

      {loading ? (
        <div className="h-24 animate-pulse rounded-lg bg-[var(--bg-elevated)]" />
      ) : classrooms.length === 0 ? (
        <p className="rounded-lg border border-dashed border-[var(--border-subtle)] p-6 text-center text-sm text-[var(--text-muted)]">
          Você ainda não participa de nenhuma turma.
        </p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {classrooms.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                aria-pressed={item.id === selectedId}
                onClick={() => setSelectedId(item.id)}
                className={`w-full rounded-lg border p-3 text-left ${
                  item.id === selectedId
                    ? "border-[var(--accent-primary)] bg-[var(--accent-soft)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]"
                }`}
              >
                <span className="block text-sm font-medium text-[var(--text-primary)]">
                  {item.name}
                </span>
                <span className="block font-mono text-[11px] text-[var(--text-muted)]">
                  {item.role === "owner"
                    ? "Professor"
                    : `Aluno · prof. @${item.owner_username}`}{" "}
                  · {item.member_count} aluno(s)
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {selected ? (
        <section className="space-y-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
              {selected.name}
            </h2>
            {selected.role === "owner" ? (
              <span className="rounded-md border border-[var(--border-subtle)] px-2 py-1 font-mono text-xs text-[var(--text-primary)]">
                Código: {selected.invite_code}
              </span>
            ) : null}
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Trilhas atribuídas
            </h3>
            {assignments.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                Nenhuma trilha atribuída.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {assignments.map((assignment) => (
                  <li
                    key={assignment.id}
                    className="flex items-center justify-between gap-2 rounded-md border border-[var(--border-subtle)] px-3 py-2 text-sm"
                  >
                    <span className="min-w-0 truncate text-[var(--text-primary)]">
                      {trackTitle(assignment.track_id)}
                      {assignment.due_date ? (
                        <span className="ml-2 font-mono text-[11px] text-[var(--text-muted)]">
                          até{" "}
                          {new Date(
                            `${assignment.due_date}T00:00:00`,
                          ).toLocaleDateString("pt-BR")}
                        </span>
                      ) : null}
                    </span>
                    {selected.role === "owner" ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void run(async () => {
                            const client = getSupabaseClient();
                            if (!client) return;
                            await unassignTrackFromClassroom(
                              selected.id,
                              assignment.track_id,
                              client,
                            );
                            await loadDetail(selected);
                          })
                        }
                        className="shrink-0 text-xs text-[var(--text-muted)] hover:text-[var(--status-error)] hover:underline"
                      >
                        Remover
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
            {selected.role === "member" && assignments.length > 0 ? (
              <Link
                href="/trilhas"
                className="inline-block text-xs font-medium text-[var(--accent-primary)] hover:underline"
              >
                Ir para as trilhas
              </Link>
            ) : null}
          </div>

          {selected.role === "owner" ? (
            <>
              <div className="flex flex-wrap items-end gap-2">
                <label className="space-y-1 text-xs font-medium text-[var(--text-secondary)]">
                  Trilha
                  <select
                    className={`${INPUT_CLASS} block`}
                    value={assignTrackId}
                    onChange={(event) => setAssignTrackId(event.target.value)}
                  >
                    <option value="">Escolha...</option>
                    {tracks.map((track) => (
                      <option key={track.id} value={track.id}>
                        {track.title}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1 text-xs font-medium text-[var(--text-secondary)]">
                  Entrega (opcional)
                  <input
                    type="date"
                    className={`${INPUT_CLASS} block`}
                    value={assignDue}
                    onChange={(event) => setAssignDue(event.target.value)}
                  />
                </label>
                <button
                  type="button"
                  disabled={busy || !assignTrackId}
                  onClick={() =>
                    void run(async () => {
                      const client = getSupabaseClient();
                      if (!client) return;
                      await assignTrackToClassroom(
                        selected.id,
                        assignTrackId,
                        assignDue || null,
                        client,
                      );
                      setAssignTrackId("");
                      setAssignDue("");
                      await loadDetail(selected);
                    })
                  }
                  className={PRIMARY_BUTTON}
                >
                  Atribuir
                </button>
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Progresso dos alunos
                </h3>
                {progress.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">
                    Nenhum aluno ainda. Compartilhe o código da turma.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {progress.map((row) => {
                      const percent = computeProgressPercent(row);
                      return (
                        <li
                          key={row.user_id}
                          className="space-y-1 rounded-md border border-[var(--border-subtle)] px-3 py-2"
                        >
                          <div className="flex items-center justify-between gap-2 text-sm">
                            <span className="min-w-0 truncate text-[var(--text-primary)]">
                              {row.full_name || row.username}{" "}
                              <span className="font-mono text-[11px] text-[var(--text-muted)]">
                                @{row.username}
                              </span>
                            </span>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void run(async () => {
                                  const client = getSupabaseClient();
                                  if (!client) return;
                                  await removeClassroomMember(
                                    selected.id,
                                    row.user_id,
                                    client,
                                  );
                                  await Promise.all([
                                    loadClassrooms(),
                                    loadDetail(selected),
                                  ]);
                                })
                              }
                              className="shrink-0 text-xs text-[var(--text-muted)] hover:text-[var(--status-error)] hover:underline"
                            >
                              Remover
                            </button>
                          </div>
                          <div
                            role="progressbar"
                            aria-label={`Progresso de @${row.username}`}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={percent}
                            className="h-1.5 overflow-hidden rounded-full bg-[var(--bg-elevated)]"
                          >
                            <div
                              className="h-full bg-[var(--accent-primary)]"
                              style={{ width: `${percent}%` }}
                            />
                          </div>
                          <p className="font-mono text-[11px] text-[var(--text-muted)]">
                            {row.completed_lessons}/{row.total_lessons} lições
                            {row.last_activity
                              ? ` · última atividade ${new Date(row.last_activity).toLocaleDateString("pt-BR")}`
                              : ""}
                          </p>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </>
          ) : null}

          <div>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const client = getSupabaseClient();
                  if (!client) return;
                  if (selected.role === "owner") {
                    if (
                      !window.confirm(
                        "Excluir esta turma para todos os alunos?",
                      )
                    )
                      return;
                    await deleteClassroom(selected.id, client);
                  } else {
                    await leaveClassroom(selected.id, client);
                  }
                  setSelectedId(null);
                  await loadClassrooms();
                })
              }
              className={GHOST_BUTTON}
            >
              {selected.role === "owner" ? "Excluir turma" : "Sair da turma"}
            </button>
          </div>
        </section>
      ) : null}
    </main>
  );
}
