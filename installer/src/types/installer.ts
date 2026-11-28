export type DependencyId = "python" | "git" | "vscode";

export type LogLevel = "INFO" | "PROCESSO" | "OK" | "ERRO";

export interface DependencyStatus {
  id: DependencyId;
  name: string;
  installed: boolean;
  version: string | null;
  default_checked: boolean;
}

export interface InstallEventPayload {
  step: string;
  percent: number;
  level: LogLevel;
  message: string;
}

export interface RunInstallationRequest {
  install_dir: string;
  selected_dependencies: DependencyId[];
}

export interface InstallerLaunchContext {
  is_update: boolean;
  target_dir: string;
}

export interface FinishInstallationRequest {
  install_dir: string;
  create_desktop_shortcut: boolean;
  launch_codit: boolean;
}
