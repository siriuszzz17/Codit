use serde::{Deserialize, Serialize};
use std::sync::atomic::AtomicBool;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DependencyId {
    Python,
    Git,
    Vscode,
}

impl DependencyId {
    pub fn display_name(self) -> &'static str {
        match self {
            Self::Python => "Python 3.11",
            Self::Git => "Git",
            Self::Vscode => "Visual Studio Code",
        }
    }

    pub fn winget_id(self) -> &'static str {
        match self {
            Self::Python => "Python.Python.3.11",
            Self::Git => "Git.Git",
            Self::Vscode => "Microsoft.VisualStudioCode",
        }
    }

    pub fn fallback_url(self) -> &'static str {
        match self {
            Self::Python => "https://www.python.org/downloads/windows/",
            Self::Git => "https://git-scm.com/download/win",
            Self::Vscode => "https://code.visualstudio.com/download",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DependencyStatus {
    pub id: DependencyId,
    pub name: String,
    pub installed: bool,
    pub version: Option<String>,
    pub default_checked: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "UPPERCASE")]
pub enum LogLevel {
    Info,
    Processo,
    Ok,
    Erro,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct InstallEventPayload {
    pub step: String,
    pub percent: u8,
    pub level: LogLevel,
    pub message: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct RunInstallationRequest {
    pub install_dir: String,
    pub selected_dependencies: Vec<DependencyId>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct FinishInstallationRequest {
    pub install_dir: String,
    pub create_desktop_shortcut: bool,
    pub launch_codit: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct InstallerLaunchContext {
    pub is_update: bool,
    pub target_dir: String,
}

#[derive(Default)]
pub struct InstallerRuntimeState {
    pub is_installing: AtomicBool,
}
