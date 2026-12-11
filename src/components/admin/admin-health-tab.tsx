"use client";

import { useCallback, useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";
import {
  getAdminHealthSummary,
  ratioPercent,
  type AdminHealthSummary,
} from "@/modules/admin/admin-health";
import { AdminFunnelSection } from "@/components/admin/admin-funnel-section";
import { AdminLessonDropoffSection } from "@/components/admin/admin-lesson-dropoff-section";

const WINDOWS = [
  { hours: 24, label: "24 h" },
  { hours: 168, label: "7 dias" },
  { hours: 720, label: "30 dias" },
] as const;

const RUNTIME_LABEL: Record<string, string> = {
  client_iframe: "JavaScript/HTML no navegador",
  client_pyodide: "Python no navegador",
  remote_judge0: "Execução remota (Judge0)",
  remote_piston: "Execução remota (Piston)",
};

const CALL_STATUS_LABEL: Record<string, string> = {
  ringing: "Tocando",
  active: "Em andamento",
  ended: "Encerradas",
  missed: "Perdidas",
  cancelled: "Canceladas",
};

function Metric({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
      <p className="text-xs text-[var(--text-secondary)]">{label}</p>
      <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[var(--text-primary)]">
        {value}
      </p>
      {hint ? (
        <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">{hint}</p>
      ) : null}
    </div>
  );
}

/** Resumo de erros do cliente, chamadas, push e execuções de lição. */
export function AdminHealthTab() {
  const [hours, setHours] = useState<number>(24);
  const [summary, setSummary] = useState<AdminHealthSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (windowHours: number) => {
    const client = getSupabaseClient();
    if (!client) return;
    setLoading(true);
    setError(null);
    try {
      setSummary(await getAdminHealthSummary(windowHours, client));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao carregar.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(hours), 0);
    return () => window.clearTimeout(timer);
  }, [hours, load]);

  const calls = summary?.calls.by_status ?? {};
  const totalCalls = Object.values(calls).reduce((sum, n) => sum + n, 0);
  const failedCalls = (calls.missed ?? 0) + (calls.cancelled ?? 0);

  return (
    <section aria-labelledby="admin-health-title" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2
            id="admin-health-title"
            className="font-display text-lg font-semibold text-[var(--text-primary)]"
          >
            Saúde do app
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">
            Números agregados, sem dados pessoais. Use para achar falhas antes
            dos alunos reclamarem.
          </p>
        </div>
        <div
          role="group"
          aria-label="Período"
          className="flex gap-1 rounded-md border border-[var(--border-subtle)] p-1"
        >
          {WINDOWS.map((option) => (
            <button
              key={option.hours}
              type="button"
              aria-pressed={hours === option.hours}
              onClick={() => setHours(option.hours)}
              className={`min-h-8 rounded px-3 text-xs font-medium ${
                hours === option.hours
                  ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded-md border border-[var(--status-error)] px-3 py-2 text-sm text-[var(--status-error)]"
        >
          {error}
        </p>
      ) : null}

      {loading && !summary ? (
        <div className="h-40 animate-pulse rounded-lg bg-[var(--bg-elevated)]" />
      ) : summary ? (
        <div
          className={`space-y-5 ${loading ? "opacity-60" : ""}`}
          aria-busy={loading}
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Metric
              label="Erros no cliente"
              value={String(summary.errors.total)}
              hint={`${summary.errors.affected_users} usuário(s) afetado(s)`}
            />
            <Metric
              label="Chamadas sem atender"
              value={`${ratioPercent(failedCalls, totalCalls)}%`}
              hint={`${failedCalls} de ${totalCalls} chamada(s)`}
            />
            <Metric
              label="Aparelhos com push"
              value={String(summary.push.devices)}
              hint={`${summary.push.active_7d} ativo(s) nos últimos 7 dias`}
            />
            <Metric
              label="Notificações criadas"
              value={String(summary.push.notifications)}
            />
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Erros mais frequentes
              </h3>
              {summary.errors.top.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  Nenhum erro registrado no período.
                </p>
              ) : (
                <ol className="space-y-1.5">
                  {summary.errors.top.map((item) => (
                    <li
                      key={`${item.error_type}:${item.message}`}
                      className="rounded-md border border-[var(--border-subtle)] px-3 py-2"
                    >
                      <p className="line-clamp-2 text-sm text-[var(--text-primary)]">
                        {item.message}
                      </p>
                      <p className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                        {item.count}x · {item.route ?? "/"} ·{" "}
                        {new Date(item.last_at).toLocaleString("pt-BR")}
                      </p>
                    </li>
                  ))}
                </ol>
              )}
            </div>

            <div className="space-y-5">
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Execução de lições
                </h3>
                {summary.lessons.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">
                    Nenhuma tentativa no período.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {summary.lessons.map((row) => (
                      <li
                        key={row.runtime}
                        className="flex items-center justify-between gap-2 text-sm"
                      >
                        <span className="text-[var(--text-secondary)]">
                          {RUNTIME_LABEL[row.runtime] ?? row.runtime}
                        </span>
                        <span className="font-mono text-xs tabular-nums text-[var(--text-primary)]">
                          {ratioPercent(row.passed, row.total)}% aprovadas ·{" "}
                          {row.total}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Chamadas
                </h3>
                {totalCalls === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">
                    Nenhuma chamada no período.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {Object.entries(calls).map(([status, count]) => (
                      <li
                        key={status}
                        className="flex items-center justify-between gap-2 text-sm"
                      >
                        <span className="text-[var(--text-secondary)]">
                          {CALL_STATUS_LABEL[status] ?? status}
                        </span>
                        <span className="font-mono text-xs tabular-nums text-[var(--text-primary)]">
                          {count}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Origem dos erros
                </h3>
                <ul className="space-y-1.5">
                  {summary.errors.by_source.map((row) => (
                    <li
                      key={row.source}
                      className="flex items-center justify-between gap-2 text-sm"
                    >
                      <span className="font-mono text-xs text-[var(--text-secondary)]">
                        {row.source}
                      </span>
                      <span className="font-mono text-xs tabular-nums text-[var(--text-primary)]">
                        {row.count}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <AdminFunnelSection />

      <AdminLessonDropoffSection />
    </section>
  );
}
