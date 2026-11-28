"use client";

import { useState } from "react";
import { OctopyBadge } from "@/components/brand/octopy-badge";
import { LanguageIcon } from "@/components/sandbox/language-icon";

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
  const activeSnippet = SANDBOX_SNIPPETS[activeTab];

  return (
    <div className="min-w-0 overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
      {/* Barra de arquivos do Sandbox */}
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1">
        <div
          role="tablist"
          aria-label="Arquivos de demonstração do Sandbox"
          className="flex min-w-0 items-center gap-1 overflow-x-auto"
        >
          {SANDBOX_TAB_ORDER.map((tabId) => {
            const tab = SANDBOX_SNIPPETS[tabId];
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 font-mono text-xs tracking-tight transition-colors ${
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

      {/* Área de código em --bg-code */}
      <div className="bg-[var(--bg-code)] px-4 py-3.5 text-[var(--text-primary)]">
        <pre className="overflow-x-auto font-mono text-xs leading-relaxed tracking-tight">
          <code>{activeSnippet.code}</code>
        </pre>
      </div>

      {/* Output real do Sandbox */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[var(--border-subtle)] bg-[var(--bg-code)] px-4 py-2.5 font-mono text-xs tracking-tight">
        <span className="shrink-0 text-[11px] uppercase tracking-[0.06em] text-[var(--status-success)]">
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
  );
}
