"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type DragEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { OctopyBadge } from "@/components/brand/octopy-badge";
import {
  clampBottomHeight,
  clampSidebarWidth,
  type IdeLayoutPrefs,
} from "@/components/account/project-studio/ide-layout-prefs";
import { MobileCodeToolbar } from "@/components/account/project-studio/mobile-code-toolbar";
import { ProjectFileExplorer } from "@/components/account/project-studio/project-file-explorer";
import type { AutoSaveStatus } from "@/components/account/project-studio/project-studio-types";
import {
  mapFilePathToEditorLanguage,
  SandboxCodeEditor,
  type EditorCursorPosition,
  type SandboxCodeEditorHandle,
} from "@/components/sandbox/sandbox-code-editor";
import { SandboxPreview } from "@/components/sandbox/sandbox-preview";
import type { SandboxLanguage } from "@/lib/supabase/database.types";
import {
  getLanguageMeta,
  hasConfiguredRunner,
} from "@/modules/sandbox/language-catalog";
import { SANDBOX_FILE_LIMITS } from "@/modules/sandbox/sandbox-files-config";

type CollabBindingValue = NonNullable<
  ComponentProps<typeof SandboxCodeEditor>["collabBinding"]
>;

interface ProjectStudioEditorPaneProps {
  title: string;
  language: SandboxLanguage;
  meta: ReturnType<typeof getLanguageMeta>;
  files: Record<string, string>;
  folders: readonly string[];
  openTabs: readonly string[];
  activeFile: string;
  entryFile: string;
  dirtyFiles: ReadonlySet<string>;
  effectiveSourceCode: string;
  lineCount: number;
  mobilePane: "editor" | "preview";
  keyboardOpen: boolean;
  isFullscreen: boolean;
  ideLayout: IdeLayoutPrefs;
  tabSize: number;
  autoSaveStatus: AutoSaveStatus;
  projectVersion: number | null;
  canFormatCurrentEditor: boolean;
  isFormatting: boolean;
  runTrigger: number;
  octopyDockOpen: boolean;
  octopyStudioTip: string;
  readOnlyFiles?: boolean;
  collabBindings: Record<string, CollabBindingValue> | null;
  onSelectMobilePane: (pane: "editor" | "preview") => void;
  onSelectFile: (filePath: string) => void;
  onCloseTab: (filePath: string) => void;
  onReorderTabs: (fromPath: string, toPath: string) => void;
  onUpdateFileContent: (filePath: string, content: string) => void;
  onCreateFile: (filePath: string) => string | null;
  onCreateFolder: (folderPath: string) => string | null;
  onRenameFile: (oldPath: string, newPath: string) => string | null;
  onDuplicateFile: (filePath: string) => string | null;
  onDeleteFile: (filePath: string) => string | null;
  onDeleteFolder: (folderPath: string) => string | null;
  onSetEntryFile: (filePath: string) => void;
  onUpdateIdeLayout: (
    updater: (prev: IdeLayoutPrefs) => IdeLayoutPrefs,
  ) => void;
  onFormatCode: () => void;
  onRunPreview: () => void;
  onSaveNow: () => void;
  onToggleOctopyDock: () => void;
}

function getShortFileName(path: string): string {
  const parts = path.split("/");
  return parts[parts.length - 1] ?? path;
}

function getFileLanguageLabel(
  filePath: string,
  fallbackLabel: string,
): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith(".py")) return "Python";
  if (lower.endsWith(".html") || lower.endsWith(".htm")) return "HTML";
  if (lower.endsWith(".css")) return "CSS";
  if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "JavaScript";
  if (lower.endsWith(".ts")) return "TypeScript";
  if (lower.endsWith(".jsx") || lower.endsWith(".tsx")) return "React JSX";
  if (lower.endsWith(".json")) return "JSON";
  if (lower.endsWith(".sql")) return "SQL";
  if (lower.endsWith(".md")) return "Markdown";
  if (lower.endsWith(".txt")) return "Texto";
  return fallbackLabel;
}

export function ProjectStudioEditorPane({
  title,
  language,
  meta,
  files,
  folders,
  openTabs,
  activeFile,
  entryFile,
  dirtyFiles,
  effectiveSourceCode,
  lineCount,
  mobilePane,
  keyboardOpen,
  isFullscreen,
  ideLayout,
  tabSize,
  autoSaveStatus,
  projectVersion,
  canFormatCurrentEditor,
  isFormatting,
  runTrigger,
  octopyDockOpen,
  octopyStudioTip,
  readOnlyFiles = false,
  collabBindings,
  onSelectMobilePane,
  onSelectFile,
  onCloseTab,
  onReorderTabs,
  onUpdateFileContent,
  onCreateFile,
  onCreateFolder,
  onRenameFile,
  onDuplicateFile,
  onDeleteFile,
  onDeleteFolder,
  onSetEntryFile,
  onUpdateIdeLayout,
  onFormatCode,
  onRunPreview,
  onSaveNow,
  onToggleOctopyDock,
}: ProjectStudioEditorPaneProps) {
  const editorRef = useRef<SandboxCodeEditorHandle | null>(null);
  const [cursorPos, setCursorPos] = useState<EditorCursorPosition>({
    line: 1,
    col: 1,
  });
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [draggingTab, setDraggingTab] = useState<string | null>(null);

  // Garante que o cursor fique visível quando o teclado abre no celular
  useEffect(() => {
    if (keyboardOpen && mobilePane === "editor") {
      const timer = window.setTimeout(() => {
        editorRef.current?.scrollCursorIntoView();
      }, 80);
      return () => window.clearTimeout(timer);
    }
  }, [keyboardOpen, mobilePane]);

  const handleMobileRun = useCallback(() => {
    if (
      typeof document !== "undefined" &&
      document.activeElement instanceof HTMLElement
    ) {
      document.activeElement.blur();
    }
    onSelectMobilePane("preview");
    onRunPreview();
  }, [onRunPreview, onSelectMobilePane]);

  const handleStartSidebarResize = useCallback(
    (event: ReactMouseEvent<HTMLDivElement>) => {
      event.preventDefault();
      const startX = event.clientX;
      const startWidth = ideLayout.sidebarWidth;

      const onMove = (moveEvent: MouseEvent) => {
        const nextWidth = clampSidebarWidth(
          startWidth + (moveEvent.clientX - startX),
        );
        onUpdateIdeLayout((prev) => ({ ...prev, sidebarWidth: nextWidth }));
      };

      const onUp = () => {
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
      };

      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    },
    [ideLayout.sidebarWidth, onUpdateIdeLayout],
  );

  const handleStartBottomResize = useCallback(
    (event: ReactMouseEvent<HTMLDivElement>) => {
      event.preventDefault();
      const startY = event.clientY;
      const startHeight = ideLayout.bottomHeight;

      const onMove = (moveEvent: MouseEvent) => {
        const nextHeight = clampBottomHeight(
          startHeight + (startY - moveEvent.clientY),
        );
        onUpdateIdeLayout((prev) => ({ ...prev, bottomHeight: nextHeight }));
      };

      const onUp = () => {
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
      };

      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    },
    [ideLayout.bottomHeight, onUpdateIdeLayout],
  );

  const activeContent = files[activeFile] ?? "";
  const activeCollabBinding =
    collabBindings?.[`file:${activeFile}`] ??
    (activeFile === entryFile ? collabBindings?.["file:main"] ?? null : null);
  const fileCount = Object.keys(files).length;
  const activeLangLabel = getFileLanguageLabel(activeFile, meta.label);
  const tabString = " ".repeat(Math.max(2, tabSize));

  const saveStatusText =
    autoSaveStatus === "saving"
      ? "salvando..."
      : autoSaveStatus === "conflict"
        ? "conflito"
        : autoSaveStatus === "error"
          ? "erro ao salvar"
          : projectVersion
            ? autoSaveStatus === "dirty"
              ? `v${projectVersion} · pendente`
              : `v${projectVersion} · salvo`
            : "novo";

  function handleTabDragStart(event: DragEvent<HTMLDivElement>, path: string) {
    setDraggingTab(path);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", path);
  }

  function handleTabDrop(event: DragEvent<HTMLDivElement>, targetPath: string) {
    event.preventDefault();
    const fromPath = draggingTab ?? event.dataTransfer.getData("text/plain");
    setDraggingTab(null);
    if (fromPath && fromPath !== targetPath) {
      onReorderTabs(fromPath, targetPath);
    }
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--bg-canvas)]">
      {/* Barra de abas fixa Mobile (< lg): Arquivos | arquivo atual | Saída | Executar */}
      <div
        role="tablist"
        aria-label="Navegação móvel do editor"
        className="flex h-11 shrink-0 items-center justify-between gap-1 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1.5 lg:hidden"
      >
        <button
          type="button"
          onClick={() => setMobileDrawerOpen(true)}
          aria-label="Abrir lista de arquivos"
          className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-md px-2.5 font-mono text-xs font-medium text-[var(--text-primary)] active:bg-[var(--bg-surface)]"
        >
          <span>Arquivos</span>
          <span className="rounded bg-[var(--bg-surface)] px-1 text-[10px] text-[var(--text-muted)]">
            {fileCount}
          </span>
        </button>

        <div className="flex min-w-0 flex-1 items-center justify-center gap-1">
          <button
            type="button"
            role="tab"
            aria-selected={mobilePane === "editor"}
            onClick={() => onSelectMobilePane("editor")}
            className={`inline-flex min-h-11 min-w-0 flex-1 items-center justify-center border-b-2 px-2 font-mono text-xs transition-colors ${
              mobilePane === "editor"
                ? "border-[var(--accent-primary)] font-semibold text-[var(--text-primary)]"
                : "border-transparent text-[var(--text-secondary)]"
            }`}
          >
            <span className="truncate">{getShortFileName(activeFile)}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobilePane === "preview"}
            onClick={() => onSelectMobilePane("preview")}
            className={`inline-flex min-h-11 shrink-0 items-center justify-center border-b-2 px-3 font-mono text-xs transition-colors ${
              mobilePane === "preview"
                ? "border-[var(--accent-primary)] font-semibold text-[var(--text-primary)]"
                : "border-transparent text-[var(--text-secondary)]"
            }`}
          >
            {meta.supportsLivePreview ? "Preview" : "Saída"}
          </button>
        </div>

        {hasConfiguredRunner(language) ? (
          <button
            type="button"
            onClick={handleMobileRun}
            aria-label="Executar código"
            className="inline-flex min-h-9 shrink-0 items-center justify-center rounded-md bg-[var(--accent-primary)] px-3 text-xs font-semibold text-[var(--accent-primary-fg)] active:bg-[var(--accent-primary-hover)]"
          >
            Executar
          </button>
        ) : null}
      </div>

      {/* Gaveta de Arquivos Mobile (< lg) */}
      {mobileDrawerOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Explorador de arquivos do projeto"
          className="fixed inset-0 z-[65] flex bg-black/60 lg:hidden"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setMobileDrawerOpen(false);
            }
          }}
        >
          <div className="flex h-full w-[min(82vw,300px)] flex-col border-r border-[var(--border-strong)] bg-[var(--bg-elevated)] shadow-xl">
            <div className="flex min-h-11 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-3">
              <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                Explorador
              </span>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Fechar lista de arquivos"
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md font-mono text-sm text-[var(--text-secondary)]"
              >
                ✕
              </button>
            </div>
            <div className="min-h-0 flex-1">
              <ProjectFileExplorer
                files={files}
                folders={folders}
                activeFile={activeFile}
                entryFile={entryFile}
                dirtyFiles={dirtyFiles}
                readOnly={readOnlyFiles}
                onSelectFile={(filePath) => {
                  onSelectFile(filePath);
                  onSelectMobilePane("editor");
                  setMobileDrawerOpen(false);
                }}
                onCreateFile={onCreateFile}
                onCreateFolder={onCreateFolder}
                onRenameFile={onRenameFile}
                onDuplicateFile={onDuplicateFile}
                onDeleteFile={onDeleteFile}
                onDeleteFolder={onDeleteFolder}
                onSetEntryFile={onSetEntryFile}
              />
            </div>
          </div>
        </div>
      ) : null}

      {/* Área Principal IDE (Desktop 4 regiões / Mobile focado) */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Região 1: Barra Lateral Esquerda (Explorador de Arquivos - Desktop) */}
        {ideLayout.sidebarOpen ? (
          <aside
            aria-label="Explorador de arquivos"
            style={{ width: `${ideLayout.sidebarWidth}px` }}
            className="hidden min-h-0 shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-elevated)] lg:flex"
          >
            <ProjectFileExplorer
              files={files}
              folders={folders}
              activeFile={activeFile}
              entryFile={entryFile}
              dirtyFiles={dirtyFiles}
              readOnly={readOnlyFiles}
              onSelectFile={onSelectFile}
              onCreateFile={onCreateFile}
              onCreateFolder={onCreateFolder}
              onRenameFile={onRenameFile}
              onDuplicateFile={onDuplicateFile}
              onDeleteFile={onDeleteFile}
              onDeleteFolder={onDeleteFolder}
              onSetEntryFile={onSetEntryFile}
            />
          </aside>
        ) : null}

        {/* Splitter vertical esquerdo */}
        {ideLayout.sidebarOpen ? (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Redimensionar barra lateral de arquivos"
            onMouseDown={handleStartSidebarResize}
            className="hidden w-1 shrink-0 cursor-col-resize bg-transparent transition-colors hover:bg-[var(--accent-primary)]/50 lg:block"
          />
        ) : null}

        {/* Região Central + Saída (empilhada em Tela Cheia estilo VS Code, lado a lado no modal normal) */}
        <div
          className={`flex min-h-0 min-w-0 flex-1 overflow-hidden ${
            isFullscreen ? "flex-col" : "flex-col lg:flex-row"
          }`}
        >
          {/* Coluna Editor */}
          <div
            className={`min-h-0 min-w-0 flex-1 flex-col bg-[var(--bg-code)] ${
              mobilePane === "editor" ? "flex" : "hidden lg:flex"
            }`}
          >
            {/* Barra de abas de arquivos abertos (Desktop) */}
            <div className="hidden h-9 shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 lg:flex">
              <div
                role="tablist"
                aria-label="Arquivos abertos"
                className="codit-no-scrollbar flex min-w-0 flex-1 items-center gap-1 overflow-x-auto"
              >
                <button
                  type="button"
                  onClick={() =>
                    onUpdateIdeLayout((prev) => ({
                      ...prev,
                      sidebarOpen: !prev.sidebarOpen,
                    }))
                  }
                  title="Alternar explorador de arquivos (Ctrl+B)"
                  aria-label="Alternar explorador de arquivos"
                  aria-pressed={ideLayout.sidebarOpen}
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-mono text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  {ideLayout.sidebarOpen ? "◧" : "▤"}
                </button>

                {openTabs.map((tabPath) => {
                  const selected = activeFile === tabPath;
                  const isDirty = dirtyFiles.has(tabPath);
                  const isEntry = entryFile === tabPath;
                  return (
                    <div
                      key={tabPath}
                      draggable
                      onDragStart={(e) => handleTabDragStart(e, tabPath)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => handleTabDrop(e, tabPath)}
                      className={`group inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 font-mono text-xs transition-colors ${
                        selected
                          ? "border-[var(--border-strong)] bg-[var(--bg-code)] font-medium text-[var(--text-primary)]"
                          : "border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        title={tabPath}
                        onClick={() => onSelectFile(tabPath)}
                        className="inline-flex items-center gap-1.5"
                      >
                        <span>{getShortFileName(tabPath)}</span>
                        {isEntry ? (
                          <span
                            title="Arquivo principal"
                            className="text-[10px] text-[var(--accent-primary)]"
                          >
                            ★
                          </span>
                        ) : null}
                        {isDirty ? (
                          <span
                            aria-label="Alterações não salvas"
                            className="h-1.5 w-1.5 rounded-full bg-[var(--accent-primary)]"
                          />
                        ) : null}
                      </button>
                      {openTabs.length > 1 ? (
                        <button
                          type="button"
                          aria-label={`Fechar aba ${tabPath}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onCloseTab(tabPath);
                          }}
                          className="ml-0.5 rounded px-0.5 text-[11px] text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                        >
                          ×
                        </button>
                      ) : null}
                    </div>
                  );
                })}

                <span className="ml-1 shrink-0 font-mono text-[11px] text-[var(--text-muted)]">
                  {lineCount}L
                </span>
              </div>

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

                {isFullscreen ? (
                  <button
                    type="button"
                    title="Alternar painel inferior (Ctrl+J)"
                    aria-pressed={ideLayout.bottomOpen}
                    onClick={() =>
                      onUpdateIdeLayout((prev) => ({
                        ...prev,
                        bottomOpen: !prev.bottomOpen,
                      }))
                    }
                    className={`rounded-md border px-2 py-1 font-mono text-[11px] transition-colors ${
                      ideLayout.bottomOpen
                        ? "border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                        : "border-[var(--border-subtle)] bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    Saída
                  </button>
                ) : null}

                <button
                  type="button"
                  title="Alternar dicas do Octopy"
                  aria-pressed={octopyDockOpen}
                  onClick={onToggleOctopyDock}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-[11px] transition-colors ${
                    octopyDockOpen
                      ? "border-[var(--octopy-accent)] bg-[var(--octopy-accent)]/15 text-[var(--octopy-accent)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  Octopy
                </button>

                {hasConfiguredRunner(language) ? (
                  <button
                    type="button"
                    title="Executar agora (Ctrl+Enter ou F5)"
                    onClick={onRunPreview}
                    className="rounded-md bg-[var(--accent-primary)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-primary-fg)] transition-colors hover:bg-[var(--accent-primary-hover)]"
                  >
                    Executar
                  </button>
                ) : null}
              </div>
            </div>

            {/* Editor CodeMirror 6 montado sob demanda apenas para o arquivo ativo */}
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--bg-code)] font-mono">
              <SandboxCodeEditor
                ref={editorRef}
                key={activeFile}
                value={activeContent}
                language={mapFilePathToEditorLanguage(activeFile, language)}
                ariaLabel={`Editor de código ${activeFile}`}
                minHeight="0px"
                collabBinding={activeCollabBinding}
                onChange={(nextVal) => onUpdateFileContent(activeFile, nextVal)}
                onRunShortcut={onRunPreview}
                onFormatShortcut={
                  canFormatCurrentEditor ? onFormatCode : undefined
                }
                onSaveShortcut={onSaveNow}
                onCursorChange={setCursorPos}
              />
            </div>

            {/* Barra de atalhos de símbolos acima do teclado (Mobile) */}
            <MobileCodeToolbar
              tabString={tabString}
              onInsertText={(text, offset) =>
                editorRef.current?.insertText(text, offset)
              }
              onMoveCursor={(dir) => editorRef.current?.moveCursor(dir)}
            />
          </div>

          {/* Splitter horizontal no modo Tela Cheia (Editor <-> Painel Inferior) */}
          {isFullscreen && ideLayout.bottomOpen ? (
            <div
              role="separator"
              aria-orientation="horizontal"
              aria-label="Redimensionar painel de saída"
              onMouseDown={handleStartBottomResize}
              className="hidden h-1 shrink-0 cursor-row-resize bg-[var(--border-subtle)] transition-colors hover:bg-[var(--accent-primary)]/60 lg:block"
            />
          ) : null}

          {/* Região 3: Painel de Saída / Preview */}
          <div
            style={
              isFullscreen && ideLayout.bottomOpen
                ? { height: `${ideLayout.bottomHeight}px` }
                : undefined
            }
            className={`min-h-0 min-w-0 flex-col border-[var(--border-subtle)] ${
              isFullscreen
                ? mobilePane === "preview"
                  ? "flex flex-1 lg:flex-none"
                  : ideLayout.bottomOpen
                    ? "hidden shrink-0 border-t lg:flex"
                    : "hidden"
                : mobilePane === "preview"
                  ? "flex flex-1 lg:w-1/2 lg:flex-none lg:border-l"
                  : "hidden lg:flex lg:w-1/2 lg:border-l"
            }`}
          >
            <SandboxPreview
              embedded
              language={language}
              sourceCode={effectiveSourceCode}
              projectFiles={files}
              entryFile={entryFile}
              projectTitle={title}
              runTrigger={runTrigger}
              isVisible={mobilePane === "preview" || ideLayout.bottomOpen}
            />
          </div>
        </div>

        {/* Painel lateral direito recolhível do Octopy (Desktop, nunca tapa o editor) */}
        {octopyDockOpen ? (
          <aside
            aria-label="Painel de dicas do Octopy"
            className="hidden w-64 shrink-0 flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-surface)] lg:flex"
          >
            <div className="flex h-9 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-3">
              <div className="flex items-center gap-2">
                <OctopyBadge
                  size={20}
                  variant="coding"
                  className="shrink-0 rounded-md"
                />
                <span className="font-mono text-xs font-semibold text-[var(--octopy-accent)]">
                  Octopy
                </span>
              </div>
              <button
                type="button"
                onClick={onToggleOctopyDock}
                aria-label="Recolher painel do Octopy"
                className="rounded px-1.5 py-0.5 font-mono text-xs text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
              >
                ✕
              </button>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto p-3 text-xs text-[var(--text-secondary)]">
              <p className="leading-relaxed text-[var(--text-primary)]">
                {octopyStudioTip}
              </p>
              <div className="space-y-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5 font-mono text-[11px]">
                <p className="font-semibold text-[var(--text-primary)]">
                  Atalhos do IDE
                </p>
                <p>Ctrl+S · Salvar</p>
                <p>Ctrl+P · Buscar arquivo</p>
                <p>Ctrl+F · Buscar no arquivo</p>
                <p>Ctrl+Enter / F5 · Executar</p>
                <p>Ctrl+B · Barra lateral</p>
                <p>Ctrl+J · Painel Saída</p>
                <p>Ctrl+W · Fechar aba</p>
                <p>Ctrl+/ · Comentar linha</p>
                <p>Alt+↑/↓ · Mover linha</p>
                <p>Ctrl+D · Próxima ocorrência</p>
                <p>F11 / Ctrl+Shift+F · Tela cheia</p>
              </div>
            </div>
          </aside>
        ) : null}
      </div>

      {/* Banner discreto do Octopy no Mobile — oculta automaticamente com o teclado aberto */}
      {!keyboardOpen && mobilePane === "editor" ? (
        <aside
          aria-label="Dica rápida do Octopy"
          className="flex h-8 shrink-0 items-center justify-between gap-2 border-t border-[var(--border-subtle)] border-l-2 border-l-[var(--octopy-accent)] bg-[var(--bg-surface)] px-2.5 lg:hidden"
        >
          <div className="flex min-w-0 items-center gap-1.5">
            <OctopyBadge
              size={16}
              variant="coding"
              className="shrink-0 rounded"
            />
            <span className="truncate text-[11px] text-[var(--text-secondary)]">
              {octopyStudioTip}
            </span>
          </div>
        </aside>
      ) : null}

      {/* Região 4: Barra de status no rodapé (Desktop estilo VS Code) */}
      <footer
        aria-label="Barra de status do editor"
        className="hidden h-6 shrink-0 items-center justify-between gap-3 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 font-mono text-[11px] text-[var(--text-muted)] lg:flex"
      >
        <div className="flex items-center gap-3">
          <span className="text-[var(--text-primary)]">{activeLangLabel}</span>
          <span>
            Ln {cursorPos.line}, Col {cursorPos.col}
          </span>
          <span>Espaços: {tabSize}</span>
          <span>
            {fileCount}/{SANDBOX_FILE_LIMITS.MAX_FILES_PER_PROJECT} arquivos
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span title="Arquivo principal de execução">★ {entryFile}</span>
          <span>{saveStatusText}</span>
        </div>
      </footer>
    </div>
  );
}
