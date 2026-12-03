"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { ProjectStudioEditorPane } from "@/components/account/project-studio/project-studio-editor-pane";
import { ProjectStudioEditorSettingsBar } from "@/components/account/project-studio/project-studio-editor-settings-bar";
import { ProjectStudioMetadataBar } from "@/components/account/project-studio/project-studio-metadata-bar";
import {
  AUTO_SAVE_DEBOUNCE_MS,
  canFormatStudioLanguage,
  normalizeProjectTag,
  type AutoSaveStatus,
  type ProjectStudioModalProps,
  type ProjectStudioSubmitPayload,
} from "@/components/account/project-studio/project-studio-types";
import { ProjectStudioVersionsDrawer } from "@/components/account/project-studio/project-studio-versions-drawer";
import { CollabPresenceBar } from "@/components/sandbox/collab-presence-bar";
import { LanguageIcon } from "@/components/sandbox/language-icon";
import { ProjectCollaboratorsModal } from "@/components/sandbox/project-collaborators-modal";
import { useDialogA11y } from "@/hooks/use-dialog-a11y";
import { emitAppToast, emitProblemToast } from "@/lib/app-toast";
import { createProblemDetails } from "@/lib/problem-details";
import { getSupabaseClient } from "@/lib/supabase/client";
import type {
  SandboxLanguage,
  SandboxProjectVersionRow,
  SandboxVisibility,
} from "@/lib/supabase/database.types";
import type { ProjectCollaboratorWithProfile } from "@/modules/sandbox/collab/collab-schemas";
import { listProjectCollaborators } from "@/modules/sandbox/collab/collab-service";
import { useProjectCollaboration } from "@/modules/sandbox/collab/use-project-collaboration";
import {
  getLanguageMeta,
  isStarterCodeSample,
  LANGUAGE_CATALOG,
} from "@/modules/sandbox/language-catalog";
import {
  formatCodeWithPrettier,
  type PrettierTargetLanguage,
} from "@/modules/sandbox/prettier-formatter";
import { computeProjectVersionDiff } from "@/modules/sandbox/sandbox-diff";
import {
  buildProjectZipFileName,
  compileProjectFilesToSource,
  exportProjectToZipBytes,
  getDefaultActiveTab,
  getStarterFilesForLanguage,
  importProjectFromLocalFiles,
  isMultiFileWebLanguage,
  resolveProjectFiles,
  SANDBOX_FILE_TABS,
  SandboxFileImportError,
  type SandboxFileKey,
  type SandboxProjectFiles,
} from "@/modules/sandbox/sandbox-files";
import {
  buildSandboxProblemDetails,
  listSandboxProjectVersions,
  SandboxProjectConflictError,
} from "@/modules/sandbox/sandbox-project-service";
import { DEFAULT_EDITOR_PREFS } from "@/modules/theme/appearance-catalog";
import { useAppearanceOptional } from "@/modules/theme/appearance-provider";

export type { ProjectStudioSubmitPayload };

export function ProjectStudioModal({
  userId = null,
  currentUsername = "estudante",
  currentDisplayName = "Estudante",
  isCollaboratorMode = false,
  ownerUsername = null,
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
  onLeaveCollaboration,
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

  const [autoSaveStatus, setAutoSaveStatus] = useState<AutoSaveStatus>(
    editingProject ? "saved" : "idle",
  );
  const [historyOpen, setHistoryOpen] = useState(false);
  const [versions, setVersions] = useState<SandboxProjectVersionRow[]>([]);
  const [loadingVersions, setLoadingVersions] = useState(false);
  const [restoringVersionId, setRestoringVersionId] = useState<string | null>(
    null,
  );
  const [comparingSnapshot, setComparingSnapshot] =
    useState<SandboxProjectVersionRow | null>(null);
  const [diffFileIndex, setDiffFileIndex] = useState(0);
  const [editorSettingsOpen, setEditorSettingsOpen] = useState(false);
  const [collabModalOpen, setCollabModalOpen] = useState(false);
  const [collaborators, setCollaborators] = useState<
    ProjectCollaboratorWithProfile[]
  >([]);

  const appearance = useAppearanceOptional();
  const editorPrefs = appearance?.editorPrefs ?? DEFAULT_EDITOR_PREFS;

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const isMultiFile = isMultiFileWebLanguage(language);
  const meta = getLanguageMeta(language);
  const isOwner = !isCollaboratorMode;

  useEffect(() => {
    if (!editingProject || !userId || !isOwner) {
      return;
    }
    const client = getSupabaseClient();
    if (!client) {
      return;
    }
    let cancelled = false;
    void listProjectCollaborators(editingProject.id, client)
      .then((items) => {
        if (!cancelled) {
          setCollaborators(items);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [editingProject, isOwner, userId]);

  const hasAcceptedCollaborator = useMemo(
    () => collaborators.some((item) => item.membership.status === "accepted"),
    [collaborators],
  );

  const collabInitialFiles = useMemo<Record<string, string>>((): Record<string, string> => {
    if (isMultiFile) {
      return {
        "file:index.html": files["index.html"],
        "file:styles.css": files["styles.css"],
        "file:script.js": files["script.js"],
      };
    }
    return {
      "file:main": sourceCode,
    };
  }, [files, isMultiFile, sourceCode]);

  const handleCollabDocSync = useCallback(
    (snapshot: Record<string, string>) => {
      if (isMultiFile) {
        setFiles({
          "index.html": snapshot["file:index.html"] ?? "",
          "styles.css": snapshot["file:styles.css"] ?? "",
          "script.js": snapshot["file:script.js"] ?? "",
        });
      } else {
        setSourceCode(snapshot["file:main"] ?? "");
      }
    },
    [isMultiFile],
  );

  const handleCollabRevoked = useCallback(() => {
    emitAppToast({
      tone: "warning",
      title: "Acesso à colaboração encerrado",
      detail: "Você foi removido deste projeto pelo dono.",
      durationMs: 4000,
    });
    onClose();
  }, [onClose]);

  const handleCollabLimitWarning = useCallback((detail: string) => {
    emitProblemToast(
      createProblemDetails({
        type: "https://codit.app/problems/collab-limit",
        title: "Limite da sessão colaborativa",
        status: 429,
        detail,
      }),
    );
  }, []);

  const collab = useProjectCollaboration({
    enabled: Boolean(
      editingProject &&
        userId &&
        isOnline &&
        (isCollaboratorMode || hasAcceptedCollaborator),
    ),
    projectId: editingProject?.id ?? null,
    userId,
    username: currentUsername,
    displayName: currentDisplayName,
    isOwner,
    isMultiFile,
    activeTab: isMultiFile ? activeTab : meta.fileName,
    initialFiles: collabInitialFiles,
    onRemoteOrLocalDocSync: handleCollabDocSync,
    onRevoked: handleCollabRevoked,
    onLimitWarning: handleCollabLimitWarning,
  });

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

  // Auto-save com debounce de 1.5s para projetos já persistidos (somente dono)
  useEffect(() => {
    if (
      isCollaboratorMode ||
      !editingProject ||
      !onAutoSave ||
      !isOnline ||
      isSaving
    ) {
      return;
    }
    if (!title.trim() || autoSaveStatus === "conflict") {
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
        .then((savedProject) => {
          lastSavedSignatureRef.current = snapshotSignature;
          setAutoSaveStatus("saved");
          collab.notifyOwnerSaved(savedProject.version);
        })
        .catch((err: unknown) => {
          emitProblemToast(
            buildSandboxProblemDetails(err, "Falha no auto-save do projeto"),
          );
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
    collab,
    currentPayload,
    editingProject,
    isCollaboratorMode,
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
      } else {
        setComparingSnapshot(null);
      }
      return next;
    });
  }

  const versionDiffFiles = useMemo(() => {
    if (!comparingSnapshot) {
      return [];
    }
    return computeProjectVersionDiff(
      {
        language,
        sourceCode: effectiveSourceCode,
        files: isMultiFile ? files : null,
      },
      comparingSnapshot,
    );
  }, [comparingSnapshot, effectiveSourceCode, files, isMultiFile, language]);

  function handleOpenVersionDiff(snapshot: SandboxProjectVersionRow) {
    const diffs = computeProjectVersionDiff(
      {
        language,
        sourceCode: effectiveSourceCode,
        files: isMultiFile ? files : null,
      },
      snapshot,
    );
    const firstChangedIdx = diffs.findIndex((item) => item.hasChanges);
    setComparingSnapshot(snapshot);
    setDiffFileIndex(firstChangedIdx >= 0 ? firstChangedIdx : 0);
  }

  function handleExportProjectZip() {
    try {
      const bytes = exportProjectToZipBytes({
        language,
        sourceCode: effectiveSourceCode,
        files: isMultiFile ? files : null,
      });
      const blob = new Blob([bytes as BlobPart], { type: "application/zip" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      const fileName = buildProjectZipFileName(
        title.trim() || editingProject?.title || meta.label,
      );
      anchor.href = url;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);

      emitAppToast({
        tone: "success",
        title: "Projeto exportado",
        detail: `Arquivo ${fileName} baixado com sucesso.`,
        durationMs: 2500,
      });
    } catch (err) {
      emitProblemToast(
        createProblemDetails({
          type: "https://codit.app/problems/sandbox-export-error",
          title: "Não foi possível exportar o projeto",
          status: 500,
          detail:
            err instanceof Error
              ? err.message
              : "Tente novamente em instantes.",
        }),
      );
    }
  }

  async function handleImportFilesChange(
    event: ChangeEvent<HTMLInputElement>,
  ) {
    const selected = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (selected.length === 0) {
      return;
    }

    try {
      const imported = await importProjectFromLocalFiles(selected, {
        currentLanguage: language,
        currentFiles: isMultiFile ? files : null,
      });

      setLanguage(imported.language);
      if (imported.files) {
        setFiles(imported.files);
        const firstImportedTab = SANDBOX_FILE_TABS.find((tab) =>
          imported.importedFileNames.some((name) =>
            name.toLowerCase().endsWith(tab.key.slice(tab.key.lastIndexOf("."))),
          ),
        );
        setActiveTab(
          firstImportedTab?.key ?? getDefaultActiveTab(imported.language),
        );
      }
      setSourceCode(imported.sourceCode);
      setRunTrigger((current) => current + 1);

      emitAppToast({
        tone: "success",
        title: "Arquivos importados",
        detail: `${imported.importedFileNames.join(", ")} carregado(s) no estúdio.`,
        durationMs: 3000,
      });
    } catch (err) {
      const detail =
        err instanceof SandboxFileImportError
          ? err.message
          : "Não foi possível ler os arquivos selecionados.";
      emitProblemToast(
        createProblemDetails({
          type: "https://codit.app/problems/sandbox-import-error",
          title: "Falha ao importar arquivos",
          status: 422,
          detail,
        }),
      );
    }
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

  const canFormatCurrentEditor = useMemo(
    () => canFormatStudioLanguage(language, isMultiFile),
    [isMultiFile, language],
  );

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
      const formatted = await formatCodeWithPrettier(rawCode, targetLang, {
        tabWidth: editorPrefs.tabSize,
      });
      if (collab.isActive) {
        collab.replaceFileText(
          isMultiFile ? `file:${activeTab}` : "file:main",
          formatted,
        );
      } else if (isMultiFile) {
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
    collab,
    editorPrefs.tabSize,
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
      setComparingSnapshot(null);
      setHistoryOpen(false);
    } catch (err) {
      emitProblemToast(
        buildSandboxProblemDetails(err, "Não foi possível restaurar a versão"),
      );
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
      ? resolveProjectFiles(
          fresh.primary_language,
          fresh.source_code,
          fresh.files ?? null,
        )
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
    const cleaned = normalizeProjectTag(rawTag, tags);
    if (!cleaned) {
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
        <header className="flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-2 pt-[calc(0.5rem+var(--codit-safe-top))] pl-[calc(0.75rem+var(--codit-safe-left))] pr-[calc(0.75rem+var(--codit-safe-right))] sm:px-4 sm:py-2">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <LanguageIcon language={language} size={20} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="studio-modal-title"
                  className="font-display truncate text-sm font-semibold tracking-[-0.025em] text-[var(--text-primary)] sm:text-base"
                >
                  {editingProject ? editingProject.title : "Novo mini-projeto"}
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

          <div className="flex shrink-0 flex-wrap items-center gap-1.5 sm:gap-2">
            <input
              ref={importInputRef}
              type="file"
              multiple
              accept=".zip,.html,.css,.js,.py"
              aria-label="Importar arquivos locais do projeto"
              onChange={(event) => void handleImportFilesChange(event)}
              className="hidden"
            />

            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              title="Importar arquivos (.html, .css, .js, .py ou .zip)"
              className="inline-flex min-h-8 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono text-[11px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)]"
            >
              Importar
            </button>

            <button
              type="button"
              onClick={handleExportProjectZip}
              title="Baixar projeto como arquivo .zip"
              className="inline-flex min-h-8 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono text-[11px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)]"
            >
              Exportar .zip
            </button>

            {appearance ? (
              <button
                type="button"
                onClick={() => setEditorSettingsOpen((current) => !current)}
                aria-expanded={editorSettingsOpen}
                title="Configurações do editor (fonte, tab, quebra de linha e números)"
                className={`inline-flex min-h-8 items-center justify-center rounded-md border px-2.5 py-1 font-mono text-[11px] font-medium transition-colors ${
                  editorSettingsOpen
                    ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                }`}
              >
                Editor
              </button>
            ) : null}

            {editingProject && userId ? (
              <CollabPresenceBar
                isOwner={isOwner}
                isCollabActive={collab.isActive}
                status={collab.status}
                peers={collab.peers}
                ownerOnline={collab.ownerOnline}
                collaboratorCount={collaborators.length}
                lastOwnerSavedVersion={
                  collab.lastOwnerSavedVersion ?? editingProject.version
                }
                onOpenManageModal={
                  isOwner ? () => setCollabModalOpen(true) : undefined
                }
                onLeaveCollaboration={
                  isCollaboratorMode && onLeaveCollaboration
                    ? () => void onLeaveCollaboration()
                    : undefined
                }
              />
            ) : null}

            {editingProject &&
            isOwner &&
            autoSaveStatus === "conflict" &&
            onReloadProject ? (
              <button
                type="button"
                onClick={() => void handleResolveConflictReload()}
                className="inline-flex min-h-8 items-center justify-center rounded-md border border-[var(--status-error)]/50 bg-[var(--status-error)]/10 px-2.5 py-1 font-mono text-[11px] font-medium text-[var(--status-error)] transition-colors hover:bg-[var(--status-error)]/20"
              >
                Recarregar v+
              </button>
            ) : editingProject && isOwner && userId ? (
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

        {editorSettingsOpen && appearance ? (
          <ProjectStudioEditorSettingsBar
            editorPrefs={editorPrefs}
            onUpdateEditorPrefs={appearance.updateEditorPrefs}
            onClose={() => setEditorSettingsOpen(false)}
          />
        ) : null}

        {historyOpen && editingProject ? (
          <ProjectStudioVersionsDrawer
            editingProject={editingProject}
            versions={versions}
            loadingVersions={loadingVersions}
            restoringVersionId={restoringVersionId}
            comparingSnapshot={comparingSnapshot}
            versionDiffFiles={versionDiffFiles}
            diffFileIndex={diffFileIndex}
            isSaving={isSaving}
            onRefresh={() => void loadVersionHistory()}
            onClose={() => {
              setComparingSnapshot(null);
              setHistoryOpen(false);
            }}
            onCancelCompare={() => setComparingSnapshot(null)}
            onSelectDiffFileIndex={setDiffFileIndex}
            onOpenVersionDiff={handleOpenVersionDiff}
            onRestoreVersion={(snapshot) => void handleRestoreVersion(snapshot)}
          />
        ) : null}

        <form
          onSubmit={(event) => void handleFormSubmit(event)}
          className="flex min-h-0 flex-1 flex-col"
        >
          <ProjectStudioMetadataBar
            title={title}
            description={description}
            language={language}
            visibility={visibility}
            isPinned={isPinned}
            tags={tags}
            tagInput={tagInput}
            repositoryUrl={repositoryUrl}
            liveUrl={liveUrl}
            isOwner={isOwner}
            isCollaboratorMode={isCollaboratorMode}
            ownerUsername={ownerUsername}
            showOptionalDetails={showOptionalDetails}
            confirmTemplateSwap={confirmTemplateSwap}
            metaFileName={meta.fileName}
            onTitleChange={setTitle}
            onDescriptionChange={setDescription}
            onSelectLanguage={handleSelectLanguage}
            onVisibilityChange={setVisibility}
            onToggleOptionalDetails={() =>
              setShowOptionalDetails((current) => !current)
            }
            onTagInputChange={setTagInput}
            onTagKeyDown={handleTagKeyDown}
            onAddTag={addTag}
            onRemoveTag={(tag) =>
              setTags((current) => current.filter((item) => item !== tag))
            }
            onRepositoryUrlChange={setRepositoryUrl}
            onLiveUrlChange={setLiveUrl}
            onPinnedChange={setIsPinned}
            onRequestTemplate={handleRequestTemplate}
            onApplyTemplate={applyLanguageTemplate}
            onCancelTemplateSwap={() => setConfirmTemplateSwap(false)}
          />

          <ProjectStudioEditorPane
            title={title}
            language={language}
            meta={meta}
            isMultiFile={isMultiFile}
            files={files}
            activeTab={activeTab}
            sourceCode={sourceCode}
            effectiveSourceCode={effectiveSourceCode}
            lineCount={lineCount}
            mobilePane={mobilePane}
            canFormatCurrentEditor={canFormatCurrentEditor}
            isFormatting={isFormatting}
            runTrigger={runTrigger}
            octopyDockOpen={octopyDockOpen}
            octopyStudioTip={octopyStudioTip}
            collabBindings={collab.bindings}
            onSelectMobilePane={setMobilePane}
            onSelectTab={setActiveTab}
            onUpdateFileContent={updateFileContent}
            onSourceCodeChange={setSourceCode}
            onFormatCode={() => void handleFormatCurrentCode()}
            onRunPreview={handleRunPreviewNow}
            onToggleOctopyDock={() => setOctopyDockOpen((current) => !current)}
          />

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

          <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] py-2.5 pb-[calc(0.625rem+var(--codit-safe-bottom))] pl-[calc(0.75rem+var(--codit-safe-left))] pr-[calc(0.75rem+var(--codit-safe-right))] sm:flex-row sm:items-center sm:justify-between sm:px-4">
            <p className="font-mono text-[11px] text-[var(--text-muted)]">
              {isCollaboratorMode
                ? "Sessão colaborativa · somente o dono persiste no banco"
                : "máx. 200k chars · isolado por user_id"}
            </p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex min-h-9 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)]"
              >
                Fechar
              </button>
              {isOwner ? (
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
              ) : null}
            </div>
          </div>
        </form>

        {editingProject && isOwner && userId ? (
          <ProjectCollaboratorsModal
            open={collabModalOpen}
            ownerId={userId}
            projectId={editingProject.id}
            projectTitle={title || editingProject.title}
            onClose={() => setCollabModalOpen(false)}
            onCollaboratorsChanged={setCollaborators}
            onCollaboratorRevoked={(targetUserId) =>
              collab.notifyCollaboratorRevoked(targetUserId)
            }
          />
        ) : null}
      </div>
    </div>
  );
}
