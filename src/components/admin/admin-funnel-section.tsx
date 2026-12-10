"use client";

import { useCallback, useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";
import {
  buildFunnelSteps,
  getAdminProductFunnel,
  type AdminProductFunnel,
  type FunnelStepKey,
} from "@/modules/admin/admin-funnel";

const WINDOWS = [
  { days: 7, label: "7 dias" },
  { days: 30, label: "30 dias" },
  { days: 90, label: "90 dias" },
] as const;

const STEP_LABEL: Record<FunnelStepKey, string> = {
  signups: "Cadastros",
  first_attempt: "Tentaram uma lição",
  first_pass: "Passaram numa lição",
  returned_d1: "Voltaram após 1 dia",
  returned_d7: "Voltaram após 7 dias",
  exam_done: "Fizeram uma prova",
};

const STEP_HINT: Partial<Record<FunnelStepKey, string>> = {
  returned_d1: "Só conta quem se cadastrou há 1 dia ou mais.",
  returned_d7: "Só conta quem se cadastrou há 7 dias ou mais.",
};

/** Funil de ativação e retenção da coorte de cadastros (`admin_product_funnel`). */
export function AdminFunnelSection() {
  const [days, setDays] = useState<number>(30);
  const [funnel, setFunnel] = useState<AdminProductFunnel | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (windowDays: number) => {
    const client = getSupabaseClient();
    if (!client) return;
    setLoading(true);
    setError(null);
    try {
      setFunnel(await getAdminProductFunnel(windowDays, client));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao carregar.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(days), 0);
    return () => window.clearTimeout(timer);
  }, [days, load]);

  const steps = funnel ? buildFunnelSteps(funnel) : [];

  return (
    <section aria-labelledby="admin-funnel-title" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3
            id="admin-funnel-title"
            className="text-sm font-semibold text-[var(--text-primary)]"
          >
            Funil de alunos novos
          </h3>
          <p className="text-xs text-[var(--text-secondary)]">
            Quem se cadastrou no período e até onde chegou. Só contagens.
          </p>
        </div>
        <div
          role="group"
          aria-label="Cadastros no período"
          className="flex gap-1 rounded-md border border-[var(--border-subtle)] p-1"
        >
          {WINDOWS.map((option) => (
            <button
              key={option.days}
              type="button"
              aria-pressed={days === option.days}
              onClick={() => setDays(option.days)}
              className={`min-h-8 rounded px-3 text-xs font-medium ${
                days === option.days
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

      {loading && !funnel ? (
        <div className="h-48 animate-pulse rounded-lg bg-[var(--bg-elevated)]" />
      ) : funnel && funnel.signups === 0 ? (
        <p className="text-xs text-[var(--text-muted)]">
          Nenhum cadastro no período.
        </p>
      ) : funnel ? (
        <ol
          className={`space-y-2 ${loading ? "opacity-60" : ""}`}
          aria-busy={loading}
        >
          {steps.map((step) => (
            <li
              key={step.key}
              className="grid grid-cols-[minmax(0,11rem)_1fr_auto] items-center gap-3 text-sm"
            >
              <span className="text-[var(--text-secondary)]">
                {STEP_LABEL[step.key]}
                {STEP_HINT[step.key] ? (
                  <span className="block text-[11px] text-[var(--text-muted)]">
                    {STEP_HINT[step.key]}
                  </span>
                ) : null}
              </span>
              <span
                aria-hidden="true"
                className="h-2 overflow-hidden rounded-full bg-[var(--bg-elevated)]"
              >
                <span
                  className="block h-full rounded-full bg-[var(--accent-primary)]"
                  style={{ width: `${step.percent}%` }}
                />
              </span>
              <span className="font-mono text-xs tabular-nums text-[var(--text-primary)]">
                {step.key === "signups"
                  ? step.count
                  : `${step.percent}% · ${step.count} de ${step.base}`}
              </span>
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}
