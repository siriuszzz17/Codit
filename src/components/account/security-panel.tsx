"use client";

import { useEffect, useState } from "react";
import { emitAppToast } from "@/lib/app-toast";
import { getSupabaseClient } from "@/lib/supabase/client";
import {
  getMfaStatus,
  isValidMfaCode,
  removeTotpFactor,
  startTotpEnrollment,
  verifyTotpCode,
  type MfaEnrollment,
} from "@/modules/auth/mfa-service";
import { useI18n } from "@/modules/i18n/i18n-provider";

export function SecurityPanel() {
  const { t } = useI18n();
  const [factorId, setFactorId] = useState<string | null>(null);
  const [enrollment, setEnrollment] = useState<MfaEnrollment | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const client = getSupabaseClient();
      if (!client) {
        if (!cancelled) setLoaded(true);
        return;
      }
      try {
        const status = await getMfaStatus(client);
        if (!cancelled) setFactorId(status.verifiedFactorId);
      } catch {
        // 2FA indisponível neste ambiente: o painel só mostra "Desativada".
      } finally {
        if (!cancelled) setLoaded(true);
      }
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : null);
    } finally {
      setBusy(false);
    }
  }

  const enabled = Boolean(factorId);

  return (
    <section
      aria-labelledby="security-panel-title"
      className="space-y-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2
            id="security-panel-title"
            className="font-display text-base font-semibold text-[var(--text-primary)]"
          >
            {t("mfa.panel.title")}
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            {t("mfa.panel.description")}
          </p>
        </div>
        {loaded ? (
          <span className="rounded-md border border-[var(--border-subtle)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
            {enabled ? t("mfa.panel.enabled") : t("mfa.panel.disabled")}
          </span>
        ) : null}
      </div>

      {enrollment ? (
        <div className="space-y-3">
          <p className="text-xs text-[var(--text-secondary)]">
            {t("mfa.panel.scan")}
          </p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={enrollment.qrCodeSvg}
            alt=""
            width={160}
            height={160}
            className="rounded-md bg-white p-2"
          />
          <p className="break-all font-mono text-[11px] text-[var(--text-muted)]">
            {t("mfa.panel.secret")}: {enrollment.secret}
          </p>
          <label htmlFor="security-mfa-code" className="sr-only">
            {t("mfa.code.label")}
          </label>
          <input
            id="security-mfa-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={7}
            value={code}
            onChange={(event) => setCode(event.target.value)}
            placeholder="000000"
            className="w-40 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-center font-mono tracking-widest text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
          />
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy || !isValidMfaCode(code)}
              onClick={() =>
                void run(async () => {
                  const client = getSupabaseClient();
                  if (!client) return;
                  await verifyTotpCode(client, enrollment.factorId, code);
                  setFactorId(enrollment.factorId);
                  setEnrollment(null);
                  setCode("");
                  emitAppToast({
                    tone: "success",
                    title: t("mfa.panel.title"),
                    detail: t("mfa.panel.enabledToast"),
                    durationMs: 2500,
                  });
                })
              }
              className="min-h-9 rounded-md bg-[var(--accent-primary)] px-4 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
            >
              {t("mfa.panel.confirm")}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const client = getSupabaseClient();
                  if (client) {
                    await removeTotpFactor(client, enrollment.factorId).catch(
                      () => undefined,
                    );
                  }
                  setEnrollment(null);
                  setCode("");
                })
              }
              className="min-h-9 rounded-md border border-[var(--border-subtle)] px-4 text-xs text-[var(--text-secondary)]"
            >
              {t("mfa.panel.cancel")}
            </button>
          </div>
        </div>
      ) : loaded ? (
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              const client = getSupabaseClient();
              if (!client) return;
              if (enabled && factorId) {
                await removeTotpFactor(client, factorId);
                setFactorId(null);
                emitAppToast({
                  tone: "success",
                  title: t("mfa.panel.title"),
                  detail: t("mfa.panel.disabledToast"),
                  durationMs: 2500,
                });
              } else {
                setEnrollment(await startTotpEnrollment(client));
              }
            })
          }
          className="min-h-9 rounded-md border border-[var(--border-strong)] px-4 text-xs font-medium text-[var(--text-primary)] disabled:opacity-50"
        >
          {enabled ? t("mfa.panel.disable") : t("mfa.panel.enable")}
        </button>
      ) : null}

      {error ? (
        <p role="alert" className="text-xs text-[var(--status-error)]">
          {error}
        </p>
      ) : null}
    </section>
  );
}
