"use client";

import type { ComponentProps } from "react";
import { OctopyBadge } from "@/components/brand/octopy-badge";
import { LanguageIcon } from "@/components/sandbox/language-icon";
import {
  mapSandboxLanguageToEditor,
  SandboxCodeEditor,
} from "@/components/sandbox/sandbox-code-editor";
import { SandboxPreview } from "@/components/sandbox/sandbox-preview";
import type { SandboxLanguage } from "@/lib/supabase/database.types";
import {
  getLanguageMeta,
  hasConfiguredRunner,
} from "@/modules/sandbox/language-catalog";
import {
  SANDBOX_FILE_TABS,
  type SandboxFileKey,
  type SandboxProjectFiles,
} from "@/modules/sandbox/sandbox-files";

type CollabBindingValue = NonNullable<
  ComponentProps<typeof SandboxCodeEditor>["collabBinding"]
>;

interface ProjectStudioEditorPaneProps {
  title: string;
  language: SandboxLanguage;
  meta: ReturnType<typeof getLanguageMeta>;
  isMultiFile: boolean;
  files: SandboxProjectFiles;
  activeTab: SandboxFileKey;
  sourceCode: string;
  effectiveSourceCode: string;
  lineCount: number;
  mobilePane: "editor" | "preview";
  canFormatCurrentEditor: boolean;
  isFormatting: boolean;
  runTrigger: number;
  octopyDockOpen: boolean;
  octopyStudioTip: string;
  collabBindings: Record<string, CollabBindingValue> | null;
  onSelectMobilePane: (pane: "editor" | "preview") => void;
  onSelectTab: (tab: SandboxFileKey) => void;
  onUpdateFileContent: (tab: SandboxFileKey, content: string) => void;
  onSourceCodeChange: (value: string) => void;
  onFormatCode: () => void;
  onRunPreview: () => void;
  onToggleOctopyDock: () => void;
}

export function ProjectStudioEditorPane({
  title,
  language,
  meta,
  isMultiFile,
  files,
  activeTab,
  sourceCode,
  effectiveSourceCode,
  lineCount,
  mobilePane,
  canFormatCurrentEditor,
  isFormatting,
  runTrigger,
  octopyDockOpen,
  octopyStudioTip,
  collabBindings,
  onSelectMobilePane,
  onSelectTab,
  onUpdateFileContent,
  onSourceCodeChange,
  onFormatCode,
  onRunPreview,
  onToggleOctopyDock,
}: ProjectStudioEditorPaneProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--bg-canvas)]">
      {/* Abas Mobile (< lg) */}
      <div
        role="tablist"
        aria-label="Alternar entre editor e preview"
        className="grid h-9 shrink-0 grid-cols-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] lg:hidden"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mobilePane === "editor"}
          onClick={() => onSelectMobilePane("editor")}
          className={`flex items-center justify-center border-b-2 px-2 font-mono text-xs transition-colors ${
            mobilePane === "editor"
              ? "border-[var(--accent-primary)] bg-[var(--bg-surface)] font-medium text-[var(--text-primary)]"
              : "border-transparent text-[var(--text-secondary)]"
          }`}
        >
          <span className="truncate">
            {isMultiFile ? activeTab : meta.fileName}
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobilePane === "preview"}
          onClick={() => onSelectMobilePane("preview")}
          className={`flex items-center justify-center border-b-2 px-2 font-mono text-xs transition-colors ${
            mobilePane === "preview"
              ? "border-[var(--accent-primary)] bg-[var(--bg-surface)] font-medium text-[var(--text-primary)]"
              : "border-transparent text-[var(--text-secondary)]"
          }`}
        >
          {meta.supportsLivePreview ? "Preview" : "Saída"}
        </button>
      </div>

      {/* Split IDE */}
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-2 lg:divide-x lg:divide-[var(--border-subtle)]">
        {/* Coluna Editor */}
        <div
          className={`min-h-0 min-w-0 flex-col bg-[var(--bg-code)] ${
            mobilePane === "editor" ? "flex" : "hidden lg:flex"
          }`}
        >
          {/* Barra de arquivos h-9 */}
          <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2">
            {isMultiFile ? (
              <div
                role="tablist"
                aria-label="Arquivos do projeto"
                className="codit-no-scrollbar flex min-w-0 items-center gap-1 overflow-x-auto"
              >
                {SANDBOX_FILE_TABS.map((tab) => {
                  const selected = activeTab === tab.key;
                  const hasContent = files[tab.key].trim().length > 0;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => onSelectTab(tab.key)}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 font-mono text-xs tracking-tight transition-colors ${
                        selected
                          ? "bg-[var(--bg-code)] font-medium text-[var(--text-primary)]"
                          : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      <span>{tab.label}</span>
                      {hasContent ? (
                        <span
                          aria-hidden="true"
                          className="h-1.5 w-1.5 rounded-full bg-[var(--octopy-accent)]"
                        />
                      ) : null}
                    </button>
                  );
                })}
                <span className="ml-1 hidden shrink-0 font-mono text-[11px] text-[var(--text-muted)] sm:inline">
                  {lineCount}L
                </span>
              </div>
            ) : (
              <div className="flex min-w-0 items-center gap-2 px-1">
                <LanguageIcon language={language} size={14} />
                <span className="truncate font-mono text-xs font-medium tracking-tight text-[var(--text-primary)]">
                  {meta.fileName}
                </span>
                <span className="shrink-0 font-mono text-[11px] text-[var(--text-muted)]">
                  {lineCount}L
                </span>
              </div>
            )}

            <div className="flex shrink-0 items-center gap-1.5">
              {canFormatCurrentEditor ? (
                <button
                  type="button"
                  title="Formatar código (Shift+Alt+F)"
                  disabled={isFormatting}
                  onClick={onFormatCode}
                  className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 font-mono text-[11px] text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] disabled:opacity-50"
                >
                  {isFormatting ? "..." : "Formatar"}
                </button>
              ) : null}

              {hasConfiguredRunner(language) ? (
                <button
                  type="button"
                  title="Executar agora (Ctrl+Enter)"
                  onClick={onRunPreview}
                  className="rounded-md bg-[var(--accent-primary)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-primary-fg)] transition-colors hover:bg-[var(--accent-primary-hover)]"
                >
                  Executar
                </button>
              ) : null}
            </div>
          </div>

          {/* Instâncias isoladas do CodeMirror 6 por aba preservam histórico local (undo/redo) */}
          {isMultiFile ? (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--bg-code)] font-mono">
              {SANDBOX_FILE_TABS.map((tab) => (
                <div
                  key={tab.key}
                  role="tabpanel"
                  aria-label={tab.label}
                  className={
                    activeTab === tab.key
                      ? "flex min-h-0 flex-1 flex-col"
                      : "hidden"
                  }
                >
                  <SandboxCodeEditor
                    value={files[tab.key]}
                    language={tab.editorLanguage}
                    ariaLabel={`Editor de código ${tab.label}`}
                    minHeight="0px"
                    collabBinding={collabBindings?.[`file:${tab.key}`] ?? null}
                    onChange={(nextVal) => onUpdateFileContent(tab.key, nextVal)}
                    onRunShortcut={onRunPreview}
                    onFormatShortcut={onFormatCode}
                  />
                </div>
              ))}
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--bg-code)] font-mono">
              <SandboxCodeEditor
                value={sourceCode}
                language={mapSandboxLanguageToEditor(language)}
                ariaLabel={`Código-fonte em ${meta.label}`}
                minHeight="0px"
                collabBinding={collabBindings?.["file:main"] ?? null}
                onChange={onSourceCodeChange}
                onRunShortcut={onRunPreview}
                onFormatShortcut={
                  canFormatCurrentEditor ? onFormatCode : undefined
                }
              />
            </div>
          )}
        </div>

        {/* Coluna Preview */}
        <div
          className={`min-h-0 min-w-0 flex-col ${
            mobilePane === "preview" ? "flex" : "hidden lg:flex"
          }`}
        >
          <SandboxPreview
            embedded
            language={language}
            sourceCode={effectiveSourceCode}
            projectTitle={title}
            runTrigger={runTrigger}
            isVisible={mobilePane === "preview" || true}
          />
        </div>
      </div>

      {/* Barra inferior discreta e recolhível do tutor Octopy (nunca flutuante) */}
      <aside
        aria-label="Dock do tutor Octopy no estúdio"
        className="shrink-0 border-t border-[var(--border-subtle)] border-l-2 border-l-[var(--octopy-accent)] bg-[var(--bg-surface)]"
      >
        <div className="flex h-9 items-center justify-between gap-2 px-3">
          <div className="flex min-w-0 items-center gap-2">
            <OctopyBadge
              size={20}
              variant="coding"
              className="shrink-0 rounded-md"
            />
            <span className="shrink-0 font-mono text-[11px] font-medium text-[var(--octopy-accent)]">
              Octopy
            </span>
            <span className="truncate text-xs text-[var(--text-secondary)]">
              {octopyDockOpen
                ? "Atalhos e orientação do estúdio"
                : octopyStudioTip}
            </span>
          </div>
          <button
            type="button"
            onClick={onToggleOctopyDock}
            aria-expanded={octopyDockOpen}
            className="shrink-0 rounded-md px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            {octopyDockOpen ? "Recolher" : "Dicas"}
          </button>
        </div>
        {octopyDockOpen ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-3 py-2 text-xs text-[var(--text-secondary)]">
            <p className="min-w-0 flex-1">{octopyStudioTip}</p>
            <span className="shrink-0 font-mono text-[11px] text-[var(--text-muted)]">
              Ctrl+Enter executa · Shift+Alt+F formata
            </span>
          </div>
        ) : null}
      </aside>
    </div>
  );
}
