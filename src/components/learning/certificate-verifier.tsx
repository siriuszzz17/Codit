"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { emitAppToast } from "@/lib/app-toast";
import { ShareCardButton } from "@/components/share/share-card-button";
import { getSupabaseClient } from "@/lib/supabase/client";
import type { VerifiedCertificateRpcRow } from "@/lib/supabase/database.types";
import { useI18n } from "@/modules/i18n/i18n-provider";
import {
  buildCertificatePath,
  normalizeCertificateCode,
  verifyTrackCertificate,
} from "@/modules/learning/certificate-service";
import { getLessonLanguageMeta } from "@/modules/learning/lesson-language-meta";

type LookupState =
  | { phase: "idle" }
  | { phase: "loading"; code: string }
  | { phase: "found"; certificate: VerifiedCertificateRpcRow }
  | { phase: "missing"; code: string }
  | { phase: "error"; message: string };

function CodeLookup({ initial }: { initial: string }) {
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const [invalid, setInvalid] = useState(false);

  function submit() {
    const code = normalizeCertificateCode(value);
    if (!code) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    router.push(buildCertificatePath(code));
  }

  return (
    <div className="space-y-2">
      <label htmlFor="certificate-code" className="text-sm font-medium text-[var(--text-primary)]">
        Código do certificado
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          id="certificate-code"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              submit();
            }
          }}
          placeholder="CDT-0000-0000-0000"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={invalid}
          aria-describedby={invalid ? "certificate-code-error" : undefined}
          className="min-h-10 min-w-0 flex-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 font-mono text-sm uppercase tracking-[0.08em] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
        />
        <button
          type="button"
          onClick={submit}
          className="min-h-10 rounded-md bg-[var(--accent-primary)] px-5 text-sm font-semibold text-[var(--accent-primary-fg)] transition-colors hover:bg-[var(--accent-primary-hover)]"
        >
          Verificar
        </button>
      </div>
      {invalid ? (
        <p id="certificate-code-error" className="text-xs text-[var(--status-error)]">
          O código tem o formato CDT seguido de 12 letras ou números (0 a 9, A a F).
        </p>
      ) : null}
    </div>
  );
}

function CertificateCard({ certificate }: { certificate: VerifiedCertificateRpcRow }) {
  const { formatDate, t } = useI18n();
  const holder = certificate.holder_full_name?.trim() || `@${certificate.holder_username}`;
  const language = getLessonLanguageMeta(certificate.track_language).label;
  const hours = Math.max(1, Math.round(certificate.track_estimated_minutes / 60));

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      emitAppToast({
        tone: "success",
        title: "Link copiado",
        detail: "Qualquer pessoa com o link pode verificar este certificado.",
      });
    } catch {
      emitAppToast({
        tone: "error",
        title: "Não foi possível copiar o link",
        detail: "Copie o endereço direto da barra do navegador.",
      });
    }
  }

  return (
    <div className="space-y-4">
      <article
        aria-labelledby="certificate-holder"
        className="relative overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-6 py-10 sm:px-12 sm:py-14 print:border-[var(--text-primary)] print:shadow-none"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-3 rounded-md border border-[var(--border-subtle)]"
        />
        <div className="relative space-y-8 text-center">
          <div className="space-y-2">
            <p className="text-xs text-[var(--text-secondary)]">
              Codit · Certificado de conclusão
            </p>
            <p className="text-sm text-[var(--text-secondary)]">Certificamos que</p>
            <h1
              id="certificate-holder"
              className="font-display text-3xl font-semibold tracking-[-0.03em] text-[var(--text-primary)] sm:text-4xl"
            >
              {holder}
            </h1>
          </div>

          <p className="mx-auto max-w-[46ch] text-base leading-relaxed text-[var(--text-secondary)]">
            concluiu a trilha{" "}
            <strong className="font-semibold text-[var(--text-primary)]">
              {certificate.track_title}
            </strong>{" "}
            em {language}, resolvendo {certificate.lessons_completed}{" "}
            {certificate.lessons_completed === 1 ? "desafio prático" : "desafios práticos"} com
            correção automática, em uma carga estimada de {hours}{" "}
            {hours === 1 ? "hora" : "horas"}.
          </p>

          <dl className="mx-auto grid max-w-lg grid-cols-1 gap-4 border-t border-[var(--border-subtle)] pt-6 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-[var(--text-muted)]">Emitido em</dt>
              <dd className="mt-0.5 font-medium text-[var(--text-primary)]">
                {formatDate(new Date(certificate.issued_at), {
                  day: "2-digit",
                  month: "long",
                  year: "numeric",
                })}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--text-muted)]">Código de verificação</dt>
              <dd className="mt-0.5 font-mono font-medium tracking-[0.06em] text-[var(--text-primary)]">
                {certificate.code}
              </dd>
            </div>
          </dl>

          <p className="inline-flex items-center gap-1.5 rounded-md border border-[var(--status-success)]/35 bg-[var(--status-success)]/10 px-2.5 py-1 text-xs font-medium text-[var(--status-success)]">
            <svg aria-hidden="true" viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3.5 8.5l3 3 6-7" />
            </svg>
            Autêntico: registrado no Codit
          </p>
        </div>
      </article>

      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href={`/comunidade/perfil?u=${encodeURIComponent(certificate.holder_username)}`}
          className="text-sm font-medium text-[var(--accent-primary)] hover:underline"
        >
          Ver perfil de @{certificate.holder_username}
        </Link>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void copyLink()}
            className="min-h-9 rounded-md border border-[var(--border-subtle)] px-4 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            Copiar link
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-9 rounded-md border border-[var(--border-subtle)] px-4 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            Imprimir ou salvar PDF
          </button>
          <ShareCardButton
            variant="primary"
            className="text-xs"
            title={t("share.certificate.title")}
            fileBase={`certificado-${certificate.code}`}
            text={t("share.certificate.text", { track: certificate.track_title })}
            url={typeof window === "undefined" ? undefined : window.location.href}
            buildModel={() => ({
              context: t("share.certificate.context"),
              title: certificate.track_title,
              subtitle: t("share.certificate.subtitle", { holder, language }),
              stats: [
                { value: String(certificate.lessons_completed), label: t("share.certificate.lessons") },
                { value: `${hours}h`, label: t("share.certificate.hours") },
              ],
              chips: [language],
              octopy: "happy",
              footer: `${certificate.code} · codit`,
            })}
          />
        </div>
      </div>
    </div>
  );
}

/** Exemplo ilustrativo do resultado, para quem chega sem código (UX-16). */
function CertificatePreview() {
  return (
    <section aria-labelledby="certificate-preview-title" className="space-y-3">
      <h2
        id="certificate-preview-title"
        className="text-sm font-semibold text-[var(--text-primary)]"
      >
        Como aparece um certificado verificado
      </h2>
      <div
        aria-hidden="true"
        className="select-none rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-6 py-8 text-center opacity-80"
      >
        <p className="text-xs text-[var(--text-secondary)]">Codit · Certificado de conclusão</p>
        <p className="mt-3 font-display text-2xl font-semibold text-[var(--text-primary)]">
          Nome de quem concluiu
        </p>
        <p className="mx-auto mt-3 max-w-[40ch] text-sm text-[var(--text-secondary)]">
          concluiu a trilha Fundamentos de JavaScript, resolvendo 12 desafios práticos com
          correção automática.
        </p>
        <p className="mt-4 font-mono text-xs tracking-[0.06em] text-[var(--text-secondary)]">
          CDT-1A2B-3C4D-5E6F
        </p>
        <p className="mt-3 inline-flex rounded-md border border-[var(--status-success)]/35 bg-[var(--status-success)]/10 px-2.5 py-1 text-xs font-medium text-[var(--status-success)]">
          Autêntico: registrado no Codit
        </p>
      </div>
    </section>
  );
}

/** Página pública de verificação de certificados (`/certificado?codigo=`). */
export function CertificateVerifier() {
  const searchParams = useSearchParams();
  const rawCode = searchParams.get("codigo")?.trim() ?? "";
  const [state, setState] = useState<LookupState>({ phase: "idle" });

  useEffect(() => {
    const code = normalizeCertificateCode(rawCode);
    const client = getSupabaseClient();
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (!code || !client) {
        setState({ phase: "idle" });
        return;
      }
      setState({ phase: "loading", code });
      verifyTrackCertificate(code, client)
        .then((certificate) => {
          if (cancelled) return;
          setState(certificate ? { phase: "found", certificate } : { phase: "missing", code });
        })
        .catch((err: unknown) => {
          if (!cancelled) {
            setState({
              phase: "error",
              message: err instanceof Error ? err.message : "Tente de novo em instantes.",
            });
          }
        });
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [rawCode]);

  return (
    <main className="mx-auto w-full max-w-3xl space-y-6 px-4 py-8 sm:px-6 sm:py-12">
      {state.phase === "found" ? (
        <CertificateCard certificate={state.certificate} />
      ) : (
        <section className="space-y-5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6">
          <div className="space-y-1">
            <h1 className="font-display text-xl font-semibold tracking-[-0.025em] text-[var(--text-primary)]">
              Verificar certificado
            </h1>
            <p className="text-sm text-[var(--text-secondary)]">
              Todo certificado do Codit tem um código único. Digite o código para confirmar quem
              concluiu a trilha e quando.
            </p>
          </div>
          {state.phase === "loading" ? (
            <p role="status" className="text-sm text-[var(--text-secondary)]">
              Verificando {state.code}…
            </p>
          ) : null}
          {state.phase === "missing" ? (
            <p role="alert" className="text-sm text-[var(--status-error)]">
              Nenhum certificado encontrado com o código {state.code}. Confira os caracteres ou
              peça o link original a quem compartilhou.
            </p>
          ) : null}
          {state.phase === "error" ? (
            <p role="alert" className="text-sm text-[var(--status-error)]">
              {state.message}
            </p>
          ) : null}
          <CodeLookup key={rawCode} initial={rawCode} />
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            Quem concluiu a trilha encontra o código no fim do caminho da trilha, no botão do
            certificado. O link compartilhado já abre esta página com o código preenchido.
          </p>
        </section>
      )}

      {state.phase !== "found" ? <CertificatePreview /> : null}
    </main>
  );
}
