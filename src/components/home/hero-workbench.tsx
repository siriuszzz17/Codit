"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { OctopyBadge } from "@/components/brand/octopy-badge";
import { FirstStepsCard } from "@/components/onboarding/first-steps-card";
import { LanguageIcon } from "@/components/sandbox/language-icon";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useAuth } from "@/modules/auth/auth-provider";
import { useI18n } from "@/modules/i18n/i18n-provider";
import {
  getContinueLearningLesson,
  type ContinueLearningTarget,
} from "@/modules/learning/learning-service";

type SandboxTabId = "html" | "python";

interface SandboxSnippet {
  id: SandboxTabId;
  fileName: string;
  language: "html_css_js" | "python";
  runtimeLabel: string;
  code: string;
  output: string;
  octopyTip: string;
  octopyCodeRef: string;
  octopyHandleRef?: string;
  octopyTipSuffix: string;
}

const SANDBOX_SNIPPETS: Record<SandboxTabId, SandboxSnippet> = {
  html: {
    id: "html",
    fileName: "index.html",
    language: "html_css_js",
    runtimeLabel: "sandbox ativo",
    code: `function saudar(usuario) {
  return \`\${usuario}, seu código roda isolado aqui.\`;
}

console.log(saudar("@voce"));`,
    output: "@voce, seu código roda isolado aqui.",
    octopyTip: "Antes de alterar o retorno, teste o que ",
    octopyCodeRef: 'saudar("@voce")',
    octopyHandleRef: "@usuário",
    octopyTipSuffix: ".",
  },
  python: {
    id: "python",
    fileName: "main.py",
    language: "python",
    runtimeLabel: "pyodide wasm",
    code: `def media(notas):
    return round(sum(notas) / len(notas), 1)

print("media:", media([8.5, 9.0, 9.5]))`,
    output: "media: 9.0  ·  3/3 testes ok",
    octopyTip: "O que acontece em ",
    octopyCodeRef: "media([])",
    octopyTipSuffix: " se a lista chegar vazia? Trate esse caso primeiro.",
  },
};

const SANDBOX_TAB_ORDER: ReadonlyArray<SandboxTabId> = ["html", "python"];

export function HeroWorkbench() {
  const [activeTab, setActiveTab] = useState<SandboxTabId>("html");
  const tabRefs = useRef<Partial<Record<SandboxTabId, HTMLButtonElement | null>>>({});
  const activeSnippet = SANDBOX_SNIPPETS[activeTab];

  function handleTabKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    currentIndex: number,
  ) {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") {
      nextIndex = (currentIndex + 1) % SANDBOX_TAB_ORDER.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex =
        (currentIndex - 1 + SANDBOX_TAB_ORDER.length) % SANDBOX_TAB_ORDER.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = SANDBOX_TAB_ORDER.length - 1;
    }
    if (nextIndex === null) return;
    event.preventDefault();
    const nextTabId = SANDBOX_TAB_ORDER[nextIndex];
    if (!nextTabId) return;
    setActiveTab(nextTabId);
    tabRefs.current[nextTabId]?.focus();
  }

  return (
    <div className="min-w-0 overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
      {/* Barra de arquivos do Sandbox */}
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1">
        <div
          role="tablist"
          aria-label="Arquivos de demonstração do Sandbox"
          className="flex min-w-0 items-center gap-1 overflow-x-auto"
        >
          {SANDBOX_TAB_ORDER.map((tabId, index) => {
            const tab = SANDBOX_SNIPPETS[tabId];
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[tab.id] = el;
                }}
                id={`hero-sandbox-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls="hero-sandbox-tabpanel"
                tabIndex={active ? 0 : -1}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(event) => handleTabKeyDown(event, index)}
                className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 font-mono text-xs tracking-tight transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)] ${
                  active
                    ? "bg-[var(--bg-surface)] font-medium text-[var(--text-primary)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <LanguageIcon language={tab.language} size={13} />
                <span>{tab.fileName}</span>
              </button>
            );
          })}
        </div>

        <span className="inline-flex shrink-0 items-center gap-1.5 font-mono text-[11px] tracking-tight text-[var(--text-secondary)]">
          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 rounded-full bg-[var(--status-success)]"
          />
          {activeSnippet.runtimeLabel}
        </span>
      </div>

      <div
        id="hero-sandbox-tabpanel"
        role="tabpanel"
        aria-labelledby={`hero-sandbox-tab-${activeTab}`}
      >
        {/* Área de código em --bg-code */}
        <div className="codit-code-surface bg-[var(--bg-code)] px-4 py-3.5 text-[var(--text-primary)]">
          <pre className="overflow-x-auto font-mono text-xs leading-relaxed tracking-tight">
            <code>{activeSnippet.code}</code>
          </pre>
        </div>

        {/* Output real do Sandbox */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[var(--border-subtle)] codit-code-surface bg-[var(--bg-code)] px-4 py-2.5 font-mono text-xs tracking-tight">
          <span className="shrink-0 text-[11px] text-[var(--status-success)]">
            stdout
          </span>
          <span className="min-w-0 break-words text-[var(--text-primary)]">
            {activeSnippet.output}
          </span>
        </div>

        {/* Dica curta do Octopy ancorada no rodapé do painel */}
        <div className="flex items-start gap-3 border-t border-[var(--border-subtle)] border-l-2 border-l-[var(--octopy-accent)] bg-[var(--bg-surface)] px-4 py-3">
          <OctopyBadge
            size={28}
            variant="coding"
            className="mt-0.5 shrink-0 rounded-md"
          />
          <div className="min-w-0 space-y-0.5 text-xs leading-relaxed">
            <p className="font-mono text-[11px] font-medium tracking-tight text-[var(--octopy-accent)]">
              Octopy · dica socrática
            </p>
            <p className="text-[var(--text-secondary)]">
              {activeSnippet.octopyTip}
              <code className="font-mono text-[var(--text-primary)]">
                {activeSnippet.octopyCodeRef}
              </code>
              {activeSnippet.octopyHandleRef ? (
                <>
                  {" "}
                  produz com outro{" "}
                  <code className="font-mono text-[var(--text-primary)]">
                    {activeSnippet.octopyHandleRef}
                  </code>
                </>
              ) : null}
              {activeSnippet.octopyTipSuffix}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ContinueLearningCard({
  target,
}: {
  target: ContinueLearningTarget;
}) {
  const { t } = useI18n();
  const lessonHref = `/trilhas/licao?slug=${encodeURIComponent(target.lesson.slug)}`;
  const isResuming = target.status === "in_progress" || target.completedInTrack > 0;
  const statusLabel =
    target.status === "in_progress" ? t("learning.inProgressBadge") : t("learning.nextLesson");
  const headingPrefix = isResuming ? t("learning.continueTitle") : t("learning.startHere");
  const ctaLabel = isResuming ? t("learning.continueAction") : t("onboarding.lesson.ctaStart");

  return (
    <section
      aria-labelledby="continue-learning-title"
      className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
    >
      <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
            <span className="rounded-md border border-[var(--accent-primary)]/40 bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-primary)]">
              {statusLabel}
            </span>
            <span className="text-[var(--text-secondary)]">
              {target.track.title} · +{target.lesson.xp_reward} XP
            </span>
          </div>

          <h2
            id="continue-learning-title"
            className="font-display text-base font-semibold tracking-[-0.015em] text-[var(--text-primary)] sm:text-lg"
          >
            {headingPrefix}: {target.lesson.title}
          </h2>
          <p className="max-w-[64ch] text-xs leading-relaxed text-[var(--text-secondary)] sm:text-sm">
            {target.lesson.summary}
          </p>
        </div>

        <Link
          href={lessonHref}
          className="inline-flex min-h-9 shrink-0 items-center justify-center rounded-md bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] transition-colors hover:bg-[var(--accent-primary-hover)] sm:text-sm"
        >
          {ctaLabel}
        </Link>
      </div>

      <div className="space-y-1.5 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)]/35 px-4 py-3 sm:px-5">
        <div className="flex items-center justify-between gap-2 font-mono text-xs">
          <span className="text-[var(--text-secondary)]">
            Progresso na trilha
          </span>
          <span className="font-medium text-[var(--text-primary)]">
            {target.completedInTrack}/{target.totalInTrack} ({target.percentComplete}%)
          </span>
        </div>
        <div
          role="progressbar"
          aria-valuenow={target.percentComplete}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`Progresso em ${target.track.title}`}
          className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]"
        >
          <div
            className="h-full rounded-full bg-[var(--accent-primary)] transition-all duration-200"
            style={{ width: `${target.percentComplete}%` }}
          />
        </div>
      </div>
    </section>
  );
}

export function HomeLearningProgressSlot() {
  const { user, isLoading: isAuthLoading, isConfigured } = useAuth();
  const [target, setTarget] = useState<ContinueLearningTarget | null>(null);
  const [resolvedUserId, setResolvedUserId] = useState<string | null>(null);

  const userId = user?.id ?? null;

  useEffect(() => {
    if (!isConfigured || isAuthLoading || !userId) {
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      return;
    }

    let cancelled = false;
    void getContinueLearningLesson(userId, client)
      .then((found) => {
        if (!cancelled) {
          setTarget(found);
          setResolvedUserId(userId);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setTarget(null);
          setResolvedUserId(userId);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isAuthLoading, isConfigured, userId]);

  if (!userId) {
    return null;
  }

  const nextLessonHref =
    resolvedUserId === userId && target
      ? `/trilhas/licao?slug=${encodeURIComponent(target.lesson.slug)}`
      : undefined;

  return (
    <div className="space-y-4">
      <FirstStepsCard
        completedLessonsCount={
          resolvedUserId === userId && target ? target.completedInTrack : 0
        }
        nextLessonHref={nextLessonHref}
      />
      {resolvedUserId === userId && target ? (
        <ContinueLearningCard target={target} />
      ) : null}
    </div>
  );
}
