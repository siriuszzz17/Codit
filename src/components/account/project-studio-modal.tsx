"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { OctopyBadge } from "@/components/brand/octopy-badge";
import { LanguageIcon } from "@/components/sandbox/language-icon";
import {
  mapSandboxLanguageToEditor,
  SandboxCodeEditor,
} from "@/components/sandbox/sandbox-code-editor";
import { SandboxPreview } from "@/components/sandbox/sandbox-preview";
import { useDialogA11y } from "@/hooks/use-dialog-a11y";
import { emitAppToast, emitProblemToast } from "@/lib/app-toast";
import { createProblemDetails } from "@/lib/problem-details";
import { getSupabaseClient } from "@/lib/supabase/client";
import type {
  SandboxLanguage,
  SandboxProjectFilesJson,
  SandboxProjectRow,
  SandboxProjectVersionRow,
  SandboxVisibility,
} from "@/lib/supabase/database.types";
import {
  getLanguageMeta,
  isStarterCodeSample,
  LANGUAGE_CATALOG,
  ORDERED_SANDBOX_LANGUAGES,
} from "@/modules/sandbox/language-catalog";
import {
  formatCodeWithPrettier,
  type PrettierTargetLanguage,
} from "@/modules/sandbox/prettier-formatter";
import {
  compileProjectFilesToSource,
  getDefaultActiveTab,
  getStarterFilesForLanguage,
  isMultiFileWebLanguage,
  resolveProjectFiles,
  SANDBOX_FILE_TABS,
  type SandboxFileKey,
  type SandboxProjectFiles,
} from "@/modules/sandbox/sandbox-files";
import {
  buildSandboxProblemDetails,
  listSandboxProjectVersions,
  SandboxProjectConflictError,
} from "@/modules/sandbox/sandbox-project-service";

export interface ProjectStudioSubmitPayload {
  title: string;
  description: string;
  primaryLanguage: SandboxLanguage;
  visibility: SandboxVisibility;
  sourceCode: string;
  files?: SandboxProjectFilesJson | null;
  isPinned: boolean;
  tags: string[];
  repositoryUrl: string;
  liveUrl: string;
}

type AutoSaveStatus = "idle" | "dirty" | "saving" | "saved" | "conflict" | "error";

interface ProjectStudioModalProps {
  userId?: string | null;
  editingProject: SandboxProjectRow | null;
  initialLanguage?: SandboxLanguage;
  isSaving: boolean;
  isOnline: boolean;
  error: string | null;
  message: string | null;
  onClose: () => void;
  onSubmit: (payload: ProjectStudioSubmitPayload) => Promise<void>;
  onAutoSave?: (
    payload: ProjectStudioSubmitPayload,
    summary?: string,
  ) => Promise<SandboxProjectRow>;
  onReloadProject?: () => Promise<SandboxProjectRow | null>;
}

const VISIBILITY_OPTIONS: ReadonlyArray<{
  id: SandboxVisibility;
  label: string;
  hint: string;
}> = [
  { id: "private", label: "Privado", hint: "Visível apenas para você" },
  {
    id: "friends",
    label: "Somente amigos",
    hint: "Visível na Comunidade apenas para amigos aceitos",
  },
  { id: "unlisted", label: "Não listado", hint: "Acesso apenas por link" },
  {
    id: "public_portfolio",
    label: "Portfólio público",
    hint: "Destaque no seu portfólio e na Comunidade",
  },
];

const AUTO_SAVE_DEBOUNCE_MS = 1500;

function formatVersionTimestamp(isoDate: string): string {
  try {
    return new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(isoDate));
  } catch {
    return isoDate;
  }
}

export function ProjectStudioModal({
  userId = null,
  editingProject,
  initialLanguage = "html_css_js",
  isSaving,
  isOnline,
  error,
  message,
  onClose,
  onSubmit,
  onAutoSave,
  onReloadProject,
}: ProjectStudioModalProps) {
  const startingLanguage = editingProject?.primary_language ?? initialLanguage;
  const startingCode =
    editingProject?.source_code ?? LANGUAGE_CATALOG[startingLanguage].starterCode;
  const startingFiles = useMemo(
    () =>
      isMultiFileWebLanguage(startingLanguage)
        ? resolveProjectFiles(
            startingLanguage,
            startingCode,
            editingProject?.files ?? null,
          )
        : getStarterFilesForLanguage("html_css_js"),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [title, setTitle] = useState(editingProject?.title ?? "");
  const [description, setDescription] = useState(
    editingProject?.description ?? "",
  );
  const [language, setLanguage] = useState<SandboxLanguage>(startingLanguage);
  const [visibility, setVisibility] = useState<SandboxVisibility>(
    editingProject?.visibility ?? "private",
  );
  const [sourceCode, setSourceCode] = useState(startingCode);
  const [files, setFiles] = useState<SandboxProjectFiles>(startingFiles);
  const [activeTab, setActiveTab] = useState<SandboxFileKey>(
    getDefaultActiveTab(startingLanguage),
  );
  const [isPinned, setIsPinned] = useState(editingProject?.is_pinned ?? false);
  const [tags, setTags] = useState<string[]>(editingProject?.tags ?? []);
  const [tagInput, setTagInput] = useState("");
  const [repositoryUrl, setRepositoryUrl] = useState(
    editingProject?.repository_url ?? "",
  );
  const [liveUrl, setLiveUrl] = useState(editingProject?.live_url ?? "");
  const [mobilePane, setMobilePane] = useState<"editor" | "preview">("editor");
  const [confirmTemplateSwap, setConfirmTemplateSwap] = useState(false);
  const [showOptionalDetails, setShowOptionalDetails] = useState(
    Boolean(
      editingProject?.description ||
        (editingProject?.tags && editingProject.tags.length > 0) ||
        editingProject?.repository_url ||
        editingProject?.live_url,
    ),
  );
  const [octopyDockOpen, setOctopyDockOpen] = useState(false);
  const [runTrigger, setRunTrigger] = useState(0);
  const [isFormatting, setIsFormatting] = useState(false);

  // Auto-save & Histórico de versões
  const [autoSaveStatus, setAutoSaveStatus] = useState<AutoSaveStatus>(
    editingProject ? "saved" : "idle",
  );
  const [historyOpen, setHistoryOpen] = useState(false);
  const [versions, setVersions] = useState<SandboxProjectVersionRow[]>([]);
  const [loadingVersions, setLoadingVersions] = useState(false);
  const [restoringVersionId, setRestoringVersionId] = useState<string | null>(
    null,
  );

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const isMultiFile = isMultiFileWebLanguage(language);
  const meta = getLanguageMeta(language);

  const effectiveSourceCode = useMemo(() => {
    if (isMultiFile) {
      return compileProjectFilesToSource(language, files);
    }
    return sourceCode;
  }, [files, isMultiFile, language, sourceCode]);

  const currentPayload = useMemo<ProjectStudioSubmitPayload>(
    () => ({
      title,
      description,
      primaryLanguage: language,
      visibility,
      sourceCode: effectiveSourceCode,
      files: isMultiFile ? files : null,
      isPinned,
      tags,
      repositoryUrl,
      liveUrl,
    }),
    [
      description,
      effectiveSourceCode,
      files,
      isMultiFile,
      isPinned,
      language,
      liveUrl,
      repositoryUrl,
      tags,
      title,
      visibility,
    ],
  );

  const payloadSignature = useMemo(
    () => JSON.stringify(currentPayload),
    [currentPayload],
  );
  const lastSavedSignatureRef = useRef<string>(payloadSignature);
  const autoSaveInFlightRef = useRef(false);

  useDialogA11y({
    open: true,
    containerRef: dialogRef,
    onClose,
  });

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  // Auto-save com debounce de 1.5s para projetos já persistidos
  useEffect(() => {
    if (!editingProject || !onAutoSave || !isOnline || isSaving) {
      return;
    }
    if (!title.trim()) {
      return;
    }
    if (autoSaveStatus === "conflict") {
      return;
    }
    if (payloadSignature === lastSavedSignatureRef.current) {
      return;
    }

    setAutoSaveStatus("dirty");

    const timer = window.setTimeout(() => {
      if (autoSaveInFlightRef.current) {
        return;
      }
      autoSaveInFlightRef.current = true;
      setAutoSaveStatus("saving");
      const snapshotSignature = payloadSignature;

      void onAutoSave(currentPayload, "Auto-save")
        .then(() => {
          lastSavedSignatureRef.current = snapshotSignature;
          setAutoSaveStatus("saved");
        })
        .catch((err: unknown) => {
          const problem = buildSandboxProblemDetails(
            err,
            "Falha no auto-save do projeto",
          );
          emitProblemToast(problem);
          if (err instanceof SandboxProjectConflictError) {
            setAutoSaveStatus("conflict");
          } else {
            setAutoSaveStatus("error");
          }
        })
        .finally(() => {
          autoSaveInFlightRef.current = false;
        });
    }, AUTO_SAVE_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
    };
  }, [
    autoSaveStatus,
    currentPayload,
    editingProject,
    isOnline,
    isSaving,
    onAutoSave,
    payloadSignature,
    title,
  ]);

  const loadVersionHistory = useCallback(async () => {
    if (!editingProject || !userId) {
      return;
    }
    const client = getSupabaseClient();
    if (!client) {
      return;
    }
    setLoadingVersions(true);
    try {
      const items = await listSandboxProjectVersions(
        userId,
        editingProject.id,
        20,
        client,
      );
      setVersions(items);
    } catch (err) {
      emitProblemToast(
        buildSandboxProblemDetails(
          err,
          "Não foi possível carregar o histórico de versões",
        ),
      );
    } finally {
      setLoadingVersions(false);
    }
  }, [editingProject, userId]);

  function handleToggleHistory() {
    setHistoryOpen((current) => {
      const next = !current;
      if (next) {
        void loadVersionHistory();
      }
      return next;
    });
  }

  function handleSelectLanguage(nextLanguage: SandboxLanguage) {
    setLanguage(nextLanguage);
    setConfirmTemplateSwap(false);

    if (isMultiFileWebLanguage(nextLanguage)) {
      setActiveTab(getDefaultActiveTab(nextLanguage));
      if (!editingProject && isStarterCodeSample(effectiveSourceCode)) {
        const nextFiles = getStarterFilesForLanguage(nextLanguage);
        setFiles(nextFiles);
        setSourceCode(compileProjectFilesToSource(nextLanguage, nextFiles));
      } else if (!isMultiFile) {
        setFiles(resolveProjectFiles(nextLanguage, sourceCode, null));
      }
    } else if (!editingProject && isStarterCodeSample(effectiveSourceCode)) {
      setSourceCode(LANGUAGE_CATALOG[nextLanguage].starterCode);
    }
  }

  function applyLanguageTemplate() {
    if (isMultiFile) {
      const starterFiles = getStarterFilesForLanguage(language);
      setFiles(starterFiles);
      setSourceCode(compileProjectFilesToSource(language, starterFiles));
      setActiveTab(getDefaultActiveTab(language));
    } else {
      setSourceCode(meta.starterCode);
    }
    setConfirmTemplateSwap(false);
    setRunTrigger((current) => current + 1);
  }

  function handleRequestTemplate() {
    if (isStarterCodeSample(effectiveSourceCode)) {
      applyLanguageTemplate();
      return;
    }
    setConfirmTemplateSwap(true);
  }

  function updateFileContent(tabKey: SandboxFileKey, nextContent: string) {
    setFiles((current) => {
      if (current[tabKey] === nextContent) {
        return current;
      }
      return {
        ...current,
        [tabKey]: nextContent,
      };
    });
  }

  const handleRunPreviewNow = useCallback(() => {
    setRunTrigger((current) => current + 1);
  }, []);

  const canFormatCurrentEditor = useMemo(() => {
    if (isMultiFile) {
      return true;
    }
    return (
      language === "javascript" ||
      language === "nodejs" ||
      language === "html" ||
      language === "css" ||
      language === "html_css_js"
    );
  }, [isMultiFile, language]);

  const handleFormatCurrentCode = useCallback(async () => {
    if (!canFormatCurrentEditor || isFormatting) {
      return;
    }

    let targetLang: PrettierTargetLanguage = "javascript";
    let rawCode = sourceCode;

    if (isMultiFile) {
      const tabMeta = SANDBOX_FILE_TABS.find((t) => t.key === activeTab);
      targetLang = tabMeta?.editorLanguage ?? "html";
      rawCode = files[activeTab];
    } else if (language === "html" || language === "html_css_js") {
      targetLang = "html";
    } else if (language === "css") {
      targetLang = "css";
    }

    setIsFormatting(true);
    try {
      const formatted = await formatCodeWithPrettier(rawCode, targetLang);
      if (isMultiFile) {
        updateFileContent(activeTab, formatted);
      } else {
        setSourceCode(formatted);
      }
      emitAppToast({
        tone: "success",
        title: "Código formatado",
        detail: isMultiFile
          ? `${activeTab} formatado com Prettier.`
          : `${meta.fileName} formatado com Prettier.`,
        durationMs: 2500,
      });
    } catch (err) {
      emitProblemToast(
        createProblemDetails({
          type: "https://codit.app/problems/sandbox-format-error",
          title: "Erro ao formatar com Prettier",
          status: 422,
          detail:
            err instanceof Error
              ? err.message
              : "Verifique a sintaxe do código antes de formatar.",
        }),
      );
    } finally {
      setIsFormatting(false);
    }
  }, [
    activeTab,
    canFormatCurrentEditor,
    files,
    isFormatting,
    isMultiFile,
    language,
    meta.fileName,
    sourceCode,
  ]);

  async function handleRestoreVersion(snapshot: SandboxProjectVersionRow) {
    if (!editingProject) {
      return;
    }
    setRestoringVersionId(snapshot.id);
    try {
      const nextLang = snapshot.primary_language;
      const nextIsMultiFile = isMultiFileWebLanguage(nextLang);
      const restoredFiles = nextIsMultiFile
        ? resolveProjectFiles(nextLang, snapshot.source_code, snapshot.files)
        : files;
      const restoredSource = nextIsMultiFile
        ? compileProjectFilesToSource(nextLang, restoredFiles)
        : snapshot.source_code;

      setLanguage(nextLang);
      setTitle(snapshot.title);
      if (nextIsMultiFile) {
        setFiles(restoredFiles);
        setActiveTab(getDefaultActiveTab(nextLang));
      }
      setSourceCode(restoredSource);
      setRunTrigger((current) => current + 1);

      if (onAutoSave && isOnline) {
        const restoredPayload: ProjectStudioSubmitPayload = {
          ...currentPayload,
          title: snapshot.title,
          primaryLanguage: nextLang,
          sourceCode: restoredSource,
          files: nextIsMultiFile ? restoredFiles : null,
        };
        setAutoSaveStatus("saving");
        await onAutoSave(restoredPayload, `Restaurado da v${snapshot.version}`);
        lastSavedSignatureRef.current = JSON.stringify(restoredPayload);
        setAutoSaveStatus("saved");
        await loadVersionHistory();
      }

      emitAppToast({
        tone: "success",
        title: `Versão v${snapshot.version} restaurada`,
        detail: "O código anterior foi restaurado e salvo como nova versão.",
      });
      setHistoryOpen(false);
    } catch (err) {
      const problem = buildSandboxProblemDetails(
        err,
        "Não foi possível restaurar a versão",
      );
      emitProblemToast(problem);
      if (err instanceof SandboxProjectConflictError) {
        setAutoSaveStatus("conflict");
      }
    } finally {
      setRestoringVersionId(null);
    }
  }

  async function handleResolveConflictReload() {
    if (!onReloadProject) {
      return;
    }
    const fresh = await onReloadProject();
    if (!fresh) {
      return;
    }
    const nextIsMulti = isMultiFileWebLanguage(fresh.primary_language);
    const nextFiles = nextIsMulti
      ? resolveProjectFiles(fresh.primary_language, fresh.source_code, fresh.files ?? null)
      : files;
    const nextSource = nextIsMulti
      ? compileProjectFilesToSource(fresh.primary_language, nextFiles)
      : fresh.source_code;

    setTitle(fresh.title);
    setDescription(fresh.description ?? "");
    setLanguage(fresh.primary_language);
    setVisibility(fresh.visibility);
    setIsPinned(fresh.is_pinned);
    setTags(fresh.tags);
    setRepositoryUrl(fresh.repository_url ?? "");
    setLiveUrl(fresh.live_url ?? "");
    if (nextIsMulti) {
      setFiles(nextFiles);
    }
    setSourceCode(nextSource);

    const reloadedPayload: ProjectStudioSubmitPayload = {
      title: fresh.title,
      description: fresh.description ?? "",
      primaryLanguage: fresh.primary_language,
      visibility: fresh.visibility,
      sourceCode: nextSource,
      files: nextIsMulti ? nextFiles : null,
      isPinned: fresh.is_pinned,
      tags: fresh.tags,
      repositoryUrl: fresh.repository_url ?? "",
      liveUrl: fresh.live_url ?? "",
    };
    lastSavedSignatureRef.current = JSON.stringify(reloadedPayload);
    setAutoSaveStatus("saved");
    setRunTrigger((current) => current + 1);
    emitAppToast({
      tone: "info",
      title: `Projeto recarregado (v${fresh.version})`,
      detail: "A versão mais recente do servidor foi carregada no estúdio.",
    });
  }

  function addTag(rawTag: string) {
    const cleaned = rawTag.replace(/^#+/, "").trim();
    if (!cleaned || cleaned.length > 24 || tags.length >= 6) {
      return;
    }
    const duplicate = tags.some(
      (item) => item.toLowerCase() === cleaned.toLowerCase(),
    );
    if (duplicate) {
      setTagInput("");
      return;
    }
    setTags((current) => [...current, cleaned]);
    setTagInput("");
  }

  function handleTagKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      addTag(tagInput);
    }
  }

  async function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const snapshotSig = payloadSignature;
    await onSubmit(currentPayload);
    lastSavedSignatureRef.current = snapshotSig;
    if (editingProject) {
      setAutoSaveStatus("saved");
    }
  }

  const activeCodeForStats = isMultiFile ? files[activeTab] : sourceCode;
  const lineCount = activeCodeForStats
    ? activeCodeForStats.split(/\r?\n/).length
    : 0;
  const octopyStudioTip = meta.supportsLivePreview
    ? "Antes de salvar, teste casos de borda no console.log(...) e valide o layout em largura mobile."
    : meta.defaultRuntimeTarget === "client_pyodide"
      ? "Use print(...) para inspecionar entradas vazias e tipos antes de rodar no Pyodide Worker (watchdog 5s)."
      : `Organize funções pequenas em ${meta.fileName} e valide os nomes de variáveis antes de versionar.`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="studio-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-0 sm:p-4"
    >
      <div
        ref={dialogRef}
        className="relative flex h-dvh w-full max-w-6xl flex-col overflow-hidden rounded-none border-0 bg-[var(--bg-surface)] shadow-sm sm:h-[92dvh] sm:rounded-lg sm:border sm:border-[var(--border-subtle)]"
      >
        {/* Barra superior do IDE */}
        <header className="flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-2 pt-[calc(0.5rem+var(--codit-safe-top))] pl-[calc(0.75rem+var(--codit-safe-left))] pr-[calc(0.75rem+var(--codit-safe-right))] sm:px-4 sm:py-2">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <LanguageIcon language={language} size={20} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="studio-modal-title"
                  className="font-display truncate text-sm font-semibold tracking-[-0.025em] text-[var(--text-primary)] sm:text-base"
                >
                  {editingProject
                    ? editingProject.title
                    : "Novo mini-projeto"}
                </h2>
                {editingProject ? (
                  <span
                    role="status"
                    className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[11px] leading-none ${
                      autoSaveStatus === "conflict"
                        ? "border-[var(--status-error)]/50 bg-[var(--status-error)]/10 text-[var(--status-error)]"
                        : autoSaveStatus === "saving"
                          ? "border-[var(--accent-primary)]/40 bg-[var(--accent-soft)] text-[var(--accent-primary)]"
                          : autoSaveStatus === "error"
                            ? "border-[var(--status-error)]/40 bg-[var(--status-error)]/10 text-[var(--status-error)]"
                            : autoSaveStatus === "dirty"
                              ? "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                              : "border-[var(--status-success)]/40 bg-[var(--status-success)]/10 text-[var(--status-success)]"
                    }`}
                  >
                    {autoSaveStatus === "saving"
                      ? "salvando..."
                      : autoSaveStatus === "conflict"
                        ? "conflito"
                        : autoSaveStatus === "error"
                          ? "erro ao salvar"
                          : autoSaveStatus === "dirty"
                            ? `v${editingProject.version} · pendente`
                            : `v${editingProject.version} · salvo`}
                  </span>
                ) : (
                  <span className="font-mono text-[11px] text-[var(--text-muted)]">
                    {meta.fileName}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {editingProject && autoSaveStatus === "conflict" && onReloadProject ? (
              <button
                type="button"
                onClick={() => void handleResolveConflictReload()}
                className="inline-flex min-h-8 items-center justify-center rounded-md border border-[var(--status-error)]/50 bg-[var(--status-error)]/10 px-2.5 py-1 font-mono text-[11px] font-medium text-[var(--status-error)] transition-colors hover:bg-[var(--status-error)]/20"
              >
                Recarregar v+
              </button>
            ) : editingProject && userId ? (
              <button
                type="button"
                onClick={handleToggleHistory}
                aria-expanded={historyOpen}
                className={`inline-flex min-h-8 items-center justify-center rounded-md border px-2.5 py-1 font-mono text-[11px] font-medium transition-colors ${
                  historyOpen
                    ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                }`}
              >
                Histórico
              </button>
            ) : null}

            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-8 shrink-0 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)]"
            >
              Fechar
            </button>
          </div>
        </header>

        {/* Drawer de Histórico de Versões */}
        {historyOpen && editingProject ? (
          <aside
            aria-label="Histórico de versões do projeto"
            className="shrink-0 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-mono text-xs font-medium text-[var(--text-primary)]">
                  Histórico de versões
                </h3>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Restaure uma versão anterior sem perder o histórico atual.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadVersionHistory()}
                  disabled={loadingVersions}
                  className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono text-[11px] text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-60"
                >
                  {loadingVersions ? "Atualizando..." : "Atualizar"}
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryOpen(false)}
                  className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  Ocultar
                </button>
              </div>
            </div>

            <div className="mt-2.5 max-h-40 overflow-y-auto">
              {loadingVersions ? (
                <p className="py-2 text-xs text-[var(--text-secondary)]">
                  Carregando snapshots salvos...
                </p>
              ) : versions.length === 0 ? (
                <p className="py-2 text-xs text-[var(--text-secondary)]">
                  Nenhum snapshot anterior registrado ainda. Cada salvamento ou
                  auto-save grava uma versão aqui.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                  {versions.map((snapshot) => {
                    const isCurrent = snapshot.version === editingProject.version;
                    return (
                      <li
                        key={snapshot.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold text-[var(--text-primary)]">
                              v{snapshot.version}
                            </span>
                            {isCurrent ? (
                              <span className="rounded-md bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--accent-primary)]">
                                atual
                              </span>
                            ) : null}
                            <span className="font-mono text-[11px] text-[var(--text-muted)]">
                              {formatVersionTimestamp(snapshot.created_at)}
                            </span>
                          </div>
                          <p className="truncate text-[11px] text-[var(--text-secondary)]">
                            {snapshot.summary || snapshot.title} ·{" "}
                            <span className="font-mono">
                              {snapshot.source_code.length.toLocaleString("pt-BR")}{" "}
                              chars
                            </span>
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={
                            isCurrent ||
                            restoringVersionId === snapshot.id ||
                            isSaving
                          }
                          onClick={() => void handleRestoreVersion(snapshot)}
                          className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 font-mono text-[11px] text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {restoringVersionId === snapshot.id
                            ? "Restaurando..."
                            : "Restaurar"}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </aside>
        ) : null}

        <form
          onSubmit={(event) => void handleFormSubmit(event)}
          className="flex min-h-0 flex-1 flex-col"
        >
          {/* Faixa compacta de configuração do projeto */}
          <div className="shrink-0 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 sm:px-4">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_170px_160px_auto] sm:items-center">
              <input
                id="codit-studio-title"
                aria-label="Título do projeto"
                type="text"
                required
                maxLength={120}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Título do projeto (ex.: Calculadora de IMC)"
                className="min-h-9 w-full min-w-0 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
              />

              <select
                id="codit-studio-language"
                aria-label="Linguagem do projeto"
                value={language}
                onChange={(event) =>
                  handleSelectLanguage(event.target.value as SandboxLanguage)
                }
                className="min-h-9 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
              >
                {ORDERED_SANDBOX_LANGUAGES.map((langId) => {
                  const item = LANGUAGE_CATALOG[langId];
                  return (
                    <option key={langId} value={langId}>
                      {item.label} ({item.fileName})
                    </option>
                  );
                })}
              </select>

              <select
                id="codit-studio-visibility"
                aria-label="Visibilidade do projeto"
                value={visibility}
                onChange={(event) =>
                  setVisibility(event.target.value as SandboxVisibility)
                }
                className="min-h-9 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
              >
                {VISIBILITY_OPTIONS.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setShowOptionalDetails((current) => !current)}
                aria-expanded={showOptionalDetails}
                className={`inline-flex min-h-9 items-center justify-center rounded-md border px-3 py-1.5 font-mono text-xs transition-colors ${
                  showOptionalDetails
                    ? "border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                }`}
              >
                {showOptionalDetails ? "Ocultar detalhes" : "Detalhes"}
              </button>
            </div>

            {showOptionalDetails ? (
              <div className="mt-2.5 space-y-3 border-t border-[var(--border-subtle)] pt-2.5">
                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                  <div className="space-y-1">
                    <label
                      htmlFor="codit-studio-description"
                      className="block font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]"
                    >
                      Descrição curta
                    </label>
                    <input
                      id="codit-studio-description"
                      type="text"
                      maxLength={500}
                      value={description}
                      onChange={(event) => setDescription(event.target.value)}
                      placeholder="O que este projeto faz e o que você praticou?"
                      className="min-h-9 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="codit-studio-tag-input"
                      className="block font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]"
                    >
                      Tags ({tags.length}/6)
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="codit-studio-tag-input"
                        type="text"
                        maxLength={24}
                        value={tagInput}
                        onChange={(event) => setTagInput(event.target.value)}
                        onKeyDown={handleTagKeyDown}
                        placeholder="ex.: frontend, algoritmo"
                        className="min-h-9 min-w-0 flex-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={!tagInput.trim() || tags.length >= 6}
                        onClick={() => addTag(tagInput)}
                        className="min-h-9 shrink-0 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 font-mono text-xs text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-50"
                      >
                        + Tag
                      </button>
                    </div>
                    {tags.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {tags.map((tag) => (
                          <span
                            key={tag}
                            className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-primary)]"
                          >
                            <span>#{tag}</span>
                            <button
                              type="button"
                              aria-label={`Remover tag ${tag}`}
                              onClick={() =>
                                setTags((current) =>
                                  current.filter((item) => item !== tag),
                                )
                              }
                              className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label
                      htmlFor="codit-studio-repo"
                      className="block font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]"
                    >
                      Repositório GitHub
                    </label>
                    <input
                      id="codit-studio-repo"
                      type="url"
                      maxLength={300}
                      value={repositoryUrl}
                      onChange={(event) => setRepositoryUrl(event.target.value)}
                      placeholder="https://github.com/usuario/projeto"
                      className="min-h-9 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="codit-studio-live"
                      className="block font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]"
                    >
                      Demo / deploy
                    </label>
                    <input
                      id="codit-studio-live"
                      type="url"
                      maxLength={300}
                      value={liveUrl}
                      onChange={(event) => setLiveUrl(event.target.value)}
                      placeholder="https://meu-projeto.vercel.app"
                      className="min-h-9 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
                    <input
                      type="checkbox"
                      checked={isPinned}
                      onChange={(event) => setIsPinned(event.target.checked)}
                      className="h-3.5 w-3.5 rounded border-[var(--border-strong)] accent-[var(--accent-primary)]"
                    />
                    <span>Fixar projeto no topo da lista</span>
                  </label>

                  {confirmTemplateSwap ? (
                    <div className="flex items-center gap-1.5 font-mono text-[11px]">
                      <span className="text-[var(--accent-primary)]">
                        Substituir código pelo modelo?
                      </span>
                      <button
                        type="button"
                        onClick={applyLanguageTemplate}
                        className="rounded-md bg-[var(--accent-soft)] px-2 py-0.5 font-semibold text-[var(--accent-primary)]"
                      >
                        Sim
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmTemplateSwap(false)}
                        className="rounded-md border border-[var(--border-subtle)] px-2 py-0.5 text-[var(--text-secondary)]"
                      >
                        Não
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={handleRequestTemplate}
                      className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 font-mono text-[11px] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                    >
                      Restaurar modelo ({meta.fileName})
                    </button>
                  )}
                </div>
              </div>
            ) : null}
          </div>

          {/* Área IDE principal: Editor (--bg-code) + Preview isolado lado a lado (abas no mobile) */}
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
                onClick={() => setMobilePane("editor")}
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
                onClick={() => setMobilePane("preview")}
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
                            onClick={() => setActiveTab(tab.key)}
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
                        onClick={() => void handleFormatCurrentCode()}
                        className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 font-mono text-[11px] text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] disabled:opacity-50"
                      >
                        {isFormatting ? "..." : "Formatar"}
                      </button>
                    ) : null}

                    {meta.supportsLivePreview ? (
                      <button
                        type="button"
                        title="Executar preview agora (Ctrl+Enter)"
                        onClick={handleRunPreviewNow}
                        className="rounded-md bg-[var(--accent-primary)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-primary-fg)] transition-colors hover:bg-[var(--accent-primary-hover)]"
                      >
                        Executar
                      </button>
                    ) : null}
                  </div>
                </div>

                {/* Instâncias isoladas do CodeMirror 6 por aba preservam histórico local (undo/redo) */}
                {isMultiFile ? (
                  <div className="flex min-h-[260px] flex-1 flex-col overflow-hidden bg-[var(--bg-code)] font-mono">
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
                          minHeight="260px"
                          onChange={(nextVal) =>
                            updateFileContent(tab.key, nextVal)
                          }
                          onRunShortcut={handleRunPreviewNow}
                          onFormatShortcut={() => void handleFormatCurrentCode()}
                        />
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex min-h-[260px] flex-1 flex-col overflow-hidden bg-[var(--bg-code)] font-mono">
                    <SandboxCodeEditor
                      value={sourceCode}
                      language={mapSandboxLanguageToEditor(language)}
                      ariaLabel={`Código-fonte em ${meta.label}`}
                      minHeight="260px"
                      onChange={setSourceCode}
                      onRunShortcut={handleRunPreviewNow}
                      onFormatShortcut={
                        canFormatCurrentEditor
                          ? () => void handleFormatCurrentCode()
                          : undefined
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
                  onClick={() => setOctopyDockOpen((current) => !current)}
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

          {error ? (
            <p
              role="alert"
              className="shrink-0 border-t border-[var(--status-error)]/40 bg-[var(--status-error)]/10 px-4 py-2 text-xs font-medium text-[var(--text-primary)]"
            >
              {error}
            </p>
          ) : null}

          {message ? (
            <p
              role="status"
              className="shrink-0 border-t border-[var(--status-success)]/40 bg-[var(--status-success)]/10 px-4 py-2 text-xs font-medium text-[var(--text-primary)]"
            >
              {message}
            </p>
          ) : null}

          {/* Rodapé fixo com ação de salvar */}
          <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] py-2.5 pb-[calc(0.625rem+var(--codit-safe-bottom))] pl-[calc(0.75rem+var(--codit-safe-left))] pr-[calc(0.75rem+var(--codit-safe-right))] sm:flex-row sm:items-center sm:justify-between sm:px-4">
            <p className="font-mono text-[11px] text-[var(--text-muted)]">
              máx. 200k chars · isolado por user_id
            </p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex min-h-9 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)]"
              >
                Fechar
              </button>
              <button
                type="submit"
                disabled={isSaving || !isOnline}
                className="inline-flex min-h-9 items-center justify-center rounded-md bg-[var(--accent-primary)] px-4 py-1.5 text-xs font-semibold text-[var(--accent-primary-fg)] transition-colors hover:bg-[var(--accent-primary-hover)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSaving
                  ? "Salvando..."
                  : editingProject
                    ? `Atualizar (v${editingProject.version})`
                    : "Salvar projeto"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
