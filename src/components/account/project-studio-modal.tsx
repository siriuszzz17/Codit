"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import {
  readIdeLayoutPrefs,
  writeIdeLayoutPrefs,
  type IdeLayoutPrefs,
} from "@/components/account/project-studio/ide-layout-prefs";
import { AssistantPanel } from "@/components/ai/assistant-panel";
import { WorkspaceWindowLayer } from "@/components/workspace/workspace-window-layer";
import {
  MAIN_SOURCE,
  openWindow,
  readWorkspace,
  writeWorkspace,
  type WorkspaceState,
} from "@/modules/workspace/window-manager";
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
import { QuickOpenModal } from "@/components/account/project-studio/quick-open-modal";
import { CollabPresenceBar } from "@/components/sandbox/collab-presence-bar";
import { LanguageIcon } from "@/components/sandbox/language-icon";
import { ProjectCollaboratorsModal } from "@/components/sandbox/project-collaborators-modal";
import { useDialogA11y } from "@/hooks/use-dialog-a11y";
import { useVisualViewport } from "@/hooks/use-visual-viewport";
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
  ALLOWED_PROJECT_FILE_EXTENSIONS,
  buildProjectZipFileName,
  compileProjectFilesToSource,
  exportProjectToZipBytes,
  getDefaultActiveTab,
  getStarterFilesForLanguage,
  getTotalFilesLength,
  importProjectFromLocalFiles,
  isMultiFileWebLanguage,
  resolveEntryFile,
  resolveProjectFiles,
  SANDBOX_FILE_LIMITS,
  SandboxFileImportError,
  type SandboxProjectFiles,
} from "@/modules/sandbox/sandbox-files";
import {
  validateProjectFilePath,
  validateProjectFolderPath,
} from "@/modules/sandbox/sandbox-files-config";
import {
  buildSandboxProblemDetails,
  listSandboxProjectVersions,
  SandboxProjectConflictError,
} from "@/modules/sandbox/sandbox-project-service";
import { DEFAULT_EDITOR_PREFS } from "@/modules/theme/appearance-catalog";
import { useAppearanceOptional } from "@/modules/theme/appearance-provider";

export type { ProjectStudioSubmitPayload };

function buildDuplicatePath(
  filePath: string,
  existingFiles: Record<string, string>,
): string | null {
  const lastSlash = filePath.lastIndexOf("/");
  const dir = lastSlash >= 0 ? filePath.slice(0, lastSlash) : "";
  const base = lastSlash >= 0 ? filePath.slice(lastSlash + 1) : filePath;
  const dotIdx = base.lastIndexOf(".");
  const stem = dotIdx > 0 ? base.slice(0, dotIdx) : base;
  const ext = dotIdx > 0 ? base.slice(dotIdx) : "";

  for (let i = 1; i <= 30; i += 1) {
    const suffix = i === 1 ? "_copia" : `_copia_${i}`;
    const candidateBase = `${stem}${suffix}${ext}`;
    const candidate = dir ? `${dir}/${candidateBase}` : candidateBase;
    if (
      !Object.prototype.hasOwnProperty.call(existingFiles, candidate) &&
      validateProjectFilePath(candidate).valid
    ) {
      return candidate;
    }
  }
  return null;
}

function resolvePrettierTargetForFile(
  filePath: string,
  fallbackLanguage: SandboxLanguage,
): PrettierTargetLanguage | null {
  const lower = filePath.toLowerCase();
  if (lower.endsWith(".html") || lower.endsWith(".htm")) return "html";
  if (lower.endsWith(".css")) return "css";
  if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "javascript";
  if (fallbackLanguage === "html" || fallbackLanguage === "html_css_js") {
    return "html";
  }
  if (fallbackLanguage === "css") return "css";
  if (fallbackLanguage === "javascript" || fallbackLanguage === "nodejs") {
    return "javascript";
  }
  return null;
}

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
    editingProject?.source_code ??
    LANGUAGE_CATALOG[startingLanguage].starterCode;
  const startingFiles = useMemo(
    () =>
      resolveProjectFiles(
        startingLanguage,
        startingCode,
        editingProject?.files ?? null,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const startingEntry = useMemo(
    () =>
      resolveEntryFile(
        startingLanguage,
        startingFiles,
        editingProject?.entry_file ?? null,
      ),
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
  const [files, setFiles] = useState<SandboxProjectFiles>(startingFiles);
  const [folders, setFolders] = useState<string[]>([]);
  const [entryFile, setEntryFile] = useState<string>(startingEntry);
  const [openTabs, setOpenTabs] = useState<string[]>(() => {
    const keys = Object.keys(startingFiles);
    if (keys.length <= 3) return keys;
    return [startingEntry];
  });
  const [activeFile, setActiveFile] = useState<string>(startingEntry);
  const [savedFilesSnapshot, setSavedFilesSnapshot] =
    useState<SandboxProjectFiles>(startingFiles);

  const [isPinned, setIsPinned] = useState(editingProject?.is_pinned ?? false);
  const [tags, setTags] = useState<string[]>(editingProject?.tags ?? []);
  const [tagInput, setTagInput] = useState("");
  const [repositoryUrl, setRepositoryUrl] = useState(
    editingProject?.repository_url ?? "",
  );
  const [liveUrl, setLiveUrl] = useState(editingProject?.live_url ?? "");
  const [mobilePane, setMobilePane] = useState<"editor" | "preview">("editor");
  const [confirmTemplateSwap, setConfirmTemplateSwap] = useState(false);
  const [showOptionalDetails, setShowOptionalDetails] = useState(false);
  const [mobileDetailsOpen, setMobileDetailsOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [ideLayout, setIdeLayout] = useState<IdeLayoutPrefs>(() =>
    readIdeLayoutPrefs(),
  );
  const [quickOpenVisible, setQuickOpenVisible] = useState(false);

  const sessionScope = useId();
  const workspaceKey = editingProject?.id ?? "new";
  const [workspace, setWorkspace] = useState<WorkspaceState>(() =>
    readWorkspace(workspaceKey),
  );
  const handleUpdateWorkspace = useCallback(
    (updater: (prev: WorkspaceState) => WorkspaceState) => {
      setWorkspace((prev) => {
        const next = updater(prev);
        if (next !== prev) writeWorkspace(workspaceKey, next);
        return next;
      });
    },
    [workspaceKey],
  );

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
  const visualViewport = useVisualViewport(true);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const mobileDetailsRef = useRef<HTMLDivElement | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const isMultiFile = isMultiFileWebLanguage(language);
  const meta = getLanguageMeta(language);
  const isOwner = !isCollaboratorMode;

  const handleUpdateIdeLayout = useCallback(
    (updater: (prev: IdeLayoutPrefs) => IdeLayoutPrefs) => {
      setIdeLayout((prev) => {
        const next = updater(prev);
        writeIdeLayoutPrefs(next);
        return next;
      });
    },
    [],
  );

  // Sincroniza estado de tela cheia com Fullscreen API do navegador
  useEffect(() => {
    function handleFullscreenChange() {
      if (typeof document === "undefined") return;
      if (!document.fullscreenElement) {
        setIsFullscreen(false);
      }
    }
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
    };
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    setIsFullscreen((current) => {
      const next = !current;
      if (next) {
        const target = dialogRef.current;
        if (target && typeof target.requestFullscreen === "function") {
          void target.requestFullscreen().catch(() => {
            // Fallback em CSS expandido já fica ativo quando isFullscreen === true
          });
        }
      } else if (
        typeof document !== "undefined" &&
        document.fullscreenElement &&
        typeof document.exitFullscreen === "function"
      ) {
        void document.exitFullscreen().catch(() => undefined);
      }
      return next;
    });
  }, []);

  const handleExitFullscreen = useCallback(() => {
    if (
      typeof document !== "undefined" &&
      document.fullscreenElement &&
      typeof document.exitFullscreen === "function"
    ) {
      void document.exitFullscreen().catch(() => undefined);
    }
    setIsFullscreen(false);
  }, []);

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

  const collabInitialFiles = useMemo<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const [path, content] of Object.entries(files)) {
      map[`file:${path}`] = content;
    }
    return map;
  }, [files]);

  const handleCollabDocSync = useCallback(
    (snapshot: Record<string, string>) => {
      setFiles((current) => {
        let changed = false;
        const next: SandboxProjectFiles = { ...current };
        for (const [key, value] of Object.entries(snapshot)) {
          if (!key.startsWith("file:")) continue;
          const filePath = key.slice("file:".length);
          if (
            filePath === "main" &&
            !Object.prototype.hasOwnProperty.call(next, "main")
          ) {
            if (next[entryFile] !== value) {
              next[entryFile] = value;
              changed = true;
            }
            continue;
          }
          if (next[filePath] !== value) {
            next[filePath] = value;
            changed = true;
          }
        }
        return changed ? next : current;
      });
    },
    [entryFile],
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
    isMultiFile: Object.keys(files).length > 1 || isMultiFile,
    activeTab: activeFile,
    initialFiles: collabInitialFiles,
    onRemoteOrLocalDocSync: handleCollabDocSync,
    onRevoked: handleCollabRevoked,
    onLimitWarning: handleCollabLimitWarning,
  });

  const effectiveSourceCode = useMemo(
    () => compileProjectFilesToSource(language, files, entryFile),
    [entryFile, files, language],
  );

  const currentPayload = useMemo<ProjectStudioSubmitPayload>(
    () => ({
      title,
      description,
      primaryLanguage: language,
      visibility,
      sourceCode: effectiveSourceCode.slice(
        0,
        SANDBOX_FILE_LIMITS.MAX_CHARS_PER_FILE,
      ),
      files,
      entryFile,
      isPinned,
      tags,
      repositoryUrl,
      liveUrl,
    }),
    [
      description,
      effectiveSourceCode,
      entryFile,
      files,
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

  const handleModalEscape = useCallback(() => {
    if (mobileMenuOpen) {
      setMobileMenuOpen(false);
      return;
    }
    if (mobileDetailsOpen) {
      setMobileDetailsOpen(false);
      return;
    }
    if (quickOpenVisible) {
      setQuickOpenVisible(false);
      return;
    }
    if (isFullscreen) {
      handleExitFullscreen();
      return;
    }
    onClose();
  }, [
    handleExitFullscreen,
    isFullscreen,
    mobileDetailsOpen,
    mobileMenuOpen,
    onClose,
    quickOpenVisible,
  ]);

  useDialogA11y({
    open: true,
    containerRef: dialogRef,
    onClose: handleModalEscape,
  });

  useDialogA11y({
    open: mobileDetailsOpen,
    containerRef: mobileDetailsRef,
    onClose: () => setMobileDetailsOpen(false),
  });

  useEffect(() => {
    // No WebView do Android a rolagem é do <html>; travar só o body deixa a barra da página aparecendo.
    const { body, documentElement: html } = document;
    const previous = [
      body.style.overflow,
      html.style.overflow,
      html.style.overscrollBehavior,
    ];
    body.style.overflow = "hidden";
    html.style.overflow = "hidden";
    html.style.overscrollBehavior = "none";
    return () => {
      [
        body.style.overflow,
        html.style.overflow,
        html.style.overscrollBehavior,
      ] = previous as [string, string, string];
    };
  }, []);

  const handleRunPreviewNow = useCallback(() => {
    setRunTrigger((current) => current + 1);
  }, []);

  const handleManualSave = useCallback(async () => {
    if (!isOwner || isSaving || !isOnline || !title.trim()) {
      return;
    }
    const snapshotSig = payloadSignature;
    await onSubmit(currentPayload);
    lastSavedSignatureRef.current = snapshotSig;
    setSavedFilesSnapshot(files);
    if (editingProject) {
      setAutoSaveStatus("saved");
    }
  }, [
    currentPayload,
    editingProject,
    files,
    isOnline,
    isOwner,
    isSaving,
    onSubmit,
    payloadSignature,
    title,
  ]);

  const handleSelectFile = useCallback((filePath: string) => {
    setActiveFile(filePath);
    setOpenTabs((prev) =>
      prev.includes(filePath) ? prev : [...prev, filePath],
    );
  }, []);

  const handleCloseTab = useCallback(
    (filePath: string) => {
      setOpenTabs((prev) => {
        if (prev.length <= 1) return prev;
        const idx = prev.indexOf(filePath);
        const next = prev.filter((item) => item !== filePath);
        if (activeFile === filePath) {
          const fallback = next[Math.max(0, idx - 1)] ?? next[0];
          if (fallback) setActiveFile(fallback);
        }
        return next;
      });
    },
    [activeFile],
  );

  const handleReorderTabs = useCallback((fromPath: string, toPath: string) => {
    setOpenTabs((prev) => {
      const fromIdx = prev.indexOf(fromPath);
      const toIdx = prev.indexOf(toPath);
      if (fromIdx === -1 || toIdx === -1) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      if (!moved) return prev;
      next.splice(toIdx, 0, moved);
      return next;
    });
  }, []);

  // Atalhos de teclado do IDE (escopados somente enquanto o estúdio está aberto)
  useEffect(() => {
    function handleIdeKeyDown(event: globalThis.KeyboardEvent) {
      if (
        event.target instanceof Element &&
        event.target.closest("[data-captures-keys]")
      ) {
        return;
      }
      const mod = event.ctrlKey || event.metaKey;

      if (event.key === "F11") {
        event.preventDefault();
        handleToggleFullscreen();
        return;
      }

      if (mod && event.shiftKey && event.key.toLowerCase() === "f") {
        event.preventDefault();
        handleToggleFullscreen();
        return;
      }

      if (mod && !event.shiftKey && !event.altKey) {
        const lower = event.key.toLowerCase();
        if (lower === "s") {
          event.preventDefault();
          void handleManualSave();
          return;
        }
        if (lower === "b") {
          event.preventDefault();
          handleUpdateIdeLayout((prev) => ({
            ...prev,
            sidebarOpen: !prev.sidebarOpen,
          }));
          return;
        }
        if (lower === "j") {
          event.preventDefault();
          handleUpdateIdeLayout((prev) => ({
            ...prev,
            bottomOpen: !prev.bottomOpen,
          }));
          return;
        }
        if (lower === "p") {
          event.preventDefault();
          setQuickOpenVisible((prev) => !prev);
          return;
        }
        if (lower === "w" && openTabs.length > 1) {
          event.preventDefault();
          handleCloseTab(activeFile);
          return;
        }
      }

      if (event.key === "F5") {
        event.preventDefault();
        handleRunPreviewNow();
      }
    }

    window.addEventListener("keydown", handleIdeKeyDown);
    return () => {
      window.removeEventListener("keydown", handleIdeKeyDown);
    };
  }, [
    activeFile,
    handleCloseTab,
    handleManualSave,
    handleRunPreviewNow,
    handleToggleFullscreen,
    handleUpdateIdeLayout,
    openTabs.length,
  ]);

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
      const filesSnapshot = files;

      void onAutoSave(currentPayload, "Auto-save")
        .then((savedProject) => {
          lastSavedSignatureRef.current = snapshotSignature;
          setSavedFilesSnapshot(filesSnapshot);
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
    files,
    isCollaboratorMode,
    isOnline,
    isSaving,
    onAutoSave,
    payloadSignature,
    title,
  ]);

  const dirtyFiles = useMemo(() => {
    const dirty = new Set<string>();
    for (const [path, content] of Object.entries(files)) {
      if (savedFilesSnapshot[path] !== content) {
        dirty.add(path);
      }
    }
    return dirty;
  }, [files, savedFilesSnapshot]);

  // Operações CRUD de arquivos e pastas com validação dos limites
  const handleCreateFile = useCallback(
    (rawPath: string): string | null => {
      const check = validateProjectFilePath(rawPath);
      if (!check.valid) {
        return check.error ?? "Nome de arquivo inválido.";
      }
      const normalized = check.normalized;
      if (
        Object.keys(files).length >= SANDBOX_FILE_LIMITS.MAX_FILES_PER_PROJECT
      ) {
        return `Limite de ${SANDBOX_FILE_LIMITS.MAX_FILES_PER_PROJECT} arquivos por projeto atingido.`;
      }
      const duplicate = Object.keys(files).some(
        (key) => key.toLowerCase() === normalized.toLowerCase(),
      );
      if (duplicate) {
        return `Já existe um arquivo "${normalized}".`;
      }
      setFiles((prev) => ({ ...prev, [normalized]: "" }));
      setOpenTabs((prev) =>
        prev.includes(normalized) ? prev : [...prev, normalized],
      );
      setActiveFile(normalized);
      return null;
    },
    [files],
  );

  const handleCreateFolder = useCallback((rawPath: string): string | null => {
    const check = validateProjectFolderPath(rawPath);
    if (!check.valid) {
      return check.error ?? "Nome de pasta inválido.";
    }
    const normalized = check.normalized;
    setFolders((prev) =>
      prev.includes(normalized) ? prev : [...prev, normalized],
    );
    return null;
  }, []);

  const handleRenameFile = useCallback(
    (oldPath: string, rawNewPath: string): string | null => {
      const check = validateProjectFilePath(rawNewPath);
      if (!check.valid) {
        return check.error ?? "Novo nome inválido.";
      }
      const newPath = check.normalized;
      if (newPath === oldPath) return null;
      const collision = Object.keys(files).some(
        (k) => k !== oldPath && k.toLowerCase() === newPath.toLowerCase(),
      );
      if (collision) {
        return `Já existe um arquivo "${newPath}".`;
      }
      setFiles((prev) => {
        const next: SandboxProjectFiles = {};
        for (const [k, v] of Object.entries(prev)) {
          next[k === oldPath ? newPath : k] = v;
        }
        return next;
      });
      setOpenTabs((prev) => prev.map((t) => (t === oldPath ? newPath : t)));
      if (activeFile === oldPath) {
        setActiveFile(newPath);
      }
      if (entryFile === oldPath) {
        setEntryFile(newPath);
      }
      return null;
    },
    [activeFile, entryFile, files],
  );

  const handleMoveFolder = useCallback(
    (folderPath: string, rawNewPath: string): string | null => {
      const check = validateProjectFolderPath(rawNewPath);
      if (!check.valid) {
        return check.error ?? "Destino inválido.";
      }
      const newPath = check.normalized;
      if (newPath === folderPath) return null;
      if (newPath.startsWith(`${folderPath}/`)) {
        return "Não é possível mover uma pasta para dentro dela mesma.";
      }
      const oldPrefix = `${folderPath}/`;
      const remap = (p: string): string =>
        p === folderPath
          ? newPath
          : p.startsWith(oldPrefix)
            ? `${newPath}/${p.slice(oldPrefix.length)}`
            : p;
      const nextKeys = Object.keys(files).map(remap);
      const lowered = new Set<string>();
      for (const key of nextKeys) {
        const low = key.toLowerCase();
        if (lowered.has(low)) {
          return `Já existe um arquivo com o mesmo nome em "${newPath}".`;
        }
        lowered.add(low);
      }
      for (const key of nextKeys) {
        const fileCheck = validateProjectFilePath(key);
        if (!fileCheck.valid) {
          return fileCheck.error ?? "Caminho resultante inválido.";
        }
      }
      setFiles((prev) => {
        const next: SandboxProjectFiles = {};
        for (const [k, v] of Object.entries(prev)) {
          next[remap(k)] = v;
        }
        return next;
      });
      setFolders((prev) => {
        const mapped = prev.map(remap);
        return mapped.includes(newPath) ? mapped : [...mapped, newPath];
      });
      setOpenTabs((prev) => prev.map(remap));
      setActiveFile((prev) => remap(prev));
      setEntryFile((prev) => remap(prev));
      return null;
    },
    [files],
  );

  const handleDuplicateFile = useCallback(
    (filePath: string): string | null => {
      if (
        Object.keys(files).length >= SANDBOX_FILE_LIMITS.MAX_FILES_PER_PROJECT
      ) {
        return `Limite de ${SANDBOX_FILE_LIMITS.MAX_FILES_PER_PROJECT} arquivos por projeto atingido.`;
      }
      const content = files[filePath] ?? "";
      if (
        getTotalFilesLength(files) + content.length >
        SANDBOX_FILE_LIMITS.MAX_TOTAL_PROJECT_CHARS
      ) {
        return `Limite total de ${SANDBOX_FILE_LIMITS.MAX_TOTAL_PROJECT_CHARS.toLocaleString("pt-BR")} caracteres no projeto atingido.`;
      }
      const nextPath = buildDuplicatePath(filePath, files);
      if (!nextPath) {
        return "Não foi possível gerar nome para a cópia.";
      }
      setFiles((prev) => ({ ...prev, [nextPath]: content }));
      setOpenTabs((prev) => [...prev, nextPath]);
      setActiveFile(nextPath);
      return null;
    },
    [files],
  );

  const handleDeleteFile = useCallback(
    (filePath: string): string | null => {
      const keys = Object.keys(files);
      if (keys.length <= 1) {
        return "O projeto precisa manter pelo menos 1 arquivo.";
      }
      const remaining = keys.filter((k) => k !== filePath);
      setFiles((prev) => {
        const next = { ...prev };
        delete next[filePath];
        return next;
      });
      setOpenTabs((prev) => {
        const filtered = prev.filter((t) => t !== filePath);
        return filtered.length > 0 ? filtered : [remaining[0]!];
      });
      if (activeFile === filePath) {
        setActiveFile(remaining[0]!);
      }
      if (entryFile === filePath) {
        setEntryFile(remaining[0]!);
      }
      return null;
    },
    [activeFile, entryFile, files],
  );

  const handleDeleteFolder = useCallback(
    (folderPath: string): string | null => {
      const prefix = `${folderPath}/`;
      const keys = Object.keys(files);
      const remaining = keys.filter((k) => !k.startsWith(prefix));
      if (remaining.length === 0) {
        return "Não é possível excluir a pasta porque o projeto precisa manter pelo menos 1 arquivo.";
      }
      setFolders((prev) =>
        prev.filter((f) => f !== folderPath && !f.startsWith(prefix)),
      );
      if (remaining.length < keys.length) {
        setFiles((prev) => {
          const next: SandboxProjectFiles = {};
          for (const k of remaining) {
            next[k] = prev[k] ?? "";
          }
          return next;
        });
        setOpenTabs((prev) => {
          const filtered = prev.filter((t) => !t.startsWith(prefix));
          return filtered.length > 0 ? filtered : [remaining[0]!];
        });
        if (activeFile.startsWith(prefix)) {
          setActiveFile(remaining[0]!);
        }
        if (entryFile.startsWith(prefix)) {
          setEntryFile(remaining[0]!);
        }
      }
      return null;
    },
    [activeFile, entryFile, files],
  );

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
        files,
      },
      comparingSnapshot,
    );
  }, [comparingSnapshot, effectiveSourceCode, files, language]);

  function handleOpenVersionDiff(snapshot: SandboxProjectVersionRow) {
    const diffs = computeProjectVersionDiff(
      {
        language,
        sourceCode: effectiveSourceCode,
        files,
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
        files,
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
        detail: `Arquivo ${fileName} baixado com ${Object.keys(files).length} arquivo(s).`,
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

  async function handleImportFilesChange(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (selected.length === 0) {
      return;
    }

    try {
      const imported = await importProjectFromLocalFiles(selected, {
        currentLanguage: language,
        currentFiles: files,
      });

      setLanguage(imported.language);
      setFiles(imported.files);
      setEntryFile(imported.entryFile);
      const firstImported = imported.importedFileNames[0] ?? imported.entryFile;
      setOpenTabs((prev) => {
        const validPrev = prev.filter((p) =>
          Object.prototype.hasOwnProperty.call(imported.files, p),
        );
        return validPrev.includes(firstImported)
          ? validPrev
          : [...validPrev, firstImported];
      });
      setActiveFile(firstImported);
      setRunTrigger((current) => current + 1);

      const skippedSummary =
        imported.skippedFiles.length > 0
          ? ` Ignorados (${imported.skippedFiles.length}): ${imported.skippedFiles
              .slice(0, 3)
              .map((s) => `${s.name} (${s.reason})`)
              .join("; ")}.`
          : "";

      emitAppToast({
        tone: imported.skippedFiles.length > 0 ? "warning" : "success",
        title: "Arquivos importados",
        detail: `${imported.importedFileNames.length} arquivo(s) carregado(s).${skippedSummary}`,
        durationMs: imported.skippedFiles.length > 0 ? 6000 : 3000,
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

    if (!editingProject && isStarterCodeSample(effectiveSourceCode)) {
      const nextFiles = getStarterFilesForLanguage(nextLanguage);
      const nextEntry = getDefaultActiveTab(nextLanguage);
      setFiles(nextFiles);
      setEntryFile(nextEntry);
      setOpenTabs(Object.keys(nextFiles));
      setActiveFile(nextEntry);
    }
  }

  function applyLanguageTemplate() {
    const starterFiles = getStarterFilesForLanguage(language);
    const nextEntry = getDefaultActiveTab(language);
    setFiles(starterFiles);
    setFolders([]);
    setEntryFile(nextEntry);
    setOpenTabs(Object.keys(starterFiles));
    setActiveFile(nextEntry);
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

  function updateFileContent(filePath: string, nextContent: string) {
    if (nextContent.length > SANDBOX_FILE_LIMITS.MAX_CHARS_PER_FILE) {
      emitProblemToast(
        createProblemDetails({
          type: "https://codit.app/problems/sandbox-file-limit",
          title: "Limite de arquivo atingido",
          status: 422,
          detail: `O arquivo "${filePath}" excede ${SANDBOX_FILE_LIMITS.MAX_CHARS_PER_FILE.toLocaleString("pt-BR")} caracteres.`,
        }),
      );
      return;
    }
    setFiles((current) => {
      if (current[filePath] === nextContent) {
        return current;
      }
      const next = { ...current, [filePath]: nextContent };
      if (
        getTotalFilesLength(next) > SANDBOX_FILE_LIMITS.MAX_TOTAL_PROJECT_CHARS
      ) {
        emitProblemToast(
          createProblemDetails({
            type: "https://codit.app/problems/sandbox-project-limit",
            title: "Limite total do projeto atingido",
            status: 422,
            detail: `O projeto excede ${SANDBOX_FILE_LIMITS.MAX_TOTAL_PROJECT_CHARS.toLocaleString("pt-BR")} caracteres somados.`,
          }),
        );
        return current;
      }
      return next;
    });
  }

  const canFormatCurrentEditor = useMemo(
    () =>
      Boolean(resolvePrettierTargetForFile(activeFile, language)) ||
      canFormatStudioLanguage(language, isMultiFile),
    [activeFile, isMultiFile, language],
  );

  const handleFormatCurrentCode = useCallback(async () => {
    const targetLang = resolvePrettierTargetForFile(activeFile, language);
    if (!targetLang || isFormatting) {
      return;
    }

    const rawCode = files[activeFile] ?? "";
    setIsFormatting(true);
    try {
      const formatted = await formatCodeWithPrettier(rawCode, targetLang, {
        tabWidth: editorPrefs.tabSize,
      });
      if (collab.isActive) {
        collab.replaceFileText(`file:${activeFile}`, formatted);
      } else {
        updateFileContent(activeFile, formatted);
      }
      emitAppToast({
        tone: "success",
        title: "Código formatado",
        detail: `${activeFile} formatado com Prettier.`,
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
  }, [activeFile, collab, editorPrefs.tabSize, files, isFormatting, language]);

  async function handleRestoreVersion(snapshot: SandboxProjectVersionRow) {
    if (!editingProject) {
      return;
    }
    setRestoringVersionId(snapshot.id);
    try {
      const nextLang = snapshot.primary_language;
      const restoredFiles = resolveProjectFiles(
        nextLang,
        snapshot.source_code,
        snapshot.files,
      );
      const restoredEntry = resolveEntryFile(
        nextLang,
        restoredFiles,
        snapshot.entry_file ?? null,
      );
      const restoredSource = compileProjectFilesToSource(
        nextLang,
        restoredFiles,
        restoredEntry,
      );

      setLanguage(nextLang);
      setTitle(snapshot.title);
      setFiles(restoredFiles);
      setEntryFile(restoredEntry);
      setOpenTabs(Object.keys(restoredFiles).slice(0, 5));
      setActiveFile(restoredEntry);
      setRunTrigger((current) => current + 1);

      if (onAutoSave && isOnline) {
        const restoredPayload: ProjectStudioSubmitPayload = {
          ...currentPayload,
          title: snapshot.title,
          primaryLanguage: nextLang,
          sourceCode: restoredSource,
          files: restoredFiles,
          entryFile: restoredEntry,
        };
        setAutoSaveStatus("saving");
        await onAutoSave(restoredPayload, `Restaurado da v${snapshot.version}`);
        lastSavedSignatureRef.current = JSON.stringify(restoredPayload);
        setSavedFilesSnapshot(restoredFiles);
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
    const nextFiles = resolveProjectFiles(
      fresh.primary_language,
      fresh.source_code,
      fresh.files ?? null,
    );
    const nextEntry = resolveEntryFile(
      fresh.primary_language,
      nextFiles,
      fresh.entry_file ?? null,
    );
    const nextSource = compileProjectFilesToSource(
      fresh.primary_language,
      nextFiles,
      nextEntry,
    );

    setTitle(fresh.title);
    setDescription(fresh.description ?? "");
    setLanguage(fresh.primary_language);
    setVisibility(fresh.visibility);
    setIsPinned(fresh.is_pinned);
    setTags(fresh.tags);
    setRepositoryUrl(fresh.repository_url ?? "");
    setLiveUrl(fresh.live_url ?? "");
    setFiles(nextFiles);
    setEntryFile(nextEntry);
    setOpenTabs(Object.keys(nextFiles).slice(0, 5));
    setActiveFile(nextEntry);
    setSavedFilesSnapshot(nextFiles);

    const reloadedPayload: ProjectStudioSubmitPayload = {
      title: fresh.title,
      description: fresh.description ?? "",
      primaryLanguage: fresh.primary_language,
      visibility: fresh.visibility,
      sourceCode: nextSource,
      files: nextFiles,
      entryFile: nextEntry,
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
    await handleManualSave();
  }

  // Painel lateral e janelas flutuantes usam a mesma configuração do Octopy.
  function renderOctopy() {
    return (
      <AssistantPanel
        projectId={editingProject?.id ?? null}
        files={files}
        onApplyPatch={
          collab.bindings
            ? null
            : (patch, kind) => {
                if (
                  patch.content.length > SANDBOX_FILE_LIMITS.MAX_CHARS_PER_FILE
                ) {
                  return "O conteúdo excede o limite por arquivo.";
                }
                if (kind === "create") {
                  if (isCollaboratorMode) {
                    return "Somente o dono cria arquivos.";
                  }
                  const failure = handleCreateFile(patch.path);
                  if (failure) return failure;
                }
                updateFileContent(patch.path, patch.content);
                return null;
              }
        }
      />
    );
  }

  const activeCodeForStats = files[activeFile] ?? "";
  const lineCount = activeCodeForStats
    ? activeCodeForStats.split(/\r?\n/).length
    : 0;
  const octopyStudioTip = meta.supportsLivePreview
    ? "Antes de salvar, teste casos de borda no console.log(...) e valide o layout em largura mobile."
    : meta.defaultRuntimeTarget === "client_pyodide"
      ? "Use print(...) para inspecionar entradas vazias e importe módulos locais com import utils (watchdog 5s)."
      : `Organize funções pequenas em ${entryFile} e valide os nomes de variáveis antes de versionar.`;

  const acceptImportAttr = `.zip,${ALLOWED_PROJECT_FILE_EXTENSIONS.join(",")}`;

  // Em mobile com teclado aberto, prende a altura exata do visualViewport
  const dialogInlineStyle: CSSProperties | undefined =
    visualViewport.keyboardOpen && visualViewport.height
      ? {
          height: `${visualViewport.height}px`,
          maxHeight: `${visualViewport.height}px`,
          transform:
            visualViewport.offsetTop > 0
              ? `translateY(${visualViewport.offsetTop}px)`
              : undefined,
        }
      : undefined;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="studio-modal-title"
      className={`fixed inset-0 z-50 flex items-start justify-center bg-black/75 sm:items-center ${
        isFullscreen ? "p-0" : "p-0 sm:p-4"
      }`}
    >
      <div
        ref={dialogRef}
        style={dialogInlineStyle}
        className={`relative flex w-full flex-col overflow-hidden bg-[var(--bg-surface)] shadow-sm ${
          isFullscreen
            ? "h-dvh max-w-none rounded-none border-0"
            : "h-dvh max-w-6xl rounded-none border-0 sm:h-[92dvh] sm:rounded-lg sm:border sm:border-[var(--border-subtle)]"
        }`}
      >
        {/* Cabeçalho compacto (mobile 1 linha + menu ⋯; desktop completo + Tela cheia) */}
        <header className="flex min-h-12 shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-1.5 pt-[calc(0.375rem+var(--codit-safe-top))] pl-[calc(0.5rem+var(--codit-safe-left))] pr-[calc(0.5rem+var(--codit-safe-right))] sm:px-4 sm:py-2">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <LanguageIcon language={language} size={20} />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2
                  id="studio-modal-title"
                  className="font-display truncate text-sm font-semibold tracking-[-0.025em] text-[var(--text-primary)] sm:text-base"
                >
                  {title.trim() || editingProject?.title || "Novo mini-projeto"}
                </h2>
                {editingProject ? (
                  <span
                    role="status"
                    className={`inline-flex shrink-0 items-center rounded-md border px-1.5 py-0.5 font-mono text-[10px] leading-none sm:px-2 sm:text-[11px] ${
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
                          ? "erro"
                          : autoSaveStatus === "dirty"
                            ? `v${editingProject.version} · pendente`
                            : `v${editingProject.version} · salvo`}
                  </span>
                ) : (
                  <span className="hidden font-mono text-[11px] text-[var(--text-muted)] sm:inline">
                    {entryFile}
                  </span>
                )}
              </div>
            </div>
          </div>

          <input
            ref={importInputRef}
            type="file"
            multiple
            accept={acceptImportAttr}
            aria-label="Importar arquivos locais do projeto"
            onChange={(event) => void handleImportFilesChange(event)}
            className="hidden"
          />

          {/* Ações Mobile (< lg): Detalhes + Menu ⋯ */}
          <div className="relative flex shrink-0 items-center gap-1 lg:hidden">
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setMobileDetailsOpen(true);
              }}
              aria-label="Abrir detalhes do projeto"
              className="inline-flex min-h-11 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 font-mono text-xs text-[var(--text-primary)]"
            >
              Detalhes
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-label="Mais ações do projeto"
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-mono text-base text-[var(--text-primary)]"
            >
              ⋯
            </button>

            {mobileMenuOpen ? (
              <div
                role="menu"
                aria-label="Menu de ações do projeto"
                className="absolute right-0 top-12 z-[60] flex w-48 flex-col gap-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-1.5 shadow-lg"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    importInputRef.current?.click();
                  }}
                  className="min-h-11 rounded-md px-3 text-left font-mono text-xs text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
                >
                  Importar arquivos
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    handleExportProjectZip();
                  }}
                  className="min-h-11 rounded-md px-3 text-left font-mono text-xs text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
                >
                  Exportar .zip
                </button>
                {appearance ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setEditorSettingsOpen((c) => !c);
                    }}
                    className="min-h-11 rounded-md px-3 text-left font-mono text-xs text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
                  >
                    Configurações do editor
                  </button>
                ) : null}
                {editingProject && isOwner && userId ? (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        setCollabModalOpen(true);
                      }}
                      className="min-h-11 rounded-md px-3 text-left font-mono text-xs text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
                    >
                      Colaborar ({collaborators.length})
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        handleToggleHistory();
                      }}
                      className="min-h-11 rounded-md px-3 text-left font-mono text-xs text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
                    >
                      Histórico de versões
                    </button>
                  </>
                ) : null}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    handleToggleFullscreen();
                  }}
                  className="min-h-11 rounded-md px-3 text-left font-mono text-xs text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
                >
                  {isFullscreen ? "Sair da tela cheia" : "Tela cheia"}
                </button>
              </div>
            ) : null}
          </div>

          {/* Ações Desktop (>= lg) */}
          <div className="hidden shrink-0 flex-wrap items-center gap-1.5 lg:flex">
            <button
              type="button"
              onClick={() => setQuickOpenVisible(true)}
              title="Buscar arquivo rápido (Ctrl+P)"
              aria-label="Buscar arquivo rápido"
              className="inline-flex min-h-8 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 font-mono text-[11px] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              Ctrl+P
            </button>

            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              title="Importar arquivos ou pacote .zip"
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
              onClick={handleToggleFullscreen}
              aria-pressed={isFullscreen}
              aria-label={
                isFullscreen ? "Sair da tela cheia" : "Abrir IDE em tela cheia"
              }
              title={
                isFullscreen
                  ? "Sair da tela cheia (Esc ou F11)"
                  : "Tela cheia (F11 ou Ctrl+Shift+F)"
              }
              className={`inline-flex min-h-8 items-center justify-center gap-1 rounded-md border px-2.5 py-1 font-mono text-[11px] font-medium transition-colors ${
                isFullscreen
                  ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--border-strong)]"
              }`}
            >
              <span aria-hidden="true">{isFullscreen ? "⤢" : "⛶"}</span>
              <span>{isFullscreen ? "Sair" : "Tela cheia"}</span>
            </button>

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
          {/* Metadados visíveis inline somente no Desktop fora da tela cheia (no mobile abre via botão Detalhes) */}
          {!isFullscreen ? (
            <div className="hidden lg:block">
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
                metaFileName={entryFile}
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
            </div>
          ) : null}

          <ProjectStudioEditorPane
            title={title}
            language={language}
            meta={meta}
            files={files}
            folders={folders}
            openTabs={openTabs}
            activeFile={activeFile}
            entryFile={entryFile}
            dirtyFiles={dirtyFiles}
            effectiveSourceCode={effectiveSourceCode}
            lineCount={lineCount}
            mobilePane={mobilePane}
            keyboardOpen={visualViewport.keyboardOpen}
            isFullscreen={isFullscreen}
            ideLayout={ideLayout}
            tabSize={editorPrefs.tabSize}
            autoSaveStatus={autoSaveStatus}
            projectVersion={editingProject?.version ?? null}
            canFormatCurrentEditor={canFormatCurrentEditor}
            isFormatting={isFormatting}
            runTrigger={runTrigger}
            runSessionId={`${sessionScope}:${MAIN_SOURCE}`}
            onOpenWindow={(kind) =>
              handleUpdateWorkspace((prev) => openWindow(prev, kind))
            }
            octopyDockOpen={ideLayout.rightOctopyOpen}
            octopyStudioTip={octopyStudioTip}
            octopyAssistant={renderOctopy()}
            readOnlyFiles={isCollaboratorMode}
            collabBindings={collab.bindings}
            onSelectMobilePane={setMobilePane}
            onSelectFile={handleSelectFile}
            onCloseTab={handleCloseTab}
            onReorderTabs={handleReorderTabs}
            onUpdateFileContent={updateFileContent}
            onCreateFile={handleCreateFile}
            onCreateFolder={handleCreateFolder}
            onRenameFile={handleRenameFile}
            onDuplicateFile={handleDuplicateFile}
            onDeleteFile={handleDeleteFile}
            onDeleteFolder={handleDeleteFolder}
            onMoveFolder={handleMoveFolder}
            onSetEntryFile={setEntryFile}
            onUpdateIdeLayout={handleUpdateIdeLayout}
            onFormatCode={() => void handleFormatCurrentCode()}
            onRunPreview={handleRunPreviewNow}
            onSaveNow={() => void handleManualSave()}
            onToggleOctopyDock={() =>
              handleUpdateIdeLayout((prev) => ({
                ...prev,
                rightOctopyOpen: !prev.rightOctopyOpen,
              }))
            }
          />

          {error ? (
            <p
              role="alert"
              className="shrink-0 border-t border-[var(--status-error)]/40 bg-[var(--status-error)]/10 px-4 py-1.5 text-xs font-medium text-[var(--text-primary)]"
            >
              {error}
            </p>
          ) : null}

          {message ? (
            <p
              role="status"
              className="shrink-0 border-t border-[var(--status-success)]/40 bg-[var(--status-success)]/10 px-4 py-1.5 text-xs font-medium text-[var(--text-primary)]"
            >
              {message}
            </p>
          ) : null}

          {/* Rodapé compacto de 1 linha (mobile e desktop) */}
          <div
            className={`flex shrink-0 items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1.5 pl-[calc(0.5rem+var(--codit-safe-left))] pr-[calc(0.5rem+var(--codit-safe-right))] sm:px-4 sm:py-2 ${
              visualViewport.keyboardOpen
                ? "pb-1.5"
                : "pb-[calc(0.375rem+var(--codit-safe-bottom))] sm:pb-2"
            }`}
          >
            <p className="hidden font-mono text-[11px] text-[var(--text-muted)] sm:block">
              {isCollaboratorMode
                ? "Sessão colaborativa · somente o dono persiste no banco"
                : `${Object.keys(files).length}/${SANDBOX_FILE_LIMITS.MAX_FILES_PER_PROJECT} arquivos · isolado por user_id`}
            </p>
            <div className="flex w-full items-center justify-end gap-2 sm:w-auto">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex min-h-9 flex-1 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] sm:flex-none sm:px-4"
              >
                Fechar
              </button>
              {isOwner ? (
                <button
                  type="submit"
                  disabled={isSaving || !isOnline}
                  className="inline-flex min-h-9 flex-1 items-center justify-center rounded-md bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-primary-fg)] transition-colors hover:bg-[var(--accent-primary-hover)] disabled:cursor-not-allowed disabled:opacity-60 sm:flex-none sm:px-4"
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

        {/* Folha/Modal de Detalhes do Projeto (Mobile) */}
        {mobileDetailsOpen ? (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Detalhes do projeto"
            className="fixed inset-0 z-[65] flex items-end justify-center bg-black/60 lg:hidden"
            onClick={(event) => {
              if (event.target === event.currentTarget) {
                setMobileDetailsOpen(false);
              }
            }}
          >
            <div
              ref={mobileDetailsRef}
              className="flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-xl border-t border-[var(--border-strong)] bg-[var(--bg-surface)] pb-[var(--codit-safe-bottom)] shadow-xl"
            >
              <div className="flex min-h-11 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4">
                <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                  Detalhes do projeto
                </span>
                <button
                  type="button"
                  onClick={() => setMobileDetailsOpen(false)}
                  aria-label="Fechar detalhes"
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md font-mono text-sm text-[var(--text-secondary)]"
                >
                  ✕
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto">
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
                  showOptionalDetails={true}
                  confirmTemplateSwap={confirmTemplateSwap}
                  metaFileName={entryFile}
                  onTitleChange={setTitle}
                  onDescriptionChange={setDescription}
                  onSelectLanguage={handleSelectLanguage}
                  onVisibilityChange={setVisibility}
                  onToggleOptionalDetails={() => undefined}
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
              </div>
            </div>
          </div>
        ) : null}

        <WorkspaceWindowLayer
          workspace={workspace}
          sessionScope={sessionScope}
          language={language}
          sourceCode={effectiveSourceCode}
          projectFiles={files}
          entryFile={entryFile}
          projectTitle={title}
          runTrigger={runTrigger}
          onChange={handleUpdateWorkspace}
          projectScope={editingProject?.id ?? sessionScope}
          assistant={renderOctopy()}
        />

        <QuickOpenModal
          open={quickOpenVisible}
          filePaths={Object.keys(files)}
          entryFile={entryFile}
          activeFile={activeFile}
          onSelectFile={handleSelectFile}
          onClose={() => setQuickOpenVisible(false)}
        />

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
