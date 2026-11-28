import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type {
  DependencyStatus,
  FinishInstallationRequest,
  InstallEventPayload,
  InstallerLaunchContext,
  RunInstallationRequest,
} from "../types/installer";

function isTauriRuntime(): boolean {
  return (
    typeof window !== "undefined" &&
    "__TAURI_INTERNALS__" in window
  );
}

export async function getLaunchContext(): Promise<InstallerLaunchContext> {
  if (!isTauriRuntime()) {
    return {
      is_update: false,
      target_dir: "C:\\Users\\dev\\AppData\\Local\\Programs\\Codit",
    };
  }
  return invoke<InstallerLaunchContext>("get_launch_context");
}

export async function checkDependencies(): Promise<DependencyStatus[]> {
  if (!isTauriRuntime()) {
    return [
      {
        id: "python",
        name: "Ambiente Python 3",
        installed: true,
        version: "3.11",
        default_checked: false,
      },
      {
        id: "git",
        name: "Git (Controle de Versão)",
        installed: false,
        version: null,
        default_checked: true,
      },
      {
        id: "vscode",
        name: "Visual Studio Code",
        installed: true,
        version: "1.96",
        default_checked: false,
      },
    ];
  }
  return invoke<DependencyStatus[]>("check_dependencies");
}

export async function getDefaultInstallDir(): Promise<string> {
  if (!isTauriRuntime()) {
    return "C:\\Users\\dev\\AppData\\Local\\Programs\\Codit";
  }
  return invoke<string>("get_default_install_dir");
}

export async function selectInstallDir(
  currentDir?: string | null,
): Promise<string | null> {
  if (!isTauriRuntime()) {
    return currentDir ?? "C:\\Users\\dev\\AppData\\Local\\Programs\\Codit";
  }
  return invoke<string | null>("select_install_dir", {
    currentDir: currentDir ?? null,
  });
}

export async function runInstallation(
  request: RunInstallationRequest,
): Promise<void> {
  if (!isTauriRuntime()) {
    return;
  }
  return invoke<void>("run_installation", { request });
}

export async function finishInstallation(
  request: FinishInstallationRequest,
): Promise<void> {
  if (!isTauriRuntime()) {
    return;
  }
  return invoke<void>("finish_installation", { request });
}

export async function onInstallLog(
  handler: (payload: InstallEventPayload) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  return listen<InstallEventPayload>("install-log", (event) => {
    handler(event.payload);
  });
}

export async function onInstallProgress(
  handler: (payload: InstallEventPayload) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  return listen<InstallEventPayload>("install-progress", (event) => {
    handler(event.payload);
  });
}

export async function minimizeInstallerWindow(): Promise<void> {
  if (!isTauriRuntime()) return;
  await getCurrentWindow().minimize();
}

export async function closeInstallerWindow(): Promise<void> {
  if (!isTauriRuntime()) return;
  await getCurrentWindow().close();
}
