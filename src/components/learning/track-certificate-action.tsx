"use client";

import Link from "next/link";
import { useState } from "react";
import { emitAppToast } from "@/lib/app-toast";
import { getSupabaseClient } from "@/lib/supabase/client";
import {
  buildCertificatePath,
  issueTrackCertificate,
} from "@/modules/learning/certificate-service";

/** Emite (ou reabre) o certificado verificável de uma trilha concluída. */
export function TrackCertificateAction({ trackId }: { trackId: string }) {
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (code) {
    return (
      <Link
        href={buildCertificatePath(code)}
        className="inline-flex min-h-9 shrink-0 items-center justify-center rounded-md border border-[var(--status-success)]/40 bg-[var(--status-success)]/10 px-4 text-xs font-semibold text-[var(--status-success)] transition-colors hover:bg-[var(--status-success)]/15 sm:text-sm"
      >
        Ver certificado
      </Link>
    );
  }

  async function handleIssue() {
    const client = getSupabaseClient();
    if (!client || busy) return;
    setBusy(true);
    try {
      setCode(await issueTrackCertificate(trackId, client));
    } catch (err) {
      emitAppToast({
        tone: "error",
        title: "Certificado indisponível",
        detail: err instanceof Error ? err.message : "Tente de novo em instantes.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void handleIssue()}
      disabled={busy}
      className="inline-flex min-h-9 shrink-0 items-center justify-center rounded-md border border-[var(--border-strong)] px-4 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] disabled:opacity-60 sm:text-sm"
    >
      {busy ? "Emitindo..." : "Emitir certificado"}
    </button>
  );
}
