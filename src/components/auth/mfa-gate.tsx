"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useDialogA11y } from "@/hooks/use-dialog-a11y";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useAuth } from "@/modules/auth/auth-provider";
import {
  getMfaStatus,
  isValidMfaCode,
  verifyTotpCode,
} from "@/modules/auth/mfa-service";
import { useI18n } from "@/modules/i18n/i18n-provider";

/** Pede o código TOTP quando a conta tem 2FA e a sessão ainda está em aal1. */
export function MfaGate() {
  const { user, signOut } = useAuth();
  const { t } = useI18n();
  const [factorId, setFactorId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const userId = user?.id ?? null;

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const client = getSupabaseClient();
      if (!client || !userId) {
        if (!cancelled) setFactorId(null);
        return;
      }
      try {
        const status = await getMfaStatus(client);
        if (!cancelled) {
          setFactorId(status.needsChallenge ? status.verifiedFactorId : null);
        }
      } catch {
        // Sem 2FA disponível: não bloqueia a sessão.
        if (!cancelled) setFactorId(null);
      }
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [userId]);

  const open = Boolean(userId && factorId);

  useDialogA11y({ open, containerRef: dialogRef, initialFocusRef: inputRef });

  if (!open || !factorId) {
    return null;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const client = getSupabaseClient();
    if (!client || !factorId) return;
    setSubmitting(true);
    setError(null);
    try {
      await verifyTotpCode(client, factorId, code);
      setFactorId(null);
      setCode("");
    } catch (err) {
      setError(err instanceof Error ? err.message : null);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="mfa-gate-title"
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 px-4"
    >
      <div
        ref={dialogRef}
        className="w-full max-w-sm space-y-4 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-5"
      >
        <div>
          <h2
            id="mfa-gate-title"
            className="font-display text-lg font-semibold text-[var(--text-primary)]"
          >
            {t("mfa.gate.title")}
          </h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            {t("mfa.gate.description")}
          </p>
        </div>
        <form onSubmit={handleSubmit} className="space-y-3">
          <label
            htmlFor="mfa-gate-code"
            className="block text-xs font-medium text-[var(--text-secondary)]"
          >
            {t("mfa.code.label")}
          </label>
          <input
            ref={inputRef}
            id="mfa-gate-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={7}
            value={code}
            onChange={(event) => setCode(event.target.value)}
            className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-center font-mono text-lg tracking-widest text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
          />
          {error ? (
            <p role="alert" className="text-xs text-[var(--status-error)]">
              {error}
            </p>
          ) : null}
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={submitting || !isValidMfaCode(code)}
              className="min-h-10 flex-1 rounded-md bg-[var(--accent-primary)] px-4 text-sm font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
            >
              {submitting ? t("mfa.verifying") : t("mfa.verify")}
            </button>
            <button
              type="button"
              onClick={() => void signOut()}
              className="min-h-10 rounded-md border border-[var(--border-subtle)] px-4 text-sm text-[var(--text-secondary)]"
            >
              {t("mfa.signOut")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
