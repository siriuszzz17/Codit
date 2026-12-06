"use client";

import { useCallback, useEffect, useState } from "react";
import {
  getAiUsageSummary,
  listAiAssessments,
  reviewAiAssessment,
  type AiAssessment,
} from "@/modules/ai/ai-account-service";

const CELL =
  "border-b border-[var(--border-subtle)] px-2 py-1.5 text-left align-top";
const BUTTON =
  "rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)] disabled:opacity-50";

export function AdminAiTab({ isFounder }: { isFounder: boolean }) {
  const [usage, setUsage] = useState<
    Awaited<ReturnType<typeof getAiUsageSummary>>
  >([]);
  const [assessments, setAssessments] = useState<AiAssessment[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [summary, reviews] = await Promise.all([
        getAiUsageSummary(30),
        listAiAssessments(),
      ]);
      setUsage(summary);
      setAssessments(reviews);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Falha ao carregar dados de IA.",
      );
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function review(id: string, status: AiAssessment["status"]) {
    setBusy(true);
    try {
      await reviewAiAssessment(id, status);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao avaliar.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {error ? (
        <p role="alert" className="text-sm text-[var(--status-error)]">
          {error}
        </p>
      ) : null}

      <section className="codit-panel space-y-3 overflow-x-auto p-5">
        <h2 className="text-base font-semibold text-[var(--text-primary)]">
          Consumo nos últimos 30 dias
        </h2>
        {usage.length === 0 ? (
          <p className="text-sm text-[var(--text-secondary)]">
            Nenhum uso registrado.
          </p>
        ) : (
          <table className="w-full text-xs text-[var(--text-primary)]">
            <thead>
              <tr>
                {[
                  "Modelo",
                  "Origem",
                  "Pedidos",
                  "Erros",
                  "Usuários",
                  "Tokens",
                  "Custo (US$)",
                  "Latência",
                  "Fallbacks",
                  "Ferramentas",
                ].map((label) => (
                  <th key={label} className={CELL}>
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {usage.map((row) => (
                <tr
                  key={`${row.provider}:${row.model_id}:${row.billing_source}`}
                >
                  <td className={CELL}>
                    {row.provider} · {row.model_id}
                  </td>
                  <td className={CELL}>{row.billing_source}</td>
                  <td className={CELL}>{row.requests}</td>
                  <td className={CELL}>{row.errors}</td>
                  <td className={CELL}>{row.users}</td>
                  <td className={CELL}>
                    {row.input_tokens} / {row.output_tokens}
                  </td>
                  <td className={CELL}>
                    {Number(row.estimated_cost_usd).toFixed(4)}
                  </td>
                  <td className={CELL}>{row.avg_latency_ms} ms</td>
                  <td className={CELL}>{row.fallbacks}</td>
                  <td className={CELL}>{row.tool_calls}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="codit-panel space-y-3 p-5">
        <h2 className="text-base font-semibold text-[var(--text-primary)]">
          Avaliações de provedores
        </h2>
        <p className="text-sm text-[var(--text-secondary)]">
          Leia as fontes oficiais antes de aprovar.
          {isFounder ? "" : " Somente o founder aprova."}
        </p>
        <ul className="divide-y divide-[var(--border-subtle)]">
          {assessments.map((item) => (
            <li
              key={item.id}
              className="space-y-1 py-3 text-sm text-[var(--text-secondary)]"
            >
              <p className="text-[var(--text-primary)]">
                <strong>{item.provider}</strong> · plano {item.plan} ·{" "}
                {item.status}
              </p>
              <p>
                Treinamento: {item.trainingUse}. Retenção:{" "}
                {item.retention || "não confirmada"}. Região:{" "}
                {item.regions || "não confirmada"}. {item.saasTerms}
              </p>
              <p>
                {item.sources.map((url) => (
                  <a
                    key={url}
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mr-3 break-all underline"
                  >
                    {url}
                  </a>
                ))}
              </p>
              {isFounder ? (
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy || item.status === "approved"}
                    onClick={() => void review(item.id, "approved")}
                    className={BUTTON}
                  >
                    Aprovar
                  </button>
                  <button
                    type="button"
                    disabled={busy || item.status === "rejected"}
                    onClick={() => void review(item.id, "rejected")}
                    className={BUTTON}
                  >
                    Reprovar
                  </button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
