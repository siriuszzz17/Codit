mod detector;
mod dialog;
mod installer;
mod models;
mod shortcut;

use models::{InstallerLaunchContext, InstallerRuntimeState};
use std::path::PathBuf;
use std::sync::atomic::Ordering;
use tauri::{Manager, WindowEvent};

#[tauri::command]
fn get_launch_context() -> InstallerLaunchContext {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let is_update = args.iter().any(|arg| {
        let lower = arg.to_ascii_lowercase();
        matches!(
            lower.as_str(),
            "/s" | "/p" | "--silent" | "--passive" | "--update"
        )
    });

    let custom_dir = args.iter().find_map(|arg| {
        arg.strip_prefix("/D=")
            .or_else(|| arg.strip_prefix("/d="))
            .map(PathBuf::from)
    });

    let target_dir = custom_dir
        .map(|p| p.to_string_lossy().into_owned())
        .unwrap_or_else(dialog::get_default_install_dir);

    InstallerLaunchContext {
        is_update,
        target_dir,
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(InstallerRuntimeState::default())
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let state = window.state::<InstallerRuntimeState>();
                if state.is_installing.load(Ordering::SeqCst) {
                    api.prevent_close();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_launch_context,
            detector::check_dependencies,
            dialog::get_default_install_dir,
            dialog::select_install_dir,
            installer::run_installation,
            shortcut::finish_installation,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Codit installer");
}
