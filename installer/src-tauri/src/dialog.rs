use std::path::{Path, PathBuf};
use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

#[tauri::command]
pub fn get_default_install_dir() -> String {
    #[cfg(windows)]
    if let Ok(key) = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER)
        .open_subkey(r"Software\Microsoft\Windows\CurrentVersion\Uninstall\Codit")
    {
        if let Ok(previous_dir) = key.get_value::<String, _>("InstallLocation") {
            let previous_exe = Path::new(&previous_dir).join("Codit.exe");
            if previous_exe.is_file() {
                return previous_dir;
            }
        }
    }

    if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
        return Path::new(&local_app_data)
            .join("Programs")
            .join("Codit")
            .to_string_lossy()
            .into_owned();
    }

    if let Ok(home) = std::env::var("USERPROFILE").or_else(|_| std::env::var("HOME")) {
        return Path::new(&home)
            .join("Codit")
            .to_string_lossy()
            .into_owned();
    }

    r"C:\Program Files\Codit".to_string()
}

#[tauri::command]
pub async fn select_install_dir(
    app: AppHandle,
    current_dir: Option<String>,
) -> Result<Option<String>, String> {
    let initial = current_dir
        .map(PathBuf::from)
        .filter(|path| path.exists() && path.is_dir());

    let picked = tauri::async_runtime::spawn_blocking(move || {
        let mut dialog = app
            .dialog()
            .file()
            .set_title("Selecionar pasta de instalação do Codit");

        if let Some(dir) = initial {
            dialog = dialog.set_directory(dir);
        }

        dialog.blocking_pick_folder()
    })
    .await
    .map_err(|err| format!("Falha ao abrir seletor de diretório: {err}"))?;

    match picked {
        Some(file_path) => {
            let path = file_path
                .into_path()
                .map_err(|err| format!("Caminho selecionado inválido: {err}"))?;
            Ok(Some(path.to_string_lossy().into_owned()))
        }
        None => Ok(None),
    }
}
