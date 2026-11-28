use crate::models::{DependencyId, DependencyStatus};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;
use tokio::process::Command;
use tokio::time::timeout;

#[cfg(windows)]
pub const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const CHECK_TIMEOUT: Duration = Duration::from_secs(3);

#[tauri::command]
pub async fn check_dependencies() -> Vec<DependencyStatus> {
    let (python, git, vscode) = tokio::join!(detect_python(), detect_git(), detect_vscode());
    vec![python, git, vscode]
}

async fn run_silent_command(program: &str, args: &[&str]) -> Option<String> {
    let mut cmd = Command::new(program);
    cmd.args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let output = timeout(CHECK_TIMEOUT, cmd.output()).await.ok()?.ok()?;
    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);
    let combined = format!("{stdout}\n{stderr}");

    if !output.status.success() && combined.trim().is_empty() {
        return None;
    }

    Some(combined)
}

async fn detect_python() -> DependencyStatus {
    let candidates: &[(&str, &[&str])] = &[
        ("python", &["--version"]),
        ("py", &["-3", "--version"]),
        ("py", &["--version"]),
    ];

    let mut version = None;
    for (bin, args) in candidates {
        if let Some(output) = run_silent_command(bin, args).await {
            if is_windows_store_stub_message(&output) {
                continue;
            }
            if let Some(parsed) = parse_python_version(&output) {
                version = Some(parsed);
                break;
            }
        }
    }

    build_status(DependencyId::Python, version)
}

async fn detect_git() -> DependencyStatus {
    let mut version = run_silent_command("git", &["--version"])
        .await
        .and_then(|out| parse_git_version(&out));

    if version.is_none() {
        for candidate in windows_git_fallback_paths() {
            if candidate.exists() {
                if let Some(path_str) = candidate.to_str() {
                    if let Some(parsed) = run_silent_command(path_str, &["--version"])
                        .await
                        .and_then(|out| parse_git_version(&out))
                    {
                        version = Some(parsed);
                        break;
                    }
                }
            }
        }
    }

    build_status(DependencyId::Git, version)
}

async fn detect_vscode() -> DependencyStatus {
    let cli_bin = if cfg!(windows) { "code.cmd" } else { "code" };
    let mut version = run_silent_command(cli_bin, &["--version"])
        .await
        .and_then(|out| parse_vscode_version(&out));

    if version.is_none() {
        for candidate in windows_vscode_fallback_paths() {
            if candidate.exists() {
                if let Some(path_str) = candidate.to_str() {
                    version = run_silent_command(path_str, &["--version"])
                        .await
                        .and_then(|out| parse_vscode_version(&out))
                        .or_else(|| Some("Instalado".to_string()));
                    break;
                }
            }
        }
    }

    #[cfg(windows)]
    if version.is_none() {
        version = detect_vscode_from_registry();
    }

    build_status(DependencyId::Vscode, version)
}

fn build_status(id: DependencyId, version: Option<String>) -> DependencyStatus {
    let installed = version.is_some();
    DependencyStatus {
        id,
        name: id.display_name().to_string(),
        installed,
        version,
        default_checked: !installed,
    }
}

fn windows_git_fallback_paths() -> Vec<PathBuf> {
    let mut paths = Vec::new();
    if let Ok(pf) = std::env::var("ProgramFiles") {
        paths.push(Path::new(&pf).join("Git").join("cmd").join("git.exe"));
    }
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        paths.push(
            Path::new(&local)
                .join("Programs")
                .join("Git")
                .join("cmd")
                .join("git.exe"),
        );
    }
    paths
}

fn windows_vscode_fallback_paths() -> Vec<PathBuf> {
    let mut paths = Vec::new();
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        paths.push(
            Path::new(&local)
                .join("Programs")
                .join("Microsoft VS Code")
                .join("bin")
                .join("code.cmd"),
        );
        paths.push(
            Path::new(&local)
                .join("Programs")
                .join("Microsoft VS Code")
                .join("Code.exe"),
        );
    }
    if let Ok(pf) = std::env::var("ProgramFiles") {
        paths.push(
            Path::new(&pf)
                .join("Microsoft VS Code")
                .join("bin")
                .join("code.cmd"),
        );
        paths.push(
            Path::new(&pf)
                .join("Microsoft VS Code")
                .join("Code.exe"),
        );
    }
    paths
}

#[cfg(windows)]
fn detect_vscode_from_registry() -> Option<String> {
    use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};
    use winreg::RegKey;

    let uninstall_path = r"Software\Microsoft\Windows\CurrentVersion\Uninstall";
    let hives = [
        RegKey::predef(HKEY_CURRENT_USER),
        RegKey::predef(HKEY_LOCAL_MACHINE),
    ];

    for hive in hives {
        let Ok(uninstall) = hive.open_subkey(uninstall_path) else {
            continue;
        };
        for subkey_name in uninstall.enum_keys().flatten() {
            let Ok(subkey) = uninstall.open_subkey(&subkey_name) else {
                continue;
            };
            let display_name: String = match subkey.get_value("DisplayName") {
                Ok(val) => val,
                Err(_) => continue,
            };
            if display_name.contains("Visual Studio Code") {
                let version: String = subkey
                    .get_value("DisplayVersion")
                    .unwrap_or_else(|_| "Instalado".to_string());
                return Some(version);
            }
        }
    }

    None
}

pub fn is_windows_store_stub_message(output: &str) -> bool {
    let lower = output.to_lowercase();
    lower.contains("microsoft store") || lower.contains("windowsapps")
}

pub fn parse_python_version(output: &str) -> Option<String> {
    for line in output.lines() {
        let trimmed = line.trim();
        if let Some(rest) = trimmed.strip_prefix("Python ") {
            if let Some(ver) = extract_dotted_version(rest) {
                return Some(ver);
            }
        }
    }
    None
}

pub fn parse_git_version(output: &str) -> Option<String> {
    for line in output.lines() {
        let trimmed = line.trim();
        if let Some(rest) = trimmed.strip_prefix("git version ") {
            if let Some(ver) = extract_dotted_version(rest) {
                return Some(ver);
            }
        }
    }
    None
}

pub fn parse_vscode_version(output: &str) -> Option<String> {
    let first_line = output.lines().find(|l| !l.trim().is_empty())?.trim();
    extract_dotted_version(first_line)
}

fn extract_dotted_version(input: &str) -> Option<String> {
    let token = input.split_whitespace().next()?;
    let cleaned: String = token
        .chars()
        .take_while(|c| c.is_ascii_digit() || *c == '.')
        .collect();
    let parts: Vec<&str> = cleaned.split('.').filter(|p| !p.is_empty()).collect();
    if parts.len() >= 2 && parts.iter().all(|p| p.chars().all(|c| c.is_ascii_digit())) {
        Some(parts.join("."))
    } else {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_python_and_rejects_store_stub() {
        assert_eq!(
            parse_python_version("Python 3.11.9\r\n"),
            Some("3.11.9".to_string())
        );
        assert!(is_windows_store_stub_message(
            "Python was not found; run without arguments to install from the Microsoft Store"
        ));
        assert_eq!(
            parse_python_version("Python was not found; install from Microsoft Store"),
            None
        );
    }

    #[test]
    fn parses_git_windows_version() {
        assert_eq!(
            parse_git_version("git version 2.47.1.windows.1\n"),
            Some("2.47.1".to_string())
        );
    }

    #[test]
    fn parses_vscode_multiline_output() {
        let out = "1.96.2\nfabdb6a30b49f79a7aba0f2ad9df9b399473380f\nx64\n";
        assert_eq!(parse_vscode_version(out), Some("1.96.2".to_string()));
    }
}
