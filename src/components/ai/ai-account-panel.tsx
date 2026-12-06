"use client";

import { useCallback, useEffect, useState } from "react";
import {
  countMyAiUsage,
  listAiAssessments,
  listAiCredentials,
  revokeAiCredential,
  saveAiCredential,
  type AiAssessment,
  type AiCredential,
} from "@/modules/ai/ai-account-service";
import { PROVIDERS, type ProviderId } from "@/modules/ai/ai-schemas";

const BYOK_PROVIDERS = (Object.keys(PROVIDERS) as ProviderId[]).filter(
  (id) => PROVIDERS[id].byok,
);

const TRAINING: Record<string, string> = {
  yes: "usa os dados para treinamento",
  no: "informa não usar os dados para treinamento",
  opt_out: "permite desativar o uso em treinamento",
  unconfirmed: "treinamento não confirmado pelo provedor",
};

const FIELD =
  "rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-sm text-[var(--text-primary)]";

export function AiAccountPanel() {
  const [credentials, setCredentials] = useState<AiCredential[]>([]);
  const [usage, setUsage] = useState<Awaited<
    ReturnType<typeof countMyAiUsage>
  > | null>(null);
  const [assessments, setAssessments] = useState<AiAssessment[]>([]);
  const [provider, setProvider] = useState<ProviderId>("groq");
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [keys, totals, reviews] = await Promise.all([
        listAiCredentials(),
        countMyAiUsage(),
        listAiAssessments(),
      ]);
      setCredentials(keys);
      setUsage(totals);
      setAssessments(reviews.filter((item) => item.status === "approved"));
      setError(null);
    } catch {
      setError("Os recursos de IA ainda não estão disponíveis nesta conta.");
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao salvar.");
    } finally {
      setBusy(false);
    }
  }

  function save() {
    const value = secret;
    if (value.trim().length < 16 || busy) return;
    // A chave sai do estado imediatamente e nunca volta do servidor.
    setSecret("");
    void run(() => saveAiCredential(provider, value));
  }

  return (
    <section
      aria-labelledby="ai-account-title"
      className="codit-panel space-y-4 p-5 sm:p-6"
    >
      <div>
        <h2
          id="ai-account-title"
          className="text-base font-semibold text-[var(--text-primary)]"
        >
          Inteligência artificial
        </h2>
        <p className="text-sm text-[var(--text-secondary)]">
          Use sua própria chave de API. Ela é guardada cifrada no servidor; o
          consumo é cobrado pelo provedor, na sua conta.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <select
          aria-label="Provedor"
          value={provider}
          onChange={(event) => setProvider(event.target.value as ProviderId)}
          className={FIELD}
        >
          {BYOK_PROVIDERS.map((id) => (
            <option key={id} value={id}>
              {PROVIDERS[id].label}
            </option>
          ))}
        </select>
        <input
          type="password"
          autoComplete="off"
          aria-label="Chave de API"
          placeholder="Chave de API"
          value={secret}
          onChange={(event) => setSecret(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              save();
            }
          }}
          className={`${FIELD} min-w-0 flex-1`}
        />
        <button
          type="button"
          disabled={busy || secret.trim().length < 16}
          onClick={save}
          className="rounded-md bg-[var(--accent-primary)] px-3.5 py-1.5 text-sm font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
        >
          Salvar chave
        </button>
      </div>

      {credentials.length ? (
        <ul className="divide-y divide-[var(--border-subtle)] text-sm">
          {credentials.map((item) => (
            <li
              key={item.provider}
              className="flex items-center justify-between gap-3 py-2"
            >
              <span className="text-[var(--text-primary)]">
                {PROVIDERS[item.provider].label}{" "}
                <span className="font-mono text-[var(--text-muted)]">
                  ••••{item.last4}
                </span>
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void run(() => revokeAiCredential(item.provider))
                }
                className="text-sm font-semibold text-[var(--status-error)]"
              >
                Revogar
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {usage ? (
        <p className="text-sm text-[var(--text-secondary)]">
          Franquia do Codit: {usage.platformToday} pedido(s) hoje,{" "}
          {usage.platformMonth} no mês. Com sua chave: {usage.ownKeyMonth} no
          mês. Tokens no mês: {usage.inputTokens} de entrada,{" "}
          {usage.outputTokens} de saída.
        </p>
      ) : null}

      <div className="space-y-1.5">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
          Quem processa seus dados
        </h3>
        {assessments.length === 0 ? (
          <p className="text-sm text-[var(--text-secondary)]">
            Nenhum provedor foi aprovado para o catálogo do Codit. Com sua
            própria chave, valem os termos que você aceitou com o provedor.
          </p>
        ) : (
          <ul className="space-y-2 text-sm text-[var(--text-secondary)]">
            {assessments.map((item) => (
              <li key={item.id}>
                <strong className="text-[var(--text-primary)]">
                  {item.provider}
                </strong>{" "}
                (plano {item.plan === "free" ? "gratuito" : "pago"}):{" "}
                {TRAINING[item.trainingUse] ?? TRAINING.unconfirmed}. Retenção:{" "}
                {item.retention || "não confirmada pelo provedor"}. Região:{" "}
                {item.regions || "não confirmada pelo provedor"}.{" "}
                {item.sources.map((url, index) => (
                  <a
                    key={url}
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline"
                  >
                    fonte {index + 1}{" "}
                  </a>
                ))}
              </li>
            ))}
          </ul>
        )}
      </div>

      {error ? (
        <p role="alert" className="text-sm text-[var(--status-error)]">
          {error}
        </p>
      ) : null}
    </section>
  );
}
